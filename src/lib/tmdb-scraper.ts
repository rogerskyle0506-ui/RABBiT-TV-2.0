// src/lib/tmdb-scraper.ts
/**
 * ============================================================================
 * RABBiT TV — REGIONAL PRIORITY-FIRST TMDB CATALOG ENGINE (NEVER EMPTY!)
 * ============================================================================
 * 3-Tier Priority Cascade for Regional & Language Feeds:
 *  - Tier 1 (Primary First): Prioritizes movies, TV shows & spoken-language
 *    media matching the user's active Region / Language (e.g., Russian `ru`,
 *    British `GB`, Ukrainian `uk`, Spanish `es`, German `DE`, etc.) with
 *    localized TMDB metadata & matching `watch_region`.
 *  - Tier 2 (Secondary Language Backfill): Whenever Tier 1 runs low on a niche
 *    genre or deeper page, seamlessly backfills from the user's secondary OS
 *    language (defaulting to English) so primary titles ALWAYS appear FIRST.
 *  - Tier 3 (Global Popular Safety Net): Guarantees zero empty catalogs even
 *    on rare combinations (e.g., niche genre + regional streaming provider).
 */

import {
  getOptimalTmdbImageWidth,
  getSavedUserAge,
  getKidsModeLocked,
  purgeOldTmdbCaches,
} from "./settings";
import {
  readTmdbCatalogCache,
  saveTmdbCatalogCache,
  getCachedArtworkSrcSync,
  queueArtworkBatch,
} from "./device-vault";
import {
  getCachedTmdbCatalogSnapshot,
  syncTmdbCatalogToDevice,
  indexMediaItemsToDevice,
} from "./tmdb-catalog-sync";
import {
  getActiveRegionProfile,
  getActiveTmdbLanguage,
  getRegionProfileForGlobalFeed,
  getSecondaryFallbackLanguage,
  REGION_PROFILE_UPDATED_EVENT,
  type LocaleRegionProfile,
} from "./auto-translate";

export type MediaItem = {
  id: string;
  title: string;
  description: string;
  image: string;
  href: string;
  genre?: string;
  year?: string;
  rating?: string;
  mediaType?: "movie" | "tv";
  releaseDate?: string;
  genreIds?: number[];
  certification?: string;
  regionTier?: "primary" | "secondary" | "global";
};

export type ScrapeResult = {
  source: string;
  items: MediaItem[];
  fetchedAt: string;
  message?: string;
  page?: number;
  totalPages?: number;
};

const TMDB_API_KEY =
  ((import.meta as any).env?.VITE_TMDB_API_KEY as string) || "";

const TMDB_BASE_URL = "https://api.themoviedb.org/3/";
// Uses rabtv_cache_ prefix so settings.ts purgeOldTmdbCaches() automatically cleans it
const STORAGE_PREFIX = "rabtv_cache_catalog_v21_";
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6-hour freshness window
const FETCH_TIMEOUT_MS = 8500; // Prevent UI hangs on slow TV Wi-Fi
const ITEMS_PER_PAGE = 20;
const MAX_CACHED_ITEMS_PER_KEY = 100;
const MAX_MEMORY_CACHE_KEYS = 48;

interface CachedCatalogEntry {
  items: MediaItem[];
  maxApiPageReached: number;
  totalAvailablePages: number;
  isFullyLoaded: boolean;
  cachedAt: number;
}

// Bounded LRU in-memory session cache (protects 1-2GB sticks from RAM creep)
const memoryCatalogCache = new Map<string, CachedCatalogEntry>();

function setMemoryCacheBounded(key: string, entry: CachedCatalogEntry): void {
  if (memoryCatalogCache.has(key)) {
    memoryCatalogCache.delete(key);
  } else if (memoryCatalogCache.size >= MAX_MEMORY_CACHE_KEYS) {
    const oldest = memoryCatalogCache.keys().next().value;
    if (oldest !== undefined) memoryCatalogCache.delete(oldest);
  }
  memoryCatalogCache.set(key, entry);
}

// Clear in-memory catalog immediately whenever user switches Region / Global Feed
if (typeof window !== "undefined") {
  const clearMem = () => memoryCatalogCache.clear();
  window.addEventListener("rabtv_global_feed_updated", clearMem);
  window.addEventListener(REGION_PROFILE_UPDATED_EVENT, clearMem);
}

let lastRequestTimestamp = 0;
const MIN_REQUEST_INTERVAL_MS = 160;

async function throttleRequest() {
  const now = Date.now();
  const timeSinceLast = now - lastRequestTimestamp;
  if (timeSinceLast < MIN_REQUEST_INTERVAL_MS) {
    await new Promise((resolve) =>
      setTimeout(resolve, MIN_REQUEST_INTERVAL_MS - timeSinceLast)
    );
  }
  lastRequestTimestamp = Date.now();
}

const genreMap: Record<number, string> = {
  28: "Action",
  12: "Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  14: "Fantasy",
  36: "History",
  27: "Horror",
  10402: "Music",
  9648: "Mystery",
  10749: "Romance",
  878: "Sci-Fi",
  10770: "TV Movie",
  53: "Thriller",
  10752: "War",
  37: "Western",
  10759: "Action & Adventure",
  10762: "Kids",
  10763: "News",
  10764: "Reality-TV",
  10765: "Sci-Fi & Fantasy",
  10766: "Soap",
  10767: "Talk-Show",
  10768: "War & Politics",
};

interface GenreQuerySpec {
  movieGenres?: string;
  tvGenres?: string;
  movieKeywords?: string;
  tvKeywords?: string;
  movieExtra?: Record<string, string>;
  tvExtra?: Record<string, string>;
  preferTvOnly?: boolean;
  preferMovieOnly?: boolean;
  requireAdultAge?: boolean;
}

const GENRE_SPECS: Record<string, GenreQuerySpec> = {
  action: { movieGenres: "28", tvGenres: "10759" },
  adult: {
    movieExtra: {
      certification_country: "US",
      certification: "R",
      "vote_count.gte": "50",
    },
    tvGenres: "18,80",
    tvExtra: { "vote_count.gte": "50" },
    requireAdultAge: true,
  },
  adventure: { movieGenres: "12", tvGenres: "10759" },
  animation: { movieGenres: "16", tvGenres: "16" },
  biography: {
    movieGenres: "18,36",
    movieKeywords: "9672",
    tvGenres: "99,18",
    tvKeywords: "9672",
  },
  comedy: { movieGenres: "35", tvGenres: "35" },
  crime: { movieGenres: "80", tvGenres: "80" },
  documentary: { movieGenres: "99", tvGenres: "99" },
  drama: { movieGenres: "18", tvGenres: "18" },
  family: { movieGenres: "10751", tvGenres: "10751" },
  fantasy: { movieGenres: "14", tvGenres: "10765" },
  "film noir": {
    movieGenres: "80,9648",
    movieKeywords: "10714",
    tvGenres: "80,9648",
    preferMovieOnly: true,
  },
  "game show": {
    tvGenres: "10764",
    tvKeywords: "10085",
    movieGenres: "35",
    preferTvOnly: true,
  },
  history: { movieGenres: "36", tvGenres: "99,10768" },
  horror: { movieGenres: "27", tvGenres: "9648,10765" },
  musical: {
    movieGenres: "10402",
    movieKeywords: "4344",
    tvGenres: "35,18",
    tvKeywords: "4344",
  },
  music: { movieGenres: "10402", tvGenres: "99" },
  mystery: { movieGenres: "9648", tvGenres: "9648" },
  news: { tvGenres: "10763", movieGenres: "99", preferTvOnly: true },
  "reality-tv": { tvGenres: "10764", movieGenres: "99", preferTvOnly: true },
  romance: { movieGenres: "10749", tvGenres: "18" },
  "sci-fi": { movieGenres: "878", tvGenres: "10765" },
  "sci-fi & fantasy": { movieGenres: "878,14", tvGenres: "10765" },
  short: {
    movieExtra: { "with_runtime.lte": "45", "vote_count.gte": "10" },
    tvExtra: { "with_runtime.lte": "30" },
    preferMovieOnly: true,
  },
  sport: {
    movieKeywords: "6075",
    tvKeywords: "6075",
    movieGenres: "99,18",
    tvGenres: "99",
  },
  "talk-show": { tvGenres: "10767", movieGenres: "35", preferTvOnly: true },
  thriller: { movieGenres: "53", tvGenres: "80,9648" },
  war: { movieGenres: "10752", tvGenres: "10768" },
  western: { movieGenres: "37", tvGenres: "37" },
};

const providerIdMap: Record<string, string> = {
  Netflix: "8",
  Prime: "119",
  "Prime Video": "119",
  "Disney+": "337",
  Disney: "337",
};

function getGenreName(genreIds: number[]): string {
  if (!genreIds || genreIds.length === 0) return "Entertainment";
  const mappedGenres = genreIds.map((id) => genreMap[id]).filter(Boolean);
  return mappedGenres.length > 0 ? mappedGenres.join(", ") : "Entertainment";
}

function mapTmdbItemToMediaItem(
  item: Record<string, unknown>,
  mediaType: "movie" | "tv",
  imageWidth: "w342" | "w500",
  regionTier?: "primary" | "secondary" | "global"
): MediaItem | null {
  const title = (item.title || item.name) as string | undefined;
  if (!title) return null;

  const releaseDate = (item.release_date || item.first_air_date || "") as string;

  if (releaseDate) {
    const releaseTime = new Date(releaseDate).getTime();
    const maxAllowedTime = Date.now() + 30 * 24 * 60 * 60 * 1000;
    if (!isNaN(releaseTime) && releaseTime > maxAllowedTime) {
      return null;
    }
  }

  const tmdbId = item.id;
  const uniqueId = `${mediaType}-${tmdbId}`;
  const year = releaseDate.split("-")[0];
  const voteAverage = item.vote_average as number | undefined;
  const rating =
    typeof voteAverage === "number" && voteAverage > 0
      ? voteAverage.toFixed(1)
      : undefined;
  const posterPath = item.poster_path as string | undefined;
  const imagePath = posterPath
    ? `https://image.tmdb.org/t/p/${imageWidth}${posterPath}`
    : "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=900&q=80";
  const genreIds = Array.isArray(item.genre_ids)
    ? (item.genre_ids as number[])
    : [];
  const genre = getGenreName(genreIds);
  const description =
    (item.overview as string) || "Discover this title on RABBiT TV";

  return {
    id: uniqueId,
    title,
    description,
    image: imagePath,
    href: `/details?id=${tmdbId}&type=${mediaType}`,
    genre,
    year: year || undefined,
    rating,
    mediaType,
    releaseDate,
    genreIds,
    certification: item.adult ? "R" : undefined,
    regionTier,
  };
}

async function fetchTmdb(
  endpoint: string,
  page = 1,
  extraParams: Record<string, string> = {}
): Promise<Record<string, unknown>> {
  await throttleRequest();

  const url = new URL(endpoint, TMDB_BASE_URL);
  if (TMDB_API_KEY) {
    url.searchParams.set("api_key", TMDB_API_KEY);
  }
  url.searchParams.set("page", page.toString());
  url.searchParams.set("include_adult", "false");
  if (!extraParams.language) {
    url.searchParams.set("language", getActiveTmdbLanguage());
  }

  for (const [key, value] of Object.entries(extraParams)) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, value);
    }
  }

  const controller = new AbortController();
  const timer =
    typeof window !== "undefined"
      ? window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
      : setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url.toString(), { signal: controller.signal });
    if (!response.ok) {
      throw new Error(
        `TMDB request failed: ${response.status} ${response.statusText}`
      );
    }
    return (await response.json()) as Record<string, unknown>;
  } finally {
    if (typeof window !== "undefined") {
      window.clearTimeout(timer as number);
    } else {
      clearTimeout(timer);
    }
  }
}

interface ResolvedRegionStrategy {
  activeProfile: LocaleRegionProfile | null;
  primaryParams: Record<string, string>;
  secondaryParams: Record<string, string> | null;
  watchRegion: string;
  tmdbLocale: string;
  regionCacheTag: string;
}

/**
 * Resolves the exact Primary + Secondary Regional Priority strategy for any
 * sub-feed OR active region profile (even when combined with Netflix/Prime/Disney+!).
 */
function resolveRegionStrategy(cleanSubFeed?: string): ResolvedRegionStrategy {
  const activeProfile = getActiveRegionProfile();
  const isProviderFeed = Boolean(cleanSubFeed && providerIdMap[cleanSubFeed]);

  // Explicit non-provider regional sub-feed takes priority; if user clicked Netflix/Prime/Disney+,
  // keep their active regional profile so Russian/British Netflix/Prime/Disney+ titles STILL come first!
  const feedProfile = !isProviderFeed && cleanSubFeed
    ? getRegionProfileForGlobalFeed(cleanSubFeed)
    : null;
  const effectiveProfile = feedProfile || activeProfile;

  const primaryParams: Record<string, string> = {};
  let secondaryParams: Record<string, string> | null = null;
  let watchRegion = "CA";
  let tmdbLocale = getActiveTmdbLanguage();
  let regionCacheTag = "global";

  if (!isProviderFeed && cleanSubFeed === "English") {
    primaryParams.with_original_language = "en";
    regionCacheTag = "en";
  } else if (effectiveProfile) {
    primaryParams.with_original_language = effectiveProfile.originalLanguage;
    if (effectiveProfile.originCountry) {
      primaryParams.with_origin_country = effectiveProfile.originCountry;
    }
    watchRegion = effectiveProfile.watchRegion || "CA";
    tmdbLocale = effectiveProfile.tmdbLocale || tmdbLocale;
    regionCacheTag = effectiveProfile.key;

    // Tier 2 Secondary Backfill:
    // - For country-pinned English variants (e.g. British GB / Canadian CA / Australian AU),
    //   Tier 2 widens to all English-language titles (`with_original_language: "en"` without country pin).
    // - For non-English languages (e.g. Russian `ru`, Ukrainian `uk`, Spanish `es`),
    //   Tier 2 backfills with the user's secondary OS language (defaulting to English `en`).
    if (effectiveProfile.originCountry && effectiveProfile.originalLanguage === "en") {
      secondaryParams = { with_original_language: "en" };
    } else {
      const secLang = getSecondaryFallbackLanguage(effectiveProfile.originalLanguage);
      secondaryParams = { with_original_language: secLang || "en" };
    }
  }

  return {
    activeProfile: effectiveProfile,
    primaryParams,
    secondaryParams,
    watchRegion,
    tmdbLocale,
    regionCacheTag,
  };
}

function readCatalogCache(storageKey: string): CachedCatalogEntry | null {
  const mem = memoryCatalogCache.get(storageKey);
  if (mem && Date.now() - mem.cachedAt < CACHE_TTL_MS) {
    return mem;
  }

  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedCatalogEntry;
    if (
      parsed &&
      Array.isArray(parsed.items) &&
      typeof parsed.cachedAt === "number" &&
      Date.now() - parsed.cachedAt < CACHE_TTL_MS
    ) {
      setMemoryCacheBounded(storageKey, parsed);
      return parsed;
    }
  } catch {
    // ignore corrupt cache
  }
  return null;
}

function writeCatalogCache(
  storageKey: string,
  entry: CachedCatalogEntry
): void {
  const capped: CachedCatalogEntry = {
    ...entry,
    items: entry.items.slice(0, MAX_CACHED_ITEMS_PER_KEY),
  };
  setMemoryCacheBounded(storageKey, capped);

  void saveTmdbCatalogCache<CachedCatalogEntry>(storageKey, capped, CACHE_TTL_MS);

  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(storageKey, JSON.stringify(capped));
  } catch {
    try {
      purgeOldTmdbCaches();
      localStorage.setItem(storageKey, JSON.stringify(capped));
    } catch {
      // Fall back to in-memory + device-vault cache
    }
  }
}

async function readCatalogCacheWithDisk(
  storageKey: string,
  allowStale = false
): Promise<CachedCatalogEntry | null> {
  const fast = readCatalogCache(storageKey);
  if (fast) return fast;

  try {
    const diskEntry = await readTmdbCatalogCache<CachedCatalogEntry>(
      storageKey,
      allowStale
    );
    if (diskEntry && Array.isArray(diskEntry.items) && diskEntry.items.length > 0) {
      if (allowStale || Date.now() - (diskEntry.cachedAt || 0) < CACHE_TTL_MS) {
        setMemoryCacheBounded(storageKey, diskEntry);
        return diskEntry;
      }
    }
  } catch {
    // non-fatal disk read error
  }
  return null;
}

const SNAPSHOT_GENRE_BUCKET_MAP: Record<string, string> = {
  action: "genre_action",
  drama: "genre_drama",
  comedy: "genre_comedy",
  "sci-fi": "genre_scifi",
  horror: "genre_horror",
  thriller: "genre_thriller",
  animation: "genre_animation",
  documentary: "genre_documentary",
};

async function tryServeFromDeviceSnapshot(params: {
  category: string;
  normalizedGenre: string;
  cleanSubFeed?: string;
  hasActiveRegion: boolean;
  page: number;
  imageWidth: "w342" | "w500";
}): Promise<ScrapeResult | null> {
  const { category, normalizedGenre, cleanSubFeed, hasActiveRegion, page, imageWidth } = params;

  // Regional profiles & streaming providers require live priority-filtered queries
  if (cleanSubFeed || hasActiveRegion || providerIdMap[category]) return null;

  let snap = await getCachedTmdbCatalogSnapshot(false);
  if (!snap && page === 1) {
    snap = await syncTmdbCatalogToDevice({ force: false });
  }
  if (!snap?.buckets) return null;

  const isTvTab = category === "Series" || category === "TV Shows";
  const isMovieTab = category === "Movies";
  const isInTheaters = category === "In Theaters";

  let matchedItems: MediaItem[] | null = null;
  let totalPages = 1;

  if (normalizedGenre === "trending") {
    if (isInTheaters && page === 1 && snap.buckets.movies_now_playing?.length) {
      matchedItems = snap.buckets.movies_now_playing;
      totalPages = 2;
    } else if (isMovieTab) {
      const p1 = snap.buckets.movies_popular || [];
      const p2 = snap.buckets.movies_popular_p2 || [];
      if (page === 1 && p1.length) {
        matchedItems = p1;
        totalPages = p2.length ? 3 : 2;
      } else if (page === 2 && p2.length) {
        matchedItems = p2;
        totalPages = 3;
      }
    } else if (isTvTab) {
      const p1 = snap.buckets.tv_popular || [];
      const p2 = snap.buckets.tv_popular_p2 || [];
      if (page === 1 && p1.length) {
        matchedItems = p1;
        totalPages = p2.length ? 3 : 2;
      } else if (page === 2 && p2.length) {
        matchedItems = p2;
        totalPages = 3;
      }
    } else if (category === "Home" && page === 1 && snap.buckets.home_trending?.length) {
      matchedItems = snap.buckets.home_trending;
      totalPages = 2;
    }
  } else if (!isTvTab && !isInTheaters && page === 1) {
    const genreBucketKey = SNAPSHOT_GENRE_BUCKET_MAP[normalizedGenre];
    if (genreBucketKey && snap.buckets[genreBucketKey]?.length) {
      matchedItems = snap.buckets[genreBucketKey];
      totalPages = 2;
    }
  }

  if (!matchedItems || matchedItems.length === 0) return null;

  const adjustedItems =
    imageWidth === "w342"
      ? matchedItems.map((it) => ({
          ...it,
          image: it.image.includes("/t/p/w500/")
            ? it.image.replace("/t/p/w500/", "/t/p/w342/")
            : it.image,
        }))
      : matchedItems;

  const sliceRaw = adjustedItems.slice(0, ITEMS_PER_PAGE);
  queueArtworkBatch(sliceRaw.map((it) => it.image), 18, false);
  const pageItems = sliceRaw.map((it) => ({
    ...it,
    image: getCachedArtworkSrcSync(it.image) || it.image,
  }));

  return {
    source:
      snap.source === "shared_snapshot"
        ? "Device Snapshot (0 TMDB Calls)"
        : "Device Disk Cache",
    items: pageItems,
    fetchedAt: new Date(snap.generatedAt || Date.now()).toISOString(),
    message: `Loaded ${adjustedItems.length} titles from saved device catalog.`,
    page,
    totalPages,
  };
}

/**
 * Unified helper that fetches a single discover batch (interleaving movies & TV
 * cleanly when both are requested) for a given language/region filter tier.
 */
async function fetchDiscoverTierBatch(params: {
  category: string;
  apiPage: number;
  genreSpec?: GenreQuerySpec;
  providerId?: string;
  watchRegion: string;
  tmdbLocale: string;
  regionParams: Record<string, string>;
  imageWidth: "w342" | "w500";
  tier: "primary" | "secondary" | "global";
  isInTheaters: boolean;
}): Promise<{ items: MediaItem[]; maxPages: number }> {
  const {
    category,
    apiPage,
    genreSpec,
    providerId,
    watchRegion,
    tmdbLocale,
    regionParams,
    imageWidth,
    tier,
    isInTheaters,
  } = params;

  const isTvTab = category === "Series" || category === "TV Shows";
  const isMovieTab = category === "Movies";

  if (isInTheaters) {
    const today = new Date();
    const pastWindowDays = tier === "primary" ? 90 : 45;
    const pastDate = new Date(Date.now() - pastWindowDays * 24 * 60 * 60 * 1000);
    const fmt = (d: Date) => d.toISOString().split("T")[0];

    const theaterParams: Record<string, string> = {
      sort_by: "popularity.desc",
      "primary_release_date.gte": fmt(pastDate),
      "primary_release_date.lte": fmt(today),
      language: tmdbLocale,
      ...regionParams,
    };

    if (genreSpec?.movieGenres) theaterParams.with_genres = genreSpec.movieGenres;
    if (genreSpec?.movieKeywords) theaterParams.with_keywords = genreSpec.movieKeywords;
    if (genreSpec?.movieExtra) Object.assign(theaterParams, genreSpec.movieExtra);

    const useDiscover =
      Boolean(genreSpec) || Object.keys(regionParams).length > 0;
    const data = await fetchTmdb(
      useDiscover ? "discover/movie" : "movie/now_playing",
      apiPage,
      useDiscover ? theaterParams : { language: tmdbLocale, region: watchRegion }
    );
    const results = (data.results as Record<string, unknown>[]) || [];
    const items: MediaItem[] = [];
    for (const raw of results) {
      const m = mapTmdbItemToMediaItem(raw, "movie", imageWidth, tier);
      if (m) items.push(m);
    }
    return { items, maxPages: Math.min((data.total_pages as number) || 1, 50) };
  }

  const baseParams: Record<string, string> = {
    sort_by: "popularity.desc",
    language: tmdbLocale,
    ...regionParams,
  };

  if (providerId) {
    baseParams.with_watch_providers = providerId;
    baseParams.watch_region = watchRegion;
    baseParams.with_watch_monetization_types = "flatrate";
  }

  const shouldFetchMovies = isMovieTab || (!isTvTab && !genreSpec?.preferTvOnly);
  const shouldFetchTv =
    isTvTab ||
    (category === "Home" && !genreSpec?.preferMovieOnly) ||
    (!isMovieTab && Boolean(genreSpec?.preferTvOnly));

  const fetchPromises: Promise<{
    type: "movie" | "tv";
    data: Record<string, unknown>;
  }>[] = [];

  if (shouldFetchMovies) {
    const movieParams: Record<string, string> = { ...baseParams };
    if (genreSpec?.movieGenres) movieParams.with_genres = genreSpec.movieGenres;
    if (genreSpec?.movieKeywords) movieParams.with_keywords = genreSpec.movieKeywords;
    if (genreSpec?.movieExtra) Object.assign(movieParams, genreSpec.movieExtra);

    fetchPromises.push(
      fetchTmdb("discover/movie", apiPage, movieParams).then(async (data) => {
        const res = (data.results as Record<string, unknown>[]) || [];
        if (res.length === 0 && movieParams.with_keywords) {
          delete movieParams.with_keywords;
          const retry = await fetchTmdb("discover/movie", apiPage, movieParams);
          return { type: "movie" as const, data: retry };
        }
        return { type: "movie" as const, data };
      })
    );
  }

  if (shouldFetchTv) {
    const tvParams: Record<string, string> = { ...baseParams };
    if (genreSpec?.tvGenres) tvParams.with_genres = genreSpec.tvGenres;
    if (genreSpec?.tvKeywords) tvParams.with_keywords = genreSpec.tvKeywords;
    if (genreSpec?.tvExtra) Object.assign(tvParams, genreSpec.tvExtra);

    fetchPromises.push(
      fetchTmdb("discover/tv", apiPage, tvParams).then(async (data) => {
        const res = (data.results as Record<string, unknown>[]) || [];
        if (res.length === 0 && tvParams.with_keywords) {
          delete tvParams.with_keywords;
          const retry = await fetchTmdb("discover/tv", apiPage, tvParams);
          return { type: "tv" as const, data: retry };
        }
        return { type: "tv" as const, data };
      })
    );
  }

  const settled = await Promise.all(fetchPromises);
  let maxPages = 1;
  const movieMapped: MediaItem[] = [];
  const tvMapped: MediaItem[] = [];

  for (const entry of settled) {
    const tp = (entry.data.total_pages as number) || 1;
    if (tp > maxPages) maxPages = tp;
    const results = (entry.data.results as Record<string, unknown>[]) || [];
    for (const raw of results) {
      const mapped = mapTmdbItemToMediaItem(raw, entry.type, imageWidth, tier);
      if (!mapped) continue;
      if (entry.type === "movie") movieMapped.push(mapped);
      else tvMapped.push(mapped);
    }
  }

  // Interleave Movies & TV Shows cleanly so Home feels balanced in every region/language
  const interleaved: MediaItem[] = [];
  const maxLen = Math.max(movieMapped.length, tvMapped.length);
  for (let i = 0; i < maxLen; i++) {
    if (movieMapped[i]) interleaved.push(movieMapped[i]);
    if (tvMapped[i]) interleaved.push(tvMapped[i]);
  }

  return { items: interleaved, maxPages: Math.min(maxPages, 50) };
}

export async function scrapeTrendingContent(page = 1): Promise<ScrapeResult> {
  return scrapeCategoryContent("Home", page, "Trending");
}

export async function scrapeCategoryContent(
  category: string,
  page = 1,
  genreFilter = "Trending",
  subFeed?: string
): Promise<ScrapeResult> {
  try {
    const imageWidth = getOptimalTmdbImageWidth();
    const cleanSubFeed =
      subFeed && subFeed !== "All (Default)" ? subFeed : undefined;
    const normalizedGenre = (genreFilter || "Trending").trim().toLowerCase();
    const genreSpec =
      normalizedGenre !== "trending" ? GENRE_SPECS[normalizedGenre] : undefined;

    if (
      genreSpec?.requireAdultAge &&
      (getKidsModeLocked() || getSavedUserAge() < 16)
    ) {
      return {
        source: "TMDB API",
        items: [],
        fetchedAt: new Date().toISOString(),
        message:
          "🔒 Mature category is restricted by your Age Lock or Kids Safe Mode.",
        page: 1,
        totalPages: 1,
      };
    }

    const regionStrategy = resolveRegionStrategy(cleanSubFeed);
    const hasRegionFilter = Object.keys(regionStrategy.primaryParams).length > 0;
    const feedKey = cleanSubFeed ? `_${cleanSubFeed}` : "";
    const storageKey = `${STORAGE_PREFIX}${category}${feedKey}_${regionStrategy.regionCacheTag}_${normalizedGenre}_${imageWidth}`;
    const requiredItemsCount = page * ITEMS_PER_PAGE;

    let catalogItems: MediaItem[] = [];
    let maxApiPageReached = 0;
    let totalAvailablePages = 50;
    let isFullyLoaded = false;

    // 1. Check Memory + localStorage + Phone Disk Vault first
    const cached = await readCatalogCacheWithDisk(storageKey, false);
    if (cached) {
      catalogItems = [...cached.items];
      maxApiPageReached = cached.maxApiPageReached || 0;
      totalAvailablePages = cached.totalAvailablePages || 50;
      isFullyLoaded = cached.isFullyLoaded || false;
    }

    // 2. If global default (no region or provider active), serve instantly from device snapshot
    if (catalogItems.length < requiredItemsCount) {
      const snapshotHit = await tryServeFromDeviceSnapshot({
        category,
        normalizedGenre,
        cleanSubFeed,
        hasActiveRegion: hasRegionFilter,
        page,
        imageWidth,
      });
      if (snapshotHit && snapshotHit.items.length > 0) {
        return snapshotHit;
      }
    }

    const seenIds = new Set(catalogItems.map((i) => i.id));
    const appendUnique = (incoming: MediaItem[]) => {
      for (const item of incoming) {
        if (!seenIds.has(item.id)) {
          seenIds.add(item.id);
          catalogItems.push(item);
        }
      }
    };

    const providerId =
      providerIdMap[category] ||
      (cleanSubFeed ? providerIdMap[cleanSubFeed] : undefined);
    const isInTheaters = category === "In Theaters";
    const isHomeTrending =
      category === "Home" &&
      normalizedGenre === "trending" &&
      !providerId &&
      !cleanSubFeed &&
      !hasRegionFilter;

    if (catalogItems.length < requiredItemsCount && !isFullyLoaded) {
      let safetyLoops = 0;
      while (
        catalogItems.length < requiredItemsCount &&
        maxApiPageReached < totalAvailablePages &&
        safetyLoops < 3
      ) {
        safetyLoops++;
        const nextApiPage = maxApiPageReached + 1;

        if (isHomeTrending) {
          const [movieData, tvData] = await Promise.all([
            fetchTmdb("trending/movie/week", nextApiPage, {
              language: regionStrategy.tmdbLocale,
            }),
            fetchTmdb("trending/tv/week", nextApiPage, {
              language: regionStrategy.tmdbLocale,
            }),
          ]);

          totalAvailablePages = Math.min(
            Math.max(
              (movieData.total_pages as number) || 1,
              (tvData.total_pages as number) || 1
            ),
            50
          );

          const movieResults =
            (movieData.results as Record<string, unknown>[]) || [];
          const tvResults = (tvData.results as Record<string, unknown>[]) || [];
          const batch: MediaItem[] = [];
          const maxLen = Math.max(movieResults.length, tvResults.length);
          for (let i = 0; i < maxLen; i++) {
            if (movieResults[i]) {
              const m = mapTmdbItemToMediaItem(movieResults[i], "movie", imageWidth, "global");
              if (m) batch.push(m);
            }
            if (tvResults[i]) {
              const t = mapTmdbItemToMediaItem(tvResults[i], "tv", imageWidth, "global");
              if (t) batch.push(t);
            }
          }
          maxApiPageReached = nextApiPage;
          appendUnique(batch);
          if (batch.length === 0 || nextApiPage >= totalAvailablePages) {
            isFullyLoaded = true;
          }
        } else {
          // TIER 1: Primary Region / Spoken Language FIRST (e.g. Russian or British UK)
          const tier1 = await fetchDiscoverTierBatch({
            category,
            apiPage: nextApiPage,
            genreSpec,
            providerId,
            watchRegion: regionStrategy.watchRegion,
            tmdbLocale: regionStrategy.tmdbLocale,
            regionParams: regionStrategy.primaryParams,
            imageWidth,
            tier: hasRegionFilter ? "primary" : "global",
            isInTheaters,
          });

          totalAvailablePages = Math.max(1, tier1.maxPages);
          maxApiPageReached = nextApiPage;
          appendUnique(tier1.items);

          if (tier1.items.length === 0 || nextApiPage >= totalAvailablePages) {
            isFullyLoaded = true;
          }
        }
      }

      // TIER 2 (NEVER-EMPTY SECONDARY LANGUAGE BACKFILL):
      // If a Regional/Language catalog ran short for this page (e.g. niche genre in Russian
      // or British UK, or user scrolled past all available primary-language titles),
      // seamlessly backfill RIGHT AFTER primary titles using their secondary language (e.g. English)!
      if (
        catalogItems.length < requiredItemsCount &&
        hasRegionFilter &&
        regionStrategy.secondaryParams
      ) {
        const tier2 = await fetchDiscoverTierBatch({
          category,
          apiPage: page,
          genreSpec,
          providerId,
          watchRegion: regionStrategy.watchRegion,
          tmdbLocale: regionStrategy.tmdbLocale,
          regionParams: regionStrategy.secondaryParams,
          imageWidth,
          tier: "secondary",
          isInTheaters,
        });
        appendUnique(tier2.items);
        if (tier2.items.length > 0) {
          isFullyLoaded = false;
          totalAvailablePages = Math.max(totalAvailablePages, tier2.maxPages);
        }
      }

      // TIER 3 (GLOBAL SAFETY NET — GUARANTEED ZERO EMPTY CATALOGS):
      // If even Tier 1 + Tier 2 came up short (e.g. regional provider + rare genre combo),
      // gracefully relax regional provider/language restriction and backfill popular titles in that genre!
      if (catalogItems.length < requiredItemsCount) {
        const tier3 = await fetchDiscoverTierBatch({
          category,
          apiPage: page,
          genreSpec,
          providerId,
          watchRegion: "CA",
          tmdbLocale: regionStrategy.tmdbLocale,
          regionParams: {},
          imageWidth,
          tier: "global",
          isInTheaters,
        });
        appendUnique(tier3.items);

        // Final safeguard if provider itself had 0 matches in a niche genre
        if (catalogItems.length < Math.min(8, requiredItemsCount) && providerId) {
          const tier3Broad = await fetchDiscoverTierBatch({
            category,
            apiPage: 1,
            genreSpec,
            providerId: undefined,
            watchRegion: "CA",
            tmdbLocale: regionStrategy.tmdbLocale,
            regionParams: {},
            imageWidth,
            tier: "global",
            isInTheaters: false,
          });
          appendUnique(tier3Broad.items);
        }
      }

      if (catalogItems.length > 0) {
        writeCatalogCache(storageKey, {
          items: catalogItems,
          maxApiPageReached,
          totalAvailablePages,
          isFullyLoaded,
          cachedAt: Date.now(),
        });
      }
    }

    const startIndex = (page - 1) * ITEMS_PER_PAGE;
    const endIndex = startIndex + ITEMS_PER_PAGE;
    const rawPageSlice = catalogItems.slice(startIndex, endIndex);
    // Passively index every viewed page into `tmdb_cache/catalog_index.json` + download cover art
    void indexMediaItemsToDevice(rawPageSlice, {
      queueArtwork: true,
      maxArtwork: 20,
      priorityArtwork: false,
    });
    const pageSlice = rawPageSlice.map((it) => ({
      ...it,
      image: getCachedArtworkSrcSync(it.image) || it.image,
    }));

    const totalPages = Math.max(
      1,
      Math.ceil(catalogItems.length / ITEMS_PER_PAGE)
    );

    const activeRegionLabel = regionStrategy.activeProfile
      ? `${regionStrategy.activeProfile.flag} ${regionStrategy.activeProfile.languageName} First`
      : cleanSubFeed || "";

    return {
      source: "TMDB API",
      items: pageSlice,
      fetchedAt: new Date().toISOString(),
      message: `Loaded ${pageSlice.length} titles for ${category}${
        activeRegionLabel ? ` (${activeRegionLabel})` : ""
      } / ${genreFilter} (Page ${page}).`,
      page,
      totalPages: isFullyLoaded ? totalPages : Math.max(totalPages, page + 1),
    };
  } catch (error) {
    // Offline / TMDB rate-limit fallback: serve stale on-device cache if available!
    try {
      const imageWidth = getOptimalTmdbImageWidth();
      const cleanSubFeed =
        subFeed && subFeed !== "All (Default)" ? subFeed : undefined;
      const normalizedGenre = (genreFilter || "Trending").trim().toLowerCase();
      const regionStrategy = resolveRegionStrategy(cleanSubFeed);
      const feedKey = cleanSubFeed ? `_${cleanSubFeed}` : "";
      const fallbackKey = `${STORAGE_PREFIX}${category}${feedKey}_${regionStrategy.regionCacheTag}_${normalizedGenre}_${imageWidth}`;

      const stale = await readCatalogCacheWithDisk(fallbackKey, true);
      if (stale && stale.items.length > 0) {
        const start = (page - 1) * ITEMS_PER_PAGE;
        const slice = stale.items.slice(start, start + ITEMS_PER_PAGE);
        if (slice.length > 0) {
          return {
            source: "Offline Device Cache",
            items: slice,
            fetchedAt: new Date(stale.cachedAt || Date.now()).toISOString(),
            message: "Showing saved offline catalog from device storage.",
            page,
            totalPages: Math.max(1, Math.ceil(stale.items.length / ITEMS_PER_PAGE)),
          };
        }
      }

      const staleSnap = await getCachedTmdbCatalogSnapshot(true);
      const fallbackList =
        staleSnap?.buckets?.home_trending || staleSnap?.buckets?.movies_popular;
      if (fallbackList && fallbackList.length > 0) {
        return {
          source: "Offline Device Snapshot",
          items: fallbackList.slice(0, ITEMS_PER_PAGE),
          fetchedAt: new Date(staleSnap.generatedAt || Date.now()).toISOString(),
          message: "Offline mode — showing saved catalog from your device.",
          page: 1,
          totalPages: 1,
        };
      }
    } catch {
      // fall through to standard error response
    }

    const message = error instanceof Error ? error.message : "Unknown error";
    return {
      source: "TMDB API",
      items: [],
      fetchedAt: new Date().toISOString(),
      message: `Could not load catalog: ${message}`,
      page: 1,
      totalPages: 1,
    };
  }
}