// src/lib/tmdb-catalog-sync.ts
/**
 * ============================================================================
 * RABBiT TV — ON-DEVICE TMDB CATALOG DOWNLOADER & SHARED SNAPSHOT SYNC
 * ============================================================================
 * Cuts TMDB API calls dramatically as your user base grows:
 *  1. First checks your repo's shared static snapshot (`public/catalog-snapshot.json`)
 *     built by `scripts/sync-tmdb-catalog.mjs` -> ZERO per-user TMDB API calls!
 *  2. If no static snapshot exists yet, downloads the core TMDB catalogs
 *     (Trending, Popular Movies, Popular TV, In Theaters, Action, Comedy, Horror,
 *     Sci-Fi) once every 12 hours and saves them onto the user's phone storage
 *     (`/Documents/RABBiT-TV/tmdb_cache/catalog_snapshot_v1.json`) via `device-vault.ts`.
 *  3. Reading from the phone's saved catalog takes <5ms and works even on spotty Wi-Fi.
 */

import {
  readDeviceVaultJson,
  writeDeviceVaultJson,
  DEVICE_VAULT_UPDATED_EVENT,
} from "./device-vault";
import type { MediaItem } from "./tmdb-scraper";

export const TMDB_CATALOG_SYNCED_EVENT = "rabtv_tmdb_catalog_synced";

const VAULT_SNAPSHOT_FILE = "catalog_snapshot_v1.json";
const STATUS_META_KEY = "rabtv_tmdb_catalog_sync_meta_v1";
const CATALOG_TTL_MS = 12 * 60 * 60 * 1000; // Refresh at most once every 12 hours
const TMDB_BASE_URL = "https://api.themoviedb.org/3";

// Optional shared static snapshot URL built by scripts/sync-tmdb-catalog.mjs (0 TMDB calls per user!)
const SHARED_SNAPSHOT_URL =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/public/catalog-snapshot.json";

export interface TmdbCatalogSnapshot {
  v: 1;
  generatedAt: number;
  source: "shared_snapshot" | "device_direct";
  totalItems: number;
  buckets: Record<string, MediaItem[]>;
}

export interface TmdbCatalogSyncStatus {
  lastSyncedAt: number;
  totalItems: number;
  bucketCount: number;
  source: "shared_snapshot" | "device_direct" | "none";
  syncing: boolean;
}

let memSnapshot: TmdbCatalogSnapshot | null = null;
let syncInFlight: Promise<TmdbCatalogSnapshot | null> | null = null;

function readSyncStatusMeta(): TmdbCatalogSyncStatus {
  if (typeof window === "undefined") {
    return { lastSyncedAt: 0, totalItems: 0, bucketCount: 0, source: "none", syncing: false };
  }
  try {
    const raw = localStorage.getItem(STATUS_META_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        lastSyncedAt: Number(parsed?.lastSyncedAt) || 0,
        totalItems: Number(parsed?.totalItems) || 0,
        bucketCount: Number(parsed?.bucketCount) || 0,
        source: parsed?.source || "none",
        syncing: Boolean(syncInFlight),
      };
    }
  } catch {
    // ignore
  }
  return {
    lastSyncedAt: 0,
    totalItems: 0,
    bucketCount: 0,
    source: "none",
    syncing: Boolean(syncInFlight),
  };
}

function saveSyncStatusMeta(snap: TmdbCatalogSnapshot): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      STATUS_META_KEY,
      JSON.stringify({
        lastSyncedAt: snap.generatedAt,
        totalItems: snap.totalItems,
        bucketCount: Object.keys(snap.buckets || {}).length,
        source: snap.source,
      })
    );
  } catch {
    // ignore
  }
}

export function getTmdbCatalogSyncStatus(): TmdbCatalogSyncStatus {
  return readSyncStatusMeta();
}

function mapRawTmdbRows(rows: any[], fallbackType: "movie" | "tv", genreLabel: string): MediaItem[] {
  const out: MediaItem[] = [];
  for (const r of rows || []) {
    if (!r?.id || !r?.poster_path) continue;
    const mType: "movie" | "tv" =
      r.media_type === "tv" || (!r.title && r.name) ? "tv" : fallbackType;
    const title = String(r.title || r.name || "").trim();
    if (!title) continue;
    const dateStr = String(r.release_date || r.first_air_date || "");
    out.push({
      id: `${mType}-${r.id}`,
      title,
      description: String(r.overview || "").slice(0, 320),
      image: `https://image.tmdb.org/t/p/w500${r.poster_path}`,
      backdrop: r.backdrop_path
        ? `https://image.tmdb.org/t/p/w1280${r.backdrop_path}`
        : undefined,
      href: `/details?id=${r.id}&type=${mType}`,
      genre: genreLabel,
      year: dateStr.slice(0, 4) || undefined,
      rating:
        typeof r.vote_average === "number" && r.vote_average > 0
          ? r.vote_average.toFixed(1)
          : undefined,
      mediaType: mType,
      releaseDate: dateStr || undefined,
    } as MediaItem);
  }
  return out;
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 8500): Promise<any | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function tryFetchSharedSnapshot(): Promise<TmdbCatalogSnapshot | null> {
  const data = await fetchJsonWithTimeout(SHARED_SNAPSHOT_URL, 7000);
  if (!data || typeof data !== "object" || !data.buckets || typeof data.buckets !== "object") {
    return null;
  }
  const bucketKeys = Object.keys(data.buckets);
  if (bucketKeys.length === 0) return null;

  let totalItems = 0;
  for (const k of bucketKeys) {
    if (Array.isArray(data.buckets[k])) totalItems += data.buckets[k].length;
  }
  if (totalItems === 0) return null;

  return {
    v: 1,
    generatedAt: Number(data.generatedAt) || Date.now(),
    source: "shared_snapshot",
    totalItems,
    buckets: data.buckets as Record<string, MediaItem[]>,
  };
}

async function buildDirectTmdbSnapshot(): Promise<TmdbCatalogSnapshot | null> {
  const apiKey = String(((import.meta as any)?.env?.VITE_TMDB_API_KEY as string) || "").trim();
  if (!apiKey) return null;

  const jobs: Array<{ key: string; url: string; type: "movie" | "tv"; label: string }> = [
    {
      key: "home_trending",
      url: `${TMDB_BASE_URL}/trending/all/week?api_key=${encodeURIComponent(apiKey)}&language=en-US&page=1`,
      type: "movie",
      label: "Trending",
    },
    {
      key: "movies_popular",
      url: `${TMDB_BASE_URL}/movie/popular?api_key=${encodeURIComponent(apiKey)}&language=en-US&page=1`,
      type: "movie",
      label: "Movies",
    },
    {
      key: "movies_now_playing",
      url: `${TMDB_BASE_URL}/movie/now_playing?api_key=${encodeURIComponent(apiKey)}&language=en-US&page=1`,
      type: "movie",
      label: "In Theaters",
    },
    {
      key: "tv_popular",
      url: `${TMDB_BASE_URL}/tv/popular?api_key=${encodeURIComponent(apiKey)}&language=en-US&page=1`,
      type: "tv",
      label: "TV Shows",
    },
    {
      key: "genre_action",
      url: `${TMDB_BASE_URL}/discover/movie?api_key=${encodeURIComponent(apiKey)}&with_genres=28&sort_by=popularity.desc&page=1`,
      type: "movie",
      label: "Action",
    },
    {
      key: "genre_comedy",
      url: `${TMDB_BASE_URL}/discover/movie?api_key=${encodeURIComponent(apiKey)}&with_genres=35&sort_by=popularity.desc&page=1`,
      type: "movie",
      label: "Comedy",
    },
    {
      key: "genre_horror",
      url: `${TMDB_BASE_URL}/discover/movie?api_key=${encodeURIComponent(apiKey)}&with_genres=27&sort_by=popularity.desc&page=1`,
      type: "movie",
      label: "Horror",
    },
    {
      key: "genre_scifi",
      url: `${TMDB_BASE_URL}/discover/movie?api_key=${encodeURIComponent(apiKey)}&with_genres=878&sort_by=popularity.desc&page=1`,
      type: "movie",
      label: "Sci-Fi",
    },
  ];

  const results = await Promise.all(
    jobs.map(async (job) => {
      const json = await fetchJsonWithTimeout(job.url, 8000);
      const list = Array.isArray(json?.results)
        ? mapRawTmdbRows(json.results, job.type, job.label)
        : [];
      return [job.key, list] as const;
    })
  );

  const buckets: Record<string, MediaItem[]> = {};
  let totalItems = 0;
  for (const [k, list] of results) {
    if (list.length > 0) {
      buckets[k] = list;
      totalItems += list.length;
    }
  }
  if (totalItems === 0) return null;

  return {
    v: 1,
    generatedAt: Date.now(),
    source: "device_direct",
    totalItems,
    buckets,
  };
}

/**
 * Loads the saved TMDB catalog snapshot straight from the user's phone storage.
 */
export async function getCachedTmdbCatalogSnapshot(
  allowStale = true
): Promise<TmdbCatalogSnapshot | null> {
  if (memSnapshot) return memSnapshot;
  const fromDisk = await readDeviceVaultJson<TmdbCatalogSnapshot>(
    "tmdb_cache",
    VAULT_SNAPSHOT_FILE,
    { preferShared: true, allowStale }
  );
  if (fromDisk && fromDisk.buckets) {
    memSnapshot = fromDisk;
    saveSyncStatusMeta(fromDisk);
    return fromDisk;
  }
  return null;
}

/**
 * Helper to look up cached catalog items from phone disk by category/genre.
 */
export async function getCachedTmdbCategoryItems(
  category: string,
  genre?: string
): Promise<MediaItem[] | null> {
  const snap = await getCachedTmdbCatalogSnapshot(true);
  if (!snap?.buckets) return null;

  const cat = String(category || "").toLowerCase();
  const g = String(genre || "").toLowerCase();

  if (g === "action" && snap.buckets.genre_action?.length) return snap.buckets.genre_action;
  if (g === "comedy" && snap.buckets.genre_comedy?.length) return snap.buckets.genre_comedy;
  if (g === "horror" && snap.buckets.genre_horror?.length) return snap.buckets.genre_horror;
  if ((g === "sci-fi" || g === "scifi") && snap.buckets.genre_scifi?.length) {
    return snap.buckets.genre_scifi;
  }

  if (cat.includes("theater")) return snap.buckets.movies_now_playing || null;
  if (cat.includes("tv") || cat.includes("series")) return snap.buckets.tv_popular || null;
  if (cat.includes("movie")) return snap.buckets.movies_popular || null;
  return snap.buckets.home_trending || null;
}

/**
 * Downloads the TMDB catalog snapshot to the user's phone storage (`/Documents/RABBiT-TV/tmdb_cache/`).
 * Automatically skips downloading if the saved file on the phone is less than 12 hours old
 * (unless `force: true` is passed).
 */
export async function syncTmdbCatalogToDevice(options?: {
  force?: boolean;
}): Promise<TmdbCatalogSnapshot | null> {
  if (typeof window === "undefined") return null;
  const force = Boolean(options?.force);

  if (!force) {
    const existing = await getCachedTmdbCatalogSnapshot(false);
    if (existing && Date.now() - existing.generatedAt < CATALOG_TTL_MS) {
      return existing;
    }
  }

  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    try {
      // 1. Prefer shared pre-built catalog snapshot (0 TMDB calls per user!)
      let snap = await tryFetchSharedSnapshot();

      // 2. Fall back to building directly from TMDB once per 12h on this device
      if (!snap) {
        snap = await buildDirectTmdbSnapshot();
      }

      if (!snap) return await getCachedTmdbCatalogSnapshot(true);

      memSnapshot = snap;
      saveSyncStatusMeta(snap);

      // Save permanently to phone disk (`/Documents/RABBiT-TV/tmdb_cache/catalog_snapshot_v1.json`)
      await writeDeviceVaultJson("tmdb_cache", VAULT_SNAPSHOT_FILE, snap, {
        ttlMs: CATALOG_TTL_MS,
        preferShared: true,
      });

      window.dispatchEvent(new Event(TMDB_CATALOG_SYNCED_EVENT));
      window.dispatchEvent(new Event(DEVICE_VAULT_UPDATED_EVENT));
      return snap;
    } finally {
      syncInFlight = null;
    }
  })();

  return syncInFlight;
}
