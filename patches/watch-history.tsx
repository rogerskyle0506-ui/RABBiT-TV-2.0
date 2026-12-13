// patches/watch-history.tsx (copied to src/routes/watch-history.tsx during build)
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  type AppTheme,
  type CardSize,
  type HistoryScale,
  type PosterAppearanceClasses,
  getSavedTheme,
  getSavedCardSize,
  getHistoryOverscale,
  getLargeButtons,
  getPosterAppearanceClasses,
  getOptimalTmdbImageWidth,
  getHardwareLimits,
  getReducedMotion,
  getGlowIntensity,
  getClockFormat,
  isFavoriteChannel,
  toggleFavoriteChannel,
  MAX_FAVORITE_CHANNELS,
} from "@/lib/settings";
import {
  getWatchHistory,
  markEpisodeCompleted,
  markEntireShowCompleted,
  removeFromWatchHistory,
  calculateSeriesProgress,
  getDislikedTitles,
  removeDislikedTitle,
  getRecentLiveChannels,
  removeRecentLiveChannel,
  getWatchActivityStats,
  clearWatchHistoryScope,
  exportWatchHistorySnapshot,
  type ShowWatchHistory,
  type DislikedTitle,
  type RecentLiveChannel,
  type WatchActivityStats,
  type ClearHistoryScope,
} from "@/lib/watch-history";
import { AppWallpaper } from "@/components/AppWallpaper";
import { fetchStreamStatusMap } from "@/lib/stream-status";
import { bgAudio } from "@/lib/background-audio";
import {
  getCachedEpisodeAlerts,
  scanTrackedShowsForNewEpisodes,
  isAlertUnseenByUser,
  EPISODE_RADAR_UPDATED_EVENT,
  type EpisodeRadarAlert,
} from "@/lib/episode-radar";
import {
  type ActivityTab,
  type ActivitySort,
  IMG_WH_TIMEMACHINE_BG,
  IMG_WH_RADAR_PANEL,
  IMG_WH_CARD_FRAME,
  IMG_WH_EMPTY_STATE,
  IMG_BUTTON_WRAPPER,
  IMG_BTN_HOME,
  IMG_BTN_FILTER_IDLE,
  getWatchHistoryThemeTokens,
  formatWatchedAgo,
} from "@/components/watch-history/watch-history-theme";
import {
  HistoryFilterInput,
  MovieCard,
  TvShowCard,
} from "@/components/watch-history/WatchHistoryCards";
import {
  VerifyCompletionModal,
  BulkClearConfirmModal,
} from "@/components/watch-history/WatchHistoryModals";

export const Route = createFileRoute("/watch-history")({
  component: WatchHistoryComponent,
});

function WatchHistoryComponent() {
  const navigate = useNavigate();
  const [historyMap, setHistoryMap] = useState<
    Record<string, ShowWatchHistory>
  >({});
  const [episodeAlerts, setEpisodeAlerts] = useState<
    Record<string, EpisodeRadarAlert>
  >(() => getCachedEpisodeAlerts());
  const [recentLiveChannels, setRecentLiveChannels] = useState<
    RecentLiveChannel[]
  >([]);
  const [dislikedTitles, setDislikedTitles] = useState<DislikedTitle[]>([]);
  const [stats, setStats] = useState<WatchActivityStats>(() =>
    getWatchActivityStats()
  );

  // Interactive Filters & Management UI State
  const [activeTab, setActiveTab] = useState<ActivityTab>("all");
  const [sortBy, setSortBy] = useState<ActivitySort>("recent");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const [verifyingTarget, setVerifyingTarget] = useState<{
    showId: string;
    episodeId: string;
    title: string;
  } | null>(null);

  const [confirmClearScope, setConfirmClearScope] = useState<{
    scope: ClearHistoryScope;
    label: string;
  } | null>(null);

  // Live Settings from settings.ts
  const [appTheme, setAppTheme] = useState<AppTheme>(() => getSavedTheme());
  const [cardSize, setCardSize] = useState<CardSize>(() => getSavedCardSize());
  const [historyOverscale, setHistoryOverscale] = useState<HistoryScale>(() =>
    getHistoryOverscale()
  );
  const [largeButtons, setLargeButtons] = useState<boolean>(() =>
    getLargeButtons()
  );
  const [posterAppearance, setPosterAppearance] =
    useState<PosterAppearanceClasses>(() =>
      getPosterAppearanceClasses(getSavedTheme())
    );
  const [posterWidth, setPosterWidth] = useState<"w342" | "w500">(() =>
    getOptimalTmdbImageWidth()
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
  const [clockFormat, setClockFormat] = useState(() => getClockFormat());

  const [canScrollDown, setCanScrollDown] = useState(false);
  const [showScrollReminder, setShowScrollReminder] = useState(false);

  const tickingRef = useRef(false);

  const bannerTimerRef = useRef<number | null>(null);
  const showTempBanner = useCallback((msg: string) => {
    setStatusBanner(msg);
    if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => {
      setStatusBanner(null);
      bannerTimerRef.current = null;
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    };
  }, []);

  const refreshData = useCallback(() => {
    const nextTheme = getSavedTheme();
    setHistoryMap({ ...getWatchHistory() });
    setRecentLiveChannels([...getRecentLiveChannels()]);
    setDislikedTitles([...getDislikedTitles()]);
    setStats(getWatchActivityStats());
    setAppTheme(nextTheme);
    setCardSize(getSavedCardSize());
    setHistoryOverscale(getHistoryOverscale());
    setLargeButtons(getLargeButtons());
    setPosterAppearance(getPosterAppearanceClasses(nextTheme));
    setPosterWidth(getOptimalTmdbImageWidth());
    setReducedMotion(getReducedMotion());
    setGlowOff(getGlowIntensity() === "off");
    setIsLowRam(getHardwareLimits().effectiveMode === "low");
    setClockFormat(getClockFormat());
  }, []);

  useEffect(() => {
    void fetchStreamStatusMap(false);
    refreshData();
    window.addEventListener("rabtv_watch_history_updated", refreshData);
    window.addEventListener("rabtv_disliked_updated", refreshData);
    const syncRadar = () => setEpisodeAlerts(getCachedEpisodeAlerts());

    window.addEventListener("rabtv_settings_updated", refreshData);
    window.addEventListener("rabtv_ram_mode_updated", refreshData);
    window.addEventListener(EPISODE_RADAR_UPDATED_EVENT, syncRadar);
    return () => {
      window.removeEventListener("rabtv_watch_history_updated", refreshData);
      window.removeEventListener("rabtv_disliked_updated", refreshData);
      window.removeEventListener("rabtv_settings_updated", refreshData);
      window.removeEventListener("rabtv_ram_mode_updated", refreshData);
      window.removeEventListener(EPISODE_RADAR_UPDATED_EVENT, syncRadar);
    };
  }, [refreshData]);

  // Background New Episode Radar scan (12h cached, capped concurrency & RAM safe)
  const trackedTvIdsKey = useMemo(() => {
    return Object.values(historyMap)
      .filter((s) => s.mediaType === "tv")
      .sort((a, b) => (b.lastWatchedAt || 0) - (a.lastWatchedAt || 0))
      .map((s) => s.showId)
      .slice(0, 12)
      .join(",");
  }, [historyMap]);

  useEffect(() => {
    if (!trackedTvIdsKey) return;
    const ids = trackedTvIdsKey.split(",").filter(Boolean);
    const controller = new AbortController();
    let active = true;

    void scanTrackedShowsForNewEpisodes(ids, controller.signal).then(
      (alerts) => {
        if (active) setEpisodeAlerts(alerts);
      }
    );

    return () => {
      active = false;
      controller.abort();
    };
  }, [trackedTvIdsKey]);

  // Escape closes confirmation modals cleanly on TV remotes / keyboards
  useEffect(() => {
    if (!verifyingTarget && !confirmClearScope) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setVerifyingTarget(null);
        setConfirmClearScope(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [verifyingTarget, confirmClearScope]);

  useEffect(() => {
    const checkVerticalScroll = () => {
      if (!tickingRef.current) {
        window.requestAnimationFrame(() => {
          const scrollTop =
            window.scrollY || document.documentElement.scrollTop;
          const scrollHeight = document.documentElement.scrollHeight;
          const clientHeight = window.innerHeight;
          setCanScrollDown(scrollTop + clientHeight < scrollHeight - 80);
          tickingRef.current = false;
        });
        tickingRef.current = true;
      }
    };

    checkVerticalScroll();
    window.addEventListener("scroll", checkVerticalScroll, { passive: true });
    window.addEventListener("resize", checkVerticalScroll);
    return () => {
      window.removeEventListener("scroll", checkVerticalScroll);
      window.removeEventListener("resize", checkVerticalScroll);
    };
  }, [historyMap, recentLiveChannels, dislikedTitles, activeTab]);

  useEffect(() => {
    let inactivityTimer: ReturnType<typeof setTimeout>;
    const resetInactivityTimer = () => {
      clearTimeout(inactivityTimer);
      setShowScrollReminder(false);
      if (canScrollDown && !reducedMotion) {
        inactivityTimer = setTimeout(() => {
          setShowScrollReminder(true);
        }, 30000);
      }
    };

    resetInactivityTimer();
    window.addEventListener("scroll", resetInactivityTimer, { passive: true });
    window.addEventListener("click", resetInactivityTimer);
    window.addEventListener("keydown", resetInactivityTimer);
    window.addEventListener("touchstart", resetInactivityTimer, {
      passive: true,
    });
    return () => {
      clearTimeout(inactivityTimer);
      window.removeEventListener("scroll", resetInactivityTimer);
      window.removeEventListener("click", resetInactivityTimer);
      window.removeEventListener("keydown", resetInactivityTimer);
      window.removeEventListener("touchstart", resetInactivityTimer);
    };
  }, [canScrollDown, reducedMotion]);

  const handleEyeballClick = useCallback(
    (
      showId: string,
      episodeId: string,
      episodeTitle: string,
      isCompleted: boolean
    ) => {
      if (!isCompleted) {
        setVerifyingTarget({ showId, episodeId, title: episodeTitle });
      } else {
        markEpisodeCompleted(showId, episodeId, false);
        refreshData();
      }
    },
    [refreshData]
  );

  const handleConfirmModal = (completed: boolean) => {
    if (verifyingTarget) {
      markEpisodeCompleted(
        verifyingTarget.showId,
        verifyingTarget.episodeId,
        completed
      );
      setVerifyingTarget(null);
      refreshData();
    }
  };

  const handleExecuteClearScope = () => {
    if (!confirmClearScope) return;
    clearWatchHistoryScope(confirmClearScope.scope);
    showTempBanner(`✓ ${confirmClearScope.label} completed.`);
    setConfirmClearScope(null);
    refreshData();
  };

  const handleExportActivity = () => {
    const snapshot = exportWatchHistorySnapshot();
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rabtv_watch_history_${new Date()
      .toISOString()
      .slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showTempBanner("💾 Watch history backup exported!");
  };

  const handlePinLiveChannel = (channel: RecentLiveChannel) => {
    const res = toggleFavoriteChannel(channel.channelId);
    if (res.limitReached) {
      showTempBanner(
        `Max ${MAX_FAVORITE_CHANNELS} pinned channels reached — unpin one first.`
      );
    } else {
      showTempBanner(
        res.added
          ? `⭐ Pinned "${channel.title}" to Live TV Favorites!`
          : `Removed "${channel.title}" from Favorites.`
      );
    }
    refreshData();
  };

  const themeTokens = useMemo(
    () => getWatchHistoryThemeTokens(appTheme),
    [appTheme]
  );

  const gridColsClass = useMemo(() => {
    let reductionOffset = 0;
    if (historyOverscale === "20%") reductionOffset = 1;
    if (historyOverscale === "50%") reductionOffset = 2;
    if (historyOverscale === "80%") reductionOffset = 3;

    switch (cardSize) {
      case "small":
        return reductionOffset >= 3
          ? "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5"
          : reductionOffset >= 2
            ? "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6"
            : "grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7";
      case "medium":
        return reductionOffset >= 2
          ? "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
          : "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6";
      case "large":
      default:
        return reductionOffset >= 2
          ? "grid-cols-1 sm:grid-cols-2 md:grid-cols-3"
          : "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5";
    }
  }, [cardSize, historyOverscale]);

  // Filter + sort entries according to active search & sort controls
  const {
    allEntries,
    inProgressMovies,
    completedMovies,
    inProgressShows,
    completedShows,
    filteredLive,
    filteredDisliked,
  } = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const sortEntries = (list: ShowWatchHistory[]) =>
      [...list].sort((a, b) => {
        if (sortBy === "az") return a.title.localeCompare(b.title);
        if (sortBy === "progress") {
          return calculateSeriesProgress(b) - calculateSeriesProgress(a);
        }
        return (b.lastWatchedAt || 0) - (a.lastWatchedAt || 0);
      });

    const entries = sortEntries(
      Object.values(historyMap).filter((item) =>
        q ? item.title.toLowerCase().includes(q) : true
      )
    );

    const shows = entries.filter((item) => item.mediaType === "tv");
    const movs = entries.filter((item) => item.mediaType === "movie");

    const live = recentLiveChannels.filter((c) =>
      q ? c.title.toLowerCase().includes(q) : true
    );
    const disliked = dislikedTitles.filter((d) =>
      q ? (d.title || "").toLowerCase().includes(q) : true
    );

    return {
      allEntries: entries,
      inProgressMovies: movs.filter((m) => calculateSeriesProgress(m) < 100),
      completedMovies: movs.filter((m) => calculateSeriesProgress(m) >= 100),
      inProgressShows: shows.filter((s) => calculateSeriesProgress(s) < 100),
      completedShows: shows.filter((s) => calculateSeriesProgress(s) >= 100),
      filteredLive: live,
      filteredDisliked: disliked,
    };
  }, [historyMap, recentLiveChannels, dislikedTitles, searchQuery, sortBy]);

  const showLiveSection =
    (activeTab === "all" || activeTab === "live") && filteredLive.length > 0;
  const showInProgressMovies =
    (activeTab === "all" ||
      activeTab === "in_progress" ||
      activeTab === "movies") &&
    inProgressMovies.length > 0;
  const showInProgressShows =
    (activeTab === "all" ||
      activeTab === "in_progress" ||
      activeTab === "tv") &&
    inProgressShows.length > 0;
  const showCompletedSection =
    (activeTab === "all" ||
      activeTab === "completed" ||
      activeTab === "movies" ||
      activeTab === "tv") &&
    ((activeTab !== "tv" && completedMovies.length > 0) ||
      (activeTab !== "movies" && completedShows.length > 0));
  const showDislikedSection =
    (activeTab === "all" || activeTab === "disliked") &&
    filteredDisliked.length > 0;

  const unseenEpisodeAlerts = useMemo(() => {
    const list: { show: ShowWatchHistory; alert: EpisodeRadarAlert }[] = [];
    for (const show of Object.values(historyMap)) {
      if (show.mediaType !== "tv") continue;
      const alert = episodeAlerts[show.showId];
      if (alert && isAlertUnseenByUser(alert, show.episodes)) {
        list.push({ show, alert });
      }
    }
    return list.sort((a, b) => a.alert.daysAgo - b.alert.daysAgo);
  }, [historyMap, episodeAlerts]);

  const hasVisibleContent =
    showLiveSection ||
    showInProgressMovies ||
    showInProgressShows ||
    showCompletedSection ||
    showDislikedSection;

  const iconBtnClass = largeButtons ? "h-8 w-8 text-xs" : "h-6 w-6 text-[11px]";

  return (
    <div
      data-tour="history-page"
      className={`min-h-screen w-full max-w-full ${themeTokens.pageBg} ${themeTokens.baseText} p-2.5 sm:p-6 md:p-10 space-y-5 sm:space-y-6 transition-colors duration-300 pb-36 sm:pb-24 overflow-x-clip relative rounded-3xl`}
    >
      <AppWallpaper />
      {!isLowRam && !reducedMotion && !glowOff && (
        <div
          className={`absolute inset-x-0 -top-12 h-96 bg-gradient-to-b ${themeTokens.ambient} blur-3xl z-0 pointer-events-none rounded-t-3xl`}
        />
      )}

      <div className="relative z-10 max-w-7xl mx-auto space-y-5 sm:space-y-6 min-w-0">
        {/* Top Utility Row: Landscape Full-Width Wrapper — Back to Home Left, My List Right */}
        <div className="rabtv-wh-top-bar">
          <div className="rabtv-wh-dual-wrap">
            <div
              className="rabtv-wh-art-bg"
              aria-hidden="true"
              style={{
                backgroundImage: `url(${IMG_BUTTON_WRAPPER})`,
              }}
            />
            <Link
              to="/"
              data-tour="back-to-home"
              aria-label="Back to Home"
              title="Back to Home"
              className={`rabtv-wh-img-btn relative z-10 rounded-full px-4 py-2 text-xs font-extrabold text-white focus:outline-none focus:ring-2 ${themeTokens.focusRing}`}
            >
              <span
                className="rabtv-wh-img-btn-art"
                aria-hidden="true"
                style={{ backgroundImage: `url(${IMG_BTN_HOME})`, filter: "var(--rabtv-wh-plate-filter)" }}
              />
              <span className="rabtv-wh-img-btn-scrim" aria-hidden="true" />
              <span className="rabtv-wh-img-btn-label">← Back to Home</span>
            </Link>

            <Link
              to={"/my-page" as any}
              className={`rabtv-wh-img-btn relative z-10 rounded-full px-4 py-2 text-xs font-extrabold text-white focus:outline-none focus:ring-2 ${themeTokens.focusRing}`}
            >
              <span
                className="rabtv-wh-img-btn-art"
                aria-hidden="true"
                style={{ backgroundImage: `url(${IMG_BTN_FILTER_IDLE})`, filter: "var(--rabtv-wh-plate-filter)" }}
              />
              <span className="rabtv-wh-img-btn-scrim" aria-hidden="true" />
              <span className="rabtv-wh-img-btn-label">⭐ My Page</span>
            </Link>
          </div>

          <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2 w-full">
            <Link
              to="/live-tv"
              className={`inline-flex items-center gap-1.5 rounded-full border backdrop-blur-sm px-3 py-1.5 text-[11px] sm:text-xs font-bold transition shrink-0 focus:outline-none focus:ring-2 ${themeTokens.btnSecondary} ${themeTokens.focusRing}`}
            >
              <span>📡 Live TV</span>
            </Link>

            <button
              type="button"
              data-tour="history-export"
              onClick={handleExportActivity}
              className={`inline-flex items-center gap-1.5 rounded-full border backdrop-blur-sm px-3 py-1.5 text-[11px] sm:text-xs font-extrabold transition cursor-pointer shrink-0 focus:outline-none focus:ring-2 ${themeTokens.btnSecondary} ${themeTokens.focusRing}`}
            >
              <span>💾 Export JSON</span>
            </button>
          </div>
        </div>

        {/* Status Feedback Toast */}
        {statusBanner && (
          <div
            className={`rounded-2xl border px-4 py-2 text-center text-xs font-extrabold shadow-lg ${themeTokens.statusBanner}`}
          >
            {statusBanner}
          </div>
        )}

        {/* Executive Watch Activity Dashboard (Time Machine Character Panel) */}
        <div
          className={`rabtv-wh-plate rounded-3xl border p-3.5 sm:p-6 ${themeTokens.surfacePanel}`}
        >
          <div
            className="rabtv-wh-plate-bg"
            aria-hidden="true"
            style={{ backgroundImage: `url(${IMG_WH_TIMEMACHINE_BG})` }}
          />
          <div className="rabtv-wh-plate-scrim" aria-hidden="true" />
          <div className="relative z-10 space-y-4 sm:space-y-5">
          {/* Header + Search & Sort Controls */}
          <div
            className={`flex flex-col md:flex-row md:items-center justify-between gap-4 border-b pb-4 ${themeTokens.dividerBorder}`}
          >
            <div className="min-w-0 flex-1 text-left">
              <h1 className="text-lg sm:text-2xl font-black tracking-tight text-white leading-tight">
                Watch History & Activity
              </h1>
              <p
                className={`text-[11px] sm:text-xs font-medium leading-relaxed mt-1 ${themeTokens.subMutedText}`}
              >
                Resume shows, track episodes & manage hidden titles
                {stats.topGenreName && (
                  <>
                    {" "}
                    • Vibe:{" "}
                    <strong className={themeTokens.accentText}>
                      {stats.topGenreName}
                    </strong>
                  </>
                )}
              </p>
            </div>

            {/* Portrait-Safe Search + Sort Row */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full md:w-auto">
              <HistoryFilterInput
                tokens={themeTokens}
                onQueryChange={setSearchQuery}
              />

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as ActivitySort)}
                aria-label="Sort watch history"
                className={`h-10 rounded-xl border px-3 text-xs font-bold focus:outline-none cursor-pointer shrink-0 ${themeTokens.inputClass}`}
              >
                <option value="recent" className={themeTokens.optionBg}>
                  Most Recent
                </option>
                <option value="progress" className={themeTokens.optionBg}>
                  📊 Progress %
                </option>
                <option value="az" className={themeTokens.optionBg}>
                  🔤 Title A–Z
                </option>
              </select>
            </div>
          </div>

          {/* Compact 4-Card KPI Activity Telemetry Strip (Zero Truncation on Portrait Phones) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div
              className={`rounded-2xl border p-3 sm:p-3.5 flex flex-col justify-between gap-1 min-w-0 ${themeTokens.subPanel}`}
            >
              <span
                className={`text-[9.5px] sm:text-[10px] font-extrabold uppercase tracking-wide whitespace-nowrap ${themeTokens.subMutedText}`}
              >
                In Progress
              </span>
              <p className={`text-lg sm:text-xl font-black leading-tight ${themeTokens.accentText}`}>
                {stats.inProgressMovies + stats.inProgressShows}
              </p>
              <span className={`text-[9.5px] sm:text-[10px] leading-snug ${themeTokens.subMutedText}`}>
                {stats.inProgressMovies} {stats.inProgressMovies === 1 ? "movie" : "movies"} •{" "}
                {stats.inProgressShows} {stats.inProgressShows === 1 ? "show" : "shows"}
              </span>
            </div>

            <div
              className={`rounded-2xl border p-3 sm:p-3.5 flex flex-col justify-between gap-1 min-w-0 ${themeTokens.subPanel}`}
            >
              <div className="flex items-center justify-between gap-1 min-w-0">
                <span
                  className={`text-[9.5px] sm:text-[10px] font-extrabold uppercase tracking-wide whitespace-nowrap ${themeTokens.subMutedText}`}
                >
                  Completed
                </span>
                <span className="text-[9.5px] sm:text-[10px] font-black text-emerald-400 shrink-0">
                  {stats.completionRatePct}%
                </span>
              </div>
              <p className="text-lg sm:text-xl font-black leading-tight text-emerald-300">
                {stats.totalCompleted}
              </p>
              <div
                className={`h-1.5 w-full rounded-full overflow-hidden border ${themeTokens.progressTrack}`}
              >
                <div
                  className={`h-full transition-all duration-300 ${themeTokens.progressFill}`}
                  style={{ width: `${Math.max(4, stats.completionRatePct)}%` }}
                />
              </div>
            </div>

            <div
              className={`rounded-2xl border p-3 sm:p-3.5 flex flex-col justify-between gap-1 min-w-0 ${themeTokens.subPanel}`}
            >
              <span
                className={`text-[9.5px] sm:text-[10px] font-extrabold uppercase tracking-wide whitespace-nowrap ${themeTokens.subMutedText}`}
              >
                Live TV
              </span>
              <p className={`text-lg sm:text-xl font-black leading-tight ${themeTokens.accentText}`}>
                {stats.recentLiveCount}
              </p>
              <span className={`text-[9.5px] sm:text-[10px] leading-snug ${themeTokens.subMutedText}`}>
                Recent channels
              </span>
            </div>

            <div
              className={`rounded-2xl border p-3 sm:p-3.5 flex flex-col justify-between gap-1 min-w-0 ${themeTokens.subPanel}`}
            >
              <span
                className={`text-[9.5px] sm:text-[10px] font-extrabold uppercase tracking-wide whitespace-nowrap ${themeTokens.subMutedText}`}
              >
                Hidden
              </span>
              <p className="text-lg sm:text-xl font-black leading-tight text-white">
                {stats.dislikedCount}
              </p>
              <span className={`text-[9.5px] sm:text-[10px] leading-snug ${themeTokens.subMutedText}`}>
                Skipped titles
              </span>
            </div>
          </div>

          {/* Interactive Activity Filter Tabs */}
          <div
            data-tour="history-filters"
            className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5"
          >
            {(
              [
                {
                  id: "all",
                  label: `✨ All (${
                    allEntries.length +
                    filteredLive.length +
                    filteredDisliked.length
                  })`,
                },
                {
                  id: "in_progress",
                  label: `⏳ In Progress (${
                    inProgressMovies.length + inProgressShows.length
                  })`,
                },
                {
                  id: "movies",
                  label: `🎬 Movies (${
                    inProgressMovies.length + completedMovies.length
                  })`,
                },
                {
                  id: "tv",
                  label: `📺 TV Shows (${
                    inProgressShows.length + completedShows.length
                  })`,
                },
                { id: "live", label: `📡 Live TV (${filteredLive.length})` },
                {
                  id: "completed",
                  label: `✓ Completed (${
                    completedMovies.length + completedShows.length
                  })`,
                },
                {
                  id: "disliked",
                  label: `👎 Disliked (${filteredDisliked.length})`,
                },
              ] as { id: ActivityTab; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`shrink-0 rounded-xl border ${
                  largeButtons ? "px-4 py-2.5 text-xs" : "px-3 py-1.5 text-[11px]"
                } font-extrabold whitespace-nowrap transition cursor-pointer focus:outline-none focus:ring-2 ${
                  themeTokens.focusRing
                } ${
                  activeTab === tab.id
                    ? `${themeTokens.btnActive} border-transparent`
                    : themeTokens.btnTabIdle
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Quick Guide + Safe Bulk Cleanup Toolbar */}
          <div
            className={`pt-3 border-t flex flex-wrap items-center justify-between gap-2.5 text-[11px] ${themeTokens.dividerBorder} ${themeTokens.mutedText}`}
          >
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`inline-flex items-center gap-1 border rounded-lg px-2 py-0.5 ${themeTokens.subtleBadge}`}
              >
                <strong>👁️</strong> Mark Watched
              </span>
              <span
                className={`inline-flex items-center gap-1 border rounded-lg px-2 py-0.5 ${themeTokens.subtleBadge}`}
              >
                <strong className={themeTokens.accentText}>👎</strong> Hide Globally
              </span>
              <span
                className={`inline-flex items-center gap-1 border rounded-lg px-2 py-0.5 ${themeTokens.subtleBadge}`}
              >
                <strong className="text-red-400">✕</strong> Remove
              </span>
            </div>

            <div
              data-tour="history-bulk-delete"
              className="flex flex-wrap items-center gap-1.5"
            >
              {stats.totalCompleted > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setConfirmClearScope({
                      scope: "completed",
                      label: "Clear all completed titles",
                    })
                  }
                  className={`rounded-lg border px-2.5 py-1 text-[10px] font-bold transition cursor-pointer ${themeTokens.btnSecondary}`}
                >
                  🧹 Clear Completed
                </button>
              )}
              {stats.dislikedCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setConfirmClearScope({
                      scope: "disliked",
                      label: "Restore all disliked titles back to catalogs",
                    })
                  }
                  className={`rounded-lg border px-2.5 py-1 text-[10px] font-bold transition cursor-pointer ${themeTokens.btnSecondary}`}
                >
                  ↺ Restore Disliked
                </button>
              )}
              {stats.totalTrackedMedia + stats.recentLiveCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setConfirmClearScope({
                      scope: "all",
                      label: "Wipe all watch history & activity",
                    })
                  }
                  className="rounded-lg bg-red-950/75 hover:bg-red-700 border border-red-500/45 px-2.5 py-1 text-[10px] font-extrabold text-red-200 hover:text-white transition cursor-pointer"
                >
                  🗑️ Clear All
                </button>
              )}
            </div>
          </div>
          </div>
        </div>

        {/* NEW EPISODE RADAR BANNER (rabbit-tv-history-radar-panel.jpg) */}
        {unseenEpisodeAlerts.length > 0 && (
          <section
            data-tour="episode-radar-banner"
            className={`rabtv-wh-plate rabtv-wh-plate--radar rounded-3xl border ${themeTokens.surfacePanel}`}
          >
            <div
              className="rabtv-wh-plate-bg"
              aria-hidden="true"
              style={{ backgroundImage: `url(${IMG_WH_RADAR_PANEL})` }}
            />
            <div className="rabtv-wh-plate-scrim" aria-hidden="true" />
            <div className="relative z-10 space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-1.5 h-5 rounded-full shrink-0 ${themeTokens.accentBar}`}
                  />
                  <h2 className="text-sm sm:text-base font-black text-white truncate">
                    New Episode Radar
                  </h2>
                </div>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[10px] sm:text-[11px] font-extrabold shrink-0 ${themeTokens.badgeBg}`}
                >
                  {unseenEpisodeAlerts.length} New
                </span>
              </div>
              <p className={`text-[10px] sm:text-xs leading-relaxed ${themeTokens.subMutedText}`}>
                Fresh episodes aired recently for shows you watch — tap to play.
              </p>
            </div>

            <div className="flex gap-2.5 overflow-x-auto pb-1 scrollbar-none">
              {unseenEpisodeAlerts.map(({ show, alert }) => (
                <button
                  key={show.showId}
                  type="button"
                  onClick={() => {
                    bgAudio.pause();
                    navigate({
                      to: "/player",
                      search: {
                        id: show.showId,
                        type: "tv",
                        season: alert.seasonNumber,
                        episode: alert.episodeNumber,
                      },
                    });
                  }}
                  className={`group shrink-0 flex items-center gap-2.5 rounded-2xl border px-3 py-2 text-left transition hover:-translate-y-0.5 cursor-pointer focus:outline-none focus:ring-2 ${themeTokens.btnSecondary} ${themeTokens.focusRing}`}
                >
                  <div className="min-w-0 max-w-[190px]">
                    <span className="block text-xs font-black text-white truncate">
                      {show.title}
                    </span>
                    <span className={`block text-[10px] font-bold truncate ${themeTokens.accentText}`}>
                      {alert.badgeLabel}
                    </span>
                  </div>
                  <span
                    className={`shrink-0 rounded-xl px-2.5 py-1 text-[10px] font-black uppercase ${themeTokens.btnActive}`}
                  >
                    ▶ Play
                  </span>
                </button>
              ))}
            </div>
            </div>
          </section>
        )}

        {/* MAIN ACTIVITY CONTENT */}
        {!hasVisibleContent ? (
          <div
            className={`rabtv-wh-plate rabtv-wh-plate--empty rounded-3xl border text-center shadow-2xl ${themeTokens.surfacePanel}`}
          >
            <div
              className="rabtv-wh-plate-bg"
              aria-hidden="true"
              style={{ backgroundImage: `url(${IMG_WH_EMPTY_STATE})` }}
            />
            <div className="rabtv-wh-plate-scrim" aria-hidden="true" />
            <div className="relative z-10 space-y-2.5 pb-8">
            <div className="text-3xl mb-1">🎬</div>
            <p className="text-base font-bold text-white">
              {searchQuery.trim()
                ? `No activity matches "${searchQuery.trim()}".`
                : "Nothing recorded in this section yet."}
            </p>
            <p
              className={`text-xs max-w-md mx-auto ${themeTokens.subMutedText}`}
            >
              Start watching movies, shows, or live broadcasts and your progress
              will appear here automatically.
            </p>
            </div>
          </div>
        ) : (
          <div data-tour="history-list" className="space-y-8 sm:space-y-10">
            {/* 1. RECENTLY WATCHED LIVE TV */}
            {showLiveSection && (
              <section className="space-y-4">
                <div className="rabtv-wh-section-ribbon">
                  <div
                    className="rabtv-wh-art-bg"
                    aria-hidden="true"
                    style={{
                      backgroundImage: `url(${IMG_BUTTON_WRAPPER})`,
                    }}
                  />
                  <h2 className="rabtv-wh-section-title font-black tracking-tight text-white uppercase truncate drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                    📡 Recent Live TV
                  </h2>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4 pt-1 items-start">
                  {filteredLive.map((channel) => {
                    const pinned = isFavoriteChannel(channel.channelId);
                    return (
                      <div
                        key={channel.channelId}
                        data-tour="history-item"
                        className={`rabtv-wh-plate rabtv-wh-plate--card group relative ${posterAppearance.radiusClass} border ${
                          pinned
                            ? themeTokens.liveCardPinned
                            : themeTokens.liveCard
                        } shadow-xl hover:-translate-y-1 transition-all duration-300 text-center flex flex-col items-center justify-between overflow-hidden`}
                      >
                        <div
                          className="rabtv-wh-plate-bg"
                          aria-hidden="true"
                          style={{ backgroundImage: `url(${IMG_WH_CARD_FRAME})` }}
                        />
                        <div className="rabtv-wh-plate-scrim" aria-hidden="true" />
                        <div className="relative z-10 w-full flex items-center justify-between gap-1 mb-2">
                          <button
                            type="button"
                            onClick={() => handlePinLiveChannel(channel)}
                            className={`flex items-center justify-center rounded-lg border transition font-bold shadow-md cursor-pointer ${iconBtnClass} ${
                              pinned
                                ? themeTokens.iconBtnPinned
                                : themeTokens.iconBtn
                            }`}
                            title={
                              pinned
                                ? "Unpin from Favorites"
                                : "Pin to Live TV Favorites"
                            }
                          >
                            {pinned ? "★" : "☆"}
                          </button>

                          <button
                            type="button"
                            data-tour="history-delete"
                            onClick={() => {
                              removeRecentLiveChannel(channel.channelId);
                              refreshData();
                            }}
                            className={`flex items-center justify-center rounded-lg bg-black/80 text-red-300 border border-red-500/35 transition hover:bg-red-600 hover:text-white font-bold shadow-md cursor-pointer ${iconBtnClass}`}
                            title="Remove from history"
                          >
                            ✕
                          </button>
                        </div>

                        <Link
                          to="/live-player"
                          search={{
                            url: channel.streamUrl,
                            title: channel.title,
                            logo: channel.logo || "",
                            channelId: channel.channelId,
                          }}
                          onClick={() => bgAudio.pause()}
                          className="w-full flex flex-col items-center"
                        >
                          <div
                            className={`w-full h-20 rounded-xl mb-2 overflow-hidden flex items-center justify-center border p-2.5 ${themeTokens.logoStage}`}
                          >
                            {channel.logo ? (
                              <img
                                src={channel.logo}
                                alt={channel.title}
                                className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
                                loading="lazy"
                                decoding="async"
                              />
                            ) : (
                              <span
                                className={`text-xs font-black tracking-widest ${themeTokens.accentText}`}
                              >
                                ● LIVE
                              </span>
                            )}
                          </div>
                          <span className="text-xs font-black line-clamp-1 text-white">
                            {channel.title}
                          </span>
                          <span
                            className={`text-[10px] mt-0.5 ${themeTokens.subMutedText}`}
                          >
                            {formatWatchedAgo(channel.watchedAt, clockFormat)}
                          </span>
                          <span
                            className={`mt-2 w-full ${
                              largeButtons ? "py-2 text-xs" : "py-1.5 text-[10px]"
                            } font-extrabold uppercase tracking-wider rounded-xl group-hover:brightness-110 transition ${
                              themeTokens.btnActive
                            }`}
                          >
                            ▶ Resume Live
                          </span>
                        </Link>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 2. MOVIES - IN PROGRESS */}
            {showInProgressMovies && (
              <section className="space-y-4">
                <div className="rabtv-wh-section-ribbon">
                  <div
                    className="rabtv-wh-art-bg"
                    aria-hidden="true"
                    style={{
                      backgroundImage: `url(${IMG_BUTTON_WRAPPER})`,
                    }}
                  />
                  <h2 className="rabtv-wh-section-title font-black tracking-tight text-white uppercase truncate drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                    🎬 Movies — In Progress
                  </h2>
                </div>

                <div
                  className={`grid ${gridColsClass} gap-3.5 sm:gap-5 pt-1 items-start`}
                >
                  {inProgressMovies.map((movie) => (
                    <MovieCard
                      key={movie.showId}
                      movie={movie}
                      themeTokens={themeTokens}
                      posterAppearance={posterAppearance}
                      posterWidth={posterWidth}
                      largeButtons={largeButtons}
                      clockFormat={clockFormat}
                      glowOff={glowOff}
                      onEyeballClick={handleEyeballClick}
                      onRemove={() => {
                        removeFromWatchHistory(movie.showId);
                        refreshData();
                      }}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* 3. TV SHOWS - IN PROGRESS */}
            {showInProgressShows && (
              <section className="space-y-4">
                <div className="rabtv-wh-section-ribbon">
                  <div
                    className="rabtv-wh-art-bg"
                    aria-hidden="true"
                    style={{
                      backgroundImage: `url(${IMG_BUTTON_WRAPPER})`,
                    }}
                  />
                  <h2 className="rabtv-wh-section-title font-black tracking-tight text-white uppercase truncate drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                    📺 TV Shows — In Progress
                  </h2>
                </div>

                <div
                  className={`grid ${gridColsClass} gap-3.5 sm:gap-5 pt-1 items-start`}
                >
                  {inProgressShows.map((show) => {
                    const rawAlert = episodeAlerts[show.showId];
                    const activeAlert =
                      rawAlert && isAlertUnseenByUser(rawAlert, show.episodes)
                        ? rawAlert
                        : null;
                    return (
                    <TvShowCard
                      key={show.showId}
                      show={show}
                      newEpisodeAlert={activeAlert}
                      themeTokens={themeTokens}
                      posterAppearance={posterAppearance}
                      posterWidth={posterWidth}
                      largeButtons={largeButtons}
                      clockFormat={clockFormat}
                      glowOff={glowOff}
                      onEyeballClick={handleEyeballClick}
                      onMarkAllDone={() => {
                        markEntireShowCompleted(show.showId, true);
                        showTempBanner(`✓ Marked "${show.title}" completed!`);
                        refreshData();
                      }}
                      onRemove={() => {
                        removeFromWatchHistory(show.showId);
                        refreshData();
                      }}
                    />
                    );
                  })}
                </div>
              </section>
            )}

            {/* 4. COMPLETED */}
            {showCompletedSection && (
              <section className="space-y-4">
                <div className="rabtv-wh-section-ribbon">
                  <div
                    className="rabtv-wh-art-bg"
                    aria-hidden="true"
                    style={{
                      backgroundImage: `url(${IMG_BUTTON_WRAPPER})`,
                    }}
                  />
                  <h2 className="rabtv-wh-section-title font-black tracking-tight text-emerald-300 uppercase truncate drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                    ✓ Completed
                  </h2>
                </div>

                <div
                  className={`grid ${gridColsClass} gap-3.5 sm:gap-5 pt-1 items-start`}
                >
                  {activeTab !== "tv" &&
                    completedMovies.map((movie) => (
                      <MovieCard
                        key={movie.showId}
                        movie={movie}
                        themeTokens={themeTokens}
                        posterAppearance={posterAppearance}
                        posterWidth={posterWidth}
                        largeButtons={largeButtons}
                        clockFormat={clockFormat}
                        glowOff={glowOff}
                        onEyeballClick={handleEyeballClick}
                        onRemove={() => {
                          removeFromWatchHistory(movie.showId);
                          refreshData();
                        }}
                      />
                    ))}
                  {activeTab !== "movies" &&
                    completedShows.map((show) => {
                      const rawAlert = episodeAlerts[show.showId];
                      const activeAlert =
                        rawAlert && isAlertUnseenByUser(rawAlert, show.episodes)
                          ? rawAlert
                          : null;
                      return (
                      <TvShowCard
                        key={show.showId}
                        show={show}
                        newEpisodeAlert={activeAlert}
                        themeTokens={themeTokens}
                        posterAppearance={posterAppearance}
                        posterWidth={posterWidth}
                        largeButtons={largeButtons}
                        clockFormat={clockFormat}
                        glowOff={glowOff}
                        onEyeballClick={handleEyeballClick}
                        onMarkAllDone={() => {
                          markEntireShowCompleted(show.showId, false);
                          refreshData();
                        }}
                        onRemove={() => {
                          removeFromWatchHistory(show.showId);
                          refreshData();
                        }}
                      />
                      );
                    })}
                </div>
              </section>
            )}

            {/* 5. DISLIKED / REMOVED */}
            {showDislikedSection && (
              <section className="space-y-4">
                <div className="rabtv-wh-section-ribbon">
                  <div
                    className="rabtv-wh-art-bg"
                    aria-hidden="true"
                    style={{
                      backgroundImage: `url(${IMG_BUTTON_WRAPPER})`,
                    }}
                  />
                  <h2 className="rabtv-wh-section-title font-black tracking-tight text-white uppercase truncate drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                    👎 Disliked / Hidden
                  </h2>
                </div>

                <div
                  className={`grid ${gridColsClass} gap-3.5 sm:gap-4 pt-1 items-start`}
                >
                  {filteredDisliked.map((item) => (
                    <div
                      key={item.id}
                      className={`rabtv-wh-plate rabtv-wh-plate--card group relative ${posterAppearance.radiusClass} border overflow-hidden shadow-lg flex flex-col justify-between transition ${
                        themeTokens.surfacePanel
                      }`}
                    >
                      <div
                        className="rabtv-wh-plate-bg"
                        aria-hidden="true"
                        style={{ backgroundImage: `url(${IMG_WH_CARD_FRAME})` }}
                      />
                      <div className="rabtv-wh-plate-scrim" aria-hidden="true" />
                      <div className="relative z-10 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[10px] font-extrabold border px-2 py-0.5 rounded-md uppercase ${themeTokens.badgeBg}`}
                          >
                            {item.mediaType || "Media"}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              removeDislikedTitle(item.id);
                              showTempBanner(
                                `↺ Restored "${item.title || "Title"}" to catalogs.`
                              );
                              refreshData();
                            }}
                            className={`inline-flex items-center gap-1 rounded-lg border font-bold text-[10px] px-2.5 py-1 transition cursor-pointer ${themeTokens.btnSecondary}`}
                            title="Restore to Catalog"
                          >
                            <span>↺ Restore</span>
                          </button>
                        </div>
                        <h3
                          className="text-xs font-bold text-white truncate pt-0.5"
                          title={item.title}
                        >
                          {item.title}
                        </h3>
                      </div>
                      <span
                        className={`text-[9px] pt-2 font-medium ${themeTokens.subMutedText}`}
                      >
                        Hidden from recommendations & feeds
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {canScrollDown && showScrollReminder && (
          <div
            className="fixed bottom-4 left-0 right-0 z-50 flex items-center justify-center pointer-events-none animate-flash-twice"
            onAnimationEnd={() => setShowScrollReminder(false)}
          >
            <div
              className={`flex flex-col items-center gap-0.5 backdrop-blur-md px-4 py-2 rounded-xl border shadow-2xl ${themeTokens.surfacePanel}`}
            >
              <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-white">
                More History Below
              </span>
              <span
                className={`text-xl font-black animate-slow-glow ${themeTokens.arrow}`}
              >
                ⌄
              </span>
            </div>
          </div>
        )}

        <VerifyCompletionModal
          target={verifyingTarget}
          themeTokens={themeTokens}
          onConfirm={handleConfirmModal}
        />

        <BulkClearConfirmModal
          confirmClearScope={confirmClearScope}
          themeTokens={themeTokens}
          onConfirm={handleExecuteClearScope}
          onCancel={() => setConfirmClearScope(null)}
        />
      </div>
    </div>
  );
}