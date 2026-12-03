// src/components/EndlessMovieOverlay.tsx
/**
 * ============================================================================
 * RABBiT TV — ENDLESS MOVIE PLAYBACK OVERLAY & AUTO-ADVANCE CONTROLLER
 * ============================================================================
 * Mounted ONCE inside __root.tsx so it activates automatically whenever a user
 * watches a movie (/details?id=...&type=movie, /player, or /watch):
 *  - Computes high-similarity Up Next picks (Genre + Rating + Plot/Keywords +
 *    optional non-strict Actor overlap) via endless-movie-engine.ts.
 *  - Dual completion detection:
 *      1. Listens for iframe postMessage & HTML5 video play/pause/timeupdate/ended
 *      2. Tracks buffered runtime timer (e.g. 1h 30m 32s + 5 min buffer = 1h 35m 32s)
 *         and automatically pauses/resumes when playback pauses or resumes.
 *  - Fullscreen-safe "Is the movie over? Would you like to play the next one?"
 *    prompt portaled into document.fullscreenElement || document.body:
 *      - Auto-advances when countdown hits 0 if user doesn't select No
 *      - "Yes" instantly launches the next movie with strict unmuted autoplay
 *      - "No" opens exact predetermined extra-time buttons:
 *        +5m, +10m, +20m, +30m, +50m, +1h, +1.5h, +2h
 *  - Strictly enforces unmuted autoplay (autoplay=1, autoPlay=true, muted=0,
 *    mute=0) on mounted movie iframes & video elements while Endless Mode runs.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState, memo } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import {
  type AppTheme,
  getHardwareLimits,
  getReducedMotion,
} from "@/lib/settings";
import {
  ENDLESS_MOVIE_UPDATED_EVENT,
  ENDLESS_EXTENSION_OPTIONS,
  getEndlessMovieSettings,
  saveEndlessMovieSettings,
  recordEndlessSessionMovieId,
  markEndlessAutoplayPending,
  isEndlessAutoplayPendingFor,
  clearEndlessAutoplayPending,
  shouldStrictAutoplay,
  formatDurationClock,
  computeBufferedTargetSec,
  fetchEndlessMovieBundle,
  parseIframePlaybackMessage,
  isLikelyMoviePlayerIframe,
  enforceStrictAutoplayOnIframe,
  enforceStrictAutoplayOnVideo,
  type EndlessMovieSettings,
  type EndlessMovieBundle,
  type SimilarMoviePick,
} from "@/lib/endless-movie-engine";

const IMG_BROWSE_SHEET =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-browse-sheet-bg.jpg";
const IMG_BTN_SECONDARY =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-action-secondary.jpg";

const ENDLESS_STYLES = `
  @keyframes rabtvEndlessPopIn {
    from { opacity: 0; transform: translateY(16px) scale(0.97); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }
  .rabtv-endless-card {
    animation: rabtvEndlessPopIn 220ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }
`;

export interface EndlessMovieOverlayProps {
  appTheme: AppTheme;
  disabled?: boolean;
}

type PromptPhase = "hidden" | "confirm" | "extend";

function extractActiveMovieFromLocation(
  pathname: string,
  searchStr: string
): { movieId: string; isMovieRoute: boolean } {
  const isCandidateRoute =
    pathname.startsWith("/details") ||
    pathname.startsWith("/player") ||
    pathname.startsWith("/watch");

  if (!isCandidateRoute) {
    return { movieId: "", isMovieRoute: false };
  }

  const sp = new URLSearchParams(searchStr || "");
  const rawType = (sp.get("type") || sp.get("mediaType") || "movie").toLowerCase();
  if (rawType === "tv" || rawType === "series" || rawType === "show") {
    return { movieId: "", isMovieRoute: false };
  }
  const rawId = (sp.get("id") || sp.get("movieId") || sp.get("tmdbId") || "").trim();
  const cleanId = rawId.replace(/^(movie|tv)-/i, "");
  if (!cleanId) {
    return { movieId: "", isMovieRoute: false };
  }
  return { movieId: cleanId, isMovieRoute: true };
}

export const EndlessMovieOverlay = memo(function EndlessMovieOverlay({
  appTheme,
  disabled = false,
}: EndlessMovieOverlayProps) {
  const navigate = useNavigate();
  const locationInfo = useRouterState({
    select: (s) => ({
      pathname: s.location.pathname,
      searchStr: s.location.searchStr || "",
    }),
  });

  const { movieId, isMovieRoute } = useMemo(
    () => extractActiveMovieFromLocation(locationInfo.pathname, locationInfo.searchStr),
    [locationInfo.pathname, locationInfo.searchStr]
  );

  const [settings, setSettings] = useState<EndlessMovieSettings>(() =>
    getEndlessMovieSettings()
  );
  const [isLowRam, setIsLowRam] = useState(() => getHardwareLimits().effectiveMode === "low");
  const [reducedMotion, setReducedMotion] = useState(() => getReducedMotion());

  // Fullscreen-aware portal container so prompt works INSIDE fullscreen movie playback!
  const [portalTarget, setPortalTarget] = useState<Element | null>(() =>
    typeof document !== "undefined"
      ? document.fullscreenElement || (document as any).webkitFullscreenElement || document.body
      : null
  );
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Active movie bundle + queued similar picks
  const [bundle, setBundle] = useState<EndlessMovieBundle | null>(null);
  const [loadingBundle, setLoadingBundle] = useState<boolean>(false);
  const [queueIndex, setQueueIndex] = useState<number>(0);

  // Dual Timer + Pause/Resume State
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [runtimeSec, setRuntimeSec] = useState<number>(95 * 60);
  const [extraTimeSec, setExtraTimeSec] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [pauseSource, setPauseSource] = useState<string>("");
  const [playerDetected, setPlayerDetected] = useState<boolean>(false);
  const [signalSynced, setSignalSynced] = useState<boolean>(false);

  // Prompt Modal & HUD State
  const [promptPhase, setPromptPhase] = useState<PromptPhase>("hidden");
  const [triggerReason, setTriggerReason] = useState<string>("Buffered movie runtime reached");
  const [countdownSec, setCountdownSec] = useState<number>(settings.promptCountdownSec);
  const [hudExpanded, setHudExpanded] = useState<boolean>(false);
  const [statusToast, setStatusToast] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const promptTriggeredForTargetRef = useRef<number>(-1);
  const autoClickedPlayForMovieRef = useRef<string>("");
  const elapsedRef = useRef<number>(0);
  const targetRef = useRef<number>(100 * 60);

  const bufferedTargetSec = useMemo(
    () => computeBufferedTargetSec(runtimeSec, settings.bufferMinutes) + extraTimeSec,
    [runtimeSec, settings.bufferMinutes, extraTimeSec]
  );

  useEffect(() => {
    elapsedRef.current = elapsedSec;
  }, [elapsedSec]);

  useEffect(() => {
    targetRef.current = bufferedTargetSec;
  }, [bufferedTargetSec]);

  const flashToast = useCallback((msg: string) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setStatusToast(msg);
    toastTimerRef.current = window.setTimeout(() => setStatusToast(null), 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Track Fullscreen Element dynamically so prompt renders OVER fullscreen video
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

  // Sync settings changes globally
  useEffect(() => {
    const sync = () => {
      setSettings(getEndlessMovieSettings());
      setIsLowRam(getHardwareLimits().effectiveMode === "low");
      setReducedMotion(getReducedMotion());
    };
    window.addEventListener(ENDLESS_MOVIE_UPDATED_EVENT, sync);
    window.addEventListener("rabtv_settings_updated", sync);
    window.addEventListener("rabtv_ram_mode_updated", sync);
    return () => {
      window.removeEventListener(ENDLESS_MOVIE_UPDATED_EVENT, sync);
      window.removeEventListener("rabtv_settings_updated", sync);
      window.removeEventListener("rabtv_ram_mode_updated", sync);
    };
  }, []);

  // Fetch movie profile + high-similarity queue whenever movieId changes
  useEffect(() => {
    if (disabled || !isMovieRoute || !movieId) {
      setBundle(null);
      setPromptPhase("hidden");
      setHudExpanded(false);
      return;
    }

    let active = true;
    setLoadingBundle(true);
    setBundle(null);
    setQueueIndex(0);
    setElapsedSec(0);
    setExtraTimeSec(0);
    setIsPaused(false);
    setPauseSource("");
    setSignalSynced(false);
    setPromptPhase("hidden");
    promptTriggeredForTargetRef.current = -1;
    recordEndlessSessionMovieId(movieId);

    void fetchEndlessMovieBundle(movieId, settings.bufferMinutes)
      .then((res) => {
        if (!active || !res) return;
        setBundle(res);
        setRuntimeSec(res.current.runtimeSec);
      })
      .finally(() => {
        if (active) setLoadingBundle(false);
      });

    return () => {
      active = false;
    };
  }, [disabled, isMovieRoute, movieId, settings.bufferMinutes]);

  const activeNextPick: SimilarMoviePick | null = useMemo(() => {
    if (!bundle || bundle.queue.length === 0) return null;
    return bundle.queue[queueIndex % bundle.queue.length] || null;
  }, [bundle, queueIndex]);

  // Navigate to the next movie with strict unmuted autoplay armed!
  const handleAdvanceToNextMovie = useCallback(
    (pickOverride?: SimilarMoviePick | null) => {
      const target = pickOverride || activeNextPick;
      if (!target) {
        setPromptPhase("hidden");
        flashToast("No similar movie queued right now.");
        return;
      }

      setPromptPhase("hidden");
      markEndlessAutoplayPending(target.id);
      recordEndlessSessionMovieId(target.id);

      // Exit stale fullscreen element cleanly only if needed so navigation mounts cleanly,
      // then navigate directly to the next movie with autoplay=1 & endless=1!
      navigate({
        to: "/details" as any,
        search: {
          id: target.id,
          type: "movie",
          autoplay: "1",
          endless: "1",
        } as any,
      });

      flashToast(`▶ Up Next: ${target.title} (${target.matchScore}% Match) — Autoplay ON`);
    },
    [activeNextPick, navigate, flashToast]
  );

  // Trigger the "Is the movie over?" prompt cleanly
  const openCompletionPrompt = useCallback(
    (reason: string) => {
      setTriggerReason(reason);
      setCountdownSec(settings.promptCountdownSec);
      setPromptPhase("confirm");
    },
    [settings.promptCountdownSec]
  );

  // Strict Unmuted Autoplay Observer + Native <video> Event Listeners
  useEffect(() => {
    if (disabled || !isMovieRoute || !movieId) return;

    const enforceStrict = shouldStrictAutoplay(movieId);
    const attachedVideos = new WeakSet<HTMLVideoElement>();

    const scanMediaElements = () => {
      let foundPlayer = false;

      // 1. Inspect iframes for movie embeds -> enforce strict unmuted autoplay!
      const iframes = document.querySelectorAll("iframe");
      iframes.forEach((frame) => {
        if (isLikelyMoviePlayerIframe(frame)) {
          foundPlayer = true;
          if (enforceStrict) {
            enforceStrictAutoplayOnIframe(frame);
          }
        }
      });

      // 2. Inspect native <video> tags -> enforce unmuted autoplay + attach play/pause/ended listeners!
      const videos = document.querySelectorAll("video");
      videos.forEach((vid) => {
        foundPlayer = true;
        if (enforceStrict) {
          enforceStrictAutoplayOnVideo(vid);
        }
        if (!attachedVideos.has(vid)) {
          attachedVideos.add(vid);
          vid.addEventListener("play", () => {
            setIsPaused(false);
            setPauseSource("");
            setSignalSynced(true);
          });
          vid.addEventListener("pause", () => {
            if (!vid.ended) {
              setIsPaused(true);
              setPauseSource("Video Paused");
              setSignalSynced(true);
            }
          });
          vid.addEventListener("timeupdate", () => {
            if (Number.isFinite(vid.currentTime) && vid.currentTime > 0) {
              setElapsedSec(Math.floor(vid.currentTime));
              setSignalSynced(true);
            }
            if (Number.isFinite(vid.duration) && vid.duration > 300) {
              setRuntimeSec(Math.floor(vid.duration));
            }
          });
          vid.addEventListener("ended", () => {
            if (settings.enabled) {
              openCompletionPrompt("Playback ended");
            }
          });
        }
      });

      setPlayerDetected(foundPlayer);

      // 3. If user arrived via Endless Auto-Advance and /details has a Watch/Play launch button
      //    before the iframe renders, auto-click it ONCE so playback starts hands-free!
      if (
        !foundPlayer &&
        isEndlessAutoplayPendingFor(movieId) &&
        autoClickedPlayForMovieRef.current !== movieId
      ) {
        const candidates = Array.from(
          document.querySelectorAll<HTMLElement>("button, a[role='button']")
        );
        const playBtn = candidates.find((el) => {
          if (el.closest("[data-rabtv-endless-ui='true']")) return false;
          const txt = (el.textContent || "").replace(/\s+/g, " ").trim();
          return /^(?:▶\s*)?(?:watch\s*now|play\s*movie|play\s*now|stream\s*now|watch\s*movie)$/i.test(
            txt
          );
        });
        if (playBtn) {
          autoClickedPlayForMovieRef.current = movieId;
          clearEndlessAutoplayPending();
          window.setTimeout(() => {
            try {
              playBtn.click();
            } catch {
              // ignore
            }
          }, 450);
        }
      } else if (foundPlayer && isEndlessAutoplayPendingFor(movieId)) {
        clearEndlessAutoplayPending();
      }
    };

    scanMediaElements();
    const obs = new MutationObserver(() => scanMediaElements());
    obs.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["src"],
    });
    const rescanTimer = window.setInterval(scanMediaElements, 3000);

    return () => {
      obs.disconnect();
      window.clearInterval(rescanTimer);
    };
  }, [disabled, isMovieRoute, movieId, settings.enabled, settings.strictAutoplayUnmuted, openCompletionPrompt]);

  // Listen for Cross-Origin Iframe Playback Signals (play / pause / timeupdate / ended)
  useEffect(() => {
    if (disabled || !isMovieRoute || !movieId) return;

    const onMessage = (e: MessageEvent) => {
      const sig = parseIframePlaybackMessage(e.data);
      if (!sig) return;

      setSignalSynced(true);

      if (sig.durationSec && sig.durationSec > 300) {
        setRuntimeSec(Math.floor(sig.durationSec));
      }
      if (sig.currentTimeSec !== undefined && sig.currentTimeSec >= 0) {
        setElapsedSec(Math.floor(sig.currentTimeSec));
      }

      if (sig.type === "pause") {
        setIsPaused(true);
        setPauseSource("Player Paused");
        return;
      }

      if (sig.type === "play") {
        setIsPaused(false);
        setPauseSource("");
        return;
      }

      if (sig.type === "ended" && settings.enabled) {
        // Guard against short pre-roll clips ending 10 seconds in
        const progressedEnough =
          elapsedRef.current >= 120 ||
          (sig.currentTimeSec !== undefined &&
            sig.durationSec !== undefined &&
            sig.durationSec > 600 &&
            sig.currentTimeSec >= sig.durationSec - 90);

        if (progressedEnough && promptPhase === "hidden") {
          openCompletionPrompt("Player signaled movie finished");
        }
      }
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [disabled, isMovieRoute, movieId, settings.enabled, promptPhase, openCompletionPrompt]);

  // Auto-pause counter when browser/app tab is hidden (resumes cleanly on return)
  useEffect(() => {
    if (disabled || !isMovieRoute || !settings.pauseWhenTabHidden) return;
    const onVis = () => {
      if (document.hidden) {
        setIsPaused(true);
        setPauseSource("App Minimized");
      } else {
        setIsPaused((prev) => {
          if (prev && pauseSource === "App Minimized") {
            setPauseSource("");
            return false;
          }
          return prev;
        });
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [disabled, isMovieRoute, settings.pauseWhenTabHidden, pauseSource]);

  // 1-Second Buffered Runtime Counter Loop (Strictly honors Pause / Resume!)
  useEffect(() => {
    if (
      disabled ||
      !isMovieRoute ||
      !movieId ||
      !settings.enabled ||
      isPaused ||
      promptPhase !== "hidden"
    ) {
      return;
    }

    const tick = window.setInterval(() => {
      setElapsedSec((prev) => {
        const next = prev + 1;
        if (
          next >= targetRef.current &&
          promptTriggeredForTargetRef.current !== targetRef.current
        ) {
          promptTriggeredForTargetRef.current = targetRef.current;
          window.setTimeout(() => {
            openCompletionPrompt(
              `Buffered runtime reached (${formatDurationClock(targetRef.current)})`
            );
          }, 0);
        }
        return next;
      });
    }, 1000);

    return () => window.clearInterval(tick);
  }, [
    disabled,
    isMovieRoute,
    movieId,
    settings.enabled,
    isPaused,
    promptPhase,
    openCompletionPrompt,
  ]);

  // 20-Second Auto-Advance Countdown while in "confirm" phase ("Is the movie over?")
  useEffect(() => {
    if (promptPhase !== "confirm") return;
    if (countdownSec <= 0) {
      handleAdvanceToNextMovie();
      return;
    }
    const timer = window.setTimeout(() => {
      setCountdownSec((c) => c - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [promptPhase, countdownSec, handleAdvanceToNextMovie]);

  // Handle predetermined time extension selection when user selects "No, not finished"
  const handleAddMoreTime = useCallback(
    (addedSec: number, label: string) => {
      const baseNow = Math.max(elapsedRef.current, targetRef.current);
      const newExtra = baseNow + addedSec - computeBufferedTargetSec(runtimeSec, settings.bufferMinutes);
      setExtraTimeSec(Math.max(extraTimeSec + addedSec, newExtra));
      promptTriggeredForTargetRef.current = -1;
      setPromptPhase("hidden");
      setIsPaused(false);
      setPauseSource("");
      flashToast(`⏱ Added ${label} — we'll check back when the movie wraps up!`);
    },
    [runtimeSec, settings.bufferMinutes, extraTimeSec, flashToast]
  );

  if (disabled || !isMovieRoute || !movieId) return null;

  const activeGradient =
    appTheme === "red"
      ? "from-red-600 via-rose-600 to-orange-600"
      : appTheme === "midnight"
        ? "from-blue-600 via-cyan-600 to-sky-600"
        : appTheme === "emerald"
          ? "from-emerald-600 via-teal-600 to-green-600"
          : appTheme === "amber"
            ? "from-amber-500 via-amber-600 to-yellow-600"
            : appTheme === "cyan"
              ? "from-cyan-600 via-teal-600 to-blue-600"
              : "from-violet-600 via-purple-600 to-indigo-600";

  const remainingSec = Math.max(0, bufferedTargetSec - elapsedSec);
  const progressPct = Math.min(
    100,
    Math.max(0, Math.round((elapsedSec / Math.max(1, bufferedTargetSec)) * 100))
  );

  return (
    <>
      <style>{ENDLESS_STYLES}</style>

      {/* Brief Status Toast (e.g. "+20 min added") */}
      {statusToast &&
        portalTarget &&
        createPortal(
          <div
            data-rabtv-endless-ui="true"
            style={{ zIndex: 2147483647 }}
            className="rabtv-vidsrc-protected fixed top-4 left-1/2 -translate-x-1/2 rounded-2xl border border-white/25 bg-zinc-950/95 px-4 py-2.5 text-xs font-black text-white shadow-2xl"
          >
            {statusToast}
          </div>,
          portalTarget
        )}

      {/* 1. COMPACT NON-INTRUSIVE ENDLESS MODE HUD PILL (Hidden in Fullscreen unless prompt opens) */}
      {!isFullscreen && promptPhase === "hidden" && (
        <div
          data-rabtv-endless-ui="true"
          className="rabtv-vidsrc-protected fixed bottom-4 left-1/2 -translate-x-1/2 z-[99983] flex flex-col items-center gap-2 max-w-[94vw]"
        >
          {/* Expandable Up-Next & Controls Mini Panel */}
          {hudExpanded && (
            <div className="rabtv-endless-card w-[min(92vw,420px)] rounded-2xl border border-white/25 bg-zinc-950/96 p-3.5 text-white shadow-2xl space-y-3 text-left">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/15">
                <div className="min-w-0">
                  <p className="text-xs font-black text-white truncate">
                    ∞ Endless Movie Playback
                  </p>
                  <p className="text-[10px] text-zinc-400">
                    {signalSynced
                      ? "● Synced with player signals + buffered timer"
                      : playerDetected
                        ? `⏱ Buffered timer (+${settings.bufferMinutes}m buffer) active`
                        : "⏱ Monitoring movie playback"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setHudExpanded(false)}
                  aria-label="Collapse Endless Mode panel"
                  className="h-7 w-7 rounded-lg border border-white/20 bg-black/80 text-[11px] font-black text-zinc-200 cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {/* Timer Progress + Manual Pause/Resume */}
              <div className="rounded-xl border border-white/12 bg-black/75 p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px] font-black">
                  <span className="tabular-nums text-white">
                    {formatDurationClock(elapsedSec)} / {formatDurationClock(bufferedTargetSec)}
                  </span>
                  <span className={isPaused ? "text-amber-300" : "text-emerald-300"}>
                    {isPaused
                      ? `⏸ ${pauseSource || "Paused"}`
                      : `${formatDurationClock(remainingSec)} left`}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r ${activeGradient}`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setIsPaused((p) => {
                        const next = !p;
                        setPauseSource(next ? "Manual Pause" : "");
                        return next;
                      });
                    }}
                    className="rounded-lg border border-white/20 bg-white/10 hover:bg-white/20 px-2.5 py-1 text-[10.5px] font-black text-white cursor-pointer"
                  >
                    {isPaused ? "▶ Resume Timer" : "⏸ Pause Timer"}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSettings(
                        saveEndlessMovieSettings({
                          strictAutoplayUnmuted: !settings.strictAutoplayUnmuted,
                        })
                      )
                    }
                    className={`rounded-lg border px-2.5 py-1 text-[10.5px] font-black cursor-pointer ${
                      settings.strictAutoplayUnmuted
                        ? "border-emerald-400/50 bg-emerald-950/70 text-emerald-200"
                        : "border-white/20 bg-white/10 text-zinc-300"
                    }`}
                  >
                    {settings.strictAutoplayUnmuted ? "🔊 Autoplay Unmuted ON" : "Autoplay OFF"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHudExpanded(false);
                      openCompletionPrompt("Manual check");
                    }}
                    className="rounded-lg border border-amber-400/45 bg-amber-950/60 hover:bg-amber-800/70 px-2.5 py-1 text-[10.5px] font-black text-amber-100 cursor-pointer"
                  >
                    ⏭ Up Next Prompt
                  </button>
                </div>
              </div>

              {/* Queued High-Similarity Next Movie */}
              {loadingBundle ? (
                <p className="text-[11px] text-zinc-400 animate-pulse">
                  Finding highest-similarity next movie (genre, rating, plot &amp; cast)…
                </p>
              ) : activeNextPick ? (
                <div className="rounded-xl border border-white/15 bg-black/80 p-2.5 flex items-center gap-2.5">
                  <img
                    src={activeNextPick.posterUrl}
                    alt={activeNextPick.title}
                    className="h-16 w-11 rounded-lg object-cover shrink-0 border border-white/15"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="rounded-full bg-emerald-500/20 border border-emerald-400/50 px-2 py-0.5 text-[9.5px] font-black text-emerald-300">
                        {activeNextPick.matchScore}% Match
                      </span>
                      <span className="text-[10px] font-bold text-yellow-300">
                        ⭐ {activeNextPick.ratingLabel}
                      </span>
                      <span className="text-[10px] text-zinc-400">{activeNextPick.year}</span>
                    </div>
                    <p className="text-xs font-black text-white truncate">
                      {activeNextPick.title}
                    </p>
                    <p className="text-[9.5px] text-zinc-300 truncate">
                      {activeNextPick.matchReasons.join(" • ")}
                    </p>
                  </div>
                  <div className="flex flex-col gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleAdvanceToNextMovie()}
                      className={`rounded-lg bg-gradient-to-r ${activeGradient} px-2.5 py-1.5 text-[10px] font-black text-white cursor-pointer`}
                    >
                      ▶ Now
                    </button>
                    {bundle && bundle.queue.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setQueueIndex((i) => (i + 1) % bundle.queue.length)}
                        className="rounded-lg border border-white/20 bg-white/10 hover:bg-white/20 px-2 py-1 text-[10px] font-black text-zinc-200 cursor-pointer"
                      >
                        🔀 Swap
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-zinc-400">
                  Queued match ready once movie details load.
                </p>
              )}
            </div>
          )}

          {/* Compact Bottom Bar Pill */}
          <div
            style={{
              backgroundImage: `url(${IMG_BTN_SECONDARY})`,
              backgroundSize: "100% 100%",
              filter: "var(--rabtv-wrap-filter)",
            }}
            className="flex items-center gap-1.5 rounded-full border border-white/25 px-2.5 py-1.5 text-[11px] font-black text-white shadow-[0_10px_28px_rgba(0,0,0,0.88)]"
          >
            <button
              type="button"
              onClick={() =>
                setSettings(saveEndlessMovieSettings({ enabled: !settings.enabled }))
              }
              className={`rounded-full px-2.5 py-1 text-[10.5px] font-black cursor-pointer transition ${
                settings.enabled
                  ? "bg-emerald-500 text-black"
                  : "bg-black/75 text-zinc-300 border border-white/20"
              }`}
              title="Toggle Endless Movie Mode ON or OFF"
            >
              ∞ {settings.enabled ? "Endless ON" : "Endless OFF"}
            </button>

            {settings.enabled && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setIsPaused((p) => {
                      const next = !p;
                      setPauseSource(next ? "Manual Pause" : "");
                      return next;
                    });
                  }}
                  title={isPaused ? "Resume movie timer" : "Pause movie timer"}
                  className="h-6 w-6 rounded-full bg-black/80 hover:bg-white/20 border border-white/20 text-[10px] text-white flex items-center justify-center cursor-pointer"
                >
                  {isPaused ? "▶" : "❚❚"}
                </button>

                <button
                  type="button"
                  onClick={() => setHudExpanded((v) => !v)}
                  className="px-1.5 text-[10.5px] font-extrabold text-zinc-100 hover:text-white tabular-nums cursor-pointer whitespace-nowrap"
                  title="Open Endless Movie Queue & Timer Settings"
                >
                  {isPaused ? "Paused • " : ""}
                  {formatDurationClock(elapsedSec)} / {formatDurationClock(bufferedTargetSec)} ▴
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* 2. FULLSCREEN-SAFE "IS THE MOVIE OVER?" + EXTRA TIME EXTENSION PROMPT */}
      {promptPhase !== "hidden" &&
        portalTarget &&
        createPortal(
          <div
            data-theme={appTheme}
            data-rabtv-endless-ui="true"
            style={{ zIndex: 2147483647 }}
            className="rabtv-vidsrc-protected fixed inset-0 bg-black/82 flex items-center justify-center p-3 sm:p-5 overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Endless Movie Playback Prompt"
          >
            <style>{ENDLESS_STYLES}</style>

            <div
              className={`rabtv-endless-card relative overflow-hidden w-full max-w-xl rounded-3xl border-2 border-white/30 bg-zinc-950/96 text-white shadow-2xl ${
                isLowRam ? "p-4" : "p-5 sm:p-6"
              } space-y-4`}
            >
              {!isLowRam && (
                <>
                  <div
                    className="pointer-events-none absolute inset-0 opacity-70"
                    style={{
                      backgroundImage: `url(${IMG_BROWSE_SHEET})`,
                      backgroundSize: "100% 100%",
                      filter: "var(--rabtv-wrap-filter)",
                    }}
                    aria-hidden="true"
                  />
                  <div
                    className="pointer-events-none absolute inset-3 rounded-2xl bg-black/82"
                    aria-hidden="true"
                  />
                </>
              )}

              {promptPhase === "confirm" ? (
                <div className="relative z-10 space-y-4 text-left">
                  {/* Header */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="rounded-full bg-emerald-500/20 border border-emerald-400/50 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-300">
                        ∞ Endless Movie Mode
                      </span>
                      <span className="rounded-full bg-black/80 border border-white/20 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-300 tabular-nums">
                        Auto-playing next in {countdownSec}s
                      </span>
                    </div>
                    <h2 className="text-lg sm:text-2xl font-black text-white leading-tight">
                      Is the movie over? Would you like to play the next one?
                    </h2>
                    <p className="text-[11px] text-zinc-300">
                      {triggerReason} • Strict unmuted autoplay is ready for the next movie.
                    </p>
                  </div>

                  {/* High-Similarity Next Movie Card */}
                  {activeNextPick && (
                    <div className="rounded-2xl border border-white/20 bg-black/82 overflow-hidden flex flex-col sm:flex-row">
                      <div className="relative sm:w-32 h-40 sm:h-auto bg-black shrink-0">
                        <img
                          src={activeNextPick.posterUrl}
                          alt={activeNextPick.title}
                          className="w-full h-full object-cover object-center"
                        />
                        <span className="absolute top-2 left-2 rounded-full bg-emerald-600/95 px-2 py-0.5 text-[10px] font-black text-white shadow">
                          {activeNextPick.matchScore}% Match
                        </span>
                      </div>

                      <div className="p-3.5 flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-center gap-2 flex-wrap text-[11px] font-bold">
                          <span className="text-yellow-300">⭐ {activeNextPick.ratingLabel}</span>
                          {activeNextPick.year && (
                            <span className="text-zinc-300">{activeNextPick.year}</span>
                          )}
                          <span className="text-emerald-300 text-[10px] uppercase font-black">
                            🔊 Unmuted Autoplay
                          </span>
                        </div>
                        <h3 className="text-base sm:text-lg font-black text-white leading-snug">
                          {activeNextPick.title}
                        </h3>
                        <div className="flex flex-wrap gap-1">
                          {activeNextPick.matchReasons.map((r) => (
                            <span
                              key={r}
                              className="rounded-full bg-white/10 border border-white/15 px-2 py-0.5 text-[9.5px] font-bold text-zinc-200"
                            >
                              {r}
                            </span>
                          ))}
                        </div>
                        {activeNextPick.overview && (
                          <p className="text-[11px] text-zinc-300 line-clamp-2 leading-relaxed">
                            {activeNextPick.overview}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Countdown Progress Bar */}
                  {!reducedMotion && (
                    <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                      <div
                        className={`h-full rounded-full bg-gradient-to-r ${activeGradient} transition-all duration-1000 linear`}
                        style={{
                          width: `${Math.max(
                            0,
                            Math.round((countdownSec / Math.max(1, settings.promptCountdownSec)) * 100)
                          )}%`,
                        }}
                      />
                    </div>
                  )}

                  {/* Primary Action Buttons */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleAdvanceToNextMovie()}
                      className={`rounded-2xl bg-gradient-to-r ${activeGradient} py-3 px-4 text-xs sm:text-sm font-black uppercase tracking-wider text-white shadow-xl cursor-pointer transition hover:scale-[1.02]`}
                    >
                      ▶ Yes, Play Next Now
                    </button>

                    <button
                      type="button"
                      onClick={() => setPromptPhase("extend")}
                      className="rounded-2xl border-2 border-amber-400/70 bg-amber-950/75 hover:bg-amber-800/80 py-3 px-4 text-xs sm:text-sm font-black uppercase tracking-wider text-amber-100 cursor-pointer transition hover:scale-[1.02]"
                    >
                      ✋ No, Still Watching
                    </button>
                  </div>

                  {/* Secondary Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                    {bundle && bundle.queue.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setQueueIndex((i) => (i + 1) % bundle.queue.length);
                          setCountdownSec(settings.promptCountdownSec);
                        }}
                        className="rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 px-3 py-1.5 font-extrabold text-white cursor-pointer"
                      >
                        🔀 Pick Different Similar Movie
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setSettings(saveEndlessMovieSettings({ enabled: false }));
                        setPromptPhase("hidden");
                      }}
                      className="rounded-xl border border-white/15 bg-black/75 hover:bg-white/10 px-3 py-1.5 font-bold text-zinc-300 cursor-pointer ml-auto"
                    >
                      ⏹ Turn Off Endless Mode
                    </button>
                  </div>
                </div>
              ) : (
                /* STEP 2: PREDETERMINED EXTRA TIME BUTTONS WHEN USER SELECTS "NO" */
                <div className="relative z-10 space-y-4 text-left">
                  <div className="flex items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <span className="rounded-full bg-amber-500/20 border border-amber-400/50 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-200">
                        ⏱ Movie Still Playing
                      </span>
                      <h2 className="text-lg sm:text-xl font-black text-white">
                        How much more time does the movie need?
                      </h2>
                      <p className="text-[11px] text-zinc-300">
                        Pick an extra buffer below — we&apos;ll keep watching quietly and ask again when it finishes.
                      </p>
                    </div>
                  </div>

                  {/* Exact 8 Predetermined Time Buttons: 5m, 10m, 20m, 30m, 50m, 1h, 1.5h, 2h */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {ENDLESS_EXTENSION_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleAddMoreTime(opt.seconds, opt.label)}
                        className={`rounded-2xl border border-white/25 bg-black/80 hover:bg-gradient-to-r hover:${activeGradient} py-3 px-3 text-xs sm:text-sm font-black text-white shadow-lg cursor-pointer transition hover:scale-[1.03] active:scale-95`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setCountdownSec(settings.promptCountdownSec);
                        setPromptPhase("confirm");
                      }}
                      className="rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 px-3.5 py-2 text-xs font-extrabold text-white cursor-pointer"
                    >
                      ← Back
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSettings(saveEndlessMovieSettings({ enabled: false }));
                        setPromptPhase("hidden");
                      }}
                      className="rounded-xl border border-white/15 bg-black/75 hover:bg-white/10 px-3.5 py-2 text-xs font-bold text-zinc-300 cursor-pointer"
                    >
                      ⏹ Turn Off Endless Mode
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>,
          portalTarget
        )}
    </>
  );
});

export default EndlessMovieOverlay;
