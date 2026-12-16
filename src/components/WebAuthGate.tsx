// src/components/WebAuthGate.tsx
/**
 * ============================================================================
 * 100% GITHUB-BACKED WEB LOGIN, TRIALS, 1-DEVICE LOCK & WEB BROWSER TOOLKIT
 * ============================================================================
 * - 100% BYPASSED inside Native Android APK (`!isWebAuthEnforced()` renders
 *   children immediately with zero UI or behavioral change to the Android app).
 * - On Web Browsers (PC, Mac, iPhone, iPad, Xbox Edge, PlayStation, Firestick):
 *     1. Three Seamless Onboarding Paths:
 *          • Sign In (existing Lifetime or active Trial account)
 *          • Free 7-Day Trial (brand-new users create account & start trial)
 *          • Setup with Key / Trial Code (existing Lifetime Key OR Trial Code!)
 *     2. Strict Bold 1-Device-Per-Account Warning + Live Clickable Latest APK
 *        Download Button resolved dynamically from GitHub Releases!
 *     3. Zero-Bloat Browser Superpowers (Web Quick-Dock):
 *          • Pin / Bookmark to Desktop (Native PWA Install + 1-Click Windows
 *            .url / Mac .webloc Desktop Shortcut + iOS Home Screen guide)
 *          • Keep Screen Awake (Screen Wake Lock API for browser watching)
 *          • Picture-in-Picture (PiP) Popout for active video streams
 *          • 1-Tap Fullscreen Cinema Mode & Instant 6-Theme Neon Customizer
 *          • Live Trial Status, Copyable Trial Code & In-Place Lifetime Upgrade
 *          • Browser Keyboard & Gamepad Shortcuts Cheat Sheet + 1-Tap Share
 */

import React, { useEffect, useRef, useState, useCallback, useMemo } from "react";
import {
  isWebAuthEnforced,
  getCurrentWebSession,
  verifyWebSessionLive,
  loginWebAccount,
  loginWebAdmin,
  registerWebAccount,
  startWebTrialAndRegister,
  upgradeWebTrialWithKey,
  logoutWebSession,
  adminListWebUsers,
  adminUnbindWebDevice,
  WEB_AUTH_UPDATED_EVENT,
  type WebSessionState,
  type AdminWebUserSummary,
} from "@/lib/web-auth-client";
import { detectWebPlatformLabel } from "@/lib/web-device-crypto";
import {
  getLatestApkDownloadInfo,
  type LatestApkDownloadInfo,
} from "@/lib/updater";
import {
  type AppTheme,
  type CardSize,
  type StreamQuality,
  getSavedTheme,
  saveTheme,
  getSavedCardSize,
  saveCardSize,
  getSavedStreamQuality,
  saveStreamQuality,
  getHelpfulMouse,
  setHelpfulMouse,
  getRamMode,
  setRamMode,
  getLargeButtons,
  setLargeButtons,
  getAutoPlayNext,
  setAutoPlayNext,
  saveAgeLockPinSecure,
  isValidAgeLockPin,
  applyAllSettingsToDocument,
  getOrCreateDeviceId,
  getSavedUserAge,
} from "@/lib/settings";
import {
  triggerOpenTrialUpgradeChat,
  sendUserActivationChatMessage,
} from "@/lib/activation-chat";
import { resolveRepoAsset } from "@/lib/assets";
import { isAppUserIdle } from "@/lib/gist-client";
import { bgAudio } from "@/lib/background-audio";
import { getDefaultHeartbeatStationUrl } from "@/components/sidebar";
import { RegistrationProfileSetup } from "@/components/RegistrationProfileSetup";
import {
  EMPTY_ONBOARDING_TASTE_DRAFT,
  validateOnboardingRegistration,
  applyOnboardingProfileAndTaste,
  type OnboardingTasteDraft,
} from "@/lib/onboarding-taste";

const RABBIT_LOGO_URL = resolveRepoAsset(
  "homelogo.png",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/homelogo.png"
);
const FALLBACK_RELEASES_URL =
  "https://github.com/rogerskyle0506-ui/RABBiT-TV-2.0/releases";

const THEME_SWATCHES: { id: AppTheme; label: string; dot: string; glow: string }[] = [
  { id: "violet", label: "Violet", dot: "bg-violet-500", glow: "rgba(139,92,246,0.28)" },
  { id: "red", label: "Crimson", dot: "bg-red-500", glow: "rgba(220,38,38,0.30)" },
  { id: "midnight", label: "Midnight", dot: "bg-sky-400", glow: "rgba(56,189,248,0.28)" },
  { id: "emerald", label: "Emerald", dot: "bg-emerald-400", glow: "rgba(16,185,129,0.28)" },
  { id: "amber", label: "Amber", dot: "bg-amber-400", glow: "rgba(245,158,11,0.28)" },
  { id: "cyan", label: "Cyan", dot: "bg-cyan-400", glow: "rgba(6,182,212,0.28)" },
];

const SUPPORT_PHONE_RAW = "17058093865";
const SUPPORT_PHONE_DISPLAY = "(705) 809-3865";

const WEB_THEME_PRIMARY_BG: Record<AppTheme, string> = {
  violet: "bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 text-white shadow-lg shadow-violet-600/30",
  red: "bg-gradient-to-r from-red-600 via-rose-600 to-orange-600 text-white shadow-lg shadow-red-600/30",
  midnight: "bg-gradient-to-r from-blue-600 via-cyan-600 to-sky-600 text-white shadow-lg shadow-blue-600/30",
  emerald: "bg-gradient-to-r from-emerald-600 via-teal-600 to-green-600 text-white shadow-lg shadow-emerald-600/30",
  amber: "bg-gradient-to-r from-amber-500 via-amber-600 to-yellow-600 text-white shadow-lg shadow-amber-600/30",
  cyan: "bg-gradient-to-r from-cyan-600 via-teal-600 to-blue-600 text-white shadow-lg shadow-cyan-600/30",
};

interface WebRadioPreset {
  id: string;
  label: string;
  vibe: string;
  url: string;
}

type GateMode = "login" | "trial" | "register";

function evaluatePasswordStrength(pw: string): {
  score: number;
  label: string;
  color: string;
  meetsMinimum: boolean;
} {
  let score = 0;
  if (pw.length >= 10) score += 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^a-zA-Z0-9]/.test(pw)) score += 1;
  const meetsMinimum = pw.length >= 10 && score >= 3;
  if (score <= 1)
    return {
      score,
      label: "Weak (min 10 chars, mixed case + number)",
      color: "bg-red-500",
      meetsMinimum,
    };
  if (score === 2)
    return {
      score,
      label: "Fair — add a number or symbol",
      color: "bg-amber-500",
      meetsMinimum,
    };
  if (score === 3)
    return {
      score,
      label: "Strong Enterprise Password",
      color: "bg-cyan-400",
      meetsMinimum,
    };
  return {
    score,
    label: "Maximum Strength Password",
    color: "bg-emerald-400",
    meetsMinimum,
  };
}

function getPlatformBookmarkHint(): {
  shortcutLabel: string;
  steps: string;
  isMac: boolean;
  isIos: boolean;
  isDesktop: boolean;
} {
  if (typeof navigator === "undefined") {
    return {
      shortcutLabel: "Ctrl + D",
      steps: "Press Ctrl + D to bookmark RABBiT TV, or download the 1-click Desktop Shortcut file.",
      isMac: false,
      isIos: false,
      isDesktop: true,
    };
  }
  const ua = navigator.userAgent || "";
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isMac = /Macintosh|Mac OS X/i.test(ua) && !isIos;
  const isXbox = /Xbox/i.test(ua);
  const isSilk = /Silk\/|AFT[A-Z]/i.test(ua);
  const isAndroid = /Android/i.test(ua);

  if (isIos) {
    return {
      shortcutLabel: "Share ⬆ → Add to Home Screen",
      steps: "Tap the Share icon at the bottom of Safari, scroll down, and tap \"Add to Home Screen\" for instant full-screen app launch!",
      isMac: false,
      isIos: true,
      isDesktop: false,
    };
  }
  if (isXbox) {
    return {
      shortcutLabel: "Menu ☰ → Add to Favorites",
      steps: "In Xbox Edge, press the Menu button on your controller and pick \"Add to Favorites\" or Pin to Xbox Home.",
      isMac: false,
      isIos: false,
      isDesktop: false,
    };
  }
  if (isSilk) {
    return {
      shortcutLabel: "Menu ☰ → Bookmark Page",
      steps: "Press the Menu button on your Fire TV remote and choose \"Bookmark Page\" to pin RABBiT TV.",
      isMac: false,
      isIos: false,
      isDesktop: false,
    };
  }
  if (isAndroid) {
    return {
      shortcutLabel: "Menu ⋮ → Add to Home screen",
      steps: "Tap the ⋮ browser menu and choose \"Install App\" or \"Add to Home screen\" — or download the official Android APK below!",
      isMac: false,
      isIos: false,
      isDesktop: false,
    };
  }
  if (isMac) {
    return {
      shortcutLabel: "⌘ + D",
      steps: "Press ⌘ + D to bookmark, or click \"Save Desktop Shortcut\" below to drop a 1-click RABBiT TV icon onto your Mac desktop!",
      isMac: true,
      isIos: false,
      isDesktop: true,
    };
  }
  return {
    shortcutLabel: "Ctrl + D",
    steps: "Press Ctrl + D to bookmark, or click \"Save Desktop Shortcut\" below to put a 1-click RABBiT TV icon right on your Windows/Linux desktop!",
    isMac: false,
    isIos: false,
    isDesktop: true,
  };
}

/**
 * Generates and downloads a tiny 1-click desktop shortcut launcher:
 *  - Windows/Linux: `RABBiT TV.url` (Internet Shortcut — double-click launches straight into RABBiT TV!)
 *  - macOS:         `RABBiT TV.webloc` (Native macOS Finder web shortcut!)
 */
function downloadDesktopShortcutFile(isMac: boolean): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const targetUrl = `${window.location.origin}${window.location.pathname}`;
  const fileName = isMac ? "RABBiT TV.webloc" : "RABBiT TV.url";
  const content = isMac
    ? `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n\t<key>URL</key>\n\t<string>${targetUrl}</string>\n</dict>\n</plist>\n`
    : `[InternetShortcut]\nURL=${targetUrl}\nIconIndex=0\n`;

  const blob = new Blob([content], { type: "application/octet-stream" });
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = blobUrl;
  a.download = fileName;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
}

function formatTrialDaysBadge(expiresAt?: number): string {
  if (!expiresAt) return "Trial";
  const rem = Math.max(0, expiresAt - Date.now());
  const days = Math.ceil(rem / (24 * 60 * 60 * 1000));
  if (days <= 1) {
    const hrs = Math.max(1, Math.ceil(rem / (60 * 60 * 1000)));
    return `${hrs}h left`;
  }
  return `${days}d left`;
}

export function WebAuthGate({
  children,
  onAuthChange,
}: {
  children: React.ReactNode;
  onAuthChange?: (authenticated: boolean) => void;
}) {
  // STRICT BYPASS: Inside compiled Android APK, render app immediately untouched!
  const enforced = isWebAuthEnforced();

  const [checking, setChecking] = useState<boolean>(() => enforced);
  const [verified, setVerified] = useState<boolean>(() => !enforced);
  const [session, setSession] = useState<WebSessionState | null>(() =>
    enforced ? getCurrentWebSession() : null
  );

  const [mode, setMode] = useState<GateMode>("login");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [suggestSignInUser, setSuggestSignInUser] = useState<string | null>(null);
  const [suggestedUsernames, setSuggestedUsernames] = useState<string[]>([]);
  const [pwPreview, setPwPreview] = useState("");
  const [expiredTrialUsername, setExpiredTrialUsername] = useState<string>("");
  const pendingLoginUsernameRef = useRef<string | null>(null);

  // Live theme customization right on the web gate & dock
  const [activeTheme, setActiveTheme] = useState<AppTheme>(() => getSavedTheme());

  // Full Registration & Setup Parity with ActivationModal (Mascot, Age-Gated Movie Club/Messenger Name,
  // Optional Movies/TV/Sports Taste Seeder, 4-6 Digit Age-Lock PIN, Grid/Quality/Radio/Hardware Prefs)
  const [ageInputValue, setAgeInputValue] = useState<string>("");
  const [selectedMascot, setSelectedMascot] = useState<string>("");
  const [clubHandleInput, setClubHandleInput] = useState<string>("");
  const [onboardingTaste, setOnboardingTaste] = useState<OnboardingTasteDraft>(
    EMPTY_ONBOARDING_TASTE_DRAFT
  );
  const [mascotErrorMsg, setMascotErrorMsg] = useState<string | null>(null);
  const [verifyChatOpen, setVerifyChatOpen] = useState<boolean>(false);
  const [verifyChatInput, setVerifyChatInput] = useState<string>("");
  const [verifyChatSending, setVerifyChatSending] = useState<boolean>(false);
  const [verifyChatStatus, setVerifyChatStatus] = useState<string | null>(null);
  const [handleErrorMsg, setHandleErrorMsg] = useState<string | null>(null);
  const [ageLockInput, setAgeLockInput] = useState<string>("");
  const [showPinDigits, setShowPinDigits] = useState<boolean>(false);
  const [ageLockErrorMsg, setAgeLockErrorMsg] = useState<string | null>(null);
  const [setupExpanded, setSetupExpanded] = useState<boolean>(false);
  const [selectedCardSize, setSelectedCardSize] = useState<CardSize>(() =>
    getSavedCardSize()
  );
  const [selectedQuality, setSelectedQuality] = useState<StreamQuality>(() =>
    getSavedStreamQuality()
  );
  const [ramModeLocal, setRamModeLocal] = useState<"low" | "high">(() =>
    getRamMode() === "low" ? "low" : "high"
  );
  const [helpfulMouseLocal, setHelpfulMouseLocal] = useState<boolean>(() =>
    getHelpfulMouse()
  );
  const [largeButtonsLocal, setLargeButtonsLocal] = useState<boolean>(() =>
    getLargeButtons()
  );
  const [autoPlayLocal, setAutoPlayLocal] = useState<boolean>(() =>
    getAutoPlayNext()
  );
  const radioPresets = useMemo<WebRadioPreset[]>(() => {
    const defaultHeartbeat =
      getDefaultHeartbeatStationUrl() ||
      "https://stream.zeno.fm/0r0xa792kwzuv";
    return [
      { id: "heartbeat", label: "💓 Heartbeat 2000s", vibe: "Default Lobby", url: defaultHeartbeat },
      { id: "hiphop", label: "🎤 Hip-Hop & R&B", vibe: "Urban Beats", url: "https://streams.ilovemusic.de/iloveradio3.mp3" },
      { id: "edm", label: "⚡ House & EDM", vibe: "Club Energy", url: "https://streams.ilovemusic.de/iloveradio2.mp3" },
      { id: "rock", label: "🎸 Classic Rock", vibe: "Anthems", url: "https://ice1.somafm.com/metal-128-mp3" },
      { id: "lofi", label: "🌙 Chill Lo-Fi", vibe: "Late Night", url: "https://ice1.somafm.com/groovesalad-128-mp3" },
      { id: "off", label: "🔇 Radio Off", vibe: "Silent Lobby", url: "" },
    ];
  }, []);
  const [selectedRadioId, setSelectedRadioId] = useState<string>(() => {
    if (typeof window === "undefined") return "heartbeat";
    return localStorage.getItem("rabtv_bg_music_state") === "paused"
      ? "off"
      : "heartbeat";
  });
  const [isPreviewingRadio, setIsPreviewingRadio] = useState<boolean>(false);
  const [supportCopyFeedback, setSupportCopyFeedback] = useState<string | null>(null);

  // Live Latest Android APK release metadata (resolved dynamically from GitHub Releases)
  const [apkInfo, setApkInfo] = useState<LatestApkDownloadInfo>({
    version: "Latest",
    downloadUrl: FALLBACK_RELEASES_URL,
    releasePageUrl: FALLBACK_RELEASES_URL,
    assetName: "RABBiT-TV-Latest.apk",
    channel: "nightly",
    fileSizeLabel: "",
  });

  // Web Browser Superpowers State (Zero Bloat — Native Browser APIs)
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<any>(null);
  const [showBookmarkHelp, setShowBookmarkHelp] = useState(false);
  const [dockOpen, setDockOpen] = useState(false);
  const [dockSection, setDockSection] = useState<"tools" | "shortcuts" | "upgrade">("tools");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [dockToast, setDockToast] = useState<string | null>(null);
  const [upgradeKeyBusy, setUpgradeKeyBusy] = useState(false);
  const [newlyCreatedTrialCode, setNewlyCreatedTrialCode] = useState<string | null>(null);

  // Secret Admin Login & Web Device Manager drawer state
  const [showAdminDrawer, setShowAdminDrawer] = useState(false);
  const [adminDrawerTab, setAdminDrawerTab] = useState<"signin" | "devices">("signin");
  const [adminUsers, setAdminUsers] = useState<AdminWebUserSummary[]>([]);
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminStatus, setAdminStatus] = useState<string | null>(null);
  const logoTapCountRef = useRef<number>(0);
  const logoTapResetTimerRef = useRef<number | null>(null);

  const userRef = useRef<HTMLInputElement>(null);
  const passRef = useRef<HTMLInputElement>(null);
  const keyRef = useRef<HTMLInputElement>(null);
  const ageRef = useRef<HTMLInputElement>(null);
  const upgradeKeyRef = useRef<HTMLInputElement>(null);
  const adminUserRef = useRef<HTMLInputElement>(null);
  const adminPassRef = useRef<HTMLInputElement>(null);
  const adminSecretRef = useRef<HTMLInputElement>(null);
  const wakeLockSentinelRef = useRef<any>(null);
  const dockToastTimerRef = useRef<number | null>(null);

  const platformLabel = detectWebPlatformLabel();
  const bookmarkHint = getPlatformBookmarkHint();

  const flashDockToast = useCallback((msg: string) => {
    if (dockToastTimerRef.current) window.clearTimeout(dockToastTimerRef.current);
    setDockToast(msg);
    dockToastTimerRef.current = window.setTimeout(() => setDockToast(null), 3200);
  }, []);

  useEffect(() => {
    onAuthChange?.(!enforced || (verified && !checking));
  }, [enforced, verified, checking, onAuthChange]);

  // Apply prefilled username safely after React mounts the Sign In input branch
  useEffect(() => {
    if (mode !== "login" || pendingLoginUsernameRef.current === null) return;
    const targetUser = pendingLoginUsernameRef.current;
    pendingLoginUsernameRef.current = null;
    if (userRef.current) {
      userRef.current.value = targetUser;
    }
    if (targetUser && passRef.current) {
      passRef.current.focus();
    } else if (userRef.current) {
      userRef.current.focus();
    }
  }, [mode]);

  // Inject mobile web-app meta tags + capture PWA beforeinstallprompt + resolve Latest APK
  useEffect(() => {
    if (!enforced || typeof window === "undefined") return;

    // 1. Add native-feel iOS/Android Home Screen bookmark meta tags dynamically
    const ensureMeta = (name: string, content: string) => {
      if (!document.querySelector(`meta[name="${name}"]`)) {
        const m = document.createElement("meta");
        m.setAttribute("name", name);
        m.setAttribute("content", content);
        document.head.appendChild(m);
      }
    };
    ensureMeta("apple-mobile-web-app-capable", "yes");
    ensureMeta("apple-mobile-web-app-status-bar-style", "black-translucent");
    ensureMeta("apple-mobile-web-app-title", "RABBiT TV");
    ensureMeta("mobile-web-app-capable", "yes");

    // 2. Capture native Chromium/Edge PWA install prompt
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);

    // 3. Track fullscreen state so the Web Dock hides cleanly during movies
    const syncFs = () => {
      setIsFullscreen(
        Boolean(document.fullscreenElement || (document as any).webkitFullscreenElement)
      );
    };
    document.addEventListener("fullscreenchange", syncFs);
    document.addEventListener("webkitfullscreenchange", syncFs);

    // 4. Sync theme changes from anywhere in the app
    const syncTheme = () => setActiveTheme(getSavedTheme());
    window.addEventListener("rabtv_settings_updated", syncTheme);

    // 5. Fetch live latest Android APK download link (ETag cached)
    let alive = true;
    void getLatestApkDownloadInfo().then((info) => {
      if (alive && info) setApkInfo(info);
    });

    return () => {
      alive = false;
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      document.removeEventListener("fullscreenchange", syncFs);
      document.removeEventListener("webkitfullscreenchange", syncFs);
      window.removeEventListener("rabtv_settings_updated", syncTheme);
      if (dockToastTimerRef.current) window.clearTimeout(dockToastTimerRef.current);
      if (logoTapResetTimerRef.current) window.clearTimeout(logoTapResetTimerRef.current);
      if (wakeLockSentinelRef.current) {
        try {
          void wakeLockSentinelRef.current.release();
        } catch {
          // ignore
        }
      }
    };
  }, [enforced]);

  // Re-acquire Screen Wake Lock automatically when user returns to browser tab
  useEffect(() => {
    if (!enforced || !wakeLockActive) return;
    const onVis = async () => {
      if (document.visibilityState === "visible" && (navigator as any).wakeLock?.request) {
        try {
          wakeLockSentinelRef.current = await (navigator as any).wakeLock.request("screen");
        } catch {
          // ignore
        }
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [enforced, wakeLockActive]);

  // Live Zero-Trust Session Verification & Heartbeat
  useEffect(() => {
    if (!enforced) {
      setVerified(true);
      setChecking(false);
      return;
    }

    let active = true;

    const runLiveCheck = async (force = false) => {
      const ok = await verifyWebSessionLive(force);
      if (!active) return;
      setVerified(ok);
      setSession(ok ? getCurrentWebSession() : null);
      setChecking(false);
    };

    void runLiveCheck(false);

    let lastVisVerifyAt = Date.now();
    const heartbeat = window.setInterval(() => {
      if (!document.hidden && !isAppUserIdle()) {
        void runLiveCheck(false);
      }
    }, 15 * 60 * 1000);

    const onVis = () => {
      if (document.visibilityState === "visible" && Date.now() - lastVisVerifyAt >= 60_000) {
        lastVisVerifyAt = Date.now();
        void runLiveCheck(false);
      }
    };
    const onAuthEvt = () => {
      const cur = getCurrentWebSession();
      setSession(cur);
      if (!cur) setVerified(false);
    };

    document.addEventListener("visibilitychange", onVis);
    window.addEventListener(WEB_AUTH_UPDATED_EVENT, onAuthEvt);
    window.addEventListener("rabtv_settings_updated", onAuthEvt);
    return () => {
      active = false;
      window.clearInterval(heartbeat);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener(WEB_AUTH_UPDATED_EVENT, onAuthEvt);
      window.removeEventListener("rabtv_settings_updated", onAuthEvt);
    };
  }, [enforced]);

  const handleBookmarkOrPin = useCallback(async () => {
    // 1. If Chrome/Edge/Brave supports native PWA Install, fire it immediately!
    if (deferredInstallPrompt && typeof deferredInstallPrompt.prompt === "function") {
      try {
        await deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice?.outcome === "accepted") {
          setDeferredInstallPrompt(null);
          flashDockToast("📌 RABBiT TV pinned to your Desktop / Home Screen!");
          return;
        }
      } catch {
        // fall through to shortcut + bookmark guide
      }
    }
    // 2. Otherwise toggle the clean Bookmark & 1-Click Desktop Shortcut helper
    setShowBookmarkHelp((prev) => !prev);
  }, [deferredInstallPrompt, flashDockToast]);

  const handleToggleWakeLock = useCallback(async () => {
    const wl = (navigator as any).wakeLock;
    if (!wl || typeof wl.request !== "function") {
      flashDockToast("☀️ Screen Wake Lock isn't supported in this browser.");
      return;
    }
    if (wakeLockActive && wakeLockSentinelRef.current) {
      try {
        await wakeLockSentinelRef.current.release();
      } catch {
        // ignore
      }
      wakeLockSentinelRef.current = null;
      setWakeLockActive(false);
      flashDockToast("🌙 Screen Wake Lock turned OFF.");
      return;
    }
    try {
      const sentinel = await wl.request("screen");
      wakeLockSentinelRef.current = sentinel;
      setWakeLockActive(true);
      flashDockToast("☀️ Screen will stay awake while watching!");
      sentinel.addEventListener?.("release", () => {
        setWakeLockActive(false);
      });
    } catch {
      flashDockToast("⚠️ Browser blocked Wake Lock — tap again while watching.");
    }
  }, [wakeLockActive, flashDockToast]);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      const fsEl = document.fullscreenElement || (document as any).webkitFullscreenElement;
      if (fsEl) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if ((document as any).webkitExitFullscreen) (document as any).webkitExitFullscreen();
      } else {
        const el = document.documentElement as any;
        if (el.requestFullscreen) await el.requestFullscreen();
        else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
      }
    } catch {
      flashDockToast("Press F11 for browser fullscreen.");
    }
  }, [flashDockToast]);

  const handlePictureInPicture = useCallback(async () => {
    try {
      if ((document as any).pictureInPictureElement) {
        await (document as any).exitPictureInPicture();
        flashDockToast("🖼️ Exited Picture-in-Picture.");
        return;
      }
      const videos = Array.from(document.querySelectorAll<HTMLVideoElement>("video")).filter(
        (v) => !v.loop && v.readyState >= 2 && v.getBoundingClientRect().width >= 180
      );
      const target = videos[0];
      if (!target) {
        flashDockToast("🖼️ Start a Live TV or HTML5 video stream first to pop out PiP.");
        return;
      }
      if (typeof (target as any).requestPictureInPicture === "function") {
        await (target as any).requestPictureInPicture();
        setDockOpen(false);
        flashDockToast("🖼️ Floating Mini-Player active!");
      } else if (typeof (target as any).webkitSetPresentationMode === "function") {
        (target as any).webkitSetPresentationMode("picture-in-picture");
        setDockOpen(false);
      } else {
        flashDockToast("🖼️ Picture-in-Picture is not supported on this browser.");
      }
    } catch {
      flashDockToast("⚠️ Couldn't open PiP for this stream.");
    }
  }, [flashDockToast]);

  const handleShareWebApp = useCallback(async () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: "RABBiT TV",
          text: "Watch Movies, TV Shows & Live TV on RABBiT TV (Free 7-Day Trial available!)",
          url: shareUrl,
        });
        return;
      }
    } catch {
      // user cancelled or unsupported -> copy link
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      flashDockToast("🔗 RABBiT TV link copied to clipboard!");
    } catch {
      flashDockToast(`Link: ${shareUrl}`);
    }
  }, [flashDockToast]);

  useEffect(() => {
    if ((verified || mode === "login") && isPreviewingRadio) {
      bgAudio.pause();
      setIsPreviewingRadio(false);
    }
  }, [verified, mode, isPreviewingRadio]);

  const handleRadioSelect = useCallback(
    (preset: WebRadioPreset) => {
      setSelectedRadioId(preset.id);
      if (typeof window === "undefined") return;
      if (!preset.url) {
        localStorage.setItem("rabtv_bg_music_state", "paused");
        bgAudio.pause();
        setIsPreviewingRadio(false);
      } else {
        localStorage.setItem("rabtv_radio_url", preset.url);
        localStorage.setItem("rabtv_bg_music_state", "playing");
        bgAudio.setStation(preset.url);
        if (isPreviewingRadio) {
          bgAudio.play();
        }
      }
    },
    [isPreviewingRadio]
  );

  const handleToggleRadioPreview = useCallback(() => {
    const active = radioPresets.find((r) => r.id === selectedRadioId);
    if (!active || !active.url) {
      bgAudio.pause();
      setIsPreviewingRadio(false);
      return;
    }
    if (isPreviewingRadio) {
      bgAudio.pause();
      setIsPreviewingRadio(false);
    } else {
      bgAudio.setStation(active.url);
      bgAudio.play();
      setIsPreviewingRadio(true);
    }
  }, [radioPresets, selectedRadioId, isPreviewingRadio]);

  const handleThemePick = useCallback(
    (nextTheme: AppTheme) => {
      saveTheme(nextTheme);
      setActiveTheme(nextTheme);
      document.documentElement.setAttribute("data-theme", nextTheme);
      window.dispatchEvent(new Event("rabtv_settings_updated"));
      flashDockToast(`🎨 Theme switched to ${nextTheme.toUpperCase()}`);
    },
    [flashDockToast]
  );

  // Inside Android APK -> zero overhead pass-through
  if (!enforced) {
    return <>{children}</>;
  }

  const handleUpgradeTrialAccount = async (targetUser: string, rawKey: string) => {
    const cleanKey = rawKey.trim();
    if (cleanKey.length < 4 || upgradeKeyBusy) return;
    setUpgradeKeyBusy(true);
    try {
      const res = await upgradeWebTrialWithKey({
        username: targetUser,
        activationKey: cleanKey,
      });
      if (res.ok) {
        if (upgradeKeyRef.current) upgradeKeyRef.current.value = "";
        setSession(getCurrentWebSession());
        setExpiredTrialUsername("");
        setErrorMsg(null);
        setErrorCode(null);
        setDockSection("tools");
        flashDockToast("🎉 Upgraded to Lifetime Access! Enjoy RABBiT TV permanently.");
      } else {
        flashDockToast(res.error || "Invalid Lifetime Key.");
        setErrorMsg(res.error || "Invalid Lifetime Key.");
      }
    } finally {
      setUpgradeKeyBusy(false);
    }
  };

  // ============================================================================
  // AUTHENTICATED WEB VIEW -> App + Zero-Bloat Collapsible Web Browser Power Dock
  // ============================================================================
  if (verified && !checking) {
    const localAccess =
      typeof window !== "undefined" ? localStorage.getItem("rabtv_access_status") : null;
    const isTrialSess =
      session?.accessType === "trial" && localAccess !== "permanent";

    return (
      <>
        {children}

        {/* Welcome Toast with Copyable Trial Code after Brand-New Web Trial Signup */}
        {newlyCreatedTrialCode && (
          <div className="rabtv-vidsrc-protected fixed top-4 left-1/2 -translate-x-1/2 z-[100020] w-[min(94vw,440px)] rounded-2xl border-2 border-emerald-400/80 bg-zinc-950/96 p-3.5 text-white shadow-2xl space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5">
                <p className="text-xs font-black text-emerald-300 uppercase tracking-wide">
                  🎉 7-Day Free Trial Activated!
                </p>
                <p className="text-[11px] text-zinc-200">
                  Save your personal Trial Code below (valid for 7 days):
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNewlyCreatedTrialCode(null)}
                className="text-xs font-black text-zinc-400 hover:text-white cursor-pointer px-1.5"
              >
                ✕
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/50 bg-black/85 px-3 py-2">
              <code className="font-mono text-sm font-black tracking-wider text-amber-300">
                {newlyCreatedTrialCode}
              </code>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(newlyCreatedTrialCode);
                  flashDockToast(`📋 Copied Trial Code: ${newlyCreatedTrialCode}`);
                }}
                className="rounded-lg bg-amber-500 hover:bg-amber-400 px-2.5 py-1 text-[10.5px] font-black text-black cursor-pointer"
              >
                Copy Code
              </button>
            </div>
          </div>
        )}

        {/* Brief Web Dock Toast */}
        {dockToast && !isFullscreen && (
          <div className="rabtv-vidsrc-protected fixed bottom-16 left-1/2 -translate-x-1/2 sm:left-[126px] sm:translate-x-0 z-[100010] max-w-xs rounded-xl border border-white/25 bg-zinc-950/95 px-3.5 py-2 text-[11px] font-extrabold text-white shadow-2xl">
            {dockToast}
          </div>
        )}

        {/* Collapsible Web Browser Power Dock (Hides cleanly in Fullscreen!) */}
        {session && !isFullscreen && (
          <div className="rabtv-vidsrc-protected fixed bottom-4 left-1/2 -translate-x-1/2 sm:left-[126px] sm:translate-x-0 z-[99980] flex flex-col items-center sm:items-start gap-2">
            {dockOpen && (
              <div className="w-[min(92vw,340px)] rounded-2xl border border-white/20 bg-zinc-950/96 p-3.5 text-white shadow-[0_20px_60px_rgba(0,0,0,0.95)] backdrop-blur-xl space-y-3">
                {/* Dock Header */}
                <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                  <div className="min-w-0">
                    <p className="text-xs font-black text-white truncate">
                      {session.isAdmin ? "👑" : "🌐"} {session.username}
                      {session.isAdmin ? (
                        <span className="ml-1.5 rounded-full bg-amber-500/25 border border-amber-400/65 px-1.5 py-0.5 text-[9px] font-black text-amber-200">
                          ADMIN
                        </span>
                      ) : isTrialSess ? (
                        <span className="ml-1.5 rounded-full bg-amber-500/25 border border-amber-400/60 px-1.5 py-0.5 text-[9px] font-black text-amber-200">
                          ⏳ {formatTrialDaysBadge(session.trialExpiresAt)}
                        </span>
                      ) : (
                        <span className="ml-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 px-1.5 py-0.5 text-[9px] font-black text-emerald-300">
                          ★ Lifetime
                        </span>
                      )}
                    </p>
                    <p className="text-[10px] text-zinc-400 truncate">
                      {session.isAdmin
                        ? `👑 Multi-Device Admin • ${session.platformLabel}`
                        : `🔒 1-Device Lock • ${session.platformLabel}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDockOpen(false)}
                    className="h-7 w-7 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-black text-white cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                {/* Dock Sub-Tabs */}
                <div className="grid grid-cols-3 gap-1 text-[10.5px] font-black">
                  <button
                    type="button"
                    onClick={() => setDockSection("tools")}
                    className={`rounded-lg py-1.5 cursor-pointer border ${
                      dockSection === "tools"
                        ? "bg-white/15 border-white/35 text-white"
                        : "bg-black/60 border-white/10 text-zinc-400"
                    }`}
                  >
                    ⚡ Web Tools
                  </button>
                  <button
                    type="button"
                    onClick={() => setDockSection("shortcuts")}
                    className={`rounded-lg py-1.5 cursor-pointer border ${
                      dockSection === "shortcuts"
                        ? "bg-white/15 border-white/35 text-white"
                        : "bg-black/60 border-white/10 text-zinc-400"
                    }`}
                  >
                    ⌨️ Controls
                  </button>
                  <button
                    type="button"
                    onClick={() => setDockSection("upgrade")}
                    className={`rounded-lg py-1.5 cursor-pointer border ${
                      dockSection === "upgrade"
                        ? "bg-amber-500/25 border-amber-400/60 text-amber-200"
                        : "bg-black/60 border-white/10 text-zinc-400"
                    }`}
                  >
                    {isTrialSess ? "🔑 Upgrade" : "📱 App"}
                  </button>
                </div>

                {dockSection === "tools" && (
                  <div className="space-y-2.5">
                    {/* Bookmark / Pin to Desktop Section */}
                    <div className="rounded-xl border border-cyan-400/35 bg-cyan-950/35 p-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-black text-cyan-200">
                          📌 Quick-Launch From Desktop
                        </span>
                        <span className="rounded bg-black/70 px-1.5 py-0.5 text-[9.5px] font-mono text-zinc-300">
                          {bookmarkHint.shortcutLabel}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleBookmarkOrPin()}
                          className="rounded-lg bg-cyan-600/90 hover:bg-cyan-500 py-1.5 px-2 text-[10.5px] font-black text-white cursor-pointer"
                        >
                          {deferredInstallPrompt ? "📌 Install App" : "⭐ How to Pin"}
                        </button>
                        {bookmarkHint.isDesktop ? (
                          <button
                            type="button"
                            onClick={() => {
                              downloadDesktopShortcutFile(bookmarkHint.isMac);
                              flashDockToast(
                                `💻 Saved ${bookmarkHint.isMac ? "RABBiT TV.webloc" : "RABBiT TV.url"} — drag it onto your Desktop!`
                              );
                            }}
                            className="rounded-lg border border-white/20 bg-white/10 hover:bg-white/20 py-1.5 px-2 text-[10.5px] font-extrabold text-white cursor-pointer"
                          >
                            💻 Desktop Icon
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleShareWebApp()}
                            className="rounded-lg border border-white/20 bg-white/10 hover:bg-white/20 py-1.5 px-2 text-[10.5px] font-extrabold text-white cursor-pointer"
                          >
                            🔗 Share Link
                          </button>
                        )}
                      </div>
                      {showBookmarkHelp && (
                        <p className="text-[10px] text-cyan-100/95 leading-snug bg-black/65 rounded-lg p-2">
                          {bookmarkHint.steps}
                        </p>
                      )}
                    </div>

                    {/* Browser Cinema Superpowers Grid */}
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleToggleWakeLock()}
                        className={`rounded-xl border py-2 px-2.5 text-[10.5px] font-black cursor-pointer transition ${
                          wakeLockActive
                            ? "border-amber-400/70 bg-amber-500/25 text-amber-200"
                            : "border-white/15 bg-black/75 hover:bg-white/10 text-zinc-200"
                        }`}
                      >
                        {wakeLockActive ? "☀️ Awake: ON" : "☀️ Keep Awake"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleFullscreen()}
                        className="rounded-xl border border-white/15 bg-black/75 hover:bg-white/10 py-2 px-2.5 text-[10.5px] font-black text-zinc-200 cursor-pointer"
                      >
                        ⛶ Fullscreen
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePictureInPicture()}
                        className="rounded-xl border border-white/15 bg-black/75 hover:bg-white/10 py-2 px-2.5 text-[10.5px] font-black text-zinc-200 cursor-pointer"
                      >
                        🖼️ Mini PiP
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleShareWebApp()}
                        className="rounded-xl border border-white/15 bg-black/75 hover:bg-white/10 py-2 px-2.5 text-[10.5px] font-black text-zinc-200 cursor-pointer"
                      >
                        🔗 Share App
                      </button>
                    </div>

                    {/* Instant Neon Theme Swatcher */}
                    <div className="space-y-1">
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-400">
                        🎨 Instant Theme Switcher
                      </p>
                      <div className="flex items-center justify-between gap-1 rounded-xl border border-white/10 bg-black/75 p-1.5">
                        {THEME_SWATCHES.map((sw) => (
                          <button
                            key={sw.id}
                            type="button"
                            title={sw.label}
                            onClick={() => handleThemePick(sw.id)}
                            className={`flex-1 h-7 rounded-lg flex items-center justify-center cursor-pointer transition ${
                              activeTheme === sw.id
                                ? "ring-2 ring-white bg-white/15 scale-105"
                                : "opacity-70 hover:opacity-100"
                            }`}
                          >
                            <span className={`h-3.5 w-3.5 rounded-full ${sw.dot}`} />
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {dockSection === "shortcuts" && (
                  <div className="rounded-xl border border-white/12 bg-black/75 p-2.5 space-y-1.5 text-[10.5px] text-zinc-200">
                    <p className="font-black text-cyan-300 text-[11px]">
                      ⌨️ Keyboard &amp; 🎮 Controller Shortcuts
                    </p>
                    <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                      <span><strong className="text-white">Space / K</strong> Play/Pause</span>
                      <span><strong className="text-white">J / L</strong> -15s / +15s</span>
                      <span><strong className="text-white">F / M</strong> Full / Mute</span>
                      <span><strong className="text-white">Esc / Back</strong> Prev Page</span>
                      <span><strong className="text-white">B / Circle</strong> Back (3x Exit)</span>
                      <span><strong className="text-white">X / Square</strong> Play/Pause</span>
                      <span><strong className="text-white">LB / RB</strong> -15s / +15s</span>
                      <span><strong className="text-white">Y / △</strong> Fullscreen</span>
                    </div>
                  </div>
                )}

                {dockSection === "upgrade" && (
                  <div className="space-y-2.5">
                    {isTrialSess && (
                      <div className="rounded-xl border border-amber-400/50 bg-amber-950/35 p-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-black text-amber-300">
                            ⏳ 7-Day Trial ({formatTrialDaysBadge(session.trialExpiresAt)})
                          </span>
                          {session.trialCode && (
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.writeText(session.trialCode!);
                                flashDockToast(`📋 Copied Trial Code: ${session.trialCode}`);
                              }}
                              className="rounded bg-black/75 border border-amber-400/40 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-amber-200 cursor-pointer"
                            >
                              {session.trialCode} 📋
                            </button>
                          )}
                        </div>
                        <div className="flex gap-1.5">
                          <input
                            ref={upgradeKeyRef}
                            type="text"
                            dir="ltr"
                            placeholder="Enter Lifetime Key..."
                            className="flex-1 min-w-0 h-8 rounded-lg border border-white/20 bg-black/85 px-2.5 text-xs font-bold text-white placeholder-zinc-500 focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={upgradeKeyBusy}
                            onClick={() =>
                              void handleUpgradeTrialAccount(
                                session.username,
                                upgradeKeyRef.current?.value || ""
                              )
                            }
                            className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[10.5px] font-black text-white cursor-pointer shrink-0 disabled:opacity-50"
                          >
                            {upgradeKeyBusy ? "..." : "Unlock"}
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setDockOpen(false);
                            triggerOpenTrialUpgradeChat();
                          }}
                          className="w-full rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 py-1.5 text-[10.5px] font-black text-amber-200 cursor-pointer"
                        >
                          💬 Chat with Rabbit for Lifetime Key ($20)
                        </button>
                      </div>
                    )}

                    {/* Latest Official Android APK Card */}
                    <div className="rounded-xl border border-emerald-400/40 bg-emerald-950/35 p-2.5 space-y-1.5">
                      <p className="text-[11px] font-black text-emerald-300">
                        📱 Official Android / Fire TV App
                      </p>
                      <p className="text-[10px] text-zinc-300 leading-snug">
                        Want RABBiT TV on your Android phone, tablet, Firestick, or TV box without using your 1 web slot?
                      </p>
                      <div className="flex items-center gap-1.5">
                        <a
                          href={apkInfo.downloadUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          download={apkInfo.assetName}
                          className="flex-1 text-center rounded-lg bg-emerald-600 hover:bg-emerald-500 py-1.5 px-2 text-[10.5px] font-black text-white"
                        >
                          ⬇ Download APK {apkInfo.version !== "Latest" ? `v${apkInfo.version}` : ""}
                        </a>
                        <a
                          href={apkInfo.releasePageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg border border-white/20 bg-white/10 hover:bg-white/20 py-1.5 px-2 text-[10px] font-bold text-zinc-200"
                        >
                          Releases ↗
                        </a>
                      </div>
                    </div>
                  </div>
                )}

                {/* Sign Out Row */}
                <div className="pt-1 border-t border-white/10 flex items-center justify-between gap-2">
                  <span className="text-[9.5px] text-zinc-400">
                    {session.isAdmin ? "Admin Web Session Active" : "1-Device Web Session Active"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDockOpen(false);
                      void logoutWebSession().then(() => {
                        setVerified(false);
                        setSession(null);
                      });
                    }}
                    className="rounded-lg bg-red-600/85 hover:bg-red-500 px-3 py-1 text-[10.5px] font-black text-white cursor-pointer"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            )}

            {/* Minimal Floating Dock Pill */}
            <button
              type="button"
              onClick={() => setDockOpen((v) => !v)}
              aria-label="Open Web Browser Quick Dock"
              className="flex items-center gap-2 rounded-full border border-white/20 bg-black/85 hover:bg-zinc-900 px-3 py-1.5 text-[10.5px] font-black text-zinc-200 backdrop-blur-md shadow-2xl cursor-pointer transition hover:scale-[1.03]"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  wakeLockActive ? "bg-amber-400 animate-pulse" : "bg-emerald-400"
                }`}
              />
              <span>{session.isAdmin ? "👑" : "🔒"} {session.username}</span>
              {session.isAdmin ? (
                <span className="rounded-full bg-amber-500/25 border border-amber-400/60 px-1.5 py-0.5 text-[9px] text-amber-200">
                  ADMIN
                </span>
              ) : isTrialSess ? (
                <span className="rounded-full bg-amber-500/25 border border-amber-400/50 px-1.5 py-0.5 text-[9px] text-amber-200">
                  {formatTrialDaysBadge(session.trialExpiresAt)}
                </span>
              ) : null}
              <span className="text-cyan-300 font-extrabold">
                {dockOpen ? "▾" : "⚡ Tools"}
              </span>
            </button>
          </div>
        )}
      </>
    );
  }

  // ============================================================================
  // PRE-LOGIN WEB GATE (Sign In / Free 7-Day Trial / Key or Trial Code Setup)
  // ============================================================================
  const pwStrength = evaluatePasswordStrength(pwPreview);
  const currentGlow =
    THEME_SWATCHES.find((t) => t.id === activeTheme)?.glow || "rgba(196,40,42,0.28)";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);
    setErrorCode(null);
    setSuggestSignInUser(null);
    setSuggestedUsernames([]);
    setMascotErrorMsg(null);
    setHandleErrorMsg(null);
    setAgeLockErrorMsg(null);

    const username = (userRef.current?.value || "").trim();
    const password = passRef.current?.value || "";
    const activationKey = (keyRef.current?.value || "").trim();
    const rawAgeStr = (ageInputValue || ageRef.current?.value || "").trim();
    const parsedAge = rawAgeStr ? parseInt(rawAgeStr, 10) : NaN;

    if (username.length < 3) {
      setErrorMsg("Enter a username (at least 3 characters).");
      return;
    }

    if (mode === "register" && activationKey.length < 4) {
      setErrorMsg("Enter your RABBiT TV Activation Key OR Trial Code to link Web Access.");
      return;
    }

    if (
      (mode === "register" || mode === "trial") &&
      (!Number.isFinite(parsedAge) || parsedAge < 1 || parsedAge > 120)
    ) {
      setErrorMsg("Please enter a valid age (1–120) for content ratings, 13+ Movie Club & 16+ Messenger.");
      return;
    }

    if (mode === "register" || mode === "trial") {
      const onboardingCheck = validateOnboardingRegistration({
        age: parsedAge,
        selectedMascot,
        clubHandle: clubHandleInput,
      });
      if (!onboardingCheck.ok) {
        setMascotErrorMsg(onboardingCheck.mascotError || null);
        setHandleErrorMsg(onboardingCheck.handleError || null);
        setErrorMsg(
          onboardingCheck.mascotError ||
            onboardingCheck.handleError ||
            "Please complete your account mascot and profile name."
        );
        return;
      }

      if (!isValidAgeLockPin(ageLockInput.trim())) {
        const pinErr = "Please enter a 4 to 6 digit numeric Age-Lock PIN (numbers only).";
        setAgeLockErrorMsg(pinErr);
        setErrorMsg(pinErr);
        return;
      }
    }

    if ((mode === "register" || mode === "trial") && !pwStrength.meetsMinimum) {
      setErrorMsg(
        "Password must be at least 10 characters with uppercase, lowercase, and a number or symbol."
      );
      return;
    }

    const isAdminLoginAttempt =
      mode === "login" && username.toLowerCase() === "rabbit";
    if (mode === "login" && password.length < (isAdminLoginAttempt ? 4 : 6)) {
      setErrorMsg("Enter your password.");
      return;
    }

    setSubmitting(true);
    try {
      const res =
        mode === "trial"
          ? await startWebTrialAndRegister({
              username,
              password,
              age: parsedAge,
            })
          : mode === "register"
            ? await registerWebAccount({
                username,
                password,
                activationKey,
                age: parsedAge,
              })
            : await loginWebAccount({ username, password });

      if (!res.ok) {
        setErrorCode(res.code || "AUTH_ERROR");
        setErrorMsg(res.error || "Authentication failed.");
        setSuggestSignInUser(
          res.suggestSignIn ? (res.username || username || "") : null
        );
        setSuggestedUsernames(
          Array.isArray(res.suggestedUsernames)
            ? res.suggestedUsernames.slice(0, 3)
            : []
        );
        if (res.code === "TRIAL_EXPIRED" && (res.username || username)) {
          setExpiredTrialUsername(res.username || username);
        }
        if (
          res.code === "REINSTALL_VERIFICATION_REQUIRED" ||
          res.code === "DEVICE_BOUND_ELSEWHERE"
        ) {
          const mismatchTxt =
            Array.isArray(res.mismatchedSignals) && res.mismatchedSignals.length > 0
              ? ` (${res.mismatchedSignals.join(", ")} changed)`
              : "";
          setVerifyChatInput(
            `Hi Rabbit, I'm trying to get back into my account "${username}" after a reinstall/device change${mismatchTxt}. Can you verify me?`
          );
          setVerifyChatStatus(null);
          setVerifyChatOpen(true);
        }
        return;
      }

      if (mode === "trial" || mode === "register") {
        // Apply all setup preferences (matching ActivationModal) + required mascot + Movie Club/Messenger handle + optional taste seeder
        await saveAgeLockPinSecure(ageLockInput.trim());
        saveCardSize(selectedCardSize);
        saveStreamQuality(selectedQuality);
        saveTheme(activeTheme);
        setHelpfulMouse(helpfulMouseLocal);
        setRamMode(ramModeLocal);
        setLargeButtons(largeButtonsLocal);
        setAutoPlayNext(autoPlayLocal);

        const chosenRadio = radioPresets.find((r) => r.id === selectedRadioId);
        if (chosenRadio) {
          if (!chosenRadio.url) {
            localStorage.setItem("rabtv_bg_music_state", "paused");
            bgAudio.pause();
          } else {
            localStorage.setItem("rabtv_radio_url", chosenRadio.url);
            localStorage.setItem("rabtv_bg_music_state", "playing");
            bgAudio.setStation(chosenRadio.url);
          }
        }
        setIsPreviewingRadio(false);

        applyOnboardingProfileAndTaste({
          age: parsedAge,
          selectedMascot,
          clubHandle: clubHandleInput,
          taste: onboardingTaste,
        });
        applyAllSettingsToDocument();
        window.dispatchEvent(new Event("rabtv_settings_updated"));
      }

      if (passRef.current) passRef.current.value = "";
      if (keyRef.current) keyRef.current.value = "";
      setPwPreview("");
      setAgeLockInput("");
      if (mode === "trial" && res.trialCode) {
        setNewlyCreatedTrialCode(res.trialCode);
      }
      setSession(getCurrentWebSession());
      setVerified(true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSecretLogoTap = () => {
    logoTapCountRef.current += 1;
    if (logoTapResetTimerRef.current) {
      window.clearTimeout(logoTapResetTimerRef.current);
    }
    if (logoTapCountRef.current >= 5) {
      logoTapCountRef.current = 0;
      setAdminDrawerTab("signin");
      setAdminStatus(null);
      setShowAdminDrawer(true);
      return;
    }
    logoTapResetTimerRef.current = window.setTimeout(() => {
      logoTapCountRef.current = 0;
    }, 3000);
  };

  const handleSecretAdminSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adminBusy) return;
    const uname = (adminUserRef.current?.value || "Rabbit").trim();
    const pass = (adminPassRef.current?.value || "").trim();
    if (!pass) {
      setAdminStatus("Enter your Admin Passcode (e.g. 1988).");
      return;
    }
    setAdminBusy(true);
    setAdminStatus(null);
    try {
      const res = await loginWebAdmin({ username: uname, passcode: pass });
      if (!res.ok) {
        setAdminStatus(res.error || "Invalid Admin credentials.");
        return;
      }
      if (adminPassRef.current) adminPassRef.current.value = "";
      setShowAdminDrawer(false);
      setSession(getCurrentWebSession());
      setVerified(true);
    } finally {
      setAdminBusy(false);
    }
  };

  const handleAdminLoadUsers = async () => {
    const secret = (adminSecretRef.current?.value || "").trim();
    if (!secret) {
      setAdminStatus("Enter your Admin Secret (WEB_ADMIN_SECRET or Gist ID).");
      return;
    }
    setAdminBusy(true);
    setAdminStatus(null);
    try {
      const res = await adminListWebUsers(secret);
      if (!res.ok) {
        setAdminStatus(res.error || "Unauthorized.");
        return;
      }
      setAdminUsers(res.users);
      setAdminStatus(`Loaded ${res.users.length} registered web account(s).`);
    } finally {
      setAdminBusy(false);
    }
  };

  const handleAdminUnbind = async (targetUser: string) => {
    const secret = (adminSecretRef.current?.value || "").trim();
    if (!secret) return;
    setAdminBusy(true);
    try {
      const res = await adminUnbindWebDevice(secret, targetUser);
      setAdminStatus(res.ok ? `✓ ${res.message}` : res.error || "Failed to unbind.");
      if (res.ok) {
        const refreshed = await adminListWebUsers(secret);
        if (refreshed.ok) setAdminUsers(refreshed.users);
      }
    } finally {
      setAdminBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="RABBiT TV Secure Web Sign In"
      className="fixed inset-0 z-[200000] min-h-screen w-full overflow-y-auto bg-[#0c0a09] text-white flex items-center justify-center p-3.5 sm:p-6"
      style={{
        backgroundImage: `radial-gradient(circle at 18% 12%, ${currentGlow}, transparent 48%), radial-gradient(circle at 82% 88%, rgba(6,182,212,0.22), transparent 48%)`,
      }}
    >
      <div className={`w-full ${mode === "login" ? "max-w-lg" : "max-w-2xl"} rounded-3xl border border-white/15 bg-zinc-950/94 p-4 sm:p-6 shadow-[0_24px_80px_rgba(0,0,0,0.95)] space-y-4 my-auto transition-all duration-200`}>
        {/* Top Row: Brand Logo + Live 6-Color Theme Swatches */}
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-full flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-950/60 px-2.5 py-0.5 text-[9.5px] font-black uppercase tracking-wider text-emerald-300">
              🛡️ AES-256 Web
            </span>
            <div className="flex items-center gap-1" title="Customize Theme">
              {THEME_SWATCHES.map((sw) => (
                <button
                  key={sw.id}
                  type="button"
                  aria-label={`Switch theme to ${sw.label}`}
                  onClick={() => handleThemePick(sw.id)}
                  className={`h-4 w-4 rounded-full ${sw.dot} cursor-pointer transition ${
                    activeTheme === sw.id
                      ? "ring-2 ring-white scale-110"
                      : "opacity-55 hover:opacity-100"
                  }`}
                />
              ))}
            </div>
          </div>

          <img
            src={RABBIT_LOGO_URL}
            alt="RABBiT TV"
            onClick={handleSecretLogoTap}
            className="h-14 sm:h-16 w-auto object-contain drop-shadow-[0_0_20px_rgba(239,68,68,0.45)] select-none cursor-pointer"
          />
          <p className="text-[11.5px] text-zinc-300">
            Detected Device: <strong className="text-cyan-300">{platformLabel}</strong>
          </p>
        </div>

        {checking ? (
          <div className="py-10 flex flex-col items-center gap-3 text-center">
            <div className="h-9 w-9 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
            <p className="text-xs font-bold text-zinc-300">
              Verifying encrypted device credentials...
            </p>
          </div>
        ) : showAdminDrawer ? (
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-black text-amber-300 uppercase tracking-wide">
                👑 Secret Admin Portal
              </h2>
              <button
                type="button"
                onClick={() => {
                  setShowAdminDrawer(false);
                  setAdminStatus(null);
                }}
                className="rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
              >
                ← Back
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setAdminDrawerTab("signin");
                  setAdminStatus(null);
                }}
                className={`h-10 rounded-xl text-xs font-black border cursor-pointer ${
                  adminDrawerTab === "signin"
                    ? "bg-amber-500 border-amber-300 text-black"
                    : "bg-black/75 border-white/15 text-zinc-300 hover:text-white"
                }`}
              >
                👑 Admin Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setAdminDrawerTab("devices");
                  setAdminStatus(null);
                }}
                className={`h-10 rounded-xl text-xs font-black border cursor-pointer ${
                  adminDrawerTab === "devices"
                    ? "bg-amber-500 border-amber-300 text-black"
                    : "bg-black/75 border-white/15 text-zinc-300 hover:text-white"
                }`}
              >
                🔑 Reset Web Devices
              </button>
            </div>

            {adminDrawerTab === "signin" ? (
              <form onSubmit={handleSecretAdminSignIn} className="space-y-3">
                <p className="text-[11px] text-zinc-300 leading-snug">
                  Sign straight into the website with full Admin Panel, Inbox &amp; Watchdog access (no 1-device lock).
                </p>
                <div className="space-y-1">
                  <label className="block text-[10.5px] font-extrabold uppercase tracking-wider text-zinc-400">
                    Admin Username
                  </label>
                  <input
                    ref={adminUserRef}
                    type="text"
                    dir="ltr"
                    defaultValue="Rabbit"
                    autoComplete="off"
                    className="w-full h-11 rounded-xl border border-white/20 bg-black/80 px-3.5 text-base font-bold text-white focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[10.5px] font-extrabold uppercase tracking-wider text-zinc-400">
                    Admin Secret Passcode
                  </label>
                  <input
                    ref={adminPassRef}
                    type="password"
                    dir="ltr"
                    autoComplete="off"
                    placeholder="Enter Admin passcode"
                    className="w-full h-11 rounded-xl border border-amber-400/45 bg-black/80 px-3.5 text-base font-bold text-white placeholder-zinc-500 focus:outline-none"
                  />
                </div>
                {adminStatus && (
                  <p className="text-xs font-bold text-red-300">{adminStatus}</p>
                )}
                <button
                  type="submit"
                  disabled={adminBusy}
                  className="w-full h-12 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-red-600 hover:brightness-110 text-sm font-black uppercase tracking-wider text-white shadow-xl cursor-pointer disabled:opacity-50"
                >
                  {adminBusy ? "Verifying Admin..." : "👑 Enter Website as Admin"}
                </button>
              </form>
            ) : (
              <div className="space-y-3">
                <p className="text-[11px] text-zinc-400">
                  Reset a member&apos;s locked web device slot without touching their Android APK license.
                </p>
                <div className="flex gap-2">
                  <input
                    ref={adminSecretRef}
                    type="password"
                    autoComplete="off"
                    placeholder="Admin Passcode / WEB_ADMIN_SECRET"
                    className="flex-1 min-w-0 h-12 rounded-xl border border-white/20 bg-black/80 px-3.5 text-base font-bold text-white placeholder-zinc-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={adminBusy}
                    onClick={() => void handleAdminLoadUsers()}
                    className="h-12 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-black cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    {adminBusy ? "..." : "Load"}
                  </button>
                </div>
                {adminStatus && (
                  <p className="text-xs font-bold text-cyan-300">{adminStatus}</p>
                )}
                <div className="max-h-60 overflow-y-auto space-y-2 pr-0.5">
                  {adminUsers.map((u) => (
                    <div
                      key={u.username}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/12 bg-black/70 px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-black text-white truncate">
                          {u.username}{" "}
                          <span className="text-zinc-400 font-mono">(••{u.keyHint})</span>{" "}
                          {u.accessType === "trial" && (
                            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9.5px] text-amber-300">
                              TRIAL
                            </span>
                          )}
                        </p>
                        <p className="text-[10.5px] text-zinc-400 truncate">
                          {u.webBound
                            ? `🔒 ${u.platformLabel}`
                            : "🔓 Unbound (Ready for new device)"}
                        </p>
                      </div>
                      {u.webBound && (
                        <button
                          type="button"
                          disabled={adminBusy}
                          onClick={() => void handleAdminUnbind(u.username)}
                          className="rounded-lg bg-red-600/90 hover:bg-red-500 px-2.5 py-1.5 text-[10.5px] font-black text-white cursor-pointer shrink-0"
                        >
                          Unbind
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* STRICT BOLD 1-DEVICE-PER-ACCOUNT WARNING BANNER */}
            <div
              role="note"
              className="rounded-2xl border-2 border-amber-400/80 bg-gradient-to-br from-red-950/85 via-amber-950/70 to-black/90 px-3.5 py-3 text-left space-y-1.5 shadow-[0_0_24px_rgba(245,158,11,0.22)]"
            >
              <p className="text-[11.5px] sm:text-xs font-black uppercase tracking-wide text-amber-300 flex items-center gap-1.5">
                <span>⚠️ STRICT WARNING — ONE DEVICE PER ACCOUNT</span>
              </p>
              <p className="text-[11.5px] sm:text-xs font-bold text-white leading-snug">
                Online web access is permanently bound to{" "}
                <strong className="text-amber-300 underline underline-offset-2">
                  ONE device per account
                </strong>
                . Please log in{" "}
                <strong className="text-white">
                  ONLY on the device you wish to access RABBiT TV on via the web
                </strong>{" "}
                — otherwise please download the official Android app below.
              </p>
            </div>

            {/* 3-TAB MODE SWITCHER: Sign In | Free 7-Day Trial | Key / Trial Code Setup */}
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setErrorMsg(null);
                  setErrorCode(null);
                  setSuggestSignInUser(null);
                  setSuggestedUsernames([]);
                }}
                className={`h-11 rounded-2xl text-[11px] sm:text-xs font-black transition cursor-pointer border px-1.5 ${
                  mode === "login"
                    ? "bg-gradient-to-r from-red-600 to-rose-600 border-red-400/75 text-white shadow-lg"
                    : "bg-black/75 border-white/15 text-zinc-300 hover:text-white"
                }`}
              >
                🔑 Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("trial");
                  setErrorMsg(null);
                  setErrorCode(null);
                  setSuggestSignInUser(null);
                  setSuggestedUsernames([]);
                }}
                className={`h-11 rounded-2xl text-[11px] sm:text-xs font-black transition cursor-pointer border px-1.5 ${
                  mode === "trial"
                    ? "bg-gradient-to-r from-emerald-600 to-teal-600 border-emerald-400/75 text-white shadow-lg"
                    : "bg-black/75 border-white/15 text-zinc-300 hover:text-white"
                }`}
              >
                🎁 7-Day Trial
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setErrorMsg(null);
                  setErrorCode(null);
                  setSuggestSignInUser(null);
                  setSuggestedUsernames([]);
                }}
                className={`h-11 rounded-2xl text-[11px] sm:text-xs font-black transition cursor-pointer border px-1.5 ${
                  mode === "register"
                    ? "bg-gradient-to-r from-cyan-600 to-blue-600 border-cyan-400/75 text-white shadow-lg"
                    : "bg-black/75 border-white/15 text-zinc-300 hover:text-white"
                }`}
              >
                ✨ Key / Code
              </button>
            </div>

            {/* Error Banner (+ 1-Tap Sign-In Recovery, 3 Available Similar Usernames & Trial Upgrade!) */}
            {errorMsg && (
              <div
                role="alert"
                className="rounded-2xl border-2 border-red-400/75 bg-red-950/90 px-3.5 py-3 text-xs font-bold text-red-100 leading-relaxed space-y-2.5"
              >
                <p>
                  {errorCode === "REINSTALL_VERIFICATION_REQUIRED"
                    ? "🛡️ Manual Admin Verification Required"
                    : errorCode === "DEVICE_BOUND_ELSEWHERE"
                      ? "🔒 Device Lock Active"
                    : errorCode === "TRIAL_EXPIRED"
                      ? "⏳ 7-Day Trial Ended"
                      : errorCode === "USERNAME_TAKEN"
                        ? "👤 Username Already Taken"
                        : errorCode === "RESERVED_USERNAME"
                          ? "🛡️ Reserved Username"
                          : errorCode === "KEY_ALREADY_REGISTERED" ||
                              errorCode === "ACCOUNT_ALREADY_LIFETIME" ||
                              errorCode === "TRIAL_ALREADY_ACTIVE"
                            ? "🔑 Existing Account Found"
                            : "⚠️ Access Denied"}
                </p>
                <p className="font-semibold text-white/95">{errorMsg}</p>

                {(errorCode === "REINSTALL_VERIFICATION_REQUIRED" ||
                  errorCode === "DEVICE_BOUND_ELSEWHERE") && (
                  <div className="pt-2 border-t border-white/15 space-y-2">
                    <button
                      type="button"
                      onClick={() => setVerifyChatOpen((v) => !v)}
                      className="w-full h-10 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:brightness-110 text-xs font-black text-slate-950 shadow-lg cursor-pointer"
                    >
                      {verifyChatOpen
                        ? "✕ Hide Admin Verification Chat"
                        : "💬 Message Rabbit to Verify Account"}
                    </button>

                    {verifyChatOpen && (
                      <div className="space-y-2 rounded-xl bg-black/75 border border-amber-400/40 p-2.5">
                        <p className="text-[10.5px] font-bold text-amber-200 leading-snug">
                          Tell Rabbit who you are (name, old device, or why it changed). Once Rabbit verifies you, tap Sign In again!
                        </p>
                        <textarea
                          rows={2}
                          value={verifyChatInput}
                          onChange={(e) => setVerifyChatInput(e.target.value)}
                          placeholder="Hi Rabbit, it's me..."
                          className="w-full rounded-xl border border-white/20 bg-zinc-950 px-2.5 py-2 text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-amber-400 resize-none"
                        />
                        <button
                          type="button"
                          disabled={verifyChatSending || !verifyChatInput.trim()}
                          onClick={async () => {
                            const uname = (userRef.current?.value || "").trim() || "Web Member";
                            setVerifyChatSending(true);
                            setVerifyChatStatus(null);
                            try {
                              const devId = getOrCreateDeviceId();
                              const sent = await sendUserActivationChatMessage({
                                name: uname,
                                age: getSavedUserAge() || 18,
                                messageText: `[VERIFY RE-BIND] ${verifyChatInput.trim()}`,
                                deviceId: devId,
                                source: "activation",
                              });
                              setVerifyChatStatus(
                                sent.ok
                                  ? "✅ Sent to Rabbit's Admin Inbox! Once Rabbit confirms & resets your device lock, tap Sign In."
                                  : sent.errorMsg || "⚠️ Could not send right now. Try texting Rabbit."
                              );
                            } finally {
                              setVerifyChatSending(false);
                            }
                          }}
                          className="w-full h-9 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-xs font-black text-white cursor-pointer"
                        >
                          {verifyChatSending ? "Sending to Rabbit..." : "➤ Send Verification Message to Rabbit"}
                        </button>
                        {verifyChatStatus && (
                          <p className="text-[10.5px] font-bold text-emerald-300 text-center">
                            {verifyChatStatus}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {suggestSignInUser !== null && mode !== "login" && (
                  <button
                    type="button"
                    onClick={() => {
                      const prefill = suggestSignInUser || (userRef.current?.value || "").trim();
                      pendingLoginUsernameRef.current = prefill;
                      setErrorMsg(null);
                      setErrorCode(null);
                      setSuggestSignInUser(null);
                      setSuggestedUsernames([]);
                      setMode("login");
                    }}
                    className="w-full h-10 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:brightness-110 text-xs font-black text-white shadow-lg cursor-pointer transition active:scale-[0.98]"
                  >
                    {suggestSignInUser
                      ? `🔑 Sign In as "${suggestSignInUser}" Instead`
                      : "🔑 Switch to Sign In"}
                  </button>
                )}

                {suggestedUsernames.length > 0 && mode !== "login" && (
                  <div className="pt-2 border-t border-white/15 space-y-1.5">
                    <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-amber-200">
                      ✨ Available similar usernames (tap to use):
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {suggestedUsernames.map((cand) => (
                        <button
                          key={cand}
                          type="button"
                          onClick={() => {
                            if (userRef.current) {
                              userRef.current.value = cand;
                            }
                            setErrorMsg(null);
                            setErrorCode(null);
                            setSuggestSignInUser(null);
                            setSuggestedUsernames([]);
                            flashDockToast(`✓ Username set to "${cand}" — tap submit to continue!`);
                            if (passRef.current && !passRef.current.value) {
                              passRef.current.focus();
                            }
                          }}
                          className="truncate rounded-xl border border-emerald-400/55 bg-emerald-950/75 hover:bg-emerald-700/80 px-2 py-2 text-[11px] font-black text-emerald-100 hover:text-white cursor-pointer transition active:scale-95"
                          title={`Use ${cand}`}
                        >
                          {cand}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {errorCode === "TRIAL_EXPIRED" && expiredTrialUsername && (
                  <div className="pt-1.5 border-t border-white/15 flex gap-1.5">
                    <input
                      ref={upgradeKeyRef}
                      type="text"
                      dir="ltr"
                      placeholder="Enter Lifetime Key to unlock..."
                      className="flex-1 min-w-0 h-10 rounded-xl border border-white/25 bg-black/85 px-3 text-sm font-bold text-white placeholder-zinc-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={upgradeKeyBusy}
                      onClick={() =>
                        void handleUpgradeTrialAccount(
                          expiredTrialUsername,
                          upgradeKeyRef.current?.value || ""
                        )
                      }
                      className="h-10 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-black text-white cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      {upgradeKeyBusy ? "..." : "🔑 Unlock"}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Main Form */}
            <form onSubmit={handleSubmit} className="space-y-3">
              {mode === "trial" && (
                <div className="rounded-xl border border-emerald-400/35 bg-emerald-950/35 px-3 py-2 text-[11px] text-emerald-100 leading-snug">
                  <strong className="text-emerald-300">Brand New User?</strong> Start a{" "}
                  <strong>Free 7-Day Trial</strong> right now — no credit card needed. You&apos;ll also receive your personal Trial Code!
                </div>
              )}

              {mode === "register" && (
                <div className="space-y-1">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-300">
                    Activation Key OR Trial Code
                  </label>
                  <input
                    ref={keyRef}
                    type="text"
                    dir="ltr"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="Enter Lifetime Key or Trial Code (e.g. TRL-...)"
                    className="w-full h-11 rounded-xl border border-white/20 bg-black/80 px-3.5 text-base font-bold text-white placeholder-zinc-500 focus:outline-none"
                  />
                  <p className="text-[10px] text-zinc-400">
                    Accepts both Lifetime Keys and active Trial Codes / Trial Device IDs.
                  </p>
                </div>
              )}

              {(mode === "register" || mode === "trial") && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="sm:col-span-2 space-y-1">
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-300">
                      Create Username
                    </label>
                    <input
                      ref={userRef}
                      type="text"
                      dir="ltr"
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder="Pick your username"
                      className="w-full h-11 rounded-xl border border-white/20 bg-black/80 px-3.5 text-base font-bold text-white placeholder-zinc-500 focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-300">
                      Your Age
                    </label>
                    <input
                      ref={ageRef}
                      type="text"
                      inputMode="numeric"
                      dir="ltr"
                      maxLength={3}
                      value={ageInputValue}
                      onChange={(e) =>
                        setAgeInputValue(e.target.value.replace(/\D/g, "").slice(0, 3))
                      }
                      placeholder="e.g. 25"
                      className="w-full h-11 rounded-xl border border-white/20 bg-black/80 px-3.5 text-center text-base font-bold text-white placeholder-zinc-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {mode === "login" && (
                <div className="space-y-1">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-300">
                    Profile Username
                  </label>
                  <input
                    ref={userRef}
                    type="text"
                    dir="ltr"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="Your username"
                    className="w-full h-11 rounded-xl border border-white/20 bg-black/80 px-3.5 text-base font-bold text-white placeholder-zinc-500 focus:outline-none"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-300">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="text-[11px] font-extrabold text-cyan-300 hover:text-white cursor-pointer px-2 py-0.5 rounded"
                  >
                    {showPassword ? "🙈 Hide" : "👁️ Show"}
                  </button>
                </div>
                <input
                  ref={passRef}
                  type={showPassword ? "text" : "password"}
                  dir="ltr"
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  onInput={(e) => setPwPreview((e.target as HTMLInputElement).value)}
                  placeholder={mode === "login" ? "Enter password" : "Min 10 chars (Aa1!)"}
                  className="w-full h-11 rounded-xl border border-white/20 bg-black/80 px-3.5 text-base font-bold text-white placeholder-zinc-500 focus:outline-none"
                />

                {(mode === "register" || mode === "trial") && pwPreview.length > 0 && (
                  <div className="space-y-1 pt-0.5">
                    <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                      <div
                        className={`h-full transition-all ${pwStrength.color}`}
                        style={{ width: `${Math.max(15, pwStrength.score * 25)}%` }}
                      />
                    </div>
                    <p className="text-[10.5px] font-bold text-zinc-300">
                      {pwStrength.label}
                    </p>
                  </div>
                )}
              </div>

              {(mode === "register" || mode === "trial") && (
                <>
                  {/* Required Mascot Picker (No Default), Age-Gated 13+ Movie Club / 16+ Messenger Name & Optional Taste Seeder */}
                  <RegistrationProfileSetup
                    age={ageInputValue.trim() ? parseInt(ageInputValue.trim(), 10) : null}
                    selectedMascot={selectedMascot}
                    onSelectMascot={(id) => {
                      setSelectedMascot(id);
                      if (mascotErrorMsg) setMascotErrorMsg(null);
                    }}
                    mascotError={mascotErrorMsg}
                    clubHandle={clubHandleInput}
                    onClubHandleChange={(val) => {
                      setClubHandleInput(val);
                      if (handleErrorMsg) setHandleErrorMsg(null);
                    }}
                    handleError={handleErrorMsg}
                    taste={onboardingTaste}
                    onTasteChange={setOnboardingTaste}
                    appTheme={activeTheme}
                    inputClass="border-white/20 bg-black/80 text-white placeholder-zinc-500 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/50"
                    labelAccentClass="text-cyan-300"
                    sectionBorderClass="border-white/10"
                    secondaryBtnClass="bg-white/10 hover:bg-white/20 border-white/20 text-zinc-100"
                    activeBtnBgClass={WEB_THEME_PRIMARY_BG[activeTheme]}
                  />

                  {/* Mandatory 4–6 Digit Age-Lock PIN (Matches ActivationModal) */}
                  <div className="space-y-1.5 border-t border-white/10 pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-200 truncate">
                        Age-Lock PIN (4–6 Digits) <span className="text-red-400">*</span>
                      </label>
                      <span
                        className={`whitespace-nowrap shrink-0 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                          isValidAgeLockPin(ageLockInput)
                            ? "bg-emerald-500/20 border-emerald-400/40 text-emerald-300"
                            : "bg-white/10 border-white/20 text-zinc-300"
                        }`}
                      >
                        {ageLockInput.length}/6 • Parental Lock
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type={showPinDigits ? "text" : "password"}
                        inputMode="numeric"
                        dir="ltr"
                        autoComplete="new-password"
                        maxLength={6}
                        value={ageLockInput}
                        onChange={(e) => {
                          setAgeLockInput(e.target.value.replace(/\D/g, "").slice(0, 6));
                          if (ageLockErrorMsg) setAgeLockErrorMsg(null);
                        }}
                        placeholder="4–6 digit PIN"
                        className="flex-1 min-w-0 h-11 rounded-xl border border-white/20 bg-black/80 px-3.5 text-center text-base font-black tracking-[0.28em] text-white placeholder-zinc-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPinDigits((p) => !p)}
                        className="h-11 px-3 rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 text-xs font-extrabold text-white cursor-pointer shrink-0"
                      >
                        {showPinDigits ? "Hide" : "Show"}
                      </button>
                    </div>
                    {ageLockErrorMsg && (
                      <p className="text-[11px] font-bold text-red-400">{ageLockErrorMsg}</p>
                    )}
                  </div>

                  {/* Full Console, Poster Grid, Quality, Lobby Radio & Hardware Preferences (Parity with ActivationModal) */}
                  <div className="space-y-2 border-t border-white/10 pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-200">
                          ⚙️ App Theme, Quality, Radio &amp; Device Setup
                        </p>
                        <p className="text-[10px] text-zinc-400">
                          {activeTheme.toUpperCase()} • {selectedCardSize} grid • {selectedQuality} •{" "}
                          {radioPresets.find((r) => r.id === selectedRadioId)?.label || "Radio"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSetupExpanded((v) => !v)}
                        className="shrink-0 rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 px-3 py-1.5 text-[11px] font-extrabold text-white cursor-pointer"
                      >
                        {setupExpanded ? "▲ Hide Setup" : "🎛️ Customize"}
                      </button>
                    </div>

                    {setupExpanded && (
                      <div className="rounded-2xl border border-white/15 bg-black/65 p-3 space-y-3">
                        {/* Neon App Theme */}
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-300">
                            🎨 Console Neon Theme:
                          </p>
                          <div className="grid grid-cols-3 gap-1.5">
                            {THEME_SWATCHES.map((sw) => (
                              <button
                                key={sw.id}
                                type="button"
                                onClick={() => handleThemePick(sw.id)}
                                className={`rounded-xl border py-2 px-2 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                                  activeTheme === sw.id
                                    ? `${WEB_THEME_PRIMARY_BG[sw.id]} border-white/60`
                                    : "border-white/10 bg-black/70 text-zinc-300 hover:bg-white/10"
                                }`}
                              >
                                <span className={`h-2.5 w-2.5 rounded-full ${sw.dot}`} />
                                <span>{sw.label}</span>
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Poster Grid Size & Stream Quality */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1.5">
                            <p className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-300">
                              🖼️ Poster Grid Size:
                            </p>
                            <div className="grid grid-cols-3 gap-1.5">
                              {(
                                [
                                  { id: "small", title: "Small", sub: "TV Grid" },
                                  { id: "medium", title: "Medium", sub: "Balanced" },
                                  { id: "large", title: "Large", sub: "Cinema" },
                                ] as { id: CardSize; title: string; sub: string }[]
                              ).map((sz) => (
                                <button
                                  key={sz.id}
                                  type="button"
                                  onClick={() => setSelectedCardSize(sz.id)}
                                  className={`rounded-xl border py-2 px-1 text-center cursor-pointer transition ${
                                    selectedCardSize === sz.id
                                      ? `${WEB_THEME_PRIMARY_BG[activeTheme]} border-white/60`
                                      : "border-white/10 bg-black/70 text-zinc-300 hover:bg-white/10"
                                  }`}
                                >
                                  <span className="block text-xs font-extrabold">{sz.title}</span>
                                  <span className="block text-[9px] opacity-80">{sz.sub}</span>
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <p className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-300">
                              📺 Preferred Quality:
                            </p>
                            <div className="grid grid-cols-4 gap-1.5">
                              {(["auto", "480p", "720p", "1080p"] as StreamQuality[]).map((q) => (
                                <button
                                  key={q}
                                  type="button"
                                  onClick={() => setSelectedQuality(q)}
                                  className={`rounded-xl border py-2.5 px-1 text-xs font-extrabold uppercase text-center cursor-pointer transition ${
                                    selectedQuality === q
                                      ? `${WEB_THEME_PRIMARY_BG[activeTheme]} border-white/60`
                                      : "border-white/10 bg-black/70 text-zinc-300 hover:bg-white/10"
                                  }`}
                                >
                                  {q}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        {/* Lobby Background Radio Station Picker */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-300">
                              📻 Lobby Background Radio:
                            </p>
                            {selectedRadioId !== "off" && (
                              <button
                                type="button"
                                onClick={handleToggleRadioPreview}
                                className="rounded-full border border-white/20 bg-white/10 hover:bg-white/20 px-2.5 py-0.5 text-[10px] font-extrabold text-cyan-200 cursor-pointer"
                              >
                                {isPreviewingRadio ? "⏹ Stop Preview" : "▶ Preview"}
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                            {radioPresets.map((station) => (
                              <button
                                key={station.id}
                                type="button"
                                onClick={() => handleRadioSelect(station)}
                                className={`rounded-xl border py-2 px-2 text-left cursor-pointer transition ${
                                  selectedRadioId === station.id
                                    ? `${WEB_THEME_PRIMARY_BG[activeTheme]} border-white/60`
                                    : "border-white/10 bg-black/70 text-zinc-300 hover:bg-white/10"
                                }`}
                              >
                                <span className="block text-[11px] font-extrabold truncate">
                                  {station.label}
                                </span>
                                <span className="block text-[9px] opacity-80 truncate">
                                  {station.vibe}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Hardware, Remote & Playback Toggles */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={ramModeLocal === "low"}
                            onClick={() =>
                              setRamModeLocal((prev) => (prev === "low" ? "high" : "low"))
                            }
                            className="flex items-center justify-between gap-2 rounded-xl bg-black/75 border border-white/15 px-3 py-2 text-left cursor-pointer"
                          >
                            <div className="min-w-0">
                              <span className="block text-[11px] font-extrabold text-cyan-300">
                                📟 Low RAM Mode
                              </span>
                              <span className="block text-[9.5px] text-zinc-400">
                                Lighter effects for older devices
                              </span>
                            </div>
                            <span
                              className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-full transition-colors ${
                                ramModeLocal === "low" ? "bg-emerald-600" : "bg-zinc-700"
                              }`}
                            >
                              <span
                                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                                  ramModeLocal === "low" ? "translate-x-5" : "translate-x-1"
                                }`}
                              />
                            </span>
                          </button>

                          <button
                            type="button"
                            role="switch"
                            aria-checked={helpfulMouseLocal}
                            onClick={() => setHelpfulMouseLocal((v) => !v)}
                            className="flex items-center justify-between gap-2 rounded-xl bg-black/75 border border-white/15 px-3 py-2 text-left cursor-pointer"
                          >
                            <div className="min-w-0">
                              <span className="block text-[11px] font-extrabold text-zinc-100">
                                🖱️ XL Mouse Pointer
                              </span>
                              <span className="block text-[9.5px] text-zinc-400">
                                3× larger cursor for TVs/projectors
                              </span>
                            </div>
                            <span
                              className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-full transition-colors ${
                                helpfulMouseLocal ? "bg-cyan-600" : "bg-zinc-700"
                              }`}
                            >
                              <span
                                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                                  helpfulMouseLocal ? "translate-x-5" : "translate-x-1"
                                }`}
                              />
                            </span>
                          </button>

                          <button
                            type="button"
                            role="switch"
                            aria-checked={largeButtonsLocal}
                            onClick={() => setLargeButtonsLocal((v) => !v)}
                            className="flex items-center justify-between gap-2 rounded-xl bg-black/75 border border-white/15 px-3 py-2 text-left cursor-pointer"
                          >
                            <div className="min-w-0">
                              <span className="block text-[11px] font-extrabold text-zinc-100">
                                🛋️ Large TV Buttons
                              </span>
                              <span className="block text-[9.5px] text-zinc-400">
                                Bigger touch &amp; remote targets
                              </span>
                            </div>
                            <span
                              className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-full transition-colors ${
                                largeButtonsLocal ? "bg-cyan-600" : "bg-zinc-700"
                              }`}
                            >
                              <span
                                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                                  largeButtonsLocal ? "translate-x-5" : "translate-x-1"
                                }`}
                              />
                            </span>
                          </button>

                          <button
                            type="button"
                            role="switch"
                            aria-checked={autoPlayLocal}
                            onClick={() => setAutoPlayLocal((v) => !v)}
                            className="flex items-center justify-between gap-2 rounded-xl bg-black/75 border border-white/15 px-3 py-2 text-left cursor-pointer"
                          >
                            <div className="min-w-0">
                              <span className="block text-[11px] font-extrabold text-zinc-100">
                                ⏭️ Auto-Play Next Ep
                              </span>
                              <span className="block text-[9.5px] text-zinc-400">
                                Binge series seamlessly
                              </span>
                            </div>
                            <span
                              className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-full transition-colors ${
                                autoPlayLocal ? "bg-cyan-600" : "bg-zinc-700"
                              }`}
                            >
                              <span
                                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                                  autoPlayLocal ? "translate-x-5" : "translate-x-1"
                                }`}
                              />
                            </span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Need an Activation Code? Direct Contact Bar (Matches ActivationModal) */}
                  {mode === "register" && (
                    <div className="rounded-2xl border border-white/12 bg-black/65 p-2.5 space-y-2">
                      <p className="text-[11px] font-extrabold text-zinc-200">
                        Need an activation code? Contact Rabbit directly:
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                        <a
                          href={`https://api.whatsapp.com/send?phone=${SUPPORT_PHONE_RAW}&text=${encodeURIComponent(
                            `Hi Rabbit, requesting a RABBiT TV activation key. Username: ${(userRef.current?.value || "").trim() || "[My Username]"}, Age: ${ageInputValue.trim() || "[My Age]"}`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-xl bg-emerald-600/85 hover:bg-emerald-500 py-2 px-2 text-center text-[11px] font-extrabold text-white transition"
                        >
                          💬 WhatsApp Rabbit
                        </a>
                        <a
                          href={`sms:+${SUPPORT_PHONE_RAW}?body=${encodeURIComponent(
                            `Hi Rabbit, requesting a RABBiT TV activation key. Username: ${(userRef.current?.value || "").trim() || "[My Username]"}, Age: ${ageInputValue.trim() || "[My Age]"}`
                          )}`}
                          className="rounded-xl bg-cyan-700/85 hover:bg-cyan-600 py-2 px-2 text-center text-[11px] font-extrabold text-white transition"
                        >
                          📱 Text {SUPPORT_PHONE_DISPLAY}
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            try {
                              void navigator.clipboard?.writeText(
                                `Rabbit Support: ${SUPPORT_PHONE_DISPLAY}`
                              );
                              setSupportCopyFeedback("✓ Copied Number!");
                            } catch {
                              setSupportCopyFeedback(SUPPORT_PHONE_DISPLAY);
                            }
                            window.setTimeout(() => setSupportCopyFeedback(null), 2500);
                          }}
                          className="rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 py-2 px-2 text-[11px] font-extrabold text-white cursor-pointer"
                        >
                          {supportCopyFeedback || "📋 Copy # (TVs)"}
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}

              <button
                type="submit"
                disabled={submitting}
                className={`w-full h-12 rounded-2xl text-sm font-black uppercase tracking-wider text-white shadow-xl transition active:scale-[0.98] cursor-pointer disabled:opacity-55 ${
                  mode === "trial"
                    ? "bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 hover:brightness-110"
                    : "bg-gradient-to-r from-red-600 via-rose-600 to-amber-500 hover:brightness-110"
                }`}
              >
                {submitting
                  ? "🔐 Verifying Device Cryptography..."
                  : mode === "trial"
                    ? "🎁 Start Free 7-Day Trial & Bind Device"
                    : mode === "register"
                      ? "🛡️ Bind This Device & Create Login"
                      : "🔓 Verify Device & Sign In"}
              </button>
            </form>

            {/* CLICKABLE LATEST APK DOWNLOAD + PIN TO DESKTOP CONVENIENCE BAR */}
            <div className="rounded-2xl border border-emerald-400/40 bg-emerald-950/30 p-3 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0 text-left">
                  <p className="text-xs font-black text-emerald-300">
                    📱 Prefer the Native Android / Fire TV App?
                  </p>
                  <p className="text-[10.5px] text-zinc-300">
                    Newest Release:{" "}
                    <strong className="text-white">
                      {apkInfo.version !== "Latest" ? `v${apkInfo.version}` : "Latest APK"}
                    </strong>
                    {apkInfo.fileSizeLabel ? ` • ${apkInfo.fileSizeLabel}` : ""} • Does not use your 1 web slot
                  </p>
                </div>
                <a
                  href={apkInfo.downloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  download={apkInfo.assetName}
                  className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:brightness-110 px-3.5 py-2 text-xs font-black text-white shadow-lg transition"
                >
                  <span>⬇️</span>
                  <span>Download Latest APK</span>
                </a>
              </div>

              {/* 1-Click Bookmark / Pin to Desktop Bar right on the Gate! */}
              <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleBookmarkOrPin()}
                    className="rounded-lg border border-cyan-400/45 bg-cyan-950/65 hover:bg-cyan-900/75 px-2.5 py-1 text-[10.5px] font-black text-cyan-200 cursor-pointer"
                  >
                    {deferredInstallPrompt ? "📌 Install to Desktop" : "📌 Bookmark / Pin to Desktop"}
                  </button>
                  {bookmarkHint.isDesktop && (
                    <button
                      type="button"
                      onClick={() => {
                        downloadDesktopShortcutFile(bookmarkHint.isMac);
                        flashDockToast(
                          `💻 Saved ${bookmarkHint.isMac ? "RABBiT TV.webloc" : "RABBiT TV.url"} — drag it onto your Desktop!`
                        );
                      }}
                      className="rounded-lg border border-white/20 bg-white/10 hover:bg-white/20 px-2.5 py-1 text-[10.5px] font-extrabold text-zinc-100 cursor-pointer"
                    >
                      💻 Save Desktop Shortcut
                    </button>
                  )}
                </div>
                <a
                  href={apkInfo.releasePageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[10px] font-bold text-zinc-400 hover:text-emerald-300 underline underline-offset-2"
                >
                  All Releases ↗
                </a>
              </div>

              {showBookmarkHelp && (
                <p className="text-[10.5px] text-cyan-100 bg-black/70 rounded-xl p-2.5 leading-snug border border-cyan-400/30">
                  <strong>Quick Tip ({bookmarkHint.shortcutLabel}):</strong> {bookmarkHint.steps}
                </p>
              )}
              {dockToast && (
                <p className="text-[10.5px] font-bold text-emerald-300">{dockToast}</p>
              )}
            </div>

            <div className="pt-1 flex items-center justify-between gap-2 text-[10px] text-zinc-500">
              <span>🎮 D-Pad • Xbox/PS • Mouse • Touch • IP Changes Allowed</span>
              <button
                type="button"
                onClick={() => {
                  setAdminDrawerTab("signin");
                  setAdminStatus(null);
                  setShowAdminDrawer(true);
                }}
                className="text-zinc-500 hover:text-amber-300 font-bold cursor-pointer px-1.5 py-0.5 rounded"
                title="Secret Admin Login & Device Reset"
              >
                Admin
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}