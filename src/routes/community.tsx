// src/routes/community.tsx
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import React, { useEffect, useState, useRef, useMemo, useCallback, memo } from "react";
import {
  AppTheme,
  getSavedTheme,
  getHardwareLimits,
  getLargeButtons,
} from "@/lib/settings";
import { AppWallpaper } from "@/components/AppWallpaper";
import {
  getCachedArtworkSrcSync,
  queueArtworkDownload,
  readTmdbDetailsDiskCache,
} from "@/lib/device-vault";
import { getIndexedTitleFromDevice } from "@/lib/tmdb-catalog-sync";
import { MascotAvatar } from "@/components/MascotAvatar";
import { getActiveMascotBadge, MASCOT_UPDATED_EVENT } from "@/lib/mascots";
import {
  ADMIN_STORE_UPDATED_EVENT,
  getCachedBrandingConfig,
  getActiveEnforcementForCurrentUser,
  type BrandingAndFlagsConfig,
  type UserEnforcementRecord,
} from "@/lib/admin-store";
import {
  isCommunityAccessLocked,
  isCommunityBackendConfigured,
  getCommunityBackendLabel,
  getLocalCommunityIdentity,
  computeMyPublicVibePreview,
  saveAndPublishMyProfile,
  toggleHideTitleFromPublicProfile,
  fetchPublicProfiles,
  fetchLatestCommunityReviews,
  fetchMyBuddyThreads,
  sendWatchBuddyRequest,
  respondToWatchBuddyRequest,
  sendBuddyThreadMessage,
  blockCommunityUser,
  unblockCommunityUser,
  getBlockedPublicIds,
  reportCommunityItem,
  COMMUNITY_UPDATED_EVENT,
  type CommunityProfile,
  type CommunityReview,
  type WatchBuddyThread,
} from "@/lib/community-service";
import {
  isUserChatAllowed,
  isUserChatLauncherVisible,
  moderateCommunityText,
} from "@/lib/chat-moderation";
import {
  triggerOpenUserChat,
  getFriendshipStatus,
  sendFriendRequest,
  respondToFriendRequest,
  cancelOutgoingFriendRequest,
  removeFriend,
  countIncomingFriendRequests,
  sendUserChatMessage,
  blockChatUserImmediately,
  fetchUserChatNetwork,
  fetchGlobalUserDirectory,
  USER_CHAT_UPDATED_EVENT,
  type UserChatNetworkDoc,
  type NetworkUserProfile,
  type ChatMediaContext,
} from "@/lib/user-chat-service";

// =============================================================================
// COMMITTED COMMUNITY PAGE IMAGE ASSETS (5 DEDICATED + REUSED CROSS-PAGE PLATES)
// =============================================================================
const IMG_COMM_TOWN_PANEL =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-community-town-panel.jpg";
const IMG_COMM_SECTION_BANNER =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-community-section-banner.jpg";
const IMG_COMM_CARD_FRAME =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-community-card-frame.jpg";
const IMG_COMM_TAB_ACTIVE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-community-tab-active.jpg";
const IMG_COMM_EMPTY_STATE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-community-empty-state.jpg";

// Reused Cross-Page Assets (1:1 Continuity across Index, Details, Player, Search & Watch History)
const IMG_BUTTON_WRAPPER =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-wrapper-background.jpg";
const IMG_BTN_HOME =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-button-home-primary.jpg";
const IMG_BTN_PLAY_PRIMARY =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-play-primary.jpg";
const IMG_BTN_FILTER_IDLE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-button-filter-idle.jpg";
const IMG_BTN_FILTER_ACTIVE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-button-filter-active.jpg";
const IMG_BTN_DANGER =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-button-clear-danger.jpg";
const IMG_PILL_INACTIVE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-inactive-dark.jpg";
const IMG_INPUT_BAR =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-input-bar-background.jpg";
const IMG_STAT_CARD =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-stat-card-background.jpg";

const MY_LIST_STORAGE_KEY = "rabtv_my_list";

const TAGLINE_STARTERS = [
  "90s Sci-Fi & Mystery Buff",
  "Late-Night Horror Fan",
  "Cozy Binge Watcher",
  "Action & Thriller Addict",
  "Comedy & Popcorn Crew",
];

const QUICK_CHAT_REACTIONS = [
  "🍿 Starting now!",
  "🔥 Loved it!",
  "🤯 Wild plot twist!",
  "😂 Hilarious",
  "⭐ 10/10 Classic",
];

const QUICK_INVITE_NOTES = [
  "Watch this weekend & chat!",
  "No spoilers till we finish!",
  "Classic rewatch — you in?",
];

const COMMUNITY_PAGE_STYLES = `
  /* 6-Theme Hue-Shift Tokens Synced 1:1 with All Rabbit TV Pages */
  :root,
  html[data-theme="violet"] {
    --rabtv-club-plate-filter: hue-rotate(-78deg) saturate(1.12) brightness(1.02);
    --rabtv-club-play-filter: hue-rotate(-74deg) saturate(1.16) brightness(1.05);
  }
  html[data-theme="red"] {
    --rabtv-club-plate-filter: hue-rotate(0deg) saturate(1.08) brightness(1.0);
    --rabtv-club-play-filter: hue-rotate(0deg) saturate(1.14) brightness(1.04);
  }
  html[data-theme="midnight"] {
    --rabtv-club-plate-filter: hue-rotate(-132deg) saturate(1.14) brightness(1.04);
    --rabtv-club-play-filter: hue-rotate(-128deg) saturate(1.18) brightness(1.06);
  }
  html[data-theme="emerald"] {
    --rabtv-club-plate-filter: hue-rotate(154deg) saturate(1.10) brightness(1.02);
    --rabtv-club-play-filter: hue-rotate(150deg) saturate(1.15) brightness(1.04);
  }
  html[data-theme="amber"] {
    --rabtv-club-plate-filter: hue-rotate(28deg) saturate(1.14) brightness(1.04);
    --rabtv-club-play-filter: hue-rotate(24deg) saturate(1.18) brightness(1.06);
  }
  html[data-theme="cyan"] {
    --rabtv-club-plate-filter: hue-rotate(-154deg) saturate(1.12) brightness(1.04);
    --rabtv-club-play-filter: hue-rotate(-150deg) saturate(1.16) brightness(1.06);
  }

  /* Top Dual Utility Wrapper */
  .rabtv-club-dual-wrap {
    position: relative;
    width: 100%;
    height: clamp(48px, 12.6vw, 58px);
    padding: 0 clamp(14px, 4.5%, 28px);
    margin-inline: auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: clamp(8px, 2vw, 16px);
    box-sizing: border-box;
    border-radius: 9999px;
    overflow: hidden;
    contain: layout paint;
  }

  .rabtv-club-dual-bg {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    background-repeat: no-repeat;
    background-position: center center;
    opacity: 0.74;
    filter: var(--rabtv-club-plate-filter);
    -webkit-mask-image: radial-gradient(
      ellipse 88% 80% at 50% 50%,
      rgba(12, 10, 9, 1) 66%,
      rgba(12, 10, 9, 0.76) 88%,
      rgba(12, 10, 9, 0.30) 100%
    );
    mask-image: radial-gradient(
      ellipse 88% 80% at 50% 50%,
      rgba(12, 10, 9, 1) 66%,
      rgba(12, 10, 9, 0.76) 88%,
      rgba(12, 10, 9, 0.30) 100%
    );
    pointer-events: none;
    z-index: 0;
  }

  /* Unobstructed Split Hero Showcase (16:9 Town Art Above + Dedicated Identity & 4-Tab Bar Below) */
  .rabtv-club-hero-shell {
    position: relative;
    overflow: hidden;
    background-color: #0c0a09;
    contain: layout paint;
  }

  .rabtv-club-town-stage {
    position: relative;
    width: 100%;
    aspect-ratio: 16 / 9;
    max-height: 390px;
    overflow: hidden;
    background-color: #0c0a09;
  }

  .rabtv-club-town-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center 28%;
    display: block;
  }

  .rabtv-club-plate {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    padding: clamp(32px, 6.4%, 52px) clamp(32px, 7.8%, 58px) clamp(38px, 7.6%, 58px) !important;
    background-color: #0c0a09;
  }

  .rabtv-club-review-art {
    position: absolute;
    inset: 14px 16px;
    border-radius: 16px;
    background-size: cover;
    background-position: center 25%;
    background-repeat: no-repeat;
    opacity: 0.34;
    pointer-events: none;
    z-index: 1;
    transition: opacity 280ms ease;
    -webkit-mask-image: radial-gradient(
      ellipse 94% 90% at 50% 42%,
      rgba(0, 0, 0, 1) 48%,
      rgba(0, 0, 0, 0.65) 78%,
      transparent 100%
    );
    mask-image: radial-gradient(
      ellipse 94% 90% at 50% 42%,
      rgba(0, 0, 0, 1) 48%,
      rgba(0, 0, 0, 0.65) 78%,
      transparent 100%
    );
  }

  .rabtv-club-review-scrim {
    position: absolute;
    inset: 14px 16px;
    border-radius: 16px;
    background: linear-gradient(
      180deg,
      rgba(12, 10, 9, 0.56) 0%,
      rgba(12, 10, 9, 0.72) 55%,
      rgba(12, 10, 9, 0.86) 100%
    );
    pointer-events: none;
    z-index: 2;
  }

  .rabtv-club-9slice-card {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-image: url("${IMG_COMM_CARD_FRAME}");
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    filter: var(--rabtv-club-plate-filter);
    pointer-events: none;
    z-index: 0;
  }

  .rabtv-club-plate-scrim {
    position: absolute;
    inset: 22px 20px;
    border-radius: 14px;
    background: rgba(12, 10, 9, 0.34);
    pointer-events: none;
    z-index: 1;
  }

  .rabtv-club-stat {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    padding: clamp(16px, 4.5%, 24px) clamp(18px, 5.5%, 28px) !important;
    background-color: #0c0a09;
  }

  .rabtv-club-9slice-stat {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-image: url("${IMG_STAT_CARD}");
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    filter: var(--rabtv-club-plate-filter);
    pointer-events: none;
    z-index: 0;
  }

  .rabtv-club-section-banner {
    position: relative;
    width: 100%;
    min-height: 54px;
    box-sizing: border-box;
    padding: 15px clamp(52px, 14%, 96px) !important;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 18px;
    overflow: hidden;
    background-color: #0c0a09;
  }

  @media (min-width: 640px) {
    .rabtv-club-section-banner {
      min-height: 64px;
    }
  }

  .rabtv-club-9slice-banner {
    position: absolute;
    inset: -3px -14px;
    background-image: url("${IMG_COMM_SECTION_BANNER}");
    background-size: 104% 106%;
    background-position: center center;
    background-repeat: no-repeat;
    filter: var(--rabtv-club-plate-filter);
    -webkit-mask-image: linear-gradient(
      90deg,
      transparent 0%,
      black 3.5%,
      black 96.5%,
      transparent 100%
    );
    mask-image: linear-gradient(
      90deg,
      transparent 0%,
      black 3.5%,
      black 96.5%,
      transparent 100%
    );
    pointer-events: none;
    z-index: 0;
  }

  .rabtv-club-empty {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    padding: 44px 36px !important;
    background-color: #0c0a09;
    contain: layout paint;
  }

  @media (min-width: 640px) {
    .rabtv-club-empty {
      padding: 58px 56px !important;
    }
  }

  .rabtv-club-empty-bg {
    position: absolute;
    inset: 0;
    background-size: cover;
    background-position: center center;
    background-repeat: no-repeat;
    opacity: 0.68;
    pointer-events: none;
    z-index: 0;
  }

  .rabtv-club-empty-scrim {
    position: absolute;
    inset: 0;
    background: radial-gradient(
      ellipse 78% 72% at 50% 44%,
      rgba(12, 10, 9, 0.80) 0%,
      rgba(12, 10, 9, 0.50) 68%,
      rgba(12, 10, 9, 0.36) 100%
    );
    pointer-events: none;
    z-index: 1;
  }

  .rabtv-club-tab {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    padding: 11px 20px !important;
    background-color: #0c0a09;
    border: 0 !important;
    transition: transform 150ms ease, opacity 150ms ease;
  }

  .rabtv-club-tab:hover { transform: scale(1.02); }
  .rabtv-club-tab:active { transform: scale(0.98); }

  .rabtv-club-9slice-tab-active {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-image: url("${IMG_COMM_TAB_ACTIVE}");
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    filter: var(--rabtv-club-plate-filter) brightness(1.06);
    pointer-events: none;
    z-index: 0;
  }

  .rabtv-club-9slice-tab-idle {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-image: url("${IMG_PILL_INACTIVE}");
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    opacity: 0.88;
    filter: var(--rabtv-club-plate-filter) brightness(0.92);
    pointer-events: none;
    z-index: 0;
  }

  .rabtv-club-input-shell {
    position: relative;
    overflow: hidden;
    background-color: #0c0a09;
  }

  .rabtv-club-9slice-input {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-image: url("${IMG_INPUT_BAR}");
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    filter: var(--rabtv-club-plate-filter);
    pointer-events: none;
    z-index: 0;
  }

  .rabtv-club-input-scrim {
    position: absolute;
    inset: 6px 20px;
    border-radius: 6px;
    background: rgba(12, 10, 9, 0.42);
    pointer-events: none;
    z-index: 1;
  }

  .rabtv-club-input-field {
    position: relative;
    z-index: 10;
    width: 100%;
    box-sizing: border-box;
    padding-inline: 28px !important;
    background: transparent;
    color: #ffffff;
    outline: none;
  }

  @media (min-width: 640px) {
    .rabtv-club-input-field {
      padding-inline: 32px !important;
    }
  }

  .rabtv-club-btn {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    padding-inline: clamp(22px, 8%, 34px) !important;
    background-color: #0c0a09;
    border: 0 !important;
    box-shadow: none !important;
    contain: layout paint;
    transition: transform 150ms ease, opacity 150ms ease;
  }

  .rabtv-club-btn--compact {
    padding-inline: 12px !important;
  }

  .rabtv-club-btn:hover:not(:disabled) { transform: scale(1.02); }
  .rabtv-club-btn:active:not(:disabled) { transform: scale(0.97); }

  .rabtv-club-btn-art {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    pointer-events: none;
    z-index: 0;
    transition: filter 160ms ease, transform 160ms ease;
    -webkit-mask-image: radial-gradient(
      ellipse 94% 86% at 50% 50%,
      rgba(12, 10, 9, 1) 74%,
      rgba(12, 10, 9, 0.65) 94%,
      transparent 100%
    );
    mask-image: radial-gradient(
      ellipse 94% 86% at 50% 50%,
      rgba(12, 10, 9, 1) 74%,
      rgba(12, 10, 9, 0.65) 94%,
      transparent 100%
    );
  }

  .rabtv-club-btn-art--primary {
    opacity: 0.96;
    filter: var(--rabtv-club-play-filter);
  }

  .rabtv-club-btn-art--active {
    opacity: 0.98;
    filter: saturate(1.08) brightness(1.05);
  }

  .rabtv-club-btn-art--idle {
    opacity: 0.90;
    filter: var(--rabtv-club-plate-filter) brightness(0.96);
  }

  .rabtv-club-btn-art--danger {
    opacity: 0.96;
    filter: saturate(1.12) brightness(1.02);
  }

  .rabtv-club-btn-scrim {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 76% 68% at 50% 50%, rgba(12, 10, 9, 0.44) 0%, rgba(12, 10, 9, 0.16) 100%);
    pointer-events: none;
    z-index: 1;
  }

  .rabtv-club-btn-label {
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
`;

export const Route = createFileRoute("/community")({
  component: CommunityPage,
});

type ClubTab = "profile" | "buffs" | "buddies" | "reviews";
type ClubBtnVariant = "primary" | "active" | "idle" | "danger" | "home";
type BuffSort = "match" | "watched" | "recent";
type BuddyFilter = "all" | "pending" | "active";
type ReviewFilter = "all" | "liked" | "disliked" | "top" | "movie" | "tv";

interface ReviewMediaEnrichment {
  artUrl: string | null;
  year?: string;
  genres?: string;
  runtimeLabel?: string;
  tmdbRating?: string;
}

const TMDB_API_KEY_COMM = String(
  ((import.meta as any)?.env?.VITE_TMDB_API_KEY as string) || ""
).trim();

function pickDeterministicRandomArt(seed: string, urls: string[]): string | null {
  const clean = urls.filter(Boolean);
  if (clean.length === 0) return null;
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return clean[(h >>> 0) % clean.length] || clean[0];
}

interface MemberActionHubTarget {
  profile: CommunityProfile;
  resolvedChatUserId: string;
  mediaContext?: ChatMediaContext;
  featuredTitle?: {
    mediaId: string;
    mediaType: "movie" | "tv";
    title: string;
    posterPath: string | null;
  };
}

function sanitizeInputText(raw: string, maxLen: number): string {
  return String(raw || "")
    .replace(/[\u0000-\u001F\u007F<>]/g, "")
    .slice(0, maxLen);
}

function saveTitleToMyWatchLater(item: {
  mediaId: string;
  mediaType: "movie" | "tv";
  title: string;
  posterPath?: string | null;
}): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = localStorage.getItem(MY_LIST_STORAGE_KEY);
    const list: any[] = raw ? JSON.parse(raw) : [];
    const cleanId = String(item.mediaId).replace(/^(movie|tv)-/i, "");
    const prefixedId = `${item.mediaType}-${cleanId}`;
    const already = list.some(
      (x) =>
        String(x?.id || "").replace(/^(movie|tv)-/i, "") === cleanId ||
        String(x?.title || "").trim().toLowerCase() === item.title.trim().toLowerCase()
    );
    if (already) return false;

    const image = item.posterPath
      ? item.posterPath.startsWith("http")
        ? item.posterPath
        : `https://image.tmdb.org/t/p/w500${item.posterPath}`
      : "/placeholder.png";

    list.unshift({
      id: prefixedId,
      title: item.title,
      image,
      href: `/details?id=${cleanId}&type=${item.mediaType}`,
      genre: item.mediaType.toUpperCase(),
      mediaType: item.mediaType,
      addedAt: Date.now(),
    });
    localStorage.setItem(MY_LIST_STORAGE_KEY, JSON.stringify(list));
    window.dispatchEvent(new Event("rabtv_catalog_updated"));
    return true;
  } catch {
    return false;
  }
}

function getCinemaRank(totalWatched: number): { label: string; tier: string } {
  if (totalWatched >= 100) return { label: "Cinema Legend", tier: "Tier V" };
  if (totalWatched >= 50) return { label: "Projectionist", tier: "Tier IV" };
  if (totalWatched >= 25) return { label: "Cinephile", tier: "Tier III" };
  if (totalWatched >= 10) return { label: "Film Buff", tier: "Tier II" };
  return { label: "Club Member", tier: "Tier I" };
}

function computeTasteMatch(
  myVibe: ReturnType<typeof computeMyPublicVibePreview>,
  other: CommunityProfile
): { pct: number; sharedTitles: string[] } {
  const myIds = new Map<string, string>();
  for (const w of myVibe.recentWatched || []) {
    myIds.set(`${w.mediaType}-${w.mediaId}`, w.title);
  }
  const sharedTitles: string[] = [];
  for (const w of other.recentWatched || []) {
    const key = `${w.mediaType}-${w.mediaId}`;
    if (myIds.has(key)) {
      sharedTitles.push(w.title);
    }
  }
  const sameVibe =
    Boolean(myVibe.topGenreVibe) &&
    Boolean(other.topGenreVibe) &&
    myVibe.topGenreVibe.toLowerCase() === other.topGenreVibe.toLowerCase();

  let score = sameVibe ? 76 : 48;
  score += Math.min(22, sharedTitles.length * 8);
  if (
    Math.abs((myVibe.moviesWatched || 0) - (other.moviesWatched || 0)) <= 10
  ) {
    score += 4;
  }
  return { pct: Math.min(99, score), sharedTitles };
}

const ClubArmoredBtn = memo(function ClubArmoredBtn({
  variant = "idle",
  compact = false,
  className = "",
  children,
  onClick,
  type = "button",
  disabled = false,
  title,
  ariaLabel,
  ariaPressed,
}: {
  variant?: ClubBtnVariant;
  compact?: boolean;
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
        ? IMG_BTN_PLAY_PRIMARY
        : variant === "active"
          ? IMG_BTN_FILTER_ACTIVE
          : variant === "danger"
            ? IMG_BTN_DANGER
            : IMG_BTN_FILTER_IDLE;

  const artMod =
    variant === "primary"
      ? "rabtv-club-btn-art--primary"
      : variant === "active"
        ? "rabtv-club-btn-art--active"
        : variant === "danger"
          ? "rabtv-club-btn-art--danger"
          : "rabtv-club-btn-art--idle";

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
      aria-pressed={ariaPressed}
      className={`rabtv-club-btn ${
        compact ? "rabtv-club-btn--compact" : ""
      } rounded-xl text-white font-extrabold cursor-pointer disabled:opacity-45 disabled:pointer-events-none focus:outline-none focus:ring-2 focus:ring-cyan-400 ${className}`}
    >
      <span
        className={`rabtv-club-btn-art ${artMod}`}
        aria-hidden="true"
        style={{ backgroundImage: `url(${bgUrl})` }}
      />
      <span className="rabtv-club-btn-scrim" aria-hidden="true" />
      <span className="rabtv-club-btn-label">{children}</span>
    </button>
  );
});

const ClubSectionBanner = memo(function ClubSectionBanner({
  title,
}: {
  title: string;
}) {
  return (
    <div className="rabtv-club-section-banner">
      <div className="rabtv-club-9slice-banner" aria-hidden="true" />
      <h2 className="relative z-10 text-xs sm:text-base font-black tracking-wide text-white text-center truncate drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
        {title}
      </h2>
    </div>
  );
});

const ClubInlineSearch = memo(function ClubInlineSearch({
  placeholder,
  onChange,
}: {
  placeholder: string;
  onChange: (val: string) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [hasVal, setHasVal] = useState(false);

  return (
    <div className="rabtv-club-input-shell flex-1 min-w-0 rounded-xl">
      <div className="rabtv-club-9slice-input" aria-hidden="true" />
      <div className="rabtv-club-input-scrim" aria-hidden="true" />
      <input
        ref={ref}
        type="search"
        dir="ltr"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        defaultValue=""
        onInput={(e) => {
          const clean = sanitizeInputText(
            (e.target as HTMLInputElement).value,
            60
          );
          setHasVal(Boolean(clean));
          onChange(clean);
        }}
        placeholder={placeholder}
        style={{ direction: "ltr", unicodeBidi: "plaintext", textAlign: "left" }}
        className="rabtv-club-input-field h-10 text-xs font-bold placeholder-zinc-400"
      />
      {hasVal && (
        <button
          type="button"
          onClick={() => {
            if (ref.current) {
              ref.current.value = "";
              ref.current.focus();
            }
            setHasVal(false);
            onChange("");
          }}
          aria-label="Clear filter"
          className="absolute right-6 top-1/2 -translate-y-1/2 z-20 text-xs font-black text-zinc-400 hover:text-white cursor-pointer"
        >
          ✕
        </button>
      )}
    </div>
  );
});

function getClubTheme(theme: AppTheme) {
  switch (theme) {
    case "red":
      return {
        pageBg: "bg-gradient-to-br from-zinc-950/65 via-red-950/30 to-black/75",
        panel: "border-red-500/30 shadow-[0_14px_40px_rgba(239,68,68,0.16)]",
        sub: "bg-black/70 border-red-500/20",
        divider: "border-red-500/20",
        accent: "text-red-400",
        badge: "bg-red-950/75 border-red-500/35 text-red-200",
        btnSecondary:
          "bg-red-950/55 hover:bg-red-900/75 border-red-500/35 text-red-100 hover:text-white",
        muted: "text-zinc-300",
        subMuted: "text-zinc-400",
        ring: "focus:ring-red-500",
      };
    case "midnight":
      return {
        pageBg: "bg-gradient-to-br from-slate-950/65 via-blue-950/30 to-black/75",
        panel: "border-blue-500/30 shadow-[0_14px_40px_rgba(59,130,246,0.16)]",
        sub: "bg-black/70 border-blue-500/20",
        divider: "border-blue-500/20",
        accent: "text-sky-300",
        badge: "bg-blue-950/75 border-blue-500/35 text-sky-200",
        btnSecondary:
          "bg-blue-950/55 hover:bg-blue-900/75 border-blue-500/35 text-blue-100 hover:text-white",
        muted: "text-slate-300",
        subMuted: "text-slate-400",
        ring: "focus:ring-sky-400",
      };
    case "emerald":
      return {
        pageBg: "bg-gradient-to-br from-neutral-950/65 via-emerald-950/30 to-black/75",
        panel: "border-emerald-500/30 shadow-[0_14px_40px_rgba(16,185,129,0.16)]",
        sub: "bg-black/70 border-emerald-500/20",
        divider: "border-emerald-500/20",
        accent: "text-emerald-300",
        badge: "bg-emerald-950/75 border-emerald-500/35 text-emerald-200",
        btnSecondary:
          "bg-emerald-950/55 hover:bg-emerald-900/75 border-emerald-500/35 text-emerald-100 hover:text-white",
        muted: "text-neutral-300",
        subMuted: "text-neutral-400",
        ring: "focus:ring-emerald-400",
      };
    case "amber":
      return {
        pageBg: "bg-gradient-to-br from-stone-950/65 via-yellow-950/30 to-black/75",
        panel: "border-amber-500/30 shadow-[0_14px_40px_rgba(245,158,11,0.16)]",
        sub: "bg-black/70 border-amber-500/20",
        divider: "border-amber-500/20",
        accent: "text-amber-300",
        badge: "bg-amber-950/75 border-amber-500/35 text-amber-200",
        btnSecondary:
          "bg-amber-950/55 hover:bg-amber-900/75 border-amber-500/35 text-amber-100 hover:text-white",
        muted: "text-stone-300",
        subMuted: "text-stone-400",
        ring: "focus:ring-amber-400",
      };
    case "cyan":
      return {
        pageBg: "bg-gradient-to-br from-slate-950/65 via-cyan-950/30 to-black/75",
        panel: "border-cyan-500/30 shadow-[0_14px_40px_rgba(6,182,212,0.16)]",
        sub: "bg-black/70 border-cyan-500/20",
        divider: "border-cyan-500/20",
        accent: "text-cyan-300",
        badge: "bg-cyan-950/75 border-cyan-500/35 text-cyan-200",
        btnSecondary:
          "bg-cyan-950/55 hover:bg-cyan-900/75 border-cyan-500/35 text-cyan-100 hover:text-white",
        muted: "text-slate-300",
        subMuted: "text-slate-400",
        ring: "focus:ring-cyan-400",
      };
    case "violet":
    default:
      return {
        pageBg: "bg-gradient-to-br from-slate-950/65 via-purple-950/30 to-black/75",
        panel: "border-violet-500/30 shadow-[0_14px_40px_rgba(139,92,246,0.16)]",
        sub: "bg-black/70 border-violet-500/20",
        divider: "border-violet-500/20",
        accent: "text-violet-300",
        badge: "bg-purple-950/75 border-violet-500/35 text-violet-200",
        btnSecondary:
          "bg-purple-950/55 hover:bg-purple-900/75 border-violet-500/35 text-purple-100 hover:text-white",
        muted: "text-slate-300",
        subMuted: "text-slate-400",
        ring: "focus:ring-violet-400",
      };
  }
}

function formatAgo(ts: number): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

function CommunityPage() {
  const navigate = useNavigate();
  const [appTheme, setAppTheme] = useState<AppTheme>(() => getSavedTheme());
  const [isLowRam, setIsLowRam] = useState(
    () => getHardwareLimits().effectiveMode === "low"
  );
  const [largeButtons, setLargeButtons] = useState(() => getLargeButtons());
  const [kidsLocked, setKidsLocked] = useState(() => isCommunityAccessLocked());
  const [chatVisible, setChatVisible] = useState<boolean>(() =>
    isUserChatLauncherVisible()
  );
  const [remoteBranding, setRemoteBranding] = useState<BrandingAndFlagsConfig>(
    () => getCachedBrandingConfig()
  );
  const [enforcement, setEnforcement] = useState<UserEnforcementRecord | null>(
    () => getActiveEnforcementForCurrentUser()
  );
  const [myMascot, setMyMascot] = useState(() => getActiveMascotBadge());

  const [activeTab, setActiveTab] = useState<ClubTab>("profile");
  const [identity, setIdentity] = useState(() => getLocalCommunityIdentity());
  const [vibePreview, setVibePreview] = useState(() =>
    computeMyPublicVibePreview()
  );

  const [isPublic, setIsPublic] = useState<boolean>(identity.isPublic);
  const [showWatchedList, setShowWatchedList] = useState<boolean>(
    identity.showWatchedList
  );
  const [handleLen, setHandleLen] = useState<number>(
    (identity.publicHandle || "").length
  );
  const [bioLen, setBioLen] = useState<number>((identity.bio || "").length);
  const [sessionHiddenTitles, setSessionHiddenTitles] = useState<
    { mediaId: string; title: string }[]
  >([]);
  const [blockedIds, setBlockedIds] = useState<string[]>(() =>
    getBlockedPublicIds()
  );

  // Messenger Integration: Full Persistent Mutual Friendships & Requests + Directory Map!
  const [chatNetworkDoc, setChatNetworkDoc] = useState<UserChatNetworkDoc>({
    v: 1,
    updatedAt: 0,
    users: {},
    threads: {},
    friendRequests: {},
    friendships: {},
  });
  const incomingFriendReqCount = useMemo(
    () => countIncomingFriendRequests(chatNetworkDoc),
    [chatNetworkDoc]
  );
  const [globalDirUsers, setGlobalDirUsers] = useState<NetworkUserProfile[]>([]);
  const [memberActionTarget, setMemberActionTarget] =
    useState<MemberActionHubTarget | null>(null);
  const [watchLaterInviteTitle, setWatchLaterInviteTitle] = useState("");
  const [watchLaterInviteBusy, setWatchLaterInviteBusy] = useState(false);

  // Directory, Buddy & Review Filters (zero extra network calls — instant local filtering!)
  const [buffSearch, setBuffSearch] = useState<string>("");
  const [buffVibeFilter, setBuffVibeFilter] = useState<string>("all");
  const [buffSort, setBuffSort] = useState<BuffSort>("match");
  const [buddyFilter, setBuddyFilter] = useState<BuddyFilter>("all");
  const [reviewSearch, setReviewSearch] = useState<string>("");
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>("all");
  const [inviteMovieSearch, setInviteMovieSearch] = useState<string>("");

  const [profiles, setProfiles] = useState<CommunityProfile[]>([]);
  const [reviews, setReviews] = useState<CommunityReview[]>([]);
  const [reviewMediaMeta, setReviewMediaMeta] = useState<
    Record<string, ReviewMediaEnrichment>
  >({});
  const [threads, setThreads] = useState<WatchBuddyThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [chatSpoiler, setChatSpoiler] = useState<boolean>(false);
  const [revealedSpoilers, setRevealedSpoilers] = useState<Set<string>>(
    () => new Set()
  );

  const [loading, setLoading] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [inviteTarget, setInviteTarget] = useState<CommunityProfile | null>(null);

  const handleRef = useRef<HTMLInputElement>(null);
  const bioRef = useRef<HTMLInputElement>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);
  const inviteNoteRef = useRef<HTMLInputElement>(null);
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const isMountedRef = useRef<boolean>(true);
  const toastTimerRef = useRef<number | null>(null);

  const tokens = useMemo(() => getClubTheme(appTheme), [appTheme]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Escape closes modals cleanly on TV remotes / keyboards
  useEffect(() => {
    if (!inviteTarget && !memberActionTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (inviteTarget) setInviteTarget(null);
        else if (memberActionTarget) setMemberActionTarget(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inviteTarget, memberActionTarget]);

  const showToast = useCallback((ok: boolean, text: string) => {
    setToast({ ok, text });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      if (isMountedRef.current) setToast(null);
      toastTimerRef.current = null;
    }, 3500);
  }, []);

  const syncMessengerDirectoryAndFriends = useCallback(async (force = false) => {
    if (!isUserChatAllowed()) return;
    try {
      const net = await fetchUserChatNetwork({ force, maxAgeMs: 18_000 });
      if (!isMountedRef.current) return;
      setChatNetworkDoc(net.doc);
      const dir = await fetchGlobalUserDirectory({ force, existingDoc: net.doc });
      if (isMountedRef.current) {
        setGlobalDirUsers(dir);
      }
    } catch {
      // non-fatal
    }
  }, []);

  const refreshAll = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const [pList, rList, bList] = await Promise.all([
        fetchPublicProfiles(force),
        fetchLatestCommunityReviews(24, force),
        fetchMyBuddyThreads(force),
      ]);
      if (!isMountedRef.current) return;
      setProfiles(pList);
      setReviews(rList);
      setThreads(bList);
      setBlockedIds(getBlockedPublicIds());
      setVibePreview(computeMyPublicVibePreview());
      void syncMessengerDirectoryAndFriends(force);
    } finally {
      if (isMountedRef.current) setLoading(false);
    }
  }, [syncMessengerDirectoryAndFriends]);

  useEffect(() => {
    const syncSettings = () => {
      setAppTheme(getSavedTheme());
      setIsLowRam(getHardwareLimits().effectiveMode === "low");
      setLargeButtons(getLargeButtons());
      setKidsLocked(isCommunityAccessLocked());
      setChatVisible(isUserChatLauncherVisible());
      setMyMascot(getActiveMascotBadge());
      setIdentity(getLocalCommunityIdentity());
      setVibePreview(computeMyPublicVibePreview());
      setBlockedIds(getBlockedPublicIds());
      setRemoteBranding(getCachedBrandingConfig());
      setEnforcement(
        getActiveEnforcementForCurrentUser([
          getLocalCommunityIdentity().publicHandle || "",
        ])
      );
    };
    syncSettings();
    void refreshAll(false);

    const onChatUpdate = () => void syncMessengerDirectoryAndFriends(false);

    window.addEventListener("rabtv_settings_updated", syncSettings);
    window.addEventListener("rabtv_ram_mode_updated", syncSettings);
    window.addEventListener(MASCOT_UPDATED_EVENT, syncSettings);
    window.addEventListener(COMMUNITY_UPDATED_EVENT, syncSettings);
    window.addEventListener(ADMIN_STORE_UPDATED_EVENT, syncSettings);
    window.addEventListener(USER_CHAT_UPDATED_EVENT, onChatUpdate);
    return () => {
      window.removeEventListener("rabtv_settings_updated", syncSettings);
      window.removeEventListener("rabtv_ram_mode_updated", syncSettings);
      window.removeEventListener(MASCOT_UPDATED_EVENT, syncSettings);
      window.removeEventListener(COMMUNITY_UPDATED_EVENT, syncSettings);
      window.removeEventListener(ADMIN_STORE_UPDATED_EVENT, syncSettings);
      window.removeEventListener(USER_CHAT_UPDATED_EVENT, onChatUpdate);
    };
  }, [refreshAll, syncMessengerDirectoryAndFriends]);

  // Enrich Movie Club review cards with random movie art (backdrops/stills), release year, genres & runtime
  useEffect(() => {
    if (reviews.length === 0) return;
    let cancelled = false;

    const uniqueTargets = Array.from(
      new Map(
        reviews
          .filter((r) => r.mediaId)
          .map((r) => [`${r.mediaType}:${r.mediaId}`, r])
      ).values()
    ).slice(0, 20);

    async function enrichOne(rev: CommunityReview) {
      const key = `${rev.mediaType}:${rev.mediaId}`;
      const mType: "movie" | "tv" = rev.mediaType === "tv" ? "tv" : "movie";
      const cleanId = String(rev.mediaId).replace(/^(movie|tv)-/i, "").trim();
      if (!cleanId) return;

      // 1. Check on-device disk caches first (0 TMDB calls!)
      const [diskBundle, indexed] = await Promise.all([
        readTmdbDetailsDiskCache<{ details: any }>(mType, cleanId, true).catch(() => null),
        getIndexedTitleFromDevice(mType, cleanId).catch(() => null),
      ]);

      const d = diskBundle?.details;
      if (d) {
        const candidates: string[] = [];
        if (d.backdrop_path) candidates.push(`https://image.tmdb.org/t/p/w780${d.backdrop_path}`);
        if (d.poster_path) candidates.push(`https://image.tmdb.org/t/p/w500${d.poster_path}`);
        if (rev.posterPath) {
          candidates.push(
            rev.posterPath.startsWith("http")
              ? rev.posterPath
              : `https://image.tmdb.org/t/p/w500${rev.posterPath}`
          );
        }
        const chosen = pickDeterministicRandomArt(rev.reviewId || key, candidates);
        if (chosen) queueArtworkDownload(chosen, false);

        const rel = String(d.release_date || d.first_air_date || "");
        const mins =
          mType === "movie"
            ? Number(d.runtime || 0)
            : Number(d.episode_run_time?.[0] || 0);
        const runtimeLabel =
          mins > 0
            ? mins >= 60
              ? `${Math.floor(mins / 60)}h ${mins % 60}m`
              : `${mins}m`
            : mType === "tv" && Number(d.number_of_seasons) > 0
              ? `${d.number_of_seasons} Season${Number(d.number_of_seasons) === 1 ? "" : "s"}`
              : undefined;
        const genresStr = Array.isArray(d.genres)
          ? d.genres.slice(0, 2).map((g: any) => g.name).filter(Boolean).join(" • ")
          : undefined;

        if (!cancelled) {
          setReviewMediaMeta((prev) => ({
            ...prev,
            [key]: {
              artUrl: chosen ? getCachedArtworkSrcSync(chosen) || chosen : null,
              year: rel.slice(0, 4) || undefined,
              genres: genresStr,
              runtimeLabel,
              tmdbRating:
                typeof d.vote_average === "number" && d.vote_average > 0
                  ? d.vote_average.toFixed(1)
                  : undefined,
            },
          }));
        }
        return;
      }

      if (indexed) {
        const candidates: string[] = [];
        if (indexed.backdropPath) {
          candidates.push(`https://image.tmdb.org/t/p/w780${indexed.backdropPath}`);
        }
        if (indexed.posterPath) {
          candidates.push(`https://image.tmdb.org/t/p/w500${indexed.posterPath}`);
        }
        const chosen = pickDeterministicRandomArt(rev.reviewId || key, candidates);
        if (chosen) queueArtworkDownload(chosen, false);
        if (!cancelled) {
          setReviewMediaMeta((prev) => ({
            ...prev,
            [key]: {
              artUrl: chosen ? getCachedArtworkSrcSync(chosen) || chosen : null,
              year: indexed.year,
              genres: indexed.genre,
              runtimeLabel:
                indexed.runtime && indexed.runtime > 0
                  ? indexed.runtime >= 60
                    ? `${Math.floor(indexed.runtime / 60)}h ${indexed.runtime % 60}m`
                    : `${indexed.runtime}m`
                  : undefined,
              tmdbRating: indexed.rating,
            },
          }));
        }
      }

      // 2. Fetch TMDB details + images so we can pick a random backdrop/still for each review card
      if (!TMDB_API_KEY_COMM) return;
      try {
        const res = await fetch(
          `https://api.themoviedb.org/3/${mType}/${encodeURIComponent(
            cleanId
          )}?api_key=${encodeURIComponent(TMDB_API_KEY_COMM)}&append_to_response=images&include_image_language=en,null`
        );
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled || !data || data.success === false) return;

        const artPool: string[] = [];
        const backdrops = Array.isArray(data?.images?.backdrops)
          ? data.images.backdrops.slice(0, 8)
          : [];
        for (const b of backdrops) {
          if (b?.file_path) artPool.push(`https://image.tmdb.org/t/p/w780${b.file_path}`);
        }
        if (data.backdrop_path) {
          artPool.push(`https://image.tmdb.org/t/p/w780${data.backdrop_path}`);
        }
        if (data.poster_path) {
          artPool.push(`https://image.tmdb.org/t/p/w500${data.poster_path}`);
        }

        const chosen = pickDeterministicRandomArt(rev.reviewId || key, artPool);
        if (chosen) queueArtworkDownload(chosen, false);

        const rel = String(data.release_date || data.first_air_date || "");
        const mins =
          mType === "movie"
            ? Number(data.runtime || 0)
            : Number(data.episode_run_time?.[0] || 0);
        const runtimeLabel =
          mins > 0
            ? mins >= 60
              ? `${Math.floor(mins / 60)}h ${mins % 60}m`
              : `${mins}m`
            : mType === "tv" && Number(data.number_of_seasons) > 0
              ? `${data.number_of_seasons} Season${Number(data.number_of_seasons) === 1 ? "" : "s"}`
              : undefined;
        const genresStr = Array.isArray(data.genres)
          ? data.genres.slice(0, 2).map((g: any) => g.name).filter(Boolean).join(" • ")
          : undefined;

        if (!cancelled) {
          setReviewMediaMeta((prev) => ({
            ...prev,
            [key]: {
              artUrl: chosen ? getCachedArtworkSrcSync(chosen) || chosen : null,
              year: rel.slice(0, 4) || undefined,
              genres: genresStr,
              runtimeLabel,
              tmdbRating:
                typeof data.vote_average === "number" && data.vote_average > 0
                  ? data.vote_average.toFixed(1)
                  : undefined,
            },
          }));
        }
      } catch {
        // non-fatal
      }
    }

    // Gentle batch of 4 at a time to stay light on mobile & TV sticks
    void (async () => {
      for (let i = 0; i < uniqueTargets.length; i += 4) {
        if (cancelled) break;
        await Promise.all(uniqueTargets.slice(i, i + 4).map(enrichOne));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [reviews]);

  const isCommunityReadOnly = Boolean(remoteBranding.panicReadOnlyCommunity);
  const isMuted = enforcement?.type === "mute";
  const isShadowBanned = enforcement?.type === "shadow_ban";

  /**
   * Resolves a Movie Club member to their canonical Messenger/Web `userId`
   * (e.g. matching `Bugz` -> `web_bugz`) so DMs & Friend links stay unified across devices!
   */
  const resolveCanonicalChatUserId = useCallback(
    (publicId: string, handle: string): string => {
      const cleanHandle = handle.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
      const matched = globalDirUsers.find((u) => {
        if (u.userId === publicId || u.mergedIds?.includes(publicId)) return true;
        const uKey = (u.username || u.displayName || "")
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "");
        return Boolean(cleanHandle && uKey && uKey === cleanHandle);
      });
      return matched?.userId || publicId;
    },
    [globalDirUsers]
  );

  const openMemberActionHub = useCallback(
    (
      profOrStub: {
        publicId: string;
        handle: string;
        mascot: string;
        fullProfile?: CommunityProfile | null;
      },
      options?: {
        mediaContext?: ChatMediaContext;
        featuredTitle?: {
          mediaId: string;
          mediaType: "movie" | "tv";
          title: string;
          posterPath: string | null;
        };
      }
    ) => {
      if (!profOrStub.publicId || profOrStub.publicId === identity.publicId) return;
      const full =
        profOrStub.fullProfile ||
        profiles.find((p) => p.publicId === profOrStub.publicId) || {
          publicId: profOrStub.publicId,
          handle: profOrStub.handle,
          mascot: profOrStub.mascot || "🐰",
          bio: "",
          topGenreVibe: "Movie Buff",
          moviesWatched: 0,
          showsWatched: 0,
          isPublic: true,
          showWatchedList: false,
          recentWatched: [],
          updatedAt: Date.now(),
        };

      const resolvedChatUserId = resolveCanonicalChatUserId(
        full.publicId,
        full.handle
      );
      setWatchLaterInviteTitle(options?.featuredTitle?.title || "");
      setMemberActionTarget({
        profile: full,
        resolvedChatUserId,
        mediaContext: options?.mediaContext,
        featuredTitle: options?.featuredTitle,
      });
    },
    [identity.publicId, profiles, resolveCanonicalChatUserId]
  );

  const handleToggleMessengerFriend = async (
    targetChatId: string,
    displayName: string,
    mascot: string
  ) => {
    if (!isUserChatAllowed()) {
      if (isUserChatLauncherVisible()) {
        triggerOpenUserChat({ initialTab: "network" });
      }
      return;
    }
    setBusy(true);
    try {
      const curStatus = getFriendshipStatus(chatNetworkDoc, targetChatId, displayName);
      if (curStatus === "friends") {
        const res = await removeFriend(targetChatId, displayName);
        if (!isMountedRef.current) return;
        if (res.doc) setChatNetworkDoc(res.doc);
        showToast(
          res.ok,
          res.ok
            ? `Removed ${displayName} from Friends.`
            : res.error || "Could not remove friend."
        );
      } else if (curStatus === "outgoing_pending") {
        const res = await cancelOutgoingFriendRequest(targetChatId, displayName);
        if (!isMountedRef.current) return;
        if (res.doc) setChatNetworkDoc(res.doc);
        showToast(
          res.ok,
          res.ok
            ? `Cancelled friend request to ${displayName}.`
            : res.error || "Could not cancel request."
        );
      } else if (curStatus === "incoming_pending") {
        const res = await respondToFriendRequest({
          fromUserId: targetChatId,
          fromName: displayName,
          fromMascot: mascot,
          decision: "accept",
        });
        if (!isMountedRef.current) return;
        if (res.doc) setChatNetworkDoc(res.doc);
        showToast(
          res.ok,
          res.ok
            ? `✓ Accepted! You and ${displayName} are now Friends!`
            : res.error || "Could not accept request."
        );
      } else {
        const res = await sendFriendRequest({
          userId: targetChatId,
          displayName,
          username: displayName,
          mascot,
        });
        if (!isMountedRef.current) return;
        if (res.doc) setChatNetworkDoc(res.doc);
        showToast(
          res.ok,
          res.ok
            ? res.status === "friends"
              ? `✓ You and ${displayName} are now Friends!`
              : `📩 Friend request sent to ${displayName}!`
            : res.error || "Could not send friend request."
        );
      }
    } finally {
      if (isMountedRef.current) setBusy(false);
    }
  };

  const handleSendWatchLaterMessengerInvite = async (target: MemberActionHubTarget) => {
    const title = watchLaterInviteTitle.trim();
    if (!title || watchLaterInviteBusy) return;
    if (!isUserChatAllowed()) {
      setMemberActionTarget(null);
      triggerOpenUserChat({
        targetUserId: target.resolvedChatUserId,
        targetUserName: target.profile.handle,
        targetMascot: target.profile.mascot,
        mediaContext: { title },
      });
      return;
    }

    setWatchLaterInviteBusy(true);
    try {
      const res = await sendUserChatMessage({
        targetUserId: target.resolvedChatUserId,
        targetUserName: target.profile.handle,
        targetMascot: target.profile.mascot,
        rawText: `🍿 Movie Club Watch Later Invite: Want to watch "${title}" together later?`,
        mediaContext: {
          title,
          mediaId: target.featuredTitle?.mediaId,
          mediaType: target.featuredTitle?.mediaType,
        },
      });
      if (!isMountedRef.current) return;
      if (!res.ok) {
        showToast(false, res.error || "Could not send Watch Later invite.");
        return;
      }
      setWatchLaterInviteTitle("");
      setMemberActionTarget(null);
      showToast(true, `🍿 Sent Watch Later invite to ${target.profile.handle}!`);
      triggerOpenUserChat({
        targetUserId: target.resolvedChatUserId,
        targetUserName: target.profile.handle,
        targetMascot: target.profile.mascot,
        mediaContext: { title },
      });
    } finally {
      if (isMountedRef.current) setWatchLaterInviteBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (isCommunityReadOnly) {
      showToast(false, "🛡️ Community is temporarily in Read-Only mode.");
      return;
    }
    if (isMuted) {
      showToast(
        false,
        `🔇 Your account is muted from posting (${enforcement?.note || "Community guidelines"}).`
      );
      return;
    }
    if (isShadowBanned) {
      showToast(true, "✓ Public Movie-Buff Card saved!");
      return;
    }
    const cleanHandle = sanitizeInputText(
      handleRef.current?.value || identity.publicHandle,
      20
    ).trim();
    const cleanBio = sanitizeInputText(bioRef.current?.value || "", 140).trim();
    if (cleanBio) {
      const mod = moderateCommunityText(cleanBio);
      if (!mod.allowed) {
        showToast(false, mod.reason || "Tagline blocked by safety filter.");
        return;
      }
    }
    setBusy(true);
    try {
      const res = await saveAndPublishMyProfile({
        publicHandle: cleanHandle,
        bio: cleanBio,
        isPublic,
        showWatchedList,
      });
      if (!isMountedRef.current) return;
      if (!res.ok) {
        showToast(false, res.error || "Could not save public profile.");
        return;
      }
      setIdentity(getLocalCommunityIdentity());
      showToast(
        true,
        isPublic
          ? "✓ Public Movie-Buff Card published! Your real name stays 100% hidden."
          : "🔒 Public profile set to Private and removed from directory."
      );
      await refreshAll(true);
    } finally {
      if (isMountedRef.current) setBusy(false);
    }
  };

  const handleCopyAnonymousCard = async () => {
    const handle = identity.publicHandle || "RABBiT TV Member";
    const rank = getCinemaRank(
      (vibePreview.moviesWatched || 0) + (vibePreview.showsWatched || 0)
    );
    const shareText = `Find me on RABBiT TV Movie Club: ${handle} (${vibePreview.topGenreVibe} • ${rank.label})`;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(shareText);
        showToast(true, "✓ Anonymous Movie Club handle copied!");
        return;
      }
    } catch {
      // Fall through to toast notice
    }
    showToast(true, `Handle: ${handle}`);
  };

  const handleSendInviteForMovie = async (
    target: CommunityProfile,
    movie: {
      mediaId: string;
      mediaType: "movie" | "tv";
      title: string;
      posterPath: string | null;
    }
  ) => {
    if (busy) return;
    if (remoteBranding.watchBuddiesEnabled === false || isCommunityReadOnly) {
      showToast(false, "Watch Buddy invites are temporarily paused.");
      return;
    }
    if (isMuted) {
      showToast(false, "🔇 Your account is muted from sending invites.");
      return;
    }
    if (isShadowBanned) {
      setInviteTarget(null);
      showToast(true, `🤝 Sent Watch Buddy invite to ${target.handle}!`);
      return;
    }
    const cleanNote = sanitizeInputText(
      inviteNoteRef.current?.value || "",
      160
    ).trim();
    if (cleanNote) {
      const mod = moderateCommunityText(cleanNote);
      if (!mod.allowed) {
        showToast(false, mod.reason || "Note blocked by safety filter.");
        return;
      }
    }
    setBusy(true);
    try {
      const res = await sendWatchBuddyRequest({
        toProfile: target,
        mediaId: movie.mediaId,
        mediaType: movie.mediaType,
        title: movie.title,
        posterPath: movie.posterPath,
        note: cleanNote || undefined,
      });
      if (!isMountedRef.current) return;
      if (!res.ok) {
        showToast(false, res.error || "Could not send invite.");
        return;
      }
      setInviteTarget(null);
      setInviteMovieSearch("");
      showToast(
        true,
        `🤝 Sent Watch Buddy invite to ${target.handle} for "${movie.title}"!`
      );
      await refreshAll(true);
      setActiveTab("buddies");
    } finally {
      if (isMountedRef.current) setBusy(false);
    }
  };

  const handleBuddyResponse = async (
    threadId: string,
    action: "accept" | "decline" | "block"
  ) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await respondToWatchBuddyRequest(threadId, action);
      if (!isMountedRef.current) return;
      if (res.ok) {
        showToast(
          true,
          action === "accept"
            ? "✓ Watch Buddy accepted! Open the movie anytime & chat below."
            : action === "block"
              ? "🚫 Member blocked & request removed."
              : "Invite declined."
        );
        await refreshAll(true);
      } else {
        showToast(false, res.error || "Could not update request.");
      }
    } finally {
      if (isMountedRef.current) setBusy(false);
    }
  };

  const handleSendChatMsg = async (
    e: React.FormEvent | null,
    threadId: string,
    quickText?: string
  ) => {
    if (e) e.preventDefault();
    if (busy) return;
    if (isCommunityReadOnly || remoteBranding.watchBuddiesEnabled === false) {
      showToast(false, "🛡️ Community chat is temporarily read-only.");
      return;
    }
    if (isMuted) {
      showToast(false, "🔇 Your account is currently muted from chatting.");
      return;
    }
    const raw = quickText ?? chatInputRef.current?.value ?? "";
    const clean = sanitizeInputText(raw, 360).trim();
    if (!clean) return;

    const mod = moderateCommunityText(clean);
    if (!mod.allowed) {
      showToast(false, mod.reason || "Message blocked by RABBiT TV Safety Filter.");
      return;
    }

    if (isShadowBanned) {
      if (!quickText && chatInputRef.current) chatInputRef.current.value = "";
      showToast(true, "✓ Message sent!");
      return;
    }
    setBusy(true);
    try {
      const res = await sendBuddyThreadMessage(
        threadId,
        mod.cleanedText,
        quickText ? false : chatSpoiler
      );
      if (!isMountedRef.current) return;
      if (!res.ok) {
        showToast(false, res.error || "Message blocked.");
        return;
      }
      if (!quickText && chatInputRef.current) chatInputRef.current.value = "";
      setChatSpoiler(false);
      await refreshAll(true);
      window.setTimeout(() => {
        chatBottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 120);
    } finally {
      if (isMountedRef.current) setBusy(false);
    }
  };

  // Derived Telemetry, Filtered Buffs, Filtered Threads & Filtered Reviews (Zero Extra API Calls)
  const myRank = useMemo(
    () =>
      getCinemaRank(
        (vibePreview.moviesWatched || 0) + (vibePreview.showsWatched || 0)
      ),
    [vibePreview.moviesWatched, vibePreview.showsWatched]
  );

  const availableVibes = useMemo(() => {
    const set = new Set<string>();
    for (const p of profiles) {
      if (p.topGenreVibe) set.add(p.topGenreVibe);
    }
    return Array.from(set).slice(0, 8);
  }, [profiles]);

  const enrichedProfiles = useMemo(() => {
    const q = buffSearch.trim().toLowerCase();
    return profiles
      .map((prof) => {
        const isMe = prof.publicId === identity.publicId;
        const match = isMe
          ? { pct: 100, sharedTitles: [] as string[] }
          : computeTasteMatch(vibePreview, prof);
        return { prof, isMe, match };
      })
      .filter(({ prof }) => {
        if (buffVibeFilter !== "all" && prof.topGenreVibe !== buffVibeFilter) {
          return false;
        }
        if (!q) return true;
        const inHandle = (prof.handle || "").toLowerCase().includes(q);
        const inBio = (prof.bio || "").toLowerCase().includes(q);
        const inVibe = (prof.topGenreVibe || "").toLowerCase().includes(q);
        const inShelf = (prof.recentWatched || []).some((w) =>
          w.title.toLowerCase().includes(q)
        );
        return inHandle || inBio || inVibe || inShelf;
      })
      .sort((a, b) => {
        if (buffSort === "watched") {
          return (
            b.prof.moviesWatched +
            b.prof.showsWatched -
            (a.prof.moviesWatched + a.prof.showsWatched)
          );
        }
        if (buffSort === "recent") {
          return (b.prof.updatedAt || 0) - (a.prof.updatedAt || 0);
        }
        if (a.isMe) return -1;
        if (b.isMe) return 1;
        return b.match.pct - a.match.pct;
      });
  }, [
    profiles,
    identity.publicId,
    vibePreview,
    buffSearch,
    buffVibeFilter,
    buffSort,
  ]);

  const pendingIncomingCount = threads.filter(
    (t) => t.status === "pending" && t.toId === identity.publicId
  ).length;

  const filteredThreads = useMemo(() => {
    return threads.filter((t) => {
      if (buddyFilter === "pending") return t.status === "pending";
      if (buddyFilter === "active") return t.status === "accepted";
      return true;
    });
  }, [threads, buddyFilter]);

  const activeThread =
    threads.find((t) => t.threadId === activeThreadId) || null;

  const reviewPulse = useMemo(() => {
    if (reviews.length === 0) return { avg: 0, likedPct: 0 };
    const totalStars = reviews.reduce((acc, r) => acc + (r.rating || 0), 0);
    const likedCount = reviews.filter((r) => r.liked).length;
    return {
      avg: totalStars / reviews.length,
      likedPct: Math.round((likedCount / reviews.length) * 100),
    };
  }, [reviews]);

  const filteredReviews = useMemo(() => {
    const q = reviewSearch.trim().toLowerCase();
    return reviews.filter((r) => {
      if (reviewFilter === "liked" && !r.liked) return false;
      if (reviewFilter === "disliked" && r.liked) return false;
      if (reviewFilter === "top" && r.rating < 7) return false;
      if (reviewFilter === "movie" && r.mediaType !== "movie") return false;
      if (reviewFilter === "tv" && r.mediaType !== "tv") return false;
      if (!q) return true;
      return (
        (r.title || "").toLowerCase().includes(q) ||
        (r.authorHandle || "").toLowerCase().includes(q) ||
        (r.comment || "").toLowerCase().includes(q)
      );
    });
  }, [reviews, reviewSearch, reviewFilter]);

  const inviteCandidateMovies = useMemo(() => {
    if (!inviteTarget) return [];
    const dedup = Array.from(
      new Map(
        [
          ...(inviteTarget.recentWatched || []),
          ...(vibePreview.recentWatched || []),
        ].map((w) => [`${w.mediaType}-${w.mediaId}`, w])
      ).values()
    );
    const q = inviteMovieSearch.trim().toLowerCase();
    if (!q) return dedup;
    return dedup.filter((m) => m.title.toLowerCase().includes(q));
  }, [inviteTarget, vibePreview.recentWatched, inviteMovieSearch]);

  const targetMatch = useMemo(() => {
    if (!memberActionTarget) return null;
    return computeTasteMatch(vibePreview, memberActionTarget.profile);
  }, [memberActionTarget, vibePreview]);

  return (
    <main
      className={`min-h-screen w-full max-w-full ${tokens.pageBg} text-white px-2.5 sm:px-6 py-4 pb-24 relative rounded-3xl overflow-x-clip`}
    >
      <style>{COMMUNITY_PAGE_STYLES}</style>
      <AppWallpaper />

      <div className="relative z-10 max-w-6xl mx-auto space-y-5 min-w-0">
        {/* Top Dual Utility Wrapper (Reused Industrial Backplate + Home & Refresh Armored Buttons) */}
        <div className="rabtv-club-dual-wrap">
          <div
            className="rabtv-club-dual-bg"
            aria-hidden="true"
            style={{ backgroundImage: `url(${IMG_BUTTON_WRAPPER})` }}
          />
          <Link
            to="/"
            aria-label="Back to Home"
            title="Back to Home"
            className="relative z-10 inline-block"
          >
            <ClubArmoredBtn
              variant="home"
              className="rounded-full py-2 text-xs whitespace-nowrap"
            >
              ← Back to Home
            </ClubArmoredBtn>
          </Link>

          <div className="relative z-10 flex items-center gap-2">
            {chatVisible && !kidsLocked && incomingFriendReqCount > 0 && (
              <ClubArmoredBtn
                variant="active"
                compact
                onClick={() =>
                  triggerOpenUserChat({ initialTab: "chats", openFriendRequests: true })
                }
                title="Open incoming Friend Requests"
                className="rounded-full py-2 text-xs whitespace-nowrap"
              >
                👤+ {incomingFriendReqCount}
              </ClubArmoredBtn>
            )}
            {chatVisible && !kidsLocked && (
              <ClubArmoredBtn
                variant="primary"
                compact
                onClick={() => triggerOpenUserChat({ initialTab: "chats" })}
                className="rounded-full py-2 text-xs whitespace-nowrap"
              >
                💬 Messenger
              </ClubArmoredBtn>
            )}
            <ClubArmoredBtn
              variant="idle"
              compact
              disabled={loading}
              onClick={() => void refreshAll(true)}
              className="rounded-full py-2 text-xs whitespace-nowrap"
            >
              ↻ {loading ? "Sync…" : "Refresh"}
            </ClubArmoredBtn>
          </div>
        </div>

        {/* Split Hero Card: 100% Unobstructed Town Artwork Above + Clean Identity & 4-Tab Bar Below */}
        <div
          className={`rabtv-club-hero-shell rounded-3xl border ${
            isLowRam ? "" : "backdrop-blur-md"
          } ${tokens.panel}`}
        >
          {/* 16:9 Unobstructed Town Gathering Artwork (Zero Text Covering Characters!) */}
          <div className="rabtv-club-town-stage">
            <img
              src={IMG_COMM_TOWN_PANEL}
              alt="RABBiT TV Movie Club Gathering"
              decoding="async"
              className="rabtv-club-town-img"
            />
            <div
              className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#0c0a09] to-transparent pointer-events-none"
              aria-hidden="true"
            />
          </div>

          {/* Dedicated Dark Club Header + Live Pulse + 4-Tab Navigation Strip */}
          <div className="px-4 sm:px-6 pt-3 pb-4 bg-[#0c0a09]/96 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <MascotAvatar
                  mascot={myMascot}
                  size="lg"
                  rounded="full"
                  className="h-12 w-12 sm:h-14 sm:w-14 shrink-0 border-2 border-white/20 bg-black/70 overflow-hidden [&_img]:w-full [&_img]:h-full [&_img]:object-cover shadow-xl"
                  alt="My Mascot"
                />
                <div className="min-w-0 text-left">
                  <h1 className="text-lg sm:text-2xl font-black tracking-tight text-white leading-tight">
                    RABBiT TV Movie Club
                  </h1>
                  <p className={`text-[11px] sm:text-xs leading-snug mt-0.5 ${tokens.subMuted}`}>
                    Tap any member&apos;s name to launch Messenger Chat, Add Friend, or Watch Later
                  </p>
                </div>
              </div>

              <div className="flex items-center flex-wrap gap-1.5 shrink-0">
                {chatVisible && !kidsLocked && (
                  <ClubArmoredBtn
                    variant="primary"
                    compact
                    onClick={() => triggerOpenUserChat({ initialTab: "chats" })}
                    className="py-1.5 text-[10.5px] whitespace-nowrap"
                  >
                    💬 Open Messenger
                  </ClubArmoredBtn>
                )}
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider ${tokens.badge}`}
                >
                  🛡️ {getCommunityBackendLabel()}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold ${tokens.sub} ${tokens.muted}`}
                >
                  🏆 {myRank.label}
                </span>
              </div>
            </div>

            {/* 4-Column 9-Sliced Navigation Tab Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(
                [
                  {
                    id: "profile",
                    shortLabel: "My Card",
                    fullLabel: "My Public Card",
                  },
                  {
                    id: "buffs",
                    shortLabel: `Buffs (${profiles.length})`,
                    fullLabel: `Movie Buffs (${profiles.length})`,
                  },
                  {
                    id: "buddies",
                    shortLabel:
                      pendingIncomingCount > 0
                        ? `Buddies (${pendingIncomingCount}!)`
                        : `Buddies (${threads.length})`,
                    fullLabel:
                      pendingIncomingCount > 0
                        ? `Buddies (${pendingIncomingCount} New)`
                        : `Buddies (${threads.length})`,
                  },
                  {
                    id: "reviews",
                    shortLabel: `Reviews (${reviews.length})`,
                    fullLabel: `Reviews (${reviews.length})`,
                  },
                ] as { id: ClubTab; shortLabel: string; fullLabel: string }[]
              ).map((tab) => {
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    aria-pressed={isSelected}
                    className={`rabtv-club-tab rounded-xl ${
                      largeButtons ? "text-xs" : "text-[11px] sm:text-xs"
                    } font-extrabold text-white cursor-pointer focus:outline-none focus:ring-2 ${tokens.ring}`}
                  >
                    <span
                      className={
                        isSelected
                          ? "rabtv-club-9slice-tab-active"
                          : "rabtv-club-9slice-tab-idle"
                      }
                      aria-hidden="true"
                    />
                    <span className="rabtv-club-btn-label whitespace-nowrap truncate">
                      <span className="sm:hidden">{tab.shortLabel}</span>
                      <span className="hidden sm:inline">{tab.fullLabel}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Status Toast */}
        {toast && (
          <div
            className={`rounded-2xl border px-4 py-2.5 text-center text-xs font-extrabold shadow-xl ${
              toast.ok
                ? "bg-emerald-950/88 border-emerald-400/50 text-emerald-200"
                : "bg-red-950/88 border-red-400/50 text-red-200"
            }`}
          >
            {toast.text}
          </div>
        )}

        {/* Admin Read-Only Panic or Active Mute Notice */}
        {(isCommunityReadOnly || isMuted) && (
          <div className="rounded-2xl border border-amber-400/50 bg-amber-950/85 px-4 py-2.5 text-center text-xs font-extrabold text-amber-200 shadow-lg">
            {isCommunityReadOnly
              ? "🛡️ Movie Club is temporarily in Read-Only Mode while administrators perform moderation."
              : `🔇 Your account is muted from posting (${enforcement?.note || "Moderation policy"}).`}
          </div>
        )}

        {/* Feature Flag Guard: Movie Club Disabled / Kids Safe / Unconfigured Relay */}
        {remoteBranding.movieClubEnabled === false ? (
          <div className={`rabtv-club-empty rounded-3xl border text-center ${tokens.panel}`}>
            <div
              className="rabtv-club-empty-bg"
              aria-hidden="true"
              style={{ backgroundImage: `url(${IMG_COMM_EMPTY_STATE})` }}
            />
            <div className="rabtv-club-empty-scrim" aria-hidden="true" />
            <div className="relative z-10 space-y-2">
              <p className="text-base font-black text-white">
                🍿 Movie Club Temporarily Paused
              </p>
              <p className={`text-xs max-w-md mx-auto leading-relaxed ${tokens.muted}`}>
                Administrators have temporarily paused the Movie Club tab. Your
                saved profile and history are safe—check back soon!
              </p>
            </div>
          </div>
        ) : kidsLocked ? (
          <div className={`rabtv-club-empty rounded-3xl border text-center ${tokens.panel}`}>
            <div
              className="rabtv-club-empty-bg"
              aria-hidden="true"
              style={{ backgroundImage: `url(${IMG_COMM_EMPTY_STATE})` }}
            />
            <div className="rabtv-club-empty-scrim" aria-hidden="true" />
            <div className="relative z-10 space-y-2">
              <p className="text-base font-black text-white">
                🧒 Kids Safe Mode Active
              </p>
              <p className={`text-xs max-w-md mx-auto leading-relaxed ${tokens.muted}`}>
                Public profiles, community ratings, and Watch Buddy chats are
                automatically locked for accounts under 13 or with Kids Safe
                Mode turned on.
              </p>
            </div>
          </div>
        ) : !isCommunityBackendConfigured() ? (
          <div className={`rabtv-club-empty rounded-3xl border text-center ${tokens.panel}`}>
            <div
              className="rabtv-club-empty-bg"
              aria-hidden="true"
              style={{ backgroundImage: `url(${IMG_COMM_EMPTY_STATE})` }}
            />
            <div className="rabtv-club-empty-scrim" aria-hidden="true" />
            <div className="relative z-10 space-y-2">
              <p className="text-base font-black text-white">
                Community Relay Not Configured
              </p>
              <p className={`text-xs max-w-md mx-auto ${tokens.muted}`}>
                Ensure VITE_GIST_ID and VITE_GH_PAT are configured in your build
                secrets.
              </p>
            </div>
          </div>
        ) : activeTab === "profile" ? (
          /* ================= TAB 1: MY ANONYMOUS PUBLIC CARD ================= */
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            <form
              onSubmit={handleSaveProfile}
              className={`rabtv-club-plate rounded-3xl border ${tokens.panel}`}
            >
              <div className="rabtv-club-9slice-card" aria-hidden="true" />
              <div className="rabtv-club-plate-scrim" aria-hidden="true" />

              <div className="relative z-10 space-y-4 text-left">
                <div>
                  <h2 className="text-base sm:text-lg font-black text-white leading-snug">
                    Anonymous Public Identity
                  </h2>
                  <p className={`text-[11px] leading-relaxed mt-1 ${tokens.subMuted}`}>
                    Pick a public nickname just for Movie Club. Your private
                    profile name, age, PIN, and device ID never leave your
                    device.
                  </p>
                </div>

                {/* Public Handle Input */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      className={`text-[10px] font-extrabold uppercase tracking-wider ${tokens.subMuted}`}
                    >
                      Public Handle (3–20 chars)
                    </label>
                    <span className={`text-[10px] font-bold ${tokens.subMuted}`}>
                      {handleLen}/20
                    </span>
                  </div>
                  <div className="rabtv-club-input-shell rounded-xl">
                    <div className="rabtv-club-9slice-input" aria-hidden="true" />
                    <div className="rabtv-club-input-scrim" aria-hidden="true" />
                    <input
                      ref={handleRef}
                      type="text"
                      dir="ltr"
                      maxLength={20}
                      defaultValue={identity.publicHandle}
                      onInput={(e) =>
                        setHandleLen((e.target as HTMLInputElement).value.length)
                      }
                      placeholder="e.g. NeonSciFiBuff"
                      style={{
                        direction: "ltr",
                        unicodeBidi: "plaintext",
                        textAlign: "left",
                      }}
                      className="rabtv-club-input-field h-11 text-xs font-bold placeholder-zinc-400"
                    />
                  </div>
                </div>

                {/* Tagline Input + One-Tap Remote-Friendly Tagline Starters */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      className={`text-[10px] font-extrabold uppercase tracking-wider ${tokens.subMuted}`}
                    >
                      Movie-Buff Tagline (Optional)
                    </label>
                    <span className={`text-[10px] font-bold ${tokens.subMuted}`}>
                      {bioLen}/140
                    </span>
                  </div>
                  <div className="rabtv-club-input-shell rounded-xl">
                    <div className="rabtv-club-9slice-input" aria-hidden="true" />
                    <div className="rabtv-club-input-scrim" aria-hidden="true" />
                    <input
                      ref={bioRef}
                      type="text"
                      dir="ltr"
                      maxLength={140}
                      defaultValue={identity.bio}
                      onInput={(e) =>
                        setBioLen((e.target as HTMLInputElement).value.length)
                      }
                      placeholder="Always down for sci-fi & thrillers"
                      style={{
                        direction: "ltr",
                        unicodeBidi: "plaintext",
                        textAlign: "left",
                      }}
                      className="rabtv-club-input-field h-11 text-xs font-bold placeholder-zinc-400"
                    />
                  </div>

                  {/* One-Tap Tagline Presets */}
                  <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pt-0.5 pb-0.5">
                    {TAGLINE_STARTERS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          if (bioRef.current) {
                            bioRef.current.value = preset;
                            setBioLen(preset.length);
                          }
                        }}
                        className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold whitespace-nowrap transition cursor-pointer hover:text-white ${tokens.sub} ${tokens.muted}`}
                      >
                        + {preset}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Privacy Toggle Controls */}
                <div className="space-y-2.5 pt-1">
                  <label
                    className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 cursor-pointer ${tokens.sub}`}
                  >
                    <div className="min-w-0">
                      <span className="block text-xs font-extrabold text-white">
                        List My Card in Movie Buffs Directory
                      </span>
                      <span className={`block text-[10px] mt-0.5 ${tokens.subMuted}`}>
                        Turn off anytime to disappear from public browsing
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={isPublic}
                      onChange={(e) => setIsPublic(e.target.checked)}
                      className="h-4 w-4 shrink-0"
                    />
                  </label>

                  <label
                    className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 cursor-pointer ${tokens.sub}`}
                  >
                    <div className="min-w-0">
                      <span className="block text-xs font-extrabold text-white">
                        Show My Recently Watched Shelf Publicly
                      </span>
                      <span className={`block text-[10px] mt-0.5 ${tokens.subMuted}`}>
                        You can still hide any individual movie below
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={showWatchedList}
                      onChange={(e) => setShowWatchedList(e.target.checked)}
                      className="h-4 w-4 shrink-0"
                    />
                  </label>
                </div>

                <ClubArmoredBtn
                  type="submit"
                  variant="primary"
                  disabled={busy}
                  className="w-full py-3 text-[11px] sm:text-xs uppercase tracking-wide whitespace-nowrap"
                >
                  {busy ? "Syncing Securely..." : "Save & Sync Card"}
                </ClubArmoredBtn>

                {blockedIds.length > 0 && (
                  <div
                    className={`pt-2.5 border-t ${tokens.divider} flex items-center justify-between text-[11px]`}
                  >
                    <span className={tokens.subMuted}>
                      Blocked members: {blockedIds.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        blockedIds.forEach((id) => unblockCommunityUser(id));
                        setBlockedIds([]);
                        showToast(true, "Unblocked all members.");
                      }}
                      className={`underline font-bold cursor-pointer ${tokens.accent}`}
                    >
                      Unblock All
                    </button>
                  </div>
                )}
              </div>
            </form>

            {/* Live Public Card Preview */}
            <div className={`rabtv-club-plate rounded-3xl border ${tokens.panel}`}>
              <div className="rabtv-club-9slice-card" aria-hidden="true" />
              <div className="rabtv-club-plate-scrim" aria-hidden="true" />

              <div className="relative z-10 space-y-4 text-left">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-[10px] font-extrabold uppercase tracking-wider ${tokens.subMuted}`}
                  >
                    Live Public Card Preview
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold shrink-0 ${tokens.badge}`}
                  >
                    {isPublic ? "🟢 Public" : "🔒 Private"}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <MascotAvatar
                      mascot={myMascot}
                      size="lg"
                      rounded="full"
                      className="h-16 w-16 shrink-0 border-2 border-white/15 overflow-hidden [&_img]:w-full [&_img]:h-full [&_img]:object-cover"
                      alt="My Mascot"
                    />
                    <div className="min-w-0">
                      <h3 className="text-lg font-black text-white truncate">
                        {identity.publicHandle || "Choose Your Handle"}
                      </h3>
                      <div className="flex items-center flex-wrap gap-1.5 mt-1">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-[10.5px] font-extrabold ${tokens.badge}`}
                        >
                          ✨ {vibePreview.topGenreVibe}
                        </span>
                        <span
                          className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${tokens.sub} ${tokens.muted}`}
                        >
                          {myRank.label}
                        </span>
                      </div>
                    </div>
                  </div>

                  <ClubArmoredBtn
                    variant="idle"
                    compact
                    onClick={() => void handleCopyAnonymousCard()}
                    title="Copy anonymous handle to share"
                    className="py-1.5 text-[10px] shrink-0 whitespace-nowrap"
                  >
                    Copy
                  </ClubArmoredBtn>
                </div>

                {/* 9-Sliced Stat Cards */}
                <div className="grid grid-cols-2 gap-3 text-center">
                  <div className="rabtv-club-stat rounded-2xl">
                    <div className="rabtv-club-9slice-stat" aria-hidden="true" />
                    <div className="relative z-10">
                      <span
                        className={`block text-[9.5px] sm:text-[10px] uppercase font-bold ${tokens.subMuted}`}
                      >
                        Movies Watched
                      </span>
                      <strong className={`text-xl font-black ${tokens.accent}`}>
                        {vibePreview.moviesWatched}
                      </strong>
                    </div>
                  </div>
                  <div className="rabtv-club-stat rounded-2xl">
                    <div className="rabtv-club-9slice-stat" aria-hidden="true" />
                    <div className="relative z-10">
                      <span
                        className={`block text-[9.5px] sm:text-[10px] uppercase font-bold ${tokens.subMuted}`}
                      >
                        Shows Watched
                      </span>
                      <strong className={`text-xl font-black ${tokens.accent}`}>
                        {vibePreview.showsWatched}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Public Watched Shelf with Safe Margins & Undo Restore */}
                {showWatchedList && vibePreview.recentWatched.length > 0 && (
                  <div className="space-y-2.5">
                    <span
                      className={`block text-[10px] font-extrabold uppercase tracking-wider ${tokens.subMuted}`}
                    >
                      Public Watched Shelf (Tap ✕ to hide)
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {vibePreview.recentWatched.map((w) => (
                        <span
                          key={`${w.mediaType}-${w.mediaId}`}
                          title={w.title}
                          className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-[11px] font-bold max-w-full ${tokens.sub}`}
                        >
                          <span className="truncate">{w.title}</span>
                          <button
                            type="button"
                            onClick={() => {
                              toggleHideTitleFromPublicProfile(w.mediaId);
                              setSessionHiddenTitles((prev) => [
                                { mediaId: w.mediaId, title: w.title },
                                ...prev.filter((x) => x.mediaId !== w.mediaId),
                              ]);
                              setVibePreview(computeMyPublicVibePreview());
                              showToast(
                                true,
                                `Hid "${w.title}" from your public card (tap Save to sync).`
                              );
                            }}
                            className="text-red-400 hover:text-red-200 font-black cursor-pointer shrink-0"
                            title="Hide this movie from public profile"
                          >
                            ✕
                          </button>
                        </span>
                      ))}
                    </div>

                    {sessionHiddenTitles.length > 0 && (
                      <div className={`pt-2 border-t ${tokens.divider} space-y-1.5`}>
                        <span className={`block text-[10px] font-bold ${tokens.subMuted}`}>
                          Hidden just now (tap to restore):
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {sessionHiddenTitles.map((h) => (
                            <button
                              key={h.mediaId}
                              type="button"
                              onClick={() => {
                                toggleHideTitleFromPublicProfile(h.mediaId);
                                setSessionHiddenTitles((prev) =>
                                  prev.filter((x) => x.mediaId !== h.mediaId)
                                );
                                setVibePreview(computeMyPublicVibePreview());
                                showToast(true, `↺ Restored "${h.title}" to shelf.`);
                              }}
                              className={`rounded-lg border px-2.5 py-1 text-[10px] font-bold cursor-pointer ${tokens.btnSecondary}`}
                            >
                              ↺ {h.title}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : activeTab === "buffs" ? (
          /* ================= TAB 2: MOVIE BUFFS DIRECTORY ================= */
          <div className="space-y-4">
            <ClubSectionBanner title="Public Movie-Buff Profiles" />

            {/* Clean Search, Sort & Vibe Filter Strip */}
            {profiles.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex flex-col sm:flex-row gap-2">
                  <ClubInlineSearch
                    placeholder="Search buffs by handle, vibe, or movie..."
                    onChange={setBuffSearch}
                  />
                  <div className="grid grid-cols-3 sm:flex items-center gap-1.5 shrink-0">
                    {(
                      [
                        { id: "match", label: "Best Match" },
                        { id: "watched", label: "Most Watched" },
                        { id: "recent", label: "Active" },
                      ] as { id: BuffSort; label: string }[]
                    ).map((opt) => (
                      <ClubArmoredBtn
                        key={opt.id}
                        variant={buffSort === opt.id ? "active" : "idle"}
                        compact
                        onClick={() => setBuffSort(opt.id)}
                        className="h-10 text-[10.5px] whitespace-nowrap"
                      >
                        {opt.label}
                      </ClubArmoredBtn>
                    ))}
                  </div>
                </div>

                {availableVibes.length > 1 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
                    <ClubArmoredBtn
                      variant={buffVibeFilter === "all" ? "active" : "idle"}
                      compact
                      onClick={() => setBuffVibeFilter("all")}
                      className="shrink-0 py-1.5 text-[10.5px] whitespace-nowrap"
                    >
                      All Vibes
                    </ClubArmoredBtn>
                    {availableVibes.map((vibe) => (
                      <ClubArmoredBtn
                        key={vibe}
                        variant={buffVibeFilter === vibe ? "active" : "idle"}
                        compact
                        onClick={() => setBuffVibeFilter(vibe)}
                        className="shrink-0 py-1.5 text-[10.5px] whitespace-nowrap"
                      >
                        {vibe}
                      </ClubArmoredBtn>
                    ))}
                  </div>
                )}
              </div>
            )}

            {enrichedProfiles.length === 0 ? (
              <div className={`rabtv-club-empty rounded-3xl border text-center ${tokens.panel}`}>
                <div
                  className="rabtv-club-empty-bg"
                  aria-hidden="true"
                  style={{ backgroundImage: `url(${IMG_COMM_EMPTY_STATE})` }}
                />
                <div className="rabtv-club-empty-scrim" aria-hidden="true" />
                <p className={`relative z-10 text-xs sm:text-sm ${tokens.muted}`}>
                  {profiles.length === 0 ? (
                    <>
                      No public movie buffs yet — switch to{" "}
                      <strong className="text-white">My Public Card</strong> to be
                      the first!
                    </>
                  ) : (
                    "No movie buffs match that search or vibe filter."
                  )}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {enrichedProfiles.map(({ prof, isMe, match }) => {
                  const profRank = getCinemaRank(
                    prof.moviesWatched + prof.showsWatched
                  );
                  const resolvedId = resolveCanonicalChatUserId(
                    prof.publicId,
                    prof.handle
                  );
                  const friendState = getFriendshipStatus(
                    chatNetworkDoc,
                    resolvedId,
                    prof.handle
                  );
                  const isFriend = friendState === "friends";

                  return (
                    <div
                      key={prof.publicId}
                      className={`rabtv-club-plate rounded-3xl border flex flex-col justify-between ${tokens.panel}`}
                    >
                      <div className="rabtv-club-9slice-card" aria-hidden="true" />
                      <div className="rabtv-club-plate-scrim" aria-hidden="true" />

                      <div className="relative z-10 flex flex-col justify-between gap-3.5 h-full text-left">
                        <div className="space-y-2.5">
                          {/* CLICKABLE USER NAME & AVATAR -> OPENS UNIFIED MEMBER ACTION HUB */}
                          <button
                            type="button"
                            disabled={isMe}
                            onClick={() =>
                              openMemberActionHub({
                                publicId: prof.publicId,
                                handle: prof.handle,
                                mascot: prof.mascot,
                                fullProfile: prof,
                              })
                            }
                            title={
                              isMe
                                ? "Your public card"
                                : `Click to chat, add friend, or watch later with ${prof.handle}`
                            }
                            className={`w-full flex items-center gap-3 text-left group ${
                              isMe ? "cursor-default" : "cursor-pointer"
                            }`}
                          >
                            <MascotAvatar
                              mascot={prof.mascot}
                              size="lg"
                              rounded="full"
                              className="h-12 w-12 shrink-0 overflow-hidden [&_img]:w-full [&_img]:h-full [&_img]:object-cover group-hover:scale-105 transition"
                              alt={prof.handle}
                            />
                            <div className="min-w-0 flex-1">
                              <h3 className="text-sm font-black text-white truncate group-hover:text-cyan-300 transition">
                                {prof.handle} {isMe ? "(You)" : isFriend ? "⭐" : "▾"}
                              </h3>
                              <div className="flex items-center flex-wrap gap-1 mt-0.5">
                                <span
                                  className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${tokens.badge}`}
                                >
                                  ✨ {prof.topGenreVibe}
                                </span>
                                {!isMe && (
                                  <span className="inline-block rounded-full border border-emerald-500/35 bg-emerald-950/75 px-2 py-0.5 text-[9.5px] font-extrabold text-emerald-300">
                                    {match.pct}% Match
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>

                          {prof.bio && (
                            <p className={`text-xs leading-relaxed ${tokens.muted}`}>
                              “{prof.bio}”
                            </p>
                          )}

                          <p className={`text-[11px] font-bold ${tokens.subMuted}`}>
                            {prof.moviesWatched} movies • {prof.showsWatched} shows •{" "}
                            <span className="text-white/90">{profRank.label}</span>
                          </p>

                          {match.sharedTitles.length > 0 && !isMe && (
                            <p className="text-[10px] font-bold text-emerald-300">
                              ✓ Shared watch:{" "}
                              {match.sharedTitles.slice(0, 2).join(", ")}
                            </p>
                          )}

                          {prof.showWatchedList && prof.recentWatched.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {prof.recentWatched.slice(0, 4).map((w) => (
                                <button
                                  key={`${w.mediaType}-${w.mediaId}`}
                                  type="button"
                                  onClick={() =>
                                    navigate({
                                      to: "/details",
                                      search: { id: w.mediaId, type: w.mediaType },
                                    })
                                  }
                                  className={`rounded-lg border px-2.5 py-1 text-[10px] font-bold hover:text-white cursor-pointer truncate max-w-[160px] ${tokens.sub} ${tokens.muted}`}
                                >
                                  {w.title}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        {!isMe && (
                          <div
                            className={`flex flex-wrap items-center gap-1.5 pt-3 border-t ${tokens.divider}`}
                          >
                            {chatVisible && (
                              <ClubArmoredBtn
                                variant="primary"
                                compact
                                onClick={() =>
                                  triggerOpenUserChat({
                                    targetUserId: resolvedId,
                                    targetUserName: prof.handle,
                                    targetMascot: prof.mascot,
                                  })
                                }
                                className="flex-1 py-2 text-[10.5px] whitespace-nowrap"
                              >
                                💬 Chat
                              </ClubArmoredBtn>
                            )}
                            <ClubArmoredBtn
                              variant={
                                isFriend || friendState === "incoming_pending"
                                  ? "active"
                                  : "idle"
                              }
                              compact
                              disabled={busy}
                              onClick={() =>
                                void handleToggleMessengerFriend(
                                  resolvedId,
                                  prof.handle,
                                  prof.mascot
                                )
                              }
                              className="py-2 text-[10.5px] whitespace-nowrap"
                            >
                              {isFriend
                                ? "✓ Friends"
                                : friendState === "outgoing_pending"
                                  ? "⏳ Sent"
                                  : friendState === "incoming_pending"
                                    ? "✓ Accept"
                                    : "+ Friend"}
                            </ClubArmoredBtn>
                            <ClubArmoredBtn
                              variant="idle"
                              compact
                              onClick={() => {
                                setInviteMovieSearch("");
                                setInviteTarget(prof);
                              }}
                              title="Pick a movie to watch together"
                              className="py-2 text-[10.5px] whitespace-nowrap"
                            >
                              🍿 Watch
                            </ClubArmoredBtn>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : activeTab === "buddies" ? (
          /* ================= TAB 3: ASYNC WATCH BUDDIES ================= */
          <div className="space-y-4">
            <ClubSectionBanner title="Watch Buddy Requests & Chats" />

            {threads.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-0.5">
                {(
                  [
                    { id: "all", label: `All (${threads.length})` },
                    {
                      id: "pending",
                      label: `Invites (${
                        threads.filter((t) => t.status === "pending").length
                      })`,
                    },
                    {
                      id: "active",
                      label: `Active Chats (${
                        threads.filter((t) => t.status === "accepted").length
                      })`,
                    },
                  ] as { id: BuddyFilter; label: string }[]
                ).map((f) => (
                  <ClubArmoredBtn
                    key={f.id}
                    variant={buddyFilter === f.id ? "active" : "idle"}
                    compact
                    onClick={() => setBuddyFilter(f.id)}
                    className="shrink-0 py-1.5 text-[11px] whitespace-nowrap"
                  >
                    {f.label}
                  </ClubArmoredBtn>
                ))}
              </div>
            )}

            {filteredThreads.length === 0 ? (
              <div className={`rabtv-club-empty rounded-3xl border text-center ${tokens.panel}`}>
                <div
                  className="rabtv-club-empty-bg"
                  aria-hidden="true"
                  style={{ backgroundImage: `url(${IMG_COMM_EMPTY_STATE})` }}
                />
                <div className="rabtv-club-empty-scrim" aria-hidden="true" />
                <div className="relative z-10 space-y-2">
                  <p className="text-sm sm:text-base font-black text-white">
                    {threads.length === 0
                      ? "No Watch Buddy threads yet!"
                      : "No threads in this filter."}
                  </p>
                  <p
                    className={`text-xs max-w-md mx-auto leading-relaxed ${tokens.muted}`}
                  >
                    Invite someone from{" "}
                    <strong className="text-white">Movie Buffs</strong> or any
                    movie&apos;s{" "}
                    <strong className="text-white">Community Reviews</strong>.
                    You each watch on your own time and trade spoiler-safe
                    thoughts here!
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                {/* Thread List */}
                <div className="space-y-3">
                  {filteredThreads.map((t) => {
                    const isIncoming = t.toId === identity.publicId;
                    const peerId = isIncoming ? t.fromId : t.toId;
                    const peerHandle = isIncoming ? t.fromHandle : t.toHandle;
                    const peerMascot = isIncoming ? t.fromMascot : t.toMascot;
                    const isSelected = activeThreadId === t.threadId;

                    return (
                      <div
                        key={t.threadId}
                        className={`rabtv-club-plate rounded-3xl border transition ${
                          isSelected
                            ? `${tokens.panel} ring-2 ring-white/30`
                            : tokens.panel
                        }`}
                      >
                        <div className="rabtv-club-9slice-card" aria-hidden="true" />
                        <div className="rabtv-club-plate-scrim" aria-hidden="true" />

                        <div className="relative z-10 space-y-3 text-left">
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                openMemberActionHub(
                                  {
                                    publicId: peerId,
                                    handle: peerHandle,
                                    mascot: peerMascot,
                                  },
                                  {
                                    mediaContext: {
                                      title: t.title,
                                      mediaId: t.mediaId,
                                      mediaType: t.mediaType,
                                    },
                                    featuredTitle: {
                                      mediaId: t.mediaId,
                                      mediaType: t.mediaType,
                                      title: t.title,
                                      posterPath: t.posterPath || null,
                                    },
                                  }
                                )
                              }
                              title={`Open Chat, Add Friend & Watch Later options for ${peerHandle}`}
                              className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
                            >
                              <MascotAvatar
                                mascot={peerMascot}
                                size="sm"
                                rounded="full"
                                className="h-9 w-9 shrink-0 overflow-hidden [&_img]:w-full [&_img]:h-full [&_img]:object-cover"
                                alt={peerHandle}
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-black text-white truncate">
                                  {t.title}
                                </p>
                                <p className={`text-[10px] truncate ${tokens.subMuted}`}>
                                  with{" "}
                                  <strong className={`${tokens.accent} group-hover:underline`}>
                                    {peerHandle} ▾
                                  </strong>{" "}
                                  •{" "}
                                  {t.status === "pending"
                                    ? isIncoming
                                      ? "Incoming Invite"
                                      : "Waiting for Reply"
                                    : `${t.messages.length} msgs`}
                                </p>
                              </div>
                            </button>

                            <ClubArmoredBtn
                              variant="idle"
                              compact
                              onClick={() =>
                                navigate({
                                  to: "/details",
                                  search: { id: t.mediaId, type: t.mediaType },
                                })
                              }
                              className="shrink-0 py-1.5 text-[10px] whitespace-nowrap"
                            >
                              Details
                            </ClubArmoredBtn>
                          </div>

                          {t.note && t.status === "pending" && (
                            <p className={`text-xs italic ${tokens.muted}`}>
                              “{t.note}”
                            </p>
                          )}

                          {t.status === "pending" && isIncoming ? (
                            <div className="grid grid-cols-3 gap-2">
                              <ClubArmoredBtn
                                variant="primary"
                                compact
                                disabled={busy}
                                onClick={() =>
                                  void handleBuddyResponse(t.threadId, "accept")
                                }
                                className="py-2 text-[11px] whitespace-nowrap"
                              >
                                Accept
                              </ClubArmoredBtn>
                              <ClubArmoredBtn
                                variant="idle"
                                compact
                                disabled={busy}
                                onClick={() =>
                                  void handleBuddyResponse(t.threadId, "decline")
                                }
                                className="py-2 text-[11px] whitespace-nowrap"
                              >
                                Decline
                              </ClubArmoredBtn>
                              <ClubArmoredBtn
                                variant="danger"
                                compact
                                disabled={busy}
                                onClick={() =>
                                  void handleBuddyResponse(t.threadId, "block")
                                }
                                className="py-2 text-[11px] whitespace-nowrap"
                              >
                                Block
                              </ClubArmoredBtn>
                            </div>
                          ) : t.status === "accepted" ? (
                            <div className="flex items-center gap-2">
                              <ClubArmoredBtn
                                variant="primary"
                                onClick={() => setActiveThreadId(t.threadId)}
                                className="flex-1 py-2 text-xs whitespace-nowrap"
                              >
                                Open Thread ({t.messages.length})
                              </ClubArmoredBtn>
                              {chatVisible && (
                                <ClubArmoredBtn
                                  variant="idle"
                                  compact
                                  onClick={() =>
                                    triggerOpenUserChat({
                                      targetUserId: resolveCanonicalChatUserId(
                                        peerId,
                                        peerHandle
                                      ),
                                      targetUserName: peerHandle,
                                      targetMascot: peerMascot,
                                      mediaContext: {
                                        title: t.title,
                                        mediaId: t.mediaId,
                                        mediaType: t.mediaType,
                                      },
                                    })
                                  }
                                  className="py-2 text-xs whitespace-nowrap shrink-0"
                                >
                                  💬 DM
                                </ClubArmoredBtn>
                              )}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Active Async Movie Discussion Pane */}
                {activeThread ? (
                  <div
                    className={`rabtv-club-plate rounded-3xl border min-h-[360px] flex flex-col justify-between ${tokens.panel}`}
                  >
                    <div className="rabtv-club-9slice-card" aria-hidden="true" />
                    <div className="rabtv-club-plate-scrim" aria-hidden="true" />

                    <div className="relative z-10 flex flex-col justify-between gap-3 flex-1 text-left">
                      <div
                        className={`flex items-center justify-between gap-2 pb-2.5 border-b ${tokens.divider}`}
                      >
                        <div className="min-w-0">
                          <h3 className="text-sm font-black text-white truncate">
                            {activeThread.title}
                          </h3>
                          <button
                            type="button"
                            onClick={() => {
                              const peerIsFrom =
                                activeThread.fromId !== identity.publicId;
                              openMemberActionHub(
                                {
                                  publicId: peerIsFrom
                                    ? activeThread.fromId
                                    : activeThread.toId,
                                  handle: peerIsFrom
                                    ? activeThread.fromHandle
                                    : activeThread.toHandle,
                                  mascot: peerIsFrom
                                    ? activeThread.fromMascot
                                    : activeThread.toMascot,
                                },
                                {
                                  mediaContext: {
                                    title: activeThread.title,
                                    mediaId: activeThread.mediaId,
                                    mediaType: activeThread.mediaType,
                                  },
                                }
                              );
                            }}
                            className={`text-[10.5px] font-bold hover:underline cursor-pointer ${tokens.accent}`}
                          >
                            Chat with{" "}
                            {activeThread.fromId === identity.publicId
                              ? activeThread.toHandle
                              : activeThread.fromHandle}{" "}
                            ▾
                          </button>
                        </div>
                        <ClubArmoredBtn
                          variant="primary"
                          compact
                          onClick={() =>
                            navigate({
                              to: "/player",
                              search: {
                                id: activeThread.mediaId,
                                type: activeThread.mediaType,
                                season: 1,
                                episode: 1,
                              },
                            })
                          }
                          className="shrink-0 py-1.5 text-[11px] whitespace-nowrap"
                        >
                          ▶ Watch
                        </ClubArmoredBtn>
                      </div>

                      <div className="flex-1 space-y-2 max-h-72 overflow-y-auto scrollbar-none pr-1">
                        {activeThread.messages.length === 0 ? (
                          <p
                            className={`text-xs text-center py-8 ${tokens.subMuted}`}
                          >
                            Watch on your own time and tap a quick reaction or
                            write a message below!
                          </p>
                        ) : (
                          activeThread.messages.map((m) => {
                            const mine = m.senderId === identity.publicId;
                            const hidden =
                              m.isSpoiler && !revealedSpoilers.has(m.msgId);
                            return (
                              <div
                                key={m.msgId}
                                className={`rounded-2xl border p-3 text-xs space-y-1 ${
                                  mine ? tokens.badge : tokens.sub
                                }`}
                              >
                                <div className="flex items-center justify-between text-[10px] opacity-80">
                                  <strong>{mine ? "You" : m.senderHandle}</strong>
                                  <span>{formatAgo(m.sentAt)}</span>
                                </div>
                                {hidden ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevealedSpoilers((prev) => {
                                        const n = new Set(prev);
                                        n.add(m.msgId);
                                        return n;
                                      })
                                    }
                                    className="underline font-bold cursor-pointer"
                                  >
                                    🙈 Spoiler blurred — tap to reveal
                                  </button>
                                ) : (
                                  <p className="text-white leading-relaxed">
                                    {m.text}
                                  </p>
                                )}
                              </div>
                            );
                          })
                        )}
                        <div ref={chatBottomRef} />
                      </div>

                      {/* One-Tap Quick Reactions (TV Remote Friendly) */}
                      <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pt-1">
                        {QUICK_CHAT_REACTIONS.map((rx) => (
                          <button
                            key={rx}
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleSendChatMsg(
                                null,
                                activeThread.threadId,
                                rx
                              )
                            }
                            className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold whitespace-nowrap cursor-pointer hover:text-white disabled:opacity-40 ${tokens.sub} ${tokens.muted}`}
                          >
                            {rx}
                          </button>
                        ))}
                      </div>

                      <form
                        onSubmit={(e) =>
                          void handleSendChatMsg(e, activeThread.threadId)
                        }
                        className={`space-y-2 pt-2.5 border-t ${tokens.divider}`}
                      >
                        <div className="flex items-center justify-between text-[10px]">
                          <label className="inline-flex items-center gap-1.5 font-bold cursor-pointer">
                            <input
                              type="checkbox"
                              checked={chatSpoiler}
                              onChange={(e) => setChatSpoiler(e.target.checked)}
                            />
                            <span>Blur as spoiler</span>
                          </label>
                          <span className={tokens.subMuted}>🛡️ Moderated</span>
                        </div>
                        <div className="flex gap-2">
                          <div className="rabtv-club-input-shell flex-1 rounded-xl">
                            <div
                              className="rabtv-club-9slice-input"
                              aria-hidden="true"
                            />
                            <div
                              className="rabtv-club-input-scrim"
                              aria-hidden="true"
                            />
                            <input
                              ref={chatInputRef}
                              type="text"
                              dir="ltr"
                              maxLength={360}
                              placeholder="Share your thoughts..."
                              style={{
                                direction: "ltr",
                                unicodeBidi: "plaintext",
                                textAlign: "left",
                              }}
                              className="rabtv-club-input-field h-10 text-xs font-bold placeholder-zinc-400"
                            />
                          </div>
                          <ClubArmoredBtn
                            type="submit"
                            variant="primary"
                            compact
                            disabled={busy}
                            className="h-10 text-xs shrink-0"
                          >
                            Send
                          </ClubArmoredBtn>
                        </div>
                      </form>
                    </div>
                  </div>
                ) : (
                  <div
                    className={`rabtv-club-empty rounded-3xl border min-h-[300px] flex items-center justify-center text-center ${tokens.panel}`}
                  >
                    <div
                      className="rabtv-club-empty-bg"
                      aria-hidden="true"
                      style={{ backgroundImage: `url(${IMG_COMM_EMPTY_STATE})` }}
                    />
                    <div className="rabtv-club-empty-scrim" aria-hidden="true" />
                    <p className={`relative z-10 text-xs sm:text-sm max-w-xs ${tokens.muted}`}>
                      Select an accepted Watch Buddy on the left to open your
                      async movie chat.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          /* ================= TAB 4: LATEST COMMUNITY REVIEWS ================= */
          <div className="space-y-4">
            <ClubSectionBanner title="Latest Community Reviews" />

            {/* Community Pulse + Search & Filter Bar */}
            {reviews.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <ClubInlineSearch
                    placeholder="Search reviews by movie, show, or member..."
                    onChange={setReviewSearch}
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`rounded-full border px-3 py-1.5 text-[11px] font-extrabold whitespace-nowrap ${tokens.badge}`}
                    >
                      ★ {reviewPulse.avg.toFixed(1)} / 10 Avg
                    </span>
                    <span className="rounded-full border border-emerald-500/35 bg-emerald-950/75 px-3 py-1.5 text-[11px] font-extrabold text-emerald-300 whitespace-nowrap">
                      👍 {reviewPulse.likedPct}% Liked
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "liked", label: "👍 Liked" },
                      { id: "disliked", label: "👎 Disliked" },
                      { id: "top", label: "★ 7+ / 10" },
                      { id: "movie", label: "Movies" },
                      { id: "tv", label: "TV Shows" },
                    ] as { id: ReviewFilter; label: string }[]
                  ).map((f) => (
                    <ClubArmoredBtn
                      key={f.id}
                      variant={reviewFilter === f.id ? "active" : "idle"}
                      compact
                      onClick={() => setReviewFilter(f.id)}
                      className="shrink-0 py-1.5 text-[10.5px] whitespace-nowrap"
                    >
                      {f.label}
                    </ClubArmoredBtn>
                  ))}
                </div>
              </div>
            )}

            {filteredReviews.length === 0 ? (
              <div className={`rabtv-club-empty rounded-3xl border text-center ${tokens.panel}`}>
                <div
                  className="rabtv-club-empty-bg"
                  aria-hidden="true"
                  style={{ backgroundImage: `url(${IMG_COMM_EMPTY_STATE})` }}
                />
                <div className="rabtv-club-empty-scrim" aria-hidden="true" />
                <p className={`relative z-10 text-xs sm:text-sm ${tokens.muted}`}>
                  {reviews.length === 0 ? (
                    <>
                      No reviews posted yet — open any movie or TV show and tap{" "}
                      <strong className="text-white">Rate & Reviews</strong>!
                    </>
                  ) : (
                    "No reviews match that filter."
                  )}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredReviews.map((rev) => {
                  const hidden =
                    rev.isSpoiler && !revealedSpoilers.has(rev.reviewId);
                  const isMine = rev.authorId === identity.publicId;
                  const resolvedAuthorId = resolveCanonicalChatUserId(
                    rev.authorId,
                    rev.authorHandle
                  );

                  const mediaKey = `${rev.mediaType}:${rev.mediaId}`;
                  const meta = reviewMediaMeta[mediaKey];
                  const fallbackPosterArt = rev.posterPath
                    ? getCachedArtworkSrcSync(
                        rev.posterPath.startsWith("http")
                          ? rev.posterPath
                          : `https://image.tmdb.org/t/p/w500${rev.posterPath}`
                      ) ||
                      (rev.posterPath.startsWith("http")
                        ? rev.posterPath
                        : `https://image.tmdb.org/t/p/w500${rev.posterPath}`)
                    : null;
                  const cardArtUrl = meta?.artUrl || fallbackPosterArt;
                  const ratingOutOf10 = Math.max(
                    1,
                    Math.min(10, Math.round(Number(rev.rating) || 0))
                  );

                  return (
                    <div
                      key={rev.reviewId}
                      className={`rabtv-club-plate rounded-3xl border text-left ${tokens.panel}`}
                    >
                      <div className="rabtv-club-9slice-card" aria-hidden="true" />
                      {cardArtUrl && (
                        <div
                          className="rabtv-club-review-art"
                          aria-hidden="true"
                          style={{ backgroundImage: `url(${cardArtUrl})` }}
                        />
                      )}
                      <div
                        className={
                          cardArtUrl
                            ? "rabtv-club-review-scrim"
                            : "rabtv-club-plate-scrim"
                        }
                        aria-hidden="true"
                      />

                      <div className="relative z-10 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1 space-y-1">
                            <Link
                              to="/details"
                              search={{ id: rev.mediaId, type: rev.mediaType }}
                              className="inline-flex items-center gap-1.5 text-sm sm:text-base font-black text-white hover:text-cyan-300 underline decoration-white/30 hover:decoration-cyan-300 underline-offset-2 truncate max-w-full drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]"
                              title={`Open ${rev.title} details page`}
                            >
                              <span className="truncate">{rev.title}</span>
                              <span className="text-[11px] shrink-0 opacity-80">↗</span>
                            </Link>

                            {/* Rich Movie / Show Metadata Strip (Year, Type, Runtime, Genres, TMDB Score) */}
                            <div className="flex items-center flex-wrap gap-1.5 text-[10px] font-bold text-zinc-200">
                              <span className="rounded bg-black/75 border border-white/15 px-1.5 py-0.5 uppercase tracking-wider text-white">
                                {rev.mediaType === "tv" ? "TV" : "Movie"}
                              </span>
                              {meta?.year && (
                                <span className="rounded bg-black/70 border border-white/15 px-1.5 py-0.5 tabular-nums">
                                  {meta.year}
                                </span>
                              )}
                              {meta?.runtimeLabel && (
                                <span className="rounded bg-black/70 border border-white/15 px-1.5 py-0.5">
                                  ⏱ {meta.runtimeLabel}
                                </span>
                              )}
                              {meta?.tmdbRating && (
                                <span className="rounded bg-black/70 border border-amber-400/35 px-1.5 py-0.5 text-amber-200">
                                  TMDB ★ {meta.tmdbRating}
                                </span>
                              )}
                              {meta?.genres && (
                                <span className="truncate max-w-[180px] text-zinc-300">
                                  {meta.genres}
                                </span>
                              )}
                            </div>
                          </div>

                          <div
                            className="shrink-0 flex flex-col items-end gap-0.5"
                            title={`Viewer rated ${ratingOutOf10} out of 10 stars`}
                          >
                            <span className="rounded-lg bg-amber-500/20 border border-amber-400/50 px-2 py-0.5 text-[11px] font-black text-amber-300 tabular-nums">
                              ★ {ratingOutOf10} / 10
                            </span>
                            <span className="text-[9px] tracking-tighter text-amber-400/90 leading-none">
                              {"★".repeat(ratingOutOf10)}
                              <span className="text-white/20">
                                {"★".repeat(Math.max(0, 10 - ratingOutOf10))}
                              </span>
                            </span>
                          </div>
                        </div>

                        {/* CLICKABLE REVIEWER NAME & AVATAR -> LAUNCHES UNIFIED MEMBER ACTION HUB */}
                        <div className="flex items-center gap-2 text-[11px] flex-wrap">
                          <button
                            type="button"
                            disabled={isMine}
                            onClick={() =>
                              openMemberActionHub(
                                {
                                  publicId: rev.authorId,
                                  handle: rev.authorHandle,
                                  mascot: rev.authorMascot,
                                },
                                {
                                  mediaContext: {
                                    title: rev.title,
                                    mediaId: rev.mediaId,
                                    mediaType: rev.mediaType,
                                    commentSnippet: rev.comment?.slice(0, 120),
                                  },
                                  featuredTitle: {
                                    mediaId: rev.mediaId,
                                    mediaType: rev.mediaType,
                                    title: rev.title,
                                    posterPath: rev.posterPath || null,
                                  },
                                }
                              )
                            }
                            title={
                              isMine
                                ? "Your review"
                                : `Click ${rev.authorHandle} to Chat, Add Friend, or Watch Later`
                            }
                            className={`inline-flex items-center gap-1.5 group ${
                              isMine ? "cursor-default" : "cursor-pointer"
                            }`}
                          >
                            <MascotAvatar
                              mascot={rev.authorMascot}
                              size="sm"
                              rounded="full"
                              className="h-6 w-6 shrink-0 overflow-hidden [&_img]:w-full [&_img]:h-full [&_img]:object-cover"
                              alt={rev.authorHandle}
                            />
                            <span
                              className={`font-extrabold ${tokens.accent} ${
                                isMine ? "" : "group-hover:underline"
                              }`}
                            >
                              {rev.authorHandle} {isMine ? "(You)" : "▾"}
                            </span>
                          </button>
                          <span className={tokens.subMuted}>
                            • {formatAgo(rev.updatedAt)}
                          </span>
                          <span
                            className={`ml-auto rounded-full border px-2 py-0.5 text-[9.5px] font-extrabold ${
                              rev.liked
                                ? "bg-emerald-950/75 border-emerald-500/40 text-emerald-300"
                                : "bg-red-950/75 border-red-500/40 text-red-300"
                            }`}
                          >
                            {rev.liked ? "👍 Liked" : "👎 Disliked"}
                          </span>
                        </div>

                        {rev.comment &&
                          (hidden ? (
                            <ClubArmoredBtn
                              variant="idle"
                              onClick={() =>
                                setRevealedSpoilers((prev) => {
                                  const n = new Set(prev);
                                  n.add(rev.reviewId);
                                  return n;
                                })
                              }
                              className="w-full py-2 text-[11px]"
                            >
                              🙈 Spoiler — Tap to Reveal
                            </ClubArmoredBtn>
                          ) : (
                            <p className={`text-xs leading-relaxed ${tokens.muted}`}>
                              {rev.comment}
                            </p>
                          ))}

                        {/* Direct Watch, Watch Later & Messenger Social Actions */}
                        <div
                          className={`flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t ${tokens.divider}`}
                        >
                          <div className="flex items-center gap-1.5">
                            <ClubArmoredBtn
                              variant="primary"
                              compact
                              onClick={() =>
                                navigate({
                                  to: "/player",
                                  search: {
                                    id: rev.mediaId,
                                    type: rev.mediaType,
                                    season: 1,
                                    episode: 1,
                                  },
                                })
                              }
                              className="py-1.5 text-[10.5px] whitespace-nowrap"
                            >
                              ▶ Watch
                            </ClubArmoredBtn>
                            <ClubArmoredBtn
                              variant="idle"
                              compact
                              onClick={() => {
                                const added = saveTitleToMyWatchLater({
                                  mediaId: rev.mediaId,
                                  mediaType: rev.mediaType,
                                  title: rev.title,
                                  posterPath: rev.posterPath || null,
                                });
                                showToast(
                                  true,
                                  added
                                    ? `🔖 Saved "${rev.title}" to Watch Later!`
                                    : `"${rev.title}" is already in your Watch Later list.`
                                );
                              }}
                              title="Save to Watch Later (My List)"
                              className="py-1.5 text-[10.5px] whitespace-nowrap"
                            >
                              🔖 Later
                            </ClubArmoredBtn>
                          </div>

                          <div className="flex items-center gap-1.5">
                            {!isMine && (
                              <>
                                {chatVisible && (
                                  <ClubArmoredBtn
                                    variant="active"
                                    compact
                                    onClick={() =>
                                      triggerOpenUserChat({
                                        targetUserId: resolvedAuthorId,
                                        targetUserName: rev.authorHandle,
                                        targetMascot: rev.authorMascot,
                                        mediaContext: {
                                          title: rev.title,
                                          mediaId: rev.mediaId,
                                          mediaType: rev.mediaType,
                                          commentSnippet: rev.comment?.slice(0, 120),
                                        },
                                      })
                                    }
                                    className="py-1.5 text-[10.5px] whitespace-nowrap"
                                  >
                                    💬 Chat
                                  </ClubArmoredBtn>
                                )}
                                <ClubArmoredBtn
                                  variant="danger"
                                  compact
                                  onClick={async () => {
                                    const r = await reportCommunityItem(
                                      "review",
                                      rev.reviewId
                                    );
                                    showToast(
                                      r.ok,
                                      r.ok
                                        ? "🚩 Review reported."
                                        : r.error || "Failed."
                                    );
                                  }}
                                  title="Report review"
                                  ariaLabel="Report review"
                                  className="py-1.5 text-[10.5px]"
                                >
                                  🚩
                                </ClubArmoredBtn>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* UNIFIED CLICKABLE MEMBER ACTION HUB MODAL (Chat + Add Friend + Watch Later + Watch Together + Block/Report) */}
      {memberActionTarget && (
        <div
          className="rabtv-vidsrc-protected fixed inset-0 z-50 flex items-center justify-center bg-black/84 p-3 sm:p-4 backdrop-blur-md"
          onClick={() => setMemberActionTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`rabtv-club-plate w-full max-w-md max-h-[88dvh] overflow-y-auto scrollbar-none rounded-3xl border text-left ${tokens.panel}`}
          >
            <div className="rabtv-club-9slice-card" aria-hidden="true" />
            <div className="rabtv-club-plate-scrim" aria-hidden="true" />

            <div className="relative z-10 space-y-4">
              {/* Member Identity Header */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <MascotAvatar
                    mascot={memberActionTarget.profile.mascot}
                    size="lg"
                    rounded="full"
                    className="h-14 w-14 shrink-0 border-2 border-white/20 overflow-hidden [&_img]:w-full [&_img]:h-full [&_img]:object-cover"
                    alt={memberActionTarget.profile.handle}
                  />
                  <div className="min-w-0">
                    <h3 className="text-base font-black text-white truncate">
                      {memberActionTarget.profile.handle}
                    </h3>
                    <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${tokens.badge}`}
                      >
                        ✨ {memberActionTarget.profile.topGenreVibe || "Movie Buff"}
                      </span>
                      {targetMatch && (
                        <span className="rounded-full border border-emerald-500/35 bg-emerald-950/75 px-2 py-0.5 text-[9.5px] font-extrabold text-emerald-300">
                          {targetMatch.pct}% Taste Match
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <ClubArmoredBtn
                  variant="idle"
                  compact
                  onClick={() => setMemberActionTarget(null)}
                  ariaLabel="Close member actions"
                  className="h-8 w-8 rounded-full text-xs shrink-0"
                >
                  ✕
                </ClubArmoredBtn>
              </div>

              {/* Bio & Stats */}
              {memberActionTarget.profile.bio && (
                <p className={`text-xs leading-relaxed italic ${tokens.muted}`}>
                  “{memberActionTarget.profile.bio}”
                </p>
              )}
              {(memberActionTarget.profile.moviesWatched > 0 ||
                memberActionTarget.profile.showsWatched > 0) && (
                <div className="grid grid-cols-2 gap-2 text-center">
                  <div className="rounded-xl border border-white/12 bg-black/70 py-2 px-2">
                    <span className={`block text-[9.5px] uppercase font-bold ${tokens.subMuted}`}>
                      Movies Watched
                    </span>
                    <strong className={`text-base font-black ${tokens.accent}`}>
                      {memberActionTarget.profile.moviesWatched}
                    </strong>
                  </div>
                  <div className="rounded-xl border border-white/12 bg-black/70 py-2 px-2">
                    <span className={`block text-[9.5px] uppercase font-bold ${tokens.subMuted}`}>
                      Shows Watched
                    </span>
                    <strong className={`text-base font-black ${tokens.accent}`}>
                      {memberActionTarget.profile.showsWatched}
                    </strong>
                  </div>
                </div>
              )}

              {/* Primary Movie Club & Messenger Actions */}
              <div className="grid grid-cols-2 gap-2">
                {chatVisible && (
                  <ClubArmoredBtn
                    variant="primary"
                    onClick={() => {
                      const t = memberActionTarget;
                      setMemberActionTarget(null);
                      triggerOpenUserChat({
                        targetUserId: t.resolvedChatUserId,
                        targetUserName: t.profile.handle,
                        targetMascot: t.profile.mascot,
                        mediaContext: t.mediaContext,
                      });
                    }}
                    className="py-2.5 text-xs whitespace-nowrap"
                  >
                    💬 Launch Chat
                  </ClubArmoredBtn>
                )}

                {(() => {
                  const hubFStatus = getFriendshipStatus(
                    chatNetworkDoc,
                    memberActionTarget.resolvedChatUserId,
                    memberActionTarget.profile.handle
                  );
                  return (
                    <ClubArmoredBtn
                      variant={
                        hubFStatus === "friends" || hubFStatus === "incoming_pending"
                          ? "active"
                          : "idle"
                      }
                      disabled={busy}
                      onClick={() =>
                        void handleToggleMessengerFriend(
                          memberActionTarget.resolvedChatUserId,
                          memberActionTarget.profile.handle,
                          memberActionTarget.profile.mascot
                        )
                      }
                      className="py-2.5 text-xs whitespace-nowrap"
                    >
                      {hubFStatus === "friends"
                        ? "✓ Friends (Remove)"
                        : hubFStatus === "outgoing_pending"
                          ? "⏳ Request Sent"
                          : hubFStatus === "incoming_pending"
                            ? "✓ Accept Friend"
                            : "+ Add Friend"}
                    </ClubArmoredBtn>
                  );
                })()}

                <ClubArmoredBtn
                  variant="idle"
                  onClick={() => {
                    const prof = memberActionTarget.profile;
                    setMemberActionTarget(null);
                    setInviteMovieSearch("");
                    setInviteTarget(prof);
                  }}
                  className="py-2.5 text-xs whitespace-nowrap col-span-2"
                >
                  🤝 Watch Together (Pick Movie Club Title)
                </ClubArmoredBtn>
              </div>

              {/* Save Featured Review Movie to Watch Later */}
              {memberActionTarget.featuredTitle && (
                <div className="rounded-2xl border border-amber-400/35 bg-black/70 p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="block text-[9.5px] font-black uppercase tracking-wider text-amber-300">
                      Featured Title
                    </span>
                    <p className="text-xs font-extrabold text-white truncate">
                      {memberActionTarget.featuredTitle.title}
                    </p>
                  </div>
                  <ClubArmoredBtn
                    variant="active"
                    compact
                    onClick={() => {
                      const ft = memberActionTarget.featuredTitle!;
                      const added = saveTitleToMyWatchLater(ft);
                      showToast(
                        true,
                        added
                          ? `🔖 Saved "${ft.title}" to Watch Later!`
                          : `"${ft.title}" is already in Watch Later.`
                      );
                    }}
                    className="py-1.5 text-[10.5px] shrink-0 whitespace-nowrap"
                  >
                    🔖 Watch Later
                  </ClubArmoredBtn>
                </div>
              )}

              {/* Quick Watch Later Movie Night Invite straight into Messenger */}
              {chatVisible && (
                <div className="rounded-2xl border border-white/12 bg-black/65 p-3 space-y-2">
                  <p className="text-[10.5px] font-black uppercase tracking-wider text-cyan-300">
                    🍿 Invite {memberActionTarget.profile.handle} to Watch Later
                  </p>
                  <div className="flex gap-2">
                    <div className="rabtv-club-input-shell flex-1 rounded-xl">
                      <div className="rabtv-club-9slice-input" aria-hidden="true" />
                      <div className="rabtv-club-input-scrim" aria-hidden="true" />
                      <input
                        type="text"
                        dir="ltr"
                        maxLength={80}
                        value={watchLaterInviteTitle}
                        onChange={(e) => setWatchLaterInviteTitle(e.target.value)}
                        placeholder="Movie or show to watch later..."
                        className="rabtv-club-input-field h-10 text-xs font-bold placeholder-zinc-400"
                      />
                    </div>
                    <ClubArmoredBtn
                      variant="primary"
                      compact
                      disabled={watchLaterInviteBusy || !watchLaterInviteTitle.trim()}
                      onClick={() =>
                        void handleSendWatchLaterMessengerInvite(memberActionTarget)
                      }
                      className="h-10 text-[11px] shrink-0"
                    >
                      {watchLaterInviteBusy ? "..." : "Invite"}
                    </ClubArmoredBtn>
                  </div>
                </div>
              )}

              {/* Member's Recently Watched Shelf with 1-Tap Open or Save to Watch Later */}
              {memberActionTarget.profile.showWatchedList &&
                memberActionTarget.profile.recentWatched.length > 0 && (
                  <div className="space-y-2">
                    <span
                      className={`block text-[10px] font-extrabold uppercase tracking-wider ${tokens.subMuted}`}
                    >
                      Recently Watched (Tap 🔖 to Save to Watch Later)
                    </span>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto scrollbar-none">
                      {memberActionTarget.profile.recentWatched.slice(0, 6).map((w) => (
                        <div
                          key={`hub-${w.mediaType}-${w.mediaId}`}
                          className="flex items-center justify-between gap-2 rounded-xl border border-white/12 bg-black/70 px-3 py-1.5"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setMemberActionTarget(null);
                              navigate({
                                to: "/details",
                                search: { id: w.mediaId, type: w.mediaType },
                              });
                            }}
                            className="text-xs font-bold text-white hover:text-cyan-300 truncate text-left flex-1 cursor-pointer"
                          >
                            🎬 {w.title}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const added = saveTitleToMyWatchLater({
                                mediaId: w.mediaId,
                                mediaType: w.mediaType,
                                title: w.title,
                                posterPath: w.posterPath || null,
                              });
                              showToast(
                                true,
                                added
                                  ? `🔖 Saved "${w.title}" to Watch Later!`
                                  : `"${w.title}" is already in Watch Later.`
                              );
                            }}
                            className="rounded-lg border border-amber-400/45 bg-amber-950/60 hover:bg-amber-600 px-2 py-1 text-[10px] font-black text-amber-200 hover:text-white cursor-pointer shrink-0"
                          >
                            🔖 Later
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* Safety Controls (Synced across Movie Club & Messenger) */}
              <div className={`grid grid-cols-2 gap-2 pt-2 border-t ${tokens.divider}`}>
                <ClubArmoredBtn
                  variant="danger"
                  compact
                  onClick={async () => {
                    const r = await reportCommunityItem(
                      "profile",
                      memberActionTarget.profile.publicId
                    );
                    showToast(
                      r.ok,
                      r.ok ? "🚩 Profile reported." : r.error || "Failed."
                    );
                  }}
                  className="py-2 text-[11px]"
                >
                  🚩 Report User
                </ClubArmoredBtn>
                <ClubArmoredBtn
                  variant="danger"
                  compact
                  onClick={() => {
                    const t = memberActionTarget;
                    blockCommunityUser(t.profile.publicId);
                    void blockChatUserImmediately(t.resolvedChatUserId);
                    setMemberActionTarget(null);
                    showToast(
                      true,
                      `🚫 Blocked ${t.profile.handle} in Movie Club & Messenger.`
                    );
                  }}
                  className="py-2 text-[11px]"
                >
                  🚫 Block Everywhere
                </ClubArmoredBtn>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Watch Buddy Movie Picker Modal */}
      {inviteTarget && (
        <div
          className="rabtv-vidsrc-protected fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4 backdrop-blur-md"
          onClick={() => setInviteTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`rabtv-club-plate w-full max-w-md max-h-[86dvh] overflow-y-auto scrollbar-none rounded-3xl border text-left ${tokens.panel}`}
          >
            <div className="rabtv-club-9slice-card" aria-hidden="true" />
            <div className="rabtv-club-plate-scrim" aria-hidden="true" />

            <div className="relative z-10 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-black text-white truncate">
                  Watch Together • {inviteTarget.handle}
                </h3>
                <ClubArmoredBtn
                  variant="idle"
                  compact
                  onClick={() => setInviteTarget(null)}
                  ariaLabel="Close Watch Together modal"
                  className="h-8 w-8 rounded-full text-xs shrink-0"
                >
                  ✕
                </ClubArmoredBtn>
              </div>

              {/* Optional Invite Note + Quick Note Chips */}
              <div className="space-y-2">
                <div className="rabtv-club-input-shell rounded-xl">
                  <div className="rabtv-club-9slice-input" aria-hidden="true" />
                  <div className="rabtv-club-input-scrim" aria-hidden="true" />
                  <input
                    ref={inviteNoteRef}
                    type="text"
                    dir="ltr"
                    maxLength={160}
                    placeholder="Optional note..."
                    style={{
                      direction: "ltr",
                      unicodeBidi: "plaintext",
                      textAlign: "left",
                    }}
                    className="rabtv-club-input-field h-10 text-xs font-bold placeholder-zinc-400"
                  />
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
                  {QUICK_INVITE_NOTES.map((note) => (
                    <button
                      key={note}
                      type="button"
                      onClick={() => {
                        if (inviteNoteRef.current) {
                          inviteNoteRef.current.value = note;
                        }
                      }}
                      className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold whitespace-nowrap cursor-pointer hover:text-white ${tokens.sub} ${tokens.muted}`}
                    >
                      + {note}
                    </button>
                  ))}
                </div>
              </div>

              {/* Movie Picker with Instant Search */}
              <div className="space-y-2">
                <span
                  className={`block text-[10px] font-extrabold uppercase tracking-wider ${tokens.subMuted}`}
                >
                  Pick a Title to Discuss
                </span>

                <ClubInlineSearch
                  placeholder="Filter titles..."
                  onChange={setInviteMovieSearch}
                />

                {inviteCandidateMovies.length === 0 ? (
                  <p className={`text-xs leading-relaxed ${tokens.subMuted}`}>
                    Open any movie or show page and tap{" "}
                    <strong className="text-white">
                      Rate & Reviews → Watch Together
                    </strong>{" "}
                    to invite {inviteTarget.handle} to that title!
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-52 overflow-y-auto scrollbar-none pt-1">
                    {inviteCandidateMovies.map((movie) => (
                      <button
                        key={`${movie.mediaType}-${movie.mediaId}`}
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleSendInviteForMovie(inviteTarget, movie)
                        }
                        className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-bold cursor-pointer transition ${tokens.btnSecondary}`}
                      >
                        <span className="truncate">{movie.title}</span>
                        <span className="text-[10px] font-extrabold shrink-0">
                          Invite →
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}