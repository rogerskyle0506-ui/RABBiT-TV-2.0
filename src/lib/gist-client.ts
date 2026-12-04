// src/lib/gist-client.ts
/**
 * ============================================================================
 * ENTERPRISE GITHUB GIST TRANSPORT LAYER (gist-client.ts v2)
 * ============================================================================
 * Shared infrastructure for keys, trials, referrals, bugReports, chats, and admin:
 *  - ETag / If-None-Match conditional GET caching (304 responses do NOT burn
 *    GitHub's 5,000 req/hr primary PAT rate limit)
 *  - Single-flight GET deduplication with safe 22s floor (a fast caller can
 *    NEVER poison shared boot fetches with a premature timeout!)
 *  - Automatic 1x retry on transient timeout / network hiccup
 *  - Automatic `truncated: true` or missing `content` -> `raw_url` hydration
 *  - Serialized per-Gist write queue with 1.05s pacing + file deletion (`null`)
 *    support for cleaning bloated Live TV/EPG files out of the Auth/Keys Gist
 *  - Full live diagnostics (`getGistDiagnostics()`) so Admin screens immediately
 *    surface missing build env vars, HTTP 401/403/429, timeouts, or Gist bloat!
 */

const DEFAULT_GIST_ID = (
  ((import.meta as any).env?.VITE_GIST_ID as string) ||
  ""
).trim();
const DEFAULT_GH_PAT = (
  ((import.meta as any).env?.VITE_GH_PAT as string) ||
  ((import.meta as any).env?.VITE_GITHUB_TOKEN as string) ||
  ""
).trim();

const DEFAULT_TIMEOUT_MS = 22000;
const MIN_FULL_GIST_TIMEOUT_MS = 18000;
const MUTATION_PACING_MS = 1050; // GitHub best practice: >= 1s between PATCH calls
const MIN_FRESH_MS = 8000; // Reuse very recent snapshot within 8s unless forced

export const BLOATED_LIVE_GIST_FILES = [
  "live_catalog_verified.json",
  "live_catalog_previous.json",
  "live_epg_guide.json",
] as const;

export interface GistFilePayload {
  content?: string;
  truncated?: boolean;
  raw_url?: string;
  size?: number;
}

export interface GistSnapshot {
  gistId: string;
  etag: string | null;
  fetchedAt: number;
  serverTimeMs: number;
  files: Record<string, GistFilePayload>;
}

export interface GistDiagnostics {
  configured: boolean;
  hasGistId: boolean;
  hasPat: boolean;
  gistIdPreview: string;
  lastHttpStatus: number | null;
  lastError: string | null;
  lastFetchedAt: number;
  rateLimitedUntil: number;
  totalEstimatedBytes: number;
  fileCount: number;
  fileNames: string[];
  truncatedFiles: string[];
  bloatedLiveFiles: string[];
}

interface GistCacheSlot {
  snapshot: GistSnapshot | null;
  inFlightGet: Promise<GistSnapshot | null> | null;
  writeChain: Promise<unknown>;
  inTransactionDepth: number;
  lastMutationAt: number;
  rateLimitedUntil: number;
  lastHttpStatus: number | null;
  lastError: string | null;
}

const slots = new Map<string, GistCacheSlot>();

function getSlot(gistId: string): GistCacheSlot {
  let slot = slots.get(gistId);
  if (!slot) {
    slot = {
      snapshot: null,
      inFlightGet: null,
      writeChain: Promise.resolve(),
      inTransactionDepth: 0,
      lastMutationAt: 0,
      rateLimitedUntil: 0,
      lastHttpStatus: null,
      lastError: null,
    };
    slots.set(gistId, slot);
  }
  return slot;
}

/** Prototype-pollution-safe JSON parser */
export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw || typeof raw !== "string") return fallback;
  try {
    return JSON.parse(raw, (key, value) => {
      if (key === "__proto__" || key === "constructor" || key === "prototype") {
        return undefined;
      }
      return value;
    }) as T;
  } catch {
    return fallback;
  }
}

/** Cryptographically strong ID generator */
export function generateSecureId(prefix = "id", randomBytes = 6): string {
  const ts = Date.now().toString(36);
  try {
    if (typeof crypto !== "undefined") {
      if (typeof crypto.randomUUID === "function" && randomBytes >= 8) {
        return `${prefix}_${ts}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
      }
      if (typeof crypto.getRandomValues === "function") {
        const buf = new Uint8Array(Math.max(4, Math.min(24, randomBytes)));
        crypto.getRandomValues(buf);
        const hex = Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
        return `${prefix}_${ts}_${hex}`;
      }
    }
  } catch {
    // Fallback below for restricted WebViews
  }
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${ts}_${rand}`;
}

export function isGistConfigured(gistId = DEFAULT_GIST_ID): boolean {
  return Boolean((gistId || "").trim() && DEFAULT_GH_PAT);
}

/**
 * Exposes live Gist health, env-var status, HTTP errors, and bloat size for Admin diagnostics.
 */
export function getGistDiagnostics(gistId = DEFAULT_GIST_ID): GistDiagnostics {
  const cleanId = (gistId || DEFAULT_GIST_ID).trim();
  const slot = getSlot(cleanId || "default");
  const files = slot.snapshot?.files || {};
  const fileNames = Object.keys(files);
  let totalEstimatedBytes = 0;
  const truncatedFiles: string[] = [];
  const bloatedLiveFiles: string[] = [];

  for (const name of fileNames) {
    const f = files[name];
    const sz =
      typeof f?.size === "number" && f.size > 0
        ? f.size
        : typeof f?.content === "string"
          ? f.content.length
          : 0;
    totalEstimatedBytes += sz;
    if (f?.truncated) truncatedFiles.push(name);
    if ((BLOATED_LIVE_GIST_FILES as readonly string[]).includes(name)) {
      bloatedLiveFiles.push(name);
    }
  }

  return {
    configured: Boolean(cleanId && DEFAULT_GH_PAT),
    hasGistId: Boolean(cleanId),
    hasPat: Boolean(DEFAULT_GH_PAT),
    gistIdPreview: cleanId ? `${cleanId.slice(0, 6)}…${cleanId.slice(-4)}` : "MISSING",
    lastHttpStatus: slot.lastHttpStatus,
    lastError: slot.lastError,
    lastFetchedAt: slot.snapshot?.fetchedAt || 0,
    rateLimitedUntil: slot.rateLimitedUntil,
    totalEstimatedBytes,
    fileCount: fileNames.length,
    fileNames,
    truncatedFiles,
    bloatedLiveFiles,
  };
}

async function fetchWithAbortTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer =
    typeof window !== "undefined"
      ? window.setTimeout(() => controller.abort(), timeoutMs)
      : setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    if (typeof window !== "undefined") {
      window.clearTimeout(timer as number);
    } else {
      clearTimeout(timer);
    }
  }
}

function updateRateLimitFromHeaders(slot: GistCacheSlot, res: Response): void {
  const retryAfter = Number(res.headers.get("retry-after") || 0);
  if (retryAfter > 0 && Number.isFinite(retryAfter)) {
    slot.rateLimitedUntil = Math.max(
      slot.rateLimitedUntil,
      Date.now() + Math.min(retryAfter, 300) * 1000
    );
    return;
  }
  const remaining = res.headers.get("x-ratelimit-remaining");
  const resetEpochSec = Number(res.headers.get("x-ratelimit-reset") || 0);
  if (remaining === "0" && resetEpochSec > 0) {
    slot.rateLimitedUntil = Math.max(
      slot.rateLimitedUntil,
      Math.min(resetEpochSec * 1000, Date.now() + 5 * 60 * 1000)
    );
  }
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window !== "undefined") {
      window.setTimeout(resolve, ms);
    } else {
      setTimeout(resolve, ms);
    }
  });
}

/**
 * Fetches the full Gist snapshot using ETag conditional caching, safe 22s
 * timeout floor, 1x automatic retry on transient timeout, and single-flight dedupe.
 */
export async function fetchGistSnapshot(options?: {
  gistId?: string;
  force?: boolean;
  maxAgeMs?: number;
  timeoutMs?: number;
}): Promise<GistSnapshot | null> {
  const gistId = (options?.gistId || DEFAULT_GIST_ID).trim();
  const slot = getSlot(gistId || "default");

  if (!gistId || !DEFAULT_GH_PAT) {
    slot.lastError = !gistId
      ? "Missing VITE_GIST_ID in app build"
      : "Missing VITE_GH_PAT in app build";
    return null;
  }

  const now = Date.now();
  const maxAge = options?.maxAgeMs ?? MIN_FRESH_MS;

  if (
    !options?.force &&
    slot.snapshot &&
    now - slot.snapshot.fetchedAt < maxAge
  ) {
    return slot.snapshot;
  }

  if (slot.rateLimitedUntil > now) {
    slot.lastError = `GitHub rate-limited until ${new Date(slot.rateLimitedUntil).toLocaleTimeString()}`;
    return slot.snapshot;
  }

  if (slot.inFlightGet && !options?.force) {
    return slot.inFlightGet;
  }

  // Never allow a short caller timeout (e.g., 6.5s) to abort a shared multi-file Gist fetch!
  const effectiveTimeoutMs = Math.max(
    MIN_FULL_GIST_TIMEOUT_MS,
    options?.timeoutMs ?? DEFAULT_TIMEOUT_MS
  );

  const task = (async (): Promise<GistSnapshot | null> => {
    const apiUrl = `https://api.github.com/gists/${encodeURIComponent(gistId)}`;

    const attemptOnce = async (): Promise<{ done: boolean; snap: GistSnapshot | null }> => {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${DEFAULT_GH_PAT}`,
        Accept: "application/vnd.github+json",
      };

      if (slot.snapshot?.etag) {
        headers["If-None-Match"] = slot.snapshot.etag;
      }

      try {
        const res = await fetchWithAbortTimeout(
          apiUrl,
          { method: "GET", headers, cache: "no-store" },
          effectiveTimeoutMs
        );
        slot.lastHttpStatus = res.status;

        const dateHeader = res.headers.get("date");
        const parsedServerMs = dateHeader ? Date.parse(dateHeader) : NaN;
        const serverTimeMs = !isNaN(parsedServerMs) ? parsedServerMs : Date.now();

        if (res.status === 304 && slot.snapshot) {
          slot.lastError = null;
          slot.snapshot = {
            ...slot.snapshot,
            fetchedAt: Date.now(),
            serverTimeMs,
          };
          return { done: true, snap: slot.snapshot };
        }

        if (res.status === 401) {
          slot.lastError = "HTTP 401 Unauthorized — VITE_GH_PAT rejected by GitHub";
          return { done: true, snap: slot.snapshot };
        }

        if (res.status === 404) {
          slot.lastError = "HTTP 404 Not Found — check VITE_GIST_ID or PAT gist scope";
          return { done: true, snap: slot.snapshot };
        }

        if (res.status === 403 || res.status === 429) {
          updateRateLimitFromHeaders(slot, res);
          slot.lastError = `HTTP ${res.status} — GitHub rate limit or missing gist permission`;
          return { done: true, snap: slot.snapshot };
        }

        if (!res.ok) {
          slot.lastError = `HTTP ${res.status} from GitHub Gist API`;
          return { done: true, snap: slot.snapshot };
        }

        const data = await res.json();
        const etag = res.headers.get("etag") || slot.snapshot?.etag || null;
        const snapshot: GistSnapshot = {
          gistId,
          etag,
          fetchedAt: Date.now(),
          serverTimeMs,
          files: (data && typeof data.files === "object" ? data.files : {}) as Record<
            string,
            GistFilePayload
          >,
        };
        slot.snapshot = snapshot;
        slot.lastError = null;
        return { done: true, snap: snapshot };
      } catch (err: any) {
        slot.lastError =
          err?.name === "AbortError"
            ? `Gist GET timed out after ${Math.round(effectiveTimeoutMs / 1000)}s (Gist may be bloated with Live TV files)`
            : String(err?.message || "Network error contacting GitHub Gist");
        return { done: false, snap: slot.snapshot };
      }
    };

    try {
      const first = await attemptOnce();
      if (first.done) return first.snap;
      // 1 automatic retry after brief backoff on transient network/timeout failure
      await sleepMs(750);
      const second = await attemptOnce();
      return second.snap;
    } finally {
      slot.inFlightGet = null;
    }
  })();

  slot.inFlightGet = task;
  return task;
}

/**
 * Safely reads a single file's full text from a Gist snapshot.
 * Automatically hydrates from `raw_url` if GitHub truncated `content` (> 1 MB)
 * OR omitted `content`, preventing JSON.parse crashes and silent empty lists!
 */
export async function readGistFileText(
  fileName: string,
  options?: {
    gistId?: string;
    force?: boolean;
    maxAgeMs?: number;
    timeoutMs?: number;
  }
): Promise<string | null> {
  const snapshot = await fetchGistSnapshot(options);
  if (!snapshot) return null;
  const fileObj = snapshot.files[fileName];
  if (!fileObj) return null;

  const needsRawHydration =
    (fileObj.truncated || typeof fileObj.content !== "string") &&
    typeof fileObj.raw_url === "string" &&
    fileObj.raw_url.startsWith("https://");

  if (needsRawHydration && fileObj.raw_url) {
    try {
      const rawRes = await fetchWithAbortTimeout(
        fileObj.raw_url,
        { method: "GET", cache: "no-store" },
        Math.max(15000, options?.timeoutMs ?? DEFAULT_TIMEOUT_MS)
      );
      if (rawRes.ok) {
        const fullText = await rawRes.text();
        fileObj.content = fullText;
        fileObj.truncated = false;
        return fullText;
      }
    } catch {
      // fall through to whatever content exists
    }
  }

  return typeof fileObj.content === "string" ? fileObj.content : null;
}

/**
 * Reads & parses a JSON file from the Gist safely.
 */
export async function readGistJsonFile<T>(
  fileName: string,
  fallback: T,
  options?: {
    gistId?: string;
    force?: boolean;
    maxAgeMs?: number;
    timeoutMs?: number;
  }
): Promise<T> {
  const text = await readGistFileText(fileName, options);
  if (text === null) return fallback;
  return safeJsonParse<T>(text, fallback);
}

/**
 * Serialized, rate-limit-paced Gist PATCH writer.
 * Supports BOTH updating files (`{ content: string }`) AND deleting bloated
 * files (`null`, per GitHub Gist PATCH spec).
 */
export function patchGistFilesSerialized(
  files: Record<string, { content: string } | null>,
  options?: {
    gistId?: string;
    timeoutMs?: number;
    maxPayloadBytes?: number;
  }
): Promise<boolean> {
  const gistId = (options?.gistId || DEFAULT_GIST_ID).trim();
  const slot = getSlot(gistId || "default");
  if (!gistId || !DEFAULT_GH_PAT) {
    slot.lastError = !gistId
      ? "Missing VITE_GIST_ID in app build"
      : "Missing VITE_GH_PAT in app build";
    return Promise.resolve(false);
  }

  const runWrite = async (): Promise<boolean> => {
    const now = Date.now();
    if (slot.rateLimitedUntil > now) {
      return false;
    }

    const bodyStr = JSON.stringify({ files });
    const limit = options?.maxPayloadBytes ?? 950 * 1024;
    if (bodyStr.length > limit) {
      slot.lastError = `Blocked oversized Gist PATCH (${bodyStr.length} bytes > ${limit})`;
      console.error(slot.lastError);
      return false;
    }

    // Enforce >= 1s pacing between mutative requests (GitHub secondary rate-limit rule)
    const sinceLast = Date.now() - slot.lastMutationAt;
    if (sinceLast < MUTATION_PACING_MS) {
      await sleepMs(MUTATION_PACING_MS - sinceLast);
    }

    const apiUrl = `https://api.github.com/gists/${encodeURIComponent(gistId)}`;
    slot.lastMutationAt = Date.now();

    try {
      const res = await fetchWithAbortTimeout(
        apiUrl,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${DEFAULT_GH_PAT}`,
            Accept: "application/vnd.github+json",
            "Content-Type": "application/json",
          },
          body: bodyStr,
        },
        Math.max(MIN_FULL_GIST_TIMEOUT_MS, options?.timeoutMs ?? DEFAULT_TIMEOUT_MS)
      );
      slot.lastHttpStatus = res.status;

      if (res.status === 403 || res.status === 429) {
        updateRateLimitFromHeaders(slot, res);
        slot.lastError = `Gist PATCH failed (HTTP ${res.status})`;
        return false;
      }

      if (!res.ok) {
        slot.lastError = `Gist PATCH failed (HTTP ${res.status})`;
        return false;
      }

      slot.lastError = null;
      const updated = await res.json().catch(() => null);
      const etag = res.headers.get("etag") || null;
      const dateHeader = res.headers.get("date");
      const parsedServerMs = dateHeader ? Date.parse(dateHeader) : NaN;
      const serverTimeMs = !isNaN(parsedServerMs) ? parsedServerMs : Date.now();

      if (updated && typeof updated.files === "object") {
        slot.snapshot = {
          gistId,
          etag,
          fetchedAt: Date.now(),
          serverTimeMs,
          files: updated.files as Record<string, GistFilePayload>,
        };
      } else if (slot.snapshot) {
        const nextFiles = { ...slot.snapshot.files };
        for (const [k, v] of Object.entries(files)) {
          if (v === null) {
            delete nextFiles[k];
          } else {
            nextFiles[k] = { content: v.content, truncated: false };
          }
        }
        slot.snapshot = {
          ...slot.snapshot,
          etag,
          fetchedAt: Date.now(),
          serverTimeMs,
          files: nextFiles,
        };
      }

      return true;
    } catch (err: any) {
      slot.lastError =
        err?.name === "AbortError"
          ? "Gist PATCH timed out (Gist response too large)"
          : String(err?.message || "Gist PATCH network error");
      return false;
    }
  };

  if (slot.inTransactionDepth > 0) {
    return runWrite();
  }

  const resultPromise = slot.writeChain.then(runWrite, runWrite);
  slot.writeChain = resultPromise.catch(() => false);
  return resultPromise;
}

/**
 * Permanently removes bloated Live TV / EPG files from the Auth/Keys Gist so
 * `keys.json`, `trial_devices.json`, and chats stay tiny (<200KB) and instant.
 * Live TV & EPG are served directly from the repo's GitHub Raw CDN instead!
 */
export async function pruneBloatedLiveFilesFromGist(
  gistId = DEFAULT_GIST_ID
): Promise<{ ok: boolean; removed: string[] }> {
  const snap = await fetchGistSnapshot({ gistId, force: true, timeoutMs: 30000 });
  if (!snap) return { ok: false, removed: [] };

  const patchPayload: Record<string, null> = {};
  const removed: string[] = [];
  for (const name of BLOATED_LIVE_GIST_FILES) {
    if (snap.files[name]) {
      patchPayload[name] = null;
      removed.push(name);
    }
  }
  if (removed.length === 0) return { ok: true, removed: [] };

  const ok = await patchGistFilesSerialized(patchPayload, {
    gistId,
    timeoutMs: 30000,
  });
  return { ok, removed: ok ? removed : [] };
}

/**
 * Atomic read-modify-write helper serialized on the per-Gist write queue:
 * guarantees no concurrent local mutation can read stale state before patching.
 */
export function runSerializedGistTransaction<T>(
  work: () => Promise<T>,
  gistId = DEFAULT_GIST_ID
): Promise<T> {
  const cleanId = (gistId || DEFAULT_GIST_ID).trim() || "default";
  const slot = getSlot(cleanId);

  const runTx = async (): Promise<T> => {
    slot.inTransactionDepth++;
    try {
      return await work();
    } finally {
      slot.inTransactionDepth = Math.max(0, slot.inTransactionDepth - 1);
    }
  };

  if (slot.inTransactionDepth > 0) {
    return runTx();
  }

  const txPromise = slot.writeChain.then(runTx, runTx);
  slot.writeChain = txPromise.catch(() => undefined);
  return txPromise;
}

export function invalidateGistCache(gistId = DEFAULT_GIST_ID): void {
  const cleanId = (gistId || DEFAULT_GIST_ID).trim();
  if (!cleanId) {
    slots.clear();
    return;
  }
  const slot = slots.get(cleanId);
  if (slot) {
    slot.snapshot = null;
  }
}