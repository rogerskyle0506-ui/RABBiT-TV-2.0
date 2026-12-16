// src/components/sidebar.tsx
import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import { Link } from "@tanstack/react-router";
import { AdminPanel } from "@/components/AdminPanel";
import {
  ADMIN_STORE_UPDATED_EVENT,
  getCachedBrandingConfig,
  type BrandingAndFlagsConfig,
} from "@/lib/admin-store";
import { ReferralModal } from "@/components/ReferralModal";
import { AdminAccountManagerModal } from "@/components/AdminAccountManagerModal";
import { ModeratorControlModal } from "@/components/ModeratorControlModal";
import {
  syncMySocialGovernance,
  isCurrentUserScopedModeratorOnly,
  SOCIAL_GOVERNANCE_UPDATED_EVENT,
} from "@/lib/social-governance";
import {
  triggerOpenAdminUnifiedInbox,
  triggerOpenTrialUpgradeChat,
  fetchActivationThreads,
} from "@/lib/activation-chat";
import {
  triggerOpenAdminTrialsModal,
  fetchTrialMonitorReport,
} from "@/lib/trial-monitor";
import {
  isUserChatAllowed,
  isUserChatLauncherVisible,
} from "@/lib/chat-moderation";
import {
  getCloudSyncStatus,
  getActiveCloudSyncAccountKey,
  setCustomCloudSyncHandle,
  triggerManualCloudSyncNow,
  CLOUD_SYNC_UPDATED_EVENT,
  type CloudSyncStatus,
} from "@/lib/cloud-profile-sync";
import {
  triggerOpenUserChat,
  fetchUserChatNetwork,
  countUnreadUserMessages,
  fetchChatReportsForAdmin,
} from "@/lib/user-chat-service";
import {
  SIDEBAR_SECTION_EVENT,
  triggerRabbitWalkthrough,
} from "@/components/InteractiveWalkthrough";
import { triggerOpenTosModal } from "@/components/TermsOfServiceModal";
import { TIMEOUT_OPTIONS } from "@/components/Screensaver";
import { bgAudio, RADIO_STATIONS } from "@/lib/background-audio";
import {
  triggerOpenProfileSwitcher,
  snapshotActiveProfile,
} from "@/lib/profiles";
import {
  getActiveMascotBadge,
  setActiveMascotBadge,
  getAllCustomMascotBadges,
  EMOJI_MASCOT_BADGES,
  MASCOT_UPDATED_EVENT,
  syncRemoteMascotBadges,
  type MascotBadgeOption,
} from "@/lib/mascots";
import { MascotAvatar } from "@/components/MascotAvatar";
import { SplashIntroSelector } from "@/components/SplashIntroSelector";
import { resolveRepoAsset } from "@/lib/assets";
import { sendPermanentActivationAlert } from "@/lib/report";
import {
  isGistConfigured,
  readGistJsonFile,
  patchGistFilesSerialized,
  runSerializedGistTransaction,
} from "@/lib/gist-client";
import { checkForAppUpdates } from "@/lib/updater";
import { getPlatformCapabilities } from "@/lib/platform-runtime";
import {
  triggerDeviceCastPicker,
  stopCastMode,
  getCastState,
  CAST_STATE_UPDATED_EVENT,
} from "@/lib/device-cast";
import {
  getDeviceVaultStats,
  requestDeviceStoragePermission,
  DEVICE_VAULT_UPDATED_EVENT,
} from "@/lib/device-vault";
import {
  syncTmdbCatalogToDevice,
  getTmdbCatalogSyncStatus,
  TMDB_CATALOG_SYNCED_EVENT,
} from "@/lib/tmdb-catalog-sync";
import {
  SUPPORTED_APP_LANGUAGES,
  APP_LANGUAGE_UPDATED_EVENT,
  REGION_PROFILE_UPDATED_EVENT,
  getSavedAppLanguagePreference,
  getEffectiveAppLanguage,
  getDeviceLanguageCode,
  getLanguageDisplayLabel,
  setAppLanguagePreference,
  revertAppToEnglish,
  syncRegionProfileFromGlobalFeed,
  resetRegionalSuiteToDefault,
} from "@/lib/auto-translate";
import {
  getHolidayPreviewOverride,
  setHolidayPreviewOverride,
  getAllHolidayOptions,
  type HolidayOverrideMode,
} from "@/lib/holiday-theme";
import {
  MIN_CONFIRMED_REFERRALS,
  PAYOUT_PER_EXTRA_REFERRAL_CAD,
} from "@/lib/referrals";
import {
  CardSize,
  StreamQuality,
  AppTheme,
  HistoryScale,
  RamMode,
  GlowIntensity,
  TextScale,
  CursorStyle,
  SleepTimerMinutes,
  TvOverscanPercent,
  ClockFormat,
  SubtitleSettings,
  PosterShape,
  PosterCardStyle,
  PosterInfoLayout,
  GreetingStyle,
  StartupTab,
  StorageHealthReport,
  DISCLAIMER_ACCEPTED_KEY,
  MAX_FAVORITE_CHANNELS,
  SLEEP_TIMER_OPTIONS,
  TV_OVERSCAN_OPTIONS,
  GLOW_INTENSITY_OPTIONS,
  POSTER_SHAPE_OPTIONS,
  POSTER_CARD_STYLE_OPTIONS,
  POSTER_INFO_LAYOUT_OPTIONS,
  GREETING_STYLE_OPTIONS,
  CURSOR_STYLE_OPTIONS,
  STARTUP_TAB_OPTIONS,
  saveStreamQuality,
  getSavedUserAge,
  saveUserAge,
  isValidAgeLockPin,
  verifyAgeLockPin,
  saveAgeLockPinSecure,
  getPinLockoutState,
  recordPinFailure,
  resetPinFailures,
  getKidsModeLocked,
  setKidsModeLocked,
  getRamMode,
  setRamMode,
  getDataSaverMode,
  setDataSaverMode,
  getAutoPlayNext,
  setAutoPlayNext,
  getGlowIntensity,
  setGlowIntensity,
  getDefaultPlayerVolume,
  setDefaultPlayerVolume,
  getPosterShape,
  setPosterShape,
  getPosterCardStyle,
  setPosterCardStyle,
  getPosterInfoLayout,
  setPosterInfoLayout,
  getShowPosterBadges,
  setShowPosterBadges,
  getSavedScreensaverTimeout,
  saveScreensaverTimeout,
  getSleepTimerMinutes,
  setSleepTimerMinutes,
  getClockFormat,
  setClockFormat,
  getTextScale,
  setTextScale,
  getHighContrastFocus,
  setHighContrastFocus,
  getReducedMotion,
  setReducedMotion,
  getUiClickSounds,
  setUiClickSounds,
  getCursorStyle,
  setCursorStyle,
  getTvOverscan,
  setTvOverscan,
  getSubtitleSettings,
  saveSubtitleSettings,
  getSeniorEasyMode,
  applySeniorEasyPreset,
  getGreetingStyle,
  setGreetingStyle,
  getWarmEyeCare,
  setWarmEyeCare,
  getStartupTab,
  setStartupTab,
  getShowCornerClock,
  setShowCornerClock,
  getFavoriteChannelIds,
  getStorageHealth,
  purgeOldTmdbCaches,
  resetVisualSettings,
  exportAllSettingsSnapshot,
  importSettingsSnapshot,
  getOrCreateDeviceId,
} from "@/lib/settings";

export type { RamMode };

const HEART_DANCE_DEFAULT_MIGRATED_KEY = "rabtv_heart_dance_default_v2";
const DEFAULT_RADIO_VOLUME = 0.25;

export const globalFeedOptions = [
  "All (Default)",
  "Canada (All)",
  "British",
  "Australian",
  "English",
  "Russian",
  "Ukrainian",
  "Spanish",
  "French",
  "German",
  "Portuguese",
  "Italian",
  "Hungarian",
  "Polish",
  "Dutch",
  "Turkish",
  "Arabic / Islamic",
  "Hindi / Indian",
  "Punjabi",
  "Tagalog / Filipino",
  "Chinese",
  "Japanese",
  "Korean",
  "Vietnamese",
  "Greek",
  "Romanian",
  "Swedish",
  "Hebrew",
  "Urdu",
] as const;

export type GlobalFeedOption = (typeof globalFeedOptions)[number];

const GLOBAL_FEED_BADGE_ICON: Record<GlobalFeedOption, string> = {
  "All (Default)": "🌐",
  "Canada (All)": "🇨🇦",
  "British": "🇬🇧",
  "Australian": "🇦🇺",
  "English": "🇺🇸",
  "Russian": "🇷🇺",
  "Ukrainian": "🇺🇦",
  "Spanish": "🇪🇸",
  "French": "🇫🇷",
  "German": "🇩🇪",
  "Portuguese": "🇧🇷",
  "Italian": "🇮🇹",
  "Hungarian": "🇭🇺",
  "Polish": "🇵🇱",
  "Dutch": "🇳🇱",
  "Turkish": "🇹🇷",
  "Arabic / Islamic": "🇸🇦",
  "Hindi / Indian": "🇮🇳",
  "Punjabi": "🇮🇳",
  "Tagalog / Filipino": "🇵🇭",
  "Chinese": "🇨🇳",
  "Japanese": "🇯🇵",
  "Korean": "🇰🇷",
  "Vietnamese": "🇻🇳",
  "Greek": "🇬🇷",
  "Romanian": "🇷🇴",
  "Swedish": "🇸🇪",
  "Hebrew": "🇮🇱",
  "Urdu": "🇵🇰",
};

function splitLeadingBadgeAndText(
  raw: string,
  fallbackBadge = "🌐"
): { badge: string; text: string } {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return { badge: fallbackBadge, text: "" };
  const spaceIdx = trimmed.indexOf(" ");
  if (spaceIdx > 0 && spaceIdx <= 8) {
    const first = trimmed.slice(0, spaceIdx);
    // Treat leading token as a flag/emoji badge if it contains non-ASCII symbols
    if (/[^ - ]/.test(first)) {
      return {
        badge: first,
        text: trimmed.slice(spaceIdx + 1).trim(),
      };
    }
  }
  return { badge: fallbackBadge, text: trimmed };
}

function formatCompactThemeLabel(themeId: AppTheme, fallback: string): string {
  switch (themeId) {
    case "violet":
      return "🟣 Violet";
    case "red":
      return "🔴 Red";
    case "midnight":
      return "🔵 Midnight";
    case "emerald":
      return "🟢 Emerald";
    case "amber":
      return "🟠 Amber";
    case "cyan":
      return "🔷 Cyan";
    default:
      return fallback;
  }
}

// Unified Punk-Neon Console Assets (Physically Bundled into APK via @/lib/assets — Zero Network Wait)
const RABBIT_PILL_ACTIVE = resolveRepoAsset(
  "rabbit-tv-pill-active-crimson.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-active-crimson.jpg"
);
const RABBIT_PILL_INACTIVE = resolveRepoAsset(
  "rabbit-tv-pill-inactive-dark.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-inactive-dark.jpg"
);
const RABBIT_DRAWER_FRAME = resolveRepoAsset(
  "rabbit-tv-community-card-frame.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-community-card-frame.jpg"
);
const RABBIT_SUBPANEL_BG = resolveRepoAsset(
  "rabbit-tv-details-panel-background.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-details-panel-background.jpg"
);
const RABBIT_STAT_CARD_BG = resolveRepoAsset(
  "rabbit-tv-stat-card-background.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-stat-card-background.jpg"
);
const RABBIT_ACTION_BTN_IDLE = resolveRepoAsset(
  "rabbit-tv-button-action-secondary.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-action-secondary.jpg"
);
const RABBIT_ACTION_BTN_PRIMARY = resolveRepoAsset(
  "rabbit-tv-button-play-primary.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-play-primary.jpg"
);
const RABBIT_DROPDOWN_BG = resolveRepoAsset(
  "rabbit-tv-search-dropdown-trigger-idle.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-dropdown-trigger-idle.jpg"
);
const RABBIT_DIVIDER = resolveRepoAsset(
  "rabbit-divider.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/main/assets/rabbit-divider.jpg"
);

// Module-level throttled cache so reopening the sidebar is instant (0 network stall!)
const SIDEBAR_POLL_COOLDOWN_MS = 60_000;
const SIDEBAR_MASCOT_SYNC_COOLDOWN_MS = 180_000;
let sidebarLastNetworkPollAt = 0;
let sidebarLastMascotSyncAt = 0;
let sidebarAssetsPreloaded = false;
let sidebarCachedBadges = {
  unreadUserChatCount: 0,
  adminUnreadChats: 0,
  adminOpenChatReports: 0,
  adminActiveTrials: 0,
  adminFlaggedTrials: 0,
};

function preloadCoreSidebarAssetsOnce(): void {
  if (sidebarAssetsPreloaded || typeof window === "undefined") return;
  sidebarAssetsPreloaded = true;
  const urls = [
    RABBIT_DRAWER_FRAME,
    RABBIT_PILL_INACTIVE,
    RABBIT_PILL_ACTIVE,
    RABBIT_STAT_CARD_BG,
    RABBIT_ACTION_BTN_IDLE,
    RABBIT_SUBPANEL_BG,
  ];
  for (const url of urls) {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
  }
}

const DEFAULT_STORAGE_HEALTH: StorageHealthReport = {
  usedKB: 0,
  maxEstimatedKB: 5120,
  percentUsed: 0,
  cacheEntriesCount: 0,
  status: "healthy",
};

/**
 * Finds "Heart Dance" inside the "2000s" category of RADIO_STATIONS.
 */
export function getDefaultHeartDanceStationUrl(): string {
  const stations2000s =
    RADIO_STATIONS["2000s"] ||
    RADIO_STATIONS["2000's"] ||
    RADIO_STATIONS["00s"] ||
    [];

  const exactIn2000s = stations2000s.find((s) => {
    const n = s.name.toLowerCase();
    return n.includes("heart dance") || n.includes("heartdance");
  });
  if (exactIn2000s?.url) return exactIn2000s.url;

  const heartIn2000s = stations2000s.find((s) =>
    s.name.toLowerCase().includes("heart")
  );
  if (heartIn2000s?.url) return heartIn2000s.url;

  for (const list of Object.values(RADIO_STATIONS)) {
    const match = list.find((s) => {
      const n = s.name.toLowerCase();
      return n.includes("heart dance") || n.includes("heartdance");
    });
    if (match?.url) return match.url;
  }

  if (stations2000s[0]?.url) return stations2000s[0].url;
  return RADIO_STATIONS["80s"]?.[0]?.url || "";
}

// Backwards-compatible alias used by __root.tsx
export const getDefaultHeartbeatStationUrl = getDefaultHeartDanceStationUrl;

export interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  appTheme: AppTheme;
  cardSize: CardSize;
  streamQuality: StreamQuality;
  helpfulMouse: boolean;
  historyOverscale: HistoryScale;
  largeButtons: boolean;
  savedProfileName: string;
  setSavedProfileName: (name: string) => void;
  userAgeInput: string;
  setUserAgeInput: (age: string) => void;
  profileNameInput: string;
  setProfileNameInput: (name: string) => void;
  isAdmin: boolean;
  isTrialActive: boolean;
  setIsTrialActive: (active: boolean) => void;
  trialDaysRemaining: number;
  bgMusicState: string;
  onBackgroundAudioToggle: (state: string) => void;
  onThemeChange: (theme: AppTheme) => void;
  onSizeChange: (size: CardSize) => void;
  onMouseToggle: (enabled: boolean) => void;
  onHistoryOverscaleChange: (scale: HistoryScale) => void;
  onLargeButtonsToggle: (enabled: boolean) => void;
  onOpenBugModal: () => void;
  onOpenBugFeedModal: () => void;
  onTriggerFirstStartModal: () => void;
  onOpenTosModal?: () => void;
  onStartWalkthrough?: () => void;
  headerIconUrl?: string;
  allThemesList: { id: AppTheme; label: string }[];
  getPrimaryBgColor: (theme: AppTheme) => string;
  getPrimaryAccentColor: (theme: AppTheme) => string;
}

type ConsolidatedSection =
  | "feedAndHistory"
  | "themesAndScale"
  | "audio"
  | "profileAndAccessibility"
  | "hardwareAndStream"
  | "screensaverAndBackup"
  | null;

interface SidebarThemeTokens {
  drawerShell: string;
  drawerOverlay: string;
  scrollBtn: string;
  headerBar: string;
  avatarFrame: string;
  subPanel: string;
  subBox: string;
  detailsBody: string;
  dividerBorder: string;
  accordionOverlay: string;
  accordionActive: string;
  accordionIdle: string;
  accordionBadge: string;
  accordionCaret: string;
  accentText: string;
  mutedText: string;
  subMutedText: string;
  toggleActive: string;
  toggleOff: string;
  subtlePill: string;
  inputClass: string;
  optionBg: string;
  sliderClass: string;
  highlightCard: string;
  referralCard: string;
  referralIcon: string;
  referralPill: string;
  secondaryBtn: string;
  focusRing: string;
}

function getSidebarThemeTokens(theme: AppTheme): SidebarThemeTokens {
  switch (theme) {
    case "red":
      return {
        drawerShell:
          "bg-zinc-950/82 border-red-500/35 shadow-[0_25px_70px_rgba(0,0,0,0.95),0_0_32px_rgba(239,68,68,0.18)]",
        drawerOverlay:
          "from-red-500/[0.08] via-zinc-950/55 to-red-950/20",
        scrollBtn:
          "bg-black/85 hover:bg-red-950 border-red-500/45 text-red-300 hover:text-white shadow-[0_0_12px_rgba(239,68,68,0.35)]",
        headerBar: "bg-black/65 border-red-500/30",
        avatarFrame:
          "border-red-400/50 bg-zinc-900 shadow-[0_0_14px_rgba(239,68,68,0.3)]",
        subPanel:
          "bg-zinc-950/92 border-red-500/30 shadow-[0_12px_35px_rgba(0,0,0,0.85),inset_0_0_24px_rgba(239,68,68,0.08)]",
        subBox: "bg-black/75 border-red-500/25",
        detailsBody: "bg-zinc-950/85 border-red-500/20",
        dividerBorder: "border-red-500/20",
        accordionOverlay: "bg-zinc-950/50",
        accordionActive:
          "ring-2 ring-red-400/90 border-red-400/65 shadow-[0_0_24px_rgba(239,68,68,0.42)]",
        accordionIdle:
          "border-red-500/25 hover:border-red-400/55 hover:shadow-[0_10px_24px_rgba(239,68,68,0.24)] focus:ring-2 focus:ring-red-400",
        accordionBadge: "bg-black/75 border-red-500/35 text-red-300",
        accordionCaret: "text-red-300",
        accentText: "text-red-300",
        mutedText: "text-zinc-300",
        subMutedText: "text-zinc-400",
        toggleActive: "bg-red-600",
        toggleOff: "bg-zinc-700",
        subtlePill:
          "bg-red-950/50 border border-red-500/30 text-red-100 hover:bg-red-900/75",
        inputClass:
          "border-red-500/35 bg-black/85 text-white placeholder-zinc-500 focus:ring-2 focus:ring-red-500",
        optionBg: "bg-zinc-950 text-white",
        sliderClass: "bg-zinc-800 accent-red-500",
        highlightCard:
          "bg-gradient-to-r from-red-950/75 via-black/80 to-red-950/60 border-red-400/45",
        referralCard:
          "border-red-400/50 bg-gradient-to-r from-red-950/80 via-zinc-950/85 to-red-950/75 hover:from-red-900/80 hover:to-red-950/85 shadow-[0_10px_28px_rgba(239,68,68,0.22)] focus:ring-red-400",
        referralIcon: "bg-red-500/20 border-red-400/50",
        referralPill: "bg-red-500/20 border-red-400/45 text-red-200",
        secondaryBtn:
          "bg-black/70 hover:bg-red-950/70 border-red-500/30 text-zinc-200 hover:text-white",
        focusRing: "focus:ring-red-500",
      };
    case "midnight":
      return {
        drawerShell:
          "bg-slate-950/82 border-blue-500/35 shadow-[0_25px_70px_rgba(0,0,0,0.95),0_0_32px_rgba(59,130,246,0.18)]",
        drawerOverlay:
          "from-blue-500/[0.08] via-slate-950/55 to-blue-950/20",
        scrollBtn:
          "bg-black/85 hover:bg-blue-950 border-blue-500/45 text-sky-300 hover:text-white shadow-[0_0_12px_rgba(59,130,246,0.35)]",
        headerBar: "bg-black/65 border-blue-500/30",
        avatarFrame:
          "border-sky-400/50 bg-slate-900 shadow-[0_0_14px_rgba(59,130,246,0.3)]",
        subPanel:
          "bg-slate-950/92 border-blue-500/30 shadow-[0_12px_35px_rgba(0,0,0,0.85),inset_0_0_24px_rgba(56,189,248,0.08)]",
        subBox: "bg-black/75 border-blue-500/25",
        detailsBody: "bg-slate-950/85 border-blue-500/20",
        dividerBorder: "border-blue-500/20",
        accordionOverlay: "bg-slate-950/50",
        accordionActive:
          "ring-2 ring-sky-400/90 border-sky-400/65 shadow-[0_0_24px_rgba(56,189,248,0.42)]",
        accordionIdle:
          "border-blue-500/25 hover:border-sky-400/55 hover:shadow-[0_10px_24px_rgba(56,189,248,0.24)] focus:ring-2 focus:ring-sky-400",
        accordionBadge: "bg-black/75 border-blue-500/35 text-sky-300",
        accordionCaret: "text-sky-300",
        accentText: "text-sky-300",
        mutedText: "text-slate-300",
        subMutedText: "text-slate-400",
        toggleActive: "bg-sky-500",
        toggleOff: "bg-slate-700",
        subtlePill:
          "bg-blue-950/50 border border-blue-500/30 text-blue-100 hover:bg-blue-900/75",
        inputClass:
          "border-blue-500/35 bg-black/85 text-white placeholder-slate-500 focus:ring-2 focus:ring-sky-400",
        optionBg: "bg-slate-950 text-white",
        sliderClass: "bg-slate-800 accent-sky-400",
        highlightCard:
          "bg-gradient-to-r from-blue-950/75 via-black/80 to-blue-950/60 border-sky-400/45",
        referralCard:
          "border-sky-400/50 bg-gradient-to-r from-blue-950/80 via-slate-950/85 to-blue-950/75 hover:from-blue-900/80 hover:to-blue-950/85 shadow-[0_10px_28px_rgba(59,130,246,0.22)] focus:ring-sky-400",
        referralIcon: "bg-sky-500/20 border-sky-400/50",
        referralPill: "bg-sky-500/20 border-sky-400/45 text-sky-200",
        secondaryBtn:
          "bg-black/70 hover:bg-blue-950/70 border-blue-500/30 text-slate-200 hover:text-white",
        focusRing: "focus:ring-sky-400",
      };
    case "emerald":
      return {
        drawerShell:
          "bg-neutral-950/82 border-emerald-500/35 shadow-[0_25px_70px_rgba(0,0,0,0.95),0_0_32px_rgba(16,185,129,0.18)]",
        drawerOverlay:
          "from-emerald-500/[0.08] via-neutral-950/55 to-emerald-950/20",
        scrollBtn:
          "bg-black/85 hover:bg-emerald-950 border-emerald-500/45 text-emerald-300 hover:text-white shadow-[0_0_12px_rgba(16,185,129,0.35)]",
        headerBar: "bg-black/65 border-emerald-500/30",
        avatarFrame:
          "border-emerald-400/50 bg-neutral-900 shadow-[0_0_14px_rgba(16,185,129,0.3)]",
        subPanel:
          "bg-neutral-950/92 border-emerald-500/30 shadow-[0_12px_35px_rgba(0,0,0,0.85),inset_0_0_24px_rgba(16,185,129,0.08)]",
        subBox: "bg-black/75 border-emerald-500/25",
        detailsBody: "bg-neutral-950/85 border-emerald-500/20",
        dividerBorder: "border-emerald-500/20",
        accordionOverlay: "bg-neutral-950/50",
        accordionActive:
          "ring-2 ring-emerald-400/90 border-emerald-400/65 shadow-[0_0_24px_rgba(16,185,129,0.42)]",
        accordionIdle:
          "border-emerald-500/25 hover:border-emerald-400/55 hover:shadow-[0_10px_24px_rgba(16,185,129,0.24)] focus:ring-2 focus:ring-emerald-400",
        accordionBadge: "bg-black/75 border-emerald-500/35 text-emerald-300",
        accordionCaret: "text-emerald-300",
        accentText: "text-emerald-300",
        mutedText: "text-neutral-300",
        subMutedText: "text-neutral-400",
        toggleActive: "bg-emerald-500",
        toggleOff: "bg-neutral-700",
        subtlePill:
          "bg-emerald-950/50 border border-emerald-500/30 text-emerald-100 hover:bg-emerald-900/75",
        inputClass:
          "border-emerald-500/35 bg-black/85 text-white placeholder-neutral-500 focus:ring-2 focus:ring-emerald-400",
        optionBg: "bg-neutral-950 text-white",
        sliderClass: "bg-neutral-800 accent-emerald-400",
        highlightCard:
          "bg-gradient-to-r from-emerald-950/75 via-black/80 to-emerald-950/60 border-emerald-400/45",
        referralCard:
          "border-emerald-400/50 bg-gradient-to-r from-emerald-950/80 via-neutral-950/85 to-emerald-950/75 hover:from-emerald-900/80 hover:to-emerald-950/85 shadow-[0_10px_28px_rgba(16,185,129,0.22)] focus:ring-emerald-400",
        referralIcon: "bg-emerald-500/20 border-emerald-400/50",
        referralPill: "bg-emerald-500/20 border-emerald-400/45 text-emerald-200",
        secondaryBtn:
          "bg-black/70 hover:bg-emerald-950/70 border-emerald-500/30 text-neutral-200 hover:text-white",
        focusRing: "focus:ring-emerald-400",
      };
    case "amber":
      return {
        drawerShell:
          "bg-stone-950/82 border-amber-500/35 shadow-[0_25px_70px_rgba(0,0,0,0.95),0_0_32px_rgba(245,158,11,0.18)]",
        drawerOverlay:
          "from-amber-500/[0.08] via-stone-950/55 to-amber-950/20",
        scrollBtn:
          "bg-black/85 hover:bg-amber-950 border-amber-500/45 text-amber-300 hover:text-white shadow-[0_0_12px_rgba(245,158,11,0.35)]",
        headerBar: "bg-black/65 border-amber-500/30",
        avatarFrame:
          "border-amber-400/50 bg-stone-900 shadow-[0_0_14px_rgba(245,158,11,0.3)]",
        subPanel:
          "bg-stone-950/92 border-amber-500/30 shadow-[0_12px_35px_rgba(0,0,0,0.85),inset_0_0_24px_rgba(245,158,11,0.08)]",
        subBox: "bg-black/75 border-amber-500/25",
        detailsBody: "bg-stone-950/85 border-amber-500/20",
        dividerBorder: "border-amber-500/20",
        accordionOverlay: "bg-stone-950/50",
        accordionActive:
          "ring-2 ring-amber-400/90 border-amber-400/65 shadow-[0_0_24px_rgba(245,158,11,0.42)]",
        accordionIdle:
          "border-amber-500/25 hover:border-amber-400/55 hover:shadow-[0_10px_24px_rgba(245,158,11,0.24)] focus:ring-2 focus:ring-amber-400",
        accordionBadge: "bg-black/75 border-amber-500/35 text-amber-300",
        accordionCaret: "text-amber-300",
        accentText: "text-amber-300",
        mutedText: "text-stone-300",
        subMutedText: "text-stone-400",
        toggleActive: "bg-amber-500",
        toggleOff: "bg-stone-700",
        subtlePill:
          "bg-amber-950/50 border border-amber-500/30 text-amber-100 hover:bg-amber-900/75",
        inputClass:
          "border-amber-500/35 bg-black/85 text-white placeholder-stone-500 focus:ring-2 focus:ring-amber-400",
        optionBg: "bg-stone-950 text-white",
        sliderClass: "bg-stone-800 accent-amber-400",
        highlightCard:
          "bg-gradient-to-r from-amber-950/75 via-black/80 to-amber-950/60 border-amber-400/45",
        referralCard:
          "border-amber-400/50 bg-gradient-to-r from-amber-950/80 via-stone-950/85 to-amber-950/75 hover:from-amber-900/80 hover:to-amber-950/85 shadow-[0_10px_28px_rgba(245,158,11,0.22)] focus:ring-amber-400",
        referralIcon: "bg-amber-500/20 border-amber-400/50",
        referralPill: "bg-amber-500/20 border-amber-400/45 text-amber-200",
        secondaryBtn:
          "bg-black/70 hover:bg-amber-950/70 border-amber-500/30 text-stone-200 hover:text-white",
        focusRing: "focus:ring-amber-400",
      };
    case "cyan":
      return {
        drawerShell:
          "bg-slate-950/82 border-cyan-500/35 shadow-[0_25px_70px_rgba(0,0,0,0.95),0_0_32px_rgba(6,182,212,0.18)]",
        drawerOverlay:
          "from-cyan-500/[0.08] via-slate-950/55 to-cyan-950/20",
        scrollBtn:
          "bg-black/85 hover:bg-cyan-950 border-cyan-500/45 text-cyan-300 hover:text-white shadow-[0_0_12px_rgba(6,182,212,0.35)]",
        headerBar: "bg-black/65 border-cyan-500/30",
        avatarFrame:
          "border-cyan-400/50 bg-slate-900 shadow-[0_0_14px_rgba(6,182,212,0.3)]",
        subPanel:
          "bg-slate-950/92 border-cyan-500/30 shadow-[0_12px_35px_rgba(0,0,0,0.85),inset_0_0_24px_rgba(6,182,212,0.08)]",
        subBox: "bg-black/75 border-cyan-500/25",
        detailsBody: "bg-slate-950/85 border-cyan-500/20",
        dividerBorder: "border-cyan-500/20",
        accordionOverlay: "bg-slate-950/50",
        accordionActive:
          "ring-2 ring-cyan-400/90 border-cyan-400/65 shadow-[0_0_24px_rgba(6,182,212,0.42)]",
        accordionIdle:
          "border-cyan-500/25 hover:border-cyan-400/55 hover:shadow-[0_10px_24px_rgba(6,182,212,0.24)] focus:ring-2 focus:ring-cyan-400",
        accordionBadge: "bg-black/75 border-cyan-500/35 text-cyan-300",
        accordionCaret: "text-cyan-300",
        accentText: "text-cyan-300",
        mutedText: "text-slate-300",
        subMutedText: "text-slate-400",
        toggleActive: "bg-cyan-500",
        toggleOff: "bg-slate-700",
        subtlePill:
          "bg-cyan-950/50 border border-cyan-500/30 text-cyan-100 hover:bg-cyan-900/75",
        inputClass:
          "border-cyan-500/35 bg-black/85 text-white placeholder-slate-500 focus:ring-2 focus:ring-cyan-400",
        optionBg: "bg-slate-950 text-white",
        sliderClass: "bg-slate-800 accent-cyan-400",
        highlightCard:
          "bg-gradient-to-r from-cyan-950/75 via-black/80 to-cyan-950/60 border-cyan-400/45",
        referralCard:
          "border-cyan-400/50 bg-gradient-to-r from-cyan-950/80 via-slate-950/85 to-cyan-950/75 hover:from-cyan-900/80 hover:to-cyan-950/85 shadow-[0_10px_28px_rgba(6,182,212,0.22)] focus:ring-cyan-400",
        referralIcon: "bg-cyan-500/20 border-cyan-400/50",
        referralPill: "bg-cyan-500/20 border-cyan-400/45 text-cyan-200",
        secondaryBtn:
          "bg-black/70 hover:bg-cyan-950/70 border-cyan-500/30 text-slate-200 hover:text-white",
        focusRing: "focus:ring-cyan-400",
      };
    case "violet":
    default:
      return {
        drawerShell:
          "bg-slate-950/82 border-violet-500/35 shadow-[0_25px_70px_rgba(0,0,0,0.95),0_0_32px_rgba(139,92,246,0.18)]",
        drawerOverlay:
          "from-violet-500/[0.08] via-slate-950/55 to-purple-950/20",
        scrollBtn:
          "bg-black/85 hover:bg-purple-950 border-violet-500/45 text-violet-300 hover:text-white shadow-[0_0_12px_rgba(139,92,246,0.35)]",
        headerBar: "bg-black/65 border-violet-500/30",
        avatarFrame:
          "border-violet-400/50 bg-slate-900 shadow-[0_0_14px_rgba(139,92,246,0.3)]",
        subPanel:
          "bg-slate-950/92 border-violet-500/30 shadow-[0_12px_35px_rgba(0,0,0,0.85),inset_0_0_24px_rgba(139,92,246,0.08)]",
        subBox: "bg-black/75 border-violet-500/25",
        detailsBody: "bg-slate-950/85 border-violet-500/20",
        dividerBorder: "border-violet-500/20",
        accordionOverlay: "bg-slate-950/50",
        accordionActive:
          "ring-2 ring-violet-400/90 border-violet-400/65 shadow-[0_0_24px_rgba(139,92,246,0.42)]",
        accordionIdle:
          "border-violet-500/25 hover:border-violet-400/55 hover:shadow-[0_10px_24px_rgba(139,92,246,0.24)] focus:ring-2 focus:ring-violet-400",
        accordionBadge: "bg-black/75 border-violet-500/35 text-violet-300",
        accordionCaret: "text-violet-300",
        accentText: "text-violet-300",
        mutedText: "text-slate-300",
        subMutedText: "text-slate-400",
        toggleActive: "bg-violet-600",
        toggleOff: "bg-slate-700",
        subtlePill:
          "bg-purple-950/50 border border-violet-500/30 text-purple-100 hover:bg-purple-900/75",
        inputClass:
          "border-violet-500/35 bg-black/85 text-white placeholder-slate-500 focus:ring-2 focus:ring-violet-400",
        optionBg: "bg-slate-950 text-white",
        sliderClass: "bg-slate-800 accent-violet-400",
        highlightCard:
          "bg-gradient-to-r from-purple-950/75 via-black/80 to-purple-950/60 border-violet-400/45",
        referralCard:
          "border-violet-400/50 bg-gradient-to-r from-purple-950/80 via-slate-950/85 to-purple-950/75 hover:from-purple-900/80 hover:to-purple-950/85 shadow-[0_10px_28px_rgba(139,92,246,0.22)] focus:ring-violet-400",
        referralIcon: "bg-violet-500/20 border-violet-400/50",
        referralPill: "bg-violet-500/20 border-violet-400/45 text-violet-200",
        secondaryBtn:
          "bg-black/70 hover:bg-purple-950/70 border-violet-500/30 text-slate-200 hover:text-white",
        focusRing: "focus:ring-violet-400",
      };
  }
}

function SidebarDrawerInner({
  isOpen,
  onClose,
  appTheme,
  cardSize,
  streamQuality,
  helpfulMouse,
  historyOverscale,
  largeButtons,
  savedProfileName,
  setSavedProfileName,
  userAgeInput,
  setUserAgeInput,
  profileNameInput,
  setProfileNameInput,
  isAdmin,
  isTrialActive,
  setIsTrialActive,
  trialDaysRemaining,
  bgMusicState,
  onBackgroundAudioToggle,
  onThemeChange,
  onSizeChange,
  onMouseToggle,
  onHistoryOverscaleChange,
  onLargeButtonsToggle,
  onOpenBugModal,
  onOpenBugFeedModal,
  onTriggerFirstStartModal,
  onOpenTosModal,
  onStartWalkthrough,
  allThemesList,
  getPrimaryBgColor,
  getPrimaryAccentColor,
}: SidebarProps) {
  const sidebarContentRef = useRef<HTMLDivElement>(null);
  const sectionButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const openedAtRef = useRef<number>(0);
  const backdropTouchStartYRef = useRef<number | null>(null);
  const backdropWheelAccumRef = useRef<number>(0);

  const [activeSection, setActiveSection] =
    useState<ConsolidatedSection>(null);
  const [adminPanelExpanded, setAdminPanelExpanded] = useState<boolean>(false);
  const [isReferralModalOpen, setIsReferralModalOpen] =
    useState<boolean>(false);
  const [isAccountManagerOpen, setIsAccountManagerOpen] =
    useState<boolean>(false);
  const [isModeratorModalOpen, setIsModeratorModalOpen] =
    useState<boolean>(false);
  const [isScopedModerator, setIsScopedModerator] = useState<boolean>(() =>
    isCurrentUserScopedModeratorOnly()
  );

  // Synced Settings States
  const [screensaverTimeoutMs, setScreensaverTimeoutMs] = useState<number>(() =>
    getSavedScreensaverTimeout()
  );
  const [sleepTimerMin, setSleepTimerMin] = useState<SleepTimerMinutes>(() =>
    getSleepTimerMinutes()
  );
  const [clockFormat, setClockFormatState] = useState<ClockFormat>(() =>
    getClockFormat()
  );
  const [showCornerClock, setShowCornerClockState] = useState<boolean>(() =>
    getShowCornerClock()
  );

  // Poster Appearance, Holiday & Layout States
  const [posterShape, setPosterShapeState] = useState<PosterShape>(() =>
    getPosterShape()
  );
  const [posterCardStyle, setPosterCardStyleState] = useState<PosterCardStyle>(
    () => getPosterCardStyle()
  );
  const [posterInfoLayout, setPosterInfoLayoutState] =
    useState<PosterInfoLayout>(() => getPosterInfoLayout());
  const [showPosterBadges, setShowPosterBadgesState] = useState<boolean>(() =>
    getShowPosterBadges()
  );
  const [glowIntensity, setGlowIntensityState] = useState<GlowIntensity>(() =>
    getGlowIntensity()
  );
  const [holidayOverride, setHolidayOverrideState] =
    useState<HolidayOverrideMode>(() => getHolidayPreviewOverride());
  const [visualResetMsg, setVisualResetMsg] = useState<string | null>(null);

  // Senior, TV & Personalization States
  const [seniorEasyMode, setSeniorEasyModeState] = useState<boolean>(() =>
    getSeniorEasyMode()
  );
  const [textScale, setTextScaleState] = useState<TextScale>(() =>
    getTextScale()
  );
  const [cursorStyle, setCursorStyleState] = useState<CursorStyle>(() =>
    getCursorStyle()
  );
  const [highContrastFocus, setHighContrastFocusState] = useState<boolean>(() =>
    getHighContrastFocus()
  );
  const [reducedMotion, setReducedMotionState] = useState<boolean>(() =>
    getReducedMotion()
  );
  const [uiClickSounds, setUiClickSoundsState] = useState<boolean>(() =>
    getUiClickSounds()
  );
  const [tvOverscan, setTvOverscanState] = useState<TvOverscanPercent>(() =>
    getTvOverscan()
  );
  const [subtitles, setSubtitlesState] = useState<SubtitleSettings>(() =>
    getSubtitleSettings()
  );
  const [profileMascot, setProfileMascotState] = useState<string>(() =>
    getActiveMascotBadge()
  );
  const [customBadges, setCustomBadges] = useState<MascotBadgeOption[]>(() =>
    getAllCustomMascotBadges()
  );
  const [mascotPickerTab, setMascotPickerTab] = useState<"custom" | "emoji">(
    () => (getAllCustomMascotBadges().length > 0 ? "custom" : "emoji")
  );
  const [greetingStyle, setGreetingStyleState] = useState<GreetingStyle>(() =>
    getGreetingStyle()
  );
  const [warmEyeCare, setWarmEyeCareState] = useState<boolean>(() =>
    getWarmEyeCare()
  );
  const [startupTab, setStartupTabState] = useState<StartupTab>(() =>
    getStartupTab()
  );
  const [favoriteChannelCount, setFavoriteChannelCount] = useState<number>(
    () => getFavoriteChannelIds().length
  );
  const [kidsLocked, setKidsLockedState] = useState<boolean>(() =>
    getKidsModeLocked()
  );
  const [kidsUnlockPin, setKidsUnlockPin] = useState<string>("");
  const [kidsLockStatus, setKidsLockStatus] = useState<string | null>(null);

  // Hardware & Stream Engine States
  const [ramMode, setRamModeState] = useState<RamMode>(() => getRamMode());
  const [dataSaverMode, setDataSaverModeState] = useState<boolean>(() =>
    getDataSaverMode()
  );
  const [activeStreamQuality, setActiveStreamQuality] =
    useState<StreamQuality>(streamQuality);
  const [autoPlayNext, setAutoPlayNextState] = useState<boolean>(() =>
    getAutoPlayNext()
  );
  const [defaultPlayerVolume, setDefaultPlayerVolumeState] = useState<number>(
    () => getDefaultPlayerVolume()
  );
  const [storageHealth, setStorageHealth] = useState<StorageHealthReport>(
    DEFAULT_STORAGE_HEALTH
  );
  const [deviceId] = useState<string>(() => getOrCreateDeviceId());
  const [cacheClearMsg, setCacheClearMsg] = useState<string | null>(null);
  const [vaultStats, setVaultStats] = useState<{
    nativeAvailable: boolean;
    storageGranted: boolean;
    fileCount: number;
    totalKB: number;
  }>({ nativeAvailable: false, storageGranted: true, fileCount: 0, totalKB: 0 });
  const [tmdbSyncInfo, setTmdbSyncInfo] = useState(() => getTmdbCatalogSyncStatus());
  const [tmdbSyncBusy, setTmdbSyncBusy] = useState(false);
  const [castState, setCastState] = useState(() => getCastState());

  // Radio & Feed States (Default: Heart Dance in 2000s at 25% volume)
  const [bgMusicVolume, setBgMusicVolume] = useState<number>(() => {
    if (typeof window !== "undefined") {
      const migrated = localStorage.getItem(HEART_DANCE_DEFAULT_MIGRATED_KEY);
      if (!migrated) return DEFAULT_RADIO_VOLUME;
      const saved = localStorage.getItem("rabtv_bg_volume");
      if (saved !== null) {
        const parsed = parseFloat(saved);
        if (!isNaN(parsed)) return Math.max(0, Math.min(1, parsed));
      }
    }
    return DEFAULT_RADIO_VOLUME;
  });

  const [currentStationUrl, setCurrentStationUrl] = useState<string>(() => {
    const heartDanceUrl = getDefaultHeartDanceStationUrl();
    if (typeof window !== "undefined") {
      const migrated = localStorage.getItem(HEART_DANCE_DEFAULT_MIGRATED_KEY);
      const saved = localStorage.getItem("rabtv_radio_url");
      if (!migrated && heartDanceUrl) {
        return heartDanceUrl;
      }
      if (saved) return saved;
    }
    return heartDanceUrl;
  });

  const [appLangPref, setAppLangPref] = useState<string>(() =>
    getSavedAppLanguagePreference()
  );
  const [effectiveAppLang, setEffectiveAppLang] = useState<string>(() =>
    getEffectiveAppLanguage()
  );

  const [selectedGlobalFeed, setSelectedGlobalFeed] =
    useState<GlobalFeedOption>(() => {
      if (typeof window !== "undefined") {
        return (
          (localStorage.getItem("rabtv_global_feed") as GlobalFeedOption) ||
          "All (Default)"
        );
      }
      return "All (Default)";
    });

  // Profile / PIN / License States
  const [unifiedAgeCodeInput, setUnifiedAgeCodeInput] = useState<string>("");
  const [newPasscode, setNewPasscode] = useState<string>("");
  const [confirmNewPasscode, setConfirmNewPasscode] = useState<string>("");
  const [unifiedUpdateStatus, setUnifiedUpdateStatus] = useState<{
    text: string;
    isError: boolean;
  } | null>(null);

  const [unlockCodeInput, setUnlockCodeInput] = useState("");
  const [unlockStatusMsg, setUnlockStatusMsg] = useState<{
    text: string;
    isError: boolean;
  } | null>(null);

  const [updateChannel, setUpdateChannel] = useState<"stable" | "nightly">(
    () => {
      if (typeof window !== "undefined") {
        return (
          (localStorage.getItem("rabtv_update_channel") as
            | "stable"
            | "nightly") || "stable"
        );
      }
      return "stable";
    }
  );

  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [adminUnreadChats, setAdminUnreadChats] = useState<number>(
    () => sidebarCachedBadges.adminUnreadChats
  );
  const [adminOpenChatReports, setAdminOpenChatReports] = useState<number>(
    () => sidebarCachedBadges.adminOpenChatReports
  );
  const [adminActiveTrials, setAdminActiveTrials] = useState<number>(
    () => sidebarCachedBadges.adminActiveTrials
  );
  const [adminFlaggedTrials, setAdminFlaggedTrials] = useState<number>(
    () => sidebarCachedBadges.adminFlaggedTrials
  );
  const [userChatAllowed, setUserChatAllowed] = useState<boolean>(() =>
    isUserChatLauncherVisible()
  );
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>(() =>
    getCloudSyncStatus()
  );
  const [cloudHandleDraft, setCloudHandleDraft] = useState<string>(() =>
    getActiveCloudSyncAccountKey()
  );
  const [unreadUserChatCount, setUnreadUserChatCount] = useState<number>(
    () => sidebarCachedBadges.unreadUserChatCount
  );
  const [remoteBranding, setRemoteBranding] = useState<BrandingAndFlagsConfig>(
    () => getCachedBrandingConfig()
  );

  const platformCaps = useMemo(() => getPlatformCapabilities(), []);
  const tokens = useMemo(() => getSidebarThemeTokens(appTheme), [appTheme]);

  // Sync all local sidebar controls whenever settings change
  const syncLocalControls = useCallback(() => {
    setScreensaverTimeoutMs(getSavedScreensaverTimeout());
    setSleepTimerMin(getSleepTimerMinutes());
    setClockFormatState(getClockFormat());
    setShowCornerClockState(getShowCornerClock());
    setPosterShapeState(getPosterShape());
    setPosterCardStyleState(getPosterCardStyle());
    setPosterInfoLayoutState(getPosterInfoLayout());
    setShowPosterBadgesState(getShowPosterBadges());
    setGlowIntensityState(getGlowIntensity());
    setHolidayOverrideState(getHolidayPreviewOverride());
    setSeniorEasyModeState(getSeniorEasyMode());
    setTextScaleState(getTextScale());
    setCursorStyleState(getCursorStyle());
    setHighContrastFocusState(getHighContrastFocus());
    setReducedMotionState(getReducedMotion());
    setUiClickSoundsState(getUiClickSounds());
    setTvOverscanState(getTvOverscan());
    setSubtitlesState(getSubtitleSettings());
    setProfileMascotState(getActiveMascotBadge());
    setCustomBadges(getAllCustomMascotBadges());
    setGreetingStyleState(getGreetingStyle());
    setWarmEyeCareState(getWarmEyeCare());
    setStartupTabState(getStartupTab());
    setFavoriteChannelCount(getFavoriteChannelIds().length);
    setKidsLockedState(getKidsModeLocked());
    setUserChatAllowed(isUserChatLauncherVisible());
    setIsScopedModerator(isCurrentUserScopedModeratorOnly());
    setAppLangPref(getSavedAppLanguagePreference());
    setEffectiveAppLang(getEffectiveAppLanguage());
    setCloudSyncStatus(getCloudSyncStatus());
    setCloudHandleDraft(getActiveCloudSyncAccountKey());
    setRamModeState(getRamMode());
    setDataSaverModeState(getDataSaverMode());
    setAutoPlayNextState(getAutoPlayNext());
    setDefaultPlayerVolumeState(getDefaultPlayerVolume());
    setRemoteBranding(getCachedBrandingConfig());
    setTmdbSyncInfo(getTmdbCatalogSyncStatus());
    setCastState(getCastState());
  }, []);

  // Lazy-load heavy storage & vault stats ONLY when user actually opens "RAM & Stream Engine"
  useEffect(() => {
    if (!isOpen || activeSection !== "hardwareAndStream") return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      setStorageHealth(getStorageHealth());
      void getDeviceVaultStats().then((stats) => {
        if (!cancelled) setVaultStats(stats);
      });
    }, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, activeSection]);

  // Lazy-sync remote custom mascot badges ONLY when user opens "Profile & Senior/TV" (with 3-min cooldown)
  useEffect(() => {
    if (!isOpen || activeSection !== "profileAndAccessibility") return;
    if (Date.now() - sidebarLastMascotSyncAt < SIDEBAR_MASCOT_SYNC_COOLDOWN_MS) return;
    sidebarLastMascotSyncAt = Date.now();
    const controller = new AbortController();
    void syncRemoteMascotBadges(controller.signal).then((badges) => {
      if (!controller.signal.aborted) {
        setCustomBadges(badges);
        if (badges.length > 0) {
          setMascotPickerTab((prev) => (prev === "emoji" ? prev : "custom"));
        }
      }
    });
    return () => controller.abort();
  }, [isOpen, activeSection]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    // Defer lightweight background badge checks by 380ms (AFTER slide-in finishes) with a 60s cooldown
    // so opening the sidebar on low-RAM projectors & phones is instant and zero-jank!
    const pollTimer = window.setTimeout(() => {
      if (cancelled) return;
      if (Date.now() - sidebarLastNetworkPollAt < SIDEBAR_POLL_COOLDOWN_MS) return;
      sidebarLastNetworkPollAt = Date.now();

      void syncMySocialGovernance(false).then(() => {
        if (cancelled) return;
        setIsScopedModerator(isCurrentUserScopedModeratorOnly());
        setUserChatAllowed(isUserChatLauncherVisible());
      });

      if (isUserChatAllowed()) {
        void fetchUserChatNetwork({ force: false, maxAgeMs: 45_000 })
          .then((res) => {
            if (!cancelled && res.ok) {
              const unread = countUnreadUserMessages(res.doc);
              sidebarCachedBadges.unreadUserChatCount = unread;
              setUnreadUserChatCount(unread);
            }
          })
          .catch(() => {});
      } else {
        sidebarCachedBadges.unreadUserChatCount = 0;
        setUnreadUserChatCount(0);
      }

      if (isAdmin) {
        void Promise.all([
          fetchActivationThreads({ force: false, maxAgeMs: 45_000 }).catch(() => []),
          fetchTrialMonitorReport(false).catch(() => null),
          fetchChatReportsForAdmin(false).catch(() => []),
        ]).then(([threadsList, trlRep, repList]) => {
          if (cancelled) return;
          const unreadChats = threadsList.filter((t) => !t.closed && t.unreadByAdmin).length;
          const openReports = repList.filter((r) => r.status === "open").length;
          sidebarCachedBadges.adminUnreadChats = unreadChats;
          sidebarCachedBadges.adminOpenChatReports = openReports;
          setAdminUnreadChats(unreadChats);
          setAdminOpenChatReports(openReports);
          if (trlRep) {
            const activeT = trlRep.activeCount;
            const flaggedT =
              trlRep.criticalCount + trlRep.suspiciousCount + trlRep.watchCount;
            sidebarCachedBadges.adminActiveTrials = activeT;
            sidebarCachedBadges.adminFlaggedTrials = flaggedT;
            setAdminActiveTrials(activeT);
            setAdminFlaggedTrials(flaggedT);
          }
        });
      }
    }, 380);

    window.addEventListener("rabtv_settings_updated", syncLocalControls);
    window.addEventListener("rabtv_holiday_updated", syncLocalControls);
    window.addEventListener(MASCOT_UPDATED_EVENT, syncLocalControls);
    window.addEventListener(ADMIN_STORE_UPDATED_EVENT, syncLocalControls);
    window.addEventListener(CLOUD_SYNC_UPDATED_EVENT, syncLocalControls);
    window.addEventListener(SOCIAL_GOVERNANCE_UPDATED_EVENT, syncLocalControls);
    const syncGlobalFeedFromEvent = () => {
      try {
        const latest =
          (localStorage.getItem("rabtv_global_feed") as GlobalFeedOption) ||
          "All (Default)";
        setSelectedGlobalFeed(latest);
      } catch {
        // ignore
      }
      syncLocalControls();
    };
    window.addEventListener(APP_LANGUAGE_UPDATED_EVENT, syncLocalControls);
    window.addEventListener("rabtv_global_feed_updated", syncGlobalFeedFromEvent);
    window.addEventListener(REGION_PROFILE_UPDATED_EVENT, syncGlobalFeedFromEvent);
    window.addEventListener(DEVICE_VAULT_UPDATED_EVENT, syncLocalControls);
    window.addEventListener(TMDB_CATALOG_SYNCED_EVENT, syncLocalControls);
    window.addEventListener(CAST_STATE_UPDATED_EVENT, syncLocalControls);
    return () => {
      cancelled = true;
      window.clearTimeout(pollTimer);
      window.removeEventListener("rabtv_settings_updated", syncLocalControls);
      window.removeEventListener("rabtv_holiday_updated", syncLocalControls);
      window.removeEventListener(MASCOT_UPDATED_EVENT, syncLocalControls);
      window.removeEventListener(ADMIN_STORE_UPDATED_EVENT, syncLocalControls);
      window.removeEventListener(CLOUD_SYNC_UPDATED_EVENT, syncLocalControls);
      window.removeEventListener(SOCIAL_GOVERNANCE_UPDATED_EVENT, syncLocalControls);
      window.removeEventListener(APP_LANGUAGE_UPDATED_EVENT, syncLocalControls);
      window.removeEventListener("rabtv_global_feed_updated", syncGlobalFeedFromEvent);
      window.removeEventListener(REGION_PROFILE_UPDATED_EVENT, syncGlobalFeedFromEvent);
      window.removeEventListener(DEVICE_VAULT_UPDATED_EVENT, syncLocalControls);
      window.removeEventListener(TMDB_CATALOG_SYNCED_EVENT, syncLocalControls);
      window.removeEventListener(CAST_STATE_UPDATED_EVENT, syncLocalControls);
    };
  }, [isOpen, syncLocalControls]);

  useEffect(() => {
    setActiveStreamQuality(streamQuality);
  }, [streamQuality]);



  // Lock background page scroll while sidebar is open so internal scrolling / touch bounce
  // can NEVER nudge the background or randomly close the sidebar.
  // The sidebar ONLY closes when the user taps Close, presses Esc, or clicks/scrolls DIRECTLY on the backdrop behind it!
  useEffect(() => {
    if (!isOpen || typeof document === "undefined") return;
    openedAtRef.current = Date.now();
    backdropTouchStartYRef.current = null;
    backdropWheelAccumRef.current = 0;

    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overscrollBehavior = "none";

    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overscrollBehavior = prevHtmlOverscroll;
    };
  }, [isOpen]);

  // Allow InteractiveWalkthrough to expand specific accordions & scroll them into view
  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;
    const handleTourSection = (event: Event) => {
      const custom = event as CustomEvent<{
        section?: ConsolidatedSection;
        scrollTarget?: string | null;
      }>;
      if (custom.detail && "section" in custom.detail) {
        setActiveSection(custom.detail.section ?? null);
      }
      if (custom.detail?.scrollTarget && sidebarContentRef.current) {
        const selector = `[data-tour="${custom.detail.scrollTarget}"]`;
        window.setTimeout(() => {
          const el = sidebarContentRef.current?.querySelector<HTMLElement>(selector);
          el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }, 90);
      }
    };
    window.addEventListener(SIDEBAR_SECTION_EVENT, handleTourSection);
    return () =>
      window.removeEventListener(SIDEBAR_SECTION_EVENT, handleTourSection);
  }, [isOpen]);

  // D-pad / Arrow Key navigation handler with smooth scroll-into-view
  useEffect(() => {
    if (!isOpen || isReferralModalOpen || isAccountManagerOpen || isModeratorModalOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!sidebarContentRef.current) return;
      const focusables = Array.from(
        sidebarContentRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])'
        )
      ).filter(
        (el) => !el.hasAttribute("disabled") && el.offsetParent !== null
      );

      if (focusables.length === 0) return;

      const currentIndex = focusables.findIndex(
        (el) => el === document.activeElement
      );

      if (e.key === "ArrowDown") {
        e.preventDefault();
        const nextIndex =
          currentIndex === -1
            ? 0
            : currentIndex < focusables.length - 1
              ? currentIndex + 1
              : 0;
        focusables[nextIndex]?.focus({ preventScroll: true });
        focusables[nextIndex]?.scrollIntoView({
          behavior: "auto",
          block: "nearest",
        });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const prevIndex =
          currentIndex <= 0 ? 0 : currentIndex - 1;
        focusables[prevIndex]?.focus({ preventScroll: true });
        focusables[prevIndex]?.scrollIntoView({
          behavior: "auto",
          block: "nearest",
        });
      } else if (e.key === "Escape") {
        setActiveSection(null);
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isReferralModalOpen, isAccountManagerOpen, onClose]);

  if (!isOpen) return null;

  const handleCloseSidebar = () => {
    setActiveSection(null);
    setIsReferralModalOpen(false);
    setIsAccountManagerOpen(false);
    backdropTouchStartYRef.current = null;
    backdropWheelAccumRef.current = 0;
    onClose();
  };

  const canDismissFromBackdrop = () => {
    if (isReferralModalOpen || isAccountManagerOpen || isModeratorModalOpen) {
      return false;
    }
    if (typeof document !== "undefined" && document.body?.dataset?.walkthroughActive === "true") {
      return false;
    }
    // 260ms grace window right after opening prevents double-tap / focus bounce self-close
    return Date.now() - openedAtRef.current > 260;
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (!canDismissFromBackdrop()) return;
    handleCloseSidebar();
  };

  const handleBackdropWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (!canDismissFromBackdrop()) return;
    backdropWheelAccumRef.current += Math.abs(e.deltaY);
    if (backdropWheelAccumRef.current >= 55) {
      const scrollDelta = e.deltaY;
      backdropWheelAccumRef.current = 0;
      handleCloseSidebar();
      if (typeof window !== "undefined") {
        window.requestAnimationFrame(() => {
          window.scrollBy({ top: scrollDelta, behavior: "auto" });
        });
      }
    }
  };

  const handleBackdropTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    backdropTouchStartYRef.current = e.touches[0]?.clientY ?? null;
  };

  const handleBackdropTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || backdropTouchStartYRef.current === null) return;
    if (!canDismissFromBackdrop()) return;
    const curY = e.touches[0]?.clientY ?? backdropTouchStartYRef.current;
    const deltaY = backdropTouchStartYRef.current - curY;
    if (Math.abs(deltaY) >= 55) {
      backdropTouchStartYRef.current = null;
      handleCloseSidebar();
      if (typeof window !== "undefined") {
        window.requestAnimationFrame(() => {
          window.scrollBy({ top: deltaY, behavior: "auto" });
        });
      }
    }
  };

  const handleBackdropTouchEnd = () => {
    backdropTouchStartYRef.current = null;
  };

  const handleScrollSidebar = (direction: "up" | "down") => {
    if (sidebarContentRef.current) {
      sidebarContentRef.current.scrollBy({
        top: direction === "down" ? 200 : -200,
        behavior: "smooth",
      });
    }
  };

  const handleScreensaverTimeoutChange = (newMs: number) => {
    setScreensaverTimeoutMs(newMs);
    saveScreensaverTimeout(newMs);
  };

  const handleVolumeChange = (newVol: number) => {
    const clamped = Math.max(0, Math.min(1, newVol));
    setBgMusicVolume(clamped);
    if (typeof window !== "undefined") {
      localStorage.setItem("rabtv_bg_volume", String(clamped));
    }
    bgAudio.setVolume(clamped);
  };

  const handleStationSelect = (url: string) => {
    bgAudio.setStation(url);
    setCurrentStationUrl(url);
    if (typeof window !== "undefined") {
      localStorage.setItem("rabtv_radio_url", url);
    }
    if (bgMusicState === "playing") {
      bgAudio.play();
    }
  };

  const handleRamModeChange = (mode: RamMode) => {
    setRamModeState(mode);
    setRamMode(mode);
  };

  const handleStreamQualitySelect = (quality: StreamQuality) => {
    saveStreamQuality(quality);
    setActiveStreamQuality(quality);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("rabtv_settings_updated"));
    }
  };

  const handlePurgeVolatileCaches = () => {
    const count = purgeOldTmdbCaches();
    setStorageHealth(getStorageHealth());
    setCacheClearMsg(
      count > 0
        ? `✓ Purged ${count} cached stream & metadata buffers!`
        : "✓ Storage caches are already clean!"
    );
    window.setTimeout(() => setCacheClearMsg(null), 3500);
  };

  const handleResetVisualDefaults = () => {
    resetVisualSettings();
    setHolidayPreviewOverride("auto");
    setHolidayOverrideState("auto");
    setVisualResetMsg("✓ Visual & poster styles restored to defaults!");
    window.setTimeout(() => setVisualResetMsg(null), 3000);
  };

  const handleGlobalFeedChange = (feed: GlobalFeedOption) => {
    setSelectedGlobalFeed(feed);
    if (typeof window !== "undefined") {
      localStorage.setItem("rabtv_global_feed", feed);
      syncRegionProfileFromGlobalFeed(feed);
      window.dispatchEvent(
        new CustomEvent("rabtv_global_feed_updated", { detail: feed })
      );
    }
  };

  const handleUpdateChannelChange = (channel: "stable" | "nightly") => {
    setUpdateChannel(channel);
    if (typeof window !== "undefined") {
      localStorage.setItem("rabtv_update_channel", channel);
    }
  };

  const handleKidsLockToggle = async () => {
    if (!kidsLocked) {
      setKidsModeLocked(true);
      setKidsLockedState(true);
      setKidsLockStatus("🧒 Kids Safe Mode locked ON (Under-13 filter active).");
      window.setTimeout(() => setKidsLockStatus(null), 3000);
      return;
    }

    const lockState = getPinLockoutState();
    if (lockState.isLocked) {
      setKidsLockStatus(
        `⏳ Too many attempts. Wait ${lockState.remainingSeconds}s.`
      );
      return;
    }

    const ok = await verifyAgeLockPin(kidsUnlockPin);
    if (!ok) {
      const next = recordPinFailure();
      setKidsUnlockPin("");
      setKidsLockStatus(
        next.isLocked
          ? `🚨 Locked for ${next.remainingSeconds}s due to failed PINs.`
          : `⚠️ Enter your 4–6 digit PIN to turn Kids Mode off (${next.attemptsLeft} tries left).`
      );
      return;
    }

    resetPinFailures();
    setKidsModeLocked(false);
    setKidsLockedState(false);
    setKidsUnlockPin("");
    setKidsLockStatus("🔓 Kids Safe Mode unlocked.");
    window.setTimeout(() => setKidsLockStatus(null), 3000);
  };

  const handleUnifiedProfileUpdate = async (e: React.FormEvent) => {
    e.preventDefault();

    const lockState = getPinLockoutState();
    if (lockState.isLocked) {
      setUnifiedUpdateStatus({
        text: `⏳ PIN cooldown active. Wait ${lockState.remainingSeconds}s.`,
        isError: true,
      });
      return;
    }

    const validCurrent = await verifyAgeLockPin(unifiedAgeCodeInput);
    if (!validCurrent) {
      const next = recordPinFailure();
      setUnifiedUpdateStatus({
        text: next.isLocked
          ? `🚨 Too many failed PINs. Locked for ${next.remainingSeconds}s.`
          : `⚠️ Current 4–6 digit PIN is incorrect (${next.attemptsLeft} tries left).`,
        isError: true,
      });
      setUnifiedAgeCodeInput("");
      return;
    }

    resetPinFailures();

    const parsedAge = parseInt(userAgeInput, 10);
    if (isNaN(parsedAge) || parsedAge < 1 || parsedAge > 120) {
      setUnifiedUpdateStatus({
        text: "⚠️ Please enter a valid age (1–120).",
        isError: true,
      });
      return;
    }

    const trimmedNew = newPasscode.trim();
    const trimmedConfirm = confirmNewPasscode.trim();

    if (trimmedNew || trimmedConfirm) {
      if (!isValidAgeLockPin(trimmedNew)) {
        setUnifiedUpdateStatus({
          text: "⚠️ New PIN must be 4 to 6 digits (numbers only).",
          isError: true,
        });
        return;
      }
      if (trimmedNew !== trimmedConfirm) {
        setUnifiedUpdateStatus({
          text: "⚠️ New PIN codes do not match.",
          isError: true,
        });
        return;
      }
      await saveAgeLockPinSecure(trimmedNew);
    }

    saveUserAge(parsedAge);
    const finalName = profileNameInput.trim() || "Friend";
    if (typeof window !== "undefined") {
      localStorage.setItem("rabtv_profile_name", finalName);
    }
    setSavedProfileName(finalName);

    setUnifiedUpdateStatus({
      text: "✓ Profile & hashed PIN updated securely!",
      isError: false,
    });
    setUnifiedAgeCodeInput("");
    setNewPasscode("");
    setConfirmNewPasscode("");
    window.setTimeout(() => setUnifiedUpdateStatus(null), 3500);
    snapshotActiveProfile();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("rabtv_settings_updated"));
    }
  };

  const handleUpgradeFromProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const name =
      savedProfileName ||
      (typeof window !== "undefined"
        ? localStorage.getItem("rabtv_profile_name")
        : "") ||
      "Friend";
    const age = getSavedUserAge() || parseInt(userAgeInput, 10) || 0;
    const cleanKey = unlockCodeInput.trim();
    if (!cleanKey) return;

    let isValidGitHubCode = false;
    if (isGistConfigured()) {
      isValidGitHubCode = await runSerializedGistTransaction(async () => {
        try {
          const existing = await readGistJsonFile<any[]>("keys.json", [], { force: true });
          if (!Array.isArray(existing)) return false;
          const keysList = [...existing];
          const isWebNow = typeof window !== "undefined" && !(window as any).Capacitor?.isNativePlatform?.();
          const matchedIndex = keysList.findIndex((item: any) =>
            typeof item === "object" && item !== null
              ? String(item.key).trim() === cleanKey
              : String(item).trim() === cleanKey
          );
          if (matchedIndex === -1) return false;

          const found = keysList[matchedIndex];
          const nowIso = new Date().toISOString();
          if (typeof found === "object" && found !== null) {
            const isRevoked = found.revoked === true;
            if (isRevoked) return false;
            const apkAlready = Boolean(
              found.apkClaimed || (!isRevoked && found.active === false)
            );
            if (isWebNow && found.webClaimed === true) return false;
            if (!isWebNow && apkAlready) return false;

            keysList[matchedIndex] = isWebNow
              ? {
                  ...found,
                  active: !apkAlready,
                  revoked: false,
                  apkClaimed: apkAlready,
                  webClaimed: true,
                  webUsedBy: name,
                  webClaimedAt: found.webClaimedAt || nowIso,
                  webLastLoginAt: nowIso,
                  lastLoginAt: nowIso,
                  lastLoginPlatform: "Web",
                  usedBy: found.usedBy || `${name} (Age: ${age})`,
                  claimedAt: found.claimedAt || nowIso,
                }
              : {
                  ...found,
                  active: false,
                  revoked: false,
                  apkClaimed: true,
                  apkUsedBy: `${name} (Age: ${age})`,
                  apkDeviceId: getOrCreateDeviceId(),
                  apkClaimedAt: found.apkClaimedAt || nowIso,
                  apkLastLoginAt: nowIso,
                  lastLoginAt: nowIso,
                  lastLoginPlatform: "Android APK",
                  usedBy: `${name} (Age: ${age})`,
                  deviceId: getOrCreateDeviceId(),
                  claimedAt: found.claimedAt || nowIso,
                };
          } else {
            keysList[matchedIndex] = {
              key: cleanKey,
              active: isWebNow ? true : false,
              revoked: false,
              webClaimed: isWebNow,
              apkClaimed: !isWebNow,
              usedBy: `${name} (Age: ${age})`,
              claimedAt: nowIso,
              lastLoginAt: nowIso,
              lastLoginPlatform: isWebNow ? "Web" : "Android APK",
            };
          }

          return await patchGistFilesSerialized({
            "keys.json": { content: JSON.stringify(keysList) },
          });
        } catch (err) {
          console.error("Upgrade error", err);
          return false;
        }
      });
    }

    if (isValidGitHubCode) {
      if (typeof window !== "undefined") {
        localStorage.setItem("rabtv_access_status", "permanent");
        localStorage.removeItem("rabtv_trial_start_timestamp");
      }
      setIsTrialActive(false);
      sendPermanentActivationAlert(name);
      setUnlockStatusMsg({
        text: "✅ Successfully upgraded to Full Access!",
        isError: false,
      });
      setUnlockCodeInput("");
      window.setTimeout(() => {
        setUnlockStatusMsg(null);
        handleCloseSidebar();
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("rabtv_settings_updated"));
        }
      }, 2500);
    } else {
      setUnlockStatusMsg({
        text: "❌ Invalid unlock code for this profile name and age.",
        isError: true,
      });
    }
  };

  const handleSaveBackup = () => {
    const backupData = {
      ...exportAllSettingsSnapshot(),
      profileName: savedProfileName,
      myList:
        typeof window !== "undefined"
          ? localStorage.getItem("rabtv_my_list")
          : null,
      favorites:
        typeof window !== "undefined"
          ? localStorage.getItem("rabtv_favorites")
          : null,
      backedUpAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(backupData, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "rabtv_profile_backup.json";
    a.click();
    URL.revokeObjectURL(url);
    setBackupStatus("✓ Full profile & style backup exported!");
    window.setTimeout(() => setBackupStatus(null), 3000);
  };

  const handleRestoreBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = JSON.parse(event.target?.result as string);
        const result = importSettingsSnapshot(data);
        if (!result.valid) {
          setBackupStatus("⚠️ Invalid or empty backup file.");
          return;
        }

        if (typeof data.profileName === "string" && data.profileName.trim()) {
          const safeName = data.profileName.trim().slice(0, 25);
          localStorage.setItem("rabtv_profile_name", safeName);
          setSavedProfileName(safeName);
        }
        if (typeof data.myList === "string") {
          localStorage.setItem("rabtv_my_list", data.myList);
        }
        if (typeof data.favorites === "string") {
          localStorage.setItem("rabtv_favorites", data.favorites);
        }

        localStorage.removeItem(DISCLAIMER_ACCEPTED_KEY);
        localStorage.removeItem("rabtv_access_status");
        localStorage.removeItem("rabtv_is_admin");

        onTriggerFirstStartModal();
        handleCloseSidebar();
        setBackupStatus(
          `✓ Restored ${result.appliedCount} settings. Please verify access.`
        );
      } catch {
        setBackupStatus("⚠️ Failed to restore backup file.");
      }
    };
    reader.readAsText(file);
  };

  const crystalSubPanelClass = `rabtv-sb-drop rabtv-sb-armored-subpanel relative w-full px-3.5 py-3.5 sm:px-5 sm:py-4 rounded-2xl mt-2 overflow-hidden box-border border space-y-3.5 ${tokens.subPanel}`;

  const toggleSection = (section: ConsolidatedSection) => {
    const scroller = sidebarContentRef.current;
    const btn = section ? sectionButtonRefs.current[section] : null;
    const isOpening = activeSection !== section;
    const scrollerRectBefore = scroller?.getBoundingClientRect();
    const btnOffsetBefore =
      scrollerRectBefore && btn
        ? btn.getBoundingClientRect().top - scrollerRectBefore.top
        : null;
    const prevScrollTop = scroller?.scrollTop ?? 0;

    setActiveSection((prev) => (prev === section ? null : section));

    // Lock scroll position on the clicked accordion header after layout commit so
    // collapsing an upper panel or expanding a tall menu NEVER jumps you to the bottom!
    if (scroller && section) {
      window.requestAnimationFrame(() => {
        const curScroller = sidebarContentRef.current;
        const curBtn = sectionButtonRefs.current[section];
        if (!curScroller || !curBtn) return;

        const scrollerRect = curScroller.getBoundingClientRect();
        const btnRect = curBtn.getBoundingClientRect();
        const curBtnOffset = btnRect.top - scrollerRect.top;

        if (isOpening) {
          const targetOffset =
            btnOffsetBefore !== null
              ? Math.max(12, Math.min(btnOffsetBefore, scrollerRect.height * 0.42))
              : 16;
          const delta = curBtnOffset - targetOffset;
          if (Math.abs(delta) > 2) {
            curScroller.scrollTop = Math.max(0, curScroller.scrollTop + delta);
          }
        } else if (btnOffsetBefore !== null) {
          const delta = curBtnOffset - btnOffsetBefore;
          curScroller.scrollTop = Math.max(0, prevScrollTop + delta);
        }
      });
    }
  };

  let activeStationName = "Heart Dance";
  for (const stations of Object.values(RADIO_STATIONS)) {
    const match = stations.find(
      (s) =>
        s.url === currentStationUrl ||
        (!currentStationUrl && bgAudio.getCurrentStation().url === s.url)
    );
    if (match) {
      activeStationName = match.name;
      break;
    }
  }

  const holidayOptions = getAllHolidayOptions();

  const renderCrystalAccordionButton = (
    sectionId: ConsolidatedSection,
    icon: string,
    title: string,
    subtitleBadge?: string
  ) => {
    const isActive = activeSection === sectionId;
    return (
      <button
        ref={(el) => {
          if (sectionId) sectionButtonRefs.current[sectionId] = el;
        }}
        type="button"
        onClick={() => toggleSection(sectionId)}
        className={`crystal-menu-pill w-full max-w-full flex items-center justify-between gap-1.5 px-4 sm:px-5 py-2.5 sm:py-3 text-left text-[11.5px] sm:text-xs font-extrabold text-white relative overflow-hidden rounded-2xl border cursor-pointer box-border transition-all duration-200 ease-out hover:brightness-110 active:scale-[0.99] focus:outline-none ${
          isActive ? tokens.accordionActive : tokens.accordionIdle
        }`}
      >
        <div
          className="rabtv-sb-pill-art absolute inset-0 pointer-events-none z-0"
          style={{
            backgroundImage: `url(${isActive ? RABBIT_PILL_ACTIVE : RABBIT_PILL_INACTIVE})`,
            backgroundSize: "100% 100%",
            backgroundRepeat: "no-repeat",
            backgroundPosition: "center center",
            opacity: isActive ? 0.96 : 0.88,
          }}
        >
          <div className="absolute inset-0 bg-gradient-to-b from-[#0c0a09]/35 to-[#0c0a09]/55 w-full h-full" />
        </div>

        <span className="relative z-10 flex items-center gap-2 min-w-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
          <span className="text-sm shrink-0">{icon}</span>
          <span className="truncate">{title}</span>
        </span>

        <div className="relative z-10 flex items-center gap-1.5 shrink-0">
          {subtitleBadge && (
            <span
              className={`rounded-full border px-1.5 py-0.5 text-[8.5px] font-bold whitespace-nowrap max-w-[82px] truncate ${tokens.accordionBadge}`}
            >
              {subtitleBadge}
            </span>
          )}
          <span
            className={`text-[10px] transform transition-transform duration-200 ${
              tokens.accordionCaret
            } ${isActive ? "rotate-180" : ""}`}
          >
            ▼
          </span>
        </div>
      </button>
    );
  };

  return (
    <div className="rabtv-vidsrc-protected rabtv-sb-overlay fixed inset-0 z-[100050] flex justify-end items-center sm:items-start p-2 sm:pt-[76px] xl:pt-[104px] sm:pr-4 sm:pb-3 pointer-events-none">
      <style>{`
        :root, html[data-theme="violet"] { --rabtv-sb-filter: hue-rotate(-78deg) saturate(1.12) brightness(1.02); }
        html[data-theme="red"] { --rabtv-sb-filter: hue-rotate(0deg) saturate(1.08) brightness(1.0); }
        html[data-theme="midnight"] { --rabtv-sb-filter: hue-rotate(-132deg) saturate(1.14) brightness(1.04); }
        html[data-theme="emerald"] { --rabtv-sb-filter: hue-rotate(154deg) saturate(1.10) brightness(1.02); }
        html[data-theme="amber"] { --rabtv-sb-filter: hue-rotate(28deg) saturate(1.14) brightness(1.04); }
        html[data-theme="cyan"] { --rabtv-sb-filter: hue-rotate(-154deg) saturate(1.12) brightness(1.04); }
        .rabtv-sb-pill-art { filter: var(--rabtv-sb-filter); }
        .rabtv-sb-9slice-shell {
          position: absolute;
          top: 0;
          left: 0;
          width: 100%;
          height: 100%;
          background-image: url("${RABBIT_DRAWER_FRAME}");
          background-size: 100% 100%;
          background-position: center center;
          background-repeat: no-repeat;
          filter: var(--rabtv-sb-filter);
          pointer-events: none;
          z-index: 0;
        }

        /* Responsive Drawer Sizing — Full, Clear & Easy to Read in Landscape Phones & Tablets! */
        .rabtv-sb-drawer {
          width: min(430px, calc(100vw - 14px));
          height: calc(100dvh - 16px);
          max-height: calc(100dvh - 16px);
          padding: 48px 28px 48px 28px;
        }
        @media (min-width: 640px) and (min-height: 541px) {
          .rabtv-sb-drawer {
            width: min(440px, calc(100vw - 24px));
            height: calc(100dvh - 104px);
            max-height: calc(100dvh - 104px);
            padding: 50px 36px 50px 36px;
          }
        }
        @media (max-height: 540px) {
          .rabtv-sb-overlay {
            padding: 6px 10px !important;
            align-items: stretch !important;
          }
          .rabtv-sb-drawer {
            width: min(560px, calc(100vw - 20px)) !important;
            max-width: min(560px, calc(100vw - 20px)) !important;
            height: calc(100dvh - 12px) !important;
            max-height: calc(100dvh - 12px) !important;
            padding: 32px 30px 32px 30px !important;
          }
          .rabtv-sb-scroll-up {
            top: 6px !important;
            height: 20px !important;
          }
          .rabtv-sb-scroll-down {
            bottom: 6px !important;
            height: 20px !important;
          }
        }

        /* Armored Profile Header Card */
        [data-tour="sidebar-profile-header"] {
          position: relative;
          background-color: #0c0a09 !important;
          background-image: linear-gradient(180deg, rgba(12,10,9,0.52), rgba(12,10,9,0.72)), url("${RABBIT_STAT_CARD_BG}");
          background-size: 100% 100%;
          background-position: center center;
          padding: 14px 16px !important;
        }
        /* Armored Expanded Accordion Sub-Panels (Safe Inset Inside Metal Frame!) */
        .rabtv-sb-armored-subpanel {
          position: relative;
          background-color: #0c0a09 !important;
          background-image: linear-gradient(180deg, rgba(12,10,9,0.74), rgba(12,10,9,0.86)), url("${RABBIT_SUBPANEL_BG}");
          background-size: 100% 100%;
          background-position: center center;
          background-repeat: no-repeat;
        }

        /* Pixel-Calibrated Armored Dropdown (Text strictly inside left bay 4.5%-67%, Flag/Icon centered in right black box 83.6%, Caret on right cap 4.8%) */
        .rabtv-sb-select-shell {
          position: relative;
          width: 100%;
          height: 42px;
          border-radius: 12px;
          overflow: hidden;
          background-color: #0c0a09;
        }
        .rabtv-sb-select-shell-bg {
          position: absolute;
          inset: 0;
          background-image: linear-gradient(180deg, rgba(12,10,9,0.24), rgba(12,10,9,0.44)), url("${RABBIT_DROPDOWN_BG}");
          background-size: 100% 100%;
          background-position: center center;
          background-repeat: no-repeat;
          filter: var(--rabtv-sb-filter);
          pointer-events: none;
          z-index: 0;
        }
        .rabtv-sb-select-armored {
          position: relative;
          z-index: 10;
          width: 100%;
          height: 100%;
          background: transparent !important;
          background-image: none !important;
          border: 0 !important;
          padding-left: clamp(14px, 5.2%, 22px) !important;
          padding-right: 33% !important;
          color: #ffffff;
          font-size: 11.5px;
          font-weight: 800;
          cursor: pointer;
          text-overflow: ellipsis;
          white-space: nowrap;
          overflow: hidden;
          appearance: none;
          -webkit-appearance: none;
          -moz-appearance: none;
        }
        .rabtv-sb-select-armored:focus {
          outline: none;
        }
        .rabtv-sb-select-badge {
          position: absolute;
          left: 83.6%;
          top: 50%;
          transform: translate(-50%, -50%);
          z-index: 15;
          pointer-events: none;
          font-size: 14px;
          line-height: 1;
          width: 24px;
          height: 24px;
          display: flex;
          align-items: center;
          justify-content: center;
          filter: drop-shadow(0 1px 3px rgba(0, 0, 0, 0.92));
        }
        .rabtv-sb-select-caret {
          position: absolute;
          right: 4.8%;
          top: 50%;
          transform: translateY(-50%);
          z-index: 15;
          pointer-events: none;
          font-size: 9px;
          color: rgba(255, 255, 255, 0.88);
          line-height: 1;
        }

        /* Multi-Line Option Cards (Poster Frame Style, Poster Info Layout, Messenger/Referral Launchers) — Safe Inset Past Beveled Side Rails! */
        .rabtv-sb-option-card {
          background-color: transparent !important;
          background-image: linear-gradient(180deg, rgba(12,10,9,0.52), rgba(12,10,9,0.74)), url("${RABBIT_STAT_CARD_BG}") !important;
          background-size: 100% 100% !important;
          background-position: center center !important;
          border: 0 !important;
          box-shadow: none !important;
          padding: 13px 22px !important;
          text-shadow: 0 1px 3px rgba(0, 0, 0, 0.96);
        }
        .rabtv-sb-option-card--active {
          background-image: linear-gradient(180deg, rgba(12,10,9,0.22), rgba(12,10,9,0.44)), url("${RABBIT_STAT_CARD_BG}") !important;
          filter: var(--rabtv-sb-filter) brightness(1.16) saturate(1.15);
          box-shadow: 0 0 18px var(--rabtv-neon-glow) !important;
        }

        /* ALL Sidebar Buttons & Action Links (including 3-col / 4-col grid tiles & chips!) get our Armored Button Images!
           ONLY Toggle switches (h-6 w-11) and Mascot Avatar squares (.rabtv-sb-mascot-tile) stay excluded. */
        [data-tour="sidebar"] .rabtv-sb-armored-subpanel button:not([class*="h-6 w-11"]):not(.rabtv-sb-option-card):not(.rabtv-sb-mascot-tile),
        [data-tour="sidebar"] .rabtv-sb-armored-subpanel a,
        [data-tour="sidebar"] .rabtv-sb-armored-subpanel label.rabtv-sb-armored-btn,
        [data-tour="sidebar-profile-header"] button,
        [data-tour="sidebar-support"] button,
        [data-tour="sidebar-updates"] button,
        [data-tour="sidebar-license"] button,
        [data-tour="sidebar"] button.rabtv-sb-admin-btn {
          background-color: transparent !important;
          background-image: linear-gradient(180deg, rgba(12,10,9,0.34), rgba(12,10,9,0.54)), url("${RABBIT_ACTION_BTN_IDLE}") !important;
          background-size: 100% 100% !important;
          background-position: center center !important;
          border: 0 !important;
          text-shadow: 0 1px 4px rgba(0, 0, 0, 0.96);
        }
        /* Active / Primary Highlighted Sidebar Buttons use our Crimson/Theme Active Armored Button Plate (Zero Ugly Square Ring!) */
        [data-tour="sidebar"] .rabtv-sb-armored-subpanel button[class*="bg-gradient-to-r"]:not(.rabtv-sb-option-card):not(.rabtv-sb-mascot-tile),
        [data-tour="sidebar"] .rabtv-sb-armored-subpanel a[class*="bg-gradient-to-r"],
        [data-tour="sidebar-support"] button[class*="bg-gradient-to-r"],
        [data-tour="sidebar-updates"] button[class*="bg-gradient-to-r"],
        [data-tour="sidebar-license"] button[class*="bg-gradient-to-r"],
        [data-tour="sidebar"] button.rabtv-sb-admin-btn {
          background-image: linear-gradient(180deg, rgba(12,10,9,0.18), rgba(12,10,9,0.34)), url("${RABBIT_ACTION_BTN_PRIMARY}") !important;
          background-size: 100% 100% !important;
          background-position: center center !important;
          filter: var(--rabtv-sb-filter);
          border: 0 !important;
        }
        /* Safe centered padding for standard 1-col / 2-col buttons vs compact 3-col / 4-col grid tiles */
        [data-tour="sidebar"] .rabtv-sb-armored-subpanel button:not([class*="h-6 w-11"]):not(.rabtv-sb-option-card):not(.rabtv-sb-mascot-tile):not(.rabtv-sb-tile-btn):not(.rabtv-sb-chip-btn) {
          padding-left: 14px;
          padding-right: 14px;
        }
        [data-tour="sidebar"] button.rabtv-sb-tile-btn {
          padding-left: 8px !important;
          padding-right: 8px !important;
          min-height: 36px;
        }
        [data-tour="sidebar"] button.rabtv-sb-chip-btn {
          padding: 5px 11px !important;
        }
        /* Disable Chromium CSS Scroll Anchoring so expanding/collapsing accordions NEVER jumps to the bottom! */
        .rabtv-sb-scroll-bay,
        .rabtv-sb-scroll-bay * {
          overflow-anchor: none !important;
        }
        .rabtv-sb-drawer {
          contain: layout style paint;
        }
        .rabtv-sb-fade-cap-top {
          position: absolute;
          top: 44px;
          left: 24px;
          right: 24px;
          height: 18px;
          background: linear-gradient(to bottom, rgba(12, 10, 9, 0.94), transparent);
          pointer-events: none;
          z-index: 15;
        }
        .rabtv-sb-fade-cap-bottom {
          position: absolute;
          bottom: 44px;
          left: 24px;
          right: 24px;
          height: 18px;
          background: linear-gradient(to top, rgba(12, 10, 9, 0.94), transparent);
          pointer-events: none;
          z-index: 15;
        }
        @media (max-height: 540px) {
          .rabtv-sb-fade-cap-top { top: 30px; }
          .rabtv-sb-fade-cap-bottom { bottom: 30px; }
        }
        @keyframes crystalBladeSwipeIn {
          0% {
            opacity: 0;
            transform: translate3d(24px, 0, 0);
          }
          100% {
            opacity: 1;
            transform: translate3d(0, 0, 0);
          }
        }
        @keyframes rabtvSbDropIn {
          0% { opacity: 0; transform: translate3d(0, -6px, 0); }
          100% { opacity: 1; transform: translate3d(0, 0, 0); }
        }
        .animate-crystal-blade-in {
          animation: crystalBladeSwipeIn 0.18s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        .rabtv-sb-drop {
          animation: rabtvSbDropIn 150ms ease-out forwards;
        }
        /* Fast GPU-Friendly Hover/Focus Feedback (No VRAM-Heavy will-change Layer Spam!) */
        .crystal-menu-pill,
        .rabtv-sb-pop-item {
          position: relative;
          transition: transform 140ms ease, border-color 140ms ease;
        }
        .crystal-menu-pill:hover,
        .crystal-menu-pill:focus-visible,
        .rabtv-sb-pop-item:hover,
        .rabtv-sb-pop-item:focus-visible {
          transform: scale(1.015);
          z-index: 12;
        }
        .crystal-menu-pill:active,
        .rabtv-sb-pop-item:active {
          transform: scale(0.985);
        }
        @media (prefers-reduced-motion: reduce) {
          .animate-crystal-blade-in, .rabtv-sb-drop { animation: none !important; }
          .crystal-menu-pill, .rabtv-sb-pop-item { transition: none !important; }
        }
      `}</style>

      {/* Direct Backdrop Behind Sidebar: ONLY clicking OR scrolling directly on this backdrop closes the sidebar */}
      <div
        className="fixed inset-0 bg-black/38 backdrop-blur-[3px] pointer-events-auto"
        onClick={handleBackdropClick}
        onWheel={handleBackdropWheel}
        onTouchStart={handleBackdropTouchStart}
        onTouchMove={handleBackdropTouchMove}
        onTouchEnd={handleBackdropTouchEnd}
      />

      {/* Armored Punk-Neon Console Blade Drawer (Stops all pointer/wheel/touch bubbling so background never moves!) */}
      <div
        data-tour="sidebar"
        onClick={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        className={`rabtv-sb-drawer relative rounded-[28px] bg-[#0c0a09]/98 flex flex-col z-10 animate-crystal-blade-in overflow-hidden pointer-events-auto box-border ${tokens.drawerShell}`}
      >
        {/* 9-Sliced Punk-Neon Armored Outer Frame */}
        <div className="rabtv-sb-9slice-shell" aria-hidden="true" />
        <div
          className={`absolute inset-0 bg-gradient-to-b pointer-events-none z-0 ${tokens.drawerOverlay}`}
        />

        {/* Scroll Up Arrow Button */}
        <button
          type="button"
          onClick={() => handleScrollSidebar("up")}
          className={`rabtv-sb-scroll-up absolute top-3.5 left-1/2 -translate-x-1/2 z-20 w-14 h-6 border rounded-full flex items-center justify-center text-xs font-bold transition hover:scale-105 cursor-pointer ${tokens.scrollBtn}`}
          title="Scroll Up"
          aria-label="Scroll sidebar up"
        >
          ▲
        </button>

        {/* Zero-Cost Edge Fade Caps (replaces expensive offscreen scroll masking on Android TV!) */}
        <div className="rabtv-sb-fade-cap-top" aria-hidden="true" />
        <div className="rabtv-sb-fade-cap-bottom" aria-hidden="true" />

        {/* Scrollable Inner Container (overflow-anchor: none prevents jump-to-bottom on menu expand!) */}
        <div
          ref={sidebarContentRef}
          className="rabtv-sb-scroll-bay flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y px-2 pt-3 pb-7 w-full max-w-full rounded-2xl scrollbar-none relative z-10 box-border"
        >
          <div className="relative z-10 flex flex-col w-full box-border space-y-3 pb-4">
            {/* Crystal Profile Header Bar (Constrained & Non-Squishing Inside Neon Frame) */}
            <div
              data-tour="sidebar-profile-header"
              className={`flex flex-col gap-2.5 rounded-2xl border p-3 shadow-lg w-full max-w-full overflow-hidden box-border ${tokens.headerBar}`}
            >
              <div className="flex items-center gap-2.5 min-w-0 w-full">
                <MascotAvatar
                  mascot={profileMascot}
                  size="md"
                  rounded="xl"
                  className={`border shrink-0 ${tokens.avatarFrame}`}
                  alt={savedProfileName || "User Profile"}
                />
                <div className="min-w-0 flex-1">
                  <h3
                    className={`text-sm font-black tracking-wide truncate ${getPrimaryAccentColor(
                      appTheme
                    )}`}
                  >
                    {savedProfileName || "User Profile"}
                  </h3>
                  <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                    <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-bold whitespace-nowrap">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      <span>Online</span>
                    </span>
                    <span
                      className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border whitespace-nowrap ${tokens.subBox} ${tokens.mutedText}`}
                    >
                      {ramMode === "low"
                        ? "1-2GB Stick"
                        : ramMode === "high"
                          ? "High RAM"
                          : "Auto RAM"}
                    </span>
                    {seniorEasyMode && (
                      <span
                        className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border whitespace-nowrap ${tokens.accordionBadge}`}
                      >
                        Easy
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div
                className={`grid gap-2 w-full ${
                  platformCaps.showHouseholdProfileSwitcher
                    ? "grid-cols-2"
                    : "grid-cols-1"
                }`}
              >
                {platformCaps.showHouseholdProfileSwitcher && (
                  <button
                    type="button"
                    onClick={() => {
                      handleCloseSidebar();
                      triggerOpenProfileSwitcher();
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-xl border text-[11px] font-extrabold whitespace-nowrap transition active:scale-95 cursor-pointer ${tokens.subtlePill}`}
                    title="Switch or Manage Household Profiles"
                  >
                    👥 Profiles
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCloseSidebar}
                  className={`w-full px-2.5 py-1.5 rounded-xl border text-[11px] font-bold whitespace-nowrap transition active:scale-95 cursor-pointer ${tokens.secondaryBtn}`}
                >
                  ✕ Close
                </button>
              </div>

              <div className="flex items-center gap-1.5 w-full">
                <button
                  type="button"
                  onClick={() => {
                    handleCloseSidebar();
                    void triggerDeviceCastPicker();
                  }}
                  className={`flex-1 px-2.5 py-2 rounded-xl border text-[11px] font-black whitespace-nowrap transition active:scale-95 cursor-pointer ${
                    castState.active
                      ? "bg-emerald-600/85 border-emerald-300/75 text-white shadow-lg"
                      : tokens.subtlePill
                  }`}
                  title="Cast to TV (Samsung Smart View, AirPlay, Chromecast) in Landscape Mode"
                >
                  {castState.active
                    ? `📺 Casting${castState.displayName ? ` (${castState.displayName})` : " • Landscape"}`
                    : "📺 Cast to TV"}
                </button>
                {castState.active && (
                  <button
                    type="button"
                    onClick={() => void stopCastMode()}
                    className="shrink-0 px-2.5 py-2 rounded-xl border border-red-400/55 bg-red-950/80 hover:bg-red-800 text-[10.5px] font-black text-red-100 cursor-pointer"
                    title="Exit Cast Landscape Mode"
                  >
                    Stop
                  </button>
                )}
              </div>
            </div>

            {/* CONSOLIDATED CRYSTAL NEON ACCORDIONS */}
            <div className="space-y-2.5 w-full box-border pt-0.5">
              {/* 1. FEED, STARTUP & HISTORY */}
              <div data-tour="sidebar-feed-history" className="w-full box-border">
                {renderCrystalAccordionButton(
                  "feedAndHistory",
                  "🌐",
                  "Feed & Startup",
                  selectedGlobalFeed === "All (Default)"
                    ? startupTab
                    : selectedGlobalFeed
                )}

                {activeSection === "feedAndHistory" && (
                  <div className={crystalSubPanelClass}>
                    {/* Device-Auto App Language & 1-Tap Revert to English */}
                    <div
                      data-no-translate="true"
                      className={`pb-3 mb-2.5 border-b space-y-2 ${tokens.dividerBorder}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className={`text-[11px] font-extrabold ${tokens.accentText}`}>
                          🗣️ App Display Language
                        </p>
                        <span className={`text-[9.5px] font-bold ${tokens.subMutedText}`}>
                          Device: {getDeviceLanguageCode().toUpperCase()}
                        </span>
                      </div>

                      {(() => {
                        const activeLangEntry =
                          SUPPORTED_APP_LANGUAGES.find((l) => l.code === appLangPref) ||
                          SUPPORTED_APP_LANGUAGES.find((l) => l.code === effectiveAppLang) ||
                          SUPPORTED_APP_LANGUAGES[0];
                        const { badge: langBadge } = splitLeadingBadgeAndText(
                          activeLangEntry?.nativeLabel || "",
                          "🌐"
                        );
                        return (
                          <div className="rabtv-sb-select-shell">
                            <div className="rabtv-sb-select-shell-bg" aria-hidden="true" />
                            <select
                              value={appLangPref}
                              onChange={(e) => {
                                const val = e.target.value;
                                setAppLangPref(val);
                                setAppLanguagePreference(val);
                                setEffectiveAppLang(getEffectiveAppLanguage());
                              }}
                              aria-label="App Display Language"
                              className="rabtv-sb-select-armored"
                            >
                              {SUPPORTED_APP_LANGUAGES.map((lang) => {
                                const { text: cleanLangText } = splitLeadingBadgeAndText(
                                  lang.nativeLabel,
                                  "🌐"
                                );
                                return (
                                  <option
                                    key={lang.code}
                                    value={lang.code}
                                    className={tokens.optionBg}
                                  >
                                    {cleanLangText}
                                  </option>
                                );
                              })}
                            </select>
                            <span className="rabtv-sb-select-badge" aria-hidden="true">
                              {langBadge}
                            </span>
                            <span className="rabtv-sb-select-caret" aria-hidden="true">
                              ▼
                            </span>
                          </div>
                        );
                      })()}

                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-[10px] truncate ${tokens.subMutedText}`}>
                          Active: <strong className="text-white">{getLanguageDisplayLabel(effectiveAppLang)}</strong>
                        </span>
                        {effectiveAppLang !== "en" && (
                          <button
                            type="button"
                            onClick={() => {
                              revertAppToEnglish();
                              setAppLangPref("en");
                              setEffectiveAppLang("en");
                            }}
                            className="rabtv-sb-chip-btn shrink-0 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 text-[10px] font-black text-white cursor-pointer"
                          >
                            ↺ Revert to English
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className={`text-[11px] font-bold ${tokens.mutedText}`}>
                          Region / Language Catalog Feed:
                        </p>
                        {selectedGlobalFeed !== "All (Default)" && (
                          <button
                            type="button"
                            onClick={() => {
                              resetRegionalSuiteToDefault();
                              setSelectedGlobalFeed("All (Default)");
                            }}
                            className="rabtv-sb-chip-btn shrink-0 rounded-lg bg-white/10 hover:bg-white/20 px-2 py-0.5 text-[9.5px] font-extrabold text-zinc-200 cursor-pointer"
                          >
                            ↺ Reset Global
                          </button>
                        )}
                      </div>
                      <div className="rabtv-sb-select-shell">
                        <div className="rabtv-sb-select-shell-bg" aria-hidden="true" />
                        <select
                          value={selectedGlobalFeed}
                          onChange={(e) =>
                            handleGlobalFeedChange(
                              e.target.value as GlobalFeedOption
                            )
                          }
                          aria-label="Region and Language Catalog Feed"
                          className="rabtv-sb-select-armored"
                        >
                          {globalFeedOptions.map((opt) => (
                            <option
                              key={opt}
                              value={opt}
                              className={tokens.optionBg}
                            >
                              {opt}
                            </option>
                          ))}
                        </select>
                        <span className="rabtv-sb-select-badge" aria-hidden="true">
                          {GLOBAL_FEED_BADGE_ICON[selectedGlobalFeed] || "🌐"}
                        </span>
                        <span className="rabtv-sb-select-caret" aria-hidden="true">
                          ▼
                        </span>
                      </div>
                      <p className={`text-[9.5px] leading-snug ${tokens.subMutedText}`}>
                        Prioritizes your chosen language &amp; region first, then automatically fills any gaps with your secondary language so catalogs are never empty.
                      </p>
                    </div>

                    <div className={`pt-2.5 border-t ${tokens.dividerBorder}`}>
                      <p className={`text-[11px] font-bold mb-1.5 ${tokens.mutedText}`}>
                        Favorite Startup Screen:
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {STARTUP_TAB_OPTIONS.map((tab) => (
                          <button
                            key={tab}
                            type="button"
                            onClick={() => {
                              setStartupTab(tab);
                              setStartupTabState(tab);
                            }}
                            className={`rounded-xl min-h-[36px] py-2 px-2.5 text-[10.5px] font-bold whitespace-nowrap truncate transition-all cursor-pointer hover:scale-[1.03] ${
                              startupTab === tab
                                ? `${getPrimaryBgColor(
                                    appTheme
                                  )} text-white shadow-md`
                                : tokens.subtlePill
                            }`}
                          >
                            {tab}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className={`pt-2.5 border-t space-y-2 ${tokens.dividerBorder}`}>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className={`font-bold ${tokens.mutedText}`}>
                          ⭐ Pinned Live Channels:
                        </span>
                        <span className={`font-extrabold ${tokens.accentText}`}>
                          {favoriteChannelCount} / {MAX_FAVORITE_CHANNELS}
                        </span>
                      </div>

                      <div
                        className={`grid gap-2 ${
                          remoteBranding.liveTvEnabled !== false
                            ? "grid-cols-2"
                            : "grid-cols-1"
                        }`}
                      >
                        {remoteBranding.liveTvEnabled !== false && (
                          <Link
                            to="/live-tv"
                            onClick={handleCloseSidebar}
                            className={`flex min-h-[38px] items-center justify-center gap-1 rounded-xl px-3 py-2 text-[11px] font-bold whitespace-nowrap transition hover:scale-[1.02] ${tokens.subtlePill}`}
                          >
                            <span>📡 Live TV</span>
                          </Link>
                        )}
                        <Link
                          to="/watch-history"
                          onClick={handleCloseSidebar}
                          className={`flex min-h-[38px] items-center justify-center gap-1 rounded-xl px-3 py-2 text-[11px] font-extrabold whitespace-nowrap shadow-md transition hover:scale-[1.02] ${getPrimaryBgColor(
                            appTheme
                          )}`}
                        >
                          <span>🕒 History</span>
                        </Link>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 2. THEMES, POSTER STYLES & HOLIDAY OVERLAY */}
              <div data-tour="sidebar-themes-posters" className="w-full box-border">
                {renderCrystalAccordionButton(
                  "themesAndScale",
                  "🎨",
                  "Themes & Posters",
                  appTheme.toUpperCase()
                )}

                {activeSection === "themesAndScale" && (
                  <div className={crystalSubPanelClass}>
                    {/* App Themes */}
                    <div>
                      <p className={`text-[11px] mb-1.5 font-bold ${tokens.mutedText}`}>
                        Neon App Theme:
                      </p>
                      <div className="grid grid-cols-2 gap-2 w-full">
                        {allThemesList.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => onThemeChange(t.id)}
                            className={`rounded-xl min-h-[36px] py-2 px-3 text-[11px] font-bold whitespace-nowrap truncate transition-all text-center w-full cursor-pointer hover:scale-[1.03] ${
                              appTheme === t.id
                                ? `${getPrimaryBgColor(
                                    t.id
                                  )} text-white shadow-md`
                                : tokens.subtlePill
                            }`}
                          >
                            {formatCompactThemeLabel(t.id, t.label)}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Poster Corner Shape */}
                    <div className={`pt-2.5 border-t ${tokens.dividerBorder}`}>
                      <p className={`text-[11px] mb-1.5 font-bold ${tokens.mutedText}`}>
                        Poster Corner Shape:
                      </p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {POSTER_SHAPE_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setPosterShape(opt.id);
                              setPosterShapeState(opt.id);
                            }}
                            className={`rabtv-sb-tile-btn rounded-xl min-h-[44px] py-2 px-1.5 text-[10px] font-bold leading-snug text-center flex items-center justify-center transition-all cursor-pointer hover:scale-[1.03] ${
                              posterShape === opt.id
                                ? `${getPrimaryBgColor(
                                    appTheme
                                  )} text-white shadow-md`
                                : tokens.subtlePill
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Poster Frame Style */}
                    <div className={`pt-2.5 border-t ${tokens.dividerBorder}`}>
                      <p className={`text-[11px] mb-1.5 font-bold ${tokens.mutedText}`}>
                        Poster Frame Style:
                      </p>
                      <div className="space-y-1.5">
                        {POSTER_CARD_STYLE_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setPosterCardStyle(opt.id);
                              setPosterCardStyleState(opt.id);
                            }}
                            className={`rabtv-sb-option-card w-full rounded-xl text-left border transition-all cursor-pointer hover:scale-[1.01] ${
                              posterCardStyle === opt.id
                                ? `rabtv-sb-option-card--active text-white`
                                : `${tokens.subBox} text-white/90 hover:border-white/35`
                            }`}
                          >
                            <span className="block text-xs font-extrabold">
                              {opt.label}
                            </span>
                            <span className="block text-[10px] opacity-85">
                              {opt.desc}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Poster Info Layout */}
                    <div className={`pt-2.5 border-t ${tokens.dividerBorder}`}>
                      <p className={`text-[11px] mb-1.5 font-bold ${tokens.mutedText}`}>
                        Poster Information Layout:
                      </p>
                      <div className="space-y-1.5">
                        {POSTER_INFO_LAYOUT_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setPosterInfoLayout(opt.id);
                              setPosterInfoLayoutState(opt.id);
                            }}
                            className={`rabtv-sb-option-card w-full rounded-xl text-left border transition-all cursor-pointer hover:scale-[1.01] ${
                              posterInfoLayout === opt.id
                                ? `rabtv-sb-option-card--active text-white`
                                : `${tokens.subBox} text-white/90 hover:border-white/35`
                            }`}
                          >
                            <span className="block text-xs font-extrabold">
                              {opt.label}
                            </span>
                            <span className="block text-[10px] opacity-85">
                              {opt.desc}
                            </span>
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-3">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white">
                            Show Rating & Status Badges
                          </p>
                          <p className={`text-[10px] ${tokens.mutedText}`}>
                            Toggle floating star tags on posters.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const next = !showPosterBadges;
                            setShowPosterBadges(next);
                            setShowPosterBadgesState(next);
                          }}
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                            showPosterBadges
                              ? tokens.toggleActive
                              : tokens.toggleOff
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                              showPosterBadges
                                ? "translate-x-6"
                                : "translate-x-1"
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    {/* Catalog Card Size */}
                    <div className={`pt-2.5 border-t ${tokens.dividerBorder}`}>
                      <p className={`text-[11px] mb-1.5 font-bold ${tokens.mutedText}`}>
                        Catalog Poster Grid Size:
                      </p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(["small", "medium", "large"] as CardSize[]).map(
                          (size) => (
                            <button
                              key={size}
                              type="button"
                              onClick={() => onSizeChange(size)}
                              className={`rabtv-sb-tile-btn rounded-xl py-2 px-2 text-xs font-bold capitalize transition-all cursor-pointer hover:scale-105 ${
                                cardSize === size
                                  ? `${getPrimaryBgColor(
                                      appTheme
                                    )} text-white shadow-md`
                                  : tokens.subtlePill
                              }`}
                            >
                              {size}
                            </button>
                          )
                        )}
                      </div>
                    </div>

                    {/* History Page Overscale */}
                    <div className={`pt-2.5 border-t ${tokens.dividerBorder}`}>
                      <p className={`text-[11px] mb-1.5 font-bold ${tokens.mutedText}`}>
                        Watch History Overscale:
                      </p>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(
                          ["off", "20%", "50%", "80%"] as HistoryScale[]
                        ).map((scale) => (
                          <button
                            key={scale}
                            type="button"
                            onClick={() => onHistoryOverscaleChange(scale)}
                            className={`rabtv-sb-tile-btn rounded-xl py-2 px-1 text-[11px] font-bold capitalize transition-all cursor-pointer hover:scale-105 ${
                              historyOverscale === scale
                                ? `${getPrimaryBgColor(
                                    appTheme
                                  )} text-white shadow-md`
                                : tokens.subtlePill
                            }`}
                          >
                            {scale === "off" ? "Off" : `+${scale}`}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 3D Seasonal Holiday Overlay Mode */}
                    <div className={`pt-2.5 border-t ${tokens.dividerBorder}`}>
                      <p className={`text-[11px] mb-1.5 font-bold ${tokens.mutedText}`}>
                        ✨ 3D Seasonal Holiday Overlay:
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {holidayOptions.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setHolidayPreviewOverride(opt.id);
                              setHolidayOverrideState(opt.id);
                            }}
                            className={`rounded-xl py-1.5 px-2 text-[10px] font-bold truncate transition-all cursor-pointer hover:scale-[1.03] ${
                              holidayOverride === opt.id
                                ? `${getPrimaryBgColor(
                                    appTheme
                                  )} text-white shadow-md`
                                : tokens.subtlePill
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Neon Glow Intensity + Safe Visual Reset */}
                    <div className={`pt-2.5 border-t space-y-2.5 ${tokens.dividerBorder}`}>
                      <div>
                        <p className={`text-[11px] mb-1.5 font-bold ${tokens.mutedText}`}>
                          Neon Glow Intensity:
                        </p>
                        <div className="grid grid-cols-3 gap-1.5">
                          {GLOW_INTENSITY_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                setGlowIntensity(opt.id);
                                setGlowIntensityState(opt.id);
                              }}
                              className={`rabtv-sb-tile-btn rounded-xl py-2 px-1.5 text-[10px] font-bold transition-all cursor-pointer hover:scale-105 ${
                                glowIntensity === opt.id
                                  ? `${getPrimaryBgColor(
                                      appTheme
                                    )} text-white shadow-md`
                                  : tokens.subtlePill
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Device Splash Intro Video Selector (Main Account Only) */}
                      <div className={`pt-2.5 border-t ${tokens.dividerBorder}`}>
                        <SplashIntroSelector
                          appTheme={appTheme}
                          getPrimaryBgColor={getPrimaryBgColor}
                          subBoxClass={tokens.subBox}
                          subtlePillClass={tokens.subtlePill}
                          accentTextClass={tokens.accentText}
                          mutedTextClass={tokens.mutedText}
                          dividerBorderClass={tokens.dividerBorder}
                        />
                      </div>

                      <button
                        type="button"
                        onClick={handleResetVisualDefaults}
                        className={`w-full py-2 px-2 rounded-xl border text-[11px] font-bold transition cursor-pointer ${tokens.secondaryBtn}`}
                      >
                        ↺ Reset Visual & Poster Defaults
                      </button>
                      {visualResetMsg && (
                        <p className="text-[11px] font-bold text-emerald-400 text-center">
                          {visualResetMsg}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* 3. BACKGROUND LOBBY RADIO */}
              <div data-tour="sidebar-radio" className="w-full box-border">
                {renderCrystalAccordionButton(
                  "audio",
                  "🎵",
                  "Lobby Radio",
                  bgMusicState === "playing"
                    ? `${Math.round(bgMusicVolume * 100)}%`
                    : "MUTED"
                )}

                {activeSection === "audio" && (
                  <div className={crystalSubPanelClass}>
                    <div
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${tokens.subBox}`}
                    >
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider shrink-0 ${tokens.subMutedText}`}
                      >
                        Station:
                      </span>
                      <span className={`text-xs font-extrabold truncate ${tokens.accentText}`}>
                        📻 {activeStationName}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => onBackgroundAudioToggle("playing")}
                        className={`rounded-xl py-2 text-xs font-bold transition-all cursor-pointer hover:scale-[1.03] ${
                          bgMusicState === "playing"
                            ? `${getPrimaryBgColor(
                                appTheme
                              )} text-white shadow-md`
                            : tokens.subtlePill
                        }`}
                      >
                        🎵 Radio ON
                      </button>
                      <button
                        type="button"
                        onClick={() => onBackgroundAudioToggle("muted")}
                        className={`rounded-xl py-2 text-xs font-bold transition-all cursor-pointer hover:scale-[1.03] ${
                          bgMusicState === "muted"
                            ? `${getPrimaryBgColor(
                                appTheme
                              )} text-white shadow-md`
                            : tokens.subtlePill
                        }`}
                      >
                        🔇 Radio Off
                      </button>
                    </div>

                    <div className={`pt-2 border-t space-y-1.5 ${tokens.dividerBorder}`}>
                      <div className="flex items-center justify-between">
                        <p className={`text-[11px] font-bold ${tokens.mutedText}`}>
                          Music Volume:
                        </p>
                        <span className={`text-[11px] font-bold ${tokens.accentText}`}>
                          {Math.round(bgMusicVolume * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        value={bgMusicVolume}
                        onChange={(e) =>
                          handleVolumeChange(parseFloat(e.target.value))
                        }
                        className={`w-full h-1.5 rounded-lg appearance-none cursor-pointer ${tokens.sliderClass}`}
                      />
                    </div>

                    <div className={`pt-2 border-t ${tokens.dividerBorder}`}>
                      <p className={`text-[11px] mb-2 font-bold ${tokens.mutedText}`}>
                        Select Channel by Genre:
                      </p>
                      <div className="max-h-40 overflow-y-auto space-y-1.5 pr-0.5 scrollbar-none">
                        {Object.entries(RADIO_STATIONS).map(
                          ([category, stations]) => {
                            const hasActiveStation = stations.some(
                              (s) =>
                                currentStationUrl === s.url ||
                                (!currentStationUrl &&
                                  bgAudio.getCurrentStation().url === s.url)
                            );

                            return (
                              <details
                                key={category}
                                open={
                                  hasActiveStation ||
                                  category.toLowerCase().includes("2000")
                                }
                                className={`group rounded-xl border overflow-hidden ${tokens.subBox}`}
                              >
                                <summary
                                  className={`flex items-center justify-between px-3 py-1.5 text-xs font-bold cursor-pointer select-none hover:bg-white/10 transition ${tokens.accentText}`}
                                >
                                  <span className="flex items-center gap-2 truncate pr-2">
                                    <span>📁 {category}</span>
                                    <span
                                      className={`text-[9px] px-1.5 py-0.5 rounded-full bg-white/10 ${tokens.mutedText}`}
                                    >
                                      {stations.length}
                                    </span>
                                  </span>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {hasActiveStation && (
                                      <span
                                        className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"
                                        title="Active stream in this category"
                                      />
                                    )}
                                    <span className="transform group-open:rotate-180 transition-transform text-[10px]">
                                      ▼
                                    </span>
                                  </div>
                                </summary>

                                <div
                                  className={`p-1.5 space-y-1 border-t ${tokens.detailsBody}`}
                                >
                                  {stations.map((station) => {
                                    const isSelected =
                                      currentStationUrl === station.url ||
                                      (!currentStationUrl &&
                                        bgAudio.getCurrentStation().url ===
                                          station.url);
                                    return (
                                      <button
                                        key={station.url}
                                        type="button"
                                        onClick={() =>
                                          handleStationSelect(station.url)
                                        }
                                        className={`rabtv-sb-pop-item w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-between cursor-pointer ${
                                          isSelected
                                            ? `${getPrimaryBgColor(
                                                appTheme
                                              )} text-white shadow-md`
                                            : tokens.subtlePill
                                        }`}
                                      >
                                        <span className="truncate pr-1">
                                          🎵 {station.name}
                                        </span>
                                        {isSelected && (
                                          <span className="text-[9px] shrink-0 font-bold bg-black/50 px-1.5 py-0.5 rounded">
                                            ▶ LIVE
                                          </span>
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              </details>
                            );
                          }
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 4. PROFILE, PIN, PERSONALIZATION & SENIOR / TV MODE */}
              <div data-tour="sidebar-profile-accessibility" className="w-full box-border">
                {renderCrystalAccordionButton(
                  "profileAndAccessibility",
                  "🔒",
                  "Profile & Senior/TV",
                  kidsLocked ? "KIDS" : seniorEasyMode ? "EASY" : undefined
                )}

                {activeSection === "profileAndAccessibility" && (
                  <div className={crystalSubPanelClass}>
                    {/* ONE-TAP SENIOR EASY MODE */}
                    <div
                      className={`rounded-2xl border p-3 flex items-center justify-between gap-2 ${tokens.highlightCard}`}
                    >
                      <div className="min-w-0">
                        <p className={`text-xs font-black ${tokens.accentText}`}>
                          👓 One-Tap Senior Easy Mode
                        </p>
                        <p className={`text-[10px] leading-snug ${tokens.mutedText}`}>
                          Large text, big buttons, XL pointer, bright TV
                          focus & steady screen.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next = !seniorEasyMode;
                          applySeniorEasyPreset(next);
                          setSeniorEasyModeState(next);
                        }}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                          seniorEasyMode ? tokens.toggleActive : tokens.toggleOff
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                            seniorEasyMode ? "translate-x-6" : "translate-x-1"
                          }`}
                        />
                      </button>
                    </div>

                    {/* PERSONALIZATION: MASCOT, GREETING, EYE-CARE, CORNER CLOCK */}
                    <div className={`space-y-2.5 pb-3 border-b ${tokens.dividerBorder}`}>
                      <p
                        className={`text-[10px] font-extrabold uppercase tracking-widest ${tokens.accentText}`}
                      >
                        ✨ Fun Personalizations
                      </p>

                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <p className={`text-[11px] font-bold ${tokens.mutedText}`}>
                            Profile Mascot Badge:
                          </p>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setMascotPickerTab("custom")}
                              className={`rabtv-sb-chip-btn rounded-lg px-2 py-0.5 text-[10px] font-extrabold transition cursor-pointer ${
                                mascotPickerTab === "custom"
                                  ? `${getPrimaryBgColor(appTheme)} text-white shadow`
                                  : tokens.subtlePill
                              }`}
                            >
                              🎨 Custom ({customBadges.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => setMascotPickerTab("emoji")}
                              className={`rabtv-sb-chip-btn rounded-lg px-2 py-0.5 text-[10px] font-extrabold transition cursor-pointer ${
                                mascotPickerTab === "emoji"
                                  ? `${getPrimaryBgColor(appTheme)} text-white shadow`
                                  : tokens.subtlePill
                              }`}
                            >
                              ✨ Classic
                            </button>
                          </div>
                        </div>

                        {mascotPickerTab === "custom" && customBadges.length > 0 ? (
                          <div className="grid grid-cols-4 gap-2 max-h-48 overflow-y-auto pr-0.5 scrollbar-none">
                            {customBadges.map((badge) => {
                              const isSelected = profileMascot === badge.id;
                              return (
                                <button
                                  key={badge.id}
                                  type="button"
                                  onClick={() => {
                                    const saved = setActiveMascotBadge(badge.id);
                                    setProfileMascotState(saved);
                                    snapshotActiveProfile();
                                  }}
                                  title={badge.label}
                                  aria-label={badge.label}
                                  className={`rabtv-sb-mascot-tile p-1 rounded-2xl border flex items-center justify-center transition-all cursor-pointer hover:scale-105 ${
                                    isSelected
                                      ? `${getPrimaryBgColor(
                                          appTheme
                                        )} ring-2 ring-white/60 border-transparent shadow-md`
                                      : `${tokens.subBox} hover:bg-white/10`
                                  }`}
                                >
                                  <MascotAvatar
                                    mascot={badge.id}
                                    size="lg"
                                    rounded="xl"
                                    alt={badge.label}
                                  />
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="grid grid-cols-5 gap-1.5">
                            {EMOJI_MASCOT_BADGES.map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => {
                                  const saved = setActiveMascotBadge(m.id);
                                  setProfileMascotState(saved);
                                  snapshotActiveProfile();
                                }}
                                title={m.label}
                                className={`rabtv-sb-mascot-tile py-1.5 rounded-xl text-base transition-all cursor-pointer hover:scale-110 ${
                                  profileMascot === m.id
                                    ? `${getPrimaryBgColor(
                                        appTheme
                                      )} ring-2 ring-white/50 shadow-md`
                                    : `border hover:bg-white/15 ${tokens.subBox}`
                                }`}
                              >
                                {m.emojiFallback}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="space-y-1">
                        <p className={`text-[11px] font-bold ${tokens.mutedText}`}>
                          Home Greeting Style:
                        </p>
                        {(() => {
                          const activeGreeting =
                            GREETING_STYLE_OPTIONS.find((g) => g.id === greetingStyle) ||
                            GREETING_STYLE_OPTIONS[0];
                          const { badge: gBadge } = splitLeadingBadgeAndText(
                            activeGreeting?.label || "",
                            "☀️"
                          );
                          return (
                            <div className="rabtv-sb-select-shell">
                              <div className="rabtv-sb-select-shell-bg" aria-hidden="true" />
                              <select
                                value={greetingStyle}
                                onChange={(e) => {
                                  const val = e.target.value as GreetingStyle;
                                  setGreetingStyle(val);
                                  setGreetingStyleState(val);
                                }}
                                aria-label="Home Greeting Style"
                                className="rabtv-sb-select-armored"
                              >
                                {GREETING_STYLE_OPTIONS.map((g) => {
                                  const { text: cleanLabel } = splitLeadingBadgeAndText(
                                    g.label,
                                    "☀️"
                                  );
                                  return (
                                    <option
                                      key={g.id}
                                      value={g.id}
                                      className={tokens.optionBg}
                                    >
                                      {cleanLabel}
                                    </option>
                                  );
                                })}
                              </select>
                              <span className="rabtv-sb-select-badge" aria-hidden="true">
                                {gBadge}
                              </span>
                              <span className="rabtv-sb-select-caret" aria-hidden="true">
                                ▼
                              </span>
                            </div>
                          );
                        })()}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white">
                            🌙 Night Owl Eye-Care Filter
                          </p>
                          <p className={`text-[10px] ${tokens.mutedText}`}>
                            Soft warm tint for late-night watching.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const next = !warmEyeCare;
                            setWarmEyeCare(next);
                            setWarmEyeCareState(next);
                          }}
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                            warmEyeCare ? tokens.toggleActive : tokens.toggleOff
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                              warmEyeCare ? "translate-x-6" : "translate-x-1"
                            }`}
                          />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white">
                            🕒 Couch Corner Clock
                          </p>
                          <p className={`text-[10px] ${tokens.mutedText}`}>
                            Subtle live time while browsing.
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              const nextFmt: ClockFormat =
                                clockFormat === "12h" ? "24h" : "12h";
                              setClockFormat(nextFmt);
                              setClockFormatState(nextFmt);
                            }}
                            className={`rabtv-sb-chip-btn px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${tokens.subBox} ${tokens.accentText}`}
                            title="Toggle 12h / 24h"
                          >
                            {clockFormat.toUpperCase()}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const next = !showCornerClock;
                              setShowCornerClock(next);
                              setShowCornerClockState(next);
                            }}
                            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                              showCornerClock
                                ? tokens.toggleActive
                                : tokens.toggleOff
                            }`}
                          >
                            <span
                              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                                showCornerClock
                                  ? "translate-x-6"
                                  : "translate-x-1"
                              }`}
                            />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* ACCESSIBILITY, TV OVERSCAN & SUBTITLES */}
                    <div className={`space-y-2.5 pb-3 border-b ${tokens.dividerBorder}`}>
                      <p
                        className={`text-[10px] font-extrabold uppercase tracking-widest ${tokens.accentText}`}
                      >
                        ♿ TV, Projector & Accessibility
                      </p>

                      <div>
                        <p className={`text-[11px] font-bold mb-1 ${tokens.mutedText}`}>
                          Text Size:
                        </p>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(["normal", "large", "xl"] as TextScale[]).map(
                            (sc) => (
                              <button
                                key={sc}
                                type="button"
                                onClick={() => {
                                  setTextScale(sc);
                                  setTextScaleState(sc);
                                }}
                                className={`rabtv-sb-tile-btn rounded-xl py-2 px-2 text-[11px] font-bold uppercase transition cursor-pointer ${
                                  textScale === sc
                                    ? `${getPrimaryBgColor(
                                        appTheme
                                      )} text-white shadow-md`
                                    : tokens.subtlePill
                                }`}
                              >
                                {sc}
                              </button>
                            )
                          )}
                        </div>
                      </div>

                      {platformCaps.showTvInputHelpers && (
                      <>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white">
                            XL Mouse Pointer (3x)
                          </p>
                          <p className={`text-[10px] ${tokens.mutedText}`}>
                            Enlarges cursor for TVs & projectors.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onMouseToggle(!helpfulMouse)}
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                            helpfulMouse
                              ? tokens.toggleActive
                              : tokens.toggleOff
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                              helpfulMouse ? "translate-x-6" : "translate-x-1"
                            }`}
                          />
                        </button>
                      </div>

                      {helpfulMouse && (
                        <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                          {CURSOR_STYLE_OPTIONS.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                setCursorStyle(c.id);
                                setCursorStyleState(c.id);
                              }}
                              className={`rounded-xl py-1.5 px-2 text-[10px] font-bold transition cursor-pointer ${
                                cursorStyle === c.id
                                  ? `${getPrimaryBgColor(
                                      appTheme
                                    )} text-white shadow`
                                  : tokens.subtlePill
                              }`}
                            >
                              {c.label}
                            </button>
                          ))}
                        </div>
                      )}
                      </>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white">
                            Enlarged Action Buttons
                          </p>
                          <p className={`text-[10px] ${tokens.mutedText}`}>
                            Bigger icons & touch targets.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onLargeButtonsToggle(!largeButtons)}
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                            largeButtons
                              ? tokens.toggleActive
                              : tokens.toggleOff
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                              largeButtons ? "translate-x-6" : "translate-x-1"
                            }`}
                          />
                        </button>
                      </div>

                      {platformCaps.showTvInputHelpers && (
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white">
                            Bright TV Focus Spotlight
                          </p>
                          <p className={`text-[10px] ${tokens.mutedText}`}>
                            High-contrast yellow D-pad highlight.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const next = !highContrastFocus;
                            setHighContrastFocus(next);
                            setHighContrastFocusState(next);
                          }}
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                            highContrastFocus
                              ? tokens.toggleActive
                              : tokens.toggleOff
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                              highContrastFocus
                                ? "translate-x-6"
                                : "translate-x-1"
                            }`}
                          />
                        </button>
                      </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white">
                            Steady Screen (No Motion)
                          </p>
                          <p className={`text-[10px] ${tokens.mutedText}`}>
                            Stops animations for eyes & low-RAM sticks.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const next = !reducedMotion;
                            setReducedMotion(next);
                            setReducedMotionState(next);
                          }}
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                            reducedMotion
                              ? tokens.toggleActive
                              : tokens.toggleOff
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                              reducedMotion ? "translate-x-6" : "translate-x-1"
                            }`}
                          />
                        </button>
                      </div>

                      {platformCaps.showTvInputHelpers && (
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white">
                            Soft Remote Click Sounds
                          </p>
                          <p className={`text-[10px] ${tokens.mutedText}`}>
                            Gentle audio feedback on button taps.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const next = !uiClickSounds;
                            setUiClickSounds(next);
                            setUiClickSoundsState(next);
                          }}
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                            uiClickSounds
                              ? tokens.toggleActive
                              : tokens.toggleOff
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                              uiClickSounds ? "translate-x-6" : "translate-x-1"
                            }`}
                          />
                        </button>
                      </div>
                      )}

                      <div className="pt-1">
                        <p className={`text-[11px] font-bold mb-1 ${tokens.mutedText}`}>
                          TV / Projector Screen Safe-Zone:
                        </p>
                        <div className="grid grid-cols-4 gap-1">
                          {TV_OVERSCAN_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => {
                                setTvOverscan(opt.value);
                                setTvOverscanState(opt.value);
                              }}
                              className={`rabtv-sb-tile-btn rounded-xl py-2 px-1 text-[10.5px] font-bold transition cursor-pointer ${
                                tvOverscan === opt.value
                                  ? `${getPrimaryBgColor(
                                      appTheme
                                    )} text-white shadow`
                                  : tokens.subtlePill
                              }`}
                            >
                              {opt.value}%
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="pt-1 space-y-2">
                        <p className={`text-[11px] font-bold ${tokens.mutedText}`}>
                          Caption / Subtitle Style:
                        </p>
                        <div className="space-y-1.5">
                          <div className="rabtv-sb-select-shell">
                            <div className="rabtv-sb-select-shell-bg" aria-hidden="true" />
                            <select
                              value={subtitles.size}
                              onChange={(e) =>
                                setSubtitlesState(
                                  saveSubtitleSettings({
                                    size: e.target
                                      .value as SubtitleSettings["size"],
                                  })
                                )
                              }
                              aria-label="Subtitle Text Size"
                              className="rabtv-sb-select-armored"
                            >
                              <option value="normal" className={tokens.optionBg}>
                                Size: Normal
                              </option>
                              <option value="large" className={tokens.optionBg}>
                                Size: Large
                              </option>
                              <option value="xl" className={tokens.optionBg}>
                                Size: XL
                              </option>
                            </select>
                            <span className="rabtv-sb-select-badge" aria-hidden="true">
                              🔤
                            </span>
                            <span className="rabtv-sb-select-caret" aria-hidden="true">
                              ▼
                            </span>
                          </div>

                          <div className="rabtv-sb-select-shell">
                            <div className="rabtv-sb-select-shell-bg" aria-hidden="true" />
                            <select
                              value={subtitles.color}
                              onChange={(e) =>
                                setSubtitlesState(
                                  saveSubtitleSettings({
                                    color: e.target
                                      .value as SubtitleSettings["color"],
                                  })
                                )
                              }
                              aria-label="Subtitle Text Color"
                              className="rabtv-sb-select-armored"
                            >
                              <option value="white" className={tokens.optionBg}>
                                Color: White
                              </option>
                              <option value="yellow" className={tokens.optionBg}>
                                Color: Yellow
                              </option>
                              <option value="cyan" className={tokens.optionBg}>
                                Color: Cyan
                              </option>
                            </select>
                            <span className="rabtv-sb-select-badge" aria-hidden="true">
                              {subtitles.color === "yellow"
                                ? "🟡"
                                : subtitles.color === "cyan"
                                  ? "🔵"
                                  : "⚪"}
                            </span>
                            <span className="rabtv-sb-select-caret" aria-hidden="true">
                              ▼
                            </span>
                          </div>

                          <div className="rabtv-sb-select-shell">
                            <div className="rabtv-sb-select-shell-bg" aria-hidden="true" />
                            <select
                              value={subtitles.bgOpacity}
                              onChange={(e) =>
                                setSubtitlesState(
                                  saveSubtitleSettings({
                                    bgOpacity: e.target
                                      .value as SubtitleSettings["bgOpacity"],
                                  })
                                )
                              }
                              aria-label="Subtitle Background Box"
                              className="rabtv-sb-select-armored"
                            >
                              <option value="none" className={tokens.optionBg}>
                                Box: No Box
                              </option>
                              <option value="medium" className={tokens.optionBg}>
                                Box: Dim Box
                              </option>
                              <option value="solid" className={tokens.optionBg}>
                                Box: Solid Box
                              </option>
                            </select>
                            <span className="rabtv-sb-select-badge" aria-hidden="true">
                              {subtitles.bgOpacity === "none"
                                ? "⬜"
                                : subtitles.bgOpacity === "solid"
                                  ? "⬛"
                                  : "🔳"}
                            </span>
                            <span className="rabtv-sb-select-caret" aria-hidden="true">
                              ▼
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* KIDS SAFE MODE LOCK */}
                    <div className={`space-y-2 pb-3 border-b ${tokens.dividerBorder}`}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-emerald-300">
                            🧒 Kids Safe Mode Lock
                          </p>
                          <p className={`text-[10px] ${tokens.mutedText}`}>
                            Caps catalog to kid-safe titles until PIN unlocked.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleKidsLockToggle()}
                          className={`px-3.5 py-2 rounded-xl text-[10.5px] font-extrabold whitespace-nowrap shrink-0 transition cursor-pointer ${
                            kidsLocked
                              ? "bg-emerald-600 text-white shadow"
                              : `border ${tokens.secondaryBtn}`
                          }`}
                        >
                          {kidsLocked ? "🔓 Unlock" : "🔒 Lock ON"}
                        </button>
                      </div>

                      {kidsLocked && (
                        <input
                          type="password"
                          dir="ltr"
                          inputMode="numeric"
                          maxLength={6}
                          placeholder="Enter 4–6 digit PIN then tap Unlock"
                          value={kidsUnlockPin}
                          onChange={(e) =>
                            setKidsUnlockPin(
                              e.target.value.replace(/\D/g, "").slice(0, 6)
                            )
                          }
                          className={`w-full rounded-xl border px-3 py-1.5 text-xs font-bold focus:outline-none tracking-widest ${tokens.inputClass}`}
                        />
                      )}

                      {kidsLockStatus && (
                        <p className={`text-[10px] font-bold text-center ${tokens.accentText}`}>
                          {kidsLockStatus}
                        </p>
                      )}
                    </div>

                    {/* PROFILE, AGE & 4-6 DIGIT HASHED PIN FORM */}
                    <form
                      onSubmit={handleUnifiedProfileUpdate}
                      className="space-y-2.5"
                    >
                      <p
                        className={`text-[10px] font-extrabold uppercase tracking-widest ${tokens.accentText}`}
                      >
                        🔐 Profile, Age & Parental PIN (4–6 Digits)
                      </p>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <span className={`block text-[11px] mb-1 font-bold ${tokens.mutedText}`}>
                            Name:
                          </span>
                          <input
                            type="text"
                            dir="ltr"
                            maxLength={25}
                            value={profileNameInput}
                            onChange={(e) =>
                              setProfileNameInput(e.target.value)
                            }
                            className={`w-full rounded-xl border px-2.5 py-1.5 text-xs focus:outline-none ${tokens.inputClass}`}
                          />
                        </div>
                        <div>
                          <span className={`block text-[11px] mb-1 font-bold ${tokens.mutedText}`}>
                            Age:
                          </span>
                          <input
                            type="number"
                            dir="ltr"
                            min={1}
                            max={120}
                            value={userAgeInput}
                            onChange={(e) => setUserAgeInput(e.target.value)}
                            className={`w-full rounded-xl border px-2.5 py-1.5 text-xs focus:outline-none ${tokens.inputClass}`}
                          />
                        </div>
                      </div>

                      <div>
                        <span className={`block text-[11px] mb-1 font-bold ${tokens.mutedText}`}>
                          Current 4–6 Digit PIN (Required):
                        </span>
                        <input
                          type="password"
                          dir="ltr"
                          inputMode="numeric"
                          maxLength={6}
                          placeholder="••••••"
                          value={unifiedAgeCodeInput}
                          onChange={(e) =>
                            setUnifiedAgeCodeInput(
                              e.target.value.replace(/\D/g, "").slice(0, 6)
                            )
                          }
                          className={`w-full rounded-xl border px-2.5 py-1.5 text-xs focus:outline-none tracking-widest ${tokens.inputClass}`}
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <div>
                          <span className={`block text-[11px] mb-1 font-bold ${tokens.mutedText}`}>
                            New PIN (Opt):
                          </span>
                          <input
                            type="password"
                            dir="ltr"
                            inputMode="numeric"
                            maxLength={6}
                            placeholder="••••••"
                            value={newPasscode}
                            onChange={(e) =>
                              setNewPasscode(
                                e.target.value.replace(/\D/g, "").slice(0, 6)
                              )
                            }
                            className={`w-full rounded-xl border px-2.5 py-1.5 text-xs focus:outline-none tracking-widest ${tokens.inputClass}`}
                          />
                        </div>
                        <div>
                          <span className={`block text-[11px] mb-1 font-bold ${tokens.mutedText}`}>
                            Confirm PIN:
                          </span>
                          <input
                            type="password"
                            dir="ltr"
                            inputMode="numeric"
                            maxLength={6}
                            placeholder="••••••"
                            value={confirmNewPasscode}
                            onChange={(e) =>
                              setConfirmNewPasscode(
                                e.target.value.replace(/\D/g, "").slice(0, 6)
                              )
                            }
                            className={`w-full rounded-xl border px-2.5 py-1.5 text-xs focus:outline-none tracking-widest ${tokens.inputClass}`}
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        className={`w-full py-2.5 px-5 rounded-xl ${getPrimaryBgColor(
                          appTheme
                        )} text-xs font-extrabold shadow-lg transition hover:scale-[1.02] cursor-pointer`}
                      >
                        Save Profile & PIN Updates
                      </button>

                      {unifiedUpdateStatus && (
                        <p
                          className={`text-[11px] font-bold text-center ${
                            unifiedUpdateStatus.isError
                              ? "text-red-400"
                              : "text-emerald-400"
                          }`}
                        >
                          {unifiedUpdateStatus.text}
                        </p>
                      )}
                    </form>
                  </div>
                )}
              </div>

              {/* 5. HARDWARE RAM, STREAM ENGINE & STORAGE METER */}
              <div data-tour="sidebar-hardware-stream" className="w-full box-border">
                {renderCrystalAccordionButton(
                  "hardwareAndStream",
                  "⚡",
                  "RAM & Stream Engine",
                  ramMode === "low"
                    ? "1-2GB"
                    : ramMode === "high"
                      ? "4GB+"
                      : "Auto"
                )}

                {activeSection === "hardwareAndStream" && (
                  <div className={crystalSubPanelClass}>
                    <div>
                      <p className={`text-[11px] font-bold mb-1 ${tokens.mutedText}`}>
                        Device Memory Allocation Profile:
                      </p>
                      <p className={`text-[10px] mb-2 leading-snug ${tokens.subMutedText}`}>
                        Use <strong className={tokens.accentText}>1–2GB</strong> for
                        Nero 8K / Fire TV Sticks to cap video RAM buffers &
                        disable heavy blurs.
                      </p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: "auto", label: "✨ Auto" },
                            { id: "low", label: "📟 1–2GB" },
                            { id: "high", label: "🚀 4GB+" },
                          ] as { id: RamMode; label: string }[]
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleRamModeChange(opt.id)}
                            className={`rabtv-sb-tile-btn rounded-xl py-2 px-1.5 text-[11px] font-extrabold whitespace-nowrap transition-all cursor-pointer hover:scale-[1.03] ${
                              ramMode === opt.id
                                ? `${getPrimaryBgColor(
                                    appTheme
                                  )} text-white shadow-md`
                                : tokens.subtlePill
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className={`flex items-center justify-between gap-2 pt-2.5 border-t ${tokens.dividerBorder}`}>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white">
                          📶 Data Saver / Lite Posters
                        </p>
                        <p className={`text-[10px] ${tokens.subMutedText}`}>
                          Uses lighter w342 images (~45% less RAM).
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next = !dataSaverMode;
                          setDataSaverMode(next);
                          setDataSaverModeState(next);
                        }}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                          dataSaverMode
                            ? tokens.toggleActive
                            : tokens.toggleOff
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                            dataSaverMode ? "translate-x-6" : "translate-x-1"
                          }`}
                        />
                      </button>
                    </div>

                    <div className={`pt-2.5 border-t ${tokens.dividerBorder}`}>
                      <p className={`text-[11px] font-bold mb-1.5 ${tokens.mutedText}`}>
                        Preferred Stream Resolution:
                      </p>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(
                          ["auto", "1080p", "720p", "480p"] as StreamQuality[]
                        ).map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => handleStreamQualitySelect(q)}
                            className={`rabtv-sb-tile-btn rounded-xl py-2 px-1 text-[11px] font-bold uppercase transition-all cursor-pointer hover:scale-105 ${
                              activeStreamQuality === q
                                ? `${getPrimaryBgColor(
                                    appTheme
                                  )} text-white shadow-md`
                                : tokens.subtlePill
                            }`}
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className={`pt-2.5 border-t space-y-1.5 ${tokens.dividerBorder}`}>
                      <div className="flex items-center justify-between">
                        <p className={`text-[11px] font-bold ${tokens.mutedText}`}>
                          Default Live Player Volume:
                        </p>
                        <span className={`text-[11px] font-bold ${tokens.accentText}`}>
                          {Math.round(defaultPlayerVolume * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        value={defaultPlayerVolume}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setDefaultPlayerVolume(val);
                          setDefaultPlayerVolumeState(val);
                        }}
                        className={`w-full h-1.5 rounded-lg appearance-none cursor-pointer ${tokens.sliderClass}`}
                      />
                    </div>

                    <div className={`pt-2.5 border-t flex items-center justify-between gap-2 ${tokens.dividerBorder}`}>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white">
                          Auto-Play Next Episode
                        </p>
                        <p className={`text-[10px] ${tokens.subMutedText}`}>
                          Seamless binge-watching for TV series.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next = !autoPlayNext;
                          setAutoPlayNext(next);
                          setAutoPlayNextState(next);
                        }}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                          autoPlayNext
                            ? tokens.toggleActive
                            : tokens.toggleOff
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                            autoPlayNext ? "translate-x-6" : "translate-x-1"
                          }`}
                        />
                      </button>
                    </div>

                    <div className={`pt-2.5 border-t space-y-2 ${tokens.dividerBorder}`}>
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-bold">
                        <span className={tokens.mutedText}>
                          Storage ({storageHealth.cacheEntriesCount} caches)
                        </span>
                        {/* Semantic Storage Health Indicator */}
                        <span
                          className={
                            storageHealth.status === "high"
                              ? "text-red-400"
                              : storageHealth.status === "moderate"
                                ? "text-amber-300"
                                : "text-emerald-400"
                          }
                        >
                          {storageHealth.usedKB} / {storageHealth.maxEstimatedKB}{" "}
                          KB ({storageHealth.percentUsed}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${
                            storageHealth.status === "high"
                              ? "bg-red-500"
                              : storageHealth.status === "moderate"
                                ? "bg-amber-400"
                                : "bg-emerald-400"
                          }`}
                          style={{
                            width: `${Math.max(4, storageHealth.percentUsed)}%`,
                          }}
                        />
                      </div>

                      {/* Phone File Storage Permission & Local TMDB Catalog Saver */}
                      <div className={`rounded-xl border p-2.5 space-y-2 ${tokens.subBox}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-extrabold text-white">
                            📁 Phone File Storage
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[9.5px] font-black uppercase ${
                              vaultStats.storageGranted
                                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/45"
                                : "bg-amber-500/20 text-amber-200 border border-amber-400/55"
                            }`}
                          >
                            {vaultStats.storageGranted ? "✓ Allowed" : "Needs Permission"}
                          </span>
                        </div>

                        {vaultStats.nativeAvailable && !vaultStats.storageGranted && (
                          <button
                            type="button"
                            onClick={async () => {
                              await requestDeviceStoragePermission();
                              const updated = await getDeviceVaultStats();
                              setVaultStats(updated);
                            }}
                            className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 text-[11px] font-black text-white leading-snug text-center cursor-pointer"
                          >
                            🔓 Grant File &amp; Storage Access
                          </button>
                        )}

                        <div className="flex items-center justify-between text-[10px] text-zinc-300">
                          <span>Saved Catalog: {tmdbSyncInfo.totalItems} titles</span>
                          <span>
                            {vaultStats.nativeAvailable
                              ? `${vaultStats.fileCount} files (${vaultStats.totalKB} KB)`
                              : "Device Cache Ready"}
                          </span>
                        </div>

                        <button
                          type="button"
                          disabled={tmdbSyncBusy}
                          onClick={async () => {
                            setTmdbSyncBusy(true);
                            try {
                              const snap = await syncTmdbCatalogToDevice({ force: true });
                              setTmdbSyncInfo(getTmdbCatalogSyncStatus());
                              setVaultStats(await getDeviceVaultStats());
                              setCacheClearMsg(
                                snap
                                  ? `✓ Saved ${snap.totalItems} TMDB catalog titles to your device!`
                                  : "⚠️ Could not download catalog right now."
                              );
                              window.setTimeout(() => setCacheClearMsg(null), 3500);
                            } finally {
                              setTmdbSyncBusy(false);
                            }
                          }}
                          className={`w-full py-2.5 px-4 rounded-xl text-[11px] font-extrabold leading-snug text-center transition cursor-pointer disabled:opacity-50 ${getPrimaryBgColor(
                            appTheme
                          )} text-white`}
                        >
                          {tmdbSyncBusy
                            ? "Downloading Catalog to Phone..."
                            : "📥 Download TMDB Catalog to Device"}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={handlePurgeVolatileCaches}
                        className={`w-full py-2.5 px-4 rounded-xl text-[11px] font-bold leading-snug text-center transition-all cursor-pointer hover:scale-[1.02] ${tokens.subtlePill}`}
                      >
                        🧹 Purge Stream & Metadata Caches
                      </button>

                      {platformCaps.showApkDeviceId && (
                        <p
                          className={`text-[9px] font-mono text-center break-all ${tokens.subMutedText}`}
                        >
                          Device ID: {deviceId}
                        </p>
                      )}

                      {cacheClearMsg && (
                        <p className="text-[11px] font-bold text-emerald-400 text-center">
                          {cacheClearMsg}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* 6. SCREENSAVER, SLEEP TIMER & BACKUP */}
              <div data-tour="sidebar-sleep-backup" className="w-full box-border">
                {renderCrystalAccordionButton(
                  "screensaverAndBackup",
                  platformCaps.enableSleepTimer ? "💤" : "☁️",
                  platformCaps.enableSleepTimer ? "Sleep & Backup" : "Cloud & Backup",
                  platformCaps.enableSleepTimer && sleepTimerMin > 0
                    ? `SLEEP ${sleepTimerMin}m`
                    : undefined
                )}

                {activeSection === "screensaverAndBackup" && (
                  <div className={crystalSubPanelClass}>
                    {platformCaps.enableSleepTimer && (
                    <div>
                      <p className={`text-[11px] font-bold mb-1.5 ${tokens.mutedText}`}>
                        🌙 Couch Sleep Timer (Auto-Pause & Dark Screen):
                      </p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {SLEEP_TIMER_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => {
                              setSleepTimerMinutes(opt.value);
                              setSleepTimerMin(opt.value);
                            }}
                            className={`rabtv-sb-tile-btn rounded-xl py-2 px-1.5 text-[10px] font-bold whitespace-nowrap transition-all cursor-pointer hover:scale-105 ${
                              sleepTimerMin === opt.value
                                ? `${getPrimaryBgColor(
                                    appTheme
                                  )} text-white shadow-md`
                                : tokens.subtlePill
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    )}

                    {platformCaps.enableScreensaver && (
                    <div className={`pt-2.5 border-t ${tokens.dividerBorder}`}>
                      <p className={`text-[11px] font-bold mb-1.5 ${tokens.mutedText}`}>
                        Start Screensaver After:
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {TIMEOUT_OPTIONS.map((opt) => {
                          const shortLabel = opt.label.replace(
                            " (Default)",
                            " ★"
                          );
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() =>
                                handleScreensaverTimeoutChange(opt.value)
                              }
                              className={`rounded-xl py-2 px-2 text-xs font-bold whitespace-nowrap transition-all cursor-pointer hover:scale-[1.03] ${
                                screensaverTimeoutMs === opt.value
                                  ? `${getPrimaryBgColor(
                                      appTheme
                                    )} text-white shadow-md`
                                  : tokens.subtlePill
                              }`}
                            >
                              {shortLabel}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    )}

                    <div className={`${platformCaps.enableScreensaver ? `pt-2.5 border-t ${tokens.dividerBorder}` : ""} space-y-2.5`}>
                      <div className="flex items-center justify-between gap-2">
                        <p className={`text-[11px] font-extrabold ${tokens.accentText}`}>
                          ☁️ Seamless Cross-Device Cloud Sync
                        </p>
                        <span
                          className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[9px] font-black uppercase border ${
                            cloudSyncStatus.state === "syncing"
                              ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                              : cloudSyncStatus.state === "error"
                                ? "bg-red-500/20 border-red-400/50 text-red-200"
                                : cloudSyncStatus.state === "cached_offline" ||
                                    cloudSyncStatus.hasPendingChanges
                                  ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                                  : "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                          }`}
                        >
                          {cloudSyncStatus.state === "syncing"
                            ? "Syncing..."
                            : cloudSyncStatus.state === "error"
                              ? "Retry Sync"
                              : cloudSyncStatus.state === "cached_offline"
                                ? "Offline"
                                : cloudSyncStatus.hasPendingChanges
                                  ? "Saving..."
                                  : cloudSyncStatus.confirmedCloudSavedAt || cloudSyncStatus.lastSyncedAt
                                    ? "✓ Cloud Saved"
                                    : "Ready"}
                        </span>
                      </div>
                      <p className={`text-[10px] leading-snug ${tokens.subMutedText}`}>
                        Auto-syncs theme, profile badge, favorites, My List &amp; watch history between your Android Projector/Phone and Web Login (Account:{" "}
                        <strong className="text-white font-mono">
                          @{cloudSyncStatus.accountKey || getActiveCloudSyncAccountKey() || "unset"}
                        </strong>
                        {cloudSyncStatus.syncedKeyCount > 0 ? ` • ${cloudSyncStatus.syncedKeyCount} items` : ""}).
                      </p>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          dir="ltr"
                          value={cloudHandleDraft}
                          onChange={(e) => setCloudHandleDraft(e.target.value)}
                          placeholder="Sync handle (e.g. bugz)"
                          className={`flex-1 min-w-0 rounded-xl border px-2.5 py-1.5 text-xs font-bold focus:outline-none ${tokens.inputClass}`}
                        />
                        <button
                          type="button"
                          disabled={cloudSyncStatus.state === "syncing"}
                          onClick={() => {
                            if (cloudHandleDraft.trim()) {
                              setCustomCloudSyncHandle(cloudHandleDraft.trim());
                            }
                            void triggerManualCloudSyncNow().then((st) => {
                              setCloudSyncStatus(st);
                              setBackupStatus(
                                st.state === "synced"
                                  ? `☁️ Synced ${st.syncedKeyCount} items for @${st.accountKey}!`
                                  : st.error || "Could not sync right now."
                              );
                              window.setTimeout(() => setBackupStatus(null), 3500);
                            });
                          }}
                          className={`rounded-xl px-3 py-1.5 text-[11px] font-black whitespace-nowrap cursor-pointer ${getPrimaryBgColor(
                            appTheme
                          )}`}
                        >
                          ↻ Sync Now
                        </button>
                      </div>
                    </div>

                    <div className={`pt-2.5 border-t space-y-2 ${tokens.dividerBorder}`}>
                      <p className={`text-[11px] font-bold ${tokens.mutedText}`}>
                        Profile, Poster Styles & Watchlist Backup:
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={handleSaveBackup}
                          className={`rounded-xl px-2 py-2 text-xs font-bold whitespace-nowrap transition-all cursor-pointer hover:scale-[1.03] ${tokens.subtlePill}`}
                        >
                          💾 Export JSON
                        </button>
                        <label
                          className={`rabtv-sb-armored-btn text-center cursor-pointer rounded-xl px-2 py-2 text-xs font-bold whitespace-nowrap transition-all hover:scale-[1.03] ${tokens.subtlePill}`}
                        >
                          🔄 Restore
                          <input
                            type="file"
                            accept=".json"
                            onChange={handleRestoreBackup}
                            className="hidden"
                          />
                        </label>
                      </div>
                      {backupStatus && (
                        <span
                          className={`text-xs ${getPrimaryAccentColor(
                            appTheme
                          )} font-bold block text-center`}
                        >
                          {backupStatus}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 16+ RABBIT MESSENGER LAUNCHER (Strictly hidden for under-16 & Kids Safe Mode) */}
            {userChatAllowed && (
              <div data-tour="sidebar-messenger" className="pt-1 w-full box-border">
                <button
                  type="button"
                  onClick={() => {
                    handleCloseSidebar();
                    triggerOpenUserChat({ initialTab: "chats" });
                  }}
                  className={`rabtv-sb-pop-item rabtv-sb-option-card w-full max-w-full overflow-hidden rounded-2xl border text-left cursor-pointer focus:outline-none focus:ring-2 ${tokens.highlightCard} ${tokens.focusRing}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border text-base ${tokens.referralIcon}`}
                      >
                        💬
                      </span>
                      <div className="min-w-0">
                        <p className={`text-xs font-black truncate ${tokens.accentText}`}>
                          Rabbit Messenger (16+)
                        </p>
                        <p className={`text-[10px] font-semibold truncate ${tokens.mutedText}`}>
                          Watch Buddy Friends • Safe Text Chat
                        </p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-black ${
                        unreadUserChatCount > 0
                          ? "bg-red-600 border-red-300/70 text-white animate-pulse"
                          : tokens.referralPill
                      }`}
                    >
                      {unreadUserChatCount > 0 ? `${unreadUserChatCount} New` : "Open ↗"}
                    </span>
                  </div>
                </button>
              </div>
            )}

            {/* REFER FRIENDS & EARN CASH LAUNCHER (Theme-Matched) */}
            <div data-tour="sidebar-referrals" className="pt-2 w-full box-border">
              <button
                type="button"
                onClick={() => setIsReferralModalOpen(true)}
                className={`rabtv-sb-pop-item rabtv-sb-option-card w-full max-w-full overflow-hidden rounded-2xl border text-left cursor-pointer focus:outline-none focus:ring-2 ${tokens.referralCard}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border text-base ${tokens.referralIcon}`}
                    >
                      💸
                    </span>
                    <div className="min-w-0">
                      <p className={`text-xs font-black truncate ${tokens.accentText}`}>
                        Refer Friends & Earn Cash
                      </p>
                      <p className={`text-[10px] font-semibold truncate ${tokens.mutedText}`}>
                        ${PAYOUT_PER_EXTRA_REFERRAL_CAD}/friend after{" "}
                        {MIN_CONFIRMED_REFERRALS} paid invites
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-black ${tokens.referralPill}`}
                  >
                    Open ↗
                  </span>
                </div>
              </button>
            </div>

            {/* SCOPED MODERATOR CONTROL PANEL (Visible ONLY to Admin-granted Moderators) */}
            {!isAdmin && isScopedModerator && (
              <div className={`pt-3 border-t w-full box-border space-y-2 ${tokens.dividerBorder}`}>
                <h4
                  className="text-[10px] font-extrabold uppercase tracking-widest px-1 text-cyan-300"
                >
                  🛡️ Moderator Controls
                </h4>
                <button
                  type="button"
                  onClick={() => setIsModeratorModalOpen(true)}
                  className="rabtv-sb-pop-item rabtv-sb-admin-btn w-full flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl text-xs font-black text-white cursor-pointer"
                >
                  <span className="truncate">🛡️ Open Moderator Panel</span>
                  <span className="shrink-0 rounded-full bg-cyan-500/25 border border-cyan-300/60 px-2 py-0.5 text-[10px] font-black text-cyan-200">
                    Open ↗
                  </span>
                </button>
              </div>
            )}

            {/* ADMIN COMMAND INBOX + LIVE TRIALS WATCHDOG + ADMIN PANEL */}
            {isAdmin && (
              <div className={`pt-3 border-t w-full box-border space-y-2 ${tokens.dividerBorder}`}>
                <h4
                  className={`text-[10px] font-extrabold uppercase tracking-widest px-1 ${tokens.accentText}`}
                >
                  👑 Admin Live Command &amp; Watchdog
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    handleCloseSidebar();
                    triggerOpenAdminUnifiedInbox(
                      (adminOpenChatReports > 0 && adminUnreadChats === 0
                        ? "reports"
                        : "chats") as any
                    );
                  }}
                  className={`rabtv-sb-pop-item rabtv-sb-admin-btn w-full flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl text-xs font-black text-white cursor-pointer ${
                    adminOpenChatReports > 0
                      ? "bg-red-950/85 border-red-400/75 shadow-[0_0_18px_rgba(239,68,68,0.35)]"
                      : tokens.highlightCard
                  }`}
                >
                  <span className="truncate">📥 Admin Command Inbox</span>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black ${
                      adminUnreadChats + adminOpenChatReports > 0
                        ? "bg-red-600 text-white animate-pulse"
                        : "bg-black/65 text-zinc-200 border border-white/15"
                    }`}
                  >
                    {adminOpenChatReports > 0
                      ? `🚨 ${adminOpenChatReports} Report${adminOpenChatReports === 1 ? "" : "s"}`
                      : adminUnreadChats > 0
                        ? `${adminUnreadChats} Unread`
                        : "Open ↗"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    handleCloseSidebar();
                    triggerOpenAdminTrialsModal();
                  }}
                  className={`rabtv-sb-pop-item rabtv-sb-admin-btn w-full flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl text-xs font-black text-white cursor-pointer ${
                    adminFlaggedTrials > 0
                      ? "bg-red-950/85 border-red-400/75 shadow-[0_0_18px_rgba(239,68,68,0.35)]"
                      : tokens.highlightCard
                  }`}
                >
                  <span className="truncate">⏳ Live Trials &amp; Anti-Bypass</span>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black ${
                      adminFlaggedTrials > 0
                        ? "bg-red-600 text-white animate-pulse"
                        : "bg-emerald-600/30 text-emerald-200 border border-emerald-400/45"
                    }`}
                  >
                    {adminFlaggedTrials > 0
                      ? `🚨 ${adminFlaggedTrials} Flag`
                      : `${adminActiveTrials} Active`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsAccountManagerOpen(true)}
                  className={`rabtv-sb-pop-item rabtv-sb-admin-btn w-full flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl text-xs font-black text-white cursor-pointer ${tokens.highlightCard}`}
                >
                  <span className="truncate">🗑️ Manage &amp; Delete Accounts</span>
                  <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black bg-black/65 text-zinc-200 border border-white/15">
                    Open ↗
                  </span>
                </button>

                {/* Lazy-Mounted AdminPanel (0ms / 0 RAM cost when opening sidebar until tapped!) */}
                <button
                  type="button"
                  onClick={() => setAdminPanelExpanded((v) => !v)}
                  className={`rabtv-sb-pop-item rabtv-sb-admin-btn w-full flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl text-xs font-black text-white cursor-pointer ${tokens.highlightCard}`}
                >
                  <span className="truncate">⚙️ Admin Control Panel</span>
                  <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black bg-black/65 text-zinc-200 border border-white/15">
                    {adminPanelExpanded ? "Hide ▲" : "Open ▼"}
                  </span>
                </button>

                {adminPanelExpanded && (
                  <AdminPanel
                    appTheme={appTheme}
                    getPrimaryBgColor={getPrimaryBgColor}
                    getPrimaryAccentColor={getPrimaryAccentColor}
                  />
                )}
              </div>
            )}

            {/* FEEDBACK, WALKTHROUGH & LEGAL SECTION */}
            <div
              data-tour="sidebar-support"
              className={`pt-3 border-t space-y-2 w-full box-border ${tokens.dividerBorder}`}
            >
              <h4
                className={`text-[10px] font-extrabold uppercase tracking-widest px-1 ${tokens.mutedText}`}
              >
                Feedback, Guide & Legal
              </h4>
              <button
                type="button"
                onClick={onOpenBugModal}
                className={`w-full py-2.5 rounded-xl text-xs font-extrabold transition-all hover:scale-[1.02] active:scale-95 cursor-pointer ${getPrimaryBgColor(
                  appTheme
                )} text-white shadow-md`}
              >
                🐞 Report a Bug / Issue
              </button>
              <button
                type="button"
                onClick={onOpenBugFeedModal}
                className={`w-full py-2.5 rounded-xl border text-xs font-bold transition-all hover:scale-[1.02] active:scale-95 flex items-center justify-center gap-2 cursor-pointer ${tokens.secondaryBtn}`}
              >
                📋 View Bug Reports Feed
              </button>
              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <button
                  type="button"
                  data-tour="sidebar-walkthrough"
                  onClick={() => {
                    if (onStartWalkthrough) {
                      onStartWalkthrough();
                    } else {
                      handleCloseSidebar();
                      triggerRabbitWalkthrough(0);
                    }
                  }}
                  className={`w-full py-2.5 px-2 rounded-xl text-[11px] font-extrabold transition-all hover:scale-[1.02] active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer ${tokens.subtlePill}`}
                >
                  🧭 Replay Tour
                </button>
                <button
                  type="button"
                  data-tour="sidebar-tos"
                  onClick={() => {
                    if (onOpenTosModal) {
                      onOpenTosModal();
                    } else {
                      handleCloseSidebar();
                      triggerOpenTosModal(false);
                    }
                  }}
                  className={`w-full py-2.5 px-2 rounded-xl border text-[11px] font-extrabold transition-all hover:scale-[1.02] active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer ${tokens.secondaryBtn}`}
                >
                  📜 Terms (ToS)
                </button>
              </div>
            </div>

            {/* UPDATE CHANNEL & ACTIONS (Native APK only — Web always runs latest live build) */}
            {platformCaps.showAppUpdater && (
            <div
              data-tour="sidebar-updates"
              className={`pt-3 border-t space-y-2 w-full box-border ${tokens.dividerBorder}`}
            >
              <h4
                className={`text-[10px] font-extrabold uppercase tracking-widest px-1 ${tokens.mutedText}`}
              >
                Update Channel
              </h4>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleUpdateChannelChange("stable")}
                  className={`py-2 rounded-xl text-xs font-bold transition-all hover:scale-105 cursor-pointer ${
                    updateChannel === "stable"
                      ? `${getPrimaryBgColor(appTheme)} text-white`
                      : `border ${tokens.secondaryBtn}`
                  }`}
                >
                  🛡️ Stable
                </button>
                <button
                  type="button"
                  onClick={() => handleUpdateChannelChange("nightly")}
                  className={`py-2 rounded-xl text-xs font-bold transition-all hover:scale-105 cursor-pointer ${
                    updateChannel === "nightly"
                      ? `${getPrimaryBgColor(appTheme)} text-white`
                      : `border ${tokens.secondaryBtn}`
                  }`}
                >
                  ⚡ Nightly
                </button>
              </div>
              <button
                type="button"
                onClick={() => void checkForAppUpdates(false)}
                className={`w-full py-2.5 rounded-xl text-xs font-extrabold transition-all hover:scale-[1.02] active:scale-95 cursor-pointer ${getPrimaryBgColor(
                  appTheme
                )} text-white shadow-md`}
              >
                🔍 Check for Updates Now
              </button>
            </div>
            )}

            {/* LICENSE STATUS */}
            <div
              data-tour="sidebar-license"
              className={`pt-3 border-t space-y-2 w-full box-border ${tokens.dividerBorder}`}
            >
              <h4
                className={`text-[10px] font-extrabold uppercase tracking-widest px-1 ${tokens.mutedText}`}
              >
                License Status
              </h4>
              {isAdmin ? (
                <p
                  className={`text-[11px] font-bold border p-2.5 rounded-xl ${tokens.highlightCard} ${tokens.accentText}`}
                >
                  🔐 Admin access active.
                </p>
              ) : isTrialActive ? (
                <div className="space-y-2">
                  <p className="text-[11px] text-amber-300 bg-amber-500/15 border border-amber-500/35 p-2.5 rounded-xl leading-relaxed">
                    Trial:{" "}
                    <strong>
                      {trialDaysRemaining}{" "}
                      {trialDaysRemaining === 1 ? "day" : "days"} remaining
                    </strong>
                    . Chat with Rabbit anytime to upgrade &amp; receive your Lifetime Key right in-app.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      handleCloseSidebar();
                      triggerOpenTrialUpgradeChat();
                    }}
                    className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 text-white text-xs font-black shadow-lg transition hover:scale-[1.02] active:scale-95 cursor-pointer"
                  >
                    💬 Live Upgrade Chat with Rabbit ($20)
                  </button>
                  {platformCaps.showSidebarLicenseUnlockForm && (
                  <form
                    onSubmit={handleUpgradeFromProfile}
                    className="space-y-1.5"
                  >
                    <input
                      type="password"
                      dir="ltr"
                      placeholder="Unlock code"
                      value={unlockCodeInput}
                      onChange={(e) => setUnlockCodeInput(e.target.value)}
                      className={`w-full rounded-xl border px-3 py-2 text-xs focus:outline-none ${tokens.inputClass}`}
                    />
                    <button
                      type="submit"
                      className={`w-full py-2 rounded-xl ${getPrimaryBgColor(
                        appTheme
                      )} text-xs font-extrabold shadow transition-all hover:scale-[1.02] cursor-pointer`}
                    >
                      Upgrade to Full Unlock
                    </button>
                  </form>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-emerald-400 font-bold bg-emerald-500/15 border border-emerald-500/35 p-2.5 rounded-xl">
                  ✅ Lifetime Access Unlocked.
                </p>
              )}
              {unlockStatusMsg && (
                <p
                  className={`text-[11px] font-bold text-center ${
                    unlockStatusMsg.isError
                      ? "text-red-400"
                      : "text-emerald-400"
                  }`}
                >
                  {unlockStatusMsg.text}
                </p>
              )}
            </div>

            {/* Sidebar Footer with Neon Divider */}
            <div className={`pt-4 border-t text-center w-full ${tokens.dividerBorder}`}>
              <img
                src={RABBIT_DIVIDER}
                alt=""
                className="w-2/3 mx-auto h-2 object-contain opacity-80 mb-2.5"
              />
              <span
                className={`text-[9px] uppercase tracking-widest font-extrabold ${tokens.subMutedText}`}
              >
                Crystal Console UI v2.8 • RABBiT TV
              </span>
            </div>
          </div>
        </div>

        {/* Scroll Down Arrow Button */}
        <button
          type="button"
          onClick={() => handleScrollSidebar("down")}
          className={`rabtv-sb-scroll-down absolute bottom-3.5 left-1/2 -translate-x-1/2 z-20 w-14 h-6 border rounded-full flex items-center justify-center text-xs font-bold transition hover:scale-110 cursor-pointer ${tokens.scrollBtn}`}
          title="Scroll Down"
          aria-label="Scroll sidebar down"
        >
          ▼
        </button>
      </div>

      {/* Full-Screen Portal for User Refer & Earn Dashboard */}
      {isReferralModalOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <ReferralModal
            isOpen={isReferralModalOpen}
            onClose={() => setIsReferralModalOpen(false)}
          />,
          document.body
        )}

      {/* Full-Screen Portal for Admin Account Manager & Duplicate Cleaner */}
      {isAdmin &&
        isAccountManagerOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <AdminAccountManagerModal
            isOpen={isAccountManagerOpen}
            appTheme={appTheme}
            onClose={() => setIsAccountManagerOpen(false)}
          />,
          document.body
        )}

      {/* Full-Screen Portal for Scoped Moderator Control Panel */}
      {(isScopedModerator || isAdmin) &&
        isModeratorModalOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <ModeratorControlModal
            isOpen={isModeratorModalOpen}
            appTheme={appTheme}
            onClose={() => setIsModeratorModalOpen(false)}
          />,
          document.body
        )}
    </div>
  );
}

export const Sidebar = React.memo(function Sidebar(props: SidebarProps) {
  // Apply Heart Dance (2000s) + 25% Volume default cleanly once on initial app boot
  // + warm-decode core sidebar background images during idle time so first open is instant!
  useEffect(() => {
    if (typeof window === "undefined") return;
    const heartDanceUrl = getDefaultHeartDanceStationUrl();
    const migrated = localStorage.getItem(HEART_DANCE_DEFAULT_MIGRATED_KEY);
    const savedUrl = localStorage.getItem("rabtv_radio_url");
    const savedVol = localStorage.getItem("rabtv_bg_volume");

    if (!migrated) {
      localStorage.setItem(HEART_DANCE_DEFAULT_MIGRATED_KEY, "true");
      if (heartDanceUrl) {
        localStorage.setItem("rabtv_radio_url", heartDanceUrl);
        bgAudio.setStation(heartDanceUrl);
      }
      localStorage.setItem("rabtv_bg_volume", String(DEFAULT_RADIO_VOLUME));
      bgAudio.setVolume(DEFAULT_RADIO_VOLUME);
    } else {
      if (!savedUrl && heartDanceUrl) {
        localStorage.setItem("rabtv_radio_url", heartDanceUrl);
        bgAudio.setStation(heartDanceUrl);
      }
      if (savedVol === null) {
        localStorage.setItem("rabtv_bg_volume", String(DEFAULT_RADIO_VOLUME));
        bgAudio.setVolume(DEFAULT_RADIO_VOLUME);
      } else {
        const parsedVol = parseFloat(savedVol);
        if (!isNaN(parsedVol)) {
          bgAudio.setVolume(Math.max(0, Math.min(1, parsedVol)));
        }
      }
    }

    const preloadTimer = window.setTimeout(() => {
      preloadCoreSidebarAssetsOnce();
    }, 3500);
    return () => window.clearTimeout(preloadTimer);
  }, []);

  if (!props.isOpen) return null;
  return <SidebarDrawerInner {...props} />;
});

export default Sidebar;