// src/routes/my-page.tsx
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MediaItem } from "@/lib/tmdb-scraper";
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
  getKidsModeLocked,
  getUiClickSounds,
  playSoftUiClick,
  getPersonalizedGreeting,
  getFavoriteChannelIds,
  toggleFavoriteChannel,
} from "@/lib/settings";
import {
  getWatchHistory,
  getNextUnwatchedEpisode,
  calculateSeriesProgress,
  isTitleDisliked,
  isTitleWatched,
  setTitleWatchedStatus,
  removeFromWatchHistory,
  dislikeTitle,
  getDislikedTitles,
  removeDislikedTitle,
  clearWatchHistoryScope,
  type DislikedTitle,
} from "@/lib/watch-history";
import { bgAudio } from "@/lib/background-audio";
import { isTitleBroken } from "@/lib/broken-links";
import {
  getSavedRouteScrollPosition,
  isBackRestorePending,
  clearBackRestorePending,
} from "@/lib/remote-media-controller";
import { AppWallpaper } from "@/components/AppWallpaper";
import { MascotAvatar } from "@/components/MascotAvatar";
import { getActiveMascotBadge, MASCOT_UPDATED_EVENT } from "@/lib/mascots";
import { OPEN_PROFILE_SWITCHER_EVENT, PROFILES_UPDATED_EVENT } from "@/lib/profiles";
import { getPlatformCapabilities } from "@/lib/platform-runtime";
import {
  ADMIN_STORE_UPDATED_EVENT,
  getCachedBrandingConfig,
  type BrandingAndFlagsConfig,
} from "@/lib/admin-store";
import {
  getCustomShelves,
  createCustomShelf,
  toggleItemInShelf,
  CUSTOM_SHELVES_EVENT,
  SHELF_ICON_PRESETS,
  type CustomShelf,
} from "@/lib/custom-shelves";
import {
  getVerifiedPlayableChannels,
  LIVE_CATALOG_UPDATED_EVENT,
  type LiveChannel,
} from "@/lib/live-feed-service";
import {
  LIVE_EPG_UPDATED_EVENT,
  syncLiveEpgGuide,
  getChannelNowNext,
  formatEndsAtLabel,
} from "@/lib/live-epg-service";
import {
  buildMyPagePsychologyBundle,
  pruneExcludedFromPsychResult,
  type MyPagePsychologyResult,
} from "@/lib/mypage-psychology-engine";
import {
  navTabs,
  type NavTab,
  type CatalogSortMode,
  type HeroCarouselSlide,
  IMG_IDX_DETAILS_PANEL_BG,
  IMG_IDX_CATALOG_VAULT,
  IMG_IDX_SECTION_BANNER,
  IMG_IDX_PILL_ACTIVE,
  IMG_IDX_PILL_INACTIVE,
  MY_LIST_STORAGE_KEY,
  FAVORITES_STORAGE_KEY,
  getIndexThemeStyles,
  readStoredList,
  toggleItemInStorageList,
  readSavedIndexViewState,
} from "@/components/home/home-constants";
import { PuzzleNavBar, ArmoredTabBar } from "@/components/home/HomeNavBars";
import {
  MemoizedMediaCard,
  getDetailsSearch,
  getPlayerSearch,
} from "@/components/home/MediaCard";
import { HeroCarousel } from "@/components/home/HeroCarousel";
import { QuickPreviewModal } from "@/components/home/HomeModals";

type MyPageSection =
  | "all"
  | "in_progress"
  | "watched"
  | "watchlist"
  | "favorites"
  | "shelves"
  | "disliked"
  | "channels";

const VALID_SECTIONS: readonly MyPageSection[] = [
  "all",
  "in_progress",
  "watched",
  "watchlist",
  "favorites",
  "shelves",
  "disliked",
  "channels",
] as const;

const MY_PAGE_VIEW_STATE_KEY = "rabtv_cache_mypage_view_state_v1";

interface SavedMyPageViewState {
  section: MyPageSection;
  activeShelfId: string;
  catalogSort: CatalogSortMode;
  quickFilter: string;
}

function readSavedMyPageViewState(): Partial<SavedMyPageViewState> {
  if (typeof window === "undefined") return {};
  try {
    const raw = sessionStorage.getItem(MY_PAGE_VIEW_STATE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export const Route = createFileRoute("/my-page")({
  component: MyPage,
  validateSearch: (search: Record<string, unknown>): { section?: MyPageSection } => {
    const raw = typeof search.section === "string" ? search.section : undefined;
    return {
      section:
        raw && (VALID_SECTIONS as readonly string[]).includes(raw)
          ? (raw as MyPageSection)
          : undefined,
    };
  },
});

function MyPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const platformCaps = getPlatformCapabilities();

  const savedMyPageView = useMemo(() => readSavedMyPageViewState(), []);
  const restoredScrollDoneRef = useRef<boolean>(false);

  const [section, setSection] = useState<MyPageSection>(
    search.section ||
      (savedMyPageView.section &&
      (VALID_SECTIONS as readonly string[]).includes(savedMyPageView.section)
        ? savedMyPageView.section
        : "all")
  );
  const [appTheme, setAppTheme] = useState<AppTheme>(() => getSavedTheme());
  const [cardSize, setCardSize] = useState<CardSize>(() => getSavedCardSize());
  const [userAge, setUserAge] = useState<number>(() => getSavedUserAge());
  const [isLowRam, setIsLowRam] = useState<boolean>(
    () => getHardwareLimits().effectiveMode === "low"
  );
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => getReducedMotion());
  const [largeButtons, setLargeButtons] = useState<boolean>(() => getLargeButtons());
  const [clockFormat, setClockFormat] = useState<"12h" | "24h">(() => getClockFormat());
  const [kidsLocked, setKidsLocked] = useState<boolean>(() => getKidsModeLocked());
  const [remoteBranding, setRemoteBranding] = useState<BrandingAndFlagsConfig>(() =>
    getCachedBrandingConfig()
  );

  const [profileName, setProfileName] = useState<string>(() =>
    typeof window !== "undefined"
      ? localStorage.getItem("rabtv_profile_name") || "Friend"
      : "Friend"
  );
  const [profileMascot, setProfileMascot] = useState<string>(() =>
    getActiveMascotBadge()
  );
  const [isAdmin, setIsAdmin] = useState<boolean>(() =>
    typeof window !== "undefined" && localStorage.getItem("rabtv_is_admin") === "true"
  );

  const [savedMyList, setSavedMyList] = useState<MediaItem[]>([]);
  const [savedFavorites, setSavedFavorites] = useState<MediaItem[]>([]);
  const [historyItems, setHistoryItems] = useState<MediaItem[]>([]);
  const [dislikedTitles, setDislikedTitles] = useState<DislikedTitle[]>([]);
  const [customShelves, setCustomShelves] = useState<CustomShelf[]>(() =>
    getCustomShelves()
  );
  const [activeShelfId, setActiveShelfId] = useState<string>(savedMyPageView.activeShelfId || "");
  const [newShelfIcon, setNewShelfIcon] = useState<string>("🎬");
  const newShelfInputRef = useRef<HTMLInputElement>(null);

  const [pinnedChannelIds, setPinnedChannelIds] = useState<string[]>(() =>
    getFavoriteChannelIds()
  );
  const [allLiveChannels, setAllLiveChannels] = useState<LiveChannel[]>(() =>
    getVerifiedPlayableChannels({ respectKidsMode: true })
  );
  const [epgTick, setEpgTick] = useState<number>(() => Date.now());

  // Deep Psychographic Taste Engine State (Strictly Movies & TV ONLY — ZERO Sports!)
  const [psychBundle, setPsychBundle] = useState<MyPagePsychologyResult | null>(null);
  const [loadingPsych, setLoadingPsych] = useState<boolean>(true);
  const [psychRefreshTick, setPsychRefreshTick] = useState<number>(0);
  const psychForceNextRef = useRef<boolean>(false);

  const [quickFilter, setQuickFilter] = useState<string>(savedMyPageView.quickFilter || "");
  const [catalogSort, setCatalogSort] = useState<CatalogSortMode>(
    savedMyPageView.catalogSort === "rating" ||
      savedMyPageView.catalogSort === "newest" ||
      savedMyPageView.catalogSort === "az"
      ? savedMyPageView.catalogSort
      : "featured"
  );
  const [previewItem, setPreviewItem] = useState<MediaItem | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (search.section && search.section !== section) {
      setSection(search.section);
    }
  }, [search.section]);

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

  const refreshAllPersonalData = useCallback(() => {
    try {
      setSavedMyList(readStoredList(MY_LIST_STORAGE_KEY));
      setSavedFavorites(readStoredList(FAVORITES_STORAGE_KEY));

      // Deduplicate by show/movie so TV shows with multiple episodes appear once with exact next S/E
      const groupedHistory = Object.values(getWatchHistory()).sort(
        (a, b) => (b.lastWatchedAt || 0) - (a.lastWatchedAt || 0)
      );
      const mappedHistory: MediaItem[] = groupedHistory.map((show) => {
        const type = show.mediaType;
        const cleanId = show.showId;
        const imagePath = show.posterPath;
        const imageUrl = imagePath?.startsWith("http")
          ? imagePath
          : imagePath
            ? `https://image.tmdb.org/t/p/w500${imagePath}`
            : "/placeholder.png";
        const pct = calculateSeriesProgress(show);
        const isDone = pct >= 100;
        const nextEp = type === "tv" ? getNextUnwatchedEpisode(show) : null;

        return {
          id: `${type}-${cleanId}`,
          title: show.title || "Unknown Title",
          image: imageUrl,
          href: `/player?id=${cleanId}&type=${type}`,
          genre: nextEp && !isDone ? `TV • ${nextEp.label}` : type.toUpperCase(),
          mediaType: type,
          progressPercent: pct,
          confirmedCompleted: isDone,
          seasonNumber: nextEp ? nextEp.seasonNumber : 1,
          episodeNumber: nextEp ? nextEp.episodeNumber : 1,
          episodeLabel: nextEp ? nextEp.label : undefined,
        } as MediaItem & {
          progressPercent?: number;
          confirmedCompleted?: boolean;
          mediaType?: "movie" | "tv";
          seasonNumber?: number;
          episodeNumber?: number;
          episodeLabel?: string;
        };
      });

      setHistoryItems(mappedHistory);
      setDislikedTitles([...getDislikedTitles()]);
      const shelves = getCustomShelves();
      setCustomShelves(shelves);
      setActiveShelfId((prev) =>
        prev && shelves.some((s) => s.id === prev) ? prev : shelves[0]?.id || ""
      );

      setPinnedChannelIds(getFavoriteChannelIds());
      setAllLiveChannels(getVerifiedPlayableChannels({ respectKidsMode: true }));
      setEpgTick(Date.now());

      setAppTheme(getSavedTheme());
      setCardSize(getSavedCardSize());
      setUserAge(getSavedUserAge());
      setIsLowRam(getHardwareLimits().effectiveMode === "low");
      setReducedMotion(getReducedMotion());
      setLargeButtons(getLargeButtons());
      setClockFormat(getClockFormat());
      setKidsLocked(getKidsModeLocked());
      setRemoteBranding(getCachedBrandingConfig());
      setProfileMascot(getActiveMascotBadge());
      if (typeof window !== "undefined") {
        setProfileName(localStorage.getItem("rabtv_profile_name") || "Friend");
        setIsAdmin(localStorage.getItem("rabtv_is_admin") === "true");
      }

      // Instant 0ms local repopulation if user watched, started, or disliked a Featured title!
      setPsychBundle((prev) => (prev ? pruneExcludedFromPsychResult(prev) : prev));
      setPsychRefreshTick((t) => t + 1);
    } catch (err) {
      console.error("Failed refreshing My Page data:", err);
    }
  }, []);

  useEffect(() => {
    void syncLiveEpgGuide(false);
    refreshAllPersonalData();

    window.addEventListener("rabtv_catalog_updated", refreshAllPersonalData);
    window.addEventListener("rabtv_watch_history_updated", refreshAllPersonalData);
    window.addEventListener("rabtv_disliked_updated", refreshAllPersonalData);
    window.addEventListener("rabtv_settings_updated", refreshAllPersonalData);
    window.addEventListener("rabtv_ram_mode_updated", refreshAllPersonalData);
    window.addEventListener("rabtv_broken_links_updated", refreshAllPersonalData);
    window.addEventListener(CUSTOM_SHELVES_EVENT, refreshAllPersonalData);
    window.addEventListener(MASCOT_UPDATED_EVENT, refreshAllPersonalData);
    window.addEventListener(PROFILES_UPDATED_EVENT, refreshAllPersonalData);
    window.addEventListener(ADMIN_STORE_UPDATED_EVENT, refreshAllPersonalData);
    window.addEventListener(LIVE_CATALOG_UPDATED_EVENT, refreshAllPersonalData);
    window.addEventListener(LIVE_EPG_UPDATED_EVENT, refreshAllPersonalData);

    return () => {
      window.removeEventListener("rabtv_catalog_updated", refreshAllPersonalData);
      window.removeEventListener("rabtv_watch_history_updated", refreshAllPersonalData);
      window.removeEventListener("rabtv_disliked_updated", refreshAllPersonalData);
      window.removeEventListener("rabtv_settings_updated", refreshAllPersonalData);
      window.removeEventListener("rabtv_ram_mode_updated", refreshAllPersonalData);
      window.removeEventListener("rabtv_broken_links_updated", refreshAllPersonalData);
      window.removeEventListener(CUSTOM_SHELVES_EVENT, refreshAllPersonalData);
      window.removeEventListener(MASCOT_UPDATED_EVENT, refreshAllPersonalData);
      window.removeEventListener(PROFILES_UPDATED_EVENT, refreshAllPersonalData);
      window.removeEventListener(ADMIN_STORE_UPDATED_EVENT, refreshAllPersonalData);
      window.removeEventListener(LIVE_CATALOG_UPDATED_EVENT, refreshAllPersonalData);
      window.removeEventListener(LIVE_EPG_UPDATED_EVENT, refreshAllPersonalData);
    };
  }, [refreshAllPersonalData]);

  // Run Deep Psychographic Taste Engine whenever user's history/favorites/watchlist/shelves/dislikes change!
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const force = psychForceNextRef.current;
    psychForceNextRef.current = false;

    if (!psychBundle || force) {
      setLoadingPsych(true);
    }

    void buildMyPagePsychologyBundle({
      forceRefresh: force,
      signal: controller.signal,
    })
      .then((res) => {
        if (!active || controller.signal.aborted) return;
        setPsychBundle(pruneExcludedFromPsychResult(res));
      })
      .catch(() => {
        // non-fatal
      })
      .finally(() => {
        if (active && !controller.signal.aborted) {
          setLoadingPsych(false);
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [psychRefreshTick]);

  // Persist My Page section/shelf/filter/sort in sessionStorage so Back from /details lands right where you left off!
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      sessionStorage.setItem(
        MY_PAGE_VIEW_STATE_KEY,
        JSON.stringify({ section, activeShelfId, catalogSort, quickFilter })
      );
    } catch {
      // ignore
    }
  }, [section, activeShelfId, catalogSort, quickFilter]);

  // Restore exact vertical scroll position when returning to /my-page via Back
  useEffect(() => {
    if (loadingPsych || restoredScrollDoneRef.current) return;
    if (!isBackRestorePending()) return;
    const savedY = getSavedRouteScrollPosition("/my-page");
    restoredScrollDoneRef.current = true;
    clearBackRestorePending();
    if (savedY > 40) {
      const rafId = window.requestAnimationFrame(() => {
        window.scrollTo({ top: savedY, behavior: "auto" });
      });
      return () => window.cancelAnimationFrame(rafId);
    }
  }, [loadingPsych]);

  const visibleNavTabs = useMemo(() => {
    return navTabs.filter((tab) => {
      if (tab === "Movie Club" && remoteBranding.movieClubEnabled === false) return false;
      if (tab === "Live TV & Sports" && remoteBranding.liveTvEnabled === false) return false;
      return true;
    });
  }, [remoteBranding.movieClubEnabled, remoteBranding.liveTvEnabled]);

  // Show saved page badges (e.g. P4) on Home/Movies/TV puzzle tabs while viewing My Page
  const savedPageByTab = useMemo(() => {
    const store = readSavedIndexViewState();
    return Object.fromEntries(
      visibleNavTabs.map((t) => [t, store.tabs?.[t]?.page])
    );
  }, [visibleNavTabs]);

  const handleManualPsychRefresh = useCallback(() => {
    tapClick();
    psychForceNextRef.current = true;
    setPsychRefreshTick((t) => t + 1);
    flashToast("🧠 Recalculating your Taste DNA & loading fresh picks...");
  }, [flashToast, tapClick]);

  // Build Hero Carousel slides strictly from Movies & TV ONLY — ZERO sports ever!
  const psychHeroSlides = useMemo<HeroCarouselSlide[]>(() => {
    if (!psychBundle || psychBundle.featured.length === 0) return [];
    return psychBundle.featured.map((item) => ({
      kind: "media" as const,
      key: `psych-${item.id}`,
      item,
    }));
  }, [psychBundle]);

  const suggestedItems = useMemo<MediaItem[]>(
    () => psychBundle?.suggested || [],
    [psychBundle]
  );

  const handlePuzzleNavSelect = useCallback(
    (tab: NavTab) => {
      tapClick();
      if (tab === "My List") return;
      if (tab === "Live TV & Sports") {
        navigate({ to: "/live-tv" });
        return;
      }
      if (tab === "Movie Club") {
        navigate({ to: "/community" as any });
        return;
      }
      if (tab === "Home") {
        navigate({ to: "/", search: { tab: "Home" } });
        return;
      }
      navigate({ to: "/", search: { tab } });
    },
    [navigate, tapClick]
  );

  const myListIdSet = useMemo(
    () => new Set(savedMyList.map((x) => String(x.id).replace(/^(movie|tv)-/i, ""))),
    [savedMyList]
  );
  const favIdSet = useMemo(
    () => new Set(savedFavorites.map((x) => String(x.id).replace(/^(movie|tv)-/i, ""))),
    [savedFavorites]
  );

  const inProgressHistory = useMemo(
    () =>
      historyItems.filter(
        (i: any) => !i.confirmedCompleted && (i.progressPercent ?? 0) < 100
      ),
    [historyItems]
  );

  const completedHistoryItems = useMemo(
    () =>
      historyItems.filter(
        (i: any) => i.confirmedCompleted || (i.progressPercent ?? 0) >= 100
      ),
    [historyItems]
  );

  const completedHistoryCount = completedHistoryItems.length;

  const watchedIdSet = useMemo(
    () =>
      new Set(
        completedHistoryItems.map((i) =>
          String(i.id)
            .replace(/^(movie|tv)-/i, "")
            .replace(/-s\d+-e\d+$/i, "")
        )
      ),
    [completedHistoryItems]
  );

  const pinnedChannels = useMemo(() => {
    if (!pinnedChannelIds.length) return [];
    const byId = new Map<string, LiveChannel>();
    for (const ch of allLiveChannels) {
      byId.set(String(ch.channelId), ch);
    }
    return pinnedChannelIds
      .map((id) => byId.get(String(id)))
      .filter((ch): ch is LiveChannel => Boolean(ch));
  }, [pinnedChannelIds, allLiveChannels]);

  const activeShelf = useMemo(
    () => customShelves.find((s) => s.id === activeShelfId) || customShelves[0] || null,
    [customShelves, activeShelfId]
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

  const handleNoopSportReplay = useCallback(() => {}, []);

  const handleCardSizeSwitch = useCallback(
    (sz: CardSize) => {
      tapClick();
      saveCardSize(sz);
      setCardSize(sz);
      window.dispatchEvent(new Event("rabtv_settings_updated"));
    },
    [tapClick]
  );

  const handleCreateShelfSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = (newShelfInputRef.current?.value || "").trim();
    if (!name) return;
    tapClick();
    const res = createCustomShelf(name, newShelfIcon);
    if (!res.ok || !res.shelf) {
      flashToast(res.error || "Could not create shelf.");
      return;
    }
    if (newShelfInputRef.current) {
      newShelfInputRef.current.value = "";
      newShelfInputRef.current.blur();
    }
    const nextShelves = getCustomShelves();
    setCustomShelves(nextShelves);
    setActiveShelfId(res.shelf.id);
    flashToast(`📚 Created shelf "${res.shelf.name}"!`);
  };

  const handleToggleWatchedItem = useCallback(
    (item: MediaItem) => {
      tapClick();
      const details = getDetailsSearch(item);
      const currentlyWatched = isTitleWatched(details.id);
      const nextWatched = !currentlyWatched;
      const anyItem = item as any;
      setTitleWatchedStatus(
        {
          id: `${details.type}-${details.id}`,
          mediaId: details.id,
          title: item.title,
          mediaType: details.type,
          posterPath: item.image || null,
          seasonNumber: anyItem.seasonNumber,
          episodeNumber: anyItem.episodeNumber,
        },
        nextWatched
      );
      flashToast(
        nextWatched
          ? `✓ Marked "${item.title}" as Watched!`
          : `Moved "${item.title}" back to In Progress.`
      );
    },
    [flashToast, tapClick]
  );

  const handleDislikeItem = useCallback(
    (item: MediaItem) => {
      tapClick();
      const details = getDetailsSearch(item);
      dislikeTitle({
        id: details.id,
        title: item.title,
        mediaType: details.type,
        posterPath: item.image || null,
      });
      flashToast(`👎 Hidden "${item.title}" from all catalogs. Manage in Disliked tab.`);
    },
    [flashToast, tapClick]
  );

  const handleRestoreDislikedItem = useCallback(
    (item: DislikedTitle) => {
      tapClick();
      removeDislikedTitle(item.id);
      flashToast(`↺ Restored "${item.title || "Title"}" back to all catalogs!`);
    },
    [flashToast, tapClick]
  );

  const handleRestoreAllDisliked = useCallback(() => {
    tapClick();
    clearWatchHistoryScope("disliked");
    flashToast("↺ Restored all disliked titles back to catalogs!");
  }, [flashToast, tapClick]);

  const handleRemoveFromActiveShelf = useCallback(
    (item: MediaItem) => {
      if (!activeShelf) return;
      tapClick();
      const cleanId = String(item.id).replace(/^(movie|tv)-/i, "");
      toggleItemInShelf(activeShelf.id, {
        id: item.id,
        mediaId: cleanId,
        title: item.title,
        description: item.description || "",
        image: item.image || "",
        href: item.href || `/details?id=${cleanId}&type=${item.mediaType || "movie"}`,
        genre: item.genre || "Entertainment",
        year: item.year,
        rating: item.rating,
        mediaType: item.mediaType === "tv" ? "tv" : "movie",
      });
      setCustomShelves(getCustomShelves());
      flashToast(`Removed "${item.title}" from "${activeShelf.name}".`);
    },
    [activeShelf, flashToast, tapClick]
  );

  const handleRemoveCardFromCurrentSection = useCallback(
    (item: MediaItem) => {
      tapClick();
      const details = getDetailsSearch(item);
      if (section === "shelves" && activeShelf) {
        handleRemoveFromActiveShelf(item);
        return;
      }
      if (section === "watchlist") {
        const res = toggleItemInStorageList(MY_LIST_STORAGE_KEY, item);
        setSavedMyList(res.list);
        flashToast(`Removed "${item.title}" from Watch Later.`);
        return;
      }
      if (section === "favorites") {
        const res = toggleItemInStorageList(FAVORITES_STORAGE_KEY, item);
        setSavedFavorites(res.list);
        flashToast(`Removed "${item.title}" from Favorites.`);
        return;
      }
      if (section === "in_progress" || section === "watched") {
        removeFromWatchHistory(details.id);
        flashToast(`Removed "${item.title}" from Watch History.`);
        return;
      }
      // On "all": remove from Watch History, Watch Later & Favorites cleanly
      removeFromWatchHistory(details.id);
      if (myListIdSet.has(details.id)) {
        const res = toggleItemInStorageList(MY_LIST_STORAGE_KEY, item);
        setSavedMyList(res.list);
      }
      if (favIdSet.has(details.id)) {
        const res = toggleItemInStorageList(FAVORITES_STORAGE_KEY, item);
        setSavedFavorites(res.list);
      }
      flashToast(`Removed "${item.title}" from My Page.`);
    },
    [
      section,
      activeShelf,
      handleRemoveFromActiveShelf,
      myListIdSet,
      favIdSet,
      flashToast,
      tapClick,
    ]
  );

  const handleUnpinChannel = useCallback(
    (channelId: string, title: string) => {
      tapClick();
      const res = toggleFavoriteChannel(channelId);
      setPinnedChannelIds(res.favorites);
      flashToast(`Unpinned "${title}" from My Page.`);
    },
    [flashToast, tapClick]
  );

  const dedupeAndFilter = useCallback(
    (rawList: MediaItem[]) => {
      const map = new Map<string, MediaItem>();
      const q = quickFilter.trim().toLowerCase();

      for (const item of rawList) {
        if (!item) continue;
        if (isTitleDisliked(item.id) || isTitleBroken(item.id)) continue;
        if (!isAllowedForAge((item as any).certification, item.genre, userAge)) continue;

        if (q) {
          const hay = `${item.title || ""} ${item.genre || ""} ${item.year || ""}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }

        const normalizedTitle = (item.title ?? "").trim().toLowerCase();
        const uniqueKey = normalizedTitle || String(item.id);
        if (!map.has(uniqueKey)) map.set(uniqueKey, item);
      }

      const list = Array.from(map.values());
      if (catalogSort === "rating") {
        return [...list].sort(
          (a, b) => parseFloat(b.rating || "0") - parseFloat(a.rating || "0")
        );
      }
      if (catalogSort === "newest") {
        return [...list].sort(
          (a, b) => parseInt(b.year || "0", 10) - parseInt(a.year || "0", 10)
        );
      }
      if (catalogSort === "az") {
        return [...list].sort((a, b) => a.title.localeCompare(b.title));
      }
      return list;
    },
    [quickFilter, catalogSort, userAge]
  );

  const allSavedCombined = useMemo(
    () => dedupeAndFilter([...savedFavorites, ...savedMyList, ...inProgressHistory]),
    [savedFavorites, savedMyList, inProgressHistory, dedupeAndFilter]
  );

  const displayedItems = useMemo(() => {
    if (section === "watchlist") return dedupeAndFilter(savedMyList);
    if (section === "favorites") return dedupeAndFilter(savedFavorites);
    if (section === "in_progress") return dedupeAndFilter(inProgressHistory);
    if (section === "watched") return dedupeAndFilter(completedHistoryItems);
    if (section === "shelves") {
      if (!activeShelf) return [];
      const mapped: MediaItem[] = activeShelf.items.map((si: any) => ({
        id: String(si.id),
        title: String(si.title || "Untitled"),
        description: String(si.description || ""),
        image: String(si.image || ""),
        href: String(si.href || `/details?id=${si.mediaId}&type=${si.mediaType || "movie"}`),
        genre: String(si.genre || "SHELF"),
        year: si.year,
        rating: si.rating,
        mediaType: si.mediaType === "tv" ? "tv" : "movie",
      }));
      return dedupeAndFilter(mapped);
    }
    return allSavedCombined;
  }, [
    section,
    savedMyList,
    savedFavorites,
    inProgressHistory,
    completedHistoryItems,
    activeShelf,
    allSavedCombined,
    dedupeAndFilter,
  ]);

  const filteredDislikedItems = useMemo(() => {
    const q = quickFilter.trim().toLowerCase();
    return dislikedTitles.filter((d) =>
      q ? `${d.title || ""} ${d.mediaType || ""}`.toLowerCase().includes(q) : true
    );
  }, [dislikedTitles, quickFilter]);

  const gridColsClass = useMemo(() => {
    if (cardSize === "small") return "rabtv-idx-grid rabtv-idx-grid--small";
    if (cardSize === "medium") return "rabtv-idx-grid rabtv-idx-grid--medium";
    return "rabtv-idx-grid rabtv-idx-grid--large";
  }, [cardSize]);

  const themeStyles = useMemo(() => getIndexThemeStyles(appTheme), [appTheme]);

  const sectionTabs = useMemo(
    () => [
      { id: "all", label: `All Saved (${allSavedCombined.length})`, icon: "✨" },
      { id: "in_progress", label: `In Progress (${inProgressHistory.length})`, icon: "⏳" },
      { id: "watched", label: `Watched (${completedHistoryCount})`, icon: "✓" },
      { id: "watchlist", label: `Watch Later (${savedMyList.length})`, icon: "🔖" },
      { id: "favorites", label: `Favorites (${savedFavorites.length})`, icon: "⭐" },
      { id: "shelves", label: `Shelves (${customShelves.length})`, icon: "📚" },
      { id: "disliked", label: `Disliked (${dislikedTitles.length})`, icon: "👎" },
      ...(remoteBranding.liveTvEnabled !== false
        ? [{ id: "channels", label: `Channels (${pinnedChannels.length})`, icon: "📡" }]
        : []),
    ],
    [
      allSavedCombined.length,
      inProgressHistory.length,
      completedHistoryCount,
      savedMyList.length,
      savedFavorites.length,
      customShelves.length,
      dislikedTitles.length,
      pinnedChannels.length,
      remoteBranding.liveTvEnabled,
    ]
  );

  const sectionHeading =
    section === "in_progress"
      ? "⏳ Continue Watching"
      : section === "watched"
        ? "✓ Watched Titles"
        : section === "watchlist"
          ? "🔖 Watch Later"
          : section === "favorites"
            ? "⭐ Favorites"
            : section === "shelves"
              ? activeShelf
                ? `${activeShelf.icon} ${activeShelf.name}`
                : "📚 Custom Shelves"
              : section === "disliked"
                ? "👎 Disliked / Hidden Titles"
                : section === "channels"
                  ? "📡 Pinned Live TV Channels"
                  : "⭐ My Page — All Saved";

  const psychProfile = psychBundle?.profile || null;

  return (
    <main
      className={`min-h-screen w-full max-w-full overflow-x-clip box-border ${themeStyles.bg} text-slate-100 transition-colors duration-300 pb-36 relative`}
    >
      <AppWallpaper />
      <div className="relative z-10 w-full box-border">
        {/* Top Interlocking Puzzle Navigation Bar — "My Page" Active */}
        <nav aria-label="Main Categories" className="mb-2 sm:mb-3 mt-1 px-1.5 sm:px-4">
          <div className="mx-auto flex max-w-7xl items-center justify-center text-center">
            <PuzzleNavBar
              tabs={visibleNavTabs}
              activeTab="My List"
              onSelect={handlePuzzleNavSelect}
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
          {/* ====================================================================
              MY PAGE PSYCHOGRAPHIC FEATURED CAROUSEL (100% Movies & TV ONLY — ZERO SPORTS!)
              - Mind-reading taste engine combining watched, in-progress, favorites,
                watch later, custom shelves, disliked anti-taste, cast, directors,
                studios, keywords, budget scale, era & ratings.
              - Movie vs TV ratio automatically mirrors what you actually watch!
              - Auto-repopulates immediately whenever you watch or dislike a title!
              ==================================================================== */}
          <div className="w-full space-y-3">
            <HeroCarousel
              carouselSlides={psychHeroSlides}
              activeTab="My List"
              moodPreset="none"
              loading={loadingPsych}
              error={null}
              isLowRam={isLowRam}
              reducedMotion={reducedMotion}
              largeButtons={largeButtons}
              themeStyles={themeStyles}
              myListIdSet={myListIdSet}
              directToPlayer={true}
              onOpenQuickPreview={handleOpenQuickPreview}
              onQuickToggleList={handleQuickToggleList}
              onOpenSportReplay={handleNoopSportReplay}
            />

            {/* Compact Live Taste DNA Bar — Shows Dynamic Movie/TV Ratio & Psychographic Signals */}
            {psychProfile && (
              <div
                className={`w-full rounded-2xl border ${themeStyles.borderGlow} bg-black/78 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5`}
              >
                <div className="flex flex-wrap items-center gap-1.5 min-w-0 text-left">
                  <span
                    className={`rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${themeStyles.accentText}`}
                  >
                    🧠 Taste DNA
                  </span>
                  <span className="rounded-full bg-black/80 border border-white/15 px-2.5 py-0.5 text-[10px] font-extrabold text-white tabular-nums">
                    {psychProfile.moviePct === 100
                      ? "🎬 100% Movies"
                      : psychProfile.tvPct === 100
                        ? "📺 100% TV Shows"
                        : `🎬 ${psychProfile.moviePct}% Movies • 📺 ${psychProfile.tvPct}% TV`}
                  </span>
                  <span className="rounded-full bg-black/80 border border-white/15 px-2.5 py-0.5 text-[10px] font-bold text-zinc-200">
                    {psychProfile.eraLabel}
                  </span>
                  {psychProfile.budgetStyleLabel !== "Balanced Scale" && (
                    <span className="rounded-full bg-black/80 border border-white/15 px-2.5 py-0.5 text-[10px] font-bold text-zinc-200">
                      {psychProfile.budgetStyleLabel}
                    </span>
                  )}
                  <span className="rounded-full bg-black/80 border border-yellow-400/35 px-2.5 py-0.5 text-[10px] font-bold text-yellow-300 tabular-nums">
                    ⭐ {psychProfile.ratingSweetSpot}+ Sweet Spot
                  </span>
                  {psychProfile.topGenres.slice(0, 2).map((g) => (
                    <span
                      key={g}
                      className="rounded-full bg-white/8 border border-white/12 px-2 py-0.5 text-[10px] font-bold text-zinc-200"
                    >
                      {g}
                    </span>
                  ))}
                  {psychProfile.topActors[0] && (
                    <span className="hidden md:inline-block rounded-full bg-white/8 border border-white/12 px-2 py-0.5 text-[10px] font-bold text-zinc-300">
                      🎭 {psychProfile.topActors[0]}
                    </span>
                  )}
                  {psychProfile.topStudios[0] && (
                    <span className="hidden lg:inline-block rounded-full bg-white/8 border border-white/12 px-2 py-0.5 text-[10px] font-bold text-zinc-300">
                      🏢 {psychProfile.topStudios[0]}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={loadingPsych}
                  onClick={handleManualPsychRefresh}
                  title="Recalculate your Taste DNA and pull brand-new unwatched recommendations"
                  className={`shrink-0 self-start sm:self-center rounded-xl px-3 py-1.5 text-[11px] font-black text-white cursor-pointer disabled:opacity-50 transition hover:scale-[1.02] ${themeStyles.btnActive}`}
                >
                  {loadingPsych ? "🧠 Thinking..." : "🔄 Fresh Picks"}
                </button>
              </div>
            )}
          </div>

          {/* PERSONAL PROFILE & STATS HEADER PANEL (Theme-Shifted RABBiT TV Panel) */}
          <section
            aria-label="My Profile Summary"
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

            <div className="relative z-10 flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0 text-left">
                  <div className="h-14 w-14 sm:h-16 sm:w-16 shrink-0 rounded-full border-2 border-white/25 bg-black/80 overflow-hidden flex items-center justify-center shadow-xl">
                    <MascotAvatar
                      mascot={profileMascot}
                      size="md"
                      rounded="full"
                      className="!w-full !h-full !border-0 !bg-transparent"
                      alt={profileName}
                    />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`text-[10px] font-black uppercase tracking-widest ${themeStyles.accentText}`}
                      >
                        ★ My Page
                      </span>
                      {isAdmin && (
                        <span className="rounded-full bg-amber-500/20 border border-amber-400/50 px-2 py-0.5 text-[9.5px] font-black text-amber-200">
                          👑 Admin
                        </span>
                      )}
                      {kidsLocked && (
                        <span className="rounded-full bg-emerald-500/20 border border-emerald-400/50 px-2 py-0.5 text-[9.5px] font-black text-emerald-200">
                          🧒 Kids Safe
                        </span>
                      )}
                    </div>
                    <h1 className="text-lg sm:text-2xl font-black text-white leading-snug break-words">
                      {getPersonalizedGreeting(profileName)}
                    </h1>
                    <p className="text-[11px] sm:text-xs text-zinc-300">
                      Your saved movies, shows, custom shelves &amp; pinned channels in one clean hub.
                    </p>
                  </div>
                </div>

                {/* Quick Utility Links */}
                <div className="flex items-center flex-wrap gap-2 shrink-0">
                  <Link
                    to="/watch-history"
                    className={`rabtv-idx-pill-btn rounded-xl px-3.5 ${
                      largeButtons ? "py-2.5 text-xs" : "py-2 text-[11px]"
                    } font-black text-white`}
                  >
                    <span
                      className="rabtv-idx-pill-btn-bg"
                      aria-hidden="true"
                      style={{ backgroundImage: `url(${IMG_IDX_PILL_INACTIVE})` }}
                    />
                    <span className="rabtv-idx-pill-btn-scrim" aria-hidden="true" />
                    <span className="relative z-10 whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                      🕒 Full History ({historyItems.length})
                    </span>
                  </Link>

                  {platformCaps.showHouseholdProfileSwitcher && (
                    <button
                      type="button"
                      onClick={() => {
                        tapClick();
                        window.dispatchEvent(new Event(OPEN_PROFILE_SWITCHER_EVENT));
                      }}
                      className={`rabtv-idx-pill-btn rounded-xl px-3.5 ${
                        largeButtons ? "py-2.5 text-xs" : "py-2 text-[11px]"
                      } font-black text-white cursor-pointer`}
                    >
                      <span
                        className="rabtv-idx-pill-btn-bg"
                        aria-hidden="true"
                        style={{ backgroundImage: `url(${IMG_IDX_PILL_ACTIVE})` }}
                      />
                      <span className="rabtv-idx-pill-btn-scrim" aria-hidden="true" />
                      <span className="relative z-10 whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                        👥 Switch Profile
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* Clean 4-Stat Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    tapClick();
                    setSection("in_progress");
                  }}
                  className={`rounded-2xl border ${themeStyles.borderGlow} bg-black/75 hover:bg-black/90 px-3 py-2.5 text-left transition cursor-pointer`}
                >
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    ⏳ In Progress
                  </span>
                  <span className="text-lg font-black text-white tabular-nums">
                    {inProgressHistory.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    tapClick();
                    setSection("watchlist");
                  }}
                  className={`rounded-2xl border ${themeStyles.borderGlow} bg-black/75 hover:bg-black/90 px-3 py-2.5 text-left transition cursor-pointer`}
                >
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    🔖 Watch Later
                  </span>
                  <span className="text-lg font-black text-white tabular-nums">
                    {savedMyList.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    tapClick();
                    setSection("favorites");
                  }}
                  className={`rounded-2xl border ${themeStyles.borderGlow} bg-black/75 hover:bg-black/90 px-3 py-2.5 text-left transition cursor-pointer`}
                >
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    ⭐ Favorites
                  </span>
                  <span className="text-lg font-black text-white tabular-nums">
                    {savedFavorites.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    tapClick();
                    setSection("watched");
                  }}
                  className={`rounded-2xl border ${themeStyles.borderGlow} bg-black/75 hover:bg-black/90 px-3 py-2.5 text-left transition cursor-pointer`}
                >
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    ✓ Watched / Hidden
                  </span>
                  <span className="text-lg font-black text-white tabular-nums">
                    {completedHistoryCount}{" "}
                    <span className="text-xs text-zinc-400">/ {dislikedTitles.length} 👎</span>
                  </span>
                </button>
              </div>

              {/* Theme-Synced Divider */}
              <div
                className="w-full h-px opacity-60"
                style={{ background: "var(--idx-border-subtle)" }}
                aria-hidden="true"
              />

              {/* Section Filter Tabs (Zero Static Colors!) */}
              <div className="flex justify-center w-full">
                <ArmoredTabBar
                  options={sectionTabs}
                  activeId={section}
                  onSelect={(id) => {
                    tapClick();
                    setSection(id as MyPageSection);
                  }}
                  variant="sub"
                  ariaLabel="My Page Sections"
                  maxWidthClass="max-w-5xl"
                />
              </div>
            </div>
          </section>

          {/* SECTION VIEW: DISLIKED / HIDDEN TITLES (RESTORE TO CATALOGS) */}
          {section === "disliked" ? (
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

              <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 px-2 sm:px-6">
                <div className="text-left">
                  <h2 className="text-base sm:text-xl font-black text-white">
                    👎 Disliked / Hidden Titles ({filteredDislikedItems.length})
                  </h2>
                  <p className="text-[11px] text-zinc-300">
                    These titles are hidden from every catalog across RABBiT TV. Tap Restore to bring any title back.
                  </p>
                </div>
                {dislikedTitles.length > 0 && (
                  <button
                    type="button"
                    onClick={handleRestoreAllDisliked}
                    className={`rounded-xl px-3.5 py-2 text-xs font-black text-white cursor-pointer ${themeStyles.btnActive}`}
                  >
                    ↺ Restore All ({dislikedTitles.length})
                  </button>
                )}
              </div>

              {filteredDislikedItems.length > 0 ? (
                <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {filteredDislikedItems.map((item) => {
                    const imgPath = item.posterPath;
                    const posterUrl = imgPath?.startsWith("http")
                      ? imgPath
                      : imgPath
                        ? `https://image.tmdb.org/t/p/w342${imgPath}`
                        : null;
                    return (
                      <div
                        key={`mp-dis-${item.id}`}
                        className={`rounded-2xl border ${themeStyles.borderGlow} bg-black/84 p-3 flex items-center justify-between gap-3`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1 text-left">
                          <div className="h-16 w-11 shrink-0 rounded-lg overflow-hidden bg-zinc-900 border border-white/15 flex items-center justify-center">
                            {posterUrl ? (
                              <img
                                src={posterUrl}
                                alt={item.title || "Hidden title"}
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <span className="text-sm">👎</span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <span className="inline-block rounded-full bg-red-950/80 border border-red-500/40 px-2 py-0.5 text-[9px] font-black uppercase text-red-200">
                              {item.mediaType || "Media"}
                            </span>
                            <p className="text-xs sm:text-sm font-black text-white truncate">
                              {item.title || "Untitled"}
                            </p>
                            <p className="text-[10px] text-zinc-400">
                              Hidden across all catalogs
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRestoreDislikedItem(item)}
                          className="shrink-0 rounded-xl border border-emerald-400/50 bg-emerald-950/75 hover:bg-emerald-700 px-3 py-2 text-[11px] font-black text-emerald-100 hover:text-white cursor-pointer transition"
                        >
                          ↺ Remove Dislike
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div
                  className={`relative z-10 rounded-2xl bg-gradient-to-r ${themeStyles.cardGradient} border ${themeStyles.borderGlow} p-6 text-center space-y-2`}
                >
                  <p className="text-sm text-slate-200">
                    No disliked titles yet. Tapping 👎 on any card hides it from every catalog and lists it here so you can undo it anytime.
                  </p>
                </div>
              )}
            </section>
          ) : section === "channels" ? (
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

              <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 px-2 sm:px-6">
                <h2 className="text-base sm:text-xl font-black text-white">
                  📡 Pinned Live TV Channels ({pinnedChannels.length})
                </h2>
                <Link
                  to="/live-tv"
                  className={`rounded-xl px-3.5 py-2 text-xs font-black text-white ${themeStyles.btnActive}`}
                >
                  Browse Full Guide →
                </Link>
              </div>

              {pinnedChannels.length > 0 ? (
                <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {pinnedChannels.map((ch) => {
                    const guide = getChannelNowNext(ch, epgTick);
                    const endsStr = formatEndsAtLabel(guide.now, clockFormat);
                    return (
                      <div
                        key={ch.channelId}
                        className={`rounded-2xl border ${themeStyles.borderGlow} bg-black/82 p-3 flex items-center justify-between gap-3`}
                      >
                        <Link
                          to="/live-player"
                          search={{
                            url: ch.streamUrl || ch.url,
                            title: ch.displayTitle || ch.title,
                            logo: ch.logo || "",
                            channelId: ch.channelId,
                          }}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left"
                        >
                          <div className="h-12 w-14 shrink-0 rounded-xl bg-black border border-white/15 p-1.5 flex items-center justify-center overflow-hidden">
                            {ch.logo ? (
                              <img
                                src={ch.logo}
                                alt={ch.displayTitle || ch.title}
                                loading="lazy"
                                className="max-h-full max-w-full object-contain"
                              />
                            ) : (
                              <span className="text-[10px] font-black text-emerald-300">
                                LIVE
                              </span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs sm:text-sm font-black text-white truncate">
                              {ch.displayTitle || ch.title}
                            </p>
                            <p className="text-[11px] text-zinc-300 truncate">
                              {guide.now?.title || ch.category || "Live Broadcast"}
                            </p>
                            {endsStr && (
                              <p className="text-[10px] text-zinc-400 tabular-nums">
                                {endsStr}
                              </p>
                            )}
                          </div>
                        </Link>
                        <button
                          type="button"
                          onClick={() =>
                            handleUnpinChannel(
                              ch.channelId,
                              ch.displayTitle || ch.title
                            )
                          }
                          title="Unpin channel"
                          aria-label={`Unpin ${ch.displayTitle || ch.title}`}
                          className="h-8 w-8 shrink-0 rounded-xl border border-white/20 bg-white/10 hover:bg-red-600/80 text-xs font-black text-white cursor-pointer flex items-center justify-center"
                        >
                          ✕
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div
                  className={`relative z-10 rounded-2xl bg-gradient-to-r ${themeStyles.cardGradient} border ${themeStyles.borderGlow} p-6 text-center space-y-3`}
                >
                  <p className="text-sm text-slate-200">
                    You haven&apos;t pinned any Live TV channels yet. Tap ★ on any channel in Live TV to pin it right here!
                  </p>
                  <Link
                    to="/live-tv"
                    className={`inline-block rounded-xl px-4 py-2 text-xs font-black text-white ${themeStyles.btnActive}`}
                  >
                    📡 Open Live TV Guide
                  </Link>
                </div>
              )}
            </section>
          ) : (
            /* MAIN SAVED CATALOG VAULT (All / In Progress / Watch Later / Favorites / Custom Shelves) */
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

              {/* Custom Shelves Selector + Quick Creator when on Shelves section */}
              {section === "shelves" && (
                <div className="relative z-10 space-y-3 rounded-2xl border border-white/15 bg-black/75 p-3.5 sm:p-4">
                  {customShelves.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      {customShelves.map((shelf) => {
                        const isSel = activeShelf?.id === shelf.id;
                        return (
                          <button
                            key={shelf.id}
                            type="button"
                            onClick={() => {
                              tapClick();
                              setActiveShelfId(shelf.id);
                            }}
                            className={`rounded-xl border px-3 py-1.5 text-xs font-black transition cursor-pointer ${
                              isSel
                                ? `${themeStyles.btnActive} border-transparent`
                                : "bg-black/80 border-white/20 text-zinc-200 hover:border-white/45"
                            }`}
                          >
                            {shelf.icon} {shelf.name} ({shelf.items.length})
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <form
                    onSubmit={handleCreateShelfSubmit}
                    className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                  >
                    <div className="flex items-center gap-1 overflow-x-auto scrollbar-none pb-0.5">
                      {SHELF_ICON_PRESETS.slice(0, 8).map((ic) => (
                        <button
                          key={ic}
                          type="button"
                          onClick={() => setNewShelfIcon(ic)}
                          className={`h-8 w-8 shrink-0 rounded-lg border text-sm flex items-center justify-center cursor-pointer ${
                            newShelfIcon === ic
                              ? `${themeStyles.btnActive} border-transparent`
                              : "bg-black/75 border-white/15"
                          }`}
                        >
                          {ic}
                        </button>
                      ))}
                    </div>
                    <input
                      ref={newShelfInputRef}
                      type="text"
                      dir="ltr"
                      maxLength={36}
                      placeholder="New shelf name (e.g. Weekend Marathons)..."
                      style={{ direction: "ltr", unicodeBidi: "plaintext", textAlign: "left" }}
                      className="flex-1 min-w-0 h-9 rounded-xl border border-white/20 bg-black/85 px-3 text-xs font-bold text-white placeholder-zinc-400 focus:outline-none focus:border-white/50"
                    />
                    <button
                      type="submit"
                      className={`h-9 rounded-xl px-4 text-xs font-black text-white shrink-0 cursor-pointer ${themeStyles.btnActive}`}
                    >
                      + Create Shelf
                    </button>
                  </form>
                </div>
              )}

              {/* Catalog Header + S/M/L Density + Search + Sort */}
              <div className="relative z-10 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 px-2 sm:px-8">
                  <div className="flex items-baseline gap-2 flex-wrap text-left min-w-0">
                    <h2 className="text-base sm:text-xl font-black text-white truncate">
                      {sectionHeading}
                    </h2>
                    <span
                      className={`text-xs font-extrabold whitespace-nowrap ${themeStyles.accentText}`}
                    >
                      ({displayedItems.length} titles)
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

                {/* Filter Input + Sort Dropdown */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full">
                  <div className="relative flex-1 min-w-0">
                    <input
                      type="search"
                      dir="ltr"
                      value={quickFilter}
                      onChange={(e) => setQuickFilter(e.target.value)}
                      placeholder="Filter your saved titles..."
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
                    aria-label="Sort saved titles"
                    className="h-9 sm:w-44 shrink-0 rounded-xl border border-white/15 bg-black/85 px-3 text-xs font-extrabold text-white focus:outline-none cursor-pointer"
                  >
                    <option value="featured" className="bg-zinc-950 text-white">
                      Sort: Recently Saved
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

              {/* Continue Watching Progress Cards — Direct-to-Player + Watched / Remove / Dislike Controls */}
              {section === "in_progress" && displayedItems.length > 0 ? (
                <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {displayedItems.map((h: any) => {
                    const pct = Math.max(4, Math.min(99, Number(h.progressPercent) || 12));
                    const playerSearch = getPlayerSearch(h);
                    return (
                      <div
                        key={`mp-cw-${h.id}`}
                        className={`group rounded-2xl border ${themeStyles.borderGlow} bg-black/85 overflow-hidden shadow-xl transition hover:-translate-y-0.5 flex flex-col gap-2.5 p-2.5`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Link
                            to="/player"
                            search={playerSearch as any}
                            onClick={() => bgAudio.pause()}
                            className="relative h-24 w-16 shrink-0 rounded-xl overflow-hidden bg-black focus:outline-none"
                            title={`Play ${h.title}`}
                          >
                            <img
                              src={h.image}
                              alt={h.title}
                              loading="lazy"
                              decoding="async"
                              className="h-full w-full object-cover"
                            />
                          </Link>
                          <div className="min-w-0 flex-1 space-y-1.5 text-left">
                            <div className="flex items-center justify-between gap-2">
                              <Link
                                to="/details"
                                search={getDetailsSearch(h)}
                                className="text-sm font-black text-white truncate hover:underline"
                              >
                                {h.title}
                              </Link>
                              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-black text-white tabular-nums shrink-0">
                                {pct}%
                              </span>
                            </div>
                            {h.episodeLabel && (
                              <span className="inline-block rounded-md bg-white/10 border border-white/15 px-1.5 py-0.5 text-[9.5px] font-extrabold text-zinc-200">
                                {h.episodeLabel}
                              </span>
                            )}
                            <div className="h-2 w-full rounded-full bg-white/15 overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${pct}%`,
                                  background: "var(--idx-accent-grad)",
                                }}
                              />
                            </div>
                            <Link
                              to="/player"
                              search={playerSearch as any}
                              onClick={() => bgAudio.pause()}
                              className={`inline-flex items-center gap-1 text-[11px] font-extrabold hover:underline ${themeStyles.accentText}`}
                            >
                              ▶ Resume Watching →
                            </Link>
                          </div>
                        </div>

                        {/* Restored Management Controls: Watched, Remove (-), Dislike (👎) */}
                        <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-white/10">
                          <button
                            type="button"
                            onClick={() => handleToggleWatchedItem(h)}
                            className="rounded-xl border border-emerald-400/40 bg-emerald-950/65 hover:bg-emerald-700 py-1.5 px-2 text-[10.5px] font-black text-emerald-100 hover:text-white cursor-pointer transition"
                            title="Mark as Watched"
                          >
                            ✓ Watched
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveCardFromCurrentSection(h)}
                            className="rounded-xl border border-white/20 bg-white/10 hover:bg-amber-700/80 py-1.5 px-2 text-[10.5px] font-black text-zinc-100 hover:text-white cursor-pointer transition"
                            title="Remove from Continue Watching"
                          >
                            − Remove
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDislikeItem(h)}
                            className="rounded-xl border border-red-500/45 bg-red-950/70 hover:bg-red-700 py-1.5 px-2 text-[10.5px] font-black text-red-100 hover:text-white cursor-pointer transition"
                            title="Dislike & hide from all catalogs"
                          >
                            👎 Dislike
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : displayedItems.length > 0 ? (
                <div className={`relative z-10 ${gridColsClass}`}>
                  {displayedItems.map((item) => {
                    const cleanId = String(item.id)
                      .replace(/^(movie|tv)-/i, "")
                      .replace(/-s\d+-e\d+$/i, "");
                    return (
                      <div key={item.id} className="flex flex-col gap-1.5 w-full min-w-0">
                        <MemoizedMediaCard
                          item={item}
                          cardSize={cardSize}
                          appTheme={appTheme}
                          inMyList={myListIdSet.has(cleanId)}
                          inFavorites={favIdSet.has(cleanId)}
                          isWatched={watchedIdSet.has(cleanId)}
                          directToPlayer={true}
                          onQuickToggleList={handleQuickToggleList}
                          onQuickToggleFav={handleQuickToggleFav}
                          onQuickPreview={handleOpenQuickPreview}
                          onToggleWatched={handleToggleWatchedItem}
                          onRemoveItem={handleRemoveCardFromCurrentSection}
                          onDislikeItem={handleDislikeItem}
                        />
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div
                  className={`relative z-10 rounded-[20px] bg-gradient-to-r ${themeStyles.cardGradient} border ${themeStyles.borderGlow} p-6 text-center space-y-3`}
                >
                  <p className="text-sm text-slate-200">
                    {quickFilter
                      ? "No saved titles match that filter."
                      : section === "shelves"
                        ? "This shelf is empty. Open any movie or show's Details page and tap Custom Shelves to add titles!"
                        : "Nothing saved in this section yet. Tap + or ★ on any movie or show to build your My Page!"}
                  </p>
                  {quickFilter ? (
                    <button
                      type="button"
                      onClick={() => setQuickFilter("")}
                      className={`rounded-xl px-4 py-2 text-xs font-black text-white cursor-pointer ${themeStyles.btnActive}`}
                    >
                      ↺ Clear Filter
                    </button>
                  ) : (
                    <Link
                      to="/"
                      search={{ tab: "Home" }}
                      className={`inline-block rounded-xl px-4 py-2 text-xs font-black text-white ${themeStyles.btnActive}`}
                    >
                      🏠 Browse Home Catalog
                    </Link>
                  )}
                </div>
              )}
            </section>
          )}

          {/* 🧠 DEEP PSYCHOLOGY "HAND-PICKED FOR YOU" SHELF (Movies & TV Ratio Matched, Zero Overlap with Featured!) */}
          {suggestedItems.length > 0 && (
            <section className="w-full space-y-3 pt-2">
              <div className="rabtv-idx-section-hdr shadow-lg">
                <div
                  className="rabtv-idx-section-hdr-bg"
                  aria-hidden="true"
                  style={{ backgroundImage: `url(${IMG_IDX_SECTION_BANNER})` }}
                />
                <div className="rabtv-idx-section-hdr-scrim" aria-hidden="true" />
                <h3 className="relative z-10 text-sm sm:text-lg font-black text-white truncate">
                  🧠 Hand-Picked For Your Taste
                </h3>
                <span
                  className={`relative z-10 text-[10.5px] sm:text-xs font-extrabold hidden sm:inline ${themeStyles.accentText}`}
                >
                  {psychProfile
                    ? `${psychProfile.moviePct}% Movies • ${psychProfile.tvPct}% TV • Zero Watched`
                    : "Matched to your viewing DNA"}
                </span>
              </div>

              <div className={gridColsClass}>
                {suggestedItems.map((item) => {
                  const cleanId = String(item.id)
                    .replace(/^(movie|tv)-/i, "")
                    .replace(/-s\d+-e\d+$/i, "");
                  return (
                    <MemoizedMediaCard
                      key={`mp-sugg-${item.id}`}
                      item={item}
                      cardSize={cardSize}
                      appTheme={appTheme}
                      inMyList={myListIdSet.has(cleanId)}
                      inFavorites={favIdSet.has(cleanId)}
                      isWatched={watchedIdSet.has(cleanId)}
                      directToPlayer={true}
                      onQuickToggleList={handleQuickToggleList}
                      onQuickToggleFav={handleQuickToggleFav}
                      onQuickPreview={handleOpenQuickPreview}
                      onToggleWatched={handleToggleWatchedItem}
                      onDislikeItem={handleDislikeItem}
                    />
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Quick-Peek & Official Trailer Modal */}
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
    </main>
  );
}