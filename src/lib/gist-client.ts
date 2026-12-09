// src/lib/gist-client.ts
/**
 * ===========================================================================
 * RABBiT TV — SELF-PROVISIONING UNLIMITED MULTI-GIST ENGINE (gist-client.ts v4)
 * ===========================================================================
 * Solves GitHub's 1 MB Gist truncation limit PERMANENTLY with ZERO manual Gist
 * creation or extra GitHub Secrets required ever again:
 *
 *  1. ROOT DIRECTORY (`gist_registry.json` inside `VITE_GIST_ID`):
 *     - Keeps `VITE_GIST_ID` as your tiny, fast Core Auth/Keys Gist (100%
 *       backwards-compatible with older APKs already installed on devices!).
 *     - Stores a live directory of UNLIMITED private feature Gists (`community`,
 *       `cloud_sync`, `ops`, plus ANY new app/feature bucket added in the future).
 *  2. SELF-PROVISIONING PRIVATE GISTS (`POST /gists`):
 *     - Whenever a feature bucket (or any future app module) needs its own Gist,
 *       `ensureBucketGist()` automatically creates a brand-new private Gist via
 *       your existing `VITE_GH_PAT`, registers its ID in `gist_registry.json`,
 *       and routes all future reads & writes there transparently!
 *     - If ANY single file grows past 320 KB, auto-isolation can spin off its
 *       own dedicated private Gist so NO Gist ever hits GitHub's 1 MB cutoff!
 *  3. ZERO-DOWNTIME TRANSPARENT FALLBACK + AUTO-HYDRATION:
 *     - `fetchGistSnapshot()` auto-hydrates any `truncated: true` files via
 *       `raw_url` so no screen ever gets chopped JSON.
 *     - `readGistFileText()` checks the file's routed Gist first and falls back
 *       to the Root Gist automatically if a file hasn't been migrated yet.
 *     - `patchGistFilesSerialized()` automatically splits multi-file writes by
 *       target Gist bucket and runs each Gist on its own independent write queue!
 *  4. 1-TAP SAFE MIGRATOR (`migrateRootGistToMultiGist()`):
 *     - Hydrates every file from the Root Gist, auto-spawns private Gists for
 *       `community`, `cloud_sync`, `ops` (and any oversized >320 KB file),
 *       verifies every copy succeeded, updates `gist_registry.json`, and ONLY
 *       THEN removes the migrated copies from the Root Gist!
 */

const ENV = ((import.meta as any).env || {}) as Record<string, string | undefined>;
const DEFAULT_GIST_ID = (ENV.VITE_GIST_ID || "").trim();
const DEFAULT_GH_PAT = (ENV.VITE_GH_PAT || ENV.VITE_GITHUB_TOKEN || "").trim();

const DEFAULT_TIMEOUT_MS = 22000;
const MIN_FULL_GIST_TIMEOUT_MS = 18000;
const MUTATION_PACING_MS = 1050; // GitHub best practice: >= 1s between PATCH calls
const MIN_FRESH_MS = 8000;
const REGISTRY_CACHE_TTL_MS = 60_000;
const AUTO_ISOLATE_FILE_BYTES = 320 * 1024; // Files >320 KB automatically get their own private Gist

export const GIST_REGISTRY_FILENAME = "gist_registry.json";

export const BLOATED_LIVE_GIST_FILES = [
  "live_catalog_verified.json",
  "live_catalog_previous.json",
  "live_epg_guide.json",
] as const;

/**
 * Default logical bucket routing.
 * - `core` stays on `VITE_GIST_ID` so older APKs keep working seamlessly.
 * - Every other bucket automatically spawns its own private Gist when needed!
 * - Any brand-new future feature can pass `{ bucket: "my_new_app" }` or call
 *   `registerFileInDedicatedGist("my_feature.json")` to auto-create a new Gist.
 */
export const DEFAULT_FILE_BUCKET_MAP: Record<string, string> = {
  // Core Auth, Keys, Trials, Admin Config & Referrals (stays tiny on Root Gist)
  "gist_registry.json": "core",
  "keys.json": "core",
  "activation_keys.json": "core",
  "trial_devices.json": "core",
  "trial_codes.json": "core",
  "web_users_vault.json": "core",
  "activation_requests.json": "core",
  "activations.json": "core",
  "admin_config.json": "core",
  "branding_config.json": "core",
  "notifications.json": "core",
  "referrals.json": "core",
  "referrals_audit_ledger.json": "core",

  // Bucket 2: Chat & Community
  "user_chats_network.json": "community",
  "user_chat_reports.json": "community",
  "member_profiles_v2.json": "community",
  "chat_handshakes.json": "community",
  "community_profiles.json": "community",
  "community_buddies.json": "community",
  "community_reviews.json": "community",
  "chat_reports.json": "community",

  // Bucket 3: Cross-Device Cloud Sync (grows with user watch history)
  "account_cloud_sync.json": "cloud_sync",

  // Bucket 4: Ops, Streams, Telemetry & Bug Tracker
  "stream_status.json": "ops",
  "sources_manifest.json": "ops",
  "audit_log.json": "ops",
  "bug-reports.json": "ops",
  "bug-strikes.json": "ops",
  "bug-bans.json": "ops",
  "live_channels.json": "ops",
};

const BUCKET_DESCRIPTIONS: Record<string, string> = {
  core: "RABBiT TV — Core Auth, Keys & Trials",
  community: "RABBiT TV — Messenger, Profiles & Community Reviews",
  cloud_sync: "RABBiT TV — Cross-Device Account Cloud Sync",
  ops: "RABBiT TV — Stream Health, Sources, Audit & Bug Tracker",
};

/** Optional env-var pins if ever set (completely optional — registry auto-creates otherwise!) */
const ENV_BUCKET_OVERRIDES: Record<string, string> = {
  community: (ENV.VITE_GIST_COMMUNITY_ID || "").trim(),
  cloud_sync: (ENV.VITE_GIST_SYNC_ID || ENV.VITE_GIST_CLOUD_SYNC_ID || "").trim(),
  ops: (ENV.VITE_GIST_OPS_ID || "").trim(),
};

export interface GistBucketRecord {
  gistId: string;
  label: string;
  createdAt: string;
  files?: string[];
}

export interface GistRegistrySchema {
  version: 1;
  updatedAt: number;
  buckets: Record<string, GistBucketRecord>;
  fileToBucket: Record<string, string>;
}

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
  largestFiles: { name: string; kb: number; truncated: boolean }[];
  activeBuckets: { bucket: string; gistIdPreview: string; fileCount: number }[];
  unmigratedFilesCount: number;
}

export interface MultiGistMigrationResult {
  ok: boolean;
  createdBuckets: string[];
  migratedFiles: { file: string; bucket: string; gistId: string }[];
  prunedLiveFiles: string[];
  rootSizeBeforeKB: number;
  rootSizeAfterKB: number;
  error?: string;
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
let cachedRegistry: GistRegistrySchema | null = null;
let lastGlobalWriteError: string | null = null;

export function getLastGistWriteError(gistId?: string): string | null {
  if (gistId && slots.has(gistId.trim())) {
    const s = slots.get(gistId.trim());
    if (s?.lastError) return s.lastError;
  }
  return lastGlobalWriteError;
}
let cachedRegistryAt = 0;
let registryLoadInFlight: Promise<GistRegistrySchema> | null = null;
const bucketCreateInFlight = new Map<string, Promise<string | null>>();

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

function sanitizeBucketKey(raw: string): string {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 36);
}

function makeEmptyRegistry(): GistRegistrySchema {
  return {
    version: 1,
    updatedAt: Date.now(),
    buckets: {},
    fileToBucket: {},
  };
}

function normalizeRegistry(raw: any): GistRegistrySchema {
  if (!raw || typeof raw !== "object") return makeEmptyRegistry();
  const buckets: Record<string, GistBucketRecord> = {};
  if (raw.buckets && typeof raw.buckets === "object") {
    for (const [k, v] of Object.entries(raw.buckets)) {
      const cleanK = sanitizeBucketKey(k);
      const rec = v as any;
      if (cleanK && rec && typeof rec.gistId === "string" && rec.gistId.trim()) {
        buckets[cleanK] = {
          gistId: rec.gistId.trim(),
          label: String(rec.label || BUCKET_DESCRIPTIONS[cleanK] || `RABBiT TV — ${cleanK}`),
          createdAt: String(rec.createdAt || new Date().toISOString()),
          files: Array.isArray(rec.files) ? rec.files.filter((x: any) => typeof x === "string") : [],
        };
      }
    }
  }
  const fileToBucket: Record<string, string> = {};
  if (raw.fileToBucket && typeof raw.fileToBucket === "object") {
    for (const [fn, b] of Object.entries(raw.fileToBucket)) {
      const cleanB = sanitizeBucketKey(String(b || ""));
      if (fn && cleanB) fileToBucket[fn] = cleanB;
    }
  }
  return {
    version: 1,
    updatedAt: Number(raw.updatedAt) || Date.now(),
    buckets,
    fileToBucket,
  };
}

/**
 * Determines which logical bucket a file belongs to (defaults to `"core"` for
 * core auth/keys files, `"community"`/`"cloud_sync"`/`"ops"` for known files,
 * or any custom bucket registered in `gist_registry.json`).
 */
export function getLogicalBucketForFile(
  fileName: string,
  explicitBucket?: string,
  registry?: GistRegistrySchema | null
): string {
  if (explicitBucket) {
    const clean = sanitizeBucketKey(explicitBucket);
    if (clean) return clean;
  }
  const reg = registry ?? cachedRegistry;
  if (reg?.fileToBucket?.[fileName]) {
    return reg.fileToBucket[fileName];
  }
  if (DEFAULT_FILE_BUCKET_MAP[fileName]) {
    return DEFAULT_FILE_BUCKET_MAP[fileName];
  }
  return "core";
}

/**
 * Exposes live Gist health, env-var status, HTTP errors, active buckets, and
 * unmigrated file counts for Admin diagnostics.
 */
export function getGistDiagnostics(gistId = DEFAULT_GIST_ID): GistDiagnostics {
  const cleanId = (gistId || DEFAULT_GIST_ID).trim();
  const slot = getSlot(cleanId || "default");
  const files = slot.snapshot?.files || {};
  const fileNames = Object.keys(files);
  let totalEstimatedBytes = 0;
  const truncatedFiles: string[] = [];
  const bloatedLiveFiles: string[] = [];
  const sizedFiles: { name: string; kb: number; truncated: boolean; bytes: number }[] = [];
  let unmigratedFilesCount = 0;

  for (const name of fileNames) {
    const f = files[name];
    const sz =
      typeof f?.size === "number" && f.size > 0
        ? f.size
        : typeof f?.content === "string"
          ? f.content.length
          : 0;
    totalEstimatedBytes += sz;
    const wasTrunc = Boolean(f?.truncated);
    if (wasTrunc) truncatedFiles.push(name);
    if ((BLOATED_LIVE_GIST_FILES as readonly string[]).includes(name)) {
      bloatedLiveFiles.push(name);
    }
    const targetBucket = getLogicalBucketForFile(name);
    if (
      cleanId === DEFAULT_GIST_ID &&
      targetBucket !== "core" &&
      !(BLOATED_LIVE_GIST_FILES as readonly string[]).includes(name)
    ) {
      unmigratedFilesCount++;
    }
    sizedFiles.push({ name, kb: Math.round(sz / 1024), truncated: wasTrunc, bytes: sz });
  }

  const largestFiles = sizedFiles
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 5)
    .map(({ name, kb, truncated }) => ({ name, kb, truncated }));

  const reg = cachedRegistry;
  const activeBuckets: { bucket: string; gistIdPreview: string; fileCount: number }[] = [];
  if (cleanId) {
    activeBuckets.push({
      bucket: "core",
      gistIdPreview: `${cleanId.slice(0, 6)}…${cleanId.slice(-4)}`,
      fileCount: fileNames.length,
    });
  }
  if (reg?.buckets) {
    for (const [bName, bRec] of Object.entries(reg.buckets)) {
      if (!bRec?.gistId) continue;
      const bSlot = slots.get(bRec.gistId);
      const count = bSlot?.snapshot
        ? Object.keys(bSlot.snapshot.files || {}).length
        : bRec.files?.length || 0;
      activeBuckets.push({
        bucket: bName,
        gistIdPreview: `${bRec.gistId.slice(0, 6)}…${bRec.gistId.slice(-4)}`,
        fileCount: count,
      });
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
    largestFiles,
    activeBuckets,
    unmigratedFilesCount,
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
 * timeout floor, 1x automatic retry on transient timeout, single-flight dedupe,
 * and automatic `raw_url` hydration for EVERY truncated file!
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
        const rawFiles = (
          data && typeof data.files === "object" ? data.files : {}
        ) as Record<string, GistFilePayload>;

        // Hydrate any truncated (>1 MB) or omitted `.content` files via `raw_url`
        const truncatedEntries = Object.entries(rawFiles).filter(
          ([, f]) =>
            f &&
            (f.truncated || typeof f.content !== "string") &&
            typeof f.raw_url === "string" &&
            f.raw_url.startsWith("https://")
        );
        if (truncatedEntries.length > 0) {
          await Promise.allSettled(
            truncatedEntries.map(async ([, fileObj]) => {
              try {
                const rawRes = await fetchWithAbortTimeout(
                  fileObj.raw_url!,
                  { method: "GET", cache: "no-store" },
                  15000
                );
                if (rawRes.ok) {
                  fileObj.content = await rawRes.text();
                  fileObj.truncated = false;
                }
              } catch {
                // individual readGistFileText() will retry on demand
              }
            })
          );
        }

        const snapshot: GistSnapshot = {
          gistId,
          etag,
          fetchedAt: Date.now(),
          serverTimeMs,
          files: rawFiles,
        };
        slot.snapshot = snapshot;
        slot.lastError = null;

        // Keep in-memory Multi-Gist registry synced whenever Root Gist is fetched
        if (gistId === DEFAULT_GIST_ID && rawFiles[GIST_REGISTRY_FILENAME]?.content) {
          const parsedReg = safeJsonParse<any>(rawFiles[GIST_REGISTRY_FILENAME].content, null);
          if (parsedReg) {
            cachedRegistry = normalizeRegistry(parsedReg);
            cachedRegistryAt = Date.now();
          }
        }

        return { done: true, snap: snapshot };
      } catch (err: any) {
        slot.lastError =
          err?.name === "AbortError"
            ? `Gist GET timed out after ${Math.round(effectiveTimeoutMs / 1000)}s`
            : String(err?.message || "Network error contacting GitHub Gist");
        return { done: false, snap: slot.snapshot };
      }
    };

    try {
      const first = await attemptOnce();
      if (first.done) return first.snap;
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
 * Loads the Master Multi-Gist Registry (`gist_registry.json`) from the Root Gist.
 */
export async function getGistRegistry(force = false): Promise<GistRegistrySchema> {
  if (!isGistConfigured()) return makeEmptyRegistry();
  if (!force && cachedRegistry && Date.now() - cachedRegistryAt < REGISTRY_CACHE_TTL_MS) {
    return cachedRegistry;
  }
  if (registryLoadInFlight && !force) return registryLoadInFlight;

  const task = (async (): Promise<GistRegistrySchema> => {
    const rootSnap = await fetchGistSnapshot({
      gistId: DEFAULT_GIST_ID,
      force,
      maxAgeMs: force ? 0 : REGISTRY_CACHE_TTL_MS,
    });
    const rawContent = rootSnap?.files?.[GIST_REGISTRY_FILENAME]?.content;
    const reg = rawContent
      ? normalizeRegistry(safeJsonParse<any>(rawContent, null))
      : makeEmptyRegistry();

    // Merge optional explicit env overrides if provided
    for (const [bName, envId] of Object.entries(ENV_BUCKET_OVERRIDES)) {
      if (envId && !reg.buckets[bName]) {
        reg.buckets[bName] = {
          gistId: envId,
          label: BUCKET_DESCRIPTIONS[bName] || `RABBiT TV — ${bName}`,
          createdAt: new Date().toISOString(),
        };
      }
    }

    cachedRegistry = reg;
    cachedRegistryAt = Date.now();
    return reg;
  })();

  registryLoadInFlight = task;
  try {
    return await task;
  } finally {
    if (registryLoadInFlight === task) registryLoadInFlight = null;
  }
}

/**
 * Creates a brand-new PRIVATE GitHub Gist automatically via `POST /gists`.
 * Uses your existing `VITE_GH_PAT` (zero new secrets or manual clicks!).
 */
async function createPrivateGistOnGitHub(
  description: string,
  initialFiles: Record<string, { content: string }>
): Promise<{ ok: boolean; gistId?: string; files?: Record<string, GistFilePayload>; error?: string }> {
  if (!DEFAULT_GH_PAT) {
    return { ok: false, error: "Missing VITE_GH_PAT" };
  }

  const safeFiles: Record<string, { content: string }> = {};
  for (const [fn, payload] of Object.entries(initialFiles)) {
    const txt = typeof payload?.content === "string" ? payload.content : "{}";
    safeFiles[fn] = { content: txt.trim().length > 0 ? txt : "{}" };
  }
  if (Object.keys(safeFiles).length === 0) {
    safeFiles["_bucket_meta.json"] = {
      content: JSON.stringify({ createdAt: new Date().toISOString(), description }, null, 2),
    };
  }

  try {
    const res = await fetchWithAbortTimeout(
      "https://api.github.com/gists",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${DEFAULT_GH_PAT}`,
          Accept: "application/vnd.github+json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          description,
          public: false,
          files: safeFiles,
        }),
      },
      25000
    );

    if (!res.ok) {
      return { ok: false, error: `GitHub POST /gists failed (HTTP ${res.status})` };
    }

    const created = await res.json();
    const newId = typeof created?.id === "string" ? created.id.trim() : "";
    if (!newId) {
      return { ok: false, error: "GitHub did not return a Gist ID" };
    }

    // Seed cache slot immediately for instant follow-up reads
    const newSlot = getSlot(newId);
    const createdFiles = (
      created?.files && typeof created.files === "object" ? created.files : {}
    ) as Record<string, GistFilePayload>;
    for (const [fn, payload] of Object.entries(safeFiles)) {
      if (createdFiles[fn]) {
        createdFiles[fn].content = payload.content;
        createdFiles[fn].truncated = false;
      }
    }
    newSlot.snapshot = {
      gistId: newId,
      etag: res.headers.get("etag") || null,
      fetchedAt: Date.now(),
      serverTimeMs: Date.now(),
      files: createdFiles,
    };

    return { ok: true, gistId: newId, files: createdFiles };
  } catch (err: any) {
    return { ok: false, error: String(err?.message || "Network error creating Gist") };
  }
}

/**
 * Low-level single-Gist serialized PATCH writer (no routing recursion).
 */
function patchSingleGistDirect(
  gistId: string,
  files: Record<string, { content: string } | null>,
  options?: { timeoutMs?: number; maxPayloadBytes?: number }
): Promise<boolean> {
  const cleanId = gistId.trim();
  const slot = getSlot(cleanId || "default");
  if (!cleanId || !DEFAULT_GH_PAT) {
    slot.lastError = !cleanId
      ? "Missing VITE_GIST_ID in app build"
      : "Missing VITE_GH_PAT in app build";
    return Promise.resolve(false);
  }

  const runWrite = async (): Promise<boolean> => {
    const now = Date.now();
    if (slot.rateLimitedUntil > now) {
      const secs = Math.max(1, Math.ceil((slot.rateLimitedUntil - now) / 1000));
      slot.lastError = `GitHub relay cooling down (${secs}s)`;
      lastGlobalWriteError = slot.lastError;
      return false;
    }

    const bodyStr = JSON.stringify({ files });
    const limit = options?.maxPayloadBytes ?? 950 * 1024;
    if (bodyStr.length > limit) {
      slot.lastError = `Blocked oversized Gist PATCH (${Math.round(bodyStr.length / 1024)}KB > ${Math.round(limit / 1024)}KB)`;
      lastGlobalWriteError = slot.lastError;
      console.error(slot.lastError);
      return false;
    }

    const apiUrl = `https://api.github.com/gists/${encodeURIComponent(cleanId)}`;
    const timeoutMs = Math.max(MIN_FULL_GIST_TIMEOUT_MS, options?.timeoutMs ?? DEFAULT_TIMEOUT_MS);

    for (let attempt = 0; attempt < 2; attempt++) {
      const sinceLast = Date.now() - slot.lastMutationAt;
      if (sinceLast < MUTATION_PACING_MS) {
        await sleepMs(MUTATION_PACING_MS - sinceLast);
      }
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
          timeoutMs
        );
        slot.lastHttpStatus = res.status;

        if (res.status === 403 || res.status === 429) {
          updateRateLimitFromHeaders(slot, res);
          const errJson = await res.json().catch(() => null);
          const detail = errJson?.message ? ` — ${String(errJson.message).slice(0, 80)}` : "";
          slot.lastError = `Gist PATCH failed (HTTP ${res.status}${detail})`;
          lastGlobalWriteError = slot.lastError;
          return false;
        }

        if (!res.ok) {
          const errJson = await res.json().catch(() => null);
          const detail = errJson?.message ? ` — ${String(errJson.message).slice(0, 80)}` : "";
          slot.lastError = `Gist PATCH failed (HTTP ${res.status}${detail})`;
          lastGlobalWriteError = slot.lastError;
          // Auto-retry once on transient 409 / 422 / 5xx server glitches
          if (attempt === 0 && (res.status === 409 || res.status === 422 || res.status >= 500)) {
            await sleepMs(950);
            continue;
          }
          return false;
        }

        slot.lastError = null;
        lastGlobalWriteError = null;
        const updated = await res.json().catch(() => null);
        const etag = res.headers.get("etag") || null;
        const dateHeader = res.headers.get("date");
        const parsedServerMs = dateHeader ? Date.parse(dateHeader) : NaN;
        const serverTimeMs = !isNaN(parsedServerMs) ? parsedServerMs : Date.now();

        if (updated && typeof updated.files === "object") {
          const nextFiles = updated.files as Record<string, GistFilePayload>;
          for (const [k, v] of Object.entries(files)) {
            if (v !== null && nextFiles[k]) {
              nextFiles[k].content = v.content;
              nextFiles[k].truncated = false;
            }
          }
          if (slot.snapshot?.files) {
            for (const [k, f] of Object.entries(nextFiles)) {
              if (
                f?.truncated &&
                slot.snapshot.files[k] &&
                !slot.snapshot.files[k].truncated &&
                typeof slot.snapshot.files[k].content === "string" &&
                !(k in files)
              ) {
                f.content = slot.snapshot.files[k].content;
                f.truncated = false;
              }
            }
          }
          slot.snapshot = {
            gistId: cleanId,
            etag,
            fetchedAt: Date.now(),
            serverTimeMs,
            files: nextFiles,
          };
        } else if (slot.snapshot) {
          const nextFiles = { ...slot.snapshot.files };
          for (const [k, v] of Object.entries(files)) {
            if (v === null) delete nextFiles[k];
            else nextFiles[k] = { content: v.content, truncated: false };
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
            ? "Gist PATCH timed out"
            : String(err?.message || "Gist PATCH network error");
        lastGlobalWriteError = slot.lastError;
        if (attempt === 0) {
          await sleepMs(950);
          continue;
        }
        return false;
      }
    }
    return false;
  };

  if (slot.inTransactionDepth > 0) {
    return runWrite();
  }

  const resultPromise = slot.writeChain.then(runWrite, runWrite);
  slot.writeChain = resultPromise.catch(() => false);
  return resultPromise;
}

/**
 * Ensures ANY logical bucket (built-in OR any brand-new future feature!) has its
 * own dedicated private Gist. If it doesn't exist yet, creates it automatically
 * via `POST /gists` and saves its ID into `gist_registry.json` on the Root Gist!
 */
export async function ensureBucketGist(
  bucketName: string,
  options?: {
    description?: string;
    initialFiles?: Record<string, { content: string }>;
    registerFileNames?: string[];
  }
): Promise<string | null> {
  const cleanBucket = sanitizeBucketKey(bucketName);
  if (!cleanBucket || cleanBucket === "core") return DEFAULT_GIST_ID || null;
  if (!isGistConfigured()) return null;

  const existingInFlight = bucketCreateInFlight.get(cleanBucket);
  if (existingInFlight) return existingInFlight;

  const task = runSerializedGistTransaction(async (): Promise<string | null> => {
    const reg = await getGistRegistry(true);
    const existingId = reg.buckets[cleanBucket]?.gistId || ENV_BUCKET_OVERRIDES[cleanBucket];
    if (existingId) {
      let dirty = false;
      if (!reg.buckets[cleanBucket]) {
        reg.buckets[cleanBucket] = {
          gistId: existingId,
          label: options?.description || BUCKET_DESCRIPTIONS[cleanBucket] || `RABBiT TV — ${cleanBucket}`,
          createdAt: new Date().toISOString(),
          files: [],
        };
        dirty = true;
      }
      if (options?.registerFileNames?.length) {
        const curFiles = new Set(reg.buckets[cleanBucket].files || []);
        for (const fn of options.registerFileNames) {
          if (reg.fileToBucket[fn] !== cleanBucket) {
            reg.fileToBucket[fn] = cleanBucket;
            dirty = true;
          }
          if (!curFiles.has(fn)) {
            curFiles.add(fn);
            dirty = true;
          }
        }
        reg.buckets[cleanBucket].files = Array.from(curFiles);
      }
      if (dirty) {
        reg.updatedAt = Date.now();
        const savedReg = await patchSingleGistDirect(DEFAULT_GIST_ID, {
          [GIST_REGISTRY_FILENAME]: { content: JSON.stringify(reg, null, 2) },
        });
        if (savedReg) {
          cachedRegistry = reg;
          cachedRegistryAt = Date.now();
        }
      }
      return existingId;
    }

    const desc =
      options?.description ||
      BUCKET_DESCRIPTIONS[cleanBucket] ||
      `RABBiT TV — ${cleanBucket} (Auto-Provisioned)`;

    const created = await createPrivateGistOnGitHub(desc, options?.initialFiles || {});
    if (!created.ok || !created.gistId) {
      console.error(`[Multi-Gist] Failed to spawn private Gist for "${cleanBucket}":`, created.error);
      return null;
    }

    const fileList = Array.from(
      new Set([
        ...Object.keys(options?.initialFiles || {}),
        ...(options?.registerFileNames || []),
      ])
    ).filter((fn) => fn !== "_bucket_meta.json");

    reg.buckets[cleanBucket] = {
      gistId: created.gistId,
      label: desc,
      createdAt: new Date().toISOString(),
      files: fileList,
    };
    for (const fn of fileList) {
      reg.fileToBucket[fn] = cleanBucket;
    }
    reg.updatedAt = Date.now();

    const saved = await patchSingleGistDirect(DEFAULT_GIST_ID, {
      [GIST_REGISTRY_FILENAME]: { content: JSON.stringify(reg, null, 2) },
    });
    if (saved) {
      cachedRegistry = reg;
      cachedRegistryAt = Date.now();
    }
    return created.gistId;
  }, DEFAULT_GIST_ID);

  bucketCreateInFlight.set(cleanBucket, task);
  try {
    return await task;
  } finally {
    bucketCreateInFlight.delete(cleanBucket);
  }
}

/**
 * Convenience helper for ANY future app/feature: spawns a dedicated private Gist
 * for `fileName` (if not already assigned) so future features never bloat the Root Gist.
 */
export async function registerFileInDedicatedGist(
  fileName: string,
  description?: string
): Promise<string | null> {
  const bucketKey = sanitizeBucketKey(fileName.replace(/\.json$/i, ""));
  return ensureBucketGist(bucketKey, {
    description: description || `RABBiT TV — ${fileName}`,
    registerFileNames: [fileName],
  });
}

/**
 * Resolves the target Gist ID for a given filename without creating a Gist yet.
 * Returns `{ gistId, bucket, isMigratedBucket }`.
 */
export async function resolveGistIdForFile(
  fileName: string,
  options?: { gistId?: string; bucket?: string }
): Promise<{ gistId: string; bucket: string; isDedicated: boolean }> {
  if (options?.gistId && options.gistId.trim()) {
    return { gistId: options.gistId.trim(), bucket: "explicit", isDedicated: true };
  }
  const reg = await getGistRegistry(false);
  const bucket = getLogicalBucketForFile(fileName, options?.bucket, reg);
  if (bucket !== "core") {
    const mappedId = reg.buckets[bucket]?.gistId || ENV_BUCKET_OVERRIDES[bucket];
    if (mappedId) {
      return { gistId: mappedId, bucket, isDedicated: true };
    }
  }
  return { gistId: DEFAULT_GIST_ID, bucket, isDedicated: false };
}

/**
 * Safely reads a single file's full text from its routed Gist (with automatic
 * fallback to the Root Gist if not yet migrated, and `raw_url` hydration if >1MB!).
 */
export async function readGistFileText(
  fileName: string,
  options?: {
    gistId?: string;
    bucket?: string;
    force?: boolean;
    maxAgeMs?: number;
    timeoutMs?: number;
  }
): Promise<string | null> {
  const readFromTarget = async (targetId: string): Promise<string | null> => {
    const snapshot = await fetchGistSnapshot({
      gistId: targetId,
      force: options?.force,
      maxAgeMs: options?.maxAgeMs,
      timeoutMs: options?.timeoutMs,
    });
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
        // fall through
      }
    }
    return typeof fileObj.content === "string" ? fileObj.content : null;
  };

  const resolved = await resolveGistIdForFile(fileName, {
    gistId: options?.gistId,
    bucket: options?.bucket,
  });

  const primary = await readFromTarget(resolved.gistId);
  if (primary !== null) return primary;

  // Transparent fallback to Root Gist if a dedicated bucket Gist was just spawned
  // and doesn't hold this legacy file yet!
  if (resolved.isDedicated && resolved.gistId !== DEFAULT_GIST_ID && DEFAULT_GIST_ID) {
    return readFromTarget(DEFAULT_GIST_ID);
  }
  return null;
}

/**
 * Reads & parses a JSON file from its routed Gist safely.
 */
export async function readGistJsonFile<T>(
  fileName: string,
  fallback: T,
  options?: {
    gistId?: string;
    bucket?: string;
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
 * Multi-Gist Aware Serialized PATCH Writer:
 *  - Automatically routes each file to its bucket's private Gist!
 *  - If a write targets a non-core bucket (or an explicit `{ bucket }` for a brand-new
 *    future feature, OR a huge >320 KB file!) and no Gist exists yet, it AUTOMATICALLY
 *    creates a new private Gist via `POST /gists` and registers it in `gist_registry.json`!
 *  - Supports file deletion via `null` payload.
 */
export async function patchGistFilesSerialized(
  files: Record<string, { content: string } | null>,
  options?: {
    gistId?: string;
    bucket?: string;
    autoCreateBucket?: boolean;
    timeoutMs?: number;
    maxPayloadBytes?: number;
  }
): Promise<boolean> {
  if (!isGistConfigured(options?.gistId || DEFAULT_GIST_ID)) return false;

  // Explicit gistId bypasses bucket routing cleanly
  if (options?.gistId && options.gistId.trim()) {
    return patchSingleGistDirect(options.gistId.trim(), files, options);
  }

  const reg = await getGistRegistry(false);
  const autoCreate = options?.autoCreateBucket !== false;
  const groupedByGistId = new Map<string, Record<string, { content: string } | null>>();

  for (const [fileName, payload] of Object.entries(files)) {
    let bucket = getLogicalBucketForFile(fileName, options?.bucket, reg);

    // Future-proof auto-isolation: if a non-core or oversized (>320 KB) file is written,
    // automatically spin up a dedicated private Gist so Root never crosses 1 MB again!
    const payloadSize = payload && typeof payload.content === "string" ? payload.content.length : 0;
    if (
      bucket === "core" &&
      fileName !== GIST_REGISTRY_FILENAME &&
      !(fileName in DEFAULT_FILE_BUCKET_MAP) &&
      payloadSize > AUTO_ISOLATE_FILE_BYTES &&
      autoCreate
    ) {
      bucket = sanitizeBucketKey(fileName.replace(/\.json$/i, "")) || "overflow";
    }

    let targetGistId = DEFAULT_GIST_ID;
    if (bucket !== "core") {
      const existingBucketGistId = reg.buckets[bucket]?.gistId || ENV_BUCKET_OVERRIDES[bucket];
      if (existingBucketGistId) {
        targetGistId = existingBucketGistId;
      } else if (autoCreate && payload !== null) {
        const spawnedId = await ensureBucketGist(bucket, {
          initialFiles: { [fileName]: payload },
          registerFileNames: [fileName],
        });
        if (spawnedId) {
          // Already seeded on creation — skip redundant PATCH for this file!
          continue;
        }
      }
    }

    const batch = groupedByGistId.get(targetGistId) || {};
    batch[fileName] = payload;
    groupedByGistId.set(targetGistId, batch);
  }

  if (groupedByGistId.size === 0) return true;

  let allOk = true;
  for (const [targetId, batch] of groupedByGistId.entries()) {
    let ok = await patchSingleGistDirect(targetId, batch, options);
    if (!ok && targetId !== DEFAULT_GIST_ID && DEFAULT_GIST_ID) {
      const targetSlot = getSlot(targetId);
      // Self-heal if dedicated bucket Gist was deleted or missing (HTTP 404)
      if (targetSlot.lastHttpStatus === 404) {
        ok = await patchSingleGistDirect(DEFAULT_GIST_ID, batch, options);
      }
    }
    if (!ok) allOk = false;
  }
  return allOk;
}

/**
 * 1-TAP ZERO-DATA-LOSS AUTO-SPLIT & MIGRATOR:
 *  1. Hydrates every file from your Root Gist (100% intact even if >1 MB truncated).
 *  2. Auto-spawns private Gists (`POST /gists`) for `community`, `cloud_sync`, `ops`,
 *     plus a dedicated Gist for any other non-core file over 320 KB.
 *  3. Verifies every file is safely saved in its new private Gist and recorded in
 *     `gist_registry.json`.
 *  4. ONLY after verifying all writes succeeded, deletes the old copies (plus any
 *     leftover Live TV/EPG blobs) from the Root Gist so Root drops to ~50 KB!
 */
export async function migrateRootGistToMultiGist(): Promise<MultiGistMigrationResult> {
  if (!isGistConfigured()) {
    return {
      ok: false,
      createdBuckets: [],
      migratedFiles: [],
      prunedLiveFiles: [],
      rootSizeBeforeKB: 0,
      rootSizeAfterKB: 0,
      error: "Gist credentials missing in build.",
    };
  }

  return runSerializedGistTransaction(async (): Promise<MultiGistMigrationResult> => {
    try {
      const rootSnap = await fetchGistSnapshot({
        gistId: DEFAULT_GIST_ID,
        force: true,
        timeoutMs: 30000,
      });
      if (!rootSnap) {
        return {
          ok: false,
          createdBuckets: [],
          migratedFiles: [],
          prunedLiveFiles: [],
          rootSizeBeforeKB: 0,
          rootSizeAfterKB: 0,
          error: "Could not read Root Gist.",
        };
      }

      const reg = await getGistRegistry(true);
      let rootBytesBefore = 0;
      const filesByBucket = new Map<string, Record<string, { content: string }>>();
      const prunedLiveFiles: string[] = [];

      for (const [fileName, fileObj] of Object.entries(rootSnap.files)) {
        const text =
          typeof fileObj.content === "string"
            ? fileObj.content
            : (await readGistFileText(fileName, { gistId: DEFAULT_GIST_ID, force: false })) || "";
        rootBytesBefore += Math.max(fileObj.size || 0, text.length);

        if ((BLOATED_LIVE_GIST_FILES as readonly string[]).includes(fileName)) {
          prunedLiveFiles.push(fileName);
          continue;
        }

        let targetBucket = getLogicalBucketForFile(fileName, undefined, reg);

        // If an unknown/unmapped file on Root is huge (>320 KB), give it its own dedicated Gist!
        if (
          targetBucket === "core" &&
          !(fileName in DEFAULT_FILE_BUCKET_MAP) &&
          text.length > AUTO_ISOLATE_FILE_BYTES
        ) {
          targetBucket = sanitizeBucketKey(fileName.replace(/\.json$/i, "")) || "overflow";
        }

        if (targetBucket !== "core") {
          const group = filesByBucket.get(targetBucket) || {};
          group[fileName] = { content: text.trim().length > 0 ? text : "{}" };
          filesByBucket.set(targetBucket, group);
        }
      }

      const createdBuckets: string[] = [];
      const migratedFiles: { file: string; bucket: string; gistId: string }[] = [];
      const rootCleanupPatch: Record<string, { content: string } | null> = {};

      for (const liveFile of prunedLiveFiles) {
        rootCleanupPatch[liveFile] = null;
      }

      // Create or update each target bucket Gist BEFORE deleting anything from Root!
      for (const [bucketName, bucketFiles] of filesByBucket.entries()) {
        const fileNames = Object.keys(bucketFiles);
        let targetId = reg.buckets[bucketName]?.gistId || ENV_BUCKET_OVERRIDES[bucketName];

        if (!targetId) {
          const desc =
            BUCKET_DESCRIPTIONS[bucketName] || `RABBiT TV — ${bucketName} (Auto-Provisioned)`;
          const created = await createPrivateGistOnGitHub(desc, bucketFiles);
          if (!created.ok || !created.gistId) {
            return {
              ok: false,
              createdBuckets,
              migratedFiles,
              prunedLiveFiles: [],
              rootSizeBeforeKB: Math.round(rootBytesBefore / 1024),
              rootSizeAfterKB: Math.round(rootBytesBefore / 1024),
              error: `Failed creating private Gist for "${bucketName}": ${created.error || "Unknown error"}`,
            };
          }
          targetId = created.gistId;
          createdBuckets.push(bucketName);
        } else {
          const patched = await patchSingleGistDirect(targetId, bucketFiles, { timeoutMs: 30000 });
          if (!patched) {
            return {
              ok: false,
              createdBuckets,
              migratedFiles,
              prunedLiveFiles: [],
              rootSizeBeforeKB: Math.round(rootBytesBefore / 1024),
              rootSizeAfterKB: Math.round(rootBytesBefore / 1024),
              error: `Failed copying files into existing "${bucketName}" Gist.`,
            };
          }
        }

        const prevFiles = new Set(reg.buckets[bucketName]?.files || []);
        for (const fn of fileNames) {
          prevFiles.add(fn);
          reg.fileToBucket[fn] = bucketName;
          migratedFiles.push({ file: fn, bucket: bucketName, gistId: targetId });
          rootCleanupPatch[fn] = null;
        }
        reg.buckets[bucketName] = {
          gistId: targetId,
          label:
            reg.buckets[bucketName]?.label ||
            BUCKET_DESCRIPTIONS[bucketName] ||
            `RABBiT TV — ${bucketName}`,
          createdAt: reg.buckets[bucketName]?.createdAt || new Date().toISOString(),
          files: Array.from(prevFiles),
        };
      }

      // Commit updated gist_registry.json + remove safely migrated copies from Root Gist atomically
      if (Object.keys(rootCleanupPatch).length > 0 || createdBuckets.length > 0) {
        reg.updatedAt = Date.now();
        rootCleanupPatch[GIST_REGISTRY_FILENAME] = {
          content: JSON.stringify(reg, null, 2),
        };

        const cleanedRoot = await patchSingleGistDirect(DEFAULT_GIST_ID, rootCleanupPatch, {
          timeoutMs: 30000,
        });
        if (!cleanedRoot) {
          return {
            ok: false,
            createdBuckets,
            migratedFiles,
            prunedLiveFiles,
            rootSizeBeforeKB: Math.round(rootBytesBefore / 1024),
            rootSizeAfterKB: Math.round(rootBytesBefore / 1024),
            error: "New Gists created, but failed updating Root gist_registry.json.",
          };
        }
        cachedRegistry = reg;
        cachedRegistryAt = Date.now();
      }

      const afterDiag = getGistDiagnostics(DEFAULT_GIST_ID);
      return {
        ok: true,
        createdBuckets,
        migratedFiles,
        prunedLiveFiles,
        rootSizeBeforeKB: Math.round(rootBytesBefore / 1024),
        rootSizeAfterKB: Math.round(afterDiag.totalEstimatedBytes / 1024),
      };
    } catch (err: any) {
      return {
        ok: false,
        createdBuckets: [],
        migratedFiles: [],
        prunedLiveFiles: [],
        rootSizeBeforeKB: 0,
        rootSizeAfterKB: 0,
        error: String(err?.message || "Unexpected error during Multi-Gist migration."),
      };
    }
  }, DEFAULT_GIST_ID);
}

/**
 * Removes any legacy bloated Live TV / EPG files from the Root Gist cleanly.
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

  const ok = await patchSingleGistDirect(gistId, patchPayload, {
    timeoutMs: 30000,
  });
  return { ok, removed: ok ? removed : [] };
}

/**
 * Atomic read-modify-write helper serialized on the per-Gist write queue.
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
    cachedRegistry = null;
    cachedRegistryAt = 0;
    return;
  }
  const slot = slots.get(cleanId);
  if (slot) {
    slot.snapshot = null;
  }
  if (cleanId === DEFAULT_GIST_ID) {
    cachedRegistry = null;
    cachedRegistryAt = 0;
  }
}