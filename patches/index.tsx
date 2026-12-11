// patches/index.tsx
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import React, { useCallback, useEffect, useMemo, useRef, useState, memo } from "react";
import { createPortal } from "react-dom";
import type { MediaItem } from "@/lib/tmdb-scraper";
import { scrapeCategoryContent } from "@/lib/tmdb-scraper";
import { resolveRepoAsset } from "@/lib/assets";
import {
  buildHomeFeaturedBundle,
  buildBalancedFeaturedMix,
  type FeaturedMediaItem,
  type HomeFeaturedResult,
} from "@/lib/home-featured-engine";
import {
  getCachedArtworkSrcSync,
  queueArtworkDownload,
  evictBrokenLocalArtwork,
} from "@/lib/device-vault";
import {
  CardSize,
  AppTheme,
  PosterShape,
  getSavedCardSize,
  saveCardSize,
  getSavedTheme,
  getSavedUserAge,
  isAllowedForAge,
  getPosterDimensions,
  getHardwareLimits,
  getReducedMotion,
  getLargeButtons,
  getGlowIntensity,
  getPosterShape,
  getShowPosterBadges,
  getClockFormat,
  getUiClickSounds,
  playSoftUiClick,
} from "@/lib/settings";
import { getRawWatchHistory, isTitleDisliked } from "@/lib/watch-history";
import { isTitleBroken } from "@/lib/broken-links";
import { bgAudio } from "@/lib/background-audio";
import { syncBackgroundRadioState } from "@/lib/background-keepalive";
import {
  getSavedRouteScrollPosition,
  isBackRestorePending,
  clearBackRestorePending,
} from "@/lib/remote-media-controller";
import { AppWallpaper } from "@/components/AppWallpaper";
import {
  SportsOnDemandPanel,
  SportsReplayPlayerModal,
} from "@/components/SportsOnDemandPanel";
import {
  buildStreamStatusKey,
  fetchStreamStatusMap,
} from "@/lib/stream-status";
import { CoverArtStatusTint } from "@/components/StreamStatusOverlay";
import {
  SPORTS_AFFINITY_UPDATED_EVENT,
  fetchPersonalizedSportsCarouselSlots,
  fetchPersonalizedSportAlerts,
  dismissSportAlert,
  recordSportWatch,
  recordSportsFromTitle,
  normalizeSportCategoryId,
  type PersonalizedSportAlert,
  type PersonalizedSportsCarouselBundle,
  type SportsOnDemandGenreId,
  type SportsOnDemandItem,
} from "@/lib/sports-hub";
import {
  ADMIN_STORE_UPDATED_EVENT,
  getCachedBrandingConfig,
  type BrandingAndFlagsConfig,
} from "@/lib/admin-store";
import { isUserChatLauncherVisible } from "@/lib/chat-moderation";
import { triggerOpenUserChat } from "@/lib/user-chat-service";
import {
  getVerifiedPlayableChannels,
  LIVE_CATALOG_UPDATED_EVENT,
  type LiveChannel,
} from "@/lib/live-feed-service";
import {
  LIVE_EPG_UPDATED_EVENT,
  syncLiveEpgGuide,
  getChannelNowNext,
  formatEndsAtLabel,
} from "@/lib/live-epg-service";

const navTabs = [
  "Home",
  "TV Shows",
  "Movies",
  "Live TV & Sports",
  "Sports On Demand",
  "Movie Club",
  "In Theaters",
  "My List",
] as const;
type NavTab = (typeof navTabs)[number];

const genreCategories = [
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

const providerCategories = [
  "All (Default)",
  "Netflix",
  "Prime",
  "Disney+",
] as const;

type CatalogSortMode = "featured" | "rating" | "newest" | "az";
type MoodPresetId =
  | "none"
  | "hot"
  | "top_rated"
  | "fresh"
  | "classics"
  | "feel_good"
  | "mind_benders";

interface MoodPresetSpec {
  id: MoodPresetId;
  label: string;
  icon: string;
  description: string;
  tmdbParams: Record<string, string>;
}

const MOOD_PRESETS: MoodPresetSpec[] = [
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

interface MovieNightVibe {
  id: string;
  label: string;
  icon: string;
  genres: string;
  tagline: string;
}

const MOVIE_NIGHT_VIBES: MovieNightVibe[] = [
  { id: "action", label: "Action & Adrenaline", icon: "💥", genres: "28,12", tagline: "Explosive blockbusters & high-stakes thrills" },
  { id: "comedy", label: "Laugh Out Loud", icon: "😂", genres: "35", tagline: "Crowd-pleasing comedies & buddy classics" },
  { id: "horror", label: "Late-Night Chills", icon: "👻", genres: "27,53", tagline: "Edge-of-your-seat scares & suspense" },
  { id: "scifi", label: "Sci-Fi & Mystery", icon: "🛸", genres: "878,9648", tagline: "Big worlds, plot twists & smart thrillers" },
  { id: "date", label: "Date Night", icon: "❤️", genres: "10749,18,35", tagline: "Charming romance, sharp drama & feel-good picks" },
  { id: "family", label: "Family Popcorn", icon: "👪", genres: "10751,16,12", tagline: "All-ages animated & adventure hits" },
  { id: "crime", label: "Crime & Heists", icon: "🕵️", genres: "80,53", tagline: "Gritty thrillers, mob sagas & clever capers" },
  { id: "wild", label: "Anything Great", icon: "🎲", genres: "", tagline: "Top-rated crowd-pleasers across every genre" },
];

interface PuzzleNavTabConfig {
  label: string;
  icon: string;
  title: string;
  assetUrl: string;
  /** Exact width/height aspect ratio of the tightly-cropped 156px-tall puzzle PNG */
  croppedAspect: number;
  /** Left glow padding as a fraction of total PNG height (12/156 = 0.0769) */
  leftPadRatio: number;
  /** Right knob + glow overhang past the straight seam as a fraction of total PNG height */
  rightOverhangRatio: number;
  /** Legacy 2880x1440 uncropped PNG fallback transform (auto-applied only if old 4K PNG is detected) */
  legacyScaleX: number;
  legacyScaleY: number;
  legacyLeftPct: number;
  legacyTopPct: number;
  /** Glow & accent tint when active or loading */
  activeGlow: string;
  fallbackBorder: string;
}

const PUZZLE_NAV_CONFIG: Record<NavTab, PuzzleNavTabConfig> = {
  Home: {
    label: "Home",
    icon: "🏠",
    title: "Home — Featured & Personalized",
    assetUrl: resolveRepoAsset(
      "NavigationBarAssets/HomePuzzleButton.png",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/NavigationBarAssets/HomePuzzleButton.png"
    ),
    croppedAspect: 3.6218,
    leftPadRatio: 0.0769,
    rightOverhangRatio: 0.3987,
    legacyScaleX: 126.7,
    legacyScaleY: 228.5,
    legacyLeftPct: -15.3,
    legacyTopPct: -64.2,
    activeGlow: "rgba(244, 63, 94, 0.78)",
    fallbackBorder: "border-rose-500/60",
  },
  "TV Shows": {
    label: "TV Shows",
    icon: "📺",
    title: "TV Shows & Series",
    assetUrl: resolveRepoAsset(
      "NavigationBarAssets/TVShowsPuzzleButton.png",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/NavigationBarAssets/TVShowsPuzzleButton.png"
    ),
    croppedAspect: 2.3782,
    leftPadRatio: 0.0769,
    rightOverhangRatio: 0.3292,
    legacyScaleX: 165.9,
    legacyScaleY: 197.2,
    legacyLeftPct: -41.5,
    legacyTopPct: -48.6,
    activeGlow: "rgba(168, 85, 247, 0.78)",
    fallbackBorder: "border-purple-500/60",
  },
  Movies: {
    label: "Movies",
    icon: "🎬",
    title: "Movies Catalog",
    assetUrl: resolveRepoAsset(
      "NavigationBarAssets/MoviesPuzzleButton.png",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/NavigationBarAssets/MoviesPuzzleButton.png"
    ),
    croppedAspect: 2.2756,
    leftPadRatio: 0.0769,
    rightOverhangRatio: 0.3086,
    legacyScaleX: 166.7,
    legacyScaleY: 189.1,
    legacyLeftPct: -41.7,
    legacyTopPct: -44.5,
    activeGlow: "rgba(192, 132, 252, 0.80)",
    fallbackBorder: "border-violet-500/60",
  },
  "Live TV & Sports": {
    label: "Live TV",
    icon: "📡",
    title: "Live TV & Sports Broadcasts",
    assetUrl: resolveRepoAsset(
      "NavigationBarAssets/LiveTVPuzzleButton.png",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/NavigationBarAssets/LiveTVPuzzleButton.png"
    ),
    croppedAspect: 2.7692,
    leftPadRatio: 0.0769,
    rightOverhangRatio: 0.3906,
    legacyScaleX: 166.4,
    legacyScaleY: 230.0,
    legacyLeftPct: -41.6,
    legacyTopPct: -65.0,
    activeGlow: "rgba(168, 85, 247, 0.80)",
    fallbackBorder: "border-fuchsia-500/60",
  },
  "Sports On Demand": {
    label: "Sports",
    icon: "🏆",
    title: "Sports On Demand & Replays",
    assetUrl: resolveRepoAsset(
      "NavigationBarAssets/SportsPuzzleButton.png",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/NavigationBarAssets/SportsPuzzleButton.png"
    ),
    croppedAspect: 3.4487,
    leftPadRatio: 0.0769,
    rightOverhangRatio: 0.3976,
    legacyScaleX: 135.4,
    legacyScaleY: 232.9,
    legacyLeftPct: -22.4,
    legacyTopPct: -66.5,
    activeGlow: "rgba(251, 191, 36, 0.80)",
    fallbackBorder: "border-amber-500/60",
  },
  "Movie Club": {
    label: "Movie Club",
    icon: "🎭",
    title: "RABBiT TV Movie Club Community",
    assetUrl: resolveRepoAsset(
      "NavigationBarAssets/MovieClubPuzzleButton.png",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/NavigationBarAssets/MovieClubPuzzleButton.png"
    ),
    croppedAspect: 2.8782,
    leftPadRatio: 0.0769,
    rightOverhangRatio: 0.3816,
    legacyScaleX: 150.3,
    legacyScaleY: 216.1,
    legacyLeftPct: -29.1,
    legacyTopPct: -58.0,
    activeGlow: "rgba(217, 70, 239, 0.80)",
    fallbackBorder: "border-purple-400/60",
  },
  "In Theaters": {
    label: "In Theaters",
    icon: "🍿",
    title: "Movies In Theaters Now",
    assetUrl: resolveRepoAsset(
      "NavigationBarAssets/InTheatresPuzzleButton.png",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/NavigationBarAssets/InTheatresPuzzleButton.png"
    ),
    croppedAspect: 2.4551,
    leftPadRatio: 0.0769,
    rightOverhangRatio: 0.3566,
    legacyScaleX: 164.6,
    legacyScaleY: 201.5,
    legacyLeftPct: -41.0,
    legacyTopPct: -50.8,
    activeGlow: "rgba(244, 63, 94, 0.78)",
    fallbackBorder: "border-rose-400/60",
  },
  "My List": {
    label: "My Page",
    icon: "⭐",
    title: "My Page — Saved for Later, Favorites & In Progress",
    assetUrl: resolveRepoAsset(
      "NavigationBarAssets/MyPagePuzzleButton.png",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/NavigationBarAssets/MyPagePuzzleButton.png"
    ),
    croppedAspect: 3.5256,
    leftPadRatio: 0.0769,
    rightOverhangRatio: 0.0769,
    legacyScaleX: 129.0,
    legacyScaleY: 226.2,
    legacyLeftPct: -16.5,
    legacyTopPct: -63.1,
    activeGlow: "rgba(251, 191, 36, 0.82)",
    fallbackBorder: "border-amber-400/65",
  },
};

const GENRE_NAME_TO_TMDB_MOVIE: Record<string, number> = {
  Action: 28,
  Drama: 18,
  Comedy: 35,
  "Sci-Fi": 878,
  Horror: 27,
  Thriller: 53,
  Animation: 16,
  Documentary: 99,
};

const GENRE_NAME_TO_TMDB_TV: Record<string, number> = {
  Action: 10759,
  Drama: 18,
  Comedy: 35,
  "Sci-Fi": 10765,
  Horror: 9648,
  Thriller: 9648,
  Animation: 16,
  Documentary: 99,
};

const PROVIDER_TO_TMDB_ID: Record<string, string> = {
  Netflix: "8",
  Prime: "9",
  "Disney+": "337",
};

const IMG_IDX_PILL_ACTIVE = resolveRepoAsset(
  "rabbit-tv-pill-active-crimson.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-active-crimson.jpg"
);
const IMG_IDX_PILL_INACTIVE = resolveRepoAsset(
  "rabbit-tv-pill-inactive-dark.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-inactive-dark.jpg"
);
const IMG_IDX_TOP_TRAY = resolveRepoAsset(
  "rabbit-tv-livetv-top-tray-bg.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-top-tray-bg.jpg"
);
const IMG_IDX_CATALOG_VAULT = resolveRepoAsset(
  "rabbit-tv-livetv-catalog-vault-bg.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-catalog-vault-bg.jpg"
);
const IMG_IDX_BROWSE_SHEET = resolveRepoAsset(
  "rabbit-tv-livetv-browse-sheet-bg.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-browse-sheet-bg.jpg"
);
const IMG_IDX_SECTION_BANNER = resolveRepoAsset(
  "rabbit-tv-livetv-section-banner.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-section-banner.jpg"
);
const IMG_IDX_PLAY_BTN = resolveRepoAsset(
  "rabbit-tv-button-play-primary.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-play-primary.jpg"
);
const IMG_IDX_DETAILS_PANEL_BG = resolveRepoAsset(
  "rabbit-tv-details-panel-background.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-details-panel-background.jpg"
);
const IMG_IDX_BTN_IDLE = resolveRepoAsset(
  "rabbit-tv-player-button-action-idle.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-button-action-idle.jpg"
);
const IMG_IDX_BTN_ACTIVE = resolveRepoAsset(
  "rabbit-tv-player-button-action-active.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-button-action-active.jpg"
);

const PROVIDER_LOGO_CONFIG: {
  id: (typeof providerCategories)[number];
  label: string;
  title: string;
  logoUrl: string;
  isTriple?: boolean;
}[] = [
  {
    id: "All (Default)",
    label: "All Streams",
    title: "All On-Demand Sources (Netflix, Prime Video, Disney+ & Full Catalog)",
    logoUrl: resolveRepoAsset(
      "AllDefault.jpg",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/AllDefault.jpg"
    ),
    isTriple: true,
  },
  {
    id: "Netflix",
    label: "Netflix",
    title: "Filter catalog to Netflix",
    logoUrl: resolveRepoAsset(
      "netflix-.png",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/netflix-.png"
    ),
  },
  {
    id: "Prime",
    label: "Prime Video",
    title: "Filter catalog to Prime Video",
    logoUrl: resolveRepoAsset(
      "Prime.png",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/Prime.png"
    ),
  },
  {
    id: "Disney+",
    label: "Disney+",
    title: "Filter catalog to Disney+",
    logoUrl: resolveRepoAsset(
      "disney-plus-logo-white.png",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/disney-plus-logo-white.png"
    ),
  },
];

const INDEX_OVERHAUL_STYLES = `
  :root, html[data-theme="violet"] {
    --rabtv-idx-plate-filter: hue-rotate(-78deg) saturate(1.12) brightness(1.02);
    --idx-bg-base: rgba(9, 7, 18, 0.94);
    --idx-bg-elevated: rgba(24, 16, 46, 0.88);
    --idx-bg-recessed: rgba(12, 9, 24, 0.86);
    --idx-bg-modal: rgba(13, 10, 26, 0.97);
    --idx-border-subtle: rgba(139, 92, 246, 0.30);
    --idx-border-accent: rgba(167, 139, 250, 0.60);
    --idx-border-strong: rgba(196, 181, 253, 0.88);
    --idx-accent: rgb(167, 139, 250);
    --idx-accent-grad: linear-gradient(135deg, rgb(124, 58, 237), rgb(147, 51, 234), rgb(79, 70, 229));
    --idx-glow: 0 0 24px rgba(139, 92, 246, 0.34);
    --idx-text-accent: rgb(216, 180, 254);
  }
  html[data-theme="red"] {
    --rabtv-idx-plate-filter: hue-rotate(0deg) saturate(1.08) brightness(1.0);
    --idx-bg-base: rgba(12, 8, 9, 0.94);
    --idx-bg-elevated: rgba(38, 13, 16, 0.88);
    --idx-bg-recessed: rgba(18, 9, 11, 0.86);
    --idx-bg-modal: rgba(18, 9, 11, 0.97);
    --idx-border-subtle: rgba(239, 68, 68, 0.30);
    --idx-border-accent: rgba(248, 113, 113, 0.60);
    --idx-border-strong: rgba(252, 165, 165, 0.88);
    --idx-accent: rgb(248, 113, 113);
    --idx-accent-grad: linear-gradient(135deg, rgb(220, 38, 38), rgb(225, 29, 72), rgb(234, 88, 12));
    --idx-glow: 0 0 24px rgba(239, 68, 68, 0.34);
    --idx-text-accent: rgb(252, 165, 165);
  }
  html[data-theme="midnight"] {
    --rabtv-idx-plate-filter: hue-rotate(-132deg) saturate(1.14) brightness(1.04);
    --idx-bg-base: rgba(7, 11, 22, 0.94);
    --idx-bg-elevated: rgba(15, 28, 56, 0.88);
    --idx-bg-recessed: rgba(10, 17, 34, 0.86);
    --idx-bg-modal: rgba(10, 17, 34, 0.97);
    --idx-border-subtle: rgba(59, 130, 246, 0.32);
    --idx-border-accent: rgba(56, 189, 248, 0.60);
    --idx-border-strong: rgba(125, 211, 252, 0.88);
    --idx-accent: rgb(56, 189, 248);
    --idx-accent-grad: linear-gradient(135deg, rgb(37, 99, 235), rgb(8, 145, 178), rgb(2, 132, 199));
    --idx-glow: 0 0 24px rgba(56, 189, 248, 0.34);
    --idx-text-accent: rgb(125, 211, 252);
  }
  html[data-theme="emerald"] {
    --rabtv-idx-plate-filter: hue-rotate(154deg) saturate(1.10) brightness(1.02);
    --idx-bg-base: rgba(6, 15, 12, 0.94);
    --idx-bg-elevated: rgba(12, 40, 31, 0.88);
    --idx-bg-recessed: rgba(9, 24, 19, 0.86);
    --idx-bg-modal: rgba(9, 24, 19, 0.97);
    --idx-border-subtle: rgba(16, 185, 129, 0.32);
    --idx-border-accent: rgba(52, 211, 153, 0.60);
    --idx-border-strong: rgba(110, 231, 183, 0.88);
    --idx-accent: rgb(52, 211, 153);
    --idx-accent-grad: linear-gradient(135deg, rgb(5, 150, 105), rgb(13, 148, 136), rgb(22, 163, 74));
    --idx-glow: 0 0 24px rgba(16, 185, 129, 0.34);
    --idx-text-accent: rgb(110, 231, 183);
  }
  html[data-theme="amber"] {
    --rabtv-idx-plate-filter: hue-rotate(28deg) saturate(1.14) brightness(1.04);
    --idx-bg-base: rgba(16, 12, 7, 0.94);
    --idx-bg-elevated: rgba(44, 30, 12, 0.88);
    --idx-bg-recessed: rgba(24, 17, 8, 0.86);
    --idx-bg-modal: rgba(24, 17, 8, 0.97);
    --idx-border-subtle: rgba(245, 158, 11, 0.32);
    --idx-border-accent: rgba(251, 191, 36, 0.60);
    --idx-border-strong: rgba(253, 224, 71, 0.88);
    --idx-accent: rgb(251, 191, 36);
    --idx-accent-grad: linear-gradient(135deg, rgb(245, 158, 11), rgb(217, 119, 6), rgb(202, 138, 4));
    --idx-glow: 0 0 24px rgba(245, 158, 11, 0.34);
    --idx-text-accent: rgb(252, 211, 77);
  }
  html[data-theme="cyan"] {
    --rabtv-idx-plate-filter: hue-rotate(-154deg) saturate(1.12) brightness(1.04);
    --idx-bg-base: rgba(6, 14, 18, 0.94);
    --idx-bg-elevated: rgba(12, 36, 46, 0.88);
    --idx-bg-recessed: rgba(9, 22, 29, 0.86);
    --idx-bg-modal: rgba(9, 22, 29, 0.97);
    --idx-border-subtle: rgba(6, 182, 212, 0.32);
    --idx-border-accent: rgba(34, 211, 238, 0.60);
    --idx-border-strong: rgba(103, 232, 249, 0.88);
    --idx-accent: rgb(34, 211, 238);
    --idx-accent-grad: linear-gradient(135deg, rgb(8, 145, 178), rgb(13, 148, 136), rgb(37, 99, 235));
    --idx-glow: 0 0 24px rgba(34, 211, 238, 0.34);
    --idx-text-accent: rgb(103, 232, 249);
  }

  /* Interlocking Puzzle Navigation Bar — Tightly Cropped PNGs Locked Side-by-Side (Zero Clipping!) */
  .rabtv-puzzle-nav-shell {
    --puzzle-h: 52px;
    position: relative;
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    padding: 2px 0 6px;
    background: transparent;
    box-sizing: border-box;
  }
  @media (min-width: 640px) {
    .rabtv-puzzle-nav-shell {
      --puzzle-h: clamp(40px, 4.7vw, 52px);
    }
  }
  @media (min-width: 1024px) {
    .rabtv-puzzle-nav-shell {
      --puzzle-h: clamp(46px, 4.3vw, 58px);
    }
  }
  .rabtv-puzzle-nav-viewport {
    position: relative;
    flex: 1 1 auto;
    min-width: 0;
    overflow-x: auto;
    overflow-y: hidden;
    -webkit-overflow-scrolling: touch;
    padding: 6px 6px 10px;
    box-sizing: border-box;
  }
  .rabtv-puzzle-nav-strip {
    display: inline-flex;
    flex-wrap: nowrap;
    align-items: center;
    justify-content: center;
    min-width: 100%;
    gap: 0;
  }
  .rabtv-puzzle-piece {
    position: relative;
    flex: 0 0 auto;
    height: var(--puzzle-h);
    width: calc(var(--puzzle-h) * var(--piece-aspect));
    margin-left: calc(var(--puzzle-h) * -1 * var(--piece-overlap, 0));
    padding: 0;
    border: 0;
    background: transparent;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease;
    opacity: 0.88;
  }
  .rabtv-puzzle-piece:first-child {
    margin-left: 0;
  }
  .rabtv-puzzle-piece:hover,
  .rabtv-puzzle-piece:focus-visible {
    opacity: 1;
    transform: translateY(-1px) scale(1.02);
    outline: none;
  }
  .rabtv-puzzle-piece--active {
    opacity: 1;
    transform: translateY(-2px) scale(1.03);
  }
  .rabtv-puzzle-piece-img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: fill;
    pointer-events: none;
    user-select: none;
    -webkit-user-drag: none;
  }
  .rabtv-puzzle-piece-legacy-wrap {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }
  .rabtv-puzzle-piece-legacy-img {
    position: absolute;
    max-width: none !important;
    max-height: none !important;
    pointer-events: none;
    display: block;
  }
  .rabtv-puzzle-fallback-pill {
    position: absolute;
    inset: 11% 8%;
    border-radius: 9999px;
    background: linear-gradient(135deg, rgba(20, 14, 28, 0.94), rgba(10, 8, 16, 0.96));
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    font-size: 11px;
    font-weight: 900;
    color: #ffffff;
    white-space: nowrap;
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.75);
    pointer-events: none;
  }
  .rabtv-puzzle-active-bar {
    position: absolute;
    left: 16%;
    right: 22%;
    bottom: -2px;
    height: 3px;
    border-radius: 9999px;
    background: var(--idx-accent);
    box-shadow: 0 0 10px var(--idx-accent), 0 0 16px var(--piece-glow);
    pointer-events: none;
    z-index: 35;
  }
  .rabtv-puzzle-page-badge {
    position: absolute;
    top: -2px;
    right: 16%;
    z-index: 40;
    border-radius: 9999px;
    padding: 1px 6px;
    font-size: 9px;
    font-weight: 900;
    line-height: 1.3;
    color: #fef08a;
    background: rgba(8, 6, 14, 0.94);
    border: 1px solid rgba(251, 191, 36, 0.6);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.85);
    pointer-events: none;
  }

  /* Clean Individual Pill Tab Bar (ZERO Background Pillar Bar — Portrait & Landscape Friendly!) */
  .rabtv-idx-tab-bar {
    width: 100%;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 4px 2px 10px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.10);
    box-sizing: border-box;
  }
  @media (min-width: 640px) {
    .rabtv-idx-tab-bar {
      gap: 8px;
      padding: 6px 4px 12px;
    }
  }
  .rabtv-idx-tab-bar--sub {
    border-bottom: 0;
    padding: 2px 2px 4px;
    gap: 6px;
  }
  .rabtv-idx-tab-pill {
    position: relative;
    overflow: hidden;
    background-color: transparent;
    border: 0 !important;
    contain: layout paint;
    transition: transform 170ms ease, opacity 170ms ease, box-shadow 170ms ease;
  }
  .rabtv-idx-tab-pill:hover:not(:disabled) { transform: translateY(-1px) scale(1.03); }
  .rabtv-idx-tab-pill:active:not(:disabled) { transform: scale(0.97); }
  .rabtv-idx-tab-pill--active {
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.72), var(--idx-glow);
  }
  .rabtv-idx-tab-pill--active::after {
    content: "";
    position: absolute;
    left: 16%;
    right: 16%;
    bottom: 0;
    height: 2.5px;
    border-radius: 9999px;
    background: var(--idx-accent);
    box-shadow: 0 0 10px var(--idx-accent);
    z-index: 20;
    pointer-events: none;
  }
  .rabtv-idx-pill-btn {
    position: relative;
    overflow: hidden;
    background-color: transparent;
    border: 0 !important;
    contain: layout paint;
    transition: transform 180ms ease, opacity 180ms ease, box-shadow 180ms ease;
  }
  .rabtv-idx-pill-btn:hover:not(:disabled) { transform: scale(1.03); }
  .rabtv-idx-pill-btn:active:not(:disabled) { transform: scale(0.97); }
  .rabtv-idx-pill-btn-bg {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    filter: var(--rabtv-idx-plate-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-idx-pill-btn-scrim {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 80% 74% at 50% 50%, rgba(0, 0, 0, 0.30) 0%, transparent 100%);
    pointer-events: none;
    z-index: 1;
  }

  /* Static Centered Provider Logo Pills (ZERO Outer Track Bar, Never Moves Off-Screen, Smooth Size Zoom!) */
  .rabtv-idx-prov-row {
    width: 100%;
    max-width: 860px;
    margin-inline: auto;
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    justify-content: space-evenly;
    gap: clamp(6px, 2.2vw, 28px);
    padding: 10px clamp(4px, 2vw, 16px);
    min-height: clamp(68px, 10vw, 88px);
    box-sizing: border-box;
    background: transparent;
  }
  .rabtv-idx-prov-wrap {
    position: relative;
    overflow: hidden;
    flex: 0 1 auto;
    background-color: transparent;
    contain: layout paint;
    transition:
      width 300ms cubic-bezier(0.22, 1, 0.36, 1),
      height 300ms cubic-bezier(0.22, 1, 0.36, 1),
      transform 300ms cubic-bezier(0.22, 1, 0.36, 1),
      opacity 260ms ease,
      box-shadow 300ms ease;
  }
  .rabtv-idx-prov-wrap--idle {
    width: clamp(64px, 18.5vw, 122px);
    height: clamp(36px, 8.8vw, 48px);
    opacity: 0.72;
    transform: scale(0.94);
  }
  .rabtv-idx-prov-wrap--idle:hover {
    opacity: 0.96;
    transform: scale(1.0);
  }
  .rabtv-idx-prov-wrap--active {
    width: clamp(94px, 27vw, 186px);
    height: clamp(50px, 12.6vw, 72px);
    opacity: 1;
    transform: scale(1.06);
    z-index: 10;
  }
  .rabtv-idx-prov-wrap-bg {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    filter: var(--rabtv-idx-plate-filter);
    pointer-events: none;
    z-index: 0;
  }

  /* ==========================================================================
     TWO COMPLETELY SEPARATE VIEWPORT-LOCKED WRAPPERS:
     1) .rabtv-idx-hero-banner-wrap — Standalone Full-Height Pristine Featured Banner
        - 100% Width & Full Viewport-Scaled Height (never shrunk by info below!)
        - Image fills 100% width x 100% height (object-fit: fill) — ZERO cutoff!
        - ZERO text, ratings, gradients, icons, or buttons overlaid on top!
     2) .rabtv-idx-hero-info-wrap — Separate Custom-Armored Media Info Wrapper
        - Backed by custom rabbit-tv-details-panel-background.jpg asset
        - Theme hue-shifted + generous safe-zone padding inside the armored frame
     ========================================================================== */
  .rabtv-idx-hero-stack {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: clamp(10px, 1.8vw, 16px);
    box-sizing: border-box;
  }

  /* WRAPPER 1: Standalone Full-Height Pristine Featured Cover Art Banner */
  .rabtv-idx-hero-banner-wrap {
    position: relative;
    display: block;
    width: 100%;
    height: clamp(460px, 72dvh, 760px);
    box-sizing: border-box;
    border-radius: clamp(20px, 2.8vw, 28px);
    overflow: hidden;
    background: #000;
    border: 2px solid var(--idx-border-accent);
    box-shadow: 0 24px 68px rgba(0, 0, 0, 0.92), var(--idx-glow);
    contain: layout paint;
  }
  .rabtv-idx-hero-banner-wrap > img,
  .rabtv-idx-hero-banner-img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: fill;
    object-position: center center;
  }
  /* Landscape Phones, Tablets, PC, Xbox, PS5 & TVs — consistent full viewport height below header */
  @media (min-width: 640px) and (max-height: 540px) {
    .rabtv-idx-hero-banner-wrap {
      height: clamp(270px, 78dvh, 480px);
    }
  }
  @media (min-width: 1024px) {
    .rabtv-idx-hero-banner-wrap {
      height: clamp(500px, 72dvh, 780px);
    }
  }

  /* WRAPPER 2: Separate Custom-Armored Details & Controls Wrapper (Attached Below Banner) */
  .rabtv-idx-hero-info-wrap {
    position: relative;
    width: 100%;
    box-sizing: border-box;
    border-radius: clamp(20px, 2.8vw, 26px);
    overflow: hidden;
    background: var(--idx-bg-base);
    border: 1.5px solid var(--idx-border-subtle);
    padding: clamp(18px, 3vw, 26px) clamp(18px, 3.6vw, 32px);
    contain: layout paint;
  }
  .rabtv-idx-hero-info-wrap--rich {
    border-color: transparent;
    padding: clamp(26px, 4.5vw, 46px) clamp(26px, 7.6%, 88px);
    box-shadow: 0 20px 56px rgba(0, 0, 0, 0.88), var(--idx-glow);
  }
  .rabtv-idx-hero-info-bg {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    opacity: 0.92;
    filter: var(--rabtv-idx-plate-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-idx-hero-info-scrim {
    position: absolute;
    inset: 12px 16px;
    border-radius: 16px;
    background: var(--idx-bg-base);
    opacity: 0.68;
    pointer-events: none;
    z-index: 1;
  }

  /* Custom Armored Action Buttons Inside Info Wrapper */
  .rabtv-idx-art-btn {
    position: relative;
    overflow: hidden;
    background: var(--idx-bg-base);
    border: 0 !important;
    contain: layout paint;
    transition: transform 140ms ease;
  }
  .rabtv-idx-art-btn:hover:not(:disabled) { transform: scale(1.03); }
  .rabtv-idx-art-btn:active:not(:disabled) { transform: scale(0.97); }
  .rabtv-idx-art-btn-bg {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    filter: var(--rabtv-idx-plate-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-idx-art-btn-scrim {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 78% 72% at 50% 50%, rgba(0, 0, 0, 0.34) 0%, transparent 100%);
    pointer-events: none;
    z-index: 1;
  }

  /* Armored Theme-Synced Action Tray (Generous Inset Padding Past Bolted End-Caps!) */
  .rabtv-idx-tray {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    border-radius: 20px;
    border: 1px solid var(--idx-border-subtle);
    background: var(--idx-bg-recessed);
    padding: 14px 16px;
    contain: layout paint;
  }
  .rabtv-idx-tray--rich {
    border-color: transparent;
    box-shadow: var(--idx-glow);
    padding: clamp(20px, 3.2vw, 30px) clamp(32px, 8.8%, 106px);
  }
  .rabtv-idx-plate-art {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    opacity: 0.94;
    filter: var(--rabtv-idx-plate-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-idx-plate-scrim {
    position: absolute;
    inset: 14px clamp(26px, 7.4%, 86px);
    border-radius: 14px;
    background: var(--idx-bg-base);
    opacity: 0.54;
    pointer-events: none;
    z-index: 1;
  }

  /* Armored Catalog Vault (Generous Safe-Zone Padding Past Steel Side Rails & Top Skull Corner Brackets!) */
  .rabtv-idx-vault {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    border-radius: 26px;
    border: 1.5px solid var(--idx-border-subtle);
    background: var(--idx-bg-base);
    padding: 16px;
    contain: layout paint;
  }
  .rabtv-idx-vault--rich {
    padding: clamp(44px, 6.8vw, 86px) clamp(28px, 8.8%, 118px) clamp(28px, 4.5vw, 48px);
    box-shadow: 0 22px 60px rgba(0, 0, 0, 0.85), var(--idx-glow);
  }
  .rabtv-idx-vault-art-top {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    opacity: 0.78;
    filter: var(--rabtv-idx-plate-filter);
    pointer-events: none;
    z-index: 0;
  }

  /* Viewport-Consistent Poster Grid (Never Overflows Portrait OR Short Landscape!) */
  .rabtv-idx-grid {
    display: grid;
    width: 100%;
    box-sizing: border-box;
    align-items: stretch;
  }
  .rabtv-idx-grid--small {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: clamp(8px, 2vw, 14px);
  }
  .rabtv-idx-grid--medium {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: clamp(10px, 2.4vw, 16px);
  }
  .rabtv-idx-grid--large {
    grid-template-columns: repeat(1, minmax(0, 1fr));
    gap: clamp(14px, 2.6vw, 20px);
  }
  @media (min-width: 640px) {
    .rabtv-idx-grid--small { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    .rabtv-idx-grid--medium { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .rabtv-idx-grid--large { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (min-width: 640px) and (max-height: 500px) {
    /* Short Phone Landscape: fit balanced rows so cards never clip vertically */
    .rabtv-idx-grid--small { grid-template-columns: repeat(5, minmax(0, 1fr)); }
    .rabtv-idx-grid--medium { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    .rabtv-idx-grid--large { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  }
  @media (min-width: 900px) {
    .rabtv-idx-grid--small { grid-template-columns: repeat(5, minmax(0, 1fr)); }
    .rabtv-idx-grid--medium { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    .rabtv-idx-grid--large { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  }
  @media (min-width: 1200px) {
    .rabtv-idx-grid--small { grid-template-columns: repeat(6, minmax(0, 1fr)); }
    .rabtv-idx-grid--medium { grid-template-columns: repeat(5, minmax(0, 1fr)); }
    .rabtv-idx-grid--large { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  }
  .rabtv-idx-section-hdr {
    position: relative;
    width: 100%;
    min-height: clamp(50px, 11vw, 72px);
    padding: 10px clamp(110px, 28%, 380px) 10px clamp(22px, 5.5%, 48px);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    border-radius: 18px;
    overflow: hidden;
    background-color: var(--idx-bg-base);
    border: 1px solid var(--idx-border-subtle);
    contain: layout paint;
  }
  .rabtv-idx-section-hdr-bg {
    position: absolute;
    inset: 0;
    background-size: cover;
    background-position: right center;
    opacity: 0.75;
    filter: var(--rabtv-idx-plate-filter);
    pointer-events: none;
    z-index: 0;
  }
  @media (min-width: 640px) {
    .rabtv-idx-section-hdr-bg {
      background-size: 100% 100%;
      background-position: center center;
    }
  }
  .rabtv-idx-section-hdr-scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(90deg, var(--idx-bg-base) 0%, var(--idx-bg-recessed) 60%, transparent 100%);
    pointer-events: none;
    z-index: 1;
  }
  .rabtv-idx-modal {
    position: relative;
    overflow: hidden;
    background: var(--idx-bg-modal);
    border: 1.5px solid var(--idx-border-strong);
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.90), var(--idx-glow);
    contain: layout paint;
  }
  .rabtv-idx-modal-scrim {
    position: absolute;
    inset: 12px;
    border-radius: 18px;
    background: var(--idx-bg-base);
    opacity: 0.80;
    pointer-events: none;
    z-index: 1;
  }
`;

const MY_LIST_STORAGE_KEY = "rabtv_my_list";
const FAVORITES_STORAGE_KEY = "rabtv_favorites";
const TMDB_API_KEY = import.meta.env.VITE_TMDB_API_KEY as string;
const TMDB_BASE_URL = "https://api.themoviedb.org/3/";

function getDetailsSearch(item: MediaItem): { id: string; type: "movie" | "tv" } {
  const cleanId = String(item.id).replace(/^(movie|tv)-/i, "");
  const type: "movie" | "tv" =
    item.mediaType === "tv" || String(item.id).toLowerCase().startsWith("tv-")
      ? "tv"
      : "movie";
  return { id: cleanId, type };
}

function getHeroBackdropUrl(item: MediaItem): string {
  const anyItem = item as any;
  const rawBackdrop = anyItem.backdrop || anyItem.backdrop_path || anyItem.backdropPath;
  if (typeof rawBackdrop === "string" && rawBackdrop.trim()) {
    if (rawBackdrop.startsWith("http")) return rawBackdrop;
    return `https://image.tmdb.org/t/p/w1280${rawBackdrop}`;
  }
  if (item.image && item.image.includes("/t/p/w500/")) {
    return item.image.replace("/t/p/w500/", "/t/p/w1280/");
  }
  return item.image;
}

function readStoredList(key: string): MediaItem[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function toggleItemInStorageList(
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

/**
 * Interlocking Puzzle Navigation Bar:
 * - Renders the 8 individual transparent PNG puzzle buttons from `/assets/NavigationBarAssets/`
 *   locked seamlessly side-by-side into ONE continuous neon puzzle strip.
 * - Calibrated per-piece seam geometry normalizes all 8 buttons to the exact same visual bar
 *   height with right knobs snapping directly inside adjacent left transparent notches.
 * - Full-width unbroken bar on desktop/TV/landscape; smooth touch-swipeable auto-centering
 *   puzzle bar on portrait phones with zero background pillar container.
 */
const PuzzleNavBar = memo(function PuzzleNavBar({
  tabs,
  activeTab,
  onSelect,
  savedPageByTab,
}: {
  tabs: NavTab[];
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
  savedPageByTab: Partial<Record<NavTab, number>>;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Partial<Record<NavTab, HTMLButtonElement | null>>>({});
  const scrollTimerRef = useRef<number | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [imgStateByTab, setImgStateByTab] = useState<
    Partial<Record<NavTab, "cropped" | "legacy" | "error">>
  >({});

  const updateScrollCue = useCallback(() => {
    const el = viewportRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 6);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 6);
  }, []);

  useEffect(() => {
    updateScrollCue();
    window.addEventListener("resize", updateScrollCue);
    return () => {
      window.removeEventListener("resize", updateScrollCue);
      if (scrollTimerRef.current !== null) {
        window.clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = null;
      }
    };
  }, [tabs.length, updateScrollCue]);

  // Smoothly keep the active puzzle piece centered on scrollable portrait viewports
  useEffect(() => {
    const container = viewportRef.current;
    const activeBtn = btnRefs.current[activeTab];
    if (!container || !activeBtn) return;

    const idx = tabs.indexOf(activeTab);
    if (idx <= 0) {
      container.scrollTo({ left: 0, behavior: "smooth" });
    } else if (idx === tabs.length - 1) {
      container.scrollTo({ left: container.scrollWidth, behavior: "smooth" });
    } else {
      const targetLeft =
        activeBtn.offsetLeft - container.clientWidth / 2 + activeBtn.offsetWidth / 2;
      container.scrollTo({
        left: Math.max(0, targetLeft),
        behavior: "smooth",
      });
    }
    const t = window.setTimeout(updateScrollCue, 340);
    return () => window.clearTimeout(t);
  }, [activeTab, tabs, updateScrollCue]);

  const scrollStep = (dir: -1 | 1) => {
    const el = viewportRef.current;
    if (!el) return;
    const step = Math.max(200, Math.round(el.clientWidth * 0.72));
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const nextLeft =
      dir < 0
        ? el.scrollLeft - step <= 64
          ? 0
          : el.scrollLeft - step
        : el.scrollLeft + step >= maxScroll - 64
          ? maxScroll
          : el.scrollLeft + step;
    el.scrollTo({ left: Math.max(0, nextLeft), behavior: "smooth" });
    if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = window.setTimeout(() => {
      scrollTimerRef.current = null;
      updateScrollCue();
    }, 340);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = tabs[(idx + 1) % tabs.length];
      if (next) onSelect(next);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prev = tabs[(idx - 1 + tabs.length) % tabs.length];
      if (prev) onSelect(prev);
    }
  };

  const hasOverflow = canScrollLeft || canScrollRight;

  return (
    <div className="rabtv-puzzle-nav-shell">
      {hasOverflow && (
        <button
          type="button"
          onClick={() => scrollStep(-1)}
          disabled={!canScrollLeft}
          aria-label="Scroll navigation tabs left"
          className="h-8 w-7 shrink-0 rounded-full bg-black/70 hover:bg-black/95 border border-white/25 text-base font-black text-white flex items-center justify-center cursor-pointer transition active:scale-90 disabled:opacity-20 disabled:cursor-default"
        >
          ‹
        </button>
      )}

      <div
        ref={viewportRef}
        onScroll={updateScrollCue}
        className="rabtv-puzzle-nav-viewport scrollbar-none"
      >
        <div
          role="tablist"
          aria-label="RABBiT TV Categories"
          className="rabtv-puzzle-nav-strip"
        >
          {tabs.map((tab, idx) => {
            const cfg = PUZZLE_NAV_CONFIG[tab];
            const prevCfg = idx > 0 ? PUZZLE_NAV_CONFIG[tabs[idx - 1]] : null;
            const overlapRatio = prevCfg
              ? Math.max(0, prevCfg.rightOverhangRatio + cfg.leftPadRatio - 0.01)
              : 0;
            const isActive = tab === activeTab;
            const savedPg = savedPageByTab[tab];
            const imgState = imgStateByTab[tab];
            const isImageReady = imgState === "cropped" || imgState === "legacy";
            // Layer left pieces above right pieces so each right knob snaps cleanly into the
            // next piece's transparent left notch; active piece sits slightly elevated.
            const zIndex = isActive ? 30 : 20 - idx;

            return (
              <button
                key={tab}
                ref={(el) => {
                  btnRefs.current[tab] = el;
                }}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={cfg.label}
                title={cfg.title}
                onClick={() => onSelect(tab)}
                onKeyDown={(e) => handleKeyDown(e, idx)}
                style={
                  {
                    "--piece-aspect": String(cfg.croppedAspect),
                    "--piece-overlap": String(overlapRatio),
                    "--piece-glow": cfg.activeGlow,
                    zIndex,
                  } as React.CSSProperties
                }
                className={`rabtv-puzzle-piece ${
                  isActive ? "rabtv-puzzle-piece--active" : ""
                }`}
              >
                {/* Instant fallback pill visible while image loads or if image is missing — NEVER blank! */}
                {!isImageReady && (
                  <span
                    className={`rabtv-puzzle-fallback-pill border ${cfg.fallbackBorder}`}
                    aria-hidden="true"
                  >
                    <span>{cfg.icon}</span>
                    <span>{cfg.label}</span>
                  </span>
                )}

                {imgState === "legacy" ? (
                  <span className="rabtv-puzzle-piece-legacy-wrap">
                    <img
                      src={cfg.assetUrl}
                      alt={cfg.label}
                      draggable={false}
                      loading="eager"
                      className="rabtv-puzzle-piece-legacy-img"
                      style={{
                        width: `${cfg.legacyScaleX}%`,
                        height: `${cfg.legacyScaleY}%`,
                        left: `${cfg.legacyLeftPct}%`,
                        top: `${cfg.legacyTopPct}%`,
                      }}
                    />
                  </span>
                ) : imgState !== "error" ? (
                  <img
                    src={cfg.assetUrl}
                    alt={cfg.label}
                    draggable={false}
                    loading="eager"
                    onLoad={(e) => {
                      const imgEl = e.currentTarget;
                      const isLegacy4k =
                        imgEl.naturalHeight >= 600 &&
                        Math.abs(imgEl.naturalWidth / Math.max(1, imgEl.naturalHeight) - 2) < 0.15;
                      const mode: "cropped" | "legacy" = isLegacy4k ? "legacy" : "cropped";
                      setImgStateByTab((prev) =>
                        prev[tab] === mode ? prev : { ...prev, [tab]: mode }
                      );
                    }}
                    onError={() => {
                      setImgStateByTab((prev) =>
                        prev[tab] === "error" ? prev : { ...prev, [tab]: "error" }
                      );
                    }}
                    style={{ opacity: isImageReady ? 1 : 0 }}
                    className="rabtv-puzzle-piece-img"
                  />
                ) : null}

                {savedPg && savedPg > 1 && !isActive && (
                  <span className="rabtv-puzzle-page-badge" aria-hidden="true">
                    P{savedPg}
                  </span>
                )}
                {isActive && (
                  <span className="rabtv-puzzle-active-bar" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {hasOverflow && (
        <button
          type="button"
          onClick={() => scrollStep(1)}
          disabled={!canScrollRight}
          aria-label="Scroll navigation tabs right"
          className="h-8 w-7 shrink-0 rounded-full bg-black/70 hover:bg-black/95 border border-white/25 text-base font-black text-white flex items-center justify-center cursor-pointer transition active:scale-90 disabled:opacity-20 disabled:cursor-default"
        >
          ›
        </button>
      )}
    </div>
  );
});

/**
 * Clean Individual Pill Tab Bar (ZERO Background Pillar Bar, ZERO Portrait Truncation!):
 * - Displays individual armored pill buttons styled as true interactive tabs with
 *   a glowing bottom active indicator (`role="tablist"` / `role="tab"`).
 * - Automatically wraps cleanly on portrait phones so EVERY category is 100% readable
 *   and 1-tap accessible with zero horizontal clipping or awkward arrow scrolling.
 * - Supports TV Remote / Keyboard Left & Right arrow switching smoothly.
 */
const ArmoredTabBar = memo(function ArmoredTabBar({
  options,
  activeId,
  onSelect,
  variant = "primary",
  ariaLabel = "Navigation Tabs",
  maxWidthClass = "max-w-6xl",
}: {
  options: Array<{ id: string; label: string; icon?: string; title?: string; badge?: string }>;
  activeId: string;
  onSelect: (id: string) => void;
  variant?: "primary" | "sub";
  ariaLabel?: string;
  maxWidthClass?: string;
}) {
  const isPrimary = variant === "primary";

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = options[(idx + 1) % options.length];
      if (next) onSelect(next.id);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prev = options[(idx - 1 + options.length) % options.length];
      if (prev) onSelect(prev.id);
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`rabtv-idx-tab-bar ${
        isPrimary ? "" : "rabtv-idx-tab-bar--sub"
      } ${maxWidthClass} mx-auto`}
    >
      {options.map((opt, idx) => {
        const isActive = opt.id === activeId;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            title={opt.title || opt.label}
            onClick={() => onSelect(opt.id)}
            onKeyDown={(e) => handleTabKeyDown(e, idx)}
            className={`rabtv-idx-tab-pill shrink-0 rounded-xl ${
              isPrimary
                ? "px-3 sm:px-4 py-2 text-[11.5px] sm:text-xs min-h-[36px]"
                : "px-2.5 sm:px-3.5 py-1.5 text-[10.5px] sm:text-[11.5px] min-h-[32px]"
            } font-black text-white whitespace-nowrap cursor-pointer ${
              isActive
                ? "rabtv-idx-tab-pill--active ring-1 ring-white/60 opacity-100 scale-[1.03]"
                : "opacity-82 hover:opacity-100"
            }`}
          >
            <span
              className="rabtv-idx-pill-btn-bg"
              aria-hidden="true"
              style={{
                backgroundImage: `url(${
                  isActive ? IMG_IDX_PILL_ACTIVE : IMG_IDX_PILL_INACTIVE
                })`,
                opacity: isActive ? 0.98 : 0.86,
              }}
            />
            <span className="rabtv-idx-pill-btn-scrim" aria-hidden="true" />
            <span className="relative z-10 inline-flex items-center gap-1.5 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
              {opt.icon && <span aria-hidden="true">{opt.icon}</span>}
              <span>{opt.label}</span>
              {opt.badge && (
                <span className="rounded-full bg-black/75 border border-white/25 px-1.5 py-0.2 text-[9px] font-black text-amber-200 tabular-nums">
                  {opt.badge}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
});

/**
 * Static Centered Provider Logo Pill Switcher:
 * - ZERO outer track bar & ZERO horizontal scrolling off-screen!
 * - All 4 logos sit centered left-to-right in their own individual armored pill boxes.
 * - Selected logo smoothly expands noticeably larger than unselected logos!
 */
const ProviderLogoBar = memo(function ProviderLogoBar({
  activeProvider,
  onSelectProvider,
  appTheme,
}: {
  activeProvider: string;
  onSelectProvider: (provider: string) => void;
  appTheme: AppTheme;
}) {
  const activeIdx = Math.max(
    0,
    PROVIDER_LOGO_CONFIG.findIndex((p) => p.id === activeProvider)
  );

  const activeRingClass =
    appTheme === "red"
      ? "ring-2 ring-red-400/95 shadow-[0_0_26px_rgba(239,68,68,0.60)]"
      : appTheme === "midnight"
        ? "ring-2 ring-sky-400/95 shadow-[0_0_26px_rgba(56,189,248,0.60)]"
        : appTheme === "emerald"
          ? "ring-2 ring-emerald-400/95 shadow-[0_0_26px_rgba(52,211,153,0.60)]"
          : appTheme === "amber"
            ? "ring-2 ring-amber-400/95 shadow-[0_0_26px_rgba(251,191,36,0.60)]"
            : appTheme === "cyan"
              ? "ring-2 ring-cyan-400/95 shadow-[0_0_26px_rgba(34,211,238,0.60)]"
              : "ring-2 ring-violet-400/95 shadow-[0_0_26px_rgba(139,92,246,0.60)]";

  return (
    <div className="rabtv-idx-prov-row" role="group" aria-label="Streaming Source Filter">
      {PROVIDER_LOGO_CONFIG.map((prov, idx) => {
        const isActive = idx === activeIdx;
        return (
          <button
            key={prov.id}
            type="button"
            onClick={() => onSelectProvider(prov.id)}
            title={prov.title}
            aria-label={prov.label}
            aria-pressed={isActive}
            className={`rabtv-idx-prov-wrap flex items-center justify-center rounded-2xl p-1.5 sm:p-2 cursor-pointer focus:outline-none ${
              isActive
                ? `rabtv-idx-prov-wrap--active ${activeRingClass}`
                : "rabtv-idx-prov-wrap--idle border border-white/15"
            }`}
          >
            <span
              className="rabtv-idx-prov-wrap-bg"
              aria-hidden="true"
              style={{
                backgroundImage: `url(${
                  isActive ? IMG_IDX_PILL_ACTIVE : IMG_IDX_PILL_INACTIVE
                })`,
                opacity: isActive ? 0.98 : 0.85,
              }}
            />
            <span
              className={`relative z-10 w-full h-full rounded-xl overflow-hidden flex items-center justify-center ${
                prov.isTriple ? "bg-black/80" : "bg-black/65 px-2 py-1"
              }`}
            >
              <img
                src={prov.logoUrl}
                alt={prov.label}
                loading="eager"
                decoding="async"
                className={
                  prov.isTriple
                    ? "w-full h-full object-cover object-center"
                    : "max-h-full max-w-full w-auto h-auto object-contain drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]"
                }
              />
            </span>
          </button>
        );
      })}
    </div>
  );
});

export function MediaCard({
  item,
  cardSize: propCardSize,
  appTheme: propAppTheme,
  inMyList,
  inFavorites,
  onQuickToggleList,
  onQuickToggleFav,
  onQuickPreview,
}: {
  item: MediaItem;
  cardSize?: CardSize;
  appTheme?: AppTheme;
  posterAppearance?: any;
  posterWidth?: string;
  largeButtons?: boolean;
  inMyList?: boolean;
  inFavorites?: boolean;
  onQuickToggleList?: (item: MediaItem) => void;
  onQuickToggleFav?: (item: MediaItem) => void;
  onQuickPreview?: (item: MediaItem) => void;
}) {
  const [cardSize, setCardSize] = useState<CardSize>(() => getSavedCardSize());
  const [appTheme, setAppTheme] = useState<AppTheme>(() => getSavedTheme());
  const [posterShape, setPosterShapeState] = useState<PosterShape>(() => getPosterShape());
  const [showBadges, setShowBadges] = useState<boolean>(() => getShowPosterBadges());

  useEffect(() => {
    const handleSettingsUpdate = () => {
      setCardSize(getSavedCardSize());
      setAppTheme(getSavedTheme());
      setPosterShapeState(getPosterShape());
      setShowBadges(getShowPosterBadges());
    };

    window.addEventListener("rabtv_settings_updated", handleSettingsUpdate);
    return () =>
      window.removeEventListener("rabtv_settings_updated", handleSettingsUpdate);
  }, []);

  const effectiveTheme = propAppTheme || appTheme;
  const cardThemeStyles = useMemo(() => {
    switch (effectiveTheme) {
      case "red":
        return {
          bg: "bg-gradient-to-b from-red-950/70 via-zinc-900 to-black",
          border: "border-red-500/30",
          ring: "focus-within:ring-red-400 focus:ring-red-400",
        };
      case "midnight":
        return {
          bg: "bg-gradient-to-b from-blue-950/70 via-slate-900 to-slate-950",
          border: "border-blue-500/30",
          ring: "focus-within:ring-blue-400 focus:ring-blue-400",
        };
      case "emerald":
        return {
          bg: "bg-gradient-to-b from-emerald-950/70 via-slate-900 to-slate-950",
          border: "border-emerald-500/30",
          ring: "focus-within:ring-emerald-400 focus:ring-emerald-400",
        };
      case "amber":
        return {
          bg: "bg-gradient-to-b from-yellow-950/70 via-stone-900 to-stone-950",
          border: "border-amber-500/30",
          ring: "focus-within:ring-amber-400 focus:ring-amber-400",
        };
      case "cyan":
        return {
          bg: "bg-gradient-to-b from-cyan-950/70 via-slate-900 to-slate-950",
          border: "border-cyan-500/30",
          ring: "focus-within:ring-cyan-400 focus:ring-cyan-400",
        };
      case "violet":
      default:
        return {
          bg: "bg-gradient-to-b from-purple-950/70 via-slate-900 to-slate-950",
          border: "border-violet-500/30",
          ring: "focus-within:ring-violet-400 focus:ring-violet-400",
        };
    }
  }, [effectiveTheme]);

  const effectiveSize = propCardSize || cardSize;
  const dimensions = getPosterDimensions(effectiveSize);
  const detailsSearch = getDetailsSearch(item);
  const cardStatusKey = buildStreamStatusKey({
    mediaKind: detailsSearch.type,
    id: detailsSearch.id,
  });
  const cardBrokenFlag = isTitleBroken(detailsSearch.id) || isTitleBroken(item.id);
  const radiusClass =
    posterShape === "sharp"
      ? "rounded-lg"
      : posterShape === "extra"
        ? "rounded-[28px]"
        : "rounded-2xl";

  // Pull cover art from on-device `tmdb_cache/artwork/` first, queue background download if not cached yet
  const [posterSrc, setPosterSrc] = useState<string>(() =>
    getCachedArtworkSrcSync(item.image) || item.image
  );

  useEffect(() => {
    const resolved = getCachedArtworkSrcSync(item.image) || item.image;
    setPosterSrc(resolved);
    if (resolved === item.image) {
      queueArtworkDownload(item.image, false);
    }
  }, [item.image]);

  if (effectiveSize === "small") {
    return (
      <div
        className={`group flex flex-col w-full min-w-0 overflow-hidden ${radiusClass} ${cardThemeStyles.bg} border ${cardThemeStyles.border} focus-within:ring-4 ${cardThemeStyles.ring} hover:-translate-y-0.5 transition shadow-lg bg-black`}
      >
        <Link
          to="/details"
          search={detailsSearch}
          onClick={() => recordSportsFromTitle(`${item.title} ${item.genre || ""}`, 1.5)}
          className="relative block w-full aspect-[2/3] overflow-hidden bg-black focus:outline-none"
        >
          <img
            src={posterSrc}
            alt={item.title}
            onError={() => {
              if (posterSrc !== item.image) {
                evictBrokenLocalArtwork(item.image);
                setPosterSrc(item.image);
              }
            }}
            className="w-full h-full object-fill object-center transition group-hover:scale-[1.03]"
            loading="lazy"
          />
          <CoverArtStatusTint
            mediaKey={cardStatusKey}
            isBrokenFallback={cardBrokenFlag}
            compact={true}
          />
        </Link>
        <div className="px-1.5 py-1.5 bg-black/92 border-t border-white/10 flex items-center justify-between gap-1 min-w-0">
          <Link
            to="/details"
            search={detailsSearch}
            className="text-[10px] font-bold text-white truncate flex-1 min-w-0 text-left"
          >
            {item.title}
          </Link>
          {onQuickPreview && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onQuickPreview(item);
              }}
              title="Quick Preview & Trailer"
              aria-label={`Preview ${item.title}`}
              className="h-5 w-5 shrink-0 rounded-full bg-white/10 hover:bg-white/25 border border-white/20 text-[9px] text-white flex items-center justify-center cursor-pointer"
            >
              👁
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`group relative flex w-full min-w-0 flex-col overflow-hidden ${radiusClass} ${cardThemeStyles.bg} border ${cardThemeStyles.border} shadow-xl transition hover:-translate-y-1 ${cardThemeStyles.ring}`}
    >
      {/* Clean Poster Art — ZERO floating buttons blocking poster titles or faces! */}
      <Link
        to="/details"
        search={detailsSearch}
        onClick={() => recordSportsFromTitle(`${item.title} ${item.genre || ""}`, 1.5)}
        className="block relative overflow-hidden w-full aspect-[2/3] bg-black focus:outline-none"
      >
        <img
          src={posterSrc}
          alt={item.title}
          onError={() => {
            if (posterSrc !== item.image) {
              evictBrokenLocalArtwork(item.image);
              setPosterSrc(item.image);
            }
          }}
          className="w-full h-full object-fill object-center transition group-hover:scale-[1.03]"
          loading="lazy"
        />
        <CoverArtStatusTint
          mediaKey={cardStatusKey}
          isBrokenFallback={cardBrokenFlag}
          compact={false}
        />
      </Link>

      {/* Dedicated Attached Info & Action Footer Wrapper Below Poster */}
      <div className="p-2.5 bg-black/92 border-t border-white/10 flex flex-col justify-between gap-2 flex-1 min-w-0 text-left">
        <div className="space-y-1 min-w-0">
          {showBadges && (
            <div className="flex items-center justify-between gap-1.5 min-w-0">
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-200 truncate max-w-[68%] border border-white/10">
                {item.genre ?? "TV"}
              </span>
              {item.year ? (
                <span className="text-[10px] text-slate-300 font-semibold shrink-0 tabular-nums">
                  {item.year}
                </span>
              ) : null}
            </div>
          )}
          <Link
            to="/details"
            search={detailsSearch}
            className={`block font-black text-white truncate hover:underline ${dimensions.text}`}
          >
            {item.title}
          </Link>
          {showBadges && item.rating && (
            <p className="text-[11px] text-yellow-300 font-bold">⭐ {item.rating}</p>
          )}
        </div>

        <div className="flex items-center gap-1 pt-1 border-t border-white/10">
          <Link
            to="/details"
            search={detailsSearch}
            className={`flex-1 text-center rounded-full bg-white/10 hover:bg-white/20 border border-white/15 py-1.5 text-[10px] font-black text-white transition focus:outline-none focus:ring-2 ${cardThemeStyles.ring}`}
          >
            WATCH →
          </Link>
          {onQuickToggleList && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onQuickToggleList(item);
              }}
              title={inMyList ? "Remove from Watch Later" : "Save to Watch Later"}
              aria-label={inMyList ? `Remove ${item.title} from Watch Later` : `Add ${item.title} to Watch Later`}
              className={`h-7 w-7 shrink-0 rounded-full border text-xs font-black flex items-center justify-center cursor-pointer transition ${
                inMyList
                  ? "bg-emerald-600/90 border-emerald-300 text-white"
                  : "bg-black/80 hover:bg-white/15 border-white/20 text-zinc-200 hover:text-white"
              }`}
            >
              {inMyList ? "✓" : "+"}
            </button>
          )}
          {onQuickToggleFav && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onQuickToggleFav(item);
              }}
              title={inFavorites ? "Remove from Favorites" : "Add to Favorites"}
              aria-label={inFavorites ? `Unfavorite ${item.title}` : `Favorite ${item.title}`}
              className={`h-7 w-7 shrink-0 rounded-full border text-xs font-black flex items-center justify-center cursor-pointer transition ${
                inFavorites
                  ? "bg-amber-500/90 border-amber-200 text-black"
                  : "bg-black/80 hover:bg-white/15 border-white/20 text-zinc-200 hover:text-amber-300"
              }`}
            >
              {inFavorites ? "★" : "☆"}
            </button>
          )}
          {onQuickPreview && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onQuickPreview(item);
              }}
              title="Quick Preview & Trailer"
              aria-label={`Quick preview ${item.title}`}
              className="h-7 w-7 shrink-0 rounded-full bg-black/80 hover:bg-white/15 border border-white/20 text-xs text-white flex items-center justify-center cursor-pointer transition"
            >
              👁
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const MemoizedMediaCard = memo(
  function MemoizedMediaCard({
    item,
    cardSize,
    appTheme,
    inMyList,
    inFavorites,
    onQuickToggleList,
    onQuickToggleFav,
    onQuickPreview,
  }: {
    item: MediaItem;
    cardSize: CardSize;
    appTheme: AppTheme;
    inMyList: boolean;
    inFavorites: boolean;
    onQuickToggleList: (item: MediaItem) => void;
    onQuickToggleFav: (item: MediaItem) => void;
    onQuickPreview: (item: MediaItem) => void;
  }) {
    return (
      <MediaCard
        item={item}
        cardSize={cardSize}
        appTheme={appTheme}
        inMyList={inMyList}
        inFavorites={inFavorites}
        onQuickToggleList={onQuickToggleList}
        onQuickToggleFav={onQuickToggleFav}
        onQuickPreview={onQuickPreview}
      />
    );
  },
  (prev, next) =>
    prev.item.id === next.item.id &&
    prev.cardSize === next.cardSize &&
    prev.appTheme === next.appTheme &&
    prev.inMyList === next.inMyList &&
    prev.inFavorites === next.inFavorites
);

MemoizedMediaCard.displayName = "MemoizedMediaCard";

interface QuickPreviewDetails {
  runtimeLabel?: string;
  genres: string[];
  cast: string[];
  trailerKey?: string;
  tagline?: string;
  overview: string;
}

// Uses sessionStorage + "cache" in key name so Cloud Sync NEVER overwrites live tab/provider state!
const INDEX_VIEW_STATE_KEY = "rabtv_cache_index_view_state_v3";

interface PerTabViewState {
  selectedGenre: string;
  moodPreset: MoodPresetId;
  providerFilter: string;
  catalogSort: CatalogSortMode;
  quickFilter: string;
  myListSubTab: "all" | "in_progress" | "mylist" | "favorites";
  page: number;
}

interface SavedIndexViewStateV2 {
  activeTab: NavTab;
  tabs: Partial<Record<NavTab, Partial<PerTabViewState>>>;
}

function getDefaultPerTabState(): PerTabViewState {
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

function normalizePerTabState(raw?: Partial<PerTabViewState>): PerTabViewState {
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

function readSavedIndexViewState(): SavedIndexViewStateV2 {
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

function writeSavedIndexViewState(state: SavedIndexViewStateV2): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(INDEX_VIEW_STATE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

export const Route = createFileRoute("/")({
  component: Home,
  validateSearch: (
    search: Record<string, unknown>
  ): { tab?: string; sportGenre?: string } => {
    return {
      tab: (search.tab as string) || undefined,
      sportGenre: (search.sportGenre as string) || undefined,
    };
  },
});

function Home() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const initialSavedStore = useMemo(() => readSavedIndexViewState(), []);
  const perTabMemoryRef = useRef<Partial<Record<NavTab, PerTabViewState>>>(
    Object.fromEntries(
      Object.entries(initialSavedStore.tabs || {}).map(([k, v]) => [
        k,
        normalizePerTabState(v),
      ])
    )
  );
  const restoredScrollDoneRef = useRef<boolean>(false);

  const initialTab: NavTab = useMemo(() => {
    if (
      search.tab &&
      navTabs.includes(search.tab as NavTab) &&
      search.tab !== "Live TV & Sports" &&
      search.tab !== "Movie Club"
    ) {
      return search.tab as NavTab;
    }
    return initialSavedStore.activeTab || "Home";
  }, [search.tab, initialSavedStore.activeTab]);

  const initialTabState = useMemo(
    () => normalizePerTabState(perTabMemoryRef.current[initialTab]),
    [initialTab]
  );

  const [activeTab, setActiveTab] = useState<NavTab>(initialTab);

  const [remoteBranding, setRemoteBranding] = useState<BrandingAndFlagsConfig>(() =>
    getCachedBrandingConfig()
  );
  const [chatVisible, setChatVisible] = useState<boolean>(() =>
    isUserChatLauncherVisible()
  );
  const [isLowRam, setIsLowRam] = useState<boolean>(
    () => getHardwareLimits().effectiveMode === "low"
  );
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => getReducedMotion());
  const [largeButtons, setLargeButtons] = useState<boolean>(() => getLargeButtons());
  const [glowOff, setGlowOff] = useState<boolean>(() => getGlowIntensity() === "off");
  const [clockFormat, setClockFormatState] = useState<"12h" | "24h">(() => getClockFormat());

  const [selectedGenre, setSelectedGenre] = useState<string>(initialTabState.selectedGenre);
  const [moodPreset, setMoodPreset] = useState<MoodPresetId>(initialTabState.moodPreset);
  const [moodItems, setMoodItems] = useState<MediaItem[]>([]);
  const [loadingMood, setLoadingMood] = useState<boolean>(false);
  const [catalogSort, setCatalogSort] = useState<CatalogSortMode>(initialTabState.catalogSort);
  const [quickFilter, setQuickFilter] = useState<string>(initialTabState.quickFilter);
  const [providerFilter, setProviderFilter] = useState<string>(initialTabState.providerFilter);
  const [myListSubTab, setMyListSubTab] = useState<
    "all" | "in_progress" | "mylist" | "favorites"
  >(initialTabState.myListSubTab);
  const [page, setPage] = useState<number>(initialTabState.page);

  const [globalFeedOverride, setGlobalFeedOverride] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("rabtv_global_feed") || "All (Default)";
    }
    return "All (Default)";
  });

  // Home Featured Personalization Engine State
  const [homeFeatured, setHomeFeatured] = useState<HomeFeaturedResult | null>(null);

  const visibleNavTabs = useMemo(() => {
    return navTabs.filter((tab) => {
      if (tab === "Movie Club" && remoteBranding.movieClubEnabled === false) {
        return false;
      }
      if (tab === "Live TV & Sports" && remoteBranding.liveTvEnabled === false) {
        return false;
      }
      return true;
    });
  }, [remoteBranding.movieClubEnabled, remoteBranding.liveTvEnabled]);

  const tapClick = () => {
    if (getUiClickSounds()) playSoftUiClick();
  };

  // Switch tab while preserving BOTH the outgoing tab's exact genre/mood/provider/page
  // AND immediately restoring the incoming tab's previously saved genre/mood/provider/page!
  const switchToTabPreservingState = useCallback(
    (nextTab: NavTab) => {
      if (nextTab === activeTab) return;

      // Save outgoing tab snapshot first
      perTabMemoryRef.current[activeTab] = {
        selectedGenre,
        moodPreset,
        providerFilter,
        catalogSort,
        quickFilter,
        myListSubTab,
        page,
      };

      // Hydrate incoming tab's saved state (e.g. Movies -> Horror -> Page 4 stays intact!)
      const restored = normalizePerTabState(perTabMemoryRef.current[nextTab]);
      setActiveTab(nextTab);
      setSelectedGenre(restored.selectedGenre);
      setMoodPreset(restored.moodPreset);
      setProviderFilter(restored.providerFilter);
      setCatalogSort(restored.catalogSort);
      setQuickFilter(restored.quickFilter);
      setMyListSubTab(restored.myListSubTab);
      setPage(restored.page);
    },
    [
      activeTab,
      selectedGenre,
      moodPreset,
      providerFilter,
      catalogSort,
      quickFilter,
      myListSubTab,
      page,
    ]
  );

  const lastSyncedSearchTabRef = useRef<string | undefined>(search.tab);
  const switchTabRef = useRef(switchToTabPreservingState);
  switchTabRef.current = switchToTabPreservingState;

  // Respect explicit URL ?tab=... changes ONLY when the URL query itself actually changes
  // (NEVER when activeTab changes from user clicks, so you are never trapped on startup tab!)
  useEffect(() => {
    if (!search.tab || search.tab === lastSyncedSearchTabRef.current) return;
    lastSyncedSearchTabRef.current = search.tab;
    if (
      navTabs.includes(search.tab as NavTab) &&
      search.tab !== "Live TV & Sports" &&
      search.tab !== "Movie Club"
    ) {
      switchTabRef.current(search.tab as NavTab);
    }
  }, [search.tab]);

  const handleTabSelect = (tab: NavTab) => {
    tapClick();
    if (tab === "Live TV & Sports") {
      navigate({ to: "/live-tv" });
      return;
    }
    if (tab === "Movie Club") {
      navigate({ to: "/community" as any });
      return;
    }
    lastSyncedSearchTabRef.current = tab;
    switchToTabPreservingState(tab);
    // Clear any stale ?tab=... query param from startup routing so it can never pull you back
    if (search.tab) {
      navigate({ to: "/", search: {}, replace: true });
    }
  };

  const handleGenreSelect = (genre: string) => {
    tapClick();
    setMoodPreset("none");
    if (genre !== selectedGenre || moodPreset !== "none") {
      setSelectedGenre(genre);
      setPage(1);
    }
  };

  const handleMoodSelect = (picked: MoodPresetId) => {
    tapClick();
    const nextMood = moodPreset === picked && picked !== "none" ? "none" : picked;
    if (nextMood !== moodPreset) {
      setMoodPreset(nextMood);
      setPage(1);
    }
  };

  const handleProviderSelect = (provider: string) => {
    tapClick();
    if (provider !== providerFilter) {
      setProviderFilter(provider);
      setPage(1);
    }
  };

  const [items, setItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [appTheme, setAppTheme] = useState<AppTheme>(() => getSavedTheme());
  const [userAge, setUserAge] = useState<number>(() => getSavedUserAge());
  // myListSubTab & page are managed inside per-tab persistent view state above
  const [savedMyList, setSavedMyList] = useState<MediaItem[]>([]);
  const [savedFavorites, setSavedFavorites] = useState<MediaItem[]>([]);
  const [historyItems, setHistoryItems] = useState<MediaItem[]>([]);
  const [suggestedItems, setSuggestedItems] = useState<MediaItem[]>([]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Hero Carousel State (Full Cinematic Scale + Auto-Cycle Pause/Resume)
  const [currentHeroIndex, setCurrentHeroIndex] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);

  // Live TV Quick-Tune Strip on Home
  const [livePreviewChannels, setLivePreviewChannels] = useState<LiveChannel[]>(() =>
    getVerifiedPlayableChannels({ respectKidsMode: true }).slice(0, 6)
  );
  const [epgTick, setEpgTick] = useState<number>(() => Date.now());

  // Personalized Sports Carousel & Alerts
  const [sportsCarousel, setSportsCarousel] =
    useState<PersonalizedSportsCarouselBundle>({
      watchedSports: [],
      liveMatches: [],
      onDemandItems: [],
    });
  const [sportAlerts, setSportAlerts] = useState<PersonalizedSportAlert[]>([]);
  const [heroSportReplayItem, setHeroSportReplayItem] =
    useState<SportsOnDemandItem | null>(null);
  const [activeAlertIndex, setActiveAlertIndex] = useState(0);
  const [affinityTick, setAffinityTick] = useState(0);

  // RESTORED FEATURE 1: Movie Night Planner Modal State
  const [movieNightOpen, setMovieNightOpen] = useState(false);
  const [mnVibe, setMnVibe] = useState<string>("action");
  const [mnRuntime, setMnRuntime] = useState<"any" | "short" | "standard" | "epic">("any");
  const [mnEra, setMnEra] = useState<"any" | "2020s" | "2010s" | "classic">("any");
  const [mnMinRating, setMnMinRating] = useState<"6.0" | "7.0" | "7.5">("7.0");
  const [mnLineup, setMnLineup] = useState<MediaItem[]>([]);
  const [mnLoading, setMnLoading] = useState(false);

  // RESTORED FEATURE 2: Surprise Me Roulette Modal State
  const [surpriseOpen, setSurpriseOpen] = useState(false);
  const [surpriseSpinning, setSurpriseSpinning] = useState(false);
  const [surprisePick, setSurprisePick] = useState<MediaItem | null>(null);
  const [surpriseType, setSurpriseType] = useState<"any" | "movie" | "tv">("any");

  // NEW INTERACTIVE FEATURE: Quick-Peek & Trailer Preview Modal State
  const [previewItem, setPreviewItem] = useState<MediaItem | null>(null);
  const [previewMeta, setPreviewMeta] = useState<QuickPreviewDetails | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [showTrailerFrame, setShowTrailerFrame] = useState(false);

  // page state is restored per-tab above so pagination stays intact when returning
  const [totalPages, setTotalPages] = useState(1);
  const [jumpPageInput, setJumpPageInput] = useState<string>("");
  const [cardSize, setCardSize] = useState<CardSize>(() => getSavedCardSize());
  const radioWasPlayingBeforePreviewRef = useRef<boolean>(false);
  const previewAbortRef = useRef<AbortController | null>(null);
  const previewRequestIdRef = useRef<number>(0);

  const handleCloseQuickPreview = useCallback((resumeRadio = true) => {
    previewRequestIdRef.current += 1;
    previewAbortRef.current?.abort();
    previewAbortRef.current = null;
    setLoadingPreview(false);
    setPreviewMeta(null);
    setPreviewItem(null);
    setShowTrailerFrame(false);
    if (resumeRadio && radioWasPlayingBeforePreviewRef.current) {
      radioWasPlayingBeforePreviewRef.current = false;
      const userStillWantsRadio =
        typeof window === "undefined" ||
        localStorage.getItem("rabtv_bg_music_state") !== "paused";
      if (userStillWantsRadio) {
        bgAudio.play();
        syncBackgroundRadioState(true);
      }
    } else if (!resumeRadio) {
      radioWasPlayingBeforePreviewRef.current = false;
    }
  }, []);

  const flashToast = useCallback((msg: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastMsg(msg);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToastMsg(null);
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      previewRequestIdRef.current += 1;
      previewAbortRef.current?.abort();
      previewAbortRef.current = null;
      if (radioWasPlayingBeforePreviewRef.current) {
        radioWasPlayingBeforePreviewRef.current = false;
      }
    };
  }, []);



  const loadSavedListsAndTheme = useCallback(() => {
    try {
      const listData = readStoredList(MY_LIST_STORAGE_KEY);
      const favData = readStoredList(FAVORITES_STORAGE_KEY);

      const rawHistory = getRawWatchHistory();
      const mappedHistory: MediaItem[] = rawHistory.map((h) => {
        const type = h.mediaType ?? h.media_type ?? (String(h.id).startsWith("tv-") ? "tv" : "movie");
        const cleanId = String(h.mediaId ?? h.id).replace(/^(movie|tv)-/, "");
        const imagePath = h.posterPath ?? h.poster_path ?? h.image;
        const imageUrl = imagePath?.startsWith("http")
          ? imagePath
          : imagePath
          ? `https://image.tmdb.org/t/p/w500${imagePath}`
          : "/placeholder.png";

        return {
          id: String(h.id),
          title: h.title ?? "Unknown Title",
          image: imageUrl,
          href: `/details?id=${cleanId}&type=${type}`,
          genre: type.toUpperCase(),
          mediaType: type as "movie" | "tv",
          progressPercent: h.progressPercent ?? (h.confirmedCompleted ? 100 : 0),
          confirmedCompleted: h.confirmedCompleted ?? false,
          genreIds: (h as any).genreIds || [],
        } as MediaItem & {
          progressPercent?: number;
          confirmedCompleted?: boolean;
          mediaType?: "movie" | "tv";
          genreIds?: number[];
        };
      });

      setSavedMyList(listData);
      setSavedFavorites(favData);
      setHistoryItems(mappedHistory);
      setAppTheme(getSavedTheme());
      setCardSize(getSavedCardSize());
      setUserAge(getSavedUserAge());
      setIsLowRam(getHardwareLimits().effectiveMode === "low");
      setReducedMotion(getReducedMotion());
      setLargeButtons(getLargeButtons());
      setGlowOff(getGlowIntensity() === "off");
      setClockFormatState(getClockFormat());
      setRemoteBranding(getCachedBrandingConfig());
      setChatVisible(isUserChatLauncherVisible());
    } catch (err) {
      console.error("Error reading saved lists/theme/age", err);
    }
  }, []);

  useEffect(() => {
    void fetchStreamStatusMap(false);
    void syncLiveEpgGuide(false);
    loadSavedListsAndTheme();

    const handleGlobalFeedUpdate = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail) {
        setGlobalFeedOverride(customEvent.detail);
        setPage(1);
      }
    };

    const refreshLiveStrip = () => {
      setLivePreviewChannels(
        getVerifiedPlayableChannels({ respectKidsMode: true }).slice(0, 6)
      );
      setEpgTick(Date.now());
    };

    window.addEventListener("rabtv_catalog_updated", loadSavedListsAndTheme);
    window.addEventListener("rabtv_watch_history_updated", loadSavedListsAndTheme);
    window.addEventListener("rabtv_settings_updated", loadSavedListsAndTheme);
    window.addEventListener("rabtv_ram_mode_updated", loadSavedListsAndTheme);
    window.addEventListener(ADMIN_STORE_UPDATED_EVENT, loadSavedListsAndTheme);
    window.addEventListener("rabtv_global_feed_updated", handleGlobalFeedUpdate as EventListener);
    window.addEventListener("rabtv_broken_links_updated", loadSavedListsAndTheme);
    window.addEventListener(LIVE_CATALOG_UPDATED_EVENT, refreshLiveStrip);
    window.addEventListener(LIVE_EPG_UPDATED_EVENT, refreshLiveStrip);

    return () => {
      window.removeEventListener("rabtv_catalog_updated", loadSavedListsAndTheme);
      window.removeEventListener("rabtv_watch_history_updated", loadSavedListsAndTheme);
      window.removeEventListener("rabtv_settings_updated", loadSavedListsAndTheme);
      window.removeEventListener("rabtv_ram_mode_updated", loadSavedListsAndTheme);
      window.removeEventListener(ADMIN_STORE_UPDATED_EVENT, loadSavedListsAndTheme);
      window.removeEventListener("rabtv_global_feed_updated", handleGlobalFeedUpdate as EventListener);
      window.removeEventListener("rabtv_broken_links_updated", loadSavedListsAndTheme);
      window.removeEventListener(LIVE_CATALOG_UPDATED_EVENT, refreshLiveStrip);
      window.removeEventListener(LIVE_EPG_UPDATED_EVENT, refreshLiveStrip);
    };
  }, [loadSavedListsAndTheme]);

  // Persist full per-tab memory to BOTH sessionStorage & localStorage so returning from
  // Details, Live TV, Movie Club, or reopening the app brings users RIGHT BACK to their
  // exact Tab + Genre + Provider + Mood + Page!
  useEffect(() => {
    if (typeof window === "undefined") return;
    const currentTabSnap: PerTabViewState = {
      selectedGenre,
      moodPreset,
      providerFilter,
      catalogSort,
      quickFilter,
      myListSubTab,
      page,
    };
    perTabMemoryRef.current[activeTab] = currentTabSnap;
    writeSavedIndexViewState({
      activeTab,
      tabs: perTabMemoryRef.current,
    });
  }, [
    activeTab,
    selectedGenre,
    moodPreset,
    providerFilter,
    catalogSort,
    quickFilter,
    myListSubTab,
    page,
  ]);

  // Home Featured Personalization Engine: connects watched, in-progress, favorites, watch later,
  // onboarding taste, actors, studios, ratings & genres — with smart recent TMDB fallback!
  useEffect(() => {
    if (activeTab !== "Home") return;
    let active = true;
    const controller = new AbortController();

    void buildHomeFeaturedBundle({ signal: controller.signal }).then((bundle) => {
      if (active && !controller.signal.aborted) {
        setHomeFeatured(bundle);
      }
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [activeTab, affinityTick, savedFavorites.length, savedMyList.length, historyItems.length, userAge]);

  // Restore exact vertical scroll position when returning via Back/Return
  useEffect(() => {
    if (loading || loadingMood || restoredScrollDoneRef.current) return;
    if (!isBackRestorePending()) return;
    const savedY = getSavedRouteScrollPosition("/");
    restoredScrollDoneRef.current = true;
    clearBackRestorePending();
    if (savedY > 40) {
      const rafId = window.requestAnimationFrame(() => {
        window.scrollTo({ top: savedY, behavior: "auto" });
      });
      return () => window.cancelAnimationFrame(rafId);
    }
  }, [loading, loadingMood]);

  useEffect(() => {
    const onAffinity = () => setAffinityTick((t) => t + 1);
    window.addEventListener(SPORTS_AFFINITY_UPDATED_EVENT, onAffinity);
    window.addEventListener("rabtv_watch_history_updated", onAffinity);
    return () => {
      window.removeEventListener(SPORTS_AFFINITY_UPDATED_EVENT, onAffinity);
      window.removeEventListener("rabtv_watch_history_updated", onAffinity);
    };
  }, []);

  // Escape closes any open interactive modal cleanly (resumes radio when dismissing Trailer & Info!)
  useEffect(() => {
    if (!movieNightOpen && !surpriseOpen && !previewItem) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (previewItem) handleCloseQuickPreview(true);
        else if (surpriseOpen) setSurpriseOpen(false);
        else if (movieNightOpen) setMovieNightOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [movieNightOpen, surpriseOpen, previewItem, handleCloseQuickPreview]);

  // Personalized Sports Carousel & Alerts (Active for Home, TV Shows & Sports On Demand; skipped on Movies!)
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const isSportsTab = activeTab === "Sports On Demand";
    const includeDefaultSports =
      isSportsTab || activeTab === "Home" || activeTab === "TV Shows";

    async function syncPersonalizedSports() {
      try {
        const [bundle, alerts] = await Promise.all([
          fetchPersonalizedSportsCarouselSlots({
            maxLiveSlots: 3,
            maxOnDemandSlots: isSportsTab ? 5 : 3,
            includeDefaultIfEmpty: includeDefaultSports,
            signal: controller.signal,
          }),
          fetchPersonalizedSportAlerts({
            maxAlerts: 5,
            signal: controller.signal,
          }),
        ]);
        if (!active) return;
        setSportsCarousel(bundle);
        setSportAlerts(alerts);
        setActiveAlertIndex(0);
      } catch {
        // silent fallback
      }
    }

    void syncPersonalizedSports();
    const refreshTimer = window.setInterval(() => {
      if (!document.hidden) void syncPersonalizedSports();
    }, 3 * 60 * 1000);

    return () => {
      active = false;
      controller.abort();
      window.clearInterval(refreshTimer);
    };
  }, [affinityTick, activeTab]);

  // Standard Catalog Loader
  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError(null);

      if (activeTab === "My List" || activeTab === "Sports On Demand" || activeTab === "Movie Club") {
        if (active) {
          setTotalPages(1);
          setLoading(false);
        }
        return;
      }

      const scraperCategory = activeTab === "TV Shows" ? "Series" : activeTab;
      const activeGlobalFeed =
        globalFeedOverride && globalFeedOverride !== "All (Default)" ? globalFeedOverride : undefined;
      const effectiveSubFeed =
        providerFilter && providerFilter !== "All (Default)" ? providerFilter : activeGlobalFeed;

      try {
        const result = await scrapeCategoryContent(scraperCategory, page, selectedGenre, effectiveSubFeed);
        if (!active) return;

        if (result?.items?.length) {
          setItems(result.items);
          setTotalPages(result.totalPages || 1);
        } else {
          setItems([]);
          if (result?.message) setError(result.message);
        }
      } catch (caught) {
        if (!active) return;
        setError(caught instanceof Error ? caught.message : "Failed to load media");
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [activeTab, page, selectedGenre, globalFeedOverride, providerFilter]);

  // Interactive Mood Preset Loader (Respects Tab Media Purity, Genre, Streaming Provider & Age!)
  useEffect(() => {
    if (moodPreset === "none" || !TMDB_API_KEY) {
      setMoodItems([]);
      setLoadingMood(false);
      return;
    }
    const spec = MOOD_PRESETS.find((m) => m.id === moodPreset);
    if (!spec) return;

    let active = true;
    const controller = new AbortController();
    setLoadingMood(true);

    const buildDiscoverUrl = (mType: "movie" | "tv") => {
      const qs = new URLSearchParams({
        api_key: TMDB_API_KEY,
        language: "en-US",
        include_adult: "false",
        page: String(page),
        ...spec.tmdbParams,
      });

      // Combine user's chosen Genre tab when not on Trending
      if (selectedGenre && selectedGenre !== "Trending") {
        const gId =
          mType === "tv"
            ? GENRE_NAME_TO_TMDB_TV[selectedGenre]
            : GENRE_NAME_TO_TMDB_MOVIE[selectedGenre];
        if (gId) {
          qs.set("with_genres", String(gId));
        }
      }

      // Respect Streaming Provider pill (Netflix / Prime / Disney+)
      const provId = PROVIDER_TO_TMDB_ID[providerFilter];
      if (provId) {
        qs.set("with_watch_providers", provId);
        qs.set("watch_region", "US");
      }

      // Respect Age rating safety
      if (userAge < 13 && mType === "movie") {
        qs.set("certification_country", "US");
        qs.set("certification.lte", "PG");
      }

      if (mType === "tv") {
        if (qs.has("primary_release_date.gte")) {
          qs.set("first_air_date.gte", qs.get("primary_release_date.gte")!);
          qs.delete("primary_release_date.gte");
        }
        if (qs.has("primary_release_date.lte")) {
          qs.set("first_air_date.lte", qs.get("primary_release_date.lte")!);
          qs.delete("primary_release_date.lte");
        }
        if (qs.get("sort_by") === "primary_release_date.desc") {
          qs.set("sort_by", "first_air_date.desc");
        }
      }
      return `${TMDB_BASE_URL}discover/${mType}?${qs.toString()}`;
    };

    const mapRows = (rows: any[], mType: "movie" | "tv"): MediaItem[] => {
      const out: MediaItem[] = [];
      for (const row of rows || []) {
        if (!row?.id || !row?.poster_path) continue;
        const title = row.title || row.name;
        if (!title) continue;
        out.push({
          id: `${mType}-${row.id}`,
          title,
          description: row.overview || "",
          image: `https://image.tmdb.org/t/p/w500${row.poster_path}`,
          backdrop: row.backdrop_path
            ? `https://image.tmdb.org/t/p/w1280${row.backdrop_path}`
            : undefined,
          href: `/details?id=${row.id}&type=${mType}`,
          genre: spec.label,
          year: (row.release_date || row.first_air_date || "").slice(0, 4),
          rating: row.vote_average ? Number(row.vote_average).toFixed(1) : undefined,
          mediaType: mType,
          releaseDate: row.release_date || row.first_air_date,
          genreIds: Array.isArray(row.genre_ids) ? row.genre_ids : [],
        } as MediaItem);
      }
      return out;
    };

    const endpoints: Array<"movie" | "tv"> =
      activeTab === "TV Shows"
        ? ["tv"]
        : activeTab === "Home"
          ? ["movie", "tv"]
          : ["movie"];

    Promise.all(
      endpoints.map((mType) =>
        fetch(buildDiscoverUrl(mType), { signal: controller.signal })
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => ({
            mType,
            items: mapRows(data?.results || [], mType),
            totalPages: Number(data?.total_pages) || 1,
          }))
      )
    )
      .then((results) => {
        if (!active || controller.signal.aborted) return;
        let combined: MediaItem[] = [];
        if (results.length === 2) {
          // Strict Movie -> TV -> Movie -> TV alternation on Home!
          const mList = results[0].items;
          const tList = results[1].items;
          const maxL = Math.max(mList.length, tList.length);
          for (let i = 0; i < maxL; i++) {
            if (mList[i]) combined.push(mList[i]);
            if (tList[i]) combined.push(tList[i]);
          }
        } else {
          combined = results[0]?.items || [];
        }
        const maxPages = Math.max(...results.map((r) => r.totalPages), 1);
        setMoodItems(combined);
        setTotalPages(Math.min(20, maxPages));
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name === "AbortError") return;
        if (active && !controller.signal.aborted) setMoodItems([]);
      })
      .finally(() => {
        if (active && !controller.signal.aborted) setLoadingMood(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [moodPreset, activeTab, page, selectedGenre, providerFilter, userAge]);

  // Smart Suggestions for My List
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function fetchSmartSuggestions() {
      if (activeTab !== "My List" || !TMDB_API_KEY) return;
      try {
        const seedItems = [
          ...savedFavorites,
          ...savedMyList,
          ...historyItems.filter((h: any) => h.confirmedCompleted || (h.progressPercent ?? 0) > 20),
        ];

        const genreCounts: Record<number, number> = {};
        let totalGenresLogged = 0;

        for (const item of seedItems) {
          const ids = (item as any).genreIds || [];
          for (const gid of ids) {
            if (typeof gid === "number") {
              genreCounts[gid] = (genreCounts[gid] || 0) + 1;
              totalGenresLogged++;
            }
          }
        }

        let targetGenreIds: number[] = [28, 12];
        if (totalGenresLogged > 0) {
          targetGenreIds = Object.entries(genreCounts)
            .sort((a, b) => b[1] - a[1])
            .map(([id]) => Number(id))
            .slice(0, 3);
        }

        const res = await fetch(
          `${TMDB_BASE_URL}discover/movie?api_key=${TMDB_API_KEY}&with_genres=${targetGenreIds.join(",")}&sort_by=popularity.desc&vote_average.gte=6.0&page=1`,
          { signal: controller.signal }
        );
        const data = await res.json();
        const pool: MediaItem[] = [];

        for (const item of data.results || []) {
          const tmdbId = String(item.id);
          const title = item.title || item.name;
          if (!title || !item.poster_path) continue;
          if (
            isTitleDisliked(tmdbId) ||
            isTitleDisliked(`movie-${tmdbId}`) ||
            isTitleBroken(tmdbId) ||
            isTitleBroken(`movie-${tmdbId}`)
          )
            continue;

          pool.push({
            id: `movie-${tmdbId}`,
            title,
            description: item.overview || "",
            image: `https://image.tmdb.org/t/p/w500${item.poster_path}`,
            href: `/details?id=${tmdbId}&type=movie`,
            genre: "SUGGESTED FOR YOU",
            year: (item.release_date || "").split("-")[0],
            rating: item.vote_average ? item.vote_average.toFixed(1) : undefined,
            mediaType: "movie",
            releaseDate: item.release_date || item.first_air_date,
          });
        }

        if (!active) return;

        const watchedIds = new Set([
          ...historyItems.map((h) => String(h.id).replace(/^(movie|tv)-/, "")),
          ...savedFavorites.map((f) => String(f.id).replace(/^(movie|tv)-/, "")),
          ...savedMyList.map((m) => String(m.id).replace(/^(movie|tv)-/, "")),
        ]);

        const uniqueSuggestions = new Map<string, MediaItem>();
        for (const candidate of pool) {
          const cleanId = String(candidate.id).replace(/^(movie|tv)-/, "");
          if (watchedIds.has(cleanId)) continue;
          if (!isAllowedForAge((candidate as any).certification, candidate.genre, userAge)) continue;
          uniqueSuggestions.set(cleanId, candidate);
        }

        if (!active || controller.signal.aborted) return;
        setSuggestedItems(Array.from(uniqueSuggestions.values()).slice(0, 15));
      } catch (e: unknown) {
        if ((e as { name?: string })?.name === "AbortError" || controller.signal.aborted) {
          return;
        }
        console.error("Failed to load smart genre suggestions", e);
      }
    }

    void fetchSmartSuggestions();
    return () => {
      active = false;
      controller.abort();
    };
  }, [activeTab, savedFavorites, savedMyList, historyItems, userAge]);

  // Fast O(1) saved-state lookup sets for instant card badge sync
  const myListIdSet = useMemo(
    () => new Set(savedMyList.map((x) => String(x.id).replace(/^(movie|tv)-/i, ""))),
    [savedMyList]
  );
  const favIdSet = useMemo(
    () => new Set(savedFavorites.map((x) => String(x.id).replace(/^(movie|tv)-/i, ""))),
    [savedFavorites]
  );
  const watchedIdSet = useMemo(
    () => new Set(historyItems.map((h) => String((h as any).mediaId ?? h.id).replace(/^(movie|tv)-/i, ""))),
    [historyItems]
  );

  const handleQuickToggleList = useCallback(
    (item: MediaItem) => {
      tapClick();
      const res = toggleItemInStorageList(MY_LIST_STORAGE_KEY, item);
      setSavedMyList(res.list);
      flashToast(
        res.added
          ? `🔖 Saved "${item.title}" to Watch Later!`
          : `Removed "${item.title}" from Watch Later.`
      );
    },
    [flashToast]
  );

  const handleQuickToggleFav = useCallback(
    (item: MediaItem) => {
      tapClick();
      const res = toggleItemInStorageList(FAVORITES_STORAGE_KEY, item);
      setSavedFavorites(res.list);
      flashToast(
        res.added
          ? `⭐ Added "${item.title}" to Favorites!`
          : `Removed "${item.title}" from Favorites.`
      );
    },
    [flashToast]
  );

  // Quick-Peek & Official Trailer Modal Loader (Auto-pauses radio on open, auto-resumes on close!)
  const handleOpenQuickPreview = useCallback((item: MediaItem) => {
    tapClick();
    previewRequestIdRef.current += 1;
    const reqId = previewRequestIdRef.current;
    previewAbortRef.current?.abort();
    previewAbortRef.current = null;

    if (typeof window !== "undefined") {
      const musicPref = localStorage.getItem("rabtv_bg_music_state") || "playing";
      if (musicPref === "playing") {
        radioWasPlayingBeforePreviewRef.current = true;
        bgAudio.pause();
        syncBackgroundRadioState(false);
      } else {
        radioWasPlayingBeforePreviewRef.current = false;
      }
    }
    setPreviewItem(item);
    setPreviewMeta(null);
    setShowTrailerFrame(false);
    setLoadingPreview(true);

    const { id, type } = getDetailsSearch(item);
    if (!TMDB_API_KEY || !id) {
      setPreviewMeta({
        genres: item.genre ? [item.genre] : [],
        cast: [],
        overview: item.description || "Open full details to watch or explore cast & episodes.",
      });
      setLoadingPreview(false);
      return;
    }

    const controller = new AbortController();
    previewAbortRef.current = controller;

    fetch(
      `${TMDB_BASE_URL}${type}/${encodeURIComponent(id)}?api_key=${TMDB_API_KEY}&append_to_response=videos,credits`,
      { signal: controller.signal }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (previewRequestIdRef.current !== reqId || controller.signal.aborted) return;
        if (!data) {
          setPreviewMeta({
            genres: item.genre ? [item.genre] : [],
            cast: [],
            overview: item.description || "",
          });
          return;
        }
        const vids: any[] = Array.isArray(data.videos?.results) ? data.videos.results : [];
        const trailer =
          vids.find((v) => v.site === "YouTube" && v.type === "Trailer" && v.official) ||
          vids.find((v) => v.site === "YouTube" && v.type === "Trailer") ||
          vids.find((v) => v.site === "YouTube");

        const mins = Number(data.runtime || data.episode_run_time?.[0] || 0);
        const runtimeLabel =
          mins > 0
            ? mins >= 60
              ? `${Math.floor(mins / 60)}h ${mins % 60}m`
              : `${mins}m`
            : data.number_of_seasons
              ? `${data.number_of_seasons} Season${data.number_of_seasons === 1 ? "" : "s"}`
              : undefined;

        setPreviewMeta({
          runtimeLabel,
          genres: Array.isArray(data.genres)
            ? data.genres.map((g: any) => String(g.name)).slice(0, 4)
            : [],
          cast: Array.isArray(data.credits?.cast)
            ? data.credits.cast.slice(0, 5).map((c: any) => String(c.name))
            : [],
          trailerKey: trailer?.key ? String(trailer.key) : undefined,
          tagline: data.tagline ? String(data.tagline) : undefined,
          overview: String(data.overview || item.description || ""),
        });
      })
      .catch((err: unknown) => {
        if (
          previewRequestIdRef.current !== reqId ||
          controller.signal.aborted ||
          (err as { name?: string })?.name === "AbortError"
        ) {
          return;
        }
        setPreviewMeta({
          genres: item.genre ? [item.genre] : [],
          cast: [],
          overview: item.description || "",
        });
      })
      .finally(() => {
        if (previewRequestIdRef.current === reqId && !controller.signal.aborted) {
          setLoadingPreview(false);
        }
        if (previewAbortRef.current === controller) {
          previewAbortRef.current = null;
        }
      });
  }, []);

  // RESTORED FEATURE 1: Movie Night Curated 3-Title Lineup Generator
  const rollMovieNightLineup = useCallback(
    async (
      vibeId = mnVibe,
      runtime = mnRuntime,
      era = mnEra,
      minRating = mnMinRating
    ) => {
      setMnLoading(true);
      const vibe = MOVIE_NIGHT_VIBES.find((v) => v.id === vibeId) || MOVIE_NIGHT_VIBES[0];

      try {
        if (!TMDB_API_KEY) {
          const fallback = items
            .filter((x) => !isTitleDisliked(x.id) && !isTitleBroken(x.id))
            .sort(() => Math.random() - 0.5)
            .slice(0, 3);
          setMnLineup(fallback);
          return;
        }

        const randPage = Math.floor(Math.random() * 4) + 1;
        const qs = new URLSearchParams({
          api_key: TMDB_API_KEY,
          language: "en-US",
          include_adult: "false",
          sort_by: "popularity.desc",
          "vote_average.gte": minRating,
          "vote_count.gte": "120",
          page: String(randPage),
        });
        if (vibe.genres) qs.set("with_genres", vibe.genres);
        if (runtime === "short") qs.set("with_runtime.lte", "100");
        else if (runtime === "standard") {
          qs.set("with_runtime.gte", "95");
          qs.set("with_runtime.lte", "130");
        } else if (runtime === "epic") qs.set("with_runtime.gte", "130");

        if (era === "2020s") qs.set("primary_release_date.gte", "2020-01-01");
        else if (era === "2010s") {
          qs.set("primary_release_date.gte", "2010-01-01");
          qs.set("primary_release_date.lte", "2019-12-31");
        } else if (era === "classic") {
          qs.set("primary_release_date.gte", "1975-01-01");
          qs.set("primary_release_date.lte", "2005-12-31");
        }
        if (userAge < 13) {
          qs.set("certification_country", "US");
          qs.set("certification.lte", "PG");
        }

        const res = await fetch(`${TMDB_BASE_URL}discover/movie?${qs.toString()}`);
        const data = await res.json();
        const raw: any[] = Array.isArray(data?.results) ? data.results : [];
        const cleanPool: MediaItem[] = [];

        for (const r of raw) {
          if (!r?.id || !r?.poster_path || !r?.title) continue;
          const sid = String(r.id);
          if (
            watchedIdSet.has(sid) ||
            isTitleDisliked(sid) ||
            isTitleDisliked(`movie-${sid}`) ||
            isTitleBroken(sid) ||
            isTitleBroken(`movie-${sid}`)
          ) {
            continue;
          }
          cleanPool.push({
            id: `movie-${sid}`,
            title: String(r.title),
            description: String(r.overview || ""),
            image: `https://image.tmdb.org/t/p/w500${r.poster_path}`,
            backdrop: r.backdrop_path
              ? `https://image.tmdb.org/t/p/w1280${r.backdrop_path}`
              : undefined,
            href: `/details?id=${sid}&type=movie`,
            genre: vibe.label,
            year: String(r.release_date || "").slice(0, 4),
            rating: r.vote_average ? Number(r.vote_average).toFixed(1) : undefined,
            mediaType: "movie",
            releaseDate: r.release_date,
          } as MediaItem);
        }

        const shuffled = cleanPool.sort(() => Math.random() - 0.5).slice(0, 3);
        setMnLineup(
          shuffled.length > 0
            ? shuffled
            : items.slice(0, 3)
        );
      } catch {
        setMnLineup(items.slice(0, 3));
      } finally {
        setMnLoading(false);
      }
    },
    [mnVibe, mnRuntime, mnEra, mnMinRating, items, userAge, watchedIdSet]
  );

  const openMovieNightModal = () => {
    tapClick();
    setMovieNightOpen(true);
    if (mnLineup.length === 0) {
      void rollMovieNightLineup();
    }
  };

  // RESTORED FEATURE 2: Surprise Me Roulette Spinner
  const spinSurpriseMe = useCallback(
    async (kind: "any" | "movie" | "tv" = surpriseType) => {
      tapClick();
      setSurpriseOpen(true);
      setSurpriseSpinning(true);

      try {
        const pool: MediaItem[] = [];

        if (TMDB_API_KEY) {
          const targetKind =
            kind === "any" ? (Math.random() > 0.35 ? "movie" : "tv") : kind;
          const randPage = Math.floor(Math.random() * 8) + 1;
          const qs = new URLSearchParams({
            api_key: TMDB_API_KEY,
            language: "en-US",
            include_adult: "false",
            sort_by: "popularity.desc",
            "vote_average.gte": "6.7",
            "vote_count.gte": "150",
            page: String(randPage),
          });
          if (userAge < 13 && targetKind === "movie") {
            qs.set("certification_country", "US");
            qs.set("certification.lte", "PG");
          }
          const res = await fetch(`${TMDB_BASE_URL}discover/${targetKind}?${qs.toString()}`);
          const data = await res.json();
          for (const r of data?.results || []) {
            if (!r?.id || !r?.poster_path) continue;
            const title = r.title || r.name;
            if (!title) continue;
            const sid = String(r.id);
            if (
              watchedIdSet.has(sid) ||
              isTitleDisliked(sid) ||
              isTitleBroken(sid)
            ) {
              continue;
            }
            pool.push({
              id: `${targetKind}-${sid}`,
              title: String(title),
              description: String(r.overview || ""),
              image: `https://image.tmdb.org/t/p/w500${r.poster_path}`,
              backdrop: r.backdrop_path
                ? `https://image.tmdb.org/t/p/w1280${r.backdrop_path}`
                : undefined,
              href: `/details?id=${sid}&type=${targetKind}`,
              genre: targetKind === "tv" ? "TV SERIES" : "SURPRISE PICK",
              year: String(r.release_date || r.first_air_date || "").slice(0, 4),
              rating: r.vote_average ? Number(r.vote_average).toFixed(1) : undefined,
              mediaType: targetKind,
              releaseDate: r.release_date || r.first_air_date,
            } as MediaItem);
          }
        }

        const usable =
          pool.length > 0
            ? pool
            : items.filter((i) => !isTitleDisliked(i.id) && !isTitleBroken(i.id));

        const chosen =
          usable.length > 0
            ? usable[Math.floor(Math.random() * usable.length)]
            : null;

        if (!isLowRam && !reducedMotion) {
          await new Promise((r) => setTimeout(r, 340));
        }
        setSurprisePick(chosen);
      } catch {
        const fallback = items[Math.floor(Math.random() * Math.max(1, items.length))] || null;
        setSurprisePick(fallback);
      } finally {
        setSurpriseSpinning(false);
      }
    },
    [surpriseType, items, userAge, watchedIdSet, isLowRam, reducedMotion]
  );

  const inProgressHistory = useMemo(
    () => historyItems.filter((i: any) => !i.confirmedCompleted && (i.progressPercent ?? 0) < 100),
    [historyItems]
  );

  const savedCatalogItems = useMemo(() => {
    let rawList: MediaItem[] = [];
    if (myListSubTab === "mylist") rawList = savedMyList;
    else if (myListSubTab === "favorites") rawList = savedFavorites;
    else if (myListSubTab === "in_progress") rawList = inProgressHistory;
    else {
      rawList = [...savedFavorites, ...savedMyList, ...inProgressHistory];
    }

    const map = new Map<string, MediaItem>();
    const now = Date.now();
    const oneWeekMs = 7 * 24 * 60 * 60 * 1000;

    for (const item of rawList) {
      if (isTitleDisliked(item.id) || isTitleBroken(item.id)) continue;
      if (!isAllowedForAge((item as any).certification, item.genre, userAge)) continue;

      const releaseDateStr = (item as any).releaseDate || (item as any).release_date || (item as any).first_air_date;
      if (releaseDateStr) {
        const releaseTime = new Date(releaseDateStr).getTime();
        if (!isNaN(releaseTime) && releaseTime > now + oneWeekMs) {
          continue;
        }
      }

      const normalizedTitle = (item.title ?? "").trim().toLowerCase();
      const uniqueKey = normalizedTitle || String(item.id);
      if (!map.has(uniqueKey)) map.set(uniqueKey, item);
    }
    return Array.from(map.values());
  }, [myListSubTab, savedMyList, savedFavorites, inProgressHistory, userAge]);

  const filteredItems = useMemo(() => {
    const baseList =
      activeTab === "My List"
        ? savedCatalogItems
        : moodPreset !== "none" && moodItems.length > 0
          ? moodItems
          : items;
    const now = Date.now();
    const oneWeekMs = 7 * 24 * 60 * 60 * 1000;
    const q = quickFilter.trim().toLowerCase();

    const clean = baseList.filter((item) => {
      if (isTitleDisliked(item.id) || isTitleBroken(item.id)) return false;
      if (!isAllowedForAge((item as any).certification, item.genre, userAge)) return false;

      // Strict Tab Media Purity: Movies & In Theaters = Movies ONLY; TV Shows = TV ONLY
      const itemKind = getDetailsSearch(item).type;
      if ((activeTab === "Movies" || activeTab === "In Theaters") && itemKind !== "movie") {
        return false;
      }
      if (activeTab === "TV Shows" && itemKind !== "tv") {
        return false;
      }

      const releaseDateStr = (item as any).releaseDate || (item as any).release_date || (item as any).first_air_date;
      if (releaseDateStr) {
        const releaseTime = new Date(releaseDateStr).getTime();
        if (!isNaN(releaseTime) && releaseTime > now + oneWeekMs) {
          return false;
        }
      }

      if (q) {
        const hay = `${item.title || ""} ${item.genre || ""} ${item.year || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    if (catalogSort === "rating") {
      return [...clean].sort(
        (a, b) => parseFloat(b.rating || "0") - parseFloat(a.rating || "0")
      );
    }
    if (catalogSort === "newest") {
      return [...clean].sort(
        (a, b) => parseInt(b.year || "0", 10) - parseInt(a.year || "0", 10)
      );
    }
    if (catalogSort === "az") {
      return [...clean].sort((a, b) => a.title.localeCompare(b.title));
    }
    return clean;
  }, [items, moodPreset, moodItems, activeTab, savedCatalogItems, userAge, quickFilter, catalogSort]);

  const heroSourceList = useMemo(() => {
    if (activeTab === "My List") {
      return suggestedItems.length > 0 ? suggestedItems : savedCatalogItems;
    }
    if (moodPreset !== "none" && moodItems.length > 0) {
      return moodItems;
    }
    return items;
  }, [activeTab, suggestedItems, savedCatalogItems, moodPreset, moodItems, items]);

  const heroItems = useMemo(() => {
    const now = Date.now();
    const oneWeekMs = 7 * 24 * 60 * 60 * 1000;

    return heroSourceList.filter((item) => {
      const cleanId = String(item.id).replace(/^(movie|tv)-/i, "");
      if (watchedIdSet.has(cleanId)) return false;
      if (isTitleDisliked(item.id) || isTitleDisliked(cleanId)) return false;
      if (isTitleBroken(item.id) || isTitleBroken(cleanId)) return false;
      if (!isAllowedForAge((item as any).certification, item.genre, userAge)) return false;

      const itemKind = getDetailsSearch(item).type;
      if ((activeTab === "Movies" || activeTab === "In Theaters") && itemKind !== "movie") {
        return false;
      }
      if (activeTab === "TV Shows" && itemKind !== "tv") {
        return false;
      }

      const releaseDateStr = (item as any).releaseDate || (item as any).release_date || (item as any).first_air_date;
      if (releaseDateStr) {
        const releaseTime = new Date(releaseDateStr).getTime();
        if (!isNaN(releaseTime) && releaseTime > now + oneWeekMs) {
          return false;
        }
      }
      return true;
    });
  }, [heroSourceList, watchedIdSet, activeTab, userAge]);

  type HeroCarouselSlide =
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

  const carouselSlides = useMemo<HeroCarouselSlide[]>(() => {
    const liveSlides: HeroCarouselSlide[] = sportsCarousel.liveMatches.map((match) => ({
      kind: "live_sport",
      key: `live-${match.id}`,
      match,
    }));

    const odSlides: HeroCarouselSlide[] = sportsCarousel.onDemandItems.map((item) => ({
      kind: "sports_ondemand",
      key: `sod-${item.media_type}-${item.id}`,
      item,
    }));

    // Strictly alternate Live Sports & Sports On Demand
    const balancedSports: HeroCarouselSlide[] = [];
    const maxSports = Math.max(liveSlides.length, odSlides.length);
    for (let i = 0; i < maxSports; i++) {
      if (liveSlides[i]) balancedSports.push(liveSlides[i]);
      if (odSlides[i]) balancedSports.push(odSlides[i]);
    }

    // 1. SPORTS ON DEMAND TAB -> Strictly Sports ONLY
    if (activeTab === "Sports On Demand") {
      return buildBalancedFeaturedMix({
        mode: "sports_only",
        movies: [],
        tvShows: [],
        sports: balancedSports,
        maxSlides: 12,
      }).map((entry) => entry.value);
    }

    // 2. MOVIES & IN THEATERS TABS -> Strictly Movies ONLY (Zero TV, Zero Sports!)
    if (activeTab === "Movies" || activeTab === "In Theaters") {
      const pureMovies = heroItems.filter((item) => getDetailsSearch(item).type === "movie");
      return buildBalancedFeaturedMix({
        mode: "movies_only",
        movies: pureMovies,
        tvShows: [],
        sports: [],
        maxSlides: 12,
      }).map((entry) => ({
        kind: "media" as const,
        key: `media-${entry.value.id}`,
        item: entry.value,
      }));
    }

    // 3. TV SHOWS TAB -> Strictly TV-Appropriate Content ONLY (TV Shows + TV Sports, Zero Movies!)
    if (activeTab === "TV Shows") {
      const pureTv = heroItems.filter((item) => getDetailsSearch(item).type === "tv");
      return buildBalancedFeaturedMix({
        mode: "tv_and_sports",
        movies: [],
        tvShows: pureTv,
        sports: balancedSports,
        maxSlides: 12,
      }).map((entry) =>
        entry.bucket === "sport"
          ? entry.value
          : {
              kind: "media" as const,
              key: `media-${entry.value.id}`,
              item: entry.value,
            }
      );
    }

    // 4. HOME TAB -> Personalized Algorithm (Watched + In-Progress + Favorites + Saved + Cast + Studios + Ratings + Genres)
    //    with Recent Top-Liked TMDB / In Theaters / Just-Released TV + Sports Fallback,
    //    STRICTLY spaced in comforting Movie -> TV -> Movie -> TV -> Sport cadence (ZERO clumping!)
    if (activeTab === "Home") {
      const fallbackMovies = heroItems.filter(
        (item) => getDetailsSearch(item).type === "movie"
      ) as FeaturedMediaItem[];
      const fallbackTv = heroItems.filter(
        (item) => getDetailsSearch(item).type === "tv"
      ) as FeaturedMediaItem[];

      const algoMovies =
        homeFeatured && homeFeatured.movies.length > 0
          ? homeFeatured.movies
          : fallbackMovies;
      const algoTv =
        homeFeatured && homeFeatured.tvShows.length > 0
          ? homeFeatured.tvShows
          : fallbackTv;

      return buildBalancedFeaturedMix({
        mode: "home",
        movies: algoMovies,
        tvShows: algoTv,
        sports: balancedSports,
        maxSlides: 15,
      }).map((entry) =>
        entry.bucket === "sport"
          ? entry.value
          : {
              kind: "media" as const,
              key: `media-${entry.value.id}`,
              item: entry.value,
            }
      );
    }

    // 5. MY LIST TAB -> Balanced Movie -> TV -> Movie -> TV suggestions
    const listMovies = heroItems.filter((item) => getDetailsSearch(item).type === "movie");
    const listTv = heroItems.filter((item) => getDetailsSearch(item).type === "tv");
    return buildBalancedFeaturedMix({
      mode: "home",
      movies: listMovies,
      tvShows: listTv,
      sports: [],
      maxSlides: 12,
    }).map((entry) => ({
      kind: "media" as const,
      key: `media-${entry.value.id}`,
      item: entry.value as MediaItem,
    }));
  }, [heroItems, homeFeatured, sportsCarousel, activeTab]);

  useEffect(() => {
    setCurrentHeroIndex(0);
  }, [carouselSlides.length, activeTab, moodPreset]);

  useEffect(() => {
    if (carouselSlides.length <= 1 || heroPaused || reducedMotion) return;

    const interval = setInterval(() => {
      setCurrentHeroIndex((prevIndex) => (prevIndex + 1) % carouselSlides.length);
    }, 6000);

    return () => clearInterval(interval);
  }, [carouselSlides.length, heroPaused, reducedMotion]);

  const gridColsClass = useMemo(() => {
    if (cardSize === "small") return "rabtv-idx-grid rabtv-idx-grid--small";
    if (cardSize === "medium") return "rabtv-idx-grid rabtv-idx-grid--medium";
    return "rabtv-idx-grid rabtv-idx-grid--large";
  }, [cardSize]);

  const themeStyles =
    {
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
    }[appTheme] ?? {
      bg: "bg-gradient-to-br from-slate-950/70 via-purple-950/35 to-slate-950/80",
      cardGradient: "from-purple-950/80 via-slate-900 to-indigo-950/80",
      btnActive:
        "bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 text-white shadow-lg shadow-violet-600/30",
      accentText: "text-violet-300",
      borderGlow: "border-violet-500/35",
    };

  const getPrimaryBgColor = (theme: AppTheme) => {
    switch (theme) {
      case "red":
        return "bg-gradient-to-r from-red-600 via-rose-600 to-orange-600 text-white shadow-lg shadow-red-600/30";
      case "midnight":
        return "bg-gradient-to-r from-blue-600 via-cyan-600 to-sky-600 text-white shadow-lg shadow-blue-600/30";
      case "emerald":
        return "bg-gradient-to-r from-emerald-600 via-teal-600 to-green-600 text-white shadow-lg shadow-emerald-600/30";
      case "amber":
        return "bg-gradient-to-r from-amber-500 via-amber-600 to-yellow-600 text-white shadow-lg shadow-amber-600/30";
      case "cyan":
        return "bg-gradient-to-r from-cyan-600 via-teal-600 to-blue-600 text-white shadow-lg shadow-cyan-600/30";
      case "violet":
      default:
        return "bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 text-white shadow-lg shadow-violet-600/30";
    }
  };

  const getThemeArrowColor = (theme: AppTheme) => {
    switch (theme) {
      case "red":
        return "text-red-400 drop-shadow-[0_0_8px_rgba(248,113,113,0.8)]";
      case "midnight":
        return "text-blue-400 drop-shadow-[0_0_8px_rgba(96,165,250,0.8)]";
      case "emerald":
        return "text-emerald-300 drop-shadow-[0_0_8px_rgba(110,231,183,0.8)]";
      case "amber":
        return "text-amber-300 drop-shadow-[0_0_8px_rgba(252,211,77,0.8)]";
      case "cyan":
        return "text-cyan-300 drop-shadow-[0_0_8px_rgba(103,232,249,0.8)]";
      case "violet":
      default:
        return "text-purple-400 drop-shadow-[0_0_8px_rgba(192,132,252,0.8)]";
    }
  };

  const handleCardSizeSwitch = (sz: CardSize) => {
    tapClick();
    saveCardSize(sz);
    setCardSize(sz);
    window.dispatchEvent(new Event("rabtv_settings_updated"));
  };

  const safeHeroIndex =
    carouselSlides.length > 0 ? currentHeroIndex % carouselSlides.length : 0;
  const activeSlide = carouselSlides.length > 0 ? carouselSlides[safeHeroIndex] : null;
  const activeAlert =
    sportAlerts.length > 0 ? sportAlerts[activeAlertIndex % sportAlerts.length] : null;

  const handleDismissAlert = (matchId: string) => {
    dismissSportAlert(matchId);
    setSportAlerts((prev) => prev.filter((a) => a.match.id !== matchId));
  };

  return (
    <main className={`min-h-screen w-full max-w-full overflow-x-clip box-border ${themeStyles.bg} text-slate-100 transition-colors duration-300 pb-24 relative`}>
      <style>{INDEX_OVERHAUL_STYLES}</style>
      <AppWallpaper />
      <div className="relative z-10 w-full box-border">
        {/* Top Navigation Bar — 8 Interlocking Puzzle Buttons Forming ONE Seamless Neon Bar */}
        <nav aria-label="Main Categories" className="mb-2 sm:mb-3 mt-1 px-1.5 sm:px-4">
          <div className="mx-auto flex max-w-7xl items-center justify-center text-center">
            <PuzzleNavBar
              tabs={visibleNavTabs}
              activeTab={activeTab}
              onSelect={handleTabSelect}
              savedPageByTab={Object.fromEntries(
                visibleNavTabs.map((t) => [t, perTabMemoryRef.current[t]?.page])
              )}
            />
          </div>
        </nav>

        {/* Floating Quick Action Toast */}
        {toastMsg && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-2xl border border-white/25 bg-black/92 px-4 py-2.5 text-xs font-black text-white shadow-2xl">
            {toastMsg}
          </div>
        )}

        <div className="mx-auto max-w-7xl px-3 sm:px-6 overflow-x-hidden flex flex-col items-center space-y-5">
          {/* PERSONALIZED LIVE & UPCOMING SPORTS ALERT BANNER */}
          {activeAlert && (activeTab === "Home" || activeTab === "Sports On Demand") && (
            <div
              className={`w-full rounded-2xl border px-3.5 sm:px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-xl ${
                activeAlert.isLiveNow
                  ? "bg-gradient-to-r from-red-950/92 via-zinc-950/92 to-amber-950/85 border-red-400/70"
                  : "bg-gradient-to-r from-zinc-950/92 via-slate-950/90 to-cyan-950/85 border-amber-400/55"
              }`}
            >
              <div className="min-w-0 w-full sm:flex-1 space-y-1 text-left">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`whitespace-nowrap shrink-0 rounded-full px-2.5 py-0.5 text-[9.5px] font-black uppercase tracking-wider ${
                      activeAlert.isLiveNow
                        ? "bg-red-600 text-white animate-pulse"
                        : "bg-amber-500/25 border border-amber-400/60 text-amber-200"
                    }`}
                  >
                    {activeAlert.isLiveNow ? "● LIVE NOW" : `⏰ ${activeAlert.timeLabel}`}
                  </span>
                  <span className="whitespace-nowrap text-[10px] font-extrabold uppercase tracking-wider text-cyan-300">
                    For {activeAlert.sportLabel} Fans
                  </span>
                </div>
                <p className="text-xs sm:text-sm font-black text-white line-clamp-2 sm:truncate">
                  {activeAlert.headline}
                </p>
                <p className="text-[11px] text-zinc-300 line-clamp-2 sm:line-clamp-1">
                  {activeAlert.subtext}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0 self-start sm:self-center">
                <button
                  type="button"
                  onClick={() =>
                    navigate({
                      to: "/live-tv" as any,
                      search: {
                        view: "sports",
                        sport: activeAlert.sport,
                        matchId: activeAlert.match.id,
                      } as any,
                    })
                  }
                  className={`rounded-xl px-3.5 py-2 text-[11px] font-black uppercase tracking-wide text-white shadow cursor-pointer transition hover:scale-105 ${
                    activeAlert.isLiveNow
                      ? "bg-gradient-to-r from-red-600 to-amber-500"
                      : themeStyles.btnActive
                  }`}
                >
                  {activeAlert.isLiveNow ? "▶ Watch Live" : "📡 View Game"}
                </button>
                {sportAlerts.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setActiveAlertIndex((i) => (i + 1) % sportAlerts.length)
                    }
                    title="Next game alert"
                    className="rounded-xl bg-white/10 hover:bg-white/20 px-2.5 py-2 text-[11px] font-extrabold text-white cursor-pointer"
                  >
                    Next ({(activeAlertIndex % sportAlerts.length) + 1}/{sportAlerts.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDismissAlert(activeAlert.match.id)}
                  aria-label="Dismiss sport alert"
                  className="rounded-xl bg-white/10 hover:bg-white/20 px-2.5 py-2 text-[11px] font-bold text-zinc-300 hover:text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>
          )}

          {/* ====================================================================
              WRAPPER 1 (FULL-SIZE PRISTINE HERO BANNER) +
              WRAPPER 2 (SEPARATE CUSTOM-ARMORED INFO & CONTROLS WRAPPER)
              - Banner wrapper has ZERO overlays, ZERO height shrinkage, and
                100% width x 100% height image fill (`object-fill`) on every device!
              - Details wrapper sits completely separate below with custom
                `rabbit-tv-details-panel-background.jpg` artwork & armored buttons!
              ==================================================================== */}
          {activeSlide ? (
            <div className="rabtv-idx-hero-stack">
              {activeSlide.kind === "media" ? (
                <>
                  {/* WRAPPER 1: STANDALONE FULL-SIZE PRISTINE HERO BANNER (ZERO OVERLAYS!) */}
                  <section className="w-full" aria-label="Featured Cover Art">
                    <Link
                      to="/details"
                      search={getDetailsSearch(activeSlide.item)}
                      onClick={() =>
                        recordSportsFromTitle(
                          `${activeSlide.item.title} ${activeSlide.item.genre || ""}`,
                          1.5
                        )
                      }
                      className="rabtv-idx-hero-banner-wrap group focus:outline-none"
                      aria-label={`Watch ${activeSlide.item.title}`}
                    >
                      <img
                        src={getHeroBackdropUrl(activeSlide.item)}
                        alt={activeSlide.item.title}
                        className="rabtv-idx-hero-banner-img"
                      />
                    </Link>
                  </section>

                  {/* WRAPPER 2: SEPARATE CUSTOM-ARMORED INFO & CONTROLS WRAPPER */}
                  <section
                    aria-label="Featured Title Details"
                    className={`rabtv-idx-hero-info-wrap ${
                      isLowRam ? "" : "rabtv-idx-hero-info-wrap--rich"
                    }`}
                  >
                    {!isLowRam && (
                      <>
                        <div
                          className="rabtv-idx-hero-info-bg"
                          aria-hidden="true"
                          style={{ backgroundImage: `url(${IMG_IDX_DETAILS_PANEL_BG})` }}
                        />
                        <div className="rabtv-idx-hero-info-scrim" aria-hidden="true" />
                      </>
                    )}

                    <div className="relative z-10 space-y-3 text-left">
                      {/* Row 1: Metadata Badges Left + Carousel Controls Right */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span
                            className={`rounded-full border border-white/20 bg-black/80 px-3 py-1 text-[10px] font-black uppercase tracking-[0.14em] ${themeStyles.accentText}`}
                          >
                            ★{" "}
                            {activeSlide.item.matchReason ||
                              `Featured • ${activeSlide.item.genre ?? "Entertainment"}`}
                          </span>
                          <span className="rounded-full border border-white/15 bg-black/80 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-cyan-200">
                            {getDetailsSearch(activeSlide.item).type === "tv"
                              ? "📺 TV Series"
                              : "🎬 Movie"}
                          </span>
                          {activeSlide.item.rating && (
                            <span className="rounded-full border border-yellow-400/45 bg-black/80 px-2.5 py-1 text-[10.5px] font-black text-yellow-300">
                              ⭐ {activeSlide.item.rating}
                            </span>
                          )}
                          {activeSlide.item.year && (
                            <span className="rounded-full border border-white/15 bg-black/75 px-2.5 py-1 text-[10.5px] font-bold text-slate-200 tabular-nums">
                              {activeSlide.item.year}
                            </span>
                          )}
                        </div>

                        {carouselSlides.length > 1 && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              aria-label={heroPaused ? "Resume hero slideshow" : "Pause hero slideshow"}
                              onClick={() => setHeroPaused((p) => !p)}
                              className="h-8 w-8 rounded-full bg-black/80 hover:bg-white/15 border border-white/25 text-xs font-black text-white cursor-pointer flex items-center justify-center"
                              title={heroPaused ? "Resume auto-cycle" : "Pause auto-cycle"}
                            >
                              {heroPaused ? "▶" : "❚❚"}
                            </button>
                            <button
                              type="button"
                              aria-label="Previous featured slide"
                              onClick={() =>
                                setCurrentHeroIndex(
                                  (prev) => (prev - 1 + carouselSlides.length) % carouselSlides.length
                                )
                              }
                              className="h-8 w-8 rounded-full bg-black/80 hover:bg-white/15 border border-white/25 text-xs font-black text-white cursor-pointer flex items-center justify-center"
                            >
                              ◀
                            </button>
                            <span className="rounded-full bg-black/80 border border-white/20 px-2.5 py-1 text-[10.5px] font-extrabold text-zinc-200 tabular-nums">
                              {safeHeroIndex + 1} / {carouselSlides.length}
                            </span>
                            <button
                              type="button"
                              aria-label="Next featured slide"
                              onClick={() =>
                                setCurrentHeroIndex((prev) => (prev + 1) % carouselSlides.length)
                              }
                              className="h-8 w-8 rounded-full bg-black/80 hover:bg-white/15 border border-white/25 text-xs font-black text-white cursor-pointer flex items-center justify-center"
                            >
                              ▶
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Row 2: Title & Description */}
                      <div className="space-y-1">
                        <h2 className="text-xl sm:text-3xl lg:text-4xl font-black text-white leading-tight line-clamp-2 drop-shadow">
                          {activeSlide.item.title}
                        </h2>
                        {activeSlide.item.description && (
                          <p className="text-xs sm:text-sm leading-relaxed text-slate-200 line-clamp-3 max-w-4xl">
                            {activeSlide.item.description}
                          </p>
                        )}
                      </div>

                      {/* Row 3: Custom Armored Action Buttons + Slide Jump Dots */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to="/details"
                            search={getDetailsSearch(activeSlide.item)}
                            onClick={() =>
                              recordSportsFromTitle(
                                `${activeSlide.item.title} ${activeSlide.item.genre || ""}`,
                                1.5
                              )
                            }
                            className={`rabtv-idx-art-btn inline-flex items-center justify-center gap-2 rounded-2xl px-6 sm:px-7 ${
                              largeButtons ? "py-3 text-sm" : "py-2.5 text-xs sm:text-sm"
                            } font-black uppercase tracking-wider text-white`}
                          >
                            <span
                              className="rabtv-idx-art-btn-bg"
                              aria-hidden="true"
                              style={{ backgroundImage: `url(${IMG_IDX_PLAY_BTN})` }}
                            />
                            <span className="rabtv-idx-art-btn-scrim" aria-hidden="true" />
                            <span className="relative z-10 inline-flex items-center gap-1.5 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                              <span>▶</span>
                              <span>Watch Now</span>
                            </span>
                          </Link>

                          <button
                            type="button"
                            onClick={() => handleOpenQuickPreview(activeSlide.item)}
                            className={`rabtv-idx-art-btn inline-flex items-center justify-center gap-1.5 rounded-2xl px-5 ${
                              largeButtons ? "py-3 text-sm" : "py-2.5 text-xs sm:text-sm"
                            } font-extrabold text-white cursor-pointer`}
                          >
                            <span
                              className="rabtv-idx-art-btn-bg"
                              aria-hidden="true"
                              style={{ backgroundImage: `url(${IMG_IDX_BTN_IDLE})` }}
                            />
                            <span className="rabtv-idx-art-btn-scrim" aria-hidden="true" />
                            <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                              🎬 Trailer &amp; Info
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleQuickToggleList(activeSlide.item)}
                            className={`rabtv-idx-art-btn inline-flex items-center justify-center gap-1.5 rounded-2xl px-5 ${
                              largeButtons ? "py-3 text-sm" : "py-2.5 text-xs sm:text-sm"
                            } font-extrabold text-white cursor-pointer`}
                          >
                            <span
                              className="rabtv-idx-art-btn-bg"
                              aria-hidden="true"
                              style={{
                                backgroundImage: `url(${
                                  myListIdSet.has(String(activeSlide.item.id).replace(/^(movie|tv)-/i, ""))
                                    ? IMG_IDX_BTN_ACTIVE
                                    : IMG_IDX_BTN_IDLE
                                })`,
                              }}
                            />
                            <span className="rabtv-idx-art-btn-scrim" aria-hidden="true" />
                            <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                              {myListIdSet.has(String(activeSlide.item.id).replace(/^(movie|tv)-/i, ""))
                                ? "✓ In My List"
                                : "+ My List"}
                            </span>
                          </button>
                        </div>

                        {carouselSlides.length > 1 && (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {carouselSlides.slice(0, 12).map((sl, idx) => (
                              <button
                                key={sl.key}
                                type="button"
                                onClick={() => setCurrentHeroIndex(idx)}
                                aria-label={`Jump to featured slide ${idx + 1}`}
                                className={`h-2 rounded-full transition-all cursor-pointer ${
                                  idx === safeHeroIndex
                                    ? "w-6 bg-white shadow"
                                    : "w-2 bg-white/30 hover:bg-white/60"
                                }`}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </section>
                </>
              ) : activeSlide.kind === "live_sport" ? (
                <>
                  {/* WRAPPER 1: STANDALONE FULL-SIZE LIVE SPORT VISUAL STAGE */}
                  <section className="w-full" aria-label="Featured Live Game">
                    <button
                      type="button"
                      onClick={() =>
                        navigate({
                          to: "/live-tv" as any,
                          search: {
                            view: "sports",
                            sport: normalizeSportCategoryId(activeSlide.match.category),
                            matchId: activeSlide.match.id,
                          } as any,
                        })
                      }
                      className="rabtv-idx-hero-banner-wrap w-full cursor-pointer focus:outline-none flex items-center justify-center bg-gradient-to-br from-zinc-950 via-slate-950 to-black"
                    >
                      {activeSlide.match.posterUrl ? (
                        <img
                          src={activeSlide.match.posterUrl}
                          alt={activeSlide.match.title}
                          className="rabtv-idx-hero-banner-img"
                        />
                      ) : activeSlide.match.homeTeam && activeSlide.match.awayTeam ? (
                        <div className="flex items-center justify-center gap-8 sm:gap-14 px-6">
                          <div className="flex flex-col items-center gap-2 max-w-[38%]">
                            {activeSlide.match.awayTeam.badgeUrl && (
                              <img
                                src={activeSlide.match.awayTeam.badgeUrl}
                                alt={activeSlide.match.awayTeam.name}
                                style={{ width: "88px", height: "88px", objectFit: "contain" }}
                              />
                            )}
                            <span className="text-base sm:text-xl font-black text-white text-center line-clamp-1">
                              {activeSlide.match.awayTeam.name}
                            </span>
                          </div>
                          <span className="text-2xl sm:text-4xl font-black text-amber-300">VS</span>
                          <div className="flex flex-col items-center gap-2 max-w-[38%]">
                            {activeSlide.match.homeTeam.badgeUrl && (
                              <img
                                src={activeSlide.match.homeTeam.badgeUrl}
                                alt={activeSlide.match.homeTeam.name}
                                style={{ width: "88px", height: "88px", objectFit: "contain" }}
                              />
                            )}
                            <span className="text-base sm:text-xl font-black text-white text-center line-clamp-1">
                              {activeSlide.match.homeTeam.name}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <span className="text-6xl">{activeSlide.match.sportIcon}</span>
                      )}
                    </button>
                  </section>

                  {/* WRAPPER 2: SEPARATE CUSTOM-ARMORED LIVE SPORT DETAILS WRAPPER */}
                  <section
                    aria-label="Featured Live Game Details"
                    className={`rabtv-idx-hero-info-wrap ${
                      isLowRam ? "" : "rabtv-idx-hero-info-wrap--rich"
                    }`}
                  >
                    {!isLowRam && (
                      <>
                        <div
                          className="rabtv-idx-hero-info-bg"
                          aria-hidden="true"
                          style={{ backgroundImage: `url(${IMG_IDX_DETAILS_PANEL_BG})` }}
                        />
                        <div className="rabtv-idx-hero-info-scrim" aria-hidden="true" />
                      </>
                    )}

                    <div className="relative z-10 space-y-3 text-left">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-widest ${
                              activeSlide.match.isLive
                                ? "bg-red-600 text-white animate-pulse"
                                : "bg-amber-500/25 border border-amber-400/60 text-amber-200"
                            }`}
                          >
                            {activeSlide.match.isLive ? "● LIVE GAME & STATS" : "⏰ TODAY'S GAME"}
                          </span>
                          <span className="rounded-full bg-black/80 border border-cyan-400/45 px-2.5 py-1 text-[10.5px] font-extrabold text-cyan-200">
                            {activeSlide.match.sportIcon} {activeSlide.match.sportLabel}
                          </span>
                        </div>

                        {carouselSlides.length > 1 && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setHeroPaused((p) => !p)}
                              className="h-8 w-8 rounded-full bg-black/80 border border-white/25 text-xs font-black text-white cursor-pointer flex items-center justify-center"
                            >
                              {heroPaused ? "▶" : "❚❚"}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setCurrentHeroIndex(
                                  (prev) => (prev - 1 + carouselSlides.length) % carouselSlides.length
                                )
                              }
                              className="h-8 w-8 rounded-full bg-black/80 border border-white/25 text-xs font-black text-white cursor-pointer flex items-center justify-center"
                            >
                              ◀
                            </button>
                            <span className="rounded-full bg-black/80 border border-white/20 px-2.5 py-1 text-[10.5px] font-extrabold text-zinc-200 tabular-nums">
                              {safeHeroIndex + 1} / {carouselSlides.length}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setCurrentHeroIndex((prev) => (prev + 1) % carouselSlides.length)
                              }
                              className="h-8 w-8 rounded-full bg-black/80 border border-white/25 text-xs font-black text-white cursor-pointer flex items-center justify-center"
                            >
                              ▶
                            </button>
                          </div>
                        )}
                      </div>

                      <h2 className="text-xl sm:text-3xl font-black text-white leading-tight">
                        {activeSlide.match.title}
                      </h2>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            navigate({
                              to: "/live-tv" as any,
                              search: {
                                view: "sports",
                                sport: normalizeSportCategoryId(activeSlide.match.category),
                                matchId: activeSlide.match.id,
                              } as any,
                            })
                          }
                          className="rabtv-idx-art-btn rounded-2xl px-6 py-2.5 text-xs sm:text-sm font-black uppercase text-white cursor-pointer"
                        >
                          <span
                            className="rabtv-idx-art-btn-bg"
                            aria-hidden="true"
                            style={{ backgroundImage: `url(${IMG_IDX_PLAY_BTN})` }}
                          />
                          <span className="rabtv-idx-art-btn-scrim" aria-hidden="true" />
                          <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                            ▶ Open Game Center &amp; Live Stats
                          </span>
                        </button>

                        {carouselSlides.length > 1 && (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {carouselSlides.slice(0, 12).map((sl, idx) => (
                              <button
                                key={sl.key}
                                type="button"
                                onClick={() => setCurrentHeroIndex(idx)}
                                aria-label={`Jump to featured slide ${idx + 1}`}
                                className={`h-2 rounded-full transition-all cursor-pointer ${
                                  idx === safeHeroIndex ? "w-6 bg-white shadow" : "w-2 bg-white/30"
                                }`}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </section>
                </>
              ) : (
                <>
                  {/* WRAPPER 1: STANDALONE FULL-SIZE SPORTS ON DEMAND BANNER (ZERO OVERLAYS!) */}
                  <section className="w-full" aria-label="Featured Sports On Demand">
                    <button
                      type="button"
                      onClick={() => {
                        recordSportWatch(activeSlide.item.sportId, 2, activeSlide.item.title);
                        setHeroSportReplayItem(activeSlide.item);
                      }}
                      className="rabtv-idx-hero-banner-wrap group focus:outline-none w-full cursor-pointer"
                    >
                      {activeSlide.item.posterUrl && (
                        <img
                          src={activeSlide.item.posterUrl}
                          alt={activeSlide.item.title}
                          className="!object-cover !object-center w-full h-full block"
                        />
                      )}
                    </button>
                  </section>

                  {/* WRAPPER 2: SEPARATE CUSTOM-ARMORED SPORTS ON DEMAND INFO WRAPPER */}
                  <section
                    aria-label="Featured Sports On Demand Details"
                    className={`rabtv-idx-hero-info-wrap ${
                      isLowRam ? "" : "rabtv-idx-hero-info-wrap--rich"
                    }`}
                  >
                    {!isLowRam && (
                      <>
                        <div
                          className="rabtv-idx-hero-info-bg"
                          aria-hidden="true"
                          style={{ backgroundImage: `url(${IMG_IDX_DETAILS_PANEL_BG})` }}
                        />
                        <div className="rabtv-idx-hero-info-scrim" aria-hidden="true" />
                      </>
                    )}

                    <div className="relative z-10 space-y-3 text-left">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="rounded-full bg-black/80 border border-amber-400/60 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-amber-200">
                          {activeSlide.item.sportIcon} {activeSlide.item.sportLabel} On Demand • For You
                        </span>

                        {carouselSlides.length > 1 && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setHeroPaused((p) => !p)}
                              className="h-8 w-8 rounded-full bg-black/80 border border-white/25 text-xs font-black text-white cursor-pointer flex items-center justify-center"
                            >
                              {heroPaused ? "▶" : "❚❚"}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setCurrentHeroIndex(
                                  (prev) => (prev - 1 + carouselSlides.length) % carouselSlides.length
                                )
                              }
                              className="h-8 w-8 rounded-full bg-black/80 border border-white/25 text-xs font-black text-white cursor-pointer flex items-center justify-center"
                            >
                              ◀
                            </button>
                            <span className="rounded-full bg-black/80 border border-white/20 px-2.5 py-1 text-[10.5px] font-extrabold text-zinc-200 tabular-nums">
                              {safeHeroIndex + 1} / {carouselSlides.length}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setCurrentHeroIndex((prev) => (prev + 1) % carouselSlides.length)
                              }
                              className="h-8 w-8 rounded-full bg-black/80 border border-white/25 text-xs font-black text-white cursor-pointer flex items-center justify-center"
                            >
                              ▶
                            </button>
                          </div>
                        )}
                      </div>

                      <h2 className="text-xl sm:text-3xl font-black text-white leading-tight">
                        {activeSlide.item.title}
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-200 line-clamp-2">
                        {activeSlide.item.overview || `Watch ${activeSlide.item.sportLabel} on demand`}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            recordSportWatch(activeSlide.item.sportId, 2, activeSlide.item.title);
                            setHeroSportReplayItem(activeSlide.item);
                          }}
                          className="rabtv-idx-art-btn inline-flex items-center gap-2 rounded-2xl px-6 py-2.5 text-xs sm:text-sm font-black uppercase text-white cursor-pointer"
                        >
                          <span
                            className="rabtv-idx-art-btn-bg"
                            aria-hidden="true"
                            style={{ backgroundImage: `url(${IMG_IDX_PLAY_BTN})` }}
                          />
                          <span className="rabtv-idx-art-btn-scrim" aria-hidden="true" />
                          <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                            ▶ Watch Game Replay
                          </span>
                        </button>

                        {carouselSlides.length > 1 && (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {carouselSlides.slice(0, 12).map((sl, idx) => (
                              <button
                                key={sl.key}
                                type="button"
                                onClick={() => setCurrentHeroIndex(idx)}
                                aria-label={`Jump to featured slide ${idx + 1}`}
                                className={`h-2 rounded-full transition-all cursor-pointer ${
                                  idx === safeHeroIndex ? "w-6 bg-white shadow" : "w-2 bg-white/30"
                                }`}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </section>
                </>
              )}
            </div>
          ) : activeTab !== "Sports On Demand" ? (
            <section className="rabtv-idx-hero-banner-wrap flex items-center justify-center">
              <div className="text-slate-300 text-center px-4 text-sm font-bold">
                {loading ? `Loading ${activeTab}...` : error ?? "No media found in this section."}
              </div>
            </section>
          ) : null}

          {/* ====================================================================
              UNIFIED INTERACTIVE ACTION DECK
              All buttons share ONE consistent armored pill-button style, properly
              sized and strictly centered inside the metal tray bay!
              ==================================================================== */}
          {activeTab !== "Sports On Demand" && (
            <section
              className={`rabtv-idx-tray ${
                isLowRam ? "" : "rabtv-idx-tray--rich"
              } w-full`}
            >
              {!isLowRam && (
                <>
                  <div
                    className="rabtv-idx-plate-art"
                    aria-hidden="true"
                    style={{ backgroundImage: `url(${IMG_IDX_TOP_TRAY})` }}
                  />
                  <div className="rabtv-idx-plate-scrim" aria-hidden="true" />
                </>
              )}

              <div
                className={`relative z-10 w-full grid gap-2.5 sm:gap-4 ${
                  remoteBranding.movieClubEnabled !== false && chatVisible
                    ? "grid-cols-2 md:grid-cols-4"
                    : remoteBranding.movieClubEnabled !== false || chatVisible
                      ? "grid-cols-1 sm:grid-cols-3"
                      : "grid-cols-2"
                }`}
              >
                <button
                  type="button"
                  onClick={openMovieNightModal}
                  title="Build a curated 3-movie lineup by mood, era & runtime"
                  className="rabtv-idx-pill-btn w-full h-12 sm:h-14 rounded-2xl px-4 text-xs sm:text-sm font-black text-white cursor-pointer flex items-center justify-center"
                >
                  <span
                    className="rabtv-idx-pill-btn-bg"
                    aria-hidden="true"
                    style={{ backgroundImage: `url(${IMG_IDX_PILL_ACTIVE})` }}
                  />
                  <span className="rabtv-idx-pill-btn-scrim" aria-hidden="true" />
                  <span className="relative z-10 inline-flex items-center gap-2 whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                    <span>🍿</span>
                    <span>Movie Night</span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void spinSurpriseMe("any")}
                  title="Spin the Surprise Me Roulette for a random unwatched pick"
                  className="rabtv-idx-pill-btn w-full h-12 sm:h-14 rounded-2xl px-4 text-xs sm:text-sm font-black text-white cursor-pointer flex items-center justify-center"
                >
                  <span
                    className="rabtv-idx-pill-btn-bg"
                    aria-hidden="true"
                    style={{ backgroundImage: `url(${IMG_IDX_PILL_INACTIVE})` }}
                  />
                  <span className="rabtv-idx-pill-btn-scrim" aria-hidden="true" />
                  <span className="relative z-10 inline-flex items-center gap-2 whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                    <span>🎲</span>
                    <span>Surprise Me</span>
                  </span>
                </button>

                {remoteBranding.movieClubEnabled !== false && (
                  <button
                    type="button"
                    onClick={() => navigate({ to: "/community" as any })}
                    title="Open RABBiT TV Movie Club community"
                    className="rabtv-idx-pill-btn w-full h-12 sm:h-14 rounded-2xl px-4 text-xs sm:text-sm font-black text-white cursor-pointer flex items-center justify-center"
                  >
                    <span
                      className="rabtv-idx-pill-btn-bg"
                      aria-hidden="true"
                      style={{ backgroundImage: `url(${IMG_IDX_PILL_INACTIVE})` }}
                    />
                    <span className="rabtv-idx-pill-btn-scrim" aria-hidden="true" />
                    <span className="relative z-10 inline-flex items-center gap-2 whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                      <span>🎬</span>
                      <span>Movie Club</span>
                    </span>
                  </button>
                )}

                {chatVisible && (
                  <button
                    type="button"
                    onClick={() => triggerOpenUserChat({ initialTab: "chats" })}
                    title="Open Watch Buddy Messenger"
                    className="rabtv-idx-pill-btn w-full h-12 sm:h-14 rounded-2xl px-4 text-xs sm:text-sm font-black text-white cursor-pointer flex items-center justify-center"
                  >
                    <span
                      className="rabtv-idx-pill-btn-bg"
                      aria-hidden="true"
                      style={{ backgroundImage: `url(${IMG_IDX_PILL_INACTIVE})` }}
                    />
                    <span className="rabtv-idx-pill-btn-scrim" aria-hidden="true" />
                    <span className="relative z-10 inline-flex items-center gap-2 whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                      <span>💬</span>
                      <span>Messenger</span>
                    </span>
                  </button>
                )}
              </div>
            </section>
          )}

          {/* ====================================================================
              RESTORED CONTINUE WATCHING RAIL ON HOME (With Live Progress Bars!)
              ==================================================================== */}
          {activeTab === "Home" && inProgressHistory.length > 0 && (
            <section className="w-full space-y-2.5">
              <div className="rabtv-idx-section-hdr shadow-lg">
                <div
                  className="rabtv-idx-section-hdr-bg"
                  aria-hidden="true"
                  style={{ backgroundImage: `url(${IMG_IDX_SECTION_BANNER})` }}
                />
                <div className="rabtv-idx-section-hdr-scrim" aria-hidden="true" />
                <h3 className="relative z-10 text-sm sm:text-lg font-black text-white truncate">
                  ⏳ Continue Watching ({inProgressHistory.length})
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    switchToTabPreservingState("My List");
                    setMyListSubTab("in_progress");
                  }}
                  className="relative z-10 rounded-full bg-black/75 border border-white/20 px-3 py-1 text-[11px] font-extrabold text-white hover:bg-white/15 cursor-pointer shrink-0"
                >
                  View All →
                </button>
              </div>

              <div className="w-full overflow-x-auto scrollbar-none pb-1.5">
                <div className="w-max min-w-full flex items-stretch justify-center gap-3 px-1">
                {inProgressHistory.slice(0, 12).map((h: any) => {
                  const pct = Math.max(4, Math.min(99, Number(h.progressPercent) || 12));
                  return (
                    <Link
                      key={`cw-${h.id}`}
                      to="/details"
                      search={getDetailsSearch(h)}
                      className={`group shrink-0 w-44 sm:w-52 rounded-2xl border ${themeStyles.borderGlow} bg-black/85 overflow-hidden shadow-xl transition hover:-translate-y-0.5 flex flex-col`}
                    >
                      <div className="relative h-28 sm:h-32 w-full bg-black overflow-hidden">
                        <img
                          src={h.image}
                          alt={h.title}
                          loading="lazy"
                          className="h-full w-full object-fill object-center group-hover:scale-[1.03] transition duration-300"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-transparent" />
                        <span className="absolute top-2 right-2 rounded-full bg-black/80 border border-white/20 px-2 py-0.5 text-[9.5px] font-black text-white tabular-nums">
                          {pct}%
                        </span>
                        <span className="absolute bottom-2 right-2 h-8 w-8 rounded-full bg-white/95 text-black text-xs font-black flex items-center justify-center shadow-lg">
                          ▶
                        </span>
                      </div>
                      <div className="p-2.5 space-y-1.5 text-left">
                        <p className="text-xs font-black text-white truncate">{h.title}</p>
                        <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${pct}%`,
                              background: "var(--idx-accent-grad)",
                            }}
                          />
                        </div>
                      </div>
                    </Link>
                  );
                })}
                </div>
              </div>
            </section>
          )}

          {/* ====================================================================
              NEW ON-AIR LIVE TV QUICK-TUNE STRIP ON HOME (With Live Show & End Time!)
              ==================================================================== */}
          {activeTab === "Home" &&
            remoteBranding.liveTvEnabled !== false &&
            livePreviewChannels.length > 0 && (
              <section className="w-full space-y-2.5">
                <div className="rabtv-idx-section-hdr shadow-lg">
                  <div
                    className="rabtv-idx-section-hdr-bg"
                    aria-hidden="true"
                    style={{ backgroundImage: `url(${IMG_IDX_SECTION_BANNER})` }}
                  />
                  <div className="rabtv-idx-section-hdr-scrim" aria-hidden="true" />
                  <h3 className="relative z-10 text-sm sm:text-lg font-black text-white truncate">
                    📡 On Air Now — Quick Live TV
                  </h3>
                  <button
                    type="button"
                    onClick={() => navigate({ to: "/live-tv" })}
                    className="relative z-10 rounded-full bg-black/75 border border-white/20 px-3 py-1 text-[11px] font-extrabold text-white hover:bg-white/15 cursor-pointer shrink-0"
                  >
                    Full Guide →
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  {livePreviewChannels.map((ch) => {
                    const guide = getChannelNowNext(ch, epgTick);
                    const endsStr = formatEndsAtLabel(guide.now, clockFormat);
                    return (
                      <Link
                        key={`idx-ltv-${ch.channelId}`}
                        to="/live-player"
                        search={{
                          url: ch.streamUrl || ch.url,
                          title: ch.displayTitle || ch.title,
                          logo: ch.logo || "",
                          channelId: ch.channelId,
                        }}
                        className={`rounded-2xl border ${themeStyles.borderGlow} bg-black/80 hover:bg-black/95 p-2.5 text-left transition hover:-translate-y-0.5 flex flex-col justify-between gap-2`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="h-9 w-11 shrink-0 rounded-lg bg-black border border-white/15 p-1 flex items-center justify-center overflow-hidden">
                            {ch.logo ? (
                              <img
                                src={ch.logo}
                                alt={ch.displayTitle || ch.title}
                                loading="lazy"
                                className="max-h-full max-w-full object-contain"
                              />
                            ) : (
                              <span className="text-[9px] font-black text-emerald-300">LIVE</span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-[11px] font-black text-white truncate">
                              {ch.displayTitle || ch.title}
                            </p>
                            <span className="inline-flex items-center gap-1 text-[9px] font-extrabold text-emerald-300">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                              LIVE
                            </span>
                          </div>
                        </div>

                        {guide.now?.title ? (
                          <div className="space-y-0.5">
                            <p className="text-[10px] font-bold text-zinc-100 truncate">
                              {guide.now.title}
                            </p>
                            {endsStr && (
                              <p className="text-[9px] text-zinc-400 truncate tabular-nums">
                                {endsStr}
                              </p>
                            )}
                          </div>
                        ) : (
                          <p className="text-[9.5px] text-zinc-400 truncate">
                            {ch.region?.marketLabel || ch.category || "Live Broadcast"}
                          </p>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </section>
            )}

          {/* GENRES & MOOD PRESETS PANEL (Pre-Made Theme-Shifted RABBiT TV Panel) + STATIC CENTERED PROVIDERS */}
          {activeTab !== "My List" && activeTab !== "Sports On Demand" && (
            <section className="space-y-3 flex flex-col items-center justify-center text-center w-full">
              {/* Pre-Made RABBiT TV Theme-Shifted Panel Wrapper for Genres & Moods (Zero Static Colors!) */}
              <div
                className={`rabtv-idx-hero-info-wrap ${
                  isLowRam ? "" : "rabtv-idx-hero-info-wrap--rich"
                } w-full`}
              >
                {!isLowRam && (
                  <>
                    <div
                      className="rabtv-idx-hero-info-bg"
                      aria-hidden="true"
                      style={{ backgroundImage: `url(${IMG_IDX_DETAILS_PANEL_BG})` }}
                    />
                    <div className="rabtv-idx-hero-info-scrim" aria-hidden="true" />
                  </>
                )}

                <div className="relative z-10 w-full space-y-3">
                  {/* Genre Filter Tabs */}
                  <div className="flex justify-center w-full">
                    <ArmoredTabBar
                      options={genreCategories.map((genre) => ({ id: genre, label: genre }))}
                      activeId={selectedGenre}
                      onSelect={handleGenreSelect}
                      variant="sub"
                      ariaLabel="Genre Filter Tabs"
                      maxWidthClass="max-w-5xl"
                    />
                  </div>

                  {/* Subtle Theme-Synced Divider Between Genres & Moods */}
                  <div
                    className="w-full h-px opacity-60"
                    style={{ background: "var(--idx-border-subtle)" }}
                    aria-hidden="true"
                  />

                  {/* Mood & Era Filter Tabs */}
                  <div className="flex justify-center w-full">
                    <ArmoredTabBar
                      options={MOOD_PRESETS.map((m) => ({
                        id: m.id,
                        label: m.label,
                        icon: m.icon,
                        title: m.description,
                      }))}
                      activeId={moodPreset}
                      onSelect={(id) => handleMoodSelect(id as MoodPresetId)}
                      variant="sub"
                      ariaLabel="Mood & Era Tabs"
                      maxWidthClass="max-w-5xl"
                    />
                  </div>
                </div>
              </div>

              {/* Static Centered Provider Logo Pills (No Track Bar, Smooth Zoom on Selected!) */}
              <div className="flex justify-center w-full">
                <ProviderLogoBar
                  activeProvider={providerFilter}
                  onSelectProvider={handleProviderSelect}
                  appTheme={appTheme}
                />
              </div>
            </section>
          )}

          {/* MY LIST SUB-TABS */}
          {activeTab === "My List" && (
            <section className="flex flex-wrap items-center justify-center gap-2 border-b border-white/10 pb-3 px-2 text-center w-full max-w-4xl mx-auto">
              <button
                type="button"
                onClick={() => setMyListSubTab("all")}
                className={`rounded-xl px-4 py-2 text-xs font-bold transition border cursor-pointer ${
                  myListSubTab === "all"
                    ? themeStyles.btnActive
                    : `bg-gradient-to-r ${themeStyles.cardGradient} text-slate-200 ${themeStyles.borderGlow} hover:brightness-125`
                }`}
              >
                All Saved ({savedMyList.length + savedFavorites.length + inProgressHistory.length})
              </button>

              <button
                type="button"
                onClick={() => setMyListSubTab("in_progress")}
                className={`rounded-xl px-4 py-2 text-xs font-bold transition border cursor-pointer ${
                  myListSubTab === "in_progress"
                    ? "bg-gradient-to-r from-cyan-600 via-blue-600 to-indigo-600 text-white shadow-lg shadow-cyan-600/30 border-cyan-400/30"
                    : `bg-gradient-to-r ${themeStyles.cardGradient} text-slate-200 ${themeStyles.borderGlow} hover:brightness-125`
                }`}
              >
                ⏳ In Progress ({inProgressHistory.length})
              </button>

              <button
                type="button"
                onClick={() => setMyListSubTab("mylist")}
                className={`rounded-xl px-4 py-2 text-xs font-bold transition border cursor-pointer ${
                  myListSubTab === "mylist"
                    ? themeStyles.btnActive
                    : `bg-gradient-to-r ${themeStyles.cardGradient} text-slate-200 ${themeStyles.borderGlow} hover:brightness-125`
                }`}
              >
                🔖 Watch Later ({savedMyList.length})
              </button>

              <button
                type="button"
                onClick={() => setMyListSubTab("favorites")}
                className={`rounded-xl px-4 py-2 text-xs font-bold transition border cursor-pointer ${
                  myListSubTab === "favorites"
                    ? "bg-gradient-to-r from-amber-500 via-amber-600 to-yellow-600 text-white shadow-lg shadow-amber-600/30 border-amber-400/30"
                    : `bg-gradient-to-r ${themeStyles.cardGradient} text-slate-200 ${themeStyles.borderGlow} hover:brightness-125`
                }`}
              >
                ⭐ Favorites ({savedFavorites.length})
              </button>
            </section>
          )}

          {/* MAIN CATALOG VAULT OR SPORTS ON DEMAND */}
          {activeTab === "Sports On Demand" ? (
            <div className="w-full">
              <SportsOnDemandPanel
                appTheme={appTheme}
                cardSize={cardSize}
                initialGenre={(search.sportGenre as SportsOnDemandGenreId) || "all"}
                onGoToLiveSports={() =>
                  navigate({
                    to: "/live-tv" as any,
                    search: { view: "sports" } as any,
                  })
                }
              />
            </div>
          ) : (
            <section
              className={`rabtv-idx-vault ${
                isLowRam ? "" : "rabtv-idx-vault--rich"
              } w-full space-y-4`}
            >
              {!isLowRam && (
                <div
                  className="rabtv-idx-vault-art-top"
                  aria-hidden="true"
                  style={{ backgroundImage: `url(${IMG_IDX_CATALOG_VAULT})` }}
                />
              )}

              {/* Catalog Header + Unclipped Filter / Sort / S-M-L Toolbar Safely Cleared of Vault Corner Art */}
              <div className="relative z-10 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-10">
                  <div className="flex items-baseline gap-2 flex-wrap text-left min-w-0">
                    <h3 className="text-base sm:text-xl font-black text-white truncate">
                      {activeTab === "My List"
                        ? "⭐ My Page — Saved Catalog"
                        : moodPreset !== "none"
                          ? `${MOOD_PRESETS.find((m) => m.id === moodPreset)?.icon || ""} ${
                              MOOD_PRESETS.find((m) => m.id === moodPreset)?.label
                            }`
                          : `${activeTab} Catalog`}
                    </h3>
                    <span className={`text-xs font-extrabold whitespace-nowrap ${themeStyles.accentText}`}>
                      ({filteredItems.length} titles{totalPages > 1 ? ` • Page ${page}/${totalPages}` : ""})
                    </span>
                  </div>

                  {/* 1-Tap Poster Density Switcher (S / M / L) */}
                  <div className="inline-flex items-center rounded-xl border border-white/15 bg-black/85 p-0.5 shrink-0">
                    {(["small", "medium", "large"] as CardSize[]).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => handleCardSizeSwitch(sz)}
                        title={`Poster size: ${sz}`}
                        className={`px-2.5 py-1 rounded-lg text-[10.5px] font-black uppercase cursor-pointer transition ${
                          cardSize === sz
                            ? themeStyles.btnActive
                            : "text-zinc-300 hover:text-white"
                        }`}
                      >
                        {sz[0].toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Row 2: Full-Readability Filter Input + Sort Dropdown */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full">
                  <div className="relative flex-1 min-w-0">
                    <input
                      type="search"
                      dir="ltr"
                      value={quickFilter}
                      onChange={(e) => setQuickFilter(e.target.value)}
                      placeholder="Filter titles on this page..."
                      style={{ direction: "ltr", unicodeBidi: "plaintext", textAlign: "left" }}
                      className="w-full h-9 rounded-xl border border-white/15 bg-black/80 px-3.5 pr-8 text-xs font-bold text-white placeholder-zinc-400 focus:outline-none focus:border-white/45"
                    />
                    {quickFilter && (
                      <button
                        type="button"
                        onClick={() => setQuickFilter("")}
                        aria-label="Clear filter"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-black text-zinc-400 hover:text-white cursor-pointer"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  <select
                    value={catalogSort}
                    onChange={(e) => setCatalogSort(e.target.value as CatalogSortMode)}
                    aria-label="Sort catalog titles"
                    className="h-9 sm:w-44 shrink-0 rounded-xl border border-white/15 bg-black/85 px-3 text-xs font-extrabold text-white focus:outline-none cursor-pointer"
                  >
                    <option value="featured" className="bg-zinc-950 text-white">
                      Sort: Featured
                    </option>
                    <option value="rating" className="bg-zinc-950 text-white">
                      Sort: Top Rated
                    </option>
                    <option value="newest" className="bg-zinc-950 text-white">
                      Sort: Newest
                    </option>
                    <option value="az" className="bg-zinc-950 text-white">
                      Sort: A–Z
                    </option>
                  </select>
                </div>
              </div>

              {loading || loadingMood ? (
                <div className="relative z-10 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-64 rounded-2xl border border-white/10 bg-black/60 animate-pulse"
                    />
                  ))}
                </div>
              ) : filteredItems.length > 0 ? (
                <div className={`relative z-10 ${gridColsClass}`}>
                  {filteredItems.map((item) => {
                    const cleanId = String(item.id).replace(/^(movie|tv)-/i, "");
                    return (
                      <MemoizedMediaCard
                        key={item.id}
                        item={item}
                        cardSize={cardSize}
                        appTheme={appTheme}
                        inMyList={myListIdSet.has(cleanId)}
                        inFavorites={favIdSet.has(cleanId)}
                        onQuickToggleList={handleQuickToggleList}
                        onQuickToggleFav={handleQuickToggleFav}
                        onQuickPreview={handleOpenQuickPreview}
                      />
                    );
                  })}
                </div>
              ) : (
                <div
                  className={`relative z-10 rounded-[20px] bg-gradient-to-r ${themeStyles.cardGradient} border ${themeStyles.borderGlow} p-6 text-center space-y-2`}
                >
                  <p className="text-sm text-slate-300">
                    {activeTab === "My List"
                      ? "No saved titles in this section yet. Tap + or ★ on any movie or show to save it!"
                      : error ?? "No titles match this filter."}
                  </p>
                  {(quickFilter || moodPreset !== "none") && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickFilter("");
                        setMoodPreset("none");
                      }}
                      className={`rounded-xl px-4 py-2 text-xs font-black text-white cursor-pointer ${themeStyles.btnActive}`}
                    >
                      ↺ Reset Filters
                    </button>
                  )}
                </div>
              )}
            </section>
          )}



          {/* Suggested For You Shelf on My List */}
          {activeTab === "My List" && suggestedItems.length > 0 && (
            <section className="px-1 pt-4 border-t border-white/10 w-full">
              <div className="mb-3 flex items-center justify-between px-2">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <span>✨ Suggested For You</span>
                </h3>
                <span className={`text-xs font-medium ${themeStyles.accentText}`}>
                  Curated based on your favorites &amp; history genres
                </span>
              </div>
              <div className={gridColsClass}>
                {suggestedItems.map((item) => {
                  const cleanId = String(item.id).replace(/^(movie|tv)-/i, "");
                  return (
                    <MemoizedMediaCard
                      key={`suggested-${item.id}`}
                      item={item}
                      cardSize={cardSize}
                      appTheme={appTheme}
                      inMyList={myListIdSet.has(cleanId)}
                      inFavorites={favIdSet.has(cleanId)}
                      onQuickToggleList={handleQuickToggleList}
                      onQuickToggleFav={handleQuickToggleFav}
                      onQuickPreview={handleOpenQuickPreview}
                    />
                  );
                })}
              </div>
            </section>
          )}

          {/* Custom Armored Pagination Deck with Custom Button Wrappers & Jump to Page */}
          {activeTab !== "My List" && activeTab !== "Sports On Demand" && totalPages > 1 && (
            <section
              aria-label="Catalog Pagination"
              className={`rabtv-idx-tray ${
                isLowRam ? "" : "rabtv-idx-tray--rich"
              } w-full max-w-3xl`}
            >
              {!isLowRam && (
                <>
                  <div
                    className="rabtv-idx-plate-art"
                    aria-hidden="true"
                    style={{ backgroundImage: `url(${IMG_IDX_TOP_TRAY})` }}
                  />
                  <div className="rabtv-idx-plate-scrim" aria-hidden="true" />
                </>
              )}

              <div className="relative z-10 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
                {/* Custom Armored Previous Button */}
                <button
                  type="button"
                  onClick={() => {
                    tapClick();
                    setPage((prev) => Math.max(1, prev - 1));
                    window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
                  }}
                  disabled={page <= 1 || loading || loadingMood}
                  className="rabtv-idx-pill-btn rounded-xl px-4 py-2 text-xs font-black text-white disabled:opacity-40 cursor-pointer"
                >
                  <span
                    className="rabtv-idx-pill-btn-bg"
                    aria-hidden="true"
                    style={{ backgroundImage: `url(${IMG_IDX_PILL_INACTIVE})` }}
                  />
                  <span className="rabtv-idx-pill-btn-scrim" aria-hidden="true" />
                  <span className="relative z-10 whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                    ◀ Previous
                  </span>
                </button>

                {/* Page Indicator */}
                <span className={`rounded-xl bg-black/75 border border-white/15 px-3 py-1.5 text-xs font-black tabular-nums ${themeStyles.accentText}`}>
                  Page {page} of {totalPages}
                </span>

                {/* Custom Armored Next Button */}
                <button
                  type="button"
                  onClick={() => {
                    tapClick();
                    setPage((prev) => Math.min(totalPages, prev + 1));
                    window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
                  }}
                  disabled={page >= totalPages || loading || loadingMood}
                  className="rabtv-idx-pill-btn rounded-xl px-4 py-2 text-xs font-black text-white disabled:opacity-40 cursor-pointer"
                >
                  <span
                    className="rabtv-idx-pill-btn-bg"
                    aria-hidden="true"
                    style={{ backgroundImage: `url(${IMG_IDX_PILL_ACTIVE})` }}
                  />
                  <span className="rabtv-idx-pill-btn-scrim" aria-hidden="true" />
                  <span className="relative z-10 whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                    Next ▶
                  </span>
                </button>

                {/* Jump to Page (1-Tap Dropdown + Quick Number Input for Any Page!) */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsed = parseInt(jumpPageInput, 10);
                    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= totalPages) {
                      tapClick();
                      setPage(parsed);
                      setJumpPageInput("");
                      window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
                    }
                  }}
                  className="flex items-center gap-1.5 pl-1 sm:pl-2 sm:border-l border-white/15"
                >
                  <label htmlFor="rabtv-jump-page" className="text-[10.5px] font-extrabold text-zinc-300 whitespace-nowrap">
                    Jump:
                  </label>
                  {totalPages <= 30 ? (
                    <div className="rabtv-idx-pill-btn rounded-xl inline-flex items-center">
                      <span
                        className="rabtv-idx-pill-btn-bg"
                        aria-hidden="true"
                        style={{ backgroundImage: `url(${IMG_IDX_PILL_INACTIVE})` }}
                      />
                      <span className="rabtv-idx-pill-btn-scrim" aria-hidden="true" />
                      <select
                        id="rabtv-jump-page"
                        value={page}
                        disabled={loading || loadingMood}
                        onChange={(e) => {
                          const target = parseInt(e.target.value, 10);
                          if (Number.isFinite(target) && target >= 1 && target <= totalPages) {
                            tapClick();
                            setPage(target);
                            window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
                          }
                        }}
                        className="relative z-10 h-9 bg-transparent px-3 text-xs font-black text-white focus:outline-none cursor-pointer"
                      >
                        {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pNum) => (
                          <option key={pNum} value={pNum} className="bg-zinc-950 text-white">
                            Page {pNum}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <>
                      <input
                        id="rabtv-jump-page"
                        type="number"
                        min={1}
                        max={totalPages}
                        value={jumpPageInput}
                        onChange={(e) => setJumpPageInput(e.target.value)}
                        placeholder={`1–${totalPages}`}
                        className="w-16 h-9 rounded-xl border border-white/20 bg-black/85 px-2 text-center text-xs font-black text-white placeholder-zinc-400 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={loading || loadingMood}
                        className="rabtv-idx-pill-btn rounded-xl px-3 py-2 text-xs font-black text-white disabled:opacity-40 cursor-pointer"
                      >
                        <span
                          className="rabtv-idx-pill-btn-bg"
                          aria-hidden="true"
                          style={{ backgroundImage: `url(${IMG_IDX_PILL_ACTIVE})` }}
                        />
                        <span className="rabtv-idx-pill-btn-scrim" aria-hidden="true" />
                        <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                          Go
                        </span>
                      </button>
                    </>
                  )}
                </form>
              </div>
            </section>
          )}

          <div className="pt-4 pb-4 text-center">
            <p className="text-[10px] text-slate-500">
              Data provided by{" "}
              <a
                href="https://www.themoviedb.org"
                target="_blank"
                rel="noreferrer"
                className="underline hover:text-slate-400"
              >
                TMDB
              </a>
            </p>
          </div>
        </div>
      </div>

      {/* ========================================================================
          MODAL 1: 🍿 MOVIE NIGHT CURATED LINEUP PLANNER
          ======================================================================== */}
      {movieNightOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            data-theme={appTheme}
            style={{ zIndex: 2147483644 }}
            className="rabtv-vidsrc-protected fixed inset-0 bg-black/85 flex items-center justify-center p-2.5 sm:p-5 overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Movie Night Planner"
            onClick={() => setMovieNightOpen(false)}
          >
            <style>{INDEX_OVERHAUL_STYLES}</style>
            <div
              onClick={(e) => e.stopPropagation()}
              className={`rabtv-idx-modal w-full max-w-4xl max-h-[92dvh] rounded-3xl ${
                isLowRam ? "p-4" : "p-4 sm:p-6"
              } flex flex-col gap-4 text-white`}
            >
              {!isLowRam && (
                <>
                  <div
                    className="rabtv-idx-plate-art"
                    aria-hidden="true"
                    style={{ backgroundImage: `url(${IMG_IDX_BROWSE_SHEET})` }}
                  />
                  <div className="rabtv-idx-modal-scrim" aria-hidden="true" />
                </>
              )}

              {/* Header */}
              <div className="relative z-10 flex items-center justify-between gap-2 pb-2 border-b border-white/15 shrink-0">
                <div>
                  <h2 className="text-base sm:text-xl font-black text-white">
                    🍿 Movie Night Planner
                  </h2>
                  <p className="text-[11px] text-zinc-300">
                    Pick your vibe, runtime &amp; era — we&apos;ll build a fresh 3-movie lineup you haven&apos;t watched yet.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMovieNightOpen(false)}
                  aria-label="Close Movie Night Planner"
                  className="h-9 w-9 rounded-xl border border-white/20 bg-black/80 hover:bg-white/15 text-xs font-black text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="relative z-10 flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
                {/* Vibe Selector */}
                <div className="space-y-1.5">
                  <p className="text-[10.5px] font-black uppercase tracking-widest" style={{ color: "var(--idx-text-accent)" }}>
                    1. Choose Tonight&apos;s Vibe
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {MOVIE_NIGHT_VIBES.map((v) => {
                      const sel = mnVibe === v.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => {
                            setMnVibe(v.id);
                            void rollMovieNightLineup(v.id, mnRuntime, mnEra, mnMinRating);
                          }}
                          className={`rounded-xl border px-3 py-2 text-left text-xs font-black cursor-pointer transition ${
                            sel
                              ? `${themeStyles.btnActive} border-transparent`
                              : "bg-black/70 border-white/15 text-zinc-200 hover:border-white/40"
                          }`}
                        >
                          <span className="mr-1.5">{v.icon}</span>
                          <span>{v.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Runtime, Era & Min Rating Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="rounded-xl border border-white/15 bg-black/70 p-2.5 space-y-1">
                    <span className="text-[10px] font-black uppercase text-zinc-400">Runtime</span>
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          ["any", "Any"],
                          ["short", "<100m"],
                          ["standard", "1.5–2h"],
                          ["epic", "2h+"],
                        ] as const
                      ).map(([id, lbl]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            setMnRuntime(id);
                            void rollMovieNightLineup(mnVibe, id, mnEra, mnMinRating);
                          }}
                          className={`rounded-lg px-2 py-1 text-[10.5px] font-extrabold cursor-pointer ${
                            mnRuntime === id ? themeStyles.btnActive : "bg-white/10 text-zinc-300"
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/15 bg-black/70 p-2.5 space-y-1">
                    <span className="text-[10px] font-black uppercase text-zinc-400">Era</span>
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          ["any", "Any"],
                          ["2020s", "2020s"],
                          ["2010s", "2010s"],
                          ["classic", "Classic"],
                        ] as const
                      ).map(([id, lbl]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            setMnEra(id);
                            void rollMovieNightLineup(mnVibe, mnRuntime, id, mnMinRating);
                          }}
                          className={`rounded-lg px-2 py-1 text-[10.5px] font-extrabold cursor-pointer ${
                            mnEra === id ? themeStyles.btnActive : "bg-white/10 text-zinc-300"
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/15 bg-black/70 p-2.5 space-y-1">
                    <span className="text-[10px] font-black uppercase text-zinc-400">Min Rating</span>
                    <div className="flex flex-wrap gap-1">
                      {(["6.0", "7.0", "7.5"] as const).map((rt) => (
                        <button
                          key={rt}
                          type="button"
                          onClick={() => {
                            setMnMinRating(rt);
                            void rollMovieNightLineup(mnVibe, mnRuntime, mnEra, rt);
                          }}
                          className={`rounded-lg px-2.5 py-1 text-[10.5px] font-extrabold cursor-pointer ${
                            mnMinRating === rt ? themeStyles.btnActive : "bg-white/10 text-zinc-300"
                          }`}
                        >
                          ⭐ {rt}+
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Generated 3-Title Lineup */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <p className="text-[10.5px] font-black uppercase tracking-widest" style={{ color: "var(--idx-text-accent)" }}>
                      2. Tonight&apos;s Triple-Feature Lineup
                    </p>
                    <button
                      type="button"
                      disabled={mnLoading}
                      onClick={() => void rollMovieNightLineup()}
                      className={`rounded-xl px-3.5 py-1.5 text-xs font-black text-white cursor-pointer disabled:opacity-50 ${themeStyles.btnActive}`}
                    >
                      {mnLoading ? "🎲 Building Lineup..." : "🎲 Re-Roll Lineup"}
                    </button>
                  </div>

                  {mnLoading ? (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {[0, 1, 2].map((i) => (
                        <div key={i} className="h-64 rounded-2xl bg-black/60 border border-white/10 animate-pulse" />
                      ))}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {mnLineup.map((pick, idx) => {
                        const slotLabel =
                          idx === 0 ? "🏆 Main Feature" : idx === 1 ? "🍿 Co-Feature" : "✨ Wildcard";
                        return (
                          <div
                            key={pick.id}
                            className="rounded-2xl border border-white/15 bg-black/80 overflow-hidden flex flex-col justify-between"
                          >
                            <div className="relative h-44 bg-black overflow-hidden">
                              <img
                                src={getHeroBackdropUrl(pick)}
                                alt={pick.title}
                                className="h-full w-full object-cover object-center"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/30 to-transparent" />
                              <span className="absolute top-2 left-2 rounded-full bg-black/80 border border-white/20 px-2.5 py-0.5 text-[9.5px] font-black text-amber-200">
                                {slotLabel}
                              </span>
                              {pick.rating && (
                                <span className="absolute top-2 right-2 rounded-full bg-black/80 px-2 py-0.5 text-[10px] font-black text-yellow-300">
                                  ⭐ {pick.rating}
                                </span>
                              )}
                              <div className="absolute inset-x-2.5 bottom-2 text-left">
                                <p className="text-sm font-black text-white truncate">{pick.title}</p>
                                <p className="text-[10px] text-zinc-300">{pick.year}</p>
                              </div>
                            </div>

                            <div className="p-2.5 space-y-2 text-left">
                              <p className="text-[11px] text-zinc-300 line-clamp-2">
                                {pick.description || "Curated for your Movie Night!"}
                              </p>
                              <div className="flex items-center gap-1.5">
                                <Link
                                  to="/details"
                                  search={getDetailsSearch(pick)}
                                  onClick={() => setMovieNightOpen(false)}
                                  className={`flex-1 rounded-xl py-2 text-center text-[11px] font-black text-white ${themeStyles.btnActive}`}
                                >
                                  ▶ Watch
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => handleQuickToggleList(pick)}
                                  className="rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 px-2.5 py-2 text-[11px] font-black text-white cursor-pointer"
                                  title="Save to Watch Later"
                                >
                                  🔖
                                </button>
                                {chatVisible && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setMovieNightOpen(false);
                                      triggerOpenUserChat({ initialTab: "chats" });
                                      flashToast(`💬 Open Messenger to invite a friend to "${pick.title}"!`);
                                    }}
                                    className="rounded-xl border border-cyan-400/40 bg-cyan-950/60 hover:bg-cyan-800/70 px-2.5 py-2 text-[11px] font-black text-cyan-200 cursor-pointer"
                                    title="Invite a Watch Buddy in Messenger"
                                  >
                                    💬
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Footer Actions */}
              {mnLineup.length > 0 && (
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/15 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      for (const m of mnLineup) {
                        if (!myListIdSet.has(String(m.id).replace(/^(movie|tv)-/i, ""))) {
                          toggleItemInStorageList(MY_LIST_STORAGE_KEY, m);
                        }
                      }
                      loadSavedListsAndTheme();
                      flashToast("🍿 Saved entire 3-movie lineup to Watch Later!");
                    }}
                    className="rounded-xl border border-emerald-400/50 bg-emerald-950/70 hover:bg-emerald-800/70 px-4 py-2 text-xs font-black text-emerald-100 cursor-pointer"
                  >
                    🔖 Save All 3 to Watch Later
                  </button>
                  <button
                    type="button"
                    onClick={() => setMovieNightOpen(false)}
                    className="rounded-xl border border-white/20 bg-black/75 px-4 py-2 text-xs font-black text-zinc-200 cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* ========================================================================
          MODAL 2: 🎲 SURPRISE ME ROULETTE
          ======================================================================== */}
      {surpriseOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            data-theme={appTheme}
            style={{ zIndex: 2147483645 }}
            className="rabtv-vidsrc-protected fixed inset-0 bg-black/85 flex items-center justify-center p-3 sm:p-5 overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Surprise Me Picker"
            onClick={() => setSurpriseOpen(false)}
          >
            <style>{INDEX_OVERHAUL_STYLES}</style>
            <div
              onClick={(e) => e.stopPropagation()}
              className={`rabtv-idx-modal w-full max-w-xl rounded-3xl ${
                isLowRam ? "p-4" : "p-5 sm:p-6"
              } space-y-4 text-white`}
            >
              {!isLowRam && (
                <>
                  <div
                    className="rabtv-idx-plate-art"
                    aria-hidden="true"
                    style={{ backgroundImage: `url(${IMG_IDX_BROWSE_SHEET})` }}
                  />
                  <div className="rabtv-idx-modal-scrim" aria-hidden="true" />
                </>
              )}

              <div className="relative z-10 flex items-center justify-between gap-2 pb-2 border-b border-white/15">
                <h2 className="text-base sm:text-lg font-black text-white">
                  🎲 Surprise Me Roulette
                </h2>
                <button
                  type="button"
                  onClick={() => setSurpriseOpen(false)}
                  aria-label="Close Surprise Me"
                  className="h-8 w-8 rounded-xl border border-white/20 bg-black/80 text-xs font-black text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {/* Format Switcher */}
              <div className="relative z-10 grid grid-cols-3 gap-1.5">
                {(
                  [
                    ["any", "🎲 Movies & TV"],
                    ["movie", "🎬 Movies Only"],
                    ["tv", "📺 TV Only"],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setSurpriseType(k);
                      void spinSurpriseMe(k);
                    }}
                    className={`rounded-xl py-2 text-[11px] font-black cursor-pointer border ${
                      surpriseType === k
                        ? `${themeStyles.btnActive} border-transparent`
                        : "bg-black/75 border-white/15 text-zinc-200"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              {/* Pick Display */}
              <div className="relative z-10">
                {surpriseSpinning ? (
                  <div className="h-64 rounded-2xl border border-white/15 bg-black/75 flex flex-col items-center justify-center gap-3">
                    <span className="text-4xl animate-spin">🎲</span>
                    <p className="text-xs font-black uppercase tracking-widest text-amber-300">
                      Spinning the RABBiT Vault…
                    </p>
                  </div>
                ) : surprisePick ? (
                  <div className="rounded-2xl border border-white/15 bg-black/80 overflow-hidden">
                    <div className="relative h-56 bg-black">
                      <img
                        src={getHeroBackdropUrl(surprisePick)}
                        alt={surprisePick.title}
                        className="h-full w-full object-cover object-center"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/35 to-transparent" />
                      <div className="absolute inset-x-4 bottom-3 text-left space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="rounded-full bg-black/80 border border-amber-400/50 px-2.5 py-0.5 text-[10px] font-black text-amber-200">
                            {surprisePick.genre}
                          </span>
                          {surprisePick.rating && (
                            <span className="rounded-full bg-black/80 px-2 py-0.5 text-[10px] font-black text-yellow-300">
                              ⭐ {surprisePick.rating}
                            </span>
                          )}
                          {surprisePick.year && (
                            <span className="text-[11px] font-bold text-zinc-300">
                              {surprisePick.year}
                            </span>
                          )}
                        </div>
                        <h3 className="text-xl font-black text-white leading-tight">
                          {surprisePick.title}
                        </h3>
                      </div>
                    </div>

                    <div className="p-4 space-y-3 text-left">
                      <p className="text-xs text-zinc-200 leading-relaxed line-clamp-3">
                        {surprisePick.description || "Ready to stream right now on RABBiT TV."}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to="/details"
                          search={getDetailsSearch(surprisePick)}
                          onClick={() => setSurpriseOpen(false)}
                          className={`flex-1 rounded-xl py-2.5 text-center text-xs font-black uppercase text-white ${themeStyles.btnActive}`}
                        >
                          ▶ Watch Now
                        </Link>
                        <button
                          type="button"
                          onClick={() => void spinSurpriseMe(surpriseType)}
                          className="rounded-xl border border-amber-400/50 bg-amber-950/70 hover:bg-amber-800/70 px-4 py-2.5 text-xs font-black text-amber-100 cursor-pointer"
                        >
                          🎲 Spin Again
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickToggleList(surprisePick)}
                          className="rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 px-3 py-2.5 text-xs font-black text-white cursor-pointer"
                          title="Save to Watch Later"
                        >
                          🔖
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-center text-xs text-zinc-300 py-8">
                    Tap Spin Again to pull a random title.
                  </p>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* ========================================================================
          MODAL 3: 👁 QUICK-PEEK & OFFICIAL TRAILER PREVIEW
          ======================================================================== */}
      {previewItem &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            data-theme={appTheme}
            style={{ zIndex: 2147483646 }}
            className="rabtv-vidsrc-protected fixed inset-0 bg-black/88 flex items-center justify-center p-2.5 sm:p-5 overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-label={previewItem.title}
            onClick={() => handleCloseQuickPreview(true)}
          >
            <style>{INDEX_OVERHAUL_STYLES}</style>
            <div
              onClick={(e) => e.stopPropagation()}
              className={`rabtv-idx-modal w-full max-w-2xl max-h-[90dvh] rounded-3xl ${
                isLowRam ? "p-3.5" : "p-4 sm:p-6"
              } flex flex-col gap-3 text-white overflow-y-auto`}
            >
              {!isLowRam && (
                <>
                  <div
                    className="rabtv-idx-plate-art"
                    aria-hidden="true"
                    style={{ backgroundImage: `url(${IMG_IDX_BROWSE_SHEET})` }}
                  />
                  <div className="rabtv-idx-modal-scrim" aria-hidden="true" />
                </>
              )}

              {/* Backdrop OR Embedded YouTube Trailer */}
              <div className="relative z-10 w-full aspect-video rounded-2xl overflow-hidden bg-black border border-white/15 shrink-0">
                {showTrailerFrame && previewMeta?.trailerKey ? (
                  <iframe
                    src={`https://www.youtube.com/embed/${encodeURIComponent(
                      previewMeta.trailerKey
                    )}?autoplay=1&rel=0`}
                    title={`${previewItem.title} Trailer`}
                    allow="autoplay; fullscreen; encrypted-media"
                    allowFullScreen
                    className="w-full h-full border-0"
                  />
                ) : (
                  <>
                    <img
                      src={getHeroBackdropUrl(previewItem)}
                      alt={previewItem.title}
                      className="w-full h-full object-cover object-center"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent" />
                    {previewMeta?.trailerKey && (
                      <button
                        type="button"
                        onClick={() => setShowTrailerFrame(true)}
                        className="absolute inset-0 m-auto h-14 w-14 rounded-full bg-red-600/95 hover:bg-red-500 text-white text-xl font-black flex items-center justify-center shadow-2xl cursor-pointer transition hover:scale-110"
                        aria-label="Play Official Trailer"
                        title="Play Official Trailer"
                      >
                        ▶
                      </button>
                    )}
                  </>
                )}

                <button
                  type="button"
                  onClick={() => handleCloseQuickPreview(true)}
                  aria-label="Close Preview"
                  className="absolute top-3 right-3 h-8 w-8 rounded-full bg-black/80 hover:bg-black border border-white/25 text-xs font-black text-white cursor-pointer flex items-center justify-center"
                >
                  ✕
                </button>
              </div>

              {/* Metadata & Interactive Actions */}
              <div className="relative z-10 space-y-2.5 text-left">
                <div className="flex flex-wrap items-center gap-2">
                  {previewItem.rating && (
                    <span className="rounded-full bg-black/80 border border-yellow-400/45 px-2.5 py-0.5 text-[10.5px] font-black text-yellow-300">
                      ⭐ {previewItem.rating}
                    </span>
                  )}
                  {previewItem.year && (
                    <span className="rounded-full bg-black/80 border border-white/15 px-2.5 py-0.5 text-[10.5px] font-bold text-zinc-200">
                      {previewItem.year}
                    </span>
                  )}
                  {previewMeta?.runtimeLabel && (
                    <span className="rounded-full bg-black/80 border border-white/15 px-2.5 py-0.5 text-[10.5px] font-bold text-zinc-200">
                      ⏱ {previewMeta.runtimeLabel}
                    </span>
                  )}
                  {previewMeta?.genres.map((g) => (
                    <span
                      key={g}
                      className="rounded-full bg-black/80 border border-white/15 px-2.5 py-0.5 text-[10px] font-extrabold text-zinc-200"
                    >
                      {g}
                    </span>
                  ))}
                </div>

                <h3 className="text-xl sm:text-2xl font-black text-white leading-tight">
                  {previewItem.title}
                </h3>

                {previewMeta?.tagline && (
                  <p className="text-xs italic text-amber-200/90">
                    &ldquo;{previewMeta.tagline}&rdquo;
                  </p>
                )}

                {loadingPreview ? (
                  <p className="text-xs text-zinc-400 animate-pulse">Loading cast &amp; trailer…</p>
                ) : (
                  <>
                    <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed">
                      {previewMeta?.overview || previewItem.description}
                    </p>
                    {previewMeta && previewMeta.cast.length > 0 && (
                      <p className="text-[11px] text-zinc-400">
                        <strong className="text-zinc-200">Starring:</strong>{" "}
                        {previewMeta.cast.join(", ")}
                      </p>
                    )}
                  </>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <Link
                    to="/details"
                    search={getDetailsSearch(previewItem)}
                    onClick={() => handleCloseQuickPreview(false)}
                    className={`flex-1 rounded-xl py-2.5 px-4 text-center text-xs font-black uppercase text-white ${themeStyles.btnActive}`}
                  >
                    ▶ Watch Full Title
                  </Link>
                  {previewMeta?.trailerKey && !showTrailerFrame && (
                    <button
                      type="button"
                      onClick={() => setShowTrailerFrame(true)}
                      className="rounded-xl border border-red-400/50 bg-red-950/70 hover:bg-red-800/70 px-4 py-2.5 text-xs font-black text-red-100 cursor-pointer"
                    >
                      🎬 Play Trailer
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleQuickToggleList(previewItem)}
                    className="rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 px-3.5 py-2.5 text-xs font-black text-white cursor-pointer"
                  >
                    {myListIdSet.has(String(previewItem.id).replace(/^(movie|tv)-/i, ""))
                      ? "✓ Saved"
                      : "+ List"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickToggleFav(previewItem)}
                    className="rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 px-3.5 py-2.5 text-xs font-black text-amber-300 cursor-pointer"
                  >
                    {favIdSet.has(String(previewItem.id).replace(/^(movie|tv)-/i, ""))
                      ? "★ Fav"
                      : "☆ Fav"}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
      <SportsReplayPlayerModal
        item={heroSportReplayItem}
        appTheme={appTheme}
        onClose={() => setHeroSportReplayItem(null)}
      />
    </main>
  );
}