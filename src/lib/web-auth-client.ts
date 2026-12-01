// src/lib/web-auth-client.ts
/**
 * ============================================================================
 * ZERO-TRUST WEB SESSION CLIENT & FAIL-CLOSED GUARD (web-auth-client.ts)
 * ============================================================================
 * - Strictly active ONLY on Web browsers (`!isNativeAndroidApp()`).
 * - Inside the Android APK, every check is bypassed immediately so the native
 *   app's activation, trials, and offline experience remain 100% untouched.
 * - Never trusts `localStorage.rabtv_access_status` on the web! Requires a live
 *   server-signed access token verified against your Cloudflare Auth Worker.
 */

import {
  isNativeAndroidApp,
  getOrHealWebDeviceToken,
  deriveClientPasswordDigest,
  buildSignedDeviceProof,
} from "./web-device-crypto";

export const WEB_AUTH_UPDATED_EVENT = "rabtv_web_auth_updated";

const SESSION_STORE_KEY = "rabtv_web_zero_trust_session_v1";

export interface WebSessionState {
  authenticated: boolean;
  username: string;
  platformLabel: string;
  accessToken: string;
  refreshToken: string;
  expiresAtMs: number;
}

export interface WebAuthActionResult {
  ok: boolean;
  code?: string;
  error?: string;
  boundPlatform?: string;
  username?: string;
}

let memorySession: WebSessionState | null = null;
let refreshInFlight: Promise<boolean> | null = null;

export function getWebAuthApiBaseUrl(): string {
  const raw =
    ((import.meta as any)?.env?.VITE_WEB_AUTH_API_URL as string | undefined) || "";
  return raw.trim().replace(/\/+$/, "");
}

export function isWebAuthEnforced(): boolean {
  if (typeof window === "undefined") return false;
  if (isNativeAndroidApp()) return false;
  return true;
}

function loadStoredSession(): WebSessionState | null {
  if (memorySession) return memorySession;
  if (typeof window === "undefined") return null;
  try {
    const raw =
      sessionStorage.getItem(SESSION_STORE_KEY) ||
      localStorage.getItem(SESSION_STORE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WebSessionState;
    if (parsed && parsed.accessToken && parsed.refreshToken && parsed.username) {
      memorySession = parsed;
      return parsed;
    }
  } catch {
    // ignore corrupted storage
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
    }
  } catch {
    // ignore storage restrictions
  }
  window.dispatchEvent(new Event(WEB_AUTH_UPDATED_EVENT));
}

export function getCurrentWebSession(): WebSessionState | null {
  if (!isWebAuthEnforced()) return null;
  return loadStoredSession();
}

async function fetchChallengeNonce(apiBase: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(`${apiBase}/api/auth/challenge`, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data?.nonce === "string" ? data.nonce : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function postAuthJson(
  apiBase: string,
  endpoint: string,
  payload: Record<string, unknown>,
  headers?: Record<string, string>
): Promise<{ status: number; data: any }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(`${apiBase}${endpoint}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(headers || {}),
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  } catch {
    return {
      status: 0,
      data: {
        ok: false,
        code: "NETWORK_ERROR",
        error: "Could not reach RABBiT TV Security Server. Check your internet connection.",
      },
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function registerWebAccount(input: {
  username: string;
  password: string;
  activationKey: string;
}): Promise<WebAuthActionResult> {
  const apiBase = getWebAuthApiBaseUrl();
  if (!apiBase) {
    return {
      ok: false,
      code: "NO_API_URL",
      error: "Web Security Server URL is not configured yet (set VITE_WEB_AUTH_API_URL in GitHub Secrets).",
    };
  }

  const nonce = await fetchChallengeNonce(apiBase);
  if (!nonce) {
    return {
      ok: false,
      code: "CHALLENGE_FAILED",
      error: "Unable to obtain security challenge from server. Try again.",
    };
  }

  const [passwordDigest, proof] = await Promise.all([
    deriveClientPasswordDigest(input.username, input.password),
    buildSignedDeviceProof(nonce),
  ]);

  const { data } = await postAuthJson(apiBase, "/api/auth/register", {
    username: input.username.trim(),
    passwordDigest,
    activationKey: input.activationKey.trim(),
    nonce,
    ...proof,
  });

  if (!data?.ok || !data.accessToken || !data.refreshToken) {
    return {
      ok: false,
      code: data?.code || "REGISTER_FAILED",
      error: data?.error || "Could not create web login.",
    };
  }

  persistSession({
    authenticated: true,
    username: data.username,
    platformLabel: data.platformLabel || proof.platformLabel,
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
    expiresAtMs: Date.now() + Number(data.expiresInSec || 900) * 1000,
  });

  return { ok: true, username: data.username };
}

export async function loginWebAccount(input: {
  username: string;
  password: string;
}): Promise<WebAuthActionResult> {
  const apiBase = getWebAuthApiBaseUrl();
  if (!apiBase) {
    return {
      ok: false,
      code: "NO_API_URL",
      error: "Web Security Server URL is not configured yet (set VITE_WEB_AUTH_API_URL in GitHub Secrets).",
    };
  }

  const nonce = await fetchChallengeNonce(apiBase);
  if (!nonce) {
    return {
      ok: false,
      code: "CHALLENGE_FAILED",
      error: "Unable to obtain security challenge from server. Try again.",
    };
  }

  const [passwordDigest, proof] = await Promise.all([
    deriveClientPasswordDigest(input.username, input.password),
    buildSignedDeviceProof(nonce),
  ]);

  const { data } = await postAuthJson(apiBase, "/api/auth/login", {
    username: input.username.trim(),
    passwordDigest,
    nonce,
    ...proof,
  });

  if (!data?.ok || !data.accessToken || !data.refreshToken) {
    return {
      ok: false,
      code: data?.code || "LOGIN_FAILED",
      boundPlatform: data?.boundPlatform,
      error: data?.error || "Invalid username or password.",
    };
  }

  persistSession({
    authenticated: true,
    username: data.username,
    platformLabel: data.platformLabel || proof.platformLabel,
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
    expiresAtMs: Date.now() + Number(data.expiresInSec || 900) * 1000,
  });

  return { ok: true, username: data.username };
}

export async function refreshWebSession(): Promise<boolean> {
  if (!isWebAuthEnforced()) return true;
  if (refreshInFlight) return refreshInFlight;

  const task = (async () => {
    const apiBase = getWebAuthApiBaseUrl();
    const cur = loadStoredSession();
    if (!apiBase || !cur?.refreshToken) {
      persistSession(null);
      return false;
    }

    const deviceToken = await getOrHealWebDeviceToken();
    const { data } = await postAuthJson(apiBase, "/api/auth/refresh", {
      refreshToken: cur.refreshToken,
      deviceToken,
    });

    if (!data?.ok || !data.accessToken || !data.refreshToken) {
      persistSession(null);
      return false;
    }

    persistSession({
      authenticated: true,
      username: data.username || cur.username,
      platformLabel: data.platformLabel || cur.platformLabel,
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      expiresAtMs: Date.now() + Number(data.expiresInSec || 900) * 1000,
    });
    return true;
  })();

  refreshInFlight = task;
  try {
    return await task;
  } finally {
    refreshInFlight = null;
  }
}

export async function verifyWebSessionLive(): Promise<boolean> {
  if (!isWebAuthEnforced()) return true;

  const apiBase = getWebAuthApiBaseUrl();
  const cur = loadStoredSession();
  if (!apiBase || !cur?.accessToken) {
    return false;
  }

  if (Date.now() >= cur.expiresAtMs - 90_000) {
    return refreshWebSession();
  }

  const deviceToken = await getOrHealWebDeviceToken();
  const { status, data } = await postAuthJson(
    apiBase,
    "/api/auth/verify",
    { deviceToken },
    { Authorization: `Bearer ${cur.accessToken}` }
  );

  if (data?.ok) return true;
  if (status === 401 && data?.code === "TOKEN_EXPIRED") {
    return refreshWebSession();
  }
  if (status === 0) {
    return Date.now() < cur.expiresAtMs;
  }

  persistSession(null);
  return false;
}

export async function logoutWebSession(): Promise<void> {
  const apiBase = getWebAuthApiBaseUrl();
  const cur = loadStoredSession();
  persistSession(null);
  if (apiBase && cur?.accessToken) {
    await postAuthJson(
      apiBase,
      "/api/auth/logout",
      {},
      { Authorization: `Bearer ${cur.accessToken}` }
    );
  }
}

export async function adminUnbindWebDevice(
  adminSecret: string,
  targetUsername: string
): Promise<{ ok: boolean; message?: string; error?: string }> {
  const apiBase = getWebAuthApiBaseUrl();
  if (!apiBase) return { ok: false, error: "Auth Worker URL not configured." };
  const { data } = await postAuthJson(
    apiBase,
    "/api/admin/unbind-web-device",
    { username: targetUsername.trim() },
    { "X-Admin-Secret": adminSecret.trim() }
  );
  return { ok: Boolean(data?.ok), message: data?.message, error: data?.error };
}

export async function adminListWebUsers(
  adminSecret: string
): Promise<{ ok: boolean; users: any[]; error?: string }> {
  const apiBase = getWebAuthApiBaseUrl();
  if (!apiBase) return { ok: false, users: [], error: "Auth Worker URL not configured." };
  const { data } = await postAuthJson(
    apiBase,
    "/api/admin/list-web-users",
    {},
    { "X-Admin-Secret": adminSecret.trim() }
  );
  return {
    ok: Boolean(data?.ok),
    users: Array.isArray(data?.users) ? data.users : [],
    error: data?.error,
  };
}
