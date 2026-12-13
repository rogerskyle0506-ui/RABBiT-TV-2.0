// patches/index.tsx
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MediaItem } from "@/lib/tmdb-scraper";
import { scrapeCategoryContent } from "@/lib/tmdb-scraper";
import {
  buildHomeFeaturedBundle,
  buildBalancedFeaturedMix,
  type FeaturedMediaItem,
  type HomeFeaturedResult,
} from "@/lib/home-featured-engine";
import {
  type CardSize,
  type AppTheme,
  getSavedCardSize,
  saveCardSize,
  getSavedTheme,
  getSavedUserAge,
  isAllowedForAge,
  getHardwareLimits,
  getReducedMotion,
  getLargeButtons,
  getClockFormat,
  getUiClickSounds,
  playSoftUiClick,
} from "@/lib/settings";
import { getRawWatchHistory, isTitleDisliked } from "@/lib/watch-history";
import { isTitleBroken } from "@/lib/broken-links";
import {
  getSavedRouteScrollPosition,
  isBackRestorePending,
  clearBackRestorePending,
} from "@/lib/remote-media-controller";
import { AppWallpaper } from "@/components/AppWallpaper";
import {
  SportsOnDemandPanel,
  SportsReplayPlayerModal,
} from "@/components/SportsOnDemandPanel";
import { fetchStreamStatusMap } from "@/lib/stream-status";
import {
  SPORTS_AFFINITY_UPDATED_EVENT,
  fetchPersonalizedSportsCarouselSlots,
  fetchPersonalizedSportAlerts,
  dismissSportAlert,
  type PersonalizedSportAlert,
  type PersonalizedSportsCarouselBundle,
  type SportsOnDemandGenreId,
  type SportsOnDemandItem,
} from "@/lib/sports-hub";
import {
  ADMIN_STORE_UPDATED_EVENT,
  getCachedBrandingConfig,
  type BrandingAndFlagsConfig,
} from "@/lib/admin-store";
import { isUserChatLauncherVisible } from "@/lib/chat-moderation";
import {
  getVerifiedPlayableChannels,
  LIVE_CATALOG_UPDATED_EVENT,
  type LiveChannel,
} from "@/lib/live-feed-service";
import {
  LIVE_EPG_UPDATED_EVENT,
  syncLiveEpgGuide,
} from "@/lib/live-epg-service";
import {
  navTabs,
  type NavTab,
  genreCategories,
  MOOD_PRESETS,
  type CatalogSortMode,
  type MoodPresetId,
  GENRE_NAME_TO_TMDB_MOVIE,
  GENRE_NAME_TO_TMDB_TV,
  PROVIDER_TO_TMDB_ID,
  IMG_IDX_PILL_ACTIVE,
  IMG_IDX_PILL_INACTIVE,
  IMG_IDX_TOP_TRAY,
  IMG_IDX_CATALOG_VAULT,
  IMG_IDX_DETAILS_PANEL_BG,
  MY_LIST_STORAGE_KEY,
  FAVORITES_STORAGE_KEY,
  TMDB_API_KEY,
  TMDB_BASE_URL,
  type HeroCarouselSlide,
  type PerTabViewState,
  getIndexThemeStyles,
  readStoredList,
  toggleItemInStorageList,
  normalizePerTabState,
  readSavedIndexViewState,
  writeSavedIndexViewState,
} from "@/components/home/home-constants";
import {
  PuzzleNavBar,
  ArmoredTabBar,
  ProviderLogoBar,
} from "@/components/home/HomeNavBars";
import {
  MediaCard,
  MemoizedMediaCard,
  getDetailsSearch,
} from "@/components/home/MediaCard";
import { HeroCarousel } from "@/components/home/HeroCarousel";
import {
  SportAlertBanner,
  HomeActionDeck,
  ContinueWatchingRail,
  LiveTvQuickStrip,
} from "@/components/home/HomeRails";
import {
  MovieNightModal,
  SurpriseMeModal,
  QuickPreviewModal,
} from "@/components/home/HomeModals";

export { MediaCard };

export const Route = createFileRoute("/")({
  component: Home,
  validateSearch: (
    search: Record<string, unknown>
  ): { tab?: string; sportGenre?: string } => {
    return {
      tab: (search.tab as string) || undefined,
      sportGenre: (search.sportGenre as string) || undefined,
    };
  },
});

function Home() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const initialSavedStore = useMemo(() => readSavedIndexViewState(), []);
  const perTabMemoryRef = useRef<Partial<Record<NavTab, PerTabViewState>>>(
    Object.fromEntries(
      Object.entries(initialSavedStore.tabs || {}).map(([k, v]) => [
        k,
        normalizePerTabState(v),
      ])
    )
  );
  const restoredScrollDoneRef = useRef<boolean>(false);

  const initialTab: NavTab = useMemo(() => {
    if (
      search.tab &&
      navTabs.includes(search.tab as NavTab) &&
      search.tab !== "Live TV & Sports" &&
      search.tab !== "Movie Club"
    ) {
      return search.tab as NavTab;
    }
    return initialSavedStore.activeTab || "Home";
  }, [search.tab, initialSavedStore.activeTab]);

  const initialTabState = useMemo(
    () => normalizePerTabState(perTabMemoryRef.current[initialTab]),
    [initialTab]
  );

  const [activeTab, setActiveTab] = useState<NavTab>(initialTab);
  const [remoteBranding, setRemoteBranding] = useState<BrandingAndFlagsConfig>(() =>
    getCachedBrandingConfig()
  );
  const [chatVisible, setChatVisible] = useState<boolean>(() =>
    isUserChatLauncherVisible()
  );
  const [isLowRam, setIsLowRam] = useState<boolean>(
    () => getHardwareLimits().effectiveMode === "low"
  );
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => getReducedMotion());
  const [largeButtons, setLargeButtons] = useState<boolean>(() => getLargeButtons());
  const [clockFormat, setClockFormatState] = useState<"12h" | "24h">(() => getClockFormat());

  const [selectedGenre, setSelectedGenre] = useState<string>(initialTabState.selectedGenre);
  const [moodPreset, setMoodPreset] = useState<MoodPresetId>(initialTabState.moodPreset);
  const [moodItems, setMoodItems] = useState<MediaItem[]>([]);
  const [loadingMood, setLoadingMood] = useState<boolean>(false);
  const [catalogSort, setCatalogSort] = useState<CatalogSortMode>(initialTabState.catalogSort);
  const [quickFilter, setQuickFilter] = useState<string>(initialTabState.quickFilter);
  const [providerFilter, setProviderFilter] = useState<string>(initialTabState.providerFilter);
  const [myListSubTab, setMyListSubTab] = useState<
    "all" | "in_progress" | "mylist" | "favorites"
  >(initialTabState.myListSubTab);
  const [page, setPage] = useState<number>(initialTabState.page);

  const [globalFeedOverride, setGlobalFeedOverride] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("rabtv_global_feed") || "All (Default)";
    }
    return "All (Default)";
  });

  const [homeFeatured, setHomeFeatured] = useState<HomeFeaturedResult | null>(null);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [totalPages, setTotalPages] = useState(1);
  const [jumpPageInput, setJumpPageInput] = useState<string>("");

  const [appTheme, setAppTheme] = useState<AppTheme>(() => getSavedTheme());
  const [cardSize, setCardSize] = useState<CardSize>(() => getSavedCardSize());
  const [userAge, setUserAge] = useState<number>(() => getSavedUserAge());
  const [savedMyList, setSavedMyList] = useState<MediaItem[]>([]);
  const [savedFavorites, setSavedFavorites] = useState<MediaItem[]>([]);
  const [historyItems, setHistoryItems] = useState<MediaItem[]>([]);
  const [suggestedItems, setSuggestedItems] = useState<MediaItem[]>([]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [livePreviewChannels, setLivePreviewChannels] = useState<LiveChannel[]>(() =>
    getVerifiedPlayableChannels({ respectKidsMode: true }).slice(0, 6)
  );
  const [epgTick, setEpgTick] = useState<number>(() => Date.now());

  const [sportsCarousel, setSportsCarousel] =
    useState<PersonalizedSportsCarouselBundle>({
      watchedSports: [],
      liveMatches: [],
      onDemandItems: [],
    });
  const [sportAlerts, setSportAlerts] = useState<PersonalizedSportAlert[]>([]);
  const [heroSportReplayItem, setHeroSportReplayItem] =
    useState<SportsOnDemandItem | null>(null);
  const [activeAlertIndex, setActiveAlertIndex] = useState(0);
  const [affinityTick, setAffinityTick] = useState(0);

  // Lightweight Modal Triggers (All modal logic lives inside HomeModals.tsx!)
  const [movieNightOpen, setMovieNightOpen] = useState(false);
  const [surpriseOpen, setSurpriseOpen] = useState(false);
  const [previewItem, setPreviewItem] = useState<MediaItem | null>(null);

  const visibleNavTabs = useMemo(() => {
    return navTabs.filter((tab) => {
      if (tab === "Movie Club" && remoteBranding.movieClubEnabled === false) return false;
      if (tab === "Live TV & Sports" && remoteBranding.liveTvEnabled === false) return false;
      return true;
    });
  }, [remoteBranding.movieClubEnabled, remoteBranding.liveTvEnabled]);

  const tapClick = useCallback(() => {
    if (getUiClickSounds()) playSoftUiClick();
  }, []);

  const flashToast = useCallback((msg: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastMsg(msg);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToastMsg(null);
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, []);

  const switchToTabPreservingState = useCallback(
    (nextTab: NavTab) => {
      if (nextTab === activeTab) return;
      perTabMemoryRef.current[activeTab] = {
        selectedGenre,
        moodPreset,
        providerFilter,
        catalogSort,
        quickFilter,
        myListSubTab,
        page,
      };
      const restored = normalizePerTabState(perTabMemoryRef.current[nextTab]);
      setActiveTab(nextTab);
      setSelectedGenre(restored.selectedGenre);
      setMoodPreset(restored.moodPreset);
      setProviderFilter(restored.providerFilter);
      setCatalogSort(restored.catalogSort);
      setQuickFilter(restored.quickFilter);
      setMyListSubTab(restored.myListSubTab);
      setPage(restored.page);
    },
    [
      activeTab,
      selectedGenre,
      moodPreset,
      providerFilter,
      catalogSort,
      quickFilter,
      myListSubTab,
      page,
    ]
  );

  const lastSyncedSearchTabRef = useRef<string | undefined>(search.tab);
  const switchTabRef = useRef(switchToTabPreservingState);
  switchTabRef.current = switchToTabPreservingState;

  useEffect(() => {
    if (!search.tab || search.tab === lastSyncedSearchTabRef.current) return;
    lastSyncedSearchTabRef.current = search.tab;
    if (
      navTabs.includes(search.tab as NavTab) &&
      search.tab !== "Live TV & Sports" &&
      search.tab !== "Movie Club"
    ) {
      switchTabRef.current(search.tab as NavTab);
    }
  }, [search.tab]);

  const handleTabSelect = useCallback(
    (tab: NavTab) => {
      tapClick();
      if (tab === "Live TV & Sports") {
        navigate({ to: "/live-tv" });
        return;
      }
      if (tab === "Movie Club") {
        navigate({ to: "/community" as any });
        return;
      }
      lastSyncedSearchTabRef.current = tab;
      switchTabRef.current(tab);
      if (search.tab) {
        navigate({ to: "/", search: {}, replace: true });
      }
    },
    [navigate, search.tab, tapClick]
  );

  const handleGenreSelect = useCallback(
    (genre: string) => {
      tapClick();
      setMoodPreset("none");
      setSelectedGenre((prev) => {
        if (prev !== genre) setPage(1);
        return genre;
      });
    },
    [tapClick]
  );

  const handleMoodSelect = useCallback(
    (picked: MoodPresetId) => {
      tapClick();
      setMoodPreset((prev) => {
        const nextMood = prev === picked && picked !== "none" ? "none" : picked;
        if (nextMood !== prev) setPage(1);
        return nextMood;
      });
    },
    [tapClick]
  );

  const handleProviderSelect = useCallback(
    (provider: string) => {
      tapClick();
      setProviderFilter((prev) => {
        if (prev !== provider) setPage(1);
        return provider;
      });
    },
    [tapClick]
  );

  const loadSavedListsAndTheme = useCallback(() => {
    try {
      const listData = readStoredList(MY_LIST_STORAGE_KEY);
      const favData = readStoredList(FAVORITES_STORAGE_KEY);

      const rawHistory = getRawWatchHistory();
      const mappedHistory: MediaItem[] = rawHistory.map((h) => {
        const type =
          h.mediaType ?? h.media_type ?? (String(h.id).startsWith("tv-") ? "tv" : "movie");
        const cleanId = String(h.mediaId ?? h.id).replace(/^(movie|tv)-/, "");
        const imagePath = h.posterPath ?? h.poster_path ?? h.image;
        const imageUrl = imagePath?.startsWith("http")
          ? imagePath
          : imagePath
            ? `https://image.tmdb.org/t/p/w500${imagePath}`
            : "/placeholder.png";

        return {
          id: String(h.id),
          title: h.title ?? "Unknown Title",
          image: imageUrl,
          href: `/details?id=${cleanId}&type=${type}`,
          genre: type.toUpperCase(),
          mediaType: type as "movie" | "tv",
          progressPercent: h.progressPercent ?? (h.confirmedCompleted ? 100 : 0),
          confirmedCompleted: h.confirmedCompleted ?? false,
          genreIds: (h as any).genreIds || [],
        } as MediaItem & {
          progressPercent?: number;
          confirmedCompleted?: boolean;
          mediaType?: "movie" | "tv";
          genreIds?: number[];
        };
      });

      setSavedMyList(listData);
      setSavedFavorites(favData);
      setHistoryItems(mappedHistory);
      setAppTheme(getSavedTheme());
      setCardSize(getSavedCardSize());
      setUserAge(getSavedUserAge());
      setIsLowRam(getHardwareLimits().effectiveMode === "low");
      setReducedMotion(getReducedMotion());
      setLargeButtons(getLargeButtons());
      setClockFormatState(getClockFormat());
      setRemoteBranding(getCachedBrandingConfig());
      setChatVisible(isUserChatLauncherVisible());
    } catch (err) {
      console.error("Error reading saved lists/theme/age", err);
    }
  }, []);

  useEffect(() => {
    void fetchStreamStatusMap(false);
    void syncLiveEpgGuide(false);
    loadSavedListsAndTheme();

    const handleGlobalFeedUpdate = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail) {
        setGlobalFeedOverride(customEvent.detail);
        setPage(1);
      }
    };

    const refreshLiveStrip = () => {
      setLivePreviewChannels(
        getVerifiedPlayableChannels({ respectKidsMode: true }).slice(0, 6)
      );
      setEpgTick(Date.now());
    };

    window.addEventListener("rabtv_catalog_updated", loadSavedListsAndTheme);
    window.addEventListener("rabtv_watch_history_updated", loadSavedListsAndTheme);
    window.addEventListener("rabtv_settings_updated", loadSavedListsAndTheme);
    window.addEventListener("rabtv_ram_mode_updated", loadSavedListsAndTheme);
    window.addEventListener(ADMIN_STORE_UPDATED_EVENT, loadSavedListsAndTheme);
    window.addEventListener("rabtv_global_feed_updated", handleGlobalFeedUpdate as EventListener);
    window.addEventListener("rabtv_broken_links_updated", loadSavedListsAndTheme);
    window.addEventListener(LIVE_CATALOG_UPDATED_EVENT, refreshLiveStrip);
    window.addEventListener(LIVE_EPG_UPDATED_EVENT, refreshLiveStrip);

    return () => {
      window.removeEventListener("rabtv_catalog_updated", loadSavedListsAndTheme);
      window.removeEventListener("rabtv_watch_history_updated", loadSavedListsAndTheme);
      window.removeEventListener("rabtv_settings_updated", loadSavedListsAndTheme);
      window.removeEventListener("rabtv_ram_mode_updated", loadSavedListsAndTheme);
      window.removeEventListener(ADMIN_STORE_UPDATED_EVENT, loadSavedListsAndTheme);
      window.removeEventListener("rabtv_global_feed_updated", handleGlobalFeedUpdate as EventListener);
      window.removeEventListener("rabtv_broken_links_updated", loadSavedListsAndTheme);
      window.removeEventListener(LIVE_CATALOG_UPDATED_EVENT, refreshLiveStrip);
      window.removeEventListener(LIVE_EPG_UPDATED_EVENT, refreshLiveStrip);
    };
  }, [loadSavedListsAndTheme]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    perTabMemoryRef.current[activeTab] = {
      selectedGenre,
      moodPreset,
      providerFilter,
      catalogSort,
      quickFilter,
      myListSubTab,
      page,
    };
    writeSavedIndexViewState({
      activeTab,
      tabs: perTabMemoryRef.current,
    });
  }, [
    activeTab,
    selectedGenre,
    moodPreset,
    providerFilter,
    catalogSort,
    quickFilter,
    myListSubTab,
    page,
  ]);

  useEffect(() => {
    if (activeTab !== "Home") return;
    let active = true;
    const controller = new AbortController();

    void buildHomeFeaturedBundle({ signal: controller.signal }).then((bundle) => {
      if (active && !controller.signal.aborted) {
        setHomeFeatured(bundle);
      }
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [activeTab, affinityTick, savedFavorites.length, savedMyList.length, historyItems.length, userAge]);

  useEffect(() => {
    if (loading || loadingMood || restoredScrollDoneRef.current) return;
    if (!isBackRestorePending()) return;
    const savedY = getSavedRouteScrollPosition("/");
    restoredScrollDoneRef.current = true;
    clearBackRestorePending();
    if (savedY > 40) {
      const rafId = window.requestAnimationFrame(() => {
        window.scrollTo({ top: savedY, behavior: "auto" });
      });
      return () => window.cancelAnimationFrame(rafId);
    }
  }, [loading, loadingMood]);

  useEffect(() => {
    const onAffinity = () => setAffinityTick((t) => t + 1);
    window.addEventListener(SPORTS_AFFINITY_UPDATED_EVENT, onAffinity);
    window.addEventListener("rabtv_watch_history_updated", onAffinity);
    return () => {
      window.removeEventListener(SPORTS_AFFINITY_UPDATED_EVENT, onAffinity);
      window.removeEventListener("rabtv_watch_history_updated", onAffinity);
    };
  }, []);

  // Personalized Sports Carousel & Alerts
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const isSportsTab = activeTab === "Sports On Demand";
    const includeDefaultSports =
      isSportsTab || activeTab === "Home" || activeTab === "TV Shows";

    async function syncPersonalizedSports() {
      try {
        const [bundle, alerts] = await Promise.all([
          fetchPersonalizedSportsCarouselSlots({
            maxLiveSlots: 3,
            maxOnDemandSlots: isSportsTab ? 5 : 3,
            includeDefaultIfEmpty: includeDefaultSports,
            signal: controller.signal,
          }),
          fetchPersonalizedSportAlerts({
            maxAlerts: 5,
            signal: controller.signal,
          }),
        ]);
        if (!active) return;
        setSportsCarousel(bundle);
        setSportAlerts(alerts);
        setActiveAlertIndex(0);
      } catch {
        // silent fallback
      }
    }

    void syncPersonalizedSports();
    const refreshTimer = window.setInterval(() => {
      if (!document.hidden) void syncPersonalizedSports();
    }, 3 * 60 * 1000);

    return () => {
      active = false;
      controller.abort();
      window.clearInterval(refreshTimer);
    };
  }, [affinityTick, activeTab]);

  // Standard Catalog Loader
  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError(null);

      if (activeTab === "My List" || activeTab === "Sports On Demand" || activeTab === "Movie Club") {
        if (active) {
          setTotalPages(1);
          setLoading(false);
        }
        return;
      }

      const scraperCategory = activeTab === "TV Shows" ? "Series" : activeTab;
      const activeGlobalFeed =
        globalFeedOverride && globalFeedOverride !== "All (Default)" ? globalFeedOverride : undefined;
      const effectiveSubFeed =
        providerFilter && providerFilter !== "All (Default)" ? providerFilter : activeGlobalFeed;

      try {
        const result = await scrapeCategoryContent(scraperCategory, page, selectedGenre, effectiveSubFeed);
        if (!active) return;

        if (result?.items?.length) {
          setItems(result.items);
          setTotalPages(result.totalPages || 1);
        } else {
          setItems([]);
          if (result?.message) setError(result.message);
        }
      } catch (caught) {
        if (!active) return;
        setError(caught instanceof Error ? caught.message : "Failed to load media");
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [activeTab, page, selectedGenre, globalFeedOverride, providerFilter]);

  // Interactive Mood Preset Loader
  useEffect(() => {
    if (moodPreset === "none" || !TMDB_API_KEY) {
      setMoodItems([]);
      setLoadingMood(false);
      return;
    }
    const spec = MOOD_PRESETS.find((m) => m.id === moodPreset);
    if (!spec) return;

    let active = true;
    const controller = new AbortController();
    setLoadingMood(true);

    const buildDiscoverUrl = (mType: "movie" | "tv") => {
      const qs = new URLSearchParams({
        api_key: TMDB_API_KEY,
        language: "en-US",
        include_adult: "false",
        page: String(page),
        ...spec.tmdbParams,
      });

      if (selectedGenre && selectedGenre !== "Trending") {
        const gId =
          mType === "tv"
            ? GENRE_NAME_TO_TMDB_TV[selectedGenre]
            : GENRE_NAME_TO_TMDB_MOVIE[selectedGenre];
        if (gId) qs.set("with_genres", String(gId));
      }

      const provId = PROVIDER_TO_TMDB_ID[providerFilter];
      if (provId) {
        qs.set("with_watch_providers", provId);
        qs.set("watch_region", "US");
      }

      if (userAge < 13 && mType === "movie") {
        qs.set("certification_country", "US");
        qs.set("certification.lte", "PG");
      }

      if (mType === "tv") {
        if (qs.has("primary_release_date.gte")) {
          qs.set("first_air_date.gte", qs.get("primary_release_date.gte")!);
          qs.delete("primary_release_date.gte");
        }
        if (qs.has("primary_release_date.lte")) {
          qs.set("first_air_date.lte", qs.get("primary_release_date.lte")!);
          qs.delete("primary_release_date.lte");
        }
        if (qs.get("sort_by") === "primary_release_date.desc") {
          qs.set("sort_by", "first_air_date.desc");
        }
      }
      return `${TMDB_BASE_URL}discover/${mType}?${qs.toString()}`;
    };

    const mapRows = (rows: any[], mType: "movie" | "tv"): MediaItem[] => {
      const out: MediaItem[] = [];
      for (const row of rows || []) {
        if (!row?.id || !row?.poster_path) continue;
        const title = row.title || row.name;
        if (!title) continue;
        out.push({
          id: `${mType}-${row.id}`,
          title,
          description: row.overview || "",
          image: `https://image.tmdb.org/t/p/w500${row.poster_path}`,
          backdrop: row.backdrop_path
            ? `https://image.tmdb.org/t/p/w1280${row.backdrop_path}`
            : undefined,
          href: `/details?id=${row.id}&type=${mType}`,
          genre: spec.label,
          year: (row.release_date || row.first_air_date || "").slice(0, 4),
          rating: row.vote_average ? Number(row.vote_average).toFixed(1) : undefined,
          mediaType: mType,
          releaseDate: row.release_date || row.first_air_date,
          genreIds: Array.isArray(row.genre_ids) ? row.genre_ids : [],
        } as MediaItem);
      }
      return out;
    };

    const endpoints: Array<"movie" | "tv"> =
      activeTab === "TV Shows"
        ? ["tv"]
        : activeTab === "Home"
          ? ["movie", "tv"]
          : ["movie"];

    Promise.all(
      endpoints.map((mType) =>
        fetch(buildDiscoverUrl(mType), { signal: controller.signal })
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => ({
            mType,
            items: mapRows(data?.results || [], mType),
            totalPages: Number(data?.total_pages) || 1,
          }))
      )
    )
      .then((results) => {
        if (!active || controller.signal.aborted) return;
        let combined: MediaItem[] = [];
        if (results.length === 2) {
          const mList = results[0].items;
          const tList = results[1].items;
          const maxL = Math.max(mList.length, tList.length);
          for (let i = 0; i < maxL; i++) {
            if (mList[i]) combined.push(mList[i]);
            if (tList[i]) combined.push(tList[i]);
          }
        } else {
          combined = results[0]?.items || [];
        }
        const maxPages = Math.max(...results.map((r) => r.totalPages), 1);
        setMoodItems(combined);
        setTotalPages(Math.min(20, maxPages));
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name === "AbortError") return;
        if (active && !controller.signal.aborted) setMoodItems([]);
      })
      .finally(() => {
        if (active && !controller.signal.aborted) setLoadingMood(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [moodPreset, activeTab, page, selectedGenre, providerFilter, userAge]);

  // Smart Suggestions for My List
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function fetchSmartSuggestions() {
      if (activeTab !== "My List" || !TMDB_API_KEY) return;
      try {
        const seedItems = [
          ...savedFavorites,
          ...savedMyList,
          ...historyItems.filter((h: any) => h.confirmedCompleted || (h.progressPercent ?? 0) > 20),
        ];

        const genreCounts: Record<number, number> = {};
        let totalGenresLogged = 0;

        for (const item of seedItems) {
          const ids = (item as any).genreIds || [];
          for (const gid of ids) {
            if (typeof gid === "number") {
              genreCounts[gid] = (genreCounts[gid] || 0) + 1;
              totalGenresLogged++;
            }
          }
        }

        let targetGenreIds: number[] = [28, 12];
        if (totalGenresLogged > 0) {
          targetGenreIds = Object.entries(genreCounts)
            .sort((a, b) => b[1] - a[1])
            .map(([id]) => Number(id))
            .slice(0, 3);
        }

        const res = await fetch(
          `${TMDB_BASE_URL}discover/movie?api_key=${TMDB_API_KEY}&with_genres=${targetGenreIds.join(",")}&sort_by=popularity.desc&vote_average.gte=6.0&page=1`,
          { signal: controller.signal }
        );
        const data = await res.json();
        const pool: MediaItem[] = [];

        for (const item of data.results || []) {
          const tmdbId = String(item.id);
          const title = item.title || item.name;
          if (!title || !item.poster_path) continue;
          if (
            isTitleDisliked(tmdbId) ||
            isTitleDisliked(`movie-${tmdbId}`) ||
            isTitleBroken(tmdbId) ||
            isTitleBroken(`movie-${tmdbId}`)
          )
            continue;

          pool.push({
            id: `movie-${tmdbId}`,
            title,
            description: item.overview || "",
            image: `https://image.tmdb.org/t/p/w500${item.poster_path}`,
            href: `/details?id=${tmdbId}&type=movie`,
            genre: "SUGGESTED FOR YOU",
            year: (item.release_date || "").split("-")[0],
            rating: item.vote_average ? item.vote_average.toFixed(1) : undefined,
            mediaType: "movie",
            releaseDate: item.release_date || item.first_air_date,
          });
        }

        if (!active) return;

        const watchedIds = new Set([
          ...historyItems.map((h) => String(h.id).replace(/^(movie|tv)-/, "")),
          ...savedFavorites.map((f) => String(f.id).replace(/^(movie|tv)-/, "")),
          ...savedMyList.map((m) => String(m.id).replace(/^(movie|tv)-/, "")),
        ]);

        const uniqueSuggestions = new Map<string, MediaItem>();
        for (const candidate of pool) {
          const cleanId = String(candidate.id).replace(/^(movie|tv)-/, "");
          if (watchedIds.has(cleanId)) continue;
          if (!isAllowedForAge((candidate as any).certification, candidate.genre, userAge)) continue;
          uniqueSuggestions.set(cleanId, candidate);
        }

        if (!active || controller.signal.aborted) return;
        setSuggestedItems(Array.from(uniqueSuggestions.values()).slice(0, 15));
      } catch (e: unknown) {
        if ((e as { name?: string })?.name === "AbortError" || controller.signal.aborted) return;
        console.error("Failed to load smart genre suggestions", e);
      }
    }

    void fetchSmartSuggestions();
    return () => {
      active = false;
      controller.abort();
    };
  }, [activeTab, savedFavorites, savedMyList, historyItems, userAge]);

  const myListIdSet = useMemo(
    () => new Set(savedMyList.map((x) => String(x.id).replace(/^(movie|tv)-/i, ""))),
    [savedMyList]
  );
  const favIdSet = useMemo(
    () => new Set(savedFavorites.map((x) => String(x.id).replace(/^(movie|tv)-/i, ""))),
    [savedFavorites]
  );
  const watchedIdSet = useMemo(
    () => new Set(historyItems.map((h) => String((h as any).mediaId ?? h.id).replace(/^(movie|tv)-/i, ""))),
    [historyItems]
  );

  const handleQuickToggleList = useCallback(
    (item: MediaItem) => {
      tapClick();
      const res = toggleItemInStorageList(MY_LIST_STORAGE_KEY, item);
      setSavedMyList(res.list);
      flashToast(
        res.added
          ? `🔖 Saved "${item.title}" to Watch Later!`
          : `Removed "${item.title}" from Watch Later.`
      );
    },
    [flashToast, tapClick]
  );

  const handleQuickToggleFav = useCallback(
    (item: MediaItem) => {
      tapClick();
      const res = toggleItemInStorageList(FAVORITES_STORAGE_KEY, item);
      setSavedFavorites(res.list);
      flashToast(
        res.added
          ? `⭐ Added "${item.title}" to Favorites!`
          : `Removed "${item.title}" from Favorites.`
      );
    },
    [flashToast, tapClick]
  );

  const handleOpenQuickPreview = useCallback(
    (item: MediaItem) => {
      tapClick();
      setPreviewItem(item);
    },
    [tapClick]
  );

  const inProgressHistory = useMemo(
    () => historyItems.filter((i: any) => !i.confirmedCompleted && (i.progressPercent ?? 0) < 100),
    [historyItems]
  );

  const savedCatalogItems = useMemo(() => {
    let rawList: MediaItem[] = [];
    if (myListSubTab === "mylist") rawList = savedMyList;
    else if (myListSubTab === "favorites") rawList = savedFavorites;
    else if (myListSubTab === "in_progress") rawList = inProgressHistory;
    else rawList = [...savedFavorites, ...savedMyList, ...inProgressHistory];

    const map = new Map<string, MediaItem>();
    const now = Date.now();
    const oneWeekMs = 7 * 24 * 60 * 60 * 1000;

    for (const item of rawList) {
      if (isTitleDisliked(item.id) || isTitleBroken(item.id)) continue;
      if (!isAllowedForAge((item as any).certification, item.genre, userAge)) continue;

      const releaseDateStr =
        (item as any).releaseDate || (item as any).release_date || (item as any).first_air_date;
      if (releaseDateStr) {
        const releaseTime = new Date(releaseDateStr).getTime();
        if (!isNaN(releaseTime) && releaseTime > now + oneWeekMs) continue;
      }

      const normalizedTitle = (item.title ?? "").trim().toLowerCase();
      const uniqueKey = normalizedTitle || String(item.id);
      if (!map.has(uniqueKey)) map.set(uniqueKey, item);
    }
    return Array.from(map.values());
  }, [myListSubTab, savedMyList, savedFavorites, inProgressHistory, userAge]);

  const filteredItems = useMemo(() => {
    const baseList =
      activeTab === "My List"
        ? savedCatalogItems
        : moodPreset !== "none" && moodItems.length > 0
          ? moodItems
          : items;
    const now = Date.now();
    const oneWeekMs = 7 * 24 * 60 * 60 * 1000;
    const q = quickFilter.trim().toLowerCase();

    const clean = baseList.filter((item) => {
      if (isTitleDisliked(item.id) || isTitleBroken(item.id)) return false;
      if (!isAllowedForAge((item as any).certification, item.genre, userAge)) return false;

      const itemKind = getDetailsSearch(item).type;
      if ((activeTab === "Movies" || activeTab === "In Theaters") && itemKind !== "movie") {
        return false;
      }
      if (activeTab === "TV Shows" && itemKind !== "tv") return false;

      const releaseDateStr =
        (item as any).releaseDate || (item as any).release_date || (item as any).first_air_date;
      if (releaseDateStr) {
        const releaseTime = new Date(releaseDateStr).getTime();
        if (!isNaN(releaseTime) && releaseTime > now + oneWeekMs) return false;
      }

      if (q) {
        const hay = `${item.title || ""} ${item.genre || ""} ${item.year || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    if (catalogSort === "rating") {
      return [...clean].sort((a, b) => parseFloat(b.rating || "0") - parseFloat(a.rating || "0"));
    }
    if (catalogSort === "newest") {
      return [...clean].sort((a, b) => parseInt(b.year || "0", 10) - parseInt(a.year || "0", 10));
    }
    if (catalogSort === "az") {
      return [...clean].sort((a, b) => a.title.localeCompare(b.title));
    }
    return clean;
  }, [items, moodPreset, moodItems, activeTab, savedCatalogItems, userAge, quickFilter, catalogSort]);

  const heroSourceList = useMemo(() => {
    if (activeTab === "My List") {
      return suggestedItems.length > 0 ? suggestedItems : savedCatalogItems;
    }
    if (moodPreset !== "none" && moodItems.length > 0) return moodItems;
    return items;
  }, [activeTab, suggestedItems, savedCatalogItems, moodPreset, moodItems, items]);

  const heroItems = useMemo(() => {
    const now = Date.now();
    const oneWeekMs = 7 * 24 * 60 * 60 * 1000;

    return heroSourceList.filter((item) => {
      const cleanId = String(item.id).replace(/^(movie|tv)-/i, "");
      if (watchedIdSet.has(cleanId)) return false;
      if (isTitleDisliked(item.id) || isTitleDisliked(cleanId)) return false;
      if (isTitleBroken(item.id) || isTitleBroken(cleanId)) return false;
      if (!isAllowedForAge((item as any).certification, item.genre, userAge)) return false;

      const itemKind = getDetailsSearch(item).type;
      if ((activeTab === "Movies" || activeTab === "In Theaters") && itemKind !== "movie") {
        return false;
      }
      if (activeTab === "TV Shows" && itemKind !== "tv") return false;

      const releaseDateStr =
        (item as any).releaseDate || (item as any).release_date || (item as any).first_air_date;
      if (releaseDateStr) {
        const releaseTime = new Date(releaseDateStr).getTime();
        if (!isNaN(releaseTime) && releaseTime > now + oneWeekMs) return false;
      }
      return true;
    });
  }, [heroSourceList, watchedIdSet, activeTab, userAge]);

  const carouselSlides = useMemo<HeroCarouselSlide[]>(() => {
    const liveSlides: HeroCarouselSlide[] = sportsCarousel.liveMatches.map((match) => ({
      kind: "live_sport",
      key: `live-${match.id}`,
      match,
    }));

    const odSlides: HeroCarouselSlide[] = sportsCarousel.onDemandItems.map((item) => ({
      kind: "sports_ondemand",
      key: `sod-${item.media_type}-${item.id}`,
      item,
    }));

    const balancedSports: HeroCarouselSlide[] = [];
    const maxSports = Math.max(liveSlides.length, odSlides.length);
    for (let i = 0; i < maxSports; i++) {
      if (liveSlides[i]) balancedSports.push(liveSlides[i]);
      if (odSlides[i]) balancedSports.push(odSlides[i]);
    }

    if (activeTab === "Sports On Demand") {
      return buildBalancedFeaturedMix({
        mode: "sports_only",
        movies: [],
        tvShows: [],
        sports: balancedSports,
        maxSlides: 12,
      }).map((entry) => entry.value);
    }

    if (activeTab === "Movies" || activeTab === "In Theaters") {
      const pureMovies = heroItems.filter((item) => getDetailsSearch(item).type === "movie");
      return buildBalancedFeaturedMix({
        mode: "movies_only",
        movies: pureMovies,
        tvShows: [],
        sports: [],
        maxSlides: 12,
      }).map((entry) => ({
        kind: "media" as const,
        key: `media-${entry.value.id}`,
        item: entry.value,
      }));
    }

    if (activeTab === "TV Shows") {
      const pureTv = heroItems.filter((item) => getDetailsSearch(item).type === "tv");
      return buildBalancedFeaturedMix({
        mode: "tv_and_sports",
        movies: [],
        tvShows: pureTv,
        sports: balancedSports,
        maxSlides: 12,
      }).map((entry) =>
        entry.bucket === "sport"
          ? entry.value
          : {
              kind: "media" as const,
              key: `media-${entry.value.id}`,
              item: entry.value,
            }
      );
    }

    if (activeTab === "Home") {
      const fallbackMovies = heroItems.filter(
        (item) => getDetailsSearch(item).type === "movie"
      ) as FeaturedMediaItem[];
      const fallbackTv = heroItems.filter(
        (item) => getDetailsSearch(item).type === "tv"
      ) as FeaturedMediaItem[];

      const algoMovies =
        homeFeatured && homeFeatured.movies.length > 0 ? homeFeatured.movies : fallbackMovies;
      const algoTv =
        homeFeatured && homeFeatured.tvShows.length > 0 ? homeFeatured.tvShows : fallbackTv;

      return buildBalancedFeaturedMix({
        mode: "home",
        movies: algoMovies,
        tvShows: algoTv,
        sports: balancedSports,
        maxSlides: 15,
      }).map((entry) =>
        entry.bucket === "sport"
          ? entry.value
          : {
              kind: "media" as const,
              key: `media-${entry.value.id}`,
              item: entry.value,
            }
      );
    }

    const listMovies = heroItems.filter((item) => getDetailsSearch(item).type === "movie");
    const listTv = heroItems.filter((item) => getDetailsSearch(item).type === "tv");
    return buildBalancedFeaturedMix({
      mode: "home",
      movies: listMovies,
      tvShows: listTv,
      sports: [],
      maxSlides: 12,
    }).map((entry) => ({
      kind: "media" as const,
      key: `media-${entry.value.id}`,
      item: entry.value as MediaItem,
    }));
  }, [heroItems, homeFeatured, sportsCarousel, activeTab]);

  const gridColsClass = useMemo(() => {
    if (cardSize === "small") return "rabtv-idx-grid rabtv-idx-grid--small";
    if (cardSize === "medium") return "rabtv-idx-grid rabtv-idx-grid--medium";
    return "rabtv-idx-grid rabtv-idx-grid--large";
  }, [cardSize]);

  const themeStyles = useMemo(() => getIndexThemeStyles(appTheme), [appTheme]);

  const handleCardSizeSwitch = useCallback(
    (sz: CardSize) => {
      tapClick();
      saveCardSize(sz);
      setCardSize(sz);
      window.dispatchEvent(new Event("rabtv_settings_updated"));
    },
    [tapClick]
  );

  const activeAlert =
    sportAlerts.length > 0 ? sportAlerts[activeAlertIndex % sportAlerts.length] : null;

  const handleNextAlert = useCallback(() => {
    setActiveAlertIndex((i) => (i + 1) % Math.max(1, sportAlerts.length));
  }, [sportAlerts.length]);

  const handleDismissAlert = useCallback((matchId: string) => {
    dismissSportAlert(matchId);
    setSportAlerts((prev) => prev.filter((a) => a.match.id !== matchId));
  }, []);

  const handleOpenMovieNight = useCallback(() => {
    tapClick();
    setMovieNightOpen(true);
  }, [tapClick]);

  const handleOpenSurpriseMe = useCallback(() => {
    tapClick();
    setSurpriseOpen(true);
  }, [tapClick]);

  const handleViewAllInProgress = useCallback(() => {
    switchToTabPreservingState("My List");
    setMyListSubTab("in_progress");
  }, [switchToTabPreservingState]);

  const savedPageByTab = useMemo(
    () =>
      Object.fromEntries(
        visibleNavTabs.map((t) => [t, perTabMemoryRef.current[t]?.page])
      ),
    [visibleNavTabs, activeTab, page]
  );

  return (
    <main className={`min-h-screen w-full max-w-full overflow-x-clip box-border ${themeStyles.bg} text-slate-100 transition-colors duration-300 pb-24 relative`}>
      <AppWallpaper />
      <div className="relative z-10 w-full box-border">
        {/* Top Navigation Bar — 8 Interlocking Puzzle Buttons Forming ONE Seamless Neon Bar */}
        <nav aria-label="Main Categories" className="mb-2 sm:mb-3 mt-1 px-1.5 sm:px-4">
          <div className="mx-auto flex max-w-7xl items-center justify-center text-center">
            <PuzzleNavBar
              tabs={visibleNavTabs}
              activeTab={activeTab}
              onSelect={handleTabSelect}
              savedPageByTab={savedPageByTab}
            />
          </div>
        </nav>

        {/* Floating Quick Action Toast */}
        {toastMsg && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-2xl border border-white/25 bg-black/92 px-4 py-2.5 text-xs font-black text-white shadow-2xl">
            {toastMsg}
          </div>
        )}

        <div className="mx-auto max-w-7xl px-3 sm:px-6 overflow-x-hidden flex flex-col items-center space-y-5">
          {/* Personalized Live & Upcoming Sports Alert Banner */}
          <SportAlertBanner
            activeTab={activeTab}
            activeAlert={activeAlert}
            sportAlerts={sportAlerts}
            activeAlertIndex={activeAlertIndex}
            themeStyles={themeStyles}
            onNextAlert={handleNextAlert}
            onDismissAlert={handleDismissAlert}
          />

          {/* Isolated Featured Hero Carousel (6s timer only re-renders this component!) */}
          <HeroCarousel
            carouselSlides={carouselSlides}
            activeTab={activeTab}
            moodPreset={moodPreset}
            loading={loading}
            error={error}
            isLowRam={isLowRam}
            reducedMotion={reducedMotion}
            largeButtons={largeButtons}
            themeStyles={themeStyles}
            myListIdSet={myListIdSet}
            onOpenQuickPreview={handleOpenQuickPreview}
            onQuickToggleList={handleQuickToggleList}
            onOpenSportReplay={setHeroSportReplayItem}
          />

          {/* Unified Interactive Action Deck (Movie Night, Surprise Me, Movie Club, Messenger) */}
          <HomeActionDeck
            activeTab={activeTab}
            isLowRam={isLowRam}
            movieClubEnabled={remoteBranding.movieClubEnabled !== false}
            chatVisible={chatVisible}
            onOpenMovieNight={handleOpenMovieNight}
            onOpenSurpriseMe={handleOpenSurpriseMe}
          />

          {/* Continue Watching Horizontal Shelf on Home */}
          <ContinueWatchingRail
            activeTab={activeTab}
            inProgressHistory={inProgressHistory}
            themeStyles={themeStyles}
            onViewAllInProgress={handleViewAllInProgress}
          />

          {/* On-Air Live TV Quick-Tune Strip on Home */}
          <LiveTvQuickStrip
            activeTab={activeTab}
            liveTvEnabled={remoteBranding.liveTvEnabled !== false}
            livePreviewChannels={livePreviewChannels}
            epgTick={epgTick}
            clockFormat={clockFormat}
            themeStyles={themeStyles}
          />

          {/* GENRES & MOOD PRESETS PANEL (Pre-Made Theme-Shifted RABBiT TV Panel) + STATIC CENTERED PROVIDERS */}
          {activeTab !== "My List" && activeTab !== "Sports On Demand" && (
            <section className="space-y-3 flex flex-col items-center justify-center text-center w-full">
              {/* Pre-Made RABBiT TV Theme-Shifted Panel Wrapper for Genres & Moods (Zero Static Colors!) */}
              <div
                className={`rabtv-idx-hero-info-wrap ${
                  isLowRam ? "" : "rabtv-idx-hero-info-wrap--rich"
                } w-full`}
              >
                {!isLowRam && (
                  <>
                    <div
                      className="rabtv-idx-hero-info-bg"
                      aria-hidden="true"
                      style={{ backgroundImage: `url(${IMG_IDX_DETAILS_PANEL_BG})` }}
                    />
                    <div className="rabtv-idx-hero-info-scrim" aria-hidden="true" />
                  </>
                )}

                <div className="relative z-10 w-full space-y-3">
                  {/* Genre Filter Tabs */}
                  <div className="flex justify-center w-full">
                    <ArmoredTabBar
                      options={genreCategories.map((genre) => ({ id: genre, label: genre }))}
                      activeId={selectedGenre}
                      onSelect={handleGenreSelect}
                      variant="sub"
                      ariaLabel="Genre Filter Tabs"
                      maxWidthClass="max-w-5xl"
                    />
                  </div>

                  {/* Subtle Theme-Synced Divider Between Genres & Moods */}
                  <div
                    className="w-full h-px opacity-60"
                    style={{ background: "var(--idx-border-subtle)" }}
                    aria-hidden="true"
                  />

                  {/* Mood & Era Filter Tabs */}
                  <div className="flex justify-center w-full">
                    <ArmoredTabBar
                      options={MOOD_PRESETS.map((m) => ({
                        id: m.id,
                        label: m.label,
                        icon: m.icon,
                        title: m.description,
                      }))}
                      activeId={moodPreset}
                      onSelect={(id) => handleMoodSelect(id as MoodPresetId)}
                      variant="sub"
                      ariaLabel="Mood & Era Tabs"
                      maxWidthClass="max-w-5xl"
                    />
                  </div>
                </div>
              </div>

              {/* Static Centered Provider Logo Pills (No Track Bar, Smooth Zoom on Selected!) */}
              <div className="flex justify-center w-full">
                <ProviderLogoBar
                  activeProvider={providerFilter}
                  onSelectProvider={handleProviderSelect}
                  appTheme={appTheme}
                />
              </div>
            </section>
          )}

          {/* MY LIST SUB-TABS */}
          {activeTab === "My List" && (
            <section className="flex flex-wrap items-center justify-center gap-2 border-b border-white/10 pb-3 px-2 text-center w-full max-w-4xl mx-auto">
              <button
                type="button"
                onClick={() => setMyListSubTab("all")}
                className={`rounded-xl px-4 py-2 text-xs font-bold transition border cursor-pointer ${
                  myListSubTab === "all"
                    ? themeStyles.btnActive
                    : `bg-gradient-to-r ${themeStyles.cardGradient} text-slate-200 ${themeStyles.borderGlow} hover:brightness-125`
                }`}
              >
                All Saved ({savedMyList.length + savedFavorites.length + inProgressHistory.length})
              </button>

              <button
                type="button"
                onClick={() => setMyListSubTab("in_progress")}
                className={`rounded-xl px-4 py-2 text-xs font-bold transition border cursor-pointer ${
                  myListSubTab === "in_progress"
                    ? "bg-gradient-to-r from-cyan-600 via-blue-600 to-indigo-600 text-white shadow-lg shadow-cyan-600/30 border-cyan-400/30"
                    : `bg-gradient-to-r ${themeStyles.cardGradient} text-slate-200 ${themeStyles.borderGlow} hover:brightness-125`
                }`}
              >
                ⏳ In Progress ({inProgressHistory.length})
              </button>

              <button
                type="button"
                onClick={() => setMyListSubTab("mylist")}
                className={`rounded-xl px-4 py-2 text-xs font-bold transition border cursor-pointer ${
                  myListSubTab === "mylist"
                    ? themeStyles.btnActive
                    : `bg-gradient-to-r ${themeStyles.cardGradient} text-slate-200 ${themeStyles.borderGlow} hover:brightness-125`
                }`}
              >
                🔖 Watch Later ({savedMyList.length})
              </button>

              <button
                type="button"
                onClick={() => setMyListSubTab("favorites")}
                className={`rounded-xl px-4 py-2 text-xs font-bold transition border cursor-pointer ${
                  myListSubTab === "favorites"
                    ? "bg-gradient-to-r from-amber-500 via-amber-600 to-yellow-600 text-white shadow-lg shadow-amber-600/30 border-amber-400/30"
                    : `bg-gradient-to-r ${themeStyles.cardGradient} text-slate-200 ${themeStyles.borderGlow} hover:brightness-125`
                }`}
              >
                ⭐ Favorites ({savedFavorites.length})
              </button>
            </section>
          )}

          {/* MAIN CATALOG VAULT OR SPORTS ON DEMAND */}
          {activeTab === "Sports On Demand" ? (
            <div className="w-full">
              <SportsOnDemandPanel
                appTheme={appTheme}
                cardSize={cardSize}
                initialGenre={(search.sportGenre as SportsOnDemandGenreId) || "all"}
                onGoToLiveSports={() =>
                  navigate({
                    to: "/live-tv" as any,
                    search: { view: "sports" } as any,
                  })
                }
              />
            </div>
          ) : (
            <section
              className={`rabtv-idx-vault ${
                isLowRam ? "" : "rabtv-idx-vault--rich"
              } w-full space-y-4`}
            >
              {!isLowRam && (
                <div
                  className="rabtv-idx-vault-art-top"
                  aria-hidden="true"
                  style={{ backgroundImage: `url(${IMG_IDX_CATALOG_VAULT})` }}
                />
              )}

              {/* Catalog Header + Unclipped Filter / Sort / S-M-L Toolbar Safely Cleared of Vault Corner Art */}
              <div className="relative z-10 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-10">
                  <div className="flex items-baseline gap-2 flex-wrap text-left min-w-0">
                    <h3 className="text-base sm:text-xl font-black text-white truncate">
                      {activeTab === "My List"
                        ? "⭐ My Page — Saved Catalog"
                        : moodPreset !== "none"
                          ? `${MOOD_PRESETS.find((m) => m.id === moodPreset)?.icon || ""} ${
                              MOOD_PRESETS.find((m) => m.id === moodPreset)?.label
                            }`
                          : `${activeTab} Catalog`}
                    </h3>
                    <span className={`text-xs font-extrabold whitespace-nowrap ${themeStyles.accentText}`}>
                      ({filteredItems.length} titles{totalPages > 1 ? ` • Page ${page}/${totalPages}` : ""})
                    </span>
                  </div>

                  {/* 1-Tap Poster Density Switcher (S / M / L) */}
                  <div className="inline-flex items-center rounded-xl border border-white/15 bg-black/85 p-0.5 shrink-0">
                    {(["small", "medium", "large"] as CardSize[]).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => handleCardSizeSwitch(sz)}
                        title={`Poster size: ${sz}`}
                        className={`px-2.5 py-1 rounded-lg text-[10.5px] font-black uppercase cursor-pointer transition ${
                          cardSize === sz
                            ? themeStyles.btnActive
                            : "text-zinc-300 hover:text-white"
                        }`}
                      >
                        {sz[0].toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Row 2: Full-Readability Filter Input + Sort Dropdown */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full">
                  <div className="relative flex-1 min-w-0">
                    <input
                      type="search"
                      dir="ltr"
                      value={quickFilter}
                      onChange={(e) => setQuickFilter(e.target.value)}
                      placeholder="Filter titles on this page..."
                      style={{ direction: "ltr", unicodeBidi: "plaintext", textAlign: "left" }}
                      className="w-full h-9 rounded-xl border border-white/15 bg-black/80 px-3.5 pr-8 text-xs font-bold text-white placeholder-zinc-400 focus:outline-none focus:border-white/45"
                    />
                    {quickFilter && (
                      <button
                        type="button"
                        onClick={() => setQuickFilter("")}
                        aria-label="Clear filter"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-black text-zinc-400 hover:text-white cursor-pointer"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  <select
                    value={catalogSort}
                    onChange={(e) => setCatalogSort(e.target.value as CatalogSortMode)}
                    aria-label="Sort catalog titles"
                    className="h-9 sm:w-44 shrink-0 rounded-xl border border-white/15 bg-black/85 px-3 text-xs font-extrabold text-white focus:outline-none cursor-pointer"
                  >
                    <option value="featured" className="bg-zinc-950 text-white">
                      Sort: Featured
                    </option>
                    <option value="rating" className="bg-zinc-950 text-white">
                      Sort: Top Rated
                    </option>
                    <option value="newest" className="bg-zinc-950 text-white">
                      Sort: Newest
                    </option>
                    <option value="az" className="bg-zinc-950 text-white">
                      Sort: A–Z
                    </option>
                  </select>
                </div>
              </div>

              {loading || loadingMood ? (
                <div className="relative z-10 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-64 rounded-2xl border border-white/10 bg-black/60 animate-pulse"
                    />
                  ))}
                </div>
              ) : filteredItems.length > 0 ? (
                <div className={`relative z-10 ${gridColsClass}`}>
                  {filteredItems.map((item) => {
                    const cleanId = String(item.id).replace(/^(movie|tv)-/i, "");
                    return (
                      <MemoizedMediaCard
                        key={item.id}
                        item={item}
                        cardSize={cardSize}
                        appTheme={appTheme}
                        inMyList={myListIdSet.has(cleanId)}
                        inFavorites={favIdSet.has(cleanId)}
                        onQuickToggleList={handleQuickToggleList}
                        onQuickToggleFav={handleQuickToggleFav}
                        onQuickPreview={handleOpenQuickPreview}
                      />
                    );
                  })}
                </div>
              ) : (
                <div
                  className={`relative z-10 rounded-[20px] bg-gradient-to-r ${themeStyles.cardGradient} border ${themeStyles.borderGlow} p-6 text-center space-y-2`}
                >
                  <p className="text-sm text-slate-300">
                    {activeTab === "My List"
                      ? "No saved titles in this section yet. Tap + or ★ on any movie or show to save it!"
                      : error ?? "No titles match this filter."}
                  </p>
                  {(quickFilter || moodPreset !== "none") && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickFilter("");
                        setMoodPreset("none");
                      }}
                      className={`rounded-xl px-4 py-2 text-xs font-black text-white cursor-pointer ${themeStyles.btnActive}`}
                    >
                      ↺ Reset Filters
                    </button>
                  )}
                </div>
              )}
            </section>
          )}



          {/* Suggested For You Shelf on My List */}
          {activeTab === "My List" && suggestedItems.length > 0 && (
            <section className="px-1 pt-4 border-t border-white/10 w-full">
              <div className="mb-3 flex items-center justify-between px-2">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <span>✨ Suggested For You</span>
                </h3>
                <span className={`text-xs font-medium ${themeStyles.accentText}`}>
                  Curated based on your favorites &amp; history genres
                </span>
              </div>
              <div className={gridColsClass}>
                {suggestedItems.map((item) => {
                  const cleanId = String(item.id).replace(/^(movie|tv)-/i, "");
                  return (
                    <MemoizedMediaCard
                      key={`suggested-${item.id}`}
                      item={item}
                      cardSize={cardSize}
                      appTheme={appTheme}
                      inMyList={myListIdSet.has(cleanId)}
                      inFavorites={favIdSet.has(cleanId)}
                      onQuickToggleList={handleQuickToggleList}
                      onQuickToggleFav={handleQuickToggleFav}
                      onQuickPreview={handleOpenQuickPreview}
                    />
                  );
                })}
              </div>
            </section>
          )}

          {/* Custom Armored Pagination Deck with Custom Button Wrappers & Jump to Page */}
          {activeTab !== "My List" && activeTab !== "Sports On Demand" && totalPages > 1 && (
            <section
              aria-label="Catalog Pagination"
              className={`rabtv-idx-tray ${
                isLowRam ? "" : "rabtv-idx-tray--rich"
              } w-full max-w-3xl`}
            >
              {!isLowRam && (
                <>
                  <div
                    className="rabtv-idx-plate-art"
                    aria-hidden="true"
                    style={{ backgroundImage: `url(${IMG_IDX_TOP_TRAY})` }}
                  />
                  <div className="rabtv-idx-plate-scrim" aria-hidden="true" />
                </>
              )}

              <div className="relative z-10 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
                {/* Custom Armored Previous Button */}
                <button
                  type="button"
                  onClick={() => {
                    tapClick();
                    setPage((prev) => Math.max(1, prev - 1));
                    window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
                  }}
                  disabled={page <= 1 || loading || loadingMood}
                  className="rabtv-idx-pill-btn rounded-xl px-4 py-2 text-xs font-black text-white disabled:opacity-40 cursor-pointer"
                >
                  <span
                    className="rabtv-idx-pill-btn-bg"
                    aria-hidden="true"
                    style={{ backgroundImage: `url(${IMG_IDX_PILL_INACTIVE})` }}
                  />
                  <span className="rabtv-idx-pill-btn-scrim" aria-hidden="true" />
                  <span className="relative z-10 whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                    ◀ Previous
                  </span>
                </button>

                {/* Page Indicator */}
                <span className={`rounded-xl bg-black/75 border border-white/15 px-3 py-1.5 text-xs font-black tabular-nums ${themeStyles.accentText}`}>
                  Page {page} of {totalPages}
                </span>

                {/* Custom Armored Next Button */}
                <button
                  type="button"
                  onClick={() => {
                    tapClick();
                    setPage((prev) => Math.min(totalPages, prev + 1));
                    window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
                  }}
                  disabled={page >= totalPages || loading || loadingMood}
                  className="rabtv-idx-pill-btn rounded-xl px-4 py-2 text-xs font-black text-white disabled:opacity-40 cursor-pointer"
                >
                  <span
                    className="rabtv-idx-pill-btn-bg"
                    aria-hidden="true"
                    style={{ backgroundImage: `url(${IMG_IDX_PILL_ACTIVE})` }}
                  />
                  <span className="rabtv-idx-pill-btn-scrim" aria-hidden="true" />
                  <span className="relative z-10 whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                    Next ▶
                  </span>
                </button>

                {/* Jump to Page (1-Tap Dropdown + Quick Number Input for Any Page!) */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsed = parseInt(jumpPageInput, 10);
                    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= totalPages) {
                      tapClick();
                      setPage(parsed);
                      setJumpPageInput("");
                      window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
                    }
                  }}
                  className="flex items-center gap-1.5 pl-1 sm:pl-2 sm:border-l border-white/15"
                >
                  <label htmlFor="rabtv-jump-page" className="text-[10.5px] font-extrabold text-zinc-300 whitespace-nowrap">
                    Jump:
                  </label>
                  {totalPages <= 30 ? (
                    <div className="rabtv-idx-pill-btn rounded-xl inline-flex items-center">
                      <span
                        className="rabtv-idx-pill-btn-bg"
                        aria-hidden="true"
                        style={{ backgroundImage: `url(${IMG_IDX_PILL_INACTIVE})` }}
                      />
                      <span className="rabtv-idx-pill-btn-scrim" aria-hidden="true" />
                      <select
                        id="rabtv-jump-page"
                        value={page}
                        disabled={loading || loadingMood}
                        onChange={(e) => {
                          const target = parseInt(e.target.value, 10);
                          if (Number.isFinite(target) && target >= 1 && target <= totalPages) {
                            tapClick();
                            setPage(target);
                            window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
                          }
                        }}
                        className="relative z-10 h-9 bg-transparent px-3 text-xs font-black text-white focus:outline-none cursor-pointer"
                      >
                        {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pNum) => (
                          <option key={pNum} value={pNum} className="bg-zinc-950 text-white">
                            Page {pNum}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <>
                      <input
                        id="rabtv-jump-page"
                        type="number"
                        min={1}
                        max={totalPages}
                        value={jumpPageInput}
                        onChange={(e) => setJumpPageInput(e.target.value)}
                        placeholder={`1–${totalPages}`}
                        className="w-16 h-9 rounded-xl border border-white/20 bg-black/85 px-2 text-center text-xs font-black text-white placeholder-zinc-400 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={loading || loadingMood}
                        className="rabtv-idx-pill-btn rounded-xl px-3 py-2 text-xs font-black text-white disabled:opacity-40 cursor-pointer"
                      >
                        <span
                          className="rabtv-idx-pill-btn-bg"
                          aria-hidden="true"
                          style={{ backgroundImage: `url(${IMG_IDX_PILL_ACTIVE})` }}
                        />
                        <span className="rabtv-idx-pill-btn-scrim" aria-hidden="true" />
                        <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                          Go
                        </span>
                      </button>
                    </>
                  )}
                </form>
              </div>
            </section>
          )}

          <div className="pt-4 pb-4 text-center">
            <p className="text-[10px] text-slate-500">
              Data provided by{" "}
              <a
                href="https://www.themoviedb.org"
                target="_blank"
                rel="noreferrer"
                className="underline hover:text-slate-400"
              >
                TMDB
              </a>
            </p>
          </div>
        </div>
      </div>

      {/* Self-Contained Interactive Modals (Zero re-renders of catalog when open!) */}
      <MovieNightModal
        isOpen={movieNightOpen}
        onClose={() => setMovieNightOpen(false)}
        appTheme={appTheme}
        themeStyles={themeStyles}
        isLowRam={isLowRam}
        userAge={userAge}
        items={items}
        watchedIdSet={watchedIdSet}
        myListIdSet={myListIdSet}
        chatVisible={chatVisible}
        onQuickToggleList={handleQuickToggleList}
        onReloadLists={loadSavedListsAndTheme}
        flashToast={flashToast}
      />

      <SurpriseMeModal
        isOpen={surpriseOpen}
        onClose={() => setSurpriseOpen(false)}
        appTheme={appTheme}
        themeStyles={themeStyles}
        isLowRam={isLowRam}
        reducedMotion={reducedMotion}
        userAge={userAge}
        items={items}
        watchedIdSet={watchedIdSet}
        onQuickToggleList={handleQuickToggleList}
      />

      <QuickPreviewModal
        previewItem={previewItem}
        onClose={() => setPreviewItem(null)}
        appTheme={appTheme}
        themeStyles={themeStyles}
        isLowRam={isLowRam}
        myListIdSet={myListIdSet}
        favIdSet={favIdSet}
        onQuickToggleList={handleQuickToggleList}
        onQuickToggleFav={handleQuickToggleFav}
      />

      <SportsReplayPlayerModal
        item={heroSportReplayItem}
        appTheme={appTheme}
        onClose={() => setHeroSportReplayItem(null)}
      />
    </main>
  );
}