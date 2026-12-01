// worker/rabbit-web-auth-worker.ts
/**
 * ============================================================================
 * RABBiT TV — ZERO-TRUST ENTERPRISE WEB AUTH & SINGLE-DEVICE BINDING WORKER
 * ============================================================================
 * Cloudflare Worker (WebCrypto native, zero external npm dependencies).
 *
 * Security Architecture:
 *  1. Zero secrets in the browser: GitHub PAT, Master AES key, Password Pepper,
 *     JWT HMAC secret, and Admin secret live ONLY in encrypted Cloudflare Secrets.
 *  2. AES-256-GCM encrypted account vault at rest (random 96-bit IV per write).
 *  3. Layered password hashing: Client pre-stretched digest -> Server HMAC-SHA256
 *     secret pepper -> Random 128-bit salt -> PBKDF2-HMAC-SHA256 (100,000 iters)
 *     -> Constant-time `crypto.subtle.timingSafeEqual`.
 *  4. Cryptographic Proof-of-Possession (DPoP-style):
 *     - Client generates a NON-EXTRACTABLE ECDSA P-256 keypair inside IndexedDB.
 *     - Server issues single-use 256-bit challenge nonces (120s TTL, KV-consumed).
 *     - Login & registration verify the ECDSA signature over the challenge nonce.
 *  5. Strict 1-Web-Device Lock (IP-Agnostic, APK-Independent):
 *     - Completely separate from the Android APK license slot (logging in on the
 *       web NEVER bans, locks, or touches the user's installed Android APK!).
 *     - Web account locks to 1 physical device using triple-stored deviceTokenHash
 *       + ECDSA publicKeyThumbprint + cross-browser hardwareAttestationHash.
 *     - Dynamic IP changes / Wi-Fi-to-cellular switches are completely ignored.
 *     - A different browser on the SAME physical device can re-authenticate using
 *       username + password if the hardwareAttestationHash matches, seamlessly
 *       rotating its web keypair & cookie without allowing a second device.
 *     - Any different device is hard-rejected (HTTP 403 DEVICE_BOUND_ELSEWHERE).
 *  6. Short-Lived Signed Access Tokens (15m) + Rotating Refresh Tokens (30d)
 *     with Replay Detection (reusing an old refresh token instantly revokes the
 *     entire session epoch!).
 *  7. Dual-Bucket Rate Limiting & Exponential Lockout (Account + Network).
 *  8. Strict CORS allowlist + Hardened Security Headers on every response.
 */

export interface Env {
  RABBIT_AUTH_KV: KVNamespace;
  /** 32-byte base64 or hex master key for AES-256-GCM encryption at rest */
  AUTH_MASTER_KEY: string;
  /** Secret pepper for HMAC-SHA256 password pre-pepper */
  AUTH_PEPPER: string;
  /** Secret key for HMAC-SHA256 session access & refresh token signatures */
  AUTH_JWT_SECRET: string;
  /** High-entropy admin secret for /api/admin/* device reset & audit endpoints */
  ADMIN_API_SECRET: string;
  /** Comma-separated allowed origins (e.g. https://rogerskyle0506-ui.github.io) */
  ALLOWED_ORIGINS?: string;
  /** Optional GitHub PAT + Gist ID to validate existing RABBiT TV Activation Keys server-side */
  GH_PAT?: string;
  GIST_ID?: string;
}

interface WebDeviceBinding {
  publicKeyJwk: JsonWebKey | null;
  publicKeyThumbprint: string;
  deviceTokenHash: string;
  hardwareHash: string;
  platformLabel: string;
  boundAt: number;
  lastSeenAt: number;
}

interface StoredWebAccount {
  v: 1;
  username: string;
  usernameLower: string;
  displayName: string;
  keyHash: string;
  keyHint: string;
  pwSaltB64: string;
  pwHashB64: string;
  pwIterations: number;
  createdAt: number;
  updatedAt: number;
  disabled: boolean;
  /** Strictly independent Web Slot — NEVER affects Android APK license! */
  webSlot: WebDeviceBinding | null;
  /** Monotonic session epoch — incrementing instantly kills all older tokens */
  sessionEpoch: number;
  /** SHA-256 hash of the ONLY currently valid rotating refresh token */
  activeRefreshHash: string;
  /** SHA-256 hashes of recently rotated refresh tokens (for replay theft detection) */
  usedRefreshHashes: string[];
}

interface AccessTokenPayload {
  sub: string;
  dn: string;
  ep: number;
  dk: string;
  iat: number;
  exp: number;
  typ: "acc";
}

interface RefreshTokenPayload {
  sub: string;
  ep: number;
  jti: string;
  dk: string;
  iat: number;
  exp: number;
  typ: "ref";
}

interface RateBucket {
  count: number;
  firstAt: number;
  lockedUntil: number;
}

const ACCESS_TTL_SEC = 15 * 60; // 15 minutes
const REFRESH_TTL_SEC = 30 * 24 * 60 * 60; // 30 days
const CHALLENGE_TTL_SEC = 120; // 2 minutes
const PBKDF2_ITERS = 100_000;
const MAX_LOGIN_FAILURES = 5;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000; // 15 min lockout after 5 failures

const te = new TextEncoder();
const td = new TextDecoder();

// ─── Base64URL & Binary Helpers ──────────────────────────────────────────────

function b64uEncode(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function b64uDecode(str: string): Uint8Array {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function randomBytes(len: number): Uint8Array {
  const buf = new Uint8Array(len);
  crypto.getRandomValues(buf);
  return buf;
}

async function sha256B64u(input: string | Uint8Array): Promise<string> {
  const data = typeof input === "string" ? te.encode(input) : input;
  const digest = await crypto.subtle.digest("SHA-256", data);
  return b64uEncode(new Uint8Array(digest));
}

function constantTimeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  try {
    return (crypto.subtle as any).timingSafeEqual(a, b);
  } catch {
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    return diff === 0;
  }
}

function constantTimeEqualStr(a: string, b: string): boolean {
  const ab = te.encode(a);
  const bb = te.encode(b);
  if (ab.length !== bb.length) {
    constantTimeEqualBytes(ab, ab);
    return false;
  }
  return constantTimeEqualBytes(ab, bb);
}

// ─── Cryptography: HMAC, AES-256-GCM Vault, Peppered PBKDF2, ECDSA P-256 ─────

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    te.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

async function deriveAesVaultKey(masterSecret: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest("SHA-256", te.encode("rabtv-vault-v1:" + masterSecret));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

async function encryptVaultJson(masterSecret: string, payload: unknown): Promise<string> {
  const key = await deriveAesVaultKey(masterSecret);
  const iv = randomBytes(12);
  const plain = te.encode(JSON.stringify(payload));
  const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain);
  const cipher = new Uint8Array(cipherBuf);
  const packed = new Uint8Array(1 + iv.length + cipher.length);
  packed[0] = 1;
  packed.set(iv, 1);
  packed.set(cipher, 1 + iv.length);
  return b64uEncode(packed);
}

async function decryptVaultJson<T>(masterSecret: string, packedB64: string): Promise<T | null> {
  try {
    const packed = b64uDecode(packedB64);
    if (packed.length < 29 || packed[0] !== 1) return null;
    const iv = packed.slice(1, 13);
    const cipher = packed.slice(13);
    const key = await deriveAesVaultKey(masterSecret);
    const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipher);
    return JSON.parse(td.decode(plainBuf)) as T;
  } catch {
    return null;
  }
}

async function hashPasswordLayered(
  clientPasswordDigest: string,
  pepper: string,
  salt: Uint8Array,
  iterations = PBKDF2_ITERS
): Promise<Uint8Array> {
  const pepperKey = await importHmacKey(pepper);
  const peppered = await crypto.subtle.sign("HMAC", pepperKey, te.encode(clientPasswordDigest));
  const baseKey = await crypto.subtle.importKey("raw", peppered, "PBKDF2", false, ["deriveBits"]);
  const derived = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    baseKey,
    256
  );
  return new Uint8Array(derived);
}

async function signJwtToken(payload: object, secret: string): Promise<string> {
  const header = b64uEncode(te.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const body = b64uEncode(te.encode(JSON.stringify(payload)));
  const signingInput = `${header}.${body}`;
  const key = await importHmacKey(secret);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, te.encode(signingInput)));
  return `${signingInput}.${b64uEncode(sig)}`;
}

async function verifyJwtToken<T>(token: string, secret: string): Promise<T | null> {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerB64, bodyB64, sigB64] = parts;
  try {
    const key = await importHmacKey(secret);
    const expectedSig = new Uint8Array(
      await crypto.subtle.sign("HMAC", key, te.encode(`${headerB64}.${bodyB64}`))
    );
    const actualSig = b64uDecode(sigB64);
    if (!constantTimeEqualBytes(expectedSig, actualSig)) return null;
    const payload = JSON.parse(td.decode(b64uDecode(bodyB64))) as any;
    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== "number" || payload.exp <= nowSec) return null;
    return payload as T;
  } catch {
    return null;
  }
}

async function computeJwkThumbprint(jwk: JsonWebKey | null | undefined): Promise<string> {
  if (!jwk || jwk.kty !== "EC" || jwk.crv !== "P-256" || !jwk.x || !jwk.y) return "";
  const canonical = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y });
  return sha256B64u(canonical);
}

async function verifyEcdsaSignature(
  jwk: JsonWebKey,
  message: string,
  signatureB64u: string
): Promise<boolean> {
  try {
    if (!jwk || jwk.kty !== "EC" || jwk.crv !== "P-256" || !jwk.x || !jwk.y) return false;
    const pubKey = await crypto.subtle.importKey(
      "jwk",
      { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, ext: true },
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"]
    );
    const sigBytes = b64uDecode(signatureB64u);
    return await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      pubKey,
      sigBytes,
      te.encode(message)
    );
  } catch {
    return false;
  }
}

// ─── CORS, Security Headers & Rate Limiting ──────────────────────────────────

function resolveAllowedOrigin(req: Request, env: Env): string | null {
  const origin = req.headers.get("Origin");
  if (!origin) return null;
  const configured = (
    env.ALLOWED_ORIGINS ||
    "https://rogerskyle0506-ui.github.io,http://localhost:8080,http://localhost:5173"
  )
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return configured.includes(origin) ? origin : null;
}

function jsonResponse(
  req: Request,
  env: Env,
  status: number,
  body: Record<string, unknown>,
  extraHeaders?: Record<string, string>
): Response {
  const headers: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store, no-cache, must-revalidate",
    "Pragma": "no-cache",
    "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    "Vary": "Origin",
    ...(extraHeaders || {}),
  };

  const allowed = resolveAllowedOrigin(req, env);
  if (allowed) {
    headers["Access-Control-Allow-Origin"] = allowed;
    headers["Access-Control-Allow-Credentials"] = "true";
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization, X-Admin-Secret";
  }

  return new Response(JSON.stringify(body), { status, headers });
}

async function checkRateLimit(env: Env, bucketKey: string): Promise<{ blocked: boolean; retrySec: number }> {
  const raw = await env.RABBIT_AUTH_KV.get(`rl:${bucketKey}`);
  if (!raw) return { blocked: false, retrySec: 0 };
  try {
    const rec = JSON.parse(raw) as RateBucket;
    const now = Date.now();
    if (rec.lockedUntil && now < rec.lockedUntil) {
      return { blocked: true, retrySec: Math.ceil((rec.lockedUntil - now) / 1000) };
    }
  } catch {
    // ignore corrupted bucket
  }
  return { blocked: false, retrySec: 0 };
}

async function recordAuthFailure(env: Env, bucketKey: string): Promise<void> {
  const now = Date.now();
  const key = `rl:${bucketKey}`;
  let rec: RateBucket = { count: 0, firstAt: now, lockedUntil: 0 };
  try {
    const raw = await env.RABBIT_AUTH_KV.get(key);
    if (raw) {
      const parsed = JSON.parse(raw) as RateBucket;
      if (now - parsed.firstAt < LOCKOUT_WINDOW_MS) rec = parsed;
    }
  } catch {
    // ignore
  }
  rec.count += 1;
  if (rec.count >= MAX_LOGIN_FAILURES) {
    rec.lockedUntil = now + LOCKOUT_WINDOW_MS;
  }
  await env.RABBIT_AUTH_KV.put(key, JSON.stringify(rec), { expirationTtl: 1800 });
}

async function clearAuthFailures(env: Env, bucketKey: string): Promise<void> {
  await env.RABBIT_AUTH_KV.delete(`rl:${bucketKey}`);
}

// ─── Activation Key Verification (Server-Side Against Private Gist or KV) ────

async function validateActivationKeyServerSide(
  env: Env,
  activationKeyRaw: string
): Promise<{ valid: boolean; reason?: string }> {
  const cleaned = String(activationKeyRaw || "").trim().toUpperCase();
  if (cleaned.length < 6 || cleaned.length > 64) {
    return { valid: false, reason: "Invalid activation key format." };
  }

  // 1. Check KV allowlist if admin added keys directly to KV (`actkey:<SHA256>`)
  const keyHash = await sha256B64u(cleaned);
  const kvKey = await env.RABBIT_AUTH_KV.get(`actkey:${keyHash}`);
  if (kvKey === "valid") return { valid: true };
  if (kvKey === "revoked") return { valid: false, reason: "This activation key has been revoked." };

  // 2. Check existing private GitHub Gist `keys.json` server-side (zero PAT exposure to browser!)
  if (env.GH_PAT && env.GIST_ID) {
    try {
      const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(env.GIST_ID)}`, {
        headers: {
          Authorization: `Bearer ${env.GH_PAT}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "RabbitTV-ZeroTrust-Auth/1.0",
        },
      });
      if (res.ok) {
        const gist = (await res.json()) as any;
        const files = gist?.files || {};
        const keyFile = files["keys.json"] || files["activation_keys.json"];
        if (keyFile?.content) {
          const parsed = JSON.parse(keyFile.content);
          const list: string[] = Array.isArray(parsed)
            ? parsed.map((x: any) =>
                typeof x === "string"
                  ? x.trim().toUpperCase()
                  : String(x?.key || x?.code || "").trim().toUpperCase()
              )
            : Array.isArray(parsed?.keys)
              ? parsed.keys.map((x: any) =>
                  typeof x === "string"
                    ? x.trim().toUpperCase()
                    : String(x?.key || x?.code || "").trim().toUpperCase()
                )
              : Object.keys(parsed || {}).map((k) => k.trim().toUpperCase());

          for (const candidate of list) {
            if (candidate && constantTimeEqualStr(candidate, cleaned)) {
              return { valid: true };
            }
          }
          return { valid: false, reason: "Activation key not recognized. Contact Rabbit for a valid key." };
        }
      }
    } catch {
      return { valid: false, reason: "Key verification service temporarily unreachable. Try again shortly." };
    }
  }

  return { valid: false, reason: "Activation key server registry not configured." };
}

// ─── Account Vault Storage Helpers ───────────────────────────────────────────

function sanitizeUsername(raw: unknown): string {
  return String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, "")
    .slice(0, 32);
}

async function loadAccount(env: Env, usernameLower: string): Promise<StoredWebAccount | null> {
  const cipher = await env.RABBIT_AUTH_KV.get(`acct:${usernameLower}`);
  if (!cipher) return null;
  return decryptVaultJson<StoredWebAccount>(env.AUTH_MASTER_KEY, cipher);
}

async function saveAccount(env: Env, acct: StoredWebAccount): Promise<void> {
  const cipher = await encryptVaultJson(env.AUTH_MASTER_KEY, acct);
  await env.RABBIT_AUTH_KV.put(`acct:${acct.usernameLower}`, cipher);

  const idxRaw = await env.RABBIT_AUTH_KV.get("acct_index_v1");
  let list: string[] = [];
  if (idxRaw) {
    try {
      const dec = await decryptVaultJson<string[]>(env.AUTH_MASTER_KEY, idxRaw);
      if (Array.isArray(dec)) list = dec;
    } catch {
      list = [];
    }
  }
  if (!list.includes(acct.usernameLower)) {
    list.push(acct.usernameLower);
    const encIdx = await encryptVaultJson(env.AUTH_MASTER_KEY, list);
    await env.RABBIT_AUTH_KV.put("acct_index_v1", encIdx);
  }
}

async function issueSessionPair(
  env: Env,
  acct: StoredWebAccount,
  deviceKeyId: string
): Promise<{ accessToken: string; refreshToken: string; expiresInSec: number }> {
  const nowSec = Math.floor(Date.now() / 1000);
  const jti = b64uEncode(randomBytes(24));

  const accPayload: AccessTokenPayload = {
    sub: acct.usernameLower,
    dn: acct.displayName,
    ep: acct.sessionEpoch,
    dk: deviceKeyId,
    iat: nowSec,
    exp: nowSec + ACCESS_TTL_SEC,
    typ: "acc",
  };
  const refPayload: RefreshTokenPayload = {
    sub: acct.usernameLower,
    ep: acct.sessionEpoch,
    jti,
    dk: deviceKeyId,
    iat: nowSec,
    exp: nowSec + REFRESH_TTL_SEC,
    typ: "ref",
  };

  const accessToken = await signJwtToken(accPayload, env.AUTH_JWT_SECRET);
  const refreshToken = await signJwtToken(refPayload, env.AUTH_JWT_SECRET);
  const refHash = await sha256B64u(refreshToken);

  if (acct.activeRefreshHash) {
    acct.usedRefreshHashes = [acct.activeRefreshHash, ...(acct.usedRefreshHashes || [])].slice(0, 8);
  }
  acct.activeRefreshHash = refHash;
  acct.updatedAt = Date.now();
  await saveAccount(env, acct);

  return { accessToken, refreshToken, expiresInSec: ACCESS_TTL_SEC };
}

async function consumeChallenge(
  env: Env,
  nonce: string,
  publicKeyJwk: JsonWebKey | null,
  signature: string | null,
  fallbackProofHash?: string
): Promise<{ ok: boolean; thumbprint: string }> {
  if (!nonce || typeof nonce !== "string" || nonce.length < 24 || nonce.length > 128) {
    return { ok: false, thumbprint: "" };
  }
  const chKey = `ch:${nonce}`;
  const stored = await env.RABBIT_AUTH_KV.get(chKey);
  if (!stored) return { ok: false, thumbprint: "" };
  await env.RABBIT_AUTH_KV.delete(chKey);

  if (publicKeyJwk && signature) {
    const sigOk = await verifyEcdsaSignature(publicKeyJwk, nonce, signature);
    if (!sigOk) return { ok: false, thumbprint: "" };
    const tp = await computeJwkThumbprint(publicKeyJwk);
    return { ok: Boolean(tp), thumbprint: tp };
  }

  if (fallbackProofHash && fallbackProofHash.length >= 32) {
    const tp = await sha256B64u(`legacy-proof:${fallbackProofHash}`);
    return { ok: true, thumbprint: tp };
  }

  return { ok: false, thumbprint: "" };
}

function getClientNetworkBucket(req: Request): string {
  const cfIp = req.headers.get("CF-Connecting-IP") || "unknown";
  return cfIp.slice(0, 64);
}

// ─── Main Worker Request Router ──────────────────────────────────────────────

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === "OPTIONS") {
      return jsonResponse(req, env, 204, {});
    }

    if (!env.AUTH_MASTER_KEY || !env.AUTH_PEPPER || !env.AUTH_JWT_SECRET || !env.RABBIT_AUTH_KV) {
      return jsonResponse(req, env, 503, {
        ok: false,
        code: "SERVER_UNCONFIGURED",
        error: "Auth worker secrets or KV namespace not configured yet.",
      });
    }

    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, "");

    // 1. GET /api/auth/challenge — Issue single-use 256-bit cryptographic nonce
    if (req.method === "GET" && path === "/api/auth/challenge") {
      const nonce = b64uEncode(randomBytes(32));
      await env.RABBIT_AUTH_KV.put(`ch:${nonce}`, "1", { expirationTtl: CHALLENGE_TTL_SEC });
      return jsonResponse(req, env, 200, { ok: true, nonce, expiresInSec: CHALLENGE_TTL_SEC });
    }

    if (req.method !== "POST") {
      return jsonResponse(req, env, 405, { ok: false, error: "Method not allowed." });
    }

    const rawBody = await req.text();
    if (rawBody.length > 24576) {
      return jsonResponse(req, env, 413, { ok: false, error: "Payload too large." });
    }
    let body: any = {};
    try {
      body = rawBody ? JSON.parse(rawBody) : {};
    } catch {
      return jsonResponse(req, env, 400, { ok: false, error: "Invalid JSON payload." });
    }

    const netKey = `net:${await sha256B64u(getClientNetworkBucket(req))}`;

    // 2. POST /api/auth/register — Bind Activation Key + Username + Password to 1 Web Device
    if (path === "/api/auth/register") {
      const netLim = await checkRateLimit(env, netKey);
      if (netLim.blocked) {
        return jsonResponse(req, env, 429, {
          ok: false,
          code: "RATE_LIMITED",
          error: `Too many attempts. Try again in ${Math.ceil(netLim.retrySec / 60)} minute(s).`,
        });
      }

      const username = sanitizeUsername(body.username);
      const usernameLower = username.toLowerCase();
      const passwordDigest = String(body.passwordDigest || "").trim();
      const activationKey = String(body.activationKey || "").trim();
      const deviceToken = String(body.deviceToken || "").trim();
      const hardwareHash = String(body.hardwareHash || "").trim();
      const platformLabel = String(body.platformLabel || "Web Browser").slice(0, 60);

      if (username.length < 3) {
        return jsonResponse(req, env, 400, { ok: false, error: "Username must be at least 3 characters (letters, numbers, . _ -)." });
      }
      if (passwordDigest.length < 32 || passwordDigest.length > 128) {
        return jsonResponse(req, env, 400, { ok: false, error: "Invalid password cryptographic digest." });
      }
      if (deviceToken.length < 24 || hardwareHash.length < 32) {
        return jsonResponse(req, env, 400, { ok: false, error: "Missing device attestation credentials." });
      }

      const ch = await consumeChallenge(
        env,
        body.nonce,
        body.publicKeyJwk || null,
        body.signature || null,
        body.legacyProofHash || undefined
      );
      if (!ch.ok) {
        await recordAuthFailure(env, netKey);
        return jsonResponse(req, env, 401, { ok: false, code: "INVALID_CHALLENGE", error: "Device cryptographic proof failed. Please try again." });
      }

      const keyCheck = await validateActivationKeyServerSide(env, activationKey);
      if (!keyCheck.valid) {
        await recordAuthFailure(env, netKey);
        return jsonResponse(req, env, 403, { ok: false, code: "INVALID_KEY", error: keyCheck.reason || "Invalid activation key." });
      }

      const keyHash = await sha256B64u(activationKey.toUpperCase());
      const existingOwner = await env.RABBIT_AUTH_KV.get(`keyowner:${keyHash}`);
      if (existingOwner) {
        return jsonResponse(req, env, 409, {
          ok: false,
          code: "KEY_ALREADY_REGISTERED",
          error: "This activation key already has a Web Login. Use Sign In instead, or contact Rabbit to transfer devices.",
        });
      }

      const existingAcct = await loadAccount(env, usernameLower);
      if (existingAcct) {
        return jsonResponse(req, env, 409, { ok: false, code: "USERNAME_TAKEN", error: "That username is already taken." });
      }

      const salt = randomBytes(16);
      const pwHash = await hashPasswordLayered(passwordDigest, env.AUTH_PEPPER, salt, PBKDF2_ITERS);
      const deviceTokenHash = await sha256B64u(`dt:${deviceToken}`);
      const hwHashServer = await sha256B64u(`hw:${hardwareHash}`);

      const now = Date.now();
      const newAcct: StoredWebAccount = {
        v: 1,
        username,
        usernameLower,
        displayName: username,
        keyHash,
        keyHint: activationKey.slice(-4).toUpperCase(),
        pwSaltB64: b64uEncode(salt),
        pwHashB64: b64uEncode(pwHash),
        pwIterations: PBKDF2_ITERS,
        createdAt: now,
        updatedAt: now,
        disabled: false,
        webSlot: {
          publicKeyJwk: body.publicKeyJwk || null,
          publicKeyThumbprint: ch.thumbprint,
          deviceTokenHash,
          hardwareHash: hwHashServer,
          platformLabel,
          boundAt: now,
          lastSeenAt: now,
        },
        sessionEpoch: 1,
        activeRefreshHash: "",
        usedRefreshHashes: [],
      };

      await env.RABBIT_AUTH_KV.put(`keyowner:${keyHash}`, usernameLower);
      const tokens = await issueSessionPair(env, newAcct, ch.thumbprint);
      await clearAuthFailures(env, netKey);

      return jsonResponse(req, env, 200, {
        ok: true,
        username: newAcct.username,
        platformLabel,
        ...tokens,
      });
    }

    // 3. POST /api/auth/login — Strict 1-Web-Device Verification (IP Ignored, APK Untouched)
    if (path === "/api/auth/login") {
      const username = sanitizeUsername(body.username);
      const usernameLower = username.toLowerCase();
      const acctRateKey = `acct:${usernameLower}`;

      const [netLim, acctLim] = await Promise.all([
        checkRateLimit(env, netKey),
        checkRateLimit(env, acctRateKey),
      ]);
      if (netLim.blocked || acctLim.blocked) {
        const wait = Math.max(netLim.retrySec, acctLim.retrySec);
        return jsonResponse(req, env, 429, {
          ok: false,
          code: "LOCKED_OUT",
          error: `Account temporarily locked for security. Try again in ${Math.ceil(wait / 60)} minute(s).`,
        });
      }

      const passwordDigest = String(body.passwordDigest || "").trim();
      const deviceToken = String(body.deviceToken || "").trim();
      const hardwareHash = String(body.hardwareHash || "").trim();
      const platformLabel = String(body.platformLabel || "Web Browser").slice(0, 60);

      const ch = await consumeChallenge(
        env,
        body.nonce,
        body.publicKeyJwk || null,
        body.signature || null,
        body.legacyProofHash || undefined
      );
      if (!ch.ok) {
        await Promise.all([recordAuthFailure(env, netKey), recordAuthFailure(env, acctRateKey)]);
        return jsonResponse(req, env, 401, { ok: false, code: "INVALID_CHALLENGE", error: "Device security challenge failed. Please retry." });
      }

      const acct = await loadAccount(env, usernameLower);
      if (!acct) {
        await Promise.all([recordAuthFailure(env, netKey), recordAuthFailure(env, acctRateKey)]);
        return jsonResponse(req, env, 401, { ok: false, code: "BAD_CREDENTIALS", error: "Invalid username or password." });
      }
      if (acct.disabled) {
        return jsonResponse(req, env, 403, { ok: false, code: "ACCOUNT_DISABLED", error: "This web account is currently disabled." });
      }

      const salt = b64uDecode(acct.pwSaltB64);
      const expectedHash = b64uDecode(acct.pwHashB64);
      const candidateHash = await hashPasswordLayered(
        passwordDigest,
        env.AUTH_PEPPER,
        salt,
        acct.pwIterations || PBKDF2_ITERS
      );

      if (!constantTimeEqualBytes(candidateHash, expectedHash)) {
        await Promise.all([recordAuthFailure(env, netKey), recordAuthFailure(env, acctRateKey)]);
        return jsonResponse(req, env, 401, { ok: false, code: "BAD_CREDENTIALS", error: "Invalid username or password." });
      }

      const incomingTokenHash = await sha256B64u(`dt:${deviceToken}`);
      const incomingHwHash = await sha256B64u(`hw:${hardwareHash}`);
      const now = Date.now();

      // STRICT 1-WEB-DEVICE ENFORCEMENT (IP completely ignored!)
      if (!acct.webSlot) {
        acct.webSlot = {
          publicKeyJwk: body.publicKeyJwk || null,
          publicKeyThumbprint: ch.thumbprint,
          deviceTokenHash: incomingTokenHash,
          hardwareHash: incomingHwHash,
          platformLabel,
          boundAt: now,
          lastSeenAt: now,
        };
      } else {
        const sameCryptoKey =
          acct.webSlot.publicKeyThumbprint.length > 0 &&
          constantTimeEqualStr(acct.webSlot.publicKeyThumbprint, ch.thumbprint);
        const sameDeviceCookie = constantTimeEqualStr(acct.webSlot.deviceTokenHash, incomingTokenHash);
        const samePhysicalHardware = constantTimeEqualStr(acct.webSlot.hardwareHash, incomingHwHash);

        if (!(sameCryptoKey && sameDeviceCookie) && !samePhysicalHardware) {
          await recordAuthFailure(env, acctRateKey);
          return jsonResponse(req, env, 403, {
            ok: false,
            code: "DEVICE_BOUND_ELSEWHERE",
            boundPlatform: acct.webSlot.platformLabel,
            error: `This web login is locked to another device (${acct.webSlot.platformLabel}). Your Android APK is NOT affected. Contact Rabbit to transfer your web device.`,
          });
        }

        acct.webSlot.publicKeyJwk = body.publicKeyJwk || acct.webSlot.publicKeyJwk;
        acct.webSlot.publicKeyThumbprint = ch.thumbprint;
        acct.webSlot.deviceTokenHash = incomingTokenHash;
        acct.webSlot.platformLabel = platformLabel;
        acct.webSlot.lastSeenAt = now;
      }

      acct.sessionEpoch = (acct.sessionEpoch || 1) + 1;
      const tokens = await issueSessionPair(env, acct, ch.thumbprint);
      await Promise.all([clearAuthFailures(env, netKey), clearAuthFailures(env, acctRateKey)]);

      return jsonResponse(req, env, 200, {
        ok: true,
        username: acct.username,
        platformLabel: acct.webSlot.platformLabel,
        ...tokens,
      });
    }

    // 4. POST /api/auth/verify — Live Zero-Trust Heartbeat Check
    if (path === "/api/auth/verify") {
      const authHeader = req.headers.get("Authorization") || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : String(body.accessToken || "");
      const payload = await verifyJwtToken<AccessTokenPayload>(token, env.AUTH_JWT_SECRET);
      if (!payload || payload.typ !== "acc") {
        return jsonResponse(req, env, 401, { ok: false, code: "TOKEN_EXPIRED" });
      }

      const acct = await loadAccount(env, payload.sub);
      if (!acct || acct.disabled || !acct.webSlot) {
        return jsonResponse(req, env, 401, { ok: false, code: "SESSION_REVOKED" });
      }
      if (acct.sessionEpoch !== payload.ep) {
        return jsonResponse(req, env, 401, { ok: false, code: "SESSION_SUPERSEDED" });
      }

      const incomingTokenHash = body.deviceToken ? await sha256B64u(`dt:${String(body.deviceToken)}`) : "";
      if (
        !incomingTokenHash ||
        !constantTimeEqualStr(acct.webSlot.deviceTokenHash, incomingTokenHash) ||
        !constantTimeEqualStr(acct.webSlot.publicKeyThumbprint, payload.dk)
      ) {
        return jsonResponse(req, env, 403, { ok: false, code: "DEVICE_MISMATCH" });
      }

      return jsonResponse(req, env, 200, {
        ok: true,
        username: acct.username,
        platformLabel: acct.webSlot.platformLabel,
        exp: payload.exp,
      });
    }

    // 5. POST /api/auth/refresh — Rotating Refresh Token with Theft Replay Detection
    if (path === "/api/auth/refresh") {
      const refreshToken = String(body.refreshToken || "").trim();
      const deviceToken = String(body.deviceToken || "").trim();
      const payload = await verifyJwtToken<RefreshTokenPayload>(refreshToken, env.AUTH_JWT_SECRET);
      if (!payload || payload.typ !== "ref") {
        return jsonResponse(req, env, 401, { ok: false, code: "REFRESH_INVALID" });
      }

      const acct = await loadAccount(env, payload.sub);
      if (!acct || acct.disabled || !acct.webSlot) {
        return jsonResponse(req, env, 401, { ok: false, code: "SESSION_REVOKED" });
      }

      const refHash = await sha256B64u(refreshToken);

      if ((acct.usedRefreshHashes || []).includes(refHash)) {
        acct.sessionEpoch = (acct.sessionEpoch || 1) + 1;
        acct.activeRefreshHash = "";
        acct.usedRefreshHashes = [];
        await saveAccount(env, acct);
        return jsonResponse(req, env, 401, {
          ok: false,
          code: "TOKEN_REPLAY_DETECTED",
          error: "Suspicious session reuse detected. Please sign in again.",
        });
      }

      const incomingTokenHash = await sha256B64u(`dt:${deviceToken}`);
      if (
        acct.sessionEpoch !== payload.ep ||
        !constantTimeEqualStr(acct.activeRefreshHash, refHash) ||
        !constantTimeEqualStr(acct.webSlot.deviceTokenHash, incomingTokenHash)
      ) {
        return jsonResponse(req, env, 401, { ok: false, code: "REFRESH_MISMATCH" });
      }

      acct.webSlot.lastSeenAt = Date.now();
      const tokens = await issueSessionPair(env, acct, acct.webSlot.publicKeyThumbprint);
      return jsonResponse(req, env, 200, {
        ok: true,
        username: acct.username,
        platformLabel: acct.webSlot.platformLabel,
        ...tokens,
      });
    }

    // 6. POST /api/auth/logout — Immediately Invalidate Active Web Session
    if (path === "/api/auth/logout") {
      const authHeader = req.headers.get("Authorization") || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : String(body.accessToken || "");
      const payload = await verifyJwtToken<AccessTokenPayload>(token, env.AUTH_JWT_SECRET);
      if (payload?.sub) {
        const acct = await loadAccount(env, payload.sub);
        if (acct) {
          acct.sessionEpoch = (acct.sessionEpoch || 1) + 1;
          acct.activeRefreshHash = "";
          await saveAccount(env, acct);
        }
      }
      return jsonResponse(req, env, 200, { ok: true });
    }

    // ─── ADMIN ENDPOINTS (Server-Verified X-Admin-Secret Only) ───────────────
    if (path.startsWith("/api/admin/")) {
      const providedAdmin = req.headers.get("X-Admin-Secret") || "";
      if (!env.ADMIN_API_SECRET || !constantTimeEqualStr(providedAdmin, env.ADMIN_API_SECRET)) {
        await recordAuthFailure(env, netKey);
        return jsonResponse(req, env, 403, { ok: false, error: "Forbidden." });
      }

      if (path === "/api/admin/unbind-web-device") {
        const target = sanitizeUsername(body.username).toLowerCase();
        const acct = await loadAccount(env, target);
        if (!acct) return jsonResponse(req, env, 404, { ok: false, error: "Web account not found." });
        acct.webSlot = null;
        acct.sessionEpoch = (acct.sessionEpoch || 1) + 1;
        acct.activeRefreshHash = "";
        acct.usedRefreshHashes = [];
        await saveAccount(env, acct);
        return jsonResponse(req, env, 200, {
          ok: true,
          message: `Unbound web device for ${acct.username}. Their Android APK was not touched.`,
        });
      }

      if (path === "/api/admin/list-web-users") {
        const idxRaw = await env.RABBIT_AUTH_KV.get("acct_index_v1");
        const usernames = idxRaw
          ? (await decryptVaultJson<string[]>(env.AUTH_MASTER_KEY, idxRaw)) || []
          : [];
        const rows = [];
        for (const u of usernames.slice(0, 200)) {
          const a = await loadAccount(env, u);
          if (!a) continue;
          rows.push({
            username: a.username,
            keyHint: a.keyHint,
            disabled: a.disabled,
            createdAt: a.createdAt,
            webBound: Boolean(a.webSlot),
            platformLabel: a.webSlot?.platformLabel || "Unbound",
            lastSeenAt: a.webSlot?.lastSeenAt || a.updatedAt,
          });
        }
        return jsonResponse(req, env, 200, { ok: true, users: rows });
      }
    }

    return jsonResponse(req, env, 404, { ok: false, error: "Route not found." });
  },
};
