// src/routes/search.tsx
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import React, {
  useEffect,
  useState,
  useMemo,
  useCallback,
  useRef,
  memo,
} from "react";
import type { MediaItem } from "@/lib/tmdb-scraper";
import {
  indexMediaItemsToDevice,
  searchIndexedDeviceCatalog,
} from "@/lib/tmdb-catalog-sync";
import { getCachedArtworkSrcSync } from "@/lib/device-vault";
import {
  CardSize,
  AppTheme,
  PosterAppearanceClasses,
  getSavedCardSize,
  getSavedTheme,
  getSavedUserAge,
  isAllowedForAge,
  getPosterAppearanceClasses,
  getOptimalTmdbImageWidth,
  getHardwareLimits,
  getReducedMotion,
  getLargeButtons,
  getGlowIntensity,
  getKidsModeLocked,
} from "@/lib/settings";
import { MediaCard } from "@/routes/index";
import { AppWallpaper } from "@/components/AppWallpaper";
import { MascotAvatar } from "@/components/MascotAvatar";
import {
  MemberProfileView,
  MemberMilestoneBadges,
} from "@/components/MemberProfileView";
import { isTitleDisliked, recordWatchHistory } from "@/lib/watch-history";
import { isTitleBroken } from "@/lib/broken-links";
import {
  ADMIN_STORE_UPDATED_EVENT,
  getCachedSourcesManifest,
  isTitleGloballyQuarantined,
  type SourcesManifest,
} from "@/lib/admin-store";
import { searchLiveChannels, type LiveChannel } from "@/lib/live-feed-service";
import { readGistJsonFile, isGistConfigured } from "@/lib/gist-client";
import { isUserChatAllowed } from "@/lib/chat-moderation";
import {
  fetchCompleteServerDirectory,
  computeDedicationStats,
  COMMUNITY_REVIEWS_FILE,
  MEMBER_PROFILES_UPDATED_EVENT,
  type MemberPublicProfile,
} from "@/lib/member-profiles";
import {
  triggerOpenUserChat,
  getMyChatIdentity,
  fetchUserChatNetwork,
  toggleWatchBuddy,
  blockChatUserImmediately,
  reportChatHarassment,
  sendUserChatMessage,
  type UserChatNetworkDoc,
} from "@/lib/user-chat-service";

const TMDB_API_KEY =
  ((import.meta as any).env?.VITE_TMDB_API_KEY as string) || "";
const TMDB_BASE_URL = "https://api.themoviedb.org/3/";
const RECENT_SEARCHES_KEY = "rabtv_recent_searches_v1";
const SMART_BEHAVIOR_KEY = "rabtv_search_behavior_v1";
const COMMUNITY_POSTS_FILE = "community_posts.json"; // Future-ready social movie posts feed
const FETCH_TIMEOUT_MS = 8500;
const PREDICTIVE_DEBOUNCE_MS = 260;

// =============================================================================
// HD ARMORED SEARCH PAGE & PILL-TRACK IMAGE ASSETS
// =============================================================================
const IMG_DECK_FRAME_9SLICE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-community-card-frame.jpg";
const IMG_DECK_PANEL_BG =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-deck-panel-background.jpg";
const IMG_CATALOG_BANNER_BG =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-catalog-banner-background.jpg";
const IMG_INPUT_BAR_BG =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-input-bar-background.jpg";
const IMG_PILL_TRACK_WRAPPER =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-track-background.jpg";
const IMG_BTN_HOME =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-button-home-primary.jpg";
const IMG_BTN_SUBMIT =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-button-submit-primary.jpg";
const IMG_BTN_FILTER_IDLE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-button-filter-idle.jpg";
const IMG_BTN_FILTER_ACTIVE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-button-filter-active.jpg";
const IMG_BTN_CLEAR_DANGER =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-button-clear-danger.jpg";
const IMG_DROPDOWN_TRIGGER =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-dropdown-trigger-idle.jpg";
const IMG_DROPDOWN_MENU_PANEL =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-dropdown-menu-panel.jpg";

/**
 * 6-Theme Hue-Shift Tokens, Calibrated Bezel Safe-Zones, Armored Pill-Track
 * Wrappers & Paid-App GPU Animations (prefers-reduced-motion safe).
 */
const SEARCH_PAGE_STYLES = `
  :root,
  html[data-theme="violet"] {
    --rabtv-srch-plate-filter: hue-rotate(-78deg) saturate(1.12) brightness(1.02);
    --rabtv-srch-play-filter: hue-rotate(-74deg) saturate(1.16) brightness(1.05);
    --rabtv-srch-ambient-ring: rgba(168, 85, 247, 0.38);
    --rabtv-srch-accent: #c084fc;
  }

  html[data-theme="red"] {
    --rabtv-srch-plate-filter: hue-rotate(0deg) saturate(1.08) brightness(1.0);
    --rabtv-srch-play-filter: hue-rotate(0deg) saturate(1.14) brightness(1.04);
    --rabtv-srch-ambient-ring: rgba(239, 68, 68, 0.42);
    --rabtv-srch-accent: #f87171;
  }

  html[data-theme="midnight"] {
    --rabtv-srch-plate-filter: hue-rotate(-132deg) saturate(1.14) brightness(1.04);
    --rabtv-srch-play-filter: hue-rotate(-128deg) saturate(1.18) brightness(1.06);
    --rabtv-srch-ambient-ring: rgba(56, 189, 248, 0.38);
    --rabtv-srch-accent: #7dd3fc;
  }

  html[data-theme="emerald"] {
    --rabtv-srch-plate-filter: hue-rotate(154deg) saturate(1.10) brightness(1.02);
    --rabtv-srch-play-filter: hue-rotate(150deg) saturate(1.15) brightness(1.04);
    --rabtv-srch-ambient-ring: rgba(16, 185, 129, 0.38);
    --rabtv-srch-accent: #6ee7b7;
  }

  html[data-theme="amber"] {
    --rabtv-srch-plate-filter: hue-rotate(28deg) saturate(1.14) brightness(1.04);
    --rabtv-srch-play-filter: hue-rotate(24deg) saturate(1.18) brightness(1.06);
    --rabtv-srch-ambient-ring: rgba(245, 158, 11, 0.38);
    --rabtv-srch-accent: #fcd34d;
  }

  html[data-theme="cyan"] {
    --rabtv-srch-plate-filter: hue-rotate(-154deg) saturate(1.12) brightness(1.04);
    --rabtv-srch-play-filter: hue-rotate(-150deg) saturate(1.16) brightness(1.06);
    --rabtv-srch-ambient-ring: rgba(34, 211, 238, 0.40);
    --rabtv-srch-accent: #67e8f9;
  }

  @keyframes rabtvSrchDeckIn {
    0% { opacity: 0; transform: translate3d(0, 14px, 0) scale(0.985); }
    100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
  }

  @keyframes rabtvSrchDropIn {
    0% { opacity: 0; transform: translate3d(0, -10px, 0) scale(0.975); }
    100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
  }

  @keyframes rabtvSrchCardRise {
    0% { opacity: 0; transform: translate3d(0, 14px, 0) scale(0.97); }
    100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
  }

  @keyframes rabtvSrchShimmer {
    0% { background-position: -200% 0; }
    100% { background-position: 200% 0; }
  }

  /* Main Search Control Deck (9-Sliced Armored Frame — Zero Stretch in Portrait OR Landscape!) */
  .rabtv-srch-deck {
    position: relative;
    box-sizing: border-box;
    padding: 24px 16px !important;
    background-color: rgba(12, 10, 9, 0.92);
    overflow: visible;
    animation: rabtvSrchDeckIn 280ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    transition: box-shadow 260ms ease, transform 220ms ease;
  }

  @media (min-width: 640px) {
    .rabtv-srch-deck {
      padding: 28px 28px !important;
    }
  }

  .rabtv-srch-deck--engaged {
    box-shadow: 0 0 0 1px rgba(34, 211, 238, 0.36), 0 0 42px var(--rabtv-srch-ambient-ring);
  }

  .rabtv-srch-deck-9slice {
    position: absolute;
    inset: 0;
    box-sizing: border-box;
    border-style: solid;
    border-color: transparent;
    border-width: 22px 16px;
    border-image-source: url("${IMG_DECK_FRAME_9SLICE}");
    border-image-slice: 13% 11% fill;
    border-image-repeat: stretch;
    filter: var(--rabtv-srch-plate-filter);
    pointer-events: none;
    z-index: 0;
  }

  @media (min-width: 640px) {
    .rabtv-srch-deck-9slice {
      border-width: 26px 24px;
    }
  }

  .rabtv-srch-deck-bg {
    position: absolute;
    inset: 14px 12px;
    border-radius: 16px;
    background-size: min(440px, 78%) auto;
    background-position: right bottom;
    background-repeat: no-repeat;
    opacity: 0.24;
    filter: var(--rabtv-srch-plate-filter);
    pointer-events: none;
    z-index: 0;
  }

  .rabtv-srch-deck-scrim {
    position: absolute;
    inset: 14px 12px;
    border-radius: 16px;
    background: radial-gradient(
      ellipse 84% 82% at 38% 36%,
      rgba(12, 10, 9, 0.72) 0%,
      rgba(12, 10, 9, 0.58) 68%,
      rgba(12, 10, 9, 0.36) 100%
    );
    pointer-events: none;
    z-index: 1;
  }

  /* 9-Sliced Search Input Bar Housing (Calibrated Safe Padding — Zero Overlap on Side Bezels!) */
  .rabtv-srch-input-shell {
    position: relative;
    background-color: #0c0a09;
    overflow: hidden;
    contain: layout paint;
    transition: box-shadow 220ms ease, transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .rabtv-srch-input-shell:focus-within {
    box-shadow: 0 0 24px var(--rabtv-srch-ambient-ring);
    transform: translateY(-1px);
  }

  .rabtv-srch-input-bg {
    position: absolute;
    inset: 0;
    box-sizing: border-box;
    border-style: solid;
    border-color: transparent;
    border-width: 8px 18px;
    border-image-source: url("${IMG_INPUT_BAR_BG}");
    border-image-slice: 22% 14% fill;
    border-image-repeat: stretch;
    opacity: 0.96;
    filter: var(--rabtv-srch-plate-filter);
    pointer-events: none;
    z-index: 0;
  }

  .rabtv-srch-input-scrim {
    position: absolute;
    inset: 5px 14px;
    border-radius: 8px;
    background: linear-gradient(180deg, rgba(12, 10, 9, 0.44) 0%, rgba(12, 10, 9, 0.62) 100%);
    pointer-events: none;
    z-index: 1;
  }

  /* HD Armored Pill-Track Wrapper Rail (Gives Every Pill Bar a Cohesive Metallic Console Housing!) */
  .rabtv-srch-pill-track {
    position: relative;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 8px;
    border-radius: 18px;
    border: 1px solid rgba(255, 255, 255, 0.13);
    background-color: rgba(10, 9, 12, 0.88);
    overflow: hidden;
    box-shadow: inset 0 2px 12px rgba(0, 0, 0, 0.82), 0 6px 18px rgba(0, 0, 0, 0.55);
  }

  .rabtv-srch-pill-track-bg {
    position: absolute;
    inset: 0;
    background-image: url("${IMG_PILL_TRACK_WRAPPER}");
    background-size: 100% 100%;
    background-position: center center;
    opacity: 0.72;
    filter: var(--rabtv-srch-plate-filter);
    pointer-events: none;
    z-index: 0;
  }

  .rabtv-srch-pill-track-scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(180deg, rgba(12, 10, 9, 0.46) 0%, rgba(12, 10, 9, 0.68) 100%);
    pointer-events: none;
    z-index: 1;
  }

  .rabtv-srch-pill-scroll {
    position: relative;
    z-index: 2;
    -webkit-mask-image: linear-gradient(
      to right,
      transparent 0%,
      black 12px,
      black calc(100% - 12px),
      transparent 100%
    );
    mask-image: linear-gradient(
      to right,
      transparent 0%,
      black 12px,
      black calc(100% - 12px),
      transparent 100%
    );
  }

  /* Universal Image-Backed Armored Button with Smooth Pop-Out Magnification */
  .rabtv-srch-img-btn {
    position: relative;
    overflow: hidden;
    background-color: #0c0a09;
    border: 0 !important;
    box-shadow: none !important;
    contain: layout paint;
    transition: transform 185ms cubic-bezier(0.22, 1, 0.36, 1), opacity 150ms ease, box-shadow 190ms ease;
    will-change: transform;
  }

  .rabtv-srch-img-btn:hover:not(:disabled),
  .rabtv-srch-img-btn:focus-visible:not(:disabled) {
    transform: translateY(-2px) scale(1.045);
    box-shadow: 0 10px 24px rgba(0, 0, 0, 0.76), 0 0 18px var(--rabtv-srch-ambient-ring) !important;
    z-index: 12;
  }

  .rabtv-srch-img-btn:active:not(:disabled) {
    transform: scale(0.96);
  }

  .rabtv-srch-img-btn-art {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    pointer-events: none;
    z-index: 0;
    transition: filter 160ms ease, transform 180ms ease;
    -webkit-mask-image: radial-gradient(
      ellipse 94% 86% at 50% 50%,
      rgba(12, 10, 9, 1) 74%,
      rgba(12, 10, 9, 0.68) 94%,
      transparent 100%
    );
    mask-image: radial-gradient(
      ellipse 94% 86% at 50% 50%,
      rgba(12, 10, 9, 1) 74%,
      rgba(12, 10, 9, 0.68) 94%,
      transparent 100%
    );
  }

  .rabtv-srch-img-btn-art--idle {
    opacity: 0.92;
    filter: var(--rabtv-srch-plate-filter) brightness(0.96);
  }

  .rabtv-srch-img-btn-art--active {
    opacity: 0.98;
    filter: saturate(1.12) brightness(1.06);
  }

  .rabtv-srch-img-btn-art--primary {
    opacity: 0.96;
    filter: var(--rabtv-srch-play-filter);
  }

  .rabtv-srch-img-btn-art--danger {
    opacity: 0.96;
    filter: saturate(1.14) brightness(1.02);
  }

  .rabtv-srch-img-btn:hover:not(:disabled) .rabtv-srch-img-btn-art {
    filter: brightness(1.14) saturate(1.14);
    transform: scale(1.02);
  }

  .rabtv-srch-img-btn-scrim {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 76% 68% at 50% 50%, rgba(12, 10, 9, 0.44) 0%, rgba(12, 10, 9, 0.16) 100%);
    pointer-events: none;
    z-index: 1;
  }

  .rabtv-srch-img-btn-label {
    position: relative;
    z-index: 2;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-width: 0;
    max-width: 100%;
    text-shadow: 0 1px 4px rgba(12, 10, 9, 0.96), 0 0 10px rgba(12, 10, 9, 0.85);
  }

  /* Calibrated Armored Dropdown Trigger — Generous Left & Right Safe Margins (Zero Bezel Clipping!) */
  .rabtv-srch-dd-trigger {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    min-height: 54px;
    padding: 8px 24% 8px clamp(26px, 8.8%, 36px) !important;
    background-color: #0c0a09;
    border: 0 !important;
    contain: layout paint;
    transition: transform 185ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 190ms ease, filter 160ms ease;
    will-change: transform;
  }

  .rabtv-srch-dd-trigger:hover:not(:disabled),
  .rabtv-srch-dd-trigger:focus-visible:not(:disabled) {
    transform: translateY(-2px) scale(1.025);
    filter: brightness(1.10);
    box-shadow: 0 10px 24px rgba(0, 0, 0, 0.72), 0 0 18px var(--rabtv-srch-ambient-ring);
    z-index: 12;
  }

  .rabtv-srch-dd-trigger-bg {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    opacity: 0.96;
    filter: var(--rabtv-srch-plate-filter);
    pointer-events: none;
    z-index: 0;
  }

  .rabtv-srch-dd-chevron {
    position: absolute;
    left: 83.8%;
    top: 50%;
    transform: translate(-50%, -50%);
    z-index: 10;
    line-height: 1;
    pointer-events: none;
    transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .rabtv-srch-dd-chevron--open {
    transform: translate(-50%, -50%) rotate(180deg);
  }

  .rabtv-srch-dd-menu {
    position: absolute;
    left: 0;
    right: 0;
    top: calc(100% + 6px);
    z-index: 70;
    box-sizing: border-box;
    padding: clamp(12px, 3.5vw, 18px) clamp(14px, 5%, 22px) !important;
    border-radius: 18px;
    overflow: hidden;
    background-color: #0c0a09;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.96), 0 0 26px var(--rabtv-srch-ambient-ring);
    animation: rabtvSrchDropIn 200ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    transform-origin: top center;
  }

  .rabtv-srch-dd-menu-bg {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    opacity: 0.95;
    filter: var(--rabtv-srch-plate-filter);
    pointer-events: none;
    z-index: 0;
  }

  /* Panoramic Catalog & Section Banner (Calibrated Left/Right Safe Zone — Zero Edge Clipping!) */
  .rabtv-srch-banner {
    position: relative;
    width: 100%;
    min-height: clamp(54px, 13vw, 80px);
    box-sizing: border-box;
    padding: clamp(12px, 2.8vw, 18px) clamp(84px, 24%, 205px) clamp(12px, 2.8vw, 18px) clamp(18px, 5.2%, 48px);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    border-radius: 20px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    overflow: hidden;
    background-color: #0c0a09;
    contain: layout paint;
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.7);
  }

  .rabtv-srch-banner-bg {
    position: absolute;
    inset: 0;
    background-size: cover;
    background-position: right center;
    background-repeat: no-repeat;
    opacity: 0.84;
    filter: var(--rabtv-srch-plate-filter);
    pointer-events: none;
    z-index: 0;
  }

  @media (min-width: 640px) {
    .rabtv-srch-banner-bg {
      background-size: 100% 100%;
      background-position: center center;
    }
  }

  .rabtv-srch-banner-scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(90deg, rgba(12, 10, 9, 0.72) 0%, rgba(12, 10, 9, 0.42) 60%, rgba(12, 10, 9, 0.10) 100%);
    pointer-events: none;
    z-index: 1;
  }

  /* Interactive Pop-Out Cards (Members, Posts, Live TV, Cast) & Staggered Entry */
  .rabtv-srch-card-anim {
    animation: rabtvSrchCardRise 260ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  .rabtv-srch-pop-card {
    position: relative;
    transition: transform 210ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 210ms ease, border-color 190ms ease;
    will-change: transform;
  }

  .rabtv-srch-pop-card:hover,
  .rabtv-srch-pop-card:focus-visible,
  .rabtv-srch-pop-card:focus-within {
    transform: translateY(-4px) scale(1.03);
    box-shadow: 0 16px 36px rgba(0, 0, 0, 0.85), 0 0 24px var(--rabtv-srch-ambient-ring);
    border-color: rgba(255, 255, 255, 0.35);
    z-index: 14;
  }

  .rabtv-srch-drop-anim {
    animation: rabtvSrchDropIn 220ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    transform-origin: top center;
  }

  .rabtv-srch-skeleton {
    background: linear-gradient(
      90deg,
      rgba(255, 255, 255, 0.04) 25%,
      rgba(255, 255, 255, 0.12) 50%,
      rgba(255, 255, 255, 0.04) 75%
    );
    background-size: 200% 100%;
    animation: rabtvSrchShimmer 1.35s ease-in-out infinite;
  }

  @media (prefers-reduced-motion: reduce) {
    .rabtv-srch-deck,
    .rabtv-srch-dd-menu,
    .rabtv-srch-card-anim,
    .rabtv-srch-drop-anim,
    .rabtv-srch-skeleton {
      animation: none !important;
    }
    .rabtv-srch-img-btn,
    .rabtv-srch-dd-trigger,
    .rabtv-srch-pop-card {
      transition: none !important;
    }
  }
`;

// =============================================================================
// TYPES & CONFIGURATION
// =============================================================================
type SearchScope = "all" | "movie" | "tv" | "live" | "members" | "community";

interface PersonMatch {
  id: number;
  name: string;
  profilePath: string | null;
  department: string;
}

interface PredictiveMatch {
  id: string;
  title: string;
  mediaType: "movie" | "tv" | "person" | "member";
  year?: string;
  rating?: string;
  posterUrl?: string;
  mascot?: string;
  memberProfile?: MemberPublicProfile;
}

interface CommunityFeedItem {
  id: string;
  kind: "review" | "post";
  authorId: string;
  authorName: string;
  authorMascot?: string;
  mediaTitle: string;
  mediaId?: string;
  mediaType?: "movie" | "tv";
  rating?: number;
  text: string;
  createdAt: number;
}

type SortOption =
  | "popularity.desc"
  | "vote_average.desc"
  | "release_date.desc"
  | "vote_count.desc";

type ProviderOption = "all" | "8" | "119" | "337";

type PresetId =
  | "trending"
  | "masterpieces"
  | "new"
  | "90s"
  | "family"
  | "hiddenGems";

type MoodId =
  | "adrenaline"
  | "mindbender"
  | "chill"
  | "latenight"
  | "emotional"
  | "escapism";

interface MoodConfig {
  id: MoodId;
  label: string;
  genres: string[];
  minRating: number;
  sortBy: SortOption;
}

const MOOD_VIBES: MoodConfig[] = [
  {
    id: "adrenaline",
    label: "⚡ Adrenaline",
    genres: ["Action", "Thriller"],
    minRating: 6.8,
    sortBy: "popularity.desc",
  },
  {
    id: "mindbender",
    label: "🧠 Mind-Bender",
    genres: ["Sci-Fi", "Mystery"],
    minRating: 7.4,
    sortBy: "vote_average.desc",
  },
  {
    id: "chill",
    label: "😂 Chill & Laugh",
    genres: ["Comedy"],
    minRating: 6.5,
    sortBy: "popularity.desc",
  },
  {
    id: "latenight",
    label: "🌙 Late Night",
    genres: ["Horror", "Crime"],
    minRating: 6.5,
    sortBy: "popularity.desc",
  },
  {
    id: "emotional",
    label: "💔 Deep Drama",
    genres: ["Drama"],
    minRating: 7.6,
    sortBy: "vote_average.desc",
  },
  {
    id: "escapism",
    label: "🚀 Pure Escapism",
    genres: ["Fantasy", "Adventure"],
    minRating: 7.0,
    sortBy: "popularity.desc",
  },
];

const GENRE_ID_PAIRS: Record<string, { movie?: number; tv?: number }> = {
  Action: { movie: 28, tv: 10759 },
  Adventure: { movie: 12, tv: 10759 },
  Animation: { movie: 16, tv: 16 },
  Comedy: { movie: 35, tv: 35 },
  Crime: { movie: 80, tv: 80 },
  Documentary: { movie: 99, tv: 99 },
  Drama: { movie: 18, tv: 18 },
  Family: { movie: 10751, tv: 10751 },
  Fantasy: { movie: 14, tv: 10765 },
  History: { movie: 36, tv: 99 },
  Horror: { movie: 27, tv: 9648 },
  Kids: { movie: 10751, tv: 10762 },
  Music: { movie: 10402, tv: 99 },
  Mystery: { movie: 9648, tv: 9648 },
  Reality: { movie: 99, tv: 10764 },
  Romance: { movie: 10749, tv: 18 },
  "Sci-Fi": { movie: 878, tv: 10765 },
  Thriller: { movie: 53, tv: 80 },
  War: { movie: 10752, tv: 10768 },
  Western: { movie: 37, tv: 37 },
};

const languageFilters = [
  { label: "🌐 All Languages", lang: "", country: "" },
  { label: "🇨🇦 Canada", lang: "", country: "CA" },
  { label: "🇬🇧 British / UK", lang: "en", country: "GB" },
  { label: "🇺🇸 English (Global)", lang: "en", country: "" },
  { label: "🇩🇪 German", lang: "de", country: "DE" },
  { label: "🇺🇦 Ukrainian", lang: "uk", country: "UA" },
  { label: "🇷🇺 Russian", lang: "ru", country: "RU" },
  { label: "🇭🇺 Hungarian", lang: "hu", country: "HU" },
  { label: "🇸🇦 Arabic", lang: "ar", country: "" },
];

const providerFilters: { id: ProviderOption; label: string }[] = [
  { id: "all", label: "✨ All Services" },
  { id: "8", label: "Netflix" },
  { id: "119", label: "Prime Video" },
  { id: "337", label: "Disney+" },
];

const sortOptions: { id: SortOption; label: string }[] = [
  { id: "popularity.desc", label: "🔥 Most Popular" },
  { id: "vote_average.desc", label: "⭐ Top Rated" },
  { id: "release_date.desc", label: "🆕 Newest First" },
  { id: "vote_count.desc", label: "🏆 Most Voted" },
];

const ratingOptions = [
  { value: "0", label: "⭐ Any Rating" },
  { value: "6", label: "⭐ 6.0 & Above" },
  { value: "7", label: "⭐ 7.0 & Above" },
  { value: "7.5", label: "⭐ 7.5 & Above" },
  { value: "8", label: "⭐ 8.0 & Above" },
  { value: "8.5", label: "⭐ 8.5 & Above" },
];

const MATURE_LIVE_KEYWORDS = [
  "adult",
  "crime",
  "deadly",
  "murder",
  "cops",
  "48 hours",
  "csi",
  "thriller",
  "paranormal",
  "haunt",
  "ghost",
  "botched",
  "prisoner",
  "hell",
  "ridiculousness",
];

// =============================================================================
// SAFE STORAGE, BEHAVIOR & COMMUNITY FEED HELPERS
// =============================================================================
function sanitizeQuery(raw: string): string {
  return String(raw || "")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, 80);
}

function loadRecentSearches(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed
          .filter((x) => typeof x === "string" && x.trim().length > 0)
          .slice(0, 8)
      : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(term: string): string[] {
  const clean = sanitizeQuery(term);
  const current = loadRecentSearches();
  if (clean.length < 2) return current;
  const updated = [
    clean,
    ...current.filter((x) => x.toLowerCase() !== clean.toLowerCase()),
  ].slice(0, 8);
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(updated));
    } catch {
      // ignore quota errors
    }
  }
  return updated;
}

function removeRecentSearch(term: string): string[] {
  const updated = loadRecentSearches().filter((x) => x !== term);
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(updated));
    } catch {
      // ignore
    }
  }
  return updated;
}

function clearAllRecentSearches(): string[] {
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(RECENT_SEARCHES_KEY);
    } catch {
      // ignore
    }
  }
  return [];
}

function recordGenreAffinity(genre: string): Record<string, number> {
  if (typeof window === "undefined" || !genre || genre === "All") return {};
  try {
    const current: Record<string, number> = JSON.parse(
      localStorage.getItem(SMART_BEHAVIOR_KEY) || "{}"
    );
    current[genre] = (current[genre] || 0) + 1;
    localStorage.setItem(SMART_BEHAVIOR_KEY, JSON.stringify(current));
    return current;
  } catch {
    return {};
  }
}

function loadGenreAffinity(): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(SMART_BEHAVIOR_KEY) || "{}");
  } catch {
    return {};
  }
}

function parseTs(raw: any): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 1_500_000_000) {
    return raw > 1e12 ? raw : raw * 1000;
  }
  if (typeof raw === "string" && raw.trim()) {
    const ms = Date.parse(raw);
    if (!Number.isNaN(ms)) return ms;
  }
  return Date.now();
}

function formatShortDate(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString([], {
      month: "short",
      day: "numeric",
    });
  } catch {
    return "";
  }
}

/**
 * Loads public Movie Reviews (`community_reviews.json`) + future Social Movie Posts
 * (`community_posts.json`) through the truncation-safe Multi-Gist router!
 */
async function fetchCommunityPostsAndReviews(): Promise<CommunityFeedItem[]> {
  if (!isGistConfigured()) return [];
  try {
    const [reviewsRaw, postsRaw] = await Promise.all([
      readGistJsonFile<any>(COMMUNITY_REVIEWS_FILE, null, {
        bucket: "community",
        force: false,
        maxAgeMs: 30_000,
      }).catch(() => null),
      readGistJsonFile<any>(COMMUNITY_POSTS_FILE, null, {
        bucket: "community",
        force: false,
        maxAgeMs: 30_000,
      }).catch(() => null),
    ]);

    const items: CommunityFeedItem[] = [];

    const ingest = (raw: any, kind: "review" | "post") => {
      if (!raw) return;
      const list: any[] = [];
      if (Array.isArray(raw)) {
        list.push(...raw);
      } else if (typeof raw === "object") {
        if (Array.isArray(raw.reviews)) list.push(...raw.reviews);
        else if (Array.isArray(raw.posts)) list.push(...raw.posts);
        else {
          for (const [mediaKey, bucket] of Object.entries(raw)) {
            if (Array.isArray(bucket)) {
              for (const r of bucket) {
                if (r && typeof r === "object") list.push({ ...r, _mediaKey: mediaKey });
              }
            } else if (bucket && typeof bucket === "object" && Array.isArray((bucket as any).reviews)) {
              for (const r of (bucket as any).reviews) {
                if (r && typeof r === "object") list.push({ ...r, _mediaKey: mediaKey });
              }
            }
          }
        }
      }

      for (const entry of list) {
        if (!entry || typeof entry !== "object") continue;
        const text = String(entry.text || entry.comment || entry.body || entry.review || "").trim();
        if (!text) continue;
        const authorName = String(
          entry.authorName || entry.author || entry.username || entry.name || "Member"
        ).trim();
        const mediaKeyStr = String(entry._mediaKey || "");
        const mType: "movie" | "tv" =
          entry.mediaType === "tv" || mediaKeyStr.startsWith("tv") ? "tv" : "movie";
        const rawMediaId = String(entry.mediaId || mediaKeyStr.replace(/^(movie|tv)[-_]?/, "") || "");
        const ratingNum = Number(entry.rating ?? entry.stars ?? entry.score);

        items.push({
          id: String(entry.id || `${kind}-${items.length}-${text.slice(0, 12)}`),
          kind,
          authorId: String(entry.userId || entry.authorId || entry.deviceId || ""),
          authorName,
          authorMascot: typeof entry.mascot === "string" ? entry.mascot : undefined,
          mediaTitle: String(
            entry.mediaTitle || entry.title || entry.movieTitle || mediaKeyStr || "Movie Discussion"
          ),
          mediaId: /^\d+$/.test(rawMediaId) ? rawMediaId : undefined,
          mediaType: mType,
          rating: Number.isFinite(ratingNum) && ratingNum > 0 ? ratingNum : undefined,
          text: text.slice(0, 260),
          createdAt: parseTs(entry.createdAt || entry.timestamp || entry.date),
        });
      }
    };

    ingest(postsRaw, "post");
    ingest(reviewsRaw, "review");
    return items.sort((a, b) => b.createdAt - a.createdAt).slice(0, 60);
  } catch {
    return [];
  }
}

function mapRawItem(
  item: Record<string, unknown>,
  fallbackType: "movie" | "tv",
  imageWidth: "w342" | "w500"
): MediaItem | null {
  const rawMediaType = item.media_type as string | undefined;
  if (rawMediaType === "person") return null;

  const type: "movie" | "tv" =
    rawMediaType === "tv" || rawMediaType === "movie"
      ? rawMediaType
      : item.first_air_date && !item.release_date
        ? "tv"
        : fallbackType;

  const title = (item.title || item.name) as string | undefined;
  if (!title) return null;

  const releaseDate = (item.release_date || item.first_air_date || "") as string;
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

  return {
    id: `${type}-${item.id}`,
    title,
    description: (item.overview as string) || "No description available.",
    image: getCachedArtworkSrcSync(imagePath) || imagePath,
    href: `/details?id=${item.id}&type=${type}`,
    genre: type === "tv" ? "TV SHOW" : "MOVIE",
    year: year || undefined,
    rating,
    mediaType: type,
    releaseDate,
    genreIds: Array.isArray(item.genre_ids) ? (item.genre_ids as number[]) : [],
    certification: item.adult ? "R" : undefined,
  };
}

// =============================================================================
// REUSABLE IMAGE-BACKED UI COMPONENTS
// =============================================================================
type ArmoredBtnVariant = "idle" | "active" | "primary" | "danger" | "home";

const ArmoredButton = memo(function ArmoredButton({
  variant = "idle",
  className = "",
  children,
  onClick,
  type = "button",
  disabled = false,
  title,
  ariaLabel,
  ariaPressed,
}: {
  variant?: ArmoredBtnVariant;
  className?: string;
  children: React.ReactNode;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  type?: "button" | "submit";
  disabled?: boolean;
  title?: string;
  ariaLabel?: string;
  ariaPressed?: boolean;
}) {
  const bgUrl =
    variant === "home"
      ? IMG_BTN_HOME
      : variant === "primary"
        ? IMG_BTN_SUBMIT
        : variant === "active"
          ? IMG_BTN_FILTER_ACTIVE
          : variant === "danger"
            ? IMG_BTN_CLEAR_DANGER
            : IMG_BTN_FILTER_IDLE;

  const artMod =
    variant === "primary"
      ? "rabtv-srch-img-btn-art--primary"
      : variant === "active"
        ? "rabtv-srch-img-btn-art--active"
        : variant === "danger"
          ? "rabtv-srch-img-btn-art--danger"
          : "rabtv-srch-img-btn-art--idle";

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
      aria-pressed={ariaPressed}
      className={`rabtv-srch-img-btn rounded-xl text-white font-extrabold cursor-pointer disabled:opacity-40 disabled:pointer-events-none focus:outline-none focus:ring-2 focus:ring-cyan-400 ${className}`}
    >
      <span
        className={`rabtv-srch-img-btn-art ${artMod}`}
        aria-hidden="true"
        style={{ backgroundImage: `url(${bgUrl})` }}
      />
      <span className="rabtv-srch-img-btn-scrim" aria-hidden="true" />
      <span className="rabtv-srch-img-btn-label">{children}</span>
    </button>
  );
});

/** Reusable Armored Pill-Track Wrapper Rail with Smooth Left/Right Scroll Arrows */
const ArmoredPillTrackRail = memo(function ArmoredPillTrackRail({
  scrollRef,
  reducedMotion,
  label,
  scrollStep = 210,
  children,
}: {
  scrollRef: React.RefObject<HTMLDivElement | null>;
  reducedMotion: boolean;
  label?: string;
  scrollStep?: number;
  children: React.ReactNode;
}) {
  return (
    <div className="rabtv-srch-pill-track">
      <div className="rabtv-srch-pill-track-bg" aria-hidden="true" />
      <div className="rabtv-srch-pill-track-scrim" aria-hidden="true" />

      {label && (
        <span className="relative z-10 text-[9.5px] font-black uppercase tracking-widest text-zinc-300 pl-1.5 pr-1 shrink-0 hidden sm:inline">
          {label}
        </span>
      )}

      <ArmoredButton
        variant="idle"
        ariaLabel="Scroll options left"
        onClick={() =>
          scrollRef.current?.scrollBy({
            left: -scrollStep,
            behavior: reducedMotion ? "auto" : "smooth",
          })
        }
        className="relative z-10 h-8 w-7 sm:w-8 shrink-0 text-xs"
      >
        ‹
      </ArmoredButton>

      <div
        ref={scrollRef}
        className="rabtv-srch-pill-scroll flex-1 min-w-0 flex items-center gap-2 overflow-x-auto scrollbar-none px-2.5 py-1"
      >
        {children}
      </div>

      <ArmoredButton
        variant="idle"
        ariaLabel="Scroll options right"
        onClick={() =>
          scrollRef.current?.scrollBy({
            left: scrollStep,
            behavior: reducedMotion ? "auto" : "smooth",
          })
        }
        className="relative z-10 h-8 w-7 sm:w-8 shrink-0 text-xs"
      >
        ›
      </ArmoredButton>
    </div>
  );
});

interface DropdownOption {
  value: string;
  label: string;
}

const ArmoredDropdown = memo(function ArmoredDropdown({
  label,
  value,
  options,
  onChange,
  disabled = false,
  isOpen,
  onToggle,
  onClose,
}: {
  label: string;
  value: string;
  options: DropdownOption[];
  onChange: (val: string) => void;
  disabled?: boolean;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.value === value) || options[0];

  useEffect(() => {
    if (!isOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("keydown", onKey);
    };
  }, [isOpen, onClose]);

  return (
    <div ref={containerRef} className="relative min-w-0">
      <button
        type="button"
        disabled={disabled}
        onClick={onToggle}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        className="rabtv-srch-dd-trigger w-full rounded-xl text-left flex items-center cursor-pointer disabled:opacity-45 disabled:pointer-events-none focus:outline-none focus:ring-2 focus:ring-cyan-400"
      >
        <span
          className="rabtv-srch-dd-trigger-bg"
          aria-hidden="true"
          style={{ backgroundImage: `url(${IMG_DROPDOWN_TRIGGER})` }}
        />
        <span className="relative z-10 flex flex-col min-w-0 w-full pr-1">
          <span className="text-[8.5px] font-extrabold uppercase tracking-wider text-zinc-400 leading-none mb-1 truncate">
            {label}
          </span>
          <span className="text-[11.5px] sm:text-xs font-extrabold text-white truncate drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
            {current?.label || ""}
          </span>
        </span>
        <span
          className={`rabtv-srch-dd-chevron text-sm font-black text-cyan-300 drop-shadow-[0_0_8px_rgba(34,211,238,0.85)] ${
            isOpen ? "rabtv-srch-dd-chevron--open" : ""
          }`}
          aria-hidden="true"
        >
          ▾
        </span>
      </button>

      {isOpen && (
        <div role="listbox" className="rabtv-srch-dd-menu p-2">
          <div
            className="rabtv-srch-dd-menu-bg"
            aria-hidden="true"
            style={{ backgroundImage: `url(${IMG_DROPDOWN_MENU_PANEL})` }}
          />
          <div className="relative z-10 max-h-60 overflow-y-auto scrollbar-none space-y-1 p-1">
            {options.map((opt) => {
              const selected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onChange(opt.value);
                    onClose();
                  }}
                  className="rabtv-srch-img-btn w-full rounded-lg px-3 py-2 text-left text-xs font-bold text-white cursor-pointer focus:outline-none focus:ring-2 focus:ring-cyan-400"
                >
                  <span
                    className={`rabtv-srch-img-btn-art ${
                      selected
                        ? "rabtv-srch-img-btn-art--active"
                        : "rabtv-srch-img-btn-art--idle"
                    }`}
                    aria-hidden="true"
                    style={{
                      backgroundImage: `url(${
                        selected ? IMG_BTN_FILTER_ACTIVE : IMG_BTN_FILTER_IDLE
                      })`,
                    }}
                  />
                  <span className="rabtv-srch-img-btn-scrim" aria-hidden="true" />
                  <span className="relative z-10 flex items-center justify-between gap-2 w-full">
                    <span className="truncate">{opt.label}</span>
                    {selected && (
                      <span className="text-[10px] font-black text-cyan-300 shrink-0">
                        ✓
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
});

/**
 * Isolated Uncontrolled Search Input with:
 * - Android WebView IME caret protection
 * - Unified Predictive Instant Suggestions (Movies/TV + Cast + Server Member Profiles!)
 * - Calibrated inner bezel padding (zero icon overlap on metal brackets)
 * - Voice Search + Visual Search readiness + `/` shortcut
 */
const SearchInputDeck = memo(function SearchInputDeck({
  syncedQuery,
  largeButtons,
  serverMembers,
  socialAllowed,
  onSubmitQuery,
  onClearQuery,
  onSelectPrediction,
  onFocusChange,
  onNotice,
}: {
  syncedQuery: string;
  largeButtons: boolean;
  serverMembers: MemberPublicProfile[];
  socialAllowed: boolean;
  onSubmitQuery: (raw: string) => void;
  onClearQuery: () => void;
  onSelectPrediction: (match: PredictiveMatch) => void;
  onFocusChange: (engaged: boolean) => void;
  onNotice: (msg: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [hasValue, setHasValue] = useState<boolean>(Boolean(syncedQuery));
  const [liveTerm, setLiveTerm] = useState<string>(syncedQuery);
  const [tmdbPredictions, setTmdbPredictions] = useState<PredictiveMatch[]>([]);
  const [showPredictions, setShowPredictions] = useState<boolean>(false);
  const [highlightIdx, setHighlightIdx] = useState<number>(-1);
  const [isListening, setIsListening] = useState<boolean>(false);

  useEffect(() => {
    const el = inputRef.current;
    if (el && el.value !== syncedQuery && document.activeElement !== el) {
      el.value = syncedQuery;
    }
    setHasValue(Boolean(syncedQuery));
    setLiveTerm(syncedQuery);
  }, [syncedQuery]);

  // Global `/` shortcut to focus search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (
        e.key === "/" &&
        tag !== "input" &&
        tag !== "textarea" &&
        tag !== "select"
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Debounced TMDB Predictive Search
  useEffect(() => {
    const clean = sanitizeQuery(liveTerm);
    if (clean.length < 2 || !TMDB_API_KEY) {
      setTmdbPredictions([]);
      setHighlightIdx(-1);
      return;
    }

    const controller = new AbortController();
    // 1. Instant 0ms local device-index lookup before hitting TMDB
    void searchIndexedDeviceCatalog({
      query: clean,
      limit: 4,
      imageWidth: "w342",
    }).then((localHits) => {
      if (controller.signal.aborted || localHits.length === 0) return;
      setTmdbPredictions((prev) =>
        prev.length > 0
          ? prev
          : localHits.map((it) => ({
              id: String(it.id).replace(/^(movie|tv)-/i, ""),
              title: it.title,
              mediaType: it.mediaType === "tv" ? "tv" : "movie",
              year: it.year,
              rating: it.rating,
              posterUrl: it.image,
            }))
      );
    });

    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `${TMDB_BASE_URL}search/multi?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(
            clean
          )}&include_adult=false&page=1`,
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const data = await res.json();
        const items = (data.results || []).slice(0, 5).map((r: any) => ({
          id: String(r.id),
          title: String(r.title || r.name || ""),
          mediaType:
            r.media_type === "tv" || r.media_type === "person"
              ? r.media_type
              : "movie",
          year: String(r.release_date || r.first_air_date || "").split("-")[0],
          rating:
            typeof r.vote_average === "number" && r.vote_average > 0
              ? r.vote_average.toFixed(1)
              : undefined,
          posterUrl: r.poster_path
            ? `https://image.tmdb.org/t/p/w92${r.poster_path}`
            : r.profile_path
              ? `https://image.tmdb.org/t/p/w92${r.profile_path}`
              : undefined,
        }));
        setTmdbPredictions(items.filter((x: PredictiveMatch) => Boolean(x.title)));
        setHighlightIdx(-1);
      } catch {
        // ignore aborts
      }
    }, PREDICTIVE_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [liveTerm]);

  // Merge live matching Server Member Profiles right into instant suggestions!
  const predictions = useMemo<PredictiveMatch[]>(() => {
    const q = sanitizeQuery(liveTerm).toLowerCase();
    if (q.length < 2) return [];
    const memberHits: PredictiveMatch[] = socialAllowed
      ? serverMembers
          .filter(
            (m) =>
              m.displayName.toLowerCase().includes(q) ||
              (m.country || "").toLowerCase().includes(q)
          )
          .slice(0, 3)
          .map((m) => ({
            id: m.userId,
            title: m.displayName,
            mediaType: "member" as const,
            mascot: m.mascot,
            memberProfile: m,
          }))
      : [];
    return [...memberHits, ...tmdbPredictions].slice(0, 8);
  }, [liveTerm, socialAllowed, serverMembers, tmdbPredictions]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = inputRef.current?.value || "";
    setShowPredictions(false);
    onSubmitQuery(raw);
    inputRef.current?.blur();
  };

  const handleClear = () => {
    if (inputRef.current) {
      inputRef.current.value = "";
      inputRef.current.focus();
    }
    setHasValue(false);
    setLiveTerm("");
    setTmdbPredictions([]);
    setShowPredictions(false);
    onClearQuery();
  };

  const handleVoiceSearch = () => {
    const SpeechRec =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      onNotice("🎙️ Voice search ready — browser speech API unavailable on this device.");
      return;
    }
    try {
      const recognition = new SpeechRec();
      recognition.lang = "en-US";
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      setIsListening(true);
      recognition.onresult = (event: any) => {
        const transcript = sanitizeQuery(
          event?.results?.[0]?.[0]?.transcript || ""
        );
        setIsListening(false);
        if (transcript) {
          if (inputRef.current) inputRef.current.value = transcript;
          setHasValue(true);
          setLiveTerm(transcript);
          onSubmitQuery(transcript);
        }
      };
      recognition.onerror = () => setIsListening(false);
      recognition.onend = () => setIsListening(false);
      recognition.start();
    } catch {
      setIsListening(false);
      onNotice("🎙️ Voice search could not start — check microphone permissions.");
    }
  };

  const handleVisualSearchReady = () => {
    onNotice("📷 Visual poster & scene scanner ready — camera input module coming soon.");
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showPredictions || predictions.length === 0) {
      if (e.key === "Escape") inputRef.current?.blur();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightIdx((i) => (i + 1) % predictions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightIdx((i) => (i <= 0 ? predictions.length - 1 : i - 1));
    } else if (e.key === "Enter" && highlightIdx >= 0) {
      e.preventDefault();
      const chosen = predictions[highlightIdx];
      setShowPredictions(false);
      onSelectPrediction(chosen);
    } else if (e.key === "Escape") {
      setShowPredictions(false);
      inputRef.current?.blur();
    }
  };

  return (
    <form onSubmit={handleSubmit} className="relative w-full space-y-2.5">
      <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center w-full">
        {/* 9-Sliced Armored Search Input Bar (Calibrated Bezel Safe-Zone!) */}
        <div className="rabtv-srch-input-shell relative flex-1 min-w-0 rounded-2xl">
          <div className="rabtv-srch-input-bg" aria-hidden="true" />
          <div className="rabtv-srch-input-scrim" aria-hidden="true" />

          <span className="absolute left-5 sm:left-6 top-1/2 -translate-y-1/2 z-10 text-xs sm:text-sm pointer-events-none text-cyan-300">
            🔍
          </span>

          <input
            ref={inputRef}
            type="search"
            dir="ltr"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="search"
            defaultValue={syncedQuery}
            data-tour="global-search-input"
            onFocus={() => {
              onFocusChange(true);
              if (predictions.length > 0) setShowPredictions(true);
            }}
            onBlur={() => {
              onFocusChange(false);
              window.setTimeout(() => setShowPredictions(false), 180);
            }}
            onKeyDown={handleKeyDown}
            onInput={(e) => {
              const val = (e.target as HTMLInputElement).value;
              setHasValue(Boolean(val));
              setLiveTerm(val);
              setShowPredictions(val.trim().length >= 2);
            }}
            placeholder={
              socialAllowed
                ? "Search movies, TV, live channels, members..."
                : "Search movies, TV shows, actors..."
            }
            style={{
              direction: "ltr",
              unicodeBidi: "plaintext",
              textAlign: "left",
            }}
            className={`relative z-10 w-full bg-transparent pl-11 sm:pl-14 ${
              hasValue ? "pr-[108px] sm:pr-[122px]" : "pr-[78px] sm:pr-[88px]"
            } py-3 text-xs sm:text-sm font-bold text-white placeholder-zinc-400 focus:outline-none`}
          />

          {/* Inline Voice + Visual Search + Clear Triggers (Safely inside right bezel!) */}
          <div className="absolute right-4 sm:right-5 top-1/2 -translate-y-1/2 z-20 flex items-center gap-1">
            {hasValue && (
              <ArmoredButton
                variant="danger"
                onClick={handleClear}
                ariaLabel="Clear search"
                title="Clear search"
                className="h-7 w-7 rounded-lg text-[10px]"
              >
                ✕
              </ArmoredButton>
            )}
            <ArmoredButton
              variant={isListening ? "active" : "idle"}
              onClick={handleVoiceSearch}
              ariaLabel="Voice search"
              title="Voice Search"
              className="h-7 w-7 rounded-lg text-xs"
            >
              🎙️
            </ArmoredButton>
            <ArmoredButton
              variant="idle"
              onClick={handleVisualSearchReady}
              ariaLabel="Visual search"
              title="Visual Search (Ready)"
              className="h-7 w-7 rounded-lg text-xs"
            >
              📷
            </ArmoredButton>
          </div>
        </div>

        {/* Primary Search Submit Image Button */}
        <ArmoredButton
          type="submit"
          variant="primary"
          ariaLabel="Search and Filter"
          title="Search & Filter"
          className={`w-full max-w-[228px] mx-auto sm:w-auto sm:max-w-none sm:mx-0 sm:min-w-[136px] px-7 ${
            largeButtons ? "py-3.5 text-sm" : "py-3 text-xs sm:text-sm"
          } uppercase tracking-wider shrink-0`}
        >
          <span>Search</span>
        </ArmoredButton>
      </div>

      {/* Unified Predictive Instant Suggestions Popover (Movies + TV + Cast + Server Members!) */}
      {showPredictions && predictions.length > 0 && (
        <div className="rabtv-srch-dd-menu p-2">
          <div
            className="rabtv-srch-dd-menu-bg"
            aria-hidden="true"
            style={{ backgroundImage: `url(${IMG_DROPDOWN_MENU_PANEL})` }}
          />
          <div className="relative z-10 space-y-1 p-1">
            <div className="px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-widest text-cyan-300/90">
              ⚡ Instant Matches
            </div>
            {predictions.map((p, idx) => (
              <button
                key={`${p.mediaType}-${p.id}`}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setShowPredictions(false);
                  onSelectPrediction(p);
                }}
                className="rabtv-srch-img-btn w-full rounded-xl px-2.5 py-2 text-left text-white cursor-pointer"
              >
                <span
                  className={`rabtv-srch-img-btn-art ${
                    idx === highlightIdx
                      ? "rabtv-srch-img-btn-art--active"
                      : "rabtv-srch-img-btn-art--idle"
                  }`}
                  aria-hidden="true"
                  style={{
                    backgroundImage: `url(${
                      idx === highlightIdx
                        ? IMG_BTN_FILTER_ACTIVE
                        : IMG_BTN_FILTER_IDLE
                    })`,
                  }}
                />
                <span className="rabtv-srch-img-btn-scrim" aria-hidden="true" />
                <span className="relative z-10 flex items-center justify-between gap-2 w-full">
                  <span className="flex items-center gap-2 min-w-0">
                    {p.mediaType === "member" ? (
                      <MascotAvatar
                        mascot={p.mascot || "🐰"}
                        size="xs"
                        rounded="full"
                      />
                    ) : p.posterUrl ? (
                      <img
                        src={p.posterUrl}
                        alt=""
                        loading="lazy"
                        className="h-8 w-6 rounded object-cover shrink-0 border border-white/15"
                      />
                    ) : (
                      <span className="text-sm shrink-0">
                        {p.mediaType === "person" ? "🎭" : "🎬"}
                      </span>
                    )}
                    <span className="text-xs font-extrabold truncate flex items-center gap-1">
                      <span className="truncate">{p.title}</span>
                      {p.memberProfile && (
                        <MemberMilestoneBadges
                          joinedAt={p.memberProfile.joinedAt}
                          compact
                        />
                      )}
                    </span>
                  </span>
                  <span className="text-[10px] font-bold text-zinc-300 shrink-0">
                    {p.mediaType === "member"
                      ? "🪪 PROFILE"
                      : `${p.mediaType.toUpperCase()}${p.year ? ` • ${p.year}` : ""}${
                          p.rating ? ` • ★${p.rating}` : ""
                        }`}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </form>
  );
});

// =============================================================================
// ROUTE & MAIN SEARCH PAGE
// =============================================================================
export const Route = createFileRoute("/search")({
  component: SearchPage,
  validateSearch: (search: Record<string, unknown>) => ({
    q: (search.q as string) || "",
  }),
});

function SearchPage() {
  const navigate = useNavigate();
  const searchParams = Route.useSearch();
  const scopeScrollRef = useRef<HTMLDivElement>(null);
  const presetScrollRef = useRef<HTMLDivElement>(null);
  const moodScrollRef = useRef<HTMLDivElement>(null);
  const genreScrollRef = useRef<HTMLDivElement>(null);

  // Unified Search Scope & Filters
  const activeUrlQuery = sanitizeQuery(searchParams.q || "");
  const [searchScope, setSearchScope] = useState<SearchScope>("all");
  const [mediaType, setMediaType] = useState<"all" | "movie" | "tv">("all");
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [selectedYear, setSelectedYear] = useState<string>("");
  const [minRating, setMinRating] = useState<number>(0);
  const [selectedLangIndex, setSelectedLangIndex] = useState<number>(0);
  const [selectedProvider, setSelectedProvider] = useState<ProviderOption>("all");
  const [sortBy, setSortBy] = useState<SortOption>("popularity.desc");
  const [hiddenGemsMode, setHiddenGemsMode] = useState<boolean>(false);
  const [activePreset, setActivePreset] = useState<PresetId | null>("trending");
  const [activeMood, setActiveMood] = useState<MoodId | null>(null);
  const [selectedPerson, setSelectedPerson] = useState<PersonMatch | null>(null);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const [showPrecisionFilters, setShowPrecisionFilters] = useState<boolean>(true);
  const [isEngaged, setIsEngaged] = useState<boolean>(false);
  const [toastNotice, setToastNotice] = useState<string | null>(null);

  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    loadRecentSearches()
  );
  const [genreAffinity, setGenreAffinity] = useState<Record<string, number>>(
    () => loadGenreAffinity()
  );
  const [retryTick, setRetryTick] = useState<number>(0);

  // Catalog Results States
  const [results, setResults] = useState<MediaItem[]>([]);
  const [matchedPeople, setMatchedPeople] = useState<PersonMatch[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Social / Member Profiles & Community Posts States (16+ Safe-Guarded)
  const [socialAllowed, setSocialAllowed] = useState<boolean>(() =>
    isUserChatAllowed()
  );
  const [serverMembers, setServerMembers] = useState<MemberPublicProfile[]>([]);
  const [profilesById, setProfilesById] = useState<
    Record<string, MemberPublicProfile>
  >({});
  const [chatDoc, setChatDoc] = useState<UserChatNetworkDoc>({
    v: 1,
    updatedAt: 0,
    users: {},
    threads: {},
  });
  const [communityPosts, setCommunityPosts] = useState<CommunityFeedItem[]>([]);
  const [viewingProfile, setViewingProfile] =
    useState<MemberPublicProfile | null>(null);

  // Live Settings
  const [appTheme, setAppTheme] = useState<AppTheme>(() => getSavedTheme());
  const [cardSize, setCardSize] = useState<CardSize>(() => getSavedCardSize());
  const [userAge, setUserAge] = useState<number>(() => getSavedUserAge());
  const [kidsLocked, setKidsLocked] = useState<boolean>(() =>
    getKidsModeLocked()
  );
  const [posterAppearance, setPosterAppearance] =
    useState<PosterAppearanceClasses>(() =>
      getPosterAppearanceClasses(getSavedTheme())
    );
  const [posterWidth, setPosterWidth] = useState<"w342" | "w500">(() =>
    getOptimalTmdbImageWidth()
  );
  const [largeButtons, setLargeButtons] = useState<boolean>(() =>
    getLargeButtons()
  );
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    getReducedMotion()
  );
  const [glowOff, setGlowOff] = useState<boolean>(
    () => getGlowIntensity() === "off"
  );
  const [remoteManifest, setRemoteManifest] = useState<SourcesManifest>(() =>
    getCachedSourcesManifest()
  );

  const me = useMemo(() => getMyChatIdentity(), [appTheme, userAge]);
  const myBuddiesSet = useMemo(
    () => new Set(chatDoc.users[me.userId]?.buddies || []),
    [chatDoc, me.userId]
  );

  const noticeTimerRef = useRef<number | null>(null);
  const showNotice = useCallback((msg: string) => {
    setToastNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setToastNotice(null);
      noticeTimerRef.current = null;
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (activeUrlQuery.length >= 2) {
      setRecentSearches(saveRecentSearch(activeUrlQuery));
    }
    setSelectedPerson(null);
    setPage(1);
  }, [activeUrlQuery]);

  // Sync settings & social eligibility
  useEffect(() => {
    const syncSettings = () => {
      const nextTheme = getSavedTheme();
      setAppTheme(nextTheme);
      setCardSize(getSavedCardSize());
      setUserAge(getSavedUserAge());
      setKidsLocked(getKidsModeLocked());
      setSocialAllowed(isUserChatAllowed());
      setPosterAppearance(getPosterAppearanceClasses(nextTheme));
      setPosterWidth(getOptimalTmdbImageWidth());
      setLargeButtons(getLargeButtons());
      setReducedMotion(getReducedMotion());
      setGlowOff(getGlowIntensity() === "off");
      void getHardwareLimits();
    };
    syncSettings();
    const syncManifest = () => setRemoteManifest(getCachedSourcesManifest());
    window.addEventListener("rabtv_settings_updated", syncSettings);
    window.addEventListener("rabtv_ram_mode_updated", syncSettings);
    window.addEventListener(ADMIN_STORE_UPDATED_EVENT, syncManifest);
    return () => {
      window.removeEventListener("rabtv_settings_updated", syncSettings);
      window.removeEventListener("rabtv_ram_mode_updated", syncSettings);
      window.removeEventListener(ADMIN_STORE_UPDATED_EVENT, syncManifest);
    };
  }, []);

  // Load Server Member Directory + Community Posts/Reviews (non-blocking, ETag cached)
  useEffect(() => {
    let alive = true;
    const loadSocialDirectory = async () => {
      const [dirRes, postsRes, chatRes] = await Promise.all([
        socialAllowed
          ? fetchCompleteServerDirectory({ force: false }).catch(() => ({
              members: [],
              profilesById: {},
            }))
          : Promise.resolve({ members: [], profilesById: {} }),
        fetchCommunityPostsAndReviews().catch(() => []),
        socialAllowed
          ? fetchUserChatNetwork({ force: false, maxAgeMs: 25_000 }).catch(
              () => ({ ok: false, doc: { v: 1 as const, updatedAt: 0, users: {}, threads: {} } })
            )
          : Promise.resolve({
              ok: false,
              doc: { v: 1 as const, updatedAt: 0, users: {}, threads: {} },
            }),
      ]);
      if (!alive) return;
      setServerMembers(dirRes.members);
      setProfilesById(dirRes.profilesById);
      setCommunityPosts(postsRes);
      if (chatRes?.doc) setChatDoc(chatRes.doc);
    };

    void loadSocialDirectory();
    const onProfUpdate = () => void loadSocialDirectory();
    window.addEventListener(MEMBER_PROFILES_UPDATED_EVENT, onProfUpdate);
    return () => {
      alive = false;
      window.removeEventListener(MEMBER_PROFILES_UPDATED_EVENT, onProfUpdate);
    };
  }, [socialAllowed]);

  useEffect(() => {
    setPage(1);
  }, [
    mediaType,
    selectedGenres,
    selectedYear,
    minRating,
    selectedLangIndex,
    selectedProvider,
    sortBy,
    hiddenGemsMode,
    selectedPerson,
  ]);

  // Cross-search Live TV channels (works in All or Live TV scope!)
  const matchingLiveChannels = useMemo<LiveChannel[]>(() => {
    if (selectedPerson) return [];
    const shouldLoadLive =
      searchScope === "live" ||
      (searchScope === "all" && activeUrlQuery.length >= 2);
    if (!shouldLoadLive) return [];

    const queryForLive = activeUrlQuery.length >= 2 ? activeUrlQuery : "a";
    const found = searchLiveChannels(queryForLive);
    const kidsActive = kidsLocked || userAge < 13;
    return found
      .filter((ch) => {
        if (!kidsActive) return true;
        const lower = ch.title.toLowerCase();
        return !MATURE_LIVE_KEYWORDS.some((kw) => lower.includes(kw));
      })
      .slice(0, searchScope === "live" ? 30 : 6);
  }, [activeUrlQuery, selectedPerson, searchScope, kidsLocked, userAge]);

  // Matching Server Member Profiles (16+ social discovery!)
  const matchingMembers = useMemo<MemberPublicProfile[]>(() => {
    if (!socialAllowed || selectedPerson) return [];
    const myNorm = me.displayName.trim().toLowerCase();
    const others = serverMembers.filter(
      (m) =>
        m.userId !== me.userId && m.displayName.trim().toLowerCase() !== myNorm
    );
    const q = activeUrlQuery.toLowerCase();

    if (searchScope === "members") {
      if (!q) return others;
      return others.filter((m) =>
        [
          m.displayName,
          m.country || "",
          m.cityRegion || "",
          m.bio || "",
          m.favoriteMovie || "",
          m.favoriteShow || "",
          ...(m.favoriteGenres || []),
        ]
          .join(" ")
          .toLowerCase()
          .includes(q)
      );
    }

    if (searchScope === "all" && q.length >= 2) {
      return others
        .filter((m) =>
          [
            m.displayName,
            m.country || "",
            m.bio || "",
            m.favoriteMovie || "",
            m.favoriteShow || "",
          ]
            .join(" ")
            .toLowerCase()
            .includes(q)
        )
        .slice(0, 8);
    }

    return [];
  }, [socialAllowed, selectedPerson, serverMembers, me.userId, me.displayName, activeUrlQuery, searchScope]);

  // Matching Community Posts & Movie Reviews
  const matchingPosts = useMemo<CommunityFeedItem[]>(() => {
    if (selectedPerson) return [];
    const q = activeUrlQuery.toLowerCase();
    if (searchScope === "community") {
      if (!q) return communityPosts.slice(0, 30);
      return communityPosts.filter((p) =>
        [p.mediaTitle, p.authorName, p.text].join(" ").toLowerCase().includes(q)
      );
    }
    if (searchScope === "all" && q.length >= 2) {
      return communityPosts
        .filter((p) =>
          [p.mediaTitle, p.authorName, p.text].join(" ").toLowerCase().includes(q)
        )
        .slice(0, 6);
    }
    return [];
  }, [selectedPerson, activeUrlQuery, searchScope, communityPosts]);

  // Auto-built Smart Collection based on user's top explored genres
  const smartTopGenres = useMemo(() => {
    return Object.entries(genreAffinity)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([g]) => g);
  }, [genreAffinity]);

  const showCatalogSection =
    searchScope === "all" || searchScope === "movie" || searchScope === "tv";

  // Main TMDB Search / Person Credits / Discover Fetcher
  useEffect(() => {
    if (!showCatalogSection) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(
      () => controller.abort(),
      FETCH_TIMEOUT_MS
    );
    let active = true;

    async function fetchJson(url: string) {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`TMDB returned HTTP ${res.status}`);
      return res.json();
    }

    async function fetchFilteredCatalog() {
      setLoading(true);
      setError(null);

      try {
        const activeLangConfig = languageFilters[selectedLangIndex];

        // 1. PERSON FILMOGRAPHY MODE
        if (selectedPerson) {
          const url = new URL(
            `person/${selectedPerson.id}/combined_credits`,
            TMDB_BASE_URL
          );
          if (TMDB_API_KEY) url.searchParams.set("api_key", TMDB_API_KEY);
          const data = await fetchJson(url.toString());
          if (!active) return;

          const mergedRaw = [
            ...(Array.isArray(data.cast) ? data.cast : []),
            ...(Array.isArray(data.crew) ? data.crew : []),
          ] as Record<string, unknown>[];

          const seen = new Set<string>();
          const credits: MediaItem[] = [];
          for (const raw of mergedRaw) {
            const mapped = mapRawItem(raw, "movie", posterWidth);
            if (!mapped || seen.has(mapped.id)) continue;
            if (mediaType !== "all" && mapped.mediaType !== mediaType) continue;
            if (minRating > 0 && Number(mapped.rating || 0) < minRating) {
              continue;
            }
            seen.add(mapped.id);
            credits.push(mapped);
          }

          credits.sort((a, b) =>
            sortBy === "release_date.desc"
              ? (b.year || "").localeCompare(a.year || "")
              : Number(b.rating || 0) - Number(a.rating || 0)
          );

          setResults(credits.slice(0, 60));
          setTotalPages(1);
          setLoading(false);
          return;
        }

        // 2. KEYWORD SEARCH MODE
        if (activeUrlQuery) {
          const endpoint =
            mediaType === "movie"
              ? "search/movie"
              : mediaType === "tv"
                ? "search/tv"
                : "search/multi";

          const urlParams = new URLSearchParams();
          if (TMDB_API_KEY) urlParams.set("api_key", TMDB_API_KEY);
          urlParams.set("query", activeUrlQuery);
          urlParams.set("include_adult", "false");
          urlParams.set("page", String(page));

          if (selectedYear && /^\d{4}$/.test(selectedYear)) {
            if (mediaType === "tv") {
              urlParams.set("first_air_date_year", selectedYear);
            } else if (mediaType === "movie") {
              urlParams.set("primary_release_year", selectedYear);
            }
          }

          const data = await fetchJson(
            `${TMDB_BASE_URL}${endpoint}?${urlParams.toString()}`
          );
          if (!active) return;

          const rawItems = (data.results || []) as Record<string, unknown>[];
          const people: PersonMatch[] = [];
          const mapped: MediaItem[] = [];

          for (const item of rawItems) {
            if (item.media_type === "person") {
              if (item.id && item.name) {
                people.push({
                  id: Number(item.id),
                  name: String(item.name),
                  profilePath: (item.profile_path as string) || null,
                  department:
                    (item.known_for_department as string) || "Talent",
                });
              }
              continue;
            }

            const itemObj = mapRawItem(
              item,
              mediaType === "tv" ? "tv" : "movie",
              posterWidth
            );
            if (!itemObj) continue;

            if (
              activeLangConfig.lang &&
              item.original_language &&
              String(item.original_language) !== activeLangConfig.lang
            ) {
              continue;
            }
            if (minRating > 0 && Number(itemObj.rating || 0) < minRating) {
              continue;
            }
            if (selectedYear) {
              const yr = Number(itemObj.year || 0);
              if (selectedYear.startsWith("decade:")) {
                const startYr = Number(selectedYear.split(":")[1]);
                const endYr = startYr === 1900 ? 1979 : startYr + 9;
                if (!yr || yr < startYr || yr > endYr) continue;
              } else if (itemObj.year !== selectedYear) {
                continue;
              }
            }
            if (selectedGenres.length > 0) {
              const targetIds = selectedGenres
                .map((g) =>
                  itemObj.mediaType === "tv"
                    ? GENRE_ID_PAIRS[g]?.tv
                    : GENRE_ID_PAIRS[g]?.movie
                )
                .filter((id): id is number => Boolean(id));
              if (
                targetIds.length > 0 &&
                !targetIds.some((id) => (itemObj.genreIds || []).includes(id))
              ) {
                continue;
              }
            }

            mapped.push(itemObj);
          }

          if (sortBy === "vote_average.desc") {
            mapped.sort((a, b) => Number(b.rating || 0) - Number(a.rating || 0));
          } else if (sortBy === "release_date.desc") {
            mapped.sort((a, b) =>
              (b.releaseDate || b.year || "").localeCompare(
                a.releaseDate || a.year || ""
              )
            );
          }

          void indexMediaItemsToDevice(mapped, {
            queueArtwork: true,
            maxArtwork: 20,
            priorityArtwork: false,
          });
          setMatchedPeople(people.slice(0, 8));
          void indexMediaItemsToDevice(mapped, {
            queueArtwork: true,
            maxArtwork: 20,
            priorityArtwork: false,
          });
          setResults(mapped);
          setTotalPages(Math.min(Number(data.total_pages) || 1, 25));
          return;
        }

        // 3. PURE DISCOVER FILTER MODE (Supports Multi-Select Genres!)
        setMatchedPeople([]);

        const buildDiscoverParams = (targetType: "movie" | "tv") => {
          const p = new URLSearchParams();
          if (TMDB_API_KEY) p.set("api_key", TMDB_API_KEY);
          p.set("include_adult", "false");
          p.set("page", String(page));

          const resolvedSort =
            sortBy === "release_date.desc"
              ? targetType === "tv"
                ? "first_air_date.desc"
                : "primary_release_date.desc"
              : sortBy;
          p.set("sort_by", resolvedSort);

          if (hiddenGemsMode) {
            p.set("vote_count.gte", "80");
            p.set("vote_count.lte", "1800");
            p.set("vote_average.gte", String(Math.max(minRating, 7.4)));
          } else if (sortBy === "vote_average.desc") {
            p.set("vote_count.gte", "150");
          }

          if (selectedGenres.length > 0) {
            const ids = Array.from(
              new Set(
                selectedGenres
                  .map((g) =>
                    targetType === "tv"
                      ? GENRE_ID_PAIRS[g]?.tv
                      : GENRE_ID_PAIRS[g]?.movie
                  )
                  .filter((id): id is number => Boolean(id))
              )
            );
            if (ids.length > 0) {
              p.set("with_genres", ids.join(","));
            }
          }

          if (selectedYear) {
            const gteKey =
              targetType === "tv"
                ? "first_air_date.gte"
                : "primary_release_date.gte";
            const lteKey =
              targetType === "tv"
                ? "first_air_date.lte"
                : "primary_release_date.lte";

            if (selectedYear.startsWith("decade:")) {
              const startYr = Number(selectedYear.split(":")[1]);
              if (startYr === 1900) {
                p.set(lteKey, "1979-12-31");
              } else {
                p.set(gteKey, `${startYr}-01-01`);
                p.set(lteKey, `${startYr + 9}-12-31`);
              }
            } else if (selectedYear === "recent-2yr") {
              const currentYr = new Date().getFullYear();
              p.set(gteKey, `${currentYr - 1}-01-01`);
              p.set(lteKey, new Date().toISOString().split("T")[0]);
            } else if (/^\d{4}$/.test(selectedYear)) {
              if (targetType === "tv") {
                p.set("first_air_date_year", selectedYear);
              } else {
                p.set("primary_release_year", selectedYear);
              }
            }
          } else if (sortBy === "release_date.desc") {
            const todayIso = new Date().toISOString().split("T")[0];
            p.set(
              targetType === "tv"
                ? "first_air_date.lte"
                : "primary_release_date.lte",
              todayIso
            );
            p.set("vote_count.gte", "20");
          }

          if (minRating > 0 && !hiddenGemsMode) {
            p.set("vote_average.gte", String(minRating));
          }
          if (activeLangConfig.lang) {
            p.set("with_original_language", activeLangConfig.lang);
          }
          if (activeLangConfig.country) {
            p.set("with_origin_country", activeLangConfig.country);
          }
          if (selectedProvider !== "all") {
            p.set("with_watch_providers", selectedProvider);
            p.set("watch_region", "CA");
            p.set("with_watch_monetization_types", "flatrate");
          }

          return p;
        };

        if (mediaType === "all") {
          const [movieData, tvData] = await Promise.all([
            fetchJson(
              `${TMDB_BASE_URL}discover/movie?${buildDiscoverParams("movie").toString()}`
            ),
            fetchJson(
              `${TMDB_BASE_URL}discover/tv?${buildDiscoverParams("tv").toString()}`
            ),
          ]);
          if (!active) return;

          const movieRaw = (movieData.results || []) as Record<
            string,
            unknown
          >[];
          const tvRaw = (tvData.results || []) as Record<string, unknown>[];
          const interleaved: MediaItem[] = [];
          const maxLen = Math.max(movieRaw.length, tvRaw.length);

          for (let i = 0; i < maxLen; i++) {
            if (movieRaw[i]) {
              const m = mapRawItem(movieRaw[i], "movie", posterWidth);
              if (m) interleaved.push(m);
            }
            if (tvRaw[i]) {
              const t = mapRawItem(tvRaw[i], "tv", posterWidth);
              if (t) interleaved.push(t);
            }
          }

          void indexMediaItemsToDevice(interleaved, {
            queueArtwork: true,
            maxArtwork: 20,
            priorityArtwork: false,
          });
          setResults(interleaved);
          setTotalPages(
            Math.min(
              Math.max(
                Number(movieData.total_pages) || 1,
                Number(tvData.total_pages) || 1
              ),
              25
            )
          );
        } else {
          const data = await fetchJson(
            `${TMDB_BASE_URL}discover/${mediaType}?${buildDiscoverParams(
              mediaType
            ).toString()}`
          );
          if (!active) return;

          const mapped = ((data.results || []) as Record<string, unknown>[])
            .map((item) => mapRawItem(item, mediaType, posterWidth))
            .filter((x): x is MediaItem => Boolean(x));

          setResults(mapped);
          setTotalPages(Math.min(Number(data.total_pages) || 1, 25));
        }
      } catch (err: any) {
        if (!active || err?.name === "AbortError") return;
        // Offline / TMDB rate-limit fallback: serve matching titles straight from local device index!
        const localFallback = await searchIndexedDeviceCatalog({
          query: activeUrlQuery || undefined,
          mediaType,
          minRating,
          year: selectedYear || undefined,
          imageWidth: posterWidth,
          limit: 40,
        });
        if (!active) return;
        if (localFallback.length > 0) {
          setResults(localFallback);
          setTotalPages(1);
          setError(null);
        } else {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load catalog results. Check your connection."
          );
        }
      } finally {
        window.clearTimeout(timeoutId);
        if (active) setLoading(false);
      }
    }

    void fetchFilteredCatalog();
    return () => {
      active = false;
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [
    showCatalogSection,
    activeUrlQuery,
    mediaType,
    selectedGenres,
    selectedYear,
    minRating,
    selectedLangIndex,
    selectedProvider,
    sortBy,
    hiddenGemsMode,
    selectedPerson,
    page,
    posterWidth,
    retryTick,
  ]);

  const filteredResults = useMemo(() => {
    return results.filter((item) => {
      const mType: "movie" | "tv" =
        item.mediaType === "tv" || String(item.id).startsWith("tv-")
          ? "tv"
          : "movie";
      if (
        isTitleDisliked(item.id) ||
        isTitleBroken(item.id) ||
        isTitleGloballyQuarantined(remoteManifest, mType, String(item.id))
      ) {
        return false;
      }
      return isAllowedForAge(item.certification, item.genre, userAge);
    });
  }, [results, userAge, kidsLocked, remoteManifest]);

  const handleScopeSelect = useCallback((nextScope: SearchScope) => {
    setSearchScope(nextScope);
    if (nextScope === "movie") setMediaType("movie");
    else if (nextScope === "tv") setMediaType("tv");
    else if (nextScope === "all") setMediaType("all");
  }, []);

  const handleSearchSubmitQuery = useCallback(
    (raw: string) => {
      const clean = sanitizeQuery(raw);
      setSelectedPerson(null);
      if (clean) {
        setActivePreset(null);
        setActiveMood(null);
      }
      if (clean.length >= 2) {
        setRecentSearches(saveRecentSearch(clean));
      }
      navigate({ to: "/search", search: { q: clean } });
    },
    [navigate]
  );

  const handleClearSearchQuery = useCallback(() => {
    setSelectedPerson(null);
    navigate({ to: "/search", search: { q: "" } });
  }, [navigate]);

  const handleSelectPrediction = useCallback(
    (match: PredictiveMatch) => {
      if (match.mediaType === "member" && match.memberProfile) {
        setViewingProfile(match.memberProfile);
        return;
      }
      if (match.mediaType === "person") {
        setSearchScope("all");
        setSelectedPerson({
          id: Number(match.id),
          name: match.title,
          profilePath: null,
          department: "Talent",
        });
        return;
      }
      navigate({
        to: "/details",
        search: { id: match.id, type: match.mediaType },
      });
    },
    [navigate]
  );

  const applyDiscoveryPreset = useCallback(
    (preset: PresetId) => {
      setSelectedPerson(null);
      setSearchScope("all");
      setActivePreset(preset);
      setActiveMood(null);
      navigate({ to: "/search", search: { q: "" } });
      setSelectedLangIndex(0);
      setSelectedProvider("all");
      setMediaType("all");
      setHiddenGemsMode(false);

      if (preset === "trending") {
        setSelectedGenres([]);
        setSelectedYear("");
        setMinRating(0);
        setSortBy("popularity.desc");
      } else if (preset === "masterpieces") {
        setSelectedGenres([]);
        setSelectedYear("");
        setMinRating(8);
        setSortBy("vote_average.desc");
      } else if (preset === "new") {
        setSelectedGenres([]);
        setSelectedYear("recent-2yr");
        setMinRating(6);
        setSortBy("popularity.desc");
      } else if (preset === "90s") {
        setSelectedGenres([]);
        setSelectedYear("decade:1990");
        setMinRating(7);
        setSortBy("vote_average.desc");
      } else if (preset === "family") {
        setSelectedGenres(["Family"]);
        setSelectedYear("");
        setMinRating(6.5);
        setSortBy("popularity.desc");
      } else if (preset === "hiddenGems") {
        setSelectedGenres([]);
        setSelectedYear("");
        setMinRating(7.5);
        setSortBy("vote_average.desc");
        setHiddenGemsMode(true);
      }
    },
    [navigate]
  );

  const applyMoodVibe = useCallback(
    (mood: MoodConfig) => {
      setSelectedPerson(null);
      setSearchScope("all");
      setActivePreset(null);
      setActiveMood(mood.id);
      setHiddenGemsMode(false);
      navigate({ to: "/search", search: { q: "" } });
      setSelectedGenres(mood.genres);
      setMinRating(mood.minRating);
      setSortBy(mood.sortBy);
      mood.genres.forEach((g) => setGenreAffinity(recordGenreAffinity(g)));
    },
    [navigate]
  );

  const toggleGenre = useCallback((genre: string) => {
    setHiddenGemsMode(false);
    setActivePreset(null);
    setActiveMood(null);
    if (genre === "All") {
      setSelectedGenres([]);
      return;
    }
    setGenreAffinity(recordGenreAffinity(genre));
    setSelectedGenres((prev) =>
      prev.includes(genre)
        ? prev.filter((g) => g !== genre)
        : [...prev, genre].slice(-3)
    );
  }, []);

  const activeFilterCount =
    (mediaType !== "all" ? 1 : 0) +
    selectedGenres.length +
    (selectedYear !== "" ? 1 : 0) +
    (minRating > 0 ? 1 : 0) +
    (selectedLangIndex !== 0 ? 1 : 0) +
    (selectedProvider !== "all" ? 1 : 0) +
    (sortBy !== "popularity.desc" ? 1 : 0);

  const hasActiveFilters =
    Boolean(activeUrlQuery) ||
    searchScope !== "all" ||
    activeFilterCount > 0 ||
    hiddenGemsMode ||
    Boolean(selectedPerson);

  const resetAllFilters = () => {
    setSearchScope("all");
    setMediaType("all");
    setSelectedGenres([]);
    setSelectedYear("");
    setMinRating(0);
    setSelectedLangIndex(0);
    setSelectedProvider("all");
    setSortBy("popularity.desc");
    setHiddenGemsMode(false);
    setActivePreset("trending");
    setActiveMood(null);
    setSelectedPerson(null);
    setPage(1);
    navigate({ to: "/search", search: { q: "" } });
  };

  const gridColsClass = useMemo(() => {
    if (cardSize === "small") {
      return "grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3 sm:gap-4 justify-items-center";
    }
    if (cardSize === "medium") {
      return "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 sm:gap-5 justify-items-center";
    }
    return "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5 justify-items-center";
  }, [cardSize]);

  const yearOptions = useMemo<DropdownOption[]>(() => {
    const opts: DropdownOption[] = [
      { value: "", label: "✨ Any Year" },
      { value: "recent-2yr", label: "🆕 New (2025–2026)" },
      { value: "decade:2020", label: "📅 2020s" },
      { value: "decade:2010", label: "📅 2010s" },
      { value: "decade:2000", label: "📅 2000s" },
      { value: "decade:1990", label: "📼 1990s" },
      { value: "decade:1980", label: "📼 1980s" },
      { value: "decade:1900", label: "🎞️ Classic (Pre-1980)" },
    ];
    const currentYear = new Date().getFullYear();
    for (let y = currentYear; y >= 1950; y--) {
      opts.push({ value: String(y), label: String(y) });
    }
    return opts;
  }, []);

  const languageDropdownOptions = useMemo<DropdownOption[]>(
    () => languageFilters.map((lf, idx) => ({ value: String(idx), label: lf.label })),
    []
  );

  const providerDropdownOptions = useMemo<DropdownOption[]>(
    () => providerFilters.map((pf) => ({ value: pf.id, label: pf.label })),
    []
  );

  const sortDropdownOptions = useMemo<DropdownOption[]>(
    () => sortOptions.map((o) => ({ value: o.id, label: o.label })),
    []
  );

  const openProfileForAuthor = (authorId: string, authorName: string, mascot?: string) => {
    if (!socialAllowed) return;
    const found =
      (authorId && profilesById[authorId]) ||
      serverMembers.find(
        (m) => m.displayName.toLowerCase() === authorName.trim().toLowerCase()
      );
    if (found) {
      setViewingProfile(found);
      return;
    }
    setViewingProfile({
      userId: authorId || `member_${authorName.toLowerCase().replace(/[^a-z0-9]/g, "")}`,
      displayName: authorName,
      username: authorName,
      mascot: mascot || "🐰",
      joinedAt: Date.now(),
      lastActiveAt: Date.now(),
    });
  };

  const viewedProfileFriends = viewingProfile
    ? (chatDoc.users[viewingProfile.userId]?.buddies || [])
        .map((fid) => profilesById[fid])
        .filter((p): p is MemberPublicProfile => Boolean(p))
    : [];

  return (
    <main
      data-tour="search-page"
      className="min-h-screen bg-gradient-to-br from-[#0c0a09]/85 via-black/75 to-[#0c0a09]/90 text-zinc-100 px-2.5 sm:px-6 py-4 sm:py-5 pb-28 flex flex-col items-center relative rounded-3xl overflow-x-clip"
    >
      <style>{SEARCH_PAGE_STYLES}</style>
      <AppWallpaper />

      <div className="mx-auto max-w-7xl w-full space-y-5 sm:space-y-6 relative z-10 min-w-0">
        {/* TOP UTILITY ROW: Back to Home + Quick Social Profile Shortcut + Reset */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 w-full">
          <Link to="/" data-tour="back-to-home" className="inline-block">
            <ArmoredButton
              variant="home"
              ariaLabel="Back to Home"
              title="Back to Home"
              className="px-5 py-2.5 text-xs sm:text-sm uppercase tracking-wider"
            >
              <span>← Back to Home</span>
            </ArmoredButton>
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            {kidsLocked && (
              <span className="rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                🧒 Kids Safe Mode
              </span>
            )}
            {socialAllowed && (
              <ArmoredButton
                variant={searchScope === "members" ? "active" : "idle"}
                onClick={() => handleScopeSelect("members")}
                className="px-3.5 py-2 text-[11px]"
              >
                <span>👥 Members ({Math.max(0, serverMembers.length - 1)})</span>
              </ArmoredButton>
            )}
            {hasActiveFilters && (
              <ArmoredButton
                variant="danger"
                onClick={resetAllFilters}
                className="px-4 py-2 text-xs uppercase tracking-wider"
              >
                <span>✕ Reset All</span>
              </ArmoredButton>
            )}
          </div>
        </div>

        {toastNotice && (
          <div className="rabtv-srch-drop-anim rounded-2xl border border-cyan-400/45 bg-black/90 px-4 py-2 text-center text-xs font-extrabold text-cyan-200 shadow-lg">
            {toastNotice}
          </div>
        )}

        {/* MAIN SEARCH, SOCIAL & DISCOVERY CONTROL DECK */}
        <div
          className={`rabtv-srch-deck rounded-3xl ${
            isEngaged && !glowOff ? "rabtv-srch-deck--engaged" : ""
          }`}
        >
          <div className="rabtv-srch-deck-9slice" aria-hidden="true" />
          <div
            className="rabtv-srch-deck-bg"
            aria-hidden="true"
            style={{ backgroundImage: `url(${IMG_DECK_PANEL_BG})` }}
          />
          <div className="rabtv-srch-deck-scrim" aria-hidden="true" />

          <div className="relative z-10 space-y-3.5">
            {/* Search Input Bar + Unified Predictive Suggestions (Movies, TV, Cast & Member Profiles!) */}
            <SearchInputDeck
              syncedQuery={activeUrlQuery}
              largeButtons={largeButtons}
              serverMembers={serverMembers}
              socialAllowed={socialAllowed}
              onSubmitQuery={handleSearchSubmitQuery}
              onClearQuery={handleClearSearchQuery}
              onSelectPrediction={handleSelectPrediction}
              onFocusChange={setIsEngaged}
              onNotice={showNotice}
            />

            {/* ARMORED PILL-TRACK 1: UNIFIED SEARCH SCOPE BAR (Catalog + Live TV + Members + Posts/Reviews!) */}
            <ArmoredPillTrackRail
              scrollRef={scopeScrollRef}
              reducedMotion={reducedMotion}
              label="Explore"
            >
              {(
                [
                  { id: "all" as SearchScope, label: "🌐 Everything" },
                  { id: "movie" as SearchScope, label: "🎬 Movies" },
                  { id: "tv" as SearchScope, label: "📺 TV Shows" },
                  { id: "live" as SearchScope, label: "📡 Live TV" },
                  ...(socialAllowed
                    ? [
                        {
                          id: "members" as SearchScope,
                          label: `👥 Member Profiles (${Math.max(0, serverMembers.length - 1)})`,
                        },
                      ]
                    : []),
                  {
                    id: "community" as SearchScope,
                    label: `💬 Posts & Reviews (${communityPosts.length})`,
                  },
                ]
              ).map((sc) => (
                <ArmoredButton
                  key={sc.id}
                  variant={searchScope === sc.id ? "active" : "idle"}
                  ariaPressed={searchScope === sc.id}
                  onClick={() => handleScopeSelect(sc.id)}
                  className="shrink-0 px-3.5 py-2 text-[11px] whitespace-nowrap"
                >
                  {sc.label}
                </ArmoredButton>
              ))}
            </ArmoredPillTrackRail>

            {showCatalogSection && (
              <>
                {/* ARMORED PILL-TRACK 2: 6 CURATED DISCOVERY PRESETS */}
                <ArmoredPillTrackRail
                  scrollRef={presetScrollRef}
                  reducedMotion={reducedMotion}
                  label="Picks"
                >
                  {(
                    [
                      { id: "trending", label: "🔥 Trending Hits" },
                      {
                        id: "masterpieces",
                        label: `⭐ ${
                          activePreset === "masterpieces" && minRating > 0
                            ? minRating
                            : 8
                        }+ Masterpieces`,
                      },
                      { id: "new", label: "🆕 2025–2026 New" },
                      { id: "90s", label: "📼 90s Classics" },
                      { id: "family", label: "👨‍👩‍👧 Family Night" },
                      { id: "hiddenGems", label: "💎 Hidden Gems" },
                    ] as const
                  ).map((preset) => (
                    <ArmoredButton
                      key={preset.id}
                      variant={activePreset === preset.id ? "active" : "idle"}
                      ariaPressed={activePreset === preset.id}
                      onClick={() => applyDiscoveryPreset(preset.id)}
                      className="shrink-0 px-3.5 py-2 text-[11px] whitespace-nowrap"
                    >
                      {preset.label}
                    </ArmoredButton>
                  ))}
                </ArmoredPillTrackRail>

                {/* ARMORED PILL-TRACK 3: MOOD / VIBE SELECTOR */}
                <ArmoredPillTrackRail
                  scrollRef={moodScrollRef}
                  reducedMotion={reducedMotion}
                  label="Vibe"
                  scrollStep={190}
                >
                  {MOOD_VIBES.map((mood) => (
                    <ArmoredButton
                      key={mood.id}
                      variant={activeMood === mood.id ? "active" : "idle"}
                      ariaPressed={activeMood === mood.id}
                      onClick={() => applyMoodVibe(mood)}
                      className="shrink-0 px-3 py-1.5 text-[11px] whitespace-nowrap"
                    >
                      {mood.label}
                    </ArmoredButton>
                  ))}
                  {smartTopGenres.length > 0 && (
                    <ArmoredButton
                      variant="active"
                      onClick={() => {
                        setSelectedGenres(smartTopGenres);
                        setActivePreset(null);
                        setActiveMood(null);
                      }}
                      className="shrink-0 px-3 py-1.5 text-[11px] whitespace-nowrap"
                      title="Auto-built from your search history"
                    >
                      ✨ For You: {smartTopGenres.join(" + ")}
                    </ArmoredButton>
                  )}
                </ArmoredPillTrackRail>
              </>
            )}

            {/* Recent Search History Chips */}
            {recentSearches.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5 px-1">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-400 mr-1">
                  🕒 Recent:
                </span>
                {recentSearches.map((term) => (
                  <div key={term} className="inline-flex items-center gap-1">
                    <ArmoredButton
                      variant="idle"
                      onClick={() => handleSearchSubmitQuery(term)}
                      className="px-3 py-1 text-[11px]"
                    >
                      {term}
                    </ArmoredButton>
                    <ArmoredButton
                      variant="danger"
                      onClick={() =>
                        setRecentSearches(removeRecentSearch(term))
                      }
                      ariaLabel={`Remove ${term}`}
                      className="h-6 w-6 text-[10px]"
                    >
                      ✕
                    </ArmoredButton>
                  </div>
                ))}
                <ArmoredButton
                  variant="danger"
                  onClick={() => setRecentSearches(clearAllRecentSearches())}
                  className="px-2.5 py-1 text-[10px] ml-1"
                >
                  Clear
                </ArmoredButton>
              </div>
            )}

            {/* Active Person Filmography Banner */}
            {selectedPerson && (
              <div className="rabtv-srch-drop-anim flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-cyan-400/40 bg-black/75 px-3.5 py-2">
                <span className="text-xs font-extrabold truncate">
                  🎭 Viewing full filmography for{" "}
                  <strong className="text-cyan-300">{selectedPerson.name}</strong>
                </span>
                <ArmoredButton
                  variant="danger"
                  onClick={() => setSelectedPerson(null)}
                  className="px-3 py-1 text-[10px]"
                >
                  ✕ Back to Search
                </ArmoredButton>
              </div>
            )}

            {/* COLLAPSIBLE PRECISION FILTER MATRIX + MULTI-SELECT GENRE PILL-TRACK */}
            {showCatalogSection && (
              <div className="space-y-3 pt-2 border-t border-white/10">
                <div className="flex items-center justify-between gap-2 px-1">
                  <button
                    type="button"
                    onClick={() => setShowPrecisionFilters((v) => !v)}
                    className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-zinc-200 hover:text-cyan-300 cursor-pointer transition"
                  >
                    <span>🎛️ Precision Filters</span>
                    {activeFilterCount > 0 && (
                      <span className="rounded-full bg-cyan-500/25 border border-cyan-400/55 px-2 py-0.5 text-[9.5px] font-black text-cyan-200">
                        {activeFilterCount} Active
                      </span>
                    )}
                    <span
                      className={`text-[10px] text-cyan-300 transition-transform duration-200 ${
                        showPrecisionFilters ? "rotate-180" : ""
                      }`}
                    >
                      ▼
                    </span>
                  </button>

                  {!loading && filteredResults.length > 0 && (
                    <span className="rounded-full bg-black/80 border border-cyan-400/35 px-2.5 py-0.5 text-[10px] font-extrabold text-cyan-200 whitespace-nowrap shrink-0">
                      {filteredResults.length} matches
                      {totalPages > 1 && !selectedPerson
                        ? ` • Pg ${page}/${totalPages}`
                        : ""}
                    </span>
                  )}
                </div>

                {showPrecisionFilters && (
                  <div className="rabtv-srch-drop-anim space-y-3">
                    <div
                      data-tour="search-filters"
                      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5"
                    >
                      {/* 1. Media Type Segmented Tabs (Inside Armored Pill-Track!) */}
                      <div
                        data-tour="search-tabs"
                        className="rabtv-srch-pill-track grid grid-cols-3 gap-1.5 items-center"
                      >
                        <div className="rabtv-srch-pill-track-bg" aria-hidden="true" />
                        <div className="rabtv-srch-pill-track-scrim" aria-hidden="true" />
                        {(["all", "movie", "tv"] as const).map((t) => (
                          <ArmoredButton
                            key={t}
                            variant={mediaType === t ? "active" : "idle"}
                            ariaPressed={mediaType === t}
                            onClick={() => {
                              setMediaType(t);
                              setSearchScope(t);
                            }}
                            className="relative z-10 py-2 text-[11px] uppercase tracking-wider"
                          >
                            {t === "all" ? "All" : t === "movie" ? "Movies" : "TV"}
                          </ArmoredButton>
                        ))}
                      </div>

                      {/* 2. Sort By Dropdown */}
                      <ArmoredDropdown
                        label="Sort By"
                        value={sortBy}
                        options={sortDropdownOptions}
                        onChange={(v) => {
                          setSortBy(v as SortOption);
                          setActivePreset(null);
                        }}
                        isOpen={openDropdown === "sort"}
                        onToggle={() =>
                          setOpenDropdown((d) => (d === "sort" ? null : "sort"))
                        }
                        onClose={() => setOpenDropdown(null)}
                      />

                      {/* 3. Streaming Service Dropdown */}
                      <ArmoredDropdown
                        label="Service"
                        value={selectedProvider}
                        options={providerDropdownOptions}
                        disabled={Boolean(activeUrlQuery) || Boolean(selectedPerson)}
                        onChange={(v) => setSelectedProvider(v as ProviderOption)}
                        isOpen={openDropdown === "provider"}
                        onToggle={() =>
                          setOpenDropdown((d) => (d === "provider" ? null : "provider"))
                        }
                        onClose={() => setOpenDropdown(null)}
                      />

                      {/* 4. Language / Region Dropdown */}
                      <ArmoredDropdown
                        label="Language"
                        value={String(selectedLangIndex)}
                        options={languageDropdownOptions}
                        onChange={(v) => setSelectedLangIndex(Number(v))}
                        isOpen={openDropdown === "lang"}
                        onToggle={() =>
                          setOpenDropdown((d) => (d === "lang" ? null : "lang"))
                        }
                        onClose={() => setOpenDropdown(null)}
                      />

                      {/* 5. Year / Era Dropdown */}
                      <ArmoredDropdown
                        label="Year / Era"
                        value={selectedYear}
                        options={yearOptions}
                        onChange={(v) => {
                          setSelectedYear(v);
                          setActivePreset(null);
                        }}
                        isOpen={openDropdown === "year"}
                        onToggle={() =>
                          setOpenDropdown((d) => (d === "year" ? null : "year"))
                        }
                        onClose={() => setOpenDropdown(null)}
                      />

                      {/* 6. Minimum Rating Dropdown */}
                      <ArmoredDropdown
                        label="Min Rating"
                        value={String(minRating)}
                        options={ratingOptions}
                        onChange={(v) => {
                          const num = Number(v);
                          setMinRating(num);
                          if (num < 7) setActivePreset(null);
                        }}
                        isOpen={openDropdown === "rating"}
                        onToggle={() =>
                          setOpenDropdown((d) => (d === "rating" ? null : "rating"))
                        }
                        onClose={() => setOpenDropdown(null)}
                      />
                    </div>

                    {/* ARMORED PILL-TRACK 4: MULTI-SELECT GENRE FILTER RAIL */}
                    <ArmoredPillTrackRail
                      scrollRef={genreScrollRef}
                      reducedMotion={reducedMotion}
                      label="Genres"
                      scrollStep={230}
                    >
                      <ArmoredButton
                        variant={selectedGenres.length === 0 ? "active" : "idle"}
                        ariaPressed={selectedGenres.length === 0}
                        onClick={() => toggleGenre("All")}
                        className="shrink-0 px-3.5 py-1.5 text-xs whitespace-nowrap"
                      >
                        ✨ All Genres
                      </ArmoredButton>
                      {Object.keys(GENRE_ID_PAIRS).map((g) => {
                        const active = selectedGenres.includes(g);
                        return (
                          <ArmoredButton
                            key={g}
                            variant={active ? "active" : "idle"}
                            ariaPressed={active}
                            onClick={() => toggleGenre(g)}
                            className="shrink-0 px-3.5 py-1.5 text-xs whitespace-nowrap"
                          >
                            {g}
                          </ArmoredButton>
                        );
                      })}
                    </ArmoredPillTrackRail>
                  </div>
                )}
              </div>
            )}

            {/* QUICK-CLEAR ACTIVE FILTER CHIPS */}
            {hasActiveFilters && (
              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/10">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-400 mr-1">
                  Active:
                </span>
                {searchScope !== "all" && (
                  <ArmoredButton
                    variant="danger"
                    onClick={() => handleScopeSelect("all")}
                    className="px-2.5 py-1 text-[10px]"
                  >
                    Scope: {searchScope.toUpperCase()} ✕
                  </ArmoredButton>
                )}
                {selectedGenres.map((g) => (
                  <ArmoredButton
                    key={g}
                    variant="danger"
                    onClick={() => toggleGenre(g)}
                    className="px-2.5 py-1 text-[10px]"
                  >
                    {g} ✕
                  </ArmoredButton>
                ))}
                {selectedYear !== "" && (
                  <ArmoredButton
                    variant="danger"
                    onClick={() => setSelectedYear("")}
                    className="px-2.5 py-1 text-[10px]"
                  >
                    {selectedYear.replace("decade:", "")} ✕
                  </ArmoredButton>
                )}
                {minRating > 0 && (
                  <ArmoredButton
                    variant="danger"
                    onClick={() => setMinRating(0)}
                    className="px-2.5 py-1 text-[10px]"
                  >
                    ★ {minRating}+ ✕
                  </ArmoredButton>
                )}
                {selectedLangIndex !== 0 && (
                  <ArmoredButton
                    variant="danger"
                    onClick={() => setSelectedLangIndex(0)}
                    className="px-2.5 py-1 text-[10px]"
                  >
                    {languageFilters[selectedLangIndex]?.label} ✕
                  </ArmoredButton>
                )}
                {selectedProvider !== "all" && (
                  <ArmoredButton
                    variant="danger"
                    onClick={() => setSelectedProvider("all")}
                    className="px-2.5 py-1 text-[10px]"
                  >
                    {
                      providerFilters.find((p) => p.id === selectedProvider)
                        ?.label
                    }{" "}
                    ✕
                  </ArmoredButton>
                )}
              </div>
            )}
          </div>
        </div>

        {/* ===================================================================== */}
        {/* MATCHING SERVER MEMBER PROFILES SHELF (SOCIAL MEDIA INTEGRATION!)     */}
        {/* ===================================================================== */}
        {socialAllowed &&
          (searchScope === "members" || matchingMembers.length > 0) && (
            <section className="space-y-3 rabtv-srch-card-anim">
              <div className="rabtv-srch-banner">
                <div
                  className="rabtv-srch-banner-bg"
                  aria-hidden="true"
                  style={{ backgroundImage: `url(${IMG_CATALOG_BANNER_BG})` }}
                />
                <div className="rabtv-srch-banner-scrim" aria-hidden="true" />
                <h3 className="relative z-10 text-sm sm:text-xl font-black tracking-tight text-white truncate drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                  👥 {searchScope === "members" ? "Server Members" : "Matching Members"} ({matchingMembers.length})
                </h3>
                <ArmoredButton
                  variant="idle"
                  onClick={() => triggerOpenUserChat({ initialTab: "network" })}
                  className="relative z-10 px-3 py-1.5 text-[10.5px] shrink-0"
                >
                  Messenger →
                </ArmoredButton>
              </div>

              {matchingMembers.length === 0 ? (
                <div className="rounded-3xl border border-white/12 bg-black/75 p-8 text-center space-y-2">
                  <p className="text-2xl">👥</p>
                  <p className="text-sm font-black text-white">
                    No matching member profiles found
                  </p>
                  <p className="text-xs text-zinc-400">
                    Try searching a username, country, or favorite movie — or clear the search box to browse everyone on the server.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {matchingMembers.map((member, idx) => {
                    const isFriend = myBuddiesSet.has(member.userId);
                    const ded = computeDedicationStats(
                      member.moviesWatchedCount,
                      member.showsWatchedCount,
                      member.recentWatches
                    );
                    const isOnline =
                      Date.now() - (member.lastActiveAt || 0) < 15 * 60 * 1000;

                    return (
                      <div
                        key={member.userId}
                        style={{ animationDelay: `${Math.min(idx, 8) * 35}ms` }}
                        className="rabtv-srch-card-anim rabtv-srch-pop-card rounded-2xl border border-white/15 bg-zinc-950/90 p-3.5 flex items-center justify-between gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => setViewingProfile(member)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="relative shrink-0">
                            <MascotAvatar
                              mascot={member.mascot}
                              size="sm"
                              rounded="full"
                            />
                            {isOnline && (
                              <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-emerald-400 ring-2 ring-zinc-950" />
                            )}
                          </div>
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-xs sm:text-sm font-black text-white truncate flex items-center gap-1">
                              <span className="truncate">{member.displayName}</span>
                              <MemberMilestoneBadges
                                joinedAt={member.joinedAt}
                                compact
                              />
                              {isFriend && <span title="Friend">⭐</span>}
                            </p>
                            <p className="text-[10.5px] text-zinc-400 truncate">
                              {member.country &&
                              member.country !== "Prefer not to say"
                                ? `${member.country} • `
                                : ""}
                              {ded.tierEmoji} {ded.tierTitle}
                            </p>
                            {member.bio && (
                              <p className="text-[10px] text-zinc-500 truncate">
                                {member.bio}
                              </p>
                            )}
                          </div>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <ArmoredButton
                            variant="idle"
                            onClick={() => setViewingProfile(member)}
                            className="px-2.5 py-1.5 text-[10.5px]"
                          >
                            🪪 Profile
                          </ArmoredButton>
                          <ArmoredButton
                            variant="primary"
                            onClick={() =>
                              triggerOpenUserChat({
                                initialTab: "chats",
                                targetUserId: member.userId,
                                targetUserName: member.displayName,
                                targetMascot: member.mascot,
                              })
                            }
                            ariaLabel={`Message ${member.displayName}`}
                            className="px-2.5 py-1.5 text-[11px]"
                          >
                            💬
                          </ArmoredButton>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

        {/* ===================================================================== */}
        {/* COMMUNITY MOVIE POSTS & REVIEWS FEED (FUTURE-READY SOCIAL SEARCH!)    */}
        {/* ===================================================================== */}
        {(searchScope === "community" || matchingPosts.length > 0) && (
          <section className="space-y-3 rabtv-srch-card-anim">
            <div className="rabtv-srch-banner">
              <div
                className="rabtv-srch-banner-bg"
                aria-hidden="true"
                style={{ backgroundImage: `url(${IMG_CATALOG_BANNER_BG})` }}
              />
              <div className="rabtv-srch-banner-scrim" aria-hidden="true" />
              <h3 className="relative z-10 text-sm sm:text-xl font-black tracking-tight text-white truncate drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                💬 Community Posts &amp; Reviews ({matchingPosts.length})
              </h3>
            </div>

            {matchingPosts.length === 0 ? (
              <div className="rounded-3xl border border-white/12 bg-black/75 p-8 text-center space-y-2">
                <p className="text-2xl">📝</p>
                <p className="text-sm font-black text-white">
                  No community posts or reviews match yet
                </p>
                <p className="text-xs text-zinc-400 max-w-md mx-auto">
                  As members post movie reviews and thoughts across RABBiT TV, every public post will be searchable right here!
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {matchingPosts.map((post, idx) => (
                  <div
                    key={post.id}
                    style={{ animationDelay: `${Math.min(idx, 8) * 35}ms` }}
                    className="rabtv-srch-card-anim rabtv-srch-pop-card rounded-2xl border border-white/14 bg-zinc-950/90 p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          openProfileForAuthor(
                            post.authorId,
                            post.authorName,
                            post.authorMascot
                          )
                        }
                        className="flex items-center gap-2 min-w-0 text-left cursor-pointer group"
                      >
                        <MascotAvatar
                          mascot={post.authorMascot || "🐰"}
                          size="xs"
                          rounded="full"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-black text-white group-hover:text-cyan-300 truncate transition">
                            {post.authorName}
                          </p>
                          <p className="text-[10px] text-zinc-400">
                            {formatShortDate(post.createdAt)} •{" "}
                            {post.kind === "post" ? "Community Post" : "Movie Review"}
                          </p>
                        </div>
                      </button>

                      {post.rating && (
                        <span className="rounded-full bg-amber-500/20 border border-amber-400/55 px-2 py-0.5 text-[10px] font-black text-amber-300 shrink-0">
                          ★ {post.rating}/5
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-zinc-200 leading-relaxed break-words">
                      &ldquo;{post.text}&rdquo;
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => {
                          if (post.mediaId && post.mediaType) {
                            navigate({
                              to: "/details",
                              search: { id: post.mediaId, type: post.mediaType },
                            });
                          } else {
                            handleSearchSubmitQuery(post.mediaTitle);
                          }
                        }}
                        className="text-[11px] font-black text-amber-300 hover:underline truncate cursor-pointer"
                      >
                        {post.mediaType === "tv" ? "📺" : "🎬"} {post.mediaTitle} ↗
                      </button>

                      {socialAllowed && post.authorId && (
                        <ArmoredButton
                          variant="idle"
                          onClick={() =>
                            triggerOpenUserChat({
                              initialTab: "chats",
                              targetUserId: post.authorId,
                              targetUserName: post.authorName,
                              targetMascot: post.authorMascot || "🐰",
                              mediaContext: {
                                title: post.mediaTitle,
                                commentSnippet: post.text.slice(0, 120),
                              },
                            })
                          }
                          className="px-2.5 py-1 text-[10px]"
                        >
                          💬 Discuss
                        </ArmoredButton>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* MATCHING LIVE TV CHANNELS SHELF */}
        {matchingLiveChannels.length > 0 && (
          <section className="space-y-3 rabtv-srch-card-anim">
            <div className="rabtv-srch-banner">
              <div
                className="rabtv-srch-banner-bg"
                aria-hidden="true"
                style={{ backgroundImage: `url(${IMG_CATALOG_BANNER_BG})` }}
              />
              <div className="rabtv-srch-banner-scrim" aria-hidden="true" />
              <h3 className="relative z-10 text-sm sm:text-xl font-black tracking-tight text-white truncate drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                📡 Matching Live TV ({matchingLiveChannels.length})
              </h3>
              <Link to="/live-tv" className="relative z-10 shrink-0">
                <ArmoredButton
                  variant="idle"
                  className="px-3 py-1.5 text-[11px]"
                >
                  Guide →
                </ArmoredButton>
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {matchingLiveChannels.map((ch, idx) => (
                <Link
                  key={ch.channelId}
                  to="/live-player"
                  search={{
                    url: ch.streamUrl || ch.url,
                    title: ch.title,
                    logo: ch.logo || "",
                    channelId: ch.channelId,
                  }}
                  onClick={() =>
                    recordWatchHistory({
                      id: ch.channelId,
                      title: ch.title,
                      posterPath: ch.logo || "",
                      type: "livetv",
                    })
                  }
                  style={{ animationDelay: `${Math.min(idx, 10) * 30}ms` }}
                  className="rabtv-srch-card-anim rabtv-srch-pop-card group rounded-2xl border border-white/15 bg-black/82 p-3 text-center flex flex-col items-center justify-between gap-2"
                >
                  <div className="w-full h-16 rounded-xl bg-black/75 border border-white/10 p-2 flex items-center justify-center">
                    {ch.logo ? (
                      <img
                        src={ch.logo}
                        alt={ch.title}
                        loading="lazy"
                        decoding="async"
                        className="max-h-full max-w-full object-contain group-hover:scale-110 transition-transform"
                      />
                    ) : (
                      <span className="text-xs font-black text-cyan-300">
                        ● LIVE
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-black text-white line-clamp-1">
                    {ch.title}
                  </span>
                  <span className="rabtv-srch-img-btn w-full rounded-lg py-1.5 text-[10px] font-extrabold uppercase text-white">
                    <span
                      className="rabtv-srch-img-btn-art rabtv-srch-img-btn-art--primary"
                      aria-hidden="true"
                      style={{ backgroundImage: `url(${IMG_BTN_SUBMIT})` }}
                    />
                    <span className="rabtv-srch-img-btn-scrim" aria-hidden="true" />
                    <span className="rabtv-srch-img-btn-label">▶ Watch Live</span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* MATCHING ACTORS / CREATORS STRIP */}
        {showCatalogSection && matchedPeople.length > 0 && !selectedPerson && (
          <section className="space-y-3 rabtv-srch-card-anim">
            <div className="rabtv-srch-banner">
              <div
                className="rabtv-srch-banner-bg"
                aria-hidden="true"
                style={{ backgroundImage: `url(${IMG_CATALOG_BANNER_BG})` }}
              />
              <div className="rabtv-srch-banner-scrim" aria-hidden="true" />
              <h3 className="relative z-10 text-sm sm:text-xl font-black tracking-tight text-white truncate drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                🎭 Matching Cast &amp; Crew
              </h3>
            </div>

            <div className="flex gap-4 overflow-x-auto pb-2 px-1 scrollbar-none">
              {matchedPeople.map((person) => (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => setSelectedPerson(person)}
                  className="group flex flex-col items-center text-center shrink-0 w-24 cursor-pointer focus:outline-none transition hover:-translate-y-1"
                >
                  <div className="p-[2.5px] rounded-full bg-gradient-to-tr from-red-500 via-rose-500 to-cyan-400 shadow-lg group-hover:scale-110 transition-transform mb-1.5">
                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden border-2 border-black bg-zinc-950 flex items-center justify-center">
                      {person.profilePath ? (
                        <img
                          src={`https://image.tmdb.org/t/p/w200${person.profilePath}`}
                          alt={person.name}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-2xl">🎭</span>
                      )}
                    </div>
                  </div>
                  <span className="text-xs font-bold text-white truncate w-full">
                    {person.name}
                  </span>
                  <span className="text-[10px] truncate w-full text-zinc-400">
                    {person.department}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* MOVIES & TV CATALOG RESULTS SECTION */}
        {showCatalogSection && (
          <>
            <div className="rabtv-srch-banner">
              <div
                className="rabtv-srch-banner-bg"
                aria-hidden="true"
                style={{ backgroundImage: `url(${IMG_CATALOG_BANNER_BG})` }}
              />
              <div className="rabtv-srch-banner-scrim" aria-hidden="true" />
              <h2 className="relative z-10 text-sm sm:text-2xl font-black tracking-tight text-white truncate drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                {selectedPerson
                  ? `🎭 ${selectedPerson.name} — Credits`
                  : activeUrlQuery
                    ? `🔍 Results: "${activeUrlQuery}"`
                    : hiddenGemsMode
                      ? "💎 Hidden Gems"
                      : activeMood
                        ? `${
                            MOOD_VIBES.find((m) => m.id === activeMood)?.label ||
                            "Filtered"
                          } Catalog`
                        : "Filtered Catalog"}
              </h2>
            </div>

            {loading ? (
              <div className={`${gridColsClass} w-full pt-1`}>
                {Array.from({ length: 10 }).map((_, idx) => (
                  <div
                    key={`skel-${idx}`}
                    className="rabtv-srch-skeleton w-full aspect-[2/3] rounded-2xl border border-white/10"
                  />
                ))}
              </div>
            ) : error ? (
              <div className="rounded-3xl border border-red-500/35 bg-black/80 p-8 text-center space-y-3">
                <p className="text-sm font-bold text-red-300">⚠️ {error}</p>
                <ArmoredButton
                  variant="danger"
                  onClick={() => setRetryTick((t) => t + 1)}
                  className="px-5 py-2 text-xs"
                >
                  ↻ Retry Search
                </ArmoredButton>
              </div>
            ) : filteredResults.length > 0 ? (
              <>
                <div
                  data-tour="search-results"
                  className={`${gridColsClass} w-full`}
                >
                  {filteredResults.map((item, idx) => (
                    <div
                      key={item.id}
                      style={{
                        animationDelay: `${Math.min(idx, 12) * 24}ms`,
                      }}
                      className="rabtv-srch-card-anim w-full flex justify-center"
                    >
                      <MediaCard
                        item={item}
                        cardSize={cardSize}
                        appTheme={appTheme}
                        posterAppearance={posterAppearance}
                        posterWidth={posterWidth}
                        largeButtons={largeButtons}
                      />
                    </div>
                  ))}
                </div>

                {/* Pagination Deck */}
                {totalPages > 1 && !selectedPerson && (
                  <div className="mt-4 flex items-center justify-between gap-4 rounded-2xl border border-white/15 bg-black/85 p-3 mx-auto w-full max-w-sm shadow-xl">
                    <ArmoredButton
                      variant="idle"
                      disabled={page <= 1 || loading}
                      onClick={() => {
                        setPage((p) => Math.max(1, p - 1));
                        window.scrollTo({
                          top: 0,
                          behavior: reducedMotion ? "auto" : "smooth",
                        });
                      }}
                      className={
                        largeButtons ? "px-5 py-3 text-sm" : "px-4 py-2 text-xs"
                      }
                    >
                      ◀ Prev
                    </ArmoredButton>

                    <span className="text-xs font-black text-cyan-300">
                      Page {page} of {totalPages}
                    </span>

                    <ArmoredButton
                      variant="primary"
                      disabled={page >= totalPages || loading}
                      onClick={() => {
                        setPage((p) => Math.min(totalPages, p + 1));
                        window.scrollTo({
                          top: 0,
                          behavior: reducedMotion ? "auto" : "smooth",
                        });
                      }}
                      className={
                        largeButtons ? "px-5 py-3 text-sm" : "px-4 py-2 text-xs"
                      }
                    >
                      Next ▶
                    </ArmoredButton>
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-3xl border border-white/10 bg-black/80 p-10 sm:p-12 text-center space-y-3">
                <div className="text-3xl">🔍</div>
                <p className="text-base font-bold text-white">
                  No titles found matching that exact combination of filters.
                </p>
                <p className="text-xs max-w-md mx-auto text-zinc-400">
                  Try relaxing your year, rating, streaming service, or multi-genre
                  selection—or tap a Vibe or Preset above.
                </p>
                {hasActiveFilters && (
                  <ArmoredButton
                    variant="danger"
                    onClick={resetAllFilters}
                    className="px-5 py-2.5 text-xs uppercase tracking-wider"
                  >
                    ↺ Reset All Filters
                  </ArmoredButton>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* FULL GRUNGE-NEON FACEBOOK-STYLE MEMBER PROFILE OVERLAY RIGHT FROM SEARCH! */}
      {viewingProfile && (
        <div className="fixed inset-0 z-[150000]">
          <MemberProfileView
            profile={viewingProfile}
            isOwnProfile={viewingProfile.userId === me.userId}
            isFriend={myBuddiesSet.has(viewingProfile.userId)}
            myIdentity={me}
            friendProfiles={viewedProfileFriends}
            onClose={() => setViewingProfile(null)}
            onStartMessage={(prof) => {
              setViewingProfile(null);
              triggerOpenUserChat({
                initialTab: "chats",
                targetUserId: prof.userId,
                targetUserName: prof.displayName,
                targetMascot: prof.mascot,
              });
            }}
            onToggleFriend={(prof) => {
              void toggleWatchBuddy(prof.userId, {
                displayName: prof.displayName,
                username: prof.username || prof.displayName,
                mascot: prof.mascot,
              }).then((res) => {
                if (res.doc) setChatDoc(res.doc);
                showNotice(
                  res.isBuddy
                    ? `⭐ Added ${prof.displayName} as a Watch Buddy Friend!`
                    : `Removed ${prof.displayName} from Friends.`
                );
              });
            }}
            onSendMovieInvite={async (prof, movieTitle) => {
              const res = await sendUserChatMessage({
                targetUserId: prof.userId,
                targetUserName: prof.displayName,
                targetMascot: prof.mascot,
                rawText: `🍿 Movie Night Invite: Want to watch "${movieTitle}" later?`,
                mediaContext: { title: movieTitle },
              });
              if (res.ok) {
                setViewingProfile(null);
                triggerOpenUserChat({
                  initialTab: "chats",
                  targetUserId: prof.userId,
                  targetUserName: prof.displayName,
                  targetMascot: prof.mascot,
                });
                showNotice(`🍿 Sent Movie Night invite to ${prof.displayName}!`);
              } else {
                showNotice(`⚠️ ${res.error || "Could not send invite."}`);
              }
            }}
            onReportUser={(prof) => {
              void reportChatHarassment({
                reportedUserId: prof.userId,
                reportedUserName: prof.displayName,
                reason: "Reported from Member Profile Search",
                alsoBlock: false,
              }).then(() => {
                setViewingProfile(null);
                showNotice(`🚩 Reported ${prof.displayName} to RABBiT TV Moderation.`);
              });
            }}
            onBlockUser={(prof) => {
              void blockChatUserImmediately(prof.userId).then((res) => {
                if (res.doc) setChatDoc(res.doc);
                setViewingProfile(null);
                showNotice(`🚫 Blocked ${prof.displayName} immediately.`);
              });
            }}
            onOpenOtherProfile={(other) => setViewingProfile(other)}
            onProfileSaved={(updated) => {
              setViewingProfile(updated);
              setProfilesById((prev) => ({ ...prev, [updated.userId]: updated }));
              setServerMembers((prev) => {
                const idx = prev.findIndex((p) => p.userId === updated.userId);
                if (idx === -1) return [updated, ...prev];
                const copy = [...prev];
                copy[idx] = updated;
                return copy;
              });
            }}
          />
        </div>
      )}
    </main>
  );
}