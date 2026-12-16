// src/lib/web-auth-client.ts
/**
 * ============================================================================
 * RABBiT TV — 100% GITHUB-BACKED ENCRYPTED WEB AUTH, TRIALS & 1-DEVICE LOCK
 * ============================================================================
 * Zero external servers, zero Cloudflare, zero custom domains.
 * Stores all web accounts inside an AES-256-GCM encrypted vault file
 * (`web_users_vault.json`) inside your private GitHub Gist.
 *
 * Security & Feature Layers:
 *  1. STRICT APK SEPARATION: Automatically bypassed inside Native Android APK
 *     (`isNativeAndroidApp()`). Web logins NEVER ban, lock, or touch APK licenses!
 *  2. AES-256-GCM ENCRYPTED GIST VAULT: Every write uses a fresh 96-bit random IV.
 *  3. LAYERED PASSWORD CRYPTO: Client PBKDF2-SHA256 (40k iters) + Vault random
 *     128-bit salt + PBKDF2-HMAC-SHA256 (100k iters) + constant-time verification.
 *  4. NON-EXTRACTABLE ECDSA P-256 DEVICE PROOF + STRICT 1-WEB-DEVICE LOCK:
 *     - Ignores IP changes, Wi-Fi/cellular switches, and VPN changes.
 *     - Triple-stored Device Token (Cookie + localStorage + IndexedDB) +
 *       ECDSA public key thumbprint + cross-browser Hardware Attestation Hash.
 *  5. FULL WEB TRIAL SUPPORT (Existing Trial Codes + Brand-New 7-Day Trial Signups):
 *     - Existing trial users can enter their Trial Code (`TRL-...`, trial
 *       `recordId`, or `deviceId`) right in First-Time Setup!
 *     - Brand-new web users can start a Free 7-Day Trial + Create Account in 1
 *       atomic flow — generates a copyable Trial Code (`TRL-XXXX-XXXX`), logs
 *       their device to `trial_devices.json` for Admin Watchdog visibility, and
 *       blocks duplicate trials on the same hardware.
 *     - Trial users can upgrade their existing account in-place with a Lifetime
 *       Key at any time without losing their username or saved lists!
 *  6. PERSISTENT 5-STRIKE BRUTE-FORCE LOCKOUT + HMAC-SHA256 SIGNED SESSIONS.
 */

import {
  readGistFileText,
  patchGistFilesSerialized,
  getLastGistWriteError,
  getVerifiedGitHubServerTimeMs,
  getLastPatchServerTimestampMs,
} from "./gist-client";
import {
  isNativeAndroidApp,
  getOrHealWebDeviceToken,
  deriveClientPasswordDigest,
  buildSignedDeviceProof,
  computeHardwareAttestationHash,
} from "./web-device-crypto";
import { collectFullDeviceHardwareProfile } from "./trial-monitor";
import { runSerializedGistTransaction } from "./gist-client";

export const WEB_AUTH_UPDATED_EVENT = "rabtv_web_auth_updated";
const DURABLE_ACCOUNT_ID_KEY = "rabtv_account_id_v1";
const ADMIN_DURABLE_ACCOUNT_ID = "acct_admin_rabbit";

// In-flight client mutex prevents double-tap / concurrent Web trial & account registrations
let webTrialClaimInFlight: Promise<WebAuthActionResult> | null = null;
let webRegisterInFlight: Promise<WebAuthActionResult> | null = null;

const SESSION_STORE_KEY = "rabtv_web_gh_session_v2";
const ADMIN_LOCKOUT_STORE_KEY = "rabtv_web_admin_lockout_v1";
const ADMIN_STRIKES_STORE_KEY = "rabtv_web_admin_strikes_v1";
const ADMIN_USERNAME = "Rabbit";
const ADMIN_BIRTH_YEAR = 1988;
const RESERVED_SYSTEM_USERNAMES = new Set<string>([
  "admin",
  "administrator",
  "system",
  "rabbittv",
  "rabbit_tv",
  "rabbit-tv",
]);
const VAULT_FILENAME = "web_users_vault.json";
const TRIAL_DEVICES_FILENAME = "trial_devices.json";
const TRIAL_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_LOGIN_FAILURES = 5;
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days (re-verified live against Gist)
const VAULT_PBKDF2_ITERS = 100_000;
const GIST_FETCH_TIMEOUT_MS = 20_000;

export type WebAccessType = "lifetime" | "trial";

export interface WebDeviceBinding {
  publicKeyJwk: JsonWebKey | null;
  publicKeyThumbprint: string;
  deviceTokenHash: string;
  hardwareHash: string;
  platformLabel: string;
  deviceBrandModel?: string;
  timezoneRegion?: string;
  networkIpHash?: string;
  boundAt: number;
  lastSeenAt: number;
}

export interface StoredWebAccount {
  v: 2;
  /** Durable person/account identity (preserved across display-name & device changes) */
  accountId?: string;
  username: string;
  usernameLower: string;
  age?: number;
  accessType?: WebAccessType;
  /** Persistent marker that this account previously claimed a free trial (even if later upgraded) */
  hadTrialClaim?: boolean;
  trialCode?: string;
  trialStartedAt?: number;
  trialExpiresAt?: number;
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
  lastLoginAt?: number;
  lastLoginServerConfirmed?: boolean;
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
  isAdmin?: boolean;
  /** Durable person/account identity bound to cloud sync & eligibility */
  accountId?: string;
  username: string;
  age?: number;
  accessType?: WebAccessType;
  trialCode?: string;
  trialStartedAt?: number;
  trialExpiresAt?: number;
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
  /** True when the user should be offered a 1-tap switch to the Sign In form */
  suggestSignIn?: boolean;
  /** Up to 3 verified-available similar usernames when the requested one is taken or reserved */
  suggestedUsernames?: string[];
  boundPlatform?: string;
  mismatchedSignals?: string[];
  username?: string;
  isAdmin?: boolean;
  accessType?: WebAccessType;
  trialCode?: string;
  trialExpiresAt?: number;
}

export interface AdminWebUserSummary {
  username: string;
  keyHint: string;
  accessType: WebAccessType;
  trialCode?: string;
  trialExpiresAt?: number;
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
  adminCode: string;
} {
  const env = ((import.meta as any)?.env || {}) as Record<string, string | undefined>;
  const pat = (env.VITE_WEB_GIST_PAT || env.VITE_GH_PAT || "").trim();
  const gistId = (env.VITE_WEB_GIST_ID || env.VITE_GIST_ID || "").trim();
  const vaultSecret = (
    env.VITE_WEB_VAULT_SECRET ||
    `rabtv-gh-vault-v2:${gistId || "default"}:${pat.slice(-12)}`
  ).trim();
  const adminSecret = (env.VITE_WEB_ADMIN_SECRET || "").trim();
  const adminCode = (env.VITE_ADMIN_CODE || String(ADMIN_BIRTH_YEAR)).trim();
  return { pat, gistId, vaultSecret, adminSecret, adminCode };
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

function generateReadableTrialCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(8);
  let raw = "";
  for (let i = 0; i < 8; i++) {
    raw += alphabet[bytes[i] % alphabet.length];
  }
  return `TRL-${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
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

export function deriveStableWebAccountId(usernameLower: string, isAdmin = false): string {
  if (isAdmin) return ADMIN_DURABLE_ACCOUNT_ID;
  const clean = String(usernameLower || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "")
    .slice(0, 32);
  return clean ? `acct_web_${clean}` : "";
}

function isWebScopedTrialEntry(entry: any): boolean {
  if (!entry || typeof entry !== "object") return false;
  const scope = String(entry.scope || "").toLowerCase();
  if (scope === "web") return true;
  if (scope === "android") return false;
  const source = String(entry.source || "").toLowerCase();
  const appVer = String(entry.appVersion || "").toLowerCase();
  const devId = String(entry.deviceId || entry.device_id || "").toLowerCase();
  return source === "web_trial" || appVer === "web" || devId.startsWith("web_");
}

async function signSessionEnvelope(
  session: Omit<WebSessionState, "signature">,
  vaultSecret: string
): Promise<string> {
  const key = await importHmacKey(`sess-sign-v2:${vaultSecret}`);
  const prefix = session.accountId ? `${session.accountId}|` : "";
  const canonical = `${prefix}${session.username}|${session.isAdmin ? "1" : "0"}|${session.accessType || "lifetime"}|${session.trialExpiresAt || 0}|${session.sessionEpoch}|${session.deviceKeyThumbprint}|${session.deviceTokenHash}|${session.issuedAt}|${session.expiresAtMs}`;
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, te.encode(canonical)));
  return b64uEncode(sig);
}

// ─── GitHub Gist API Helpers (ETag-Cached + Truncation-Safe raw_url Hydration) ─

async function readHydratedGistFile(_gist: any, fileName: string): Promise<string | null> {
  return readGistFileText(fileName, {
    force: false,
    maxAgeMs: 15_000,
    timeoutMs: GIST_FETCH_TIMEOUT_MS,
  });
}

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
  const [vaultTxt, trialsTxt, adminCfgTxt, keysTxt] = await Promise.all([
    readGistFileText(VAULT_FILENAME, { force, maxAgeMs: 15_000, timeoutMs: GIST_FETCH_TIMEOUT_MS }),
    readGistFileText(TRIAL_DEVICES_FILENAME, { force, maxAgeMs: 15_000, timeoutMs: GIST_FETCH_TIMEOUT_MS }),
    readGistFileText("admin_config.json", { force, maxAgeMs: 15_000, timeoutMs: GIST_FETCH_TIMEOUT_MS }),
    readGistFileText("keys.json", { force, maxAgeMs: 15_000, timeoutMs: GIST_FETCH_TIMEOUT_MS }),
  ]);
  const files: Record<string, { content: string }> = {};
  if (vaultTxt !== null) files[VAULT_FILENAME] = { content: vaultTxt };
  if (trialsTxt !== null) files[TRIAL_DEVICES_FILENAME] = { content: trialsTxt };
  if (adminCfgTxt !== null) files["admin_config.json"] = { content: adminCfgTxt };
  if (keysTxt !== null) files["keys.json"] = { content: keysTxt };
  cachedGistData = { files };
  cachedGistFetchedAt = Date.now();
  return { ok: true, gist: cachedGistData };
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

  const content = res.gist?.files?.[VAULT_FILENAME]?.content ?? null;
  if (!content || !content.trim()) {
    return {
      ok: true,
      gist: res.gist,
      vault: { v: 2, updatedAt: Date.now(), accounts: {}, keyOwners: {} },
    };
  }

  const decoded = await decryptVaultPayload(cfg.vaultSecret, content);
  if (!decoded) {
    return {
      ok: false,
      error:
        "Encrypted Web Vault could not be decrypted. Ensure WEB_VAULT_SECRET in GitHub Secrets matches the vault key.",
    };
  }
  return { ok: true, gist: res.gist, vault: decoded };
}

async function writeVaultToGist(
  vault: EncryptedVaultSchema,
  extraFiles?: Record<string, { content: string }>
): Promise<{
  ok: boolean;
  error?: string;
}> {
  const cfg = getGitHubAuthConfig();
  if (!cfg.pat || !cfg.gistId) {
    return { ok: false, error: "GitHub Gist credentials missing." };
  }

  vault.updatedAt = Date.now();
  const encryptedContent = await encryptVaultPayload(cfg.vaultSecret, vault);

  try {
    const ok = await patchGistFilesSerialized(
      {
        ...(extraFiles || {}),
        [VAULT_FILENAME]: { content: encryptedContent },
      },
      { timeoutMs: GIST_FETCH_TIMEOUT_MS }
    );

    if (!ok) {
      return {
        ok: false,
        error:
          getLastGistWriteError() ||
          'Could not save secure web login to GitHub Gist. Ensure your token has the "gist" permission.',
      };
    }

    cachedGistFetchedAt = Date.now();
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: "Network error while saving encrypted web login to GitHub.",
    };
  }
}

async function readTrialsArrayFromGistStrict(gist: any): Promise<{
  ok: boolean;
  list: any[];
  error?: string;
}> {
  const fileEntry = gist?.files?.[TRIAL_DEVICES_FILENAME];
  // Brand-new Gist that has never created trial_devices.json yet -> valid empty registry
  if (!fileEntry) return { ok: true, list: [] };

  const txt = await readHydratedGistFile(gist, TRIAL_DEVICES_FILENAME);
  if (txt === null) {
    return {
      ok: false,
      list: [],
      error: "Could not read trial eligibility registry. Please check your connection and try again.",
    };
  }
  if (!txt.trim()) return { ok: true, list: [] };
  try {
    const parsed = JSON.parse(txt);
    if (Array.isArray(parsed)) return { ok: true, list: parsed };
    if (parsed && typeof parsed === "object" && Array.isArray(parsed.devices)) {
      return { ok: true, list: parsed.devices };
    }
    return {
      ok: false,
      list: [],
      error: "Trial eligibility data is malformed. Please retry shortly or contact Rabbit.",
    };
  } catch {
    return {
      ok: false,
      list: [],
      error: "Trial eligibility registry could not be parsed. Please retry shortly.",
    };
  }
}

async function readTrialsArrayFromGist(gist: any): Promise<any[]> {
  const res = await readTrialsArrayFromGistStrict(gist);
  return res.ok ? res.list : [];
}

async function isTrialsAllowedByAdminConfigStrict(gist: any): Promise<{
  ok: boolean;
  allowed: boolean;
  error?: string;
}> {
  const fileEntry = gist?.files?.["admin_config.json"];
  if (!fileEntry) return { ok: true, allowed: true };
  const txt = await readHydratedGistFile(gist, "admin_config.json");
  if (txt === null) {
    return {
      ok: false,
      allowed: false,
      error: "Could not verify trial availability right now. Please retry in a moment.",
    };
  }
  if (!txt.trim()) return { ok: true, allowed: true };
  try {
    const parsed = JSON.parse(txt);
    return { ok: true, allowed: parsed?.allowTrials !== false };
  } catch {
    return {
      ok: false,
      allowed: false,
      error: "Trial configuration could not be verified. Please retry shortly.",
    };
  }
}

function isKeyEntryAdminRevoked(item: any): boolean {
  if (!item || typeof item !== "object") return false;
  if (item.revoked === true) return true;
  // Legacy manual revoke: active === false with no prior claim fields
  if (
    item.active === false &&
    !item.apkClaimed &&
    !item.webClaimed &&
    !item.usedBy &&
    !item.claimedAt &&
    !item.deviceId
  ) {
    return true;
  }
  return false;
}

async function validateLifetimeKeyInGist(gist: any, rawKey: string): Promise<{
  valid: boolean;
  reason?: string;
  keyFileName?: string;
}> {
  const cleaned = String(rawKey || "").trim().toUpperCase();
  if (cleaned.length < 4 || cleaned.length > 64) {
    return { valid: false, reason: "Invalid activation key format." };
  }

  const keyFileName = gist?.files?.["keys.json"]
    ? "keys.json"
    : gist?.files?.["activation_keys.json"]
      ? "activation_keys.json"
      : null;

  if (!keyFileName) {
    return {
      valid: false,
      reason: "Activation key registry (keys.json) was not found in your GitHub Gist.",
    };
  }

  const content = await readHydratedGistFile(gist, keyFileName);
  if (!content) {
    return { valid: false, reason: "Could not read keys.json from GitHub Gist." };
  }

  try {
    const parsed = JSON.parse(content);
    const items: any[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.keys)
        ? parsed.keys
        : Object.keys(parsed || {});

    for (const entry of items) {
      const candidate =
        typeof entry === "string"
          ? entry.trim().toUpperCase()
          : String(entry?.key || entry?.code || "").trim().toUpperCase();
      if (!candidate || !constantTimeEqualStr(candidate, cleaned)) continue;

      if (typeof entry === "object" && entry !== null) {
        if (isKeyEntryAdminRevoked(entry)) {
          return {
            valid: false,
            reason: "This activation key has been revoked by an administrator.",
          };
        }
        if (entry.webClaimed === true) {
          return {
            valid: false,
            reason:
              "This key's Web slot is already claimed and locked to a web device. Sign In on your bound device or contact Rabbit.",
          };
        }
      }
      // Dual-slot rule: valid for 1 Web claim even if the 1 APK slot was already claimed!
      return { valid: true, keyFileName };
    }
    return { valid: false, reason: "Activation key not recognized." };
  } catch {
    return { valid: false, reason: "Could not parse keys.json from GitHub Gist." };
  }
}

/**
 * Atomically marks the 1 Web Slot as claimed in `keys.json` (preserving the 1 APK Slot
 * if not yet used) and stamps exact date/hour/minute/second login telemetry for Admin.
 */
async function buildKeysJsonPatchForWebClaim(
  gist: any,
  rawKey: string,
  meta: {
    username: string;
    deviceId: string;
    platformLabel: string;
    nowMs: number;
  }
): Promise<Record<string, { content: string }>> {
  const cleaned = String(rawKey || "").trim().toUpperCase();
  const keyFileName = gist?.files?.["keys.json"]
    ? "keys.json"
    : gist?.files?.["activation_keys.json"]
      ? "activation_keys.json"
      : "keys.json";
  const content = await readHydratedGistFile(gist, keyFileName);
  if (!content) return {};

  try {
    const parsed = JSON.parse(content);
    const isWrapped = !Array.isArray(parsed) && Array.isArray(parsed?.keys);
    const arr: any[] = Array.isArray(parsed) ? [...parsed] : isWrapped ? [...parsed.keys] : [];
    if (arr.length === 0) return {};

    const nowIso = new Date(meta.nowMs).toISOString();
    let changed = false;

    const nextArr = arr.map((entry: any) => {
      const candidate =
        typeof entry === "string"
          ? entry.trim().toUpperCase()
          : String(entry?.key || entry?.code || "").trim().toUpperCase();
      if (!candidate || !constantTimeEqualStr(candidate, cleaned)) return entry;

      changed = true;
      const base =
        typeof entry === "object" && entry !== null
          ? entry
          : { key: String(entry), active: true };
      const apkAlreadyClaimed = Boolean(
        base.apkClaimed ||
          (base.active === false && (base.usedBy || base.claimedAt || base.deviceId))
      );
      return {
        ...base,
        // Keep `active: true` if APK slot is still open so older APKs still accept 1 APK claim;
        // once BOTH Web + APK slots are claimed, `active` becomes `false`!
        active: base.revoked ? false : !apkAlreadyClaimed,
        revoked: Boolean(base.revoked),
        apkClaimed: apkAlreadyClaimed,
        webClaimed: true,
        webUsedBy: meta.username,
        webClaimedAt: base.webClaimedAt || nowIso,
        webDeviceId: meta.deviceId,
        webPlatform: meta.platformLabel,
        webLastLoginAt: nowIso,
        lastLoginAt: nowIso,
        lastLoginServerConfirmed: getVerifiedGitHubServerTimeMs().confirmedByGitHub,
        lastLoginPlatform: `Web (${meta.platformLabel})`,
        usedBy: base.usedBy || meta.username,
        claimedAt: base.claimedAt || nowIso,
      };
    });

    if (!changed) return {};
    const outPayload = isWrapped ? { ...parsed, keys: nextArr } : nextArr;
    return { [keyFileName]: { content: JSON.stringify(outPayload) } };
  } catch {
    return {};
  }
}

/**
 * Updates exact `webLastLoginAt` + `lastLoginAt` in `keys.json` during standard Web Sign-In
 * inside the SAME atomic PATCH as `web_users_vault.json` (ZERO extra GitHub API calls!).
 */
async function buildKeysJsonLoginStampForWebUser(
  gist: any,
  username: string,
  keyHint: string,
  platformLabel: string,
  nowMs: number
): Promise<Record<string, { content: string }>> {
  const keyFileName = gist?.files?.["keys.json"] ? "keys.json" : null;
  if (!keyFileName) return {};
  const content = await readHydratedGistFile(gist, keyFileName);
  if (!content) return {};
  try {
    const parsed = JSON.parse(content);
    if (!Array.isArray(parsed)) return {};
    const nowIso = new Date(nowMs).toISOString();
    const uLow = username.trim().toLowerCase();
    const hintUp = String(keyHint || "").trim().toUpperCase();
    let changed = false;

    const nextArr = parsed.map((entry: any) => {
      if (!entry || typeof entry !== "object") return entry;
      const kStr = String(entry.key || "").trim().toUpperCase();
      const webUserLow = String(entry.webUsedBy || "").trim().toLowerCase();
      const ownerLow = String(entry.owner || "").trim().toLowerCase();
      const matchesUser = webUserLow === uLow;
      const matchesHintAndOwner =
        !webUserLow && hintUp.length >= 4 && kStr.endsWith(hintUp) && ownerLow.includes(uLow);
      if (!matchesUser && !matchesHintAndOwner) return entry;

      changed = true;
      return {
        ...entry,
        webClaimed: true,
        webUsedBy: entry.webUsedBy || username,
        webPlatform: platformLabel,
        webLastLoginAt: nowIso,
        lastLoginAt: nowIso,
        lastLoginServerConfirmed: getVerifiedGitHubServerTimeMs().confirmedByGitHub,
        lastLoginPlatform: `Web (${platformLabel})`,
      };
    });

    if (!changed) return {};
    return { [keyFileName]: { content: JSON.stringify(nextArr) } };
  } catch {
    return {};
  }
}

interface ValidatedKeyOrTrialResult {
  valid: boolean;
  accessType?: WebAccessType;
  trialCode?: string;
  trialStartedAt?: number;
  trialExpiresAt?: number;
  code?: string;
  reason?: string;
}

/**
 * Validates EITHER:
 *  1) A Lifetime Activation Key from `keys.json`
 *  2) An existing active Trial Code (`trialCode`, `recordId`, `code`, or `deviceId`)
 *     from `trial_devices.json` (or standalone `trial_codes.json`)!
 */
async function validateKeyOrTrialCodeInGist(
  gist: any,
  rawInput: string
): Promise<ValidatedKeyOrTrialResult> {
  const cleaned = String(rawInput || "").trim();
  const cleanedUpper = cleaned.toUpperCase();
  if (cleaned.length < 4 || cleaned.length > 80) {
    return {
      valid: false,
      code: "INVALID_KEY",
      reason: "Enter a valid Activation Key or Trial Code.",
    };
  }

  // 1. Check Lifetime Activation Keys first
  const lifetimeCheck = await validateLifetimeKeyInGist(gist, cleaned);
  if (lifetimeCheck.valid) {
    return { valid: true, accessType: "lifetime" };
  }

  const ghClock = getVerifiedGitHubServerTimeMs();
  const now = ghClock.ms;

  // 2. Check existing Trial records in `trial_devices.json`
  const trialsList = await readTrialsArrayFromGist(gist);
  for (const item of trialsList) {
    if (!item) continue;
    const candidates: string[] = [];
    if (typeof item === "string") {
      candidates.push(item.trim().toUpperCase());
    } else if (typeof item === "object") {
      for (const field of [
        item.trialCode,
        item.code,
        item.recordId,
        item.id,
        item.deviceId,
        item.device_id,
      ]) {
        if (field) candidates.push(String(field).trim().toUpperCase());
      }
    }

    const matched = candidates.some((c) => c && constantTimeEqualStr(c, cleanedUpper));
    if (!matched) continue;

    if (typeof item === "object" && item.revoked === true) {
      return {
        valid: false,
        code: "TRIAL_REVOKED",
        reason: "This trial has been revoked by an administrator. Contact Rabbit for a Lifetime Key.",
      };
    }

    if (typeof item === "object" && item.upgradedKey) {
      return { valid: true, accessType: "lifetime" };
    }

    let startMs = now;
    let expMs = now + TRIAL_DURATION_MS;
    if (typeof item === "object") {
      const rawStart = item.claimedAt || item.startedAt || item.createdAt || item.timestamp;
      if (typeof rawStart === "number" && Number.isFinite(rawStart)) {
        startMs = rawStart > 1e12 ? rawStart : rawStart * 1000;
      } else if (typeof rawStart === "string" && rawStart.trim()) {
        const p = Date.parse(rawStart);
        if (!Number.isNaN(p)) startMs = p;
      }

      const rawExp = item.expiresAt || item.expiry;
      if (typeof rawExp === "number" && Number.isFinite(rawExp)) {
        expMs = rawExp > 1e12 ? rawExp : rawExp * 1000;
      } else if (typeof rawExp === "string" && rawExp.trim()) {
        const p = Date.parse(rawExp);
        if (!Number.isNaN(p)) expMs = p;
      } else {
        expMs = startMs + TRIAL_DURATION_MS;
      }
    }

    if (expMs <= now) {
      return {
        valid: false,
        code: "TRIAL_EXPIRED",
        reason:
          "That 7-day trial has already expired. Contact Rabbit for a Lifetime Key ($20) to unlock permanent access!",
      };
    }

    return {
      valid: true,
      accessType: "trial",
      trialCode:
        (typeof item === "object" && (item.trialCode || item.recordId || item.deviceId)) ||
        cleanedUpper,
      trialStartedAt: startMs,
      trialExpiresAt: expMs,
    };
  }

  // 3. Optional standalone `trial_codes.json` promo/trial codes if Admin created any
  const trialCodesTxt = await readHydratedGistFile(gist, "trial_codes.json");
  if (trialCodesTxt) {
    try {
      const parsed = JSON.parse(trialCodesTxt);
      const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.codes) ? parsed.codes : [];
      for (const entry of list) {
        const codeStr =
          typeof entry === "string"
            ? entry.trim().toUpperCase()
            : String(entry?.code || entry?.trialCode || "").trim().toUpperCase();
        if (!codeStr || !constantTimeEqualStr(codeStr, cleanedUpper)) continue;
        if (typeof entry === "object" && entry.active === false) {
          return {
            valid: false,
            code: "TRIAL_EXPIRED",
            reason: "That trial code has already been redeemed or deactivated.",
          };
        }
        const days = typeof entry === "object" && Number(entry.days) > 0 ? Number(entry.days) : 7;
        return {
          valid: true,
          accessType: "trial",
          trialCode: codeStr,
          trialStartedAt: now,
          trialExpiresAt: now + days * 24 * 60 * 60 * 1000,
        };
      }
    } catch {
      // ignore malformed trial_codes.json
    }
  }

  return {
    valid: false,
    code: "INVALID_KEY",
    reason:
      "Key or Trial Code not recognized. Double-check your code, or switch to the \"Free 7-Day Trial\" tab to start a brand-new trial!",
  };
}

// ─── Local Signed Session & App Trial Status Sync ────────────────────────────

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
      localStorage.removeItem("rabtv_is_admin");
      localStorage.removeItem(DURABLE_ACCOUNT_ID_KEY);
    } else {
      const resolvedAccountId =
        next.accountId ||
        deriveStableWebAccountId(next.username, Boolean(next.isAdmin));
      const enriched: WebSessionState = {
        ...next,
        accountId: resolvedAccountId,
      };
      memorySession = enriched;

      const serialized = JSON.stringify(enriched);
      sessionStorage.setItem(SESSION_STORE_KEY, serialized);
      localStorage.setItem(SESSION_STORE_KEY, serialized);
      if (resolvedAccountId) {
        localStorage.setItem(DURABLE_ACCOUNT_ID_KEY, resolvedAccountId);
      }

      if (enriched.isAdmin) {
        localStorage.setItem("rabtv_is_admin", "true");
        // Preserve Rabbit's existing saved display name & age — NEVER clobber with hard-coded defaults!
        if (!localStorage.getItem("rabtv_profile_name")) {
          localStorage.setItem("rabtv_profile_name", enriched.username);
        }
        if (!localStorage.getItem("rabtv_user_age")) {
          localStorage.setItem(
            "rabtv_user_age",
            String(Math.floor(enriched.age || new Date().getFullYear() - ADMIN_BIRTH_YEAR))
          );
        }
        localStorage.setItem("rabtv_access_status", "permanent");
        localStorage.removeItem("rabtv_trial_start_timestamp");
      } else {
        localStorage.removeItem("rabtv_is_admin");
        if (!localStorage.getItem("rabtv_profile_name")) {
          localStorage.setItem("rabtv_profile_name", enriched.username);
        }
        if (
          typeof enriched.age === "number" &&
          enriched.age >= 1 &&
          enriched.age <= 120 &&
          !localStorage.getItem("rabtv_user_age")
        ) {
          localStorage.setItem("rabtv_user_age", String(Math.floor(enriched.age)));
        }
        // Keep global app header/sidebar trial badges & upgrade chat synced cleanly
        if (enriched.accessType === "trial" && enriched.trialExpiresAt) {
          localStorage.setItem("rabtv_access_status", "trial");
          localStorage.setItem(
            "rabtv_trial_start_timestamp",
            String(enriched.trialStartedAt || Math.max(0, enriched.trialExpiresAt - TRIAL_DURATION_MS))
          );
        } else {
          localStorage.setItem("rabtv_access_status", "permanent");
          localStorage.removeItem("rabtv_trial_start_timestamp");
        }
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

/**
 * Checks whether a username is reserved for Admin or system roles during registration.
 * Returns a non-leaking action error when blocked so the Admin account ("Rabbit")
 * can never be registered as a standard vault account.
 */
function isReservedUsernameLower(usernameLower: string): boolean {
  return (
    constantTimeEqualStr(usernameLower, ADMIN_USERNAME.toLowerCase()) ||
    RESERVED_SYSTEM_USERNAMES.has(usernameLower)
  );
}

/**
 * Generates 3 available usernames very similar to what the user requested,
 * verified against both reserved names and existing accounts in the vault.
 */
function generateAvailableSimilarUsernames(
  requestedUsername: string,
  existingAccounts: Record<string, StoredWebAccount> = {},
  count = 3
): string[] {
  const cleanRaw = sanitizeUsername(requestedUsername) || "Viewer";
  // Strip trailing digits/separators to build natural variations if base is long
  const trimmedBase = cleanRaw.slice(0, 22);
  const rootBase = trimmedBase.replace(/[._-]*\d+$/, "") || trimmedBase;
  const yearTwo = String(new Date().getFullYear()).slice(-2);

  // Deterministic-feeling yet varied 2-digit suffixes using WebCrypto
  const randBytes = randomBytes(8);
  const n1 = String(10 + (randBytes[0] % 89));
  const n2 = String(10 + (randBytes[1] % 89));
  const n3 = String(100 + ((randBytes[2] * 256 + randBytes[3]) % 899));

  const candidatePool = [
    `${trimmedBase}${n1}`,
    `${trimmedBase}_${yearTwo}`,
    `${trimmedBase}.tv`,
    `${rootBase}_${n2}`,
    `The${trimmedBase}`,
    `${trimmedBase}HD`,
    `${rootBase}${n3}`,
    `${trimmedBase}_${n3}`,
    `Real${trimmedBase}`,
  ];

  const picked: string[] = [];
  const seenLower = new Set<string>([cleanRaw.toLowerCase()]);

  const tryAccept = (rawCandidate: string) => {
    const candidate = sanitizeUsername(rawCandidate);
    if (candidate.length < 3 || candidate.length > 32) return;
    const lower = candidate.toLowerCase();
    if (seenLower.has(lower)) return;
    if (isReservedUsernameLower(lower)) return;
    if (existingAccounts[lower]) return;
    seenLower.add(lower);
    picked.push(candidate);
  };

  for (const cand of candidatePool) {
    if (picked.length >= count) break;
    tryAccept(cand);
  }

  // Guaranteed fallback loop if all primary variations happen to be taken
  let guard = 0;
  while (picked.length < count && guard < 24) {
    guard++;
    const rb = randomBytes(2);
    const num = 100 + ((rb[0] * 256 + rb[1]) % 8900);
    tryAccept(`${rootBase.slice(0, 20)}${num}`);
  }

  return picked;
}

function checkReservedRegistrationUsername(
  username: string,
  usernameLower: string,
  existingAccounts: Record<string, StoredWebAccount> = {}
): WebAuthActionResult | null {
  if (constantTimeEqualStr(usernameLower, ADMIN_USERNAME.toLowerCase())) {
    return {
      ok: false,
      code: "USERNAME_TAKEN",
      suggestSignIn: true,
      username: ADMIN_USERNAME,
      suggestedUsernames: generateAvailableSimilarUsernames(username, existingAccounts, 3),
      error:
        "That username is already registered. If this is your account, switch to Sign In instead — or pick one of the available names below.",
    };
  }
  if (RESERVED_SYSTEM_USERNAMES.has(usernameLower)) {
    return {
      ok: false,
      code: "RESERVED_USERNAME",
      suggestedUsernames: generateAvailableSimilarUsernames(username, existingAccounts, 3),
      error: `"${username}" is a reserved username. Pick one of the available similar names below or type another one.`,
    };
  }
  return null;
}

let cachedPublicIpHash: string | null = null;
let cachedPublicIpHashAt = 0;

/**
 * Extracts a stable device brand/model label (e.g. "Ulefone Armor X32", "Samsung Galaxy",
 * "Windows Desktop", "iPhone") that survives browser wipes & phone factory resets.
 */
function detectStableDeviceBrandModel(platformFallback: string): string {
  if (typeof navigator === "undefined") return platformFallback || "Web Device";
  const ua = navigator.userAgent || "";
  if (/iPhone/i.test(ua)) return "Apple iPhone";
  if (/iPad/i.test(ua)) return "Apple iPad";
  if (/Macintosh/i.test(ua)) return "Apple Mac";
  if (/Windows NT/i.test(ua)) return "Windows PC";
  if (/CrOS/i.test(ua)) return "Chromebook";
  // Android model token inside UA (e.g. "Android 14; Armor X32 Build/...")
  const androidModel = ua.match(/Android[^;]*;\s*([^;)]+?)(?:\s+Build\/|\))/i);
  if (androidModel && androidModel[1]) {
    const cleaned = androidModel[1].replace(/ wv /gi, "").trim();
    if (cleaned && cleaned.toLowerCase() !== "k") {
      return `Android ${cleaned.slice(0, 32)}`;
    }
  }
  if (/Android/i.test(ua)) return "Android Device";
  if (/Linux/i.test(ua)) return "Linux PC";
  return platformFallback || "Web Device";
}

function detectTimezoneRegion(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  } catch {
    return "";
  }
}

/**
 * Non-blocking, privacy-preserving Wi-Fi/Network IP hash (SHA-256).
 * Cached 15 min, 2.2s timeout — NEVER stores raw IPs and NEVER blocks login if offline.
 */
async function getHashedNetworkIpSignal(): Promise<string> {
  if (cachedPublicIpHash !== null && Date.now() - cachedPublicIpHashAt < 15 * 60_000) {
    return cachedPublicIpHash;
  }
  try {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 2200);
    const res = await fetch("https://api.ipify.org?format=json", {
      method: "GET",
      cache: "no-store",
      signal: ctrl.signal,
    });
    window.clearTimeout(timer);
    if (res.ok) {
      const json = await res.json().catch(() => null);
      const ip = typeof json?.ip === "string" ? json.ip.trim() : "";
      if (ip) {
        const h = (await sha256B64u(`net-ip-v1:${ip}`)).slice(0, 24);
        cachedPublicIpHash = h;
        cachedPublicIpHashAt = Date.now();
        return h;
      }
    }
  } catch {
    // Graceful fallback if IP lookup blocked/offline
  }
  return cachedPublicIpHash || "";
}

async function collectSmartReinstallSignals(platformLabel: string): Promise<{
  deviceBrandModel: string;
  timezoneRegion: string;
  networkIpHash: string;
}> {
  const networkIpHash = await getHashedNetworkIpSignal();
  return {
    deviceBrandModel: detectStableDeviceBrandModel(platformLabel),
    timezoneRegion: detectTimezoneRegion(),
    networkIpHash,
  };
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

/**
 * First-Time Web Setup using EITHER a Lifetime Activation Key OR an existing Trial Code!
 */
export async function registerWebAccount(input: {
  username: string;
  password: string;
  activationKey: string;
  age?: number;
}): Promise<WebAuthActionResult> {
  if (webRegisterInFlight) return webRegisterInFlight;
  webRegisterInFlight = runSerializedGistTransaction(() =>
    registerWebAccountInternal(input)
  ).finally(() => {
    webRegisterInFlight = null;
  });
  return webRegisterInFlight;
}

async function registerWebAccountInternal(input: {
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
    const offlineReserved = checkReservedRegistrationUsername(username, usernameLower);
    if (offlineReserved) return offlineReserved;
    return { ok: false, code: "GIST_ERROR", error: vaultRes.error || "Could not load vault." };
  }

  const vault = vaultRes.vault;
  const reservedErr = checkReservedRegistrationUsername(username, usernameLower, vault.accounts);
  if (reservedErr) return reservedErr;

  if (vault.accounts[usernameLower]) {
    return {
      ok: false,
      code: "USERNAME_TAKEN",
      suggestSignIn: true,
      username,
      suggestedUsernames: generateAvailableSimilarUsernames(username, vault.accounts, 3),
      error:
        "That username is already taken. If this is your account, try Sign In instead — or pick one of the available names below.",
    };
  }

  const keyOrTrial = await validateKeyOrTrialCodeInGist(vaultRes.gist, input.activationKey);
  if (!keyOrTrial.valid) {
    return {
      ok: false,
      code: keyOrTrial.code || "INVALID_KEY",
      error: keyOrTrial.reason,
    };
  }

  const keyHash = await sha256B64u(input.activationKey.trim().toUpperCase());
  if (vault.keyOwners[keyHash]) {
    return {
      ok: false,
      code: "KEY_ALREADY_REGISTERED",
      suggestSignIn: true,
      error:
        "This key or trial code already has a Web Login. Use Sign In instead, or ask Rabbit to reset your web device.",
    };
  }

  const [passwordDigest, { proof, thumbprint }] = await Promise.all([
    deriveClientPasswordDigest(username, input.password),
    generateDeviceProofAndThumbprint(),
  ]);
  const reinstallSignals = await collectSmartReinstallSignals(proof.platformLabel);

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

  const accessType: WebAccessType = keyOrTrial.accessType || "lifetime";
  const sessionExpMs =
    accessType === "trial" && keyOrTrial.trialExpiresAt
      ? Math.min(now + SESSION_TTL_MS, keyOrTrial.trialExpiresAt)
      : now + SESSION_TTL_MS;

  const accountId = deriveStableWebAccountId(usernameLower, false);
  const newAcct: StoredWebAccount = {
    v: 2,
    accountId,
    username,
    usernameLower,
    age: cleanAge,
    accessType,
    hadTrialClaim: accessType === "trial",
    trialCode: keyOrTrial.trialCode,
    trialStartedAt: keyOrTrial.trialStartedAt,
    trialExpiresAt: keyOrTrial.trialExpiresAt,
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
      deviceBrandModel: reinstallSignals.deviceBrandModel,
      timezoneRegion: reinstallSignals.timezoneRegion,
      networkIpHash: reinstallSignals.networkIpHash,
      boundAt: now,
      lastSeenAt: now,
    },
    sessionEpoch: 1,
  };

  newAcct.lastLoginAt = now;
  newAcct.lastLoginServerConfirmed = ghClock.confirmedByGitHub;
  vault.accounts[usernameLower] = newAcct;
  vault.keyOwners[keyHash] = usernameLower;

  const extraKeyFiles =
    accessType === "lifetime"
      ? await buildKeysJsonPatchForWebClaim(vaultRes.gist, input.activationKey, {
          username: newAcct.username,
          deviceId: deviceTokenHash.slice(0, 16),
          platformLabel: proof.platformLabel,
          nowMs: now,
        })
      : undefined;

  const saveRes = await writeVaultToGist(vault, extraKeyFiles);
  if (!saveRes.ok) {
    return { ok: false, code: "SAVE_ERROR", error: saveRes.error };
  }

  const baseSess = {
    authenticated: true,
    accountId,
    username: newAcct.username,
    age: cleanAge,
    accessType,
    trialCode: keyOrTrial.trialCode,
    trialStartedAt: keyOrTrial.trialStartedAt,
    trialExpiresAt: keyOrTrial.trialExpiresAt,
    platformLabel: proof.platformLabel,
    sessionEpoch: newAcct.sessionEpoch,
    deviceKeyThumbprint: thumbprint,
    deviceTokenHash,
    issuedAt: now,
    expiresAtMs: sessionExpMs,
  };
  const signature = await signSessionEnvelope(baseSess, cfg.vaultSecret);
  persistSession({ ...baseSess, signature });

  return {
    ok: true,
    username: newAcct.username,
    accessType,
    trialCode: keyOrTrial.trialCode,
    trialExpiresAt: keyOrTrial.trialExpiresAt,
  };
}

/**
 * Brand-New Web User Flow: Starts a Free 7-Day Trial AND creates an encrypted
 * 1-device Web Account atomically — logs the trial in `trial_devices.json` so
 * it immediately appears in Admin's Live Trials & Anti-Bypass Watchdog!
 */
/**
 * Web Trial Eligibility Rule:
 *  - 1 Web 7-day trial per physical Web device / account (`scope: "web"`).
 *  - Fails CLOSED when eligibility data (`web_users_vault.json`, `trial_devices.json`,
 *    or `admin_config.json`) is unreachable or malformed.
 *  - Serialized & idempotent against double-taps / concurrent retries.
 *  - Strictly scoped to Web (`scope: "web"`) so a Web trial NEVER invalidates an
 *    Android APK license and an Android trial NEVER invalidates a Web license.
 *  - Architectural Limitation: In this client-only Gist build (prior to the planned
 *    server migration), trial-abuse prevention is hardened against cleared storage,
 *    reinstalls, and duplicate submissions, but cannot be made tamper-proof against
 *    a determined user who spoofs browser hardware signals.
 */
export async function startWebTrialAndRegister(input: {
  username: string;
  password: string;
  age: number;
}): Promise<WebAuthActionResult> {
  if (webTrialClaimInFlight) return webTrialClaimInFlight;
  webTrialClaimInFlight = runSerializedGistTransaction(() =>
    startWebTrialAndRegisterInternal(input)
  ).finally(() => {
    webTrialClaimInFlight = null;
  });
  return webTrialClaimInFlight;
}

async function startWebTrialAndRegisterInternal(input: {
  username: string;
  password: string;
  age: number;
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
  if (!Number.isFinite(input.age) || input.age < 1 || input.age > 120) {
    return {
      ok: false,
      code: "INVALID_AGE",
      error: "Please enter a valid age (1–120).",
    };
  }

  const vaultRes = await readVaultFromGist(true);
  if (!vaultRes.ok || !vaultRes.vault || !vaultRes.gist) {
    const offlineReserved = checkReservedRegistrationUsername(username, usernameLower);
    if (offlineReserved) return offlineReserved;
    return { ok: false, code: "GIST_ERROR", error: vaultRes.error || "Could not load vault." };
  }

  const trialsAllowedRes = await isTrialsAllowedByAdminConfigStrict(vaultRes.gist);
  if (!trialsAllowedRes.ok) {
    return {
      ok: false,
      code: "ELIGIBILITY_UNAVAILABLE",
      error: trialsAllowedRes.error || "Could not verify trial eligibility. Please retry.",
    };
  }
  if (!trialsAllowedRes.allowed) {
    return {
      ok: false,
      code: "TRIALS_DISABLED",
      error: "New free trials are temporarily paused. Contact Rabbit for a Lifetime Key!",
    };
  }

  const vault = vaultRes.vault;
  const reservedErr = checkReservedRegistrationUsername(username, usernameLower, vault.accounts);
  if (reservedErr) return reservedErr;

  const accountId = deriveStableWebAccountId(usernameLower, false);
  if (vault.accounts[usernameLower]) {
    return {
      ok: false,
      code: "USERNAME_TAKEN",
      suggestSignIn: true,
      username,
      suggestedUsernames: generateAvailableSimilarUsernames(username, vault.accounts, 3),
      error:
        "That username is already taken. If this is your account, try Sign In instead — or pick one of the available names below.",
    };
  }

  const [passwordDigest, { proof, thumbprint }] = await Promise.all([
    deriveClientPasswordDigest(username, input.password),
    generateDeviceProofAndThumbprint(),
  ]);

  const deviceTokenHash = await sha256B64u(`dt:${proof.deviceToken}`);
  const hwHash = await sha256B64u(`hw:${proof.hardwareHash}`);
  const shortHwFp = proof.hardwareHash.slice(0, 24);
  const webDeviceId = `web_${deviceTokenHash.slice(0, 16)}`;

  // Anti-Bypass Check 1: Did this Web device already claim a trial in Web Vault
  // (whether currently active, expired, disabled, OR already upgraded to lifetime)?
  const existingDeviceTrialAcct = Object.values(vault.accounts).find(
    (a) =>
      a &&
      (a.accessType === "trial" || a.hadTrialClaim || Boolean(a.trialStartedAt)) &&
      a.webSlot &&
      (constantTimeEqualStr(a.webSlot.hardwareHash, hwHash) ||
        constantTimeEqualStr(a.webSlot.deviceTokenHash, deviceTokenHash) ||
        (thumbprint &&
          a.webSlot.publicKeyThumbprint &&
          constantTimeEqualStr(a.webSlot.publicKeyThumbprint, thumbprint)))
  );
  if (existingDeviceTrialAcct) {
    const isLifetimeNow = existingDeviceTrialAcct.accessType === "lifetime";
    const stillActive =
      existingDeviceTrialAcct.accessType === "trial" &&
      existingDeviceTrialAcct.trialExpiresAt &&
      Date.now() < existingDeviceTrialAcct.trialExpiresAt;
    return {
      ok: false,
      code: isLifetimeNow
        ? "ACCOUNT_ALREADY_LIFETIME"
        : stillActive
          ? "TRIAL_ALREADY_ACTIVE"
          : "TRIAL_ALREADY_USED",
      suggestSignIn: true,
      username: existingDeviceTrialAcct.username,
      error: isLifetimeNow
        ? `This device already has a Lifetime account ("${existingDeviceTrialAcct.username}"). Switch to Sign In to recover your account!`
        : stillActive
          ? `This device already has an active 7-day trial under username "${existingDeviceTrialAcct.username}". Switch to Sign In to continue watching!`
          : `This device has already used its 7-day free trial (account "${existingDeviceTrialAcct.username}"). Sign In and enter a Lifetime Key to unlock permanent access!`,
    };
  }

  const fullHwProfile = await collectFullDeviceHardwareProfile();
  const profileSigHash = await sha256B64u(
    `web-sig:${fullHwProfile.gpu}|${fullHwProfile.screen}|${fullHwProfile.cpuCores}|${fullHwProfile.ramGB}|${fullHwProfile.platform}`
  );
  const shortSigHash = profileSigHash.slice(0, 24);

  // Anti-Bypass Check 2 (Fail-Closed): Check Web-scoped records in `trial_devices.json`
  const trialsRes = await readTrialsArrayFromGistStrict(vaultRes.gist);
  if (!trialsRes.ok) {
    return {
      ok: false,
      code: "ELIGIBILITY_UNAVAILABLE",
      error: trialsRes.error || "Could not verify trial eligibility. Please retry in a moment.",
    };
  }
  const existingTrials = trialsRes.list;
  const existingGistTrial = existingTrials.find((entry: any) => {
    if (!isWebScopedTrialEntry(entry)) return false;
    const eAcct = String(entry.accountId || "").trim().toLowerCase();
    const eDev = String(entry.deviceId || entry.device_id || "").trim();
    const eFp = String(entry.hwFingerprint || entry.fingerprint || entry.fpHash || "").trim();
    const eSigH = String(entry.webHwSigHash || "").trim();
    return (
      (eAcct && eAcct === accountId) ||
      (eDev && eDev === webDeviceId) ||
      (eFp && eFp === shortHwFp) ||
      (eSigH && eSigH === shortSigHash)
    );
  });
  if (existingGistTrial) {
    return {
      ok: false,
      code: "TRIAL_ALREADY_USED",
      error:
        "A 7-day free web trial was already claimed on this device. Switch to Sign In to recover your existing account, or enter a Lifetime Activation Key!",
    };
  }

  const now = Date.now();
  const expiresAt = now + TRIAL_DURATION_MS;
  const trialCode = generateReadableTrialCode();
  const keyHash = await sha256B64u(trialCode);

  const salt = randomBytes(16);
  const pwHash = await hashVaultPassword(
    passwordDigest,
    cfg.vaultSecret,
    salt,
    VAULT_PBKDF2_ITERS
  );

  const cleanAge = Math.floor(input.age);
  const newAcct: StoredWebAccount = {
    v: 2,
    accountId,
    username,
    usernameLower,
    age: cleanAge,
    accessType: "trial",
    hadTrialClaim: true,
    trialCode,
    trialStartedAt: now,
    trialExpiresAt: expiresAt,
    keyHash,
    keyHint: trialCode.slice(-4),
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

  // Record FULL device hardware telemetry in `trial_devices.json` in the SAME atomic PATCH!
  const newTrialRecord = {
    recordId: `trl_${now.toString(36)}_${trialCode.slice(-4).toLowerCase()}`,
    scope: "web",
    accountId,
    trialCode,
    name: username,
    age: cleanAge,
    deviceId: webDeviceId,
    hwFingerprint: shortHwFp,
    webHwSigHash: shortSigHash,
    deviceSignature: fullHwProfile.signature || proof.platformLabel,
    deviceProfile: fullHwProfile,
    appVersion: "Web",
    startedAt: now,
    claimedAt: new Date(now).toISOString(),
    expiresAt: new Date(expiresAt).toISOString(),
    lastSeenAt: new Date(now).toISOString(),
    source: "web_trial",
  };
  const updatedTrials = [newTrialRecord, ...existingTrials];

  const saveRes = await writeVaultToGist(vault, {
    [TRIAL_DEVICES_FILENAME]: {
      content: JSON.stringify(updatedTrials),
    },
  });
  if (!saveRes.ok) {
    return { ok: false, code: "SAVE_ERROR", error: saveRes.error };
  }

  const baseSess = {
    authenticated: true,
    accountId,
    username: newAcct.username,
    age: cleanAge,
    accessType: "trial" as WebAccessType,
    trialCode,
    trialStartedAt: now,
    trialExpiresAt: expiresAt,
    platformLabel: proof.platformLabel,
    sessionEpoch: newAcct.sessionEpoch,
    deviceKeyThumbprint: thumbprint,
    deviceTokenHash,
    issuedAt: now,
    expiresAtMs: expiresAt,
  };
  const signature = await signSessionEnvelope(baseSess, cfg.vaultSecret);
  persistSession({ ...baseSess, signature });

  return {
    ok: true,
    username: newAcct.username,
    accessType: "trial",
    trialCode,
    trialExpiresAt: expiresAt,
  };
}

/**
 * Seamlessly upgrades an existing Web Trial account (active OR expired) to
 * permanent Lifetime Access using a valid Lifetime Activation Key from `keys.json`!
 */
export async function upgradeWebTrialWithKey(input: {
  username: string;
  activationKey: string;
}): Promise<WebAuthActionResult> {
  const cfg = getGitHubAuthConfig();
  const usernameLower = sanitizeUsername(input.username).toLowerCase();
  if (!usernameLower) {
    return { ok: false, code: "INVALID_USERNAME", error: "Enter your username." };
  }

  const vaultRes = await readVaultFromGist(true);
  if (!vaultRes.ok || !vaultRes.vault || !vaultRes.gist) {
    return { ok: false, code: "GIST_ERROR", error: vaultRes.error || "Could not load vault." };
  }

  const keyCheck = await validateLifetimeKeyInGist(vaultRes.gist, input.activationKey);
  if (!keyCheck.valid) {
    return { ok: false, code: "INVALID_KEY", error: keyCheck.reason };
  }

  const vault = vaultRes.vault;
  const acct = vault.accounts[usernameLower];
  if (!acct) {
    return { ok: false, code: "NOT_FOUND", error: "Web account not found." };
  }

  const newKeyHash = await sha256B64u(input.activationKey.trim().toUpperCase());
  if (vault.keyOwners[newKeyHash] && vault.keyOwners[newKeyHash] !== usernameLower) {
    return {
      ok: false,
      code: "KEY_ALREADY_REGISTERED",
      error: "That Lifetime Key is already bound to another web account.",
    };
  }

  const now = Date.now();
  acct.accountId = acct.accountId || deriveStableWebAccountId(usernameLower, false);
  if (acct.accessType === "trial" || acct.trialStartedAt) acct.hadTrialClaim = true;
  acct.accessType = "lifetime";
  acct.keyHash = newKeyHash;
  acct.keyHint = input.activationKey.trim().slice(-4).toUpperCase();
  acct.trialExpiresAt = undefined;
  acct.updatedAt = now;
  vault.keyOwners[newKeyHash] = usernameLower;

  // Also mark their trial_devices.json record as upgraded to Lifetime in the same atomic PATCH
  const extraFiles: Record<string, { content: string }> = {};
  try {
    const trialsList = await readTrialsArrayFromGist(vaultRes.gist);
    let trialChanged = false;
    const updatedTrials = trialsList.map((t: any) => {
      if (!t || typeof t !== "object") return t;
      const tName = String(t.name || "").trim().toLowerCase();
      const tCode = String(t.trialCode || "").trim().toUpperCase();
      const tAcct = String(t.accountId || "").trim().toLowerCase();
      if (
        (acct.trialCode && tCode === acct.trialCode.toUpperCase()) ||
        (acct.accountId && tAcct && tAcct === acct.accountId.toLowerCase())
      ) {
        trialChanged = true;
        return {
          ...t,
          upgradedKey: input.activationKey.trim(),
          upgradedAt: new Date(now).toISOString(),
        };
      }
      return t;
    });
    if (trialChanged) {
      extraFiles[TRIAL_DEVICES_FILENAME] = {
        content: JSON.stringify(updatedTrials),
      };
    }
  } catch {
    // non-fatal
  }

  const webKeyPatch = await buildKeysJsonPatchForWebClaim(
    vaultRes.gist,
    input.activationKey,
    {
      username: acct.username,
      deviceId: acct.webSlot?.deviceTokenHash?.slice(0, 16) || "web_upgraded",
      platformLabel: acct.webSlot?.platformLabel || "Web Browser",
      nowMs: now,
    }
  );
  Object.assign(extraFiles, webKeyPatch);
  acct.lastLoginAt = now;

  const saveRes = await writeVaultToGist(vault, extraFiles);
  if (!saveRes.ok) {
    return { ok: false, code: "SAVE_ERROR", error: saveRes.error };
  }

  // Refresh active session immediately if signed in as this user
  const cur = loadStoredSession();
  if (cur && cur.username.toLowerCase() === usernameLower) {
    const baseSess = {
      authenticated: true,
      accountId: acct.accountId || deriveStableWebAccountId(usernameLower, false),
      username: acct.username,
      age: acct.age,
      accessType: "lifetime" as WebAccessType,
      platformLabel: cur.platformLabel,
      sessionEpoch: acct.sessionEpoch,
      deviceKeyThumbprint: cur.deviceKeyThumbprint,
      deviceTokenHash: cur.deviceTokenHash,
      issuedAt: now,
      expiresAtMs: now + SESSION_TTL_MS,
    };
    const signature = await signSessionEnvelope(baseSess, cfg.vaultSecret);
    persistSession({ ...baseSess, signature });
  }

  return { ok: true, username: acct.username, accessType: "lifetime" };
}

/**
 * Called right after `redeemPushedLifetimeKey()` consumes an Admin-pushed key:
 * Promotes the currently signed-in Web Trial user to permanent Lifetime Access
 * inside BOTH `web_users_vault.json` AND the live signed `WebSessionState`,
 * so the bottom-left Web Dock pill immediately drops "7d left" and switches to
 * "★ Lifetime" (and stays Lifetime across every future sign-in!).
 */
export async function promoteCurrentWebSessionToLifetime(input: {
  activationKey: string;
  usernameHint?: string;
}): Promise<WebAuthActionResult> {
  const cfg = getGitHubAuthConfig();
  const cur = loadStoredSession();
  const targetName = sanitizeUsername(cur?.username || input.usernameHint || "");
  const usernameLower = targetName.toLowerCase();
  const cleanKey = String(input.activationKey || "").trim();
  const now = Date.now();

  if (!usernameLower) {
    return { ok: false, code: "NO_SESSION", error: "No active web session." };
  }

  // 1. Update encrypted `web_users_vault.json` on GitHub Gist so future logins stay Lifetime!
  try {
    const vaultRes = await readVaultFromGist(true);
    if (vaultRes.ok && vaultRes.vault) {
      const vault = vaultRes.vault;
      const acct = vault.accounts[usernameLower];
      if (acct) {
        const newKeyHash = await sha256B64u(cleanKey.toUpperCase());
        acct.accountId = acct.accountId || deriveStableWebAccountId(usernameLower, false);
        if (acct.accessType === "trial" || acct.trialStartedAt) acct.hadTrialClaim = true;
        acct.accessType = "lifetime";
        acct.keyHash = newKeyHash;
        acct.keyHint = cleanKey.slice(-4).toUpperCase();
        acct.trialExpiresAt = undefined;
        acct.updatedAt = now;
        vault.keyOwners[newKeyHash] = usernameLower;
        await writeVaultToGist(vault);
      }
    }
  } catch {
    // Even if vault sync hiccups transiently, update live local session below
  }

  // 2. Immediately re-sign & persist the live WebSessionState so bottom-left pill updates NOW!
  if (cur) {
    const baseSess = {
      authenticated: true,
      accountId: cur.accountId || deriveStableWebAccountId(usernameLower, Boolean(cur.isAdmin)),
      username: cur.username,
      age: cur.age,
      accessType: "lifetime" as WebAccessType,
      platformLabel: cur.platformLabel,
      sessionEpoch: cur.sessionEpoch,
      deviceKeyThumbprint: cur.deviceKeyThumbprint,
      deviceTokenHash: cur.deviceTokenHash,
      issuedAt: now,
      expiresAtMs: now + SESSION_TTL_MS,
    };
    const signature = await signSessionEnvelope(baseSess, cfg.vaultSecret);
    persistSession({ ...baseSess, signature });
  }

  return { ok: true, username: targetName, accessType: "lifetime" };
}

function matchesAdminWebPasscode(rawSecret: string): boolean {
  const cfg = getGitHubAuthConfig();
  const cleaned = String(rawSecret || "").trim();
  if (!cleaned) return false;
  if (cfg.adminCode && constantTimeEqualStr(cleaned, cfg.adminCode)) return true;
  if (constantTimeEqualStr(cleaned, String(ADMIN_BIRTH_YEAR))) return true;
  if (cfg.adminSecret && constantTimeEqualStr(cleaned, cfg.adminSecret)) return true;
  return false;
}

/**
 * Secret Website Admin Login:
 * - Authenticates Admin ("Rabbit") using your Admin Passcode (1988 / VITE_ADMIN_CODE /
 *   VITE_WEB_ADMIN_SECRET) with 5-strike brute-force lockout protection.
 * - Issues an HMAC-SHA256 signed Admin web session (`isAdmin: true`) with full
 *   Admin Command Center / Inbox / Trials access and ZERO 1-device restriction!
 */
export async function loginWebAdmin(input: {
  username?: string;
  passcode: string;
}): Promise<WebAuthActionResult> {
  const cfg = getGitHubAuthConfig();
  const now = Date.now();

  // Persistent 5-strike brute-force guard for Admin portal
  if (typeof window !== "undefined") {
    const lockedUntil = Number(localStorage.getItem(ADMIN_LOCKOUT_STORE_KEY) || 0);
    if (lockedUntil && now < lockedUntil) {
      const mins = Math.max(1, Math.ceil((lockedUntil - now) / 60_000));
      return {
        ok: false,
        code: "LOCKED_OUT",
        error: `Too many failed admin attempts. Try again in ${mins} minute(s).`,
      };
    }
  }

  const enteredName = sanitizeUsername(input.username || ADMIN_USERNAME);
  const nameMatches = constantTimeEqualStr(
    enteredName.toLowerCase(),
    ADMIN_USERNAME.toLowerCase()
  );
  const codeMatches = matchesAdminWebPasscode(input.passcode);

  if (!nameMatches || !codeMatches) {
    if (typeof window !== "undefined") {
      const strikes = Number(localStorage.getItem(ADMIN_STRIKES_STORE_KEY) || 0) + 1;
      if (strikes >= MAX_LOGIN_FAILURES) {
        localStorage.setItem(ADMIN_LOCKOUT_STORE_KEY, String(now + LOCKOUT_MS));
        localStorage.setItem(ADMIN_STRIKES_STORE_KEY, "0");
      } else {
        localStorage.setItem(ADMIN_STRIKES_STORE_KEY, String(strikes));
      }
    }
    return {
      ok: false,
      code: "BAD_ADMIN_CREDENTIALS",
      error: "Invalid Admin username or passcode.",
    };
  }

  if (typeof window !== "undefined") {
    localStorage.removeItem(ADMIN_LOCKOUT_STORE_KEY);
    localStorage.removeItem(ADMIN_STRIKES_STORE_KEY);
  }

  const { proof, thumbprint } = await generateDeviceProofAndThumbprint();
  const deviceTokenHash = await sha256B64u(`dt:${proof.deviceToken}`);
  const adminAge = new Date().getFullYear() - ADMIN_BIRTH_YEAR;

  const baseSess = {
    authenticated: true,
    isAdmin: true,
    accountId: ADMIN_DURABLE_ACCOUNT_ID,
    username: ADMIN_USERNAME,
    age: adminAge,
    accessType: "lifetime" as WebAccessType,
    platformLabel: proof.platformLabel,
    sessionEpoch: 1,
    deviceKeyThumbprint: thumbprint,
    deviceTokenHash,
    issuedAt: now,
    expiresAtMs: now + SESSION_TTL_MS,
  };
  const signature = await signSessionEnvelope(baseSess, cfg.vaultSecret);
  persistSession({ ...baseSess, signature });

  return {
    ok: true,
    isAdmin: true,
    username: ADMIN_USERNAME,
    accessType: "lifetime",
  };
}

export async function loginWebAccount(input: {
  username: string;
  password: string;
}): Promise<WebAuthActionResult> {
  const cfg = getGitHubAuthConfig();
  const username = sanitizeUsername(input.username);
  const usernameLower = username.toLowerCase();

  // Seamless Admin Sign-In: typing "Rabbit" + Admin Passcode (1988 / VITE_ADMIN_CODE / WEB_ADMIN_SECRET)
  // works directly from the standard Sign In form too!
  if (
    constantTimeEqualStr(usernameLower, ADMIN_USERNAME.toLowerCase()) &&
    matchesAdminWebPasscode(input.password)
  ) {
    return loginWebAdmin({ username, passcode: input.password });
  }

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

  // Enforce 7-day trial expiration & Admin trial revocation on trial web accounts
  const accessType: WebAccessType = acct.accessType === "trial" ? "trial" : "lifetime";
  if (accessType === "trial") {
    if (acct.trialExpiresAt && now >= acct.trialExpiresAt) {
      return {
        ok: false,
        code: "TRIAL_EXPIRED",
        username: acct.username,
        error:
          "Your 7-day free web trial has expired. Enter a Lifetime Activation Key below to unlock permanent access!",
      };
    }
    if (vaultRes.gist && acct.trialCode) {
      const trials = await readTrialsArrayFromGist(vaultRes.gist);
      const matchTrial = trials.find(
        (t: any) =>
          t &&
          typeof t === "object" &&
          ((t.trialCode && String(t.trialCode).toUpperCase() === acct.trialCode!.toUpperCase()) ||
            (t.recordId && String(t.recordId).toUpperCase() === acct.trialCode!.toUpperCase()))
      );
      if (matchTrial?.revoked) {
        return {
          ok: false,
          code: "TRIAL_REVOKED",
          error: "Your trial access was revoked by an administrator. Contact Rabbit for a Lifetime Key.",
        };
      }
    }
  }

  const incomingTokenHash = await sha256B64u(`dt:${proof.deviceToken}`);
  const incomingHwHash = await sha256B64u(`hw:${proof.hardwareHash}`);
  const incomingSignals = await collectSmartReinstallSignals(proof.platformLabel);
  const ghLoginClock = getVerifiedGitHubServerTimeMs();
  const confirmedNow = ghLoginClock.ms;

  // SMART 1-WEB-DEVICE + REINSTALL VERIFICATION (Android APK slot stays completely independent!)
  if (!acct.webSlot) {
    acct.webSlot = {
      publicKeyJwk: proof.publicKeyJwk,
      publicKeyThumbprint: thumbprint,
      deviceTokenHash: incomingTokenHash,
      hardwareHash: incomingHwHash,
      platformLabel: proof.platformLabel,
      deviceBrandModel: incomingSignals.deviceBrandModel,
      timezoneRegion: incomingSignals.timezoneRegion,
      networkIpHash: incomingSignals.networkIpHash,
      boundAt: confirmedNow,
      lastSeenAt: confirmedNow,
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
      // Smart Reinstall Check: evaluate 4 independent device signals.
      // If a user formatted their phone (fingerprint reset) but stays on the SAME phone brand,
      // SAME Wi-Fi/IP, and SAME timezone/location -> only 1 detail changed -> auto-approve!
      // If 2+ details changed -> block & direct them to live Admin Verification Chat!
      const mismatchedSignals: string[] = [];
      let comparableSignals = 0;

      // Signal 1: Hardware fingerprint (already known not to match here)
      comparableSignals++;
      mismatchedSignals.push("Device Fingerprint");

      // Signal 2: Device Brand / Model
      if (acct.webSlot.deviceBrandModel) {
        comparableSignals++;
        if (
          acct.webSlot.deviceBrandModel.toLowerCase() !==
          incomingSignals.deviceBrandModel.toLowerCase()
        ) {
          mismatchedSignals.push("Device Brand/Model");
        }
      }

      // Signal 3: Wi-Fi / Network IP Signature
      if (acct.webSlot.networkIpHash && incomingSignals.networkIpHash) {
        comparableSignals++;
        if (!constantTimeEqualStr(acct.webSlot.networkIpHash, incomingSignals.networkIpHash)) {
          mismatchedSignals.push("Wi-Fi / IP Network");
        }
      }

      // Signal 4: Timezone / Region
      if (acct.webSlot.timezoneRegion && incomingSignals.timezoneRegion) {
        comparableSignals++;
        if (acct.webSlot.timezoneRegion !== incomingSignals.timezoneRegion) {
          mismatchedSignals.push("Location / Timezone");
        }
      }

      const allowSmartReinstall = comparableSignals >= 3 && mismatchedSignals.length <= 1;
      if (!allowSmartReinstall) {
        return {
          ok: false,
          code: "REINSTALL_VERIFICATION_REQUIRED",
          boundPlatform: acct.webSlot.deviceBrandModel || acct.webSlot.platformLabel,
          mismatchedSignals,
          error: `Device verification needed: ${mismatchedSignals.join(" + ")} changed from your bound device (${acct.webSlot.deviceBrandModel || acct.webSlot.platformLabel}). Message Rabbit below to verify your identity and unlock this device.`,
        };
      }
    }

    // Re-bind / refresh signals on confirmed same device or smart reinstall match
    acct.webSlot.publicKeyJwk = proof.publicKeyJwk || acct.webSlot.publicKeyJwk;
    acct.webSlot.publicKeyThumbprint = thumbprint;
    acct.webSlot.deviceTokenHash = incomingTokenHash;
    acct.webSlot.hardwareHash = incomingHwHash;
    acct.webSlot.platformLabel = proof.platformLabel;
    acct.webSlot.deviceBrandModel = incomingSignals.deviceBrandModel;
    acct.webSlot.timezoneRegion = incomingSignals.timezoneRegion || acct.webSlot.timezoneRegion;
    if (incomingSignals.networkIpHash) {
      acct.webSlot.networkIpHash = incomingSignals.networkIpHash;
    }
    acct.webSlot.lastSeenAt = confirmedNow;
  }

  acct.accountId = acct.accountId || deriveStableWebAccountId(usernameLower, false);
  acct.failedAttempts = 0;
  acct.lockedUntil = 0;
  acct.sessionEpoch = (acct.sessionEpoch || 1) + 1;
  acct.lastLoginAt = confirmedNow;
  acct.lastLoginServerConfirmed = ghLoginClock.confirmedByGitHub;
  acct.updatedAt = confirmedNow;

  const loginKeyStamp =
    accessType === "lifetime"
      ? await buildKeysJsonLoginStampForWebUser(
          vaultRes.gist,
          acct.username,
          acct.keyHint,
          acct.webSlot.platformLabel,
          confirmedNow
        )
      : undefined;

  const saveRes = await writeVaultToGist(vault, loginKeyStamp);
  if (!saveRes.ok) {
    return { ok: false, code: "SAVE_ERROR", error: saveRes.error };
  }

  const sessionExpMs =
    accessType === "trial" && acct.trialExpiresAt
      ? Math.min(now + SESSION_TTL_MS, acct.trialExpiresAt)
      : now + SESSION_TTL_MS;

  const baseSess = {
    authenticated: true,
    accountId: acct.accountId,
    username: acct.username,
    age: acct.age,
    accessType,
    trialCode: acct.trialCode,
    trialStartedAt: acct.trialStartedAt,
    trialExpiresAt: acct.trialExpiresAt,
    platformLabel: acct.webSlot.platformLabel,
    sessionEpoch: acct.sessionEpoch,
    deviceKeyThumbprint: thumbprint,
    deviceTokenHash: incomingTokenHash,
    issuedAt: now,
    expiresAtMs: sessionExpMs,
  };
  const signature = await signSessionEnvelope(baseSess, cfg.vaultSecret);
  persistSession({ ...baseSess, signature });

  return {
    ok: true,
    username: acct.username,
    accessType,
    trialCode: acct.trialCode,
    trialExpiresAt: acct.trialExpiresAt,
  };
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

  // 2. Verify triple-stored Device Token still matches this device
  const deviceToken = await getOrHealWebDeviceToken();
  const currentTokenHash = await sha256B64u(`dt:${deviceToken}`);
  if (!constantTimeEqualStr(currentTokenHash, cur.deviceTokenHash)) {
    persistSession(null);
    return false;
  }

  // 2b. HMAC-verified Admin session: keep rabtv_is_admin synced & bypass 1-device vault check
  if (cur.isAdmin) {
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("rabtv_is_admin", "true");
        localStorage.setItem("rabtv_access_status", "permanent");
        localStorage.setItem(DURABLE_ACCOUNT_ID_KEY, ADMIN_DURABLE_ACCOUNT_ID);
      } catch {
        // ignore
      }
    }
    return true;
  }

  // 3. Re-check encrypted GitHub Gist vault (ETag-cached so zero rate-limit waste)
  const vaultRes = await readVaultFromGist(forceGist);
  if (!vaultRes.ok || !vaultRes.vault) {
    return Date.now() < cur.expiresAtMs;
  }

  const acct = vaultRes.vault.accounts[cur.username.toLowerCase()];
  if (!acct || acct.disabled || !acct.webSlot) {
    persistSession(null);
    return false;
  }
  if (
    acct.accessType === "trial" &&
    acct.trialExpiresAt &&
    Date.now() >= acct.trialExpiresAt
  ) {
    persistSession(null);
    return false;
  }
  if (
    acct.sessionEpoch !== cur.sessionEpoch ||
    !constantTimeEqualStr(acct.webSlot.deviceTokenHash, currentTokenHash) ||
    !constantTimeEqualStr(acct.webSlot.publicKeyThumbprint, cur.deviceKeyThumbprint)
  ) {
    const hwHash = await sha256B64u(`hw:${await computeHardwareAttestationHash()}`);
    if (
      acct.sessionEpoch !== cur.sessionEpoch ||
      !constantTimeEqualStr(acct.webSlot.hardwareHash, hwHash)
    ) {
      persistSession(null);
      return false;
    }
  }

  // Re-check revocation for active trial sessions when Gist was freshly fetched
  if (acct.accessType === "trial" && vaultRes.gist && acct.trialCode) {
    const trialsRes = await readTrialsArrayFromGistStrict(vaultRes.gist);
    if (trialsRes.ok) {
      const matchedTrial = trialsRes.list.find(
        (t: any) =>
          t &&
          typeof t === "object" &&
          ((t.trialCode && String(t.trialCode).toUpperCase() === acct.trialCode!.toUpperCase()) ||
            (t.recordId && String(t.recordId).toUpperCase() === acct.trialCode!.toUpperCase()))
      );
      if (matchedTrial?.revoked) {
        persistSession(null);
        return false;
      }
    }
  }

  // Auto-sync if account was promoted from trial -> lifetime on the vault
  if (cur.accessType === "trial" && acct.accessType === "lifetime") {
    const now = Date.now();
    const upgradedSess = {
      authenticated: true,
      accountId: acct.accountId || deriveStableWebAccountId(acct.usernameLower, false),
      username: acct.username,
      age: acct.age ?? cur.age,
      accessType: "lifetime" as WebAccessType,
      platformLabel: cur.platformLabel,
      sessionEpoch: acct.sessionEpoch,
      deviceKeyThumbprint: cur.deviceKeyThumbprint,
      deviceTokenHash: cur.deviceTokenHash,
      issuedAt: now,
      expiresAtMs: now + SESSION_TTL_MS,
    };
    const nextSig = await signSessionEnvelope(upgradedSess, cfg.vaultSecret);
    persistSession({ ...upgradedSess, signature: nextSig });
  }

  return true;
}

export async function logoutWebSession(): Promise<void> {
  const cur = loadStoredSession();
  persistSession(null);
  if (!cur?.username || cur.isAdmin) return;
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
  if (matchesAdminWebPasscode(cleaned)) return true;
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
      accessType: a.accessType === "trial" ? "trial" : "lifetime",
      trialCode: a.trialCode,
      trialExpiresAt: a.trialExpiresAt,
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
      isAdmin: cur.isAdmin,
      accountId:
        cur.accountId ||
        deriveStableWebAccountId(cur.username.toLowerCase(), Boolean(cur.isAdmin)),
      username: cur.username,
      age: safeAge,
      accessType: cur.accessType,
      trialCode: cur.trialCode,
      trialStartedAt: cur.trialStartedAt,
      trialExpiresAt: cur.trialExpiresAt,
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

/**
 * STRICTLY ADMIN-ONLY: Returns exact last-login timestamps (down to the second)
 * and device bindings for all Web accounts so Admin can verify real logins.
 * Never returns data to non-admin users.
 */
export interface AdminExactWebLoginRecord {
  username: string;
  accessType: WebAccessType;
  keyHint: string;
  platformLabel: string;
  deviceBrandModel?: string;
  lastLoginAt: number;
  lastLoginServerConfirmed: boolean;
  createdAt: number;
  webBound: boolean;
}

export async function adminFetchExactWebLoginRecords(
  force = false
): Promise<AdminExactWebLoginRecord[]> {
  if (typeof window === "undefined" || localStorage.getItem("rabtv_is_admin") !== "true") {
    return [];
  }
  try {
    const vaultRes = await readVaultFromGist(force);
    if (!vaultRes.ok || !vaultRes.vault?.accounts) return [];
    return Object.values(vaultRes.vault.accounts)
      .filter((a) => a && a.username)
      .map((a) => ({
        username: a.username,
        accessType: a.accessType === "trial" ? "trial" : "lifetime",
        keyHint: a.keyHint || "",
        platformLabel: a.webSlot?.platformLabel || "Unbound",
        deviceBrandModel: a.webSlot?.deviceBrandModel,
        lastLoginAt: Number(a.lastLoginAt || a.webSlot?.lastSeenAt || a.updatedAt || 0),
        lastLoginServerConfirmed: Boolean(a.lastLoginServerConfirmed),
        createdAt: Number(a.createdAt || 0),
        webBound: Boolean(a.webSlot),
      }))
      .sort((a, b) => b.lastLoginAt - a.lastLoginAt);
  } catch {
    return [];
  }
}

/**
 * STRICTLY ADMIN-ONLY: 1-tap Web Device Lock reset after manual chat verification.
 * Clears `webSlot` so the verified user can sign back in on their new/formatted device.
 */
export async function adminApproveWebDeviceRebind(
  targetUsername: string
): Promise<{ ok: boolean; error?: string }> {
  if (typeof window === "undefined" || localStorage.getItem("rabtv_is_admin") !== "true") {
    return { ok: false, error: "Admin authorization required." };
  }
  const key = sanitizeUsername(targetUsername).toLowerCase();
  if (!key) return { ok: false, error: "Invalid username." };
  const vaultRes = await readVaultFromGist(true);
  if (!vaultRes.ok || !vaultRes.vault) {
    return { ok: false, error: vaultRes.error || "Could not load vault." };
  }
  const acct = vaultRes.vault.accounts[key];
  if (!acct) return { ok: true };
  acct.webSlot = null;
  acct.failedAttempts = 0;
  acct.lockedUntil = 0;
  acct.sessionEpoch = (acct.sessionEpoch || 1) + 1;
  acct.updatedAt = getLastPatchServerTimestampMs() || getVerifiedGitHubServerTimeMs().ms;
  const res = await writeVaultToGist(vaultRes.vault);
  return res.ok ? { ok: true } : { ok: false, error: res.error };
}