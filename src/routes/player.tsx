// src/routes/player.tsx
// Modular Rabbit Cinema Player route.
// Heavy logic, theme assets/CSS, TV episode controls, and metadata/recommendations
// live in src/components/player/ so UI state changes never re-render or disturb
// the persistent video <iframe>.

import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import React, {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
} from "react";
import {
  type AppTheme,
  type CardSize,
  type PosterAppearanceClasses,
  getSavedTheme,
  getSavedCardSize,
  getPosterAppearanceClasses,
  getOptimalTmdbImageWidth,
  getHardwareLimits,
  getLargeButtons,
  getReducedMotion,
  getGlowIntensity,
  getAutoPlayNext,
  setAutoPlayNext as saveAutoPlayNextSetting,
  getClockFormat,
  formatAppTime,
  getSleepTimerMinutes,
  getSavedUserAge,
  getKidsModeLocked,
  isAllowedForAge,
} from "@/lib/settings";
import { isTitleBroken, reportBrokenLink } from "@/lib/broken-links";
import type { MediaItem } from "@/lib/tmdb-scraper";
import {
  saveWatchProgress,
  getWatchHistory,
  markEpisodeCompleted,
  isTitleDisliked,
  dislikeTitle,
} from "@/lib/watch-history";
import { isInMyList, toggleMyList } from "@/lib/storage";
import { AppWallpaper } from "@/components/AppWallpaper";
import { PlayerAdInspectorGate } from "@/components/PlayerAdInspector";
import {
  buildStreamStatusKey,
  reportStreamDown,
} from "@/lib/stream-status";
import {
  StreamStatusOverlay,
  StreamStatusActionBar,
  useIsFullscreen,
} from "@/components/StreamStatusOverlay";
import { usePlaybackKeepAlive } from "@/lib/playback-keepalive";
import { bgAudio } from "@/lib/background-audio";
import { initAdBlockerGlobalInterceptors } from "@/lib/adblocker";
import { getPlatformCapabilities } from "@/lib/platform-runtime";
import {
  triggerDeviceCastPicker,
  getCastState,
  CAST_STATE_UPDATED_EVENT,
} from "@/lib/device-cast";
import {
  ADMIN_STORE_UPDATED_EVENT,
  getCachedSourcesManifest,
  getCachedBrandingConfig,
  refreshRemoteRuntimeConfig,
  syncRemoteAdblockToNativeBridge,
  getActiveProvidersForPlayer,
  getActiveTitleOverride,
  buildProviderUrlFromTemplate,
  type SourcesManifest,
  type BrandingAndFlagsConfig,
  type StreamProviderConfig,
} from "@/lib/admin-store";

import {
  PLAYER_SERVER_STORAGE_KEY,
  SILENT_IFRAME_TIMEOUT_MS,
  CURTAIN_SETTLE_MS,
  PROGRESS_SAVE_THROTTLE_MS,
  HEALTHY_STAY_REWARD_MS,
  LONG_STAY_REWARD_MS,
  CINEMA_STREAMS,
  sessionFailedStreams,
  loadLocalProviderHealth,
  getEffectiveProviderScore,
  recordProviderHealthSignal,
  sanitizeTmdbId,
  getSavedCinemaStream,
  getNextHealthyStream,
  buildCinemaEmbedUrl,
  fetchTmdbMediaDetails,
  fetchJsonWithTimeout,
  parseCinemaTelemetryEvent,
  isReactOrCoreLayoutNode,
  type CinemaStreamId,
  type ProviderHealthMap,
} from "@/components/player/cinema-engine";
import {
  RABBIT_TV_BUTTON_WRAPPER_URL,
  RABBIT_TV_PLAY_PRIMARY_URL,
  RABBIT_TV_PLAYER_ACTION_ACTIVE_URL,
  RABBIT_TV_PLAYER_ACTION_IDLE_URL,
  RABBIT_TV_PLAYER_LIGHTS_OUT_URL,
  RABBIT_TV_PLAYER_MIRROR_BAR_URL,
  RABBIT_TV_PLAYER_OVERLAY_FRAME_URL,
  RABBIT_TV_HOME_BTN_URL,
  TV_DETAILS_BTN_URL,
  RABBIT_TV_LOADING_VIDEO_RAW_URL,
  RABBIT_TV_LOADING_VIDEO_FALLBACK_URL,
  ensurePlayerViewportStyles,
  getPlayerThemeTokens,
} from "@/components/player/player-theme";
import { EpisodeControlDeck } from "@/components/player/EpisodeControlDeck";
import {
  PlayerMetadataPanel,
  type CastMemberSummary,
} from "@/components/player/PlayerMetadataPanel";

const PlayerLiveClock = React.memo(function PlayerLiveClock({
  clockFormat,
  badgeClass,
}: {
  clockFormat: ReturnType<typeof getClockFormat>;
  badgeClass: string;
}) {
  const [clockText, setClockText] = useState<string>(() =>
    formatAppTime(new Date(), clockFormat)
  );
  useEffect(() => {
    setClockText(formatAppTime(new Date(), clockFormat));
    const id = window.setInterval(() => {
      const next = formatAppTime(new Date(), clockFormat);
      setClockText((prev) => (prev === next ? prev : next));
    }, 30000);
    return () => window.clearInterval(id);
  }, [clockFormat]);
  return (
    <span
      className={`rounded-full border px-3 py-1.5 text-[11px] font-extrabold ${badgeClass}`}
    >
      🕒 {clockText}
    </span>
  );
});

export const Route = createFileRoute("/player")({
  component: PlayerPage,
  validateSearch: (search: Record<string, unknown>) => ({
    id: search.id != null ? String(search.id) : "",
    type: search.type != null ? String(search.type).toLowerCase() : "movie",
    season: search.season != null ? Number(search.season) : 1,
    episode: search.episode != null ? Number(search.episode) : 1,
  }),
});

export function PlayerPage() {
  // 1. Inject styles once, protect React DOM & activate lightweight global adblocker shield
  useEffect(() => {
    if (typeof document === "undefined") return;
    ensurePlayerViewportStyles();

    const protectLegitimateAppDom = () => {
      document
        .querySelectorAll("header, main, nav, footer")
        .forEach((el) => el.classList.add("rabtv-vidsrc-protected"));

      if (document.body) {
        Array.from(document.body.children).forEach((child) => {
          if (isReactOrCoreLayoutNode(child)) {
            child.classList.add("rabtv-vidsrc-protected");
          }
        });
      }
    };

    protectLegitimateAppDom();

    const shieldObserver = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of Array.from(mutation.addedNodes)) {
          if (node instanceof HTMLElement && isReactOrCoreLayoutNode(node)) {
            node.classList.add("rabtv-vidsrc-protected");
          }
        }
      }
    });

    if (document.body) {
      shieldObserver.observe(document.body, { childList: true, subtree: false });
    }

    const cleanup = initAdBlockerGlobalInterceptors();

    const isWeb = getPlatformCapabilities().isWeb;
    const handleBeforeUnload = (ev: BeforeUnloadEvent) => {
      if (!isWeb) return;
      const activeEl = document.activeElement;
      if (activeEl && activeEl.tagName === "IFRAME") {
        ev.preventDefault();
        ev.returnValue = "";
      }
    };
    if (isWeb) {
      window.addEventListener("beforeunload", handleBeforeUnload);
    }

    return () => {
      if (isWeb) {
        window.removeEventListener("beforeunload", handleBeforeUnload);
      }
      shieldObserver.disconnect();
      cleanup();
    };
  }, []);

  const search = Route.useSearch();
  const navigate = useNavigate();

  const rawId = String(search.id || "").trim();
  const inferredType: "tv" | "movie" | null = rawId
    .toLowerCase()
    .startsWith("tv-")
    ? "tv"
    : rawId.toLowerCase().startsWith("movie-")
      ? "movie"
      : null;

  const mediaId = sanitizeTmdbId(rawId);
  const safeApiId = mediaId;
  const urlType: "movie" | "tv" =
    inferredType || (search.type === "tv" ? "tv" : "movie");

  // Media & Episode States
  const [mediaType, setMediaType] = useState<"movie" | "tv">(urlType);
  const [mediaDetails, setMediaDetails] = useState<any>(null);
  const [recommendations, setRecommendations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [season, setSeason] = useState<number>(
    search.season > 0 ? search.season : 1
  );
  const [episode, setEpisode] = useState<number>(
    search.episode > 0 ? search.episode : 1
  );
  const [seasonEpisodes, setSeasonEpisodes] = useState<any[]>([]);

  // Synced Settings States
  const [appTheme, setAppTheme] = useState<AppTheme>(() => getSavedTheme());
  const [cardSize, setCardSize] = useState<CardSize>(() => getSavedCardSize());
  const [posterAppearance, setPosterAppearance] =
    useState<PosterAppearanceClasses>(() =>
      getPosterAppearanceClasses(getSavedTheme())
    );
  const [posterWidth, setPosterWidth] = useState<"w342" | "w500">(() =>
    getOptimalTmdbImageWidth()
  );
  const [largeButtons, setLargeButtons] = useState<boolean>(() =>
    getLargeButtons()
  );
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    getReducedMotion()
  );
  const [glowOff, setGlowOff] = useState<boolean>(
    () => getGlowIntensity() === "off"
  );
  const [isLowRam, setIsLowRam] = useState<boolean>(
    () => getHardwareLimits().effectiveMode === "low"
  );
  const [autoPlayNext, setAutoPlayNext] = useState<boolean>(() =>
    getAutoPlayNext()
  );
  const [clockFormat, setClockFormat] = useState(() => getClockFormat());
  const [sleepTimerMin, setSleepTimerMin] = useState<number>(() =>
    getSleepTimerMinutes()
  );
  const [userAge, setUserAge] = useState<number>(() => getSavedUserAge());
  const [kidsLocked, setKidsLocked] = useState<boolean>(() =>
    getKidsModeLocked()
  );

  // Remote Admin Stream Manifest & Branding Flags (100% GitHub Gist, cached with offline fallback)
  const [remoteManifest, setRemoteManifest] = useState<SourcesManifest>(() =>
    getCachedSourcesManifest()
  );
  const [remoteBranding, setRemoteBranding] = useState<BrandingAndFlagsConfig>(
    () => getCachedBrandingConfig()
  );

  // Interactive Cinema UI States
  const [cinemaDimMode, setCinemaDimMode] = useState<boolean>(false);
  const [activeStream, setActiveStream] = useState<CinemaStreamId>(() =>
    getSavedCinemaStream()
  );
  const [streamPhase, setStreamPhase] = useState<"tuning" | "ready">("tuning");
  const [iframeSrc, setIframeSrc] = useState<string>("about:blank");
  const [skipLoadingVideo, setSkipLoadingVideo] = useState<boolean>(false);
  const isFullscreen = useIsFullscreen();
  const [iframePausedByUser, setIframePausedByUser] = useState<boolean>(false);
  const playerIframeRef = useRef<HTMLIFrameElement>(null);
  const [playerReloadNonce, setPlayerReloadNonce] = useState<number>(0);
  const [castActive, setCastActive] = useState<boolean>(
    () => getCastState().active
  );
  const [liveProgressPct, setLiveProgressPct] = useState<number | null>(null);
  const [autoNextCountdown, setAutoNextCountdown] = useState<number | null>(
    null
  );

  // Refs for stable playback & zero mid-movie watchdog resets
  const triedStreamsRef = useRef<Set<CinemaStreamId>>(new Set());
  const iframeLoadedRef = useRef<boolean>(false);
  const settleTimerRef = useRef<number | null>(null);
  const streamLoadGenRef = useRef<number>(0);
  const loadingVideoRef = useRef<HTMLVideoElement>(null);
  const [loadingVideoReady, setLoadingVideoReady] = useState<boolean>(false);
  const [loadingVideoFailed, setLoadingVideoFailed] = useState<boolean>(false);
  const lastProgressSaveRef = useRef<{ time: number; pct: number }>({
    time: 0,
    pct: -1,
  });
  const autoMarkedWatchedRef = useRef<string | null>(null);
  const [inMyList, setInMyList] = useState<boolean>(() =>
    isInMyList(`${urlType}-${mediaId}`)
  );
  const [watchedMapTick, setWatchedMapTick] = useState<number>(0);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [playerLoadTime, setPlayerLoadTime] = useState<number>(() =>
    Date.now()
  );
  const [estimatedCompletion, setEstimatedCompletion] =
    useState<string>("--:--");

  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((msg: string) => {
    setActionToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setActionToast(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  useEffect(() => {
    const syncCast = () => setCastActive(getCastState().active);
    window.addEventListener(CAST_STATE_UPDATED_EVENT, syncCast);
    return () => {
      window.removeEventListener(CAST_STATE_UPDATED_EVENT, syncCast);
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      if (settleTimerRef.current) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
    };
  }, []);

  // Preconnect silently to our top 4 fastest cinema engines on mount
  useEffect(() => {
    if (typeof document === "undefined" || !document.head) return;
    const origins = [
      "https://vidlink.pro",
      "https://bingeapi.st",
      "https://player.vidplus.to",
      "https://vidnest.fun",
    ];
    const nodes: HTMLLinkElement[] = [];
    for (const href of origins) {
      const link = document.createElement("link");
      link.rel = "preconnect";
      link.href = href;
      link.crossOrigin = "anonymous";
      document.head.appendChild(link);
      nodes.push(link);
    }
    return () => {
      nodes.forEach((n) => n.remove());
    };
  }, []);

  // Background-refresh remote stream providers & title overrides from GitHub Gist
  useEffect(() => {
    let active = true;
    const syncRemoteConfig = (force = false) => {
      syncRemoteAdblockToNativeBridge();
      void refreshRemoteRuntimeConfig(force).then(({ manifest, branding }) => {
        if (!active) return;
        setRemoteManifest((prev) =>
          prev.version === manifest.version &&
          prev.updatedAt === manifest.updatedAt
            ? prev
            : manifest
        );
        setRemoteBranding((prev) =>
          prev.updatedAt === branding.updatedAt ? prev : branding
        );
        syncRemoteAdblockToNativeBridge();
      });
    };
    syncRemoteConfig(false);
    const onAdminUpdated = () => syncRemoteConfig(true);
    window.addEventListener(ADMIN_STORE_UPDATED_EVENT, onAdminUpdated);
    return () => {
      active = false;
      window.removeEventListener(ADMIN_STORE_UPDATED_EVENT, onAdminUpdated);
    };
  }, []);

  // Pause background lobby radio whenever entering or switching playback
  useEffect(() => {
    bgAudio.pause();
  }, [mediaId, season, episode]);

  // Explicitly clear iframe src on PlayerPage unmount so Android WebView frees renderer video RAM immediately
  useEffect(() => {
    return () => {
      try {
        if (playerIframeRef.current) {
          playerIframeRef.current.src = "about:blank";
        }
      } catch {
        // ignore
      }
    };
  }, []);

  // Reset state cleanly when route changes
  useEffect(() => {
    setMediaType(urlType);
    setSeason(search.season > 0 ? search.season : 1);
    setEpisode(search.episode > 0 ? search.episode : 1);
    setMediaDetails(null);
    setRecommendations([]);
    setSeasonEpisodes([]);
    setLoading(true);
    setCinemaDimMode(false);
    setPlayerLoadTime(Date.now());
  }, [mediaId, urlType, search.season, search.episode]);

  // Reset finish-time anchor & silent tuning state whenever media/episode switches
  useEffect(() => {
    streamLoadGenRef.current += 1;
    if (settleTimerRef.current) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    setPlayerLoadTime(Date.now());
    triedStreamsRef.current = new Set([activeStream]);
    iframeLoadedRef.current = false;
    lastProgressSaveRef.current = { time: 0, pct: -1 };
    setLiveProgressPct(null);
    setAutoNextCountdown(null);
    setIframePausedByUser(false);
    setSkipLoadingVideo(false);
    setStreamPhase("tuning");
  }, [mediaId, season, episode]);

  // Keyboard / TV remote shortcuts for Lights-Out (Escape, L)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (e.key === "Escape") {
        setCinemaDimMode(false);
      } else if (e.key === "l" || e.key === "L") {
        setCinemaDimMode((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Live settings sync
  useEffect(() => {
    const loadSettings = () => {
      const nextTheme = getSavedTheme();
      setAppTheme(nextTheme);
      setCardSize(getSavedCardSize());
      setPosterAppearance(getPosterAppearanceClasses(nextTheme));
      setPosterWidth(getOptimalTmdbImageWidth());
      setLargeButtons(getLargeButtons());
      setReducedMotion(getReducedMotion());
      setGlowOff(getGlowIntensity() === "off");
      setIsLowRam(getHardwareLimits().effectiveMode === "low");
      setAutoPlayNext(getAutoPlayNext());
      setClockFormat(getClockFormat());
      setSleepTimerMin(getSleepTimerMinutes());
      setUserAge(getSavedUserAge());
      setKidsLocked(getKidsModeLocked());
    };

    const onHistoryChange = () => setWatchedMapTick((t) => t + 1);
    const onCatalogChange = () =>
      setInMyList(isInMyList(`${mediaType}-${mediaId}`));

    loadSettings();
    window.addEventListener("storage", loadSettings);
    window.addEventListener("rabtv_settings_updated", loadSettings);
    window.addEventListener("rabtv_ram_mode_updated", loadSettings);
    window.addEventListener("rabtv_watch_history_updated", onHistoryChange);
    window.addEventListener("rabtv_catalog_updated", onCatalogChange);

    return () => {
      window.removeEventListener("storage", loadSettings);
      window.removeEventListener("rabtv_settings_updated", loadSettings);
      window.removeEventListener("rabtv_ram_mode_updated", loadSettings);
      window.removeEventListener(
        "rabtv_watch_history_updated",
        onHistoryChange
      );
      window.removeEventListener("rabtv_catalog_updated", onCatalogChange);
    };
  }, [mediaId, mediaType]);

  useEffect(() => {
    setInMyList(isInMyList(`${mediaType}-${mediaId}`));
  }, [mediaId, mediaType]);

  // Fetch season episodes with AbortController & timeout
  useEffect(() => {
    if (mediaType !== "tv" || !safeApiId) return;
    const controller = new AbortController();
    let cancelled = false;

    async function fetchSeasonEpisodes() {
      try {
        const apiKey = (import.meta as any).env?.VITE_TMDB_API_KEY as string;
        if (!apiKey) return;
        const data = await fetchJsonWithTimeout(
          `https://api.themoviedb.org/3/tv/${safeApiId}/season/${season}?api_key=${apiKey}`,
          controller.signal
        );
        if (!cancelled && data) {
          setSeasonEpisodes(Array.isArray(data.episodes) ? data.episodes : []);
        }
      } catch (err: any) {
        if (!cancelled && err?.name !== "AbortError") {
          console.error("Failed to load season episodes", err);
          setSeasonEpisodes([]);
        }
      }
    }

    void fetchSeasonEpisodes();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [season, safeApiId, mediaType]);

  // Scrub TMDB for full title details (cover art, actors, external IMDb ID)
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    async function fetchPlayerDetailsWithCache() {
      if (!safeApiId) {
        setLoading(false);
        setMediaDetails(null);
        return;
      }

      const apiKey = (import.meta as any).env?.VITE_TMDB_API_KEY as string;
      let resolvedTypeForRecs: "movie" | "tv" = urlType;

      try {
        const resolved = await fetchTmdbMediaDetails({
          tmdbId: safeApiId,
          mediaType: urlType,
          apiKey,
          signal: controller.signal,
          onCacheHit: (cached) => {
            if (!cancelled) {
              setMediaType(cached.mediaType);
              setMediaDetails(cached.details);
              setLoading(false);
            }
          },
        });

        if (cancelled) return;

        if (resolved) {
          resolvedTypeForRecs = resolved.mediaType;
          setMediaType(resolved.mediaType);
          setMediaDetails(resolved.details);
        } else {
          setMediaDetails(null);
        }

        let recData = await fetchJsonWithTimeout(
          `https://api.themoviedb.org/3/${resolvedTypeForRecs}/${safeApiId}/recommendations?api_key=${encodeURIComponent(
            apiKey
          )}&language=en-US&page=1`,
          controller.signal
        );

        if (!recData?.results || recData.results.length === 0) {
          recData = await fetchJsonWithTimeout(
            `https://api.themoviedb.org/3/${resolvedTypeForRecs}/popular?api_key=${encodeURIComponent(
              apiKey
            )}&language=en-US&page=1`,
            controller.signal
          );
        }

        if (!cancelled && Array.isArray(recData?.results)) {
          setRecommendations(recData.results);
        }
      } catch (err: any) {
        if (!cancelled && err?.name !== "AbortError") {
          console.error(
            "Failed to load player details and recommendations",
            err
          );
          setMediaDetails(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void fetchPlayerDetailsWithCache();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [safeApiId, urlType]);

  const inferredMediaType: "tv" | "movie" =
    mediaDetails?.seasons ||
    mediaDetails?.number_of_seasons ||
    mediaType === "tv"
      ? "tv"
      : "movie";

  const validSeasons = useMemo(() => {
    return (mediaDetails?.seasons || []).filter(
      (s: any) => s.season_number > 0
    );
  }, [mediaDetails]);

  const currentSeasonObj = useMemo(
    () => validSeasons.find((s: any) => s.season_number === season),
    [validSeasons, season]
  );

  const currentEpisodeObj = useMemo(
    () => seasonEpisodes.find((e: any) => e.episode_number === episode),
    [seasonEpisodes, episode]
  );

  // Accurate finish time using exact episode runtime + user 12h/24h clock format
  useEffect(() => {
    if (!mediaDetails) return;
    const runtimeMinutes =
      inferredMediaType === "movie"
        ? mediaDetails.runtime || 120
        : currentEpisodeObj?.runtime ||
          mediaDetails.episode_run_time?.[0] ||
          45;

    const completionTimestamp = playerLoadTime + runtimeMinutes * 60 * 1000;
    setEstimatedCompletion(formatAppTime(completionTimestamp, clockFormat));
  }, [
    mediaDetails,
    playerLoadTime,
    inferredMediaType,
    currentEpisodeObj,
    clockFormat,
  ]);

  // Persist accurate Watch History progress (including totalEpisodes & episodeTitle)
  useEffect(() => {
    if (!mediaDetails || !mediaId) return;

    try {
      saveWatchProgress({
        id: `${inferredMediaType}-${mediaId}`,
        mediaId: String(mediaId),
        title: mediaDetails.title || mediaDetails.name || "Untitled",
        mediaType: inferredMediaType,
        posterPath: mediaDetails.poster_path || null,
        backdropPath: mediaDetails.backdrop_path || null,
        progressPercent: 0,
        seasonNumber: inferredMediaType === "tv" ? season : undefined,
        episodeNumber: inferredMediaType === "tv" ? episode : undefined,
        episodeTitle:
          inferredMediaType === "tv" ? currentEpisodeObj?.name : undefined,
        totalEpisodes:
          inferredMediaType === "tv"
            ? mediaDetails.number_of_episodes || undefined
            : 1,
        genreIds: mediaDetails?.genres?.map((g: any) => g.id) || [],
      });
    } catch (err) {
      console.error("Could not update watch history", err);
    }
  }, [
    season,
    episode,
    mediaDetails,
    mediaId,
    inferredMediaType,
    currentEpisodeObj?.name,
  ]);

  // Lookup completed episodes for this title from Watch History
  const completedEpisodesSet = useMemo(() => {
    void watchedMapTick;
    const history = getWatchHistory();
    const showRecord = history[mediaId];
    const set = new Set<string>();
    if (showRecord?.episodes) {
      for (const ep of Object.values(showRecord.episodes)) {
        if (ep.confirmedCompleted) {
          set.add(`s${ep.seasonNumber}-e${ep.episodeNumber}`);
        }
      }
    }
    return set;
  }, [mediaId, watchedMapTick]);

  const isCurrentItemWatched =
    inferredMediaType === "movie"
      ? completedEpisodesSet.has("s1-e1")
      : completedEpisodesSet.has(`s${season}-e${episode}`);

  // Smart Prev / Next episode navigation with automatic cross-season rollover
  const currentSeasonMaxEp =
    seasonEpisodes.length || currentSeasonObj?.episode_count || 1;
  const currentSeasonIndex = validSeasons.findIndex(
    (s: any) => s.season_number === season
  );
  const nextSeasonObj =
    currentSeasonIndex >= 0 && currentSeasonIndex < validSeasons.length - 1
      ? validSeasons[currentSeasonIndex + 1]
      : null;
  const prevSeasonObj =
    currentSeasonIndex > 0 ? validSeasons[currentSeasonIndex - 1] : null;

  const canGoPrevEpisode = episode > 1 || Boolean(prevSeasonObj);
  const canGoNextEpisode =
    episode < currentSeasonMaxEp || Boolean(nextSeasonObj);

  const handleSelectSeason = useCallback((seasonNumber: number) => {
    setSeason(seasonNumber);
    setEpisode(1);
  }, []);

  const handleSelectEpisode = useCallback((episodeNumber: number) => {
    setEpisode(episodeNumber);
  }, []);

  const handlePrevEpisode = useCallback(() => {
    if (episode > 1) {
      setEpisode((prev) => prev - 1);
    } else if (prevSeasonObj) {
      setSeason(prevSeasonObj.season_number);
      setEpisode(Math.max(1, prevSeasonObj.episode_count || 1));
    }
  }, [episode, prevSeasonObj]);

  const handleNextEpisode = useCallback(() => {
    if (episode < currentSeasonMaxEp) {
      setEpisode((prev) => prev + 1);
    } else if (nextSeasonObj) {
      setSeason(nextSeasonObj.season_number);
      setEpisode(1);
    }
  }, [episode, currentSeasonMaxEp, nextSeasonObj]);

  // Top Cast extracted from already-fetched credits (0 extra network calls!)
  const topCast: CastMemberSummary[] = useMemo(() => {
    const rawCast = mediaDetails?.credits?.cast;
    if (!Array.isArray(rawCast)) return [];
    const cap = isLowRam ? 6 : 10;
    return rawCast.slice(0, cap).map((person: any) => ({
      id: person.id,
      name: person.name || "Cast Member",
      character: person.character || "",
      profilePath: person.profile_path || null,
    }));
  }, [mediaDetails, isLowRam]);

  // Age-safe, non-broken, non-disliked recommendations sized for active RAM mode
  const mappedRecommendations: MediaItem[] = useMemo(() => {
    const cap = isLowRam ? 6 : 10;
    const filtered: MediaItem[] = [];

    for (const rec of recommendations) {
      const recId = String(rec.id);
      const recType: "movie" | "tv" =
        rec.media_type === "tv" || rec.name || !rec.title ? "tv" : "movie";
      const fullId = `${recType}-${recId}`;

      if (
        isTitleBroken(recId) ||
        isTitleBroken(fullId) ||
        isTitleDisliked(recId) ||
        isTitleDisliked(fullId)
      ) {
        continue;
      }

      const genreLabel = recType === "tv" ? "TV SHOW" : "MOVIE";
      if (!isAllowedForAge(rec.adult ? "R" : undefined, genreLabel, userAge)) {
        continue;
      }

      const recTitle = rec.title || rec.name || "Untitled";
      const recPoster = rec.poster_path
        ? `https://image.tmdb.org/t/p/${posterWidth}${rec.poster_path}`
        : "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=900&q=80";
      const releaseDate = rec.release_date || rec.first_air_date || "";
      const year = releaseDate.split("-")[0];
      const ratingVal =
        typeof rec.vote_average === "number" && rec.vote_average > 0
          ? rec.vote_average.toFixed(1)
          : undefined;

      filtered.push({
        id: fullId,
        title: recTitle,
        description: rec.overview || "",
        image: recPoster,
        href: `/details?id=${recId}&type=${recType}`,
        genre: genreLabel,
        year: year || undefined,
        rating: ratingVal,
        mediaType: recType,
      });

      if (filtered.length >= cap) break;
    }

    return filtered;
  }, [recommendations, posterWidth, isLowRam, userAge, kidsLocked]);

  const gridColsClass = useMemo(() => {
    if (cardSize === "small") {
      return "grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3 sm:gap-4 justify-items-center";
    }
    if (cardSize === "medium") {
      return "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 sm:gap-5 justify-items-center";
    }
    return "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5 justify-items-center";
  }, [cardSize]);

  const themeTokens = useMemo(() => getPlayerThemeTokens(appTheme), [appTheme]);

  // Snapshot local provider health once per title/episode so tapping Refresh Playback
  // walks cleanly #1 -> #2 -> #3 -> ... without re-sorting the deck under your feet!
  const [providerHealth, setProviderHealth] = useState<ProviderHealthMap>(() =>
    loadLocalProviderHealth()
  );
  useEffect(() => {
    setProviderHealth(loadLocalProviderHealth());
  }, [mediaId, season, episode]);
  const healthyStayRewardedRef = useRef<string | null>(null);
  const longStayRewardedRef = useRef<string | null>(null);

  // Active enabled providers ordered by Admin Command Center priority + Local Self-Healing Score
  const activeProviders = useMemo<StreamProviderConfig[]>(() => {
    const base = getActiveProvidersForPlayer(remoteManifest, remoteBranding);
    return [...base].sort((a, b) => {
      const scoreA = getEffectiveProviderScore(providerHealth[a.id]);
      const scoreB = getEffectiveProviderScore(providerHealth[b.id]);
      const rankA = a.priority - scoreA * 0.75;
      const rankB = b.priority - scoreB * 0.75;
      if (rankA !== rankB) return rankA - rankB;
      return a.priority - b.priority;
    });
  }, [remoteManifest, remoteBranding, providerHealth]);

  const dynamicTrustedOrigins = useMemo(() => {
    const origins = new Set<string>();
    for (const p of activeProviders) {
      if (p.origin) origins.add(p.origin);
    }
    return origins;
  }, [activeProviders]);

  const activeTitleOverride = useMemo(
    () =>
      getActiveTitleOverride(
        remoteManifest,
        inferredMediaType,
        mediaId,
        season,
        episode
      ),
    [remoteManifest, inferredMediaType, mediaId, season, episode]
  );

  const isGloballyQuarantined =
    activeTitleOverride?.action === "quarantine_hide";

  // Ensure activeStream always points to an Admin-enabled provider (NEVER interrupts an active stream!)
  useEffect(() => {
    if (activeProviders.length === 0) return;
    const isEnabled = activeProviders.some((p) => p.id === activeStream);
    if (!isEnabled) {
      setActiveStream(activeProviders[0].id);
    }
  }, [activeProviders, activeStream]);

  const getNextDynamicStream = useCallback(
    (
      current: CinemaStreamId,
      tried: Set<CinemaStreamId>
    ): CinemaStreamId | null => {
      const total = activeProviders.length;
      if (total === 0) return getNextHealthyStream(current, tried);
      const startIdx = activeProviders.findIndex((p) => p.id === current);

      for (let offset = 1; offset < total; offset++) {
        const cand = activeProviders[(Math.max(0, startIdx) + offset) % total];
        if (cand && !tried.has(cand.id) && !sessionFailedStreams.has(cand.id)) {
          return cand.id;
        }
      }
      for (let offset = 1; offset < total; offset++) {
        const cand = activeProviders[(Math.max(0, startIdx) + offset) % total];
        if (cand && !tried.has(cand.id)) {
          return cand.id;
        }
      }
      return null;
    },
    [activeProviders]
  );

  const embedUrl = useMemo(() => {
    if (isGloballyQuarantined) return "about:blank";
    if (
      activeTitleOverride?.action === "override_stream" &&
      activeTitleOverride.directUrl
    ) {
      return activeTitleOverride.directUrl;
    }
    const matchedProvider = activeProviders.find((p) => p.id === activeStream);
    if (matchedProvider) {
      return buildProviderUrlFromTemplate(
        matchedProvider,
        inferredMediaType,
        mediaId,
        season,
        episode,
        appTheme,
        autoPlayNext
      );
    }
    return buildCinemaEmbedUrl(
      activeStream,
      inferredMediaType,
      mediaId,
      season,
      episode,
      appTheme,
      autoPlayNext
    );
  }, [
    isGloballyQuarantined,
    activeTitleOverride,
    activeProviders,
    activeStream,
    inferredMediaType,
    mediaId,
    season,
    episode,
    appTheme,
    autoPlayNext,
  ]);

  // Completely invisible, silent auto-healing stream lock
  const silentHealStream = useCallback(() => {
    if (settleTimerRef.current) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    if (
      isGloballyQuarantined ||
      activeTitleOverride?.action === "override_stream"
    ) {
      setStreamPhase("ready");
      return;
    }
    sessionFailedStreams.add(activeStream);
    triedStreamsRef.current.add(activeStream);
    const nextId = getNextDynamicStream(activeStream, triedStreamsRef.current);
    if (!nextId) {
      setStreamPhase("ready");
      return;
    }
    triedStreamsRef.current.add(nextId);
    iframeLoadedRef.current = false;
    setSkipLoadingVideo(true);
    setStreamPhase("tuning");
    setActiveStream(nextId);
  }, [
    activeStream,
    getNextDynamicStream,
    isGloballyQuarantined,
    activeTitleOverride,
  ]);

  // Keep latest callback & URL in refs so background updates NEVER re-trigger or drop a playing movie!
  const silentHealStreamRef = useRef(silentHealStream);
  silentHealStreamRef.current = silentHealStream;
  const embedUrlRef = useRef(embedUrl);
  embedUrlRef.current = embedUrl;
  const playbackConfirmedRef = useRef<boolean>(false);

  // Silent stream watchdog — ONLY runs on real stream/title/episode transitions (ZERO duplicate HTTP probes!)
  // Uses a single persistent <iframe> and flushes through "about:blank" first so Android System WebView
  // immediately frees the previous provider's JS heap & MSE video buffers.
  useEffect(() => {
    if (!mediaId || loading || isGloballyQuarantined) {
      setIframeSrc("about:blank");
      return;
    }
    let cancelled = false;
    const targetUrl = embedUrlRef.current;
    streamLoadGenRef.current += 1;
    if (settleTimerRef.current) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    iframeLoadedRef.current = false;
    playbackConfirmedRef.current = false;
    setStreamPhase("tuning");
    triedStreamsRef.current.add(activeStream);

    // Flush previous provider out of WebView renderer RAM before loading the next URL
    setIframeSrc("about:blank");
    const swapTimer = window.setTimeout(() => {
      if (!cancelled) {
        setIframeSrc(targetUrl);
      }
    }, 90);

    // 1. Native Android HTTP 404/410 & load-error event from MainActivity (ZERO extra network calls!)
    let activeHost = "";
    try {
      activeHost = new URL(embedUrlRef.current).hostname.toLowerCase();
    } catch {
      activeHost = "";
    }
    const streamStartedAt = Date.now();
    const onNativeEmbed404 = (ev: Event) => {
      if (cancelled || playbackConfirmedRef.current) return;
      if (Date.now() - streamStartedAt > 7500) return;
      const errHost = String(
        (ev as CustomEvent)?.detail?.host || ""
      ).toLowerCase();
      if (!errHost || !activeHost) return;
      if (
        errHost === activeHost ||
        errHost.endsWith(`.${activeHost}`) ||
        activeHost.endsWith(`.${errHost}`)
      ) {
        recordProviderHealthSignal(activeStream, "http_404");
        silentHealStreamRef.current();
      }
    };
    window.addEventListener("rabtv_embed_http_404", onNativeEmbed404);

    // 2. Generous iframe lock watchdog (9s — only switches if iframe NEVER loads and NEVER reports playback)
    const iframeWatchdog = window.setTimeout(() => {
      if (
        !cancelled &&
        !iframeLoadedRef.current &&
        !playbackConfirmedRef.current
      ) {
        recordProviderHealthSignal(activeStream, "auto_fail");
        silentHealStreamRef.current();
      }
    }, SILENT_IFRAME_TIMEOUT_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(swapTimer);
      window.removeEventListener("rabtv_embed_http_404", onNativeEmbed404);
      window.clearTimeout(iframeWatchdog);
      if (settleTimerRef.current) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
    };
  }, [
    activeStream,
    mediaId,
    season,
    episode,
    inferredMediaType,
    loading,
    playerReloadNonce,
    isGloballyQuarantined,
    activeTitleOverride?.directUrl,
  ]);

  // Reward providers locally when users watch cleanly (45s + 3m) — ZERO Gist calls & ZERO mid-movie re-renders!
  useEffect(() => {
    if (streamPhase !== "ready" || !mediaId || isGloballyQuarantined) return;
    const rewardKey = `${activeStream}:${mediaId}:${season}:${episode}`;

    const shortTimer =
      healthyStayRewardedRef.current !== rewardKey
        ? window.setTimeout(() => {
            if (document.hidden) return;
            healthyStayRewardedRef.current = rewardKey;
            recordProviderHealthSignal(activeStream, "healthy_stay");
          }, HEALTHY_STAY_REWARD_MS)
        : null;

    const longTimer =
      longStayRewardedRef.current !== rewardKey
        ? window.setTimeout(() => {
            if (document.hidden) return;
            longStayRewardedRef.current = rewardKey;
            recordProviderHealthSignal(activeStream, "long_stay");
          }, LONG_STAY_REWARD_MS)
        : null;

    return () => {
      if (shortTimer !== null) window.clearTimeout(shortTimer);
      if (longTimer !== null) window.clearTimeout(longTimer);
    };
  }, [
    streamPhase,
    activeStream,
    mediaId,
    season,
    episode,
    isGloballyQuarantined,
  ]);

  // Keep native Android background session alive while watching so screen lock / app swap never resets the movie!
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      loading ||
      !mediaId ||
      isGloballyQuarantined
    ) {
      return;
    }
    const bridge = (window as any).RabbitBackgroundBridge;
    if (!bridge) return;
    const activeTitle =
      mediaDetails?.title || mediaDetails?.name || "Now Playing";
    const sub =
      inferredMediaType === "tv"
        ? `S${season} • E${episode} — Tap to return to playback`
        : "Movie session active — Tap to return";
    try {
      bridge.startBackgroundService?.(`🎬 ${activeTitle}`, sub, true);
    } catch {
      // ignore
    }
    return () => {
      try {
        if (!bgAudio.getState().isPlaying) {
          bridge.stopBackgroundService?.();
        }
      } catch {
        // ignore
      }
    };
  }, [
    loading,
    mediaId,
    mediaDetails?.title,
    mediaDetails?.name,
    inferredMediaType,
    season,
    episode,
    isGloballyQuarantined,
  ]);

  // Secure origin-verified postMessage telemetry bridge (syncs Watch History progress & Auto-Next)
  useEffect(() => {
    if (!mediaDetails || !mediaId) return;

    const handlePlayerMessage = (event: MessageEvent) => {
      const normalized = parseCinemaTelemetryEvent(
        event,
        dynamicTrustedOrigins
      );
      if (!normalized) return;

      if (normalized.status === "paused" || normalized.status === "ended") {
        setIframePausedByUser((prev) => (prev ? prev : true));
      } else if (
        normalized.status === "playing" ||
        normalized.status === "timeupdate" ||
        normalized.status === "buffering"
      ) {
        setIframePausedByUser((prev) => (prev ? false : prev));
      }

      if (
        normalized.status === "playing" ||
        normalized.status === "timeupdate" ||
        normalized.status === "buffering"
      ) {
        iframeLoadedRef.current = true;
        playbackConfirmedRef.current = true;
        sessionFailedStreams.delete(activeStream);
        setStreamPhase((prev) => (prev === "ready" ? prev : "ready"));
        if (normalized.status === "playing") {
          try {
            localStorage.setItem(PLAYER_SERVER_STORAGE_KEY, activeStream);
          } catch {
            // ignore storage errors
          }
        }
      }

      if (normalized.progressPercent !== null) {
        const nextPct = normalized.progressPercent;
        setLiveProgressPct((prev) => (prev === nextPct ? prev : nextPct));
        const now = Date.now();
        const prev = lastProgressSaveRef.current;
        const deltaPct = Math.abs(normalized.progressPercent - prev.pct);
        if (
          now - prev.time >= PROGRESS_SAVE_THROTTLE_MS ||
          deltaPct >= 5 ||
          normalized.status === "ended"
        ) {
          lastProgressSaveRef.current = {
            time: now,
            pct: normalized.progressPercent,
          };
          try {
            saveWatchProgress({
              id: `${inferredMediaType}-${mediaId}`,
              mediaId: String(mediaId),
              title: mediaDetails.title || mediaDetails.name || "Untitled",
              mediaType: inferredMediaType,
              posterPath: mediaDetails.poster_path || null,
              backdropPath: mediaDetails.backdrop_path || null,
              progressPercent: normalized.progressPercent,
              seasonNumber: inferredMediaType === "tv" ? season : undefined,
              episodeNumber: inferredMediaType === "tv" ? episode : undefined,
              episodeTitle:
                inferredMediaType === "tv"
                  ? currentEpisodeObj?.name
                  : undefined,
              totalEpisodes:
                inferredMediaType === "tv"
                  ? mediaDetails.number_of_episodes || undefined
                  : 1,
              genreIds: mediaDetails?.genres?.map((g: any) => g.id) || [],
            });
          } catch {
            // ignore storage errors
          }
        }

        // Auto-mark watched at >= 90% completion (once per item/episode)
        const sessionKey =
          inferredMediaType === "tv"
            ? `${mediaId}-s${season}-e${episode}`
            : `${mediaId}-s1-e1`;
        if (
          (normalized.progressPercent >= 90 ||
            normalized.status === "ended") &&
          autoMarkedWatchedRef.current !== sessionKey
        ) {
          autoMarkedWatchedRef.current = sessionKey;
          markEpisodeCompleted(mediaId, sessionKey, true);
          setWatchedMapTick((t) => t + 1);
        }
      }

      // Trigger 10-second Auto-Play Next Episode countdown when TV episode ends
      if (
        normalized.status === "ended" &&
        inferredMediaType === "tv" &&
        autoPlayNext &&
        canGoNextEpisode
      ) {
        setAutoNextCountdown((prev) => (prev === null ? 10 : prev));
      }
    };

    window.addEventListener("message", handlePlayerMessage);
    return () => window.removeEventListener("message", handlePlayerMessage);
  }, [
    mediaDetails,
    mediaId,
    inferredMediaType,
    season,
    episode,
    currentEpisodeObj?.name,
    autoPlayNext,
    canGoNextEpisode,
    activeStream,
    dynamicTrustedOrigins,
  ]);

  // Auto-play loading video ONLY while tuning; unmount & free Android MediaCodec hardware decoder immediately on ready!
  useEffect(() => {
    if (
      loading ||
      loadingVideoFailed ||
      skipLoadingVideo ||
      isLowRam ||
      streamPhase === "ready"
    ) {
      return;
    }
    const video = loadingVideoRef.current;
    if (!video) return;

    video.muted = true;
    video.defaultMuted = true;
    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(() => {
        // Ignore WebView autoplay promise rejection
      });
    }

    return () => {
      try {
        video.pause();
        video.removeAttribute("src");
        video.load();
      } catch {
        // ignore cleanup errors
      }
    };
  }, [streamPhase, loading, loadingVideoFailed, skipLoadingVideo, isLowRam]);

  // Countdown tick for Auto-Play Next Episode overlay
  useEffect(() => {
    if (autoNextCountdown === null) return;
    if (autoNextCountdown <= 0) {
      setAutoNextCountdown(null);
      if (episode < currentSeasonMaxEp) {
        setEpisode((prev) => prev + 1);
      } else if (nextSeasonObj) {
        setSeason(nextSeasonObj.season_number);
        setEpisode(1);
      }
      return;
    }
    const timer = window.setTimeout(() => {
      setAutoNextCountdown((c) => (c !== null ? c - 1 : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [autoNextCountdown, episode, currentSeasonMaxEp, nextSeasonObj]);

  // Keep screensaver suppressed whenever the cinema iframe is actively loaded & unpaused
  usePlaybackKeepAlive({
    active: Boolean(
      !loading &&
        mediaId &&
        !isGloballyQuarantined &&
        !iframePausedByUser &&
        (streamPhase === "ready" || isFullscreen)
    ),
    source: "cinema-iframe",
    iframeRef: playerIframeRef,
  });

  // Derived title values (declared BEFORE memoized callbacks & early return so hook order is 100% invariant!)
  const baseMediaStatusKey = buildStreamStatusKey({
    mediaKind: inferredMediaType,
    id: mediaId,
  });
  const episodeMediaStatusKey = buildStreamStatusKey({
    mediaKind: inferredMediaType,
    id: mediaId,
    season: inferredMediaType === "tv" ? season : undefined,
    episode: inferredMediaType === "tv" ? episode : undefined,
  });

  const title = mediaDetails?.title || mediaDetails?.name || "Sample Content";
  const overview =
    mediaDetails?.overview || "No description available for this title.";

  const backdropWidth = isLowRam ? "w780" : "w1280";
  const backdropUrl = mediaDetails?.backdrop_path
    ? `https://image.tmdb.org/t/p/${backdropWidth}${mediaDetails.backdrop_path}`
    : null;

  const releaseYear = (
    mediaDetails?.release_date ||
    mediaDetails?.first_air_date ||
    ""
  ).split("-")[0];
  const rating =
    typeof mediaDetails?.vote_average === "number" &&
    mediaDetails.vote_average > 0
      ? mediaDetails.vote_average.toFixed(1)
      : "N/A";
  const genres =
    mediaDetails?.genres?.map((g: any) => g.name).join(", ") || "Entertainment";
  const runtimeMinutes =
    inferredMediaType === "movie"
      ? mediaDetails?.runtime || null
      : currentEpisodeObj?.runtime ||
        mediaDetails?.episode_run_time?.[0] ||
        null;

  const imdbId =
    mediaDetails?.external_ids?.imdb_id || mediaDetails?.imdb_id || null;
  const imdbLink = imdbId
    ? `https://www.imdb.com/title/${imdbId}/`
    : `https://www.imdb.com/find?q=${encodeURIComponent(title)}`;

  // Stable memoized callbacks (all declared unconditionally BEFORE the loading return!)
  const handleSilentRefresh = useCallback(() => {
    if (settleTimerRef.current) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    // Persist skip penalty to localStorage for future titles WITHOUT shuffling the live cycle index!
    recordProviderHealthSignal(activeStream, "refresh_skip");
    sessionFailedStreams.add(activeStream);
    triedStreamsRef.current.add(activeStream);
    const nextId = getNextDynamicStream(activeStream, triedStreamsRef.current);
    iframeLoadedRef.current = false;
    setSkipLoadingVideo(true);
    setStreamPhase("tuning");
    if (nextId) {
      triedStreamsRef.current.add(nextId);
      setActiveStream(nextId);
    } else {
      sessionFailedStreams.clear();
      const firstId = activeProviders[0]?.id || "rabbit-s1";
      triedStreamsRef.current = new Set([firstId]);
      setActiveStream(firstId);
      setPlayerReloadNonce((n) => n + 1);
    }
  }, [activeStream, activeProviders, getNextDynamicStream]);

  const handleReturnToDetails = useCallback(() => {
    navigate({
      to: "/details",
      search: {
        id: mediaId,
        type: inferredMediaType,
      },
    });
  }, [navigate, mediaId, inferredMediaType]);

  const handleToggleMyList = useCallback(() => {
    const mediaPayload: MediaItem = {
      id: `${inferredMediaType}-${mediaId}`,
      title,
      description: overview,
      image: mediaDetails?.poster_path
        ? `https://image.tmdb.org/t/p/${posterWidth}${mediaDetails.poster_path}`
        : "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=900&q=80",
      href: `/details?id=${mediaId}&type=${inferredMediaType}`,
      genre: genres,
      year: releaseYear || undefined,
      rating: rating !== "N/A" ? rating : undefined,
      mediaType: inferredMediaType,
    };
    const added = toggleMyList(mediaPayload);
    setInMyList(added);
    showToast(
      added
        ? `🔖 Added "${title}" to My List!`
        : `Removed "${title}" from My List.`
    );
  }, [
    inferredMediaType,
    mediaId,
    title,
    overview,
    mediaDetails?.poster_path,
    posterWidth,
    genres,
    releaseYear,
    rating,
    showToast,
  ]);

  const handleToggleWatched = useCallback(() => {
    const epId =
      inferredMediaType === "tv"
        ? `${mediaId}-s${season}-e${episode}`
        : `${mediaId}-s1-e1`;
    const nextCompleted = !isCurrentItemWatched;
    markEpisodeCompleted(mediaId, epId, nextCompleted);
    setWatchedMapTick((t) => t + 1);
    showToast(
      nextCompleted
        ? `👁️ ✓ Marked ${
            inferredMediaType === "tv" ? `S${season}E${episode}` : title
          } as Watched!`
        : "Marked as In Progress."
    );
  }, [
    inferredMediaType,
    mediaId,
    season,
    episode,
    isCurrentItemWatched,
    title,
    showToast,
  ]);

  const handleReportBrokenStream = useCallback(() => {
    const result = reportBrokenLink(`${inferredMediaType}-${mediaId}`, {
      title,
      mediaType: inferredMediaType,
      reason:
        inferredMediaType === "tv"
          ? `Player issue on S${season}E${episode}`
          : "Player stream issue",
    });
    void reportStreamDown({
      mediaKey: baseMediaStatusKey,
      mediaKind: inferredMediaType,
      title,
    });
    if (episodeMediaStatusKey !== baseMediaStatusKey) {
      void reportStreamDown({
        mediaKey: episodeMediaStatusKey,
        mediaKind: inferredMediaType,
        title: `${title} S${season}E${episode}`,
      });
    }
    showToast(
      `🚩 ${result.message} — Marked red for all viewers (12h check-back).`
    );
  }, [
    inferredMediaType,
    mediaId,
    title,
    season,
    episode,
    baseMediaStatusKey,
    episodeMediaStatusKey,
    showToast,
  ]);

  const handleDislikeTitle = useCallback(() => {
    dislikeTitle({
      id: mediaId,
      title,
      mediaType: inferredMediaType,
      posterPath: mediaDetails?.poster_path || null,
    });
    showToast(`👎 "${title}" hidden from catalogs.`);
  }, [mediaId, title, inferredMediaType, mediaDetails?.poster_path, showToast]);

  const handleToggleAutoPlay = useCallback((checked: boolean) => {
    setAutoPlayNext(checked);
    saveAutoPlayNextSetting(checked);
  }, []);

  const handleSelectActor = useCallback(
    (actorName: string) => {
      navigate({ to: "/search", search: { q: actorName } });
    },
    [navigate]
  );

  const handleCastClick = useCallback(async () => {
    const res = await triggerDeviceCastPicker();
    showToast(`📺 ${res.message}`);
  }, [showToast]);

  const handleReloadFromInspector = useCallback(() => {
    iframeLoadedRef.current = false;
    setStreamPhase("tuning");
    setPlayerReloadNonce((n) => n + 1);
  }, []);

  const activeProviderIndex = activeProviders.findIndex(
    (p) => p.id === activeStream
  );
  const activeProviderObj =
    activeProviderIndex >= 0 ? activeProviders[activeProviderIndex] : null;
  const activeProviderFallbackOrigin =
    CINEMA_STREAMS.find((s) => s.id === activeStream)?.origin || "";
  const activeProviderHost = (
    activeProviderObj?.origin || activeProviderFallbackOrigin
  )
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "");
  const activeProviderLabel =
    activeProviderObj?.name || activeProviderHost || activeStream;

  if (loading) {
    return (
      <div
        className={`flex min-h-screen items-center justify-center ${themeTokens.pageBg} text-white relative rounded-3xl`}
      >
        <AppWallpaper />
        <div className="relative z-10 flex flex-col items-center gap-3">
          <div
            className={`h-10 w-10 rounded-full border-2 border-t-transparent animate-spin ${themeTokens.text}`}
          />
          <p className={`text-lg font-extrabold ${themeTokens.text}`}>
            Loading cinema player...
          </p>
        </div>
      </div>
    );
  }

  const pillBtnPadding = largeButtons
    ? "px-4 py-2.5 text-sm"
    : "px-3 py-1.5 text-xs";

  return (
    <div
      className={`player-view-wrapper min-h-screen w-full max-w-full ${themeTokens.pageBg} ${themeTokens.baseText} py-3 sm:py-6 px-2.5 sm:px-6 md:px-10 overflow-x-clip scroll-smooth transition-colors duration-300 pb-16 relative rounded-3xl`}
    >
      <AppWallpaper backdropUrl={backdropUrl} />
      {!isLowRam && !reducedMotion && !glowOff && (
        <div
          className={`absolute inset-x-0 -top-10 h-[24rem] bg-gradient-to-b ${themeTokens.ambient} opacity-75 z-0 pointer-events-none rounded-t-3xl`}
        />
      )}

      {/* Cinema Lights-Out Backdrop (Dims surroundings WITHOUT touching or remounting the iframe) */}
      {cinemaDimMode && (
        <div
          className="rabtv-vidsrc-protected fixed inset-0 bg-black/92 z-30 transition-opacity duration-300"
          onClick={() => setCinemaDimMode(false)}
          aria-hidden="true"
        />
      )}

      {cinemaDimMode && (
        <button
          type="button"
          onClick={() => setCinemaDimMode(false)}
          className={`rabtv-vidsrc-protected rabtv-plr-btn fixed top-4 right-4 z-50 rounded-full px-4 py-2 text-xs font-extrabold text-white shadow-2xl cursor-pointer transition hover:scale-[1.03] active:scale-95 focus:outline-none focus:ring-2 ${themeTokens.ring}`}
        >
          <span
            className="rabtv-plr-btn-art rabtv-plr-btn-art--lights"
            aria-hidden="true"
            style={{
              backgroundImage: `url(${RABBIT_TV_PLAYER_LIGHTS_OUT_URL})`,
            }}
          />
          <span className="rabtv-plr-btn-scrim" aria-hidden="true" />
          <span className="rabtv-plr-btn-label">💡 Turn Lights On (Esc)</span>
        </button>
      )}

      <div className="relative z-10 max-w-6xl mx-auto flex flex-col gap-4 sm:gap-5 min-w-0">
        {/* Top Navigation Row: Compact Theme-Tuned Wrapper — Back to Home Left, Details Right */}
        <div className="rabtv-vidsrc-protected rabtv-page-top-bar">
          <div className="rabtv-vidsrc-protected rabtv-dual-wrapper rabtv-plr-action-plate">
            <div
              className="rabtv-art-bg"
              aria-hidden="true"
              style={{
                backgroundImage: `url(${RABBIT_TV_BUTTON_WRAPPER_URL})`,
              }}
            />
            <Link
              to="/"
              data-tour="back-to-home"
              aria-label="Back to Home"
              title="Back to Home"
              className={`rabtv-wrap-pill-btn rabtv-plr-btn font-extrabold text-white transition hover:scale-[1.03] active:scale-95 focus:outline-none focus:ring-2 ${themeTokens.ring}`}
            >
              <span
                className="rabtv-plr-btn-art rabtv-plr-btn-art--idle"
                aria-hidden="true"
                style={{ backgroundImage: `url(${RABBIT_TV_HOME_BTN_URL})` }}
              />
              <span className="rabtv-plr-btn-scrim" aria-hidden="true" />
              <span className="rabtv-plr-btn-label truncate">
                ← Back to Home
              </span>
            </Link>

            {inferredMediaType === "tv" ? (
              <button
                type="button"
                onClick={handleReturnToDetails}
                aria-label="Back to TV Details"
                title="Back to TV Details"
                className={`rabtv-wrap-art-btn rabtv-wrap-art-btn--right rabtv-wrap-art-btn--tvdetails rounded-full hover:scale-[1.04] active:scale-95 focus:outline-none focus:ring-2 ${themeTokens.ring}`}
              >
                <img
                  src={TV_DETAILS_BTN_URL}
                  alt="TV Details"
                  decoding="async"
                />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleReturnToDetails}
                aria-label="Back to Movie Details"
                title="Back to Movie Details"
                className={`rabtv-wrap-pill-btn rabtv-plr-btn font-extrabold text-white transition hover:scale-[1.03] active:scale-95 cursor-pointer focus:outline-none focus:ring-2 ${themeTokens.ring}`}
              >
                <span
                  className="rabtv-plr-btn-art rabtv-plr-btn-art--idle"
                  aria-hidden="true"
                  style={{
                    backgroundImage: `url(${RABBIT_TV_PLAYER_ACTION_IDLE_URL})`,
                  }}
                />
                <span className="rabtv-plr-btn-scrim" aria-hidden="true" />
                <span className="rabtv-plr-btn-label truncate">
                  Movie Details
                </span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 w-full">
            {sleepTimerMin > 0 && (
              <span
                className={`rounded-full border px-3 py-1.5 text-[11px] font-extrabold ${themeTokens.badge}`}
              >
                🌙 Sleep: {sleepTimerMin}m
              </span>
            )}
            <PlayerLiveClock
              clockFormat={clockFormat}
              badgeClass={themeTokens.subtleBadge}
            />
            <button
              type="button"
              onClick={() => setCinemaDimMode((d) => !d)}
              className={`rabtv-plr-btn rounded-full ${pillBtnPadding} font-extrabold text-white transition hover:scale-[1.03] active:scale-95 cursor-pointer focus:outline-none focus:ring-2 ${themeTokens.ring}`}
              title="Dim surroundings around the player (L)"
            >
              <span
                className="rabtv-plr-btn-art rabtv-plr-btn-art--lights"
                aria-hidden="true"
                style={{
                  backgroundImage: `url(${RABBIT_TV_PLAYER_LIGHTS_OUT_URL})`,
                }}
              />
              <span className="rabtv-plr-btn-scrim" aria-hidden="true" />
              <span className="rabtv-plr-btn-label">💡 Lights Out</span>
            </button>
          </div>
        </div>

        {/* Inline Feedback Toast */}
        {actionToast && (
          <div
            className={`rabtv-vidsrc-protected rounded-2xl border px-4 py-2 text-center text-xs font-extrabold shadow-xl ${themeTokens.toastBanner}`}
          >
            {actionToast}
          </div>
        )}

        {/* Memoized TV Season & Episode Control Deck */}
        {inferredMediaType === "tv" && (
          <EpisodeControlDeck
            mediaId={mediaId}
            season={season}
            episode={episode}
            validSeasons={validSeasons}
            currentSeasonObj={currentSeasonObj}
            currentEpisodeObj={currentEpisodeObj}
            seasonEpisodes={seasonEpisodes}
            completedEpisodesSet={completedEpisodesSet}
            canGoPrevEpisode={canGoPrevEpisode}
            canGoNextEpisode={canGoNextEpisode}
            currentSeasonMaxEp={currentSeasonMaxEp}
            nextSeasonObj={nextSeasonObj}
            autoPlayNext={autoPlayNext}
            largeButtons={largeButtons}
            themeTokens={themeTokens}
            onSelectSeason={handleSelectSeason}
            onSelectEpisode={handleSelectEpisode}
            onPrevEpisode={handlePrevEpisode}
            onNextEpisode={handleNextEpisode}
            onToggleAutoPlay={handleToggleAutoPlay}
          />
        )}

        {/* Minimal Rabbit Cinema Bar */}
        <div
          data-tour="server-switcher"
          className={`rabtv-plr-deck relative z-30 w-full rounded-2xl border px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 ${themeTokens.surfacePanel}`}
        >
          <div
            className="rabtv-plr-deck-bg"
            aria-hidden="true"
            style={{
              backgroundImage: `url(${RABBIT_TV_PLAYER_MIRROR_BAR_URL})`,
            }}
          />
          <div className="rabtv-plr-deck-scrim" aria-hidden="true" />
          <div className="relative z-10 flex items-center gap-2 min-w-0 flex-1">
            <span
              className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                streamPhase === "ready"
                  ? "bg-emerald-400 shadow-[0_0_9px_rgba(52,211,153,0.95)]"
                  : "bg-cyan-400 animate-pulse shadow-[0_0_9px_rgba(34,211,238,0.95)]"
              }`}
              aria-hidden="true"
            />
            <span className="text-xs sm:text-sm font-black tracking-wide text-white truncate drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
              {streamPhase === "ready" ? "Rabbit Cinema HD" : "Rabbit Cinema"}
            </span>
            {liveProgressPct !== null && liveProgressPct > 0 && (
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-extrabold shrink-0 ${themeTokens.subtleBadge}`}
                title="Synced Watch History progress"
              >
                ▶ {liveProgressPct}%
              </span>
            )}
          </div>

          <div className="relative z-10 flex items-center gap-1.5 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={handleCastClick}
              className={`rabtv-plr-btn shrink-0 rounded-xl text-white ${
                largeButtons ? "px-3 py-2 text-xs" : "px-2.5 py-1.5 text-[11px]"
              } font-bold whitespace-nowrap transition hover:scale-[1.03] active:scale-95 cursor-pointer focus:outline-none focus:ring-2 ${themeTokens.ring}`}
              title="Cast to TV (Samsung Smart View, AirPlay, Chromecast) in Fullscreen"
            >
              <span
                className={`rabtv-plr-btn-art ${
                  castActive
                    ? "rabtv-plr-btn-art--active"
                    : "rabtv-plr-btn-art--idle"
                }`}
                aria-hidden="true"
                style={{
                  backgroundImage: `url(${
                    castActive
                      ? RABBIT_TV_PLAYER_ACTION_ACTIVE_URL
                      : RABBIT_TV_PLAYER_ACTION_IDLE_URL
                  })`,
                }}
              />
              <span className="rabtv-plr-btn-scrim" aria-hidden="true" />
              <span className="rabtv-plr-btn-label">
                📺 {castActive ? "Casting" : "Cast"}
              </span>
            </button>

            <button
              type="button"
              onClick={handleSilentRefresh}
              className={`rabtv-plr-btn shrink-0 rounded-xl text-white ${
                largeButtons ? "px-3.5 py-2 text-xs" : "px-3 py-1.5 text-[11px]"
              } font-extrabold whitespace-nowrap transition hover:scale-[1.03] active:scale-95 cursor-pointer focus:outline-none focus:ring-2 ${themeTokens.ring}`}
              title="Blank screen or not playing? Tap to refresh playback"
            >
              <span
                className="rabtv-plr-btn-art rabtv-plr-btn-art--active"
                aria-hidden="true"
                style={{
                  backgroundImage: `url(${RABBIT_TV_PLAYER_ACTION_ACTIVE_URL})`,
                }}
              />
              <span className="rabtv-plr-btn-scrim" aria-hidden="true" />
              <span className="rabtv-plr-btn-label">↻ Refresh Playback</span>
            </button>
          </div>

          {/* TEMP DIAGNOSTIC (remove after tonight): Full unclipped active provider slot, name, host & ID */}
          <div
            className="relative z-10 w-full flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-amber-400/55 bg-black/80 px-2.5 py-1 text-[11px] font-mono font-bold text-amber-300"
            title={`${activeStream} • ${activeProviderLabel} (${activeProviderHost})`}
          >
            <span className="break-all">
              #{activeProviderIndex >= 0 ? activeProviderIndex + 1 : "?"}/
              {activeProviders.length} • {activeProviderLabel}
              {activeProviderHost ? ` • ${activeProviderHost}` : ""}
            </span>
            <span className="text-[10px] text-amber-200/80 shrink-0">
              [{activeStream}]
            </span>
          </div>

          <div className="relative z-10 w-full flex items-center justify-between gap-2 pt-1.5 mt-0.5 border-t border-white/10 text-[10.5px] sm:text-xs font-bold text-amber-200/95">
            <span className="leading-snug">
              💡 Blank screen or won&apos;t play? Tap{" "}
              <button
                type="button"
                onClick={handleSilentRefresh}
                className="underline decoration-amber-300/80 underline-offset-2 font-black text-white hover:text-amber-200 cursor-pointer"
              >
                ↻ Refresh Playback
              </button>{" "}
              — your video isn&apos;t broken.
            </span>
          </div>
        </div>

        {/* Theater-Grade Video Player Container (Stably mounted across fullscreen transitions so video NEVER resets) */}
        <div
          data-tour="video-player"
          className={`video-player-container ${
            isFullscreen
              ? "!p-0 !m-0 !border-0 !rounded-none !max-h-none !w-screen !h-screen bg-black"
              : `rabtv-plr-video-shell relative w-full mx-auto aspect-video max-h-[75dvh] overflow-hidden rounded-2xl sm:rounded-3xl border ${themeTokens.playerFrame}`
          } ${cinemaDimMode ? "z-40" : "z-10"} ${
            isFullscreen ? "" : glowOff ? "shadow-2xl" : themeTokens.playerGlow
          }`}
        >
          <div
            className="rabtv-plr-video-frame-art"
            aria-hidden="true"
            style={{
              backgroundImage: `url(${RABBIT_TV_PLAYER_OVERLAY_FRAME_URL})`,
              display: isFullscreen ? "none" : undefined,
            }}
          />
          <div style={{ display: isFullscreen ? "none" : undefined }}>
            <StreamStatusOverlay
              mediaKey={episodeMediaStatusKey}
              fallbackBaseKey={baseMediaStatusKey}
              mediaKind={inferredMediaType}
              title={
                inferredMediaType === "tv"
                  ? `${title} S${season}E${episode}`
                  : title
              }
            />
          </div>
          {isGloballyQuarantined ? (
            <div className="relative z-20 h-full w-full rounded-xl sm:rounded-2xl bg-[#0c0a09] flex flex-col items-center justify-center p-6 text-center gap-2.5">
              <span className="text-3xl">🛡️</span>
              <p className="text-sm sm:text-base font-black text-white">
                Stream Temporarily Unavailable
              </p>
              <p className="text-xs text-zinc-400 max-w-sm leading-relaxed">
                {activeTitleOverride?.reason ||
                  "This title is currently under maintenance by RABBiT TV administrators. Please check back soon."}
              </p>
            </div>
          ) : (
            <iframe
              ref={playerIframeRef}
              key="persistent-cinema-iframe"
              src={iframeSrc}
              title={`${title} — Rabbit Cinema`}
              loading="eager"
              referrerPolicy="no-referrer-when-downgrade"
              onLoad={() => {
                // Ignore the intermediate "about:blank" GC flush load event!
                if (!iframeSrc || iframeSrc === "about:blank") return;
                const loadGen = streamLoadGenRef.current;
                iframeLoadedRef.current = true;
                sessionFailedStreams.delete(activeStream);
                if (settleTimerRef.current) {
                  window.clearTimeout(settleTimerRef.current);
                }
                settleTimerRef.current = window.setTimeout(() => {
                  settleTimerRef.current = null;
                  if (streamLoadGenRef.current === loadGen) {
                    setStreamPhase("ready");
                  }
                }, CURTAIN_SETTLE_MS);
              }}
              onError={() => {
                if (!iframeSrc || iframeSrc === "about:blank") return;
                if (!iframeLoadedRef.current) {
                  silentHealStream();
                }
              }}
              className={`rabtv-cinema-iframe rabtv-vidsrc-protected relative z-10 h-full w-full border-0 bg-black ${isFullscreen ? "rounded-none" : "rounded-xl sm:rounded-2xl"}`}
              allowFullScreen
              allow="autoplay; encrypted-media; picture-in-picture; accelerometer; gyroscope; fullscreen"
            ></iframe>
          )}

          {/* Cute Looping Loading Video Curtain — unmounts immediately on ready to free GPU & video decoder */}
          {streamPhase !== "ready" && !isGloballyQuarantined && (
            <div className="rabtv-vidsrc-protected rabtv-plr-loading-curtain rounded-xl sm:rounded-2xl">
              {backdropUrl && (!loadingVideoReady || loadingVideoFailed) && (
                <img
                  src={backdropUrl}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover opacity-25 blur-sm scale-105 pointer-events-none"
                />
              )}

              {!loadingVideoFailed && !skipLoadingVideo && !isLowRam && (
                <video
                  ref={loadingVideoRef}
                  className={`rabtv-plr-loading-video relative z-10 transition-opacity duration-300 ${
                    loadingVideoReady ? "opacity-100" : "opacity-0"
                  }`}
                  autoPlay
                  loop
                  muted
                  playsInline
                  preload="auto"
                  controls={false}
                  disablePictureInPicture
                  disableRemotePlayback
                  poster={backdropUrl || undefined}
                  onPlaying={() => setLoadingVideoReady(true)}
                  onCanPlay={() => setLoadingVideoReady(true)}
                  onError={() => setLoadingVideoFailed(true)}
                >
                  <source
                    src={RABBIT_TV_LOADING_VIDEO_RAW_URL}
                    type="video/mp4"
                  />
                  <source
                    src={RABBIT_TV_LOADING_VIDEO_FALLBACK_URL}
                    type="video/mp4"
                    onError={() => setLoadingVideoFailed(true)}
                  />
                </video>
              )}

              {(!loadingVideoReady ||
                loadingVideoFailed ||
                skipLoadingVideo ||
                isLowRam) && (
                <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
                  <div
                    className={`h-11 w-11 rounded-full border-[3px] border-t-transparent animate-spin ${themeTokens.text}`}
                    role="status"
                    aria-label="Loading video"
                  />
                </div>
              )}
            </div>
          )}

          {/* Auto-Play Next Episode Countdown Overlay (triggered by verified PLAYER_EVENT ended) */}
          {!isFullscreen &&
            autoNextCountdown !== null &&
            inferredMediaType === "tv" &&
            canGoNextEpisode && (
              <div className="rabtv-vidsrc-protected absolute inset-0 z-30 flex items-center justify-center bg-black/82 backdrop-blur-md p-4">
                <div
                  className={`max-w-sm w-full rounded-3xl border p-5 text-center space-y-3 shadow-2xl ${themeTokens.surfacePanel}`}
                >
                  <span
                    className={`inline-block rounded-full border px-3 py-0.5 text-[10px] font-extrabold uppercase tracking-widest ${themeTokens.badge}`}
                  >
                    Up Next in {autoNextCountdown}s
                  </span>
                  <p className="text-sm sm:text-base font-black text-white">
                    {episode >= currentSeasonMaxEp && nextSeasonObj
                      ? `Season ${nextSeasonObj.season_number} • Episode 1`
                      : `Season ${season} • Episode ${episode + 1}`}
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAutoNextCountdown(null);
                        handleNextEpisode();
                      }}
                      className={`rabtv-plr-btn rounded-xl px-4 py-2 text-xs font-extrabold text-white cursor-pointer focus:outline-none focus:ring-2 ${themeTokens.ring}`}
                    >
                      <span
                        className="rabtv-plr-btn-art rabtv-plr-btn-art--primary"
                        aria-hidden="true"
                        style={{
                          backgroundImage: `url(${RABBIT_TV_PLAY_PRIMARY_URL})`,
                        }}
                      />
                      <span className="rabtv-plr-btn-scrim" aria-hidden="true" />
                      <span className="rabtv-plr-btn-label">▶ Play Now</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAutoNextCountdown(null)}
                      className={`rabtv-plr-btn rounded-xl px-4 py-2 text-xs font-bold text-white cursor-pointer focus:outline-none focus:ring-2 ${themeTokens.ring}`}
                    >
                      <span
                        className="rabtv-plr-btn-art rabtv-plr-btn-art--idle"
                        aria-hidden="true"
                        style={{
                          backgroundImage: `url(${RABBIT_TV_PLAYER_ACTION_IDLE_URL})`,
                        }}
                      />
                      <span className="rabtv-plr-btn-scrim" aria-hidden="true" />
                      <span className="rabtv-plr-btn-label">✕ Stay Here</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
        </div>

        {/* Universal Community Stream Status Bar (Report Down / Mark Working) */}
        <StreamStatusActionBar
          mediaKey={baseMediaStatusKey}
          fallbackBaseKey={episodeMediaStatusKey}
          mediaKind={inferredMediaType}
          title={title}
        />

        {/* Memoized Metadata Panel, Starring Cast & Similar Recommended Titles */}
        <PlayerMetadataPanel
          inferredMediaType={inferredMediaType}
          title={title}
          overview={overview}
          episodeName={currentEpisodeObj?.name}
          episodeOverview={currentEpisodeObj?.overview}
          season={season}
          episode={episode}
          genres={genres}
          rating={rating}
          releaseYear={releaseYear}
          runtimeMinutes={runtimeMinutes}
          estimatedCompletion={estimatedCompletion}
          imdbLink={imdbLink}
          inMyList={inMyList}
          isCurrentItemWatched={isCurrentItemWatched}
          largeButtons={largeButtons}
          topCast={topCast}
          mappedRecommendations={mappedRecommendations}
          gridColsClass={gridColsClass}
          cardSize={cardSize}
          appTheme={appTheme}
          posterAppearance={posterAppearance}
          posterWidth={posterWidth}
          themeTokens={themeTokens}
          onToggleMyList={handleToggleMyList}
          onToggleWatched={handleToggleWatched}
          onReportBrokenStream={handleReportBrokenStream}
          onDislikeTitle={handleDislikeTitle}
          onSelectActor={handleSelectActor}
        />
      </div>

      {/* Step 2: Admin-Only Live Player Ad Inspector (Zero footprint for normal users) */}
      <PlayerAdInspectorGate
        mediaId={mediaId}
        mediaType={inferredMediaType}
        title={title}
        activeProviderId={activeStream}
        activeProviderName={activeProviderObj?.name}
        activeProviderOrigin={activeProviderObj?.origin}
        embedUrl={embedUrl}
        onReloadPlayer={handleReloadFromInspector}
      />
    </div>
  );
}