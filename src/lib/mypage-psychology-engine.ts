// src/lib/mypage-psychology-engine.ts
/**
 * ============================================================================
 * RABBiT TV — MY PAGE PSYCHOGRAPHIC TASTE & MIND-READING FEATURED ENGINE
 * ============================================================================
 * Deep, multi-dimensional recommendation engine built exclusively for My Page:
 *
 * 1. Ingests EVERY media-tracking signal in the app:
 *    - Completed Watch History (with recency decay + binge/rewatch bonus)
 *    - In-Progress Watch History (active current mood)
 *    - Favorites (`rabtv_favorites` — strongest positive signal)
 *    - Watch Later (`rabtv_my_list` — active intent signal)
 *    - Custom Watchlist Shelves (`getCustomShelves()`)
 *    - Disliked / Hidden Titles (`getDislikedTitles()` — NEGATIVE anti-taste vector!)
 *    - Onboarding Taste Profile (`rabtv_onboarding_taste_v1`)
 *
 * 2. Extracts the user's deep Psychographic DNA via TMDB metadata:
 *    - Actors & Lead Cast affinity (weighted by billing order)
 *    - Directors, Showrunners & Creators
 *    - Production Companies / Studios (A24, Marvel, HBO, Blumhouse, etc.)
 *    - Thematic & Psychological Keywords (revenge, dystopia, heist, time loop, etc.)
 *    - Production Budget / Scale Mentality (Indie <$18M, Mid $18M-$75M, Blockbuster >$75M)
 *    - Release Era & Nostalgia Curve (weighted mean year & spread)
 *    - Rating & Acclaim Sweet Spot (prestige vs crowd-pleaser calibration)
 *    - Runtime / Pacing Mentality (snappy <100m, standard, epic >130m)
 *    - Positive Genre Affinity MINUS Negative Disliked Genre Repulsion
 *
 * 3. Strict Rules:
 *    - ZERO Sports (0 live relays, 0 sports on demand, 0 sports broadcasts)
 *    - Strictly Movies & TV Shows ONLY
 *    - Dynamic Movie vs TV Ratio dictated directly by what the user actually watches
 *      (e.g. 100% Movies -> 100% Movies; 75% Movies / 25% TV -> 75/25 proportional mix!)
 *    - Strictly excludes ALL watched, in-progress, disliked, and broken titles
 *    - NEVER empty: deep multi-vector reserve pool + instant auto-repopulation
 *      whenever the user watches, starts, saves, or dislikes a title!
 */

import type { MediaItem } from "@/lib/tmdb-scraper";
import {
  getSavedUserAge,
  isAllowedForAge,
  getHardwareLimits,
  getKidsModeLocked,
} from "@/lib/settings";
import {
  getRawWatchHistory,
  getDislikedTitles,
  isTitleDisliked,
} from "@/lib/watch-history";
import { isTitleBroken } from "@/lib/broken-links";
import { getCustomShelves } from "@/lib/custom-shelves";

const TMDB_API_KEY = (import.meta.env.VITE_TMDB_API_KEY as string) || "";
const TMDB_BASE_URL = "https://api.themoviedb.org/3";

const FAVORITES_KEY = "rabtv_favorites";
const MY_LIST_KEY = "rabtv_my_list";
const ONBOARDING_TASTE_KEY = "rabtv_onboarding_taste_v1";
const PSYCH_CACHE_KEY = "rabtv_cache_mypage_psych_v1";
const PSYCH_CACHE_TTL_MS = 20 * 60 * 1000; // 20 min cache (auto-invalidated immediately on any watch/fav/dislike change!)

export interface PsychFeaturedItem extends MediaItem {
  mediaType: "movie" | "tv";
  backdrop?: string;
  matchReason: string;
  matchPct: number;
  psychTags: string[];
  rawScore: number;
}

export interface PsychTasteProfile {
  movieRatio: number; // 0..1
  tvRatio: number; // 0..1
  moviePct: number; // 0..100
  tvPct: number; // 0..100
  topGenres: string[];
  topActors: string[];
  topDirectors: string[];
  topStudios: string[];
  topThemes: string[];
  eraLabel: string;
  budgetStyleLabel: string;
  pacingLabel: string;
  ratingSweetSpot: number;
  signalCount: number;
  dislikedCount: number;
  isPersonalized: boolean;
}

export interface MyPagePsychologyResult {
  featured: PsychFeaturedItem[];
  suggested: PsychFeaturedItem[];
  reservePool: PsychFeaturedItem[];
  profile: PsychTasteProfile;
  fingerprint: string;
  fetchedAt: number;
}

interface SeedSignal {
  cleanId: string;
  mediaType: "movie" | "tv";
  title: string;
  weight: number;
  genreIds: number[];
  rating?: number;
  isNegative?: boolean;
}

interface ScoredCandidate {
  item: PsychFeaturedItem;
  score: number;
  reasons: string[];
  tags: Set<string>;
  seedHits: number;
  seedTitle?: string;
  genreIds: number[];
  voteAvg: number;
  voteCount: number;
  popularity: number;
  yearNum: number;
}

const MOVIE_GENRE_NAMES: Record<number, string> = {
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
};

const TV_GENRE_NAMES: Record<number, string> = {
  10759: "Action & Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  10762: "Kids",
  9648: "Mystery",
  10763: "News",
  10764: "Reality",
  10765: "Sci-Fi & Fantasy",
  10766: "Soap",
  10767: "Talk",
  10768: "War & Politics",
  37: "Western",
};

const ONBOARDING_GENRE_TO_MOVIE_IDS: Record<string, number[]> = {
  action: [28, 12],
  comedy: [35],
  horror: [27],
  "sci-fi": [878],
  scifi: [878],
  thriller: [53, 9648],
  drama: [18],
  animation: [16],
  crime: [80],
  fantasy: [14],
  romance: [10749],
  family: [10751],
  documentary: [99],
  mystery: [9648],
};

const ONBOARDING_GENRE_TO_TV_IDS: Record<string, number[]> = {
  action: [10759],
  comedy: [35],
  horror: [9648, 10765],
  "sci-fi": [10765],
  scifi: [10765],
  thriller: [9648, 80],
  drama: [18],
  animation: [16],
  crime: [80],
  fantasy: [10765],
  romance: [18, 35],
  family: [10751],
  documentary: [99],
  mystery: [9648],
};

// Strictly block sports broadcasts / sports relays / sports events from My Page Featured
const SPORTS_BLOCK_RE =
  /\b(ufc|wwe|aew|nfl|nba|nhl|mlb|mls|ncaa|fifa|premier league|champions league|formula 1|f1 grand prix|nascar|boxing match|fight night|pay-per-view|sportscenter|espn|matchday|highlights relay)\b/i;

function cleanMediaId(raw: string | number | undefined): string {
  return String(raw ?? "")
    .replace(/^(movie|tv)-/i, "")
    .replace(/-s\d+-e\d+$/i, "")
    .trim();
}

function inferMediaType(item: any): "movie" | "tv" {
  const mt = String(item?.mediaType ?? item?.media_type ?? "").toLowerCase();
  if (mt === "tv" || mt === "series") return "tv";
  if (mt === "movie") return "movie";
  if (String(item?.id ?? "").toLowerCase().startsWith("tv-")) return "tv";
  if (item?.first_air_date && !item?.release_date) return "tv";
  return "movie";
}

function readJsonArraySafe(key: string): any[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function isSportsNoise(row: any): boolean {
  const title = String(row?.title || row?.name || "");
  const overview = String(row?.overview || "");
  if (SPORTS_BLOCK_RE.test(title)) return true;
  if (SPORTS_BLOCK_RE.test(overview) && Array.isArray(row?.genre_ids) && row.genre_ids.includes(99)) {
    return true;
  }
  return false;
}

export function buildLiveExclusionSet(): Set<string> {
  const excluded = new Set<string>();
  const rawHistory = getRawWatchHistory();
  for (const h of rawHistory) {
    const cid = cleanMediaId(h.mediaId ?? h.id);
    if (cid) excluded.add(cid);
  }
  const disliked = getDislikedTitles();
  for (const d of disliked) {
    const cid = cleanMediaId(d.id);
    if (cid) excluded.add(cid);
  }
  return excluded;
}

export function computeUserPsychFingerprint(): string {
  const rawHistory = getRawWatchHistory();
  const favs = readJsonArraySafe(FAVORITES_KEY);
  const myList = readJsonArraySafe(MY_LIST_KEY);
  const disliked = getDislikedTitles();
  const shelves = getCustomShelves();
  const age = getSavedUserAge();
  const kids = getKidsModeLocked();

  const latestHist = rawHistory[0]
    ? `${cleanMediaId(rawHistory[0].mediaId ?? rawHistory[0].id)}:${rawHistory[0].updatedAt || 0}`
    : "none";
  const shelfSig = shelves.map((s) => `${s.id}:${s.items.length}`).join(",");
  const latestFav = favs[0] ? cleanMediaId(favs[0].mediaId ?? favs[0].id) : "none";
  const latestDis = disliked[0] ? cleanMediaId(disliked[0].id) : "none";

  return [
    `h${rawHistory.length}:${latestHist}`,
    `f${favs.length}:${latestFav}`,
    `m${myList.length}`,
    `d${disliked.length}:${latestDis}`,
    `s${shelves.length}:${shelfSig}`,
    `a${age}:k${kids ? 1 : 0}`,
  ].join("|");
}

function collectAllUserSignals(): {
  positiveSeeds: SeedSignal[];
  negativeSeeds: SeedSignal[];
  excludedIds: Set<string>;
  savedListIds: Set<string>;
  movieWeight: number;
  tvWeight: number;
  movieGenreWeights: Map<number, number>;
  tvGenreWeights: Map<number, number>;
  ratingSamples: number[];
  totalSignals: number;
} {
  const excludedIds = new Set<string>();
  const savedListIds = new Set<string>();
  const posMap = new Map<string, SeedSignal>();
  const negMap = new Map<string, SeedSignal>();
  const movieGenreWeights = new Map<number, number>();
  const tvGenreWeights = new Map<number, number>();
  const ratingSamples: number[] = [];

  let movieWeight = 0;
  let tvWeight = 0;
  let totalSignals = 0;

  const addGenreWeight = (type: "movie" | "tv", gids: number[], delta: number) => {
    const target = type === "tv" ? tvGenreWeights : movieGenreWeights;
    for (const gid of gids) {
      if (typeof gid === "number" && gid > 0) {
        target.set(gid, (target.get(gid) || 0) + delta);
      }
    }
  };

  const upsertPositive = (seed: SeedSignal) => {
    if (!seed.cleanId || !/^\d+$/.test(seed.cleanId)) return;
    if (isTitleDisliked(seed.cleanId) || isTitleDisliked(`${seed.mediaType}-${seed.cleanId}`)) {
      return;
    }
    const key = `${seed.mediaType}-${seed.cleanId}`;
    const existing = posMap.get(key);
    if (existing) {
      existing.weight += seed.weight;
      if (seed.genreIds.length) {
        existing.genreIds = Array.from(new Set([...existing.genreIds, ...seed.genreIds]));
      }
      if (seed.rating && !existing.rating) existing.rating = seed.rating;
    } else {
      posMap.set(key, { ...seed });
    }
    if (seed.mediaType === "tv") tvWeight += seed.weight;
    else movieWeight += seed.weight;
    addGenreWeight(seed.mediaType, seed.genreIds, seed.weight);
    if (seed.rating && seed.rating > 0) ratingSamples.push(seed.rating);
    totalSignals += 1;
  };

  // 1. FAVORITES — Highest positive psychological passion signal
  const favs = readJsonArraySafe(FAVORITES_KEY);
  for (const f of favs) {
    const cid = cleanMediaId(f?.mediaId ?? f?.id);
    if (!cid) continue;
    savedListIds.add(cid);
    const mType = inferMediaType(f);
    const gids = Array.isArray(f?.genreIds) ? f.genreIds : [];
    const r = Number(f?.rating || f?.vote_average || 0);
    upsertPositive({
      cleanId: cid,
      mediaType: mType,
      title: String(f?.title || f?.name || ""),
      weight: 7.5,
      genreIds: gids,
      rating: r > 0 ? r : undefined,
    });
  }

  // 2. CUSTOM WATCHLIST SHELVES — User intentionally curated these collections!
  const shelves = getCustomShelves();
  for (const shelf of shelves) {
    for (const si of shelf.items || []) {
      const cid = cleanMediaId((si as any)?.mediaId ?? si?.id);
      if (!cid) continue;
      savedListIds.add(cid);
      const mType = inferMediaType(si);
      const r = Number((si as any)?.rating || 0);
      upsertPositive({
        cleanId: cid,
        mediaType: mType,
        title: String(si?.title || ""),
        weight: 4.8,
        genreIds: Array.isArray((si as any)?.genreIds) ? (si as any).genreIds : [],
        rating: r > 0 ? r : undefined,
      });
    }
  }

  // 3. WATCH LATER / MY LIST — Active interest & intent
  const myList = readJsonArraySafe(MY_LIST_KEY);
  for (const m of myList) {
    const cid = cleanMediaId(m?.mediaId ?? m?.id);
    if (!cid) continue;
    savedListIds.add(cid);
    const mType = inferMediaType(m);
    const gids = Array.isArray(m?.genreIds) ? m.genreIds : [];
    const r = Number(m?.rating || m?.vote_average || 0);
    upsertPositive({
      cleanId: cid,
      mediaType: mType,
      title: String(m?.title || m?.name || ""),
      weight: 4.0,
      genreIds: gids,
      rating: r > 0 ? r : undefined,
    });
  }

  // 4. WATCH HISTORY — Completed + In-Progress + Binge Commitment + Recency Decay
  const rawHistory = getRawWatchHistory();
  const tvEpisodeCount = new Map<string, number>();
  for (const h of rawHistory) {
    const cid = cleanMediaId(h.mediaId ?? h.id);
    if (!cid) continue;
    excludedIds.add(cid);
    const mType = inferMediaType(h);
    if (mType === "tv") {
      tvEpisodeCount.set(cid, (tvEpisodeCount.get(cid) || 0) + 1);
    }
  }

  const now = Date.now();
  const seenHistoryShows = new Set<string>();
  for (const h of rawHistory) {
    const cid = cleanMediaId(h.mediaId ?? h.id);
    if (!cid) continue;
    const mType = inferMediaType(h);
    const dedupeKey = `${mType}-${cid}`;
    if (seenHistoryShows.has(dedupeKey)) continue;
    seenHistoryShows.add(dedupeKey);

    const isCompleted = Boolean(h.confirmedCompleted) || (h.progressPercent ?? 0) >= 85;
    const ageDays = Math.max(0, (now - (h.updatedAt || now)) / (24 * 60 * 60 * 1000));
    // Smooth recency curve: recent watches weigh 1.45x, older watches settle at 0.75x
    const recencyFactor = Math.max(0.75, 1.45 - Math.min(ageDays, 60) * 0.011);
    const bingeBonus = mType === "tv" && (tvEpisodeCount.get(cid) || 0) >= 3 ? 2.2 : 0;
    const baseWeight = isCompleted ? 5.2 : 3.4;

    upsertPositive({
      cleanId: cid,
      mediaType: mType,
      title: String(h.title || h.name || ""),
      weight: Number((baseWeight * recencyFactor + bingeBonus).toFixed(2)),
      genreIds: Array.isArray(h.genreIds) ? h.genreIds : [],
    });
  }

  // 5. DISLIKED / HIDDEN TITLES — Negative Repulsion Vector!
  const disliked = getDislikedTitles();
  for (const d of disliked) {
    const cid = cleanMediaId(d.id);
    if (!cid) continue;
    excludedIds.add(cid);
    const mType = inferMediaType(d);
    if (/^\d+$/.test(cid)) {
      negMap.set(`${mType}-${cid}`, {
        cleanId: cid,
        mediaType: mType,
        title: String(d.title || d.name || ""),
        weight: -6.0,
        genreIds: [],
        isNegative: true,
      });
    }
  }

  // 6. ONBOARDING TASTE PROFILE
  if (typeof window !== "undefined") {
    try {
      const rawTaste = localStorage.getItem(ONBOARDING_TASTE_KEY);
      if (rawTaste) {
        const parsed = JSON.parse(rawTaste);
        const genres: string[] = Array.isArray(parsed?.genres)
          ? parsed.genres
          : Array.isArray(parsed?.favoriteGenres)
            ? parsed.favoriteGenres
            : [];
        for (const g of genres) {
          const norm = String(g || "").trim().toLowerCase();
          const mIds = ONBOARDING_GENRE_TO_MOVIE_IDS[norm] || [];
          const tIds = ONBOARDING_GENRE_TO_TV_IDS[norm] || [];
          addGenreWeight("movie", mIds, 2.5);
          addGenreWeight("tv", tIds, 2.5);
        }
      }
    } catch {
      // ignore
    }
  }

  const positiveSeeds = Array.from(posMap.values()).sort((a, b) => b.weight - a.weight);
  const negativeSeeds = Array.from(negMap.values());

  return {
    positiveSeeds,
    negativeSeeds,
    excludedIds,
    savedListIds,
    movieWeight,
    tvWeight,
    movieGenreWeights,
    tvGenreWeights,
    ratingSamples,
    totalSignals,
  };
}

async function safeFetchJson(url: string, signal?: AbortSignal): Promise<any | null> {
  try {
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function isRowCleanForMyPage(
  row: any,
  mediaType: "movie" | "tv",
  excludedIds: Set<string>,
  userAge: number,
  kidsLocked: boolean
): boolean {
  if (!row || !row.id || !row.poster_path) return false;
  const title = String(row.title || row.name || "").trim();
  if (!title) return false;

  const cid = String(row.id);
  if (excludedIds.has(cid)) return false;
  if (isTitleDisliked(cid) || isTitleDisliked(`${mediaType}-${cid}`)) return false;
  if (isTitleBroken(cid) || isTitleBroken(`${mediaType}-${cid}`)) return false;
  if (isSportsNoise(row)) return false;

  const effectiveAge = kidsLocked ? Math.min(userAge, 10) : userAge;
  if (row.adult && effectiveAge < 18) return false;
  if (!isAllowedForAge(row.adult ? "R" : undefined, mediaType === "tv" ? "TV SHOW" : "MOVIE", effectiveAge)) {
    return false;
  }

  // Skip unreleased titles far in the future (> 7 days out)
  const relStr = String(row.release_date || row.first_air_date || "");
  if (relStr) {
    const relMs = new Date(relStr).getTime();
    if (!Number.isNaN(relMs) && relMs > Date.now() + 7 * 24 * 60 * 60 * 1000) {
      return false;
    }
  }

  return true;
}

function mapRowToCandidate(
  row: any,
  mediaType: "movie" | "tv"
): ScoredCandidate | null {
  if (!row?.id || !row?.poster_path) return null;
  const cid = String(row.id);
  const title = String(row.title || row.name || "").trim();
  if (!title) return null;

  const genreMap = mediaType === "tv" ? TV_GENRE_NAMES : MOVIE_GENRE_NAMES;
  const gids: number[] = Array.isArray(row.genre_ids)
    ? row.genre_ids.filter((x: any) => typeof x === "number")
    : Array.isArray(row.genres)
      ? row.genres.map((g: any) => Number(g?.id)).filter((x: number) => x > 0)
      : [];

  const primaryGenre =
    (gids[0] && genreMap[gids[0]]) || (mediaType === "tv" ? "TV Series" : "Movie");
  const relDate = String(row.release_date || row.first_air_date || "");
  const yearStr = relDate.slice(0, 4);
  const yearNum = parseInt(yearStr, 10) || 2022;
  const voteAvg = Number(row.vote_average || 0);
  const voteCount = Number(row.vote_count || 0);
  const popularity = Number(row.popularity || 0);

  const item: PsychFeaturedItem = {
    id: `${mediaType}-${cid}`,
    title,
    description: String(row.overview || ""),
    image: `https://image.tmdb.org/t/p/w500${row.poster_path}`,
    backdrop: row.backdrop_path
      ? `https://image.tmdb.org/t/p/w1280${row.backdrop_path}`
      : undefined,
    href: `/details?id=${cid}&type=${mediaType}`,
    genre: primaryGenre,
    year: yearStr || undefined,
    rating: voteAvg > 0 ? voteAvg.toFixed(1) : undefined,
    mediaType,
    releaseDate: relDate || undefined,
    genreIds: gids,
    matchReason: "Picked For You",
    matchPct: 90,
    psychTags: [],
    rawScore: 0,
  };

  return {
    item,
    score: 0,
    reasons: [],
    tags: new Set<string>(),
    seedHits: 0,
    genreIds: gids,
    voteAvg,
    voteCount,
    popularity,
    yearNum,
  };
}

/**
 * Proportional error-diffusion interleaver:
 * Mixes movies & TV shows in the EXACT ratio the user watches
 * (e.g. 100% Movies = 0 TV; 80/20 = 4 Movies per 1 TV; 50/50 = strict Movie -> TV alternation!)
 */
function buildProportionalMix(
  movies: PsychFeaturedItem[],
  tvShows: PsychFeaturedItem[],
  movieRatio: number,
  count: number
): PsychFeaturedItem[] {
  const out: PsychFeaturedItem[] = [];
  const used = new Set<string>();
  let mi = 0;
  let ti = 0;

  const targetMovies = Math.round(count * movieRatio);
  const targetTv = count - targetMovies;
  let placedMovies = 0;
  let placedTv = 0;

  const takeMovie = () => {
    while (mi < movies.length) {
      const m = movies[mi++];
      if (!used.has(m.id)) {
        used.add(m.id);
        out.push(m);
        placedMovies++;
        return true;
      }
    }
    return false;
  };

  const takeTv = () => {
    while (ti < tvShows.length) {
      const t = tvShows[ti++];
      if (!used.has(t.id)) {
        used.add(t.id);
        out.push(t);
        placedTv++;
        return true;
      }
    }
    return false;
  };

  // Pure 100% Movies or Pure 100% TV when user exclusively watches one format
  if (movieRatio >= 0.96 && movies.length > 0) {
    while (out.length < count && takeMovie()) {}
    return out;
  }
  if (movieRatio <= 0.04 && tvShows.length > 0) {
    while (out.length < count && takeTv()) {}
    return out;
  }

  let acc = 0.5;
  while (out.length < count) {
    const needMovie = placedMovies < targetMovies && mi < movies.length;
    const needTv = placedTv < targetTv && ti < tvShows.length;

    if (!needMovie && !needTv) {
      // Backfill remaining slots from whichever pool still has unwatched items
      if (mi < movies.length) {
        if (!takeMovie()) break;
      } else if (ti < tvShows.length) {
        if (!takeTv()) break;
      } else {
        break;
      }
      continue;
    }

    acc += movieRatio;
    if (acc >= 1 && needMovie) {
      acc -= 1;
      takeMovie();
    } else if (needTv) {
      takeTv();
    } else if (needMovie) {
      takeMovie();
    }
  }

  return out;
}

/**
 * Instant 0ms local repopulation helper:
 * Whenever the user watches, starts, or dislikes a title from Featured,
 * immediately remove it from `featured` & `suggested` and promote the next
 * highest-scoring unwatched candidate from `reservePool` matching their ratio!
 */
export function pruneExcludedFromPsychResult(
  current: MyPagePsychologyResult
): MyPagePsychologyResult {
  const excluded = buildLiveExclusionSet();
  const isAlive = (it: PsychFeaturedItem) => {
    const cid = cleanMediaId(it.id);
    return (
      !excluded.has(cid) &&
      !isTitleDisliked(cid) &&
      !isTitleDisliked(it.id) &&
      !isTitleBroken(cid) &&
      !isTitleBroken(it.id)
    );
  };

  const aliveFeatured = current.featured.filter(isAlive);
  const aliveSuggested = current.suggested.filter(isAlive);
  const aliveReserve = current.reservePool.filter(isAlive);

  // If nothing was removed, return exact reference to avoid unnecessary renders
  if (
    aliveFeatured.length === current.featured.length &&
    aliveSuggested.length === current.suggested.length
  ) {
    return current;
  }

  const usedIds = new Set(aliveFeatured.map((x) => x.id));
  const nextFeatured = [...aliveFeatured];

  // Top up Featured back to 12 items immediately from Suggested -> Reserve
  const refillQueue = [...aliveSuggested, ...aliveReserve];
  const remainingRefill: PsychFeaturedItem[] = [];

  for (const cand of refillQueue) {
    if (usedIds.has(cand.id)) continue;
    if (nextFeatured.length < 12) {
      // Respect pure Movie-only or TV-only ratio during instant refill
      if (current.profile.movieRatio >= 0.96 && cand.mediaType !== "movie") {
        remainingRefill.push(cand);
        continue;
      }
      if (current.profile.movieRatio <= 0.04 && cand.mediaType !== "tv") {
        remainingRefill.push(cand);
        continue;
      }
      nextFeatured.push(cand);
      usedIds.add(cand.id);
    } else {
      remainingRefill.push(cand);
    }
  }

  const nextSuggested = remainingRefill.slice(0, 16);
  const nextReserve = remainingRefill.slice(16);

  return {
    ...current,
    featured: nextFeatured,
    suggested: nextSuggested,
    reservePool: nextReserve,
  };
}

export async function buildMyPagePsychologyBundle(options?: {
  forceRefresh?: boolean;
  signal?: AbortSignal;
}): Promise<MyPagePsychologyResult> {
  const forceRefresh = Boolean(options?.forceRefresh);
  const signal = options?.signal;
  const fingerprint = computeUserPsychFingerprint();
  const userAge = getSavedUserAge();
  const kidsLocked = getKidsModeLocked();
  const isLowRam = getHardwareLimits().effectiveMode === "low";

  // 1. Instant fingerprint-verified cache hit (invalidates automatically the millisecond user watches/saves/dislikes anything!)
  if (!forceRefresh && typeof window !== "undefined") {
    try {
      const cachedRaw = localStorage.getItem(PSYCH_CACHE_KEY);
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw) as MyPagePsychologyResult;
        if (
          parsed &&
          parsed.fingerprint === fingerprint &&
          Date.now() - (parsed.fetchedAt || 0) < PSYCH_CACHE_TTL_MS &&
          Array.isArray(parsed.featured) &&
          parsed.featured.length >= 6
        ) {
          return pruneExcludedFromPsychResult(parsed);
        }
      }
    } catch {
      // ignore corrupted cache
    }
  }

  const signals = collectAllUserSignals();
  const totalFormatWeight = signals.movieWeight + signals.tvWeight;
  const isPersonalized = signals.totalSignals > 0;

  // Dynamic Movie vs TV ratio directly dictated by user's actual watching/saving habits
  let movieRatio = 0.6;
  if (totalFormatWeight > 0) {
    movieRatio = signals.movieWeight / totalFormatWeight;
    // Snap extreme preferences cleanly (>= 96% movies -> 100% movies; <= 4% -> 100% TV)
    if (movieRatio >= 0.96) movieRatio = 1;
    else if (movieRatio <= 0.04) movieRatio = 0;
  }
  const tvRatio = Number((1 - movieRatio).toFixed(3));
  const moviePct = Math.round(movieRatio * 100);
  const tvPct = 100 - moviePct;

  // Psychographic vectors built from deep TMDB seed inspection
  const actorScores = new Map<number, { name: string; score: number }>();
  const directorScores = new Map<number, { name: string; score: number }>();
  const studioScores = new Map<number, { name: string; score: number }>();
  const keywordScores = new Map<number, { name: string; score: number }>();

  const yearSamples: { year: number; weight: number }[] = [];
  const runtimeSamples: { mins: number; weight: number }[] = [];
  const budgetSamples: { budget: number; weight: number }[] = [];
  const ratingSamples: { rating: number; weight: number }[] = signals.ratingSamples.map((r) => ({
    rating: r,
    weight: 1,
  }));

  const candidateMap = new Map<string, ScoredCandidate>();

  const registerCandidate = (
    row: any,
    mediaType: "movie" | "tv",
    baseScore: number,
    reason?: string,
    tag?: string,
    fromSeedTitle?: string
  ) => {
    if (!isRowCleanForMyPage(row, mediaType, signals.excludedIds, userAge, kidsLocked)) {
      return;
    }
    const key = `${mediaType}-${row.id}`;
    let entry = candidateMap.get(key);
    if (!entry) {
      const mapped = mapRowToCandidate(row, mediaType);
      if (!mapped) return;
      entry = mapped;
      candidateMap.set(key, entry);
    }
    entry.score += baseScore;
    if (fromSeedTitle) {
      entry.seedHits += 1;
      if (!entry.seedTitle) entry.seedTitle = fromSeedTitle;
    }
    if (reason && !entry.reasons.includes(reason)) {
      entry.reasons.push(reason);
    }
    if (tag) entry.tags.add(tag);
  };

  if (TMDB_API_KEY) {
    // 2. DEEP SEED ENRICHMENT: Inspect top positive seeds + negative disliked seeds in parallel
    const maxPosSeeds = isLowRam ? 4 : 7;
    const maxNegSeeds = isLowRam ? 1 : 3;
    const posToEnrich = signals.positiveSeeds.slice(0, maxPosSeeds);
    const negToEnrich = signals.negativeSeeds.slice(0, maxNegSeeds);

    const [posDetailsList, negDetailsList] = await Promise.all([
      Promise.all(
        posToEnrich.map((seed) =>
          safeFetchJson(
            `${TMDB_BASE_URL}/${seed.mediaType}/${seed.cleanId}?api_key=${TMDB_API_KEY}&language=en-US&append_to_response=credits,keywords,recommendations,similar`,
            signal
          ).then((data) => ({ seed, data }))
        )
      ),
      Promise.all(
        negToEnrich.map((seed) =>
          safeFetchJson(
            `${TMDB_BASE_URL}/${seed.mediaType}/${seed.cleanId}?api_key=${TMDB_API_KEY}&language=en-US&append_to_response=credits,keywords`,
            signal
          ).then((data) => ({ seed, data }))
        )
      ),
    ]);

    // Extract POSITIVE Psychographic DNA + direct recommendation/similar graph candidates
    for (const { seed, data } of posDetailsList) {
      if (!data) continue;
      const w = seed.weight;

      // Genres
      const gList: any[] = Array.isArray(data.genres) ? data.genres : [];
      const targetGMap =
        seed.mediaType === "tv" ? signals.tvGenreWeights : signals.movieGenreWeights;
      for (const g of gList) {
        const gid = Number(g?.id || 0);
        if (gid > 0) targetGMap.set(gid, (targetGMap.get(gid) || 0) + w * 1.15);
      }

      // Era (release year)
      const relStr = String(data.release_date || data.first_air_date || "");
      const yr = parseInt(relStr.slice(0, 4), 10);
      if (yr >= 1950 && yr <= 2030) yearSamples.push({ year: yr, weight: w });

      // Rating sweet spot
      const vAvg = Number(data.vote_average || 0);
      if (vAvg > 0) ratingSamples.push({ rating: vAvg, weight: w });

      // Runtime pacing
      const mins = Number(
        seed.mediaType === "movie" ? data.runtime : data.episode_run_time?.[0]
      );
      if (mins > 15 && mins < 320) runtimeSamples.push({ mins, weight: w });

      // Production Budget psychology (Movies)
      const bud = Number(data.budget || 0);
      if (seed.mediaType === "movie" && bud >= 500_000) {
        budgetSamples.push({ budget: bud, weight: w });
      }

      // Actors (weighted by billing order)
      const cast: any[] = Array.isArray(data.credits?.cast) ? data.credits.cast : [];
      cast.slice(0, 6).forEach((actor, idx) => {
        const aid = Number(actor?.id || 0);
        const name = String(actor?.name || "").trim();
        if (!aid || !name) return;
        const billingBoost = idx === 0 ? 1.5 : idx < 3 ? 1.15 : 0.7;
        const cur = actorScores.get(aid) || { name, score: 0 };
        cur.score += w * billingBoost;
        actorScores.set(aid, cur);
      });

      // Directors & Showrunners / Creators
      const crew: any[] = Array.isArray(data.credits?.crew) ? data.credits.crew : [];
      for (const c of crew) {
        const job = String(c?.job || "");
        if (job === "Director" || job === "Screenplay" || job === "Executive Producer") {
          const did = Number(c?.id || 0);
          const name = String(c?.name || "").trim();
          if (!did || !name) continue;
          const mult = job === "Director" ? 1.7 : 0.75;
          const cur = directorScores.get(did) || { name, score: 0 };
          cur.score += w * mult;
          directorScores.set(did, cur);
        }
      }
      const creators: any[] = Array.isArray(data.created_by) ? data.created_by : [];
      for (const cr of creators) {
        const did = Number(cr?.id || 0);
        const name = String(cr?.name || "").trim();
        if (!did || !name) continue;
        const cur = directorScores.get(did) || { name, score: 0 };
        cur.score += w * 1.65;
        directorScores.set(did, cur);
      }

      // Production Companies / Studios & TV Networks
      const companies: any[] = [
        ...(Array.isArray(data.production_companies) ? data.production_companies : []),
        ...(Array.isArray(data.networks) ? data.networks : []),
      ];
      for (const comp of companies.slice(0, 4)) {
        const cid = Number(comp?.id || 0);
        const name = String(comp?.name || "").trim();
        if (!cid || !name) continue;
        const cur = studioScores.get(cid) || { name, score: 0 };
        cur.score += w * 1.05;
        studioScores.set(cid, cur);
      }

      // Thematic & Psychological Keywords
      const rawKw: any[] = Array.isArray(data.keywords?.keywords)
        ? data.keywords.keywords
        : Array.isArray(data.keywords?.results)
          ? data.keywords.results
          : [];
      for (const kw of rawKw.slice(0, 10)) {
        const kid = Number(kw?.id || 0);
        const name = String(kw?.name || "").trim();
        if (!kid || !name) continue;
        const cur = keywordScores.get(kid) || { name, score: 0 };
        cur.score += w * 0.9;
        keywordScores.set(kid, cur);
      }

      // Harvest Direct Recommendations (strongest collaborative signal)
      const recs: any[] = Array.isArray(data.recommendations?.results)
        ? data.recommendations.results
        : [];
      recs.slice(0, 14).forEach((rec, rIdx) => {
        const recType = inferMediaType(rec) || seed.mediaType;
        // Skip unwanted format if user exclusively watches the other format
        if (movieRatio >= 0.96 && recType !== "movie") return;
        if (movieRatio <= 0.04 && recType !== "tv") return;
        const rankBonus = Math.max(4, 24 - rIdx * 1.3);
        registerCandidate(
          rec,
          recType,
          rankBonus + w * 2.2,
          seed.title ? `Because you liked ${seed.title}` : "Top Taste Match",
          "Seed Match",
          seed.title
        );
      });

      // Harvest Similar Titles (tonal / structural twin)
      const sims: any[] = Array.isArray(data.similar?.results) ? data.similar.results : [];
      sims.slice(0, 8).forEach((sim, sIdx) => {
        const simType = seed.mediaType;
        if (movieRatio >= 0.96 && simType !== "movie") return;
        if (movieRatio <= 0.04 && simType !== "tv") return;
        const rankBonus = Math.max(3, 15 - sIdx * 1.2);
        registerCandidate(
          sim,
          simType,
          rankBonus + w * 1.45,
          seed.title ? `Similar vibe to ${seed.title}` : "Vibe Match",
          "Tone Twin",
          seed.title
        );
      });
    }

    // Subtract NEGATIVE Disliked Psychographic DNA (Anti-Taste Repulsion!)
    for (const { seed, data } of negDetailsList) {
      if (!data) continue;
      const penalty = 4.2;
      const gList: any[] = Array.isArray(data.genres) ? data.genres : [];
      const targetGMap =
        seed.mediaType === "tv" ? signals.tvGenreWeights : signals.movieGenreWeights;
      for (const g of gList) {
        const gid = Number(g?.id || 0);
        if (gid > 0) targetGMap.set(gid, (targetGMap.get(gid) || 0) - penalty);
      }

      const rawKw: any[] = Array.isArray(data.keywords?.keywords)
        ? data.keywords.keywords
        : Array.isArray(data.keywords?.results)
          ? data.keywords.results
          : [];
      for (const kw of rawKw.slice(0, 8)) {
        const kid = Number(kw?.id || 0);
        const name = String(kw?.name || "").trim();
        if (!kid || !name) continue;
        const cur = keywordScores.get(kid) || { name, score: 0 };
        cur.score -= penalty;
        keywordScores.set(kid, cur);
      }
    }

    // 3. COMPUTE PSYCHOGRAPHIC SUMMARY VECTORS
    const topMovieGenreIds = Array.from(signals.movieGenreWeights.entries())
      .filter(([, s]) => s > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => id);
    const antiMovieGenreIds = Array.from(signals.movieGenreWeights.entries())
      .filter(([, s]) => s <= -3.5)
      .map(([id]) => id);

    const topTvGenreIds = Array.from(signals.tvGenreWeights.entries())
      .filter(([, s]) => s > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => id);
    const antiTvGenreIds = Array.from(signals.tvGenreWeights.entries())
      .filter(([, s]) => s <= -3.5)
      .map(([id]) => id);

    const topActorList = Array.from(actorScores.entries())
      .filter(([, v]) => v.score > 0)
      .sort((a, b) => b[1].score - a[1].score);
    const topDirectorList = Array.from(directorScores.entries())
      .filter(([, v]) => v.score > 0)
      .sort((a, b) => b[1].score - a[1].score);
    const topStudioList = Array.from(studioScores.entries())
      .filter(([, v]) => v.score > 0)
      .sort((a, b) => b[1].score - a[1].score);
    const topKeywordList = Array.from(keywordScores.entries())
      .filter(([, v]) => v.score > 0)
      .sort((a, b) => b[1].score - a[1].score);

    // Weighted Era & Rating & Budget & Runtime Means
    const weightedMean = (arr: { val: number; w: number }[], fallback: number) => {
      let num = 0;
      let den = 0;
      for (const x of arr) {
        num += x.val * x.w;
        den += x.w;
      }
      return den > 0 ? num / den : fallback;
    };

    const preferredYear = Math.round(
      weightedMean(
        yearSamples.map((x) => ({ val: x.year, w: x.weight })),
        2021
      )
    );
    const preferredRating = Number(
      weightedMean(
        ratingSamples.map((x) => ({ val: x.rating, w: x.weight })),
        7.1
      ).toFixed(1)
    );
    const ratingFloor = Math.max(5.8, Math.min(7.5, Number((preferredRating - 0.8).toFixed(1))));

    const avgBudget = weightedMean(
      budgetSamples.map((x) => ({ val: x.budget, w: x.weight })),
      0
    );
    const budgetTier: "indie" | "mid" | "blockbuster" | "mixed" =
      budgetSamples.length === 0
        ? "mixed"
        : avgBudget >= 75_000_000
          ? "blockbuster"
          : avgBudget <= 18_000_000
            ? "indie"
            : "mid";

    const avgRuntime = weightedMean(
      runtimeSamples.map((x) => ({ val: x.mins, w: x.weight })),
      112
    );

    const eraMinYear = Math.max(1970, preferredYear - 12);
    const eraMaxYear = Math.min(new Date().getFullYear(), preferredYear + 8);
    const certParam = kidsLocked || userAge < 13 ? "&certification_country=US&certification.lte=PG" : "";

    // 4. MULTI-VECTOR DISCOVERY HARVEST (Only fetch formats user actually watches!)
    const discoveryTasks: Promise<void>[] = [];

    if (movieRatio > 0.04) {
      // 4A. Psychological Genre + Era + Rating Sweet-Spot Movie Discover
      const mGenres = topMovieGenreIds.slice(0, 3).join("|");
      const mAnti = antiMovieGenreIds.slice(0, 3).join(",");
      const mKw = topKeywordList.slice(0, 5).map(([id]) => id).join("|");
      const mRuntimeQs =
        avgRuntime > 132
          ? "&with_runtime.gte=115"
          : avgRuntime < 98
            ? "&with_runtime.lte=110"
            : "";

      discoveryTasks.push(
        safeFetchJson(
          `${TMDB_BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&language=en-US&include_adult=false&sort_by=vote_average.desc&vote_count.gte=${
            budgetTier === "blockbuster" ? "600" : budgetTier === "indie" ? "120" : "250"
          }&vote_average.gte=${ratingFloor}&primary_release_date.gte=${eraMinYear}-01-01&primary_release_date.lte=${eraMaxYear}-12-31${
            mGenres ? `&with_genres=${mGenres}` : ""
          }${mAnti ? `&without_genres=${mAnti}` : ""}${mRuntimeQs}${certParam}&page=1`,
          signal
        ).then((d) => {
          for (const r of (d?.results || []).slice(0, 14)) {
            registerCandidate(r, "movie", 19, "Matched Your Genre & Era DNA", "DNA Match");
          }
        })
      );

      // 4B. Keyword Psychology Discover (Mind-Reading Themes!)
      if (mKw) {
        discoveryTasks.push(
          safeFetchJson(
            `${TMDB_BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&language=en-US&include_adult=false&sort_by=popularity.desc&vote_count.gte=120&vote_average.gte=${ratingFloor}&with_keywords=${mKw}${
              mAnti ? `&without_genres=${mAnti}` : ""
            }${certParam}&page=1`,
            signal
          ).then((d) => {
            const themeLabel = topKeywordList[0]?.[1]?.name
              ? `Theme: ${topKeywordList[0][1].name}`
              : "Psychological Theme Match";
            for (const r of (d?.results || []).slice(0, 12)) {
              registerCandidate(r, "movie", 22, themeLabel, "Theme Match");
            }
          })
        );
      }

      // 4C. Star Actor + Auteur Director Discover
      const topCastIds = topActorList.slice(0, 3).map(([id]) => id).join("|");
      const topDirIds = topDirectorList.slice(0, 2).map(([id]) => id).join("|");
      if (topCastIds || topDirIds) {
        const peopleParam = topCastIds
          ? `&with_cast=${topCastIds}`
          : `&with_crew=${topDirIds}`;
        const starLabel = topActorList[0]?.[1]?.name
          ? `Starring ${topActorList[0][1].name}`
          : topDirectorList[0]?.[1]?.name
            ? `From ${topDirectorList[0][1].name}`
            : "Favorite Cast";
        discoveryTasks.push(
          safeFetchJson(
            `${TMDB_BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&language=en-US&include_adult=false&sort_by=popularity.desc&vote_count.gte=80&vote_average.gte=6.2${peopleParam}${certParam}&page=1`,
            signal
          ).then((d) => {
            for (const r of (d?.results || []).slice(0, 10)) {
              registerCandidate(r, "movie", 21, starLabel, "Cast/Director");
            }
          })
        );
      }

      // 4D. Signature Studio / Production Company Discover
      const topStudIds = topStudioList.slice(0, 3).map(([id]) => id).join("|");
      if (topStudIds) {
        const studLabel = topStudioList[0]?.[1]?.name
          ? `Studio: ${topStudioList[0][1].name}`
          : "Studio Match";
        discoveryTasks.push(
          safeFetchJson(
            `${TMDB_BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&language=en-US&include_adult=false&sort_by=vote_average.desc&vote_count.gte=250&vote_average.gte=${ratingFloor}&with_companies=${topStudIds}${certParam}&page=1`,
            signal
          ).then((d) => {
            for (const r of (d?.results || []).slice(0, 10)) {
              registerCandidate(r, "movie", 18, studLabel, "Studio");
            }
          })
        );
      }

      // 4E. Guaranteed Never-Empty High-Rated Movie Backfill (Pages 1 & 2)
      discoveryTasks.push(
        safeFetchJson(
          `${TMDB_BASE_URL}/movie/popular?api_key=${TMDB_API_KEY}&language=en-US&page=1`,
          signal
        ).then((d) => {
          for (const r of (d?.results || []).slice(0, 16)) {
            registerCandidate(r, "movie", 8, "Critically Liked Pick", "Popular");
          }
        })
      );
      discoveryTasks.push(
        safeFetchJson(
          `${TMDB_BASE_URL}/movie/top_rated?api_key=${TMDB_API_KEY}&language=en-US&page=${
            Math.floor(Math.random() * 3) + 1
          }`,
          signal
        ).then((d) => {
          for (const r of (d?.results || []).slice(0, 16)) {
            registerCandidate(r, "movie", 9, "Top-Rated Must-Watch", "Acclaimed");
          }
        })
      );
    }

    if (tvRatio > 0.04) {
      // 4F. Psychological Genre + Era + Rating Sweet-Spot TV Discover
      const tGenres = topTvGenreIds.slice(0, 3).join("|");
      const tAnti = antiTvGenreIds.slice(0, 3).join(",");
      const tKw = topKeywordList.slice(0, 5).map(([id]) => id).join("|");

      discoveryTasks.push(
        safeFetchJson(
          `${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&language=en-US&include_adult=false&sort_by=vote_average.desc&vote_count.gte=180&vote_average.gte=${ratingFloor}&first_air_date.gte=${eraMinYear}-01-01${
            tGenres ? `&with_genres=${tGenres}` : ""
          }${tAnti ? `&without_genres=${tAnti}` : ""}&page=1`,
          signal
        ).then((d) => {
          for (const r of (d?.results || []).slice(0, 14)) {
            registerCandidate(r, "tv", 19, "Matched Your Series DNA", "DNA Match");
          }
        })
      );

      if (tKw) {
        discoveryTasks.push(
          safeFetchJson(
            `${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&language=en-US&include_adult=false&sort_by=popularity.desc&vote_count.gte=80&vote_average.gte=${ratingFloor}&with_keywords=${tKw}${
              tAnti ? `&without_genres=${tAnti}` : ""
            }&page=1`,
            signal
          ).then((d) => {
            const themeLabel = topKeywordList[0]?.[1]?.name
              ? `Theme: ${topKeywordList[0][1].name}`
              : "Series Theme Match";
            for (const r of (d?.results || []).slice(0, 12)) {
              registerCandidate(r, "tv", 21, themeLabel, "Theme Match");
            }
          })
        );
      }

      // Guaranteed Never-Empty Top-Rated TV Backfill
      discoveryTasks.push(
        safeFetchJson(
          `${TMDB_BASE_URL}/tv/top_rated?api_key=${TMDB_API_KEY}&language=en-US&page=${
            Math.floor(Math.random() * 2) + 1
          }`,
          signal
        ).then((d) => {
          for (const r of (d?.results || []).slice(0, 16)) {
            registerCandidate(r, "tv", 9, "Acclaimed Series Pick", "Acclaimed");
          }
        })
      );
      discoveryTasks.push(
        safeFetchJson(
          `${TMDB_BASE_URL}/tv/popular?api_key=${TMDB_API_KEY}&language=en-US&page=1`,
          signal
        ).then((d) => {
          for (const r of (d?.results || []).slice(0, 14)) {
            registerCandidate(r, "tv", 8, "Trending Series Pick", "Popular");
          }
        })
      );
    }

    await Promise.all(discoveryTasks);

    // 5. FINAL MULTI-DIMENSIONAL PSYCHOLOGICAL SCORING PASS
    for (const cand of candidateMap.values()) {
      const gMap =
        cand.item.mediaType === "tv" ? signals.tvGenreWeights : signals.movieGenreWeights;

      // (A) Genre Affinity vs Anti-Genre Repulsion
      let genreDelta = 0;
      for (const gid of cand.genreIds) {
        const w = gMap.get(gid) || 0;
        genreDelta += w > 0 ? Math.min(14, w * 1.4) : Math.max(-18, w * 2.2);
      }
      cand.score += genreDelta;

      // (B) Multi-Seed Convergence Multiplier (2+ watched titles independently recommend this!)
      if (cand.seedHits >= 2) {
        cand.score += cand.seedHits * 15;
        cand.tags.add("Multi-Seed Hit");
      }

      // (C) Rating Sweet-Spot Alignment
      if (cand.voteAvg > 0) {
        const diff = Math.abs(cand.voteAvg - preferredRating);
        cand.score += Math.max(-8, 12 - diff * 5);
        if (cand.voteAvg >= 7.6 && cand.voteCount >= 250) {
          cand.score += 7;
        }
      }

      // (D) Era & Nostalgia Curve (Gaussian proximity to user's preferred decade)
      const yrDiff = Math.abs(cand.yearNum - preferredYear);
      cand.score += Math.max(-6, 10 - yrDiff * 0.45);

      // (E) Budget / Production Scale Proxy (voteCount & popularity correlate strongly with studio scale)
      if (cand.item.mediaType === "movie") {
        if (budgetTier === "blockbuster" && cand.voteCount >= 1200) {
          cand.score += 9;
          cand.tags.add("Big-Budget");
        } else if (budgetTier === "indie" && cand.voteCount >= 80 && cand.voteCount <= 900 && cand.voteAvg >= 6.8) {
          cand.score += 9;
          cand.tags.add("Indie Gem");
        } else if (budgetTier === "mid" && cand.voteCount >= 300) {
          cand.score += 6;
        }
      }

      // (F) Prioritize genuinely NEW discoveries slightly ahead of items already sitting in Watch Later
      const cid = cleanMediaId(cand.item.id);
      if (signals.savedListIds.has(cid)) {
        cand.score -= 10;
      }

      // (G) Subtle freshness jitter so repeated refreshes cycle fresh picks within top tier
      cand.score += Math.random() * 2.5;
    }

    // Separate into ranked Movie & TV lists and normalize Match % (85%–99%)
    const allScored = Array.from(candidateMap.values());
    const maxScore = Math.max(40, ...allScored.map((c) => c.score));

    const finalizeList = (list: ScoredCandidate[]): PsychFeaturedItem[] =>
      list
        .sort((a, b) => b.score - a.score)
        .map((c) => {
          const norm = Math.max(0, Math.min(1, c.score / maxScore));
          const matchPct = Math.min(99, Math.max(84, Math.round(84 + norm * 15)));
          const primaryReason = c.reasons[0] || "Matched Your Taste DNA";
          const tagsArr = Array.from(c.tags).slice(0, 3);
          return {
            ...c.item,
            matchPct,
            psychTags: tagsArr,
            rawScore: Number(c.score.toFixed(2)),
            matchReason: `${matchPct}% Match • ${primaryReason}`,
          };
        });

    const rankedMovies = finalizeList(allScored.filter((c) => c.item.mediaType === "movie"));
    const rankedTv = finalizeList(allScored.filter((c) => c.item.mediaType === "tv"));

    // Build proportional mixes:
    //  - Featured Carousel: Top 12 picks in exact Movie/TV user ratio (0 sports!)
    //  - Suggested For You: Next 15 picks (zero duplicates with Featured!)
    //  - Reserve Pool: Next 30 picks for instant 0ms auto-repopulation when user watches one!
    const totalPool = buildProportionalMix(rankedMovies, rankedTv, movieRatio, 57);
    const featured = totalPool.slice(0, 12);
    const suggested = totalPool.slice(12, 27);
    const reservePool = totalPool.slice(27);

    // Human-readable Psychographic Profile Summary for My Page DNA Bar
    const eraLabel =
      preferredYear < 1995
        ? "80s & Early-90s Retro"
        : preferredYear < 2008
          ? "Late-90s & 2000s Classics"
          : preferredYear < 2018
            ? "2010s Modern Hits"
            : "2020s Cutting-Edge";

    const budgetStyleLabel =
      budgetTier === "blockbuster"
        ? "Big-Budget Spectacles"
        : budgetTier === "indie"
          ? "Acclaimed Indie & Cult"
          : budgetTier === "mid"
            ? "Prestige Mid-Budget"
            : "Balanced Scale";

    const pacingLabel =
      avgRuntime > 132
        ? "Epic Immersion (2h+)"
        : avgRuntime < 98
          ? "Fast & Punchy (<100m)"
          : "Classic Feature Pacing";

    const topGenreNames: string[] = [];
    const primaryGenres = movieRatio >= 0.5 ? topMovieGenreIds : topTvGenreIds;
    const gDict = movieRatio >= 0.5 ? MOVIE_GENRE_NAMES : TV_GENRE_NAMES;
    for (const gid of primaryGenres.slice(0, 3)) {
      if (gDict[gid]) topGenreNames.push(gDict[gid]);
    }

    const result: MyPagePsychologyResult = {
      featured,
      suggested,
      reservePool,
      profile: {
        movieRatio,
        tvRatio,
        moviePct,
        tvPct,
        topGenres: topGenreNames,
        topActors: topActorList.slice(0, 3).map(([, v]) => v.name),
        topDirectors: topDirectorList.slice(0, 2).map(([, v]) => v.name),
        topStudios: topStudioList.slice(0, 3).map(([, v]) => v.name),
        topThemes: topKeywordList
          .slice(0, 3)
          .map(([, v]) => v.name.replace(/\b\w/g, (ch) => ch.toUpperCase())),
        eraLabel,
        budgetStyleLabel,
        pacingLabel,
        ratingSweetSpot: preferredRating,
        signalCount: signals.totalSignals,
        dislikedCount: signals.negativeSeeds.length,
        isPersonalized,
      },
      fingerprint,
      fetchedAt: Date.now(),
    };

    if (typeof window !== "undefined" && result.featured.length > 0) {
      try {
        localStorage.setItem(PSYCH_CACHE_KEY, JSON.stringify(result));
      } catch {
        // ignore quota errors on 1-2GB streaming sticks
      }
    }

    return result;
  }

  return {
    featured: [],
    suggested: [],
    reservePool: [],
    profile: {
      movieRatio,
      tvRatio,
      moviePct,
      tvPct,
      topGenres: [],
      topActors: [],
      topDirectors: [],
      topStudios: [],
      topThemes: [],
      eraLabel: "2020s Cutting-Edge",
      budgetStyleLabel: "Balanced Scale",
      pacingLabel: "Classic Feature Pacing",
      ratingSweetSpot: 7.2,
      signalCount: signals.totalSignals,
      dislikedCount: signals.negativeSeeds.length,
      isPersonalized: false,
    },
    fingerprint,
    fetchedAt: Date.now(),
  };
}
