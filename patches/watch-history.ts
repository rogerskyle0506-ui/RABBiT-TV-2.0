// patches/watch-history.ts (copied to src/lib/watch-history.ts during build)
import { getHardwareLimits, purgeOldTmdbCaches } from "./settings";

export interface WatchHistoryItem {
  id: string | number;
  mediaId: string | number;
  title?: string;
  name?: string;
  mediaType?: "movie" | "tv";
  media_type?: "movie" | "tv";
  posterPath?: string | null;
  poster_path?: string | null;
  backdropPath?: string | null;
  backdrop_path?: string | null;
  image?: string | null;
  progressPercent?: number;
  progress?: number;
  lastWatchedAt?: string;
  updatedAt?: number;
  seasonNumber?: number;
  season?: number;
  episodeNumber?: number;
  episode?: number;
  episodeTitle?: string;
  confirmedCompleted?: boolean;
  completed?: boolean;
  totalEpisodes?: number;
  /** TMDB genre IDs – used by hero / suggestions to curate "FOR YOU" */
  genreIds?: number[];
}

export interface EpisodeWatchRecord {
  episodeId: string;
  seasonNumber: number;
  episodeNumber: number;
  title: string;
  confirmedCompleted: boolean;
  progressPercent: number;
  updatedAt: number;
}

export interface ShowWatchHistory {
  showId: string;
  title: string;
  mediaType: "movie" | "tv";
  posterPath?: string | null;
  backdropPath?: string | null;
  totalEpisodes: number;
  lastWatchedAt: number;
  episodes: Record<string, EpisodeWatchRecord>;
}

export interface DislikedTitle {
  id: number | string;
  title?: string;
  name?: string;
  mediaType?: string;
  posterPath?: string | null;
  dislikedAt?: number;
}

export interface RecentLiveChannel {
  channelId: string;
  title: string;
  logo: string;
  streamUrl: string;
  watchedAt: number;
}

export interface WatchActivityStats {
  totalTrackedMedia: number;
  inProgressMovies: number;
  completedMovies: number;
  inProgressShows: number;
  completedShows: number;
  totalCompleted: number;
  completionRatePct: number;
  recentLiveCount: number;
  dislikedCount: number;
  topGenreName: string | null;
}

export type ClearHistoryScope =
  | "all"
  | "media"
  | "completed"
  | "live"
  | "disliked";

const WATCH_HISTORY_KEY = "rabtv_watch_history";
const DISLIKED_TITLES_KEY = "rabbit_tv_disliked_titles";
const RECENT_LIVE_CHANNELS_KEY = "rabtv_recent_live_channels";
export const WATCH_HISTORY_TOMBSTONES_KEY = "rabtv_watch_history_tombstones_v1";
const MAX_DISLIKED_ITEMS = 150;
const MAX_TOMBSTONE_ENTRIES = 300;

const TMDB_GENRE_NAMES: Record<number, string> = {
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
  53: "Thriller",
  10752: "War",
  37: "Western",
  10759: "Action & Adventure",
  10762: "Kids",
  10764: "Reality",
  10765: "Sci-Fi & Fantasy",
};

// In-memory cache layer (including O(1) Sets) to eliminate redundant JSON parsing & scans
let rawHistoryCache: WatchHistoryItem[] | null = null;
let watchHistoryMapCache: Record<string, ShowWatchHistory> | null = null;
let dislikedCache: DislikedTitle[] | null = null;
let dislikedIdSetCache: Set<string> | null = null;
let watchedIdSetCache: Set<string> | null = null;
let recentLiveCache: RecentLiveChannel[] | null = null;

export function invalidateWatchHistoryCaches(): void {
  rawHistoryCache = null;
  watchHistoryMapCache = null;
  dislikedCache = null;
  dislikedIdSetCache = null;
  watchedIdSetCache = null;
  recentLiveCache = null;
}

function invalidateCaches() {
  invalidateWatchHistoryCaches();
}

function recordWatchHistoryTombstones(ids: string[], ts = Date.now()): void {
  if (typeof window === "undefined" || ids.length === 0) return;
  try {
    const raw = localStorage.getItem(WATCH_HISTORY_TOMBSTONES_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const map: Record<string, number> =
      parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    for (const id of ids) {
      if (id) map[id] = ts;
    }
    const entries = Object.entries(map);
    const trimmed =
      entries.length > MAX_TOMBSTONE_ENTRIES
        ? Object.fromEntries(
            entries
              .sort((a, b) => Number(b[1]) - Number(a[1]))
              .slice(0, MAX_TOMBSTONE_ENTRIES)
          )
        : map;
    localStorage.setItem(WATCH_HISTORY_TOMBSTONES_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage errors
  }
}

function clearWatchHistoryTombstones(ids: string[], cleanId?: string): void {
  if (typeof window === "undefined") return;
  try {
    if (ids.length > 0) {
      const raw = localStorage.getItem(WATCH_HISTORY_TOMBSTONES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          let mutated = false;
          for (const id of ids) {
            if (id && Object.prototype.hasOwnProperty.call(parsed, id)) {
              delete parsed[id];
              mutated = true;
            }
          }
          if (mutated) {
            localStorage.setItem(WATCH_HISTORY_TOMBSTONES_KEY, JSON.stringify(parsed));
          }
        }
      }
    }
    // Also clear matching item tombstones in cloud-profile-sync so re-watched/re-disliked items stay synced!
    if (cleanId) {
      const delRaw = localStorage.getItem("rabtv_cloud_sync_deleted_items_v1");
      if (delRaw) {
        const delObj = JSON.parse(delRaw);
        if (delObj && typeof delObj === "object" && !Array.isArray(delObj)) {
          let mutated = false;
          for (const bucketKey of [WATCH_HISTORY_KEY, DISLIKED_TITLES_KEY]) {
            const bucket = delObj[bucketKey];
            if (!bucket || typeof bucket !== "object") continue;
            for (const itemKey of Object.keys(bucket)) {
              if (
                itemKey.includes(`:${cleanId}:`) ||
                itemKey.includes(`movie-${cleanId}`) ||
                itemKey.includes(`tv-${cleanId}`)
              ) {
                delete bucket[itemKey];
                mutated = true;
              }
            }
          }
          if (mutated) {
            localStorage.setItem("rabtv_cloud_sync_deleted_items_v1", JSON.stringify(delObj));
          }
        }
      }
    }
  } catch {
    // ignore storage errors
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (
      !e.key ||
      e.key === WATCH_HISTORY_KEY ||
      e.key === DISLIKED_TITLES_KEY ||
      e.key === RECENT_LIVE_CHANNELS_KEY
    ) {
      invalidateCaches();
    }
  });
  // Same-tab cloud sync / profile switch cache invalidation so restored history renders immediately
  window.addEventListener("rabtv_watch_history_updated", invalidateCaches);
  window.addEventListener("rabtv_cloud_sync_updated", invalidateCaches);
  window.addEventListener("rabtv_profiles_updated", invalidateCaches);
}

function cleanMediaId(raw: string | number | undefined): string {
  return String(raw ?? "")
    .replace(/^(movie|tv)-/i, "")
    .replace(/-s\d+-e\d+$/i, "")
    .trim();
}

function sanitizeLabel(raw: string | undefined, fallback: string): string {
  const cleaned = String(raw || "")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

function sanitizeAssetUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Allow relative TMDB poster paths (/abc.jpg) or safe http(s) URLs only
  if (trimmed.startsWith("/")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return trimmed;
    }
  } catch {
    return null;
  }
  return null;
}

function getHistoryCap(): number {
  try {
    // Keep aligned with cloud-profile-sync.ts (up to 240 items) so low-RAM devices
    // never truncate synced watch history and accidentally emit deletion tombstones!
    const isLow = getHardwareLimits().effectiveMode === "low";
    return isLow ? 160 : 240;
  } catch {
    return 200;
  }
}

function getLiveHistoryCap(): number {
  try {
    return getHardwareLimits().effectiveMode === "low" ? 6 : 10;
  } catch {
    return 6;
  }
}

function safeWriteJson(key: string, payload: unknown): boolean {
  if (typeof window === "undefined") return false;
  const serialized = JSON.stringify(payload);
  try {
    localStorage.setItem(key, serialized);
    return true;
  } catch {
    // Low-RAM stick storage full: purge temporary TMDB caches and retry once
    try {
      purgeOldTmdbCaches();
      localStorage.setItem(key, serialized);
      return true;
    } catch (err) {
      console.error(`Failed to persist ${key} after cache purge:`, err);
      return false;
    }
  }
}

function parseEpisodeFromId(
  episodeId: string
): { seasonNumber: number; episodeNumber: number } | null {
  const match = String(episodeId || "").match(/-s(\d+)-e(\d+)$/i);
  if (!match) return null;
  return {
    seasonNumber: Math.max(1, parseInt(match[1], 10) || 1),
    episodeNumber: Math.max(1, parseInt(match[2], 10) || 1),
  };
}

export function getRawWatchHistory(): WatchHistoryItem[] {
  if (typeof window === "undefined") return [];
  if (rawHistoryCache) return rawHistoryCache;

  try {
    const raw = localStorage.getItem(WATCH_HISTORY_KEY);
    if (!raw) {
      rawHistoryCache = [];
      return [];
    }
    const items = JSON.parse(raw);
    if (!Array.isArray(items)) {
      rawHistoryCache = [];
      return [];
    }

    rawHistoryCache = items
      .filter((item: any) => item && (item.mediaId !== undefined || item.id !== undefined))
      .map((item: any) => {
        const resolvedId = String(item.id ?? item.mediaId ?? "");
        const cleanId = cleanMediaId(item.mediaId ?? item.id);
        const rawType = item.mediaType ?? item.media_type;
        const mediaType: "movie" | "tv" =
          rawType === "tv" || String(item.id).toLowerCase().startsWith("tv-")
            ? "tv"
            : "movie";
        const safePoster = sanitizeAssetUrl(
          item.posterPath ?? item.poster_path ?? item.image
        );
        const safeBackdrop = sanitizeAssetUrl(
          item.backdropPath ?? item.backdrop_path
        );
        const ts =
          typeof item.updatedAt === "number" && item.updatedAt > 0
            ? item.updatedAt
            : item.lastWatchedAt
              ? new Date(item.lastWatchedAt).getTime() || Date.now()
              : Date.now();
        const seasonNum =
          mediaType === "tv"
            ? Math.max(1, Number(item.seasonNumber ?? item.season ?? 1) || 1)
            : undefined;
        const episodeNum =
          mediaType === "tv"
            ? Math.max(1, Number(item.episodeNumber ?? item.episode ?? 1) || 1)
            : undefined;

        return {
          ...item,
          id: resolvedId,
          mediaId: cleanId,
          title: sanitizeLabel(item.title ?? item.name, "Unknown Title"),
          mediaType,
          media_type: mediaType,
          posterPath: safePoster,
          poster_path: safePoster,
          backdropPath: safeBackdrop,
          backdrop_path: safeBackdrop,
          image: safePoster,
          progressPercent: Math.max(
            0,
            Math.min(100, Number(item.progressPercent ?? item.progress ?? 0) || 0)
          ),
          confirmedCompleted: Boolean(
            item.confirmedCompleted ?? item.completed ?? false
          ),
          seasonNumber: seasonNum,
          episodeNumber: episodeNum,
          updatedAt: ts,
          lastWatchedAt: item.lastWatchedAt || new Date(ts).toISOString(),
          genreIds: Array.isArray(item.genreIds)
            ? item.genreIds.filter((g: any) => typeof g === "number")
            : [],
        };
      });
    return rawHistoryCache;
  } catch {
    return [];
  }
}

export function getWatchHistory(): Record<string, ShowWatchHistory> {
  if (watchHistoryMapCache) return watchHistoryMapCache;

  const rawItems = getRawWatchHistory();
  const map: Record<string, ShowWatchHistory> = {};

  for (const item of rawItems) {
    const showId = cleanMediaId(item.mediaId ?? item.id) || "unknown";
    const title = sanitizeLabel(item.title ?? item.name, "Unknown Title");
    const mediaType: "movie" | "tv" =
      (item.mediaType ?? item.media_type) === "tv" ? "tv" : "movie";
    const posterPath = item.posterPath ?? item.poster_path ?? item.image;
    const seasonNum = Math.max(
      1,
      Number(item.seasonNumber ?? item.season ?? 1) || 1
    );
    const episodeNum = Math.max(
      1,
      Number(item.episodeNumber ?? item.episode ?? 1) || 1
    );
    const epKey =
      mediaType === "movie"
        ? `${showId}-s1-e1`
        : `${showId}-s${seasonNum}-e${episodeNum}`;
    const itemTs =
      item.updatedAt ||
      (item.lastWatchedAt ? new Date(item.lastWatchedAt).getTime() : 0) ||
      Date.now();

    if (!map[showId]) {
      map[showId] = {
        showId,
        title:
          title === "Episode" || title === "Title" ? "Unknown Title" : title,
        mediaType,
        posterPath,
        backdropPath: item.backdropPath ?? item.backdrop_path,
        totalEpisodes:
          mediaType === "movie"
            ? 1
            : item.totalEpisodes && item.totalEpisodes > 1
              ? item.totalEpisodes
              : 12,
        lastWatchedAt: itemTs,
        episodes: {},
      };
    } else {
      if (itemTs > map[showId].lastWatchedAt) {
        map[showId].lastWatchedAt = itemTs;
      }
      if (
        (map[showId].title === "Unknown Title" ||
          map[showId].title === "Episode") &&
        title &&
        title !== "Episode" &&
        title !== "Title"
      ) {
        map[showId].title = title;
      }
      if (!map[showId].posterPath && posterPath) {
        map[showId].posterPath = posterPath;
      }
      if (!map[showId].backdropPath && item.backdropPath) {
        map[showId].backdropPath = item.backdropPath;
      }
    }

    if (
      mediaType === "tv" &&
      item.totalEpisodes &&
      item.totalEpisodes > map[showId].totalEpisodes
    ) {
      map[showId].totalEpisodes = item.totalEpisodes;
    }

    const existingEp = map[showId].episodes[epKey];
    const isCompleted = Boolean(item.confirmedCompleted);
    const pct = isCompleted ? 100 : item.progressPercent ?? 0;

    if (!existingEp || itemTs >= existingEp.updatedAt) {
      map[showId].episodes[epKey] = {
        episodeId: epKey,
        seasonNumber: seasonNum,
        episodeNumber: episodeNum,
        title:
          item.episodeTitle ||
          (mediaType === "movie"
            ? map[showId].title
            : `S${seasonNum}E${episodeNum}`),
        confirmedCompleted: isCompleted || Boolean(existingEp?.confirmedCompleted),
        progressPercent: Math.max(pct, existingEp?.progressPercent ?? 0),
        updatedAt: Math.max(itemTs, existingEp?.updatedAt ?? 0),
      };
    }
  }

  // Ensure TV totalEpisodes is never smaller than the number of tracked episodes
  for (const show of Object.values(map)) {
    if (show.mediaType === "tv") {
      const epCount = Object.keys(show.episodes).length;
      if (epCount > show.totalEpisodes) {
        show.totalEpisodes = epCount;
      }
    }
  }

  watchHistoryMapCache = map;
  return map;
}

export function saveWatchProgress(
  item: Omit<WatchHistoryItem, "lastWatchedAt">
): void {
  if (typeof window === "undefined") return;
  const history = [...getRawWatchHistory()];
  const cleanId = cleanMediaId(item.mediaId ?? item.id);
  const rawType = item.mediaType ?? item.media_type;
  const resolvedType: "movie" | "tv" =
    rawType === "tv" || String(item.id).toLowerCase().startsWith("tv-")
      ? "tv"
      : "movie";

  const seasonNum =
    resolvedType === "tv"
      ? Math.max(1, Number(item.seasonNumber ?? item.season ?? 1) || 1)
      : undefined;
  const episodeNum =
    resolvedType === "tv"
      ? Math.max(1, Number(item.episodeNumber ?? item.episode ?? 1) || 1)
      : undefined;

  // For TV shows, match the EXACT episode so watching S1E2 never erases S1E1!
  const existingIndex = history.findIndex((h) => {
    const hClean = cleanMediaId(h.mediaId ?? h.id);
    if (hClean !== cleanId) return false;
    if (resolvedType === "tv") {
      const hSeason = Math.max(1, Number(h.seasonNumber ?? h.season ?? 1) || 1);
      const hEp = Math.max(1, Number(h.episodeNumber ?? h.episode ?? 1) || 1);
      return hSeason === seasonNum && hEp === episodeNum;
    }
    return true;
  });

  const progressVal = Math.max(
    0,
    Math.min(100, Number(item.progressPercent ?? item.progress ?? 0) || 0)
  );
  const existingItem = existingIndex >= 0 ? history[existingIndex] : null;
  const existingConfirmed = existingItem?.confirmedCompleted ?? false;
  const existingGenreIds = existingItem?.genreIds || [];

  const canonicalId =
    resolvedType === "tv"
      ? `tv-${cleanId}-s${seasonNum}-e${episodeNum}`
      : `movie-${cleanId}`;

  const safePoster = sanitizeAssetUrl(
    item.posterPath ??
      item.poster_path ??
      item.image ??
      existingItem?.posterPath
  );
  const safeBackdrop = sanitizeAssetUrl(
    item.backdropPath ?? item.backdrop_path ?? existingItem?.backdropPath
  );

  const updatedItem: WatchHistoryItem = {
    ...existingItem,
    ...item,
    id: canonicalId,
    mediaId: cleanId,
    title: sanitizeLabel(
      item.title ?? item.name ?? existingItem?.title,
      "Unknown Title"
    ),
    mediaType: resolvedType,
    media_type: resolvedType,
    posterPath: safePoster,
    poster_path: safePoster,
    backdropPath: safeBackdrop,
    backdrop_path: safeBackdrop,
    image: safePoster,
    seasonNumber: seasonNum,
    episodeNumber: episodeNum,
    progressPercent: Math.max(progressVal, existingItem?.progressPercent ?? 0),
    lastWatchedAt: new Date().toISOString(),
    updatedAt: Date.now(),
    confirmedCompleted: progressVal >= 95 ? true : existingConfirmed,
    completed: progressVal >= 95 ? true : existingConfirmed,
    genreIds:
      Array.isArray(item.genreIds) && item.genreIds.length > 0
        ? item.genreIds
        : existingGenreIds,
  };

  if (existingIndex >= 0) {
    history.splice(existingIndex, 1);
  }
  history.unshift(updatedItem);

  clearWatchHistoryTombstones([`wh:${cleanId}`, `wh_id:${canonicalId}`], cleanId);
  const cappedHistory = history.slice(0, getHistoryCap());
  safeWriteJson(WATCH_HISTORY_KEY, cappedHistory);
  invalidateCaches();
  window.dispatchEvent(new Event("rabtv_watch_history_updated"));
}

/**
 * O(1) cached check for whether a movie or TV show has been marked Watched/Completed.
 */
export function isTitleWatched(id: string | number): boolean {
  if (!id) return false;
  const cleanId = cleanMediaId(id);
  if (!cleanId) return false;
  if (!watchedIdSetCache) {
    const nextSet = new Set<string>();
    const map = getWatchHistory();
    for (const [showId, show] of Object.entries(map)) {
      if (show.mediaType === "movie") {
        const ep = Object.values(show.episodes)[0];
        if (ep && (ep.confirmedCompleted || (ep.progressPercent ?? 0) >= 100)) {
          nextSet.add(showId);
        }
      } else {
        const eps = Object.values(show.episodes);
        if (eps.length > 0 && eps.every((e) => e.confirmedCompleted || (e.progressPercent ?? 0) >= 100)) {
          nextSet.add(showId);
        }
      }
    }
    watchedIdSetCache = nextSet;
  }
  return watchedIdSetCache.has(cleanId);
}

/**
 * Universal "I have seen this Title." / Watched toggle used across Details, My Page & History.
 * Upserts complete metadata so unwatched titles never turn into "Unknown Title" ghosts,
 * clears stale deletion tombstones, and emits a single watch-history event (zero Gist spam).
 */
export function setTitleWatchedStatus(
  item: {
    id: string | number;
    mediaId?: string | number;
    title?: string;
    name?: string;
    mediaType?: "movie" | "tv";
    posterPath?: string | null;
    backdropPath?: string | null;
    image?: string | null;
    seasonNumber?: number;
    episodeNumber?: number;
    totalEpisodes?: number;
    genreIds?: number[];
  },
  completed: boolean
): void {
  if (typeof window === "undefined") return;
  const cleanId = cleanMediaId(item.mediaId ?? item.id);
  if (!cleanId) return;

  const resolvedType: "movie" | "tv" =
    item.mediaType === "tv" || String(item.id).toLowerCase().startsWith("tv-")
      ? "tv"
      : "movie";
  const seasonNum =
    resolvedType === "tv" ? Math.max(1, Number(item.seasonNumber ?? 1) || 1) : undefined;
  const episodeNum =
    resolvedType === "tv" ? Math.max(1, Number(item.episodeNumber ?? 1) || 1) : undefined;
  const canonicalId =
    resolvedType === "tv"
      ? `tv-${cleanId}-s${seasonNum}-e${episodeNum}`
      : `movie-${cleanId}`;

  const history = [...getRawWatchHistory()];
  const now = Date.now();
  const safeTitle = sanitizeLabel(item.title ?? item.name, "Unknown Title");
  const safePoster = sanitizeAssetUrl(item.posterPath ?? item.image);
  const safeBackdrop = sanitizeAssetUrl(item.backdropPath);

  let matchedAny = false;
  for (const h of history) {
    if (cleanMediaId(h.mediaId ?? h.id) === cleanId) {
      h.confirmedCompleted = completed;
      h.completed = completed;
      h.progressPercent = completed ? 100 : 0;
      h.updatedAt = now;
      h.lastWatchedAt = new Date(now).toISOString();
      if ((h.title === "Unknown Title" || !h.title) && safeTitle !== "Unknown Title") {
        h.title = safeTitle;
      }
      if (!h.posterPath && safePoster) {
        h.posterPath = safePoster;
        h.poster_path = safePoster;
        h.image = safePoster;
      }
      if (!h.backdropPath && safeBackdrop) {
        h.backdropPath = safeBackdrop;
        h.backdrop_path = safeBackdrop;
      }
      if ((!h.genreIds || h.genreIds.length === 0) && Array.isArray(item.genreIds) && item.genreIds.length > 0) {
        h.genreIds = item.genreIds;
      }
      if (resolvedType === "tv" && item.totalEpisodes && (!h.totalEpisodes || item.totalEpisodes > h.totalEpisodes)) {
        h.totalEpisodes = item.totalEpisodes;
      }
      matchedAny = true;
    }
  }

  if (!matchedAny && completed) {
    history.unshift({
      id: canonicalId,
      mediaId: cleanId,
      title: safeTitle,
      mediaType: resolvedType,
      media_type: resolvedType,
      posterPath: safePoster,
      poster_path: safePoster,
      backdropPath: safeBackdrop,
      backdrop_path: safeBackdrop,
      image: safePoster,
      seasonNumber: seasonNum,
      episodeNumber: episodeNum,
      totalEpisodes: resolvedType === "tv" ? item.totalEpisodes || 1 : 1,
      progressPercent: 100,
      confirmedCompleted: true,
      completed: true,
      lastWatchedAt: new Date(now).toISOString(),
      updatedAt: now,
      genreIds: Array.isArray(item.genreIds) ? item.genreIds : [],
    });
  }

  if (completed) {
    clearWatchHistoryTombstones([`wh:${cleanId}`, `wh_id:${canonicalId}`], cleanId);
  }

  // Move most recently updated entry to front so it appears at top of Watched & Recent Activity
  if (matchedAny && completed) {
    const idx = history.findIndex((h) => cleanMediaId(h.mediaId ?? h.id) === cleanId);
    if (idx > 0) {
      const [moved] = history.splice(idx, 1);
      history.unshift(moved);
    }
  }

  safeWriteJson(WATCH_HISTORY_KEY, history.slice(0, getHistoryCap()));
  invalidateCaches();
  window.dispatchEvent(new Event("rabtv_watch_history_updated"));
}

/**
 * Compatibility bridge function to satisfy direct `recordWatchHistory` imports across routes.
 */
export function recordWatchHistory(item: {
  id: string | number;
  title: string;
  posterPath?: string | null;
  type?: "movie" | "tv" | "livetv";
  mediaType?: "movie" | "tv" | "livetv";
  seasonNumber?: number;
  episodeNumber?: number;
  episodeTitle?: string;
}): void {
  const type = item.type || item.mediaType || "movie";
  if (type === "livetv") {
    logLiveChannelWatch({
      channelId: String(item.id),
      title: item.title,
      logo: item.posterPath || "",
      streamUrl: String(item.id),
    });
  } else {
    saveWatchProgress({
      id: item.id,
      mediaId: item.id,
      title: item.title,
      mediaType: type as "movie" | "tv",
      posterPath: item.posterPath,
      seasonNumber: item.seasonNumber,
      episodeNumber: item.episodeNumber,
      episodeTitle: item.episodeTitle,
    });
  }
}

export function markAsConfirmedCompleted(
  id: string,
  completed: boolean
): void {
  if (typeof window === "undefined") return;
  const history = [...getRawWatchHistory()];
  const cleanTarget = cleanMediaId(id);
  let changed = false;

  for (const item of history) {
    if (
      String(item.id) === String(id) ||
      cleanMediaId(item.mediaId ?? item.id) === cleanTarget
    ) {
      item.confirmedCompleted = completed;
      item.completed = completed;
      item.progressPercent = completed ? 100 : 0;
      item.updatedAt = Date.now();
      changed = true;
    }
  }

  if (changed) {
    safeWriteJson(WATCH_HISTORY_KEY, history.slice(0, getHistoryCap()));
    invalidateCaches();
    window.dispatchEvent(new Event("rabtv_watch_history_updated"));
  }
}

export function markEpisodeCompleted(
  showId: string,
  episodeId: string,
  completed: boolean
): void {
  if (typeof window === "undefined") return;
  const history = [...getRawWatchHistory()];
  const cleanShowId = cleanMediaId(showId);
  const parsedEp = parseEpisodeFromId(episodeId);

  let updated = false;

  for (const item of history) {
    const itemCleanId = cleanMediaId(item.mediaId ?? item.id);
    if (itemCleanId !== cleanShowId) continue;

    if (item.mediaType === "tv" && parsedEp) {
      const itemSeason = Math.max(
        1,
        Number(item.seasonNumber ?? item.season ?? 1) || 1
      );
      const itemEp = Math.max(
        1,
        Number(item.episodeNumber ?? item.episode ?? 1) || 1
      );
      if (
        itemSeason === parsedEp.seasonNumber &&
        itemEp === parsedEp.episodeNumber
      ) {
        item.confirmedCompleted = completed;
        item.completed = completed;
        item.progressPercent = completed ? 100 : 0;
        item.updatedAt = Date.now();
        updated = true;
      }
    } else if (
      item.mediaType === "movie" ||
      String(item.id) === String(episodeId)
    ) {
      item.confirmedCompleted = completed;
      item.completed = completed;
      item.progressPercent = completed ? 100 : 0;
      item.updatedAt = Date.now();
      updated = true;
    }
  }

  if (!updated) {
    history.unshift({
      id: episodeId || cleanShowId,
      mediaId: cleanShowId,
      mediaType: parsedEp ? "tv" : "movie",
      seasonNumber: parsedEp?.seasonNumber,
      episodeNumber: parsedEp?.episodeNumber,
      title: "Unknown Title",
      progressPercent: completed ? 100 : 0,
      confirmedCompleted: completed,
      completed,
      lastWatchedAt: new Date().toISOString(),
      updatedAt: Date.now(),
      genreIds: [],
    });
  }

  safeWriteJson(WATCH_HISTORY_KEY, history.slice(0, getHistoryCap()));
  invalidateCaches();
  window.dispatchEvent(new Event("rabtv_watch_history_updated"));
}

/**
 * One-tap toggle to mark an entire TV series (all tracked episodes) or movie completed/incomplete.
 */
export function markEntireShowCompleted(
  showId: string,
  completed: boolean
): void {
  markAsConfirmedCompleted(showId, completed);
}

export function removeFromWatchHistory(id: string): void {
  if (typeof window === "undefined") return;
  const cleanTarget = cleanMediaId(id);
  const current = getRawWatchHistory();
  const removedKeys: string[] = [];
  const history = current.filter((h) => {
    const isMatch =
      String(h.id) === String(id) ||
      cleanMediaId(h.mediaId ?? h.id) === cleanTarget;
    if (isMatch) {
      removedKeys.push(`wh:${cleanMediaId(h.mediaId ?? h.id)}`);
      removedKeys.push(`wh_id:${String(h.id)}`);
    }
    return !isMatch;
  });
  if (cleanTarget) removedKeys.push(`wh:${cleanTarget}`);
  recordWatchHistoryTombstones(removedKeys);
  safeWriteJson(WATCH_HISTORY_KEY, history.slice(0, getHistoryCap()));
  invalidateCaches();
  window.dispatchEvent(new Event("rabtv_watch_history_updated"));
}

/**
 * Determines the smartest next episode to launch for a TV show.
 */
export function getNextUnwatchedEpisode(show: ShowWatchHistory): {
  seasonNumber: number;
  episodeNumber: number;
  label: string;
} {
  const eps = Object.values(show.episodes).sort((a, b) =>
    a.seasonNumber !== b.seasonNumber
      ? a.seasonNumber - b.seasonNumber
      : a.episodeNumber - b.episodeNumber
  );

  if (eps.length === 0) {
    return { seasonNumber: 1, episodeNumber: 1, label: "S1E1" };
  }

  // First unfinished tracked episode
  const unfinished = eps.find((e) => !e.confirmedCompleted);
  if (unfinished) {
    return {
      seasonNumber: unfinished.seasonNumber,
      episodeNumber: unfinished.episodeNumber,
      label: `S${unfinished.seasonNumber}E${unfinished.episodeNumber}`,
    };
  }

  // Otherwise advance 1 episode past the highest completed episode
  const latest = eps[eps.length - 1];
  const nextEp = latest.episodeNumber + 1;
  return {
    seasonNumber: latest.seasonNumber,
    episodeNumber: nextEp,
    label: `S${latest.seasonNumber}E${nextEp}`,
  };
}

export function calculateSeriesProgress(
  show: ShowWatchHistory | string | number
): number {
  if (typeof show === "object" && show !== null && "episodes" in show) {
    if (show.mediaType === "movie") {
      const singleEp = Object.values(show.episodes)[0];
      if (!singleEp) return 0;
      return singleEp.confirmedCompleted
        ? 100
        : singleEp.progressPercent || 0;
    }
    const eps = Object.values(show.episodes);
    if (eps.length === 0) return 0;

    const completedCount = eps.filter((e) => e.confirmedCompleted).length;
    // If every tracked episode is marked completed and user explicitly checked them all, show 100%
    if (completedCount === eps.length && eps.length >= 1) {
      const denom = Math.max(eps.length, show.totalEpisodes || eps.length);
      if (completedCount >= denom) return 100;
    }
    const denom = Math.max(1, show.totalEpisodes || eps.length);
    const percentage = Math.round((completedCount / denom) * 100);
    return Math.min(100, percentage);
  }

  const history = getRawWatchHistory();
  const cleanId = cleanMediaId(show);
  const item = history.find(
    (h) =>
      String(h.id) === String(show) ||
      cleanMediaId(h.mediaId ?? h.id) === cleanId
  );
  if (!item) return 0;
  return item.progressPercent ?? (item.confirmedCompleted ? 100 : 0);
}

// ==========================================
// DISLIKED TITLES HELPERS
// ==========================================

export function getDislikedTitles(): DislikedTitle[] {
  if (typeof window === "undefined") return [];
  if (dislikedCache) return dislikedCache;

  try {
    const data = localStorage.getItem(DISLIKED_TITLES_KEY);
    const parsed = data ? JSON.parse(data) : [];
    dislikedCache = Array.isArray(parsed) ? parsed : [];
    return dislikedCache;
  } catch (e) {
    console.error("Failed to get disliked titles:", e);
    return [];
  }
}

export function isTitleDisliked(id: string | number): boolean {
  if (!id) return false;
  const cleanId = cleanMediaId(id);
  if (!cleanId) return false;
  if (!dislikedIdSetCache) {
    dislikedIdSetCache = new Set(
      getDislikedTitles()
        .map((item) => cleanMediaId(item.id))
        .filter(Boolean)
    );
  }
  return dislikedIdSetCache.has(cleanId);
}

function purgeFromSavedCatalogLists(cleanId: string): boolean {
  if (typeof window === "undefined" || !cleanId) return false;
  let removedAny = false;
  for (const listKey of ["rabtv_my_list", "rabtv_favorites"]) {
    try {
      const raw = localStorage.getItem(listKey);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) continue;
      const filtered = parsed.filter(
        (entry: any) => cleanMediaId(entry?.mediaId ?? entry?.id) !== cleanId
      );
      if (filtered.length !== parsed.length) {
        safeWriteJson(listKey, filtered);
        removedAny = true;
      }
    } catch {
      // ignore malformed list
    }
  }
  return removedAny;
}

export function dislikeTitle(item: {
  id: string | number;
  title?: string;
  name?: string;
  mediaType?: string;
  posterPath?: string | null;
}): void {
  if (typeof window === "undefined") return;

  const cleanId = cleanMediaId(item.id);
  if (!cleanId) return;

  // 1. Silently remove from Watch History (single batched event below — no duplicate event spam!)
  const currentHistory = getRawWatchHistory();
  const removedKeys: string[] = [];
  const nextHistory = currentHistory.filter((h) => {
    const isMatch =
      String(h.id) === String(item.id) ||
      cleanMediaId(h.mediaId ?? h.id) === cleanId;
    if (isMatch) {
      removedKeys.push(`wh:${cleanMediaId(h.mediaId ?? h.id)}`);
      removedKeys.push(`wh_id:${String(h.id)}`);
    }
    return !isMatch;
  });
  if (nextHistory.length !== currentHistory.length) {
    removedKeys.push(`wh:${cleanId}`);
    recordWatchHistoryTombstones(removedKeys);
    safeWriteJson(WATCH_HISTORY_KEY, nextHistory.slice(0, getHistoryCap()));
  }

  // 2. Also remove from Watch Later & Favorites so disliked titles stay gone everywhere
  const removedFromLists = purgeFromSavedCatalogLists(cleanId);

  // 3. Clear any stale dislike-undo tombstone & prepend to Disliked list
  clearWatchHistoryTombstones([`disliked:${cleanId}`], cleanId);
  const disliked = [...getDislikedTitles()];
  const exists = disliked.some((d) => cleanMediaId(d.id) === cleanId);

  if (!exists) {
    disliked.unshift({
      id: cleanId,
      title: sanitizeLabel(item.title ?? item.name, "Unknown Title"),
      mediaType: item.mediaType ?? "movie",
      posterPath: sanitizeAssetUrl(item.posterPath),
      dislikedAt: Date.now(),
    });
    safeWriteJson(DISLIKED_TITLES_KEY, disliked.slice(0, MAX_DISLIKED_ITEMS));
  }

  invalidateCaches();
  window.dispatchEvent(new Event("rabtv_watch_history_updated"));
  window.dispatchEvent(new Event("rabtv_disliked_updated"));
  if (removedFromLists) {
    window.dispatchEvent(new Event("rabtv_catalog_updated"));
  }
}

export function removeDislikedTitle(id: number | string): void {
  if (typeof window === "undefined") return;
  try {
    const cleanId = cleanMediaId(id);
    if (cleanId) recordWatchHistoryTombstones([`disliked:${cleanId}`]);
    const disliked = getDislikedTitles().filter(
      (item) => cleanMediaId(item.id) !== cleanId
    );
    safeWriteJson(DISLIKED_TITLES_KEY, disliked);
    invalidateCaches();

    window.dispatchEvent(new Event("rabtv_watch_history_updated"));
    window.dispatchEvent(new Event("rabtv_disliked_updated"));
  } catch (e) {
    console.error("Failed to remove disliked title:", e);
  }
}

// ==========================================
// LIVE CHANNELS WATCH HISTORY HELPERS
// ==========================================

export function getRecentLiveChannels(): RecentLiveChannel[] {
  if (typeof window === "undefined") return [];
  if (recentLiveCache) return recentLiveCache;

  try {
    const raw = localStorage.getItem(RECENT_LIVE_CHANNELS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    recentLiveCache = Array.isArray(parsed) ? parsed : [];
    return recentLiveCache;
  } catch (err) {
    console.error("Error reading recent live channels:", err);
    return [];
  }
}

export function logLiveChannelWatch(channel: {
  title: string;
  logo: string;
  streamUrl: string;
  channelId?: string;
}) {
  if (typeof window === "undefined") return;
  try {
    const currentList = getRecentLiveChannels();
    const cleanId = String(channel.channelId || channel.streamUrl || "").trim();
    if (!cleanId) return;

    const filtered = currentList.filter(
      (c) => c.channelId !== cleanId && c.streamUrl !== channel.streamUrl
    );

    const updated = [
      {
        channelId: cleanId,
        title: sanitizeLabel(channel.title, "Live Channel"),
        logo: sanitizeAssetUrl(channel.logo) || "",
        streamUrl: sanitizeAssetUrl(channel.streamUrl) || channel.streamUrl,
        watchedAt: Date.now(),
      },
      ...filtered,
    ].slice(0, getLiveHistoryCap());

    safeWriteJson(RECENT_LIVE_CHANNELS_KEY, updated);
    invalidateCaches();
    window.dispatchEvent(new Event("rabtv_watch_history_updated"));
  } catch (err) {
    console.error("Error logging live channel watch:", err);
  }
}

export function removeRecentLiveChannel(channelId: string) {
  if (typeof window === "undefined") return;
  try {
    if (channelId) recordWatchHistoryTombstones([`live:${channelId}`]);
    const currentList = getRecentLiveChannels();
    const updated = currentList.filter((c) => c.channelId !== channelId);
    safeWriteJson(RECENT_LIVE_CHANNELS_KEY, updated);
    invalidateCaches();
    window.dispatchEvent(new Event("rabtv_watch_history_updated"));
  } catch (err) {
    console.error("Error removing recent live channel:", err);
  }
}

// ==========================================
// ANALYTICS, GRANULAR CLEAR & EXPORT/IMPORT
// ==========================================

export function getWatchActivityStats(): WatchActivityStats {
  const map = getWatchHistory();
  const entries = Object.values(map);
  const raw = getRawWatchHistory();
  const live = getRecentLiveChannels();
  const disliked = getDislikedTitles();

  let inProgressMovies = 0;
  let completedMovies = 0;
  let inProgressShows = 0;
  let completedShows = 0;

  for (const show of entries) {
    const pct = calculateSeriesProgress(show);
    if (show.mediaType === "movie") {
      if (pct >= 100) completedMovies++;
      else inProgressMovies++;
    } else {
      if (pct >= 100) completedShows++;
      else inProgressShows++;
    }
  }

  const genreCounts: Record<number, number> = {};
  for (const item of raw) {
    for (const gid of item.genreIds || []) {
      genreCounts[gid] = (genreCounts[gid] || 0) + 1;
    }
  }
  let topGenreId: number | null = null;
  let topCount = 0;
  for (const [gidStr, count] of Object.entries(genreCounts)) {
    if (count > topCount) {
      topCount = count;
      topGenreId = Number(gidStr);
    }
  }

  const totalCompleted = completedMovies + completedShows;
  const totalTrackedMedia = entries.length;
  const completionRatePct =
    totalTrackedMedia > 0
      ? Math.round((totalCompleted / totalTrackedMedia) * 100)
      : 0;

  return {
    totalTrackedMedia,
    inProgressMovies,
    completedMovies,
    inProgressShows,
    completedShows,
    totalCompleted,
    completionRatePct,
    recentLiveCount: live.length,
    dislikedCount: disliked.length,
    topGenreName: topGenreId ? TMDB_GENRE_NAMES[topGenreId] || null : null,
  };
}

export function clearWatchHistoryScope(scope: ClearHistoryScope): void {
  if (typeof window === "undefined") return;
  const now = Date.now();
  const tombstones: string[] = [];

  if (scope === "all" || scope === "media") {
    for (const h of getRawWatchHistory()) {
      tombstones.push(`wh:${cleanMediaId(h.mediaId ?? h.id)}`);
    }
    localStorage.removeItem(WATCH_HISTORY_KEY);
  } else if (scope === "completed") {
    const remaining = getRawWatchHistory().filter((h) => {
      const done = Boolean(h.confirmedCompleted) || (h.progressPercent ?? 0) >= 100;
      if (done) tombstones.push(`wh:${cleanMediaId(h.mediaId ?? h.id)}`);
      return !done;
    });
    safeWriteJson(WATCH_HISTORY_KEY, remaining);
  }

  if (scope === "all" || scope === "live") {
    for (const c of getRecentLiveChannels()) {
      tombstones.push(`live:${c.channelId}`);
    }
    localStorage.removeItem(RECENT_LIVE_CHANNELS_KEY);
  }

  if (scope === "all" || scope === "disliked") {
    for (const d of getDislikedTitles()) {
      tombstones.push(`disliked:${cleanMediaId(d.id)}`);
    }
    localStorage.removeItem(DISLIKED_TITLES_KEY);
  }

  if (tombstones.length > 0) {
    recordWatchHistoryTombstones(tombstones, now);
  }

  invalidateCaches();
  window.dispatchEvent(new Event("rabtv_watch_history_updated"));
  window.dispatchEvent(new Event("rabtv_disliked_updated"));
}

export function exportWatchHistorySnapshot(): {
  version: number;
  exportedAt: string;
  watchHistory: WatchHistoryItem[];
  recentLiveChannels: RecentLiveChannel[];
  dislikedTitles: DislikedTitle[];
} {
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    watchHistory: getRawWatchHistory(),
    recentLiveChannels: getRecentLiveChannels(),
    dislikedTitles: getDislikedTitles(),
  };
}

export function importWatchHistorySnapshot(raw: unknown): {
  valid: boolean;
  restoredCount: number;
} {
  if (!raw || typeof raw !== "object") return { valid: false, restoredCount: 0 };
  const data = raw as Record<string, unknown>;
  let restoredCount = 0;

  if (Array.isArray(data.watchHistory)) {
    const capped = data.watchHistory.slice(0, getHistoryCap());
    safeWriteJson(WATCH_HISTORY_KEY, capped);
    restoredCount += capped.length;
  }
  if (Array.isArray(data.recentLiveChannels)) {
    const capped = data.recentLiveChannels.slice(0, getLiveHistoryCap());
    safeWriteJson(RECENT_LIVE_CHANNELS_KEY, capped);
    restoredCount += capped.length;
  }
  if (Array.isArray(data.dislikedTitles)) {
    const capped = data.dislikedTitles.slice(0, MAX_DISLIKED_ITEMS);
    safeWriteJson(DISLIKED_TITLES_KEY, capped);
    restoredCount += capped.length;
  }

  if (restoredCount > 0 && typeof window !== "undefined") {
    invalidateCaches();
    window.dispatchEvent(new Event("rabtv_watch_history_updated"));
    window.dispatchEvent(new Event("rabtv_disliked_updated"));
  }

  return { valid: restoredCount > 0, restoredCount };
}