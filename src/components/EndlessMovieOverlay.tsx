// src/components/EndlessMovieOverlay.tsx
/**
 * ============================================================================
 * RABBiT TV — CONTINUOUS VIDEO PLAYBACK CONTROLLER (MOVIES + TV BINGE MODE)
 * ============================================================================
 * Mounted ONCE inside __root.tsx for BOTH Movies & TV Shows:
 *  1. Zero Background Loading Video Bleed & Rock-Solid Synced Clock:
 *       - Strictly ignores looping, hidden, wallpaper, intro, or short (<5m)
 *         <video> elements (fixes looping loading audio & 0:00 timer resets!).
 *       - Proactively silences any background loading <video> once the movie
 *         or episode iframe is mounted.
 *  2. Exact Progress Mirroring & Direct Auto-Advance:
 *       - When the player emits play/pause/timeupdate/ended signals, the clock
 *         mirrors the exact movie/episode timestamp & pauses/resumes in lockstep.
 *       - Because live end-state signals are supported, automatically advances
 *         directly to the next movie or next episode when playback ends (brief
 *         3-second Cancelable toast — no intrusive prompt needed!).
 *       - If a silent iframe sends zero postMessage events, falls back cleanly
 *         to the buffered runtime timer + "Is the movie over?" & +5m..+2h picker.
 *  3. Exact Inline Metadata Row Placement on /details:
 *       - Mounts "Enable Continuous Video Playback" / "Disable Continuous Video
 *         Playback" at the FAR RIGHT (within boundaries!) of the Rating / Year /
 *         Runtime metadata line — NEVER floating over the video and NEVER inside
 *         the Add to My List / Mark Watched action row!
 *  4. TV Show Binge-Watching (Exact Next Episode on the SAME Provider):
 *       - Detects active (season, episode) from the active iframe URL or query,
 *         resolves S{s} E{e+1} (or S{s+1} E1 at season end) from TMDB, and
 *         switches the EXACT SAME provider iframe cleanly to the next episode
 *         with strict unmuted autoplay (even inside fullscreen!).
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
  computeEndZoneWindowSec,
  isActualFeatureVideo,
  silenceBackgroundLoadingVideos,
  fetchEndlessMovieBundle,
  fetchEndlessTvBundle,
  parseTvEpisodeFromIframeUrl,
  buildNextEpisodeIframeUrl,
  parseIframePlaybackMessage,
  isLikelyMoviePlayerIframe,
  enforceStrictAutoplayOnIframe,
  enforceStrictAutoplayOnVideo,
  sendUnmutedPlaySignalsToIframe,
  type EndlessMovieSettings,
  type EndlessMovieBundle,
  type EndlessTvBundle,
  type SimilarMoviePick,
} from "@/lib/endless-movie-engine";
import {
  REMOTE_MEDIA_ACTION_EVENT,
  type RemoteMediaActionDetail,
} from "@/lib/remote-media-controller";

const IMG_BROWSE_SHEET =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-browse-sheet-bg.jpg";
const IMG_PILL_ACTIVE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-active-crimson.jpg";
const IMG_PILL_INACTIVE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-inactive-dark.jpg";

const ENDLESS_STYLES = `
  @keyframes rabtvEndlessPopIn {
    from { opacity: 0; transform: translateY(14px) scale(0.97); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }
  .rabtv-endless-card {
    animation: rabtvEndlessPopIn 220ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }
  .rabtv-endless-meta-slot {
    margin-left: auto;
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    max-width: 100%;
    box-sizing: border-box;
  }
  .rabtv-endless-toggle-btn {
    position: relative;
    overflow: hidden;
    border: 1px solid rgba(255, 255, 255, 0.25);
    contain: layout paint;
    transition: transform 150ms ease, border-color 150ms ease;
  }
  .rabtv-endless-toggle-btn:hover { transform: scale(1.02); }
  .rabtv-endless-toggle-btn:active { transform: scale(0.97); }
`;

export interface EndlessMovieOverlayProps {
  appTheme: AppTheme;
  disabled?: boolean;
}

type PromptPhase = "hidden" | "confirm" | "extend";

function extractActiveMediaFromLocation(
  pathname: string,
  searchStr: string
): {
  mediaId: string;
  mediaType: "movie" | "tv";
  urlSeason: number;
  urlEpisode: number;
  isMediaRoute: boolean;
} {
  const isCandidateRoute =
    pathname.startsWith("/details") ||
    pathname.startsWith("/player") ||
    pathname.startsWith("/watch");

  if (!isCandidateRoute) {
    return {
      mediaId: "",
      mediaType: "movie",
      urlSeason: 1,
      urlEpisode: 1,
      isMediaRoute: false,
    };
  }

  const sp = new URLSearchParams(searchStr || "");
  const rawType = (sp.get("type") || sp.get("mediaType") || "movie").toLowerCase();
  const mediaType: "movie" | "tv" =
    rawType === "tv" || rawType === "series" || rawType === "show" ? "tv" : "movie";
  const rawId = (
    sp.get("id") ||
    sp.get("movieId") ||
    sp.get("tmdbId") ||
    ""
  ).trim();
  const cleanId = rawId.replace(/^(movie|tv)-/i, "");
  if (!cleanId) {
    return {
      mediaId: "",
      mediaType,
      urlSeason: 1,
      urlEpisode: 1,
      isMediaRoute: false,
    };
  }

  const sNum = parseInt(sp.get("season") || sp.get("s") || "1", 10);
  const eNum = parseInt(sp.get("episode") || sp.get("e") || sp.get("ep") || "1", 10);

  return {
    mediaId: cleanId,
    mediaType,
    urlSeason: Number.isFinite(sNum) && sNum >= 1 ? sNum : 1,
    urlEpisode: Number.isFinite(eNum) && eNum >= 1 ? eNum : 1,
    isMediaRoute: true,
  };
}

/**
 * Finds the exact Rating / Year / Runtime metadata flex row on /details
 * (explicitly avoiding the Add to My List / Mark Watched button bar) and
 * returns a right-aligned portal host span strictly inside its boundaries.
 */
function findOrCreateDetailsMetadataSlot(): HTMLSpanElement | null {
  if (typeof document === "undefined") return null;

  // Reuse existing connected slot if still inside <main>
  const existing = document.querySelector<HTMLSpanElement>(
    "main [data-rabtv-continuous-slot='true']"
  );
  if (existing && existing.isConnected) {
    return existing;
  }

  const mainEl = document.querySelector("main") || document.body;
  if (!mainEl) return null;

  const yearRx = /\b(19\d{2}|20\d{2})\b/;
  const ratingRx = /(⭐|★|\/\s*10|\b\d\.\d\b)/;
  const runtimeRx = /(\b\d+\s*h(?:\s*\d+\s*m)?\b|\b\d{2,3}\s*(?:min|mins|m)\b|\bseason\s*\d|\bseasons?\b|\bepisodes?\b)/i;
  const actionRowRx = /(add to my list|in my list|mark watched|watched|watch later|favorite|report down)/i;

  const candidates = Array.from(mainEl.querySelectorAll<HTMLElement>("div, section"));
  let bestRow: HTMLElement | null = null;
  let bestScore = -1;

  for (const el of candidates) {
    if (
      el.closest("[data-rabtv-endless-ui='true']") ||
      el.closest("[data-rabtv-remote-ui='true']") ||
      el.closest("[role='dialog']") ||
      el.closest("header") ||
      el.closest("footer")
    ) {
      continue;
    }

    const st = window.getComputedStyle(el);
    if (st.display !== "flex" && st.display !== "inline-flex") continue;
    if (st.flexDirection === "column") continue;

    const rect = el.getBoundingClientRect();
    if (rect.width < 240 || rect.height < 18 || rect.height > 120) continue;

    const txt = (el.textContent || "").replace(/\s+/g, " ").trim();
    if (!txt || txt.length > 260) continue;
    if (actionRowRx.test(txt)) continue;

    // Exclude containers that hold primary action buttons like Watch Now / Add to My List
    const innerButtons = el.querySelectorAll("button, a").length;
    if (innerButtons > 2) continue;

    const hasYear = yearRx.test(txt);
    const hasRating = ratingRx.test(txt);
    const hasRuntime = runtimeRx.test(txt);

    // Must match at least two of {Year, Rating, Runtime/Minutes/Seasons}
    const hits = (hasYear ? 1 : 0) + (hasRating ? 1 : 0) + (hasRuntime ? 1 : 0);
    if (hits < 2) continue;

    // Prefer the tightest, widest, highest-specificity metadata line
    const score = hits * 100 + (hasRuntime ? 35 : 0) + (hasRating ? 25 : 0) - txt.length * 0.25;
    if (score > bestScore) {
      bestScore = score;
      bestRow = el;
    }
  }

  if (!bestRow) return null;

  // Ensure the metadata row spans full available width & wraps cleanly within its boundary
  bestRow.style.width = "100%";
  bestRow.style.flexWrap = "wrap";
  bestRow.style.alignItems = "center";

  const slot = document.createElement("span");
  slot.setAttribute("data-rabtv-continuous-slot", "true");
  slot.setAttribute("data-rabtv-endless-ui", "true");
  slot.className = "rabtv-endless-meta-slot";
  bestRow.appendChild(slot);
  return slot;
}

function findActiveMediaIframe(): HTMLIFrameElement | null {
  if (typeof document === "undefined") return null;
  const frames = Array.from(document.querySelectorAll<HTMLIFrameElement>("iframe")).filter(
    (f) => isLikelyMoviePlayerIframe(f)
  );
  if (frames.length === 0) return null;
  frames.sort((a, b) => {
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    return rb.width * rb.height - ra.width * ra.height;
  });
  return frames[0] || null;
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

  const { mediaId, mediaType, urlSeason, urlEpisode, isMediaRoute } = useMemo(
    () => extractActiveMediaFromLocation(locationInfo.pathname, locationInfo.searchStr),
    [locationInfo.pathname, locationInfo.searchStr]
  );

  const [settings, setSettings] = useState<EndlessMovieSettings>(() =>
    getEndlessMovieSettings()
  );
  const [isLowRam, setIsLowRam] = useState(() => getHardwareLimits().effectiveMode === "low");
  const [reducedMotion, setReducedMotion] = useState(() => getReducedMotion());

  // Portal targets: fullscreen-aware overlay target + inline /details metadata-row slot!
  const [portalTarget, setPortalTarget] = useState<Element | null>(() =>
    typeof document !== "undefined"
      ? document.fullscreenElement || (document as any).webkitFullscreenElement || document.body
      : null
  );
  const [metaSlotEl, setMetaSlotEl] = useState<HTMLSpanElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Movie similarity bundle + TV show season/episode bundle
  const [movieBundle, setMovieBundle] = useState<EndlessMovieBundle | null>(null);
  const [tvBundle, setTvBundle] = useState<EndlessTvBundle | null>(null);
  const [loadingBundle, setLoadingBundle] = useState<boolean>(false);
  const [queueIndex, setQueueIndex] = useState<number>(0);

  // Active TV season & episode (auto-tracks iframe src changes on /details!)
  const [tvSeason, setTvSeason] = useState<number>(urlSeason);
  const [tvEpisode, setTvEpisode] = useState<number>(urlEpisode);

  // Accurate Synced Timer + Pause/Resume State
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [runtimeSec, setRuntimeSec] = useState<number>(95 * 60);
  const [extraTimeSec, setExtraTimeSec] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [pauseSource, setPauseSource] = useState<string>("");
  const [playerDetected, setPlayerDetected] = useState<boolean>(false);
  const [signalSynced, setSignalSynced] = useState<boolean>(false);

  // Direct Auto-Advance (3-second cancelable toast when signal-synced player ends!)
  const [directAdvanceSec, setDirectAdvanceSec] = useState<number | null>(null);

  // Fallback Silent-Iframe Prompt Modal ("Is the movie/episode over?" + 8 time extensions)
  const [promptPhase, setPromptPhase] = useState<PromptPhase>("hidden");
  const [triggerReason, setTriggerReason] = useState<string>("Buffered runtime reached");
  const [countdownSec, setCountdownSec] = useState<number>(settings.promptCountdownSec);
  const [queueModalOpen, setQueueModalOpen] = useState<boolean>(false);
  const [statusToast, setStatusToast] = useState<string | null>(null);

  const [directAdvanceHeadline, setDirectAdvanceHeadline] = useState<string>("");
  const [userCancelledEndZone, setUserCancelledEndZone] = useState<boolean>(false);

  const toastTimerRef = useRef<number | null>(null);
  const endZonePauseTimerRef = useRef<number | null>(null);
  const promptTriggeredForTargetRef = useRef<number>(-1);
  const directAdvanceTriggeredKeyRef = useRef<string>("");
  const autoClickedPlayForMediaRef = useRef<string>("");
  const pendingAdvanceWhenBundleReadyRef = useRef<boolean>(false);
  const playerDurationLockedRef = useRef<boolean>(false);
  const elapsedRef = useRef<number>(0);
  const runtimeSecRef = useRef<number>(95 * 60);
  const targetRef = useRef<number>(100 * 60);
  const signalSyncedRef = useRef<boolean>(false);
  const lastSignalTimeUpdateAtRef = useRef<number>(0);

  // When signalSynced === true, display & target exact movie/episode duration (NO artificial buffer!)
  // When signalSynced === false (silent iframe), use buffered target (+5 min + any user extension).
  const displayTargetSec = useMemo(() => {
    if (signalSynced) {
      return Math.max(60, runtimeSec + extraTimeSec);
    }
    return (
      computeBufferedTargetSec(
        runtimeSec,
        settings.bufferMinutes,
        mediaType === "tv" ? 45 * 60 : 95 * 60
      ) + extraTimeSec
    );
  }, [signalSynced, runtimeSec, settings.bufferMinutes, extraTimeSec, mediaType]);

  useEffect(() => {
    elapsedRef.current = elapsedSec;
  }, [elapsedSec]);

  useEffect(() => {
    runtimeSecRef.current = runtimeSec;
  }, [runtimeSec]);

  useEffect(() => {
    targetRef.current = displayTargetSec;
  }, [displayTargetSec]);

  useEffect(() => {
    signalSyncedRef.current = signalSynced;
  }, [signalSynced]);

  const flashToast = useCallback((msg: string) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setStatusToast(msg);
    toastTimerRef.current = window.setTimeout(() => setStatusToast(null), 3400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (endZonePauseTimerRef.current) window.clearTimeout(endZonePauseTimerRef.current);
    };
  }, []);

  // Sync TV season/episode from URL changes
  useEffect(() => {
    if (mediaType === "tv") {
      setTvSeason(urlSeason);
      setTvEpisode(urlEpisode);
    }
  }, [mediaType, mediaId, urlSeason, urlEpisode]);

  // Track Fullscreen Element dynamically so banners/prompts render OVER fullscreen video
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

  // Sync global settings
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

  // Locate the /details metadata row (Rating / Year / Runtime) to mount the far-right toggle
  useEffect(() => {
    if (disabled || !isMediaRoute || !mediaId) {
      setMetaSlotEl(null);
      return;
    }

    const locate = () => {
      const slot = findOrCreateDetailsMetadataSlot();
      setMetaSlotEl((prev) => (prev === slot ? prev : slot));
    };

    locate();
    const obs = new MutationObserver(() => locate());
    obs.observe(document.body, { childList: true, subtree: true });
    const t1 = window.setTimeout(locate, 500);
    const t2 = window.setTimeout(locate, 1600);

    return () => {
      obs.disconnect();
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      const stale = document.querySelector<HTMLSpanElement>(
        "main [data-rabtv-continuous-slot='true']"
      );
      if (stale) stale.remove();
      setMetaSlotEl(null);
    };
  }, [disabled, isMediaRoute, mediaId, mediaType]);

  // Fetch Movie similarity queue OR TV season/episode binge bundle
  useEffect(() => {
    if (disabled || !isMediaRoute || !mediaId) {
      setMovieBundle(null);
      setTvBundle(null);
      setPromptPhase("hidden");
      setDirectAdvanceSec(null);
      setQueueModalOpen(false);
      return;
    }

    let active = true;
    setLoadingBundle(true);
    setElapsedSec(0);
    setExtraTimeSec(0);
    setIsPaused(false);
    setPauseSource("");
    setSignalSynced(false);
    setPromptPhase("hidden");
    setDirectAdvanceSec(null);
    setDirectAdvanceHeadline("");
    setUserCancelledEndZone(false);
    promptTriggeredForTargetRef.current = -1;
    directAdvanceTriggeredKeyRef.current = "";
    pendingAdvanceWhenBundleReadyRef.current = false;
    playerDurationLockedRef.current = false;
    lastSignalTimeUpdateAtRef.current = 0;
    if (endZonePauseTimerRef.current) {
      window.clearTimeout(endZonePauseTimerRef.current);
      endZonePauseTimerRef.current = null;
    }

    if (mediaType === "movie") {
      setTvBundle(null);
      setQueueIndex(0);
      recordEndlessSessionMovieId(mediaId);

      void fetchEndlessMovieBundle(mediaId, settings.bufferMinutes)
        .then((res) => {
          if (!active || !res) return;
          setMovieBundle(res);
          // Never overwrite exact stream duration if the video player already reported it!
          if (!playerDurationLockedRef.current) {
            setRuntimeSec(res.current.runtimeSec);
          }
        })
        .finally(() => {
          if (active) setLoadingBundle(false);
        });
    } else {
      setMovieBundle(null);
      void fetchEndlessTvBundle(mediaId, tvSeason, tvEpisode)
        .then((res) => {
          if (!active || !res) return;
          setTvBundle(res);
          if (!playerDurationLockedRef.current) {
            setRuntimeSec(res.currentRuntimeSec);
          }
        })
        .finally(() => {
          if (active) setLoadingBundle(false);
        });
    }

    return () => {
      active = false;
    };
  }, [disabled, isMediaRoute, mediaId, mediaType, tvSeason, tvEpisode, settings.bufferMinutes]);

  const activeNextMoviePick: SimilarMoviePick | null = useMemo(() => {
    if (!movieBundle || movieBundle.queue.length === 0) return null;
    return movieBundle.queue[queueIndex % movieBundle.queue.length] || null;
  }, [movieBundle, queueIndex]);

  // Execute advance to NEXT EPISODE (exact same provider!) OR NEXT SIMILAR MOVIE!
  const handleAdvanceNext = useCallback(
    (movieOverride?: SimilarMoviePick | null) => {
      setPromptPhase("hidden");
      setDirectAdvanceSec(null);

      // ======================================================================
      // TV SHOW BINGE MODE: Advance to EXACT NEXT EPISODE on the SAME PROVIDER!
      // ======================================================================
      if (mediaType === "tv" && tvBundle) {
        if (tvBundle.nextEpisode) {
          const nextEp = tvBundle.nextEpisode;
          const iframe = findActiveMediaIframe();
          const currentSrc = iframe?.getAttribute("src") || "";
          const rewrittenUrl = buildNextEpisodeIframeUrl(
            currentSrc,
            tvBundle.currentSeason,
            tvBundle.currentEpisode,
            nextEp.season,
            nextEp.episode
          );

          // 1. If we have an active provider iframe, directly swap its src to the exact
          //    next episode on that SAME provider (works even inside Fullscreen!)
          if (iframe && rewrittenUrl) {
            iframe.dataset.rabtvAutoplaySrc = rewrittenUrl;
            iframe.setAttribute("src", rewrittenUrl);
            const onLoad = () => {
              sendUnmutedPlaySignalsToIframe(iframe);
              window.setTimeout(() => sendUnmutedPlaySignalsToIframe(iframe), 1400);
            };
            iframe.addEventListener("load", onLoad, { once: true });

            setTvSeason(nextEp.season);
            setTvEpisode(nextEp.episode);
            setElapsedSec(0);
            setExtraTimeSec(0);
            setIsPaused(false);
            setPauseSource("");
            promptTriggeredForTargetRef.current = -1;
            directAdvanceTriggeredKeyRef.current = "";

            // Keep URL search params cleanly updated without tearing down fullscreen/provider!
            try {
              const u = new URL(window.location.href);
              u.searchParams.set("season", String(nextEp.season));
              u.searchParams.set("episode", String(nextEp.episode));
              window.history.replaceState(window.history.state, "", u.pathname + u.search);
            } catch {
              // ignore
            }

            flashToast(
              `▶ Up Next (Same Provider): S${nextEp.season} E${nextEp.episode} — ${nextEp.episodeName}`
            );
            return;
          }

          // 2. Fallback: if no iframe URL matched, try clicking the exact next episode button
          //    in the same season on /details, or route with season & episode params!
          if (!nextEp.isNextSeason) {
            const epBtns = Array.from(document.querySelectorAll<HTMLElement>("button"));
            const targetBtn = epBtns.find((b) => {
              if (b.closest("[data-rabtv-endless-ui='true']")) return false;
              const t = (b.textContent || "").replace(/\s+/g, " ").trim();
              return new RegExp(
                `^(?:S${nextEp.season}\\s*)?(?:E|Ep\\.?|Episode\\s*)${nextEp.episode}\\b`,
                "i"
              ).test(t);
            });
            if (targetBtn) {
              targetBtn.click();
              setTvSeason(nextEp.season);
              setTvEpisode(nextEp.episode);
              setElapsedSec(0);
              flashToast(`▶ Playing S${nextEp.season} E${nextEp.episode} — ${nextEp.episodeName}`);
              return;
            }
          }

          markEndlessAutoplayPending(mediaId);
          navigate({
            to: "/details" as any,
            search: {
              id: mediaId,
              type: "tv",
              season: String(nextEp.season),
              episode: String(nextEp.episode),
              autoplay: "1",
              endless: "1",
            } as any,
          });
          flashToast(`▶ Loading S${nextEp.season} E${nextEp.episode} — ${nextEp.episodeName}`);
          return;
        }

        // Series finale reached -> advance to recommended similar TV series if available
        if (tvBundle.fallbackSimilarShow) {
          const simShow = tvBundle.fallbackSimilarShow;
          markEndlessAutoplayPending(simShow.id);
          navigate({
            to: "/details" as any,
            search: {
              id: simShow.id,
              type: "tv",
              season: "1",
              episode: "1",
              autoplay: "1",
              endless: "1",
            } as any,
          });
          flashToast(`▶ Series Finale Complete! Up Next: ${simShow.title}`);
          return;
        }

        flashToast("🏁 You reached the latest episode of this series!");
        return;
      }

      // ======================================================================
      // MOVIE MODE: Advance to Highest-Similarity Next Movie!
      // ======================================================================
      const target = movieOverride || activeNextMoviePick;
      if (!target) {
        if (loadingBundle) {
          pendingAdvanceWhenBundleReadyRef.current = true;
          flashToast("⏳ Loading your next high-similarity movie…");
          return;
        }
        // Emergency re-fetch if queue wasn't loaded yet
        pendingAdvanceWhenBundleReadyRef.current = true;
        void fetchEndlessMovieBundle(mediaId, settings.bufferMinutes).then((res) => {
          if (res) setMovieBundle(res);
        });
        flashToast("⏳ Finding next similar movie…");
        return;
      }

      markEndlessAutoplayPending(target.id);
      recordEndlessSessionMovieId(target.id);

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
    [mediaType, tvBundle, mediaId, activeNextMoviePick, loadingBundle, settings.bufferMinutes, navigate, flashToast]
  );

  // Trigger completion:
  // - If player supports real-time signals (signalSynced === true), auto-advance directly
  //   with a quick cancelable countdown banner (3s at exact end, 5s on end-zone pause failsafe).
  // - Otherwise (silent iframe), open the "Is the movie/episode over?" confirmation modal!
  const handleDetectedCompletion = useCallback(
    (
      reason: string,
      isAuthoritativeEndSignal: boolean,
      directDelaySec = 3
    ) => {
      if (!settings.enabled) return;

      if (endZonePauseTimerRef.current) {
        window.clearTimeout(endZonePauseTimerRef.current);
        endZonePauseTimerRef.current = null;
      }

      if (isAuthoritativeEndSignal || signalSyncedRef.current) {
        const key = `${mediaType}:${mediaId}:${tvSeason}:${tvEpisode}`;
        if (directAdvanceTriggeredKeyRef.current === key) return;
        directAdvanceTriggeredKeyRef.current = key;
        setPromptPhase("hidden");
        setDirectAdvanceHeadline(reason);
        setDirectAdvanceSec(Math.max(2, directDelaySec));
        return;
      }

      setTriggerReason(reason);
      setCountdownSec(settings.promptCountdownSec);
      setPromptPhase("confirm");
    },
    [settings.enabled, settings.promptCountdownSec, mediaType, mediaId, tvSeason, tvEpisode]
  );

  // If completion fired while TMDB was still resolving the next movie/episode, advance immediately once ready!
  useEffect(() => {
    if (!pendingAdvanceWhenBundleReadyRef.current) return;
    if (mediaType === "movie" && activeNextMoviePick) {
      pendingAdvanceWhenBundleReadyRef.current = false;
      handleAdvanceNext(activeNextMoviePick);
    } else if (mediaType === "tv" && tvBundle) {
      pendingAdvanceWhenBundleReadyRef.current = false;
      handleAdvanceNext();
    }
  }, [mediaType, activeNextMoviePick, tvBundle, handleAdvanceNext]);

  // Helper: Evaluates whether a `pause` event occurred inside the End-Zone
  // (e.g., player paused itself at 2:52:00 on a 2:52:00 movie, or during end credits >= 2:50:00).
  // NEVER assumes paused before the End-Zone is finished!
  const evaluatePauseAtEndFailsafe = useCallback(
    (reportedTimeSec?: number, reportedDurationSec?: number) => {
      if (!settings.enabled || userCancelledEndZone) return;

      const dur =
        reportedDurationSec && reportedDurationSec >= 300
          ? Math.floor(reportedDurationSec)
          : runtimeSecRef.current;
      const cur =
        reportedTimeSec !== undefined && reportedTimeSec >= 0
          ? Math.floor(reportedTimeSec)
          : elapsedRef.current;

      if (dur < 300 || cur <= 0) return;

      const endZoneSec = computeEndZoneWindowSec(dur, mediaType);
      const remaining = dur - cur;

      // Clear any previous end-zone pause timer before scheduling
      if (endZonePauseTimerRef.current) {
        window.clearTimeout(endZonePauseTimerRef.current);
        endZonePauseTimerRef.current = null;
      }

      // Case 1: Paused right at the very end (<= 15s left, e.g. player auto-paused at 2:52:00!)
      if (remaining <= 15) {
        handleDetectedCompletion("End of video reached (player paused at finish)", true, 3);
        return;
      }

      // Case 2: Paused inside the End-Zone / credits window (e.g., 2:50:00–2:51:45 on a 2:52 movie)
      // Wait 3s in case user is scrubbing or immediately unpausing, then advance with 5s cancel window!
      if (remaining <= endZoneSec) {
        endZonePauseTimerRef.current = window.setTimeout(() => {
          endZonePauseTimerRef.current = null;
          handleDetectedCompletion(
            `Paused near end (${formatDurationClock(cur)} / ${formatDurationClock(dur)})`,
            true,
            5
          );
        }, 3000);
      }
    },
    [settings.enabled, userCancelledEndZone, mediaType, handleDetectedCompletion]
  );

  // 3-Second Direct Auto-Advance Countdown (for signal-synced players!)
  useEffect(() => {
    if (directAdvanceSec === null) return;
    if (directAdvanceSec <= 0) {
      handleAdvanceNext();
      return;
    }
    const t = window.setTimeout(() => {
      setDirectAdvanceSec((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => window.clearTimeout(t);
  }, [directAdvanceSec, handleAdvanceNext]);

  // Strict Unmuted Autoplay Observer + Background Loading Video Silencer + Feature Video Sync
  useEffect(() => {
    if (disabled || !isMediaRoute || !mediaId) return;

    const enforceStrict = shouldStrictAutoplay(mediaId);
    const attachedVideos = new WeakSet<HTMLVideoElement>();

    const scanMediaElements = () => {
      let foundPlayer = false;

      // 1. Inspect movie/TV iframes -> enforce strict unmuted autoplay & sync active TV episode!
      const iframes = document.querySelectorAll<HTMLIFrameElement>("iframe");
      iframes.forEach((frame) => {
        if (isLikelyMoviePlayerIframe(frame)) {
          foundPlayer = true;
          if (enforceStrict) {
            enforceStrictAutoplayOnIframe(frame);
          }
          // For TV shows, automatically detect which Season & Episode the user selected!
          if (mediaType === "tv") {
            const parsedEp = parseTvEpisodeFromIframeUrl(frame.getAttribute("src") || "");
            if (parsedEp) {
              setTvSeason((prev) => (prev !== parsedEp.season ? parsedEp.season : prev));
              setTvEpisode((prev) => (prev !== parsedEp.episode ? parsedEp.episode : prev));
            }
          }
        }
      });

      // 2. Proactively silence any hidden/looping/short background loading <video> so its audio NEVER bleeds!
      silenceBackgroundLoadingVideos();

      // 3. ONLY attach to genuine full-length feature <video> elements (NEVER loading/looping videos!)
      const videos = document.querySelectorAll<HTMLVideoElement>("video");
      videos.forEach((vid) => {
        if (!isActualFeatureVideo(vid, false)) return;
        foundPlayer = true;
        if (enforceStrict) {
          enforceStrictAutoplayOnVideo(vid);
        }
        if (!attachedVideos.has(vid)) {
          attachedVideos.add(vid);
          vid.addEventListener("play", () => {
            if (endZonePauseTimerRef.current) {
              window.clearTimeout(endZonePauseTimerRef.current);
              endZonePauseTimerRef.current = null;
            }
            setIsPaused(false);
            setPauseSource("");
            setSignalSynced(true);
          });
          vid.addEventListener("pause", () => {
            if (!vid.ended) {
              setIsPaused(true);
              setPauseSource("Paused");
              setSignalSynced(true);
              evaluatePauseAtEndFailsafe(
                Number.isFinite(vid.currentTime) ? vid.currentTime : undefined,
                Number.isFinite(vid.duration) ? vid.duration : undefined
              );
            }
          });
          vid.addEventListener("timeupdate", () => {
            if (!isActualFeatureVideo(vid, false)) return;
            if (Number.isFinite(vid.duration) && vid.duration >= 300) {
              playerDurationLockedRef.current = true;
              setRuntimeSec(Math.floor(vid.duration));
            }
            if (Number.isFinite(vid.currentTime) && vid.currentTime >= 0) {
              lastSignalTimeUpdateAtRef.current = Date.now();
              const curSec = Math.floor(vid.currentTime);
              setElapsedSec(curSec);
              setSignalSynced(true);
              const effDur =
                Number.isFinite(vid.duration) && vid.duration >= 300
                  ? Math.floor(vid.duration)
                  : runtimeSecRef.current;
              if (settings.enabled && effDur >= 300 && curSec >= effDur - 3) {
                handleDetectedCompletion("End of video reached", true, 3);
              }
            }
          });
          vid.addEventListener("ended", () => {
            if (isActualFeatureVideo(vid, false) && settings.enabled) {
              handleDetectedCompletion("Playback finished", true);
            }
          });
        }
      });

      setPlayerDetected(foundPlayer);

      // 4. Auto-launch primary Watch/Play button ONCE after continuous auto-advance
      if (
        !foundPlayer &&
        isEndlessAutoplayPendingFor(mediaId) &&
        autoClickedPlayForMediaRef.current !== mediaId
      ) {
        const candidates = Array.from(
          document.querySelectorAll<HTMLElement>("button, a[role='button']")
        );
        const playBtn = candidates.find((el) => {
          if (el.closest("[data-rabtv-endless-ui='true']")) return false;
          const txt = (el.textContent || "").replace(/\s+/g, " ").trim();
          return /^(?:▶\s*)?(?:watch\s*now|play\s*movie|play\s*episode|play\s*now|stream\s*now|watch\s*movie)$/i.test(
            txt
          );
        });
        if (playBtn) {
          autoClickedPlayForMediaRef.current = mediaId;
          clearEndlessAutoplayPending();
          window.setTimeout(() => {
            try {
              playBtn.click();
            } catch {
              // ignore
            }
          }, 450);
        }
      } else if (foundPlayer && isEndlessAutoplayPendingFor(mediaId)) {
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
    const rescanTimer = window.setInterval(scanMediaElements, 2500);

    return () => {
      obs.disconnect();
      window.clearInterval(rescanTimer);
    };
  }, [
    disabled,
    isMediaRoute,
    mediaId,
    mediaType,
    settings.enabled,
    settings.strictAutoplayUnmuted,
    handleDetectedCompletion,
    evaluatePauseAtEndFailsafe,
  ]);

  // Listen for Cross-Origin Iframe Playback Signals (play / pause / timeupdate / ended)
  useEffect(() => {
    if (disabled || !isMediaRoute || !mediaId) return;

    const onMessage = (e: MessageEvent) => {
      const sig = parseIframePlaybackMessage(e.data);
      if (!sig) return;

      setSignalSynced(true);

      let effDur = runtimeSecRef.current;
      if (sig.durationSec && sig.durationSec >= 300) {
        effDur = Math.floor(sig.durationSec);
        playerDurationLockedRef.current = true;
        runtimeSecRef.current = effDur;
        setRuntimeSec(effDur);
      }

      let curSec = elapsedRef.current;
      if (sig.currentTimeSec !== undefined && sig.currentTimeSec >= 0) {
        curSec = Math.floor(sig.currentTimeSec);
        lastSignalTimeUpdateAtRef.current = Date.now();
        elapsedRef.current = curSec;
        setElapsedSec(curSec);

        // If user scrubbed backward out of the end-zone, clear any previous cancel flag!
        const endZoneSec = computeEndZoneWindowSec(effDur, mediaType);
        if (effDur >= 300 && curSec < effDur - endZoneSec - 15) {
          setUserCancelledEndZone(false);
          directAdvanceTriggeredKeyRef.current = "";
        }
      }

      if (sig.type === "pause") {
        setIsPaused(true);
        setPauseSource("Paused");
        // FAILSAFE: If player hits the end (or credits end-zone) and enters `pause`
        // instead of emitting a true `ended` event, recognize it as finished!
        evaluatePauseAtEndFailsafe(sig.currentTimeSec, sig.durationSec);
        return;
      }

      if (sig.type === "play") {
        if (endZonePauseTimerRef.current) {
          window.clearTimeout(endZonePauseTimerRef.current);
          endZonePauseTimerRef.current = null;
        }
        setIsPaused(false);
        setPauseSource("");
        return;
      }

      // Direct End-State Detection!
      if (sig.type === "ended" && settings.enabled) {
        const progressedEnough =
          curSec >= 90 || (effDur > 300 && curSec >= effDur - 120);

        if (progressedEnough && promptPhase === "hidden" && directAdvanceSec === null) {
          handleDetectedCompletion("Playback finished", true, 3);
        }
        return;
      }

      // Catch players whose timeupdate reaches the final 4 seconds (using EITHER message duration OR stored duration!)
      if (
        sig.type === "timeupdate" &&
        settings.enabled &&
        !userCancelledEndZone &&
        sig.currentTimeSec !== undefined &&
        effDur >= 300 &&
        curSec >= effDur - 4 &&
        promptPhase === "hidden" &&
        directAdvanceSec === null
      ) {
        handleDetectedCompletion("End of video reached", true, 3);
      }
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [
    disabled,
    isMediaRoute,
    mediaId,
    settings.enabled,
    mediaType,
    promptPhase,
    directAdvanceSec,
    userCancelledEndZone,
    handleDetectedCompletion,
    evaluatePauseAtEndFailsafe,
  ]);

  // Sync timer with Universal Remote / Xbox / PlayStation / iOS Media commands!
  useEffect(() => {
    if (disabled || !isMediaRoute || !mediaId) return;
    const onRemoteMedia = (e: Event) => {
      const detail = (e as CustomEvent<RemoteMediaActionDetail>)?.detail;
      if (!detail) return;
      if (detail.action === "pause") {
        setIsPaused(true);
        setPauseSource("Paused");
      } else if (detail.action === "play") {
        setIsPaused(false);
        setPauseSource("");
      } else if (detail.action === "toggle") {
        setIsPaused((prev) => {
          const next = !prev;
          setPauseSource(next ? "Paused" : "");
          return next;
        });
      } else if (detail.action === "ff") {
        const delta = detail.seekSeconds || 15;
        setElapsedSec((prev) => prev + delta);
      } else if (detail.action === "rw") {
        const delta = detail.seekSeconds || 15;
        setElapsedSec((prev) => Math.max(0, prev - delta));
      } else if (detail.action === "stop") {
        setIsPaused(true);
        setPauseSource("Stopped");
        setPromptPhase("hidden");
        setDirectAdvanceSec(null);
      }
    };
    window.addEventListener(REMOTE_MEDIA_ACTION_EVENT, onRemoteMedia);
    return () => window.removeEventListener(REMOTE_MEDIA_ACTION_EVENT, onRemoteMedia);
  }, [disabled, isMediaRoute, mediaId]);

  // Auto-pause counter when browser/app tab is hidden (resumes cleanly on return)
  useEffect(() => {
    if (disabled || !isMediaRoute || !settings.pauseWhenTabHidden) return;
    const onVis = () => {
      if (document.hidden) {
        setIsPaused(true);
        setPauseSource("Minimized");
      } else {
        setIsPaused((prev) => {
          if (prev && pauseSource === "Minimized") {
            setPauseSource("");
            return false;
          }
          return prev;
        });
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [disabled, isMediaRoute, settings.pauseWhenTabHidden, pauseSource]);

  // 1-Second Counter Tick:
  // - Only ticks smoothly between signal timeupdates (if player sent a real timeupdate
  //   within the last 2s, we let the player's exact clock drive elapsedSec with zero drift!).
  // - Pauses immediately whenever playback pauses!
  useEffect(() => {
    if (
      disabled ||
      !isMediaRoute ||
      !mediaId ||
      !settings.enabled ||
      isPaused ||
      promptPhase !== "hidden" ||
      directAdvanceSec !== null
    ) {
      return;
    }

    const tick = window.setInterval(() => {
      // If live player signals just updated our timestamp within the last 1.8s, trust the player's clock!
      if (signalSyncedRef.current && Date.now() - lastSignalTimeUpdateAtRef.current < 1800) {
        return;
      }

      setElapsedSec((prev) => {
        const next = prev + 1;
        if (
          next >= targetRef.current &&
          promptTriggeredForTargetRef.current !== targetRef.current
        ) {
          promptTriggeredForTargetRef.current = targetRef.current;
          window.setTimeout(() => {
            handleDetectedCompletion(
              signalSyncedRef.current
                ? "End of video reached"
                : `Buffered runtime reached (${formatDurationClock(targetRef.current)})`,
              signalSyncedRef.current
            );
          }, 0);
        }
        return next;
      });
    }, 1000);

    return () => window.clearInterval(tick);
  }, [
    disabled,
    isMediaRoute,
    mediaId,
    settings.enabled,
    isPaused,
    promptPhase,
    directAdvanceSec,
    handleDetectedCompletion,
  ]);

  // HARD WATCHDOG: Guarantees the timer can NEVER silently run past the end of the movie/episode!
  useEffect(() => {
    if (
      disabled ||
      !isMediaRoute ||
      !mediaId ||
      !settings.enabled ||
      isPaused ||
      userCancelledEndZone ||
      promptPhase !== "hidden" ||
      directAdvanceSec !== null
    ) {
      return;
    }
    if (displayTargetSec >= 300 && elapsedSec >= displayTargetSec) {
      handleDetectedCompletion(
        signalSynced
          ? `Reached end (${formatDurationClock(displayTargetSec)})`
          : `Buffered runtime reached (${formatDurationClock(displayTargetSec)})`,
        signalSynced,
        3
      );
    }
  }, [
    disabled,
    isMediaRoute,
    mediaId,
    settings.enabled,
    isPaused,
    userCancelledEndZone,
    elapsedSec,
    displayTargetSec,
    signalSynced,
    promptPhase,
    directAdvanceSec,
    handleDetectedCompletion,
  ]);

  // 20-Second Auto-Advance Countdown while in fallback "confirm" phase ("Is the movie over?")
  useEffect(() => {
    if (promptPhase !== "confirm") return;
    if (countdownSec <= 0) {
      handleAdvanceNext();
      return;
    }
    const timer = window.setTimeout(() => {
      setCountdownSec((c) => c - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [promptPhase, countdownSec, handleAdvanceNext]);

  // Handle predetermined time extension selection when user selects "No, still watching"
  const handleAddMoreTime = useCallback(
    (addedSec: number, label: string) => {
      const baseNow = Math.max(elapsedRef.current, targetRef.current);
      const baseTarget = signalSyncedRef.current
        ? runtimeSec
        : computeBufferedTargetSec(
            runtimeSec,
            settings.bufferMinutes,
            mediaType === "tv" ? 45 * 60 : 95 * 60
          );
      const newExtra = baseNow + addedSec - baseTarget;
      setExtraTimeSec(Math.max(extraTimeSec + addedSec, newExtra));
      promptTriggeredForTargetRef.current = -1;
      setPromptPhase("hidden");
      setIsPaused(false);
      setPauseSource("");
      flashToast(`⏱ Added ${label} — we'll check back when it wraps up!`);
    },
    [runtimeSec, settings.bufferMinutes, extraTimeSec, mediaType, flashToast]
  );

  if (disabled || !isMediaRoute || !mediaId) return null;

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

  const upNextHeadline =
    mediaType === "tv"
      ? tvBundle?.nextEpisode
        ? `S${tvBundle.nextEpisode.season} E${tvBundle.nextEpisode.episode}: ${tvBundle.nextEpisode.episodeName}`
        : tvBundle?.fallbackSimilarShow
          ? tvBundle.fallbackSimilarShow.title
          : "Series Finale"
      : activeNextMoviePick
        ? `${activeNextMoviePick.title} (${activeNextMoviePick.matchScore}% Match)`
        : "Finding next match…";

  const inlineContinuousControls = (
    <>
      {settings.enabled && (
        <button
          type="button"
          onClick={() => setQueueModalOpen(true)}
          title={
            signalSynced
              ? `Synced live with player • Up Next: ${upNextHeadline}`
              : `Timer active • Up Next: ${upNextHeadline}`
          }
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-black/75 hover:bg-white/15 px-2.5 py-1 text-[10.5px] font-extrabold text-zinc-100 tabular-nums cursor-pointer whitespace-nowrap"
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              isPaused ? "bg-amber-400" : signalSynced ? "bg-emerald-400" : "bg-sky-400"
            }`}
          />
          <span>
            {isPaused ? "⏸ " : ""}
            {formatDurationClock(elapsedSec)} / {formatDurationClock(displayTargetSec)}
          </span>
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          const nextEnabled = !settings.enabled;
          setSettings(saveEndlessMovieSettings({ enabled: nextEnabled }));
          if (!nextEnabled) {
            setPromptPhase("hidden");
            setDirectAdvanceSec(null);
          }
          flashToast(
            nextEnabled
              ? mediaType === "tv"
                ? "∞ Continuous Video Playback Enabled — Next episode auto-plays on same provider!"
                : "∞ Continuous Video Playback Enabled — Similar movies auto-play next!"
              : "⏹ Continuous Video Playback Disabled."
          );
        }}
        aria-pressed={settings.enabled}
        className="rabtv-endless-toggle-btn inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-black text-white cursor-pointer whitespace-nowrap"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 opacity-95"
          style={{
            backgroundImage: `url(${settings.enabled ? IMG_PILL_ACTIVE : IMG_PILL_INACTIVE})`,
            backgroundSize: "100% 100%",
            filter: "var(--rabtv-wrap-filter)",
          }}
        />
        <span className="relative z-10 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
          ∞ {settings.enabled ? "Disable Continuous Video Playback" : "Enable Continuous Video Playback"}
        </span>
      </button>
    </>
  );

  return (
    <>
      <style>{ENDLESS_STYLES}</style>

      {/* 1. EXACT INLINE METADATA-ROW TOGGLE (Far-right of Rating / Year / Minutes row on /details!) */}
      {metaSlotEl && createPortal(inlineContinuousControls, metaSlotEl)}

      {/* Brief Status Toast */}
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

      {/* 2. DIRECT 3-SECOND AUTO-ADVANCE BANNER (When live end-state signal fires — zero fancy modal!) */}
      {directAdvanceSec !== null &&
        portalTarget &&
        createPortal(
          <div
            data-theme={appTheme}
            data-rabtv-endless-ui="true"
            style={{ zIndex: 2147483647 }}
            className="rabtv-vidsrc-protected rabtv-endless-card fixed top-4 left-1/2 -translate-x-1/2 w-[min(94vw,520px)] rounded-2xl border-2 border-emerald-400/75 bg-zinc-950/96 p-3.5 text-white shadow-2xl flex items-center justify-between gap-3"
          >
            <div className="min-w-0 flex-1 text-left space-y-0.5">
              <p className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                ∞ {directAdvanceHeadline ? `${directAdvanceHeadline} • ` : ""}Playing Next in {directAdvanceSec}s…
              </p>
              <p className="text-xs sm:text-sm font-black text-white truncate">
                {upNextHeadline}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleAdvanceNext()}
                className={`rounded-xl bg-gradient-to-r ${activeGradient} px-3 py-1.5 text-[11px] font-black text-white cursor-pointer`}
              >
                ▶ Now
              </button>
              <button
                type="button"
                onClick={() => {
                  setDirectAdvanceSec(null);
                  setUserCancelledEndZone(true);
                  if (endZonePauseTimerRef.current) {
                    window.clearTimeout(endZonePauseTimerRef.current);
                    endZonePauseTimerRef.current = null;
                  }
                }}
                className="rounded-xl border border-white/25 bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-[11px] font-black text-zinc-200 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>,
          portalTarget
        )}

      {/* 3. UP NEXT QUEUE & TIMER INSPECTOR MODAL (Opens when clicking the synced clock pill) */}
      {queueModalOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            data-theme={appTheme}
            data-rabtv-endless-ui="true"
            style={{ zIndex: 2147483646 }}
            className="rabtv-vidsrc-protected fixed inset-0 bg-black/82 flex items-center justify-center p-3 sm:p-5 overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Continuous Playback Queue"
            onClick={() => setQueueModalOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`rabtv-endless-card relative overflow-hidden w-full max-w-md rounded-3xl border border-white/25 bg-zinc-950/96 p-4 sm:p-5 text-white shadow-2xl space-y-3 text-left`}
            >
              {!isLowRam && (
                <>
                  <div
                    className="pointer-events-none absolute inset-0 opacity-65"
                    style={{
                      backgroundImage: `url(${IMG_BROWSE_SHEET})`,
                      backgroundSize: "100% 100%",
                      filter: "var(--rabtv-wrap-filter)",
                    }}
                    aria-hidden="true"
                  />
                  <div
                    className="pointer-events-none absolute inset-2.5 rounded-2xl bg-black/82"
                    aria-hidden="true"
                  />
                </>
              )}

              <div className="relative z-10 flex items-center justify-between gap-2 pb-2 border-b border-white/15">
                <div>
                  <h3 className="text-sm sm:text-base font-black text-white">
                    ∞ Continuous Video Playback
                  </h3>
                  <p className="text-[10.5px] text-zinc-300">
                    {signalSynced
                      ? "● Live synced with video progress & end-state"
                      : playerDetected
                        ? `⏱ Fallback buffered timer (+${settings.bufferMinutes}m)`
                        : "⏱ Ready for playback"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setQueueModalOpen(false)}
                  aria-label="Close queue panel"
                  className="h-8 w-8 rounded-xl border border-white/20 bg-black/80 text-xs font-black text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {/* Synced Clock & Controls */}
              <div className="relative z-10 rounded-2xl border border-white/15 bg-black/75 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-black">
                  <span className="tabular-nums text-white">
                    {formatDurationClock(elapsedSec)} / {formatDurationClock(displayTargetSec)}
                  </span>
                  <span className={isPaused ? "text-amber-300" : "text-emerald-300"}>
                    {isPaused ? `⏸ ${pauseSource || "Paused"}` : "● Playing"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setIsPaused((p) => {
                        const next = !p;
                        setPauseSource(next ? "Paused" : "");
                        if (!next) {
                          setUserCancelledEndZone(false);
                          directAdvanceTriggeredKeyRef.current = "";
                          promptTriggeredForTargetRef.current = -1;
                        }
                        return next;
                      });
                    }}
                    className="rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 px-3 py-1.5 text-[11px] font-black text-white cursor-pointer"
                  >
                    {isPaused ? "▶ Resume" : "⏸ Pause"}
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
                    className={`rounded-xl border px-3 py-1.5 text-[11px] font-black cursor-pointer ${
                      settings.strictAutoplayUnmuted
                        ? "border-emerald-400/50 bg-emerald-950/70 text-emerald-200"
                        : "border-white/20 bg-white/10 text-zinc-300"
                    }`}
                  >
                    {settings.strictAutoplayUnmuted ? "🔊 Unmuted Autoplay ON" : "Autoplay OFF"}
                  </button>
                </div>
              </div>

              {/* Up Next Preview (TV Next Episode OR Similar Movie) */}
              <div className="relative z-10">
                {loadingBundle ? (
                  <p className="text-xs text-zinc-400 animate-pulse py-3">
                    {mediaType === "tv"
                      ? "Loading next episode in season…"
                      : "Finding highest-similarity next movie…"}
                  </p>
                ) : mediaType === "tv" && tvBundle?.nextEpisode ? (
                  <div className="rounded-2xl border border-white/15 bg-black/80 p-3 flex items-center gap-3">
                    {tvBundle.nextEpisode.stillUrl && (
                      <img
                        src={tvBundle.nextEpisode.stillUrl}
                        alt={tvBundle.nextEpisode.episodeName}
                        className="h-14 w-24 rounded-xl object-cover shrink-0 border border-white/15"
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <span className="rounded-full bg-emerald-500/20 border border-emerald-400/50 px-2 py-0.5 text-[9.5px] font-black text-emerald-300">
                        Same Provider • S{tvBundle.nextEpisode.season} E{tvBundle.nextEpisode.episode}
                      </span>
                      <p className="text-xs font-black text-white truncate">
                        {tvBundle.nextEpisode.episodeName}
                      </p>
                      <p className="text-[10px] text-zinc-400 truncate">
                        {tvBundle.showTitle}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setQueueModalOpen(false);
                        handleAdvanceNext();
                      }}
                      className={`rounded-xl bg-gradient-to-r ${activeGradient} px-3 py-2 text-[11px] font-black text-white cursor-pointer shrink-0`}
                    >
                      ▶ Next
                    </button>
                  </div>
                ) : activeNextMoviePick ? (
                  <div className="rounded-2xl border border-white/15 bg-black/80 p-3 flex items-center gap-3">
                    <img
                      src={activeNextMoviePick.posterUrl}
                      alt={activeNextMoviePick.title}
                      className="h-16 w-11 rounded-lg object-cover shrink-0 border border-white/15"
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="rounded-full bg-emerald-500/20 border border-emerald-400/50 px-2 py-0.5 text-[9.5px] font-black text-emerald-300">
                          {activeNextMoviePick.matchScore}% Match
                        </span>
                        <span className="text-[10px] font-bold text-yellow-300">
                          ⭐ {activeNextMoviePick.ratingLabel}
                        </span>
                      </div>
                      <p className="text-xs font-black text-white truncate">
                        {activeNextMoviePick.title}
                      </p>
                      <p className="text-[9.5px] text-zinc-300 truncate">
                        {activeNextMoviePick.matchReasons.join(" • ")}
                      </p>
                    </div>
                    <div className="flex flex-col gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setQueueModalOpen(false);
                          handleAdvanceNext();
                        }}
                        className={`rounded-lg bg-gradient-to-r ${activeGradient} px-2.5 py-1.5 text-[10px] font-black text-white cursor-pointer`}
                      >
                        ▶ Now
                      </button>
                      {movieBundle && movieBundle.queue.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setQueueIndex((i) => (i + 1) % movieBundle.queue.length)}
                          className="rounded-lg border border-white/20 bg-white/10 hover:bg-white/20 px-2 py-1 text-[10px] font-black text-zinc-200 cursor-pointer"
                        >
                          🔀 Swap
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-zinc-400 py-2">
                    Up Next pick ready when metadata finishes loading.
                  </p>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 4. FALLBACK SILENT-IFRAME COMPLETION PROMPT + 8 PREDETERMINED TIME EXTENSIONS */}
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
            aria-label="Continuous Playback Prompt"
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
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="rounded-full bg-emerald-500/20 border border-emerald-400/50 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-300">
                        ∞ Continuous Playback
                      </span>
                      <span className="rounded-full bg-black/80 border border-white/20 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-300 tabular-nums">
                        Auto-playing next in {countdownSec}s
                      </span>
                    </div>
                    <h2 className="text-lg sm:text-2xl font-black text-white leading-tight">
                      {mediaType === "tv"
                        ? "Is the episode over? Ready for the next episode?"
                        : "Is the movie over? Would you like to play the next one?"}
                    </h2>
                    <p className="text-[11px] text-zinc-300">
                      {triggerReason} • Strict unmuted autoplay is ready.
                    </p>
                  </div>

                  {/* Next TV Episode OR Next Similar Movie Preview */}
                  {mediaType === "tv" && tvBundle?.nextEpisode ? (
                    <div className="rounded-2xl border border-white/20 bg-black/82 overflow-hidden flex flex-col sm:flex-row">
                      {tvBundle.nextEpisode.stillUrl && (
                        <div className="relative sm:w-44 h-36 sm:h-auto bg-black shrink-0">
                          <img
                            src={tvBundle.nextEpisode.stillUrl}
                            alt={tvBundle.nextEpisode.episodeName}
                            className="w-full h-full object-cover object-center"
                          />
                          <span className="absolute top-2 left-2 rounded-full bg-emerald-600/95 px-2 py-0.5 text-[10px] font-black text-white shadow">
                            S{tvBundle.nextEpisode.season} E{tvBundle.nextEpisode.episode}
                          </span>
                        </div>
                      )}
                      <div className="p-3.5 flex-1 min-w-0 space-y-1.5">
                        <span className="text-[10px] font-black uppercase text-emerald-300">
                          Same Provider • 🔊 Unmuted Autoplay
                        </span>
                        <h3 className="text-base sm:text-lg font-black text-white leading-snug">
                          {tvBundle.nextEpisode.episodeName}
                        </h3>
                        {tvBundle.nextEpisode.overview && (
                          <p className="text-[11px] text-zinc-300 line-clamp-2 leading-relaxed">
                            {tvBundle.nextEpisode.overview}
                          </p>
                        )}
                      </div>
                    </div>
                  ) : activeNextMoviePick ? (
                    <div className="rounded-2xl border border-white/20 bg-black/82 overflow-hidden flex flex-col sm:flex-row">
                      <div className="relative sm:w-32 h-40 sm:h-auto bg-black shrink-0">
                        <img
                          src={activeNextMoviePick.posterUrl}
                          alt={activeNextMoviePick.title}
                          className="w-full h-full object-cover object-center"
                        />
                        <span className="absolute top-2 left-2 rounded-full bg-emerald-600/95 px-2 py-0.5 text-[10px] font-black text-white shadow">
                          {activeNextMoviePick.matchScore}% Match
                        </span>
                      </div>
                      <div className="p-3.5 flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-center gap-2 flex-wrap text-[11px] font-bold">
                          <span className="text-yellow-300">⭐ {activeNextMoviePick.ratingLabel}</span>
                          {activeNextMoviePick.year && (
                            <span className="text-zinc-300">{activeNextMoviePick.year}</span>
                          )}
                          <span className="text-emerald-300 text-[10px] uppercase font-black">
                            🔊 Unmuted Autoplay
                          </span>
                        </div>
                        <h3 className="text-base sm:text-lg font-black text-white leading-snug">
                          {activeNextMoviePick.title}
                        </h3>
                        <div className="flex flex-wrap gap-1">
                          {activeNextMoviePick.matchReasons.map((r) => (
                            <span
                              key={r}
                              className="rounded-full bg-white/10 border border-white/15 px-2 py-0.5 text-[9.5px] font-bold text-zinc-200"
                            >
                              {r}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : null}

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

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleAdvanceNext()}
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

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                    {mediaType === "movie" && movieBundle && movieBundle.queue.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setQueueIndex((i) => (i + 1) % movieBundle.queue.length);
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
                      ⏹ Disable Continuous Playback
                    </button>
                  </div>
                </div>
              ) : (
                /* STEP 2: EXACT 8 PREDETERMINED EXTRA TIME BUTTONS */
                <div className="relative z-10 space-y-4 text-left">
                  <div className="space-y-0.5">
                    <span className="rounded-full bg-amber-500/20 border border-amber-400/50 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-200">
                      ⏱ Still Watching
                    </span>
                    <h2 className="text-lg sm:text-xl font-black text-white">
                      How much more time does the {mediaType === "tv" ? "episode" : "movie"} need?
                    </h2>
                    <p className="text-[11px] text-zinc-300">
                      Pick an extra time below — we&apos;ll check back once it wraps up.
                    </p>
                  </div>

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
                      ⏹ Disable Continuous Playback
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