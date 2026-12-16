// src/lib/onboarding-taste.ts
/**
 * ============================================================================
 * RABBiT TV — ACCOUNT REGISTRATION MASCOT, MOVIE CLUB / MESSENGER HANDLE
 *             & OPTIONAL TASTE SEEDER (MOVIES, TV SHOWS, SPORTS & GENRES)
 * ============================================================================
 * Shared cleanly by BOTH Native APK (`ActivationModal.tsx`) and Web (`WebAuthGate.tsx`).
 * - Enforces required custom mascot selection (no default pre-selected).
 * - Enforces age-gated unified social handle:
 *     • Age < 13: Hidden (Kids safe)
 *     • Age 13–15: Movie Club Name (Required)
 *     • Age 16+: Movie Club & Messenger Name (Required)
 * - Optional taste seeder populates Watch History, Favorites (for Smart Suggestions),
 *   Sports Affinity (for Live Sports & Sports On Demand), and Movie Club / Member
 *   Public Profile before the user even enters the home screen.
 * - Saved under `rabtv_onboarding_taste_v1` & `rabtv_movie_club_handle_v1` so Cloud
 *   Sync automatically carries everything across APK and Web logins.
 */

import { setActiveMascotBadge } from "@/lib/mascots";
import { snapshotActiveProfile } from "@/lib/profiles";
import { isAllowedForAge } from "@/lib/settings";
import { validatePublicHandle } from "@/lib/content-moderation";
import { saveWatchProgress } from "@/lib/watch-history";
import { isInFavorites, toggleFavorite } from "@/lib/storage";
import {
  LIVE_SPORT_CATEGORIES,
  recordSportWatch,
  type LiveSportCategoryId,
} from "@/lib/sports-hub";
import { syncUnifiedProfileToMovieClub } from "@/lib/community-service";
import {
  saveMyMemberPublicProfile,
  FAVORITE_GENRE_OPTIONS,
} from "@/lib/member-profiles";
import { getMyChatIdentity } from "@/lib/user-chat-service";
import { triggerManualCloudSyncNow } from "@/lib/cloud-profile-sync";
import type { MediaItem } from "@/lib/tmdb-scraper";

export const MIN_MOVIE_CLUB_AGE = 13;
export const MIN_MESSENGER_AGE = 16;

export const ONBOARDING_TASTE_STORAGE_KEY = "rabtv_onboarding_taste_v1";
export const MOVIE_CLUB_HANDLE_STORAGE_KEY = "rabtv_movie_club_handle_v1";

const TMDB_API_KEY =
  ((import.meta as any).env?.VITE_TMDB_API_KEY as string) || "";
const TMDB_BASE_URL = "https://api.themoviedb.org/3";

export type StarterGenreBucket =
  | "Thriller"
  | "Horror"
  | "Comedy"
  | "Family"
  | "Animation"
  | "Action"
  | "Sci-Fi"
  | "Drama";

export interface OnboardingTasteTitle {
  /** Numeric TMDB ID when matched, or "custom-<slug>" for offline manual entries */
  id: string;
  mediaType: "movie" | "tv";
  title: string;
  year?: string;
  bucket: StarterGenreBucket;
  genreIds: number[];
  certification: string;
  posterPath?: string | null;
  isCustomTyped?: boolean;
}

export interface OnboardingTasteDraft {
  selectedMovies: OnboardingTasteTitle[];
  selectedShows: OnboardingTasteTitle[];
  selectedSports: LiveSportCategoryId[];
  selectedGenres: string[];
}

export const EMPTY_ONBOARDING_TASTE_DRAFT: OnboardingTasteDraft = {
  selectedMovies: [],
  selectedShows: [],
  selectedSports: [],
  selectedGenres: [],
};

// Map starter buckets to official TMDB genre IDs for custom typed titles
const BUCKET_TO_TMDB_GENRE_IDS: Record<StarterGenreBucket, number[]> = {
  Thriller: [53, 9648],
  Horror: [27, 53],
  Comedy: [35],
  Family: [10751, 12],
  Animation: [16, 10751],
  Action: [28, 12],
  "Sci-Fi": [878, 12],
  Drama: [18, 80],
};

// Curated starter Movies with verified TMDB IDs, genreIds & MPAA ratings
export const STARTER_MOVIES: OnboardingTasteTitle[] = [
  // Thriller
  { id: "27205", mediaType: "movie", title: "Inception", year: "2010", bucket: "Thriller", genreIds: [28, 878, 53], certification: "PG-13" },
  { id: "11324", mediaType: "movie", title: "Shutter Island", year: "2010", bucket: "Thriller", genreIds: [18, 53, 9648], certification: "R" },
  { id: "546554", mediaType: "movie", title: "Knives Out", year: "2019", bucket: "Thriller", genreIds: [35, 80, 9648, 53], certification: "PG-13" },
  { id: "447332", mediaType: "movie", title: "A Quiet Place", year: "2018", bucket: "Thriller", genreIds: [27, 18, 878, 53], certification: "PG-13" },
  // Horror
  { id: "138843", mediaType: "movie", title: "The Conjuring", year: "2013", bucket: "Horror", genreIds: [27, 53], certification: "R" },
  { id: "419430", mediaType: "movie", title: "Get Out", year: "2017", bucket: "Horror", genreIds: [9648, 53, 27], certification: "R" },
  { id: "346364", mediaType: "movie", title: "It", year: "2017", bucket: "Horror", genreIds: [27, 14], certification: "R" },
  { id: "4232", mediaType: "movie", title: "Scream", year: "1996", bucket: "Horror", genreIds: [80, 27, 9648], certification: "R" },
  // Comedy
  { id: "18785", mediaType: "movie", title: "The Hangover", year: "2009", bucket: "Comedy", genreIds: [35], certification: "R" },
  { id: "8363", mediaType: "movie", title: "Superbad", year: "2007", bucket: "Comedy", genreIds: [35], certification: "R" },
  { id: "620", mediaType: "movie", title: "Ghostbusters", year: "1984", bucket: "Comedy", genreIds: [35, 14], certification: "PG" },
  { id: "10719", mediaType: "movie", title: "Elf", year: "2003", bucket: "Comedy", genreIds: [35, 10751, 14], certification: "PG" },
  // Family
  { id: "771", mediaType: "movie", title: "Home Alone", year: "1990", bucket: "Family", genreIds: [35, 10751], certification: "PG" },
  { id: "671", mediaType: "movie", title: "Harry Potter and the Sorcerer's Stone", year: "2001", bucket: "Family", genreIds: [12, 14, 10751], certification: "PG" },
  { id: "116149", mediaType: "movie", title: "Paddington", year: "2014", bucket: "Family", genreIds: [35, 12, 10751], certification: "PG" },
  { id: "8844", mediaType: "movie", title: "Jumanji", year: "1995", bucket: "Family", genreIds: [12, 14, 10751], certification: "PG" },
  // Animation
  { id: "324857", mediaType: "movie", title: "Spider-Man: Into the Spider-Verse", year: "2018", bucket: "Animation", genreIds: [16, 28, 12, 878], certification: "PG" },
  { id: "808", mediaType: "movie", title: "Shrek", year: "2001", bucket: "Animation", genreIds: [16, 35, 14, 12, 10751], certification: "PG" },
  { id: "862", mediaType: "movie", title: "Toy Story", year: "1995", bucket: "Animation", genreIds: [16, 12, 10751, 35], certification: "G" },
  { id: "9806", mediaType: "movie", title: "The Incredibles", year: "2004", bucket: "Animation", genreIds: [28, 12, 16, 10751], certification: "PG" },
  // Action
  { id: "155", mediaType: "movie", title: "The Dark Knight", year: "2008", bucket: "Action", genreIds: [18, 28, 80, 53], certification: "PG-13" },
  { id: "245891", mediaType: "movie", title: "John Wick", year: "2014", bucket: "Action", genreIds: [28, 53], certification: "R" },
  { id: "361743", mediaType: "movie", title: "Top Gun: Maverick", year: "2022", bucket: "Action", genreIds: [28, 18], certification: "PG-13" },
  // Sci-Fi
  { id: "157336", mediaType: "movie", title: "Interstellar", year: "2014", bucket: "Sci-Fi", genreIds: [12, 18, 878], certification: "PG-13" },
  { id: "603", mediaType: "movie", title: "The Matrix", year: "1999", bucket: "Sci-Fi", genreIds: [28, 878], certification: "R" },
  { id: "329", mediaType: "movie", title: "Jurassic Park", year: "1993", bucket: "Sci-Fi", genreIds: [12, 878], certification: "PG-13" },
  // Drama
  { id: "278", mediaType: "movie", title: "The Shawshank Redemption", year: "1994", bucket: "Drama", genreIds: [18, 80], certification: "R" },
  { id: "13", mediaType: "movie", title: "Forrest Gump", year: "1994", bucket: "Drama", genreIds: [35, 18, 10749], certification: "PG-13" },
];

// Curated starter TV Shows with verified TMDB IDs, genreIds & TV ratings
export const STARTER_TV_SHOWS: OnboardingTasteTitle[] = [
  // Thriller / Crime
  { id: "1396", mediaType: "tv", title: "Breaking Bad", year: "2008", bucket: "Thriller", genreIds: [18, 80], certification: "TV-MA" },
  { id: "66732", mediaType: "tv", title: "Stranger Things", year: "2016", bucket: "Sci-Fi", genreIds: [18, 10765, 9648], certification: "TV-14" },
  { id: "95396", mediaType: "tv", title: "Severance", year: "2022", bucket: "Thriller", genreIds: [18, 9648, 10765], certification: "TV-MA" },
  { id: "60574", mediaType: "tv", title: "Peaky Blinders", year: "2013", bucket: "Drama", genreIds: [18, 80], certification: "TV-MA" },
  // Horror / Sci-Fi / Action
  { id: "100088", mediaType: "tv", title: "The Last of Us", year: "2023", bucket: "Horror", genreIds: [18, 10765, 10759], certification: "TV-MA" },
  { id: "106379", mediaType: "tv", title: "Fallout", year: "2024", bucket: "Sci-Fi", genreIds: [10759, 10765, 18], certification: "TV-MA" },
  { id: "1402", mediaType: "tv", title: "The Walking Dead", year: "2010", bucket: "Horror", genreIds: [10759, 18, 10765], certification: "TV-MA" },
  { id: "82856", mediaType: "tv", title: "The Mandalorian", year: "2019", bucket: "Action", genreIds: [10765, 10759, 18], certification: "TV-14" },
  { id: "119051", mediaType: "tv", title: "Wednesday", year: "2022", bucket: "Thriller", genreIds: [10765, 9648, 35], certification: "TV-14" },
  // Comedy
  { id: "2316", mediaType: "tv", title: "The Office", year: "2005", bucket: "Comedy", genreIds: [35], certification: "TV-14" },
  { id: "48891", mediaType: "tv", title: "Brooklyn Nine-Nine", year: "2013", bucket: "Comedy", genreIds: [35, 80], certification: "TV-14" },
  { id: "97546", mediaType: "tv", title: "Ted Lasso", year: "2020", bucket: "Comedy", genreIds: [35, 18], certification: "TV-MA" },
  { id: "1668", mediaType: "tv", title: "Friends", year: "1994", bucket: "Comedy", genreIds: [35], certification: "TV-14" },
  // Family & Animation
  { id: "82728", mediaType: "tv", title: "Bluey", year: "2018", bucket: "Family", genreIds: [16, 10751, 10762], certification: "TV-Y" },
  { id: "246", mediaType: "tv", title: "Avatar: The Last Airbender", year: "2005", bucket: "Animation", genreIds: [16, 10759, 10765, 10751], certification: "TV-Y7" },
  { id: "40075", mediaType: "tv", title: "Gravity Falls", year: "2012", bucket: "Animation", genreIds: [16, 35, 9648, 10765, 10762], certification: "TV-Y7" },
  { id: "387", mediaType: "tv", title: "SpongeBob SquarePants", year: "1999", bucket: "Animation", genreIds: [16, 35, 10751, 10762], certification: "TV-Y7" },
  { id: "456", mediaType: "tv", title: "The Simpsons", year: "1989", bucket: "Animation", genreIds: [10751, 16, 35], certification: "TV-PG" },
  { id: "60625", mediaType: "tv", title: "Rick and Morty", year: "2013", bucket: "Animation", genreIds: [16, 35, 10765, 10759], certification: "TV-MA" },
];

export function getStarterMoviesForAge(age: number | null): OnboardingTasteTitle[] {
  const effectiveAge =
    typeof age === "number" && Number.isFinite(age) && age >= 1 ? age : 18;
  return STARTER_MOVIES.filter((item) =>
    isAllowedForAge(item.certification, item.bucket, effectiveAge)
  );
}

export function getStarterShowsForAge(age: number | null): OnboardingTasteTitle[] {
  const effectiveAge =
    typeof age === "number" && Number.isFinite(age) && age >= 1 ? age : 18;
  return STARTER_TV_SHOWS.filter((item) =>
    isAllowedForAge(item.certification, item.bucket, effectiveAge)
  );
}

export function getGenresForAge(age: number | null): string[] {
  const effectiveAge =
    typeof age === "number" && Number.isFinite(age) && age >= 1 ? age : 18;
  return Array.from(FAVORITE_GENRE_OPTIONS).filter((genre) => {
    if (effectiveAge < 13 && (genre === "Horror" || genre === "Crime" || genre === "Thriller")) {
      return false;
    }
    if (effectiveAge < 16 && genre === "Horror") {
      return false;
    }
    return true;
  });
}

function mapGenreIdsToBucket(genreIds: number[]): StarterGenreBucket {
  if (genreIds.includes(27)) return "Horror";
  if (genreIds.includes(16)) return "Animation";
  if (genreIds.includes(10751) || genreIds.includes(10762)) return "Family";
  if (genreIds.includes(35)) return "Comedy";
  if (genreIds.includes(53) || genreIds.includes(9648)) return "Thriller";
  if (genreIds.includes(878) || genreIds.includes(10765)) return "Sci-Fi";
  if (genreIds.includes(28) || genreIds.includes(10759)) return "Action";
  return "Drama";
}

/**
 * Live TMDB search for the optional onboarding taste picker.
 * Fails gracefully to an empty array if offline or no TMDB key is configured.
 */
export async function searchTmdbOnboardingTitles(
  query: string,
  mediaType: "movie" | "tv",
  age: number | null,
  signal?: AbortSignal
): Promise<OnboardingTasteTitle[]> {
  const clean = String(query || "").trim();
  if (clean.length < 2 || !TMDB_API_KEY) return [];

  const effectiveAge =
    typeof age === "number" && Number.isFinite(age) && age >= 1 ? age : 18;

  try {
    const url = `${TMDB_BASE_URL}/search/${mediaType}?api_key=${encodeURIComponent(
      TMDB_API_KEY
    )}&query=${encodeURIComponent(clean)}&include_adult=false&page=1`;
    const resp = await fetch(url, { signal });
    if (!resp.ok) return [];
    const data = await resp.json();
    const rows = Array.isArray(data?.results) ? data.results : [];

    const out: OnboardingTasteTitle[] = [];
    for (const row of rows.slice(0, 8)) {
      const title = String(row.title || row.name || "").trim();
      if (!title || !row.id) continue;
      const genreIds: number[] = Array.isArray(row.genre_ids)
        ? row.genre_ids.filter((n: unknown) => typeof n === "number")
        : [];
      const bucket = mapGenreIdsToBucket(genreIds);
      const inferredCert =
        row.adult === true
          ? "R"
          : genreIds.includes(27)
            ? "R"
            : genreIds.includes(10751) || genreIds.includes(16)
              ? "PG"
              : "PG-13";
      if (!isAllowedForAge(inferredCert, bucket, effectiveAge)) continue;

      const rawDate = String(row.release_date || row.first_air_date || "");
      out.push({
        id: String(row.id),
        mediaType,
        title,
        year: rawDate ? rawDate.slice(0, 4) : undefined,
        bucket,
        genreIds,
        certification: inferredCert,
        posterPath:
          typeof row.poster_path === "string" && row.poster_path.startsWith("/")
            ? row.poster_path
            : null,
      });
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Allows a user to manually add ANY movie or TV show they typed even when offline.
 */
export function createCustomTasteTitle(
  rawTitle: string,
  mediaType: "movie" | "tv",
  bucket: StarterGenreBucket = "Drama"
): OnboardingTasteTitle | null {
  const clean = String(rawTitle || "")
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 70);
  if (clean.length < 2) return null;

  const slug = clean
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);

  return {
    id: `custom-${mediaType}-${slug || Date.now()}`,
    mediaType,
    title: clean,
    bucket,
    genreIds: BUCKET_TO_TMDB_GENRE_IDS[bucket] || [18],
    certification: bucket === "Horror" ? "R" : "PG-13",
    posterPath: null,
    isCustomTyped: true,
  };
}

/**
 * Validates required registration additions:
 *  - Custom mascot image MUST be picked (unless Admin re-login).
 *  - Age 13–15: Movie Club Name is required and moderated.
 *  - Age 16+: Movie Club & Messenger Name is required and moderated.
 */
export function validateOnboardingRegistration(input: {
  age: number;
  selectedMascot: string;
  clubHandle: string;
  isAdminBypass?: boolean;
}): {
  ok: boolean;
  mascotError?: string;
  handleError?: string;
  cleanHandle: string;
} {
  if (input.isAdminBypass) {
    return { ok: true, cleanHandle: input.clubHandle.trim() };
  }

  if (!String(input.selectedMascot || "").trim()) {
    return {
      ok: false,
      mascotError: "⚠️ Please choose a mascot image for your account before continuing.",
      cleanHandle: "",
    };
  }

  if (input.age >= MIN_MOVIE_CLUB_AGE) {
    const check = validatePublicHandle(input.clubHandle);
    if (!check.ok) {
      const label =
        input.age >= MIN_MESSENGER_AGE
          ? "Movie Club & Messenger Name"
          : "Movie Club Name";
      return {
        ok: false,
        handleError: `⚠️ ${label}: ${check.error || "Please pick a valid 3–20 character name."}`,
        cleanHandle: check.cleanHandle,
      };
    }
    return { ok: true, cleanHandle: check.cleanHandle };
  }

  return { ok: true, cleanHandle: "" };
}

/**
 * Seeds the new user's account right upon registration / activation:
 *  1. Saves chosen Mascot image.
 *  2. Saves & syncs Movie Club / Messenger handle (for ages 13+ / 16+).
 *  3. Seeds Watch History & Favorites so Smart Suggestions immediately knows their taste.
 *  4. Seeds Sports Affinity so Live Sports Arena & Sports On Demand personalize immediately.
 *  5. Saves `rabtv_onboarding_taste_v1` & triggers Cloud Sync.
 */
export function applyOnboardingProfileAndTaste(input: {
  age: number;
  selectedMascot: string;
  clubHandle: string;
  taste: OnboardingTasteDraft;
  preserveExistingPrefs?: boolean;
}): void {
  if (typeof window === "undefined") return;

  // 1. Apply chosen mascot & mark one-time mascot prompt complete so it never re-prompts
  if (input.selectedMascot && input.selectedMascot.trim()) {
    setActiveMascotBadge(input.selectedMascot.trim());
    try {
      localStorage.setItem("rabtv_mascot_featured_chosen_v1", "true");
    } catch {
      // ignore
    }
  }

  if (input.preserveExistingPrefs) {
    return;
  }

  // 2. Save unified Movie Club / Messenger Name for eligible ages (13+ Movie Club, 16+ Messenger)
  const cleanHandle =
    input.age >= MIN_MOVIE_CLUB_AGE
      ? validatePublicHandle(input.clubHandle).cleanHandle
      : "";

  if (cleanHandle && cleanHandle.length >= 3) {
    try {
      localStorage.setItem(MOVIE_CLUB_HANDLE_STORAGE_KEY, cleanHandle);
    } catch {
      // ignore
    }

    // Seed Movie Club public profile cleanly (skip duplicate member-profile write when step 6 runs)
    void syncUnifiedProfileToMovieClub({
      displayName: cleanHandle,
      showWatchActivity: true,
      skipMemberProfileMirror: input.age >= MIN_MESSENGER_AGE,
    }).catch(() => {});
  }

  // 3. Seed Movies & TV Shows into Watch History + Favorites (powers Smart Suggestions immediately!)
  const allTitles = [
    ...(input.taste.selectedMovies || []),
    ...(input.taste.selectedShows || []),
  ];

  for (const item of allTitles) {
    const isRealTmdbId = /^\d+$/.test(item.id);
    const fullImage = item.posterPath
      ? `https://image.tmdb.org/t/p/w500${item.posterPath}`
      : "";

    if (isRealTmdbId) {
      saveWatchProgress({
        id: `${item.mediaType}-${item.id}`,
        mediaId: item.id,
        title: item.title,
        mediaType: item.mediaType,
        posterPath: item.posterPath || null,
        image: fullImage || null,
        progressPercent: 100,
        confirmedCompleted: true,
        completed: true,
        genreIds: item.genreIds,
      });

      const favItem: MediaItem = {
        id: `${item.mediaType}-${item.id}`,
        title: item.title,
        description: "",
        image: fullImage,
        href: `/details?id=${item.id}&type=${item.mediaType}`,
        genre: item.bucket,
        year: item.year,
        mediaType: item.mediaType,
        genreIds: item.genreIds,
        certification: item.certification,
      };
      if (!isInFavorites(favItem.id)) {
        toggleFavorite(favItem);
      }
    }
  }

  // 4. Seed Sports Affinity so Live Sports Hub & Sports On Demand prioritize their leagues
  for (const sportId of input.taste.selectedSports || []) {
    const meta = LIVE_SPORT_CATEGORIES.find((c) => c.id === sportId);
    recordSportWatch(sportId, 6, meta?.shortLabel || sportId);
  }

  // 5. Persist structured onboarding taste profile (auto-synced to Cloud via rabtv_ prefix)
  const tastePayload = {
    version: 1,
    savedAt: Date.now(),
    clubHandle: cleanHandle,
    movies: (input.taste.selectedMovies || []).map((m) => ({
      id: m.id,
      title: m.title,
      bucket: m.bucket,
      genreIds: m.genreIds,
      isCustomTyped: Boolean(m.isCustomTyped),
    })),
    shows: (input.taste.selectedShows || []).map((s) => ({
      id: s.id,
      title: s.title,
      bucket: s.bucket,
      genreIds: s.genreIds,
      isCustomTyped: Boolean(s.isCustomTyped),
    })),
    sports: input.taste.selectedSports || [],
    genres: input.taste.selectedGenres || [],
  };

  try {
    localStorage.setItem(
      ONBOARDING_TASTE_STORAGE_KEY,
      JSON.stringify(tastePayload)
    );
  } catch {
    // ignore
  }

  // 6. Populate 16+ Messenger / Member Public Profile with handle + favorite genres/movie/show
  if (input.age >= MIN_MESSENGER_AGE && cleanHandle) {
    const myChat = getMyChatIdentity();
    const derivedGenres = Array.from(
      new Set([
        ...(input.taste.selectedGenres || []),
        ...(input.taste.selectedMovies || []).map((m) => m.bucket),
        ...(input.taste.selectedShows || []).map((s) => s.bucket),
        ...((input.taste.selectedSports || []).length > 0 ? ["Sports"] : []),
      ])
    ).slice(0, 6);

    void saveMyMemberPublicProfile(
      {
        userId: myChat.userId,
        displayName: cleanHandle,
        mascot: input.selectedMascot || myChat.mascot,
      },
      {
        favoriteGenres: derivedGenres,
        favoriteMovie: input.taste.selectedMovies?.[0]?.title || undefined,
        favoriteShow: input.taste.selectedShows?.[0]?.title || undefined,
      }
    ).catch(() => {});
  }

  try {
    snapshotActiveProfile();
  } catch {
    // ignore
  }
  void Promise.resolve(triggerManualCloudSyncNow()).catch(() => {});
}