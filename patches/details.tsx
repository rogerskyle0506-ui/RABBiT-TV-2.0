// patches/details.tsx
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  type AppTheme,
  type CardSize,
  type PosterAppearanceClasses,
  getSavedTheme,
  getSavedCardSize,
  getSavedUserAge,
  isAllowedForAge,
  getPosterAppearanceClasses,
  getOptimalTmdbImageWidth,
  getHardwareLimits,
  getReducedMotion,
  getLargeButtons,
  getGlowIntensity,
  getClockFormat,
  formatAppTime,
  getKidsModeLocked,
} from "@/lib/settings";
import { reportBrokenLink, isTitleBroken } from "@/lib/broken-links";
import { MediaCard } from "@/routes/index";
import type { MediaItem } from "@/lib/tmdb-scraper";
import {
  readTmdbDetailsDiskCache,
  saveTmdbDetailsDiskCache,
  getCachedArtworkSrcSync,
  queueArtworkBatch,
} from "@/lib/device-vault";
import {
  indexFullTitleDetailsToDevice,
  indexMediaItemsToDevice,
} from "@/lib/tmdb-catalog-sync";
import {
  saveWatchProgress,
  getRawWatchHistory,
  isTitleDisliked,
  isTitleWatched,
  setTitleWatchedStatus,
} from "@/lib/watch-history";
import { AppWallpaper } from "@/components/AppWallpaper";
import { TitleCommunitySection } from "@/components/TitleCommunitySection";
import {
  buildStreamStatusKey,
  reportStreamDown,
} from "@/lib/stream-status";
import {
  DetailsTopStatusBanner,
  StreamStatusActionBar,
} from "@/components/StreamStatusOverlay";
import { bgAudio } from "@/lib/background-audio";
import {
  getCustomShelves,
  createCustomShelf,
  toggleItemInShelf,
  getShelfIdsForItem,
  CUSTOM_SHELVES_EVENT,
  type CustomShelf,
} from "@/lib/custom-shelves";
import {
  getCachedEpisodeAlerts,
  EPISODE_RADAR_UPDATED_EVENT,
  type EpisodeRadarAlert,
} from "@/lib/episode-radar";
import {
  MY_LIST_STORAGE_KEY,
  FAVORITES_STORAGE_KEY,
  RABBIT_TV_BUTTON_WRAPPER_URL,
  RABBIT_TV_PILL_TRACK_URL,
  RABBIT_TV_PILL_INACTIVE_URL,
  RABBIT_TV_PILL_ACTIVE_URL,
  RABBIT_TV_PLAY_PRIMARY_URL,
  RABBIT_TV_ACTION_SECONDARY_URL,
  RABBIT_TV_DETAILS_PANEL_URL,
  COLLECTION_CACHE_TTL_MS,
  safeSaveCollectionCache,
  getDetailsThemeTokens,
  type FranchisePart,
  type FranchiseCollection,
} from "@/components/details/details-theme";
import {
  DetailsTopUtilityBar,
  DetailsHeroCard,
} from "@/components/details/DetailsHero";
import {
  DetailsCastSection,
  DetailsStatsGrid,
  DetailsFranchiseShelf,
  CustomShelfPickerModal,
} from "@/components/details/DetailsSections";

export const Route = createFileRoute("/details")({
  component: DetailsPage,
  validateSearch: (search: Record<string, unknown>) => ({
    id: search.id != null ? String(search.id) : "",
    type: search.type != null ? String(search.type).toLowerCase() : "movie",
  }),
});

export function DetailsPage() {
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

  const mediaId = rawId.replace(/^(movie|tv)-/i, "").trim();
  const urlType: "movie" | "tv" =
    inferredType || (search.type === "tv" ? "tv" : "movie");

  const [mediaType, setMediaType] = useState<"movie" | "tv">(urlType);
  const [mediaDetails, setMediaDetails] = useState<any>(null);
  const [recommendations, setRecommendations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [appTheme, setAppTheme] = useState<AppTheme>(() => getSavedTheme());
  const [cardSize, setCardSize] = useState<CardSize>(() => getSavedCardSize());
  const [userAge, setUserAge] = useState<number>(() => getSavedUserAge());
  const [kidsLocked, setKidsLocked] = useState<boolean>(() =>
    getKidsModeLocked()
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
  const [largeButtons, setLargeButtons] = useState<boolean>(() =>
    getLargeButtons()
  );
  const [glowOff, setGlowOff] = useState<boolean>(
    () => getGlowIntensity() === "off"
  );
  const [isLowRam, setIsLowRam] = useState<boolean>(
    () => getHardwareLimits().effectiveMode === "low"
  );
  const [clockFormat, setClockFormat] = useState(() => getClockFormat());

  const [inMyList, setInMyList] = useState(false);
  const [inFavorites, setInFavorites] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const [season, setSeason] = useState(1);
  const [episode, setEpisode] = useState(1);
  const [seasonEpisodes, setSeasonEpisodes] = useState<any[]>([]);

  const [isSeasonOpen, setIsSeasonOpen] = useState(false);
  const [isEpisodeOpen, setIsEpisodeOpen] = useState(false);

  const [canScrollDown, setCanScrollDown] = useState(false);
  const [showScrollReminder, setShowScrollReminder] = useState(false);

  // Cover Art Flip & Trailer State
  const [isFlipped, setIsFlipped] = useState(false);
  const [trailerKey, setTrailerKey] = useState<string | null>(null);
  const [trailerLoaded, setTrailerLoaded] = useState(false);
  const [historyTick, setHistoryTick] = useState(0);

  // Franchise Collection, Custom Shelves & New Episode Radar state
  const [franchiseCollection, setFranchiseCollection] =
    useState<FranchiseCollection | null>(null);
  const [customShelves, setCustomShelves] = useState<CustomShelf[]>(() =>
    getCustomShelves()
  );
  const [itemShelfIds, setItemShelfIds] = useState<string[]>([]);
  const [showShelfModal, setShowShelfModal] = useState(false);
  const [tvRadarAlert, setTvRadarAlert] = useState<EpisodeRadarAlert | null>(
    null
  );

  const wasAudioPlayingRef = useRef<boolean>(false);
  const seasonRef = useRef<HTMLDivElement>(null);
  const episodeRef = useRef<HTMLDivElement>(null);
  const feedbackTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    setMediaType(urlType);
    setSeason(1);
    setEpisode(1);
    setMediaDetails(null);
    setRecommendations([]);
    setLoading(true);
    setIsFlipped(false);
    setTrailerKey(null);
    setTrailerLoaded(false);
    setFranchiseCollection(null);
    setShowShelfModal(false);
  }, [mediaId, urlType]);

  // Allow Escape key to exit trailer flip or custom shelf modal on TV remotes / keyboards
  useEffect(() => {
    if (!isFlipped && !showShelfModal) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsFlipped(false);
        setShowShelfModal(false);
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isFlipped, showShelfModal]);

  // Manage background audio mute/resume during trailer playback
  useEffect(() => {
    if (isFlipped) {
      const audioEl = (bgAudio as any)?.audio || (bgAudio as any)?.element;
      const currentlyPlaying =
        typeof (bgAudio as any)?.isPlaying === "function"
          ? (bgAudio as any).isPlaying()
          : Boolean((bgAudio as any)?.playing || (audioEl && !audioEl.paused));

      if (currentlyPlaying) {
        wasAudioPlayingRef.current = true;
      }

      if (typeof (bgAudio as any)?.mute === "function") {
        (bgAudio as any).mute();
      } else if (typeof (bgAudio as any)?.setMuted === "function") {
        (bgAudio as any).setMuted(true);
      } else {
        bgAudio.pause();
      }
    } else {
      if (typeof (bgAudio as any)?.unmute === "function") {
        (bgAudio as any).unmute();
      } else if (typeof (bgAudio as any)?.setMuted === "function") {
        (bgAudio as any).setMuted(false);
      }
      if (
        wasAudioPlayingRef.current &&
        typeof (bgAudio as any)?.play === "function"
      ) {
        try {
          (bgAudio as any).play();
        } catch {
          // Ignore autoplay restriction if any
        }
        wasAudioPlayingRef.current = false;
      }
    }
  }, [isFlipped]);

  useEffect(() => {
    let rafPending = false;
    const checkVerticalScroll = () => {
      if (rafPending) return;
      rafPending = true;
      window.requestAnimationFrame(() => {
        rafPending = false;
        const scrollTop = window.scrollY || document.documentElement.scrollTop;
        const scrollHeight = document.documentElement.scrollHeight;
        const clientHeight = window.innerHeight;
        setCanScrollDown(scrollTop + clientHeight < scrollHeight - 100);
      });
    };
    checkVerticalScroll();
    window.addEventListener("scroll", checkVerticalScroll, { passive: true });
    window.addEventListener("resize", checkVerticalScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", checkVerticalScroll);
      window.removeEventListener("resize", checkVerticalScroll);
    };
  }, [recommendations, loading]);

  useEffect(() => {
    let inactivityTimer: ReturnType<typeof setTimeout>;
    const resetInactivityTimer = () => {
      clearTimeout(inactivityTimer);
      setShowScrollReminder(false);
      if (canScrollDown && !reducedMotion) {
        inactivityTimer = setTimeout(() => setShowScrollReminder(true), 30000);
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

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        seasonRef.current &&
        !seasonRef.current.contains(event.target as Node)
      ) {
        setIsSeasonOpen(false);
      }
      if (
        episodeRef.current &&
        !episodeRef.current.contains(event.target as Node)
      ) {
        setIsEpisodeOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    const loadSettings = () => {
      const nextTheme = getSavedTheme();
      setAppTheme(nextTheme);
      setCardSize(getSavedCardSize());
      setUserAge(getSavedUserAge());
      setKidsLocked(getKidsModeLocked());
      setPosterAppearance(getPosterAppearanceClasses(nextTheme));
      setPosterWidth(getOptimalTmdbImageWidth());
      setReducedMotion(getReducedMotion());
      setLargeButtons(getLargeButtons());
      setGlowOff(getGlowIntensity() === "off");
      setIsLowRam(getHardwareLimits().effectiveMode === "low");
      setClockFormat(getClockFormat());
    };
    const onHistorySync = () => setHistoryTick((t) => t + 1);
    loadSettings();
    window.addEventListener("storage", loadSettings);
    window.addEventListener("rabtv_settings_updated", loadSettings);
    window.addEventListener("rabtv_ram_mode_updated", loadSettings);
    window.addEventListener("rabtv_watch_history_updated", onHistorySync);
    window.addEventListener("rabtv_disliked_updated", onHistorySync);
    return () => {
      window.removeEventListener("storage", loadSettings);
      window.removeEventListener("rabtv_settings_updated", loadSettings);
      window.removeEventListener("rabtv_ram_mode_updated", loadSettings);
      window.removeEventListener("rabtv_watch_history_updated", onHistorySync);
      window.removeEventListener("rabtv_disliked_updated", onHistorySync);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimeoutRef.current) clearTimeout(feedbackTimeoutRef.current);
    };
  }, []);

  // Fallback TMDB /videos fetch ONLY when details loaded from legacy cache without videos
  useEffect(() => {
    if (!mediaId || trailerKey || trailerLoaded || loading) return;
    if (Array.isArray(mediaDetails?.videos?.results)) {
      const vids = mediaDetails.videos.results;
      const tr =
        vids.find((v: any) => v.type === "Trailer" && v.site === "YouTube") ||
        vids.find((v: any) => v.site === "YouTube") ||
        vids[0];
      if (tr?.key) setTrailerKey(String(tr.key));
      setTrailerLoaded(true);
      return;
    }

    let active = true;
    const controller = new AbortController();
    async function fetchTrailer() {
      try {
        const apiKey = import.meta.env.VITE_TMDB_API_KEY as string;
        if (!apiKey) return;
        const res = await fetch(
          `https://api.themoviedb.org/3/${mediaType}/${mediaId}/videos?api_key=${apiKey}&language=en-US`,
          { signal: controller.signal }
        );
        const data = await res.json();
        if (!active) return;
        const videos = data.results || [];
        const trailer =
          videos.find(
            (v: any) => v.type === "Trailer" && v.site === "YouTube"
          ) ||
          videos.find((v: any) => v.site === "YouTube") ||
          videos[0];

        if (trailer && trailer.key) {
          setTrailerKey(String(trailer.key));
        }
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          console.error("Failed to fetch trailer from TMDB", err);
        }
      } finally {
        if (active) setTrailerLoaded(true);
      }
    }
    void fetchTrailer();
    return () => {
      active = false;
      controller.abort();
    };
  }, [mediaId, mediaType, trailerKey, trailerLoaded, loading, mediaDetails]);

  useEffect(() => {
    let active = true;
    async function fetchSeasonEpisodes() {
      if (mediaType !== "tv" || !mediaId) return;
      try {
        const apiKey = import.meta.env.VITE_TMDB_API_KEY as string;
        const res = await fetch(
          `https://api.themoviedb.org/3/tv/${mediaId}/season/${season}?api_key=${apiKey}`
        );
        const data = await res.json();
        if (active) {
          setSeasonEpisodes(data.episodes || []);
        }
      } catch (err) {
        console.error("Failed to load season episodes", err);
        if (active) setSeasonEpisodes([]);
      }
    }
    void fetchSeasonEpisodes();
    return () => {
      active = false;
    };
  }, [season, mediaId, mediaType]);

  const activeTheme = useMemo(
    () => getDetailsThemeTokens(appTheme),
    [appTheme]
  );
  const prefixedId = `${mediaType}-${mediaId}`;

  const isSeenTitle = useMemo(() => {
    void historyTick;
    return mediaId ? isTitleWatched(mediaId) : false;
  }, [mediaId, historyTick]);

  const mediaStatusBadge = useMemo(() => {
    void historyTick;
    if (!mediaId) return null;
    const cleanId = String(mediaId);
    const prefId = `${mediaType}-${cleanId}`;

    if (isTitleBroken(cleanId) || isTitleBroken(prefId)) {
      return (
        <span className="absolute top-3.5 left-3.5 z-20 rounded-xl bg-red-700/95 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-widest text-white border border-red-400/50 shadow-lg">
          ⚠️ Reported Broken
        </span>
      );
    }

    if (isTitleDisliked(cleanId) || isTitleDisliked(prefId)) {
      return (
        <span className="absolute top-3.5 left-3.5 z-20 rounded-xl bg-black/90 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-widest text-white border border-white/25 shadow-lg">
          👎 Disliked
        </span>
      );
    }

    try {
      const history = getRawWatchHistory();
      const match = history.find(
        (h) =>
          String(h.id) === prefId ||
          String(h.id) === cleanId ||
          String(h.mediaId) === cleanId
      );

      if (match) {
        if (match.confirmedCompleted || (match.progressPercent ?? 0) >= 100) {
          return (
            <span className="absolute top-3.5 left-3.5 z-20 rounded-xl bg-emerald-600/95 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-widest text-white border border-emerald-300/50 shadow-lg">
              ✓ Completed
            </span>
          );
        }
        if ((match.progressPercent ?? 0) > 0) {
          return (
            <span
              className={`absolute top-3.5 left-3.5 z-20 rounded-xl px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-widest border shadow-lg ${activeTheme.badge}`}
            >
              ⏳ In Progress ({match.progressPercent}%)
            </span>
          );
        }
      }
    } catch (e) {
      console.error("Failed to read watch history badge status", e);
    }

    return null;
  }, [mediaId, mediaType, activeTheme.badge, historyTick]);

  useEffect(() => {
    if (!mediaId || !mediaDetails) return;
    try {
      const myList = JSON.parse(
        localStorage.getItem(MY_LIST_STORAGE_KEY) || "[]"
      );
      setInMyList(
        Array.isArray(myList) &&
          myList.some(
            (item: any) =>
              item.id === prefixedId || String(item.mediaId) === mediaId
          )
      );
      const favs = JSON.parse(
        localStorage.getItem(FAVORITES_STORAGE_KEY) || "[]"
      );
      setInFavorites(
        Array.isArray(favs) &&
          favs.some(
            (item: any) =>
              item.id === prefixedId || String(item.mediaId) === mediaId
          )
      );
    } catch (err) {
      console.error("Error reading saved catalog lists", err);
    }
  }, [mediaId, mediaDetails, mediaType, prefixedId]);

  useEffect(() => {
    let cancelled = false;

    async function fetchDetailsWithCache() {
      if (!mediaId) {
        setLoading(false);
        setMediaDetails(null);
        return;
      }

      const apiKey = import.meta.env.VITE_TMDB_API_KEY as string;
      let activeFetchType: "movie" | "tv" = urlType;

      const filterRecs = (rawRecs: any[], mType: "movie" | "tv") =>
        (Array.isArray(rawRecs) ? rawRecs : []).filter(
          (item: any) =>
            !isTitleBroken(String(item.id)) &&
            !isTitleBroken(`${mType}-${item.id}`) &&
            !isTitleDisliked(String(item.id)) &&
            !isTitleDisliked(`${mType}-${item.id}`)
        );

      try {
        // 1. DISK-FIRST CHECK: Read full details + recommendations + trailer from
        //    `Android/data/.../RABBiT-TV/tmdb_cache/details_<type>_<id>.json` (0 TMDB API calls!)
        const diskBundle =
          (await readTmdbDetailsDiskCache<{
            mediaType: "movie" | "tv";
            details: any;
            recommendations: any[];
            trailerKey?: string | null;
          }>(activeFetchType, mediaId, false)) ||
          (await readTmdbDetailsDiskCache<{
            mediaType: "movie" | "tv";
            details: any;
            recommendations: any[];
            trailerKey?: string | null;
          }>(activeFetchType === "movie" ? "tv" : "movie", mediaId, false));

        if (diskBundle?.details && diskBundle.details.success !== false) {
          if (!cancelled) {
            const resolvedType = diskBundle.mediaType || activeFetchType;
            setMediaType(resolvedType);
            setMediaDetails(diskBundle.details);
            setRecommendations(filterRecs(diskBundle.recommendations, resolvedType));
            if (diskBundle.trailerKey) setTrailerKey(diskBundle.trailerKey);
            setTrailerLoaded(true);
            setLoading(false);
          }
          // Ensure indexed + cover art queued even if artwork was pruned earlier
          void indexFullTitleDetailsToDevice(
            diskBundle.mediaType || activeFetchType,
            diskBundle.details
          );
          return;
        }

        // Fast preview from localStorage while fetching fresh full payload
        const cacheKey = `rabtv_cache_${activeFetchType}_${mediaId}`;
        const cachedItem = localStorage.getItem(cacheKey);
        if (cachedItem) {
          const { data, timestamp } = JSON.parse(cachedItem);
          if (
            Date.now() - timestamp < 21600000 &&
            data &&
            data.success !== false
          ) {
            if (!cancelled) {
              const isTv = !!(data?.seasons || data?.number_of_seasons);
              setMediaType(isTv ? "tv" : activeFetchType);
              setMediaDetails(data);
              setLoading(false);
            }
          }
        }

        // 2. Fetch full details + videos + credits + external_ids in 1 TMDB call
        let res = await fetch(
          `https://api.themoviedb.org/3/${activeFetchType}/${mediaId}?api_key=${apiKey}&append_to_response=credits,external_ids,videos`
        );
        let data = await res.json();

        if (!data || data.success === false || data.status_code) {
          const otherType: "movie" | "tv" =
            activeFetchType === "movie" ? "tv" : "movie";
          res = await fetch(
            `https://api.themoviedb.org/3/${otherType}/${mediaId}?api_key=${apiKey}&append_to_response=credits,external_ids,videos`
          );
          data = await res.json();
          if (data && data.success !== false && !data.status_code) {
            activeFetchType = otherType;
          }
        }

        if (cancelled) return;

        let extractedTrailer: string | null = null;
        if (data && data.success !== false && !data.status_code) {
          const isTv =
            !!(data?.seasons || data?.number_of_seasons) ||
            activeFetchType === "tv";
          const resolvedType: "movie" | "tv" = isTv ? "tv" : "movie";
          setMediaType(resolvedType);

          const vids = data?.videos?.results || [];
          const tr =
            vids.find((v: any) => v.type === "Trailer" && v.site === "YouTube") ||
            vids.find((v: any) => v.site === "YouTube") ||
            vids[0];
          if (tr?.key) {
            extractedTrailer = String(tr.key);
            setTrailerKey(extractedTrailer);
          }
          setTrailerLoaded(true);

          try {
            localStorage.setItem(
              `rabtv_cache_${resolvedType}_${mediaId}`,
              JSON.stringify({ data, timestamp: Date.now() })
            );
          } catch {
            // Ignore storage quota errors on 1-2GB sticks
          }
          setMediaDetails(data);

          // Index full title details + download cover art & backdrop onto phone disk
          void indexFullTitleDetailsToDevice(resolvedType, data);

          const recRes = await fetch(
            `https://api.themoviedb.org/3/${resolvedType}/${mediaId}/recommendations?api_key=${apiKey}&language=en-US&page=1`
          );
          const recData = await recRes.json();
          const rawRecs = Array.isArray(recData?.results) ? recData.results : [];

          // Persist complete details + recommendations + trailer bundle on disk for 24h!
          void saveTmdbDetailsDiskCache(resolvedType, mediaId, {
            mediaType: resolvedType,
            details: data,
            recommendations: rawRecs.slice(0, 20),
            trailerKey: extractedTrailer,
          });

          // Index recommended titles + download their cover art in background
          const recMediaItems: MediaItem[] = rawRecs.slice(0, 12).map((r: any) => {
            const rType: "movie" | "tv" =
              r.media_type === "tv" || r.name || !r.title ? "tv" : "movie";
            return {
              id: `${rType}-${r.id}`,
              title: String(r.title || r.name || "Untitled"),
              description: String(r.overview || ""),
              image: r.poster_path
                ? `https://image.tmdb.org/t/p/w500${r.poster_path}`
                : "",
              href: `/details?id=${r.id}&type=${rType}`,
              genre: rType === "tv" ? "TV SHOW" : "MOVIE",
              year: String(r.release_date || r.first_air_date || "").split("-")[0] || undefined,
              rating: r.vote_average ? Number(r.vote_average).toFixed(1) : undefined,
              mediaType: rType,
            };
          });
          void indexMediaItemsToDevice(recMediaItems, {
            queueArtwork: true,
            maxArtwork: 10,
            priorityArtwork: false,
          });

          if (!cancelled) {
            setRecommendations(filterRecs(rawRecs, resolvedType));
          }
        } else {
          setMediaDetails(null);
        }
      } catch (err) {
        console.error("Failed to load details and recommendations", err);
        // Offline fallback: serve stale on-device details cache if available!
        const stale =
          (await readTmdbDetailsDiskCache<{
            mediaType: "movie" | "tv";
            details: any;
            recommendations: any[];
            trailerKey?: string | null;
          }>(activeFetchType, mediaId, true)) ||
          (await readTmdbDetailsDiskCache<{
            mediaType: "movie" | "tv";
            details: any;
            recommendations: any[];
            trailerKey?: string | null;
          }>(activeFetchType === "movie" ? "tv" : "movie", mediaId, true));
        if (!cancelled && stale?.details) {
          setMediaType(stale.mediaType || activeFetchType);
          setMediaDetails(stale.details);
          setRecommendations(
            filterRecs(stale.recommendations, stale.mediaType || activeFetchType)
          );
          if (stale.trailerKey) setTrailerKey(stale.trailerKey);
        } else if (!cancelled) {
          setMediaDetails(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void fetchDetailsWithCache();
    return () => {
      cancelled = true;
    };
  }, [mediaId, urlType]);

  // Sync Custom Watchlist Shelves & TV New Episode Radar badge
  useEffect(() => {
    const syncShelvesAndRadar = () => {
      setCustomShelves(getCustomShelves());
      setItemShelfIds(getShelfIdsForItem(mediaId, mediaType));
      const alerts = getCachedEpisodeAlerts();
      setTvRadarAlert(mediaType === "tv" ? alerts[mediaId] || null : null);
    };

    syncShelvesAndRadar();
    window.addEventListener(CUSTOM_SHELVES_EVENT, syncShelvesAndRadar);
    window.addEventListener(EPISODE_RADAR_UPDATED_EVENT, syncShelvesAndRadar);
    return () => {
      window.removeEventListener(CUSTOM_SHELVES_EVENT, syncShelvesAndRadar);
      window.removeEventListener(
        EPISODE_RADAR_UPDATED_EVENT,
        syncShelvesAndRadar
      );
    };
  }, [mediaId, mediaType]);

  // Fetch Franchise & Movie Collection from TMDB when movie belongs to a collection
  useEffect(() => {
    const collectionId = Number(mediaDetails?.belongs_to_collection?.id || 0);
    if (
      !collectionId ||
      !Number.isInteger(collectionId) ||
      collectionId <= 0 ||
      mediaType === "tv"
    ) {
      setFranchiseCollection(null);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 7000);
    let cancelled = false;

    async function loadCollection() {
      const cacheKey = `rabtv_collection_${collectionId}`;
      try {
        const cachedRaw = localStorage.getItem(cacheKey);
        if (cachedRaw) {
          const parsed = JSON.parse(cachedRaw);
          if (
            parsed?.collection &&
            Date.now() - (parsed.timestamp || 0) < COLLECTION_CACHE_TTL_MS
          ) {
            if (!cancelled) setFranchiseCollection(parsed.collection);
            return;
          }
        }
      } catch {
        // ignore malformed cache
      }

      try {
        const apiKey = import.meta.env.VITE_TMDB_API_KEY as string;
        if (!apiKey) return;
        const res = await fetch(
          `https://api.themoviedb.org/3/collection/${collectionId}?api_key=${encodeURIComponent(
            apiKey
          )}&language=en-US`,
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled || !data || !Array.isArray(data.parts)) return;

        const parts: FranchisePart[] = data.parts
          .filter((p: any) => p && p.id && (p.title || p.name))
          .map((p: any) => {
            const rel = String(p.release_date || "");
            return {
              id: String(p.id),
              title: String(p.title || p.name),
              posterPath: p.poster_path ? String(p.poster_path) : null,
              releaseDate: rel,
              year: rel ? rel.split("-")[0] : "TBA",
              rating:
                typeof p.vote_average === "number" && p.vote_average > 0
                  ? p.vote_average.toFixed(1)
                  : undefined,
              adult: Boolean(p.adult),
            };
          })
          .sort((a: FranchisePart, b: FranchisePart) => {
            if (!a.releaseDate && !b.releaseDate) return 0;
            if (!a.releaseDate) return 1;
            if (!b.releaseDate) return -1;
            return a.releaseDate.localeCompare(b.releaseDate);
          });

        if (parts.length > 1) {
          const collection: FranchiseCollection = {
            id: collectionId,
            name: String(
              data.name ||
                mediaDetails?.belongs_to_collection?.name ||
                "Movie Collection"
            ),
            parts,
          };
          safeSaveCollectionCache(cacheKey, {
            collection,
            timestamp: Date.now(),
          });
          queueArtworkBatch(
            parts.map((p) =>
              p.posterPath ? `https://image.tmdb.org/t/p/w500${p.posterPath}` : null
            ),
            12,
            false
          );
          if (!cancelled) setFranchiseCollection(collection);
        }
      } catch {
        // ignore timeout/abort
      } finally {
        window.clearTimeout(timer);
      }
    }

    void loadCollection();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [mediaDetails?.belongs_to_collection?.id, mediaDetails?.belongs_to_collection?.name, mediaType]);

  const inferredMediaType: "tv" | "movie" =
    mediaDetails?.seasons ||
    mediaDetails?.number_of_seasons ||
    mediaType === "tv"
      ? "tv"
      : "movie";

  const originalLanguageName = useMemo(() => {
    if (!mediaDetails) return "";
    const spoken = mediaDetails?.spoken_languages?.[0]?.english_name;
    if (spoken) return spoken;
    const code = mediaDetails?.original_language;
    if (!code) return "";
    try {
      const displayNames = new Intl.DisplayNames(["en"], { type: "language" });
      const name = displayNames.of(code);
      return name
        ? name.charAt(0).toUpperCase() + name.slice(1)
        : code.toUpperCase();
    } catch {
      return code.toUpperCase();
    }
  }, [mediaDetails]);

  const runtimeSummary = useMemo(() => {
    const mins =
      inferredMediaType === "movie"
        ? mediaDetails?.runtime
        : mediaDetails?.episode_run_time?.[0];
    if (!mins || typeof mins !== "number" || mins <= 0) return null;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    const durationText = h > 0 ? `${h}h ${m}m` : `${m}m`;
    const endsAtText = formatAppTime(Date.now() + mins * 60 * 1000, clockFormat);
    return { durationText, endsAtText };
  }, [mediaDetails, inferredMediaType, clockFormat]);

  const gridColsClass = useMemo(() => {
    if (cardSize === "small") {
      return "grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3 sm:gap-4 justify-items-center";
    }
    if (cardSize === "medium") {
      return "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 sm:gap-5 justify-items-center";
    }
    return "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5 justify-items-center";
  }, [cardSize]);

  const mappedRecommendations: MediaItem[] = useMemo(() => {
    void historyTick;
    return recommendations
      .filter((rec: any) => {
        const recId = String(rec.id);
        const recType = rec.media_type === "tv" || rec.name || !rec.title ? "tv" : "movie";
        if (
          isTitleDisliked(recId) ||
          isTitleDisliked(`${recType}-${recId}`) ||
          isTitleBroken(recId) ||
          isTitleBroken(`${recType}-${recId}`)
        ) {
          return false;
        }
        return isAllowedForAge(
          rec.adult ? "R" : undefined,
          recType === "tv" ? "TV SHOW" : "MOVIE",
          userAge
        );
      })
      .map((rec: any) => {
        const recId = String(rec.id);
        const recTitle = rec.title || rec.name || "Untitled";
        const recPoster = rec.poster_path
          ? `https://image.tmdb.org/t/p/${posterWidth}${rec.poster_path}`
          : "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=900&q=80";
        const recType: "movie" | "tv" =
          rec.media_type === "tv" || rec.name || !rec.title ? "tv" : "movie";
        const releaseDate = rec.release_date || rec.first_air_date || "";
        const year = releaseDate.split("-")[0];
        const rating = rec.vote_average
          ? rec.vote_average.toFixed(1)
          : undefined;

        return {
          id: `${recType}-${recId}`,
          title: recTitle,
          description: rec.overview || "",
          image: recPoster,
          href: `/details?id=${recId}&type=${recType}`,
          genre: recType === "tv" ? "TV SHOW" : "MOVIE",
          year: year || undefined,
          rating,
          mediaType: recType,
        };
      });
  }, [recommendations, posterWidth, userAge, kidsLocked]);

  const buildCatalogItem = () => ({
    id: `${inferredMediaType}-${mediaId}`,
    mediaId: String(mediaId),
    title: mediaDetails?.title || mediaDetails?.name || "Untitled",
    description: mediaDetails?.overview || "",
    image: mediaDetails?.poster_path
      ? `https://image.tmdb.org/t/p/${posterWidth}${mediaDetails.poster_path}`
      : "",
    href: `/details?id=${mediaId}&type=${inferredMediaType}`,
    year: (
      mediaDetails?.release_date ||
      mediaDetails?.first_air_date ||
      ""
    ).split("-")[0],
    rating: mediaDetails?.vote_average
      ? mediaDetails.vote_average.toFixed(1)
      : undefined,
    mediaType: inferredMediaType,
    genreIds: mediaDetails?.genres?.map((g: any) => g.id) || [],
  });

  const handlePlay = () => {
    if (!mediaDetails || !mediaId) return;

    bgAudio.pause();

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
        genreIds: mediaDetails?.genres?.map((g: any) => g.id) || [],
      });
    } catch (err) {
      console.error("Could not save to watch history", err);
    }

    navigate({
      to: "/player",
      search: {
        id: mediaId,
        type: inferredMediaType,
        season: inferredMediaType === "tv" ? season : 1,
        episode: inferredMediaType === "tv" ? episode : 1,
      },
    });
  };

  const toggleMyList = () => {
    if (!mediaDetails) return;
    const item = buildCatalogItem();
    try {
      const myList = JSON.parse(
        localStorage.getItem(MY_LIST_STORAGE_KEY) || "[]"
      );
      let updatedList;
      if (inMyList) {
        updatedList = myList.filter(
          (i: any) => i.id !== item.id && String(i.mediaId) !== mediaId
        );
        setInMyList(false);
        triggerFeedback("Removed from My List");
      } else {
        updatedList = [
          item,
          ...myList.filter(
            (i: any) => i.id !== item.id && String(i.mediaId) !== mediaId
          ),
        ];
        setInMyList(true);
        triggerFeedback("Saved to My List!");
      }
      localStorage.setItem(MY_LIST_STORAGE_KEY, JSON.stringify(updatedList));
      window.dispatchEvent(new Event("rabtv_catalog_updated"));
    } catch (err) {
      console.error("Failed to update My List", err);
    }
  };

  const toggleFavorites = () => {
    if (!mediaDetails) return;
    const item = buildCatalogItem();
    try {
      const favs = JSON.parse(
        localStorage.getItem(FAVORITES_STORAGE_KEY) || "[]"
      );
      let updatedFavs;
      if (inFavorites) {
        updatedFavs = favs.filter(
          (i: any) => i.id !== item.id && String(i.mediaId) !== mediaId
        );
        setInFavorites(false);
        triggerFeedback("Removed from Favorites");
      } else {
        updatedFavs = [
          item,
          ...favs.filter(
            (i: any) => i.id !== item.id && String(i.mediaId) !== mediaId
          ),
        ];
        setInFavorites(true);
        triggerFeedback("Added to Favorites!");
      }
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(updatedFavs));
      window.dispatchEvent(new Event("rabtv_catalog_updated"));
    } catch (err) {
      console.error("Failed to update Favorites", err);
    }
  };

  const handleToggleSeenTitle = () => {
    if (!mediaDetails || !mediaId) return;
    const nextWatched = !isSeenTitle;
    const titleLabel = mediaDetails?.title || mediaDetails?.name || "Title";
    setTitleWatchedStatus(
      {
        id: `${inferredMediaType}-${mediaId}`,
        mediaId: String(mediaId),
        title: titleLabel,
        mediaType: inferredMediaType,
        posterPath: mediaDetails?.poster_path || null,
        backdropPath: mediaDetails?.backdrop_path || null,
        seasonNumber: inferredMediaType === "tv" ? season : undefined,
        episodeNumber: inferredMediaType === "tv" ? episode : undefined,
        totalEpisodes:
          inferredMediaType === "tv"
            ? mediaDetails?.number_of_episodes || undefined
            : 1,
        genreIds: mediaDetails?.genres?.map((g: any) => g.id) || [],
      },
      nextWatched
    );
    triggerFeedback(
      nextWatched
        ? `✓ Marked "${titleLabel}" as Watched — updated My Page & Movie Club stats!`
        : `Removed "${titleLabel}" from Watched.`
    );
  };

  const handleReportBroken = () => {
    if (!mediaId) return;
    const result = reportBrokenLink(String(mediaId));
    const statusKey = buildStreamStatusKey({
      mediaKind: inferredMediaType,
      id: mediaId,
    });
    void reportStreamDown({
      mediaKey: statusKey,
      mediaKind: inferredMediaType,
      title: mediaDetails?.title || mediaDetails?.name || "Title",
    });
    triggerFeedback(`${result.message} — Marked red for all viewers (12h check-back).`);
  };

  const triggerFeedback = (msg: string) => {
    setActionFeedback(msg);
    if (feedbackTimeoutRef.current) clearTimeout(feedbackTimeoutRef.current);
    feedbackTimeoutRef.current = window.setTimeout(() => {
      setActionFeedback(null);
      feedbackTimeoutRef.current = null;
    }, 2500);
  };

  // Compute chronological franchise progress against Watch History
  const franchiseShelfData = useMemo(() => {
    void historyTick;
    if (!franchiseCollection || !franchiseCollection.parts.length) return null;

    const history = getRawWatchHistory();
    const completedIds = new Set<string>();
    for (const h of history) {
      if (h.confirmedCompleted || (h.progressPercent ?? 0) >= 100) {
        completedIds.add(
          String(h.mediaId ?? h.id).replace(/^(movie|tv)-/i, "")
        );
      }
    }

    const filteredParts = franchiseCollection.parts
      .filter((p) => {
        if (
          isTitleBroken(p.id) ||
          isTitleBroken(`movie-${p.id}`) ||
          isTitleDisliked(p.id) ||
          isTitleDisliked(`movie-${p.id}`)
        ) {
          return false;
        }
        return isAllowedForAge(p.adult ? "R" : undefined, "MOVIE", userAge);
      })
      .map((p, idx) => ({
        ...p,
        orderNumber: idx + 1,
        isCurrent: p.id === mediaId,
        isWatched: completedIds.has(p.id),
      }));

    if (filteredParts.length <= 1) return null;

    const watchedCount = filteredParts.filter((p) => p.isWatched).length;
    const progressPct = Math.round((watchedCount / filteredParts.length) * 100);

    return {
      name: franchiseCollection.name,
      parts: filteredParts,
      watchedCount,
      totalCount: filteredParts.length,
      progressPct,
    };
  }, [franchiseCollection, mediaId, userAge, kidsLocked, historyTick]);

  // Also detect freshly aired TV episode directly from already-fetched TMDB details (0 extra API calls!)
  const liveTvFreshBadge = useMemo(() => {
    if (inferredMediaType !== "tv") return null;
    if (tvRadarAlert) return tvRadarAlert;

    const lastEp = mediaDetails?.last_episode_to_air;
    if (!lastEp?.air_date) return null;
    const parts = String(lastEp.air_date).split("-").map(Number);
    if (parts.length !== 3 || parts.some((n) => isNaN(n))) return null;
    const airTs = new Date(parts[0], parts[1] - 1, parts[2]).getTime();
    const now = new Date();
    const todayTs = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ).getTime();
    const daysAgo = Math.floor((todayTs - airTs) / (24 * 60 * 60 * 1000));
    if (daysAgo < 0 || daysAgo > 14) return null;
    const sNum = Number(lastEp.season_number || 0);
    const eNum = Number(lastEp.episode_number || 0);
    if (sNum <= 0 || eNum <= 0) return null;

    return {
      showId: mediaId,
      showTitle: mediaDetails?.name || "TV Show",
      seasonNumber: sNum,
      episodeNumber: eNum,
      episodeName: String(lastEp.name || `Episode ${eNum}`),
      airDate: String(lastEp.air_date),
      daysAgo,
      badgeLabel:
        daysAgo === 0
          ? `🆕 New S${sNum}E${eNum} Today!`
          : `🆕 New S${sNum}E${eNum} • ${daysAgo}d`,
      checkedAt: Date.now(),
    } as EpisodeRadarAlert;
  }, [inferredMediaType, tvRadarAlert, mediaDetails, mediaId]);

  const handleToggleCustomShelf = useCallback(
    (shelfId: string, shelfName: string) => {
      if (!mediaDetails) return;
      const item = buildCatalogItem();
      const res = toggleItemInShelf(shelfId, {
        id: item.id,
        mediaId: item.mediaId,
        title: item.title,
        description: item.description,
        image: item.image,
        href: item.href,
        genre:
          mediaDetails?.genres?.map((g: any) => g.name).join(", ") ||
          "Entertainment",
        year: item.year,
        rating: item.rating,
        mediaType: inferredMediaType,
      });
      if (res.error) {
        triggerFeedback(res.error);
      } else {
        triggerFeedback(
          res.added
            ? `📚 Added to "${shelfName}"!`
            : `Removed from "${shelfName}".`
        );
      }
      setCustomShelves(getCustomShelves());
      setItemShelfIds(getShelfIdsForItem(mediaId, inferredMediaType));
    },
    [mediaDetails, mediaId, inferredMediaType]
  );

  const handleCreateAndAddShelf = useCallback(
    (name: string, icon: string): { ok: boolean; error?: string } => {
      const created = createCustomShelf(name, icon);
      if (!created.ok || !created.shelf) {
        return { ok: false, error: created.error };
      }
      if (mediaDetails) {
        const item = buildCatalogItem();
        toggleItemInShelf(created.shelf.id, {
          id: item.id,
          mediaId: item.mediaId,
          title: item.title,
          description: item.description,
          image: item.image,
          href: item.href,
          genre: mediaDetails?.genres?.map((g: any) => g.name).join(", ") || "Entertainment",
          year: item.year,
          rating: item.rating,
          mediaType: inferredMediaType,
        });
      }
      setCustomShelves(getCustomShelves());
      setItemShelfIds(getShelfIdsForItem(mediaId, inferredMediaType));
      triggerFeedback(`📚 Created "${created.shelf.name}" & saved title!`);
      return { ok: true };
    },
    [mediaDetails, mediaId, inferredMediaType]
  );

  if (loading) {
    return (
      <div
        className={`flex min-h-screen items-center justify-center ${activeTheme.pageBg} ${activeTheme.baseText} relative rounded-3xl`}
      >
        <AppWallpaper />
        <p
          className={`text-xl font-medium animate-pulse ${activeTheme.text} relative z-10`}
        >
          Loading title details...
        </p>
      </div>
    );
  }

  const title = mediaDetails?.title || mediaDetails?.name || "Sample Content";
  const overview =
    mediaDetails?.overview || "No description available for this title.";
  const remotePoster = mediaDetails?.poster_path
    ? `https://image.tmdb.org/t/p/${posterWidth}${mediaDetails.poster_path}`
    : "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=900&q=80";
  const poster = getCachedArtworkSrcSync(remotePoster) || remotePoster;
  const remoteBackdrop = mediaDetails?.backdrop_path
    ? `https://image.tmdb.org/t/p/${isLowRam ? "w780" : "original"}${
        mediaDetails.backdrop_path
      }`
    : null;
  const backdropUrl = remoteBackdrop
    ? getCachedArtworkSrcSync(remoteBackdrop) || remoteBackdrop
    : null;
  const releaseYear = (
    mediaDetails?.release_date ||
    mediaDetails?.first_air_date ||
    ""
  ).split("-")[0];
  const rating = mediaDetails?.vote_average
    ? mediaDetails.vote_average.toFixed(1)
    : "N/A";
  const genres =
    mediaDetails?.genres?.map((g: any) => g.name).join(", ") || "Entertainment";

  const imdbId =
    mediaDetails?.external_ids?.imdb_id || mediaDetails?.imdb_id || null;
  const imdbLink = imdbId
    ? `https://www.imdb.com/title/${imdbId}/`
    : `https://www.imdb.com/find?q=${encodeURIComponent(title)}`;

  const castList = mediaDetails?.credits?.cast || [];
  const budget =
    mediaDetails?.budget && mediaDetails.budget > 0
      ? `$${mediaDetails.budget.toLocaleString()}`
      : "N/A";
  const productionCompanies =
    mediaDetails?.production_companies?.map((c: any) => c.name).join(", ") ||
    "N/A";

  const currentSeasonObj = mediaDetails?.seasons?.find(
    (s: any) => s.season_number === season
  );
  const currentEpisodeObj = seasonEpisodes?.find(
    (e: any) => e.episode_number === episode
  );

  const genreList: string[] =
    Array.isArray(mediaDetails?.genres) && mediaDetails.genres.length > 0
      ? mediaDetails.genres.map((g: any) => String(g.name)).filter(Boolean)
      : ["Entertainment"];
  const heroPosterRadius = posterAppearance.radiusClass;
  const actionBtnHeight = largeButtons ? "h-14 sm:h-16" : "h-12 sm:h-14";

  return (
    <div
      className={`min-h-screen w-full max-w-full ${activeTheme.pageBg} ${activeTheme.baseText} p-2 sm:p-6 md:p-10 overflow-x-clip scroll-smooth transition-colors duration-300 pb-40 sm:pb-32 relative rounded-3xl`}
    >
      {/* Layered cinematic glass overlays for Ambient backdrop depths */}
      <AppWallpaper backdropUrl={backdropUrl} />
      {!isLowRam && !reducedMotion && !glowOff && (
        <div
          className={`absolute inset-x-0 -top-12 h-[34rem] bg-gradient-to-b ${activeTheme.ambient} animate-ambient-pulse z-0 pointer-events-none rounded-t-3xl`}
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-black/20 pointer-events-none z-0" />

      <div className="relative z-10 max-w-6xl mx-auto min-w-0">
        {/* Top Utility Bar: Back to Home Left, IMDb Right */}
        <DetailsTopUtilityBar imdbLink={imdbLink} activeTheme={activeTheme} />

        <div className="mx-auto flex flex-col items-center gap-5 sm:gap-6">
          {/* Top-of-Media Community Stream Status Banner */}
          <DetailsTopStatusBanner
            mediaKey={buildStreamStatusKey({
              mediaKind: inferredMediaType,
              id: mediaId,
            })}
            mediaKind={inferredMediaType}
            title={title}
            isBrokenFallback={isTitleBroken(String(mediaId)) || isTitleBroken(prefixedId)}
          />

          {/* 3D Spin / Flip Full-Width Hero Cover Art -> Trailer Reveal */}
          <DetailsHeroCard
            mediaId={mediaId}
            inferredMediaType={inferredMediaType}
            title={title}
            poster={poster}
            remotePoster={remotePoster}
            backdropUrl={backdropUrl}
            remoteBackdrop={remoteBackdrop}
            rating={rating}
            releaseYear={releaseYear}
            originalLanguageName={originalLanguageName}
            isBrokenFallback={isTitleBroken(String(mediaId)) || isTitleBroken(prefixedId)}
            mediaStatusBadge={mediaStatusBadge}
            heroPosterRadius={heroPosterRadius}
            glowOff={glowOff}
            reducedMotion={reducedMotion}
            activeTheme={activeTheme}
            isFlipped={isFlipped}
            trailerKey={trailerKey}
            trailerLoaded={trailerLoaded}
            onSetFlipped={setIsFlipped}
          />

          {/* Media Details Card (rabbit-tv-details-panel-background.jpg) */}
          <div
            data-tour="details-metadata"
            className={`rabtv-dtl-panel w-full rounded-3xl border transition-colors duration-300 ${activeTheme.surfacePanel}`}
          >
            <div
              className="rabtv-dtl-panel-bg"
              aria-hidden="true"
              style={{ backgroundImage: `url(${RABBIT_TV_DETAILS_PANEL_URL})` }}
            />
            <div className="rabtv-dtl-panel-scrim" aria-hidden="true" />
            <div className="relative z-10 flex flex-col items-start text-left gap-4 w-full">
            {/* Individual Genre Pills + Optional New Episode Radar Pill (Clean Wrapping on Portrait!) */}
            <div className="flex items-center flex-wrap gap-1.5 sm:gap-2">
              {genreList.map((gName: string) => (
                <span
                  key={gName}
                  className={`rounded-full border px-3 py-1 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider whitespace-nowrap ${activeTheme.badge}`}
                >
                  {gName}
                </span>
              ))}
              {liveTvFreshBadge && (
                <button
                  type="button"
                  onClick={() => {
                    bgAudio.pause();
                    navigate({
                      to: "/player",
                      search: {
                        id: mediaId,
                        type: "tv",
                        season: liveTvFreshBadge.seasonNumber,
                        episode: liveTvFreshBadge.episodeNumber,
                      },
                    });
                  }}
                  className={`rabtv-dtl-play-cta inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-white transition hover:scale-105 cursor-pointer focus:outline-none focus:ring-2 ${activeTheme.ring}`}
                  title={`Play ${liveTvFreshBadge.episodeName} (Aired ${liveTvFreshBadge.airDate})`}
                >
                  <span
                    className="rabtv-dtl-play-cta-art"
                    aria-hidden="true"
                    style={{ backgroundImage: `url(${RABBIT_TV_PLAY_PRIMARY_URL})` }}
                  />
                  <span className="rabtv-dtl-play-cta-scrim" aria-hidden="true" />
                  <span className="rabtv-dtl-cta-content">
                    <span>{liveTvFreshBadge.badgeLabel}</span>
                    <span>▶</span>
                  </span>
                </button>
              )}
            </div>

            {/* Crisp High-Contrast Title */}
            <h1 className="text-2xl sm:text-4xl md:text-5xl font-black tracking-tight text-white leading-tight">
              {title}
            </h1>

            {/* Clean Metadata Row + Live Finish Time */}
            <div
              className={`flex items-center flex-wrap gap-x-2 gap-y-1.5 text-xs sm:text-sm font-medium ${activeTheme.mutedText}`}
            >
              <span className="font-semibold text-white tabular-nums">
                {releaseYear || "2026"}
              </span>
              <span className="opacity-30">•</span>
              <span>{originalLanguageName || "English"}</span>
              {rating !== "N/A" && (
                <>
                  <span className="opacity-30">•</span>
                  <span className={`font-bold tabular-nums ${activeTheme.text}`}>
                    ★ {rating}
                  </span>
                </>
              )}
              <span className="opacity-30">•</span>
              <span className="uppercase font-bold tracking-wider text-white">
                {inferredMediaType}
              </span>
              {runtimeSummary && (
                <>
                  <span className="opacity-30">•</span>
                  <span className="text-white font-semibold whitespace-nowrap">
                    {runtimeSummary.durationText}
                  </span>
                  <span
                    data-tour="finish-time"
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${activeTheme.badge}`}
                  >
                    ⏱️ Ends {runtimeSummary.endsAtText}
                  </span>
                </>
              )}

              {/* Replaces Endless Continuous Playback: Universal "I have seen this Title." toggle */}
              <button
                type="button"
                data-tour="details-seen-title"
                onClick={handleToggleSeenTitle}
                aria-pressed={isSeenTitle}
                className={`${
                  isSeenTitle ? "rabtv-dtl-play-cta" : "rabtv-dtl-sec-cta"
                } ml-auto inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[11px] sm:text-xs font-black text-white transition-transform hover:scale-[1.03] active:scale-95 cursor-pointer focus:outline-none focus:ring-2 ${
                  activeTheme.ring
                }`}
                title={
                  isSeenTitle
                    ? "Marked as Watched — tap to undo"
                    : "Mark as Watched across My Page, History & Movie Club stats"
                }
              >
                <span
                  className={
                    isSeenTitle ? "rabtv-dtl-play-cta-art" : "rabtv-dtl-sec-cta-art"
                  }
                  aria-hidden="true"
                  style={{
                    backgroundImage: `url(${
                      isSeenTitle
                        ? RABBIT_TV_PILL_ACTIVE_URL
                        : RABBIT_TV_PILL_INACTIVE_URL
                    })`,
                  }}
                />
                <span
                  className={
                    isSeenTitle ? "rabtv-dtl-play-cta-scrim" : "rabtv-dtl-sec-cta-scrim"
                  }
                  aria-hidden="true"
                />
                <span className="rabtv-dtl-cta-content whitespace-nowrap">
                  <span>{isSeenTitle ? "✓" : "👁️"}</span>
                  <span>I have seen this Title.</span>
                </span>
              </button>
            </div>

            {/* Overview Paragraph */}
            <p
              className={`w-full max-w-4xl text-xs sm:text-sm md:text-base leading-relaxed break-words ${activeTheme.mutedText}`}
            >
              {overview}
            </p>

            {/* TV Season & Episode Selector Dropdowns (Reused Pill Track & Pill States) */}
            {inferredMediaType === "tv" && mediaDetails?.seasons && (
              <div
                className={`rabtv-dtl-pill-track grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 rounded-2xl border p-3.5 sm:p-4 shadow-xl my-1 w-full ${activeTheme.subPanel}`}
              >
                <div
                  className="rabtv-dtl-pill-track-bg"
                  aria-hidden="true"
                  style={{ backgroundImage: `url(${RABBIT_TV_PILL_TRACK_URL})` }}
                />
                <div className="rabtv-dtl-pill-track-scrim" aria-hidden="true" />
                <div
                  className="relative z-10 min-w-0"
                  ref={seasonRef}
                  data-tour="season-selector"
                >
                  <label
                    className={`block text-left text-[10px] font-bold uppercase tracking-wider mb-1.5 pl-1 ${activeTheme.subMutedText}`}
                  >
                    Select Season
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setIsSeasonOpen(!isSeasonOpen);
                      setIsEpisodeOpen(false);
                    }}
                    className={`rabtv-dtl-pill-trigger flex items-center justify-between w-full gap-3 rounded-xl px-3.5 text-white ${
                      largeButtons ? "py-3.5 text-sm" : "py-2.5 text-xs sm:text-sm"
                    } font-bold shadow-lg focus:outline-none focus:ring-4 ${
                      activeTheme.ring
                    } transition cursor-pointer`}
                  >
                    <span
                      className={isSeasonOpen ? "rabtv-dtl-play-cta-art" : "rabtv-dtl-sec-cta-art"}
                      aria-hidden="true"
                      style={{
                        backgroundImage: `url(${
                          isSeasonOpen
                            ? RABBIT_TV_PILL_ACTIVE_URL
                            : RABBIT_TV_PILL_INACTIVE_URL
                        })`,
                      }}
                    />
                    <span className="rabtv-dtl-sec-cta-scrim" aria-hidden="true" />
                    <span className="relative z-10 truncate drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                      {currentSeasonObj
                        ? `${currentSeasonObj.name} (${currentSeasonObj.episode_count} Eps)`
                        : `Season ${season}`}
                    </span>
                    <span className="relative z-10 shrink-0">▾</span>
                  </button>
                  {isSeasonOpen && (
                    <div
                      className={`absolute left-0 right-0 mt-2 z-50 max-h-60 overflow-y-auto rounded-2xl border backdrop-blur-xl p-1 w-full box-border ${activeTheme.dropdownMenu}`}
                    >
                      {mediaDetails.seasons
                        .filter((s: any) => s.season_number > 0)
                        .map((s: any) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              setSeason(s.season_number);
                              setEpisode(1);
                              setIsSeasonOpen(false);
                            }}
                            className={`w-full text-left px-3.5 py-2.5 text-xs font-semibold rounded-xl transition cursor-pointer ${
                              season === s.season_number
                                ? `${activeTheme.bg} text-white font-black`
                                : `${activeTheme.mutedText} hover:bg-white/10 hover:text-white`
                            }`}
                          >
                            {s.name} ({s.episode_count} Episodes)
                          </button>
                        ))}
                    </div>
                  )}
                </div>

                <div className="relative z-10 min-w-0" ref={episodeRef}>
                  <label
                    className={`block text-left text-[10px] font-bold uppercase tracking-wider mb-1.5 pl-1 ${activeTheme.subMutedText}`}
                  >
                    Select Episode
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEpisodeOpen(!isEpisodeOpen);
                      setIsSeasonOpen(false);
                    }}
                    className={`rabtv-dtl-pill-trigger flex items-center justify-between w-full gap-3 rounded-xl px-3.5 text-white ${
                      largeButtons ? "py-3.5 text-sm" : "py-2.5 text-xs sm:text-sm"
                    } font-bold shadow-lg focus:outline-none focus:ring-4 ${
                      activeTheme.ring
                    } transition cursor-pointer`}
                  >
                    <span
                      className={isEpisodeOpen ? "rabtv-dtl-play-cta-art" : "rabtv-dtl-sec-cta-art"}
                      aria-hidden="true"
                      style={{
                        backgroundImage: `url(${
                          isEpisodeOpen
                            ? RABBIT_TV_PILL_ACTIVE_URL
                            : RABBIT_TV_PILL_INACTIVE_URL
                        })`,
                      }}
                    />
                    <span className="rabtv-dtl-sec-cta-scrim" aria-hidden="true" />
                    <span className="relative z-10 truncate drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                      {currentEpisodeObj
                        ? `Ep ${currentEpisodeObj.episode_number}: ${currentEpisodeObj.name}`
                        : `Episode ${episode}`}
                    </span>
                    <span className="relative z-10 shrink-0">▾</span>
                  </button>
                  {isEpisodeOpen && (
                    <div
                      className={`absolute left-0 right-0 mt-2 z-50 max-h-60 overflow-y-auto rounded-2xl border backdrop-blur-xl p-1 w-full box-border ${activeTheme.dropdownMenu}`}
                    >
                      {seasonEpisodes.length > 0 ? (
                        seasonEpisodes.map((ep: any) => (
                          <button
                            key={ep.id}
                            type="button"
                            onClick={() => {
                              setEpisode(ep.episode_number);
                              setIsEpisodeOpen(false);
                            }}
                            className={`w-full text-left px-3.5 py-2.5 text-xs font-semibold rounded-xl transition cursor-pointer ${
                              episode === ep.episode_number
                                ? `${activeTheme.bg} text-white font-black`
                                : `${activeTheme.mutedText} hover:bg-white/10 hover:text-white`
                            }`}
                          >
                            Ep {ep.episode_number}: {ep.name}
                          </button>
                        ))
                      ) : (
                        <div
                          className={`px-3.5 py-2.5 text-xs font-bold ${activeTheme.subMutedText}`}
                        >
                          Loading episodes...
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 2x2 Armored Action Buttons Grid (Play Primary + Secondary Twins) */}
            <div className="mt-2 grid grid-cols-2 gap-2.5 sm:gap-4 w-full">
              {/* 1. Play Button */}
              <button
                type="button"
                data-tour="details-play"
                onClick={handlePlay}
                className={`rabtv-dtl-play-cta group flex items-center justify-center px-3 ${actionBtnHeight} rounded-2xl font-extrabold text-xs sm:text-base tracking-wide text-white transition-all duration-300 transform hover:-translate-y-0.5 active:scale-95 cursor-pointer focus:outline-none focus:ring-4 ${activeTheme.ring}`}
              >
                <span
                  className="rabtv-dtl-play-cta-art"
                  aria-hidden="true"
                  style={{ backgroundImage: `url(${RABBIT_TV_PLAY_PRIMARY_URL})` }}
                />
                <span className="rabtv-dtl-play-cta-scrim" aria-hidden="true" />
                <span className="rabtv-dtl-cta-content">
                  <span className="text-sm sm:text-lg shrink-0">▶</span>
                  <span className="truncate">
                    {inferredMediaType === "tv"
                      ? `Play S${season}:E${episode}`
                      : "Play"}
                  </span>
                </span>
              </button>

              {/* 2. Report Broken Button */}
              <button
                type="button"
                data-tour="report-broken"
                onClick={handleReportBroken}
                className={`rabtv-dtl-sec-cta group flex items-center justify-center ${actionBtnHeight} rounded-2xl font-bold text-[10.5px] sm:text-sm tracking-tight sm:tracking-wide text-white transition-all duration-300 transform hover:-translate-y-0.5 active:scale-95 cursor-pointer focus:outline-none focus:ring-4 ${activeTheme.ring}`}
                title="Report link as broken and hide globally"
              >
                <span
                  className="rabtv-dtl-sec-cta-art"
                  aria-hidden="true"
                  style={{ backgroundImage: `url(${RABBIT_TV_ACTION_SECONDARY_URL})` }}
                />
                <span className="rabtv-dtl-sec-cta-scrim" aria-hidden="true" />
                <span className="rabtv-dtl-cta-content">
                  <span className="whitespace-nowrap">Report Broken</span>
                </span>
              </button>

              {/* 3. My Favs Button */}
              <button
                type="button"
                data-tour="details-favorite"
                onClick={toggleFavorites}
                className={`${
                  inFavorites ? "rabtv-dtl-play-cta" : "rabtv-dtl-sec-cta"
                } group flex items-center justify-center ${actionBtnHeight} rounded-2xl font-bold text-[10.5px] sm:text-sm tracking-tight sm:tracking-wide text-white transition-all duration-300 transform hover:-translate-y-0.5 active:scale-95 cursor-pointer focus:outline-none focus:ring-4 ${activeTheme.ring}`}
              >
                <span
                  className={
                    inFavorites ? "rabtv-dtl-play-cta-art" : "rabtv-dtl-sec-cta-art"
                  }
                  aria-hidden="true"
                  style={{
                    backgroundImage: `url(${
                      inFavorites
                        ? RABBIT_TV_PLAY_PRIMARY_URL
                        : RABBIT_TV_ACTION_SECONDARY_URL
                    })`,
                  }}
                />
                <span
                  className={
                    inFavorites ? "rabtv-dtl-play-cta-scrim" : "rabtv-dtl-sec-cta-scrim"
                  }
                  aria-hidden="true"
                />
                <span className="rabtv-dtl-cta-content">
                  <span className="text-sm sm:text-base transition-transform group-hover:scale-110 shrink-0">
                    {inFavorites ? "♥" : "♡"}
                  </span>
                  <span className="truncate">
                    {inFavorites ? "Favorited" : "My Favs"}
                  </span>
                </span>
              </button>

              {/* 4. Save for Later Button */}
              <button
                type="button"
                onClick={toggleMyList}
                className={`${
                  inMyList ? "rabtv-dtl-play-cta" : "rabtv-dtl-sec-cta"
                } group flex items-center justify-center ${actionBtnHeight} rounded-2xl font-bold text-[10.5px] sm:text-sm tracking-tight sm:tracking-wide text-white transition-all duration-300 transform hover:-translate-y-0.5 active:scale-95 cursor-pointer focus:outline-none focus:ring-4 ${activeTheme.ring}`}
              >
                <span
                  className={
                    inMyList ? "rabtv-dtl-play-cta-art" : "rabtv-dtl-sec-cta-art"
                  }
                  aria-hidden="true"
                  style={{
                    backgroundImage: `url(${
                      inMyList
                        ? RABBIT_TV_PLAY_PRIMARY_URL
                        : RABBIT_TV_ACTION_SECONDARY_URL
                    })`,
                  }}
                />
                <span
                  className={
                    inMyList ? "rabtv-dtl-play-cta-scrim" : "rabtv-dtl-sec-cta-scrim"
                  }
                  aria-hidden="true"
                />
                <span className="rabtv-dtl-cta-content">
                  <span className="whitespace-nowrap">
                    {inMyList ? "Saved" : "Save for Later"}
                  </span>
                </span>
              </button>
            </div>

            {/* Custom Watchlist Shelf Launcher */}
            <button
              type="button"
              data-tour="details-custom-shelf"
              onClick={() => setShowShelfModal(true)}
              className={`${
                itemShelfIds.length > 0 ? "rabtv-dtl-play-cta" : "rabtv-dtl-sec-cta"
              } w-full flex items-center justify-between gap-2 px-4 ${
                largeButtons ? "py-3.5 text-sm" : "py-2.5 text-xs sm:text-sm"
              } rounded-2xl font-bold tracking-wide text-white transition-all duration-300 hover:-translate-y-0.5 active:scale-[0.99] cursor-pointer focus:outline-none focus:ring-4 ${activeTheme.ring}`}
            >
              <span
                className={
                  itemShelfIds.length > 0
                    ? "rabtv-dtl-play-cta-art"
                    : "rabtv-dtl-sec-cta-art"
                }
                aria-hidden="true"
                style={{
                  backgroundImage: `url(${
                    itemShelfIds.length > 0
                      ? RABBIT_TV_PLAY_PRIMARY_URL
                      : RABBIT_TV_ACTION_SECONDARY_URL
                  })`,
                }}
              />
              <span
                className={
                  itemShelfIds.length > 0
                    ? "rabtv-dtl-play-cta-scrim"
                    : "rabtv-dtl-sec-cta-scrim"
                }
                aria-hidden="true"
              />
              <span className="relative z-10 flex items-center gap-1.5 min-w-0 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                <span className="truncate">
                  {itemShelfIds.length > 0
                    ? `In ${itemShelfIds.length} Custom ${
                        itemShelfIds.length === 1 ? "Shelf" : "Shelves"
                      }`
                    : (
                        <>
                          <span className="sm:hidden">Custom Shelves</span>
                          <span className="hidden sm:inline">
                            Add to Custom Shelf (e.g. Comfort Shows, Marathons)
                          </span>
                        </>
                      )}
                </span>
              </span>
              <span className="relative z-10 text-[11px] font-extrabold shrink-0 opacity-90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                Manage ▸
              </span>
            </button>

            <div className="w-full pt-1">
              <StreamStatusActionBar
                mediaKey={buildStreamStatusKey({
                  mediaKind: inferredMediaType,
                  id: mediaId,
                })}
                mediaKind={inferredMediaType}
                title={title}
              />
            </div>

            {actionFeedback && (
              <p
                className={`text-xs font-bold ${activeTheme.text} transition mt-1`}
              >
                {actionFeedback}
              </p>
            )}
            </div>
          </div>

          {/* Cast Section (Wider Portrait Cards + 2-Line Actor Names) */}
          <DetailsCastSection
            castList={castList}
            activeTheme={activeTheme}
            largeButtons={largeButtons}
            glowOff={glowOff}
            reducedMotion={reducedMotion}
          />

          {/* Budget, Production & Language Stat Plates (Clean 2+1 Grid on Portrait) */}
          <DetailsStatsGrid
            budget={budget}
            productionCompanies={productionCompanies}
            originalLanguageName={originalLanguageName}
            activeTheme={activeTheme}
          />

          {/* Franchise & Movie Collections Shelf (Unclipped Cards + Scroll Arrows) */}
          <DetailsFranchiseShelf
            franchiseShelfData={franchiseShelfData}
            posterWidth={posterWidth}
            posterAppearance={posterAppearance}
            activeTheme={activeTheme}
            largeButtons={largeButtons}
            reducedMotion={reducedMotion}
          />

          {/* RABBiT TV Community Ratings, Moderated Reviews & Watch Buddies */}
          <TitleCommunitySection
            mediaId={mediaId}
            mediaType={inferredMediaType}
            title={title}
            posterPath={mediaDetails?.poster_path || null}
            backdropPath={mediaDetails?.backdrop_path || null}
            releaseYear={releaseYear}
            appTheme={appTheme}
            isLowRam={isLowRam}
            onWatchNow={handlePlay}
          />

          {/* Similar Recommended Titles */}
          {mappedRecommendations.length > 0 && (
            <div
              className={`mt-5 pt-5 border-t space-y-4 w-full ${activeTheme.dividerBorder}`}
            >
              <div className="rabtv-section-banner rabtv-dtl-banner-plate mb-3">
                <div
                  className="rabtv-art-bg"
                  aria-hidden="true"
                  style={{
                    backgroundImage: `url(${RABBIT_TV_BUTTON_WRAPPER_URL})`,
                  }}
                />
                <h3 className="rabtv-section-banner-title font-black tracking-tight text-white truncate drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                  ✨ Similar Recommended Titles
                </h3>
              </div>
              <div className={gridColsClass}>
                {mappedRecommendations.slice(0, 10).map((item) => (
                  <MediaCard
                    item={item}
                    cardSize={cardSize}
                    appTheme={appTheme}
                    posterAppearance={posterAppearance}
                    posterWidth={posterWidth}
                    largeButtons={largeButtons}
                    key={item.id}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {canScrollDown && showScrollReminder && (
          <div
            className="fixed bottom-4 left-0 right-0 z-50 flex items-center justify-center pointer-events-none animate-flash-twice"
            onAnimationEnd={() => setShowScrollReminder(false)}
          >
            <div
              className={`flex flex-col items-center gap-0.5 backdrop-blur-md px-4 py-2 rounded-xl border shadow-2xl ${activeTheme.surfacePanel}`}
            >
              <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-white">
                More Content Details
              </span>
              <span
                className={`text-xl font-black animate-slow-glow ${activeTheme.arrow}`}
              >
                ⌄
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Custom Watchlist Shelves Picker Modal */}
      <CustomShelfPickerModal
        isOpen={showShelfModal}
        onClose={() => setShowShelfModal(false)}
        title={title}
        customShelves={customShelves}
        itemShelfIds={itemShelfIds}
        activeTheme={activeTheme}
        onToggleShelf={handleToggleCustomShelf}
        onCreateShelf={handleCreateAndAddShelf}
      />
    </div>
  );
}