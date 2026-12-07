// src/lib/device-cast.ts
/**
 * ============================================================================
 * RABBiT TV — UNIVERSAL DEVICE CAST & LANDSCAPE TV MODE CONTROLLER (v2)
 * ============================================================================
 * - Android APK (Samsung Smart View, Google Cast, Miracast, Wireless Display):
 *     Opens the native device Cast picker WITHOUT getting stuck in landscape
 *     if the user cancels! Automatically switches to Landscape Browsing Mode
 *     ONLY while an external TV display is actually connected via Android's
 *     `DisplayManager`, and automatically unlocks orientation the moment the
 *     TV disconnects or the user returns without connecting.
 * - iPhone / iPad (iOS Safari) & Desktop/Mobile Web:
 *     Invokes native AirPlay (`webkitShowPlaybackTargetPicker`) or W3C Remote
 *     Playback (`video.remote.prompt()`) when video is active, or shows the
 *     quick guide with 1-tap toggle ON/OFF so it never gets stuck.
 */

export const CAST_STATE_UPDATED_EVENT = "rabtv_cast_state_updated";

const CAST_LANDSCAPE_PREF_KEY = "rabtv_cast_landscape_mode_v1";

export type CastPlatformType =
  | "android-apk"
  | "ios-safari"
  | "android-web"
  | "desktop-web";

export interface DeviceCastState {
  active: boolean;
  externalDisplayDetected: boolean;
  displayName: string;
  landscapeLocked: boolean;
  platform: CastPlatformType;
  helperModalOpen: boolean;
  helperTitle: string;
  helperSteps: string[];
  statusMessage: string | null;
}

interface NativeCastPlugin {
  openNativeCastPicker?: () => Promise<{
    opened: boolean;
    launchedVia?: string;
    isCasting?: boolean;
    displayName?: string;
  }>;
  getCastDisplayState?: () => Promise<{
    isCasting: boolean;
    displayCount: number;
    displayName: string;
  }>;
  setOrientationMode?: (opts: { mode: "landscape" | "portrait" | "unlock" }) => Promise<{
    ok: boolean;
  }>;
  addListener?: (
    eventName: string,
    cb: (data: { isCasting?: boolean; displayCount?: number; displayName?: string }) => void
  ) => Promise<{ remove: () => Promise<void> }> | { remove: () => void };
}

function getNativeCastPlugin(): NativeCastPlugin | null {
  if (typeof window === "undefined") return null;
  const plugin = (window as any).Capacitor?.Plugins?.RabbitUpdater;
  if (plugin && typeof plugin.openNativeCastPicker === "function") {
    return plugin as NativeCastPlugin;
  }
  return null;
}

export function detectCastPlatform(): CastPlatformType {
  if (getNativeCastPlugin()) return "android-apk";
  if (typeof navigator === "undefined") return "desktop-web";
  const ua = navigator.userAgent || "";
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) {
    return "ios-safari";
  }
  if (/Android/i.test(ua)) return "android-web";
  return "desktop-web";
}

let state: DeviceCastState = {
  active: false,
  externalDisplayDetected: false,
  displayName: "",
  landscapeLocked: false,
  platform: detectCastPlatform(),
  helperModalOpen: false,
  helperTitle: "",
  helperSteps: [],
  statusMessage: null,
};

function emitState(): void {
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute(
      "data-cast-mode",
      state.active || state.landscapeLocked ? "true" : "false"
    );
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(CAST_STATE_UPDATED_EVENT, { detail: { ...state } }));
  }
}

export function getCastState(): DeviceCastState {
  return { ...state };
}

async function applyOrientationLock(lockLandscape: boolean): Promise<boolean> {
  const native = getNativeCastPlugin();
  if (native?.setOrientationMode) {
    try {
      await native.setOrientationMode({ mode: lockLandscape ? "landscape" : "unlock" });
      return true;
    } catch {
      // fall through
    }
  }

  try {
    const scrOrient = typeof screen !== "undefined" ? (screen as any).orientation : null;
    if (scrOrient) {
      if (lockLandscape && typeof scrOrient.lock === "function") {
        await scrOrient.lock("landscape");
        return true;
      }
      if (!lockLandscape && typeof scrOrient.unlock === "function") {
        scrOrient.unlock();
        return true;
      }
    }
  } catch {
    // Non-fatal on browsers that restrict orientation.lock()
  }
  return false;
}

export async function setCastLandscapeMode(enabled: boolean): Promise<void> {
  state = {
    ...state,
    active: enabled || state.externalDisplayDetected,
    landscapeLocked: enabled,
  };
  try {
    if (enabled) {
      sessionStorage.setItem(CAST_LANDSCAPE_PREF_KEY, "1");
    } else {
      sessionStorage.removeItem(CAST_LANDSCAPE_PREF_KEY);
    }
  } catch {
    // ignore
  }
  await applyOrientationLock(enabled);
  emitState();
}

export async function stopCastMode(): Promise<void> {
  state = {
    ...state,
    active: false,
    externalDisplayDetected: false,
    displayName: "",
    landscapeLocked: false,
    helperModalOpen: false,
    statusMessage: null,
  };
  try {
    sessionStorage.removeItem(CAST_LANDSCAPE_PREF_KEY);
  } catch {
    // ignore
  }
  await applyOrientationLock(false);
  emitState();
}

export function dismissCastHelperModal(): void {
  state = { ...state, helperModalOpen: false };
  emitState();
}

function findActivePlayableVideoElement(): HTMLVideoElement | null {
  if (typeof document === "undefined") return null;
  const videos = Array.from(document.querySelectorAll<HTMLVideoElement>("video")).filter(
    (v) => !v.loop && !v.classList.contains("rabtv-plr-loading-video")
  );
  const playing = videos.find((v) => !v.paused && v.readyState >= 1);
  if (playing) return playing;
  const loaded = videos.find((v) => v.readyState >= 1 || Boolean(v.currentSrc || v.src));
  return loaded || null;
}

/**
 * Universal Cast Button Handler (Toggle-Safe — Never Gets Stuck!):
 * - If Cast Mode is already active without a live external TV connected,
 *   tapping turns Cast Mode OFF & unlocks rotation immediately!
 * - On Android APK: opens your phone's native Cast / Smart View picker WITHOUT
 *   pre-locking landscape. As soon as your TV connects, Android's DisplayManager
 *   automatically enables Landscape TV Browsing Mode; when you disconnect (or
 *   press Back without connecting), it automatically returns to normal!
 */
export async function triggerDeviceCastPicker(options?: {
  videoEl?: HTMLVideoElement | null;
}): Promise<{ ok: boolean; method: string; message: string }> {
  const platform = detectCastPlatform();
  state = { ...state, platform };

  const native = getNativeCastPlugin();

  // 1. NATIVE ANDROID APK (Samsung Smart View, Pixel Cast, Miracast, Wireless Display)
  if (native?.openNativeCastPicker) {
    // If stuck in manual landscape without a real external display, toggle OFF cleanly!
    if (state.active && !state.externalDisplayDetected) {
      await stopCastMode();
      return {
        ok: true,
        method: "stopped",
        message: "Cast mode turned OFF.",
      };
    }

    try {
      const res = await native.openNativeCastPicker();
      const connectedNow = Boolean(res?.isCasting);
      state = {
        ...state,
        active: connectedNow,
        externalDisplayDetected: connectedNow,
        displayName: connectedNow ? res?.displayName || "External TV" : "",
        landscapeLocked: connectedNow,
        statusMessage: connectedNow
          ? `Casting to ${res?.displayName || "TV"} (Landscape Mode ON)`
          : "Choose your TV in your phone's Cast / Smart View menu.",
      };
      await applyOrientationLock(connectedNow);
      emitState();
      return {
        ok: Boolean(res?.opened),
        method: "android_native_cast",
        message: state.statusMessage || "Opened device Cast picker.",
      };
    } catch {
      // fall through
    }
  }

  // 2. WEB / iOS: If Cast Mode is already ON, tapping the button toggles it OFF immediately!
  if (state.active) {
    await stopCastMode();
    return {
      ok: true,
      method: "stopped",
      message: "Cast mode turned OFF.",
    };
  }

  // 3. ACTIVE HTML5 VIDEO -> Try Native Apple AirPlay OR W3C Remote Playback (Chromecast/TV)
  const targetVideo = options?.videoEl || findActivePlayableVideoElement();
  if (targetVideo) {
    const wkVideo = targetVideo as any;
    if (typeof wkVideo.webkitShowPlaybackTargetPicker === "function") {
      try {
        wkVideo.webkitShowPlaybackTargetPicker();
        await setCastLandscapeMode(true);
        state = {
          ...state,
          statusMessage: "AirPlay picker opened — select your Apple TV or AirPlay TV!",
        };
        emitState();
        return {
          ok: true,
          method: "ios_airplay",
          message: state.statusMessage!,
        };
      } catch {
        // fall through
      }
    }

    const remote = (targetVideo as any).remote;
    if (remote && typeof remote.prompt === "function") {
      try {
        await remote.prompt();
        await setCastLandscapeMode(true);
        state = {
          ...state,
          statusMessage: "Cast device picker opened — Landscape TV mode active!",
        };
        emitState();
        return {
          ok: true,
          method: "web_remote_playback",
          message: state.statusMessage!,
        };
      } catch {
        // User dismissed or unsupported -> fall through
      }
    }
  }

  // 4. BROWSER PRESENTATION API (Chrome / Edge Cast Tab)
  if (typeof window !== "undefined" && typeof (window as any).PresentationRequest === "function") {
    try {
      const req = new (window as any).PresentationRequest([window.location.href]);
      await req.start();
      await setCastLandscapeMode(true);
      state = {
        ...state,
        statusMessage: "Casting RABBiT TV to your TV display!",
      };
      emitState();
      return {
        ok: true,
        method: "web_presentation",
        message: state.statusMessage!,
      };
    } catch {
      // Fall through to guided helper (do NOT lock landscape until user keeps casting)
    }
  }

  // 5. DEVICE-SPECIFIC CAST GUIDE (iPhone Screen Mirroring / Chrome Cast / Android Web)
  const helper =
    platform === "ios-safari"
      ? {
          title: "📺 Cast from iPhone / iPad (AirPlay)",
          steps: [
            "Swipe down from the top-right corner of your iPhone/iPad to open Control Center.",
            "Tap Screen Mirroring and pick your TV or Apple TV.",
            "Rotate sideways for widescreen TV browsing — fullscreen video fills 100% of your TV!",
          ],
        }
      : platform === "android-web"
        ? {
            title: "📺 Cast from Your Android Phone",
            steps: [
              "Swipe down from the top of your screen to open Quick Settings.",
              "Tap Smart View (Samsung) or Cast / Screen Cast and choose your TV.",
              "Tap Keep Casting below for Widescreen Landscape Mode, or tap Cast again anytime to turn it off.",
            ],
          }
        : {
            title: "📺 Cast from Your Computer Browser",
            steps: [
              "In Chrome or Edge, click ⋮ (top-right) → Cast, save, and share → Cast.",
              "Choose your Chromecast, Smart TV, or Android TV from the list.",
              "Fullscreen video expands cleanly edge-to-edge on your TV!",
            ],
          };

  await setCastLandscapeMode(true);
  state = {
    ...state,
    helperModalOpen: true,
    helperTitle: helper.title,
    helperSteps: helper.steps,
    statusMessage: "Cast Mode ON — tap the Cast icon again anytime to turn OFF.",
  };
  emitState();

  return {
    ok: true,
    method: "guided_helper",
    message: state.statusMessage!,
  };
}

/**
 * Starts native external-display detection.
 * On Android APK: always trusts live `DisplayManager` truth (never stuck on stale sessionStorage!).
 */
export function initDeviceCastController(): () => void {
  if (typeof window === "undefined") return () => {};

  const platform = detectCastPlatform();
  const native = getNativeCastPlugin();

  if (native) {
    // Clear any stale lock on native boot; sync exclusively with real external displays
    try {
      sessionStorage.removeItem(CAST_LANDSCAPE_PREF_KEY);
    } catch {
      // ignore
    }
    state = {
      ...state,
      platform,
      active: false,
      externalDisplayDetected: false,
      displayName: "",
      landscapeLocked: false,
    };
    emitState();
  } else {
    const savedLandscape = sessionStorage.getItem(CAST_LANDSCAPE_PREF_KEY) === "1";
    state = {
      ...state,
      platform,
      landscapeLocked: savedLandscape,
      active: savedLandscape,
    };
    emitState();
  }

  let nativeHandle: { remove?: () => void | Promise<void> } | null = null;

  const syncWithNativeDisplay = async (isCasting: boolean, displayName: string) => {
    const changed =
      state.externalDisplayDetected !== isCasting ||
      state.active !== isCasting ||
      state.landscapeLocked !== isCasting ||
      state.displayName !== (isCasting ? displayName : "");

    state = {
      ...state,
      externalDisplayDetected: isCasting,
      displayName: isCasting ? displayName || "External TV" : "",
      active: isCasting,
      landscapeLocked: isCasting,
      helperModalOpen: isCasting ? false : state.helperModalOpen,
    };

    if (!isCasting) {
      try {
        sessionStorage.removeItem(CAST_LANDSCAPE_PREF_KEY);
      } catch {
        // ignore
      }
    }

    if (changed) {
      await applyOrientationLock(isCasting);
      emitState();
    }
  };

  const refreshNativeDisplay = async () => {
    if (!native?.getCastDisplayState) return;
    try {
      const res = await native.getCastDisplayState();
      await syncWithNativeDisplay(Boolean(res?.isCasting), res?.displayName || "");
    } catch {
      // ignore
    }
  };

  if (native) {
    void refreshNativeDisplay();
    if (typeof native.addListener === "function") {
      try {
        const handleOrPromise = native.addListener("castStateChanged", (ev) => {
          void syncWithNativeDisplay(Boolean(ev?.isCasting), ev?.displayName || "");
        });
        if (handleOrPromise && typeof (handleOrPromise as any).then === "function") {
          void (handleOrPromise as Promise<any>).then((h) => {
            nativeHandle = h;
          });
        } else {
          nativeHandle = handleOrPromise as any;
        }
      } catch {
        // ignore
      }
    }
  }

  const onFocus = () => {
    if (!document.hidden) void refreshNativeDisplay();
  };
  window.addEventListener("focus", onFocus);
  document.addEventListener("visibilitychange", onFocus);

  return () => {
    window.removeEventListener("focus", onFocus);
    document.removeEventListener("visibilitychange", onFocus);
    try {
      void nativeHandle?.remove?.();
    } catch {
      // ignore
    }
  };
}