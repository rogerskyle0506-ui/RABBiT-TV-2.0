// src/routes/__root.tsx
import React, { useState, useEffect, useRef, memo, useCallback } from "react";
import { BugReportModal } from "@/components/BugReportModal";
import { PublicBugFeedModal } from "@/components/PublicBugFeedModal";
import { UserNotifier } from "@/components/UserNotifier";
import { GlobalSportsTrackerOverlay } from "@/components/GlobalSportsTrackerOverlay";
import { EndlessMovieOverlay } from "@/components/EndlessMovieOverlay";
import { GlobalRemoteControlOverlay } from "@/components/GlobalRemoteControlOverlay";
import { installSingleBackButtonAuthority } from "@/lib/remote-media-controller";
import { Screensaver } from "@/components/Screensaver";
import { SplashIntro } from "@/components/SplashIntro";
import { reconcileSplashRoleDefault } from "@/lib/splash-intros";
import { APP_VERSION } from "@/lib/version";
import { resolveRepoAsset } from "@/lib/assets";
import { ProfileSwitcherModal } from "@/components/ProfileSwitcherModal";
import { MascotAvatar } from "@/components/MascotAvatar";
import {
  getActiveMascotBadge,
  MASCOT_UPDATED_EVENT,
} from "@/lib/mascots";
import {
  ensurePrimaryProfileInitialized,
  OPEN_PROFILE_SWITCHER_EVENT,
  PROFILES_UPDATED_EVENT,
} from "@/lib/profiles";
import {
  Outlet,
  createRootRoute,
  HeadContent,
  Scripts,
  Link,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import { AuthProvider } from "@/components/auth-provider";
import { PreviewHostBridge } from "@/components/preview-host-bridge";
import { HolidayOverlay } from "@/components/HolidayOverlay";
import { HolidayBannerOverlay } from "@/components/HolidayBannerOverlay";
import { AppWallpaper } from "@/components/AppWallpaper";
import { ActivationModal } from "@/components/ActivationModal";
import { AdminUnifiedInboxModal } from "@/components/AdminUnifiedInboxModal";
import { AdminTrialsModal } from "@/components/AdminTrialsModal";
import { TrialUpgradeChatModal } from "@/components/TrialUpgradeChatModal";
import {
  OPEN_ADMIN_UNIFIED_INBOX_EVENT,
  OPEN_TRIAL_UPGRADE_CHAT_EVENT,
  triggerOpenAdminUnifiedInbox,
  triggerOpenTrialUpgradeChat,
  fetchActivationThreads,
  findMyActivationThread,
  getLatestAdminMessage,
  playCustomerReplyPing,
  type AdminInboxTab,
} from "@/lib/activation-chat";
import {
  OPEN_ADMIN_TRIALS_MODAL_EVENT,
  TRIAL_REVOKED_EVENT,
  syncActiveTrialTelemetry,
  fetchTrialMonitorReport,
  triggerOpenAdminTrialsModal,
} from "@/lib/trial-monitor";
import {
  InteractiveWalkthrough,
  SIDEBAR_TOGGLE_EVENT,
  triggerRabbitWalkthrough,
} from "@/components/InteractiveWalkthrough";
import {
  TermsOfServiceModal,
  TOS_OPEN_EVENT,
  hasAcceptedTos,
} from "@/components/TermsOfServiceModal";
import {
  Sidebar,
  GlobalFeedOption,
  getDefaultHeartbeatStationUrl,
} from "@/components/sidebar";
import { bgAudio } from "@/lib/background-audio";
import {
  initBackgroundKeepAlive,
  syncBackgroundRadioState,
  sendBackgroundSystemNotification,
} from "@/lib/background-keepalive";
import { WebAuthGate } from "@/components/WebAuthGate";
import {
  isWebAuthEnforced,
  getCurrentWebSession,
  WEB_AUTH_UPDATED_EVENT,
} from "@/lib/web-auth-client";
import { initUniversalInputNav } from "@/lib/universal-input-nav";
import { UserChatModal } from "@/components/UserChatModal";
import {
  isUserChatAllowed,
  isUserChatLauncherVisible,
  USER_CHAT_UNDERAGE_REMOVAL_EVENT,
} from "@/lib/chat-moderation";
import {
  initCloudProfileSync,
  hydrateCloudProfileBeforeInit,
  resetCloudSyncSessionState,
  CLOUD_SYNC_UPDATED_EVENT,
} from "@/lib/cloud-profile-sync";
import {
  OPEN_USER_CHAT_EVENT,
  USER_CHAT_UPDATED_EVENT,
  triggerOpenUserChat,
  fetchUserChatNetwork,
  countUnreadUserMessages,
  countIncomingFriendRequests,
  fetchChatReportsForAdmin,
  type OpenUserChatPayload,
} from "@/lib/user-chat-service";
import "@/styles.css";
import { StatusBar, Style } from "@capacitor/status-bar";
import { checkForAppUpdates } from "@/lib/updater";
import {
  getPlatformCapabilities,
  applyPlatformAttributesToDocument,
} from "@/lib/platform-runtime";
import {
  syncMySocialGovernance,
  SOCIAL_GOVERNANCE_UPDATED_EVENT,
} from "@/lib/social-governance";
import {
  initDeviceAutoTranslator,
  getEffectiveAppLanguage,
  revertAppToEnglish,
  setAppLanguagePreference,
  SUPPORTED_APP_LANGUAGES,
  APP_LANGUAGE_UPDATED_EVENT,
  REGION_SYNC_PROMPT_EVENT,
  REGION_PROFILE_UPDATED_EVENT,
  getPendingRegionalSyncPrompt,
  dismissRegionalSyncPrompt,
  applyRegionalSuiteForProfile,
  resetRegionalSuiteToDefault,
  getActiveRegionProfile,
  type PendingRegionalSyncPrompt,
  type LocaleRegionProfile,
} from "@/lib/auto-translate";
import {
  getDeviceStoragePermissionStatus,
  requestDeviceStoragePermission,
  runDeviceVaultMaintenance,
  initArtworkCacheIndex,
  DEVICE_VAULT_UPDATED_EVENT,
} from "@/lib/device-vault";
import {
  syncTmdbCatalogToDevice,
  loadDeviceCatalogIndex,
} from "@/lib/tmdb-catalog-sync";
import {
  initDeviceCastController,
  triggerDeviceCastPicker,
  stopCastMode,
  dismissCastHelperModal,
  getCastState,
  CAST_STATE_UPDATED_EVENT,
  type DeviceCastState,
} from "@/lib/device-cast";
import {
  ADMIN_STORE_UPDATED_EVENT,
  getCachedBrandingConfig,
  refreshRemoteRuntimeConfig,
  syncRemoteAdblockToNativeBridge,
  getActiveEnforcementForCurrentUser,
  type BrandingAndFlagsConfig,
  type UserEnforcementRecord,
} from "@/lib/admin-store";
import {
  CardSize,
  StreamQuality,
  AppTheme,
  HistoryScale,
  CursorStyle,
  DISCLAIMER_ACCEPTED_KEY,
  getSavedCardSize,
  saveCardSize,
  getSavedStreamQuality,
  getSavedTheme,
  saveTheme,
  getHelpfulMouse,
  setHelpfulMouse,
  setHistoryOverscale,
  getHistoryOverscale,
  getLargeButtons,
  setLargeButtons,
  applyAllSettingsToDocument,
  getOrCreateDeviceId,
  getCursorStyle,
  getCursorSvgDataUri,
  getShowCornerClock,
  getClockFormat,
  formatAppTime,
  getSleepTimerMinutes,
  setSleepTimerMinutes,
  getUiClickSounds,
  playSoftUiClick,
  getKidsModeLocked,
  getStartupTab,
  getAgeLockPinSuffix,
  purgeOldTmdbCaches,
} from "@/lib/settings";

export type { GlobalFeedOption };

const TRIAL_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
const STARTUP_ROUTED_KEY = "rabtv_startup_tab_applied";

const HEADER_ICON_URL = "https://avatars.githubusercontent.com/u/330663733?v=4";

const RABBITHEADERWALL = resolveRepoAsset(
  "rootheaderrabbittv.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rootheaderrabbittv.jpg"
);

const RABBIT_LOGO_URL = resolveRepoAsset(
  "homelogo.png",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/homelogo.png"
);

const SIDEBAR_BUTTON_BG_URL = resolveRepoAsset(
  "sidebar.png",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/sidebar.png"
);

const SEARCHWRAPPER = resolveRepoAsset(
  "search.png",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/search.png"
);

export const BUTTON_WRAPPER_URL = resolveRepoAsset(
  "buttonwrapper.png",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/buttonwrapper.png"
);

export const SEARCH_BUTTON_URL = resolveRepoAsset(
  "searchbutton.png",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/searchbutton.png"
);

export const BACK_TO_HOME_BTN_URL = resolveRepoAsset(
  "Backtohome.png",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/Backtohome.png"
);

export const TV_DETAILS_BTN_URL = resolveRepoAsset(
  "TvDetails.png",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/TvDetails.png"
);

export const REAL_SURPRISE_ME_BTN_URL = resolveRepoAsset(
  "real_surprisemmebutton.png",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/real_surprisemmebutton.png"
);

const ROOT_FOOTER_CARD_FRAME_URL = resolveRepoAsset(
  "rabbit-tv-community-card-frame.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-community-card-frame.jpg"
);

const ROOT_FOOTER_BTN_IDLE_URL = resolveRepoAsset(
  "rabbit-tv-button-action-secondary.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-action-secondary.jpg"
);

/**
 * Viewport-locked header geometry so logo, search wrapper, search button, and
 * profile pill keep exact proportions and alignment across portrait phones,
 * landscape phones, tablets, TVs, and projectors.
 */
const VIEWPORT_HEADER_STYLES = `
  /* Global Alpha-Safe Punk Neon Theme Tokens (Single-Pass GPU Filters — Fast on Mobile & TV) */
  :root,
  html[data-theme="violet"] {
    --rabtv-neon-accent: #a855f7;
    --rabtv-neon-glow: rgba(168, 85, 247, 0.30);
    --rabtv-neon-line: linear-gradient(90deg, transparent 0%, rgba(168, 85, 247, 0.72) 50%, transparent 100%);
    --rabtv-search-filter: saturate(1.06);
    --rabtv-wrap-filter: hue-rotate(-14deg) saturate(1.06);
  }

  html[data-theme="red"] {
    --rabtv-neon-accent: #ef4444;
    --rabtv-neon-glow: rgba(239, 68, 68, 0.34);
    --rabtv-neon-line: linear-gradient(90deg, transparent 0%, rgba(239, 68, 68, 0.78) 50%, transparent 100%);
    --rabtv-search-filter: hue-rotate(84deg) saturate(1.16);
    --rabtv-wrap-filter: hue-rotate(50deg) saturate(1.14);
  }

  html[data-theme="midnight"] {
    --rabtv-neon-accent: #38bdf8;
    --rabtv-neon-glow: rgba(56, 189, 248, 0.34);
    --rabtv-neon-line: linear-gradient(90deg, transparent 0%, rgba(56, 189, 248, 0.78) 50%, transparent 100%);
    --rabtv-search-filter: hue-rotate(-56deg) saturate(1.12);
    --rabtv-wrap-filter: hue-rotate(-92deg) saturate(1.14);
  }

  html[data-theme="emerald"] {
    --rabtv-neon-accent: #10b981;
    --rabtv-neon-glow: rgba(16, 185, 129, 0.34);
    --rabtv-neon-line: linear-gradient(90deg, transparent 0%, rgba(16, 185, 129, 0.78) 50%, transparent 100%);
    --rabtv-search-filter: hue-rotate(-122deg) saturate(1.14);
    --rabtv-wrap-filter: hue-rotate(-155deg) saturate(1.15);
  }

  html[data-theme="amber"] {
    --rabtv-neon-accent: #f59e0b;
    --rabtv-neon-glow: rgba(245, 158, 11, 0.34);
    --rabtv-neon-line: linear-gradient(90deg, transparent 0%, rgba(245, 158, 11, 0.78) 50%, transparent 100%);
    --rabtv-search-filter: hue-rotate(122deg) saturate(1.16);
    --rabtv-wrap-filter: hue-rotate(92deg) saturate(1.16);
  }

  html[data-theme="cyan"] {
    --rabtv-neon-accent: #06b6d4;
    --rabtv-neon-glow: rgba(34, 211, 238, 0.34);
    --rabtv-neon-line: linear-gradient(90deg, transparent 0%, rgba(34, 211, 238, 0.78) 50%, transparent 100%);
    --rabtv-search-filter: hue-rotate(-84deg) saturate(1.14);
    --rabtv-wrap-filter: hue-rotate(-118deg) saturate(1.14);
  }

  /* =========================================================================
     NATIVE APP ZOOM LOCK: Allow 360° Panning/Scrolling, Block Pinch & Double-Tap Zoom
     ========================================================================= */
  html,
  body,
  #root {
    touch-action: pan-x pan-y;
    -ms-touch-action: pan-x pan-y;
    -webkit-text-size-adjust: 100%;
    text-size-adjust: 100%;
  }

  /* =========================================================================
     HEADER: Portrait Phones (< 640px) — Strict 2-Row Viewport-Locked Grid
     ========================================================================= */
  .rabtv-hdr-bar {
    --hdr-u: clamp(36px, 10vw, 52px);
    min-height: clamp(120px, 32.5vw, 158px);
  }

  .rabtv-hdr-laser {
    position: absolute;
    inset-inline: 0;
    bottom: 0;
    height: 1.5px;
    background: var(--rabtv-neon-line);
    pointer-events: none;
    z-index: 20;
  }

  .rabtv-hdr-inner {
    width: 100%;
    max-width: 1440px;
    margin-inline: auto;
    padding: clamp(6px, 1.8vw, 12px) clamp(8px, 2.2vw, 24px);
    display: grid;
    grid-template-columns: minmax(0, 1.04fr) minmax(0, 0.96fr);
    grid-template-areas:
      "profile logo"
      "search  search";
    align-items: center;
    row-gap: clamp(6px, 1.8vw, 10px);
    column-gap: clamp(6px, 1.8vw, 14px);
    box-sizing: border-box;
  }

  /* LEFT: Pure, Clean Full-Sized Menu / Profile Pill (ZERO color overlay!) */
  .rabtv-hdr-profile-wrap {
    grid-area: profile;
    width: 100%;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: clamp(4px, 0.8vw, 10px);
  }

  .rabtv-hdr-profile-btn {
    position: relative;
    display: flex;
    align-items: center;
    width: 100%;
    max-width: 242px;
    height: clamp(54px, 15.6vw, 72px);
    padding-left: 38.5%;
    padding-right: 14.5%;
    flex: 0 0 auto;
    box-sizing: border-box;
    overflow: hidden;
    contain: layout paint;
  }

  /* Pixel-calibrated to fill the full oval dark bezel opening of sidebar.png */
  .rabtv-hdr-profile-avatar {
    position: absolute;
    z-index: 10;
    left: 23.2%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: 25.5%;
    height: 69%;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    overflow: hidden;
    pointer-events: none;
  }

  .rabtv-hdr-profile-label {
    position: relative;
    z-index: 10;
    display: block;
    width: 100%;
    min-width: 0;
    text-align: left;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    line-height: 1.15;
    font-size: clamp(11px, 3.1vw, 14px);
  }

  /* RIGHT: Pure, Crisp RABBiT TV Home Logo — Stretched Cleanly to Fill Full Container */
  .rabtv-hdr-logo-wrap {
    grid-area: logo;
    width: 100%;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    overflow: visible;
  }

  .rabtv-hdr-logo {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    max-width: 244px;
    height: clamp(58px, 16.8vw, 78px);
    flex: 0 1 auto;
    box-sizing: border-box;
    overflow: hidden;
    border-radius: 9999px;
    contain: layout paint;
  }

  .rabtv-hdr-logo-img {
    width: 100%;
    height: 100%;
    object-fit: fill;
    object-position: center center;
    transform: scale(1.12, 1.38);
    transform-origin: center center;
    display: block;
  }

  /* ROW 2 (Portrait) / CENTER (Landscape+): Alpha-Clean Theme-Matched Search Bar */
  .rabtv-hdr-search-form {
    grid-area: search;
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-width: 0;
    box-sizing: border-box;
  }

  .rabtv-hdr-search-shell {
    position: relative;
    display: flex;
    align-items: center;
    height: clamp(44px, 12.6vw, 56px);
    width: 100%;
    max-width: 100%;
    box-sizing: border-box;
    overflow: hidden;
    border-radius: 9999px;
    contain: layout paint;
  }

  .rabtv-hdr-search-bg {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    background-repeat: no-repeat;
    background-position: center center;
    opacity: 0.90;
    filter: var(--rabtv-search-filter);
    pointer-events: none;
    z-index: 0;
  }

  .rabtv-hdr-search-input {
    position: relative;
    z-index: 10;
    width: 100%;
    height: 100%;
    min-width: 0;
    padding-left: 14.5%;
    padding-right: 26%;
    padding-top: 0;
    padding-bottom: 0;
    line-height: 1;
    font-size: clamp(11.5px, 3.1vw, 14.5px);
    box-sizing: border-box;
  }

  .rabtv-hdr-search-pill-hit {
    position: absolute;
    z-index: 20;
    right: 2.8%;
    top: 14%;
    bottom: 14%;
    width: 23.2%;
    border: 0;
    background: transparent;
    border-radius: 9999px;
    cursor: pointer;
    transition: background-color 140ms ease, transform 110ms ease;
  }

  .rabtv-hdr-search-pill-hit:hover {
    background-color: rgba(255, 255, 255, 0.08);
  }

  .rabtv-hdr-search-pill-hit:active {
    background-color: rgba(255, 255, 255, 0.16);
    transform: scale(0.96);
  }

  /* =========================================================================
     GLOBAL SHARED PUNK-NEON BUTTON WRAPPERS & SECTION BANNERS (ALL PAGES)
     - Softly blended into background (opacity 0.78 + gentle edge feather)
       while keeping studded chain & theme-shifted neon rim sharp
     - Safe dark inner bay = middle 47.2% height & 77.6% width (padding: 0 11.2%)
     - Both artwork buttons (45% h) & font-created pills (41% h) are locked
       strictly inside the dark bay so NOTHING ever touches/exceeds the neon rim
     ========================================================================= */
  .rabtv-art-bg {
    position: absolute;
    inset: 0;
    background-size: 110% 188%;
    background-repeat: no-repeat;
    background-position: center center;
    opacity: 0.64;
    filter: var(--rabtv-wrap-filter);
    -webkit-mask-image: radial-gradient(
      ellipse 49% 51% at 50% 50%,
      rgba(0, 0, 0, 0.96) 54%,
      rgba(0, 0, 0, 0.72) 74%,
      rgba(0, 0, 0, 0.20) 89%,
      transparent 100%
    );
    mask-image: radial-gradient(
      ellipse 49% 51% at 50% 50%,
      rgba(0, 0, 0, 0.96) 54%,
      rgba(0, 0, 0, 0.72) 74%,
      rgba(0, 0, 0, 0.20) 89%,
      transparent 100%
    );
    pointer-events: none;
    z-index: 0;
  }

  .rabtv-page-top-bar {
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: clamp(8px, 2vw, 12px);
    box-sizing: border-box;
  }

  /* Precision Dual-Button Studded Wrapper — Edge-Aligned Buttons Locked Inside Dark Bay */
  .rabtv-dual-wrapper {
    position: relative;
    width: min(95%, 352px);
    height: clamp(46px, 12.6vw, 56px);
    padding: 0 9.8%;
    margin-inline: auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: clamp(6px, 2vw, 14px);
    box-sizing: border-box;
    border-radius: 9999px;
    overflow: hidden;
    contain: layout paint;
  }

  /* Compact Single-Button Studded Wrapper (e.g. Search with 0 results) */
  .rabtv-single-wrapper {
    position: relative;
    width: min(70%, 232px);
    height: clamp(46px, 12.6vw, 56px);
    padding: 0 12%;
    margin-inline: auto;
    display: flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    border-radius: 9999px;
    overflow: hidden;
    contain: layout paint;
  }

  /* Artwork Button Locked Inside the Dark Middle Bay with Unclipped Glow Clearance */
  .rabtv-wrap-art-btn {
    position: relative;
    z-index: 6;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    width: 47.5%;
    height: 49%;
    background: transparent;
    border: 0;
    padding: 0;
    cursor: pointer;
    overflow: hidden;
    border-radius: 9999px;
    transition: transform 150ms ease;
  }

  .rabtv-single-wrapper .rabtv-wrap-art-btn {
    width: 86%;
  }

  .rabtv-wrap-art-btn img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    object-position: center center;
    transform-origin: center center;
    display: block;
  }

  /* Calibrated Scales + Left/Right Nudge so Both Buttons Match Height & Hug the Dark Bay Edges */
  .rabtv-wrap-art-btn--movie img {
    transform: translateX(-14%) scale(2.04);
  }

  .rabtv-wrap-art-btn--surprise img {
    transform: translateX(12%) scale(2.22);
  }

  .rabtv-wrap-art-btn--home img {
    transform: translateX(-16%) scale(2.14);
  }

  .rabtv-single-wrapper .rabtv-wrap-art-btn--home img {
    transform: scale(2.14);
  }

  .rabtv-wrap-art-btn--tvdetails img {
    transform: translateX(14%) scale(2.00);
  }

  /* Font-Created Pill Button Strictly Constrained Inside the Dark Bay (NEVER overflows neon rim!) */
  .rabtv-wrap-pill-btn {
    position: relative;
    z-index: 6;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    flex: 0 0 auto;
    width: 46%;
    height: 41%;
    padding: 0 clamp(6px, 1.8vw, 11px);
    border-radius: 9999px;
    font-size: clamp(9.5px, 2.5vw, 12px);
    line-height: 1;
    white-space: nowrap;
    overflow: hidden;
    box-sizing: border-box;
    transition: transform 150ms ease;
  }

  /* Global Blended Theme-Tuned Centered Section Banner */
  .rabtv-section-banner {
    position: relative;
    width: 100%;
    height: clamp(42px, 11vw, 52px);
    padding: 0 clamp(26px, 11.5%, 56px);
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    border-radius: 9999px;
    overflow: hidden;
    contain: layout paint;
  }

  .rabtv-section-banner-title {
    position: relative;
    z-index: 6;
    font-size: clamp(12.5px, 3.4vw, 18.5px);
    line-height: 1.1;
    text-align: center;
  }

  .rabtv-section-banner-action {
    position: absolute;
    z-index: 8;
    right: clamp(32px, 12.8%, 62px);
    top: 50%;
    transform: translateY(-50%);
    font-size: clamp(9.5px, 2.5vw, 12.5px);
    line-height: 1.1;
    white-space: nowrap;
  }

  /* Split Section Banner (Title on Left, Action Link on Right — Zero Truncation!) */
  .rabtv-section-banner--split {
    justify-content: space-between;
    gap: 8px;
    padding: 0 clamp(26px, 10.2%, 56px);
  }

  .rabtv-section-banner--split .rabtv-section-banner-title {
    text-align: left;
    min-width: 0;
    flex: 1 1 auto;
    padding-inline: 0;
  }

  .rabtv-section-banner--split .rabtv-section-banner-action {
    position: relative;
    right: auto;
    top: auto;
    transform: none;
    flex: 0 0 auto;
  }

  /* =========================================================================
     LANDSCAPE PHONES, TABLETS, PCS, GOOGLE TV & FIRE STICKS (>= 640px)
     ========================================================================= */
  @media (min-width: 640px) {
    .rabtv-hdr-bar {
      --hdr-u: clamp(36px, 5vw, 58px);
      min-height: clamp(74px, 9.2vw, 120px);
    }

    .rabtv-hdr-inner {
      grid-template-columns: auto minmax(0, 1fr) auto;
      grid-template-areas: "profile search logo";
      padding: clamp(7px, 1.1vw, 14px) clamp(10px, 2vw, 28px);
      column-gap: clamp(10px, 1.6vw, 22px);
      row-gap: 0;
    }

    .rabtv-hdr-profile-wrap,
    .rabtv-hdr-logo-wrap {
      width: auto;
    }

    .rabtv-hdr-profile-btn {
      width: clamp(196px, 22.5vw, 264px);
      max-width: none;
      height: clamp(56px, 6.6vw, 76px);
      padding-left: 38.5%;
      padding-right: 14.5%;
      flex: 0 0 auto;
    }

    .rabtv-hdr-profile-label {
      font-size: clamp(11px, 1.3vw, 14px);
    }

    .rabtv-hdr-search-form {
      justify-self: center;
      width: 100%;
      max-width: min(100%, 600px);
    }

    .rabtv-hdr-search-shell {
      height: clamp(44px, 5.3vw, 60px);
      width: 100%;
      max-width: 600px;
    }

    .rabtv-hdr-search-input {
      padding-left: 14%;
      padding-right: 25.5%;
      font-size: clamp(11.5px, 1.35vw, 14.5px);
    }

    .rabtv-hdr-logo {
      width: clamp(194px, 22.5vw, 276px);
      max-width: none;
      height: clamp(60px, 7vw, 84px);
    }

    .rabtv-hdr-logo-img {
      object-fit: fill;
      object-position: center center;
      transform: scale(1.26, 1.54);
      transform-origin: center center;
    }

    .rabtv-dual-wrapper {
      width: min(82%, clamp(356px, 44vw, 460px));
      height: clamp(50px, 5.2vw, 62px);
      padding: 0 9.8%;
    }

    .rabtv-single-wrapper {
      width: clamp(216px, 26vw, 272px);
      height: clamp(50px, 5.2vw, 62px);
      padding: 0 13%;
    }

    .rabtv-wrap-art-btn {
      width: 47.5%;
      height: 49%;
    }

    .rabtv-wrap-pill-btn {
      width: 46.5%;
      height: 41%;
      font-size: clamp(10.5px, 1.15vw, 13px);
    }

    .rabtv-section-banner {
      height: clamp(48px, 4.8vw, 60px);
      padding: 0 clamp(38px, 11.5%, 72px);
    }

    .rabtv-section-banner-title {
      font-size: clamp(15px, 1.6vw, 20.5px);
    }

    .rabtv-section-banner-action {
      right: clamp(42px, 12.2%, 78px);
      font-size: clamp(10.5px, 1.1vw, 13px);
    }
  }

  /* Short Phone Landscape Guard (max-height <= 500px) */
  @media (min-width: 640px) and (max-height: 500px) {
    .rabtv-hdr-bar {
      min-height: clamp(58px, 15dvh, 76px);
    }

    .rabtv-hdr-inner {
      padding: 5px clamp(10px, 2vw, 20px);
      column-gap: clamp(8px, 1.4vw, 16px);
    }

    .rabtv-hdr-profile-btn {
      width: clamp(184px, 24vw, 228px);
      height: clamp(46px, 12dvh, 56px);
    }

    .rabtv-hdr-search-shell {
      height: clamp(38px, 10dvh, 48px);
    }

    .rabtv-hdr-logo {
      width: clamp(166px, 23vw, 220px);
      height: clamp(48px, 12.5dvh, 60px);
    }

    .rabtv-dual-wrapper {
      width: min(76%, 324px);
      height: 42px;
      padding: 0 9.8%;
    }

    .rabtv-single-wrapper {
      width: 204px;
      height: 42px;
    }

    .rabtv-wrap-pill-btn {
      font-size: 9.5px;
    }

    .rabtv-section-banner {
      height: 40px;
      padding: 0 11.5%;
    }
  }

  /* Desktop / PC (1024px - 1279px) */
  @media (min-width: 1024px) {
    .rabtv-hdr-profile-btn {
      width: clamp(218px, 19.5vw, 266px);
      height: clamp(62px, 5.4vw, 76px);
    }

    .rabtv-hdr-search-shell {
      height: clamp(50px, 4.4vw, 60px);
    }

    .rabtv-hdr-logo {
      width: clamp(224px, 20vw, 286px);
      height: clamp(68px, 5.8vw, 86px);
    }
  }

  /* Google TV, Fire TV Stick, Projectors & 4K Displays (>= 1280px) */
  @media (min-width: 1280px) {
    .rabtv-hdr-bar {
      min-height: clamp(92px, 7.2vw, 126px);
    }

    .rabtv-hdr-profile-btn {
      width: clamp(238px, 18.5vw, 290px);
      height: clamp(68px, 5vw, 84px);
    }

    .rabtv-hdr-search-shell {
      height: clamp(52px, 4vw, 64px);
      max-width: 640px;
    }

    .rabtv-hdr-logo {
      width: clamp(248px, 19vw, 310px);
      height: clamp(74px, 5.5vw, 92px);
    }

    .rabtv-dual-wrapper {
      width: 472px;
      height: 64px;
      padding: 0 9.8%;
    }

    .rabtv-section-banner {
      height: clamp(54px, 4vw, 64px);
    }
  }

  /* GPU-Safe Punk-Neon Armored Footer Plate (Zero Android TV / Projector Rail Bleed) */
  .rabtv-root-footer-plate {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    padding: clamp(26px, 4vw, 38px) clamp(24px, 8.5%, 96px) !important;
    background-color: #0c0a09;
  }

  .rabtv-root-footer-9slice {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-image: url("${ROOT_FOOTER_CARD_FRAME_URL}");
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    filter: var(--rabtv-wrap-filter);
    pointer-events: none;
    z-index: 0;
  }

  .rabtv-root-footer-btn {
    position: relative;
    overflow: hidden;
    background-color: #0c0a09;
    border: 0 !important;
    padding: 9px 22px !important;
    contain: layout paint;
  }
`;

const themeStatusBarMap: Record<AppTheme, string> = {
  violet: "#0f0728",
  red: "#180505",
  midnight: "#050b1a",
  emerald: "#021a12",
  amber: "#1c1505",
  cyan: "#021820",
};

interface RootThemeTokens {
  bodyBg: string;
  bodyText: string;
  headerBg: string;
  headerBorder: string;
  glowClass: string;
  cardBg: string;
  profileBtn: string;
  avatarFrame: string;
  searchInput: string;
  searchIcon: string;
  searchSubmitBtn: string;
  trialBadge: string;
  footerShell: string;
  footerText: string;
  footerSubText: string;
  footerLink: string;
  footerBtn: string;
  footerVersion: string;
  clockPill: string;
  primaryAccent: string;
  primaryBg: string;
  focusRing: string;
  artTint: string;
}

function getRootThemeTokens(theme: AppTheme): RootThemeTokens {
  switch (theme) {
    case "red":
      return {
        bodyBg: "bg-gradient-to-br from-zinc-950/78 via-red-950/30 to-black/82",
        bodyText: "text-zinc-100",
        headerBg: "bg-red-950/25 backdrop-blur-md",
        headerBorder: "border-red-500/35",
        glowClass: "border-red-500/50 shadow-[0_0_15px_rgba(239,68,68,0.38)]",
        cardBg: "bg-zinc-950/90 border-red-500/30 shadow-2xl backdrop-blur-xl",
        profileBtn: "text-red-100",
        avatarFrame: "bg-transparent",
        searchInput:
          "border-red-500/30 bg-black/55 text-white placeholder-zinc-300 focus:ring-2 focus:ring-red-500 focus:border-red-400/60",
        searchIcon: "text-red-300",
        searchSubmitBtn: "text-red-100 hover:text-white",
        trialBadge:
          "bg-red-950/50 border-red-500/35 text-red-200 backdrop-blur-md",
        footerShell:
          "border-red-500/20 bg-zinc-950/55 shadow-[0_8px_30px_rgba(239,68,68,0.12)]",
        footerText: "text-zinc-300",
        footerSubText: "text-zinc-400",
        footerLink: "text-red-300 hover:text-red-200",
        footerBtn:
          "bg-red-950/45 hover:bg-red-900/70 border-red-500/30 text-red-100 hover:text-white backdrop-blur-sm",
        footerVersion:
          "bg-black/50 border-red-500/25 text-zinc-300",
        clockPill:
          "bg-zinc-950/60 border-red-500/35 text-red-100 backdrop-blur-md shadow-[0_6px_20px_rgba(239,68,68,0.2)]",
        primaryAccent: "text-red-400",
        primaryBg:
          "bg-gradient-to-r from-red-600 via-rose-600 to-orange-600 text-white shadow-lg shadow-red-600/30",
        focusRing: "focus:ring-red-500",
        artTint: "bg-red-950/15",
      };
    case "midnight":
      return {
        bodyBg: "bg-gradient-to-br from-slate-950/78 via-blue-950/30 to-black/82",
        bodyText: "text-slate-100",
        headerBg: "bg-blue-950/25 backdrop-blur-md",
        headerBorder: "border-blue-500/35",
        glowClass: "border-blue-500/50 shadow-[0_0_15px_rgba(59,130,246,0.38)]",
        cardBg: "bg-slate-950/90 border-blue-500/30 shadow-2xl backdrop-blur-xl",
        profileBtn: "text-blue-100",
        avatarFrame: "bg-transparent",
        searchInput:
          "border-blue-500/30 bg-black/55 text-white placeholder-slate-300 focus:ring-2 focus:ring-sky-400 focus:border-sky-400/60",
        searchIcon: "text-sky-300",
        searchSubmitBtn: "text-sky-100 hover:text-white",
        trialBadge:
          "bg-blue-950/50 border-blue-500/35 text-sky-200 backdrop-blur-md",
        footerShell:
          "border-blue-500/20 bg-slate-950/55 shadow-[0_8px_30px_rgba(59,130,246,0.12)]",
        footerText: "text-slate-300",
        footerSubText: "text-slate-400",
        footerLink: "text-sky-300 hover:text-sky-200",
        footerBtn:
          "bg-blue-950/45 hover:bg-blue-900/70 border-blue-500/30 text-blue-100 hover:text-white backdrop-blur-sm",
        footerVersion:
          "bg-black/50 border-blue-500/25 text-slate-300",
        clockPill:
          "bg-slate-950/60 border-blue-500/35 text-sky-100 backdrop-blur-md shadow-[0_6px_20px_rgba(59,130,246,0.2)]",
        primaryAccent: "text-sky-300",
        primaryBg:
          "bg-gradient-to-r from-blue-600 via-cyan-600 to-sky-600 text-white shadow-lg shadow-blue-600/30",
        focusRing: "focus:ring-sky-400",
        artTint: "bg-blue-950/15",
      };
    case "emerald":
      return {
        bodyBg: "bg-gradient-to-br from-neutral-950/78 via-emerald-950/30 to-black/82",
        bodyText: "text-neutral-100",
        headerBg: "bg-emerald-950/25 backdrop-blur-md",
        headerBorder: "border-emerald-500/35",
        glowClass: "border-emerald-500/50 shadow-[0_0_15px_rgba(16,185,129,0.38)]",
        cardBg: "bg-neutral-950/90 border-emerald-500/30 shadow-2xl backdrop-blur-xl",
        profileBtn: "text-emerald-100",
        avatarFrame: "bg-transparent",
        searchInput:
          "border-emerald-500/30 bg-black/55 text-white placeholder-neutral-300 focus:ring-2 focus:ring-emerald-400 focus:border-emerald-400/60",
        searchIcon: "text-emerald-300",
        searchSubmitBtn: "text-emerald-100 hover:text-white",
        trialBadge:
          "bg-emerald-950/50 border-emerald-500/35 text-emerald-200 backdrop-blur-md",
        footerShell:
          "border-emerald-500/20 bg-neutral-950/55 shadow-[0_8px_30px_rgba(16,185,129,0.12)]",
        footerText: "text-neutral-300",
        footerSubText: "text-neutral-400",
        footerLink: "text-emerald-300 hover:text-emerald-200",
        footerBtn:
          "bg-emerald-950/45 hover:bg-emerald-900/70 border-emerald-500/30 text-emerald-100 hover:text-white backdrop-blur-sm",
        footerVersion:
          "bg-black/50 border-emerald-500/25 text-neutral-300",
        clockPill:
          "bg-neutral-950/60 border-emerald-500/35 text-emerald-100 backdrop-blur-md shadow-[0_6px_20px_rgba(16,185,129,0.2)]",
        primaryAccent: "text-emerald-300",
        primaryBg:
          "bg-gradient-to-r from-emerald-600 via-teal-600 to-green-600 text-white shadow-lg shadow-emerald-600/30",
        focusRing: "focus:ring-emerald-400",
        artTint: "bg-emerald-950/15",
      };
    case "amber":
      return {
        bodyBg: "bg-gradient-to-br from-stone-950/78 via-yellow-950/30 to-black/82",
        bodyText: "text-stone-100",
        headerBg: "bg-yellow-950/25 backdrop-blur-md",
        headerBorder: "border-amber-500/35",
        glowClass: "border-amber-500/50 shadow-[0_0_15px_rgba(245,158,11,0.38)]",
        cardBg: "bg-stone-950/90 border-amber-500/30 shadow-2xl backdrop-blur-xl",
        profileBtn: "text-amber-100",
        avatarFrame: "bg-transparent",
        searchInput:
          "border-amber-500/30 bg-black/55 text-white placeholder-stone-300 focus:ring-2 focus:ring-amber-400 focus:border-amber-400/60",
        searchIcon: "text-amber-300",
        searchSubmitBtn: "text-amber-100 hover:text-white",
        trialBadge:
          "bg-amber-950/50 border-amber-500/35 text-amber-200 backdrop-blur-md",
        footerShell:
          "border-amber-500/20 bg-stone-950/55 shadow-[0_8px_30px_rgba(245,158,11,0.12)]",
        footerText: "text-stone-300",
        footerSubText: "text-stone-400",
        footerLink: "text-amber-300 hover:text-amber-200",
        footerBtn:
          "bg-amber-950/45 hover:bg-amber-900/70 border-amber-500/30 text-amber-100 hover:text-white backdrop-blur-sm",
        footerVersion:
          "bg-black/50 border-amber-500/25 text-stone-300",
        clockPill:
          "bg-stone-950/60 border-amber-500/35 text-amber-100 backdrop-blur-md shadow-[0_6px_20px_rgba(245,158,11,0.2)]",
        primaryAccent: "text-amber-300",
        primaryBg:
          "bg-gradient-to-r from-amber-500 via-amber-600 to-yellow-600 text-white shadow-lg shadow-amber-600/30",
        focusRing: "focus:ring-amber-400",
        artTint: "bg-amber-950/15",
      };
    case "cyan":
      return {
        bodyBg: "bg-gradient-to-br from-slate-950/78 via-cyan-950/30 to-black/82",
        bodyText: "text-slate-100",
        headerBg: "bg-cyan-950/25 backdrop-blur-md",
        headerBorder: "border-cyan-500/35",
        glowClass: "border-cyan-500/50 shadow-[0_0_15px_rgba(6,182,212,0.38)]",
        cardBg: "bg-slate-950/90 border-cyan-500/30 shadow-2xl backdrop-blur-xl",
        profileBtn: "text-cyan-100",
        avatarFrame: "bg-transparent",
        searchInput:
          "border-cyan-500/30 bg-black/55 text-white placeholder-slate-300 focus:ring-2 focus:ring-cyan-400 focus:border-cyan-400/60",
        searchIcon: "text-cyan-300",
        searchSubmitBtn: "text-cyan-100 hover:text-white",
        trialBadge:
          "bg-cyan-950/50 border-cyan-500/35 text-cyan-200 backdrop-blur-md",
        footerShell:
          "border-cyan-500/20 bg-slate-950/55 shadow-[0_8px_30px_rgba(6,182,212,0.12)]",
        footerText: "text-slate-300",
        footerSubText: "text-slate-400",
        footerLink: "text-cyan-300 hover:text-cyan-200",
        footerBtn:
          "bg-cyan-950/45 hover:bg-cyan-900/70 border-cyan-500/30 text-cyan-100 hover:text-white backdrop-blur-sm",
        footerVersion:
          "bg-black/50 border-cyan-500/25 text-slate-300",
        clockPill:
          "bg-slate-950/60 border-cyan-500/35 text-cyan-100 backdrop-blur-md shadow-[0_6px_20px_rgba(6,182,212,0.2)]",
        primaryAccent: "text-cyan-300",
        primaryBg:
          "bg-gradient-to-r from-cyan-600 via-teal-600 to-blue-600 text-white shadow-lg shadow-cyan-600/30",
        focusRing: "focus:ring-cyan-400",
        artTint: "bg-cyan-950/15",
      };
    case "violet":
    default:
      return {
        bodyBg: "bg-gradient-to-br from-slate-950/78 via-purple-950/30 to-black/82",
        bodyText: "text-slate-100",
        headerBg: "bg-purple-950/25 backdrop-blur-md",
        headerBorder: "border-violet-500/35",
        glowClass: "border-violet-500/50 shadow-[0_0_15px_rgba(139,92,246,0.38)]",
        cardBg: "bg-slate-950/90 border-violet-500/30 shadow-2xl backdrop-blur-xl",
        profileBtn: "text-purple-100",
        avatarFrame: "bg-transparent",
        searchInput:
          "border-violet-500/30 bg-black/55 text-white placeholder-slate-300 focus:ring-2 focus:ring-violet-400 focus:border-violet-400/60",
        searchIcon: "text-violet-300",
        searchSubmitBtn: "text-purple-100 hover:text-white",
        trialBadge:
          "bg-purple-950/50 border-violet-500/35 text-violet-200 backdrop-blur-md",
        footerShell:
          "border-violet-500/20 bg-slate-950/55 shadow-[0_8px_30px_rgba(139,92,246,0.12)]",
        footerText: "text-slate-300",
        footerSubText: "text-slate-400",
        footerLink: "text-violet-300 hover:text-violet-200",
        footerBtn:
          "bg-purple-950/45 hover:bg-purple-900/70 border-violet-500/30 text-purple-100 hover:text-white backdrop-blur-sm",
        footerVersion:
          "bg-black/50 border-violet-500/25 text-slate-300",
        clockPill:
          "bg-slate-950/60 border-violet-500/35 text-purple-100 backdrop-blur-md shadow-[0_6px_20px_rgba(139,92,246,0.2)]",
        primaryAccent: "text-violet-400",
        primaryBg:
          "bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 text-white shadow-lg shadow-violet-600/30",
        focusRing: "focus:ring-violet-400",
        artTint: "bg-purple-950/15",
      };
  }
}

async function updateNativeStatusBar(theme: AppTheme) {
  if (typeof window === "undefined") return;
  if (!getPlatformCapabilities().runNativeBridges) return;
  try {
    const hex = themeStatusBarMap[theme] || "#050b1a";
    await StatusBar.setBackgroundColor({ color: hex });
    await StatusBar.setStyle({ style: Style.Dark });
  } catch {
    // ignore outside native Capacitor shell
  }
}

function verifyCurrentAccess(): boolean {
  if (typeof window === "undefined") return false;
  const status = localStorage.getItem("rabtv_access_status");
  const profileName = localStorage.getItem("rabtv_profile_name");

  if (!status || !profileName) return false;

  if (status === "permanent") return true;
  if (status === "trial") {
    const startTime = Number(
      localStorage.getItem("rabtv_trial_start_timestamp") || 0
    );
    if (Date.now() - startTime < TRIAL_DURATION_MS) return true;
    localStorage.setItem("rabtv_access_status", "expired");
    return false;
  }
  if (localStorage.getItem(DISCLAIMER_ACCEPTED_KEY) === "true") {
    localStorage.setItem("rabtv_access_status", "permanent");
    return true;
  }
  return false;
}

/**
 * Isolated uncontrolled Header Search Bar:
 * 1) Never triggers RootComponent re-renders on keystrokes (eliminates Android WebView
 *    IME caret-reset-to-0 bug that reverses typed words like "talk" -> "klat").
 * 2) Allows empty submission to navigate directly to /search.
 * 3) Uses viewport-locked aspect ratios so search.png and buttonwrapper.png never
 *    squish or drift across phones, tablets, TVs, and projectors.
 */
const HeaderSearchBar = memo(function HeaderSearchBar({
  tokens,
  onSubmitQuery,
  castActive,
  castDisplayName,
  onCastClick,
}: {
  tokens: RootThemeTokens;
  onSubmitQuery: (query: string) => void;
  castActive: boolean;
  castDisplayName?: string;
  onCastClick: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = (inputRef.current?.value || "").trim();
    onSubmitQuery(raw);
    if (inputRef.current) {
      inputRef.current.value = "";
      inputRef.current.blur();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      data-tour="header-search"
      className="rabtv-hdr-search-form"
    >
      <div className="rabtv-hdr-search-shell bg-transparent border-0 opacity-95 hover:opacity-100 focus-within:opacity-100 transition-opacity">
        <div
          className="rabtv-hdr-search-bg"
          aria-hidden="true"
          style={{
            backgroundImage: `url(${SEARCHWRAPPER})`,
          }}
        />
        <input
          ref={inputRef}
          type="search"
          dir="ltr"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="search"
          defaultValue=""
          data-tour="global-search-input"
          placeholder="Search movies & TV..."
          style={{ direction: "ltr", unicodeBidi: "plaintext", textAlign: "left" }}
          className="rabtv-hdr-search-input bg-transparent font-bold text-white placeholder-slate-200/75 focus:outline-none drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]"
        />
        {/* Transparent interactive submit button aligned directly over the Search button in search.png */}
        <button
          type="submit"
          aria-label="Search"
          title="Search"
          className={`rabtv-hdr-search-pill-hit focus:outline-none focus-visible:ring-2 ${tokens.focusRing}`}
        />
      </div>
      <button
        type="button"
        onClick={onCastClick}
        aria-label={castActive ? "Stop Casting / Manage TV Cast" : "Cast to TV"}
        title={
          castActive
            ? `Casting${castDisplayName ? ` to ${castDisplayName}` : " Active"} — Tap to stop or manage`
            : "Cast RABBiT TV to your TV (Smart View / AirPlay / Chromecast)"
        }
        className={`relative h-9 w-9 sm:h-10 sm:w-10 shrink-0 rounded-full border flex items-center justify-center transition hover:scale-105 active:scale-95 cursor-pointer shadow-lg ${
          castActive
            ? "bg-emerald-600/95 border-emerald-300 text-white shadow-[0_0_16px_rgba(16,185,129,0.6)]"
            : "bg-black/75 hover:bg-black/95 border-white/25 text-zinc-100"
        }`}
      >
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4 shrink-0 fill-current"
          aria-hidden="true"
        >
          <path d="M21 3H3c-1.1 0-2 .9-2 2v3h2V5h18v14h-7v2h7c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM1 18v3h3c0-1.66-1.34-3-3-3zm0-4v2c2.76 0 5 2.24 5 5h2c0-3.87-3.13-7-7-7zm0-4v2c4.97 0 9 4.03 9 9h2c0-6.08-4.93-11-11-11z" />
        </svg>
        {castActive && (
          <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-300 ring-2 ring-black animate-pulse" />
        )}
      </button>
    </form>
  );
});

/**
 * Global Crash-Recovery Error Boundary (Theme-Matched via CSS Custom Properties)
 */
class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; errorMessage: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      errorMessage: error?.message || "Unexpected rendering error",
    };
  }

  componentDidCatch(error: Error) {
    console.error("RABBiT TV caught route error:", error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="mx-auto my-12 max-w-lg rounded-3xl p-6 sm:p-8 text-center shadow-2xl space-y-4 border"
          style={{
            backgroundColor: "var(--app-surface)",
            borderColor: "var(--app-border)",
          }}
        >
          <div
            className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border text-3xl"
            style={{
              backgroundColor: "var(--app-accent-soft)",
              borderColor: "var(--app-border)",
            }}
          >
            🛠️
          </div>
          <h2 className="text-xl font-black text-white">
            Oops — This Screen Hit a Bump
          </h2>
          <p
            className="text-xs sm:text-sm leading-relaxed"
            style={{ color: "var(--app-muted)" }}
          >
            Your saved lists, license, and watch history are completely safe.
            Tap below to reload cleanly.
          </p>
          <p
            className="rounded-xl bg-black/60 border p-2 text-[10px] font-mono truncate"
            style={{
              borderColor: "var(--app-border)",
              color: "var(--app-accent)",
            }}
          >
            {this.state.errorMessage}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-xl py-3 px-4 text-xs font-black text-white shadow-lg cursor-pointer"
              style={{ backgroundColor: "var(--app-accent-strong)" }}
            >
              🔄 Reload App
            </button>
            <button
              type="button"
              onClick={() => {
                purgeOldTmdbCaches();
                window.location.href = "/";
              }}
              className="rounded-xl bg-black/60 hover:bg-black/80 border py-3 px-4 text-xs font-extrabold cursor-pointer"
              style={{
                borderColor: "var(--app-border)",
                color: "var(--app-accent)",
              }}
            >
              🧹 Clear Cache & Fix
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export const Route = createRootRoute({
  component: RootComponent,
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content:
          "width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover",
      },
    ],
    title: "RABTV - Stream Your Favorite Shows",
  }),
});

function RootComponent() {
  const navigate = useNavigate();
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });

  const platformCaps = getPlatformCapabilities();

  const isPlayerRoute =
    pathname.startsWith("/live-player") || pathname.startsWith("/player");

  const [webAuthenticated, setWebAuthenticated] = useState<boolean>(() =>
    typeof window !== "undefined" ? !isWebAuthEnforced() : true
  );
  const [showSplashIntro, setShowSplashIntro] = useState<boolean>(() =>
    typeof window !== "undefined" && !isWebAuthEnforced()
      ? verifyCurrentAccess()
      : false
  );
  const [showProfileSwitcher, setShowProfileSwitcher] = useState(false);
  const [showFirstStartModal, setShowFirstStartModal] = useState<boolean>(() =>
    typeof window !== "undefined" && !isWebAuthEnforced()
      ? !verifyCurrentAccess()
      : false
  );
  const [showBugModal, setShowBugModal] = useState(false);
  const [showBugFeedModal, setShowBugFeedModal] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showTosModal, setShowTosModal] = useState(false);
  const [tosRequireAccept, setTosRequireAccept] = useState(false);
  const [tosAccepted, setTosAccepted] = useState<boolean>(() =>
    hasAcceptedTos()
  );

  const [cardSize, setCardSize] = useState<CardSize>("large");
  const [streamQuality, setStreamQuality] = useState<StreamQuality>("1080p");
  const [appTheme, setAppTheme] = useState<AppTheme>("violet");
  const [helpfulMouse, setHelpfulMouseState] = useState(false);
  const [cursorStyle, setCursorStyleState] = useState<CursorStyle>("white");
  const [historyOverscale, setHistoryOverscaleState] =
    useState<HistoryScale>("off");
  const [largeButtons, setLargeButtonsState] = useState(false);
  const [profileMascot, setProfileMascotState] = useState<string>(() =>
    getActiveMascotBadge()
  );
  const [kidsLocked, setKidsLockedState] = useState<boolean>(false);
  const [showCornerClock, setShowCornerClockState] = useState<boolean>(false);
  const [cornerClockText, setCornerClockText] = useState<string>("");
  const [isOffline, setIsOffline] = useState<boolean>(false);
  const [remoteBranding, setRemoteBranding] = useState<BrandingAndFlagsConfig>(
    () => getCachedBrandingConfig()
  );
  const [motdDismissed, setMotdDismissed] = useState<boolean>(false);
  const [activeEnforcement, setActiveEnforcement] =
    useState<UserEnforcementRecord | null>(() =>
      getActiveEnforcementForCurrentUser()
    );

  const [userAgeInput, setUserAgeInput] = useState<string>("");
  const [profileNameInput, setProfileNameInput] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    return (
      localStorage.getItem("rabtv_profile_name") ||
      getCurrentWebSession()?.username ||
      ""
    );
  });
  const [savedProfileName, setSavedProfileName] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    return (
      localStorage.getItem("rabtv_profile_name") ||
      getCurrentWebSession()?.username ||
      (isWebAuthEnforced() ? "Menu" : "")
    );
  });

  const [bgMusicState, setBgMusicState] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("rabtv_bg_music_state") || "playing";
    }
    return "playing";
  });

  const [isTrialActive, setIsTrialActive] = useState(false);
  const [trialDaysRemaining, setTrialDaysRemaining] = useState(0);
  const [isAdmin, setIsAdmin] = useState(false);
  const [showAdminInbox, setShowAdminInbox] = useState(false);
  const [adminInboxTab, setAdminInboxTab] = useState<AdminInboxTab | "reports">("chats");
  const [adminInboxThreadId, setAdminInboxThreadId] = useState<string | undefined>(undefined);
  const [showAdminTrials, setShowAdminTrials] = useState(false);
  const [showTrialUpgradeChat, setShowTrialUpgradeChat] = useState(false);
  const [userChatAllowed, setUserChatAllowed] = useState<boolean>(() => isUserChatLauncherVisible());
  const [showUserChatModal, setShowUserChatModal] = useState(false);
  const [userChatLaunchPayload, setUserChatLaunchPayload] =
    useState<OpenUserChatPayload | null>(null);
  const [unreadUserChatCount, setUnreadUserChatCount] = useState(0);
  const [incomingFriendReqCount, setIncomingFriendReqCount] = useState(0);
  const [activeAppLang, setActiveAppLang] = useState<string>(() =>
    getEffectiveAppLanguage()
  );
  const [showQuickLangMenu, setShowQuickLangMenu] = useState(false);
  const [activeRegionProfile, setActiveRegionProfile] =
    useState<LocaleRegionProfile | null>(() => getActiveRegionProfile());
  const [regionalSyncPrompt, setRegionalSyncPrompt] =
    useState<PendingRegionalSyncPrompt | null>(null);
  const [regionalSyncConfirmToast, setRegionalSyncConfirmToast] = useState<
    string | null
  >(null);
  const [showStoragePrompt, setShowStoragePrompt] = useState(false);
  const [storagePromptBusy, setStoragePromptBusy] = useState(false);
  const [castState, setCastState] = useState<DeviceCastState>(() => getCastState());
  const [underageRemovalNotice, setUnderageRemovalNotice] = useState<number | null>(null);
  const [trialReplyAlert, setTrialReplyAlert] = useState<{ text: string; hasKey: boolean } | null>(null);
  const [adminStartupCatchup, setAdminStartupCatchup] = useState<{
    unreadChats: number;
    flaggedTrials: number;
    chatReports: number;
  } | null>(null);

  const sleepTimerRef = useRef<number | null>(null);

  const handleHeaderSearchQuery = useCallback(
    (query: string) => {
      navigate({ to: "/search", search: { q: query } });
    },
    [navigate]
  );

  const handleHeaderCastClick = useCallback(() => {
    void triggerDeviceCastPicker();
  }, []);

  const handleOpenExternal = async (url: string, e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    try {
      if (typeof window !== "undefined" && (window as any).Capacitor) {
        const browserModule = await import(
          /* @vite-ignore */ "@capacitor/browser"
        );
        await browserModule.Browser.open({
          url,
          presentationStyle: "popover",
        });
        return;
      }
    } catch (err) {
      console.warn(
        "Could not open via Capacitor Browser, using fallback",
        err
      );
    }
    if (typeof window !== "undefined") {
      window.open(url, "_blank");
    }
  };

  // Delayed app update check & 100% GitHub Gist remote fleet sync (Adblock + Branding + Flags + Bans)
  useEffect(() => {
    let active = true;
    const applyRemote = (branding: BrandingAndFlagsConfig) => {
      if (!active) return;
      setRemoteBranding(branding);
      setActiveEnforcement(getActiveEnforcementForCurrentUser());
      if (platformCaps.runNativeBridges) {
        syncRemoteAdblockToNativeBridge();
      }
      // Apply admin default theme override only if user has never picked a theme yet
      if (
        branding.forceDefaultTheme &&
        typeof window !== "undefined" &&
        !localStorage.getItem("rabtv_app_theme")
      ) {
        saveTheme(branding.forceDefaultTheme);
        setAppTheme(branding.forceDefaultTheme);
        void updateNativeStatusBar(branding.forceDefaultTheme);
      }
    };

    const syncRemote = (force = false) => {
      if (platformCaps.runNativeBridges) {
        syncRemoteAdblockToNativeBridge();
      }
      void refreshRemoteRuntimeConfig(force).then(({ branding }) => {
        applyRemote(branding);
      });
      void syncMySocialGovernance(force).then((gov) => {
        reconcileSplashRoleDefault(gov);
      });
    };

    // Always do a fresh non-blocking Gist check on boot so banner/flag changes appear immediately
    syncRemote(true);
    const onStoreUpdate = () => {
      setMotdDismissed(false);
      applyRemote(getCachedBrandingConfig());
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        syncRemote(true);
      }
    };
    window.addEventListener(ADMIN_STORE_UPDATED_EVENT, onStoreUpdate);
    document.addEventListener("visibilitychange", onVisibilityChange);

    const updateTimer = platformCaps.showAppUpdater
      ? window.setTimeout(() => {
          void checkForAppUpdates(true);
        }, 3000)
      : 0;
    return () => {
      active = false;
      window.removeEventListener(ADMIN_STORE_UPDATED_EVENT, onStoreUpdate);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.clearTimeout(updateTimer);
    };
  }, []);

  // Ensure default radio station is Heartbeat Radio (2000s)
  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      !localStorage.getItem("rabtv_radio_url")
    ) {
      const defaultHeartbeat = getDefaultHeartbeatStationUrl();
      if (defaultHeartbeat) {
        bgAudio.setStation(defaultHeartbeat);
      }
    }
  }, []);

  // Initialize universal D-Pad, Xbox/PlayStation Gamepad, Mouse & Keyboard navigation
  useEffect(() => {
    return initUniversalInputNav();
  }, []);

  // Automatic Device-Language Translator + Smart Regional Sync Detector
  useEffect(() => {
    const teardown = initDeviceAutoTranslator();
    const onLang = () => {
      setActiveAppLang(getEffectiveAppLanguage());
      setActiveRegionProfile(getActiveRegionProfile());
    };
    const onRegionUpdate = () => {
      setActiveRegionProfile(getActiveRegionProfile());
    };
    const onRegionSyncPrompt = (ev: Event) => {
      const custom = ev as CustomEvent<PendingRegionalSyncPrompt>;
      if (custom.detail?.profile) {
        setRegionalSyncPrompt(custom.detail);
      }
    };
    window.addEventListener(APP_LANGUAGE_UPDATED_EVENT, onLang);
    window.addEventListener(REGION_PROFILE_UPDATED_EVENT, onRegionUpdate);
    window.addEventListener(REGION_SYNC_PROMPT_EVENT, onRegionSyncPrompt);
    return () => {
      window.removeEventListener(APP_LANGUAGE_UPDATED_EVENT, onLang);
      window.removeEventListener(REGION_PROFILE_UPDATED_EVENT, onRegionUpdate);
      window.removeEventListener(REGION_SYNC_PROMPT_EVENT, onRegionSyncPrompt);
      teardown();
    };
  }, []);

  // Check on boot (once login/splash/ToS finish) if the OS/device locale should offer the Regional Sync Toast
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      !webAuthenticated ||
      showFirstStartModal ||
      showSplashIntro ||
      showTosModal
    ) {
      return;
    }
    const checkTimer = window.setTimeout(() => {
      const pending = getPendingRegionalSyncPrompt();
      if (pending) {
        setRegionalSyncPrompt(pending);
      }
    }, 1600);
    return () => window.clearTimeout(checkTimer);
  }, [webAuthenticated, showFirstStartModal, showSplashIntro, showTosModal]);

  // Universal Device Cast Controller (Samsung Smart View, Android Cast, AirPlay, Chrome Cast + Landscape Mode)
  useEffect(() => {
    const teardownCast = initDeviceCastController();
    const onCastChange = () => setCastState(getCastState());
    window.addEventListener(CAST_STATE_UPDATED_EVENT, onCastChange);
    return () => {
      window.removeEventListener(CAST_STATE_UPDATED_EVENT, onCastChange);
      teardownCast();
    };
  }, []);

  // Native Android File & Storage Permission Prompt + On-Device TMDB Catalog Sync
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      !webAuthenticated ||
      showFirstStartModal ||
      showSplashIntro ||
      showTosModal
    ) {
      return;
    }

    let cancelled = false;
    const SESSION_DISMISS_KEY = "rabtv_storage_prompt_dismissed_v1";

    const checkStorageAndSync = async (isReturnFromSettings = false) => {
      try {
        // Hydrate on-device cover-art & catalog index IMMEDIATELY (works with ZERO permissions!)
        void initArtworkCacheIndex();
        void loadDeviceCatalogIndex();
        void runDeviceVaultMaintenance();
        void syncTmdbCatalogToDevice({ force: false });

        const st = await getDeviceStoragePermissionStatus();
        if (cancelled) return;

        if (st.nativeAvailable) {
          if (st.storageGranted) {
            setShowStoragePrompt(false);
          } else if (
            !isReturnFromSettings &&
            sessionStorage.getItem(SESSION_DISMISS_KEY) !== "1"
          ) {
            setShowStoragePrompt(true);
          }
        }
      } catch {
        // non-fatal
      }
    };

    const bootTimer = window.setTimeout(() => void checkStorageAndSync(false), 1200);
    const onResumeCheck = () => {
      if (!document.hidden) {
        void checkStorageAndSync(true);
      }
    };

    window.addEventListener("focus", onResumeCheck);
    document.addEventListener("visibilitychange", onResumeCheck);
    window.addEventListener(DEVICE_VAULT_UPDATED_EVENT, onResumeCheck);

    return () => {
      cancelled = true;
      window.clearTimeout(bootTimer);
      window.removeEventListener("focus", onResumeCheck);
      document.removeEventListener("visibilitychange", onResumeCheck);
      window.removeEventListener(DEVICE_VAULT_UPDATED_EVENT, onResumeCheck);
    };
  }, [webAuthenticated, showFirstStartModal, showSplashIntro, showTosModal]);

  // Hardcode Native-App Viewport Lock (Blocks pinch-zoom, double-tap zoom & Ctrl+wheel zoom
  // across Android WebView, iOS Safari & Desktop while keeping 360° scrolling 100% smooth!)
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;

    const lockedViewport =
      "width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover";
    let vpMeta = document.querySelector('meta[name="viewport"]');
    if (!vpMeta) {
      vpMeta = document.createElement("meta");
      vpMeta.setAttribute("name", "viewport");
      document.head.appendChild(vpMeta);
    }
    if (vpMeta.getAttribute("content") !== lockedViewport) {
      vpMeta.setAttribute("content", lockedViewport);
    }

    let lastTouchEndAt = 0;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches && e.touches.length > 1) {
        e.preventDefault();
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches && e.touches.length > 1) {
        e.preventDefault();
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      const now = Date.now();
      if (now - lastTouchEndAt <= 280 && e.touches.length === 0) {
        e.preventDefault();
      }
      lastTouchEndAt = now;
    };

    const onGesture = (e: Event) => {
      e.preventDefault();
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
      }
    };

    const onKeyZoom = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        (e.key === "+" || e.key === "-" || e.key === "=" || e.key === "0")
      ) {
        e.preventDefault();
      }
    };

    document.addEventListener("touchstart", onTouchStart, { passive: false });
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    document.addEventListener("touchend", onTouchEnd, { passive: false });
    document.addEventListener("gesturestart", onGesture, { passive: false } as any);
    document.addEventListener("gesturechange", onGesture, { passive: false } as any);
    document.addEventListener("gestureend", onGesture, { passive: false } as any);
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKeyZoom);

    return () => {
      document.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("touchend", onTouchEnd);
      document.removeEventListener("gesturestart", onGesture as any);
      document.removeEventListener("gesturechange", onGesture as any);
      document.removeEventListener("gestureend", onGesture as any);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyZoom);
    };
  }, []);

  // Pull-Before-Push Cross-Device Cloud Profile Hydration + Continuous Sync
  // Hydrates existing remote profile/history/settings BEFORE initializing local default household profiles!
  useEffect(() => {
    if (!webAuthenticated || showFirstStartModal) {
      if (!webAuthenticated) resetCloudSyncSessionState();
      return;
    }
    let cancelled = false;
    let teardownSync: (() => void) | null = null;

    void hydrateCloudProfileBeforeInit().finally(() => {
      if (cancelled) return;
      const splashCfg = reconcileSplashRoleDefault();
      if (
        isWebAuthEnforced() &&
        splashCfg.mode !== "off" &&
        typeof sessionStorage !== "undefined" &&
        sessionStorage.getItem("rabtv_web_splash_played_v1") !== "1"
      ) {
        try {
          sessionStorage.setItem("rabtv_web_splash_played_v1", "1");
        } catch {
          // ignore
        }
        setShowSplashIntro(true);
      }
      if (platformCaps.showHouseholdProfileSwitcher) {
        ensurePrimaryProfileInitialized();
      }
      teardownSync = initCloudProfileSync();
    });

    return () => {
      cancelled = true;
      teardownSync?.();
    };
  }, [webAuthenticated, showFirstStartModal]);

  // Initialize native Android always-alive background service & MediaSession
  // (Single Back-button authority runs FIRST so legacy back-to-exit warning never hijacks navigation!)
  useEffect(() => {
    if (!platformCaps.runNativeBridges || showFirstStartModal) return;
    installSingleBackButtonAuthority();
    const cleanup = initBackgroundKeepAlive({
      onMediaPlay: () => {
        setBgMusicState("playing");
        try {
          localStorage.setItem("rabtv_bg_music_state", "playing");
        } catch {
          // ignore
        }
        bgAudio.play();
        syncBackgroundRadioState(true);
      },
      onMediaPause: () => {
        setBgMusicState("paused");
        try {
          localStorage.setItem("rabtv_bg_music_state", "paused");
        } catch {
          // ignore
        }
        bgAudio.pause();
        syncBackgroundRadioState(false);
      },
    });
    return cleanup;
  }, [showFirstStartModal]);

  // Sync header/sidebar display name as soon as WebAuthGate authenticates
  useEffect(() => {
    if (!webAuthenticated || typeof window === "undefined") return;
    const resolved =
      localStorage.getItem("rabtv_profile_name") ||
      getCurrentWebSession()?.username ||
      (isWebAuthEnforced() ? "Menu" : "");
    if (resolved) {
      if (resolved !== "Menu") setProfileNameInput(resolved);
      setSavedProfileName(resolved);
    }
  }, [webAuthenticated]);

  // Background lobby audio lifecycle synced with ActivationModal, SplashIntro, route & native Foreground Service
  useEffect(() => {
    const shouldPauseRadio =
      !webAuthenticated ||
      showFirstStartModal ||
      showSplashIntro ||
      pathname.includes("details") ||
      pathname.includes("watch") ||
      pathname.includes("player");

    if (shouldPauseRadio) {
      bgAudio.pause();
      if (platformCaps.runNativeBridges) syncBackgroundRadioState(false);
    } else if (bgMusicState === "playing") {
      bgAudio.play();
      if (platformCaps.runNativeBridges) syncBackgroundRadioState(true);
    } else {
      if (platformCaps.runNativeBridges) syncBackgroundRadioState(false);
    }
  }, [webAuthenticated, showFirstStartModal, showSplashIntro, pathname, bgMusicState]);

  useEffect(() => {
    if (!webAuthenticated || showFirstStartModal || showSplashIntro) return;

    const startAudio = () => {
      const path = window.location.pathname;
      if (
        bgMusicState === "playing" &&
        !path.includes("details") &&
        !path.includes("watch") &&
        !path.includes("player")
      ) {
        bgAudio.play();
      }
      window.removeEventListener("click", startAudio);
      window.removeEventListener("keydown", startAudio);
    };

    window.addEventListener("click", startAudio, { once: true });
    window.addEventListener("keydown", startAudio, { once: true });

    return () => {
      window.removeEventListener("click", startAudio);
      window.removeEventListener("keydown", startAudio);
    };
  }, [showFirstStartModal, showSplashIntro, bgMusicState]);

  // Global soft remote click sound (Native APK + Console/TV Browsers only)
  useEffect(() => {
    if (typeof window === "undefined" || !platformCaps.showTvInputHelpers) return;
    const handleGlobalClick = (e: MouseEvent) => {
      if (!getUiClickSounds()) return;
      const target = e.target as HTMLElement | null;
      if (target && target.closest("button, a, select, [role='button']")) {
        playSoftUiClick();
      }
    };
    window.addEventListener("click", handleGlobalClick, { passive: true });
    return () => window.removeEventListener("click", handleGlobalClick);
  }, []);

  // Live Wi-Fi online/offline monitor for streaming sticks
  useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOffline(!navigator.onLine);
    const goOffline = () => setIsOffline(true);
    const goOnline = () => setIsOffline(false);
    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, []);

  // Couch Corner Clock updater (runs only when user turns it on)
  useEffect(() => {
    if (!showCornerClock || typeof window === "undefined") return;
    const refreshClock = () =>
      setCornerClockText(formatAppTime(new Date(), getClockFormat()));
    refreshClock();
    const interval = window.setInterval(refreshClock, 15000);
    return () => window.clearInterval(interval);
  }, [showCornerClock]);

  // Active Couch Sleep Timer Engine (Native APK only — OS handles sleep on Web)
  useEffect(() => {
    if (!platformCaps.enableSleepTimer) return;
    const armSleepTimer = () => {
      if (sleepTimerRef.current) {
        window.clearTimeout(sleepTimerRef.current);
        sleepTimerRef.current = null;
      }
      const minutes = getSleepTimerMinutes();
      if (minutes > 0 && typeof window !== "undefined") {
        sleepTimerRef.current = window.setTimeout(() => {
          bgAudio.pause();
          document.querySelectorAll("video, audio").forEach((el) => {
            try {
              (el as HTMLMediaElement).pause();
            } catch {
              // ignore
            }
          });
          setSleepTimerMinutes(0);
          window.dispatchEvent(new Event("rabtv_sleep_timer_triggered"));
        }, minutes * 60 * 1000);
      }
    };

    armSleepTimer();
    window.addEventListener("rabtv_settings_updated", armSleepTimer);
    return () => {
      if (sleepTimerRef.current) window.clearTimeout(sleepTimerRef.current);
      window.removeEventListener("rabtv_settings_updated", armSleepTimer);
    };
  }, []);

  // Initial boot, Fire OS detection, document attributes, and startup tab routing
  useEffect(() => {
    if (typeof window !== "undefined") {
      applyPlatformAttributesToDocument();
      getOrCreateDeviceId();
      // Household primary profile initializes AFTER pull-before-push cloud hydration completes
      applyAllSettingsToDocument();

      const ua = navigator.userAgent.toLowerCase();
      if (
        ua.includes("silk") ||
        ua.includes("firetv") ||
        ua.includes("amazon")
      ) {
        document.documentElement.classList.add("fire-os");
      }
    }

    const authorized = isWebAuthEnforced() || verifyCurrentAccess();
    if (!authorized) {
      setShowSplashIntro(false);
      setShowFirstStartModal(true);
      const capPlugins = (window as any).Capacitor?.Plugins;
      if (capPlugins?.SplashScreen?.hide) {
        try {
          void capPlugins.SplashScreen.hide();
        } catch {
          // ignore if plugin is not configured
        }
      }
    } else {
      if (!hasAcceptedTos()) {
        setTosAccepted(false);
        setTosRequireAccept(true);
        setShowTosModal(true);
      } else {
        setTosAccepted(true);
      }
      const status = localStorage.getItem("rabtv_access_status");
      if (status === "trial") {
        setIsTrialActive(true);
        const startTime = Number(
          localStorage.getItem("rabtv_trial_start_timestamp") || 0
        );
        const remainingMs = Math.max(
          0,
          TRIAL_DURATION_MS - (Date.now() - startTime)
        );
        setTrialDaysRemaining(
          Math.ceil(remainingMs / (1000 * 60 * 60 * 24))
        );
      }

      if (
        typeof window !== "undefined" &&
        window.location.pathname === "/" &&
        !window.location.search &&
        !sessionStorage.getItem(STARTUP_ROUTED_KEY)
      ) {
        sessionStorage.setItem(STARTUP_ROUTED_KEY, "true");
        const prefTab = getStartupTab();
        if (prefTab === "Live TV") {
          navigate({ to: "/live-tv" });
        } else if (prefTab === "Watch History") {
          navigate({ to: "/watch-history" });
        } else if (
          prefTab === "Movies" ||
          prefTab === "TV Shows" ||
          prefTab === "My List"
        ) {
          navigate({ to: "/", search: { tab: prefTab } });
        }
      }
    }

    const syncRootStateFromSettings = () => {
      applyAllSettingsToDocument();
      const updatedTheme = getSavedTheme();
      setCardSize(getSavedCardSize());
      setStreamQuality(getSavedStreamQuality());
      setAppTheme(updatedTheme);
      setHelpfulMouseState(getHelpfulMouse());
      setCursorStyleState(getCursorStyle());
      setHistoryOverscaleState(getHistoryOverscale());
      setLargeButtonsState(getLargeButtons());
      setProfileMascotState(getActiveMascotBadge());
      setKidsLockedState(getKidsModeLocked());
      const canUseChat = isUserChatLauncherVisible();
      setUserChatAllowed(canUseChat);
      if (!canUseChat) {
        setShowUserChatModal(false);
        setUnreadUserChatCount(0);
      }
      setShowCornerClockState(getShowCornerClock());
      setCornerClockText(formatAppTime(new Date(), getClockFormat()));
      void updateNativeStatusBar(updatedTheme);

      const updatedAge = localStorage.getItem("rabtv_user_age");
      if (updatedAge) setUserAgeInput(updatedAge);

      const updatedName =
        localStorage.getItem("rabtv_profile_name") ||
        getCurrentWebSession()?.username ||
        (isWebAuthEnforced() ? "Menu" : "");
      if (updatedName) {
        if (updatedName !== "Menu") {
          setProfileNameInput(updatedName);
        }
        setSavedProfileName(updatedName);
      }

      setIsAdmin(localStorage.getItem("rabtv_is_admin") === "true");
      const status = localStorage.getItem("rabtv_access_status");
      if (status === "trial") {
        setIsTrialActive(true);
        const startTime = Number(
          localStorage.getItem("rabtv_trial_start_timestamp") || 0
        );
        const remainingMs = Math.max(
          0,
          TRIAL_DURATION_MS - (Date.now() - startTime)
        );
        setTrialDaysRemaining(
          Math.ceil(remainingMs / (1000 * 60 * 60 * 24))
        );
      } else {
        setIsTrialActive(false);
      }
    };

    const handleSidebarToggleEvent = (event: Event) => {
      const custom = event as CustomEvent<{ open?: boolean }>;
      if (typeof custom.detail?.open === "boolean") {
        setShowProfileMenu(custom.detail.open);
      }
    };

    const handleOpenTosEvent = (event: Event) => {
      const custom = event as CustomEvent<{ requireAcceptance?: boolean }>;
      setTosRequireAccept(Boolean(custom.detail?.requireAcceptance));
      setShowTosModal(true);
    };

    const handleOpenSwitcherEvent = () => {
      setShowProfileMenu(false);
      setShowProfileSwitcher(true);
    };

    const handleOpenAdminInbox = (event: Event) => {
      const custom = event as CustomEvent<{ tab?: AdminInboxTab | "reports"; threadId?: string }>;
      setShowProfileMenu(false);
      setAdminInboxTab(custom.detail?.tab || "chats");
      setAdminInboxThreadId(custom.detail?.threadId);
      setShowAdminInbox(true);
      setAdminStartupCatchup(null);
    };

    const handleOpenAdminTrials = () => {
      setShowProfileMenu(false);
      setShowAdminTrials(true);
    };

    const handleOpenTrialUpgradeChat = () => {
      setShowProfileMenu(false);
      setTrialReplyAlert(null);
      setShowTrialUpgradeChat(true);
    };

    const handleOpenUserChat = (event: Event) => {
      if (!isUserChatLauncherVisible()) return; // Hard under-16 & Kids Safe Mode enforcement
      const custom = event as CustomEvent<OpenUserChatPayload>;
      setShowProfileMenu(false);
      setUserChatLaunchPayload(custom.detail || {});
      setShowUserChatModal(true);
    };

    const handleUnderageRemoval = (event: Event) => {
      const custom = event as CustomEvent<{ age?: number }>;
      const detectedAge = custom.detail?.age ?? 15;
      setShowUserChatModal(false);
      setUserChatLaunchPayload(null);
      setUserChatAllowed(false);
      setUnreadUserChatCount(0);
      setUserAgeInput(String(detectedAge));
      setUnderageRemovalNotice(detectedAge);
    };

    const handleTrialRevoked = () => {
      setIsTrialActive(false);
      setShowTrialUpgradeChat(false);
      setShowFirstStartModal(true);
    };

    syncRootStateFromSettings();
    window.addEventListener("rabtv_settings_updated", syncRootStateFromSettings);
    window.addEventListener(WEB_AUTH_UPDATED_EVENT, syncRootStateFromSettings);
    window.addEventListener(CLOUD_SYNC_UPDATED_EVENT, syncRootStateFromSettings);
    window.addEventListener(SOCIAL_GOVERNANCE_UPDATED_EVENT, syncRootStateFromSettings);
    window.addEventListener(PROFILES_UPDATED_EVENT, syncRootStateFromSettings);
    window.addEventListener(MASCOT_UPDATED_EVENT, syncRootStateFromSettings);
    window.addEventListener(SIDEBAR_TOGGLE_EVENT, handleSidebarToggleEvent);
    window.addEventListener(TOS_OPEN_EVENT, handleOpenTosEvent);
    window.addEventListener(OPEN_PROFILE_SWITCHER_EVENT, handleOpenSwitcherEvent);
    window.addEventListener(OPEN_ADMIN_UNIFIED_INBOX_EVENT, handleOpenAdminInbox);
    window.addEventListener(OPEN_ADMIN_TRIALS_MODAL_EVENT, handleOpenAdminTrials);
    window.addEventListener(OPEN_TRIAL_UPGRADE_CHAT_EVENT, handleOpenTrialUpgradeChat);
    window.addEventListener(OPEN_USER_CHAT_EVENT, handleOpenUserChat);
    window.addEventListener(USER_CHAT_UNDERAGE_REMOVAL_EVENT, handleUnderageRemoval);
    window.addEventListener(TRIAL_REVOKED_EVENT, handleTrialRevoked);
    return () => {
      window.removeEventListener(
        "rabtv_settings_updated",
        syncRootStateFromSettings
      );
      window.removeEventListener(WEB_AUTH_UPDATED_EVENT, syncRootStateFromSettings);
      window.removeEventListener(CLOUD_SYNC_UPDATED_EVENT, syncRootStateFromSettings);
      window.removeEventListener(SOCIAL_GOVERNANCE_UPDATED_EVENT, syncRootStateFromSettings);
      window.removeEventListener(PROFILES_UPDATED_EVENT, syncRootStateFromSettings);
      window.removeEventListener(MASCOT_UPDATED_EVENT, syncRootStateFromSettings);
      window.removeEventListener(SIDEBAR_TOGGLE_EVENT, handleSidebarToggleEvent);
      window.removeEventListener(TOS_OPEN_EVENT, handleOpenTosEvent);
      window.removeEventListener(
        OPEN_PROFILE_SWITCHER_EVENT,
        handleOpenSwitcherEvent
      );
      window.removeEventListener(OPEN_ADMIN_UNIFIED_INBOX_EVENT, handleOpenAdminInbox);
      window.removeEventListener(OPEN_ADMIN_TRIALS_MODAL_EVENT, handleOpenAdminTrials);
      window.removeEventListener(OPEN_TRIAL_UPGRADE_CHAT_EVENT, handleOpenTrialUpgradeChat);
      window.removeEventListener(OPEN_USER_CHAT_EVENT, handleOpenUserChat);
      window.removeEventListener(USER_CHAT_UNDERAGE_REMOVAL_EVENT, handleUnderageRemoval);
      window.removeEventListener(TRIAL_REVOKED_EVENT, handleTrialRevoked);
    };
  }, [navigate]);

  // Background Community Chat unread watcher (Strictly disabled for under-16 / Kids Safe Mode)
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      !webAuthenticated ||
      showFirstStartModal ||
      !userChatAllowed
    ) {
      setUnreadUserChatCount(0);
      setIncomingFriendReqCount(0);
      return;
    }

    let cancelled = false;
    let prevUnread = 0;

    const checkUnreadDms = async () => {
      if (cancelled || !isUserChatAllowed()) return;
      try {
        const res = await fetchUserChatNetwork({ force: false, maxAgeMs: 24_000 });
        if (cancelled || !res.ok) return;
        const count = countUnreadUserMessages(res.doc);
        const friendReqs = countIncomingFriendRequests(res.doc);
        setUnreadUserChatCount(count);
        setIncomingFriendReqCount(friendReqs);
        if (count > prevUnread && document.hidden) {
          void sendBackgroundSystemNotification(
            "💬 RABBiT TV Community Chat",
            `You have ${count} unread message${count === 1 ? "" : "s"} from Watch Buddies.`
          );
        }
        prevUnread = count;
      } catch {
        // silent
      }
    };

    const boot = window.setTimeout(() => void checkUnreadDms(), 5500);
    const interval = window.setInterval(() => void checkUnreadDms(), 32_000);
    const onUpdated = () => void checkUnreadDms();
    window.addEventListener(USER_CHAT_UPDATED_EVENT, onUpdated);

    return () => {
      cancelled = true;
      window.clearTimeout(boot);
      window.clearInterval(interval);
      window.removeEventListener(USER_CHAT_UPDATED_EVENT, onUpdated);
    };
  }, [webAuthenticated, showFirstStartModal, userChatAllowed]);

  // Retroactive Trial check-in + live Admin reply / pushed-key watcher for Trial users
  useEffect(() => {
    if (typeof window === "undefined" || showFirstStartModal || isAdmin || !isTrialActive) {
      return;
    }

    let cancelled = false;
    const deviceId = getOrCreateDeviceId();
    const seenKey = "rabtv_trial_last_admin_msg_v1";

    // 1. Backfill / verify trial_devices.json once per session (Native APK only — Web trials sync via web-auth-client)
    if (platformCaps.runApkTrialTelemetry) {
      void syncActiveTrialTelemetry().then((res) => {
        if (!cancelled && res.revoked) {
          setIsTrialActive(false);
          setShowFirstStartModal(true);
        }
      });
    }

    // 2. Poll ETag-cached activation_requests.json even while minimized so Admin's replies & keys notify immediately
    const checkReplies = async () => {
      if (cancelled) return;
      try {
        const all = await fetchActivationThreads({ force: false, maxAgeMs: 12000 });
        if (cancelled) return;
        const mine = findMyActivationThread(all, deviceId);
        const latestAdmin = mine ? getLatestAdminMessage(mine) : null;
        if (latestAdmin) {
          const prevSeen = localStorage.getItem(seenKey) || "";
          if (latestAdmin.id !== prevSeen) {
            localStorage.setItem(seenKey, latestAdmin.id);
            playCustomerReplyPing();
            const alertText = latestAdmin.deliveredKey
              ? "🔑 Rabbit pushed your Lifetime Key! Tap to activate."
              : `🐰 Reply from Rabbit: ${latestAdmin.text.slice(0, 80)}`;
            setTrialReplyAlert({
              text: alertText,
              hasKey: Boolean(latestAdmin.deliveredKey),
            });
            if (document.hidden) {
              void sendBackgroundSystemNotification("🐰 RABBiT TV Reply", alertText);
            }
          }
        }
      } catch {
        // silent
      }
    };

    const bootTimer = window.setTimeout(() => void checkReplies(), 4000);
    const interval = window.setInterval(() => void checkReplies(), 20000);
    return () => {
      cancelled = true;
      window.clearTimeout(bootTimer);
      window.clearInterval(interval);
    };
  }, [isTrialActive, isAdmin, showFirstStartModal]);

  // Admin startup offline catch-up check (shows unread messages & critical trial alerts arrived while app was closed)
  useEffect(() => {
    if (typeof window === "undefined" || showFirstStartModal || !isAdmin) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const [threads, trlRep, repList] = await Promise.all([
          fetchActivationThreads({ force: true }).catch(() => []),
          fetchTrialMonitorReport(true).catch(() => null),
          fetchChatReportsForAdmin(true).catch(() => []),
        ]);
        if (cancelled) return;
        const unreadChats = threads.filter((t) => !t.closed && t.unreadByAdmin).length;
        const flaggedTrials =
          (trlRep?.criticalCount || 0) + (trlRep?.suspiciousCount || 0);
        const chatReports = repList.filter((r) => r.status === "open").length;
        if (unreadChats > 0 || flaggedTrials > 0 || chatReports > 0) {
          setAdminStartupCatchup({ unreadChats, flaggedTrials, chatReports });
        }
      } catch {
        // silent
      }
    }, 3500);

    // Continuous background poller for Admin while app is open OR minimized (Chats + Reported Chats)
    const adminBgSeenKey = "rabtv_admin_bg_last_notified_v1";
    const adminRepSeenKey = "rabtv_admin_bg_last_report_v1";
    const pollAdminBackgroundAlerts = async () => {
      if (cancelled) return;
      try {
        const [threads, repList] = await Promise.all([
          fetchActivationThreads({ force: false, maxAgeMs: 22000 }).catch(() => []),
          fetchChatReportsForAdmin(false).catch(() => []),
        ]);
        if (cancelled) return;
        const unread = threads.filter((t) => !t.closed && t.unreadByAdmin);
        const openReps = repList.filter((r) => r.status === "open");

        if (unread.length > 0) {
          const newest = [...unread].sort(
            (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
          )[0];
          const sig = `${newest.id}:${newest.updatedAt}:${unread.length}`;
          const prevSig = localStorage.getItem(adminBgSeenKey) || "";
          if (sig !== prevSig) {
            localStorage.setItem(adminBgSeenKey, sig);
            setAdminStartupCatchup((prev) => ({
              unreadChats: unread.length,
              flaggedTrials: prev?.flaggedTrials || 0,
              chatReports: openReps.length,
            }));
            if (document.hidden) {
              const lastMsg = newest.messages?.[newest.messages.length - 1]?.text || "New customer message";
              void sendBackgroundSystemNotification(
                `👑 RABBiT TV Inbox (${unread.length} Unread)`,
                `${newest.requesterName || "Customer"}: ${lastMsg.slice(0, 90)}`
              );
            }
          }
        }

        if (openReps.length > 0) {
          const newestRep = openReps[0];
          const repSig = `${newestRep.id}:${openReps.length}`;
          const prevRepSig = localStorage.getItem(adminRepSeenKey) || "";
          if (repSig !== prevRepSig) {
            localStorage.setItem(adminRepSeenKey, repSig);
            setAdminStartupCatchup((prev) => ({
              unreadChats: prev?.unreadChats || unread.length,
              flaggedTrials: prev?.flaggedTrials || 0,
              chatReports: openReps.length,
            }));
            if (document.hidden) {
              void sendBackgroundSystemNotification(
                `🚨 RABBiT TV Chat Report (${openReps.length} Open)`,
                `${newestRep.reportedUserName} reported for ${newestRep.reason}`
              );
            }
          }
        }
      } catch {
        // silent
      }
    };

    const adminPollInterval = window.setInterval(
      () => void pollAdminBackgroundAlerts(),
      30000
    );

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.clearInterval(adminPollInterval);
    };
  }, [isAdmin, showFirstStartModal]);

  const handleSizeChange = (newSize: CardSize) => {
    saveCardSize(newSize);
    setCardSize(newSize);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("rabtv_settings_updated"));
    }
  };

  const handleThemeChange = (newTheme: AppTheme) => {
    saveTheme(newTheme);
    setAppTheme(newTheme);
    void updateNativeStatusBar(newTheme);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("rabtv_settings_updated"));
    }
  };

  const handleMouseToggle = (enabled: boolean) => {
    setHelpfulMouse(enabled);
    setHelpfulMouseState(enabled);
  };

  const handleHistoryOverscaleChange = (scale: HistoryScale) => {
    setHistoryOverscale(scale);
    setHistoryOverscaleState(scale);
  };

  const handleLargeButtonsToggle = (enabled: boolean) => {
    setLargeButtons(enabled);
    setLargeButtonsState(enabled);
  };

  const handleBackgroundAudioToggle = (state: string) => {
    setBgMusicState(state);
    if (typeof window !== "undefined") {
      localStorage.setItem("rabtv_bg_music_state", state);
    }
    if (state === "playing") {
      bgAudio.play();
      if (platformCaps.runNativeBridges) syncBackgroundRadioState(true);
    } else {
      bgAudio.pause();
      if (platformCaps.runNativeBridges) syncBackgroundRadioState(false);
    }
  };

  const tokens = getRootThemeTokens(appTheme);

  const getCardBackground = (theme: AppTheme) => getRootThemeTokens(theme).cardBg;
  const getPrimaryAccentColor = (theme: AppTheme) =>
    getRootThemeTokens(theme).primaryAccent;
  const getPrimaryBgColor = (theme: AppTheme) =>
    getRootThemeTokens(theme).primaryBg;

  const allThemesList: { id: AppTheme; label: string }[] = [
    { id: "violet", label: "🟣 Violet / Neon" },
    { id: "red", label: "🔴 Red & Black" },
    { id: "midnight", label: "🔵 Midnight & Black" },
    { id: "emerald", label: "🟢 Emerald / Teal" },
    { id: "amber", label: "🟠 Amber / Gold" },
    { id: "cyan", label: "🔷 Cyan / Sky" },
  ];

  const activeCursorUri = platformCaps.showTvInputHelpers && helpfulMouse ? getCursorSvgDataUri(cursorStyle) : "";

  return (
    <html lang="en" data-theme={appTheme}>
      <head>
        <HeadContent />
        <style>{VIEWPORT_HEADER_STYLES}</style>
        {helpfulMouse && activeCursorUri && (
          <style>{`
            *, button, a, select, input, [role="button"] {
              cursor: ${activeCursorUri}, auto !important;
            }
          `}</style>
        )}
      </head>
      <body
        className={`min-h-screen max-w-full overflow-x-clip ${tokens.bodyBg} ${tokens.bodyText} antialiased transition-colors duration-300 relative`}
      >
        <WebAuthGate onAuthChange={setWebAuthenticated}>
        {/* Full-Screen Animated Splash Intro (Guaranteed NEVER to block Web Login!) */}
        {webAuthenticated && showSplashIntro && !showFirstStartModal && (
          <SplashIntro
            appTheme={appTheme}
            onFinish={() => setShowSplashIntro(false)}
          />
        )}

        {/* Household Multi-Profile Switcher ("Who's Watching?" — Native APK only) */}
        {platformCaps.showHouseholdProfileSwitcher && (
          <ProfileSwitcherModal
            isOpen={webAuthenticated && showProfileSwitcher && !showSplashIntro && !showFirstStartModal}
            appTheme={appTheme}
            canDismiss={true}
            onClose={() => setShowProfileSwitcher(false)}
          />
        )}
        <PreviewHostBridge />
        {remoteBranding.holidayOverlayEnabled !== false && (
          <>
            <HolidayOverlay />
            <HolidayBannerOverlay
              hidden={
                !webAuthenticated ||
                showSplashIntro ||
                showFirstStartModal ||
                isPlayerRoute
              }
            />
          </>
        )}
        <AppWallpaper />
        {platformCaps.enableScreensaver && <Screensaver />}
        <AuthProvider>
          {/* Account Ban / Suspension Full-Screen Enforcement Lock (Never locks Admin devices) */}
          {!isAdmin &&
            activeEnforcement &&
            (activeEnforcement.type === "ban" ||
              activeEnforcement.type === "suspend") && (
              <div className="rabtv-vidsrc-protected fixed inset-0 z-[100001] flex items-center justify-center bg-[#0c0a09]/96 p-5 backdrop-blur-xl">
                <div className="max-w-md w-full rounded-3xl border border-[#C4282A]/60 bg-[#141210] p-7 text-center space-y-4 shadow-2xl">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#C4282A]/20 border border-[#C4282A]/50 text-3xl">
                    🚫
                  </div>
                  <h2 className="text-lg font-black text-white uppercase tracking-wide">
                    {activeEnforcement.type === "ban"
                      ? "Account Terminated"
                      : "Account Suspended"}
                  </h2>
                  <p className="text-xs text-[#E8DCC8] leading-relaxed">
                    {activeEnforcement.note ||
                      "Access to RABBiT TV has been restricted by an administrator."}
                  </p>
                  <p className="text-[11px] font-mono text-[#8C8175]">
                    Reason Code: {activeEnforcement.reasonCode.toUpperCase()}
                    {activeEnforcement.expiresAt
                      ? ` • Lifts ${new Date(activeEnforcement.expiresAt).toLocaleString()}`
                      : " • Permanent"}
                  </p>
                </div>
              </div>
            )}

          {/* Live Wi-Fi Offline Warning Banner (Semantic Alert) */}
          {isOffline && (
            <div className="rabtv-vidsrc-protected sticky top-0 z-50 w-full bg-red-700/95 border-b border-red-400/60 px-4 py-2 text-center text-xs font-extrabold text-white shadow-lg">
              📡 No Internet Connection — Waiting for Wi-Fi to reconnect...
            </div>
          )}

          {/* Admin Remote Maintenance Mode or Global MOTD Banner */}
          {remoteBranding.maintenanceMode ? (
            <div className="rabtv-vidsrc-protected sticky top-0 z-50 w-full bg-[#C4282A]/95 border-b border-red-300/45 px-4 py-2 text-center text-xs font-extrabold text-white shadow-lg">
              🛠️ {remoteBranding.motdBanner || "RABBiT TV Maintenance in Progress — Some streams may momentarily refresh."}
            </div>
          ) : (
            remoteBranding.motdBanner &&
            !motdDismissed && (
              <div className="rabtv-vidsrc-protected sticky top-0 z-50 w-full bg-[#141210]/95 border-b border-cyan-500/35 px-4 py-2 flex items-center justify-center gap-3 text-center text-xs font-bold text-[#E8DCC8] shadow-lg">
                <span>📢 {remoteBranding.motdBanner}</span>
                <button
                  type="button"
                  onClick={() => setMotdDismissed(true)}
                  aria-label="Dismiss announcement"
                  className="text-xs font-black text-cyan-300 hover:text-white cursor-pointer shrink-0"
                >
                  ✕
                </button>
              </div>
            )
          )}

          {/* Viewport-Proportional Theme-Matched Glass Header */}
          <header
            data-tour="app-header"
            className={`rabtv-vidsrc-protected rabtv-hdr-bar sticky top-0 z-40 border-b border-white/5 transition-colors duration-300 relative overflow-hidden flex items-center bg-black/78 backdrop-blur-md shadow-[0_8px_24px_rgba(0,0,0,0.72)] ${
              isPlayerRoute ? "rabtv-header-player-route" : ""
            }`}
          >
            {/* Clean Punk Neon Header Wallpaper with Smooth Bottom Fade */}
            <div className="absolute inset-0 pointer-events-none opacity-48">
              <img
                src={RABBITHEADERWALL}
                alt=""
                className="w-full h-full object-cover object-center brightness-105 contrast-105"
              />
            </div>
            <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-black/25 to-black/75 pointer-events-none" />
            <div className="rabtv-hdr-laser" aria-hidden="true" />

            <div className="relative z-10 rabtv-hdr-inner">
              {/* LEFT: Viewport-Locked Sidebar Menu / Profile Pill + Optional TV Badges */}
              <div className="rabtv-hdr-profile-wrap">
                {!showFirstStartModal && (savedProfileName || isWebAuthEnforced()) && (
                  <>
                    <button
                      type="button"
                      data-tour="sidebar-toggle"
                      aria-label="Open menu"
                      onClick={() => setShowProfileMenu((prev) => !prev)}
                      style={{
                        backgroundImage: `url(${SIDEBAR_BUTTON_BG_URL})`,
                        backgroundSize: "100% 126%",
                        backgroundRepeat: "no-repeat",
                        backgroundPosition: "center center",
                      }}
                      className={`rabtv-hdr-profile-btn rounded-full bg-transparent border-0 font-black text-white opacity-95 hover:opacity-100 transition hover:scale-[1.02] active:scale-95 cursor-pointer group focus:outline-none focus:ring-2 ${tokens.profileBtn} ${tokens.focusRing}`}
                    >
                      <div className="rabtv-hdr-profile-avatar">
                        <MascotAvatar
                          mascot={profileMascot}
                          size="sm"
                          rounded="full"
                          className="!w-full !h-full !border-0 !bg-transparent !shadow-none !rounded-[50%] [&_img]:w-full [&_img]:h-full [&_img]:object-cover [&_img]:scale-[1.12]"
                          alt={savedProfileName || "Menu"}
                        />
                      </div>
                      <span className="rabtv-hdr-profile-label relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                        <strong className="text-white">{savedProfileName || "Menu"}</strong>
                        {isAdmin
                          ? " 👑"
                          : isTrialActive
                            ? ` (${trialDaysRemaining}d)`
                            : ""}
                      </span>
                    </button>

                    {showCornerClock && cornerClockText && !isPlayerRoute && (
                      <span
                        data-tour="corner-clock"
                        className={`hidden xl:inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-[11px] font-extrabold tracking-wider shrink-0 ${tokens.clockPill}`}
                      >
                        🕒 {cornerClockText}
                      </span>
                    )}
                    {kidsLocked && (
                      <span
                        className="hidden xl:inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[10px] font-extrabold uppercase tracking-wider shrink-0"
                        title="Kids Safe Mode Locked"
                      >
                        🧒 Kids
                      </span>
                    )}
                    {isTrialActive && !isAdmin && (
                      <button
                        type="button"
                        onClick={() => triggerOpenTrialUpgradeChat()}
                        title="Open Live Upgrade Chat with Rabbit"
                        className={`hidden xl:flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-extrabold shrink-0 transition hover:scale-105 cursor-pointer ${tokens.trialBadge}`}
                      >
                        <span>⏳ {trialDaysRemaining}d • Upgrade 💬</span>
                      </button>
                    )}
                  </>
                )}
              </div>

              {/* ROW 2 (Portrait) / CENTER (Landscape, Tablet, PC, TV): Unclipped Search Bar */}
              {!showFirstStartModal && (
                <HeaderSearchBar
                  tokens={tokens}
                  onSubmitQuery={handleHeaderSearchQuery}
                  castActive={castState.active}
                  castDisplayName={castState.displayName}
                  onCastClick={handleHeaderCastClick}
                />
              )}

              {/* RIGHT: Viewport-Scaled Borderless Neon Rabbit Home Logo */}
              <div className="rabtv-hdr-logo-wrap">
                <Link
                  to="/"
                  data-tour="home-logo"
                  aria-label="Rabbit TV Home"
                  title="Back to Home"
                  className={`rabtv-hdr-logo bg-transparent border-0 text-white opacity-95 hover:opacity-100 focus:outline-none focus:ring-2 rounded-full transition-all hover:scale-[1.03] active:scale-95 ${tokens.focusRing}`}
                >
                  <img
                    src={RABBIT_LOGO_URL}
                    alt="Rabbit TV Home"
                    decoding="async"
                    className="rabtv-hdr-logo-img"
                  />
                </Link>
              </div>
            </div>
          </header>

          {/* STANDALONE SIDE BLADE COMPONENT */}
          <Sidebar
            isOpen={showProfileMenu && !showFirstStartModal}
            onClose={() => setShowProfileMenu(false)}
            appTheme={appTheme}
            cardSize={cardSize}
            streamQuality={streamQuality}
            helpfulMouse={helpfulMouse}
            historyOverscale={historyOverscale}
            largeButtons={largeButtons}
            savedProfileName={savedProfileName}
            setSavedProfileName={setSavedProfileName}
            userAgeInput={userAgeInput}
            setUserAgeInput={setUserAgeInput}
            profileNameInput={profileNameInput}
            setProfileNameInput={setProfileNameInput}
            isAdmin={isAdmin}
            isTrialActive={isTrialActive}
            setIsTrialActive={setIsTrialActive}
            trialDaysRemaining={trialDaysRemaining}
            bgMusicState={bgMusicState}
            onBackgroundAudioToggle={handleBackgroundAudioToggle}
            onThemeChange={handleThemeChange}
            onSizeChange={handleSizeChange}
            onMouseToggle={handleMouseToggle}
            onHistoryOverscaleChange={handleHistoryOverscaleChange}
            onLargeButtonsToggle={handleLargeButtonsToggle}
            onOpenBugModal={() => setShowBugModal(true)}
            onOpenBugFeedModal={() => setShowBugFeedModal(true)}
            onTriggerFirstStartModal={() => setShowFirstStartModal(true)}
            onOpenTosModal={() => {
              setShowProfileMenu(false);
              setTosRequireAccept(false);
              setShowTosModal(true);
            }}
            onStartWalkthrough={() => {
              setShowProfileMenu(false);
              triggerRabbitWalkthrough(0);
            }}
            headerIconUrl={HEADER_ICON_URL}
            allThemesList={allThemesList}
            getPrimaryBgColor={getPrimaryBgColor}
            getPrimaryAccentColor={getPrimaryAccentColor}
          />

          {/* Dedicated TV/Projector Overscan Safe-Zone Shell (Preserves Inner Tailwind Padding) */}
          <div className="rabtv-vidsrc-protected rabtv-overscan-shell">
            {/* Main Route Container with Crash Shield */}
            <main
              data-tour="app-main"
              className="mx-auto max-w-7xl px-2.5 py-3 sm:px-6 md:py-6 overflow-x-clip pb-8"
            >
              <AppErrorBoundary>
                <Outlet />
              </AppErrorBoundary>
            </main>

            {/* Theme-Matched Global Attribution Footer: Official TMDB Link, ToS, Tour & Version */}
            {!showFirstStartModal && (
              <footer
                data-tour="app-footer"
                className="mx-auto max-w-7xl px-2.5 sm:px-6 pb-44 sm:pb-36"
              >
                <div className="rabtv-root-footer-plate rounded-3xl shadow-2xl">
                  <div className="rabtv-root-footer-9slice" aria-hidden="true" />
                  <div className="relative z-10 flex flex-col lg:flex-row items-center justify-between gap-4 text-center lg:text-left">
                    <div className="space-y-1 flex-1 min-w-0 max-w-full">
                      <p
                        className={`text-[11px] sm:text-xs leading-relaxed ${tokens.footerText}`}
                      >
                        Metadata, posters &amp; trailers powered by{" "}
                        <a
                          href="https://www.themoviedb.org"
                          target="_blank"
                          rel="noopener noreferrer"
                          data-tour="tmdb-link"
                          onClick={(e) =>
                            void handleOpenExternal("https://www.themoviedb.org", e)
                          }
                          className={`inline-flex items-center gap-1 font-extrabold underline underline-offset-2 transition cursor-pointer ${tokens.footerLink}`}
                        >
                          TMDB (themoviedb.org) ↗
                        </a>
                      </p>
                      <p className={`text-[10px] leading-snug ${tokens.footerSubText}`}>
                        This product uses the TMDB API but is not endorsed or
                        certified by TMDB.
                      </p>
                    </div>

                    <div className="flex items-center justify-center lg:justify-end gap-2 flex-wrap max-w-full">
                      <button
                        type="button"
                        data-tour="footer-tos"
                        onClick={() => {
                          setTosRequireAccept(false);
                          setShowTosModal(true);
                        }}
                        className="rabtv-root-footer-btn rounded-xl text-[11px] font-extrabold text-white transition hover:scale-[1.03] active:scale-95 cursor-pointer"
                      >
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 z-0 opacity-90"
                          style={{
                            backgroundImage: `url(${ROOT_FOOTER_BTN_IDLE_URL})`,
                            backgroundSize: "100% 100%",
                            filter: "var(--rabtv-wrap-filter)",
                          }}
                        />
                        <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                          Terms of Service
                        </span>
                      </button>
                      <button
                        type="button"
                        data-tour="footer-walkthrough"
                        onClick={() => triggerRabbitWalkthrough(0)}
                        className="rabtv-root-footer-btn rounded-xl text-[11px] font-extrabold text-white transition hover:scale-[1.03] active:scale-95 cursor-pointer"
                      >
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 z-0 opacity-90"
                          style={{
                            backgroundImage: `url(${ROOT_FOOTER_BTN_IDLE_URL})`,
                            backgroundSize: "100% 100%",
                            filter: "var(--rabtv-wrap-filter)",
                          }}
                        />
                        <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                          App Tour
                        </span>
                      </button>
                      {userChatAllowed && (
                        <button
                          type="button"
                          onClick={() => triggerOpenUserChat({ initialTab: "chats" })}
                          className="rabtv-root-footer-btn rounded-xl text-[11px] font-extrabold text-white transition hover:scale-[1.03] active:scale-95 cursor-pointer"
                        >
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 z-0 opacity-90"
                            style={{
                              backgroundImage: `url(${ROOT_FOOTER_BTN_IDLE_URL})`,
                              backgroundSize: "100% 100%",
                              filter: "var(--rabtv-wrap-filter)",
                            }}
                          />
                          <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                            💬 Community Chat
                          </span>
                        </button>
                      )}
                      <span
                        data-tour="app-version"
                        className={`rounded-xl border px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wider ${tokens.footerVersion}`}
                      >
                        RABBiT TV v{APP_VERSION}
                      </span>
                    </div>
                  </div>
                </div>
              </footer>
            )}
          </div>

          {/* TRIAL USER LIVE UPGRADE REPLY / PUSHED KEY CORNER PILL */}
          {trialReplyAlert && isTrialActive && !isAdmin && !showTrialUpgradeChat && (
            <div className="rabtv-vidsrc-protected fixed bottom-4 right-4 z-[99990] max-w-xs">
              <button
                type="button"
                onClick={() => {
                  setTrialReplyAlert(null);
                  setShowTrialUpgradeChat(true);
                }}
                className={`w-full text-left rounded-2xl border-2 px-4 py-3 text-xs font-black text-white shadow-2xl transition hover:scale-[1.02] cursor-pointer ${
                  trialReplyAlert.hasKey
                    ? "bg-emerald-950/96 border-emerald-400 shadow-[0_0_26px_rgba(16,185,129,0.55)]"
                    : "bg-zinc-950/96 border-amber-400 shadow-[0_0_24px_rgba(245,158,11,0.45)]"
                }`}
              >
                <span className="block">{trialReplyAlert.text}</span>
                <span className="block text-[10px] font-bold text-amber-300 mt-0.5">
                  Tap here to open Upgrade Chat →
                </span>
              </button>
            </div>
          )}

          {/* ADMIN OFFLINE CATCH-UP PILL (Unread chats & critical trial bypass alerts arrived while app was closed) */}
          {isAdmin && adminStartupCatchup && !showAdminInbox && !showAdminTrials && (
            <div className="rabtv-vidsrc-protected fixed bottom-4 left-4 z-[99989] max-w-sm flex items-center gap-2 rounded-2xl border-2 border-amber-400/80 bg-zinc-950/96 px-3.5 py-2.5 text-xs text-white shadow-[0_14px_40px_rgba(0,0,0,0.92)]">
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="font-black text-amber-300">📥 Admin Catch-Up Ready</p>
                <p className="text-[11px] text-zinc-200">
                  {adminStartupCatchup.chatReports > 0 && (
                    <span className="text-red-300 font-extrabold">
                      🚨 {adminStartupCatchup.chatReports} chat report(s){" "}
                    </span>
                  )}
                  {adminStartupCatchup.unreadChats > 0 && (
                    <span>💬 {adminStartupCatchup.unreadChats} unread chat(s) </span>
                  )}
                  {adminStartupCatchup.flaggedTrials > 0 && (
                    <span className="text-amber-300 font-extrabold">
                      ⏳ {adminStartupCatchup.flaggedTrials} trial alert(s)
                    </span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const goReports = adminStartupCatchup.chatReports > 0;
                    const goTrials =
                      !goReports &&
                      adminStartupCatchup.unreadChats === 0 &&
                      adminStartupCatchup.flaggedTrials > 0;
                    setAdminStartupCatchup(null);
                    if (goReports) {
                      triggerOpenAdminUnifiedInbox("reports" as any);
                    } else if (goTrials) {
                      triggerOpenAdminTrialsModal();
                    } else {
                      triggerOpenAdminUnifiedInbox("chats");
                    }
                  }}
                  className="rounded-xl bg-amber-500 hover:bg-amber-400 px-2.5 py-1.5 text-[10.5px] font-black text-black cursor-pointer"
                >
                  Open
                </button>
                <button
                  type="button"
                  onClick={() => setAdminStartupCatchup(null)}
                  className="rounded-xl bg-white/10 hover:bg-white/20 px-2 py-1.5 text-[10.5px] font-bold text-white cursor-pointer"
                  aria-label="Dismiss catch-up"
                >
                  ✕
                </button>
              </div>
            </div>
          )}

          {/* ADMIN UNIFIED COMMAND INBOX MODAL (Chats + Trials + Bugs + Referrals) */}
          {isAdmin && (
            <AdminUnifiedInboxModal
              isOpen={showAdminInbox}
              initialTab={adminInboxTab}
              initialThreadId={adminInboxThreadId}
              appTheme={appTheme}
              onClose={() => setShowAdminInbox(false)}
            />
          )}

          {/* ADMIN LIVE TRIALS & ANTI-BYPASS WATCHDOG MODAL */}
          {isAdmin && (
            <AdminTrialsModal
              isOpen={showAdminTrials}
              appTheme={appTheme}
              onClose={() => setShowAdminTrials(false)}
            />
          )}

          {/* TRIAL USER LIVE UPGRADE CHAT MODAL */}
          {!isAdmin && isTrialActive && (
            <TrialUpgradeChatModal
              isOpen={showTrialUpgradeChat}
              trialDaysRemaining={trialDaysRemaining}
              appTheme={appTheme}
              onUpgraded={() => {
                setIsTrialActive(false);
                setTrialDaysRemaining(0);
                setShowTrialUpgradeChat(false);
              }}
              onClose={() => setShowTrialUpgradeChat(false)}
            />
          )}

          {/* INTERACTIVE SMART REGIONAL SYNC TOAST (Offers to switch Movies/TV Priority, Providers & Clock when OS/App Language is Detected) */}
          {regionalSyncPrompt &&
            webAuthenticated &&
            !showFirstStartModal &&
            !showSplashIntro &&
            !showTosModal &&
            !isPlayerRoute && (
              <div
                role="dialog"
                aria-live="polite"
                aria-label="Regional Language Sync Suggestion"
                className="rabtv-vidsrc-protected fixed bottom-16 left-3 right-3 sm:left-auto sm:right-4 sm:max-w-md z-[99994]"
              >
                <div className="rounded-3xl border-2 border-cyan-400/75 bg-[#0c0a09]/96 p-4 sm:p-5 text-left text-white shadow-[0_20px_60px_rgba(0,0,0,0.95),0_0_30px_rgba(34,211,238,0.28)] backdrop-blur-xl space-y-3">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-2xl shrink-0">
                        {regionalSyncPrompt.profile.flag}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[10px] font-black uppercase tracking-widest text-cyan-300">
                          Smart Region Match Detected
                        </p>
                        <h3 className="text-sm sm:text-base font-black text-white leading-snug">
                          Switch region &amp; settings to{" "}
                          {regionalSyncPrompt.profile.regionLabel}?
                        </h3>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        dismissRegionalSyncPrompt(regionalSyncPrompt.profile.key);
                        setRegionalSyncPrompt(null);
                      }}
                      aria-label="Dismiss region suggestion"
                      className="h-7 w-7 shrink-0 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-black text-zinc-200 cursor-pointer flex items-center justify-center"
                    >
                      ✕
                    </button>
                  </div>

                  <p className="text-xs text-zinc-200 leading-relaxed">
                    Hey! We noticed you&apos;re using{" "}
                    <strong className="text-white">
                      {regionalSyncPrompt.profile.languageName}
                    </strong>
                    . Want us to put{" "}
                    <strong className="text-cyan-200">
                      {regionalSyncPrompt.profile.languageName} movies, TV shows &amp; spoken-language titles first
                    </strong>{" "}
                    (automatically filling any gaps with{" "}
                    <strong className="text-white">
                      {regionalSyncPrompt.secondaryLangLabel}
                    </strong>{" "}
                    so your catalog is never empty), plus align streaming region (
                    {regionalSyncPrompt.profile.watchRegion}) &amp;{" "}
                    {regionalSyncPrompt.profile.clockFormat} clock?
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        const prof = regionalSyncPrompt.profile;
                        applyRegionalSuiteForProfile(prof, {
                          includeRegionalSettings: true,
                        });
                        setActiveRegionProfile(prof);
                        setRegionalSyncPrompt(null);
                        setRegionalSyncConfirmToast(
                          `${prof.flag} Switched to ${prof.regionLabel} — ${prof.languageName} shows & movies now appear first!`
                        );
                        window.setTimeout(
                          () => setRegionalSyncConfirmToast(null),
                          4200
                        );
                      }}
                      className="w-full rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 hover:brightness-110 px-3.5 py-2.5 text-xs font-black text-white shadow-lg cursor-pointer transition"
                    >
                      ✓ Yes, Switch All
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const prof = regionalSyncPrompt.profile;
                        applyRegionalSuiteForProfile(prof, {
                          includeRegionalSettings: false,
                        });
                        setActiveRegionProfile(prof);
                        setRegionalSyncPrompt(null);
                        setRegionalSyncConfirmToast(
                          `${prof.flag} Catalog updated — ${prof.languageName} titles now load first!`
                        );
                        window.setTimeout(
                          () => setRegionalSyncConfirmToast(null),
                          4200
                        );
                      }}
                      className="w-full rounded-xl border border-cyan-400/50 bg-cyan-950/70 hover:bg-cyan-900/80 px-3.5 py-2.5 text-xs font-extrabold text-cyan-100 cursor-pointer transition"
                    >
                      🎬 Catalog Only
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      dismissRegionalSyncPrompt(regionalSyncPrompt.profile.key);
                      setRegionalSyncPrompt(null);
                    }}
                    className="w-full rounded-xl border border-white/12 bg-white/5 hover:bg-white/10 py-1.5 text-[11px] font-bold text-zinc-400 hover:text-white cursor-pointer transition"
                  >
                    Keep Current Region (Don&apos;t ask again for{" "}
                    {regionalSyncPrompt.profile.languageName})
                  </button>
                </div>
              </div>
            )}

          {/* REGIONAL SYNC CONFIRMATION TOAST */}
          {regionalSyncConfirmToast && (
            <div className="rabtv-vidsrc-protected fixed top-20 left-1/2 -translate-x-1/2 z-[99995] max-w-md w-[92%] sm:w-auto rounded-2xl border border-emerald-400/70 bg-emerald-950/95 px-4 py-2.5 text-center text-xs font-black text-emerald-100 shadow-2xl">
              {regionalSyncConfirmToast}
            </div>
          )}

          {/* 1-TAP REVERT TO ENGLISH / LANGUAGE & REGION SWITCHER PILL */}
          {(activeAppLang !== "en" || activeRegionProfile !== null) &&
            !isPlayerRoute &&
            !showSplashIntro && (
              <div
                data-no-translate="true"
                className="rabtv-vidsrc-protected fixed bottom-4 left-4 z-[99986] flex flex-col items-start gap-1.5"
              >
                {showQuickLangMenu && (
                  <div className="w-56 max-h-64 overflow-y-auto rounded-2xl border border-white/25 bg-zinc-950/96 p-1.5 shadow-2xl space-y-1">
                    {activeRegionProfile && (
                      <button
                        type="button"
                        onClick={() => {
                          resetRegionalSuiteToDefault();
                          setActiveRegionProfile(null);
                          setShowQuickLangMenu(false);
                        }}
                        className="w-full text-left rounded-xl px-2.5 py-1.5 text-[11px] font-black text-amber-200 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 cursor-pointer transition"
                      >
                        🌍 Reset Catalog Region to Global
                      </button>
                    )}
                    {SUPPORTED_APP_LANGUAGES.map((l) => (
                      <button
                        key={l.code}
                        type="button"
                        onClick={() => {
                          setAppLanguagePreference(l.code);
                          setShowQuickLangMenu(false);
                        }}
                        className={`w-full text-left rounded-xl px-2.5 py-1.5 text-[11px] font-bold cursor-pointer transition ${
                          activeAppLang === l.code
                            ? "bg-emerald-600 text-white"
                            : "text-zinc-200 hover:bg-white/10"
                        }`}
                      >
                        {l.nativeLabel}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex items-center gap-1 rounded-full border border-white/25 bg-zinc-950/92 p-1 shadow-[0_10px_28px_rgba(0,0,0,0.88)] backdrop-blur-md">
                  {activeAppLang !== "en" && (
                    <button
                      type="button"
                      onClick={() => {
                        revertAppToEnglish(false);
                        setShowQuickLangMenu(false);
                      }}
                      title="Revert UI back to original English"
                      className="rounded-full bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-[11px] font-black text-white cursor-pointer transition"
                    >
                      ↺ English
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowQuickLangMenu((v) => !v)}
                    title="Choose app language or reset regional catalog"
                    className="rounded-full bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-[11px] font-bold text-zinc-100 cursor-pointer transition"
                  >
                    {activeRegionProfile ? activeRegionProfile.flag : "🌐"}{" "}
                    {activeAppLang.toUpperCase()}
                    {activeRegionProfile ? ` • ${activeRegionProfile.watchRegion}` : ""} ▾
                  </button>
                </div>
              </div>
            )}

          {/* 16+ COMMUNITY CHAT FLOATING LAUNCH BUTTON (Strictly hidden for under-16, Kids Mode & video players) */}
          {userChatAllowed &&
            webAuthenticated &&
            !showFirstStartModal &&
            !showSplashIntro &&
            !isPlayerRoute &&
            !showUserChatModal && (
              <div className="rabtv-vidsrc-protected fixed bottom-4 right-4 z-[99985] flex items-center gap-2">
                {incomingFriendReqCount > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      triggerOpenUserChat({
                        initialTab: "chats",
                        openFriendRequests: true,
                      })
                    }
                    aria-label={`${incomingFriendReqCount} pending friend request${incomingFriendReqCount === 1 ? "" : "s"}`}
                    title={`${incomingFriendReqCount} incoming Friend Request${incomingFriendReqCount === 1 ? "" : "s"}`}
                    style={{
                      backgroundImage: `url(${ROOT_FOOTER_BTN_IDLE_URL})`,
                      backgroundSize: "100% 100%",
                      filter: "var(--rabtv-wrap-filter)",
                    }}
                    className="relative flex items-center gap-1.5 rounded-full border border-amber-400/75 px-3 py-2.5 text-xs font-black text-amber-200 shadow-[0_10px_30px_rgba(0,0,0,0.88),0_0_18px_rgba(245,158,11,0.45)] hover:scale-105 active:scale-95 transition cursor-pointer"
                  >
                    <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                      👤+
                    </span>
                    <span className="relative z-10 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-amber-400 px-1.5 text-[10px] font-black text-black ring-2 ring-black animate-pulse">
                      {incomingFriendReqCount > 9 ? "9+" : incomingFriendReqCount}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => triggerOpenUserChat({ initialTab: "chats" })}
                  aria-label="Open Community Chat"
                  title="Open Community Chat (16+)"
                  style={{
                    backgroundImage: `url(${ROOT_FOOTER_BTN_IDLE_URL})`,
                    backgroundSize: "100% 100%",
                    filter: "var(--rabtv-wrap-filter)",
                  }}
                  className="relative flex items-center gap-2 rounded-full border border-white/25 px-4 py-2.5 text-xs font-black text-white shadow-[0_10px_30px_rgba(0,0,0,0.88)] hover:scale-105 active:scale-95 transition cursor-pointer"
                >
                  <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                    💬 Chat
                  </span>
                  {unreadUserChatCount > 0 && (
                    <span className="relative z-10 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 text-[10px] font-black text-white ring-2 ring-black">
                      {unreadUserChatCount > 9 ? "9+" : unreadUserChatCount}
                    </span>
                  )}
                </button>
              </div>
            )}

          {/* UNIVERSAL CAST HELPER MODAL (iPhone AirPlay / Android Quick Settings / Desktop Chrome Cast + Landscape TV Mode) */}
          {castState.helperModalOpen && (
            <div className="rabtv-vidsrc-protected fixed inset-0 z-[158500] flex items-center justify-center bg-black/85 p-4 backdrop-blur-md">
              <div className="max-w-md w-full rounded-3xl border-2 border-emerald-400/75 bg-zinc-950 p-6 text-left space-y-4 shadow-2xl">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base sm:text-lg font-black text-emerald-300">
                    {castState.helperTitle || "📺 Cast RABBiT TV to Your TV"}
                  </h2>
                  <button
                    type="button"
                    onClick={() => dismissCastHelperModal()}
                    aria-label="Close cast guide"
                    className="h-8 w-8 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-black text-white cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                <ol className="space-y-2 text-xs text-zinc-200 list-decimal list-inside leading-relaxed">
                  {castState.helperSteps.map((step, i) => (
                    <li key={i} className="rounded-xl border border-white/10 bg-black/70 px-3 py-2">
                      {step}
                    </li>
                  ))}
                </ol>

                <p className="text-[11px] text-emerald-200/90 bg-emerald-950/50 border border-emerald-400/35 rounded-xl px-3 py-2">
                  ✓ <strong>Widescreen Landscape Cast Mode is ON</strong> — browsing stays in full TV landscape layout and fullscreen video fills 100% of your TV screen!
                </p>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => dismissCastHelperModal()}
                    className="h-10 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 text-xs font-black text-white cursor-pointer"
                  >
                    ✓ Keep Casting
                  </button>
                  <button
                    type="button"
                    onClick={() => void stopCastMode()}
                    className="h-10 rounded-xl border border-red-400/50 bg-red-950/75 hover:bg-red-800 text-xs font-black text-red-100 cursor-pointer"
                  >
                    Stop Cast Mode
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* NATIVE ANDROID FILE & STORAGE PERMISSION PROMPT (Saves TMDB Catalogs, Chats & Settings to Phone) */}
          {showStoragePrompt && (
            <div className="rabtv-vidsrc-protected fixed inset-0 z-[159000] flex items-center justify-center bg-black/85 p-4 backdrop-blur-md">
              <div className="max-w-md w-full rounded-3xl border-2 border-cyan-400/70 bg-zinc-950 p-6 text-center space-y-4 shadow-2xl">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-cyan-500/20 border border-cyan-400/50 text-3xl">
                  📁
                </div>
                <h2 className="text-lg font-black text-white uppercase tracking-wide">
                  Allow File &amp; Storage Access
                </h2>
                <p className="text-xs text-zinc-200 leading-relaxed">
                  Let <strong className="text-white">RABBiT TV</strong> save movie catalogs, chat logs, watch history, and settings directly to your phone (<span className="font-mono text-cyan-300">/Documents/RABBiT-TV</span>). This makes pages load faster and cuts down server requests.
                </p>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  On Android 11+, tapping below opens <strong className="text-zinc-200">All files access</strong> — just turn the switch <strong className="text-emerald-300">ON</strong> for RABBiT TV and press Back.
                </p>
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    disabled={storagePromptBusy}
                    onClick={async () => {
                      setStoragePromptBusy(true);
                      try {
                        const granted = await requestDeviceStoragePermission();
                        if (granted) {
                          setShowStoragePrompt(false);
                          void syncTmdbCatalogToDevice({ force: true });
                        }
                      } finally {
                        setStoragePromptBusy(false);
                      }
                    }}
                    className="w-full h-11 rounded-2xl bg-gradient-to-r from-emerald-600 to-cyan-600 hover:brightness-110 text-xs font-black uppercase tracking-wider text-white shadow-lg cursor-pointer disabled:opacity-50"
                  >
                    {storagePromptBusy ? "Opening Android Settings..." : "✓ Allow File & Storage Access"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        sessionStorage.setItem("rabtv_storage_prompt_dismissed_v1", "1");
                      } catch {
                        // ignore
                      }
                      setShowStoragePrompt(false);
                    }}
                    className="w-full h-10 rounded-xl border border-white/15 bg-white/8 hover:bg-white/15 text-xs font-bold text-zinc-300 cursor-pointer"
                  >
                    Not Now (I&apos;ll turn it on in Sidebar later)
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* UNDER-18 SAFETY AUTO-REMOVAL BANNER (Triggers if user admits age < 18 in chat) */}
          {underageRemovalNotice !== null && (
            <div className="rabtv-vidsrc-protected fixed inset-0 z-[160000] flex items-center justify-center bg-black/85 p-4 backdrop-blur-md">
              <div className="max-w-md w-full rounded-3xl border-2 border-amber-400/75 bg-zinc-950 p-6 text-center space-y-4 shadow-2xl">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/20 border border-amber-400/50 text-3xl">
                  🛡️
                </div>
                <h2 className="text-lg font-black text-white uppercase tracking-wide">
                  Chat Removed for Your Safety
                </h2>
                <p className="text-xs text-zinc-200 leading-relaxed">
                  Community Chat has been removed and your profile age has been automatically updated to{" "}
                  <strong className="text-amber-300">{underageRemovalNotice}</strong>. Movies, TV shows, and age-appropriate content remain available.
                </p>
                <button
                  type="button"
                  onClick={() => setUnderageRemovalNotice(null)}
                  className="w-full h-11 rounded-2xl bg-amber-500 hover:bg-amber-400 text-xs font-black text-black cursor-pointer"
                >
                  Understood
                </button>
              </div>
            </div>
          )}

          {/* SEPARATE 16+ USER-TO-USER COMMUNITY CHAT & MOVIE CLUB NETWORK MODAL */}
          {userChatAllowed && (
            <UserChatModal
              isOpen={showUserChatModal}
              initialPayload={userChatLaunchPayload}
              appTheme={appTheme}
              onClose={() => {
                setShowUserChatModal(false);
                setUserChatLaunchPayload(null);
              }}
            />
          )}

          {/* USER NOTIFICATION LISTENER TOAST */}
          <UserNotifier appTheme={appTheme} />

          {/* GLOBAL FULLSCREEN-SAFE LIVE SPORTS TRACKER & WIN PROBABILITY ALERTS */}
          <GlobalSportsTrackerOverlay
            appTheme={appTheme}
            isPlayerRoute={isPlayerRoute}
            hideLauncher={!webAuthenticated || showFirstStartModal || showSplashIntro}
          />

          {/* GLOBAL ENDLESS MOVIE PLAYBACK, SIMILARITY MATCHER & STRICT UNMUTED AUTOPLAY */}
          <EndlessMovieOverlay
            appTheme={appTheme}
            disabled={!webAuthenticated || showFirstStartModal || showSplashIntro}
          />

          {/* GLOBAL TV REMOTE, XBOX, PLAYSTATION, iOS MEDIA & SMART REFERRING BACK OVERLAY */}
          <GlobalRemoteControlOverlay
            appTheme={appTheme}
            isPlayerRoute={isPlayerRoute}
            disabled={!webAuthenticated || showFirstStartModal || showSplashIntro}
          />

          {/* BUG REPORT MODAL */}
          <BugReportModal
            isOpen={showBugModal}
            onClose={() => setShowBugModal(false)}
            userName={savedProfileName || "Friend"}
            userUnlockCode={getAgeLockPinSuffix()}
          />

          {/* PUBLIC COMMUNITY BUG FEED MODAL */}
          <PublicBugFeedModal
            isOpen={showBugFeedModal}
            onClose={() => setShowBugFeedModal(false)}
          />

          {/* FIRST-START ACTIVATION MODAL CALL (Native APK only — Web uses WebAuthGate) */}
          {platformCaps.useLegacyApkActivation && (
          <ActivationModal
            isOpen={showFirstStartModal}
            splashActive={showSplashIntro && !showFirstStartModal}
            onAuthorized={() => {
              bgAudio.pause();
              setShowFirstStartModal(false);
              setShowSplashIntro(true);
              if (!hasAcceptedTos()) {
                setTosAccepted(false);
                setTosRequireAccept(true);
                setShowTosModal(true);
              } else {
                setTosAccepted(true);
              }
            }}
            appTheme={appTheme}
            cardSize={cardSize}
            streamQuality={streamQuality}
            helpfulMouse={helpfulMouse}
            allThemesList={allThemesList}
            headerIconUrl={HEADER_ICON_URL}
            onThemeChange={handleThemeChange}
            onSizeChange={handleSizeChange}
            onMouseToggle={handleMouseToggle}
            handleOpenExternal={handleOpenExternal}
            getCardBackground={getCardBackground}
            getPrimaryAccentColor={getPrimaryAccentColor}
            getPrimaryBgColor={getPrimaryBgColor}
          />
          )}

          {/* TERMS OF SERVICE & LEGAL DISCLAIMER MODAL */}
          <TermsOfServiceModal
            isOpen={showTosModal && !showFirstStartModal && !showSplashIntro}
            requireAcceptance={tosRequireAccept}
            appTheme={appTheme}
            onAccept={() => {
              setTosAccepted(true);
              setTosRequireAccept(false);
              setShowTosModal(false);
            }}
            onClose={() => {
              if (!tosRequireAccept) {
                setShowTosModal(false);
              }
            }}
            onOpenExternal={handleOpenExternal}
          />

          {/* FULL INTERACTIVE APP WALKTHROUGH (Starts after Splash, Activation & ToS) */}
          <InteractiveWalkthrough
            autoStartOnFirstLaunch={
              !showSplashIntro && !showFirstStartModal && !showTosModal && tosAccepted
            }
            onNavigate={(path) => navigate({ to: path as any })}
            onToggleSidebar={(open) => setShowProfileMenu(open)}
          />
        </AuthProvider>
        </WebAuthGate>
        <Scripts />
      </body>
    </html>
  );
}