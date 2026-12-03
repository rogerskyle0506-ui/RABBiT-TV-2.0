// src/components/GlobalRemoteControlOverlay.tsx
/**
 * ============================================================================
 * RABBiT TV — HEADLESS UNIVERSAL REMOTE & SMART BACK BRIDGE (ZERO ON-SCREEN UI!)
 * ============================================================================
 * Mounted ONCE inside __root.tsx:
 *  - ZERO permanent on-screen buttons, ZERO floating Back pill, ZERO media bar.
 *  - Connects physical Projector / Google TV / Fire TV / Samsung / LG / CEC
 *    remotes, PlayStation & Xbox controllers, and iOS/Bluetooth Media Session
 *    keys directly to TanStack Router (`router.history.back()`) & active players.
 *  - Records full route + search params (`id`, `type`, `season`, `episode`, etc.)
 *    + vertical scroll position so Back ALWAYS restores the exact referring page
 *    (never sample content!) and 3 Back presses cleanly exits the app.
 *  - Only shows a brief 1.6s non-blocking (`pointer-events-none`) status HUD
 *    when a physical remote/controller button is pressed.
 */

import React, { useEffect, useMemo, useRef, useState, memo } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { type AppTheme, getHardwareLimits } from "@/lib/settings";
import {
  REMOTE_HUD_FEEDBACK_EVENT,
  initGlobalRemoteMediaController,
  registerRemoteRouterAdapter,
  recordRouteVisit,
  saveRouteScrollPosition,
  type RemoteHudFeedback,
  type NavStackEntry,
} from "@/lib/remote-media-controller";

const REMOTE_HUD_STYLES = `
  @keyframes rabtvRemoteHudPop {
    0% { opacity: 0; transform: translate3d(-50%, -12px, 0) scale(0.92); }
    16% { opacity: 1; transform: translate3d(-50%, 0, 0) scale(1); }
    84% { opacity: 1; transform: translate3d(-50%, 0, 0) scale(1); }
    100% { opacity: 0; transform: translate3d(-50%, -8px, 0) scale(0.96); }
  }
  .rabtv-remote-hud {
    animation: rabtvRemoteHudPop 1650ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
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
  const router = useRouter();
  const navigate = useNavigate();
  const locationInfo = useRouterState({
    select: (s) => ({
      pathname: s.location.pathname || "/",
      searchStr: s.location.searchStr || "",
      search: (s.location.search || {}) as Record<string, unknown>,
    }),
  });

  const [isLowRam, setIsLowRam] = useState(() => getHardwareLimits().effectiveMode === "low");
  const [hud, setHud] = useState<RemoteHudFeedback | null>(null);
  const [portalTarget, setPortalTarget] = useState<Element | null>(() =>
    typeof document !== "undefined"
      ? document.fullscreenElement || (document as any).webkitFullscreenElement || document.body
      : null
  );

  const hudTimerRef = useRef<number | null>(null);

  // Wire TanStack Router's native history.back() + exact searchObj fallback
  const routerAdapter = useMemo(
    () => ({
      goHistoryBack: (): boolean => {
        try {
          if (router?.history && typeof router.history.canGoBack === "function") {
            if (router.history.canGoBack()) {
              router.history.back();
              return true;
            }
            return false;
          }
          if (typeof window !== "undefined" && window.history.length > 1) {
            window.history.back();
            return true;
          }
          return false;
        } catch {
          return false;
        }
      },
      navigateToEntry: (entry: NavStackEntry): void => {
        try {
          navigate({
            to: entry.pathname as any,
            search: (entry.searchObj || {}) as any,
          });
        } catch {
          navigate({ to: "/" });
        }
      },
    }),
    [router, navigate]
  );

  useEffect(() => {
    registerRemoteRouterAdapter(routerAdapter);
    return () => registerRemoteRouterAdapter(null);
  }, [routerAdapter]);

  // Initialize headless hardware remote, gamepad, Capacitor Back & iOS Media Session bridge
  useEffect(() => {
    if (disabled) return;
    const teardown = initGlobalRemoteMediaController();

    const onHud = (e: Event) => {
      const detail = (e as CustomEvent<RemoteHudFeedback>)?.detail;
      if (!detail) return;
      setHud(detail);
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
      hudTimerRef.current = window.setTimeout(() => setHud(null), 1700);
    };

    const onRam = () => setIsLowRam(getHardwareLimits().effectiveMode === "low");

    window.addEventListener(REMOTE_HUD_FEEDBACK_EVENT, onHud);
    window.addEventListener("rabtv_ram_mode_updated", onRam);

    return () => {
      teardown();
      window.removeEventListener(REMOTE_HUD_FEEDBACK_EVENT, onHud);
      window.removeEventListener("rabtv_ram_mode_updated", onRam);
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    };
  }, [disabled]);

  // Keep brief HUD toast visible even inside fullscreen video
  useEffect(() => {
    const syncFs = () => {
      const fsEl =
        document.fullscreenElement || (document as any).webkitFullscreenElement;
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

  // Record every route visit (with full search params + parsed search object) & scroll position
  useEffect(() => {
    recordRouteVisit(
      locationInfo.pathname,
      locationInfo.searchStr,
      locationInfo.search
    );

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
  }, [locationInfo.pathname, locationInfo.searchStr, locationInfo.search]);

  if (disabled || !hud || !portalTarget) return null;

  return createPortal(
    <>
      <style>{REMOTE_HUD_STYLES}</style>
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
      </div>
    </>,
    portalTarget
  );
});

export default GlobalRemoteControlOverlay;