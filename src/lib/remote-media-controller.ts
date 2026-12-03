// src/lib/remote-media-controller.ts
/**
 * ============================================================================
 * RABBiT TV — HEADLESS UNIVERSAL REMOTE, GAMEPAD & SMART BACK ENGINE (v3)
 * ============================================================================
 * Zero permanent on-screen UI — wires physical remotes & controllers directly:
 *  - Projector / Android TV / Google TV / Fire TV / Samsung Tizen / LG webOS / CEC
 *  - PlayStation (DualSense / DualShock) & Xbox (One / Series X|S) Controllers
 *  - iPhone / iPad / Apple TV / Bluetooth Media Session API
 *  - PC / Mac Keyboards & Media Keys
 *
 * Key Fixes in v3:
 *  1. Single Authoritative Back Handler (Overrides Legacy 1-Press Exit Warning):
 *       - Wraps Capacitor `App.addListener("backButton")` BEFORE legacy scripts
 *         so pressing Back ONCE navigates to your exact previous page instead of
 *         getting stuck on "Press back again to leave".
 *       - Pressing Back 3 times (either 3x on Home, or 3x rapidly within 1.8s)
 *         cleanly exits the app (`App.exitApp()` -> `minimizeApp()` fallback).
 *  2. Exact Referring-Page Handoff (Zero "Sample Content" Bugs on /details!):
 *       - Saves full `pathname`, `searchStr`, AND typed `searchObj` from BOTH
 *         TanStack Router and `window.location`.
 *       - Uses native `router.history.back()` first so every query parameter
 *         (`id`, `type`, `season`, `episode`, `url`, etc.) and router state
 *         restores identically, with a verified fallback that preserves `id`/`type`
 *         even if history cannot pop.
 *  3. Complete Hardware Media Key Wiring:
 *       - Play, Pause, Play/Pause, Stop, Fast-Forward (+15s), Rewind (-15s),
 *         Channel/Track Next & Prev, Mute, Volume Up/Down, Fullscreen.
 *       - Strictly ignores hidden/looping/loading `<video>` tags via
 *         `isActualFeatureVideo()` so background loading audio never plays.
 */

import {
  isLikelyMoviePlayerIframe,
  isActualFeatureVideo,
} from "@/lib/endless-movie-engine";

export const REMOTE_MEDIA_ACTION_EVENT = "rabtv_remote_media_action";
export const REMOTE_HUD_FEEDBACK_EVENT = "rabtv_remote_hud_feedback";
export const REMOTE_NAV_STACK_UPDATED_EVENT = "rabtv_remote_nav_stack_updated";

const NAV_STACK_KEY = "rabtv_nav_referrer_stack_v2";
const ROUTE_SCROLL_KEY = "rabtv_route_scroll_map_v1";
const BACK_RESTORE_FLAG_KEY = "rabtv_back_restore_flag_v1";

const EXIT_PRESSES_REQUIRED = 3;
const HOME_EXIT_WINDOW_MS = 3200;
const RAPID_EXIT_WINDOW_MS = 1600;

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
  searchStr: string;
  searchObj: Record<string, string>;
  label: string;
  ts: number;
}

export interface RouterNavigationAdapter {
  goHistoryBack: () => boolean;
  navigateToEntry: (entry: NavStackEntry) => void;
}

// ----------------------------------------------------------------------------
// 1. REFERRING-PAGE NAVIGATION STACK & EXACT SEARCH PARAM PRESERVATION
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

function buildSafeSearchRecord(
  searchStr?: string,
  parsedSearch?: Record<string, unknown>
): { normalizedSearchStr: string; searchObj: Record<string, string> } {
  const merged: Record<string, string> = {};

  const rawStr = (searchStr || "").trim();
  if (rawStr) {
    const sp = new URLSearchParams(rawStr.startsWith("?") ? rawStr.slice(1) : rawStr);
    sp.forEach((v, k) => {
      if (v !== "" && v !== "undefined" && v !== "null") {
        merged[k] = v;
      }
    });
  }

  if (parsedSearch && typeof parsedSearch === "object") {
    for (const [k, v] of Object.entries(parsedSearch)) {
      if (v === undefined || v === null || v === "") continue;
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
        merged[k] = String(v);
      }
    }
  }

  const outParams = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) {
    outParams.set(k, v);
  }
  const qs = outParams.toString();
  return {
    normalizedSearchStr: qs ? `?${qs}` : "",
    searchObj: merged,
  };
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

export function recordRouteVisit(
  pathname: string,
  searchStr = "",
  parsedSearch?: Record<string, unknown>
): void {
  if (typeof window === "undefined") return;
  const fallbackWindowSearch =
    window.location.pathname === pathname ? window.location.search : "";
  const { normalizedSearchStr, searchObj } = buildSafeSearchRecord(
    searchStr || fallbackWindowSearch,
    parsedSearch
  );

  // Never overwrite a valid /details?id=... entry with a parameterless /details
  if (pathname.startsWith("/details") && !searchObj.id && !searchObj.tmdbId && !searchObj.movieId) {
    return;
  }

  const fullUrl = `${pathname}${normalizedSearchStr}`;
  const stack = getNavReferrerStack();
  const top = stack[stack.length - 1];

  if (top && top.url === fullUrl) return;

  // If user navigated back to the previous stack entry, pop cleanly rather than duplicating
  if (stack.length >= 2 && stack[stack.length - 2].url === fullUrl) {
    stack.pop();
    saveNavReferrerStack(stack);
    return;
  }

  stack.push({
    url: fullUrl,
    pathname,
    searchStr: normalizedSearchStr,
    searchObj,
    label: deriveRouteLabel(pathname, normalizedSearchStr),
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
      searchStr: "",
      searchObj: {},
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
// 3. SINGLE AUTHORITATIVE CAPACITOR BACK BUTTON GUARD + 3-PRESS EXIT ENGINE
// ----------------------------------------------------------------------------

let registeredAdapter: RouterNavigationAdapter | null = null;
let rapidBackPressTimes: number[] = [];
let homeBackPressTimes: number[] = [];
let lastBackEventAt = 0;

export function registerRemoteRouterAdapter(
  adapter: RouterNavigationAdapter | null
): void {
  registeredAdapter = adapter;
}

function exitApplicationCleanly(): void {
  if (typeof window === "undefined") return;
  emitRemoteHudFeedback("👋", "Exiting RABBiT TV...");

  // Pause all media cleanly before closing
  try {
    document.querySelectorAll<HTMLMediaElement>("video, audio").forEach((m) => {
      try {
        m.pause();
      } catch {
        // ignore
      }
    });
  } catch {
    // ignore
  }

  const capApp = (window as any).Capacitor?.Plugins?.App;
  if (capApp?.exitApp) {
    try {
      void capApp.exitApp();
      return;
    } catch {
      // fall through
    }
  }
  if (capApp?.minimizeApp) {
    try {
      void capApp.minimizeApp();
      return;
    } catch {
      // fall through
    }
  }
  try {
    window.close();
  } catch {
    // ignore browser restriction
  }
}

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

  const closeBtn = topDialog.querySelector<HTMLElement>(
    'button[aria-label*="Close" i], button[aria-label*="Dismiss" i], button[title*="Close" i]'
  );
  if (closeBtn) {
    closeBtn.click();
    return true;
  }

  const xBtn = Array.from(topDialog.querySelectorAll<HTMLElement>("button")).find(
    (b) => (b.textContent || "").trim() === "✕"
  );
  if (xBtn) {
    xBtn.click();
    return true;
  }

  return false;
}

/**
 * Prevents legacy modules (e.g., background-keepalive.ts) from registering a
 * conflicting Capacitor `backButton` listener that traps users on "Press back
 * again to leave" instead of navigating back!
 * Must be called BEFORE `initBackgroundKeepAlive()` in `__root.tsx`.
 */
let origCapAddListener: ((eventName: string, cb: (...args: any[]) => any) => any) | null = null;
let backButtonOwnerBound = false;

export function installSingleBackButtonAuthority(): void {
  if (typeof window === "undefined") return;
  const capApp = (window as any).Capacitor?.Plugins?.App;
  if (!capApp || typeof capApp.addListener !== "function") return;

  if (!capApp.__rabtvBackAuthorityWrapped) {
    origCapAddListener = capApp.addListener.bind(capApp);
    capApp.__rabtvBackAuthorityWrapped = true;

    capApp.addListener = (eventName: string, listenerFunc: (...args: any[]) => any) => {
      // Block any competing legacy backButton listener — keep appStateChange/pause/resume untouched!
      if (eventName === "backButton") {
        return Promise.resolve({ remove: async () => {} });
      }
      return origCapAddListener!(eventName, listenerFunc);
    };
  }

  if (!backButtonOwnerBound && origCapAddListener) {
    backButtonOwnerBound = true;
    try {
      void origCapAddListener("backButton", () => {
        performSmartBackNavigation();
      });
    } catch {
      backButtonOwnerBound = false;
    }
  }
}

/**
 * Enriches a `/details` target entry if needed so Back from a player page can
 * NEVER land on `/details` without its `id` & `type` (eliminates sample content!).
 */
function ensureValidTargetEntry(entry: NavStackEntry): NavStackEntry {
  if (!entry.pathname.startsWith("/details")) return entry;
  if (entry.searchObj?.id) return entry;

  // Recover `id` & `type` from current player URL if the stack entry lacked it
  if (typeof window !== "undefined") {
    const curSp = new URLSearchParams(window.location.search || "");
    const recoveredId = (
      curSp.get("id") ||
      curSp.get("tmdbId") ||
      curSp.get("movieId") ||
      ""
    ).replace(/^(movie|tv)-/i, "");
    const recoveredType = (curSp.get("type") || curSp.get("mediaType") || "movie").toLowerCase();
    if (recoveredId) {
      const nextObj: Record<string, string> = {
        ...entry.searchObj,
        id: recoveredId,
        type: recoveredType === "tv" ? "tv" : "movie",
      };
      const qs = new URLSearchParams(nextObj).toString();
      return {
        ...entry,
        searchObj: nextObj,
        searchStr: `?${qs}`,
        url: `${entry.pathname}?${qs}`,
      };
    }
  }
  return entry;
}

/**
 * Smart Universal Back / Return Action:
 *  - Rapid 3x Back press (within 1.6s) -> Exits the app immediately from anywhere
 *  - On sub-pages / modals / fullscreen -> Closes modal -> Exits fullscreen ->
 *    Returns cleanly to the exact previous page with ALL selections & params intact!
 *  - On Home (`/`) with no modals -> 3 Back presses exits the app cleanly
 *    (Press 1: "2 more times", Press 2: "1 more time", Press 3: Exit App!)
 */
export function performSmartBackNavigation(options?: {
  skipModalCheck?: boolean;
  skipFullscreenExit?: boolean;
  silentHud?: boolean;
}): boolean {
  if (typeof window === "undefined") return false;

  const now = Date.now();
  // Debounce duplicate Android keydown + Capacitor backButton firing on the same physical tap
  if (now - lastBackEventAt < 180) return true;
  lastBackEventAt = now;

  // Track rapid triple-press from anywhere in the app (3 quick taps -> exit app!)
  rapidBackPressTimes = rapidBackPressTimes.filter((t) => now - t < RAPID_EXIT_WINDOW_MS);
  rapidBackPressTimes.push(now);
  if (rapidBackPressTimes.length >= EXIT_PRESSES_REQUIRED) {
    rapidBackPressTimes = [];
    homeBackPressTimes = [];
    exitApplicationCleanly();
    return true;
  }

  // Step 1: Close topmost modal/overlay cleanly
  if (!options?.skipModalCheck && tryCloseTopmostModal()) {
    homeBackPressTimes = [];
    if (!options?.silentHud) emitRemoteHudFeedback("✕", "Closed");
    return true;
  }

  // Step 2: Exit fullscreen cleanly first
  const fsEl =
    document.fullscreenElement || (document as any).webkitFullscreenElement;
  if (!options?.skipFullscreenExit && fsEl) {
    homeBackPressTimes = [];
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
  const beforeHref = window.location.href;
  const stack = getNavReferrerStack();

  // Step 4: On a sub-page OR have a previous referring page -> Navigate back!
  if (stack.length >= 2 || currentPath !== "/") {
    homeBackPressTimes = [];
    const rawPrev: NavStackEntry =
      stack.length >= 2
        ? stack[stack.length - 2]
        : {
            url: "/",
            pathname: "/",
            searchStr: "",
            searchObj: {},
            label: "Home",
            ts: now,
          };

    const prevEntry = ensureValidTargetEntry(rawPrev);
    if (stack.length >= 2) {
      saveNavReferrerStack(stack.slice(0, -1));
    }
    markBackRestorePending();

    if (!options?.silentHud) {
      emitRemoteHudFeedback("←", `Back to ${prevEntry.label}`);
    }

    // Prefer native router history.back() so exact query params (id, type, season, episode)
    // and TanStack Router state are handed off 100% faithfully — ZERO sample content!
    const usedNativeBack = registeredAdapter?.goHistoryBack?.() ?? false;
    if (usedNativeBack) {
      // Safety net: if native history.back() did not change URL within 180ms, navigate explicitly
      window.setTimeout(() => {
        if (window.location.href === beforeHref) {
          if (registeredAdapter) {
            registeredAdapter.navigateToEntry(prevEntry);
          } else {
            window.location.assign(prevEntry.url);
          }
        }
      }, 180);
      return true;
    }

    if (registeredAdapter) {
      registeredAdapter.navigateToEntry(prevEntry);
    } else if (window.history.length > 1) {
      window.history.back();
    } else {
      window.location.assign(prevEntry.url);
    }
    return true;
  }

  // Step 5: Already on Home (`/`) with no open modals -> Require 3 Back presses to exit!
  homeBackPressTimes = homeBackPressTimes.filter((t) => now - t < HOME_EXIT_WINDOW_MS);
  homeBackPressTimes.push(now);

  const remaining = EXIT_PRESSES_REQUIRED - homeBackPressTimes.length;
  if (remaining <= 0) {
    homeBackPressTimes = [];
    rapidBackPressTimes = [];
    exitApplicationCleanly();
    return true;
  }

  emitRemoteHudFeedback(
    "🚪",
    `Press Back ${remaining} more ${remaining === 1 ? "time" : "times"} to exit`
  );
  return true;
}

// ----------------------------------------------------------------------------
// 4. UNIVERSAL MEDIA COMMAND EXECUTOR (NATIVE <video> + CROSS-ORIGIN <iframe>)
// ----------------------------------------------------------------------------

let lastIframePlayState: "playing" | "paused" = "playing";

function findActiveVideoElement(): HTMLVideoElement | null {
  if (typeof document === "undefined") return null;
  const allowLive = window.location.pathname.startsWith("/live-player");
  const videos = Array.from(document.querySelectorAll<HTMLVideoElement>("video")).filter(
    (v) => isActualFeatureVideo(v, allowLive)
  );
  if (videos.length === 0) return null;
  videos.sort((a, b) => {
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    return rb.width * rb.height - ra.width * ra.height;
  });
  return videos[0] || null;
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

  // STOP — Stops playback cleanly, exits fullscreen, and returns to previous page!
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
        iframe.setAttribute("src", "about:blank");
      } catch {
        // ignore
      }
    }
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

  // PLAY / PAUSE / TOGGLE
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
      window.postMessage(
        { type: "PLAYER_EVENT", data: { event: nextState === "playing" ? "play" : "pause" } },
        "*"
      );
      emitRemoteHudFeedback(
        nextState === "playing" ? "▶" : "⏸",
        nextState === "playing" ? "Playing" : "Paused"
      );
      return true;
    }

    if ((action === "play" || action === "toggle") && tryClickOnPageWatchPlayButton()) {
      emitRemoteHudFeedback("▶", "Starting Playback");
      return true;
    }

    return false;
  }

  // FAST-FORWARD / REWIND (±15s)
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

  // MUTE / VOLUME
  if (action === "mute") {
    if (video) {
      video.muted = !video.muted;
      emitRemoteHudFeedback(video.muted ? "🔇" : "🔊", video.muted ? "Muted" : "Unmuted");
      return true;
    }
    if (iframe) {
      sendCrossOriginIframeMediaCommands(iframe, "mute");
      emitRemoteHudFeedback("🔇", "Mute Toggled");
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

  // FULLSCREEN TOGGLE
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
 * Installs global headless listeners for TV remotes, projector remotes,
 * Fire TV / Google TV / Android TV, PlayStation & Xbox controllers, and iOS MediaSession.
 */
export function initGlobalRemoteMediaController(): () => void {
  if (typeof window === "undefined") return () => {};

  // Take authoritative control of Capacitor Android hardware Back button
  installSingleBackButtonAuthority();

  const onKeyDown = (e: KeyboardEvent) => {
    const key = e.key || "";
    const code = e.code || "";
    const kc = e.keyCode || e.which || 0;
    const typing = isTypingElement(e.target);

    // 1. Hardware Back / Return Keys (Projector, Google TV, Firestick, Samsung, LG, Keyboard)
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
      if (typing && key === "Escape") {
        (e.target as HTMLElement)?.blur();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      performSmartBackNavigation();
      return;
    }

    if (typing) return;

    // 2. Physical Remote Media Buttons (Play, Pause, Play/Pause, Stop, FF, RW, CH+/CH-)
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
      kc === 90 ||
      kc === 273
    ) {
      e.preventDefault();
      e.stopPropagation();
      dispatchRemoteMediaAction("ff", { seekSeconds: 15, source: "remote" });
      return;
    }
    if (
      key === "MediaRewind" ||
      key === "Rewind" ||
      kc === 412 ||
      kc === 227 ||
      kc === 89 ||
      kc === 272
    ) {
      e.preventDefault();
      e.stopPropagation();
      dispatchRemoteMediaAction("rw", { seekSeconds: 15, source: "remote" });
      return;
    }
    if (
      key === "MediaTrackNext" ||
      key === "ChannelUp" ||
      kc === 176 ||
      kc === 87 ||
      kc === 427 ||
      kc === 166
    ) {
      e.preventDefault();
      dispatchRemoteMediaAction("next", { source: "remote" });
      return;
    }
    if (
      key === "MediaTrackPrevious" ||
      key === "ChannelDown" ||
      kc === 177 ||
      kc === 88 ||
      kc === 428 ||
      kc === 167
    ) {
      e.preventDefault();
      dispatchRemoteMediaAction("prev", { source: "remote" });
      return;
    }
    if (key === "AudioVolumeMute" || kc === 173 || kc === 164) {
      dispatchRemoteMediaAction("mute", { source: "remote" });
      return;
    }

    // 3. Keyboard Media Shortcuts on Movie / Player Routes
    if (isOnMediaPlaybackRoute()) {
      if (
        key === "k" ||
        key === "K" ||
        (code === "Space" &&
          document.activeElement?.tagName !== "BUTTON" &&
          document.activeElement?.tagName !== "A")
      ) {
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

  // Also capture legacy Cordova/Android DOM `backbutton` event if fired
  const onDomBackButton = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    performSmartBackNavigation();
  };

  window.addEventListener("keydown", onKeyDown, true);
  document.addEventListener("backbutton", onDomBackButton, true);

  // 4. iPhone / iPad / Apple TV / Bluetooth Media Session API Handlers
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

  // 5. PlayStation (DualShock / DualSense) & Xbox (One / Series X|S) Gamepad Media & Back Loop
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

      // Button 1: Xbox B / PlayStation Circle -> Smart Back (3x exits app!)
      if (justPressed(1)) {
        performSmartBackNavigation();
      }

      // Button 8: Xbox View / PlayStation Share/Create -> STOP Playback & Return!
      if (justPressed(8) && isOnMediaPlaybackRoute()) {
        dispatchRemoteMediaAction("stop", { source: "gamepad" });
      }

      // Button 2 (Xbox X / PS Square) or Button 9 (Xbox Menu / PS Options) -> Play/Pause
      if ((justPressed(2) || justPressed(9)) && isOnMediaPlaybackRoute()) {
        dispatchRemoteMediaAction("toggle", { source: "gamepad" });
      }

      // Button 3: Xbox Y / PlayStation Triangle -> Toggle Fullscreen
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

      // Right Stick Up/Down -> Scroll or Volume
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
    document.removeEventListener("backbutton", onDomBackButton, true);
    window.removeEventListener("gamepadconnected", startGamepadLoopIfPresent);
    window.clearInterval(msSyncInterval);
    if (rafId !== null) window.cancelAnimationFrame(rafId);
  };
}