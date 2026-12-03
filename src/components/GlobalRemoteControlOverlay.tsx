// src/components/GlobalRemoteControlOverlay.tsx
/**
 * ============================================================================
 * RABBiT TV — GLOBAL REMOTE CONTROL, SMART BACK & MEDIA ESCAPE BAR OVERLAY
 * ============================================================================
 * Mounted ONCE in __root.tsx:
 *  - Tracks every route visit & scroll position so Back/Return restores the
 *    exact referring page with all prior selections intact (Disney+, Action,
 *    Page 2, scroll position, etc.).
 *  - Shows a fullscreen-safe 1.8s HUD badge whenever any remote, Xbox,
 *    PlayStation, or iOS media button is pressed (Play, Pause, Stop, -15s, +15s).
 *  - Shows a clean, touch- & D-Pad-accessible `← Back to [Referrer]` pill on
 *    all sub-pages (essential for iPhones/iPads and TV remotes!).
 *  - Shows a focusable Movie Remote Escape Bar on /details, /player & /watch
 *    (← Back, ⏪ -15s, ⏯ Play/Pause, ⏹ Stop, ⏩ +15s, ⛶ Full) so remote users
 *    can NEVER get trapped inside a cross-origin movie iframe loop!
 */

import React, { useCallback, useEffect, useRef, useState, memo } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { type AppTheme, getHardwareLimits } from "@/lib/settings";
import {
  REMOTE_HUD_FEEDBACK_EVENT,
  REMOTE_NAV_STACK_UPDATED_EVENT,
  initGlobalRemoteMediaController,
  registerRemoteNavigateHandler,
  recordRouteVisit,
  getReferrerEntry,
  saveRouteScrollPosition,
  performSmartBackNavigation,
  dispatchRemoteMediaAction,
  isOnMediaPlaybackRoute,
  type RemoteHudFeedback,
  type NavStackEntry,
} from "@/lib/remote-media-controller";

const IMG_BTN_SECONDARY =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-action-secondary.jpg";

const REMOTE_OVERLAY_STYLES = `
  @keyframes rabtvRemoteHudPop {
    0% { opacity: 0; transform: translate3d(-50%, -12px, 0) scale(0.92); }
    16% { opacity: 1; transform: translate3d(-50%, 0, 0) scale(1); }
    84% { opacity: 1; transform: translate3d(-50%, 0, 0) scale(1); }
    100% { opacity: 0; transform: translate3d(-50%, -8px, 0) scale(0.96); }
  }
  .rabtv-remote-hud {
    animation: rabtvRemoteHudPop 1850ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }
`;

export interface GlobalRemoteControlOverlayProps {
  appTheme: AppTheme;
  isPlayerRoute?: boolean;
  disabled?: boolean;
}

export const GlobalRemoteControlOverlay = memo(function GlobalRemoteControlOverlay({
  appTheme,
  disabled = false,
}: GlobalRemoteControlOverlayProps) {
  const navigate = useNavigate();
  const locationInfo = useRouterState({
    select: (s) => ({
      pathname: s.location.pathname || "/",
      searchStr: s.location.searchStr || "",
    }),
  });

  const [isLowRam, setIsLowRam] = useState(() => getHardwareLimits().effectiveMode === "low");
  const [hud, setHud] = useState<RemoteHudFeedback | null>(null);
  const [referrer, setReferrer] = useState<NavStackEntry | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [portalTarget, setPortalTarget] = useState<Element | null>(() =>
    typeof document !== "undefined"
      ? document.fullscreenElement || (document as any).webkitFullscreenElement || document.body
      : null
  );

  const hudTimerRef = useRef<number | null>(null);

  // Wire TanStack Router href navigation into the universal remote Back engine
  const handleNavigateHref = useCallback(
    (href: string) => {
      try {
        const u = new URL(href, window.location.origin);
        const searchObj: Record<string, string> = {};
        u.searchParams.forEach((v, k) => {
          searchObj[k] = v;
        });
        navigate({
          to: u.pathname as any,
          search: searchObj as any,
        });
      } catch {
        navigate({ to: "/" });
      }
    },
    [navigate]
  );

  useEffect(() => {
    registerRemoteNavigateHandler(handleNavigateHref);
    return () => registerRemoteNavigateHandler(null);
  }, [handleNavigateHref]);

  // Initialize global TV remote, PlayStation/Xbox Gamepad, Capacitor Back & iOS Media Session
  useEffect(() => {
    if (disabled) return;
    const teardown = initGlobalRemoteMediaController();

    const onHud = (e: Event) => {
      const detail = (e as CustomEvent<RemoteHudFeedback>)?.detail;
      if (!detail) return;
      setHud(detail);
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
      hudTimerRef.current = window.setTimeout(() => setHud(null), 1900);
    };

    const onStack = () => {
      setReferrer(getReferrerEntry(window.location.pathname));
    };

    const onRam = () => setIsLowRam(getHardwareLimits().effectiveMode === "low");

    window.addEventListener(REMOTE_HUD_FEEDBACK_EVENT, onHud);
    window.addEventListener(REMOTE_NAV_STACK_UPDATED_EVENT, onStack);
    window.addEventListener("rabtv_ram_mode_updated", onRam);

    return () => {
      teardown();
      window.removeEventListener(REMOTE_HUD_FEEDBACK_EVENT, onHud);
      window.removeEventListener(REMOTE_NAV_STACK_UPDATED_EVENT, onStack);
      window.removeEventListener("rabtv_ram_mode_updated", onRam);
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    };
  }, [disabled]);

  // Track Fullscreen dynamically so Remote HUD renders OVER fullscreen video
  useEffect(() => {
    const syncFs = () => {
      const fsEl =
        document.fullscreenElement || (document as any).webkitFullscreenElement;
      setIsFullscreen(Boolean(fsEl));
      setPortalTarget(fsEl || document.body);
    };
    syncFs();
    document.addEventListener("fullscreenchange", syncFs);
    document.addEventListener("webkitfullscreenchange", syncFs);
    return () => {
      document.removeEventListener("fullscreenchange", syncFs);
      document.removeEventListener("webkitfullscreenchange", syncFs);
    };
  }, []);

  // Record every route visit & continuously checkpoint scroll position for exact Back restore
  useEffect(() => {
    recordRouteVisit(locationInfo.pathname, locationInfo.searchStr);
    setReferrer(getReferrerEntry(locationInfo.pathname));

    const routeKey = locationInfo.pathname;
    let rafScroll = 0;
    const onScroll = () => {
      if (rafScroll) return;
      rafScroll = window.requestAnimationFrame(() => {
        rafScroll = 0;
        saveRouteScrollPosition(routeKey, window.scrollY);
      });
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      saveRouteScrollPosition(routeKey, window.scrollY);
      window.removeEventListener("scroll", onScroll);
      if (rafScroll) window.cancelAnimationFrame(rafScroll);
    };
  }, [locationInfo.pathname, locationInfo.searchStr]);

  if (disabled) return null;

  const isSubPage = locationInfo.pathname !== "/";
  const isMovieDetailsOrPlayer =
    isOnMediaPlaybackRoute(locationInfo.pathname) &&
    !locationInfo.pathname.startsWith("/live-player");

  return (
    <>
      <style>{REMOTE_OVERLAY_STYLES}</style>

      {/* 1. FULLSCREEN-SAFE VISUAL REMOTE FEEDBACK HUD (Play, Pause, Stop, -15s, +15s, Back) */}
      {hud &&
        portalTarget &&
        createPortal(
          <div
            key={`rhud-${hud.id}`}
            data-theme={appTheme}
            data-rabtv-remote-ui="true"
            style={{ zIndex: 2147483647 }}
            className={`rabtv-vidsrc-protected rabtv-remote-hud pointer-events-none fixed top-16 left-1/2 rounded-2xl border-2 border-white/30 bg-zinc-950/92 px-5 py-2.5 text-white shadow-2xl flex items-center gap-2.5 ${
              isLowRam ? "" : "backdrop-blur-md"
            }`}
          >
            <span className="text-lg leading-none">{hud.icon}</span>
            <div className="text-left">
              <p className="text-xs sm:text-sm font-black tracking-wide leading-tight">
                {hud.label}
              </p>
              {hud.sublabel && (
                <p className="text-[10px] text-zinc-300 leading-tight">{hud.sublabel}</p>
              )}
            </div>
          </div>,
          portalTarget
        )}

      {/* 2. UNIVERSAL FLOATING `← Back` + REMOTE MEDIA ESCAPE BAR ON SUB-PAGES */}
      {isSubPage && !isFullscreen && (
        <div
          data-rabtv-remote-ui="true"
          className="rabtv-vidsrc-protected fixed bottom-16 sm:bottom-4 left-4 z-[99982] flex flex-wrap items-center gap-1.5 max-w-[calc(100vw-2rem)]"
        >
          {/* Smart Back Button -> Returns to Exact Referring Page + All Selections */}
          <button
            type="button"
            onClick={() => performSmartBackNavigation()}
            aria-label={`Back to ${referrer?.label || "Previous Page"}`}
            title={`Return to ${referrer?.label || "Previous Page"} (keeps all your selections)`}
            style={{
              backgroundImage: `url(${IMG_BTN_SECONDARY})`,
              backgroundSize: "100% 100%",
              filter: "var(--rabtv-wrap-filter)",
            }}
            className="flex items-center gap-1.5 rounded-full border border-white/30 px-3.5 py-2 text-xs font-black text-white shadow-[0_10px_28px_rgba(0,0,0,0.88)] hover:scale-105 active:scale-95 transition cursor-pointer"
          >
            <span className="drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
              ← {referrer?.label || "Back"}
            </span>
          </button>

          {/* Accessible Remote / Controller Media Escape Controls on Movie/Details Pages */}
          {isMovieDetailsOrPlayer && (
            <div
              role="toolbar"
              aria-label="Remote Playback Controls"
              className="flex items-center gap-1 rounded-full border border-white/25 bg-zinc-950/92 px-2 py-1 shadow-[0_10px_28px_rgba(0,0,0,0.88)]"
            >
              <button
                type="button"
                onClick={() =>
                  dispatchRemoteMediaAction("rw", { seekSeconds: 15, source: "ui" })
                }
                title="Rewind 15 seconds (Remote Rewind / LB / L1)"
                aria-label="Rewind 15 seconds"
                className="h-7 px-2 rounded-full bg-white/10 hover:bg-white/20 text-[10.5px] font-black text-white cursor-pointer"
              >
                ⏪
              </button>
              <button
                type="button"
                onClick={() => dispatchRemoteMediaAction("toggle", { source: "ui" })}
                title="Play / Pause (Remote Play/Pause / X / Square)"
                aria-label="Play or Pause movie"
                className="h-7 px-2.5 rounded-full bg-white/15 hover:bg-white/25 text-[11px] font-black text-white cursor-pointer"
              >
                ⏯
              </button>
              <button
                type="button"
                onClick={() => dispatchRemoteMediaAction("stop", { source: "ui" })}
                title="Stop Movie & Return (Remote Stop / View / Share)"
                aria-label="Stop playback and return"
                className="h-7 px-2.5 rounded-full bg-red-600/85 hover:bg-red-500 text-[10.5px] font-black text-white cursor-pointer"
              >
                ⏹ Stop
              </button>
              <button
                type="button"
                onClick={() =>
                  dispatchRemoteMediaAction("ff", { seekSeconds: 15, source: "ui" })
                }
                title="Fast Forward 15 seconds (Remote FF / RB / R1)"
                aria-label="Fast Forward 15 seconds"
                className="h-7 px-2 rounded-full bg-white/10 hover:bg-white/20 text-[10.5px] font-black text-white cursor-pointer"
              >
                ⏩
              </button>
              <button
                type="button"
                onClick={() => dispatchRemoteMediaAction("fullscreen", { source: "ui" })}
                title="Toggle Fullscreen (Y / Triangle / F)"
                aria-label="Toggle Fullscreen"
                className="h-7 px-2 rounded-full bg-white/10 hover:bg-white/20 text-[10.5px] font-black text-white cursor-pointer"
              >
                ⛶
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
});

export default GlobalRemoteControlOverlay;
