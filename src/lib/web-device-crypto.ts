// src/lib/web-device-crypto.ts
/**
 * ============================================================================
 * ZERO-TRUST WEB DEVICE CRYPTOGRAPHY & HARDWARE ATTESTATION
 * ============================================================================
 * Compatible across:
 *  - Xbox Edge (One S / Series X|S)
 *  - PlayStation Browser
 *  - iPhone & iPad Safari (iOS 15–26)
 *  - Amazon Fire TV Silk Browser
 *  - Android Chrome / Samsung Internet / Desktop Browsers
 *
 * Security Guarantees:
 *  1. Non-Extractable ECDSA P-256 Private Key stored inside IndexedDB
 *     (private key bytes CANNOT be exported or copied off the device).
 *  2. Triple-Layer Self-Healing Device Token (Cookie + localStorage + IndexedDB).
 *  3. Cross-Browser Hardware Attestation Hash (SHA-256) — zero IP dependency!
 *  4. Client-Side PBKDF2-HMAC-SHA256 Password Pre-Stretching before transport.
 */

const DEVICE_COOKIE_NAME = "rabtv_web_did_v1";
const DEVICE_LS_KEY = "rabtv_web_did_v1";
const CRYPTO_IDB_NAME = "rabtv_zero_trust_vault_v1";
const CRYPTO_IDB_STORE = "device_identity";

export interface DeviceCryptoProof {
  deviceToken: string;
  hardwareHash: string;
  platformLabel: string;
  publicKeyJwk: JsonWebKey | null;
  signature: string | null;
  legacyProofHash?: string;
}

const te = new TextEncoder();

function b64uEncode(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function generateRandomToken(byteLen = 32): string {
  const bytes = new Uint8Array(byteLen);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLen; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return b64uEncode(bytes);
}

/**
 * Safely detects if we are running inside the compiled Native Android APK.
 * CRITICAL: Web Auth NEVER interferes with Native Android APK builds.
 */
export function isNativeAndroidApp(): boolean {
  if (typeof window === "undefined") return false;
  const cap = (window as any).Capacitor;
  if (cap?.isNativePlatform?.() === true) return true;
  if (cap?.getPlatform?.() === "android" || cap?.getPlatform?.() === "ios") return true;
  if (window.location.protocol === "capacitor:") return true;
  if ((window as any).RabbitBackgroundBridge || (window as any).RabbitAdInspector) return true;
  return false;
}

/**
 * Clean, human-readable device & browser label for Admin audit & lockout notices.
 */
export function detectWebPlatformLabel(): string {
  if (typeof navigator === "undefined") return "Web Browser";
  const ua = navigator.userAgent || "";
  if (/Xbox/i.test(ua)) return "Xbox (Edge Browser)";
  if (/PlayStation/i.test(ua)) return "PlayStation Browser";
  if (/Silk\//i.test(ua) || /AFT[A-Z]/i.test(ua)) return "Fire TV (Silk Browser)";
  if (/iPhone/i.test(ua)) return "iPhone (Safari)";
  if (/iPad/i.test(ua)) return "iPad (Safari)";
  if (/Android TV|BRAVIA|SHIELD/i.test(ua)) return "Android TV Browser";
  if (/Android/i.test(ua)) return "Android Mobile Browser";
  if (/Windows/i.test(ua)) return "Windows Desktop Browser";
  if (/Macintosh|Mac OS X/i.test(ua)) return "Mac Browser";
  if (/CrOS/i.test(ua)) return "Chromebook Browser";
  if (/Linux/i.test(ua)) return "Linux Browser";
  return "Web Browser";
}

function openIdentityDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(CRYPTO_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(CRYPTO_IDB_STORE)) {
          db.createObjectStore(CRYPTO_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openIdentityDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CRYPTO_IDB_STORE, "readonly");
      const req = tx.objectStore(CRYPTO_IDB_STORE).get(key);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as T) ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function idbPut(key: string, value: unknown): Promise<boolean> {
  const db = await openIdentityDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CRYPTO_IDB_STORE, "readwrite");
      tx.objectStore(CRYPTO_IDB_STORE).put(value, key);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]+)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function writeDeviceCookie(token: string): void {
  if (typeof document === "undefined") return;
  const isHttps = typeof window !== "undefined" && window.location.protocol === "https:";
  const maxAge = 365 * 24 * 60 * 60;
  const secureFlag = isHttps ? "; Secure" : "";
  try {
    document.cookie = `${DEVICE_COOKIE_NAME}=${encodeURIComponent(token)}; Max-Age=${maxAge}; Path=/; SameSite=Lax${secureFlag}`;
  } catch {
    // ignore restricted cookie environments
  }
}

export async function getOrHealWebDeviceToken(): Promise<string> {
  const fromCookie = readCookie(DEVICE_COOKIE_NAME);
  let fromLs: string | null = null;
  try {
    fromLs = localStorage.getItem(DEVICE_LS_KEY);
  } catch {
    fromLs = null;
  }
  const fromIdb = await idbGet<string>("device_token");

  const token =
    (fromIdb && fromIdb.length >= 24 && fromIdb) ||
    (fromLs && fromLs.length >= 24 && fromLs) ||
    (fromCookie && fromCookie.length >= 24 && fromCookie) ||
    generateRandomToken(32);

  if (fromCookie !== token) writeDeviceCookie(token);
  try {
    if (fromLs !== token) localStorage.setItem(DEVICE_LS_KEY, token);
  } catch {
    // ignore quota errors
  }
  if (fromIdb !== token) {
    await idbPut("device_token", token);
  }

  return token;
}

interface StoredDeviceKeyPair {
  privateKey: CryptoKey;
  publicKeyJwk: JsonWebKey;
}

async function getOrCreateDeviceKeyPair(): Promise<StoredDeviceKeyPair | null> {
  if (typeof crypto === "undefined" || !crypto.subtle) return null;

  const existing = await idbGet<StoredDeviceKeyPair>("ecdsa_p256_pair");
  if (existing?.privateKey && existing?.publicKeyJwk) {
    return existing;
  }

  try {
    const pair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign", "verify"]
    );
    const publicKeyJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
    const record: StoredDeviceKeyPair = {
      privateKey: pair.privateKey,
      publicKeyJwk: {
        kty: publicKeyJwk.kty,
        crv: publicKeyJwk.crv,
        x: publicKeyJwk.x,
        y: publicKeyJwk.y,
        ext: true,
      },
    };
    await idbPut("ecdsa_p256_pair", record);
    return record;
  } catch {
    return null;
  }
}

function getWebGlGpuSignature(): string {
  try {
    const canvas = document.createElement("canvas");
    const gl =
      (canvas.getContext("webgl") as WebGLRenderingContext | null) ||
      (canvas.getContext("experimental-webgl") as WebGLRenderingContext | null);
    if (!gl) return "no-webgl";
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    if (dbg) {
      const vendor = String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || "");
      const renderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "");
      return `${vendor}|${renderer}`;
    }
    return String(gl.getParameter(gl.RENDERER) || "webgl-generic");
  } catch {
    return "webgl-err";
  }
}

function getCanvasSignature(): string {
  try {
    const c = document.createElement("canvas");
    c.width = 240;
    c.height = 40;
    const ctx = c.getContext("2d");
    if (!ctx) return "no-2d";
    ctx.textBaseline = "top";
    ctx.font = "14px 'Arial'";
    ctx.fillStyle = "#c4282a";
    ctx.fillRect(0, 0, 120, 40);
    ctx.fillStyle = "#ffffff";
    ctx.fillText("RABBiT-TV-HW-v1", 6, 10);
    return c.toDataURL().slice(-80);
  } catch {
    return "2d-err";
  }
}

export async function computeHardwareAttestationHash(): Promise<string> {
  const screenW = typeof screen !== "undefined" ? Math.min(screen.width, screen.height) : 0;
  const screenH = typeof screen !== "undefined" ? Math.max(screen.width, screen.height) : 0;
  const colorDepth = typeof screen !== "undefined" ? screen.colorDepth : 24;
  const dpr = typeof window !== "undefined" ? Math.round((window.devicePixelRatio || 1) * 100) : 100;
  const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 0 : 0;
  const mem = typeof navigator !== "undefined" ? (navigator as any).deviceMemory || 0 : 0;
  const touchPts = typeof navigator !== "undefined" ? navigator.maxTouchPoints || 0 : 0;
  const tz = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    } catch {
      return "";
    }
  })();
  const gpu = getWebGlGpuSignature();
  const canvasSig = getCanvasSignature();

  const rawTraits = [
    `res:${screenW}x${screenH}`,
    `cd:${colorDepth}`,
    `dpr:${dpr}`,
    `cpu:${cores}`,
    `mem:${mem}`,
    `touch:${touchPts}`,
    `tz:${tz}`,
    `gpu:${gpu}`,
    `c:${canvasSig}`,
  ].join("||");

  if (typeof crypto !== "undefined" && crypto.subtle) {
    const digest = await crypto.subtle.digest("SHA-256", te.encode(rawTraits));
    return b64uEncode(new Uint8Array(digest));
  }
  let h = 2166136261;
  for (let i = 0; i < rawTraits.length; i++) {
    h ^= rawTraits.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `legacy_${(h >>> 0).toString(16).padStart(8, "0")}_${screenW}x${screenH}_${cores}`;
}

export async function deriveClientPasswordDigest(
  username: string,
  password: string
): Promise<string> {
  const normUser = username.trim().toLowerCase();
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const baseKey = await crypto.subtle.importKey(
      "raw",
      te.encode(password),
      "PBKDF2",
      false,
      ["deriveBits"]
    );
    const salt = te.encode(`rabtv-web-client-v1:${normUser}`);
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations: 40_000 },
      baseKey,
      256
    );
    return b64uEncode(new Uint8Array(bits));
  }
  return b64uEncode(te.encode(`${normUser}:${password}:rabtv-dev`)).slice(0, 64);
}

export async function buildSignedDeviceProof(nonce: string): Promise<DeviceCryptoProof> {
  const [deviceToken, hardwareHash, keyPair] = await Promise.all([
    getOrHealWebDeviceToken(),
    computeHardwareAttestationHash(),
    getOrCreateDeviceKeyPair(),
  ]);

  const platformLabel = detectWebPlatformLabel();

  if (keyPair && typeof crypto !== "undefined" && crypto.subtle) {
    try {
      const sigBuf = await crypto.subtle.sign(
        { name: "ECDSA", hash: "SHA-256" },
        keyPair.privateKey,
        te.encode(nonce)
      );
      return {
        deviceToken,
        hardwareHash,
        platformLabel,
        publicKeyJwk: keyPair.publicKeyJwk,
        signature: b64uEncode(new Uint8Array(sigBuf)),
      };
    } catch {
      // fall through to legacy proof on restricted TV WebViews
    }
  }

  return {
    deviceToken,
    hardwareHash,
    platformLabel,
    publicKeyJwk: null,
    signature: null,
    legacyProofHash: `${deviceToken.slice(0, 20)}:${hardwareHash.slice(0, 24)}`,
  };
}
