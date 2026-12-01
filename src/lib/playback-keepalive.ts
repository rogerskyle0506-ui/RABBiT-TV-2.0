// src/lib/playback-keepalive.ts
/**
 * ============================================================================
 * SMART PLAYBACK KEEP-ALIVE & SCREENSAVER SUPPRESSOR (playback-keepalive.ts)
 * ============================================================================
 * Prevents Screensaver.tsx AND Android screen dimming from triggering while
 * media is playing — BOTH in fullscreen AND non-fullscreen.
 */

import { useEffect, useRef } from "react";

export const PLAYBACK_KEEPALIVE_EVENT = "rabtv_playback_keepalive";

export interface PlaybackKeepAliveOptions {
  /** Whether the player currently has an active, unpaused media session */
  active: boolean;
  /** Descriptive source label for diagnostics */
  source: "cinema-iframe" | "live-video" | "sports-iframe";
  /** Optional ref to an iframe element to watch focus & engagement */
  iframeRef?: React.RefObject<HTMLIFrameElement | null>;
  /** Optional ref to a native video element */
  videoRef?: React.RefObject<HTMLVideoElement | null>;
  /** Pulse interval in ms (default 20s) */
  intervalMs?: number;
}

let activeHolders = 0;
let wakeLockSentinel: WakeLockSentinel | null = null;
let wakeLockRequestInFlight: Promise<WakeLockSentinel | null> | null = null;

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
  if (wakeLockRequestInFlight) return;

  wakeLockRequestInFlight = (async () => {
    try {
      const sentinel = await (navigator as any).wakeLock.request("screen");
      sentinel?.addEventListener?.("release", () => {
        if (wakeLockSentinel === sentinel) wakeLockSentinel = null;
      });
      return sentinel as WakeLockSentinel;
    } catch {
      return null;
    }
  })();

  try {
    const sentinel = await wakeLockRequestInFlight;
    if (document.visibilityState === "visible" && activeHolders > 0) {
      wakeLockSentinel = sentinel;
    } else if (sentinel) {
      await sentinel.release();
    }
  } finally {
    wakeLockRequestInFlight = null;
  }
}

async function releaseScreenWakeLock(): Promise<void> {
  const current = wakeLockSentinel;
  wakeLockSentinel = null;
  wakeLockRequestInFlight = null;
  if (!current) return;
  try {
    await current.release();
  } catch {
    // ignore unsupported WebView releases
  }
}

/** Emits a lightweight activity pulse for the screensaver timer. */
export function pulseScreensaverKeepAlive(source: string): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (document.visibilityState !== "visible") return;

  try {
    window.dispatchEvent(
      new CustomEvent(PLAYBACK_KEEPALIVE_EVENT, {
        detail: { active: true, source, ts: Date.now() },
      })
    );
  } catch {
    // ignore
  }
}

/** React hook to keep the screensaver suppressed while a player has active media. */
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

      const vid = videoRef?.current;
      if (vid && (vid.paused || vid.ended)) return;

      const iframeEl = iframeRef?.current;
      const iframeFocused = Boolean(iframeEl && document.activeElement === iframeEl);
      const isFs = Boolean(
        document.fullscreenElement || (document as any).webkitFullscreenElement
      );

      let networkActive = false;
      try {
        const resEntries = performance.getEntriesByType?.("resource") || [];
        if (resEntries.length > lastResourceCountRef.current) networkActive = true;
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
