// src/routes/__root.tsx
import React, { useState, useEffect, useRef, useCallback } from "react";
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
import { ProfileSwitcherModal } from "@/components/ProfileSwitcherModal";
import {
  getActiveMascotBadge,
  setActiveMascotBadge,
  getAllCustomMascotBadges,
  EMOJI_MASCOT_BADGES,
  syncRemoteMascotBadges,
  MASCOT_UPDATED_EVENT,
  type MascotBadgeOption,
} from "@/lib/mascots";
import { MascotAvatar } from "@/components/MascotAvatar";
import { isAppUserIdle } from "@/lib/gist-client";
import {
  scheduleWatchedHistoryCloudSync,
  syncWatchedCountsToCloudProfile,
  syncChosenMascotToCloudProfile,
  recordActiveSessionLoginHeartbeat,
} from "@/lib/member-profiles";
import {
  ensurePrimaryProfileInitialized,
  snapshotActiveProfile,
  OPEN_PROFILE_SWITCHER_EVENT,
  PROFILES_UPDATED_EVENT,
} from "@/lib/profiles";
import {
  Outlet,
  createRootRoute,
  HeadContent,
  Scripts,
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
  APP_LANGUAGE_UPDATED_EVENT,
  REGION_SYNC_PROMPT_EVENT,
  REGION_PROFILE_UPDATED_EVENT,
  getPendingRegionalSyncPrompt,
  getActiveRegionProfile,
  type PendingRegionalSyncPrompt,
  type LocaleRegionProfile,
} from "@/lib/auto-translate";
import {
  getDeviceStoragePermissionStatus,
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
  type CardSize,
  type StreamQuality,
  type AppTheme,
  type HistoryScale,
  type CursorStyle,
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
} from "@/lib/settings";
import {
  TRIAL_DURATION_MS,
  STARTUP_ROUTED_KEY,
  HEADER_ICON_URL,
  BUTTON_WRAPPER_URL,
  SEARCH_BUTTON_URL,
  BACK_TO_HOME_BTN_URL,
  TV_DETAILS_BTN_URL,
  REAL_SURPRISE_ME_BTN_URL,
  ALL_THEMES_LIST,
  themeStatusBarMap,
  getRootThemeTokens,
  verifyCurrentAccess,
} from "@/components/root/root-theme";
import {
  AppErrorBoundary,
  RootStatusBanners,
  RootHeader,
  RootFooter,
} from "@/components/root/RootChrome";
import {
  RootFloatingOverlays,
  type AdminStartupCatchup,
} from "@/components/root/RootFloatingOverlays";

export type { GlobalFeedOption };
export {
  BUTTON_WRAPPER_URL,
  SEARCH_BUTTON_URL,
  BACK_TO_HOME_BTN_URL,
  TV_DETAILS_BTN_URL,
  REAL_SURPRISE_ME_BTN_URL,
};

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
  // One-time Forced Mascot Picker ("New Feature" prompt for accounts still on generic default bunny)
  const [showForcedMascotModal, setShowForcedMascotModal] = useState<boolean>(false);
  const [forcedMascotChoice, setForcedMascotChoice] = useState<string>("");
  const [forcedMascotTab, setForcedMascotTab] = useState<"custom" | "emoji">("custom");
  const [forcedCustomMascots, setForcedCustomMascots] = useState<MascotBadgeOption[]>(() =>
    getAllCustomMascotBadges()
  );
  const [savingForcedMascot, setSavingForcedMascot] = useState<boolean>(false);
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
  const [activeRegionProfile, setActiveRegionProfile] =
    useState<LocaleRegionProfile | null>(() => getActiveRegionProfile());
  const [regionalSyncPrompt, setRegionalSyncPrompt] =
    useState<PendingRegionalSyncPrompt | null>(null);
  const [regionalSyncConfirmToast, setRegionalSyncConfirmToast] = useState<
    string | null
  >(null);
  const [showStoragePrompt, setShowStoragePrompt] = useState(false);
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

    // Respect 5-minute Gist cache on boot & tab resume to conserve GitHub API quota
    let lastResumeSyncAt = Date.now();
    syncRemote(false);
    const onStoreUpdate = () => {
      setMotdDismissed(false);
      applyRemote(getCachedBrandingConfig());
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible" && Date.now() - lastResumeSyncAt > 5 * 60_000) {
        lastResumeSyncAt = Date.now();
        syncRemote(false);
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
        } else if (prefTab === "My List") {
          navigate({ to: "/my-page" as any });
        } else if (prefTab === "Movies" || prefTab === "TV Shows") {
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
        if (document.hidden || isAppUserIdle()) return;
        const res = await fetchUserChatNetwork({ force: false, maxAgeMs: 90_000 });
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
    const interval = window.setInterval(() => void checkUnreadDms(), 120_000);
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
        if (document.hidden || isAppUserIdle()) return;
        const all = await fetchActivationThreads({ force: false, maxAgeMs: 60_000 });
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
    const interval = window.setInterval(() => void checkReplies(), 90_000);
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
          fetchActivationThreads({ force: false, maxAgeMs: 60_000 }).catch(() => []),
          fetchTrialMonitorReport(false).catch(() => null),
          fetchChatReportsForAdmin(false).catch(() => []),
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
          fetchActivationThreads({ force: false, maxAgeMs: 60_000 }).catch(() => []),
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
      () => { if (!document.hidden && !isAppUserIdle()) void pollAdminBackgroundAlerts(); },
      90_000
    );

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.clearInterval(adminPollInterval);
    };
  }, [isAdmin, showFirstStartModal]);

  // Auto-Sync Completed Watched History (Movies & TV) to Gist cleanly without API spam
  useEffect(() => {
    if (typeof window === "undefined" || !webAuthenticated || showFirstStartModal) return;
    const onWatchUpdated = () => {
      scheduleWatchedHistoryCloudSync();
    };
    window.addEventListener("rabtv_watch_history_updated", onWatchUpdated);
    // Count auto-logins immediately on app/web launch (6s delay) + every 30m ONLY while actively used!
    const loginStampTimer = window.setTimeout(() => {
      if (!document.hidden) {
        void recordActiveSessionLoginHeartbeat({ forceBoot: true });
      }
    }, 6_000);
    const activeSessionInterval = window.setInterval(() => {
      if (!document.hidden && !isAppUserIdle()) {
        void recordActiveSessionLoginHeartbeat({ forceBoot: false });
      }
    }, 30 * 60_000);

    // Gentle 12s post-boot catch-up sync so already-watched titles update cloud counts automatically
    const catchupTimer = window.setTimeout(() => {
      if (!document.hidden) {
        void syncWatchedCountsToCloudProfile(false);
      }
    }, 12_000);
    return () => {
      window.removeEventListener("rabtv_watch_history_updated", onWatchUpdated);
      window.clearTimeout(loginStampTimer);
      window.clearInterval(activeSessionInterval);
      window.clearTimeout(catchupTimer);
    };
  }, [webAuthenticated, showFirstStartModal]);

  // Forced One-Time "New Feature: Choose Your Profile Mascot!" check for existing accounts still on default bunny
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
    const MASCOT_CHOSEN_FLAG = "rabtv_mascot_featured_chosen_v1";
    const alreadyChosen = localStorage.getItem(MASCOT_CHOSEN_FLAG) === "true";
    const current = (getActiveMascotBadge() || "").trim();
    const isGenericDefaultBunny =
      !current || current === "🐰" || current === "emoji:bunny" || current === "default";

    if (!alreadyChosen && isGenericDefaultBunny) {
      setForcedMascotChoice("");
      const localCustom = getAllCustomMascotBadges();
      setForcedCustomMascots(localCustom);
      setForcedMascotTab(localCustom.length > 0 ? "custom" : "emoji");
      setShowForcedMascotModal(true);
      void syncRemoteMascotBadges().then((badges) => {
        if (badges.length > 0) {
          setForcedCustomMascots(badges);
          setForcedMascotTab("custom");
        }
      });
    }
  }, [webAuthenticated, showFirstStartModal, showSplashIntro, showTosModal]);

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

  const activeCursorUri = platformCaps.showTvInputHelpers && helpfulMouse ? getCursorSvgDataUri(cursorStyle) : "";

  return (
    <html lang="en" data-theme={appTheme}>
      <head>
        <HeadContent />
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
          {/* Account Ban / Offline / Maintenance & MOTD Banners */}
          <RootStatusBanners
            isAdmin={isAdmin}
            activeEnforcement={activeEnforcement}
            isOffline={isOffline}
            remoteBranding={remoteBranding}
            motdDismissed={motdDismissed}
            onDismissMotd={() => setMotdDismissed(true)}
          />

          {/* Viewport-Proportional Theme-Matched Glass Header */}
          <RootHeader
            isPlayerRoute={isPlayerRoute}
            showFirstStartModal={showFirstStartModal}
            savedProfileName={savedProfileName}
            profileMascot={profileMascot}
            isAdmin={isAdmin}
            isTrialActive={isTrialActive}
            trialDaysRemaining={trialDaysRemaining}
            showCornerClock={showCornerClock}
            cornerClockText={cornerClockText}
            kidsLocked={kidsLocked}
            tokens={tokens}
            castState={castState}
            onToggleProfileMenu={() => setShowProfileMenu((prev) => !prev)}
            onSubmitQuery={handleHeaderSearchQuery}
            onCastClick={handleHeaderCastClick}
          />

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
            allThemesList={ALL_THEMES_LIST}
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

            {/* Theme-Matched Global Attribution Footer */}
            <RootFooter
              showFirstStartModal={showFirstStartModal}
              userChatAllowed={userChatAllowed}
              tokens={tokens}
              onOpenExternal={handleOpenExternal}
              onOpenTos={() => {
                setTosRequireAccept(false);
                setShowTosModal(true);
              }}
            />
          </div>

          {/* Floating Pills, Regional Sync Toasts, Cast Guide, Storage & Safety Prompts */}
          <RootFloatingOverlays
            webAuthenticated={webAuthenticated}
            showFirstStartModal={showFirstStartModal}
            showSplashIntro={showSplashIntro}
            showTosModal={showTosModal}
            isPlayerRoute={isPlayerRoute}
            isAdmin={isAdmin}
            isTrialActive={isTrialActive}
            showTrialUpgradeChat={showTrialUpgradeChat}
            showAdminInbox={showAdminInbox}
            showAdminTrials={showAdminTrials}
            trialReplyAlert={trialReplyAlert}
            adminStartupCatchup={adminStartupCatchup}
            regionalSyncPrompt={regionalSyncPrompt}
            regionalSyncConfirmToast={regionalSyncConfirmToast}
            activeAppLang={activeAppLang}
            activeRegionProfile={activeRegionProfile}
            userChatAllowed={userChatAllowed}
            showUserChatModal={showUserChatModal}
            incomingFriendReqCount={incomingFriendReqCount}
            unreadUserChatCount={unreadUserChatCount}
            castState={castState}
            showStoragePrompt={showStoragePrompt}
            underageRemovalNotice={underageRemovalNotice}
            onClearTrialReplyAlert={() => setTrialReplyAlert(null)}
            onOpenTrialUpgradeChat={() => setShowTrialUpgradeChat(true)}
            onDismissAdminCatchup={() => setAdminStartupCatchup(null)}
            onDismissRegionalPrompt={() => setRegionalSyncPrompt(null)}
            onRegionProfileChanged={setActiveRegionProfile}
            onShowRegionalToast={setRegionalSyncConfirmToast}
            onCloseStoragePrompt={() => setShowStoragePrompt(false)}
            onDismissUnderageNotice={() => setUnderageRemovalNotice(null)}
          />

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
            allThemesList={ALL_THEMES_LIST}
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

          {/* ONE-TIME FORCED "NEW FEATURE" PROFILE MASCOT PICKER (Unselected by default; Continue locked until picked) */}
          {showForcedMascotModal && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Choose Your Profile Mascot"
              className="rabtv-vidsrc-protected fixed inset-0 z-[100080] flex items-center justify-center bg-black/90 backdrop-blur-xl p-3 sm:p-5"
            >
              <div className="w-full max-w-lg rounded-3xl border-2 border-amber-400/60 bg-zinc-950/96 p-5 sm:p-6 text-white shadow-[0_25px_80px_rgba(0,0,0,0.95),0_0_45px_rgba(245,158,11,0.28)] space-y-4 max-h-[90dvh] flex flex-col">
                <div className="text-center space-y-1.5">
                  <span className="inline-block rounded-full bg-amber-500/20 border border-amber-400/50 px-3 py-0.5 text-[10px] font-black uppercase tracking-widest text-amber-300">
                    ✨ New Feature Added
                  </span>
                  <h2 className="text-lg sm:text-xl font-black tracking-tight text-white">
                    Choose Your Profile Mascot!
                  </h2>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    We just rolled out personalized profile mascots across RABBiT TV! Pick your favorite character below so your profile stands out in Watch Buddy chat, reviews, and the community.
                  </p>
                </div>

                <div className="flex items-center justify-center gap-2">
                  {forcedCustomMascots.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setForcedMascotTab("custom")}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                        forcedMascotTab === "custom"
                          ? "bg-amber-500 text-slate-950 border-amber-300 shadow"
                          : "bg-black/70 text-zinc-300 border-white/15 hover:text-white"
                      }`}
                    >
                      🎨 Featured Mascots ({forcedCustomMascots.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setForcedMascotTab("emoji")}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                      forcedMascotTab === "emoji"
                        ? "bg-amber-500 text-slate-950 border-amber-300 shadow"
                        : "bg-black/70 text-zinc-300 border-white/15 hover:text-white"
                    }`}
                  >
                    ✨ Classic Icons
                  </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto rounded-2xl border border-white/10 bg-black/70 p-3 scrollbar-none">
                  {forcedMascotTab === "custom" && forcedCustomMascots.length > 0 ? (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                      {forcedCustomMascots.map((badge) => {
                        const isPicked = forcedMascotChoice === badge.id;
                        return (
                          <button
                            key={badge.id}
                            type="button"
                            onClick={() => setForcedMascotChoice(badge.id)}
                            className={`flex flex-col items-center gap-1.5 rounded-2xl border p-2 transition cursor-pointer ${
                              isPicked
                                ? "border-amber-400 bg-amber-500/20 ring-2 ring-amber-400 scale-[1.03]"
                                : "border-white/10 bg-zinc-900/75 hover:border-white/35"
                            }`}
                          >
                            <MascotAvatar
                              mascot={badge.id}
                              size="lg"
                              rounded="xl"
                              alt={badge.label}
                            />
                            <span className="text-[10px] font-bold text-zinc-200 truncate w-full text-center">
                              {badge.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                      {EMOJI_MASCOT_BADGES.map((m) => {
                        const isPicked = forcedMascotChoice === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setForcedMascotChoice(m.id)}
                            className={`flex flex-col items-center justify-center gap-1 rounded-2xl border py-2.5 px-1 transition cursor-pointer ${
                              isPicked
                                ? "border-amber-400 bg-amber-500/20 ring-2 ring-amber-400 scale-[1.04]"
                                : "border-white/10 bg-zinc-900/75 hover:border-white/35"
                            }`}
                          >
                            <span className="text-2xl">{m.emojiFallback}</span>
                            <span className="text-[9.5px] font-bold text-zinc-300 truncate w-full text-center">
                              {m.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!forcedMascotChoice || savingForcedMascot}
                  onClick={async () => {
                    if (!forcedMascotChoice || savingForcedMascot) return;
                    setSavingForcedMascot(true);
                    try {
                      const saved = setActiveMascotBadge(forcedMascotChoice);
                      localStorage.setItem("rabtv_mascot_featured_chosen_v1", "true");
                      setProfileMascotState(saved);
                      snapshotActiveProfile();
                      void syncChosenMascotToCloudProfile(saved);
                      window.dispatchEvent(new Event(MASCOT_UPDATED_EVENT));
                      window.dispatchEvent(new Event("rabtv_settings_updated"));
                      setShowForcedMascotModal(false);
                    } finally {
                      setSavingForcedMascot(false);
                    }
                  }}
                  className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-red-600 disabled:opacity-35 disabled:cursor-not-allowed text-sm font-black text-white shadow-xl transition hover:brightness-110 cursor-pointer"
                >
                  {savingForcedMascot
                    ? "Saving Your Mascot..."
                    : forcedMascotChoice
                      ? "✓ Save My Mascot & Continue"
                      : "Tap a Mascot Above to Continue"}
                </button>
              </div>
            </div>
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