// src/components/home/home-constants.ts
import type { MediaItem } from "@/lib/tmdb-scraper";
import { resolveRepoAsset } from "@/lib/assets";
import type { AppTheme } from "@/lib/settings";
import type { PersonalizedSportsCarouselBundle } from "@/lib/sports-hub";

export const navTabs = [
  "Home",
  "TV Shows",
  "Movies",
  "Live TV & Sports",
  "Sports On Demand",
  "Movie Club",
  "In Theaters",
  "My List",
] as const;
export type NavTab = (typeof navTabs)[number];

export const genreCategories = [
  "Trending",
  "Action",
  "Drama",
  "Comedy",
  "Sci-Fi",
  "Horror",
  "Thriller",
  "Animation",
  "Documentary",
];

export const providerCategories = [
  "All (Default)",
  "Netflix",
  "Prime",
  "Disney+",
] as const;

export type CatalogSortMode = "featured" | "rating" | "newest" | "az";
export type MoodPresetId =
  | "none"
  | "hot"
  | "top_rated"
  | "fresh"
  | "classics"
  | "feel_good"
  | "mind_benders";

export interface MoodPresetSpec {
  id: MoodPresetId;
  label: string;
  icon: string;
  description: string;
  tmdbParams: Record<string, string>;
}

export const MOOD_PRESETS: MoodPresetSpec[] = [
  {
    id: "none",
    label: "Standard Feed",
    icon: "📺",
    description: "Your regular catalog view",
    tmdbParams: {},
  },
  {
    id: "hot",
    label: "Tonight's Hot",
    icon: "🔥",
    description: "Trending crowd-pleasers blowing up right now",
    tmdbParams: { sort_by: "popularity.desc", "vote_average.gte": "6.5", "vote_count.gte": "150" },
  },
  {
    id: "top_rated",
    label: "Top Rated 7.5+",
    icon: "🏆",
    description: "Critically acclaimed hits rated 7.5 and up",
    tmdbParams: { sort_by: "vote_average.desc", "vote_average.gte": "7.5", "vote_count.gte": "400" },
  },
  {
    id: "fresh",
    label: "Fresh Releases",
    icon: "🆕",
    description: "Recent releases from the past 2 years",
    tmdbParams: {
      sort_by: "primary_release_date.desc",
      "primary_release_date.gte": `${new Date().getFullYear() - 2}-01-01`,
      "vote_count.gte": "30",
    },
  },
  {
    id: "classics",
    label: "80s & 90s Classics",
    icon: "📼",
    description: "Retro legends from 1980–1999",
    tmdbParams: {
      sort_by: "popularity.desc",
      "primary_release_date.gte": "1980-01-01",
      "primary_release_date.lte": "1999-12-31",
      "vote_average.gte": "6.8",
      "vote_count.gte": "250",
    },
  },
  {
    id: "feel_good",
    label: "Feel-Good",
    icon: "🍿",
    description: "Comedies, adventures & easy-watch favorites",
    tmdbParams: {
      with_genres: "35,12,10751",
      sort_by: "popularity.desc",
      "vote_average.gte": "6.5",
      "vote_count.gte": "150",
    },
  },
  {
    id: "mind_benders",
    label: "Mind-Benders",
    icon: "🧠",
    description: "Sci-fi, mystery & twist-heavy thrillers",
    tmdbParams: {
      with_genres: "878,9648,53",
      sort_by: "vote_average.desc",
      "vote_average.gte": "7.0",
      "vote_count.gte": "300",
    },
  },
];

export interface MovieNightVibe {
  id: string;
  label: string;
  icon: string;
  genres: string;
  tagline: string;
}

export const MOVIE_NIGHT_VIBES: MovieNightVibe[] = [
  { id: "action", label: "Action & Adrenaline", icon: "💥", genres: "28,12", tagline: "Explosive blockbusters & high-stakes thrills" },
  { id: "comedy", label: "Laugh Out Loud", icon: "😂", genres: "35", tagline: "Crowd-pleasing comedies & buddy classics" },
  { id: "horror", label: "Late-Night Chills", icon: "👻", genres: "27,53", tagline: "Edge-of-your-seat scares & suspense" },
  { id: "scifi", label: "Sci-Fi & Mystery", icon: "🛸", genres: "878,9648", tagline: "Big worlds, plot twists & smart thrillers" },
  { id: "date", label: "Date Night", icon: "❤️", genres: "10749,18,35", tagline: "Charming romance, sharp drama & feel-good picks" },
  { id: "family", label: "Family Popcorn", icon: "👪", genres: "10751,16,12", tagline: "All-ages animated & adventure hits" },
  { id: "crime", label: "Crime & Heists", icon: "🕵️", genres: "80,53", tagline: "Gritty thrillers, mob sagas & clever capers" },
  { id: "wild", label: "Anything Great", icon: "🎲", genres: "", tagline: "Top-rated crowd-pleasers across every genre" },
];

export const GENRE_NAME_TO_TMDB_MOVIE: Record<string, number> = {
  Action: 28,
  Drama: 18,
  Comedy: 35,
  "Sci-Fi": 878,
  Horror: 27,
  Thriller: 53,
  Animation: 16,
  Documentary: 99,
};

export const GENRE_NAME_TO_TMDB_TV: Record<string, number> = {
  Action: 10759,
  Drama: 18,
  Comedy: 35,
  "Sci-Fi": 10765,
  Horror: 9648,
  Thriller: 9648,
  Animation: 16,
  Documentary: 99,
};

export const PROVIDER_TO_TMDB_ID: Record<string, string> = {
  Netflix: "8",
  Prime: "9",
  "Disney+": "337",
};

export const IMG_IDX_PILL_ACTIVE = resolveRepoAsset(
  "rabbit-tv-pill-active-crimson.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-active-crimson.jpg"
);
export const IMG_IDX_PILL_INACTIVE = resolveRepoAsset(
  "rabbit-tv-pill-inactive-dark.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-inactive-dark.jpg"
);
export const IMG_IDX_TOP_TRAY = resolveRepoAsset(
  "rabbit-tv-livetv-top-tray-bg.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-top-tray-bg.jpg"
);
export const IMG_IDX_CATALOG_VAULT = resolveRepoAsset(
  "rabbit-tv-livetv-catalog-vault-bg.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-catalog-vault-bg.jpg"
);
export const IMG_IDX_BROWSE_SHEET = resolveRepoAsset(
  "rabbit-tv-livetv-browse-sheet-bg.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-browse-sheet-bg.jpg"
);
export const IMG_IDX_SECTION_BANNER = resolveRepoAsset(
  "rabbit-tv-livetv-section-banner.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-section-banner.jpg"
);
export const IMG_IDX_PLAY_BTN = resolveRepoAsset(
  "rabbit-tv-button-play-primary.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-play-primary.jpg"
);
export const IMG_IDX_DETAILS_PANEL_BG = resolveRepoAsset(
  "rabbit-tv-details-panel-background.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-details-panel-background.jpg"
);
export const IMG_IDX_BTN_IDLE = resolveRepoAsset(
  "rabbit-tv-player-button-action-idle.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-button-action-idle.jpg"
);
export const IMG_IDX_BTN_ACTIVE = resolveRepoAsset(
  "rabbit-tv-player-button-action-active.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-button-action-active.jpg"
);

export const MY_LIST_STORAGE_KEY = "rabtv_my_list";
export const FAVORITES_STORAGE_KEY = "rabtv_favorites";
export const TMDB_API_KEY = import.meta.env.VITE_TMDB_API_KEY as string;
export const TMDB_BASE_URL = "https://api.themoviedb.org/3/";

export interface QuickPreviewDetails {
  runtimeLabel?: string;
  genres: string[];
  cast: string[];
  trailerKey?: string;
  tagline?: string;
  overview: string;
}

export type HeroCarouselSlide =
  | { kind: "media"; key: string; item: MediaItem & { matchReason?: string } }
  | {
      kind: "live_sport";
      key: string;
      match: PersonalizedSportsCarouselBundle["liveMatches"][number];
    }
  | {
      kind: "sports_ondemand";
      key: string;
      item: PersonalizedSportsCarouselBundle["onDemandItems"][number];
    };

export interface IndexThemeStyles {
  bg: string;
  cardGradient: string;
  btnActive: string;
  accentText: string;
  borderGlow: string;
}

export function getIndexThemeStyles(appTheme: AppTheme): IndexThemeStyles {
  const map: Record<AppTheme, IndexThemeStyles> = {
    violet: {
      bg: "bg-gradient-to-br from-slate-950/70 via-purple-950/35 to-slate-950/80",
      cardGradient: "from-purple-950/80 via-slate-900 to-indigo-950/80",
      btnActive:
        "bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 text-white shadow-lg shadow-violet-600/30",
      accentText: "text-violet-300",
      borderGlow: "border-violet-500/35",
    },
    red: {
      bg: "bg-gradient-to-br from-zinc-950/70 via-red-950/35 to-black/80",
      cardGradient: "from-red-950/80 via-zinc-900 to-neutral-950",
      btnActive:
        "bg-gradient-to-r from-red-600 via-rose-600 to-orange-600 text-white shadow-lg shadow-red-600/30",
      accentText: "text-red-400",
      borderGlow: "border-red-500/35",
    },
    midnight: {
      bg: "bg-gradient-to-br from-slate-950/70 via-blue-950/35 to-slate-950/80",
      cardGradient: "from-blue-950/80 via-slate-900 to-sky-950/80",
      btnActive:
        "bg-gradient-to-r from-blue-600 via-cyan-600 to-sky-600 text-white shadow-lg shadow-blue-600/30",
      accentText: "text-sky-300",
      borderGlow: "border-sky-500/35",
    },
    emerald: {
      bg: "bg-gradient-to-br from-slate-950/70 via-emerald-950/35 to-slate-950/80",
      cardGradient: "from-emerald-950/80 via-slate-900 to-teal-950/80",
      btnActive:
        "bg-gradient-to-r from-emerald-600 via-teal-600 to-green-600 text-white shadow-lg shadow-emerald-600/30",
      accentText: "text-emerald-300",
      borderGlow: "border-emerald-500/35",
    },
    amber: {
      bg: "bg-gradient-to-br from-stone-950/70 via-yellow-950/35 to-neutral-950/80",
      cardGradient: "from-yellow-950/80 via-stone-900 to-amber-950/80",
      btnActive:
        "bg-gradient-to-r from-amber-500 via-amber-600 to-yellow-600 text-white shadow-lg shadow-amber-600/30",
      accentText: "text-amber-300",
      borderGlow: "border-amber-500/35",
    },
    cyan: {
      bg: "bg-gradient-to-br from-slate-950/70 via-cyan-950/35 to-slate-950/80",
      cardGradient: "from-cyan-950/80 via-slate-900 to-blue-950/80",
      btnActive:
        "bg-gradient-to-r from-cyan-600 via-teal-600 to-blue-600 text-white shadow-lg shadow-cyan-600/30",
      accentText: "text-cyan-300",
      borderGlow: "border-cyan-500/35",
    },
  };
  return map[appTheme] ?? map.violet;
}

export function readStoredList(key: string): MediaItem[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function toggleItemInStorageList(
  key: string,
  item: MediaItem
): { added: boolean; list: MediaItem[] } {
  const current = readStoredList(key);
  const targetClean = String(item.id).replace(/^(movie|tv)-/i, "");
  const exists = current.some(
    (x) => String(x.id).replace(/^(movie|tv)-/i, "") === targetClean
  );
  let next: MediaItem[];
  if (exists) {
    next = current.filter(
      (x) => String(x.id).replace(/^(movie|tv)-/i, "") !== targetClean
    );
  } else {
    next = [item, ...current].slice(0, 150);
  }
  try {
    localStorage.setItem(key, JSON.stringify(next));
    window.dispatchEvent(new Event("rabtv_catalog_updated"));
  } catch {
    // ignore storage quota errors
  }
  return { added: !exists, list: next };
}

// Uses sessionStorage + "cache" in key name so Cloud Sync NEVER overwrites live tab/provider state!
export const INDEX_VIEW_STATE_KEY = "rabtv_cache_index_view_state_v3";

export interface PerTabViewState {
  selectedGenre: string;
  moodPreset: MoodPresetId;
  providerFilter: string;
  catalogSort: CatalogSortMode;
  quickFilter: string;
  myListSubTab: "all" | "in_progress" | "mylist" | "favorites";
  page: number;
}

export interface SavedIndexViewStateV2 {
  activeTab: NavTab;
  tabs: Partial<Record<NavTab, Partial<PerTabViewState>>>;
}

export function getDefaultPerTabState(): PerTabViewState {
  return {
    selectedGenre: "Trending",
    moodPreset: "none",
    providerFilter: "All (Default)",
    catalogSort: "featured",
    quickFilter: "",
    myListSubTab: "all",
    page: 1,
  };
}

export function normalizePerTabState(raw?: Partial<PerTabViewState>): PerTabViewState {
  const def = getDefaultPerTabState();
  if (!raw || typeof raw !== "object") return def;
  return {
    selectedGenre:
      typeof raw.selectedGenre === "string" && genreCategories.includes(raw.selectedGenre)
        ? raw.selectedGenre
        : def.selectedGenre,
    moodPreset:
      raw.moodPreset && MOOD_PRESETS.some((m) => m.id === raw.moodPreset)
        ? raw.moodPreset
        : def.moodPreset,
    providerFilter:
      typeof raw.providerFilter === "string" &&
      (providerCategories as readonly string[]).includes(raw.providerFilter)
        ? raw.providerFilter
        : def.providerFilter,
    catalogSort:
      raw.catalogSort === "rating" ||
      raw.catalogSort === "newest" ||
      raw.catalogSort === "az"
        ? raw.catalogSort
        : "featured",
    quickFilter: typeof raw.quickFilter === "string" ? raw.quickFilter : "",
    myListSubTab:
      raw.myListSubTab === "in_progress" ||
      raw.myListSubTab === "mylist" ||
      raw.myListSubTab === "favorites"
        ? raw.myListSubTab
        : "all",
    page:
      typeof raw.page === "number" && Number.isFinite(raw.page) && raw.page >= 1
        ? Math.floor(raw.page)
        : 1,
  };
}

export function readSavedIndexViewState(): SavedIndexViewStateV2 {
  if (typeof window === "undefined") {
    return { activeTab: "Home", tabs: {} };
  }
  try {
    const raw = sessionStorage.getItem(INDEX_VIEW_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedIndexViewStateV2>;
      if (parsed && typeof parsed === "object") {
        const tab =
          parsed.activeTab &&
          navTabs.includes(parsed.activeTab as NavTab) &&
          parsed.activeTab !== "Live TV & Sports" &&
          parsed.activeTab !== "Movie Club"
            ? (parsed.activeTab as NavTab)
            : "Home";
        return {
          activeTab: tab,
          tabs: parsed.tabs && typeof parsed.tabs === "object" ? parsed.tabs : {},
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { activeTab: "Home", tabs: {} };
}

export function writeSavedIndexViewState(state: SavedIndexViewStateV2): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(INDEX_VIEW_STATE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}
