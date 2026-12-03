// src/components/Screensaver.tsx
import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { bgAudio } from "@/lib/background-audio";
import {
  AppTheme,
  SCREENSAVER_TIMEOUT_OPTIONS,
  getSavedTheme,
  getSavedScreensaverTimeout,
  saveScreensaverTimeout,
  getClockFormat,
  formatAppTime,
  getReducedMotion,
  getHardwareLimits,
  getOrCreateDeviceId,
} from "@/lib/settings";
import { isUserChatAllowed } from "@/lib/chat-moderation";
import {
  USER_CHAT_UPDATED_EVENT,
  fetchUserChatNetwork,
  countUnreadUserMessages,
} from "@/lib/user-chat-service";
import {
  fetchActivationThreads,
  findMyActivationThread,
  getLatestAdminMessage,
} from "@/lib/activation-chat";
import {
  ADMIN_STORE_UPDATED_EVENT,
  getCachedBrandingConfig,
} from "@/lib/admin-store";
import {
  SPORTS_TRACKER_ALERT_EVENT,
  type SportsAlertNotification,
} from "@/lib/sports-tracker-engine";

// Re-export options so sidebar.tsx and other components stay 100% compatible
export const TIMEOUT_OPTIONS = SCREENSAVER_TIMEOUT_OPTIONS;

const IMG_SCREENSAVER_CARD =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-screensaver-card.jpg";
const IMG_SCREENSAVER_SLEEP =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-screensaver-sleep.jpg";

const EQ_BAR_COUNT = 14;
const BAY3_ALTERNATE_MS = 6000;

interface ScreensaverMessageItem {
  id: string;
  badge: string;
  title: string;
  body: string;
}

const SCREENSAVER_STYLES = `
  .rabtv-ss-root[data-theme="violet"],
  :root {
    --rabtv-ss-eq-a: #a855f7;
    --rabtv-ss-eq-b: #22d3ee;
  }
  .rabtv-ss-root[data-theme="red"] {
    --rabtv-ss-eq-a: #ef4444;
    --rabtv-ss-eq-b: #22d3ee;
  }
  .rabtv-ss-root[data-theme="midnight"] {
    --rabtv-ss-eq-a: #38bdf8;
    --rabtv-ss-eq-b: #818cf8;
  }
  .rabtv-ss-root[data-theme="emerald"] {
    --rabtv-ss-eq-a: #10b981;
    --rabtv-ss-eq-b: #22d3ee;
  }
  .rabtv-ss-root[data-theme="amber"] {
    --rabtv-ss-eq-a: #f59e0b;
    --rabtv-ss-eq-b: #fde047;
  }
  .rabtv-ss-root[data-theme="cyan"] {
    --rabtv-ss-eq-a: #22d3ee;
    --rabtv-ss-eq-b: #38bdf8;
  }

  .rabtv-ss-card-frame {
    container-type: inline-size;
  }

  .rabtv-ss-clock-line {
    font-size: clamp(12px, 4.7cqw, 22px);
    line-height: 1.05;
    white-space: nowrap;
    letter-spacing: -0.02em;
  }

  .rabtv-ss-date-line {
    font-size: clamp(8px, 2.2cqw, 11px);
    line-height: 1.15;
    white-space: nowrap;
    letter-spacing: 0.08em;
  }

  .rabtv-ss-ticker-line {
    font-size: clamp(8px, 2.25cqw, 11px);
    line-height: 1.1;
  }

  .rabtv-ss-msg-title {
    font-size: clamp(8px, 2.15cqw, 10.5px);
    line-height: 1.15;
  }

  .rabtv-ss-msg-body {
    font-size: clamp(7.5px, 2.0cqw, 10px);
    line-height: 1.22;
  }

  .rabtv-ss-eq-bar {
    flex: 1;
    height: 100%;
    border-radius: 2px 2px 1px 1px;
    transform-origin: bottom center;
    background: linear-gradient(180deg, var(--rabtv-ss-eq-b) 0%, var(--rabtv-ss-eq-a) 100%);
    box-shadow: 0 0 8px var(--rabtv-ss-eq-a);
    will-change: transform;
  }

  @keyframes rabtvSsSwapIn {
    from { opacity: 0; transform: translateY(3px); }
    to { opacity: 1; transform: translateY(0); }
  }
  .rabtv-ss-swap-in {
    animation: rabtvSsSwapIn 260ms ease-out forwards;
  }
`;

/**
 * Formats the clock compactly on ONE guaranteed line (e.g., "12:54 AM" instead
 * of wrapping "12:54" and "a.m." onto two rows inside the HUD clock bay).
 */
function formatCompactSingleLineClock(date: Date): string {
  const raw = formatAppTime(date, getClockFormat());
  return raw
    .replace(/\u202f|\u00a0/g, " ")
    .replace(/\ba\.?\s*m\.?/i, "AM")
    .replace(/\bp\.?\s*m\.?/i, "PM")
    .replace(/\s+/g, " ")
    .trim();
}

function formatScreensaverDate(date: Date): string {
  return date.toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * Normalizes saved screensaver timeouts safely:
 * - 0 / negative / non-finite / "never" => disabled (0)
 * - Small legacy minute values (1..120) => converted to ms
 * - Standard millisecond values (>= 10000) => kept as-is
 */
function normalizeTimeoutMs(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  if (num > 0 && num <= 120) return num * 60 * 1000;
  return Math.max(10_000, num);
}

export function Screensaver() {
  const [isActive, setIsActive] = useState(false);
  const [sleepReason, setSleepReason] = useState<string | null>(null);
  const [timeoutMs, setTimeoutMs] = useState<number>(() =>
    normalizeTimeoutMs(getSavedScreensaverTimeout())
  );
  const [appTheme, setAppTheme] = useState<AppTheme>(() => getSavedTheme());
  const [lowPowerMode, setLowPowerMode] = useState<boolean>(
    () => getReducedMotion() || getHardwareLimits().effectiveMode === "low"
  );
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    getReducedMotion()
  );
  const [clockText, setClockText] = useState<string>(() =>
    formatCompactSingleLineClock(new Date())
  );
  const [dateText, setDateText] = useState<string>(() =>
    formatScreensaverDate(new Date())
  );
  const [currentStationName, setCurrentStationName] = useState<string>("");

  // Live messages/notifications for Bay 3 (replaces soundbar when radio is off,
  // or alternates smoothly with the audio-reactive equalizer when radio is playing!)
  const [messages, setMessages] = useState<ScreensaverMessageItem[]>([]);
  const [liveSportsAlerts, setLiveSportsAlerts] = useState<ScreensaverMessageItem[]>([]);
  const [alternateTick, setAlternateTick] = useState<number>(0);

  // Timestamp-based idle tracking (immune to Android WebView long setTimeout throttling!)
  const lastActivityAtRef = useRef<number>(Date.now());
  const activatedAtRef = useRef<number>(0);
  const isActiveRef = useRef<boolean>(false);
  const lastPointerRef = useRef<{ x: number; y: number }>({ x: -1, y: -1 });
  const lastScrollYRef = useRef<number>(
    typeof window !== "undefined" ? window.scrollY || 0 : 0
  );

  // Cached card dimensions, motion & direct-DOM equalizer bar refs (0 React re-renders per frame!)
  const animFrameRef = useRef<number | null>(null);
  const eqFrameRef = useRef<number | null>(null);
  const eqBarRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const posRef = useRef({ x: 40, y: 60 });
  const velRef = useRef({ vx: 0.55, vy: 0.55 });
  const cardDimRef = useRef({ w: 420, h: 256 });
  const logoRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    isActiveRef.current = isActive;
  }, [isActive]);

  const readLiveStation = useCallback((): string => {
    try {
      const station = bgAudio.getCurrentStation();
      const musicState = localStorage.getItem("rabtv_bg_music_state");
      const isBgPlaying =
        bgAudio.isPlaying() ||
        (musicState !== "muted" && musicState !== "paused" && bgAudio.playing);
      if (isBgPlaying && station && station.name) {
        return station.name;
      }
    } catch {
      // ignore
    }
    return "";
  }, []);

  // Collect live unread messages & notifications from Chat, Admin/Trial replies & Announcements
  const refreshScreensaverMessages = useCallback(async () => {
    if (typeof window === "undefined") return;
    const collected: ScreensaverMessageItem[] = [];

    // 1. Unread Community Chat DMs (16+ users when enabled)
    if (isUserChatAllowed()) {
      try {
        const res = await fetchUserChatNetwork({ force: false, maxAgeMs: 24_000 });
        if (res?.ok && res.doc) {
          const unread = countUnreadUserMessages(res.doc);
          if (unread > 0) {
            // Safely try to pull the latest incoming message snippet if present
            let previewTitle = `${unread} Unread Chat ${unread === 1 ? "Message" : "Messages"}`;
            let previewBody = "Wake screen to read & reply in Community Chat";
            try {
              const docAny = res.doc as any;
              const msgs: any[] = Array.isArray(docAny.messages)
                ? docAny.messages
                : Array.isArray(docAny.dms)
                  ? docAny.dms
                  : [];
              const latest = msgs.length > 0 ? msgs[msgs.length - 1] : null;
              if (latest && (latest.text || latest.body || latest.content)) {
                const sender = latest.senderName || latest.fromName || latest.author || "Watch Buddy";
                previewTitle = `💬 ${sender} (${unread} unread)`;
                previewBody = String(latest.text || latest.body || latest.content).slice(0, 88);
              }
            } catch {
              // keep clean unread count summary
            }
            collected.push({
              id: `chat-unread-${unread}`,
              badge: "💬 NEW MESSAGE",
              title: previewTitle,
              body: previewBody,
            });
          }
        }
      } catch {
        // silent
      }
    }

    // 2. Admin Inbox / Trial Upgrade Replies
    try {
      const isAdmin = localStorage.getItem("rabtv_is_admin") === "true";
      const status = localStorage.getItem("rabtv_access_status");
      if (isAdmin) {
        const threads = await fetchActivationThreads({ force: false, maxAgeMs: 25_000 });
        const unreadThreads = threads.filter((t) => !t.closed && t.unreadByAdmin);
        if (unreadThreads.length > 0) {
          const newest = [...unreadThreads].sort(
            (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
          )[0];
          const lastText =
            newest?.messages?.[newest.messages.length - 1]?.text ||
            "New customer message waiting in Inbox";
          collected.push({
            id: `admin-inbox-${newest.id}-${unreadThreads.length}`,
            badge: `👑 INBOX (${unreadThreads.length})`,
            title: newest.requesterName || "Customer Message",
            body: String(lastText).slice(0, 88),
          });
        }
      } else if (status === "trial") {
        const deviceId = getOrCreateDeviceId();
        const threads = await fetchActivationThreads({ force: false, maxAgeMs: 25_000 });
        const mine = findMyActivationThread(threads, deviceId);
        const latestAdmin = mine ? getLatestAdminMessage(mine) : null;
        if (latestAdmin) {
          collected.push({
            id: `trial-reply-${latestAdmin.id}`,
            badge: latestAdmin.deliveredKey ? "🔑 KEY READY" : "🐰 REPLY FROM RABBIT",
            title: latestAdmin.deliveredKey
              ? "Lifetime Activation Key Ready!"
              : "New Message from Rabbit",
            body: String(latestAdmin.text || "Open Upgrade Chat to view").slice(0, 88),
          });
        }
      }
    } catch {
      // silent
    }

    // 3. Global Admin Broadcast / MOTD Banner (if active)
    try {
      const branding = getCachedBrandingConfig();
      if (branding?.motdBanner && branding.motdBanner.trim()) {
        collected.push({
          id: `motd-${branding.motdBanner.slice(0, 24)}`,
          badge: "📢 ANNOUNCEMENT",
          title: "RABBiT TV Notice",
          body: branding.motdBanner.trim().slice(0, 96),
        });
      }
    } catch {
      // silent
    }

    setMessages(collected);
  }, []);

  const activateScreensaver = useCallback(
    (reason: string | null = null) => {
      const now = new Date();
      activatedAtRef.current = Date.now();
      setSleepReason(reason);
      setCurrentStationName(reason ? "" : readLiveStation());
      setClockText(formatCompactSingleLineClock(now));
      setDateText(formatScreensaverDate(now));
      setAlternateTick(0);
      setIsActive(true);
      if (!reason) {
        void refreshScreensaverMessages();
      }
    },
    [readLiveStation, refreshScreensaverMessages]
  );

  const dismissScreensaver = useCallback(() => {
    lastActivityAtRef.current = Date.now();
    setIsActive(false);
    setSleepReason(null);
  }, []);

  // Capture live sports tracker score alerts so they also surface on the screensaver
  useEffect(() => {
    const onSportAlert = (e: Event) => {
      const detail = (e as CustomEvent<SportsAlertNotification>)?.detail;
      if (!detail) return;
      const item: ScreensaverMessageItem = {
        id: `sport-${detail.id || Date.now()}`,
        badge: `${detail.sportIcon || "🏆"} LIVE SCORE`,
        title: String(detail.headline || detail.title || "Game Update").slice(0, 52),
        body: String(detail.subtext || detail.scoreLine || "").slice(0, 88),
      };
      setLiveSportsAlerts((prev) => [item, ...prev.filter((x) => x.id !== item.id)].slice(0, 3));
    };
    window.addEventListener(SPORTS_TRACKER_ALERT_EVENT, onSportAlert);
    return () => window.removeEventListener(SPORTS_TRACKER_ALERT_EVENT, onSportAlert);
  }, []);

  useEffect(() => {
    const syncSettings = () => {
      const now = new Date();
      const nextMs = normalizeTimeoutMs(getSavedScreensaverTimeout());
      setTimeoutMs((prev) => {
        if (prev !== nextMs) {
          lastActivityAtRef.current = Date.now();
        }
        return nextMs;
      });
      setAppTheme(getSavedTheme());
      setReducedMotion(getReducedMotion());
      setLowPowerMode(
        getReducedMotion() || getHardwareLimits().effectiveMode === "low"
      );
      setClockText(formatCompactSingleLineClock(now));
      setDateText(formatScreensaverDate(now));
    };

    const syncRadio = () => {
      if (isActiveRef.current) {
        setCurrentStationName(readLiveStation());
      }
    };

    syncSettings();
    window.addEventListener("rabtv_settings_updated", syncSettings);
    window.addEventListener("rabtv_ram_mode_updated", syncSettings);
    window.addEventListener("rabtv_radio_updated", syncRadio);
    window.addEventListener("storage", syncSettings);

    return () => {
      window.removeEventListener("rabtv_settings_updated", syncSettings);
      window.removeEventListener("rabtv_ram_mode_updated", syncSettings);
      window.removeEventListener("rabtv_radio_updated", syncRadio);
      window.removeEventListener("storage", syncSettings);
    };
  }, [readLiveStation]);

  // Listen for Couch Sleep Timer trigger from __root.tsx
  useEffect(() => {
    const handleSleepTrigger = () => {
      activateScreensaver("Sleep Timer Activated");
    };

    window.addEventListener("rabtv_sleep_timer_triggered", handleSleepTrigger);
    return () =>
      window.removeEventListener(
        "rabtv_sleep_timer_triggered",
        handleSleepTrigger
      );
  }, [activateScreensaver]);

  // Keep clock, date, station & unread messages live while screensaver is visible
  useEffect(() => {
    if (!isActive) return;
    const syncNow = () => {
      const now = new Date();
      setClockText(formatCompactSingleLineClock(now));
      setDateText(formatScreensaverDate(now));
      if (!sleepReason) {
        setCurrentStationName(readLiveStation());
      }
    };
    syncNow();
    if (!sleepReason) {
      void refreshScreensaverMessages();
    }

    const clockInterval = window.setInterval(syncNow, 10000);
    const msgPollInterval = window.setInterval(() => {
      if (!sleepReason) void refreshScreensaverMessages();
    }, 30000);

    const onChatOrAdmin = () => {
      if (!sleepReason) void refreshScreensaverMessages();
    };
    window.addEventListener(USER_CHAT_UPDATED_EVENT, onChatOrAdmin);
    window.addEventListener(ADMIN_STORE_UPDATED_EVENT, onChatOrAdmin);

    return () => {
      window.clearInterval(clockInterval);
      window.clearInterval(msgPollInterval);
      window.removeEventListener(USER_CHAT_UPDATED_EVENT, onChatOrAdmin);
      window.removeEventListener(ADMIN_STORE_UPDATED_EVENT, onChatOrAdmin);
    };
  }, [isActive, sleepReason, readLiveStation, refreshScreensaverMessages]);

  const allNotifications = useMemo(
    () => [...messages, ...liveSportsAlerts],
    [messages, liveSportsAlerts]
  );

  const isRadioActive = Boolean(currentStationName && !sleepReason);
  const hasNotifications = allNotifications.length > 0 && !sleepReason;

  // Alternate timer for Bay 3:
  // - If radio is playing AND notifications exist: alternates every 6s between Equalizer & Notification!
  // - If radio is NOT playing AND multiple notifications exist: cycles through messages every 6s!
  useEffect(() => {
    if (!isActive || sleepReason || !hasNotifications) {
      setAlternateTick(0);
      return;
    }
    const interval = window.setInterval(() => {
      setAlternateTick((t) => t + 1);
    }, BAY3_ALTERNATE_MS);
    return () => window.clearInterval(interval);
  }, [isActive, sleepReason, hasNotifications]);

  // Determine whether Bay 3 currently shows a Message/Notification or the Sound Equalizer
  const showingMessageInBay3 =
    hasNotifications && (!isRadioActive || alternateTick % 2 === 1);

  const activeMessage: ScreensaverMessageItem | null = useMemo(() => {
    if (!hasNotifications || allNotifications.length === 0) return null;
    const msgIdx = isRadioActive
      ? Math.floor(alternateTick / 2) % allNotifications.length
      : alternateTick % allNotifications.length;
    return allNotifications[msgIdx] || allNotifications[0];
  }, [hasNotifications, allNotifications, isRadioActive, alternateTick]);

  // REAL AUDIO-REACTIVE EQUALIZER LOOP (Driven by Web Audio AnalyserNode FFT from bgAudio!)
  useEffect(() => {
    if (
      !isActive ||
      Boolean(sleepReason) ||
      showingMessageInBay3 ||
      typeof window === "undefined"
    ) {
      if (eqFrameRef.current) cancelAnimationFrame(eqFrameRef.current);
      eqFrameRef.current = null;
      return;
    }

    // If radio isn't playing or reduced motion is enabled, render clean static levels
    if (!isRadioActive || reducedMotion) {
      for (let i = 0; i < EQ_BAR_COUNT; i++) {
        const el = eqBarRefs.current[i];
        if (!el) continue;
        const h = isRadioActive ? 0.24 + ((i * 19) % 52) / 100 : 0.09;
        el.style.transform = `scaleY(${h.toFixed(3)})`;
        el.style.opacity = isRadioActive ? "0.75" : "0.24";
      }
      return;
    }

    let lastSampleAt = 0;
    const minFrameMs = lowPowerMode ? 55 : 22; // ~18fps on low-RAM sticks, ~45fps on normal devices

    const tickEq = (nowMs: number) => {
      if (nowMs - lastSampleAt >= minFrameMs) {
        lastSampleAt = nowMs;
        const { levels } = bgAudio.sampleEqualizerBands(EQ_BAR_COUNT);
        for (let i = 0; i < EQ_BAR_COUNT; i++) {
          const el = eqBarRefs.current[i];
          if (!el) continue;
          const level = levels[i] ?? 0.08;
          el.style.transform = `scaleY(${level.toFixed(3)})`;
          el.style.opacity = level > 0.14 ? "0.96" : "0.52";
        }
      }
      eqFrameRef.current = requestAnimationFrame(tickEq);
    };

    eqFrameRef.current = requestAnimationFrame(tickEq);
    return () => {
      if (eqFrameRef.current) cancelAnimationFrame(eqFrameRef.current);
      eqFrameRef.current = null;
    };
  }, [isActive, sleepReason, isRadioActive, showingMessageInBay3, reducedMotion, lowPowerMode]);

  const updateTimeout = (newMs: number) => {
    setTimeoutMs(normalizeTimeoutMs(newMs));
    saveScreensaverTimeout(newMs);
  };
  void updateTimeout;

  /**
   * Accurate foreground playback detector:
   * - Never false-positives on muted looping wallpaper <video> elements or lobby radio <audio>!
   */
  const isForegroundMediaPlaying = useCallback(() => {
    if (typeof window === "undefined") return false;
    if (document.fullscreenElement) return true;

    const path = (window.location.pathname || "").toLowerCase();
    const isDedicatedPlayerRoute =
      path.includes("/player") ||
      path.includes("/live-player") ||
      path.includes("/watch");

    const videos = document.querySelectorAll("video");
    for (const video of videos) {
      if (video.paused || video.ended || video.readyState <= 2) continue;
      if (video.dataset?.bgAudio === "true" || video.dataset?.wallpaper === "true") {
        continue;
      }
      if (video.getAttribute("aria-hidden") === "true") continue;
      if (video.muted && video.loop) continue;
      const rect = video.getBoundingClientRect();
      if (rect.width < 120 || rect.height < 80) continue;
      return true;
    }

    const iframes = document.querySelectorAll("iframe");
    for (const iframe of iframes) {
      const src = (iframe.src || "").toLowerCase();
      if (!src || src === "about:blank") continue;
      const isStreamEmbed =
        src.includes("vidsrc") ||
        src.includes("youtube.com/embed") ||
        src.includes("youtube-nocookie.com/embed") ||
        src.includes("player") ||
        src.includes("embed");
      if (!isStreamEmbed && !isDedicatedPlayerRoute) continue;

      const style = window.getComputedStyle(iframe);
      if (
        style.display === "none" ||
        style.visibility === "hidden" ||
        parseFloat(style.opacity || "1") < 0.05
      ) {
        continue;
      }
      const rect = iframe.getBoundingClientRect();
      if (rect.width >= 160 && rect.height >= 100) {
        return true;
      }
    }

    return false;
  }, []);

  // Drift-proof Idle Monitor: Date.now() delta checked every 2s + visibilitychange wake check
  useEffect(() => {
    if (typeof window === "undefined") return;

    const wakeOrReset = () => {
      const now = Date.now();
      if (isActiveRef.current) {
        if (now - activatedAtRef.current < 650) return;
        dismissScreensaver();
        return;
      }
      lastActivityAtRef.current = now;
    };

    const handlePointerMove = (e: MouseEvent) => {
      const prev = lastPointerRef.current;
      const dx = Math.abs(e.clientX - prev.x);
      const dy = Math.abs(e.clientY - prev.y);
      if (prev.x !== -1 && dx < 8 && dy < 8) return;
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
      wakeOrReset();
    };

    const handleScroll = () => {
      const curY = window.scrollY || document.documentElement.scrollTop || 0;
      if (Math.abs(curY - lastScrollYRef.current) < 12) return;
      lastScrollYRef.current = curY;
      wakeOrReset();
    };

    const directEvents: (keyof WindowEventMap)[] = [
      "pointerdown",
      "touchstart",
      "keydown",
      "wheel",
      "click",
    ];

    directEvents.forEach((evt) => {
      window.addEventListener(evt, wakeOrReset, { passive: true, capture: true });
    });
    window.addEventListener("mousemove", handlePointerMove, { passive: true });
    window.addEventListener("scroll", handleScroll, { passive: true });

    const checkIdle = () => {
      if (isActiveRef.current) return;
      if (!timeoutMs || timeoutMs <= 0) return;
      if (document.hidden) return;

      const elapsed = Date.now() - lastActivityAtRef.current;
      if (elapsed >= timeoutMs) {
        if (!isForegroundMediaPlaying()) {
          activateScreensaver(null);
        } else {
          lastActivityAtRef.current = Date.now();
        }
      }
    };

    const handleVisibility = () => {
      if (!document.hidden) {
        checkIdle();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    const heartbeat = window.setInterval(checkIdle, 2000);

    return () => {
      window.clearInterval(heartbeat);
      document.removeEventListener("visibilitychange", handleVisibility);
      directEvents.forEach((evt) => {
        window.removeEventListener(evt, wakeOrReset, { capture: true } as EventListenerOptions);
      });
      window.removeEventListener("mousemove", handlePointerMove);
      window.removeEventListener("scroll", handleScroll);
    };
  }, [timeoutMs, isForegroundMediaPlaying, activateScreensaver, dismissScreensaver]);

  // Burn-in-safe movement loop (Caches card dimensions — zero 60fps reflow!)
  useEffect(() => {
    if (!isActive || typeof window === "undefined") {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      return;
    }

    const updateCachedDims = () => {
      const w =
        logoRef.current?.offsetWidth ||
        Math.min(480, Math.round(window.innerWidth * 0.88));
      const h =
        logoRef.current?.offsetHeight || Math.round((w * 9) / 16) + 24;
      cardDimRef.current = { w, h };
    };

    const placeRandomly = () => {
      updateCachedDims();
      const { w, h } = cardDimRef.current;
      const maxX = Math.max(12, window.innerWidth - w - 12);
      const maxY = Math.max(12, window.innerHeight - h - 12);
      posRef.current = {
        x: Math.round(12 + Math.random() * Math.max(0, maxX - 12)),
        y: Math.round(12 + Math.random() * Math.max(0, maxY - 12)),
      };
      if (logoRef.current) {
        logoRef.current.style.transform = `translate3d(${posRef.current.x}px, ${posRef.current.y}px, 0)`;
      }
    };

    placeRandomly();
    window.addEventListener("resize", updateCachedDims, { passive: true });

    if (lowPowerMode) {
      const jumpInterval = window.setInterval(placeRandomly, 8000);
      return () => {
        window.clearInterval(jumpInterval);
        window.removeEventListener("resize", updateCachedDims);
      };
    }

    const angle = Math.random() * Math.PI * 2;
    const speed = 0.55;
    velRef.current = {
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
    };

    const animate = () => {
      if (!logoRef.current) return;
      const { w, h } = cardDimRef.current;

      posRef.current.x += velRef.current.vx;
      posRef.current.y += velRef.current.vy;

      const maxX = Math.max(8, window.innerWidth - w - 8);
      const maxY = Math.max(8, window.innerHeight - h - 8);

      if (posRef.current.x <= 8) {
        posRef.current.x = 8;
        velRef.current.vx = Math.abs(velRef.current.vx);
      } else if (posRef.current.x >= maxX) {
        posRef.current.x = maxX;
        velRef.current.vx = -Math.abs(velRef.current.vx);
      }

      if (posRef.current.y <= 8) {
        posRef.current.y = 8;
        velRef.current.vy = Math.abs(velRef.current.vy);
      } else if (posRef.current.y >= maxY) {
        posRef.current.y = maxY;
        velRef.current.vy = -Math.abs(velRef.current.vy);
      }

      logoRef.current.style.transform = `translate3d(${posRef.current.x}px, ${posRef.current.y}px, 0)`;
      animFrameRef.current = requestAnimationFrame(animate);
    };

    animFrameRef.current = requestAnimationFrame(animate);

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      window.removeEventListener("resize", updateCachedDims);
    };
  }, [isActive, lowPowerMode]);

  const accentText = useMemo(() => {
    switch (appTheme) {
      case "red":
        return "text-red-300";
      case "midnight":
        return "text-sky-300";
      case "emerald":
        return "text-emerald-300";
      case "amber":
        return "text-amber-300";
      case "cyan":
        return "text-cyan-300";
      case "violet":
      default:
        return "text-violet-300";
    }
  }, [appTheme]);

  if (!isActive) return null;

  return (
    <div
      data-theme={appTheme}
      className="rabtv-ss-root rabtv-vidsrc-protected fixed inset-0 z-[99999] bg-black overflow-hidden cursor-none select-none"
      onClick={dismissScreensaver}
      onKeyDown={dismissScreensaver}
    >
      <style>{SCREENSAVER_STYLES}</style>

      {/* Non-Interactive Floating 16:9 Armored Card */}
      <div
        ref={logoRef}
        className="absolute pointer-events-none flex flex-col items-center"
        style={{
          width: "min(480px, 88vw)",
          willChange: "transform",
        }}
      >
        <div className="rabtv-ss-card-frame relative w-full aspect-video rounded-2xl overflow-hidden bg-black shadow-[0_0_40px_rgba(0,0,0,0.95)]">
          <img
            src={sleepReason ? IMG_SCREENSAVER_SLEEP : IMG_SCREENSAVER_CARD}
            alt="RABBiT TV Screensaver"
            className="absolute inset-0 w-full h-full object-fill select-none"
          />

          {sleepReason ? (
            /* SLEEP TIMER LAYOUT (Right 60% Dark Bay) */
            <div
              className="absolute flex flex-col items-center justify-center text-center px-3 gap-1"
              style={{
                left: "43%",
                right: "8%",
                top: "16%",
                bottom: "16%",
              }}
            >
              <span className="rabtv-ss-clock-line font-mono font-black text-amber-200 drop-shadow-[0_2px_10px_rgba(245,158,11,0.5)]">
                {clockText}
              </span>
              <span className="rabtv-ss-date-line font-extrabold uppercase text-amber-100/90">
                {dateText}
              </span>
              <span className="text-[9px] sm:text-[11px] font-extrabold uppercase tracking-[0.18em] text-amber-300/90 mt-0.5">
                🌙 {sleepReason}
              </span>
            </div>
          ) : (
            /* 3-BAY HUD: SINGLE-LINE CLOCK + DATE / TICKER / AUDIO-REACTIVE EQ OR MESSAGES */
            <>
              {/* BAY 1 (TOP): Single-Line Digital Clock + Crisp Full Date */}
              <div
                className="absolute flex flex-col items-center justify-center px-2 overflow-hidden gap-0.5"
                style={{
                  left: "51.5%",
                  right: "10.5%",
                  top: "17.5%",
                  height: "23%",
                }}
              >
                <span className="rabtv-ss-clock-line font-mono font-black text-white drop-shadow-[0_0_12px_rgba(34,211,238,0.55)]">
                  {clockText}
                </span>
                <span className="rabtv-ss-date-line font-extrabold uppercase text-cyan-200/95 truncate max-w-full drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                  {dateText}
                </span>
              </div>

              {/* BAY 2 (MIDDLE): Live Radio Station OR Active Notification Header */}
              <div
                className="absolute flex items-center justify-center px-2.5 overflow-hidden"
                style={{
                  left: "51.5%",
                  right: "10.5%",
                  top: "44.5%",
                  height: "10.5%",
                }}
              >
                <span
                  className={`rabtv-ss-ticker-line font-black uppercase tracking-wider truncate ${
                    showingMessageInBay3 && activeMessage
                      ? "text-amber-300"
                      : isRadioActive
                        ? accentText
                        : "text-zinc-500"
                  }`}
                >
                  {showingMessageInBay3 && activeMessage
                    ? activeMessage.badge
                    : isRadioActive
                      ? `🎵 ${currentStationName}`
                      : "LOBBY RADIO STANDBY"}
                </span>
              </div>

              {/* BAY 3 (BOTTOM): Real Audio-Reactive Equalizer OR User Message / Notification */}
              <div
                className="absolute overflow-hidden"
                style={{
                  left: "51.5%",
                  right: "10.5%",
                  top: "59.5%",
                  height: "24%",
                }}
              >
                {showingMessageInBay3 && activeMessage ? (
                  <div
                    key={activeMessage.id}
                    className="rabtv-ss-swap-in w-full h-full flex flex-col items-center justify-center text-center px-2.5 py-1 gap-0.5"
                  >
                    <span className="rabtv-ss-msg-title font-black text-white truncate max-w-full">
                      {activeMessage.title}
                    </span>
                    <span className="rabtv-ss-msg-body font-semibold text-zinc-200 line-clamp-2 max-w-full">
                      {activeMessage.body}
                    </span>
                  </div>
                ) : (
                  <div className="rabtv-ss-swap-in w-full h-full flex items-end justify-between gap-[3px] px-2.5 py-2">
                    {Array.from({ length: EQ_BAR_COUNT }).map((_, idx) => (
                      <span
                        key={idx}
                        ref={(el) => {
                          eqBarRefs.current[idx] = el;
                        }}
                        className="rabtv-ss-eq-bar"
                        style={{
                          transform: "scaleY(0.1)",
                          opacity: isRadioActive ? 0.72 : 0.24,
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        <span className="mt-1.5 text-[9px] font-bold uppercase tracking-widest text-zinc-600">
          Tap or press any key to wake
        </span>
      </div>
    </div>
  );
}