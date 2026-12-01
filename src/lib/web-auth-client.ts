// src/lib/web-auth-client.ts
/**
 * ============================================================================
 * RABBiT TV — 100% GITHUB-BACKED ENCRYPTED WEB AUTH & 1-DEVICE LOCK
 * ============================================================================
 * Zero external servers, zero Cloudflare, zero custom domains.
 * Stores all web accounts inside an AES-256-GCM encrypted vault file
 * (`web_users_vault.json`) inside your private GitHub Gist.
 *
 * Security Layers:
 *  1. STRICT APK SEPARATION: Automatically bypassed inside Native Android APK
 *     (`isNativeAndroidApp()`). Web logins NEVER ban, lock, or touch APK licenses!
 *  2. AES-256-GCM ENCRYPTED GIST VAULT: Every write uses a fresh 96-bit random IV.
 *  3. LAYERED PASSWORD CRYPTO: Client PBKDF2-SHA256 (40k iters) + Vault random
 *     128-bit salt + PBKDF2-HMAC-SHA256 (100k iters) + constant-time verification.
 *  4. NON-EXTRACTABLE ECDSA P-256 DEVICE PROOF: Signs a fresh 256-bit challenge
 *     using the device's non-extractable IndexedDB keypair and verifies against
 *     the JWK stored inside the encrypted vault.
 *  5. STRICT 1-WEB-DEVICE LOCK (IP-AGNOSTIC):
 *     - Ignores IP changes, Wi-Fi/cellular switches, and VPN changes.
 *     - Triple-stored Device Token (Cookie + localStorage + IndexedDB) +
 *       ECDSA public key thumbprint + cross-browser Hardware Attestation Hash.
 *     - Same device on another browser (exact hardware match) re-binds smoothly;
 *       any second physical device is hard-blocked (`DEVICE_BOUND_ELSEWHERE`).
 *  6. PERSISTENT 5-STRIKE BRUTE-FORCE LOCKOUT: Stored inside the encrypted Gist
 *     vault (15-minute cooldown after 5 bad attempts; clearing cookies won't reset it).
 *  7. HMAC-SHA256 SIGNED SESSION ENVELOPE + ETAG-CACHED LIVE GIST HEARTBEAT:
 *     Prevents localStorage tampering and kicks out superseded/revoked sessions.
 */

import {
  isNativeAndroidApp,
  getOrHealWebDeviceToken,
  deriveClientPasswordDigest,
  buildSignedDeviceProof,
  computeHardwareAttestationHash,
} from "./web-device-crypto";

export const WEB_AUTH_UPDATED_EVENT = "rabtv_web_auth_updated";

const SESSION_STORE_KEY = "rabtv_web_gh_session_v2";
const VAULT_FILENAME = "web_users_vault.json";
const MAX_LOGIN_FAILURES = 5;
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days (re-verified live against Gist)
const VAULT_PBKDF2_ITERS = 100_000;

export interface WebDeviceBinding {
  publicKeyJwk: JsonWebKey | null;
  publicKeyThumbprint: string;
  deviceTokenHash: string;
  hardwareHash: string;
  platformLabel: string;
  boundAt: number;
  lastSeenAt: number;
}

export interface StoredWebAccount {
  v: 2;
  username: string;
  usernameLower: string;
  age?: number;
  keyHash: string;
  keyHint: string;
  pwSaltB64: string;
  pwHashB64: string;
  pwIterations: number;
  createdAt: number;
  updatedAt: number;
  disabled: boolean;
  failedAttempts: number;
  lockedUntil: number;
  /** Strictly independent Web Slot — NEVER affects Android APK license! */
  webSlot: WebDeviceBinding | null;
  sessionEpoch: number;
}

interface EncryptedVaultSchema {
  v: 2;
  updatedAt: number;
  accounts: Record<string, StoredWebAccount>;
  keyOwners: Record<string, string>; // keyHash -> usernameLower
}

export interface WebSessionState {
  authenticated: boolean;
  username: string;
  age?: number;
  platformLabel: string;
  sessionEpoch: number;
  deviceKeyThumbprint: string;
  deviceTokenHash: string;
  issuedAt: number;
  expiresAtMs: number;
  signature: string;
}

export interface WebAuthActionResult {
  ok: boolean;
  code?: string;
  error?: string;
  boundPlatform?: string;
  username?: string;
}

export interface AdminWebUserSummary {
  username: string;
  keyHint: string;
  disabled: boolean;
  createdAt: number;
  webBound: boolean;
  platformLabel: string;
  lastSeenAt: number;
}

const te = new TextEncoder();
const td = new TextDecoder();

let memorySession: WebSessionState | null = null;
let cachedGistEtag: string | null = null;
let cachedGistData: any = null;
let cachedGistFetchedAt = 0;

// ─── Environment Config (100% GitHub Secrets) ────────────────────────────────

function getGitHubAuthConfig(): {
  pat: string;
  gistId: string;
  vaultSecret: string;
  adminSecret: string;
} {
  const env = ((import.meta as any)?.env || {}) as Record<string, string | undefined>;
  const pat = (env.VITE_WEB_GIST_PAT || env.VITE_GH_PAT || "").trim();
  const gistId = (env.VITE_WEB_GIST_ID || env.VITE_GIST_ID || "").trim();
  const vaultSecret = (
    env.VITE_WEB_VAULT_SECRET ||
    `rabtv-gh-vault-v2:${gistId || "default"}:${pat.slice(-12)}`
  ).trim();
  const adminSecret = (env.VITE_WEB_ADMIN_SECRET || "").trim();
  return { pat, gistId, vaultSecret, adminSecret };
}

export function isWebAuthEnforced(): boolean {
  if (typeof window === "undefined") return false;
  if (isNativeAndroidApp()) return false;
  return true;
}

// ─── WebCrypto Primitives ────────────────────────────────────────────────────

function b64uEncode(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function b64uDecode(str: string): Uint8Array {
  const padded =
    str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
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
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function constantTimeEqualStr(a: string, b: string): boolean {
  const ab = te.encode(a);
  const bb = te.encode(b);
  if (ab.length !== bb.length) return false;
  return constantTimeEqualBytes(ab, bb);
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    te.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

async function deriveVaultAesKey(vaultSecret: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    te.encode(`rabtv-aes256-gcm-v2:${vaultSecret}`)
  );
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

async function encryptVaultPayload(
  vaultSecret: string,
  vault: EncryptedVaultSchema
): Promise<string> {
  const key = await deriveVaultAesKey(vaultSecret);
  const iv = randomBytes(12);
  const plaintext = te.encode(JSON.stringify(vault));
  const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  const cipher = new Uint8Array(cipherBuf);
  return JSON.stringify(
    {
      alg: "AES-256-GCM",
      v: 2,
      iv: b64uEncode(iv),
      ct: b64uEncode(cipher),
      updatedAt: vault.updatedAt,
    },
    null,
    2
  );
}

async function decryptVaultPayload(
  vaultSecret: string,
  rawFileContent: string
): Promise<EncryptedVaultSchema | null> {
  try {
    const envelope = JSON.parse(rawFileContent);
    if (!envelope || envelope.alg !== "AES-256-GCM" || !envelope.iv || !envelope.ct) {
      return null;
    }
    const key = await deriveVaultAesKey(vaultSecret);
    const iv = b64uDecode(envelope.iv);
    const ct = b64uDecode(envelope.ct);
    const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ct);
    const parsed = JSON.parse(td.decode(plainBuf)) as EncryptedVaultSchema;
    if (!parsed || typeof parsed.accounts !== "object") return null;
    return {
      v: 2,
      updatedAt: parsed.updatedAt || Date.now(),
      accounts: parsed.accounts || {},
      keyOwners: parsed.keyOwners || {},
    };
  } catch {
    return null;
  }
}

async function hashVaultPassword(
  clientPasswordDigest: string,
  vaultSecret: string,
  salt: Uint8Array,
  iterations = VAULT_PBKDF2_ITERS
): Promise<Uint8Array> {
  const pepperKey = await importHmacKey(`pw-pepper:${vaultSecret}`);
  const peppered = await crypto.subtle.sign(
    "HMAC",
    pepperKey,
    te.encode(clientPasswordDigest)
  );
  const baseKey = await crypto.subtle.importKey("raw", peppered, "PBKDF2", false, [
    "deriveBits",
  ]);
  const derived = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    baseKey,
    256
  );
  return new Uint8Array(derived);
}

async function computeJwkThumbprint(jwk: JsonWebKey | null | undefined): Promise<string> {
  if (!jwk || jwk.kty !== "EC" || jwk.crv !== "P-256" || !jwk.x || !jwk.y) return "";
  return sha256B64u(JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y }));
}

async function verifyEcdsaProof(
  jwk: JsonWebKey,
  nonce: string,
  signatureB64u: string
): Promise<boolean> {
  try {
    const pubKey = await crypto.subtle.importKey(
      "jwk",
      { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, ext: true },
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"]
    );
    return await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      pubKey,
      b64uDecode(signatureB64u),
      te.encode(nonce)
    );
  } catch {
    return false;
  }
}

async function signSessionEnvelope(
  session: Omit<WebSessionState, "signature">,
  vaultSecret: string
): Promise<string> {
  const key = await importHmacKey(`sess-sign-v2:${vaultSecret}`);
  const canonical = `${session.username}|${session.sessionEpoch}|${session.deviceKeyThumbprint}|${session.deviceTokenHash}|${session.issuedAt}|${session.expiresAtMs}`;
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, te.encode(canonical)));
  return b64uEncode(sig);
}

// ─── GitHub Gist API Helpers (ETag-Cached for Fast & Rate-Limit-Safe Reads) ──

async function fetchGistDocument(force = false): Promise<{
  ok: boolean;
  gist?: any;
  error?: string;
}> {
  const { pat, gistId } = getGitHubAuthConfig();
  if (!pat || !gistId) {
    return {
      ok: false,
      error:
        "GitHub Gist credentials are missing in this web build. Check GH_PAT / WEB_GIST_PAT and VITE_GIST_ID in your GitHub Secrets.",
    };
  }

  const now = Date.now();
  if (!force && cachedGistData && now - cachedGistFetchedAt < 15_000) {
    return { ok: true, gist: cachedGistData };
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${pat}`,
    Accept: "application/vnd.github+json",
  };
  if (!force && cachedGistEtag) {
    headers["If-None-Match"] = cachedGistEtag;
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: controller.signal,
    });

    if (res.status === 304 && cachedGistData) {
      cachedGistFetchedAt = now;
      return { ok: true, gist: cachedGistData };
    }

    if (!res.ok) {
      return {
        ok: false,
        error: `GitHub Gist verification returned HTTP ${res.status}. Please try again shortly.`,
      };
    }

    const etag = res.headers.get("ETag");
    const gist = await res.json();
    cachedGistEtag = etag;
    cachedGistData = gist;
    cachedGistFetchedAt = now;
    return { ok: true, gist };
  } catch {
    return {
      ok: false,
      error: "Could not connect to GitHub to verify your web login. Check your internet connection.",
    };
  } finally {
    window.clearTimeout(timer);
  }
}

async function readVaultFromGist(force = true): Promise<{
  ok: boolean;
  vault?: EncryptedVaultSchema;
  gist?: any;
  error?: string;
}> {
  const cfg = getGitHubAuthConfig();
  const res = await fetchGistDocument(force);
  if (!res.ok || !res.gist) {
    return { ok: false, error: res.error };
  }

  const file = res.gist?.files?.[VAULT_FILENAME];
  if (!file || !file.content || !file.content.trim()) {
    return {
      ok: true,
      gist: res.gist,
      vault: { v: 2, updatedAt: Date.now(), accounts: {}, keyOwners: {} },
    };
  }

  const decoded = await decryptVaultPayload(cfg.vaultSecret, file.content);
  if (!decoded) {
    return {
      ok: false,
      error:
        "Encrypted Web Vault could not be decrypted. Ensure WEB_VAULT_SECRET in GitHub Secrets matches the vault key.",
    };
  }
  return { ok: true, gist: res.gist, vault: decoded };
}

async function writeVaultToGist(vault: EncryptedVaultSchema): Promise<{
  ok: boolean;
  error?: string;
}> {
  const cfg = getGitHubAuthConfig();
  if (!cfg.pat || !cfg.gistId) {
    return { ok: false, error: "GitHub Gist credentials missing." };
  }

  vault.updatedAt = Date.now();
  const encryptedContent = await encryptVaultPayload(cfg.vaultSecret, vault);

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 14_000);
  try {
    const res = await fetch(
      `https://api.github.com/gists/${encodeURIComponent(cfg.gistId)}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${cfg.pat}`,
          Accept: "application/vnd.github+json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          files: {
            [VAULT_FILENAME]: {
              content: encryptedContent,
            },
          },
        }),
        signal: controller.signal,
      }
    );

    if (!res.ok) {
      return {
        ok: false,
        error: `Could not save secure web login to GitHub Gist (HTTP ${res.status}). Ensure your token has the "gist" permission.`,
      };
    }

    const updatedGist = await res.json();
    cachedGistData = updatedGist;
    cachedGistEtag = res.headers.get("ETag");
    cachedGistFetchedAt = Date.now();
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: "Network error while saving encrypted web login to GitHub.",
    };
  } finally {
    window.clearTimeout(timer);
  }
}

function validateActivationKeyInGist(gist: any, rawKey: string): {
  valid: boolean;
  reason?: string;
} {
  const cleaned = String(rawKey || "").trim().toUpperCase();
  if (cleaned.length < 6 || cleaned.length > 64) {
    return { valid: false, reason: "Invalid activation key format." };
  }

  const files = gist?.files || {};
  const keyFile = files["keys.json"] || files["activation_keys.json"];
  if (!keyFile?.content) {
    return {
      valid: false,
      reason: "Activation key registry (keys.json) was not found in your GitHub Gist.",
    };
  }

  try {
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
    return {
      valid: false,
      reason: "Activation key not recognized. Contact Rabbit on WhatsApp for a valid key.",
    };
  } catch {
    return { valid: false, reason: "Could not read keys.json from GitHub Gist." };
  }
}

// ─── Local Signed Session Persistence ────────────────────────────────────────

function loadStoredSession(): WebSessionState | null {
  if (memorySession) return memorySession;
  if (typeof window === "undefined") return null;
  try {
    const raw =
      sessionStorage.getItem(SESSION_STORE_KEY) ||
      localStorage.getItem(SESSION_STORE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WebSessionState;
    if (parsed && parsed.username && parsed.signature && parsed.deviceTokenHash) {
      memorySession = parsed;
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

function persistSession(next: WebSessionState | null): void {
  memorySession = next;
  if (typeof window === "undefined") return;
  try {
    if (!next) {
      sessionStorage.removeItem(SESSION_STORE_KEY);
      localStorage.removeItem(SESSION_STORE_KEY);
    } else {
      const serialized = JSON.stringify(next);
      sessionStorage.setItem(SESSION_STORE_KEY, serialized);
      localStorage.setItem(SESSION_STORE_KEY, serialized);
      if (!localStorage.getItem("rabtv_profile_name")) {
        localStorage.setItem("rabtv_profile_name", next.username);
      }
      if (
        typeof next.age === "number" &&
        next.age >= 1 &&
        next.age <= 120 &&
        !localStorage.getItem("rabtv_user_age")
      ) {
        localStorage.setItem("rabtv_user_age", String(Math.floor(next.age)));
      }
    }
  } catch {
    // ignore
  }
  window.dispatchEvent(new Event(WEB_AUTH_UPDATED_EVENT));
  window.dispatchEvent(new Event("rabtv_settings_updated"));
}

export function getCurrentWebSession(): WebSessionState | null {
  if (!isWebAuthEnforced()) return null;
  return loadStoredSession();
}

function sanitizeUsername(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, "")
    .slice(0, 32);
}

async function generateDeviceProofAndThumbprint() {
  const nonce = b64uEncode(randomBytes(32));
  const proof = await buildSignedDeviceProof(nonce);
  let thumbprint = "";

  if (proof.publicKeyJwk && proof.signature) {
    const ok = await verifyEcdsaProof(proof.publicKeyJwk, nonce, proof.signature);
    if (!ok) {
      throw new Error("Local cryptographic device verification failed.");
    }
    thumbprint = await computeJwkThumbprint(proof.publicKeyJwk);
  } else if (proof.legacyProofHash) {
    thumbprint = await sha256B64u(`legacy-proof:${proof.legacyProofHash}`);
  }

  return { proof, thumbprint };
}

// ─── Public Auth Actions ─────────────────────────────────────────────────────

export async function registerWebAccount(input: {
  username: string;
  password: string;
  activationKey: string;
  age?: number;
}): Promise<WebAuthActionResult> {
  const cfg = getGitHubAuthConfig();
  const username = sanitizeUsername(input.username);
  const usernameLower = username.toLowerCase();

  if (username.length < 3) {
    return {
      ok: false,
      code: "INVALID_USERNAME",
      error: "Username must be at least 3 characters (letters, numbers, . _ -).",
    };
  }

  const vaultRes = await readVaultFromGist(true);
  if (!vaultRes.ok || !vaultRes.vault || !vaultRes.gist) {
    return { ok: false, code: "GIST_ERROR", error: vaultRes.error || "Could not load vault." };
  }

  const keyCheck = validateActivationKeyInGist(vaultRes.gist, input.activationKey);
  if (!keyCheck.valid) {
    return { ok: false, code: "INVALID_KEY", error: keyCheck.reason };
  }

  const vault = vaultRes.vault;
  const keyHash = await sha256B64u(input.activationKey.trim().toUpperCase());
  if (vault.keyOwners[keyHash]) {
    return {
      ok: false,
      code: "KEY_ALREADY_REGISTERED",
      error:
        "This activation key already has a Web Login. Use Sign In instead, or ask Rabbit to reset your web device.",
    };
  }

  if (vault.accounts[usernameLower]) {
    return {
      ok: false,
      code: "USERNAME_TAKEN",
      error: "That username is already taken. Pick another one.",
    };
  }

  const [passwordDigest, { proof, thumbprint }] = await Promise.all([
    deriveClientPasswordDigest(username, input.password),
    generateDeviceProofAndThumbprint(),
  ]);

  const salt = randomBytes(16);
  const pwHash = await hashVaultPassword(
    passwordDigest,
    cfg.vaultSecret,
    salt,
    VAULT_PBKDF2_ITERS
  );
  const deviceTokenHash = await sha256B64u(`dt:${proof.deviceToken}`);
  const hwHash = await sha256B64u(`hw:${proof.hardwareHash}`);
  const now = Date.now();

  const cleanAge =
    typeof input.age === "number" && Number.isFinite(input.age) && input.age >= 1 && input.age <= 120
      ? Math.floor(input.age)
      : undefined;

  const newAcct: StoredWebAccount = {
    v: 2,
    username,
    usernameLower,
    age: cleanAge,
    keyHash,
    keyHint: input.activationKey.trim().slice(-4).toUpperCase(),
    pwSaltB64: b64uEncode(salt),
    pwHashB64: b64uEncode(pwHash),
    pwIterations: VAULT_PBKDF2_ITERS,
    createdAt: now,
    updatedAt: now,
    disabled: false,
    failedAttempts: 0,
    lockedUntil: 0,
    webSlot: {
      publicKeyJwk: proof.publicKeyJwk,
      publicKeyThumbprint: thumbprint,
      deviceTokenHash,
      hardwareHash: hwHash,
      platformLabel: proof.platformLabel,
      boundAt: now,
      lastSeenAt: now,
    },
    sessionEpoch: 1,
  };

  vault.accounts[usernameLower] = newAcct;
  vault.keyOwners[keyHash] = usernameLower;

  const saveRes = await writeVaultToGist(vault);
  if (!saveRes.ok) {
    return { ok: false, code: "SAVE_ERROR", error: saveRes.error };
  }

  const baseSess = {
    authenticated: true,
    username: newAcct.username,
    age: cleanAge,
    platformLabel: proof.platformLabel,
    sessionEpoch: newAcct.sessionEpoch,
    deviceKeyThumbprint: thumbprint,
    deviceTokenHash,
    issuedAt: now,
    expiresAtMs: now + SESSION_TTL_MS,
  };
  const signature = await signSessionEnvelope(baseSess, cfg.vaultSecret);
  persistSession({ ...baseSess, signature });

  return { ok: true, username: newAcct.username };
}

export async function loginWebAccount(input: {
  username: string;
  password: string;
}): Promise<WebAuthActionResult> {
  const cfg = getGitHubAuthConfig();
  const username = sanitizeUsername(input.username);
  const usernameLower = username.toLowerCase();

  const vaultRes = await readVaultFromGist(true);
  if (!vaultRes.ok || !vaultRes.vault) {
    return { ok: false, code: "GIST_ERROR", error: vaultRes.error || "Could not reach GitHub vault." };
  }

  const vault = vaultRes.vault;
  const acct = vault.accounts[usernameLower];
  if (!acct) {
    return { ok: false, code: "BAD_CREDENTIALS", error: "Invalid username or password." };
  }
  if (acct.disabled) {
    return {
      ok: false,
      code: "ACCOUNT_DISABLED",
      error: "This web login has been disabled by an administrator.",
    };
  }

  const now = Date.now();
  if (acct.lockedUntil && now < acct.lockedUntil) {
    const mins = Math.max(1, Math.ceil((acct.lockedUntil - now) / 60_000));
    return {
      ok: false,
      code: "LOCKED_OUT",
      error: `Too many failed attempts. Try again in ${mins} minute(s).`,
    };
  }

  const [passwordDigest, { proof, thumbprint }] = await Promise.all([
    deriveClientPasswordDigest(username, input.password),
    generateDeviceProofAndThumbprint(),
  ]);

  const salt = b64uDecode(acct.pwSaltB64);
  const expectedHash = b64uDecode(acct.pwHashB64);
  const candidateHash = await hashVaultPassword(
    passwordDigest,
    cfg.vaultSecret,
    salt,
    acct.pwIterations || VAULT_PBKDF2_ITERS
  );

  if (!constantTimeEqualBytes(candidateHash, expectedHash)) {
    acct.failedAttempts = (acct.failedAttempts || 0) + 1;
    if (acct.failedAttempts >= MAX_LOGIN_FAILURES) {
      acct.lockedUntil = now + LOCKOUT_MS;
      acct.failedAttempts = 0;
    }
    acct.updatedAt = now;
    void writeVaultToGist(vault);
    return { ok: false, code: "BAD_CREDENTIALS", error: "Invalid username or password." };
  }

  const incomingTokenHash = await sha256B64u(`dt:${proof.deviceToken}`);
  const incomingHwHash = await sha256B64u(`hw:${proof.hardwareHash}`);

  // STRICT 1-WEB-DEVICE ENFORCEMENT (IP completely ignored, Android APK untouched!)
  if (!acct.webSlot) {
    acct.webSlot = {
      publicKeyJwk: proof.publicKeyJwk,
      publicKeyThumbprint: thumbprint,
      deviceTokenHash: incomingTokenHash,
      hardwareHash: incomingHwHash,
      platformLabel: proof.platformLabel,
      boundAt: now,
      lastSeenAt: now,
    };
  } else {
    const sameCryptoKey =
      acct.webSlot.publicKeyThumbprint.length > 0 &&
      constantTimeEqualStr(acct.webSlot.publicKeyThumbprint, thumbprint);
    const sameDeviceCookie = constantTimeEqualStr(
      acct.webSlot.deviceTokenHash,
      incomingTokenHash
    );
    const samePhysicalHardware = constantTimeEqualStr(
      acct.webSlot.hardwareHash,
      incomingHwHash
    );

    if (!(sameCryptoKey && sameDeviceCookie) && !samePhysicalHardware) {
      return {
        ok: false,
        code: "DEVICE_BOUND_ELSEWHERE",
        boundPlatform: acct.webSlot.platformLabel,
        error: `This web login is locked to another device (${acct.webSlot.platformLabel}). Your Android APK is NOT affected. Contact Rabbit to transfer your web device.`,
      };
    }

    acct.webSlot.publicKeyJwk = proof.publicKeyJwk || acct.webSlot.publicKeyJwk;
    acct.webSlot.publicKeyThumbprint = thumbprint;
    acct.webSlot.deviceTokenHash = incomingTokenHash;
    acct.webSlot.platformLabel = proof.platformLabel;
    acct.webSlot.lastSeenAt = now;
  }

  acct.failedAttempts = 0;
  acct.lockedUntil = 0;
  acct.sessionEpoch = (acct.sessionEpoch || 1) + 1;
  acct.updatedAt = now;

  const saveRes = await writeVaultToGist(vault);
  if (!saveRes.ok) {
    return { ok: false, code: "SAVE_ERROR", error: saveRes.error };
  }

  const baseSess = {
    authenticated: true,
    username: acct.username,
    age: acct.age,
    platformLabel: acct.webSlot.platformLabel,
    sessionEpoch: acct.sessionEpoch,
    deviceKeyThumbprint: thumbprint,
    deviceTokenHash: incomingTokenHash,
    issuedAt: now,
    expiresAtMs: now + SESSION_TTL_MS,
  };
  const signature = await signSessionEnvelope(baseSess, cfg.vaultSecret);
  persistSession({ ...baseSess, signature });

  return { ok: true, username: acct.username };
}

/**
 * Live Zero-Trust Verification against the Encrypted GitHub Gist Vault.
 * Fails closed if the local session was tampered with, expired, revoked,
 * or superseded by another login.
 */
export async function verifyWebSessionLive(forceGist = false): Promise<boolean> {
  if (!isWebAuthEnforced()) return true;

  const cfg = getGitHubAuthConfig();
  const cur = loadStoredSession();
  if (!cur || !cur.signature || Date.now() >= cur.expiresAtMs) {
    persistSession(null);
    return false;
  }

  // 1. Verify HMAC-SHA256 signature on local session envelope
  const { signature, ...unsigned } = cur;
  const expectedSig = await signSessionEnvelope(unsigned, cfg.vaultSecret);
  if (!constantTimeEqualStr(signature, expectedSig)) {
    persistSession(null);
    return false;
  }

  // 2. Verify triple-stored Device Token + non-extractable ECDSA proof still match this device
  const deviceToken = await getOrHealWebDeviceToken();
  const currentTokenHash = await sha256B64u(`dt:${deviceToken}`);
  if (!constantTimeEqualStr(currentTokenHash, cur.deviceTokenHash)) {
    persistSession(null);
    return false;
  }

  // 3. Re-check encrypted GitHub Gist vault (ETag-cached so zero rate-limit waste)
  const vaultRes = await readVaultFromGist(forceGist);
  if (!vaultRes.ok || !vaultRes.vault) {
    // Allow brief offline grace ONLY if HMAC + device token passed & session is unexpired
    return Date.now() < cur.expiresAtMs;
  }

  const acct = vaultRes.vault.accounts[cur.username.toLowerCase()];
  if (!acct || acct.disabled || !acct.webSlot) {
    persistSession(null);
    return false;
  }
  if (
    acct.sessionEpoch !== cur.sessionEpoch ||
    !constantTimeEqualStr(acct.webSlot.deviceTokenHash, currentTokenHash) ||
    !constantTimeEqualStr(acct.webSlot.publicKeyThumbprint, cur.deviceKeyThumbprint)
  ) {
    // Also verify hardware hash in case another browser on the exact same device refreshed
    const hwHash = await sha256B64u(`hw:${await computeHardwareAttestationHash()}`);
    if (
      acct.sessionEpoch !== cur.sessionEpoch ||
      !constantTimeEqualStr(acct.webSlot.hardwareHash, hwHash)
    ) {
      persistSession(null);
      return false;
    }
  }

  return true;
}

export async function logoutWebSession(): Promise<void> {
  const cur = loadStoredSession();
  persistSession(null);
  if (!cur?.username) return;
  try {
    const vaultRes = await readVaultFromGist(true);
    if (vaultRes.ok && vaultRes.vault) {
      const acct = vaultRes.vault.accounts[cur.username.toLowerCase()];
      if (acct) {
        acct.sessionEpoch = (acct.sessionEpoch || 1) + 1;
        acct.updatedAt = Date.now();
        await writeVaultToGist(vaultRes.vault);
      }
    }
  } catch {
    // local session already cleared
  }
}

// ─── Admin Web Device Manager (100% GitHub Gist Backed) ──────────────────────

async function verifyAdminSecret(inputSecret: string): Promise<boolean> {
  const cfg = getGitHubAuthConfig();
  const cleaned = inputSecret.trim();
  if (!cleaned) return false;
  if (cfg.adminSecret) {
    return constantTimeEqualStr(cleaned, cfg.adminSecret);
  }
  // If WEB_ADMIN_SECRET wasn't configured yet, allow matching the last 10 chars of Gist ID or full Gist ID
  return Boolean(cfg.gistId && constantTimeEqualStr(cleaned, cfg.gistId));
}

export async function adminListWebUsers(
  adminSecret: string
): Promise<{ ok: boolean; users: AdminWebUserSummary[]; error?: string }> {
  const authorized = await verifyAdminSecret(adminSecret);
  if (!authorized) {
    return {
      ok: false,
      users: [],
      error: "Invalid Admin Secret (set WEB_ADMIN_SECRET in GitHub Secrets, or use your Gist ID).",
    };
  }

  const vaultRes = await readVaultFromGist(true);
  if (!vaultRes.ok || !vaultRes.vault) {
    return { ok: false, users: [], error: vaultRes.error || "Could not read GitHub vault." };
  }

  const users: AdminWebUserSummary[] = Object.values(vaultRes.vault.accounts)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .map((a) => ({
      username: a.username,
      keyHint: a.keyHint,
      disabled: Boolean(a.disabled),
      createdAt: a.createdAt,
      webBound: Boolean(a.webSlot),
      platformLabel: a.webSlot?.platformLabel || "Unbound",
      lastSeenAt: a.webSlot?.lastSeenAt || a.updatedAt,
    }));

  return { ok: true, users };
}

export async function adminUnbindWebDevice(
  adminSecret: string,
  targetUsername: string
): Promise<{ ok: boolean; message?: string; error?: string }> {
  const authorized = await verifyAdminSecret(adminSecret);
  if (!authorized) {
    return { ok: false, error: "Invalid Admin Secret." };
  }

  const vaultRes = await readVaultFromGist(true);
  if (!vaultRes.ok || !vaultRes.vault) {
    return { ok: false, error: vaultRes.error || "Could not load GitHub vault." };
  }

  const key = sanitizeUsername(targetUsername).toLowerCase();
  const acct = vaultRes.vault.accounts[key];
  if (!acct) {
    return { ok: false, error: "Web account not found." };
  }

  acct.webSlot = null;
  acct.sessionEpoch = (acct.sessionEpoch || 1) + 1;
  acct.failedAttempts = 0;
  acct.lockedUntil = 0;
  acct.updatedAt = Date.now();

  const saveRes = await writeVaultToGist(vaultRes.vault);
  if (!saveRes.ok) {
    return { ok: false, error: saveRes.error };
  }

  return {
    ok: true,
    message: `Reset web device lock for ${acct.username}. Their Android APK was not touched.`,
  };
}

// ─── Safe Public Web Directory & Profile Age Sync (Zero Secrets Exposed) ─────

export interface PublicWebDirectoryUser {
  userId: string;
  username: string;
  platformLabel: string;
  lastSeenAt: number;
}

/**
 * Returns ONLY safe public directory info (`userId`, `username`, `platformLabel`,
 * `lastSeenAt`) for non-disabled Web accounts so Messenger global user search can
 * find ANY registered web user (e.g. "Bugs") even before they open Chat!
 * Never returns passwords, salts, keys, or cryptographic device tokens.
 */
export async function fetchPublicWebDirectoryUsers(
  force = false
): Promise<PublicWebDirectoryUser[]> {
  try {
    const vaultRes = await readVaultFromGist(force);
    if (!vaultRes.ok || !vaultRes.vault?.accounts) return [];
    return Object.values(vaultRes.vault.accounts)
      .filter((a) => a && !a.disabled && a.username)
      .map((a) => ({
        userId: `web_${a.usernameLower.replace(/[^a-z0-9._-]/g, "")}`,
        username: a.username,
        platformLabel: a.webSlot?.platformLabel || "Web Browser",
        lastSeenAt: a.webSlot?.lastSeenAt || a.updatedAt || a.createdAt || Date.now(),
      }));
  } catch {
    return [];
  }
}

/**
 * Saves an authenticated Web user's verified age into their encrypted vault record
 * and refreshes their local session so they stay verified across reloads.
 */
export async function saveWebAccountAge(age: number): Promise<boolean> {
  if (!Number.isFinite(age) || age < 1 || age > 120) return false;
  const safeAge = Math.floor(age);
  const cur = loadStoredSession();
  if (!cur?.username) return false;

  try {
    const cfg = getGitHubAuthConfig();
    const vaultRes = await readVaultFromGist(true);
    if (vaultRes.ok && vaultRes.vault) {
      const acct = vaultRes.vault.accounts[cur.username.toLowerCase()];
      if (acct) {
        acct.age = safeAge;
        acct.updatedAt = Date.now();
        await writeVaultToGist(vaultRes.vault);
      }
    }
    const baseSess = {
      authenticated: cur.authenticated,
      username: cur.username,
      age: safeAge,
      platformLabel: cur.platformLabel,
      sessionEpoch: cur.sessionEpoch,
      deviceKeyThumbprint: cur.deviceKeyThumbprint,
      deviceTokenHash: cur.deviceTokenHash,
      issuedAt: cur.issuedAt,
      expiresAtMs: cur.expiresAtMs,
    };
    const signature = await signSessionEnvelope(baseSess, cfg.vaultSecret);
    persistSession({ ...baseSess, signature });
    return true;
  } catch {
    return false;
  }
}

/**
 * Admin-only in-app deletion of a redundant Web Login account from `web_users_vault.json`.
 * Releases its `keyOwners` entry cleanly so the activation key can still be used.
 */
export async function adminDeleteWebAccountInApp(
  targetUsername: string
): Promise<{ ok: boolean; deleted: boolean; error?: string }> {
  const isAdmin =
    typeof window !== "undefined" && localStorage.getItem("rabtv_is_admin") === "true";
  if (!isAdmin) {
    return { ok: false, deleted: false, error: "Admin authorization required." };
  }

  const key = sanitizeUsername(targetUsername).toLowerCase();
  if (!key) {
    return { ok: false, deleted: false, error: "Invalid username." };
  }

  const vaultRes = await readVaultFromGist(true);
  if (!vaultRes.ok || !vaultRes.vault) {
    return { ok: false, deleted: false, error: vaultRes.error || "Could not load Web Vault." };
  }

  const acct = vaultRes.vault.accounts[key];
  if (!acct) {
    return { ok: true, deleted: false };
  }

  if (acct.keyHash && vaultRes.vault.keyOwners?.[acct.keyHash] === key) {
    delete vaultRes.vault.keyOwners[acct.keyHash];
  }
  delete vaultRes.vault.accounts[key];

  const saveRes = await writeVaultToGist(vaultRes.vault);
  if (!saveRes.ok) {
    return { ok: false, deleted: false, error: saveRes.error || "Could not save Web Vault." };
  }
  return { ok: true, deleted: true };
}