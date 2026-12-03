// src/lib/remote-media-controller.ts
/**
 * ============================================================================
 * RABBiT TV — UNIVERSAL REMOTE, GAMEPAD, iOS MEDIA SESSION & SMART BACK ENGINE
 * ============================================================================
 * Unifies hardware & software controls across EVERY device:
 *  - Android TV / Google TV / Fire TV / Samsung Tizen / LG webOS / CEC Remotes
 *  - PlayStation (DualSense / DualShock) & Xbox (One / Series X|S) Controllers
 *  - iPhone / iPad / Apple TV (Media Session API + on-screen Back & Media Bar)
 *  - PC / Mac Keyboards & Bluetooth Media Remotes
 *
 * Features:
 *  1. Referring-Page History Stack & State Preservation:
 *       - Records every visited route + scroll position in sessionStorage
 *       - Pressing Back/Return closes top modal -> exits fullscreen -> returns
 *         to the EXACT referring page with all previous selections intact
 *         (e.g., Home + Disney+ + Action + Page 2 + exact scroll position!)
 *  2. Full Remote Media Action Dispatch (No More Trapped Playback Loops!):
 *       - Play, Pause, Play/Pause, Stop, Fast-Forward (+15s), Rewind (-15s),
 *         Next/Prev Channel or Track, Mute, Volume Up/Down, Fullscreen
 *       - Controls BOTH native HTML5 <video> elements AND cross-origin movie
 *         <iframe> players (VidSrc, VidLink, SuperEmbed, Embed.su, JWPlayer,
 *         Plyr, Player.js, etc.), plus auto-launches Watch/Play on /details
 *       - Pressing Stop cleanly stops playback, exits fullscreen, breaks any
 *         iframe focus trap, and returns to the referring page.
 */

import { isLikelyMoviePlayerIframe } from "@/lib/endless-movie-engine";

export const REMOTE_MEDIA_ACTION_EVENT = "rabtv_remote_media_action";
export const REMOTE_HUD_FEEDBACK_EVENT = "rabtv_remote_hud_feedback";
export const REMOTE_NAV_STACK_UPDATED_EVENT = "rabtv_remote_nav_stack_updated";

const NAV_STACK_KEY = "rabtv_nav_referrer_stack_v1";
const ROUTE_SCROLL_KEY = "rabtv_route_scroll_map_v1";
const BACK_RESTORE_FLAG_KEY = "rabtv_back_restore_flag_v1";

export type RemoteMediaActionType =
  | "play"
  | "pause"
  | "toggle"
  | "stop"
  | "ff"
  | "rw"
  | "next"
  | "prev"
  | "mute"
  | "volup"
  | "voldown"
  | "fullscreen"
  | "back";

export interface RemoteMediaActionDetail {
  action: RemoteMediaActionType;
  seekSeconds?: number;
  source: "remote" | "gamepad" | "mediasession" | "ui";
  handledByListener?: boolean;
}

export interface RemoteHudFeedback {
  id: number;
  icon: string;
  label: string;
  sublabel?: string;
}

export interface NavStackEntry {
  url: string;
  pathname: string;
  label: string;
  ts: number;
}

// ----------------------------------------------------------------------------
// 1. REFERRING-PAGE NAVIGATION STACK & SCROLL RESTORATION
// ----------------------------------------------------------------------------

function deriveRouteLabel(pathname: string, searchStr = ""): string {
  const sp = new URLSearchParams(searchStr || "");
  if (pathname === "/" || pathname === "") {
    const tab = sp.get("tab");
    return tab ? tab : "Home";
  }
  if (pathname.startsWith("/live-tv")) {
    return sp.get("view") === "sports" ? "Live Sports" : "Live TV";
  }
  if (pathname.startsWith("/live-player")) return "Live Player";
  if (pathname.startsWith("/details")) return "Details";
  if (pathname.startsWith("/search")) return "Search";
  if (pathname.startsWith("/watch-history")) return "Watch History";
  if (pathname.startsWith("/community")) return "Movie Club";
  if (pathname.startsWith("/player") || pathname.startsWith("/watch")) return "Player";
  return "Previous Page";
}

export function getNavReferrerStack(): NavStackEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = sessionStorage.getItem(NAV_STACK_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveNavReferrerStack(stack: NavStackEntry[]): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(NAV_STACK_KEY, JSON.stringify(stack.slice(-30)));
    window.dispatchEvent(new Event(REMOTE_NAV_STACK_UPDATED_EVENT));
  } catch {
    // ignore storage quota errors
  }
}

export function recordRouteVisit(pathname: string, searchStr = ""): void {
  if (typeof window === "undefined") return;
  const normalizedSearch = searchStr
    ? searchStr.startsWith("?")
      ? searchStr
      : `?${searchStr}`
    : "";
  const fullUrl = `${pathname}${normalizedSearch}`;
  const stack = getNavReferrerStack();
  const top = stack[stack.length - 1];

  if (top && top.url === fullUrl) return;

  // If user just went back to the previous entry in our stack, pop rather than duplicate
  if (stack.length >= 2 && stack[stack.length - 2].url === fullUrl) {
    stack.pop();
    saveNavReferrerStack(stack);
    return;
  }

  stack.push({
    url: fullUrl,
    pathname,
    label: deriveRouteLabel(pathname, normalizedSearch),
    ts: Date.now(),
  });
  saveNavReferrerStack(stack);
}

export function getReferrerEntry(currentPathname?: string): NavStackEntry | null {
  const stack = getNavReferrerStack();
  if (stack.length >= 2) {
    return stack[stack.length - 2];
  }
  if (currentPathname && currentPathname !== "/") {
    return {
      url: "/",
      pathname: "/",
      label: "Home",
      ts: Date.now(),
    };
  }
  return null;
}

export function saveRouteScrollPosition(routeKey: string, scrollY?: number): void {
  if (typeof window === "undefined") return;
  try {
    const raw = sessionStorage.getItem(ROUTE_SCROLL_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    map[routeKey] = Math.max(0, Math.round(scrollY ?? window.scrollY ?? 0));
    sessionStorage.setItem(ROUTE_SCROLL_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function getSavedRouteScrollPosition(routeKey: string): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = sessionStorage.getItem(ROUTE_SCROLL_KEY);
    if (!raw) return 0;
    const map = JSON.parse(raw) as Record<string, number>;
    return Number(map[routeKey]) || 0;
  } catch {
    return 0;
  }
}

export function markBackRestorePending(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(BACK_RESTORE_FLAG_KEY, String(Date.now()));
  } catch {
    // ignore
  }
}

export function isBackRestorePending(maxAgeMs = 10_000): boolean {
  if (typeof window === "undefined") return false;
  try {
    const ts = Number(sessionStorage.getItem(BACK_RESTORE_FLAG_KEY) || 0);
    return ts > 0 && Date.now() - ts < maxAgeMs;
  } catch {
    return false;
  }
}

export function clearBackRestorePending(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(BACK_RESTORE_FLAG_KEY);
  } catch {
    // ignore
  }
}

// ----------------------------------------------------------------------------
// 2. VISUAL HUD FEEDBACK DISPATCHER
// ----------------------------------------------------------------------------

let hudSeq = 1;

export function emitRemoteHudFeedback(
  icon: string,
  label: string,
  sublabel?: string
): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<RemoteHudFeedback>(REMOTE_HUD_FEEDBACK_EVENT, {
      detail: { id: hudSeq++, icon, label, sublabel },
    })
  );
}

// ----------------------------------------------------------------------------
// 3. MODAL / FULLSCREEN / BACK BUTTON RESOLUTION
// ----------------------------------------------------------------------------

function tryCloseTopmostModal(): boolean {
  if (typeof document === "undefined") return false;
  const dialogs = Array.from(
    document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')
  ).filter((el) => {
    const st = window.getComputedStyle(el);
    return st.display !== "none" && st.visibility !== "hidden" && st.opacity !== "0";
  });

  if (dialogs.length === 0) return false;
  const topDialog = dialogs[dialogs.length - 1];

  // Try explicit close button inside the topmost modal first
  const closeBtn = topDialog.querySelector<HTMLElement>(
    'button[aria-label*="Close" i], button[aria-label*="Dismiss" i], button[title*="Close" i]'
  );
  if (closeBtn) {
    closeBtn.click();
    return true;
  }

  // Fallback: look for a visible "✕" button inside the modal
  const xBtn = Array.from(topDialog.querySelectorAll<HTMLElement>("button")).find(
    (b) => (b.textContent || "").trim() === "✕"
  );
  if (xBtn) {
    xBtn.click();
    return true;
  }

  return false;
}

export type AppNavigateHrefFn = (href: string) => void;

let registeredNavigateHref: AppNavigateHrefFn | null = null;

export function registerRemoteNavigateHandler(fn: AppNavigateHrefFn | null): void {
  registeredNavigateHref = fn;
}

/**
 * Smart Universal Back / Return Action:
 *  1. Closes topmost open modal/overlay if present
 *  2. Exits fullscreen if active
 *  3. Returns to the exact referring page (preserving all prior selections & scroll)
 *  4. Only minimizes Android app if already at root `/` with nothing to pop
 */
export function performSmartBackNavigation(options?: {
  skipModalCheck?: boolean;
  skipFullscreenExit?: boolean;
  silentHud?: boolean;
}): boolean {
  if (typeof window === "undefined") return false;

  // Step 1: Close topmost modal/overlay cleanly
  if (!options?.skipModalCheck && tryCloseTopmostModal()) {
    if (!options?.silentHud) emitRemoteHudFeedback("✕", "Closed");
    return true;
  }

  // Step 2: Exit fullscreen cleanly first
  const fsEl =
    document.fullscreenElement || (document as any).webkitFullscreenElement;
  if (!options?.skipFullscreenExit && fsEl) {
    try {
      if (document.exitFullscreen) void document.exitFullscreen();
      else if ((document as any).webkitExitFullscreen) {
        (document as any).webkitExitFullscreen();
      }
    } catch {
      // ignore
    }
    if (!options?.silentHud) emitRemoteHudFeedback("⤢", "Exited Fullscreen");
    return true;
  }

  // Step 3: Release any iframe focus trap cleanly
  try {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  } catch {
    // ignore
  }

  const currentPath = window.location.pathname || "/";
  const stack = getNavReferrerStack();

  // Step 4: Navigate cleanly to exact referring page
  if (stack.length >= 2) {
    const prevEntry = stack[stack.length - 2];
    const nextStack = stack.slice(0, -1);
    saveNavReferrerStack(nextStack);
    markBackRestorePending();

    if (!options?.silentHud) {
      emitRemoteHudFeedback("←", `Back to ${prevEntry.label}`);
    }

    if (registeredNavigateHref) {
      registeredNavigateHref(prevEntry.url);
    } else if (window.history.length > 1) {
      window.history.back();
    } else {
      window.location.assign(prevEntry.url);
    }
    return true;
  }

  // Fallback if user landed directly on a sub-page (e.g., deep link to /details)
  if (currentPath !== "/") {
    markBackRestorePending();
    if (!options?.silentHud) emitRemoteHudFeedback("←", "Back to Home");
    if (registeredNavigateHref) {
      registeredNavigateHref("/");
    } else {
      window.location.assign("/");
    }
    return true;
  }

  // Already on Home with no open modals — minimize on Capacitor Android if available
  const capApp = (window as any).Capacitor?.Plugins?.App;
  if (capApp?.minimizeApp) {
    try {
      void capApp.minimizeApp();
      return true;
    } catch {
      // ignore
    }
  }

  return false;
}

// ----------------------------------------------------------------------------
// 4. UNIVERSAL MEDIA COMMAND EXECUTOR (NATIVE <video> + CROSS-ORIGIN <iframe>)
// ----------------------------------------------------------------------------

let lastIframePlayState: "playing" | "paused" = "playing";

function findActiveVideoElement(): HTMLVideoElement | null {
  if (typeof document === "undefined") return null;
  const videos = Array.from(document.querySelectorAll<HTMLVideoElement>("video"));
  if (videos.length === 0) return null;
  // Prefer visible, largest video element
  const visible = videos
    .map((v) => ({ v, rect: v.getBoundingClientRect() }))
    .filter(({ rect }) => rect.width > 80 && rect.height > 60)
    .sort((a, b) => b.rect.width * b.rect.height - a.rect.width * a.rect.height);
  return visible[0]?.v || videos[0] || null;
}

function findActiveMovieIframe(): HTMLIFrameElement | null {
  if (typeof document === "undefined") return null;
  const iframes = Array.from(document.querySelectorAll<HTMLIFrameElement>("iframe")).filter(
    (f) => isLikelyMoviePlayerIframe(f)
  );
  if (iframes.length === 0) return null;
  iframes.sort((a, b) => {
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    return rb.width * rb.height - ra.width * ra.height;
  });
  return iframes[0] || null;
}

function sendCrossOriginIframeMediaCommands(
  iframe: HTMLIFrameElement,
  action: RemoteMediaActionType,
  seekSeconds = 15
): void {
  const win = iframe.contentWindow;
  if (!win) return;

  const payloads: unknown[] = [];

  if (action === "play") {
    payloads.push(
      { type: "play" },
      { event: "play" },
      { method: "play" },
      { action: "play" },
      { event: "command", func: "playVideo", args: [] },
      { type: "unmute" },
      { method: "setMuted", value: false }
    );
  } else if (action === "pause") {
    payloads.push(
      { type: "pause" },
      { event: "pause" },
      { method: "pause" },
      { action: "pause" },
      { event: "command", func: "pauseVideo", args: [] }
    );
  } else if (action === "stop") {
    payloads.push(
      { type: "stop" },
      { event: "stop" },
      { method: "stop" },
      { type: "pause" },
      { event: "pause" },
      { method: "pause" },
      { event: "command", func: "stopVideo", args: [] }
    );
  } else if (action === "ff" || action === "rw") {
    const delta = action === "ff" ? Math.abs(seekSeconds) : -Math.abs(seekSeconds);
    payloads.push(
      { type: "seekBy", value: delta },
      { event: "seekBy", delta },
      { method: "seekBy", value: delta },
      { action: action === "ff" ? "forward" : "rewind", seconds: Math.abs(delta) }
    );
  } else if (action === "mute") {
    payloads.push(
      { type: "toggleMute" },
      { method: "toggleMute" },
      { event: "mute" }
    );
  }

  for (const msg of payloads) {
    try {
      win.postMessage(msg, "*");
    } catch {
      // ignore cross-origin restrictions
    }
  }
}

function tryClickOnPageWatchPlayButton(): boolean {
  if (typeof document === "undefined") return false;
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>("button, a[role='button'], a")
  );
  const hit = candidates.find((el) => {
    if (
      el.closest("[data-rabtv-remote-ui='true']") ||
      el.closest("[data-rabtv-endless-ui='true']")
    ) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const txt = (el.textContent || "").replace(/\s+/g, " ").trim();
    return /^(?:▶\s*)?(?:watch\s*now|play\s*movie|play\s*now|play\s*episode|stream\s*now|watch\s*movie|watch\s*full\s*title)$/i.test(
      txt
    );
  });
  if (hit) {
    hit.click();
    return true;
  }
  return false;
}

export function isOnMediaPlaybackRoute(pathname?: string): boolean {
  const p = pathname ?? (typeof window !== "undefined" ? window.location.pathname : "");
  return (
    p.startsWith("/details") ||
    p.startsWith("/player") ||
    p.startsWith("/watch") ||
    p.startsWith("/live-player")
  );
}

/**
 * Executes a universal remote/gamepad media command across native <video>,
 * cross-origin <iframe> players, Live TV Player, and EndlessMovieOverlay!
 */
export function dispatchRemoteMediaAction(
  action: RemoteMediaActionType,
  options?: { seekSeconds?: number; source?: RemoteMediaActionDetail["source"] }
): boolean {
  if (typeof window === "undefined") return false;
  const seekSeconds = options?.seekSeconds ?? 15;
  const source = options?.source ?? "remote";

  if (action === "back") {
    return performSmartBackNavigation();
  }

  // 1. Broadcast to any route-specific handler (live-player.tsx, EndlessMovieOverlay.tsx)
  const detail: RemoteMediaActionDetail = {
    action,
    seekSeconds,
    source,
    handledByListener: false,
  };
  window.dispatchEvent(
    new CustomEvent<RemoteMediaActionDetail>(REMOTE_MEDIA_ACTION_EVENT, { detail })
  );
  if (detail.handledByListener) {
    return true;
  }

  const video = findActiveVideoElement();
  const iframe = findActiveMovieIframe();

  // 2. STOP — Always guarantees user escapes playback & returns cleanly (NO LOOPS!)
  if (action === "stop") {
    if (video) {
      try {
        video.pause();
        if (Number.isFinite(video.duration) && video.duration > 0) {
          video.currentTime = 0;
        }
      } catch {
        // ignore
      }
    }
    if (iframe) {
      sendCrossOriginIframeMediaCommands(iframe, "stop");
      lastIframePlayState = "paused";
      try {
        // Detach audio/video immediately so stopped movie never keeps playing in background
        iframe.setAttribute("src", "about:blank");
      } catch {
        // ignore
      }
    }
    // Exit fullscreen if active
    const fsEl =
      document.fullscreenElement || (document as any).webkitFullscreenElement;
    if (fsEl) {
      try {
        if (document.exitFullscreen) void document.exitFullscreen();
        else if ((document as any).webkitExitFullscreen) {
          (document as any).webkitExitFullscreen();
        }
      } catch {
        // ignore
      }
    }
    emitRemoteHudFeedback("⏹", "Playback Stopped");
    if (isOnMediaPlaybackRoute()) {
      performSmartBackNavigation({
        skipModalCheck: true,
        skipFullscreenExit: true,
        silentHud: true,
      });
    }
    return true;
  }

  // 3. PLAY / PAUSE / TOGGLE
  if (action === "play" || action === "pause" || action === "toggle") {
    if (video) {
      const shouldPlay =
        action === "play" ? true : action === "pause" ? false : video.paused;
      try {
        if (shouldPlay) {
          video.muted = false;
          if (video.volume === 0) video.volume = 1;
          void video.play().catch(() => {});
          emitRemoteHudFeedback("▶", "Playing");
        } else {
          video.pause();
          emitRemoteHudFeedback("⏸", "Paused");
        }
      } catch {
        // ignore
      }
      return true;
    }

    if (iframe) {
      const nextState: "playing" | "paused" =
        action === "play"
          ? "playing"
          : action === "pause"
            ? "paused"
            : lastIframePlayState === "playing"
              ? "paused"
              : "playing";
      lastIframePlayState = nextState;
      sendCrossOriginIframeMediaCommands(
        iframe,
        nextState === "playing" ? "play" : "pause"
      );
      // Also notify EndlessMovieOverlay so buffered runtime counter stays synced!
      window.postMessage(
        { type: "PLAYER_EVENT", data: { event: nextState === "playing" ? "play" : "pause" } },
        "*"
      );
      emitRemoteHudFeedback(
        nextState === "playing" ? "▶" : "⏸",
        nextState === "playing" ? "Play Signal Sent" : "Pause Signal Sent"
      );
      return true;
    }

    // No video/iframe yet (e.g., on /details before Watch Now is clicked) -> auto-click Play!
    if ((action === "play" || action === "toggle") && tryClickOnPageWatchPlayButton()) {
      emitRemoteHudFeedback("▶", "Starting Playback");
      return true;
    }

    return false;
  }

  // 4. FAST-FORWARD / REWIND (±15s)
  if (action === "ff" || action === "rw") {
    const delta = action === "ff" ? seekSeconds : -seekSeconds;
    if (video) {
      try {
        const dur = Number.isFinite(video.duration) ? video.duration : Infinity;
        video.currentTime = Math.max(0, Math.min(dur, (video.currentTime || 0) + delta));
      } catch {
        // ignore
      }
      emitRemoteHudFeedback(
        action === "ff" ? "⏩" : "⏪",
        action === "ff" ? `+${seekSeconds}s` : `-${seekSeconds}s`
      );
      return true;
    }
    if (iframe) {
      sendCrossOriginIframeMediaCommands(iframe, action, seekSeconds);
      emitRemoteHudFeedback(
        action === "ff" ? "⏩" : "⏪",
        action === "ff" ? `Forward +${seekSeconds}s` : `Rewind -${seekSeconds}s`
      );
      return true;
    }
    return false;
  }

  // 5. MUTE / VOLUME
  if (action === "mute") {
    if (video) {
      video.muted = !video.muted;
      emitRemoteHudFeedback(video.muted ? "🔇" : "🔊", video.muted ? "Muted" : "Unmuted");
      return true;
    }
    if (iframe) {
      sendCrossOriginIframeMediaCommands(iframe, "mute");
      emitRemoteHudFeedback("🔇", "Mute Toggle Sent");
      return true;
    }
    return false;
  }

  if (action === "volup" || action === "voldown") {
    if (video) {
      const step = action === "volup" ? 0.1 : -0.1;
      const nextVol = Math.max(0, Math.min(1, Number(((video.volume ?? 1) + step).toFixed(2))));
      video.volume = nextVol;
      video.muted = nextVol === 0;
      emitRemoteHudFeedback(
        nextVol === 0 ? "🔇" : "🔊",
        `Volume ${Math.round(nextVol * 100)}%`
      );
      return true;
    }
    return false;
  }

  // 6. FULLSCREEN TOGGLE
  if (action === "fullscreen") {
    const fsEl =
      document.fullscreenElement || (document as any).webkitFullscreenElement;
    if (fsEl) {
      try {
        if (document.exitFullscreen) void document.exitFullscreen();
        else if ((document as any).webkitExitFullscreen) {
          (document as any).webkitExitFullscreen();
        }
        emitRemoteHudFeedback("⤢", "Exit Fullscreen");
      } catch {
        // ignore
      }
      return true;
    }
    const target: HTMLElement | null =
      (video?.parentElement as HTMLElement | null) ||
      (iframe?.parentElement as HTMLElement | null) ||
      video ||
      iframe;
    if (target) {
      try {
        if (target.requestFullscreen) void target.requestFullscreen();
        else if ((target as any).webkitRequestFullscreen) {
          (target as any).webkitRequestFullscreen();
        } else if (video && (video as any).webkitEnterFullscreen) {
          // iPhone Safari native fullscreen video
          (video as any).webkitEnterFullscreen();
        }
        emitRemoteHudFeedback("⛶", "Fullscreen");
        return true;
      } catch {
        // ignore
      }
    }
    return false;
  }

  return false;
}

// ----------------------------------------------------------------------------
// 5. HARDWARE KEYBOARD / TV REMOTE + PLAYSTATION/XBOX GAMEPAD + iOS MEDIASESSION
// ----------------------------------------------------------------------------

function isTypingElement(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = (el.tagName || "").toLowerCase();
  return (
    tag === "input" ||
    tag === "textarea" ||
    tag === "select" ||
    Boolean(el.isContentEditable)
  );
}

/**
 * Installs global listeners for:
 *  - TV Remotes (Android TV, Google TV, Fire TV, Samsung Tizen, LG webOS, IR/CEC)
 *  - Native Capacitor Android Hardware Back Button (works even inside iframes!)
 *  - PlayStation (DualShock/DualSense) & Xbox (One/Series) Gamepads
 *  - iPhone / iPad / Apple TV / Bluetooth Media Session API
 */
export function initGlobalRemoteMediaController(): () => void {
  if (typeof window === "undefined") return () => {};

  const onKeyDown = (e: KeyboardEvent) => {
    const key = e.key || "";
    const code = e.code || "";
    const kc = e.keyCode || e.which || 0;
    const typing = isTypingElement(e.target);

    // 1. Hardware Back / Return Keys (Samsung 10009, LG webOS 461, Android 4, BrowserBack, Escape, Backspace)
    const isBackKey =
      key === "BrowserBack" ||
      key === "GoBack" ||
      key === "XF86Back" ||
      key === "AppSwitch" ||
      kc === 461 || // LG webOS Back
      kc === 10009 || // Samsung Tizen Return
      kc === 4 || // Android Hardware Back
      (e.altKey && key === "ArrowLeft") ||
      (e.metaKey && key === "[") ||
      (!typing && key === "Backspace") ||
      (!typing && key === "Escape");

    if (isBackKey) {
      // Allow Escape inside custom inputs to blur them first
      if (typing && key === "Escape") {
        (e.target as HTMLElement)?.blur();
        return;
      }
      // On Home with no modals and no fullscreen, don't hijack Escape
      const hasDialog = Boolean(
        document.querySelector('[role="dialog"][aria-modal="true"]')
      );
      const hasFs = Boolean(
        document.fullscreenElement || (document as any).webkitFullscreenElement
      );
      if (
        !hasDialog &&
        !hasFs &&
        window.location.pathname === "/" &&
        key === "Escape"
      ) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      performSmartBackNavigation();
      return;
    }

    if (typing) return;

    // 2. Dedicated Remote Media Buttons (Work on EVERY page!)
    if (key === "MediaPlay" || key === "Play" || kc === 415 || kc === 126 || kc === 250) {
      e.preventDefault();
      e.stopPropagation();
      dispatchRemoteMediaAction("play", { source: "remote" });
      return;
    }
    if (key === "MediaPause" || key === "Pause" || kc === 19 || kc === 127) {
      e.preventDefault();
      e.stopPropagation();
      dispatchRemoteMediaAction("pause", { source: "remote" });
      return;
    }
    if (key === "MediaPlayPause" || kc === 179 || kc === 85) {
      e.preventDefault();
      e.stopPropagation();
      dispatchRemoteMediaAction("toggle", { source: "remote" });
      return;
    }
    if (key === "MediaStop" || key === "Stop" || kc === 413 || kc === 86 || kc === 178) {
      e.preventDefault();
      e.stopPropagation();
      dispatchRemoteMediaAction("stop", { source: "remote" });
      return;
    }
    if (
      key === "MediaFastForward" ||
      key === "FastFwd" ||
      kc === 417 ||
      kc === 228 ||
      kc === 90
    ) {
      e.preventDefault();
      e.stopPropagation();
      dispatchRemoteMediaAction("ff", { seekSeconds: 15, source: "remote" });
      return;
    }
    if (key === "MediaRewind" || key === "Rewind" || kc === 412 || kc === 227 || kc === 89) {
      e.preventDefault();
      e.stopPropagation();
      dispatchRemoteMediaAction("rw", { seekSeconds: 15, source: "remote" });
      return;
    }
    if (key === "MediaTrackNext" || key === "ChannelUp" || kc === 176 || kc === 87 || kc === 427) {
      e.preventDefault();
      dispatchRemoteMediaAction("next", { source: "remote" });
      return;
    }
    if (
      key === "MediaTrackPrevious" ||
      key === "ChannelDown" ||
      kc === 177 ||
      kc === 88 ||
      kc === 428
    ) {
      e.preventDefault();
      dispatchRemoteMediaAction("prev", { source: "remote" });
      return;
    }
    if (key === "AudioVolumeMute" || kc === 173) {
      dispatchRemoteMediaAction("mute", { source: "remote" });
      return;
    }

    // 3. Standard Media Keyboard Shortcuts when on a Movie/Player Route
    if (isOnMediaPlaybackRoute()) {
      if (key === "k" || key === "K" || (code === "Space" && document.activeElement?.tagName !== "BUTTON" && document.activeElement?.tagName !== "A")) {
        e.preventDefault();
        dispatchRemoteMediaAction("toggle", { source: "remote" });
        return;
      }
      if (key === "l" || key === "L") {
        e.preventDefault();
        dispatchRemoteMediaAction("ff", { seekSeconds: 15, source: "remote" });
        return;
      }
      if (key === "j" || key === "J") {
        e.preventDefault();
        dispatchRemoteMediaAction("rw", { seekSeconds: 15, source: "remote" });
        return;
      }
      if (key === "f" || key === "F") {
        e.preventDefault();
        dispatchRemoteMediaAction("fullscreen", { source: "remote" });
        return;
      }
      if (key === "m" || key === "M") {
        e.preventDefault();
        dispatchRemoteMediaAction("mute", { source: "remote" });
        return;
      }
    }
  };

  window.addEventListener("keydown", onKeyDown, true);

  // 4. Native Capacitor Hardware Back Button (Fires even when cross-origin iframe has focus!)
  let capBackHandle: { remove?: () => void } | null = null;
  const capApp = (window as any).Capacitor?.Plugins?.App;
  if (capApp?.addListener) {
    try {
      Promise.resolve(
        capApp.addListener("backButton", () => {
          performSmartBackNavigation();
        })
      ).then((handle) => {
        capBackHandle = handle;
      }).catch(() => {});
    } catch {
      // ignore outside Capacitor
    }
  }

  // 5. iPhone / iPad / Apple TV / Bluetooth Media Session API Handlers
  const bindMediaSessionHandlers = () => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    const bind = (
      action: MediaSessionAction,
      fn: MediaSessionActionHandler | null
    ) => {
      try {
        ms.setActionHandler(action, fn);
      } catch {
        // unsupported action on this browser
      }
    };
    if (isOnMediaPlaybackRoute()) {
      bind("play", () => dispatchRemoteMediaAction("play", { source: "mediasession" }));
      bind("pause", () => dispatchRemoteMediaAction("pause", { source: "mediasession" }));
      bind("stop", () => dispatchRemoteMediaAction("stop", { source: "mediasession" }));
      bind("seekforward", (d) =>
        dispatchRemoteMediaAction("ff", {
          seekSeconds: d?.seekOffset || 15,
          source: "mediasession",
        })
      );
      bind("seekbackward", (d) =>
        dispatchRemoteMediaAction("rw", {
          seekSeconds: d?.seekOffset || 15,
          source: "mediasession",
        })
      );
      bind("nexttrack", () => dispatchRemoteMediaAction("next", { source: "mediasession" }));
      bind("previoustrack", () =>
        dispatchRemoteMediaAction("prev", { source: "mediasession" })
      );
    }
  };
  bindMediaSessionHandlers();
  const msSyncInterval = window.setInterval(bindMediaSessionHandlers, 4000);

  // 6. PlayStation (DualShock / DualSense) & Xbox (One / Series X|S) Gamepad Media & Back Loop
  //    Zero CPU when no controller is connected; activates automatically on gamepadconnected!
  let rafId: number | null = null;
  const prevButtons = new Map<number, boolean[]>();
  let lastStickScrollAt = 0;

  const hasConnectedGamepad = (): boolean => {
    if (typeof navigator === "undefined" || !navigator.getGamepads) return false;
    const pads = navigator.getGamepads();
    for (let i = 0; i < pads.length; i++) {
      if (pads[i]?.connected) return true;
    }
    return false;
  };

  const pollGamepads = () => {
    rafId = null;
    if (!hasConnectedGamepad()) return;

    const pads = navigator.getGamepads();
    const now = performance.now();

    for (let p = 0; p < pads.length; p++) {
      const gp = pads[p];
      if (!gp || !gp.connected) continue;
      const prev = prevButtons.get(gp.index) || [];
      const cur = gp.buttons.map((b) => Boolean(b?.pressed));
      const justPressed = (idx: number) => Boolean(cur[idx] && !prev[idx]);

      // Button 1: Xbox B / PlayStation Circle -> Smart Back to Referring Page!
      if (justPressed(1)) {
        performSmartBackNavigation();
      }

      // Button 8: Xbox View / PlayStation Share/Create -> STOP Playback & Return!
      if (justPressed(8) && isOnMediaPlaybackRoute()) {
        dispatchRemoteMediaAction("stop", { source: "gamepad" });
      }

      // Button 2: Xbox X / PlayStation Square -> Play / Pause Toggle on media routes
      if (justPressed(2) && isOnMediaPlaybackRoute()) {
        dispatchRemoteMediaAction("toggle", { source: "gamepad" });
      }

      // Button 9: Xbox Menu/Start / PlayStation Options -> Play/Pause on player
      if (justPressed(9) && isOnMediaPlaybackRoute()) {
        dispatchRemoteMediaAction("toggle", { source: "gamepad" });
      }

      // Button 3: Xbox Y / PlayStation Triangle -> Toggle Fullscreen on media routes
      if (justPressed(3) && isOnMediaPlaybackRoute()) {
        dispatchRemoteMediaAction("fullscreen", { source: "gamepad" });
      }

      // LB/L1 (4) or LT/L2 (6) -> Rewind -15s (or Previous Channel on Live Player)
      if ((justPressed(4) || justPressed(6)) && isOnMediaPlaybackRoute()) {
        const isLive = window.location.pathname.startsWith("/live-player");
        dispatchRemoteMediaAction(isLive ? "prev" : "rw", {
          seekSeconds: 15,
          source: "gamepad",
        });
      }

      // RB/R1 (5) or RT/R2 (7) -> Fast-Forward +15s (or Next Channel on Live Player)
      if ((justPressed(5) || justPressed(7)) && isOnMediaPlaybackRoute()) {
        const isLive = window.location.pathname.startsWith("/live-player");
        dispatchRemoteMediaAction(isLive ? "next" : "ff", {
          seekSeconds: 15,
          source: "gamepad",
        });
      }

      // Right Analog Stick Vertical (axes[3]) -> Smooth Page Scroll OR Volume on player
      const ry = gp.axes?.[3] ?? 0;
      if (Math.abs(ry) > 0.45 && now - lastStickScrollAt > 90) {
        lastStickScrollAt = now;
        if (isOnMediaPlaybackRoute() && findActiveVideoElement()) {
          dispatchRemoteMediaAction(ry < 0 ? "volup" : "voldown", {
            source: "gamepad",
          });
        } else {
          window.scrollBy({ top: ry * 75, behavior: "auto" });
        }
      }

      prevButtons.set(gp.index, cur);
    }

    rafId = window.requestAnimationFrame(pollGamepads);
  };

  const startGamepadLoopIfPresent = () => {
    if (rafId === null && hasConnectedGamepad()) {
      rafId = window.requestAnimationFrame(pollGamepads);
    }
  };

  window.addEventListener("gamepadconnected", startGamepadLoopIfPresent);
  startGamepadLoopIfPresent();

  return () => {
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("gamepadconnected", startGamepadLoopIfPresent);
    window.clearInterval(msSyncInterval);
    if (rafId !== null) window.cancelAnimationFrame(rafId);
    try {
      capBackHandle?.remove?.();
    } catch {
      // ignore
    }
  };
}
