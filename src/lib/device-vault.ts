// src/lib/device-vault.ts
/**
 * ============================================================================
 * RABBiT TV — PERSISTENT DEVICE VAULT, TMDB DISK CACHE & COVER-ART CACHE ENGINE
 * ============================================================================
 * Storage Layout on Android APK (via native `RabbitUpdater` plugin):
 *  - App-private external storage (`Android/data/com.rabbittv.app/files/RABBiT-TV/`):
 *      • `tmdb_cache/`            — Master `catalog_index.json`, `catalog_snapshot_v1.json`,
 *                                   `details_<type>_<id>.json`, query caches & `artwork_index.json`
 *      • `tmdb_cache/artwork/`    — Real binary `.jpg`/`.webp` cover art & backdrops (+ `.nomedia`)
 *      • `catalog_cache/`         — Public non-sensitive lists (i18n cache, Live TV guide, reviews)
 *    (Works IMMEDIATELY with ZERO storage permission prompts, visible over USB Explorer,
 *     and auto-capped via LRU pruning so 1–2GB Fire Sticks never fill up!)
 *  - Shared Documents storage (`/Documents/RABBiT-TV/` when permitted, private fallback):
 *      • `history/`               — Search history & watch-history backup
 *      • `settings/`              — Non-sensitive UI/theme/layout preference backups
 *
 * Web Browser Fallback:
 *  - JSON vaults -> IndexedDB (`rabtv_device_vault_web_v1`)
 *  - Cover art   -> Browser Cache Storage (`rabtv-artwork-v1`) + object URLs
 *
 * SECURITY BOUNDARY (STRICTLY ENFORCED):
 *  - NEVER stores unlock keys, PATs, passwords, auth tokens, admin vault PINs,
 *    or trial bypass flags in the device vault.
 */

import { getHardwareLimits } from "./settings";

export type VaultFolder = "settings" | "history" | "tmdb_cache" | "catalog_cache";
export const DEVICE_VAULT_UPDATED_EVENT = "rabtv_device_vault_updated";
export const ARTWORK_CACHE_UPDATED_EVENT = "rabtv_artwork_cache_updated";

const IDB_NAME = "rabtv_device_vault_web_v1";
const IDB_STORE = "entries";
const WEB_ARTWORK_CACHE_NAME = "rabtv-artwork-v1";
const ARTWORK_INDEX_FILE = "artwork_index.json";

const FORBIDDEN_SECURITY_KEYWORDS = [
  "keys.json",
  "web_users_vault",
  "trial_devices",
  "pat",
  "token",
  "password",
  "passcode",
  "pin_hash",
  "admin_vault",
];

interface VaultEnvelope<T> {
  v: 1;
  savedAt: number;
  expiresAt: number; // 0 = persistent (no expiry)
  data: T;
}

export interface ArtworkIndexRecord {
  fileName: string;
  tmdbPath: string;
  width: string;
  cachedAt: number;
  bytes?: number;
}

interface ArtworkIndexDoc {
  v: 1;
  updatedAt: number;
  entries: Record<string, ArtworkIndexRecord>; // key = "<width>:<tmdbPath>"
}

interface NativeVaultPlugin {
  hasStoragePermission?: () => Promise<{
    granted: boolean;
    canInstallPackages: boolean;
    sdkInt: number;
  }>;
  requestStoragePermission?: () => Promise<{
    granted: boolean;
    openedSettings?: boolean;
    prompted?: boolean;
  }>;
  writeVaultFile?: (opts: {
    folder: VaultFolder;
    fileName: string;
    content: string;
    preferShared?: boolean;
  }) => Promise<{ ok: boolean; bytes: number; sharedStorage: boolean }>;
  readVaultFile?: (opts: {
    folder: VaultFolder;
    fileName: string;
    preferShared?: boolean;
  }) => Promise<{ exists: boolean; content: string; updatedAt?: number; bytes?: number }>;
  deleteVaultFile?: (opts: {
    folder: VaultFolder;
    fileName: string;
  }) => Promise<{ deleted: boolean }>;
  downloadArtworkToVault?: (opts: {
    url: string;
    fileName: string;
  }) => Promise<{
    ok: boolean;
    cached?: boolean;
    fileName?: string;
    localPath?: string;
    bytes?: number;
    error?: string;
  }>;
  listVaultArtwork?: () => Promise<{
    artworkDir: string;
    files: string[];
    count: number;
    totalKB: number;
  }>;
  pruneVaultCache?: (opts: {
    folder: VaultFolder;
    maxAgeHours?: number;
    maxMB?: number;
    preferShared?: boolean;
  }) => Promise<{ removedCount: number; remainingBytes: number }>;
  getVaultStats?: () => Promise<{
    storageGranted: boolean;
    fileCount: number;
    artworkCount?: number;
    totalBytes: number;
    totalKB: number;
  }>;
}

function getNativeVaultPlugin(): NativeVaultPlugin | null {
  if (typeof window === "undefined") return null;
  const plugin = (window as any).Capacitor?.Plugins?.RabbitUpdater;
  if (plugin && typeof plugin.writeVaultFile === "function") {
    return plugin as NativeVaultPlugin;
  }
  return null;
}

function convertNativeFileToWebViewUrl(localPath: string): string {
  if (!localPath || typeof window === "undefined") return "";
  const cap = (window as any).Capacitor;
  if (cap && typeof cap.convertFileSrc === "function") {
    return cap.convertFileSrc(localPath);
  }
  return "";
}

function assertSafeVaultFileName(fileName: string): string {
  const lower = String(fileName || "").trim().toLowerCase();
  for (const forbidden of FORBIDDEN_SECURITY_KEYWORDS) {
    if (lower.includes(forbidden)) {
      throw new Error(`Security policy blocks storing "${fileName}" in device vault.`);
    }
  }
  const clean = String(fileName || "data.json")
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/\.{2,}/g, "_")
    .slice(0, 88);
  return clean.endsWith(".json") ? clean : `${clean}.json`;
}

// ─── Web IndexedDB Fallback (Zero localStorage Quota Bloat!) ─────────────────

let sharedWebVaultDbPromise: Promise<IDBDatabase | null> | null = null;

function openWebVaultDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  if (sharedWebVaultDbPromise) return sharedWebVaultDbPromise;

  sharedWebVaultDbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => {
          sharedWebVaultDbPromise = null;
        };
        db.onversionchange = () => {
          try {
            db.close();
          } catch {
            // ignore
          }
          sharedWebVaultDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        sharedWebVaultDbPromise = null;
        resolve(null);
      };
    } catch {
      sharedWebVaultDbPromise = null;
      resolve(null);
    }
  });
  return sharedWebVaultDbPromise;
}

async function webIdbWrite(key: string, value: string): Promise<boolean> {
  const db = await openWebVaultDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function webIdbRead(key: string): Promise<string | null> {
  const db = await openWebVaultDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(typeof req.result === "string" ? req.result : null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

// ─── Storage Permission API (Pure File & Storage — Zero Photos Prompts) ──────

export async function getDeviceStoragePermissionStatus(): Promise<{
  nativeAvailable: boolean;
  storageGranted: boolean;
  canInstallPackages: boolean;
}> {
  const plugin = getNativeVaultPlugin();
  if (!plugin?.hasStoragePermission) {
    return { nativeAvailable: false, storageGranted: true, canInstallPackages: false };
  }
  try {
    const res = await plugin.hasStoragePermission();
    return {
      nativeAvailable: true,
      storageGranted: Boolean(res?.granted),
      canInstallPackages: Boolean(res?.canInstallPackages),
    };
  } catch {
    return { nativeAvailable: true, storageGranted: false, canInstallPackages: false };
  }
}

export async function requestDeviceStoragePermission(): Promise<boolean> {
  const plugin = getNativeVaultPlugin();
  if (!plugin?.requestStoragePermission) return true;
  try {
    const res = await plugin.requestStoragePermission();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(DEVICE_VAULT_UPDATED_EVENT));
    }
    return Boolean(res?.granted);
  } catch {
    return false;
  }
}

export async function getDeviceVaultStats(): Promise<{
  nativeAvailable: boolean;
  storageGranted: boolean;
  fileCount: number;
  artworkCount: number;
  totalKB: number;
}> {
  const plugin = getNativeVaultPlugin();
  if (!plugin?.getVaultStats) {
    return {
      nativeAvailable: false,
      storageGranted: true,
      fileCount: cachedArtworkCount,
      artworkCount: cachedArtworkCount,
      totalKB: 0,
    };
  }
  try {
    const res = await plugin.getVaultStats();
    return {
      nativeAvailable: true,
      storageGranted: Boolean(res?.storageGranted),
      fileCount: Number(res?.fileCount) || 0,
      artworkCount: Number(res?.artworkCount) || cachedArtworkCount,
      totalKB: Number(res?.totalKB) || 0,
    };
  } catch {
    return {
      nativeAvailable: true,
      storageGranted: false,
      fileCount: 0,
      artworkCount: 0,
      totalKB: 0,
    };
  }
}

// ─── Core Generic Vault Read / Write ─────────────────────────────────────────

export async function writeDeviceVaultJson<T>(
  folder: VaultFolder,
  fileName: string,
  data: T,
  options?: { ttlMs?: number; preferShared?: boolean }
): Promise<boolean> {
  try {
    const safeName = assertSafeVaultFileName(fileName);
    const now = Date.now();
    const envelope: VaultEnvelope<T> = {
      v: 1,
      savedAt: now,
      expiresAt: options?.ttlMs && options.ttlMs > 0 ? now + options.ttlMs : 0,
      data,
    };
    const serialized = JSON.stringify(envelope);

    // Default: caches stay in Android/data/.../RABBiT-TV/<folder>/ (zero permissions!),
    // while personal `settings` & `history` prefer `/Documents/RABBiT-TV/` so they survive reinstalls.
    const defaultPreferShared = folder === "settings" || folder === "history";
    const preferShared =
      options?.preferShared !== undefined ? options.preferShared : defaultPreferShared;

    const plugin = getNativeVaultPlugin();
    if (plugin?.writeVaultFile) {
      const res = await plugin.writeVaultFile({
        folder,
        fileName: safeName,
        content: serialized,
        preferShared,
      });
      return Boolean(res?.ok);
    }

    return await webIdbWrite(`${folder}/${safeName}`, serialized);
  } catch {
    return false;
  }
}

export async function readDeviceVaultJson<T>(
  folder: VaultFolder,
  fileName: string,
  options?: { preferShared?: boolean; allowStale?: boolean }
): Promise<T | null> {
  try {
    const safeName = assertSafeVaultFileName(fileName);
    let raw: string | null = null;
    const defaultPreferShared = folder === "settings" || folder === "history";
    const preferShared =
      options?.preferShared !== undefined ? options.preferShared : defaultPreferShared;

    const plugin = getNativeVaultPlugin();
    if (plugin?.readVaultFile) {
      const res = await plugin.readVaultFile({
        folder,
        fileName: safeName,
        preferShared,
      });
      if (res?.exists && typeof res.content === "string") {
        raw = res.content;
      }
    } else {
      raw = await webIdbRead(`${folder}/${safeName}`);
    }

    if (!raw) return null;
    const parsed = JSON.parse(raw) as VaultEnvelope<T>;
    if (!parsed || typeof parsed !== "object" || !("data" in parsed)) {
      return null;
    }

    if (
      !options?.allowStale &&
      parsed.expiresAt > 0 &&
      Date.now() > parsed.expiresAt
    ) {
      return null;
    }

    return parsed.data;
  } catch {
    return null;
  }
}

// ─── On-Device Cover Art & Backdrop Disk Cache + Index Engine ────────────────

interface ParsedTmdbImage {
  normalizedUrl: string;
  width: string;
  tmdbPath: string; // e.g. "/abc123.jpg"
  fileName: string; // e.g. "w500_abc123.jpg"
  cacheKey: string; // e.g. "w500:/abc123.jpg"
}

const artworkUrlMap = new Map<string, string>(); // fileName -> WebView local URL (or blob URL)
const artworkInFlight = new Set<string>();
const artworkQueue: Array<{ parsed: ParsedTmdbImage; priority: boolean }> = [];
let artworkDirPath = "";
let artworkActiveWorkers = 0;
let artworkIndexInitPromise: Promise<void> | null = null;
let artworkIndexDoc: ArtworkIndexDoc = { v: 1, updatedAt: 0, entries: {} };
let artworkIndexFlushTimer: number | null = null;
let cachedArtworkCount = 0;

const MAX_CONCURRENT_ARTWORK_DOWNLOADS = 3;
const MAX_QUEUED_ARTWORK_ITEMS = 140;

export function parseTmdbImageUrl(rawUrl: string | null | undefined): ParsedTmdbImage | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // Support either full https://image.tmdb.org/t/p/<width>/<file> OR bare TMDB path "/xyz.jpg"
  let width = "w500";
  let tmdbPath = "";
  let normalizedUrl = trimmed;

  const fullMatch = trimmed.match(
    /^https:\/\/(?:image\.tmdb\.org|media\.themoviedb\.org)\/t\/p\/([a-z0-9_]+)(\/[a-zA-Z0-9._-]+)$/i
  );
  if (fullMatch) {
    width = fullMatch[1].toLowerCase();
    tmdbPath = fullMatch[2];
    normalizedUrl = `https://image.tmdb.org/t/p/${width}${tmdbPath}`;
  } else if (/^\/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)$/i.test(trimmed)) {
    width = getHardwareLimits().tmdbPosterSize || "w500";
    tmdbPath = trimmed;
    normalizedUrl = `https://image.tmdb.org/t/p/${width}${tmdbPath}`;
  } else {
    return null;
  }

  const cleanFile = tmdbPath.replace(/^\//, "").replace(/[^a-zA-Z0-9._-]/g, "_");
  const fileName = `${width}_${cleanFile}`.slice(0, 88);
  return {
    normalizedUrl,
    width,
    tmdbPath,
    fileName,
    cacheKey: `${width}:${tmdbPath}`,
  };
}

function scheduleArtworkIndexFlush(): void {
  if (typeof window === "undefined") return;
  if (artworkIndexFlushTimer !== null) return;
  artworkIndexFlushTimer = window.setTimeout(() => {
    artworkIndexFlushTimer = null;
    artworkIndexDoc.updatedAt = Date.now();
    // Cap index entries at 1,800 newest to stay tiny and fast
    const keys = Object.keys(artworkIndexDoc.entries);
    if (keys.length > 1800) {
      const sorted = keys.sort(
        (a, b) =>
          (artworkIndexDoc.entries[b]?.cachedAt || 0) -
          (artworkIndexDoc.entries[a]?.cachedAt || 0)
      );
      const nextEntries: Record<string, ArtworkIndexRecord> = {};
      for (const k of sorted.slice(0, 1800)) {
        nextEntries[k] = artworkIndexDoc.entries[k];
      }
      artworkIndexDoc.entries = nextEntries;
    }
    void writeDeviceVaultJson("tmdb_cache", ARTWORK_INDEX_FILE, artworkIndexDoc, {
      ttlMs: 0,
      preferShared: false,
    });
  }, 2800);
}

/**
 * Hydrates the in-memory cover-art index from native `tmdb_cache/artwork/` (or Web
 * Cache Storage) once on app boot so `getCachedArtworkSrcSync()` resolves local files in 0ms!
 */
export function initArtworkCacheIndex(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (artworkIndexInitPromise) return artworkIndexInitPromise;

  artworkIndexInitPromise = (async () => {
    try {
      const savedIdx = await readDeviceVaultJson<ArtworkIndexDoc>(
        "tmdb_cache",
        ARTWORK_INDEX_FILE,
        { preferShared: false, allowStale: true }
      );
      if (savedIdx?.entries && typeof savedIdx.entries === "object") {
        artworkIndexDoc = savedIdx;
      }

      const plugin = getNativeVaultPlugin();
      if (plugin?.listVaultArtwork) {
        const res = await plugin.listVaultArtwork();
        if (res?.artworkDir && Array.isArray(res.files)) {
          artworkDirPath = res.artworkDir.replace(/\/+$/, "");
          for (const fname of res.files) {
            if (!fname) continue;
            const localUri = convertNativeFileToWebViewUrl(
              `${artworkDirPath}/${fname}`
            );
            if (localUri) artworkUrlMap.set(fname, localUri);
          }
          cachedArtworkCount = artworkUrlMap.size;
          window.dispatchEvent(new Event(ARTWORK_CACHE_UPDATED_EVENT));
          return;
        }
      }

      // Web Browser Cache Storage hydration (keeps known URLs warm)
      if ("caches" in window) {
        const cache = await window.caches.open(WEB_ARTWORK_CACHE_NAME);
        const reqs = await cache.keys();
        cachedArtworkCount = reqs.length;
      }
    } catch {
      // non-fatal
    }
  })();

  return artworkIndexInitPromise;
}

export function getCachedArtworkCount(): number {
  return Math.max(cachedArtworkCount, artworkUrlMap.size);
}

/**
 * Synchronous 0ms lookup: if the TMDB cover art / backdrop is already downloaded
 * in `Android/data/com.rabbittv.app/files/RABBiT-TV/tmdb_cache/artwork/`, returns
 * its instant local WebView URL (`Capacitor.convertFileSrc(...)`).
 * Also checks alternate width (`w500` <-> `w342`) so switching RAM mode still hits disk!
 */
export function getCachedArtworkSrcSync(rawUrl: string | null | undefined): string {
  if (!rawUrl) return "";
  const parsed = parseTmdbImageUrl(rawUrl);
  if (!parsed) return rawUrl;

  const exact = artworkUrlMap.get(parsed.fileName);
  if (exact) return exact;

  // Fallback to alternate cached resolution if present on disk
  const altWidth = parsed.width === "w342" ? "w500" : parsed.width === "w500" ? "w342" : "";
  if (altWidth) {
    const cleanFile = parsed.tmdbPath.replace(/^\//, "").replace(/[^a-zA-Z0-9._-]/g, "_");
    const altFileName = `${altWidth}_${cleanFile}`.slice(0, 88);
    const altHit = artworkUrlMap.get(altFileName);
    if (altHit) return altHit;
  }

  return parsed.normalizedUrl;
}

/**
 * Drops a broken local artwork mapping if an `<img>` ever fails to load a pruned file.
 */
export function evictBrokenLocalArtwork(rawUrl: string | null | undefined): void {
  const parsed = parseTmdbImageUrl(rawUrl);
  if (!parsed) return;
  artworkUrlMap.delete(parsed.fileName);
}

async function runSingleArtworkDownload(parsed: ParsedTmdbImage): Promise<void> {
  const plugin = getNativeVaultPlugin();
  if (plugin?.downloadArtworkToVault) {
    const res = await plugin.downloadArtworkToVault({
      url: parsed.normalizedUrl,
      fileName: parsed.fileName,
    });
    if (res?.ok && res.localPath) {
      const webUrl = convertNativeFileToWebViewUrl(res.localPath);
      if (webUrl) {
        artworkUrlMap.set(parsed.fileName, webUrl);
        cachedArtworkCount = artworkUrlMap.size;
      }
      artworkIndexDoc.entries[parsed.cacheKey] = {
        fileName: parsed.fileName,
        tmdbPath: parsed.tmdbPath,
        width: parsed.width,
        cachedAt: Date.now(),
        bytes: res.bytes,
      };
      scheduleArtworkIndexFlush();
      if (!res.cached && typeof window !== "undefined") {
        window.dispatchEvent(new Event(ARTWORK_CACHE_UPDATED_EVENT));
      }
    }
    return;
  }

  // Web Browser Cache Storage fallback (caches real image response offline)
  if (typeof window !== "undefined" && "caches" in window) {
    try {
      const cache = await window.caches.open(WEB_ARTWORK_CACHE_NAME);
      const existing = await cache.match(parsed.normalizedUrl);
      if (!existing) {
        const resp = await fetch(parsed.normalizedUrl, { mode: "cors" });
        if (resp.ok) {
          await cache.put(parsed.normalizedUrl, resp.clone());
          cachedArtworkCount++;
          artworkIndexDoc.entries[parsed.cacheKey] = {
            fileName: parsed.fileName,
            tmdbPath: parsed.tmdbPath,
            width: parsed.width,
            cachedAt: Date.now(),
          };
          scheduleArtworkIndexFlush();
        }
      }
    } catch {
      // ignore offline/CORS fetch error
    }
  }
}

function pumpArtworkQueue(): void {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  while (
    artworkActiveWorkers < MAX_CONCURRENT_ARTWORK_DOWNLOADS &&
    artworkQueue.length > 0
  ) {
    const next = artworkQueue.shift()!;
    if (artworkUrlMap.has(next.parsed.fileName)) {
      artworkInFlight.delete(next.parsed.fileName);
      continue;
    }
    artworkActiveWorkers++;
    void runSingleArtworkDownload(next.parsed)
      .catch(() => {})
      .finally(() => {
        artworkInFlight.delete(next.parsed.fileName);
        artworkActiveWorkers = Math.max(0, artworkActiveWorkers - 1);
        pumpArtworkQueue();
      });
  }
}

/**
 * Queues a TMDB poster/backdrop URL to be downloaded to `tmdb_cache/artwork/` and
 * indexed in `artwork_index.json` in the background without blocking UI rendering.
 */
export function queueArtworkDownload(
  rawUrl: string | null | undefined,
  priority = false
): void {
  if (typeof window === "undefined") return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;

  const parsed = parseTmdbImageUrl(rawUrl);
  if (!parsed) return;
  if (artworkUrlMap.has(parsed.fileName) || artworkInFlight.has(parsed.fileName)) {
    return;
  }

  if (artworkQueue.length >= MAX_QUEUED_ARTWORK_ITEMS) {
    if (!priority) return;
    artworkQueue.pop();
  }

  artworkInFlight.add(parsed.fileName);
  if (priority) {
    artworkQueue.unshift({ parsed, priority: true });
  } else {
    artworkQueue.push({ parsed, priority: false });
  }
  pumpArtworkQueue();
}

export function queueArtworkBatch(
  urls: Array<string | null | undefined>,
  maxCount = 24,
  priority = false
): void {
  let added = 0;
  for (const u of urls) {
    if (added >= maxCount) break;
    const parsed = parseTmdbImageUrl(u);
    if (!parsed) continue;
    if (artworkUrlMap.has(parsed.fileName) || artworkInFlight.has(parsed.fileName)) {
      continue;
    }
    queueArtworkDownload(parsed.normalizedUrl, priority);
    added++;
  }
}

// ─── High-Level Helpers: TMDB Catalog Cache, Details Cache, History & Settings ─

const DEFAULT_TMDB_CATALOG_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const DEFAULT_TMDB_DETAILS_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const DEFAULT_PUBLIC_CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

function hashCacheKey(raw: string): string {
  let h = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/** Saves a TMDB catalog row or query result inside `Android/data/.../RABBiT-TV/tmdb_cache/` */
export function saveTmdbCatalogCache<T>(
  cacheKey: string,
  items: T,
  ttlMs = DEFAULT_TMDB_CATALOG_TTL_MS
): Promise<boolean> {
  const fileName = `tmdb_${hashCacheKey(cacheKey)}.json`;
  return writeDeviceVaultJson("tmdb_cache", fileName, items, {
    ttlMs,
    preferShared: false,
  });
}

/** Reads a fresh (or stale fallback) TMDB catalog from local disk */
export function readTmdbCatalogCache<T>(
  cacheKey: string,
  allowStale = false
): Promise<T | null> {
  const fileName = `tmdb_${hashCacheKey(cacheKey)}.json`;
  return readDeviceVaultJson<T>("tmdb_cache", fileName, {
    preferShared: false,
    allowStale,
  });
}

/** Saves a full TMDB Movie/TV Details payload (credits, external_ids, recommendations, trailer) */
export function saveTmdbDetailsDiskCache<T>(
  mediaType: "movie" | "tv",
  id: string,
  payload: T,
  ttlMs = DEFAULT_TMDB_DETAILS_TTL_MS
): Promise<boolean> {
  const cleanId = String(id || "").replace(/^(movie|tv)-/i, "").trim();
  if (!cleanId) return Promise.resolve(false);
  return writeDeviceVaultJson("tmdb_cache", `details_${mediaType}_${cleanId}.json`, payload, {
    ttlMs,
    preferShared: false,
  });
}

/** Reads a cached full TMDB Details payload straight from phone disk (0 TMDB API calls!) */
export function readTmdbDetailsDiskCache<T>(
  mediaType: "movie" | "tv",
  id: string,
  allowStale = false
): Promise<T | null> {
  const cleanId = String(id || "").replace(/^(movie|tv)-/i, "").trim();
  if (!cleanId) return Promise.resolve(null);
  return readDeviceVaultJson<T>("tmdb_cache", `details_${mediaType}_${cleanId}.json`, {
    preferShared: false,
    allowStale,
  });
}

/** Caches non-sensitive public data (e.g. Live TV catalog, reviews, i18n) */
export function savePublicCatalogDiskCache<T>(
  name: string,
  payload: T,
  ttlMs = DEFAULT_PUBLIC_CACHE_TTL_MS
): Promise<boolean> {
  return writeDeviceVaultJson("catalog_cache", `${name}.json`, payload, {
    ttlMs,
    preferShared: false,
  });
}

export function readPublicCatalogDiskCache<T>(
  name: string,
  allowStale = false
): Promise<T | null> {
  return readDeviceVaultJson<T>("catalog_cache", `${name}.json`, {
    preferShared: false,
    allowStale,
  });
}

/** Saves user's Search History persistently to `/Documents/RABBiT-TV/history/` */
export function savePersistentSearchHistory(terms: string[]): Promise<boolean> {
  return writeDeviceVaultJson("history", "search_history.json", terms.slice(0, 25), {
    ttlMs: 0,
    preferShared: true,
  });
}

export function loadPersistentSearchHistory(): Promise<string[] | null> {
  return readDeviceVaultJson<string[]>("history", "search_history.json", {
    preferShared: true,
  });
}

/** Saves non-sensitive UI settings, favorites & My List to `/Documents/RABBiT-TV/settings/` */
export function savePersistentSettingsBackup(
  snapshot: Record<string, unknown>
): Promise<boolean> {
  return writeDeviceVaultJson("settings", "user_preferences_backup.json", snapshot, {
    ttlMs: 0,
    preferShared: true,
  });
}

export function loadPersistentSettingsBackup(): Promise<Record<string, unknown> | null> {
  return readDeviceVaultJson<Record<string, unknown>>(
    "settings",
    "user_preferences_backup.json",
    { preferShared: true }
  );
}

/** Sweeps expired TMDB caches & caps artwork size (25 MB on 1-2GB sticks, 60 MB on 4GB+ phones) */
export async function runDeviceVaultMaintenance(): Promise<void> {
  const plugin = getNativeVaultPlugin();
  if (!plugin?.pruneVaultCache) return;
  const isLowRam = getHardwareLimits().effectiveMode === "low";
  try {
    await Promise.all([
      plugin.pruneVaultCache({
        folder: "tmdb_cache",
        maxAgeHours: 72,
        maxMB: isLowRam ? 25 : 60,
        preferShared: false,
      }),
      plugin.pruneVaultCache({
        folder: "catalog_cache",
        maxAgeHours: 24,
        maxMB: 12,
        preferShared: false,
      }),
    ]);
  } catch {
    // non-fatal maintenance sweep
  }
}