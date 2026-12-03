// src/lib/endless-movie-engine.ts
/**
 * ============================================================================
 * RABBiT TV — CONTINUOUS VIDEO PLAYBACK ENGINE (MOVIES + TV BINGE-WATCHING)
 * ============================================================================
 * Powers seamless, hands-free continuous playback for BOTH Movies & TV Shows:
 *  1. Movies — High-Similarity Matcher:
 *       - Matches on Genre overlap, Rating proximity & quality, Plot / Keyword
 *         similarity (TMDB recommendations + similar + discover + overview NLP),
 *         and optional non-strict Cast / Actor overlap bonus.
 *  2. TV Shows — Exact Next-Episode Same-Provider Binge Engine:
 *       - Reads active (season, episode) directly from the active streaming
 *         iframe URL (or URL params / episode button), fetches exact season
 *         structure from TMDB, and queues S{s} E{e+1} (or S{s+1} E1 at season
 *         finale) using the EXACT SAME streaming provider host & query params!
 *  3. Strict Feature-Video Filter (Fixes Background Loading Video Audio Bug!):
 *       - NEVER unmutes, plays, or tracks looping, hidden, wallpaper, intro,
 *         or short (<5 min) <video> elements.
 *       - Actively silences rogue background loading <video> elements once the
 *         real movie/episode iframe is mounted so background audio never bleeds.
 *  4. Accurate Real-Time Progress Sync + Fallback Buffered Timer:
 *       - Parses play/pause/timeupdate/ended postMessage signals from major
 *         embed players (VidSrc, VidLink, SuperEmbed, Embed.su, 2Embed, Plyr,
 *         JWPlayer, Player.js, Videasy) to match the movie's exact clock.
 *       - Enforces strict unmuted autoplay (autoplay=1, autoPlay=true, muted=0,
 *         mute=0) on feature movie/TV iframes.
 */

import {
  getSavedUserAge,
  isAllowedForAge,
  purgeOldTmdbCaches,
} from "@/lib/settings";
import { getRawWatchHistory, isTitleDisliked } from "@/lib/watch-history";
import { isTitleBroken } from "@/lib/broken-links";

export const ENDLESS_MOVIE_UPDATED_EVENT = "rabtv_endless_movie_updated";

const SETTINGS_KEY = "rabtv_endless_movie_settings_v1";
const SESSION_HISTORY_KEY = "rabtv_endless_movie_session_ids_v1";
const AUTOPLAY_PENDING_KEY = "rabtv_endless_autoplay_pending_v1";

const TMDB_API_KEY = (import.meta.env.VITE_TMDB_API_KEY as string) || "";
const TMDB_BASE_URL = "https://api.themoviedb.org/3/";

export const DEFAULT_BUFFER_MINUTES = 5;
export const DEFAULT_PROMPT_COUNTDOWN_SEC = 20;

export interface TimeExtensionOption {
  id: string;
  label: string;
  seconds: number;
}

/** Exact predetermined extra-time buttons when user selects "No, not finished" */
export const ENDLESS_EXTENSION_OPTIONS: TimeExtensionOption[] = [
  { id: "5m", label: "+5 min", seconds: 5 * 60 },
  { id: "10m", label: "+10 min", seconds: 10 * 60 },
  { id: "20m", label: "+20 min", seconds: 20 * 60 },
  { id: "30m", label: "+30 min", seconds: 30 * 60 },
  { id: "50m", label: "+50 min", seconds: 50 * 60 },
  { id: "60m", label: "+1 hour", seconds: 60 * 60 },
  { id: "90m", label: "+1.5 hours", seconds: 90 * 60 },
  { id: "120m", label: "+2 hours", seconds: 120 * 60 },
];

export interface EndlessMovieSettings {
  enabled: boolean;
  bufferMinutes: number;
  promptCountdownSec: number;
  strictAutoplayUnmuted: boolean;
  pauseWhenTabHidden: boolean;
}

const DEFAULT_SETTINGS: EndlessMovieSettings = {
  enabled: true,
  bufferMinutes: DEFAULT_BUFFER_MINUTES,
  promptCountdownSec: DEFAULT_PROMPT_COUNTDOWN_SEC,
  strictAutoplayUnmuted: true,
  pauseWhenTabHidden: true,
};

export interface CurrentMovieProfile {
  id: string;
  title: string;
  runtimeSec: number;
  bufferedTargetSec: number;
  rating: number;
  year: string;
  overview: string;
  posterUrl: string;
  backdropUrl?: string;
  genreIds: number[];
  genreNames: string[];
  keywordIds: number[];
  keywordNames: string[];
  topActorIds: number[];
  topActorNames: string[];
}

export interface SimilarMoviePick {
  id: string;
  title: string;
  year: string;
  rating: number;
  ratingLabel: string;
  overview: string;
  posterUrl: string;
  backdropUrl?: string;
  genreNames: string[];
  matchScore: number; // 0–99
  matchReasons: string[];
  sharedActors: string[];
}

export interface EndlessMovieBundle {
  current: CurrentMovieProfile;
  queue: SimilarMoviePick[];
}

export interface NextTvEpisodeInfo {
  showId: string;
  showTitle: string;
  season: number;
  episode: number;
  episodeName: string;
  overview: string;
  runtimeSec: number;
  stillUrl?: string;
  isNextSeason: boolean;
}

export interface EndlessTvBundle {
  showId: string;
  showTitle: string;
  posterUrl: string;
  currentSeason: number;
  currentEpisode: number;
  currentEpisodeName: string;
  currentRuntimeSec: number;
  totalSeasons: number;
  seasonEpisodeCount: number;
  nextEpisode: NextTvEpisodeInfo | null;
  fallbackSimilarShow: SimilarMoviePick | null;
}

export interface ParsedIframeSignal {
  type: "play" | "pause" | "ended" | "timeupdate";
  currentTimeSec?: number;
  durationSec?: number;
  rawSource?: string;
}

const TMDB_GENRE_MAP: Record<number, string> = {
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
  10765: "Sci-Fi & Fantasy",
};

const PLOT_STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "into", "their", "they",
  "them", "when", "where", "which", "while", "about", "after", "before", "being",
  "have", "has", "had", "been", "will", "would", "could", "should", "must", "only",
  "more", "most", "some", "such", "than", "then", "there", "these", "those", "very",
  "over", "under", "through", "between", "against", "during", "without", "within",
  "along", "across", "behind", "beyond", "young", "finds", "life", "world",
  "story", "film", "movie", "man", "woman", "one", "two", "new", "old", "his", "her",
  "she", "him", "who", "what", "how", "why", "all", "any", "but", "not", "out", "off",
  "are", "was", "were", "can", "its", "our", "you", "your", "takes", "makes",
  "begins", "becomes", "discovers", "tries", "returns", "comes", "goes", "gets",
]);

function safeSetStorage(key: string, val: unknown): void {
  if (typeof window === "undefined") return;
  const serialized = JSON.stringify(val);
  try {
    localStorage.setItem(key, serialized);
  } catch {
    try {
      purgeOldTmdbCaches();
      localStorage.setItem(key, serialized);
    } catch {
      // ignore storage errors
    }
  }
}

export function getEndlessMovieSettings(): EndlessMovieSettings {
  if (typeof window === "undefined") return { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const p = JSON.parse(raw);
    return {
      enabled: p?.enabled !== false,
      bufferMinutes: Math.max(1, Math.min(20, Number(p?.bufferMinutes) || DEFAULT_BUFFER_MINUTES)),
      promptCountdownSec: Math.max(
        10,
        Math.min(45, Number(p?.promptCountdownSec) || DEFAULT_PROMPT_COUNTDOWN_SEC)
      ),
      strictAutoplayUnmuted: p?.strictAutoplayUnmuted !== false,
      pauseWhenTabHidden: p?.pauseWhenTabHidden !== false,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveEndlessMovieSettings(
  patch: Partial<EndlessMovieSettings>
): EndlessMovieSettings {
  const next: EndlessMovieSettings = {
    ...getEndlessMovieSettings(),
    ...patch,
  };
  safeSetStorage(SETTINGS_KEY, next);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(ENDLESS_MOVIE_UPDATED_EVENT));
  }
  return next;
}

export function getEndlessSessionIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = sessionStorage.getItem(SESSION_HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function recordEndlessSessionMovieId(mediaId: string): void {
  if (typeof window === "undefined") return;
  const clean = String(mediaId).replace(/^(movie|tv)-/i, "").trim();
  if (!clean) return;
  const current = getEndlessSessionIds().filter((id) => id !== clean);
  const next = [clean, ...current].slice(0, 60);
  try {
    sessionStorage.setItem(SESSION_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function markEndlessAutoplayPending(mediaId: string): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(
      AUTOPLAY_PENDING_KEY,
      JSON.stringify({
        id: String(mediaId).replace(/^(movie|tv)-/i, ""),
        ts: Date.now(),
      })
    );
  } catch {
    // ignore
  }
}

export function isEndlessAutoplayPendingFor(mediaId: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = sessionStorage.getItem(AUTOPLAY_PENDING_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    const clean = String(mediaId).replace(/^(movie|tv)-/i, "");
    if (!parsed || String(parsed.id) !== clean) return false;
    return Date.now() - Number(parsed.ts || 0) < 90_000;
  } catch {
    return false;
  }
}

export function clearEndlessAutoplayPending(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(AUTOPLAY_PENDING_KEY);
  } catch {
    // ignore
  }
}

export function shouldStrictAutoplay(mediaId?: string): boolean {
  const settings = getEndlessMovieSettings();
  if (settings.enabled && settings.strictAutoplayUnmuted) return true;
  if (mediaId && isEndlessAutoplayPendingFor(mediaId)) return true;
  if (typeof window !== "undefined") {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("autoplay") === "1" || sp.get("endless") === "1") return true;
  }
  return false;
}

// ----------------------------------------------------------------------------
// RUNTIME FORMATTING & BUFFER MATH
// ----------------------------------------------------------------------------

export function formatDurationClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function computeBufferedTargetSec(
  runtimeSec: number,
  bufferMinutes: number = DEFAULT_BUFFER_MINUTES,
  fallbackSec = 95 * 60
): number {
  const safeRuntime = runtimeSec > 300 ? runtimeSec : fallbackSec;
  return safeRuntime + Math.max(1, bufferMinutes) * 60;
}

/**
 * Computes the End-Zone window (in seconds before media duration) where a
 * player entering `pause` is safely recognized as finished rather than a
 * mid-movie bathroom pause:
 *  - Feature movies (>= 60 min): final 2 minutes (120s — e.g. 2:50+ on a 2:52 movie)
 *  - Shorter movies / TV episodes (< 60 min): final ~3% clamped between 35s and 90s
 */
export function computeEndZoneWindowSec(
  durationSec: number,
  mediaType: "movie" | "tv" = "movie"
): number {
  if (!Number.isFinite(durationSec) || durationSec < 300) return 60;
  if (mediaType === "movie" && durationSec >= 3600) {
    return 120;
  }
  return Math.max(35, Math.min(90, Math.round(durationSec * 0.03)));
}

// ----------------------------------------------------------------------------
// STRICT FEATURE VIDEO FILTER (ELIMINATES LOOPING LOADING VIDEO AUDIO BUG!)
// ----------------------------------------------------------------------------

const BACKGROUND_VIDEO_PATTERN =
  /(splash|loading|loader|intro|wallpaper|ambient|background|bg[-_]|promo|loop|screensaver|rabbit[-_]?intro|banner)/i;

/**
 * Returns true ONLY for a genuine user-watched feature video (movie, episode,
 * or live TV stream) — strictly rejects hidden, looping, wallpaper, splash,
 * or short loading/intro <video> elements so they NEVER get unmuted or hijack
 * the playback counter!
 */
export function isActualFeatureVideo(
  vid: HTMLVideoElement,
  allowLiveInfinity = false
): boolean {
  if (!vid || typeof window === "undefined") return false;
  // Never touch looping decorative/loading videos
  if (vid.loop || vid.hasAttribute("loop")) return false;
  if (vid.closest("[aria-hidden='true']")) return false;

  const st = window.getComputedStyle(vid);
  if (
    st.display === "none" ||
    st.visibility === "hidden" ||
    parseFloat(st.opacity || "1") < 0.15 ||
    st.pointerEvents === "none"
  ) {
    return false;
  }

  const rect = vid.getBoundingClientRect();
  if (rect.width < 200 || rect.height < 110) return false;

  const srcHints = [
    vid.currentSrc || "",
    vid.getAttribute("src") || "",
    vid.className || "",
    vid.id || "",
    vid.parentElement?.className || "",
    Array.from(vid.querySelectorAll("source"))
      .map((s) => s.getAttribute("src") || "")
      .join(" "),
  ].join(" ");

  if (BACKGROUND_VIDEO_PATTERN.test(srcHints)) return false;

  // Reject short videos (< 5 minutes) — loading loops & trailers are short!
  if (Number.isFinite(vid.duration) && vid.duration > 0 && vid.duration < 300) {
    return false;
  }
  if (!allowLiveInfinity && !Number.isFinite(vid.duration)) {
    // Still loading metadata or live stream outside live-player: wait until duration known
    return false;
  }
  return true;
}

/**
 * Proactively mutes & pauses any rogue hidden/looping/short loading <video>
 * that may have been left running behind an active streaming iframe so users
 * NEVER hear looping loading-screen audio over their movie or TV show!
 */
export function silenceBackgroundLoadingVideos(): void {
  if (typeof document === "undefined") return;
  const videos = document.querySelectorAll<HTMLVideoElement>("video");
  videos.forEach((vid) => {
    if (isActualFeatureVideo(vid, true)) return;
    // It's a background, loading, intro, wallpaper, or short looping <video>
    try {
      const isShortOrLoop =
        vid.loop ||
        vid.hasAttribute("loop") ||
        (Number.isFinite(vid.duration) && vid.duration > 0 && vid.duration < 180);
      const srcHints = `${vid.currentSrc || ""} ${vid.getAttribute("src") || ""} ${vid.className || ""} ${vid.parentElement?.className || ""}`;
      if (isShortOrLoop || BACKGROUND_VIDEO_PATTERN.test(srcHints)) {
        if (!vid.muted) vid.muted = true;
        if (vid.volume > 0) vid.volume = 0;
        // If it's hidden or behind an active movie iframe, pause it completely to save CPU/RAM
        const st = window.getComputedStyle(vid);
        const hiddenOrLoading =
          st.display === "none" ||
          st.visibility === "hidden" ||
          parseFloat(st.opacity || "1") < 0.2 ||
          BACKGROUND_VIDEO_PATTERN.test(srcHints);
        if (hiddenOrLoading && !vid.paused) {
          vid.pause();
        }
      }
    } catch {
      // ignore
    }
  });
}

// ----------------------------------------------------------------------------
// HIGH-SIMILARITY MOVIE MATCHER (GENRE + RATING + PLOT/KEYWORDS + OPTIONAL CAST)
// ----------------------------------------------------------------------------

function tokenizePlot(text: string): Set<string> {
  const words = String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !PLOT_STOPWORDS.has(w));
  return new Set(words);
}

async function fetchJsonFast<T>(url: string, timeoutMs = 6500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const bundleCache = new Map<string, { ts: number; bundle: EndlessMovieBundle }>();

export async function fetchEndlessMovieBundle(
  rawMovieId: string,
  bufferMinutes = DEFAULT_BUFFER_MINUTES
): Promise<EndlessMovieBundle | null> {
  const cleanId = String(rawMovieId || "").replace(/^(movie|tv)-/i, "").trim();
  if (!cleanId || !TMDB_API_KEY) return null;

  const cached = bundleCache.get(cleanId);
  if (cached && Date.now() - cached.ts < 15 * 60 * 1000) {
    return {
      current: {
        ...cached.bundle.current,
        bufferedTargetSec: computeBufferedTargetSec(
          cached.bundle.current.runtimeSec,
          bufferMinutes
        ),
      },
      queue: cached.bundle.queue,
    };
  }

  const detailUrl = `${TMDB_BASE_URL}movie/${encodeURIComponent(
    cleanId
  )}?api_key=${TMDB_API_KEY}&language=en-US&append_to_response=credits,keywords,recommendations,similar`;
  const detail = await fetchJsonFast<any>(detailUrl, 7500);
  if (!detail || !detail.id) return null;

  const runtimeMin = Number(detail.runtime) || 95;
  const runtimeSec = Math.max(20, runtimeMin) * 60;
  const rating = Number(detail.vote_average) || 6.5;
  const genreIds: number[] = Array.isArray(detail.genres)
    ? detail.genres.map((g: any) => Number(g.id)).filter(Number.isFinite)
    : [];
  const genreNames: string[] = Array.isArray(detail.genres)
    ? detail.genres.map((g: any) => String(g.name || "")).filter(Boolean)
    : [];
  const rawKeywords: any[] = Array.isArray(detail.keywords?.keywords)
    ? detail.keywords.keywords
    : [];
  const keywordIds = rawKeywords.map((k) => Number(k.id)).filter(Number.isFinite);
  const keywordNames = rawKeywords
    .map((k) => String(k.name || "").toLowerCase())
    .filter(Boolean);
  const rawCast: any[] = Array.isArray(detail.credits?.cast)
    ? detail.credits.cast.slice(0, 10)
    : [];
  const topActorIds = rawCast.map((c) => Number(c.id)).filter(Number.isFinite);
  const topActorNames = rawCast.map((c) => String(c.name || "")).filter(Boolean);
  const actorIdToName = new Map<number, string>();
  for (const c of rawCast) {
    if (c?.id && c?.name) actorIdToName.set(Number(c.id), String(c.name));
  }

  const current: CurrentMovieProfile = {
    id: cleanId,
    title: String(detail.title || detail.original_title || "Movie"),
    runtimeSec,
    bufferedTargetSec: computeBufferedTargetSec(runtimeSec, bufferMinutes),
    rating,
    year: String(detail.release_date || "").slice(0, 4),
    overview: String(detail.overview || ""),
    posterUrl: detail.poster_path
      ? `https://image.tmdb.org/t/p/w500${detail.poster_path}`
      : "",
    backdropUrl: detail.backdrop_path
      ? `https://image.tmdb.org/t/p/w1280${detail.backdrop_path}`
      : undefined,
    genreIds,
    genreNames,
    keywordIds,
    keywordNames,
    topActorIds,
    topActorNames,
  };

  const userAge = getSavedUserAge();
  const discoverQs = new URLSearchParams({
    api_key: TMDB_API_KEY,
    language: "en-US",
    include_adult: "false",
    sort_by: "popularity.desc",
    "vote_average.gte": String(Math.max(5.5, Number((rating - 1.4).toFixed(1)))),
    "vote_count.gte": "80",
    page: "1",
  });
  if (genreIds.length > 0) {
    discoverQs.set("with_genres", genreIds.slice(0, 2).join(","));
  }
  if (userAge < 13) {
    discoverQs.set("certification_country", "US");
    discoverQs.set("certification.lte", "PG");
  }

  const discoverData = await fetchJsonFast<any>(
    `${TMDB_BASE_URL}discover/movie?${discoverQs.toString()}`,
    6000
  );

  const watchedSet = new Set<string>([cleanId, ...getEndlessSessionIds()]);
  for (const h of getRawWatchHistory()) {
    const cid = String((h as any).mediaId ?? h.id ?? "").replace(/^(movie|tv)-/i, "");
    if (cid) watchedSet.add(cid);
  }

  interface RawCandidate {
    row: any;
    fromRec: boolean;
    fromSim: boolean;
    fromDisc: boolean;
  }

  const sessionOnlySet = new Set<string>([cleanId, ...getEndlessSessionIds()]);
  const candMap = new Map<string, RawCandidate>();
  const ingest = (
    list: any[],
    flag: "fromRec" | "fromSim" | "fromDisc",
    excludeSet: Set<string> = watchedSet
  ) => {
    if (!Array.isArray(list)) return;
    for (const row of list) {
      if (!row?.id || !row?.title || !row?.poster_path) continue;
      const cid = String(row.id);
      if (excludeSet.has(cid)) continue;
      if (
        isTitleDisliked(cid) ||
        isTitleDisliked(`movie-${cid}`) ||
        isTitleBroken(cid) ||
        isTitleBroken(`movie-${cid}`)
      ) {
        continue;
      }
      if (row.release_date) {
        const ts = new Date(row.release_date).getTime();
        if (!Number.isNaN(ts) && ts > Date.now() + 7 * 24 * 60 * 60 * 1000) {
          continue;
        }
      }
      const cGenreNames = Array.isArray(row.genre_ids)
        ? row.genre_ids.map((gid: number) => TMDB_GENRE_MAP[gid] || "").filter(Boolean)
        : [];
      if (!isAllowedForAge(undefined, cGenreNames.join(", "), userAge)) continue;

      const existing = candMap.get(cid);
      if (existing) {
        existing[flag] = true;
      } else {
        candMap.set(cid, {
          row,
          fromRec: flag === "fromRec",
          fromSim: flag === "fromSim",
          fromDisc: flag === "fromDisc",
        });
      }
    }
  };

  ingest(detail.recommendations?.results || [], "fromRec", watchedSet);
  ingest(detail.similar?.results || [], "fromSim", watchedSet);
  ingest(discoverData?.results || [], "fromDisc", watchedSet);

  // Tier-2 Deep Fallback: if user has already watched most top recommendations,
  // fetch page 2 of genre discover & relax old watch-history (still never repeating current session!)
  if (candMap.size < 3) {
    discoverQs.set("page", "2");
    discoverQs.delete("vote_average.gte");
    const discoverPage2 = await fetchJsonFast<any>(
      `${TMDB_BASE_URL}discover/movie?${discoverQs.toString()}`,
      5000
    );
    ingest(discoverPage2?.results || [], "fromDisc", watchedSet);
  }
  if (candMap.size === 0) {
    ingest(detail.recommendations?.results || [], "fromRec", sessionOnlySet);
    ingest(detail.similar?.results || [], "fromSim", sessionOnlySet);
    ingest(discoverData?.results || [], "fromDisc", sessionOnlySet);
  }

  const srcGenreSet = new Set(genreIds);
  const srcPlotTokens = tokenizePlot(
    `${current.overview} ${current.keywordNames.join(" ")}`
  );

  const prelimScored = Array.from(candMap.values()).map((c) => {
    const r = c.row;
    const cGenreIds: number[] = Array.isArray(r.genre_ids)
      ? r.genre_ids.map(Number).filter(Number.isFinite)
      : [];
    const cGenreNames = cGenreIds
      .map((gid) => TMDB_GENRE_MAP[gid])
      .filter(Boolean);

    let sharedGenres = 0;
    for (const g of cGenreIds) {
      if (srcGenreSet.has(g)) sharedGenres++;
    }
    const unionGenres = Math.max(1, srcGenreSet.size + cGenreIds.length - sharedGenres);
    const jaccardGenre = sharedGenres / unionGenres;
    const primaryGenreHit =
      genreIds.length > 0 && cGenreIds.includes(genreIds[0]) ? 1 : 0;
    const genreScore = Math.min(36, jaccardGenre * 26 + primaryGenreHit * 10);

    const cRating = Number(r.vote_average) || 6.0;
    const cVotes = Number(r.vote_count) || 0;
    const ratingDiff = Math.abs(cRating - rating);
    const proximityPts = Math.max(0, 16 - ratingDiff * 5.2);
    const qualityPts =
      (cRating >= rating - 0.3 ? 4 : 0) + (cVotes >= 120 ? 4 : cVotes >= 40 ? 2 : 0);
    const ratingScore = Math.min(24, proximityPts + qualityPts);

    const candTokens = tokenizePlot(r.overview || "");
    let sharedPlotWords = 0;
    for (const w of candTokens) {
      if (srcPlotTokens.has(w)) sharedPlotWords++;
    }
    const plotLexPts = Math.min(14, sharedPlotWords * 3.2);
    const tmdbAffinityPts =
      (c.fromRec ? 9 : 0) + (c.fromSim ? 6 : 0) + (c.fromDisc ? 2 : 0);
    const plotScore = Math.min(28, plotLexPts + tmdbAffinityPts);

    const baseScore = genreScore + ratingScore + plotScore;
    return {
      cand: c,
      cGenreNames,
      cRating,
      sharedGenres,
      sharedPlotWords,
      baseScore,
    };
  });

  prelimScored.sort((a, b) => b.baseScore - a.baseScore);

  const topSlice = prelimScored.slice(0, 8);
  const srcKeywordSet = new Set(keywordIds);
  const srcActorSet = new Set(topActorIds);

  const enriched: SimilarMoviePick[] = await Promise.all(
    topSlice.map(async (entry) => {
      const cid = String(entry.cand.row.id);
      let castBonus = 0;
      let keywordBonus = 0;
      const sharedActors: string[] = [];

      if (srcActorSet.size > 0 || srcKeywordSet.size > 0) {
        const extra = await fetchJsonFast<any>(
          `${TMDB_BASE_URL}movie/${encodeURIComponent(
            cid
          )}?api_key=${TMDB_API_KEY}&append_to_response=credits,keywords`,
          3800
        );
        if (extra) {
          const cCast: any[] = Array.isArray(extra.credits?.cast)
            ? extra.credits.cast.slice(0, 12)
            : [];
          for (const actor of cCast) {
            const aid = Number(actor?.id);
            if (srcActorSet.has(aid)) {
              const nm = actorIdToName.get(aid) || String(actor.name || "");
              if (nm && !sharedActors.includes(nm)) sharedActors.push(nm);
            }
          }
          if (sharedActors.length > 0) {
            castBonus = Math.min(12, 7 + (sharedActors.length - 1) * 3);
          }

          const cKeys: any[] = Array.isArray(extra.keywords?.keywords)
            ? extra.keywords.keywords
            : [];
          let sharedKw = 0;
          for (const kw of cKeys) {
            if (srcKeywordSet.has(Number(kw?.id))) sharedKw++;
          }
          if (sharedKw > 0) {
            keywordBonus = Math.min(8, sharedKw * 2.5);
          }
        }
      }

      const rawTotal = Math.round(
        Math.min(99, Math.max(58, entry.baseScore + castBonus + keywordBonus + 6))
      );

      const reasons: string[] = [];
      if (entry.sharedGenres > 0 && entry.cGenreNames.length > 0) {
        reasons.push(entry.cGenreNames.slice(0, 2).join(" • "));
      }
      if (Math.abs(entry.cRating - rating) <= 0.9) {
        reasons.push(`Similar Rating (${entry.cRating.toFixed(1)})`);
      } else if (entry.cRating >= 7.2) {
        reasons.push(`Top Rated (${entry.cRating.toFixed(1)})`);
      }
      if (entry.sharedPlotWords >= 2 || keywordBonus > 0 || entry.cand.fromRec) {
        reasons.push("Plot & Vibe Match");
      }
      if (sharedActors.length > 0) {
        reasons.push(`Cast: ${sharedActors.slice(0, 2).join(", ")}`);
      }

      return {
        id: cid,
        title: String(entry.cand.row.title),
        year: String(entry.cand.row.release_date || "").slice(0, 4),
        rating: entry.cRating,
        ratingLabel: entry.cRating.toFixed(1),
        overview: String(entry.cand.row.overview || ""),
        posterUrl: `https://image.tmdb.org/t/p/w500${entry.cand.row.poster_path}`,
        backdropUrl: entry.cand.row.backdrop_path
          ? `https://image.tmdb.org/t/p/w1280${entry.cand.row.backdrop_path}`
          : undefined,
        genreNames: entry.cGenreNames,
        matchScore: rawTotal,
        matchReasons: reasons.slice(0, 4),
        sharedActors,
      };
    })
  );

  enriched.sort((a, b) => b.matchScore - a.matchScore);
  const bundle: EndlessMovieBundle = {
    current,
    queue: enriched.slice(0, 6),
  };
  bundleCache.set(cleanId, { ts: Date.now(), bundle });
  return bundle;
}

// ----------------------------------------------------------------------------
// TV SHOW EXACT NEXT-EPISODE & SAME-PROVIDER BINGE ENGINE
// ----------------------------------------------------------------------------

/**
 * Extracts active (season, episode) numbers from any major TV embed iframe URL
 * (VidSrc, VidLink, Videasy, SuperEmbed, Embed.su, 2Embed, AutoEmbed, MoviesAPI).
 */
export function parseTvEpisodeFromIframeUrl(
  rawUrl: string
): { season: number; episode: number } | null {
  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return null;
  try {
    const u = new URL(rawUrl);

    // 1. Query param forms: ?season=1&episode=2, ?s=1&e=2, ?s=1&ep=2
    const qSeason =
      u.searchParams.get("season") ||
      u.searchParams.get("s") ||
      u.searchParams.get("sea");
    const qEpisode =
      u.searchParams.get("episode") ||
      u.searchParams.get("e") ||
      u.searchParams.get("ep");
    if (qSeason && qEpisode) {
      const s = parseInt(qSeason, 10);
      const e = parseInt(qEpisode, 10);
      if (Number.isFinite(s) && s >= 1 && Number.isFinite(e) && e >= 1) {
        return { season: s, episode: e };
      }
    }

    // 2. Path forms:
    //    /tv/{id}/{season}/{episode}
    //    /embed/tv/{id}/{season}-{episode}
    //    /tv/tmdb/{id}-{season}-{episode}
    //    /embedtv/{id}&s=1&e=2
    const path = u.pathname;
    const ampMatch = rawUrl.match(/[&?](?:season|s)=(\d+)[&](?:episode|ep|e)=(\d+)/i);
    if (ampMatch) {
      return { season: parseInt(ampMatch[1], 10), episode: parseInt(ampMatch[2], 10) };
    }

    const slashMatch = path.match(/\/(?:tv|series|show)\/(?:tmdb\/|imdb\/)?[^/]+\/(\d+)\/(\d+)(?:\/|$)/i);
    if (slashMatch) {
      return { season: parseInt(slashMatch[1], 10), episode: parseInt(slashMatch[2], 10) };
    }

    const dashTwoMatch = path.match(/\/(?:tv|series|show)\/(?:tmdb\/|imdb\/)?[^/]+\/(\d+)-(\d+)(?:\/|$)/i);
    if (dashTwoMatch) {
      return { season: parseInt(dashTwoMatch[1], 10), episode: parseInt(dashTwoMatch[2], 10) };
    }

    const dashThreeMatch = path.match(/\/(?:tv|series|show)\/(?:tmdb\/|imdb\/)?(?:tt)?\d+-(\d+)-(\d+)(?:\/|$)/i);
    if (dashThreeMatch) {
      return { season: parseInt(dashThreeMatch[1], 10), episode: parseInt(dashThreeMatch[2], 10) };
    }

    const seMatch = path.match(/\/s(\d+)e(\d+)(?:\/|$)/i);
    if (seMatch) {
      return { season: parseInt(seMatch[1], 10), episode: parseInt(seMatch[2], 10) };
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Rewrites the active streaming provider's iframe URL cleanly from
 * `(currentSeason, currentEpisode)` to `(nextSeason, nextEpisode)` on the
 * EXACT SAME provider host, preserving all query parameters & strict unmuted autoplay!
 */
export function buildNextEpisodeIframeUrl(
  rawUrl: string,
  currentSeason: number,
  currentEpisode: number,
  nextSeason: number,
  nextEpisode: number
): string | null {
  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return null;
  try {
    const u = new URL(rawUrl);
    let updated = false;

    // 1. Query param rewrite (?season=&episode= or ?s=&e= or ?s=&ep=)
    if (u.searchParams.has("season") && u.searchParams.has("episode")) {
      u.searchParams.set("season", String(nextSeason));
      u.searchParams.set("episode", String(nextEpisode));
      updated = true;
    } else if (u.searchParams.has("s") && u.searchParams.has("e")) {
      u.searchParams.set("s", String(nextSeason));
      u.searchParams.set("e", String(nextEpisode));
      updated = true;
    } else if (u.searchParams.has("s") && u.searchParams.has("ep")) {
      u.searchParams.set("s", String(nextSeason));
      u.searchParams.set("ep", String(nextEpisode));
      updated = true;
    }

    // 2. Path-based rewrites (preserving exact provider host & structure)
    if (!updated) {
      const p = u.pathname;
      const slashRx = new RegExp(
        `(\\/(?:tv|series|show)\\/(?:tmdb\\/|imdb\\/)?[^/]+\\/)${currentSeason}\\/${currentEpisode}(\\/|$)`,
        "i"
      );
      const dashTwoRx = new RegExp(
        `(\\/(?:tv|series|show)\\/(?:tmdb\\/|imdb\\/)?[^/]+\\/)${currentSeason}-${currentEpisode}(\\/|$)`,
        "i"
      );
      const dashThreeRx = new RegExp(
        `(\\/(?:tv|series|show)\\/(?:tmdb\\/|imdb\\/)?(?:tt)?\\d+-)${currentSeason}-${currentEpisode}(\\/|$)`,
        "i"
      );
      const seRx = new RegExp(`(\\/)s${currentSeason}e${currentEpisode}(\\/|$)`, "i");
      const embedTvAmpRx = new RegExp(
        `(\\/embedtv\\/[^&]+&s=)${currentSeason}(&e=)${currentEpisode}(&|$)`,
        "i"
      );

      if (slashRx.test(p)) {
        u.pathname = p.replace(slashRx, `$1${nextSeason}/${nextEpisode}$2`);
        updated = true;
      } else if (dashTwoRx.test(p)) {
        u.pathname = p.replace(dashTwoRx, `$1${nextSeason}-${nextEpisode}$2`);
        updated = true;
      } else if (dashThreeRx.test(p)) {
        u.pathname = p.replace(dashThreeRx, `$1${nextSeason}-${nextEpisode}$2`);
        updated = true;
      } else if (seRx.test(p)) {
        u.pathname = p.replace(seRx, `$1s${nextSeason}e${nextEpisode}$2`);
        updated = true;
      } else if (embedTvAmpRx.test(p)) {
        u.pathname = p.replace(embedTvAmpRx, `$1${nextSeason}$2${nextEpisode}$3`);
        updated = true;
      }
    }

    if (!updated) return null;

    // Enforce strict unmuted autoplay on the next episode URL!
    u.searchParams.set("autoplay", "1");
    u.searchParams.set("autoPlay", "true");
    u.searchParams.set("muted", "0");
    u.searchParams.set("mute", "0");
    return u.toString();
  } catch {
    return null;
  }
}

const tvShowCache = new Map<string, { ts: number; data: any }>();
const tvSeasonCache = new Map<string, { ts: number; data: any }>();

/**
 * Fetches exact TMDB TV show & season episode data to resolve:
 *  - Exact runtime of the currently playing episode
 *  - Exact next episode in the same season (S{s} E{e+1})
 *  - Or Season Premiere (S{s+1} E1) when finishing a season
 *  - Or a similar TV series when finishing the series finale
 */
export async function fetchEndlessTvBundle(
  rawShowId: string,
  season: number,
  episode: number
): Promise<EndlessTvBundle | null> {
  const cleanId = String(rawShowId || "").replace(/^(movie|tv)-/i, "").trim();
  if (!cleanId || !TMDB_API_KEY) return null;

  const safeSeason = Math.max(1, Math.floor(season) || 1);
  const safeEpisode = Math.max(1, Math.floor(episode) || 1);

  // 1. Fetch show details (cached 15m)
  let showData = tvShowCache.get(cleanId)?.data;
  if (!showData || Date.now() - (tvShowCache.get(cleanId)?.ts || 0) > 15 * 60 * 1000) {
    showData = await fetchJsonFast<any>(
      `${TMDB_BASE_URL}tv/${encodeURIComponent(
        cleanId
      )}?api_key=${TMDB_API_KEY}&language=en-US&append_to_response=recommendations`,
      7500
    );
    if (!showData || !showData.id) return null;
    tvShowCache.set(cleanId, { ts: Date.now(), data: showData });
  }

  // 2. Fetch current season episodes (cached 15m)
  const seasonKey = `${cleanId}:s${safeSeason}`;
  let seasonData = tvSeasonCache.get(seasonKey)?.data;
  if (!seasonData || Date.now() - (tvSeasonCache.get(seasonKey)?.ts || 0) > 15 * 60 * 1000) {
    seasonData = await fetchJsonFast<any>(
      `${TMDB_BASE_URL}tv/${encodeURIComponent(cleanId)}/season/${safeSeason}?api_key=${TMDB_API_KEY}&language=en-US`,
      7000
    );
    if (seasonData) {
      tvSeasonCache.set(seasonKey, { ts: Date.now(), data: seasonData });
    }
  }

  const showTitle = String(showData.name || showData.original_name || "TV Show");
  const posterUrl = showData.poster_path
    ? `https://image.tmdb.org/t/p/w500${showData.poster_path}`
    : "";
  const defaultEpMin =
    (Array.isArray(showData.episode_run_time) && Number(showData.episode_run_time[0])) || 45;
  const totalSeasons = Math.max(
    safeSeason,
    Number(showData.number_of_seasons) ||
      (Array.isArray(showData.seasons)
        ? showData.seasons.filter((s: any) => Number(s.season_number) >= 1).length
        : 1)
  );

  const episodes: any[] = Array.isArray(seasonData?.episodes) ? seasonData.episodes : [];
  const currentEpObj =
    episodes.find((ep) => Number(ep.episode_number) === safeEpisode) || null;
  const currentRuntimeMin = Number(currentEpObj?.runtime) || defaultEpMin;
  const currentRuntimeSec = Math.max(10, currentRuntimeMin) * 60;
  const currentEpisodeName = String(
    currentEpObj?.name || `Episode ${safeEpisode}`
  );

  // Filter to aired episodes only (<= 24h from now) so we don't advance into unaired placeholders
  const nowLimit = Date.now() + 24 * 60 * 60 * 1000;
  const airedEpisodes = episodes.filter((ep) => {
    if (!ep?.air_date) return true;
    const t = new Date(ep.air_date).getTime();
    return Number.isNaN(t) || t <= nowLimit;
  });

  const seasonEpisodeCount = Math.max(safeEpisode, airedEpisodes.length || episodes.length || safeEpisode);
  let nextEpisode: NextTvEpisodeInfo | null = null;

  // Case A: Next episode exists in the SAME season (e.g., S1 E2 -> S1 E3)
  const nextInSeason = airedEpisodes.find(
    (ep) => Number(ep.episode_number) === safeEpisode + 1
  );
  if (nextInSeason) {
    nextEpisode = {
      showId: cleanId,
      showTitle,
      season: safeSeason,
      episode: safeEpisode + 1,
      episodeName: String(nextInSeason.name || `Episode ${safeEpisode + 1}`),
      overview: String(nextInSeason.overview || ""),
      runtimeSec: (Number(nextInSeason.runtime) || defaultEpMin) * 60,
      stillUrl: nextInSeason.still_path
        ? `https://image.tmdb.org/t/p/w500${nextInSeason.still_path}`
        : posterUrl,
      isNextSeason: false,
    };
  } else if (safeSeason < totalSeasons) {
    // Case B: Season finale -> Advance to Season S+1, Episode 1!
    const nextSeasonNum = safeSeason + 1;
    const nextSKey = `${cleanId}:s${nextSeasonNum}`;
    let nextSeasonData = tvSeasonCache.get(nextSKey)?.data;
    if (!nextSeasonData) {
      nextSeasonData = await fetchJsonFast<any>(
        `${TMDB_BASE_URL}tv/${encodeURIComponent(cleanId)}/season/${nextSeasonNum}?api_key=${TMDB_API_KEY}&language=en-US`,
        6500
      );
      if (nextSeasonData) {
        tvSeasonCache.set(nextSKey, { ts: Date.now(), data: nextSeasonData });
      }
    }
    const nextEps: any[] = Array.isArray(nextSeasonData?.episodes)
      ? nextSeasonData.episodes
      : [];
    const ep1 = nextEps.find((ep) => Number(ep.episode_number) === 1) || nextEps[0];
    const ep1Aired =
      !ep1?.air_date ||
      Number.isNaN(new Date(ep1.air_date).getTime()) ||
      new Date(ep1.air_date).getTime() <= nowLimit;

    if (ep1 && ep1Aired) {
      nextEpisode = {
        showId: cleanId,
        showTitle,
        season: nextSeasonNum,
        episode: 1,
        episodeName: String(ep1.name || "Episode 1"),
        overview: String(ep1.overview || ""),
        runtimeSec: (Number(ep1.runtime) || defaultEpMin) * 60,
        stillUrl: ep1.still_path
          ? `https://image.tmdb.org/t/p/w500${ep1.still_path}`
          : posterUrl,
        isNextSeason: true,
      };
    }
  }

  // Case C: Series finale fallback -> best similar TV show
  let fallbackSimilarShow: SimilarMoviePick | null = null;
  if (!nextEpisode && Array.isArray(showData.recommendations?.results)) {
    const rec = showData.recommendations.results.find(
      (r: any) => r?.id && r?.name && r?.poster_path && String(r.id) !== cleanId
    );
    if (rec) {
      const cRating = Number(rec.vote_average) || 7.0;
      fallbackSimilarShow = {
        id: String(rec.id),
        title: String(rec.name),
        year: String(rec.first_air_date || "").slice(0, 4),
        rating: cRating,
        ratingLabel: cRating.toFixed(1),
        overview: String(rec.overview || ""),
        posterUrl: `https://image.tmdb.org/t/p/w500${rec.poster_path}`,
        backdropUrl: rec.backdrop_path
          ? `https://image.tmdb.org/t/p/w1280${rec.backdrop_path}`
          : undefined,
        genreNames: Array.isArray(rec.genre_ids)
          ? rec.genre_ids.map((g: number) => TMDB_GENRE_MAP[g]).filter(Boolean)
          : [],
        matchScore: 90,
        matchReasons: ["Similar Series", `⭐ ${cRating.toFixed(1)}`],
        sharedActors: [],
      };
    }
  }

  return {
    showId: cleanId,
    showTitle,
    posterUrl,
    currentSeason: safeSeason,
    currentEpisode: safeEpisode,
    currentEpisodeName,
    currentRuntimeSec,
    totalSeasons,
    seasonEpisodeCount,
    nextEpisode,
    fallbackSimilarShow,
  };
}

// ----------------------------------------------------------------------------
// CROSS-ORIGIN IFRAME SIGNAL PARSER (PLAY / PAUSE / TIMEUPDATE / ENDED)
// ----------------------------------------------------------------------------

export function parseIframePlaybackMessage(rawData: unknown): ParsedIframeSignal | null {
  let data: any = rawData;
  if (typeof rawData === "string") {
    const trimmed = rawData.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        data = JSON.parse(trimmed);
      } catch {
        // inspect raw string below
      }
    } else {
      const low = trimmed.toLowerCase();
      if (low === "ended" || low === "video_ended" || low === "complete" || low === "finished") {
        return { type: "ended", rawSource: trimmed };
      }
      if (low === "pause" || low === "paused" || low === "video_pause") {
        return { type: "pause", rawSource: trimmed };
      }
      if (low === "play" || low === "playing" || low === "video_play" || low === "resume") {
        return { type: "play", rawSource: trimmed };
      }
      return null;
    }
  }

  if (!data || typeof data !== "object") return null;

  const payload =
    data.data && typeof data.data === "object"
      ? data.data
      : data.detail && typeof data.detail === "object"
        ? data.detail
        : data;

  const evRaw = String(
    payload.event ||
      payload.eventName ||
      payload.state ||
      payload.status ||
      payload.action ||
      data.event ||
      data.type ||
      ""
  )
    .toLowerCase()
    .trim();

  const curNum = Number(
    payload.currentTime ??
      payload.current_time ??
      payload.position ??
      payload.progress?.watched ??
      payload.time
  );
  const durNum = Number(
    payload.duration ??
      payload.totalDuration ??
      payload.progress?.duration ??
      payload.length
  );

  const currentTimeSec = Number.isFinite(curNum) && curNum >= 0 ? curNum : undefined;
  const durationSec = Number.isFinite(durNum) && durNum > 180 ? durNum : undefined;

  if (
    payload.ended === true ||
    data.ended === true ||
    evRaw === "ended" ||
    evRaw === "complete" ||
    evRaw === "completed" ||
    evRaw === "finish" ||
    evRaw === "finished" ||
    evRaw === "playback_ended" ||
    evRaw === "media_ended" ||
    evRaw === "stopped"
  ) {
    return { type: "ended", currentTimeSec, durationSec, rawSource: evRaw || "ended" };
  }

  if (
    payload.paused === true ||
    evRaw === "pause" ||
    evRaw === "paused" ||
    evRaw === "playback_paused" ||
    evRaw === "onpause"
  ) {
    return { type: "pause", currentTimeSec, durationSec, rawSource: evRaw || "pause" };
  }

  if (
    evRaw === "play" ||
    evRaw === "playing" ||
    evRaw === "resume" ||
    evRaw === "resumed" ||
    evRaw === "playback_started" ||
    evRaw === "onplay"
  ) {
    return { type: "play", currentTimeSec, durationSec, rawSource: evRaw };
  }

  if (
    currentTimeSec !== undefined &&
    (evRaw === "timeupdate" ||
      evRaw === "time" ||
      evRaw === "progress" ||
      evRaw === "media_data" ||
      evRaw === "player_event" ||
      durationSec !== undefined)
  ) {
    return { type: "timeupdate", currentTimeSec, durationSec, rawSource: evRaw || "timeupdate" };
  }

  return null;
}

// ----------------------------------------------------------------------------
// STRICT UNMUTED AUTOPLAY ENFORCER (IFRAME URL + ALLOW ATTR + POSTMESSAGE + VIDEO)
// ----------------------------------------------------------------------------

const NON_MOVIE_IFRAME_HOSTS = [
  "youtube.com",
  "youtube-nocookie.com",
  "youtu.be",
  "vimeo.com",
  "googletagmanager.com",
  "doubleclick.net",
  "googlesyndication.com",
  "recaptcha.net",
  "hcaptcha.com",
  "cloudflare.com",
];

export function isLikelyMoviePlayerIframe(iframe: HTMLIFrameElement): boolean {
  const src = (iframe.getAttribute("src") || "").trim();
  if (!src || !/^https?:\/\//i.test(src)) return false;
  try {
    const host = new URL(src).hostname.toLowerCase();
    if (NON_MOVIE_IFRAME_HOSTS.some((bad) => host.includes(bad))) return false;
  } catch {
    return false;
  }
  const rect = iframe.getBoundingClientRect();
  if (rect.width > 0 && rect.width < 220 && rect.height > 0 && rect.height < 120) {
    return false;
  }
  return true;
}

export function applyStrictAutoplayToUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    u.searchParams.set("autoplay", "1");
    u.searchParams.set("autoPlay", "true");
    u.searchParams.set("muted", "0");
    u.searchParams.set("mute", "0");
    return u.toString();
  } catch {
    return rawUrl;
  }
}

export function sendUnmutedPlaySignalsToIframe(iframe: HTMLIFrameElement): void {
  const win = iframe.contentWindow;
  if (!win) return;
  const commands: unknown[] = [
    { type: "unmute" },
    { event: "unmute" },
    { method: "setMuted", value: false },
    { method: "setVolume", value: 1 },
    { type: "play" },
    { event: "play" },
    { method: "play" },
  ];
  for (const cmd of commands) {
    try {
      win.postMessage(cmd, "*");
    } catch {
      // ignore cross-origin restrictions
    }
  }
}

export function enforceStrictAutoplayOnIframe(iframe: HTMLIFrameElement): boolean {
  if (!isLikelyMoviePlayerIframe(iframe)) return false;

  const desiredAllow =
    "autoplay *; fullscreen *; encrypted-media *; picture-in-picture *; accelerometer; gyroscope";
  if ((iframe.getAttribute("allow") || "").indexOf("autoplay") === -1) {
    iframe.setAttribute("allow", desiredAllow);
  }
  if (!iframe.hasAttribute("allowfullscreen")) {
    iframe.setAttribute("allowfullscreen", "true");
  }

  const currentSrc = iframe.getAttribute("src") || "";
  if (iframe.dataset.rabtvAutoplaySrc !== currentSrc) {
    const nextSrc = applyStrictAutoplayToUrl(currentSrc);
    iframe.dataset.rabtvAutoplaySrc = nextSrc;
    if (nextSrc !== currentSrc) {
      iframe.setAttribute("src", nextSrc);
    }
    const onLoad = () => {
      sendUnmutedPlaySignalsToIframe(iframe);
      window.setTimeout(() => sendUnmutedPlaySignalsToIframe(iframe), 1400);
    };
    iframe.addEventListener("load", onLoad, { once: true });
    window.setTimeout(() => sendUnmutedPlaySignalsToIframe(iframe), 1200);
    return true;
  }
  return false;
}

/**
 * Enforces unmuted autoplay ONLY on verified full-length feature <video> elements
 * (NEVER touches looping, hidden, wallpaper, or loading/intro videos!).
 */
export function enforceStrictAutoplayOnVideo(video: HTMLVideoElement): void {
  if (!isActualFeatureVideo(video, false)) return;
  try {
    video.autoplay = true;
    video.defaultMuted = false;
    video.muted = false;
    if (video.volume === 0) video.volume = 1;
    if (video.paused && video.readyState >= 2) {
      void video.play().catch(() => {});
    }
  } catch {
    // ignore
  }
}