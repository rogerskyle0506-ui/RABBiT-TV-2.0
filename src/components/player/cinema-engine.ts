// src/components/player/cinema-engine.ts
// Pure TypeScript Rabbit Cinema stream engine: 15-provider lineup, local health
// ranking (zero Gist API calls), bounded TMDB LRU + slim localStorage cache,
// embed URL builder, postMessage telemetry parser, and DOM shield helpers.

import {
  type AppTheme,
  purgeOldTmdbCaches,
  autoMaintainStorageCache,
} from "@/lib/settings";

// === Rabbit Cinema Invisible Multi-Provider Auto-Lock Engine (15 Independent Sources) ===

const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const DEFAULT_TMDB_TIMEOUT_MS = 8000;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const MEMORY_CACHE_MAX_ENTRIES = 32;

const FETCH_TIMEOUT_MS = 8000;
export const PLAYER_SERVER_STORAGE_KEY = "rabtv_preferred_cinema_stream_v4";
export const SILENT_IFRAME_TIMEOUT_MS = 9000;
export const CURTAIN_SETTLE_MS = 350;
export const PROGRESS_SAVE_THROTTLE_MS = 15000;

export type CinemaStreamId = string;

export interface CinemaStreamProfile {
  id: CinemaStreamId;
  origin: string;
}

/**
 * 15 Independent Click-and-Play TMDB Embed Providers.
 * Completely invisible to the viewer — the player quietly holds a clean
 * loading curtain until it locks onto a fast, working stream.
 */
export const CINEMA_STREAMS: CinemaStreamProfile[] = [
  { id: "rabbit-s1", origin: "https://vidlink.pro" },
  { id: "rabbit-s2", origin: "https://bingeapi.st" },
  { id: "rabbit-s3", origin: "https://player.vidplus.to" },
  { id: "rabbit-s4", origin: "https://vidnest.fun" },
  { id: "rabbit-s5", origin: "https://vidking.net" },
  { id: "rabbit-s6", origin: "https://vidfast.pro" },
  { id: "rabbit-s7", origin: "https://player.vidify.top" },
  { id: "rabbit-s8", origin: "https://www.vidcore.org" },
  { id: "rabbit-s9", origin: "https://vidrock.net" },
  { id: "rabbit-s10", origin: "https://player.smashy.stream" },
  { id: "rabbit-s12", origin: "https://vidsrc.to" },
  { id: "rabbit-s13", origin: "https://player.autoembed.cc" },
  { id: "rabbit-s14", origin: "https://embed.su" },
  { id: "rabbit-s15", origin: "https://multiembed.mov" },
  { id: "rabbit-s16", origin: "https://moviesapi.club" },
];

// Strict origin allowlist for postMessage telemetry (auto-progress & auto-next)
const TRUSTED_EMBED_ORIGINS = new Set<string>(
  CINEMA_STREAMS.map((s) => s.origin)
);

// Session-level failure tracker so broken sources are silently skipped on next title
export const sessionFailedStreams = new Set<CinemaStreamId>();

// === 100% Local Self-Healing Provider Health Engine (ZERO Gist API Calls!) ===
const PROVIDER_HEALTH_LOCAL_KEY = "rabtv_provider_health_v1";
export const HEALTHY_STAY_REWARD_MS = 45_000; // 45s watch without refresh = healthy signal
export const LONG_STAY_REWARD_MS = 180_000; // 3m watch without refresh = strong recovery signal
const HEALTH_MIN_SCORE = -40;
const HEALTH_MAX_SCORE = 25;
const STALE_PENALTY_DECAY_MS = 48 * 60 * 60 * 1000; // Gently soften old penalties after 48h

export interface ProviderHealthRecord {
  score: number;
  refreshes: number;
  stays: number;
  updatedAt: number;
}
export type ProviderHealthMap = Record<string, ProviderHealthRecord>;
export type HealthSignalKind = "refresh_skip" | "http_404" | "auto_fail" | "healthy_stay" | "long_stay";

let providerHealthMem: ProviderHealthMap | null = null;

export function loadLocalProviderHealth(): ProviderHealthMap {
  if (providerHealthMem) return providerHealthMem;
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(PROVIDER_HEALTH_LOCAL_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        providerHealthMem = parsed as ProviderHealthMap;
        return providerHealthMem;
      }
    }
  } catch {
    // ignore corrupt cache
  }
  providerHealthMem = {};
  return providerHealthMem;
}

function saveLocalProviderHealth(map: ProviderHealthMap): void {
  providerHealthMem = map;
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PROVIDER_HEALTH_LOCAL_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

export function getEffectiveProviderScore(rec?: ProviderHealthRecord): number {
  if (!rec || typeof rec.score !== "number") return 0;
  if (rec.score < 0 && rec.updatedAt && Date.now() - rec.updatedAt > STALE_PENALTY_DECAY_MS) {
    const decaySteps = Math.floor((Date.now() - rec.updatedAt) / STALE_PENALTY_DECAY_MS);
    return Math.min(0, rec.score + decaySteps * 3);
  }
  return rec.score;
}

export function recordProviderHealthSignal(
  providerId: string,
  kind: HealthSignalKind
): ProviderHealthMap {
  const map = { ...loadLocalProviderHealth() };
  const prev = map[providerId] || { score: 0, refreshes: 0, stays: 0, updatedAt: 0 };
  const scoreDelta =
    kind === "http_404"
      ? -5
      : kind === "refresh_skip"
        ? -3
        : kind === "auto_fail"
          ? -2
          : 2;
  const isPositive = kind === "healthy_stay" || kind === "long_stay";

  map[providerId] = {
    score: Math.max(HEALTH_MIN_SCORE, Math.min(HEALTH_MAX_SCORE, (prev.score || 0) + scoreDelta)),
    refreshes: (prev.refreshes || 0) + (isPositive ? 0 : 1),
    stays: (prev.stays || 0) + (isPositive ? 1 : 0),
    updatedAt: Date.now(),
  };
  saveLocalProviderHealth(map);
  return map;
}

const THEME_HEX_ACCENT: Record<AppTheme, string> = {
  red: "ef4444",
  midnight: "38bdf8",
  emerald: "10b981",
  amber: "f59e0b",
  cyan: "06b6d4",
  violet: "8b5cf6",
};

export interface ResolvedTmdbMedia {
  tmdbId: string;
  imdbId: string | null;
  mediaType: "movie" | "tv";
  details: any;
  fromCache: boolean;
}

export interface NormalizedPlayerEvent {
  origin: string;
  status: "playing" | "paused" | "ended" | "buffering" | "timeupdate" | "unknown";
  currentTime: number | null;
  duration: number | null;
  progressPercent: number | null;
  season: number | null;
  episode: number | null;
}

// Bounded in-memory LRU cache to protect 1-2GB RAM TV sticks
const memoryTmdbCache = new Map<string, { data: any; timestamp: number }>();

function readMemoryCache(key: string): any | null {
  const hit = memoryTmdbCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.timestamp > CACHE_TTL_MS) {
    memoryTmdbCache.delete(key);
    return null;
  }
  memoryTmdbCache.delete(key);
  memoryTmdbCache.set(key, hit);
  return hit.data;
}

function writeMemoryCache(key: string, data: any): void {
  if (memoryTmdbCache.has(key)) {
    memoryTmdbCache.delete(key);
  } else if (memoryTmdbCache.size >= MEMORY_CACHE_MAX_ENTRIES) {
    const oldestKey = memoryTmdbCache.keys().next().value;
    if (oldestKey) memoryTmdbCache.delete(oldestKey);
  }
  memoryTmdbCache.set(key, { data, timestamp: Date.now() });
}

function slimTmdbDataForCache(data: any): any {
  if (!data || typeof data !== "object") return data;
  // Strip massive crew/images/videos arrays before caching in localStorage (saves ~85% storage per title!)
  const slimCast = Array.isArray(data?.credits?.cast)
    ? data.credits.cast.slice(0, 12).map((p: any) => ({
        id: p?.id,
        name: p?.name,
        character: p?.character,
        profile_path: p?.profile_path || null,
      }))
    : undefined;
  return {
    id: data.id,
    title: data.title,
    name: data.name,
    overview: data.overview,
    poster_path: data.poster_path,
    backdrop_path: data.backdrop_path,
    release_date: data.release_date,
    first_air_date: data.first_air_date,
    vote_average: data.vote_average,
    runtime: data.runtime,
    episode_run_time: data.episode_run_time,
    genres: data.genres,
    seasons: data.seasons,
    number_of_seasons: data.number_of_seasons,
    number_of_episodes: data.number_of_episodes,
    imdb_id: data.imdb_id,
    external_ids: data.external_ids ? { imdb_id: data.external_ids.imdb_id } : undefined,
    credits: slimCast ? { cast: slimCast } : undefined,
  };
}

function safeWriteLocalCache(key: string, data: any): void {
  if (typeof window === "undefined") return;
  autoMaintainStorageCache(false);
  const serialized = JSON.stringify({
    data: slimTmdbDataForCache(data),
    timestamp: Date.now(),
  });
  try {
    localStorage.setItem(key, serialized);
  } catch {
    try {
      purgeOldTmdbCaches();
      localStorage.setItem(key, serialized);
    } catch {
      // Skip localStorage write if device storage is full
    }
  }
}

function safeReadLocalCache(key: string): any | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.timestamp === "number" &&
      Date.now() - parsed.timestamp < CACHE_TTL_MS &&
      parsed.data &&
      parsed.data.success !== false &&
      !parsed.data.status_code
    ) {
      return parsed.data;
    }
  } catch {
    // Ignore corrupted cache entry
  }
  return null;
}

export function sanitizeTmdbId(raw: unknown): string {
  const cleaned = String(raw ?? "")
    .replace(/^(movie|tv)-/i, "")
    .trim();
  return /^\d{1,12}$/.test(cleaned) ? cleaned : "";
}

export function sanitizeImdbId(raw: unknown): string | null {
  const cleaned = String(raw ?? "").trim();
  return /^tt\d{6,10}$/i.test(cleaned) ? cleaned.toLowerCase() : null;
}

export function sanitizePositiveInt(raw: unknown, fallback = 1): number {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(n, 999);
}

export function getSavedCinemaStream(): CinemaStreamId {
  if (typeof window === "undefined") return "rabbit-s1";
  const healthMap = loadLocalProviderHealth();
  const saved = localStorage.getItem(PLAYER_SERVER_STORAGE_KEY);
  if (
    saved &&
    CINEMA_STREAMS.some((s) => s.id === saved) &&
    !sessionFailedStreams.has(saved as CinemaStreamId) &&
    getEffectiveProviderScore(healthMap[saved]) > -6
  ) {
    return saved as CinemaStreamId;
  }
  const ranked = [...CINEMA_STREAMS]
    .filter((s) => !sessionFailedStreams.has(s.id))
    .sort((a, b) => getEffectiveProviderScore(healthMap[b.id]) - getEffectiveProviderScore(healthMap[a.id]));
  return ranked[0]?.id || "rabbit-s1";
}

export function getNextHealthyStream(
  current: CinemaStreamId,
  tried: Set<CinemaStreamId>
): CinemaStreamId | null {
  const startIdx = CINEMA_STREAMS.findIndex((s) => s.id === current);
  const total = CINEMA_STREAMS.length;

  // Pass 1: Prefer streams that haven't failed earlier in this session
  for (let offset = 1; offset < total; offset++) {
    const candidate = CINEMA_STREAMS[(Math.max(0, startIdx) + offset) % total];
    if (
      candidate &&
      !tried.has(candidate.id) &&
      !sessionFailedStreams.has(candidate.id)
    ) {
      return candidate.id;
    }
  }

  // Pass 2: Fall back to any untried stream if all others were marked degraded
  for (let offset = 1; offset < total; offset++) {
    const candidate = CINEMA_STREAMS[(Math.max(0, startIdx) + offset) % total];
    if (candidate && !tried.has(candidate.id)) {
      return candidate.id;
    }
  }

  return null;
}

export function buildCinemaEmbedUrl(
  streamId: CinemaStreamId,
  mediaType: "movie" | "tv",
  mediaId: string,
  season: number,
  episode: number,
  appTheme: AppTheme,
  autoPlayNext: boolean
): string {
  const safeId = sanitizeTmdbId(mediaId);
  const safeSeason = sanitizePositiveInt(season, 1);
  const safeEpisode = sanitizePositiveInt(episode, 1);
  const accentHex = THEME_HEX_ACCENT[appTheme] || "8b5cf6";

  if (!safeId) return "about:blank";

  switch (streamId) {
    case "rabbit-s1": // VidLink Pro
      return mediaType === "tv"
        ? `https://vidlink.pro/tv/${safeId}/${safeSeason}/${safeEpisode}?primaryColor=${accentHex}&autoplay=true&nextbutton=true`
        : `https://vidlink.pro/movie/${safeId}?primaryColor=${accentHex}&autoplay=true`;

    case "rabbit-s2": // BingeAPI
      return mediaType === "tv"
        ? `https://bingeapi.st/embed/tv/${safeId}/${safeSeason}/${safeEpisode}?color=${accentHex}&autoplay=1`
        : `https://bingeapi.st/embed/movie/${safeId}?color=${accentHex}&autoplay=1`;

    case "rabbit-s3": // VidPlus
      return mediaType === "tv"
        ? `https://player.vidplus.to/embed/tv/${safeId}/${safeSeason}/${safeEpisode}?autoplay=true&primarycolor=${accentHex}&autonext=${autoPlayNext ? "true" : "false"}`
        : `https://player.vidplus.to/embed/movie/${safeId}?autoplay=true&primarycolor=${accentHex}`;

    case "rabbit-s4": // VidNest
      return mediaType === "tv"
        ? `https://vidnest.fun/tv/${safeId}/${safeSeason}/${safeEpisode}`
        : `https://vidnest.fun/movie/${safeId}`;

    case "rabbit-s5": // VidKing
      return mediaType === "tv"
        ? `https://vidking.net/embed/tv/${safeId}/${safeSeason}/${safeEpisode}?color=${accentHex}&autoPlay=true&nextEpisode=true`
        : `https://vidking.net/embed/movie/${safeId}?color=${accentHex}&autoPlay=true`;

    case "rabbit-s6": // VidFast
      return mediaType === "tv"
        ? `https://vidfast.pro/tv/${safeId}/${safeSeason}/${safeEpisode}?autoPlay=true&theme=${accentHex}&nextButton=true`
        : `https://vidfast.pro/movie/${safeId}?autoPlay=true&theme=${accentHex}`;

    case "rabbit-s7": // Vidify
      return mediaType === "tv"
        ? `https://player.vidify.top/embed/tv/${safeId}/${safeSeason}/${safeEpisode}?primarycolor=${accentHex}&autoplay=true`
        : `https://player.vidify.top/embed/movie/${safeId}?primarycolor=${accentHex}&autoplay=true`;

    case "rabbit-s8": // VidCore
      return mediaType === "tv"
        ? `https://www.vidcore.org/tv/${safeId}/${safeSeason}/${safeEpisode}`
        : `https://www.vidcore.org/movie/${safeId}`;

    case "rabbit-s9": // VidRock
      return mediaType === "tv"
        ? `https://vidrock.net/tv/${safeId}/${safeSeason}/${safeEpisode}`
        : `https://vidrock.net/movie/${safeId}`;

    case "rabbit-s10": // SmashyStream
      return mediaType === "tv"
        ? `https://player.smashy.stream/tv/${safeId}?s=${safeSeason}&e=${safeEpisode}`
        : `https://player.smashy.stream/movie/${safeId}`;

    case "rabbit-s12": // VidSrc.to
      return mediaType === "tv"
        ? `https://vidsrc.to/embed/tv/${safeId}/${safeSeason}/${safeEpisode}`
        : `https://vidsrc.to/embed/movie/${safeId}`;

    case "rabbit-s13": // AutoEmbed
      return mediaType === "tv"
        ? `https://player.autoembed.cc/embed/tv/${safeId}/${safeSeason}/${safeEpisode}`
        : `https://player.autoembed.cc/embed/movie/${safeId}`;

    case "rabbit-s14": // Embed.su
      return mediaType === "tv"
        ? `https://embed.su/embed/tv/${safeId}/${safeSeason}/${safeEpisode}`
        : `https://embed.su/embed/movie/${safeId}`;

    case "rabbit-s15": // MultiEmbed
      return mediaType === "tv"
        ? `https://multiembed.mov/?video_id=${safeId}&tmdb=1&s=${safeSeason}&e=${safeEpisode}`
        : `https://multiembed.mov/?video_id=${safeId}&tmdb=1`;

    case "rabbit-s16": // MoviesAPI Club
      return mediaType === "tv"
        ? `https://moviesapi.club/tv/${safeId}-${safeSeason}-${safeEpisode}`
        : `https://moviesapi.club/movie/${safeId}`;
    default:
      return mediaType === "tv"
        ? `https://vidlink.pro/tv/${safeId}/${safeSeason}/${safeEpisode}?primaryColor=${accentHex}&autoplay=true&nextbutton=true`
        : `https://vidlink.pro/movie/${safeId}?primaryColor=${accentHex}&autoplay=true`;
  }
}

async function fetchJsonSafely(
  url: string,
  parentSignal?: AbortSignal,
  timeoutMs = DEFAULT_TMDB_TIMEOUT_MS
): Promise<any | null> {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  if (parentSignal?.aborted) {
    controller.abort();
  } else {
    parentSignal?.addEventListener("abort", onParentAbort, { once: true });
  }

  const timer =
    typeof window !== "undefined"
      ? window.setTimeout(() => controller.abort(), timeoutMs)
      : setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    parentSignal?.removeEventListener("abort", onParentAbort);
    if (typeof window !== "undefined") {
      window.clearTimeout(timer as number);
    } else {
      clearTimeout(timer);
    }
  }
}

export async function fetchTmdbMediaDetails(options: {
  tmdbId: string;
  mediaType: "movie" | "tv";
  apiKey: string;
  signal?: AbortSignal;
  onCacheHit?: (resolved: ResolvedTmdbMedia) => void;
}): Promise<ResolvedTmdbMedia | null> {
  const safeId = sanitizeTmdbId(options.tmdbId);
  const apiKey = String(options.apiKey || "").trim();
  if (!safeId || !apiKey) return null;

  let activeType: "movie" | "tv" = options.mediaType === "tv" ? "tv" : "movie";

  const makeResolved = (
    data: any,
    typeHint: "movie" | "tv",
    fromCache: boolean
  ): ResolvedTmdbMedia => {
    const resolvedType: "movie" | "tv" =
      data?.seasons || data?.number_of_seasons || typeHint === "tv"
        ? "tv"
        : "movie";
    const imdbId = sanitizeImdbId(data?.external_ids?.imdb_id || data?.imdb_id);
    return {
      tmdbId: safeId,
      imdbId,
      mediaType: resolvedType,
      details: data,
      fromCache,
    };
  };

  const cacheKey = `rabtv_cache_${activeType}_${safeId}`;
  const cachedData = readMemoryCache(cacheKey) || safeReadLocalCache(cacheKey);
  if (cachedData) {
    writeMemoryCache(cacheKey, cachedData);
    options.onCacheHit?.(makeResolved(cachedData, activeType, true));
  }

  const buildTmdbUrl = (type: "movie" | "tv") =>
    `${TMDB_BASE_URL}/${type}/${safeId}?api_key=${encodeURIComponent(
      apiKey
    )}&append_to_response=credits,external_ids`;

  let data = await fetchJsonSafely(
    buildTmdbUrl(activeType),
    options.signal,
    DEFAULT_TMDB_TIMEOUT_MS
  );

  if (!data || data.success === false || data.status_code) {
    if (options.signal?.aborted) return null;
    const altType: "movie" | "tv" = activeType === "movie" ? "tv" : "movie";
    const retryData = await fetchJsonSafely(
      buildTmdbUrl(altType),
      options.signal,
      DEFAULT_TMDB_TIMEOUT_MS
    );
    if (retryData && retryData.success !== false && !retryData.status_code) {
      data = retryData;
      activeType = altType;
    }
  }

  if (options.signal?.aborted) return null;

  if (data && data.success !== false && !data.status_code) {
    const finalKey = `rabtv_cache_${activeType}_${safeId}`;
    writeMemoryCache(finalKey, data);
    safeWriteLocalCache(finalKey, data);
    return makeResolved(data, activeType, false);
  }

  if (cachedData) {
    return makeResolved(cachedData, activeType, true);
  }

  return null;
}

/**
 * Strictly validates and normalizes postMessage telemetry across all 10 trusted
 * cinema providers (VidLink MEDIA_DATA, VidKing/BingeAPI/VidFast PLAYER_EVENT).
 */
export function parseCinemaTelemetryEvent(
  event: MessageEvent,
  extraTrustedOrigins?: Set<string>
): NormalizedPlayerEvent | null {
  if (!event || typeof event.origin !== "string") return null;
  if (
    !TRUSTED_EMBED_ORIGINS.has(event.origin) &&
    !(extraTrustedOrigins && extraTrustedOrigins.has(event.origin))
  ) {
    return null;
  }

  let payload: any = event.data;
  if (typeof payload === "string") {
    if (payload.length > 16384) return null;
    try {
      payload = JSON.parse(payload);
    } catch {
      return null;
    }
  }

  if (!payload || typeof payload !== "object") return null;

  // Format A: PLAYER_EVENT (VidKing, BingeAPI, VidFast, VidPlus)
  if (payload.type === "PLAYER_EVENT" && payload.data && typeof payload.data === "object") {
    const d = payload.data;
    const rawStatus = String(d.event || d.player_status || "").toLowerCase();
    const status: NormalizedPlayerEvent["status"] =
      rawStatus === "playing" || rawStatus === "play"
        ? "playing"
        : rawStatus === "paused" || rawStatus === "pause"
          ? "paused"
          : rawStatus === "ended" || rawStatus === "complete" || rawStatus === "completed"
            ? "ended"
            : rawStatus === "buffering" || rawStatus === "waiting"
              ? "buffering"
              : rawStatus === "timeupdate" || rawStatus === "time"
                ? "timeupdate"
                : "unknown";

    const currentTime =
      typeof d.currentTime === "number" && Number.isFinite(d.currentTime) && d.currentTime >= 0
        ? d.currentTime
        : typeof d.current_time === "number" && Number.isFinite(d.current_time) && d.current_time >= 0
          ? d.current_time
          : null;

    const duration =
      typeof d.duration === "number" && Number.isFinite(d.duration) && d.duration > 0
        ? d.duration
        : null;

    const directPct =
      typeof d.progress === "number" && Number.isFinite(d.progress)
        ? Math.min(100, Math.max(0, Math.round(d.progress)))
        : null;

    const progressPercent =
      currentTime !== null && duration !== null
        ? Math.min(100, Math.max(0, Math.round((currentTime / duration) * 100)))
        : directPct !== null
          ? directPct
          : status === "ended"
            ? 100
            : null;

    const info = d.player_info && typeof d.player_info === "object" ? d.player_info : d;
    const season =
      typeof info.season === "number" && Number.isFinite(info.season) && info.season > 0
        ? Math.floor(info.season)
        : null;
    const episode =
      typeof info.episode === "number" && Number.isFinite(info.episode) && info.episode > 0
        ? Math.floor(info.episode)
        : null;

    return {
      origin: event.origin,
      status,
      currentTime,
      duration,
      progressPercent,
      season,
      episode,
    };
  }

  // Format B: MEDIA_DATA (VidLink Pro)
  if (payload.type === "MEDIA_DATA" && payload.data && typeof payload.data === "object") {
    const d = payload.data;
    const prog = d.progress && typeof d.progress === "object" ? d.progress : null;
    const currentTime =
      typeof prog?.watched === "number" && Number.isFinite(prog.watched)
        ? prog.watched
        : null;
    const duration =
      typeof prog?.duration === "number" && Number.isFinite(prog.duration) && prog.duration > 0
        ? prog.duration
        : null;
    const progressPercent =
      currentTime !== null && duration !== null
        ? Math.min(100, Math.max(0, Math.round((currentTime / duration) * 100)))
        : null;

    return {
      origin: event.origin,
      status: progressPercent !== null && progressPercent >= 98 ? "ended" : "timeupdate",
      currentTime,
      duration,
      progressPercent,
      season: null,
      episode: null,
    };
  }

  return null;
}

/**
 * Checks if a DOM node was rendered by React (via internal Fiber/Props keys)
 * or is a core semantic layout container (<header>, <main>, <nav>, <footer>).
 */
export function isReactOrCoreLayoutNode(node: Element): boolean {
  const tag = node.tagName.toLowerCase();
  if (
    tag === "header" ||
    tag === "main" ||
    tag === "nav" ||
    tag === "footer"
  ) {
    return true;
  }
  const keys = Object.keys(node);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (
      k.startsWith("__reactFiber$") ||
      k.startsWith("__reactProps$") ||
      k.startsWith("__reactContainer$") ||
      k.startsWith("__reactInternalInstance$")
    ) {
      return true;
    }
  }
  return false;
}

export async function fetchJsonWithTimeout(
  url: string,
  signal?: AbortSignal,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<any> {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  signal?.addEventListener("abort", onParentAbort, { once: true });

  const timer =
    typeof window !== "undefined"
      ? window.setTimeout(() => controller.abort(), timeoutMs)
      : setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } finally {
    signal?.removeEventListener("abort", onParentAbort);
    if (typeof window !== "undefined") {
      window.clearTimeout(timer as number);
    } else {
      clearTimeout(timer);
    }
  }
}
