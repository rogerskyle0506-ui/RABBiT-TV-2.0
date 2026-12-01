// patches/index.tsx
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, memo } from "react";
import type { MediaItem } from "@/lib/tmdb-scraper";
import { scrapeCategoryContent } from "@/lib/tmdb-scraper";
import {
  CardSize,
  AppTheme,
  getSavedCardSize,
  getSavedTheme,
  getSavedUserAge,
  isAllowedForAge,
  getPosterDimensions,
} from "@/lib/settings";
import { getRawWatchHistory, isTitleDisliked } from "@/lib/watch-history";
import { isTitleBroken } from "@/lib/broken-links";
import { ScrollPillBar } from "@/components/scroll-pill-bar";
import { AppWallpaper } from "@/components/AppWallpaper";
import { SportsOnDemandPanel } from "@/components/SportsOnDemandPanel";
import {
  buildStreamStatusKey,
  fetchStreamStatusMap,
} from "@/lib/stream-status";
import { CoverArtStatusTint } from "@/components/StreamStatusOverlay";
import {
  SPORTS_AFFINITY_UPDATED_EVENT,
  fetchPersonalizedSportsCarouselSlots,
  fetchPersonalizedSportAlerts,
  dismissSportAlert,
  recordSportWatch,
  recordSportsFromTitle,
  normalizeSportCategoryId,
  type PersonalizedSportAlert,
  type PersonalizedSportsCarouselBundle,
  type SportsOnDemandGenreId,
  type LiveSportCategoryId,
} from "@/lib/sports-hub";
import {
  ADMIN_STORE_UPDATED_EVENT,
  getCachedBrandingConfig,
  type BrandingAndFlagsConfig,
} from "@/lib/admin-store";
import { isUserChatLauncherVisible } from "@/lib/chat-moderation";
import { triggerOpenUserChat } from "@/lib/user-chat-service";
import React from "react";

const navTabs = [
  "Home",
  "TV Shows",
  "Movies",
  "In Theaters",
  "Sports On Demand",
  "Live TV & Sports",
  "Movie Club",
  "My List",
] as const;
type NavTab = (typeof navTabs)[number];

const genreCategories = [
  "Trending",
  "Action",
  "Drama",
  "Comedy",
  "Sci-Fi",
  "Horror",
];

const providerCategories = [
  "All (Default)",
  "Netflix",
  "Prime",
  "Disney+",
] as const;

const IMG_IDX_PILL_TRACK =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-track-background.jpg";
const IMG_IDX_PILL_ACTIVE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-active-crimson.jpg";
const IMG_IDX_PILL_INACTIVE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-inactive-dark.jpg";
const IMG_IDX_MOVIE_CLUB_BANNER =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-community-club-header-panel.jpg";

const PROVIDER_LOGO_CONFIG: {
  id: (typeof providerCategories)[number];
  label: string;
  title: string;
  logoUrl: string;
  isTriple?: boolean;
}[] = [
  {
    id: "All (Default)",
    label: "All Streams",
    title: "All On-Demand Sources (Netflix, Prime Video, Disney+ & Full Catalog)",
    logoUrl:
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/AllDefault.jpg",
    isTriple: true,
  },
  {
    id: "Netflix",
    label: "Netflix",
    title: "Filter catalog to Netflix",
    logoUrl:
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/netflix-.png",
  },
  {
    id: "Prime",
    label: "Prime Video",
    title: "Filter catalog to Prime Video",
    logoUrl:
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/Prime.png",
  },
  {
    id: "Disney+",
    label: "Disney+",
    title: "Filter catalog to Disney+",
    logoUrl:
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/disney-plus-logo-white.png",
  },
];

const PROVIDER_BAR_STYLES = `
  :root, html[data-theme="violet"] { --rabtv-idx-plate-filter: hue-rotate(-78deg) saturate(1.12) brightness(1.02); }
  html[data-theme="red"] { --rabtv-idx-plate-filter: hue-rotate(0deg) saturate(1.08) brightness(1.0); }
  html[data-theme="midnight"] { --rabtv-idx-plate-filter: hue-rotate(-132deg) saturate(1.14) brightness(1.04); }
  html[data-theme="emerald"] { --rabtv-idx-plate-filter: hue-rotate(154deg) saturate(1.10) brightness(1.02); }
  html[data-theme="amber"] { --rabtv-idx-plate-filter: hue-rotate(28deg) saturate(1.14) brightness(1.04); }
  html[data-theme="cyan"] { --rabtv-idx-plate-filter: hue-rotate(-154deg) saturate(1.12) brightness(1.04); }

  .rabtv-idx-prov-track {
    position: relative;
    overflow: hidden;
    background-color: rgba(12, 10, 9, 0.88);
    contain: layout paint;
  }
  .rabtv-idx-prov-track-bg {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    opacity: 0.78;
    filter: var(--rabtv-idx-plate-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-idx-prov-scroll {
    -webkit-mask-image: linear-gradient(to right, transparent 0%, black 22px, black calc(100% - 22px), transparent 100%);
    mask-image: linear-gradient(to right, transparent 0%, black 22px, black calc(100% - 22px), transparent 100%);
  }
  .rabtv-idx-prov-wrap {
    position: relative;
    overflow: hidden;
    background-color: #0c0a09;
    contain: layout paint;
    transition: transform 220ms ease, opacity 220ms ease, box-shadow 220ms ease;
  }
  .rabtv-idx-prov-wrap-bg {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    filter: var(--rabtv-idx-plate-filter);
    pointer-events: none;
    z-index: 0;
  }
`;

/**
 * Centered Provider Logo Switcher:
 * - Renders All Streams (triple logo), Netflix, Prime Video, and Disney+ in
 *   their own separate armored logo wrappers.
 * - Automatically glides the currently selected source to the exact CENTER of
 *   the bar on tap, arrow step, or viewport resize.
 */
const ProviderLogoBar = memo(function ProviderLogoBar({
  activeProvider,
  onSelectProvider,
  appTheme,
}: {
  activeProvider: string;
  onSelectProvider: (provider: string) => void;
  appTheme: AppTheme;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const activeIdx = Math.max(
    0,
    PROVIDER_LOGO_CONFIG.findIndex((p) => p.id === activeProvider)
  );

  const centerSelected = (instant = false) => {
    const container = scrollRef.current;
    const activeBtn = btnRefs.current[PROVIDER_LOGO_CONFIG[activeIdx].id];
    if (!container || !activeBtn) return;
    const targetLeft =
      activeBtn.offsetLeft + activeBtn.offsetWidth / 2 - container.clientWidth / 2;
    container.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: instant ? "auto" : "smooth",
    });
  };

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => centerSelected(false));
    const onResize = () => centerSelected(true);
    window.addEventListener("resize", onResize);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
    };
  }, [activeIdx]);

  const stepProvider = (delta: number) => {
    const nextIdx =
      (activeIdx + delta + PROVIDER_LOGO_CONFIG.length) %
      PROVIDER_LOGO_CONFIG.length;
    onSelectProvider(PROVIDER_LOGO_CONFIG[nextIdx].id);
  };

  const activeRingClass =
    appTheme === "red"
      ? "ring-2 ring-red-400/90 shadow-[0_0_20px_rgba(239,68,68,0.5)]"
      : appTheme === "midnight"
        ? "ring-2 ring-sky-400/90 shadow-[0_0_20px_rgba(56,189,248,0.5)]"
        : appTheme === "emerald"
          ? "ring-2 ring-emerald-400/90 shadow-[0_0_20px_rgba(52,211,153,0.5)]"
          : appTheme === "amber"
            ? "ring-2 ring-amber-400/90 shadow-[0_0_20px_rgba(251,191,36,0.5)]"
            : appTheme === "cyan"
              ? "ring-2 ring-cyan-400/90 shadow-[0_0_20px_rgba(34,211,238,0.5)]"
              : "ring-2 ring-violet-400/90 shadow-[0_0_20px_rgba(139,92,246,0.5)]";

  return (
    <div className="rabtv-idx-prov-track w-full max-w-3xl rounded-2xl border border-white/12 px-2 py-2 flex items-center gap-1.5 shadow-xl">
      <style>{PROVIDER_BAR_STYLES}</style>
      <div
        className="rabtv-idx-prov-track-bg"
        aria-hidden="true"
        style={{ backgroundImage: `url(${IMG_IDX_PILL_TRACK})` }}
      />

      {/* Previous Source Arrow */}
      <button
        type="button"
        onClick={() => stepProvider(-1)}
        aria-label="Previous streaming source"
        className="relative z-10 h-9 w-8 shrink-0 rounded-xl bg-black/80 hover:bg-black border border-white/15 text-xs font-black text-white flex items-center justify-center cursor-pointer transition active:scale-95"
      >
        ‹
      </button>

      {/* Auto-Centered Horizontal Logo Strip */}
      <div
        ref={scrollRef}
        className="rabtv-idx-prov-scroll relative z-10 flex-1 min-w-0 flex items-center gap-2.5 sm:gap-3 overflow-x-auto scrollbar-none py-1 px-1"
      >
        {/* Symmetric side spacers ensure even the 1st & last icon snap to exact center */}
        <div className="shrink-0 w-[34%] sm:w-[38%]" aria-hidden="true" />

        {PROVIDER_LOGO_CONFIG.map((prov) => {
          const isActive = prov.id === PROVIDER_LOGO_CONFIG[activeIdx].id;
          return (
            <button
              key={prov.id}
              ref={(el) => {
                btnRefs.current[prov.id] = el;
              }}
              type="button"
              onClick={() => onSelectProvider(prov.id)}
              title={prov.title}
              aria-label={prov.label}
              aria-pressed={isActive}
              className={`rabtv-idx-prov-wrap shrink-0 flex items-center justify-center rounded-xl p-1.5 sm:p-2 cursor-pointer focus:outline-none ${
                prov.isTriple
                  ? "w-32 sm:w-40 h-12 sm:h-14"
                  : "w-24 sm:w-32 h-12 sm:h-14"
              } ${
                isActive
                  ? `scale-105 opacity-100 ${activeRingClass}`
                  : "scale-95 opacity-75 hover:opacity-100 border border-white/15"
              }`}
            >
              <span
                className="rabtv-idx-prov-wrap-bg"
                aria-hidden="true"
                style={{
                  backgroundImage: `url(${
                    isActive ? IMG_IDX_PILL_ACTIVE : IMG_IDX_PILL_INACTIVE
                  })`,
                  opacity: isActive ? 0.98 : 0.85,
                }}
              />
              <span
                className={`relative z-10 w-full h-full rounded-lg overflow-hidden flex items-center justify-center ${
                  prov.isTriple ? "bg-black/80" : "bg-black/65 px-2.5 py-1"
                }`}
              >
                <img
                  src={prov.logoUrl}
                  alt={prov.label}
                  loading="eager"
                  decoding="async"
                  className={
                    prov.isTriple
                      ? "w-full h-full object-cover object-center"
                      : "max-h-full max-w-full w-auto h-auto object-contain drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]"
                  }
                />
              </span>
            </button>
          );
        })}

        <div className="shrink-0 w-[34%] sm:w-[38%]" aria-hidden="true" />
      </div>

      {/* Next Source Arrow */}
      <button
        type="button"
        onClick={() => stepProvider(1)}
        aria-label="Next streaming source"
        className="relative z-10 h-9 w-8 shrink-0 rounded-xl bg-black/80 hover:bg-black border border-white/15 text-xs font-black text-white flex items-center justify-center cursor-pointer transition active:scale-95"
      >
        ›
      </button>
    </div>
  );
});

const MY_LIST_STORAGE_KEY = "rabtv_my_list";
const FAVORITES_STORAGE_KEY = "rabtv_favorites";
const TMDB_API_KEY = import.meta.env.VITE_TMDB_API_KEY as string;
const TMDB_BASE_URL = "https://api.themoviedb.org/3/";

function getDetailsSearch(item: MediaItem): { id: string; type: "movie" | "tv" } {
  const cleanId = String(item.id).replace(/^(movie|tv)-/i, "");
  const type: "movie" | "tv" =
    item.mediaType === "tv" || String(item.id).toLowerCase().startsWith("tv-")
      ? "tv"
      : "movie";
  return { id: cleanId, type };
}

export function MediaCard({
  item,
  cardSize: propCardSize,
  appTheme: propAppTheme,
}: {
  item: MediaItem;
  cardSize?: CardSize;
  appTheme?: AppTheme;
  posterAppearance?: any;
  posterWidth?: string;
  largeButtons?: boolean;
}) {
  const [cardSize, setCardSize] = useState<CardSize>("large");
  const [appTheme, setAppTheme] = useState<AppTheme>("violet");

  useEffect(() => {
    setCardSize(getSavedCardSize());
    setAppTheme(getSavedTheme());

    const handleSettingsUpdate = () => {
      setCardSize(getSavedCardSize());
      setAppTheme(getSavedTheme());
    };

    window.addEventListener("rabtv_settings_updated", handleSettingsUpdate);
    return () =>
      window.removeEventListener("rabtv_settings_updated", handleSettingsUpdate);
  }, []);

  const cardThemeStyles = useMemo(() => {
    switch (appTheme) {
      case "red":
        return {
          bg: "bg-gradient-to-b from-red-950/70 via-zinc-900 to-black",
          border: "border-red-500/30",
          ring: "focus-within:ring-red-400 focus:ring-red-400",
        };
      case "midnight":
        return {
          bg: "bg-gradient-to-b from-blue-950/70 via-slate-900 to-slate-950",
          border: "border-blue-500/30",
          ring: "focus-within:ring-blue-400 focus:ring-blue-400",
        };
      case "emerald":
        return {
          bg: "bg-gradient-to-b from-emerald-950/70 via-slate-900 to-slate-950",
          border: "border-emerald-500/30",
          ring: "focus-within:ring-emerald-400 focus:ring-emerald-400",
        };
      case "amber":
        return {
          bg: "bg-gradient-to-b from-yellow-950/70 via-stone-900 to-stone-950",
          border: "border-amber-500/30",
          ring: "focus-within:ring-amber-400 focus:ring-amber-400",
        };
      case "cyan":
        return {
          bg: "bg-gradient-to-b from-cyan-950/70 via-slate-900 to-slate-950",
          border: "border-cyan-500/30",
          ring: "focus-within:ring-cyan-400 focus:ring-cyan-400",
        };
      case "violet":
      default:
        return {
          bg: "bg-gradient-to-b from-purple-950/70 via-slate-900 to-slate-950",
          border: "border-violet-500/30",
          ring: "focus-within:ring-violet-400 focus:ring-violet-400",
        };
    }
  }, [appTheme]);

  const effectiveSize = propCardSize || cardSize;
  const dimensions = getPosterDimensions(effectiveSize);
  const detailsSearch = getDetailsSearch(item);
  const cardStatusKey = buildStreamStatusKey({
    mediaKind: detailsSearch.type,
    id: detailsSearch.id,
  });
  const cardBrokenFlag = isTitleBroken(detailsSearch.id) || isTitleBroken(item.id);

  if (effectiveSize === "small") {
    return (
      <Link
        to="/details"
        search={detailsSearch}
        onClick={() => recordSportsFromTitle(`${item.title} ${item.genre || ""}`, 1.5)}
        className={`group flex ${dimensions.card} ${cardThemeStyles.bg} border ${cardThemeStyles.border} focus:outline-none focus:ring-4 ${cardThemeStyles.ring} hover:scale-105 overflow-hidden relative rounded-xl transition w-full shadow-lg bg-black`}
      >
        <img
          src={item.image}
          alt={item.title}
          className="absolute inset-0 h-full w-full object-cover object-center"
          loading="lazy"
        />
        <CoverArtStatusTint
          mediaKey={cardStatusKey}
          isBrokenFallback={cardBrokenFlag}
          compact={true}
        />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/60 to-transparent p-1.5 text-center z-10">
          <p className="text-[10px] font-bold text-white truncate px-1 rounded bg-black/60 backdrop-blur-sm border border-white/10">
            {item.title}
          </p>
        </div>
      </Link>
    );
  }

  return (
    <div
      className={`group relative flex w-full flex-col overflow-hidden rounded-2xl ${cardThemeStyles.bg} border ${cardThemeStyles.border} shadow-xl transition hover:-translate-y-1 ${cardThemeStyles.ring} ${dimensions.card}`}
    >
      <Link
        to="/details"
        search={detailsSearch}
        onClick={() => recordSportsFromTitle(`${item.title} ${item.genre || ""}`, 1.5)}
        className="block relative overflow-hidden flex-1 focus:outline-none w-full h-full bg-black flex items-center justify-center"
      >
        <img
          src={item.image}
          alt={item.title}
          className="absolute inset-0 h-full w-full object-cover object-center transition group-hover:scale-105"
          loading="lazy"
        />
        <CoverArtStatusTint
          mediaKey={cardStatusKey}
          isBrokenFallback={cardBrokenFlag}
          compact={false}
        />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/60 to-transparent p-2.5 z-10">
          <div className="flex items-center justify-between mb-1">
            <span className="rounded-full bg-black/60 px-2 py-0.5 text-[9px] uppercase tracking-[0.18em] text-slate-200 truncate max-w-[70%] backdrop-blur-sm border border-white/10">
              {item.genre ?? "TV"}
            </span>
            {item.year ? (
              <span className="text-[10px] text-slate-300 font-medium">{item.year}</span>
            ) : null}
          </div>
          <h4 className={`font-bold text-white drop-shadow truncate ${dimensions.text}`}>
            {item.title}
          </h4>
          {item.rating && (
            <p className="mt-0.5 text-xs text-yellow-300 font-semibold drop-shadow">⭐ {item.rating}</p>
          )}
        </div>
      </Link>

      <div className="p-2 bg-black/90 border-t border-white/10 flex items-center justify-between z-20">
        <Link
          to="/details"
          search={detailsSearch}
          className={`w-full text-center rounded-full bg-gradient-to-r from-black/80 via-black to-black/80 border border-white/10 py-1 text-[10px] font-bold text-white shadow-inner hover:bg-white/20 transition focus:outline-none focus:ring-2 ${cardThemeStyles.ring}`}
        >
          WATCH →
        </Link>
      </div>
    </div>
  );
}

const MemoizedMediaCard = memo(
  function MemoizedMediaCard({ item }: { item: MediaItem }) {
    return <MediaCard item={item} />;
  },
  (prevProps, nextProps) => prevProps.item.id === nextProps.item.id
);

MemoizedMediaCard.displayName = "MemoizedMediaCard";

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
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    if (search.tab && navTabs.includes(search.tab as NavTab)) {
      return search.tab as NavTab;
    }
    return "Home";
  });

  const [remoteBranding, setRemoteBranding] = useState<BrandingAndFlagsConfig>(() =>
    getCachedBrandingConfig()
  );
  const [chatVisible, setChatVisible] = useState<boolean>(() =>
    isUserChatLauncherVisible()
  );

  useEffect(() => {
    if (search.tab && navTabs.includes(search.tab as NavTab)) {
      setActiveTab(search.tab as NavTab);
    }
  }, [search.tab]);

  const [selectedGenre, setSelectedGenre] = useState<string>("Trending");
  
  // Independent provider filter state (using separate storage key to prevent global feed conflicts)
  const [providerFilter, setProviderFilter] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("rabtv_provider_filter") || "All (Default)";
      if ((providerCategories as readonly string[]).includes(saved)) {
        return saved;
      }
    }
    return "All (Default)";
  });

  const [globalFeedOverride, setGlobalFeedOverride] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("rabtv_global_feed") || "All (Default)";
    }
    return "All (Default)";
  });

  const visibleNavTabs = useMemo(() => {
    return navTabs.filter((tab) => {
      if (tab === "Movie Club" && remoteBranding.movieClubEnabled === false) {
        return false;
      }
      if (tab === "Live TV & Sports" && remoteBranding.liveTvEnabled === false) {
        return false;
      }
      return true;
    });
  }, [remoteBranding.movieClubEnabled, remoteBranding.liveTvEnabled]);

  const handleTabSelect = (tab: NavTab) => {
    if (tab === "Live TV & Sports") {
      navigate({ to: "/live-tv" });
      return;
    }
    if (tab === "Movie Club") {
      navigate({ to: "/community" as any });
      return;
    }
    setActiveTab(tab);
  };

  const handleProviderSelect = (provider: string) => {
    setProviderFilter(provider);
    if (typeof window !== "undefined") {
      localStorage.setItem("rabtv_provider_filter", provider);
    }
  };

  const [items, setItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [appTheme, setAppTheme] = useState<AppTheme>("violet");
  const [userAge, setUserAge] = useState<number>(18);
  const [myListSubTab, setMyListSubTab] = useState<"all" | "in_progress" | "mylist" | "favorites">("all");
  const [savedMyList, setSavedMyList] = useState<MediaItem[]>([]);
  const [savedFavorites, setSavedFavorites] = useState<MediaItem[]>([]);
  const [historyItems, setHistoryItems] = useState<MediaItem[]>([]);
  const [suggestedItems, setSuggestedItems] = useState<MediaItem[]>([]);

  const [currentHeroIndex, setCurrentHeroIndex] = useState(0);
  const [sportsCarousel, setSportsCarousel] =
    useState<PersonalizedSportsCarouselBundle>({
      watchedSports: [],
      liveMatches: [],
      onDemandItems: [],
    });
  const [sportAlerts, setSportAlerts] = useState<PersonalizedSportAlert[]>([]);
  const [activeAlertIndex, setActiveAlertIndex] = useState(0);
  const [affinityTick, setAffinityTick] = useState(0);

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [cardSize, setCardSize] = useState<CardSize>("large");
  const [canScrollDown, setCanScrollDown] = useState(false);
  const [showScrollReminder, setShowScrollReminder] = useState(false);

  useEffect(() => {
    const checkVerticalScroll = () => {
      const scrollTop = window.scrollY || document.documentElement.scrollTop;
      const scrollHeight = document.documentElement.scrollHeight;
      const clientHeight = window.innerHeight;
      setCanScrollDown(scrollTop + clientHeight < scrollHeight - 100);
    };

    checkVerticalScroll();
    window.addEventListener("scroll", checkVerticalScroll, { passive: true });
    window.addEventListener("resize", checkVerticalScroll);

    return () => {
      window.removeEventListener("scroll", checkVerticalScroll);
      window.removeEventListener("resize", checkVerticalScroll);
    };
  }, [items, loading]);

  useEffect(() => {
    let inactivityTimer: NodeJS.Timeout;

    const resetInactivityTimer = () => {
      clearTimeout(inactivityTimer);
      setShowScrollReminder(false);
      if (canScrollDown) {
        inactivityTimer = setTimeout(() => {
          setShowScrollReminder(true);
        }, 30000);
      }
    };

    resetInactivityTimer();

    window.addEventListener("scroll", resetInactivityTimer, { passive: true });
    window.addEventListener("click", resetInactivityTimer);
    window.addEventListener("keydown", resetInactivityTimer);
    window.addEventListener("touchstart", resetInactivityTimer, { passive: true });

    return () => {
      clearTimeout(inactivityTimer);
      window.removeEventListener("scroll", resetInactivityTimer);
      window.removeEventListener("click", resetInactivityTimer);
      window.removeEventListener("keydown", resetInactivityTimer);
      window.removeEventListener("touchstart", resetInactivityTimer);
    };
  }, [canScrollDown]);

  const loadSavedListsAndTheme = () => {
    try {
      const listData = JSON.parse(localStorage.getItem(MY_LIST_STORAGE_KEY) || "[]");
      const favData = JSON.parse(localStorage.getItem(FAVORITES_STORAGE_KEY) || "[]");

      const rawHistory = getRawWatchHistory();
      const mappedHistory: MediaItem[] = rawHistory.map((h) => {
        const type = h.mediaType ?? h.media_type ?? (String(h.id).startsWith("tv-") ? "tv" : "movie");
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
      setRemoteBranding(getCachedBrandingConfig());
      setChatVisible(isUserChatLauncherVisible());
    } catch (err) {
      console.error("Error reading saved lists/theme/age", err);
    }
  };

  useEffect(() => {
    void fetchStreamStatusMap(false);
    loadSavedListsAndTheme();
    const handleSettingsUpdate = () => {
      loadSavedListsAndTheme();
    };

    const handleGlobalFeedUpdate = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail) {
        setGlobalFeedOverride(customEvent.detail);
      }
    };

    window.addEventListener("rabtv_catalog_updated", loadSavedListsAndTheme);
    window.addEventListener("rabtv_watch_history_updated", loadSavedListsAndTheme);
    window.addEventListener("rabtv_settings_updated", handleSettingsUpdate);
    window.addEventListener(ADMIN_STORE_UPDATED_EVENT, handleSettingsUpdate);
    window.addEventListener("rabtv_global_feed_updated", handleGlobalFeedUpdate as EventListener);
    window.addEventListener("rabtv_broken_links_updated", loadSavedListsAndTheme);

    return () => {
      window.removeEventListener("rabtv_catalog_updated", loadSavedListsAndTheme);
      window.removeEventListener("rabtv_watch_history_updated", loadSavedListsAndTheme);
      window.removeEventListener("rabtv_settings_updated", handleSettingsUpdate);
      window.removeEventListener(ADMIN_STORE_UPDATED_EVENT, handleSettingsUpdate);
      window.removeEventListener("rabtv_global_feed_updated", handleGlobalFeedUpdate as EventListener);
      window.removeEventListener("rabtv_broken_links_updated", loadSavedListsAndTheme);
    };
  }, []);

  useEffect(() => {
    setPage(1);
  }, [activeTab, selectedGenre, globalFeedOverride, providerFilter]);

  useEffect(() => {
    const onAffinity = () => setAffinityTick((t) => t + 1);
    window.addEventListener(SPORTS_AFFINITY_UPDATED_EVENT, onAffinity);
    window.addEventListener("rabtv_watch_history_updated", onAffinity);
    return () => {
      window.removeEventListener(SPORTS_AFFINITY_UPDATED_EVENT, onAffinity);
      window.removeEventListener("rabtv_watch_history_updated", onAffinity);
    };
  }, []);

  // Load Personalized Sports Carousel Slots & Live/Tonight Game Alerts strictly for watched sports
  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function syncPersonalizedSports() {
      try {
        const [bundle, alerts] = await Promise.all([
          fetchPersonalizedSportsCarouselSlots({
            maxLiveSlots: 3,
            maxOnDemandSlots: 4,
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
  }, [affinityTick]);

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
      
      // Triple-source ("All (Default)") selects ALL on-demand media across every source,
      // letting Active Tab, Genre, and Global Region/Language filters narrow results further.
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

  useEffect(() => {
    let active = true;
    async function fetchSmartSuggestions() {
      if (activeTab !== "My List") return;
      try {
        const apiKey = TMDB_API_KEY;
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
          const sortedGenres = Object.entries(genreCounts)
            .sort((a, b) => b[1] - a[1])
            .map(([id]) => Number(id));
          targetGenreIds = sortedGenres.slice(0, 3);
        }

        const genreQueryParam = targetGenreIds.join(",");
        const res = await fetch(
          `${TMDB_BASE_URL}discover/movie?api_key=${apiKey}&with_genres=${genreQueryParam}&sort_by=popularity.desc&vote_average.gte=6.0&page=1`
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

        setSuggestedItems(Array.from(uniqueSuggestions.values()).slice(0, 15));
      } catch (e) {
        console.error("Failed to load smart genre suggestions", e);
      }
    }

    void fetchSmartSuggestions();
    return () => {
      active = false;
    };
  }, [activeTab, savedFavorites, savedMyList, historyItems, userAge]);

  const inProgressHistory = useMemo(
    () => historyItems.filter((i: any) => !i.confirmedCompleted && (i.progressPercent ?? 0) < 100),
    [historyItems]
  );

  const savedCatalogItems = useMemo(() => {
    let rawList: MediaItem[] = [];
    if (myListSubTab === "mylist") rawList = savedMyList;
    else if (myListSubTab === "favorites") rawList = savedFavorites;
    else if (myListSubTab === "in_progress") rawList = inProgressHistory;
    else {
      rawList = [...savedFavorites, ...savedMyList, ...inProgressHistory];
    }

    const map = new Map<string, MediaItem>();
    const now = Date.now();
    const oneWeekMs = 7 * 24 * 60 * 60 * 1000;

    for (const item of rawList) {
      if (isTitleDisliked(item.id) || isTitleBroken(item.id)) continue;
      if (!isAllowedForAge((item as any).certification, item.genre, userAge)) continue;

      const releaseDateStr = (item as any).releaseDate || (item as any).release_date || (item as any).first_air_date;
      if (releaseDateStr) {
        const releaseTime = new Date(releaseDateStr).getTime();
        if (!isNaN(releaseTime) && releaseTime > now + oneWeekMs) {
          continue;
        }
      }

      const normalizedTitle = (item.title ?? "").trim().toLowerCase();
      const uniqueKey = normalizedTitle || String(item.id);

      if (!map.has(uniqueKey)) {
        map.set(uniqueKey, item);
      }
    }
    return Array.from(map.values());
  }, [myListSubTab, savedMyList, savedFavorites, inProgressHistory, userAge]);

  const filteredItems = useMemo(() => {
    const baseList = activeTab === "My List" ? savedCatalogItems : items;
    const now = Date.now();
    const oneWeekMs = 7 * 24 * 60 * 60 * 1000;

    return baseList.filter((item) => {
      if (isTitleDisliked(item.id) || isTitleBroken(item.id)) return false;
      if (!isAllowedForAge((item as any).certification, item.genre, userAge)) return false;

      const releaseDateStr = (item as any).releaseDate || (item as any).release_date || (item as any).first_air_date;
      if (releaseDateStr) {
        const releaseTime = new Date(releaseDateStr).getTime();
        if (!isNaN(releaseTime) && releaseTime > now + oneWeekMs) {
          return false;
        }
      }

      return true;
    });
  }, [items, activeTab, savedCatalogItems, userAge]);

  const heroSourceList = useMemo(() => {
    if (activeTab === "My List") {
      return suggestedItems.length > 0 ? suggestedItems : savedCatalogItems;
    }
    return items;
  }, [activeTab, suggestedItems, savedCatalogItems, items]);

  const heroItems = useMemo(() => {
    const watchedIds = new Set(
      historyItems.map((h) => String(h.mediaId ?? h.id).replace(/^(movie|tv)-/i, ""))
    );
    const now = Date.now();
    const oneWeekMs = 7 * 24 * 60 * 60 * 1000;

    return heroSourceList.filter((item) => {
      const cleanId = String(item.id).replace(/^(movie|tv)-/i, "");
      if (watchedIds.has(cleanId)) return false;
      if (isTitleDisliked(item.id) || isTitleDisliked(cleanId)) return false;

      const releaseDateStr = (item as any).releaseDate || (item as any).release_date || (item as any).first_air_date;
      if (releaseDateStr) {
        const releaseTime = new Date(releaseDateStr).getTime();
        if (!isNaN(releaseTime) && releaseTime > now + oneWeekMs) {
          return false;
        }
      }

      return true;
    });
  }, [heroSourceList, historyItems]);

  type HeroCarouselSlide =
    | { kind: "media"; key: string; item: MediaItem }
    | {
        kind: "live_sport";
        key: string;
        match: PersonalizedSportsCarouselBundle["liveMatches"][number];
      }
    | {
        kind: "sports_ondemand";
        key: string;
        item: PersonalizedSportsCarouselBundle["onDemandItems"][number];
      };

  const carouselSlides = useMemo<HeroCarouselSlide[]>(() => {
    const mediaSlides: HeroCarouselSlide[] = heroItems.slice(0, 12).map((item) => ({
      kind: "media",
      key: `media-${item.id}`,
      item,
    }));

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

    // On the Sports On Demand tab, showcase live + on-demand sports in the carousel
    if (activeTab === "Sports On Demand") {
      const combinedSports: HeroCarouselSlide[] = [];
      const maxLen = Math.max(liveSlides.length, odSlides.length);
      for (let i = 0; i < maxLen; i++) {
        if (liveSlides[i]) combinedSports.push(liveSlides[i]);
        if (odSlides[i]) combinedSports.push(odSlides[i]);
      }
      return combinedSports.length > 0 ? combinedSports : mediaSlides;
    }

    // On Home & other tabs, inject ONLY the user's watched sports into extra carousel slots!
    if (liveSlides.length === 0 && odSlides.length === 0) {
      return mediaSlides;
    }

    const extraSports: HeroCarouselSlide[] = [];
    const maxExtra = Math.max(liveSlides.length, odSlides.length);
    for (let i = 0; i < maxExtra; i++) {
      if (liveSlides[i]) extraSports.push(liveSlides[i]);
      if (odSlides[i]) extraSports.push(odSlides[i]);
    }

    // Interleave a personalized sport slot every 2 regular media slides (plus slot #1 if a watched sport is LIVE right now!)
    const interleaved: HeroCarouselSlide[] = [];
    let sportCursor = 0;

    if (extraSports[0]?.kind === "live_sport" && extraSports[0].match.isLive) {
      interleaved.push(extraSports[sportCursor++]);
    }

    for (let i = 0; i < mediaSlides.length; i++) {
      interleaved.push(mediaSlides[i]);
      if ((i + 1) % 2 === 0 && sportCursor < extraSports.length) {
        interleaved.push(extraSports[sportCursor++]);
      }
    }

    while (sportCursor < extraSports.length) {
      interleaved.push(extraSports[sportCursor++]);
    }

    return interleaved;
  }, [heroItems, sportsCarousel, activeTab]);

  useEffect(() => {
    setCurrentHeroIndex(0);
  }, [carouselSlides.length, activeTab]);

  useEffect(() => {
    if (carouselSlides.length <= 1) return;

    const interval = setInterval(() => {
      setCurrentHeroIndex((prevIndex) => (prevIndex + 1) % carouselSlides.length);
    }, 5500);

    return () => clearInterval(interval);
  }, [carouselSlides.length]);

  const gridColsClass = useMemo(() => {
    if (cardSize === "small") {
      return "grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3 justify-items-center";
    }
    if (cardSize === "medium") {
      return "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 justify-items-center";
    }
    return "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 justify-items-center";
  }, [cardSize]);

  const themeStyles =
    {
      violet: {
        bg: "bg-gradient-to-br from-slate-950/70 via-purple-950/35 to-slate-950/80",
        cardGradient: "from-purple-950/80 via-slate-900 to-indigo-950/80",
        btnActive:
          "bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 text-white shadow-lg shadow-violet-600/30",
        accentText: "text-violet-300",
        borderGlow: "border-violet-500/30",
      },
      red: {
        bg: "bg-gradient-to-br from-zinc-950/70 via-red-950/35 to-black/80",
        cardGradient: "from-red-950/80 via-zinc-900 to-neutral-950",
        btnActive:
          "bg-gradient-to-r from-red-600 via-rose-600 to-orange-600 text-white shadow-lg shadow-red-600/30",
        accentText: "text-red-400",
        borderGlow: "border-red-500/30",
      },
      midnight: {
        bg: "bg-gradient-to-br from-slate-950/70 via-blue-950/35 to-slate-950/80",
        cardGradient: "from-blue-950/80 via-slate-900 to-sky-950/80",
        btnActive:
          "bg-gradient-to-r from-blue-600 via-cyan-600 to-sky-600 text-white shadow-lg shadow-blue-600/30",
        accentText: "text-sky-300",
        borderGlow: "border-sky-500/30",
      },
      emerald: {
        bg: "bg-gradient-to-br from-slate-950/70 via-emerald-950/35 to-slate-950/80",
        cardGradient: "from-emerald-950/80 via-slate-900 to-teal-950/80",
        btnActive:
          "bg-gradient-to-r from-emerald-600 via-teal-600 to-green-600 text-white shadow-lg shadow-emerald-600/30",
        accentText: "text-emerald-300",
        borderGlow: "border-emerald-500/30",
      },
      amber: {
        bg: "bg-gradient-to-br from-stone-950/70 via-yellow-950/35 to-neutral-950/80",
        cardGradient: "from-yellow-950/80 via-stone-900 to-amber-950/80",
        btnActive:
          "bg-gradient-to-r from-amber-500 via-amber-600 to-yellow-600 text-white shadow-lg shadow-amber-600/30",
        accentText: "text-amber-300",
        borderGlow: "border-amber-500/30",
      },
      cyan: {
        bg: "bg-gradient-to-br from-slate-950/70 via-cyan-950/35 to-slate-950/80",
        cardGradient: "from-cyan-950/80 via-slate-900 to-blue-950/80",
        btnActive:
          "bg-gradient-to-r from-cyan-600 via-teal-600 to-blue-600 text-white shadow-lg shadow-cyan-600/30",
        accentText: "text-cyan-300",
        borderGlow: "border-cyan-500/30",
      },
    }[appTheme] ?? {
      bg: "bg-gradient-to-br from-slate-950/70 via-purple-950/35 to-slate-950/80",
      cardGradient: "from-purple-950/80 via-slate-900 to-indigo-950/80",
      btnActive:
        "bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 text-white shadow-lg shadow-violet-600/30",
      accentText: "text-violet-300",
      borderGlow: "border-violet-500/30",
    };

  const getPrimaryBgColor = (theme: AppTheme) => {
    switch (theme) {
      case "red":
        return "bg-gradient-to-r from-red-600 via-rose-600 to-orange-600 text-white shadow-lg shadow-red-600/30";
      case "midnight":
        return "bg-gradient-to-r from-blue-600 via-cyan-600 to-sky-600 text-white shadow-lg shadow-blue-600/30";
      case "emerald":
        return "bg-gradient-to-r from-emerald-600 via-teal-600 to-green-600 text-white shadow-lg shadow-emerald-600/30";
      case "amber":
        return "bg-gradient-to-r from-amber-500 via-amber-600 to-yellow-600 text-white shadow-lg shadow-amber-600/30";
      case "cyan":
        return "bg-gradient-to-r from-cyan-600 via-teal-600 to-blue-600 text-white shadow-lg shadow-cyan-600/30";
      case "violet":
      default:
        return "bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 text-white shadow-lg shadow-violet-600/30";
    }
  };

  const getThemeArrowColor = (theme: AppTheme) => {
    switch (theme) {
      case "red":
        return "text-red-400 drop-shadow-[0_0_8px_rgba(248,113,113,0.8)]";
      case "midnight":
        return "text-blue-400 drop-shadow-[0_0_8px_rgba(96,165,250,0.8)]";
      case "emerald":
        return "text-emerald-300 drop-shadow-[0_0_8px_rgba(110,231,183,0.8)]";
      case "amber":
        return "text-amber-300 drop-shadow-[0_0_8px_rgba(252,211,77,0.8)]";
      case "cyan":
        return "text-cyan-300 drop-shadow-[0_0_8px_rgba(103,232,249,0.8)]";
      case "violet":
      default:
        return "text-purple-400 drop-shadow-[0_0_8px_rgba(192,132,252,0.8)]";
    }
  };

  const safeHeroIndex =
    carouselSlides.length > 0 ? currentHeroIndex % carouselSlides.length : 0;
  const activeSlide = carouselSlides.length > 0 ? carouselSlides[safeHeroIndex] : null;
  const activeAlert =
    sportAlerts.length > 0 ? sportAlerts[activeAlertIndex % sportAlerts.length] : null;

  const handleDismissAlert = (matchId: string) => {
    dismissSportAlert(matchId);
    setSportAlerts((prev) => prev.filter((a) => a.match.id !== matchId));
  };

  return (
    <main className={`min-h-screen ${themeStyles.bg} text-slate-100 transition-colors duration-300 pb-20 relative`}>
      <AppWallpaper />
      <div className="relative z-10">
        <div className="sticky top-0 z-30 mb-4 mt-2 px-3 py-2.5 bg-black/70 backdrop-blur-xl border-b border-white/10 shadow-lg">
          <div className="mx-auto flex max-w-7xl items-center justify-center text-center">
            <div className="w-full flex justify-center">
              <ScrollPillBar
                options={visibleNavTabs.map((tab) => ({ id: tab, label: tab }))}
                activeId={activeTab}
                onSelect={(id) => handleTabSelect(id as NavTab)}
                appTheme={appTheme}
                getPrimaryBgColor={getPrimaryBgColor}
              />
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-7xl px-4 sm:px-6 overflow-x-hidden flex flex-col items-center">
          {/* PERSONALIZED LIVE & UPCOMING SPORTS ALERT BANNER (Only for Sports This Viewer Watches!) */}
          {activeAlert && (activeTab === "Home" || activeTab === "Sports On Demand") && (
            <div
              className={`mb-3.5 w-full max-w-5xl rounded-2xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-xl ${
                activeAlert.isLiveNow
                  ? "bg-gradient-to-r from-red-950/92 via-zinc-950/92 to-amber-950/85 border-red-400/70"
                  : "bg-gradient-to-r from-zinc-950/92 via-slate-950/90 to-cyan-950/85 border-amber-400/55"
              }`}
            >
              <div className="min-w-0 flex-1 space-y-0.5 text-left">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[9.5px] font-black uppercase tracking-wider ${
                      activeAlert.isLiveNow
                        ? "bg-red-600 text-white animate-pulse"
                        : "bg-amber-500/25 border border-amber-400/60 text-amber-200"
                    }`}
                  >
                    {activeAlert.isLiveNow ? "● LIVE NOW" : `⏰ ${activeAlert.timeLabel}`}
                  </span>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-cyan-300">
                    For {activeAlert.sportLabel} Fans
                  </span>
                </div>
                <p className="text-xs sm:text-sm font-black text-white truncate">
                  {activeAlert.headline}
                </p>
                <p className="text-[11px] text-zinc-300 line-clamp-1">
                  {activeAlert.subtext}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    navigate({
                      to: "/live-tv" as any,
                      search: {
                        view: "sports",
                        sport: activeAlert.sport,
                        matchId: activeAlert.match.id,
                      } as any,
                    })
                  }
                  className={`rounded-xl px-3.5 py-2 text-[11px] font-black uppercase tracking-wide text-white shadow cursor-pointer transition hover:scale-105 ${
                    activeAlert.isLiveNow
                      ? "bg-gradient-to-r from-red-600 to-amber-500"
                      : themeStyles.btnActive
                  }`}
                >
                  {activeAlert.isLiveNow ? "▶ Watch Live" : "📡 View Stream"}
                </button>
                {sportAlerts.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setActiveAlertIndex((i) => (i + 1) % sportAlerts.length)
                    }
                    title="Next game alert"
                    className="rounded-xl bg-white/10 hover:bg-white/20 px-2.5 py-2 text-[11px] font-extrabold text-white cursor-pointer"
                  >
                    Next ({(activeAlertIndex % sportAlerts.length) + 1}/{sportAlerts.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDismissAlert(activeAlert.match.id)}
                  aria-label="Dismiss sport alert"
                  className="rounded-xl bg-white/10 hover:bg-white/20 px-2.5 py-2 text-[11px] font-bold text-zinc-300 hover:text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>
          )}

          {/* EXPANDED PERSONALIZED HERO CAROUSEL (Standard Titles + Watched Live Games + Watched Sports On Demand) */}
          {activeSlide ? (
            <div className="relative mb-4 w-full max-w-5xl">
              {activeSlide.kind === "media" ? (
                <Link
                  to="/details"
                  search={getDetailsSearch(activeSlide.item)}
                  onClick={() =>
                    recordSportsFromTitle(
                      `${activeSlide.item.title} ${activeSlide.item.genre || ""}`,
                      1.5
                    )
                  }
                  className={`w-full overflow-hidden rounded-[24px] border ${themeStyles.borderGlow} bg-gradient-to-br ${themeStyles.cardGradient} shadow-2xl relative h-[320px] sm:h-[360px] flex flex-col group focus:outline-none focus:ring-4 ${themeStyles.borderGlow}`}
                >
                  <div className="absolute inset-0 w-full h-full overflow-hidden bg-black">
                    <img
                      src={activeSlide.item.image}
                      alt={activeSlide.item.title}
                      className="absolute inset-0 h-full w-full object-fill object-center opacity-95 transition duration-500 group-hover:scale-105"
                    />
                    <CoverArtStatusTint
                      mediaKey={buildStreamStatusKey({
                        mediaKind: getDetailsSearch(activeSlide.item).type,
                        id: getDetailsSearch(activeSlide.item).id,
                      })}
                      isBrokenFallback={isTitleBroken(activeSlide.item.id)}
                      showPill={true}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#050b16]/90 via-black/30 to-transparent"></div>
                  </div>

                  <div className="absolute inset-x-0 bottom-0 p-3 sm:p-4 flex flex-col justify-end z-10">
                    <div className="bg-black/65 backdrop-blur-md p-3 sm:p-3.5 rounded-2xl border border-white/10 flex flex-col space-y-1 shadow-2xl text-left">
                      <div
                        className={`flex items-center gap-2 text-[10px] uppercase tracking-[0.24em] ${themeStyles.accentText}`}
                      >
                        <span className="truncate max-w-[240px]">
                          {activeSlide.item.genre ?? "Entertainment"}
                        </span>
                      </div>

                      <div className="flex items-center flex-wrap gap-2 min-w-0">
                        <h2 className="text-base sm:text-lg font-black text-white leading-snug truncate max-w-full">
                          {activeSlide.item.title}
                        </h2>
                        {activeSlide.item.rating && (
                          <span className="rounded-full border border-yellow-400/40 bg-gradient-to-r from-amber-500/20 to-yellow-500/10 px-2 py-0.5 uppercase tracking-[0.2em] text-yellow-200 text-[10px] font-semibold shrink-0">
                            ⭐ {activeSlide.item.rating}
                          </span>
                        )}
                        {activeSlide.item.year && (
                          <span className="text-[11px] text-slate-300 font-medium shrink-0">
                            {activeSlide.item.year}
                          </span>
                        )}
                      </div>

                      <p className="text-xs leading-relaxed text-slate-300 line-clamp-1">
                        {activeSlide.item.description}
                      </p>
                    </div>
                  </div>
                </Link>
              ) : activeSlide.kind === "live_sport" ? (
                <button
                  type="button"
                  onClick={() =>
                    navigate({
                      to: "/live-tv" as any,
                      search: {
                        view: "sports",
                        sport: normalizeSportCategoryId(activeSlide.match.category),
                        matchId: activeSlide.match.id,
                      } as any,
                    })
                  }
                  className={`w-full text-left overflow-hidden rounded-[24px] border-2 ${
                    activeSlide.match.isLive
                      ? "border-red-400/80 shadow-[0_0_32px_rgba(239,68,68,0.3)]"
                      : "border-amber-400/70"
                  } bg-gradient-to-br from-zinc-950 via-slate-950 to-black shadow-2xl relative h-[320px] sm:h-[360px] flex flex-col justify-between p-4 sm:p-6 group cursor-pointer focus:outline-none focus:ring-4 ${themeStyles.borderGlow}`}
                >
                  {activeSlide.match.posterUrl && (
                    <img
                      src={activeSlide.match.posterUrl}
                      alt={activeSlide.match.title}
                      className="absolute inset-0 h-full w-full object-cover opacity-35 transition duration-500 group-hover:scale-105"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/55 to-black/70 pointer-events-none" />

                  <div className="relative z-10 flex items-center justify-between gap-2 flex-wrap">
                    <span
                      className={`rounded-full px-3 py-1 text-[10.5px] font-black uppercase tracking-widest ${
                        activeSlide.match.isLive
                          ? "bg-red-600 text-white animate-pulse"
                          : "bg-amber-500/25 border border-amber-400/60 text-amber-200"
                      }`}
                    >
                      {activeSlide.match.isLive ? "● LIVE GAME STREAM" : "⏰ UPCOMING GAME"}
                    </span>
                    <span className="rounded-full bg-black/80 border border-cyan-400/45 px-3 py-1 text-[10.5px] font-extrabold text-cyan-200">
                      {activeSlide.match.sportIcon} {activeSlide.match.sportLabel} •{" "}
                      {activeSlide.match.sources.length} Source Hub
                      {activeSlide.match.sources.length === 1 ? "" : "s"}
                    </span>
                  </div>

                  {/* Center Matchup Visual */}
                  <div className="relative z-10 flex items-center justify-center gap-4 sm:gap-8 py-3">
                    {activeSlide.match.homeTeam && activeSlide.match.awayTeam ? (
                      <>
                        <div className="flex flex-col items-center gap-1.5 max-w-[38%]">
                          {activeSlide.match.homeTeam.badgeUrl && (
                            <img
                              src={activeSlide.match.homeTeam.badgeUrl}
                              alt=""
                              className="h-14 w-14 sm:h-20 sm:w-20 object-contain drop-shadow-xl"
                            />
                          )}
                          <span className="text-xs sm:text-base font-black text-white text-center line-clamp-1">
                            {activeSlide.match.homeTeam.name}
                          </span>
                        </div>
                        <span className="text-lg sm:text-2xl font-black text-amber-300">
                          VS
                        </span>
                        <div className="flex flex-col items-center gap-1.5 max-w-[38%]">
                          {activeSlide.match.awayTeam.badgeUrl && (
                            <img
                              src={activeSlide.match.awayTeam.badgeUrl}
                              alt=""
                              className="h-14 w-14 sm:h-20 sm:w-20 object-contain drop-shadow-xl"
                            />
                          )}
                          <span className="text-xs sm:text-base font-black text-white text-center line-clamp-1">
                            {activeSlide.match.awayTeam.name}
                          </span>
                        </div>
                      </>
                    ) : (
                      <div className="text-center space-y-1">
                        <span className="text-4xl">{activeSlide.match.sportIcon}</span>
                        <h2 className="text-xl sm:text-2xl font-black text-white">
                          {activeSlide.match.title}
                        </h2>
                      </div>
                    )}
                  </div>

                  <div className="relative z-10 bg-black/75 backdrop-blur-md p-3 sm:p-3.5 rounded-2xl border border-white/15 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                        Picked Because You Watch {activeSlide.match.sportLabel}
                      </p>
                      <h2 className="text-sm sm:text-lg font-black text-white truncate">
                        {activeSlide.match.title}
                      </h2>
                    </div>
                    <span className="rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 px-4 py-2 text-xs font-black uppercase text-white shrink-0">
                      ▶ Watch Multi-Server →
                    </span>
                  </div>
                </button>
              ) : (
                <Link
                  to="/details"
                  search={{
                    id: String(activeSlide.item.id),
                    type: activeSlide.item.media_type,
                  }}
                  onClick={() =>
                    recordSportWatch(
                      activeSlide.item.sportId,
                      2,
                      activeSlide.item.title
                    )
                  }
                  className={`w-full overflow-hidden rounded-[24px] border ${themeStyles.borderGlow} bg-gradient-to-br ${themeStyles.cardGradient} shadow-2xl relative h-[320px] sm:h-[360px] flex flex-col group focus:outline-none focus:ring-4 ${themeStyles.borderGlow}`}
                >
                  <div className="absolute inset-0 w-full h-full overflow-hidden bg-black">
                    {activeSlide.item.posterUrl && (
                      <img
                        src={
                          activeSlide.item.backdrop_path
                            ? `https://image.tmdb.org/t/p/w780${activeSlide.item.backdrop_path}`
                            : activeSlide.item.posterUrl
                        }
                        alt={activeSlide.item.title}
                        className="absolute inset-0 h-full w-full object-cover object-center opacity-90 transition duration-500 group-hover:scale-105"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#050b16]/92 via-black/35 to-transparent"></div>
                  </div>

                  <div className="absolute top-3 left-3 z-10">
                    <span className="rounded-full bg-black/80 border border-amber-400/60 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-amber-200">
                      {activeSlide.item.sportIcon} {activeSlide.item.sportLabel} On Demand • For You
                    </span>
                  </div>

                  <div className="absolute inset-x-0 bottom-0 p-3 sm:p-4 flex flex-col justify-end z-10">
                    <div className="bg-black/68 backdrop-blur-md p-3 sm:p-3.5 rounded-2xl border border-white/10 flex flex-col space-y-1 shadow-2xl text-left">
                      <div className="flex items-center flex-wrap gap-2 min-w-0">
                        <h2 className="text-base sm:text-lg font-black text-white leading-snug truncate max-w-full">
                          {activeSlide.item.title}
                        </h2>
                        {activeSlide.item.vote_average > 0 && (
                          <span className="rounded-full border border-yellow-400/40 bg-gradient-to-r from-amber-500/20 to-yellow-500/10 px-2 py-0.5 text-yellow-200 text-[10px] font-semibold shrink-0">
                            ⭐ {activeSlide.item.vote_average.toFixed(1)}
                          </span>
                        )}
                        {activeSlide.item.year && (
                          <span className="text-[11px] text-slate-300 font-medium shrink-0">
                            {activeSlide.item.year}
                          </span>
                        )}
                      </div>
                      <p className="text-xs leading-relaxed text-slate-300 line-clamp-1">
                        {activeSlide.item.overview || `Watch ${activeSlide.item.sportLabel} on demand`}
                      </p>
                    </div>
                  </div>
                </Link>
              )}

              {/* Carousel Navigation Arrows & Expanded Slot Counter */}
              {carouselSlides.length > 1 && (
                <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Previous featured slide"
                    onClick={() =>
                      setCurrentHeroIndex(
                        (prev) => (prev - 1 + carouselSlides.length) % carouselSlides.length
                      )
                    }
                    className="h-7 w-7 rounded-full bg-black/75 hover:bg-black border border-white/20 text-xs font-black text-white cursor-pointer flex items-center justify-center"
                  >
                    ◀
                  </button>
                  <span className="rounded-full bg-black/75 border border-white/15 px-2.5 py-1 text-[10px] font-extrabold text-zinc-200">
                    {safeHeroIndex + 1} / {carouselSlides.length}
                  </span>
                  <button
                    type="button"
                    aria-label="Next featured slide"
                    onClick={() =>
                      setCurrentHeroIndex((prev) => (prev + 1) % carouselSlides.length)
                    }
                    className="h-7 w-7 rounded-full bg-black/75 hover:bg-black border border-white/20 text-xs font-black text-white cursor-pointer flex items-center justify-center"
                  >
                    ▶
                  </button>
                </div>
              )}
            </div>
          ) : (
            <section
              className={`mb-4 w-full max-w-5xl overflow-hidden rounded-[24px] border ${themeStyles.borderGlow} bg-gradient-to-br ${themeStyles.cardGradient} shadow-2xl relative h-[320px] sm:h-[360px] flex flex-col items-center justify-center`}
            >
              <div className="text-slate-300 text-center px-4">
                {loading ? `Loading ${activeTab}...` : error ?? "No media found in this section."}
              </div>
            </section>
          )}

          {/* RESTORED MOVIE CLUB & MESSENGER QUICK-ACCESS BANNER ON HOME */}
          {activeTab === "Home" && remoteBranding.movieClubEnabled !== false && (
            <div className={`relative mb-4 w-full max-w-5xl overflow-hidden rounded-2xl border ${themeStyles.borderGlow} bg-black/75 px-4 py-3 shadow-xl`}>
              <div
                className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-30"
                style={{
                  backgroundImage: `url(${IMG_IDX_MOVIE_CLUB_BANNER})`,
                  filter: "var(--rabtv-idx-plate-filter)",
                }}
                aria-hidden="true"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/85 via-black/65 to-black/75" aria-hidden="true" />
              <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="min-w-0 text-left">
                  <p className="text-xs sm:text-sm font-black text-white flex items-center gap-1.5">
                    <span>🎬 RABBiT TV Movie Club</span>
                    <span className="rounded-full bg-amber-500/20 border border-amber-400/50 px-2 py-0.5 text-[9.5px] font-black uppercase text-amber-200">
                      Community
                    </span>
                  </p>
                  <p className="text-[11px] text-zinc-300 leading-snug">
                    Browse member watchlists, rate titles, add Watch Buddy friends &amp; plan movie nights.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={() => navigate({ to: "/community" as any })}
                    className={`rounded-xl px-4 py-2 text-xs font-black text-white cursor-pointer transition hover:scale-105 ${themeStyles.btnActive}`}
                  >
                    🎬 Open Movie Club →
                  </button>
                  {chatVisible && (
                    <button
                      type="button"
                      onClick={() => triggerOpenUserChat({ initialTab: "chats" })}
                      className="rounded-xl border border-white/20 bg-black/75 hover:bg-white/15 px-3.5 py-2 text-xs font-black text-cyan-200 hover:text-white cursor-pointer transition hover:scale-105"
                    >
                      💬 Messenger
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab !== "My List" && activeTab !== "Sports On Demand" && (
            <section className="mb-4 space-y-2.5 flex flex-col items-center justify-center text-center w-full">
              <div className="flex justify-center w-full">
                <div className="w-full max-w-3xl flex justify-center">
                  <ScrollPillBar
                    options={genreCategories.map((genre) => ({ id: genre, label: genre }))}
                    activeId={selectedGenre}
                    onSelect={(id) => setSelectedGenre(id)}
                    appTheme={appTheme}
                    getPrimaryBgColor={getPrimaryBgColor}
                  />
                </div>
              </div>

              <div className="flex justify-center w-full">
                <ProviderLogoBar
                  activeProvider={providerFilter}
                  onSelectProvider={handleProviderSelect}
                  appTheme={appTheme}
                />
              </div>
            </section>
          )}

          {activeTab === "My List" && (
            <section className="mb-4 flex flex-wrap items-center justify-center gap-2 border-b border-white/10 pb-3 px-2 text-center w-full max-w-4xl mx-auto">
              <button
                type="button"
                onClick={() => setMyListSubTab("all")}
                className={`rounded-xl px-4 py-2 text-xs font-bold transition border ${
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
                className={`rounded-xl px-4 py-2 text-xs font-bold transition border ${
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
                className={`rounded-xl px-4 py-2 text-xs font-bold transition border ${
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
                className={`rounded-xl px-4 py-2 text-xs font-bold transition border ${
                  myListSubTab === "favorites"
                    ? "bg-gradient-to-r from-amber-500 via-amber-600 to-yellow-600 text-white shadow-lg shadow-amber-600/30 border-amber-400/30"
                    : `bg-gradient-to-r ${themeStyles.cardGradient} text-slate-200 ${themeStyles.borderGlow} hover:brightness-125`
                }`}
              >
                ⭐ Favorites ({savedFavorites.length})
              </button>
            </section>
          )}

          {activeTab === "Sports On Demand" ? (
            <div className="mb-6 px-1 w-full max-w-7xl">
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
          <section className="mb-6 px-1 w-full max-w-7xl">
            <div className="mb-3 flex items-center justify-between px-2">
              <h3 className="text-lg font-bold text-white">
                {activeTab === "My List" ? "Saved Catalog" : `${activeTab} Catalog`}
              </h3>
              <span className={`text-xs font-medium ${themeStyles.accentText}`}>
                {filteredItems.length} titles available
              </span>
            </div>

            {filteredItems.length > 0 ? (
              <div className={gridColsClass}>
                {filteredItems.map((item) => (
                  <MemoizedMediaCard item={item} key={item.id} />
                ))}
              </div>
            ) : (
              <div
                className={`rounded-[20px] bg-gradient-to-r ${themeStyles.cardGradient} border ${themeStyles.borderGlow} p-6 text-center mx-2`}
              >
                <p className="text-sm text-slate-300">
                  {activeTab === "My List"
                    ? "No saved titles in this section yet. Open any movie or show to save it!"
                    : loading
                    ? `Loading ${activeTab} content...`
                    : error ?? "No titles available in this view."}
                </p>
              </div>
            )}
          </section>
          )}

          {canScrollDown && showScrollReminder && (
            <div
              className="fixed bottom-4 left-0 right-0 z-50 flex items-center justify-center pointer-events-none animate-flash-twice"
              onAnimationEnd={() => setShowScrollReminder(false)}
            >
              <style>{`
                @keyframes flashTwice {
                  0% { opacity: 0; }
                  25% { opacity: 1; }
                  50% { opacity: 0; }
                  75% { opacity: 1; }
                  100% { opacity: 0; }
                }
                .animate-flash-twice {
                  animation: flashTwice 8s ease-in-out forwards;
                }
              `}</style>
              <div className="flex flex-col items-center gap-0.5 bg-black/10 backdrop-blur-md px-4 py-2 rounded-xl border border-white/10 shadow-2xl">
                <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-white opacity-100">
                  More Content Below
                </span>
                <span className={`text-xl font-black animate-slow-glow ${getThemeArrowColor(appTheme)} opacity-100`}>
                  ⌄
                </span>
              </div>
            </div>
          )}

          {activeTab === "My List" && suggestedItems.length > 0 && (
            <section className="mb-8 px-1 pt-4 border-t border-white/10 w-full max-w-7xl">
              <div className="mb-3 flex items-center justify-between px-2">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <span>✨ Suggested For You</span>
                </h3>
                <span className={`text-xs font-medium ${themeStyles.accentText}`}>
                  Curated based on your favorites & history genres
                </span>
              </div>
              <div className={gridColsClass}>
                {suggestedItems.map((item) => (
                  <MemoizedMediaCard item={item} key={`suggested-${item.id}`} />
                ))}
              </div>
            </section>
          )}

          {activeTab !== "My List" && activeTab !== "Sports On Demand" && totalPages > 1 && (
            <div
              className={`mb-6 flex items-center justify-center gap-3 rounded-2xl bg-gradient-to-r ${themeStyles.cardGradient} border ${themeStyles.borderGlow} p-3 mx-2 w-full max-w-md`}
            >
              <button
                type="button"
                onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                disabled={page <= 1 || loading}
                className="rounded-xl bg-slate-800 px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-700 disabled:opacity-40 focus:outline-none focus:ring-4"
              >
                ◀ Previous
              </button>

              <span className={`text-xs font-bold ${themeStyles.accentText}`}>
                Page {page} of {totalPages}
              </span>

              <button
                type="button"
                onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
                disabled={page >= totalPages || loading}
                className={`rounded-xl ${themeStyles.btnActive} px-3 py-2 text-xs font-semibold shadow transition disabled:opacity-40 focus:outline-none focus:ring-4`}
              >
                Next ▶
              </button>
            </div>
          )}

          <div className="mt-8 mb-4 text-center">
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
    </main>
  );
}