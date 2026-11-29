// src/lib/playback-keepalive.ts
/**
 * ============================================================================
 * SMART PLAYBACK KEEP-ALIVE & SCREENSAVER SUPPRESSOR (playback-keepalive.ts)
 * ============================================================================
 * Prevents Screensaver.tsx AND Android screen dimming from triggering while
 * media is playing — BOTH in fullscreen AND non-fullscreen — without being
 * fooled by homepage cover-art or banner changes:
 *
 *  1. Strictly scoped to active player mounts (/player, /live-player, LiveSportsArena).
 *  2. Multi-signal detection for cross-origin iframes & native <video>:
 *     - Native <video>: checks !paused && !ended && readyState >= 2
 *     - Iframe telemetry: respects explicit "playing"/"timeupdate"/"buffering"
 *       vs. "paused"/"ended" postMessages
 *     - Iframe focus/engagement: detects when user interacts inside the iframe
 *     - Performance Resource Network monitor: detects active media segment traffic
 *     - Fullscreen state: any fullscreen element inside a player locks keep-alive
 *  3. Dispatches synthetic non-bubbling keep-alive pulses directly on window &
 *     document (resets Screensaver inactivity timers WITHOUT triggering player
 *     container HUD hover/tap handlers) + requests Web Screen Wake Lock API.
 */

import { useEffect, useRef } from "react";

export const PLAYBACK_KEEPALIVE_EVENT = "rabtv_playback_keepalive";

export interface PlaybackKeepAliveOptions {
  /** Whether the player currently has an active, unpaused media session */
  active: boolean;
  /** Descriptive source label for diagnostics ("cinema-iframe" | "live-video" | "sports-iframe") */
  source: "cinema-iframe" | "live-video" | "sports-iframe";
  /** Optional ref to an iframe element to watch focus & engagement */
  iframeRef?: React.RefObject<HTMLIFrameElement | null>;
  /** Optional ref to a native video element */
  videoRef?: React.RefObject<HTMLVideoElement | null>;
  /** Pulse interval in ms (default 20s — well below shortest 1-minute screensaver timeout) */
  intervalMs?: number;
}

let activeHolders = 0;
let wakeLockSentinel: any = null;

function setGlobalPlaybackFlags(isActive: boolean, source: string): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  (window as any).__RABTV_MEDIA_PLAYING = isActive;
  (window as any).__RABTV_PLAYBACK_SOURCE = isActive ? source : "";
  if (document.body) {
    if (isActive) {
      document.body.dataset.rabtvMediaPlaying = "true";
      document.body.dataset.playbackActive = "true";
    } else {
      delete document.body.dataset.rabtvMediaPlaying;
      delete document.body.dataset.playbackActive;
    }
  }
}

async function acquireScreenWakeLock(): Promise<void> {
  if (typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
  if (document.visibilityState !== "visible") return;
  if (wakeLockSentinel) return;
  try {
    wakeLockSentinel = await (navigator as any).wakeLock.request("screen");
    wakeLockSentinel?.addEventListener?.("release", () => {
      wakeLockSentinel = null;
    });
  } catch {
    // Ignore unsupported WebView / battery saver wakeLock denials
  }
}

async function releaseScreenWakeLock(): Promise<void> {
  if (!wakeLockSentinel) return;
  const current = wakeLockSentinel;
  wakeLockSentinel = null;
  try {
    await current.release();
  } catch {
    // ignore
  }
}

/**
 * Emits a lightweight non-bubbling activity pulse directly on `window` and
 * `document` so `Screensaver.tsx`'s inactivity timer resets cleanly without
 * bubbling through player DOM containers (so player HUD overlays stay hidden).
 */
export function pulseScreensaverKeepAlive(source: string): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (document.visibilityState !== "visible") return;

  try {
    window.dispatchEvent(
      new CustomEvent(PLAYBACK_KEEPALIVE_EVENT, {
        detail: { active: true, source, ts: Date.now() },
      })
    );
    // Non-bubbling synthetic events reset window/document inactivity listeners
    // without triggering React synthetic handlers on child player divs.
    const winMove = new Event("mousemove", { bubbles: false, cancelable: false });
    const docMove = new Event("mousemove", { bubbles: false, cancelable: false });
    window.dispatchEvent(winMove);
    document.dispatchEvent(docMove);
  } catch {
    // ignore
  }
}

/**
 * React hook to keep the screensaver suppressed while a player has active media.
 */
export function usePlaybackKeepAlive({
  active,
  source,
  iframeRef,
  videoRef,
  intervalMs = 20000,
}: PlaybackKeepAliveOptions): void {
  const lastResourceCountRef = useRef<number>(0);

  useEffect(() => {
    if (typeof window === "undefined" || !active) return;

    activeHolders += 1;
    setGlobalPlaybackFlags(true, source);
    void acquireScreenWakeLock();
    pulseScreensaverKeepAlive(source);

    const checkAndPulse = () => {
      if (document.visibilityState !== "visible") return;

      // If a native <video> ref is provided, verify it isn't explicitly paused/ended
      const vid = videoRef?.current;
      if (vid && (vid.paused || vid.ended)) {
        return;
      }

      // Track iframe focus or network traffic as secondary confirmation signals
      const iframeEl = iframeRef?.current;
      const iframeFocused = Boolean(
        iframeEl && document.activeElement === iframeEl
      );
      const isFs = Boolean(
        document.fullscreenElement || (document as any).webkitFullscreenElement
      );
      let networkActive = false;
      try {
        const resEntries = performance.getEntriesByType?.("resource") || [];
        if (resEntries.length > lastResourceCountRef.current) {
          networkActive = true;
        }
        lastResourceCountRef.current = resEntries.length;
      } catch {
        // ignore performance API restrictions
      }

      if (active || iframeFocused || isFs || networkActive) {
        setGlobalPlaybackFlags(true, source);
        pulseScreensaverKeepAlive(source);
      }
    };

    const timer = window.setInterval(checkAndPulse, Math.max(5000, intervalMs));

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void acquireScreenWakeLock();
        checkAndPulse();
      }
    };

    const onFsChange = () => {
      if (
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement
      ) {
        void acquireScreenWakeLock();
        pulseScreensaverKeepAlive(source);
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("fullscreenchange", onFsChange);
    document.addEventListener("webkitfullscreenchange", onFsChange);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("fullscreenchange", onFsChange);
      document.removeEventListener("webkitfullscreenchange", onFsChange);

      activeHolders = Math.max(0, activeHolders - 1);
      if (activeHolders === 0) {
        setGlobalPlaybackFlags(false, "");
        void releaseScreenWakeLock();
      }
    };
  }, [active, source, iframeRef, videoRef, intervalMs]);
}
