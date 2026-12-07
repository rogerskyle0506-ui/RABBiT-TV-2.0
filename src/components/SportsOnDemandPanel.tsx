// src/components/SportsOnDemandPanel.tsx
/**
 * ============================================================================
 * TRUE SPORTS ON DEMAND CATALOG & BROADCAST REPLAY PLAYER
 * ============================================================================
 * - 100% Real Aired Games & Classic Broadcasts (Internet Archive + TheSportsDB)
 * - Zero TMDB, Zero Anime, Zero Scripted TV Shows, Zero Video Game Gameplay
 * - Plays directly inside an edge-to-edge, sandboxed, Cast-ready modal player
 * - Optimized for 1–2GB Fire TV / Android TV sticks & mobile WebViews
 */

import React, {
  useEffect,
  useState,
  useMemo,
  useCallback,
  useRef,
  memo,
} from "react";
import { createPortal } from "react-dom";
import {
  type AppTheme,
  type CardSize,
  getSavedTheme,
  getSavedCardSize,
  getShowPosterBadges,
  getHardwareLimits,
  getLargeButtons,
} from "@/lib/settings";
import {
  SPORTS_ON_DEMAND_GENRES,
  fetchSportsOnDemandCatalog,
  onDemandGenreToLiveSport,
  recordSportWatch,
  recordSportsFromTitle,
  isSafeHttpUrl,
  type SportsOnDemandGenreId,
  type SportsOnDemandItem,
  type SportsOnDemandSourceFilter,
} from "@/lib/sports-hub";
import { triggerDeviceCastPicker } from "@/lib/device-cast";
import { bgAudio } from "@/lib/background-audio";
import { syncBackgroundRadioState } from "@/lib/background-keepalive";

const IMG_SOD_TAB_ACTIVE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-tab-active.jpg";
const IMG_SOD_TAB_IDLE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-tab-idle.jpg";
const IMG_SOD_BTN_PRIMARY =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-btn-primary.jpg";

const SOD_STYLES = `
  :root, html[data-theme="violet"] { --rabtv-sod-filter: hue-rotate(-78deg) saturate(1.12) brightness(1.02); }
  html[data-theme="red"] { --rabtv-sod-filter: hue-rotate(0deg) saturate(1.08) brightness(1.0); }
  html[data-theme="midnight"] { --rabtv-sod-filter: hue-rotate(-132deg) saturate(1.14) brightness(1.04); }
  html[data-theme="emerald"] { --rabtv-sod-filter: hue-rotate(154deg) saturate(1.10) brightness(1.02); }
  html[data-theme="amber"] { --rabtv-sod-filter: hue-rotate(28deg) saturate(1.14) brightness(1.04); }
  html[data-theme="cyan"] { --rabtv-sod-filter: hue-rotate(-154deg) saturate(1.12) brightness(1.04); }

  .rabtv-sod-btn {
    position: relative;
    overflow: hidden;
    background-color: #0c0a09;
    border: 0 !important;
    clip-path: polygon(8px 0%, calc(100% - 8px) 0%, 100% 8px, 100% calc(100% - 8px), calc(100% - 8px) 100%, 8px 100%, 0% calc(100% - 8px), 0% 8px);
    contain: layout paint;
    transition: transform 130ms ease, filter 130ms ease;
  }
  .rabtv-sod-btn:hover:not(:disabled) { transform: scale(1.02); filter: brightness(1.09); }
  .rabtv-sod-btn:active:not(:disabled) { transform: scale(0.97); }
  .rabtv-sod-btn-art {
    position: absolute;
    inset: -2px;
    background-size: 100% 100%;
    filter: var(--rabtv-sod-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-sod-btn-scrim {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 78% 72% at 50% 50%, rgba(12,10,9,0.34) 0%, rgba(12,10,9,0.14) 100%);
    pointer-events: none;
    z-index: 1;
  }
  .rabtv-sod-btn-label {
    position: relative;
    z-index: 2;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    text-shadow: 0 1px 4px rgba(12,10,9,0.96);
  }
`;

const THEME_ACCENTS: Record<
  AppTheme,
  {
    border: string;
    activePill: string;
    accentText: string;
    glow: string;
  }
> = {
  red: {
    border: "border-red-500/35",
    activePill: "bg-gradient-to-r from-red-600 to-rose-600 border-red-300/70 text-white",
    accentText: "text-red-300",
    glow: "shadow-[0_12px_36px_rgba(239,68,68,0.22)]",
  },
  midnight: {
    border: "border-sky-400/35",
    activePill: "bg-gradient-to-r from-blue-600 to-sky-500 border-sky-300/70 text-white",
    accentText: "text-sky-300",
    glow: "shadow-[0_12px_36px_rgba(56,189,248,0.22)]",
  },
  emerald: {
    border: "border-emerald-400/35",
    activePill: "bg-gradient-to-r from-emerald-600 to-teal-500 border-emerald-300/70 text-white",
    accentText: "text-emerald-300",
    glow: "shadow-[0_12px_36px_rgba(16,185,129,0.22)]",
  },
  amber: {
    border: "border-amber-400/35",
    activePill: "bg-gradient-to-r from-amber-500 to-orange-500 border-amber-200/70 text-black",
    accentText: "text-amber-300",
    glow: "shadow-[0_12px_36px_rgba(245,158,11,0.22)]",
  },
  cyan: {
    border: "border-cyan-400/35",
    activePill: "bg-gradient-to-r from-cyan-600 to-teal-500 border-cyan-200/70 text-white",
    accentText: "text-cyan-300",
    glow: "shadow-[0_12px_36px_rgba(6,182,212,0.22)]",
  },
  violet: {
    border: "border-violet-400/35",
    activePill: "bg-gradient-to-r from-violet-600 to-purple-600 border-violet-300/70 text-white",
    accentText: "text-violet-300",
    glow: "shadow-[0_12px_36px_rgba(139,92,246,0.22)]",
  },
};

function sanitizeSearchQuery(raw: string): string {
  return String(raw || "")
    .replace(/[\u200B-\u200D\uFEFF\x00-\x1F\x7F<>]/g, "")
    .trim()
    .slice(0, 80);
}

/**
 * Strict embed allowlist: guarantees only HTTPS Internet Archive or YouTube
 * nocookie/embed players can ever mount inside the broadcast replay iframe.
 */
function isTrustedBroadcastEmbedUrl(rawUrl: string): boolean {
  if (!isSafeHttpUrl(rawUrl)) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (host === "archive.org" || host.endsWith(".archive.org")) {
      return parsed.pathname.startsWith("/embed/");
    }
    if (
      host === "www.youtube-nocookie.com" ||
      host === "youtube-nocookie.com" ||
      host === "www.youtube.com" ||
      host === "youtube.com"
    ) {
      return parsed.pathname.startsWith("/embed/");
    }
    return false;
  } catch {
    return false;
  }
}

export interface SportsReplayPlayerModalProps {
  item: SportsOnDemandItem | null;
  appTheme?: AppTheme;
  onClose: () => void;
}

/**
 * Dedicated Edge-to-Edge Fullscreen Sports Broadcast Replay Player Modal:
 * Plays full classic games from Internet Archive (`archive.org/embed/...`) and
 * official aired league replays (`youtube-nocookie.com/embed/...`) straight
 * inside the app with 1-tap Cast to TV & Fullscreen.
 */
export function SportsReplayPlayerModal({
  item,
  appTheme: propTheme,
  onClose,
}: SportsReplayPlayerModalProps) {
  const [reloadNonce, setReloadNonce] = useState(0);
  const [castMsg, setCastMsg] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const radioWasPlayingRef = useRef(false);
  const isLowRam = getHardwareLimits().effectiveMode === "low";
  const activeTheme = propTheme || getSavedTheme();
  const accent = THEME_ACCENTS[activeTheme] || THEME_ACCENTS.violet;

  const handleSafeClose = useCallback(() => {
    try {
      if (typeof document !== "undefined") {
        if (document.fullscreenElement && document.exitFullscreen) {
          void document.exitFullscreen();
        } else if ((document as any).webkitFullscreenElement && (document as any).webkitExitFullscreen) {
          (document as any).webkitExitFullscreen();
        }
      }
    } catch {
      // ignore
    }
    if (radioWasPlayingRef.current) {
      radioWasPlayingRef.current = false;
      const stillWantsRadio =
        typeof window === "undefined" ||
        localStorage.getItem("rabtv_bg_music_state") !== "paused";
      if (stillWantsRadio) {
        bgAudio.play();
        syncBackgroundRadioState(true);
      }
    }
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!item) return;

    if (
      typeof window !== "undefined" &&
      localStorage.getItem("rabtv_bg_music_state") !== "paused"
    ) {
      radioWasPlayingRef.current = true;
    }
    bgAudio.pause();
    syncBackgroundRadioState(false);

    if (item.sportId && item.sportId !== "all") {
      recordSportWatch(item.sportId, 2.5, item.title);
    } else {
      recordSportsFromTitle(`${item.title} ${item.leagueLabel || ""}`, 2.5);
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleSafeClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [item, handleSafeClose]);

  if (!item || typeof document === "undefined") return null;

  const safeEmbed = isTrustedBroadcastEmbedUrl(item.embedUrl)
    ? item.embedUrl
    : "";
  const safeExternalUrl = isSafeHttpUrl(item.watchUrl) ? item.watchUrl : "";

  const handleFullscreen = async () => {
    const el = stageRef.current as any;
    if (!el) return;
    try {
      if (document.fullscreenElement || (document as any).webkitFullscreenElement) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if ((document as any).webkitExitFullscreen) (document as any).webkitExitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      } else if (el.webkitRequestFullscreen) {
        el.webkitRequestFullscreen();
      }
    } catch {
      // ignore if iframe handles its own fullscreen
    }
  };

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
      data-theme={activeTheme}
      className={`rabtv-vidsrc-protected fixed inset-0 z-[155000] flex items-center justify-center bg-black/92 p-2 sm:p-5 overflow-y-auto ${
        isLowRam ? "" : "backdrop-blur-xl"
      }`}
    >
      <div className="fixed inset-0" onClick={handleSafeClose} aria-hidden="true" />

      <div
        className={`relative z-10 w-full max-w-5xl rounded-3xl border ${accent.border} bg-[#0c0a09] p-3 sm:p-5 text-white shadow-2xl space-y-3 my-auto`}
      >
        {/* Top Broadcast Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
          <div className="min-w-0 flex-1 space-y-0.5 text-left">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full bg-emerald-500/20 border border-emerald-400/50 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-300">
                {item.isFullGame ? "📼 FULL AIRED GAME" : "📺 AIRED REPLAY"}
              </span>
              <span className="rounded-full bg-white/10 border border-white/15 px-2 py-0.5 text-[10px] font-extrabold text-zinc-200">
                {item.leagueLabel}
              </span>
              {item.year && (
                <span className="text-[10.5px] font-bold text-zinc-400">
                  {item.release_date || item.year}
                </span>
              )}
              {item.runtime && (
                <span className="text-[10.5px] font-bold text-amber-300">
                  • {item.runtime}
                </span>
              )}
            </div>
            <h2 className="text-sm sm:text-lg font-black text-white leading-snug truncate">
              {item.title}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={async () => {
                const res = await triggerDeviceCastPicker();
                setCastMsg(res.message);
                window.setTimeout(() => setCastMsg(null), 3500);
              }}
              className="rounded-xl border border-emerald-400/55 bg-emerald-950/75 hover:bg-emerald-900 px-3 py-1.5 text-[11px] font-black text-emerald-200 cursor-pointer"
            >
              📺 Cast
            </button>
            <button
              type="button"
              onClick={() => void handleFullscreen()}
              className="rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 px-3 py-1.5 text-[11px] font-black text-white cursor-pointer"
            >
              ⛶ Fullscreen
            </button>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="rounded-xl border border-white/15 bg-black/75 hover:bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-zinc-200 cursor-pointer"
              title="Reload broadcast player"
              aria-label="Reload broadcast player"
            >
              ↻
            </button>
            <button
              type="button"
              onClick={handleSafeClose}
              className="rounded-xl border border-red-400/50 bg-red-950/75 hover:bg-red-800 px-3 py-1.5 text-[11px] font-black text-red-100 cursor-pointer"
            >
              ✕ Close
            </button>
          </div>
        </div>

        {castMsg && (
          <p className="rounded-xl border border-emerald-400/45 bg-emerald-950/70 px-3 py-1.5 text-center text-[11px] font-bold text-emerald-200">
            📺 {castMsg}
          </p>
        )}

        {/* Edge-to-Edge 16:9 Broadcast Player Container (.video-player-container enables zero-crop TV fullscreen) */}
        <div
          ref={stageRef}
          className="video-player-container relative w-full aspect-video rounded-2xl overflow-hidden bg-black border border-white/15"
        >
          {safeEmbed ? (
            <iframe
              key={`${item.uid}-${reloadNonce}`}
              src={safeEmbed}
              title={item.title}
              loading="eager"
              referrerPolicy="strict-origin-when-cross-origin"
              sandbox="allow-scripts allow-same-origin allow-presentation allow-popups-to-escape-sandbox"
              allowFullScreen
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              className="h-full w-full border-0 bg-black"
            />
          ) : (
            <div className="h-full w-full flex flex-col items-center justify-center p-6 text-center gap-2">
              <span className="text-3xl">🛡️</span>
              <p className="text-sm font-black text-white">
                Broadcast Embed Blocked by Security Filter
              </p>
              <p className="text-xs text-zinc-400 max-w-md">
                This stream URL did not pass origin verification.
              </p>
            </div>
          )}
        </div>

        {/* Score / Broadcast Details Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-300 text-left">
          <div className="min-w-0 flex-1 space-y-0.5">
            {item.scoreLabel && (
              <p className="font-black text-amber-300">Final: {item.scoreLabel}</p>
            )}
            <p className="text-[11.5px] text-zinc-300 line-clamp-2">
              {item.overview}
            </p>
          </div>
          {safeExternalUrl && (
            <a
              href={safeExternalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 rounded-xl border border-white/15 bg-white/8 hover:bg-white/15 px-3 py-1.5 text-[11px] font-bold text-cyan-300"
            >
              Open Source ↗
            </a>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}

const ReplayBroadcastCard = memo(function ReplayBroadcastCard({
  item,
  sportIcon,
  showBadges,
  accentTextClass,
  onSelect,
}: {
  item: SportsOnDemandItem;
  sportIcon: string;
  showBadges: boolean;
  accentTextClass: string;
  onSelect: (item: SportsOnDemandItem) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      className="group text-left rounded-2xl border border-white/15 hover:border-emerald-400/70 bg-black/80 overflow-hidden shadow-lg transition hover:-translate-y-1 hover:shadow-2xl cursor-pointer flex flex-col focus:outline-none focus:ring-2 focus:ring-emerald-400"
    >
      {/* 16:9 Broadcast Thumbnail */}
      <div className="relative aspect-video w-full bg-zinc-950 overflow-hidden">
        {item.posterUrl && !imgFailed ? (
          <img
            src={item.posterUrl}
            alt={item.title}
            loading="lazy"
            decoding="async"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="h-full w-full flex flex-col items-center justify-center gap-1 bg-gradient-to-br from-zinc-900 via-zinc-950 to-black">
            <span className="text-3xl">{sportIcon}</span>
            <span className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
              {item.leagueLabel}
            </span>
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />

        {showBadges && (
          <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-1.5">
            <span
              className={`rounded-full px-2 py-0.5 text-[9.5px] font-black uppercase tracking-wider border ${
                item.isFullGame
                  ? "bg-emerald-600/90 border-emerald-300/70 text-white"
                  : "bg-cyan-600/85 border-cyan-300/65 text-white"
              }`}
            >
              {item.isFullGame ? "📼 FULL GAME" : "📺 REPLAY"}
            </span>
            <span className="rounded-full bg-black/85 border border-white/20 px-2 py-0.5 text-[9.5px] font-extrabold text-zinc-100">
              {item.leagueLabel}
            </span>
          </div>
        )}

        <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2 text-[10px] font-extrabold text-white">
          <span>{item.year || "Classic"}</span>
          {item.runtime && (
            <span className="rounded-md bg-black/85 px-1.5 py-0.5 text-amber-200">
              ⏱ {item.runtime}
            </span>
          )}
        </div>

        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
          <span className="rounded-full bg-emerald-600/95 border-2 border-white px-4 py-1.5 text-xs font-black text-white shadow-2xl">
            ▶ Watch Broadcast
          </span>
        </div>
      </div>

      {/* Card Details */}
      <div className="p-3 space-y-1.5 flex-1 flex flex-col justify-between">
        <div className="space-y-1">
          <h3 className="text-xs sm:text-sm font-black text-white line-clamp-2 leading-snug group-hover:text-emerald-300 transition">
            {item.title}
          </h3>
          {item.scoreLabel && (
            <p className="text-[11px] font-extrabold text-amber-300 truncate">
              {item.scoreLabel}
            </p>
          )}
          <p className="text-[11px] text-zinc-400 line-clamp-2 leading-relaxed">
            {item.overview}
          </p>
        </div>

        <div className="pt-1.5 flex items-center justify-between text-[10px] font-bold text-zinc-500">
          <span>
            {item.source === "archive_full_game"
              ? "Internet Archive Vault"
              : "Official League Replay"}
          </span>
          <span className={accentTextClass}>Play ▶</span>
        </div>
      </div>
    </button>
  );
});

export interface SportsOnDemandPanelProps {
  appTheme?: AppTheme;
  cardSize?: CardSize;
  initialGenre?: SportsOnDemandGenreId;
  /** Optional custom handler; defaults to launching the built-in SportsReplayPlayerModal */
  onSelectTitle?: (item: SportsOnDemandItem) => void;
  /** Optional button to jump straight to Live Sports games */
  onGoToLiveSports?: () => void;
}

export function SportsOnDemandPanel({
  appTheme: propTheme,
  cardSize: propCardSize,
  initialGenre = "all",
  onSelectTitle,
  onGoToLiveSports,
}: SportsOnDemandPanelProps) {
  const [appTheme, setAppTheme] = useState<AppTheme>(
    () => propTheme || getSavedTheme()
  );
  const [cardSize, setCardSize] = useState<CardSize>(
    () => propCardSize || getSavedCardSize()
  );
  const [showBadges, setShowBadges] = useState<boolean>(() =>
    getShowPosterBadges()
  );
  const [isLowRam, setIsLowRam] = useState<boolean>(
    () => getHardwareLimits().effectiveMode === "low"
  );
  const [largeButtons, setLargeButtons] = useState<boolean>(() =>
    getLargeButtons()
  );

  const normalizeGenre = (g?: SportsOnDemandGenreId): SportsOnDemandGenreId =>
    !g || g === "docs" ? "all" : g;

  const [selectedGenre, setSelectedGenre] = useState<SportsOnDemandGenreId>(
    () => normalizeGenre(initialGenre)
  );
  const [sourceFilter, setSourceFilter] =
    useState<SportsOnDemandSourceFilter>("all");
  const [sortBy, setSortBy] = useState<
    "popularity.desc" | "primary_release_date.desc" | "oldest"
  >("popularity.desc");
  const [searchDraft, setSearchDraft] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<SportsOnDemandItem[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [playingItem, setPlayingItem] = useState<SportsOnDemandItem | null>(
    null
  );

  const activeAbortRef = useRef<AbortController | null>(null);
  const accent = THEME_ACCENTS[appTheme] || THEME_ACCENTS.violet;

  useEffect(() => {
    const sync = () => {
      setAppTheme(propTheme || getSavedTheme());
      setCardSize(propCardSize || getSavedCardSize());
      setShowBadges(getShowPosterBadges());
      setIsLowRam(getHardwareLimits().effectiveMode === "low");
      setLargeButtons(getLargeButtons());
    };
    sync();
    window.addEventListener("rabtv_settings_updated", sync);
    window.addEventListener("rabtv_ram_mode_updated", sync);
    return () => {
      window.removeEventListener("rabtv_settings_updated", sync);
      window.removeEventListener("rabtv_ram_mode_updated", sync);
    };
  }, [propTheme, propCardSize]);

  useEffect(() => {
    if (initialGenre) {
      setSelectedGenre(normalizeGenre(initialGenre));
      setPage(1);
    }
  }, [initialGenre]);

  const loadArchiveGames = useCallback(
    async (targetPage: number, append: boolean, force = false) => {
      activeAbortRef.current?.abort();
      const controller = new AbortController();
      activeAbortRef.current = controller;

      if (append) setLoadingMore(true);
      else setLoading(true);

      const maxItemsCap = getHardwareLimits().effectiveMode === "low" ? 72 : 140;

      try {
        const res = await fetchSportsOnDemandCatalog({
          sportGenre: selectedGenre,
          sourceFilter,
          sortBy,
          query: activeQuery,
          page: targetPage,
          force,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        setTotalPages(res.totalPages);
        setItems((prev) => {
          if (!append) return res.items.slice(0, maxItemsCap);
          const seen = new Set(prev.map((x) => x.uid));
          const merged = [...prev];
          for (const it of res.items) {
            if (!seen.has(it.uid)) {
              seen.add(it.uid);
              merged.push(it);
            }
          }
          return merged.slice(0, maxItemsCap);
        });
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [selectedGenre, sourceFilter, sortBy, activeQuery]
  );

  useEffect(() => {
    setPage(1);
    void loadArchiveGames(1, false, false);
    return () => {
      activeAbortRef.current?.abort();
    };
  }, [loadArchiveGames]);

  const activeMeta = useMemo(
    () =>
      SPORTS_ON_DEMAND_GENRES.find((g) => g.id === selectedGenre) ||
      SPORTS_ON_DEMAND_GENRES[0],
    [selectedGenre]
  );

  const gridCols =
    cardSize === "small"
      ? "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
      : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3";

  const handleOpenItem = useCallback(
    (item: SportsOnDemandItem) => {
      const mappedSport = onDemandGenreToLiveSport(selectedGenre);
      if (mappedSport !== "all") {
        recordSportWatch(mappedSport, 2, item.title);
      } else if (item.sportId && item.sportId !== "all") {
        recordSportWatch(item.sportId, 2, item.title);
      } else {
        recordSportsFromTitle(`${item.title} ${item.leagueLabel || ""}`, 2);
      }

      if (onSelectTitle) {
        onSelectTitle(item);
        return;
      }
      setPlayingItem(item);
    },
    [selectedGenre, onSelectTitle]
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizeSearchQuery(searchDraft);
    setPage(1);
    setActiveQuery(cleaned);
  };

  return (
    <section
      data-theme={appTheme}
      className={`w-full rounded-3xl border ${accent.border} bg-[#0c0a09]/92 p-3.5 sm:p-5 space-y-4 text-white ${accent.glow}`}
      aria-label="True Sports On Demand Archive"
    >
      <style>{SOD_STYLES}</style>

      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3.5 text-left">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-emerald-500/20 border border-emerald-400/50 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-300">
              📼 100% Real Aired Games
            </span>
            <span className="text-[10.5px] font-bold text-zinc-400">
              Zero Anime • Zero Scripted Shows
            </span>
          </div>
          <h2 className="text-lg sm:text-2xl font-black text-white tracking-tight">
            {activeMeta.icon} {activeMeta.label} — On Demand Vault
          </h2>
          <p className="text-xs text-zinc-300">{activeMeta.description}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onGoToLiveSports && (
            <button
              type="button"
              onClick={onGoToLiveSports}
              className="rabtv-sod-btn px-3.5 py-2 text-xs font-black text-white cursor-pointer"
            >
              <span
                className="rabtv-sod-btn-art"
                style={{ backgroundImage: `url(${IMG_SOD_BTN_PRIMARY})` }}
              />
              <span className="rabtv-sod-btn-scrim" />
              <span className="rabtv-sod-btn-label">🔴 Live Games Now →</span>
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadArchiveGames(1, false, true)}
            className="rounded-2xl border border-white/20 bg-white/10 hover:bg-white/20 px-3 py-2 text-xs font-extrabold text-white cursor-pointer disabled:opacity-50"
          >
            {loading ? "..." : "↻ Refresh"}
          </button>
        </div>
      </div>

      {/* Sport Category Pills (Punk-Neon Armored Tabs) */}
      <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-1">
        {SPORTS_ON_DEMAND_GENRES.map((genre) => {
          const isSelected = selectedGenre === genre.id;
          return (
            <button
              key={genre.id}
              type="button"
              onClick={() => {
                setSelectedGenre(genre.id);
                setPage(1);
              }}
              className={`rabtv-sod-btn shrink-0 ${
                largeButtons ? "px-4 py-2.5 text-sm" : "px-3.5 py-2 text-xs"
              } font-extrabold text-white cursor-pointer`}
            >
              <span
                className="rabtv-sod-btn-art"
                style={{
                  backgroundImage: `url(${
                    isSelected ? IMG_SOD_TAB_ACTIVE : IMG_SOD_TAB_IDLE
                  })`,
                }}
              />
              <span className="rabtv-sod-btn-scrim" />
              <span className="rabtv-sod-btn-label whitespace-nowrap">
                <span>{genre.icon}</span>
                <span>{genre.shortLabel}</span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Classic Game Search + Source Filter + Sort Bar */}
      <div className="flex flex-col md:flex-row gap-2.5 items-stretch md:items-center justify-between">
        <form
          onSubmit={handleSearchSubmit}
          className="flex-1 flex items-center gap-2 min-w-0"
        >
          <input
            type="search"
            dir="ltr"
            maxLength={80}
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            placeholder="Search classic games (e.g. 1993 Blue Jays, Bulls Jazz, Maple Leafs, Wimbledon)..."
            className="flex-1 min-w-0 h-10 rounded-xl border border-white/20 bg-black/80 px-3.5 text-xs sm:text-sm font-bold text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-emerald-400"
          />
          <button
            type="submit"
            className={`h-10 px-4 rounded-xl border text-xs font-black cursor-pointer shrink-0 ${accent.activePill}`}
          >
            🔍 Search
          </button>
          {activeQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchDraft("");
                setActiveQuery("");
                setPage(1);
              }}
              className="h-10 px-3 rounded-xl border border-white/15 bg-white/10 hover:bg-white/20 text-xs font-bold text-zinc-200 cursor-pointer shrink-0"
            >
              Clear
            </button>
          )}
        </form>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {(
            [
              { id: "all", label: "All Aired" },
              { id: "full_games", label: "📼 Full Classic Games" },
              { id: "recent_replays", label: "📺 Recent Replays" },
            ] as Array<{ id: SportsOnDemandSourceFilter; label: string }>
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setSourceFilter(f.id);
                setPage(1);
              }}
              className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold cursor-pointer transition ${
                sourceFilter === f.id
                  ? "bg-white/20 border-white/45 text-white"
                  : "bg-black/70 border-white/15 text-zinc-400 hover:text-white"
              }`}
            >
              {f.label}
            </button>
          ))}

          <select
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as any);
              setPage(1);
            }}
            aria-label="Sort classic games"
            className="h-8 rounded-xl border border-white/20 bg-black/85 px-2.5 text-[11px] font-bold text-white cursor-pointer focus:outline-none"
          >
            <option value="popularity.desc">🔥 Most Watched</option>
            <option value="primary_release_date.desc">🆕 Newest Aired</option>
            <option value="oldest">🕰️ Vintage Classics</option>
          </select>
        </div>
      </div>

      {/* Archived Games Grid (16:9 Broadcast Cards) */}
      {loading ? (
        <div className={`grid ${gridCols} gap-3.5`}>
          {Array.from({ length: isLowRam ? 6 : 9 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-white/10 bg-zinc-900/75 overflow-hidden animate-pulse"
            >
              <div className="aspect-video bg-zinc-800/80" />
              <div className="p-3 space-y-2">
                <div className="h-4 w-3/4 rounded bg-zinc-800" />
                <div className="h-3 w-1/2 rounded bg-zinc-800" />
              </div>
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-white/12 bg-black/70 p-8 text-center space-y-2">
          <p className="text-3xl">{activeMeta.icon}</p>
          <p className="text-sm font-black text-white">
            No archived {activeMeta.shortLabel} broadcasts matched that filter.
          </p>
          <p className="text-xs text-zinc-400">
            Try switching to &ldquo;All Aired&rdquo; or searching a specific team/year like{" "}
            <strong className="text-zinc-200">World Series 1993</strong>,{" "}
            <strong className="text-zinc-200">NBA Finals 1998</strong>, or{" "}
            <strong className="text-zinc-200">Stanley Cup</strong>.
          </p>
        </div>
      ) : (
        <>
          <div className={`grid ${gridCols} gap-3.5`}>
            {items.map((item) => (
              <ReplayBroadcastCard
                key={item.uid}
                item={item}
                sportIcon={activeMeta.icon}
                showBadges={showBadges}
                accentTextClass={accent.accentText}
                onSelect={handleOpenItem}
              />
            ))}
          </div>

          {page < totalPages && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => {
                  const next = page + 1;
                  setPage(next);
                  void loadArchiveGames(next, true, false);
                }}
                className="rabtv-sod-btn px-6 py-2.5 text-xs font-black uppercase text-white disabled:opacity-45 cursor-pointer"
              >
                <span
                  className="rabtv-sod-btn-art"
                  style={{ backgroundImage: `url(${IMG_SOD_BTN_PRIMARY})` }}
                />
                <span className="rabtv-sod-btn-scrim" />
                <span className="rabtv-sod-btn-label">
                  {loadingMore
                    ? "Loading more games..."
                    : "Load More Classic Games ↓"}
                </span>
              </button>
            </div>
          )}
        </>
      )}

      {/* Fullscreen Replay Player Modal */}
      <SportsReplayPlayerModal
        item={playingItem}
        appTheme={appTheme}
        onClose={() => setPlayingItem(null)}
      />
    </section>
  );
}

export default SportsOnDemandPanel;
