// src/lib/home-featured-engine.ts
/**
 * ============================================================================
 * RABBiT TV — HOME FEATURED PERSONALIZATION & BALANCED CADENCE ENGINE
 * ============================================================================
 * Connects the dots across the user's ENTIRE catalog:
 *   1. Confirmed Watched titles (Watch History >= 85% or confirmedCompleted)
 *   2. In-Progress titles (Watch History 1%–84%)
 *   3. Favorited titles (`rabtv_favorites`)
 *   4. Saved for Later / Watch Later (`rabtv_my_list`)
 *   5. Registration Onboarding Taste Profile (`rabtv_onboarding_taste_v1`)
 *
 * Extracts & weights:
 *   - Actors / Cast (TMDB credits)
 *   - Production Companies / Studios
 *   - Movie & TV Genres
 *   - User's Rating Sweet Spot (vote_average floor & alignment)
 *   - Multi-Seed TMDB Recommendation Overlap (titles recommended by 2+ seeds)
 *
 * Smart Fallback (empty/small catalog or gap backfill):
 *   - Top Recent Movies & In Theaters (`/movie/now_playing` + recent top liked)
 *   - Top Just-Released TV Shows (`/tv/on_the_air` + recent top liked)
 *   - Sports (Live Matches + Sports On Demand interleaved by caller)
 *
 * Strict Equally-Spaced Cadence:
 *   - Home: Movie → TV → Movie → TV → Sport (repeating — NEVER clumps TV/TV/TV)
 *   - Movies / In Theaters: 100% Movies ONLY
 *   - TV Shows: TV Shows + TV Sports ONLY (zero movies)
 *   - Sports On Demand: Sports ONLY
 */

import type { MediaItem } from "@/lib/tmdb-scraper";
import {
  getSavedUserAge,
  isAllowedForAge,
  getHardwareLimits,
  getKidsModeLocked,
} from "@/lib/settings";
import { getRawWatchHistory, isTitleDisliked } from "@/lib/watch-history";
import { isTitleBroken } from "@/lib/broken-links";

const TMDB_API_KEY = (import.meta.env.VITE_TMDB_API_KEY as string) || "";
const TMDB_BASE_URL = "https://api.themoviedb.org/3";

const FAVORITES_KEY = "rabtv_favorites";
const MY_LIST_KEY = "rabtv_my_list";
const ONBOARDING_TASTE_KEY = "rabtv_onboarding_taste_v1";
const ENGINE_CACHE_KEY = "rabtv_cache_home_featured_v2";
const ENGINE_CACHE_TTL_MS = 30 * 60 * 1000; // 30 min cache (instant return to Home!)

export interface FeaturedMediaItem extends MediaItem {
  mediaType: "movie" | "tv";
  backdrop?: string;
  matchReason?: string;
  isPersonalized?: boolean;
}

export interface HomeFeaturedResult {
  movies: FeaturedMediaItem[];
  tvShows: FeaturedMediaItem[];
  isPersonalized: boolean;
  seedCount: number;
  topActors: string[];
  topStudios: string[];
  fetchedAt: number;
}

interface SeedEntry {
  cleanId: string;
  mediaType: "movie" | "tv";
  title: string;
  weight: number;
  genreIds: number[];
  rating?: number;
}

interface ScoredCandidate {
  item: FeaturedMediaItem;
  score: number;
  reasons: Set<string>;
  seedHits: number;
  seedTitle?: string;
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

// Cross-mapping so a user who mostly watches Action/Sci-Fi movies also gets matching TV shows (and vice versa)
const MOVIE_TO_TV_GENRE: Record<number, number> = {
  28: 10759,
  12: 10759,
  878: 10765,
  14: 10765,
  53: 9648,
  27: 9648,
  10752: 10768,
};

const TV_TO_MOVIE_GENRE: Record<number, number> = {
  10759: 28,
  10765: 878,
  10762: 10751,
  10768: 10752,
};

let memoryCache: { signature: string; result: HomeFeaturedResult } | null = null;

function cleanMediaId(raw: string | number | undefined): string {
  return String(raw ?? "")
    .replace(/^(movie|tv)-/i, "")
    .replace(/-s\d+-e\d+$/i, "")
    .trim();
}

function inferMediaType(item: any): "movie" | "tv" {
  const rawType = String(item?.mediaType ?? item?.media_type ?? "").toLowerCase();
  if (rawType === "tv") return "tv";
  if (rawType === "movie") return "movie";
  if (String(item?.id ?? "").toLowerCase().startsWith("tv-")) return "tv";
  if (item?.first_air_date && !item?.release_date) return "tv";
  return "movie";
}

function readJsonArraySafe(key: string): any[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function collectUserCatalogSignals(): {
  seeds: SeedEntry[];
  excludeIds: Set<string>;
  onboardingGenreIds: number[];
  signature: string;
} {
  const seedMap = new Map<string, SeedEntry>();
  const excludeIds = new Set<string>();
  const onboardingGenreIds: number[] = [];

  const upsertSeed = (
    rawId: string | number | undefined,
    mediaType: "movie" | "tv",
    title: string,
    weight: number,
    genreIds: number[] = [],
    rating?: number
  ) => {
    const cid = cleanMediaId(rawId);
    if (!/^\d+$/.test(cid)) return;
    if (isTitleDisliked(cid) || isTitleDisliked(`${mediaType}-${cid}`)) return;
    const key = `${mediaType}-${cid}`;
    const prev = seedMap.get(key);
    if (prev) {
      prev.weight += weight;
      const mergedGenres = new Set([...prev.genreIds, ...genreIds]);
      prev.genreIds = Array.from(mergedGenres);
      if (rating && (!prev.rating || rating > prev.rating)) prev.rating = rating;
    } else {
      seedMap.set(key, {
        cleanId: cid,
        mediaType,
        title: title || "Title",
        weight,
        genreIds: genreIds.filter((g) => typeof g === "number"),
        rating,
      });
    }
  };

  // 1. Confirmed Watched & In-Progress Watch History
  const rawHistory = getRawWatchHistory();
  for (const h of rawHistory) {
    const type = inferMediaType(h);
    const cid = cleanMediaId(h.mediaId ?? h.id);
    if (!cid) continue;
    const isCompleted =
      Boolean(h.confirmedCompleted || h.completed) ||
      (Number(h.progressPercent ?? h.progress ?? 0) >= 85);
    const isInProgress =
      !isCompleted && Number(h.progressPercent ?? h.progress ?? 0) > 0;

    // Exclude already-watched / in-progress titles from Featured recommendations
    excludeIds.add(cid);
    excludeIds.add(`${type}-${cid}`);

    const weight = isCompleted ? 3.0 : isInProgress ? 2.4 : 1.6;
    upsertSeed(
      cid,
      type,
      String(h.title || h.name || ""),
      weight,
      Array.isArray(h.genreIds) ? h.genreIds : []
    );
  }

  // 2. Favorites (Strongest taste indicator!)
  const favorites = readJsonArraySafe(FAVORITES_KEY);
  for (const fav of favorites) {
    const type = inferMediaType(fav);
    const cid = cleanMediaId(fav.id);
    if (!cid) continue;
    excludeIds.add(cid);
    excludeIds.add(`${type}-${cid}`);
    upsertSeed(
      cid,
      type,
      String(fav.title || ""),
      3.4,
      Array.isArray(fav.genreIds) ? fav.genreIds : [],
      fav.rating ? parseFloat(String(fav.rating)) : undefined
    );
  }

  // 3. Saved for Later / Watch Later (`rabtv_my_list`)
  const myList = readJsonArraySafe(MY_LIST_KEY);
  for (const saved of myList) {
    const type = inferMediaType(saved);
    const cid = cleanMediaId(saved.id);
    if (!cid) continue;
    upsertSeed(
      cid,
      type,
      String(saved.title || ""),
      2.0,
      Array.isArray(saved.genreIds) ? saved.genreIds : [],
      saved.rating ? parseFloat(String(saved.rating)) : undefined
    );
  }

  // 4. Registration Onboarding Taste Seeder (movies, shows & genres picked during signup)
  if (typeof window !== "undefined") {
    try {
      const rawTaste = localStorage.getItem(ONBOARDING_TASTE_KEY);
      if (rawTaste) {
        const parsed = JSON.parse(rawTaste);
        if (Array.isArray(parsed?.movies)) {
          for (const m of parsed.movies) {
            const gids = Array.isArray(m.genreIds) ? m.genreIds : [];
            onboardingGenreIds.push(...gids);
            if (/^\d+$/.test(String(m.id || ""))) {
              upsertSeed(m.id, "movie", String(m.title || ""), 1.8, gids);
            }
          }
        }
        if (Array.isArray(parsed?.shows)) {
          for (const s of parsed.shows) {
            const gids = Array.isArray(s.genreIds) ? s.genreIds : [];
            onboardingGenreIds.push(...gids);
            if (/^\d+$/.test(String(s.id || ""))) {
              upsertSeed(s.id, "tv", String(s.title || ""), 1.8, gids);
            }
          }
        }
      }
    } catch {
      // ignore malformed taste payload
    }
  }

  const seeds = Array.from(seedMap.values()).sort((a, b) => b.weight - a.weight);
  const age = getSavedUserAge();
  const kids = getKidsModeLocked();
  const topSig = seeds
    .slice(0, 10)
    .map((s) => `${s.mediaType}:${s.cleanId}:${Math.round(s.weight)}`)
    .join(",");
  const signature = `v2|age=${age}|kids=${kids ? 1 : 0}|n=${seeds.length}|${topSig}`;

  return { seeds, excludeIds, onboardingGenreIds, signature };
}

function mapTmdbRowToFeaturedItem(
  row: any,
  mediaType: "movie" | "tv",
  fallbackLabel: string,
  isPersonalized: boolean
): FeaturedMediaItem | null {
  if (!row || !row.id) return null;
  const poster = typeof row.poster_path === "string" ? row.poster_path : "";
  const backdrop = typeof row.backdrop_path === "string" ? row.backdrop_path : "";
  if (!poster && !backdrop) return null;

  const title = String(row.title || row.name || "").trim();
  if (!title) return null;

  const idStr = String(row.id);
  const genreIds: number[] = Array.isArray(row.genre_ids)
    ? row.genre_ids.filter((n: unknown) => typeof n === "number")
    : Array.isArray(row.genres)
      ? row.genres.map((g: any) => Number(g?.id)).filter((n: number) => Number.isFinite(n))
      : [];

  const genreMap = mediaType === "tv" ? TV_GENRE_NAMES : MOVIE_GENRE_NAMES;
  const primaryGenre =
    genreIds.map((g) => genreMap[g]).find(Boolean) ||
    (mediaType === "tv" ? "TV Series" : "Movie");

  const releaseDate = String(row.release_date || row.first_air_date || "");
  const year = releaseDate ? releaseDate.slice(0, 4) : undefined;
  const voteAvg = Number(row.vote_average || 0);

  return {
    id: `${mediaType}-${idStr}`,
    title,
    description: String(row.overview || ""),
    image: poster
      ? `https://image.tmdb.org/t/p/w500${poster}`
      : `https://image.tmdb.org/t/p/w500${backdrop}`,
    backdrop: backdrop
      ? `https://image.tmdb.org/t/p/w1280${backdrop}`
      : poster
        ? `https://image.tmdb.org/t/p/w780${poster}`
        : undefined,
    href: `/details?id=${idStr}&type=${mediaType}`,
    genre: primaryGenre,
    year,
    rating: voteAvg > 0 ? voteAvg.toFixed(1) : undefined,
    mediaType,
    releaseDate: releaseDate || undefined,
    genreIds,
    certification:
      row.adult === true
        ? "R"
        : genreIds.includes(27)
          ? "R"
          : genreIds.includes(10751) || genreIds.includes(16) || genreIds.includes(10762)
            ? "PG"
            : "PG-13",
    matchReason: fallbackLabel,
    isPersonalized,
  };
}

function isCandidateCleanForUser(
  item: FeaturedMediaItem,
  excludeIds: Set<string>,
  userAge: number,
  kidsLocked: boolean
): boolean {
  const cid = cleanMediaId(item.id);
  if (excludeIds.has(cid) || excludeIds.has(item.id)) return false;
  if (isTitleDisliked(cid) || isTitleDisliked(item.id)) return false;
  if (isTitleBroken(cid) || isTitleBroken(item.id)) return false;

  const effectiveAge = kidsLocked ? Math.min(userAge, 10) : userAge;
  if (!isAllowedForAge(item.certification, item.genre, effectiveAge)) return false;

  // Exclude far-future unreleased titles (> 10 days out)
  if (item.releaseDate) {
    const t = Date.parse(item.releaseDate);
    if (!Number.isNaN(t) && t > Date.now() + 10 * 24 * 60 * 60 * 1000) {
      return false;
    }
  }
  return true;
}

async function safeFetchJson(url: string, signal?: AbortSignal): Promise<any | null> {
  try {
    const resp = await fetch(url, { signal });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  }
}

function getRecentCutoffIso(monthsBack: number): string {
  const d = new Date();
  d.setMonth(d.getMonth() - monthsBack);
  return d.toISOString().slice(0, 10);
}

/**
 * Builds the Home Featured movie & TV pools:
 *  - Connects actors, production companies, genres, ratings, and direct
 *    recommendations from the user's watched/in-progress/favorited/watch-later catalog.
 *  - Backfills cleanly with TMDB's most recent top liked movies (including In Theaters)
 *    and just-released top TV shows so the Home Featured carousel is always rich & fresh.
 */
export async function buildHomeFeaturedBundle(options?: {
  force?: boolean;
  signal?: AbortSignal;
}): Promise<HomeFeaturedResult> {
  const { seeds, excludeIds, onboardingGenreIds, signature } =
    collectUserCatalogSignals();

  if (!options?.force && memoryCache && memoryCache.signature === signature) {
    if (Date.now() - memoryCache.result.fetchedAt < ENGINE_CACHE_TTL_MS) {
      return memoryCache.result;
    }
  }

  if (!options?.force && typeof window !== "undefined") {
    try {
      const raw = sessionStorage.getItem(ENGINE_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          signature: string;
          result: HomeFeaturedResult;
        };
        if (
          parsed?.signature === signature &&
          parsed.result &&
          Date.now() - parsed.result.fetchedAt < ENGINE_CACHE_TTL_MS
        ) {
          memoryCache = parsed;
          return parsed.result;
        }
      }
    } catch {
      // ignore cache parse errors
    }
  }

  if (!TMDB_API_KEY) {
    return {
      movies: [],
      tvShows: [],
      isPersonalized: false,
      seedCount: seeds.length,
      topActors: [],
      topStudios: [],
      fetchedAt: Date.now(),
    };
  }

  const userAge = getSavedUserAge();
  const kidsLocked = getKidsModeLocked();
  const isLowRam = getHardwareLimits().effectiveMode === "low";
  const maxSeedsToEnrich = isLowRam ? 3 : 6;
  const signal = options?.signal;

  // Weighted Taste Maps
  const actorScores = new Map<number, { name: string; score: number }>();
  const companyScores = new Map<number, { name: string; score: number }>();
  const movieGenreScores = new Map<number, number>();
  const tvGenreScores = new Map<number, number>();
  const seedRatings: number[] = [];

  for (const gid of onboardingGenreIds) {
    if (MOVIE_GENRE_NAMES[gid]) {
      movieGenreScores.set(gid, (movieGenreScores.get(gid) || 0) + 1.5);
    }
    if (TV_GENRE_NAMES[gid]) {
      tvGenreScores.set(gid, (tvGenreScores.get(gid) || 0) + 1.5);
    }
  }

  for (const seed of seeds) {
    if (seed.rating && seed.rating >= 4) seedRatings.push(seed.rating);
    for (const gid of seed.genreIds) {
      if (seed.mediaType === "movie") {
        movieGenreScores.set(gid, (movieGenreScores.get(gid) || 0) + seed.weight);
        const mappedTv = MOVIE_TO_TV_GENRE[gid] ?? (TV_GENRE_NAMES[gid] ? gid : 0);
        if (mappedTv) {
          tvGenreScores.set(mappedTv, (tvGenreScores.get(mappedTv) || 0) + seed.weight * 0.65);
        }
      } else {
        tvGenreScores.set(gid, (tvGenreScores.get(gid) || 0) + seed.weight);
        const mappedMv = TV_TO_MOVIE_GENRE[gid] ?? (MOVIE_GENRE_NAMES[gid] ? gid : 0);
        if (mappedMv) {
          movieGenreScores.set(mappedMv, (movieGenreScores.get(mappedMv) || 0) + seed.weight * 0.65);
        }
      }
    }
  }

  const movieCandidates = new Map<string, ScoredCandidate>();
  const tvCandidates = new Map<string, ScoredCandidate>();

  const upsertCandidate = (
    item: FeaturedMediaItem | null,
    baseScore: number,
    reasonTag: string,
    fromSeedTitle?: string
  ) => {
    if (!item) return;
    if (!isCandidateCleanForUser(item, excludeIds, userAge, kidsLocked)) return;

    const bucket = item.mediaType === "tv" ? tvCandidates : movieCandidates;
    const key = item.id;
    const existing = bucket.get(key);
    if (existing) {
      existing.score += baseScore;
      existing.reasons.add(reasonTag);
      if (fromSeedTitle) {
        existing.seedHits += 1;
        if (!existing.seedTitle) existing.seedTitle = fromSeedTitle;
      }
    } else {
      const reasons = new Set<string>([reasonTag]);
      bucket.set(key, {
        item,
        score: baseScore,
        reasons,
        seedHits: fromSeedTitle ? 1 : 0,
        seedTitle: fromSeedTitle,
      });
    }
  };

  // STEP 1: Enrich top seeds with Credits (Actors), Production Companies, Genres, Ratings & Direct Recommendations
  const topSeeds = seeds.slice(0, maxSeedsToEnrich);
  if (topSeeds.length > 0) {
    const seedDetails = await Promise.all(
      topSeeds.map((seed) =>
        safeFetchJson(
          `${TMDB_BASE_URL}/${seed.mediaType}/${seed.cleanId}?api_key=${TMDB_API_KEY}&append_to_response=credits,recommendations`,
          signal
        ).then((data) => ({ seed, data }))
      )
    );

    for (const { seed, data } of seedDetails) {
      if (!data) continue;

      const avg = Number(data.vote_average || 0);
      if (avg >= 4.5) seedRatings.push(avg);

      // Genres from full details
      if (Array.isArray(data.genres)) {
        for (const g of data.genres) {
          const gid = Number(g?.id);
          if (!Number.isFinite(gid)) continue;
          if (seed.mediaType === "movie") {
            movieGenreScores.set(gid, (movieGenreScores.get(gid) || 0) + seed.weight);
            const mappedTv = MOVIE_TO_TV_GENRE[gid] ?? (TV_GENRE_NAMES[gid] ? gid : 0);
            if (mappedTv) {
              tvGenreScores.set(mappedTv, (tvGenreScores.get(mappedTv) || 0) + seed.weight * 0.65);
            }
          } else {
            tvGenreScores.set(gid, (tvGenreScores.get(gid) || 0) + seed.weight);
            const mappedMv = TV_TO_MOVIE_GENRE[gid] ?? (MOVIE_GENRE_NAMES[gid] ? gid : 0);
            if (mappedMv) {
              movieGenreScores.set(mappedMv, (movieGenreScores.get(mappedMv) || 0) + seed.weight * 0.65);
            }
          }
        }
      }

      // Top 6 Billed Actors / Cast
      const castList = Array.isArray(data.credits?.cast) ? data.credits.cast.slice(0, 6) : [];
      castList.forEach((person: any, idx: number) => {
        const pid = Number(person?.id);
        const pname = String(person?.name || "").trim();
        if (!Number.isFinite(pid) || !pname) return;
        const billingBoost = idx < 2 ? 1.35 : idx < 4 ? 1.0 : 0.65;
        const prev = actorScores.get(pid);
        actorScores.set(pid, {
          name: pname,
          score: (prev?.score || 0) + seed.weight * billingBoost,
        });
      });

      // Production Companies / Studios
      const companies = Array.isArray(data.production_companies)
        ? data.production_companies.slice(0, 4)
        : [];
      for (const comp of companies) {
        const compId = Number(comp?.id);
        const compName = String(comp?.name || "").trim();
        if (!Number.isFinite(compId) || !compName) continue;
        const prev = companyScores.get(compId);
        companyScores.set(compId, {
          name: compName,
          score: (prev?.score || 0) + seed.weight,
        });
      }

      // Direct TMDB Recommendations from this watched / favorited seed
      const recs = Array.isArray(data.recommendations?.results)
        ? data.recommendations.results.slice(0, 8)
        : [];
      recs.forEach((row: any, idx: number) => {
        const mType: "movie" | "tv" =
          row?.media_type === "tv" || seed.mediaType === "tv" ? "tv" : "movie";
        const mapped = mapTmdbRowToFeaturedItem(
          row,
          mType,
          `Because You Watched ${seed.title}`,
          true
        );
        const rankBonus = Math.max(0.5, 2.2 - idx * 0.2);
        upsertCandidate(mapped, seed.weight * 2.2 + rankBonus, "seed_rec", seed.title);
      });
    }
  }

  // Compute dynamic preferred rating floor & top signals
  const avgUserRating =
    seedRatings.length > 0
      ? seedRatings.reduce((a, b) => a + b, 0) / seedRatings.length
      : 7.0;
  const ratingFloor = Math.max(6.2, Math.min(7.5, Number((avgUserRating - 0.7).toFixed(1))));

  const topActorEntries = Array.from(actorScores.entries())
    .sort((a, b) => b[1].score - a[1].score)
    .slice(0, 4);
  const topCompanyEntries = Array.from(companyScores.entries())
    .sort((a, b) => b[1].score - a[1].score)
    .slice(0, 4);
  const topMovieGenres = Array.from(movieGenreScores.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([id]) => id);
  const topTvGenres = Array.from(tvGenreScores.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([id]) => id);

  const hasPersonalization =
    seeds.length > 0 ||
    topMovieGenres.length > 0 ||
    topTvGenres.length > 0;

  const certMovieParams =
    kidsLocked || userAge < 13
      ? "&certification_country=US&certification.lte=PG"
      : userAge < 17
        ? "&certification_country=US&certification.lte=PG-13"
        : "";
  const kidsTvExtra = kidsLocked || userAge < 13 ? "&with_genres=10751|16|10762" : "";

  // STEP 2: Parallel Multi-Signal Personalized Discovery + Fresh Recent Fallback
  const recentCutoff12m = getRecentCutoffIso(12);
  const recentCutoff6m = getRecentCutoffIso(6);

  const requests: Promise<void>[] = [];

  if (hasPersonalization) {
    // A. Movies by favorite Actors (pipe = OR match across top cast)
    if (topActorEntries.length > 0) {
      const castIds = topActorEntries.map(([id]) => id).join("|");
      const actorUrl = `${TMDB_BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&language=en-US&include_adult=false&sort_by=popularity.desc&vote_average.gte=${ratingFloor}&vote_count.gte=80&with_cast=${encodeURIComponent(
        castIds
      )}${certMovieParams}&page=1`;
      requests.push(
        safeFetchJson(actorUrl, signal).then((d) => {
          for (const row of (d?.results || []).slice(0, 10)) {
            upsertCandidate(
              mapTmdbRowToFeaturedItem(row, "movie", "For You • Favorite Cast", true),
              5.4,
              "cast"
            );
          }
        })
      );
    }

    // B. Movies & TV by favorite Production Companies / Studios
    if (topCompanyEntries.length > 0) {
      const compIds = topCompanyEntries.map(([id]) => id).join("|");
      const mvStudioUrl = `${TMDB_BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&language=en-US&include_adult=false&sort_by=popularity.desc&vote_average.gte=${ratingFloor}&vote_count.gte=80&with_companies=${encodeURIComponent(
        compIds
      )}${certMovieParams}&page=1`;
      const tvStudioUrl = `${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&language=en-US&include_adult=false&sort_by=popularity.desc&vote_average.gte=${ratingFloor}&vote_count.gte=50&with_companies=${encodeURIComponent(
        compIds
      )}${kidsTvExtra}&page=1`;
      requests.push(
        safeFetchJson(mvStudioUrl, signal).then((d) => {
          for (const row of (d?.results || []).slice(0, 8)) {
            upsertCandidate(
              mapTmdbRowToFeaturedItem(row, "movie", "For You • Favorite Studio", true),
              4.6,
              "studio"
            );
          }
        }),
        safeFetchJson(tvStudioUrl, signal).then((d) => {
          for (const row of (d?.results || []).slice(0, 8)) {
            upsertCandidate(
              mapTmdbRowToFeaturedItem(row, "tv", "For You • Favorite Studio", true),
              4.6,
              "studio"
            );
          }
        })
      );
    }

    // C. Movies & TV by Top Genres + User Rating Profile
    if (topMovieGenres.length > 0) {
      const mvGenreUrl = `${TMDB_BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&language=en-US&include_adult=false&sort_by=popularity.desc&vote_average.gte=${ratingFloor}&vote_count.gte=120&with_genres=${encodeURIComponent(
        topMovieGenres.join("|")
      )}${certMovieParams}&page=1`;
      requests.push(
        safeFetchJson(mvGenreUrl, signal).then((d) => {
          for (const row of (d?.results || []).slice(0, 12)) {
            upsertCandidate(
              mapTmdbRowToFeaturedItem(row, "movie", "For You • Top Genre Match", true),
              3.8,
              "genre"
            );
          }
        })
      );
    }

    if (topTvGenres.length > 0) {
      const tvGenreUrl = `${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&language=en-US&include_adult=false&sort_by=popularity.desc&vote_average.gte=${ratingFloor}&vote_count.gte=80&with_genres=${encodeURIComponent(
        topTvGenres.join("|")
      )}${kidsTvExtra}&page=1`;
      requests.push(
        safeFetchJson(tvGenreUrl, signal).then((d) => {
          for (const row of (d?.results || []).slice(0, 12)) {
            upsertCandidate(
              mapTmdbRowToFeaturedItem(row, "tv", "For You • Top Genre Match", true),
              3.8,
              "genre"
            );
          }
        })
      );
    }
  }

  // STEP 3: Recent Top-Liked Fallback Pool (In Theaters + Recent Top Movies + Just-Released TV)
  // Always fetched as low-weight backfill so new users get an elite showcase and existing users
  // never run dry if they watched most of their genre matches.
  const nowPlayingUrl = `${TMDB_BASE_URL}/movie/now_playing?api_key=${TMDB_API_KEY}&language=en-US&page=1`;
  const recentTopMoviesUrl = `${TMDB_BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&language=en-US&include_adult=false&sort_by=popularity.desc&primary_release_date.gte=${recentCutoff12m}&vote_average.gte=6.8&vote_count.gte=100${certMovieParams}&page=1`;
  const onTheAirTvUrl = `${TMDB_BASE_URL}/tv/on_the_air?api_key=${TMDB_API_KEY}&language=en-US&page=1`;
  const recentTopTvUrl = `${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&language=en-US&include_adult=false&sort_by=popularity.desc&first_air_date.gte=${recentCutoff6m}&vote_average.gte=6.8&vote_count.gte=40${kidsTvExtra}&page=1`;

  const fallbackWeight = hasPersonalization ? 1.4 : 4.2;

  requests.push(
    safeFetchJson(nowPlayingUrl, signal).then((d) => {
      for (const row of (d?.results || []).slice(0, 10)) {
        upsertCandidate(
          mapTmdbRowToFeaturedItem(row, "movie", "In Theaters • Top Pick", false),
          fallbackWeight + 0.6,
          "in_theaters"
        );
      }
    }),
    safeFetchJson(recentTopMoviesUrl, signal).then((d) => {
      for (const row of (d?.results || []).slice(0, 10)) {
        upsertCandidate(
          mapTmdbRowToFeaturedItem(row, "movie", "Top Liked Recent Movie", false),
          fallbackWeight,
          "recent_top"
        );
      }
    }),
    safeFetchJson(onTheAirTvUrl, signal).then((d) => {
      for (const row of (d?.results || []).slice(0, 10)) {
        upsertCandidate(
          mapTmdbRowToFeaturedItem(row, "tv", "Just Released TV • On Air", false),
          fallbackWeight + 0.6,
          "on_air"
        );
      }
    }),
    safeFetchJson(recentTopTvUrl, signal).then((d) => {
      for (const row of (d?.results || []).slice(0, 10)) {
        upsertCandidate(
          mapTmdbRowToFeaturedItem(row, "tv", "Top Liked New Series", false),
          fallbackWeight,
          "recent_top"
        );
      }
    })
  );

  await Promise.all(requests);

  // STEP 4: Final Scoring — Connect ALL Dots (Genre overlap + Rating Alignment + Multi-Signal Bonus + Recency)
  const finalizePool = (
    pool: Map<string, ScoredCandidate>,
    genreScoreMap: Map<number, number>
  ): FeaturedMediaItem[] => {
    const scored: { item: FeaturedMediaItem; finalScore: number }[] = [];
    const currentYear = new Date().getFullYear();

    for (const entry of pool.values()) {
      let score = entry.score;

      // Genre overlap scoring
      const gids = entry.item.genreIds || [];
      let genreBonus = 0;
      for (const gid of gids) {
        const w = genreScoreMap.get(gid) || 0;
        if (w > 0) genreBonus += Math.min(2.5, w * 0.45);
      }
      score += Math.min(5.0, genreBonus);

      // Rating quality & alignment with user's preferred rating tier
      const r = parseFloat(entry.item.rating || "0");
      if (r >= 6.0) {
        score += (r - 6.0) * 1.1;
        if (Math.abs(r - avgUserRating) <= 0.8) {
          score += 1.2;
        }
      }

      // Multi-dot convergence bonus (e.g. matches cast + studio + genre, or recommended by 2+ watched items!)
      const dotCount = entry.reasons.size + Math.max(0, entry.seedHits - 1);
      if (dotCount >= 2) {
        score += dotCount * 1.8;
      }

      // Freshness boost for recent releases
      const yr = parseInt(entry.item.year || "0", 10);
      if (yr >= currentYear - 1) score += 1.4;
      else if (yr >= currentYear - 3) score += 0.6;

      // Build human-readable match badge explaining why this title was chosen
      let matchReason = entry.item.matchReason || "Featured Pick";
      const hasCast = entry.reasons.has("cast");
      const hasStudio = entry.reasons.has("studio");
      const hasGenre = entry.reasons.has("genre") || genreBonus > 1.2;
      const hasSeedRec = entry.reasons.has("seed_rec");

      if (hasPersonalization) {
        if (hasCast && hasStudio) {
          matchReason = "For You • Cast & Studio Match";
        } else if (hasSeedRec && entry.seedTitle) {
          matchReason = `Because You Watched ${entry.seedTitle}`;
        } else if (hasCast && topActorEntries[0]) {
          matchReason = `For You • Cast & ${entry.item.genre || "Taste"} Match`;
        } else if (hasStudio && topCompanyEntries[0]) {
          matchReason = `For You • ${topCompanyEntries[0][1].name} & More`;
        } else if (hasGenre) {
          matchReason = `For You • ${entry.item.genre || "Top"} Pick`;
        }
      }

      scored.push({
        item: {
          ...entry.item,
          matchReason,
          isPersonalized:
            hasPersonalization &&
            (hasCast || hasStudio || hasSeedRec || hasGenre),
        },
        finalScore: score,
      });
    }

    return scored
      .sort((a, b) => b.finalScore - a.finalScore)
      .map((s) => s.item)
      .slice(0, 12);
  };

  const result: HomeFeaturedResult = {
    movies: finalizePool(movieCandidates, movieGenreScores),
    tvShows: finalizePool(tvCandidates, tvGenreScores),
    isPersonalized: hasPersonalization,
    seedCount: seeds.length,
    topActors: topActorEntries.map(([, v]) => v.name),
    topStudios: topCompanyEntries.map(([, v]) => v.name),
    fetchedAt: Date.now(),
  };

  memoryCache = { signature, result };
  if (typeof window !== "undefined") {
    try {
      sessionStorage.setItem(
        ENGINE_CACHE_KEY,
        JSON.stringify({ signature, result })
      );
    } catch {
      // ignore quota errors
    }
  }

  return result;
}

/**
 * Strictly enforces equally-spaced, comforting cadence with ZERO clumping:
 *  - Home: Movie → TV → Movie → TV → Sport (repeating cleanly!)
 *  - Movies / In Theaters: 100% Movies ONLY
 *  - TV Shows: TV Shows + TV Sports evenly spaced (TV → TV → Sport), ZERO movies
 *  - Sports On Demand: Sports ONLY
 */
export function buildBalancedFeaturedMix<TMedia, TSport>(params: {
  mode: "home" | "movies_only" | "tv_and_sports" | "sports_only";
  movies: TMedia[];
  tvShows: TMedia[];
  sports: TSport[];
  maxSlides?: number;
}): Array<
  | { bucket: "movie"; value: TMedia }
  | { bucket: "tv"; value: TMedia }
  | { bucket: "sport"; value: TSport }
> {
  const maxSlides = params.maxSlides ?? 15;
  const out: Array<
    | { bucket: "movie"; value: TMedia }
    | { bucket: "tv"; value: TMedia }
    | { bucket: "sport"; value: TSport }
  > = [];

  if (params.mode === "movies_only") {
    for (const m of params.movies.slice(0, maxSlides)) {
      out.push({ bucket: "movie", value: m });
    }
    return out;
  }

  if (params.mode === "sports_only") {
    for (const s of params.sports.slice(0, maxSlides)) {
      out.push({ bucket: "sport", value: s });
    }
    return out;
  }

  if (params.mode === "tv_and_sports") {
    // TV-appropriate content only: TV → TV → Sport → TV → TV → Sport
    let tIdx = 0;
    let sIdx = 0;
    const cadence: Array<"tv" | "sport"> = ["tv", "tv", "sport"];
    let step = 0;
    let guard = 0;
    while (out.length < maxSlides && guard < 100) {
      guard++;
      const slot = cadence[step % cadence.length];
      step++;
      if (slot === "tv" && tIdx < params.tvShows.length) {
        out.push({ bucket: "tv", value: params.tvShows[tIdx++] });
      } else if (slot === "sport" && sIdx < params.sports.length) {
        out.push({ bucket: "sport", value: params.sports[sIdx++] });
      } else if (tIdx < params.tvShows.length) {
        out.push({ bucket: "tv", value: params.tvShows[tIdx++] });
      } else if (sIdx < params.sports.length) {
        out.push({ bucket: "sport", value: params.sports[sIdx++] });
      } else {
        break;
      }
    }
    return out;
  }

  // HOME MODE: Strict equally-spaced repeating cadence:
  // Movie → TV → Movie → TV → Sport (or Movie → TV → Movie → TV when no sports)
  let mIdx = 0;
  let tIdx = 0;
  let sIdx = 0;
  const cadence: Array<"movie" | "tv" | "sport"> =
    params.sports.length > 0
      ? ["movie", "tv", "movie", "tv", "sport"]
      : ["movie", "tv"];

  let step = 0;
  let guard = 0;
  while (out.length < maxSlides && guard < 120) {
    guard++;
    const desired = cadence[step % cadence.length];
    step++;

    if (desired === "movie" && mIdx < params.movies.length) {
      out.push({ bucket: "movie", value: params.movies[mIdx++] });
      continue;
    }
    if (desired === "tv" && tIdx < params.tvShows.length) {
      out.push({ bucket: "tv", value: params.tvShows[tIdx++] });
      continue;
    }
    if (desired === "sport" && sIdx < params.sports.length) {
      out.push({ bucket: "sport", value: params.sports[sIdx++] });
      continue;
    }

    // Graceful fallback only if one bucket ran dry (still alternating remaining buckets!)
    const lastBucket = out.length > 0 ? out[out.length - 1].bucket : null;
    if (lastBucket !== "movie" && mIdx < params.movies.length) {
      out.push({ bucket: "movie", value: params.movies[mIdx++] });
    } else if (lastBucket !== "tv" && tIdx < params.tvShows.length) {
      out.push({ bucket: "tv", value: params.tvShows[tIdx++] });
    } else if (lastBucket !== "sport" && sIdx < params.sports.length) {
      out.push({ bucket: "sport", value: params.sports[sIdx++] });
    } else if (mIdx < params.movies.length) {
      out.push({ bucket: "movie", value: params.movies[mIdx++] });
    } else if (tIdx < params.tvShows.length) {
      out.push({ bucket: "tv", value: params.tvShows[tIdx++] });
    } else if (sIdx < params.sports.length) {
      out.push({ bucket: "sport", value: params.sports[sIdx++] });
    } else {
      break;
    }
  }

  return out;
}
