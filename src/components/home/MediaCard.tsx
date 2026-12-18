// src/components/home/MediaCard.tsx
import React, { useEffect, useMemo, useState, memo } from "react";
import { Link } from "@tanstack/react-router";
import type { MediaItem } from "@/lib/tmdb-scraper";
import {
  getCachedArtworkSrcSync,
  queueArtworkDownload,
  evictBrokenLocalArtwork,
} from "@/lib/device-vault";
import {
  type CardSize,
  type AppTheme,
  type PosterShape,
  getSavedCardSize,
  getSavedTheme,
  getPosterDimensions,
  getPosterShape,
  getShowPosterBadges,
} from "@/lib/settings";
import { isTitleBroken } from "@/lib/broken-links";
import { buildStreamStatusKey } from "@/lib/stream-status";
import { CoverArtStatusTint } from "@/components/StreamStatusOverlay";
import { recordSportsFromTitle } from "@/lib/sports-hub";
import { bgAudio } from "@/lib/background-audio";

// Single shared settings snapshot listener (replaces 40+ per-card window listeners on low-RAM devices!)
interface SharedCardPrefs {
  cardSize: CardSize;
  appTheme: AppTheme;
  posterShape: PosterShape;
  showBadges: boolean;
}
let sharedCardPrefs: SharedCardPrefs | null = null;
const cardPrefSubscribers = new Set<() => void>();
let cardPrefListenerBound = false;

function readSharedCardPrefs(): SharedCardPrefs {
  if (!sharedCardPrefs) {
    sharedCardPrefs = {
      cardSize: getSavedCardSize(),
      appTheme: getSavedTheme(),
      posterShape: getPosterShape(),
      showBadges: getShowPosterBadges(),
    };
  }
  return sharedCardPrefs;
}

function subscribeSharedCardPrefs(cb: () => void): () => void {
  if (typeof window !== "undefined" && !cardPrefListenerBound) {
    cardPrefListenerBound = true;
    window.addEventListener("rabtv_settings_updated", () => {
      sharedCardPrefs = {
        cardSize: getSavedCardSize(),
        appTheme: getSavedTheme(),
        posterShape: getPosterShape(),
        showBadges: getShowPosterBadges(),
      };
      cardPrefSubscribers.forEach((fn) => fn());
    });
  }
  cardPrefSubscribers.add(cb);
  return () => {
    cardPrefSubscribers.delete(cb);
  };
}

export function getDetailsSearch(item: MediaItem): { id: string; type: "movie" | "tv" } {
  const cleanId = String(item.id)
    .replace(/^(movie|tv)-/i, "")
    .replace(/-s\d+-e\d+$/i, "");
  const type: "movie" | "tv" =
    item.mediaType === "tv" || String(item.id).toLowerCase().startsWith("tv-")
      ? "tv"
      : "movie";
  return { id: cleanId, type };
}

export function getPlayerSearch(item: MediaItem): {
  id: string;
  type: "movie" | "tv";
  season: number;
  episode: number;
} {
  const base = getDetailsSearch(item);
  const anyItem = item as any;
  const season = Math.max(1, Number(anyItem.seasonNumber ?? anyItem.season ?? 1) || 1);
  const episode = Math.max(1, Number(anyItem.episodeNumber ?? anyItem.episode ?? 1) || 1);
  return {
    id: base.id,
    type: base.type,
    season: base.type === "tv" ? season : 1,
    episode: base.type === "tv" ? episode : 1,
  };
}

export function getHeroBackdropUrl(item: MediaItem): string {
  const anyItem = item as any;
  const rawBackdrop = anyItem.backdrop || anyItem.backdrop_path || anyItem.backdropPath;
  if (typeof rawBackdrop === "string" && rawBackdrop.trim()) {
    if (rawBackdrop.startsWith("http")) return rawBackdrop;
    return `https://image.tmdb.org/t/p/w1280${rawBackdrop}`;
  }
  if (item.image && item.image.includes("/t/p/w500/")) {
    return item.image.replace("/t/p/w500/", "/t/p/w1280/");
  }
  return item.image;
}

export function MediaCard({
  item,
  cardSize: propCardSize,
  appTheme: propAppTheme,
  inMyList,
  inFavorites,
  isWatched,
  directToPlayer = false,
  onQuickToggleList,
  onQuickToggleFav,
  onQuickPreview,
  onToggleWatched,
  onRemoveItem,
  onDislikeItem,
}: {
  item: MediaItem;
  cardSize?: CardSize;
  appTheme?: AppTheme;
  posterAppearance?: any;
  posterWidth?: string;
  largeButtons?: boolean;
  inMyList?: boolean;
  inFavorites?: boolean;
  isWatched?: boolean;
  directToPlayer?: boolean;
  onQuickToggleList?: (item: MediaItem) => void;
  onQuickToggleFav?: (item: MediaItem) => void;
  onQuickPreview?: (item: MediaItem) => void;
  onToggleWatched?: (item: MediaItem) => void;
  onRemoveItem?: (item: MediaItem) => void;
  onDislikeItem?: (item: MediaItem) => void;
}) {
  const [prefs, setPrefs] = useState<SharedCardPrefs>(() => readSharedCardPrefs());

  useEffect(() => {
    return subscribeSharedCardPrefs(() => {
      setPrefs(readSharedCardPrefs());
    });
  }, []);

  const cardSize = prefs.cardSize;
  const appTheme = prefs.appTheme;
  const posterShape = prefs.posterShape;
  const showBadges = prefs.showBadges;

  const effectiveTheme = propAppTheme || appTheme;
  const cardThemeStyles = useMemo(() => {
    switch (effectiveTheme) {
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
  }, [effectiveTheme]);

  const effectiveSize = propCardSize || cardSize;
  const dimensions = getPosterDimensions(effectiveSize);
  const detailsSearch = getDetailsSearch(item);
  const playerSearch = getPlayerSearch(item);
  const hasManageControls = Boolean(onToggleWatched || onRemoveItem || onDislikeItem);
  const cardStatusKey = buildStreamStatusKey({
    mediaKind: detailsSearch.type,
    id: detailsSearch.id,
  });
  const cardBrokenFlag = isTitleBroken(detailsSearch.id) || isTitleBroken(item.id);
  const radiusClass =
    posterShape === "sharp"
      ? "rounded-lg"
      : posterShape === "extra"
        ? "rounded-[28px]"
        : "rounded-2xl";

  // Pull cover art from on-device `tmdb_cache/artwork/` first, queue background download if not cached yet
  const [posterSrc, setPosterSrc] = useState<string>(() =>
    getCachedArtworkSrcSync(item.image) || item.image
  );

  useEffect(() => {
    const resolved = getCachedArtworkSrcSync(item.image) || item.image;
    setPosterSrc(resolved);
    if (resolved === item.image) {
      queueArtworkDownload(item.image, false);
    }
  }, [item.image]);

  if (effectiveSize === "small") {
    return (
      <div
        className={`group flex flex-col w-full min-w-0 overflow-hidden ${radiusClass} ${cardThemeStyles.bg} border ${cardThemeStyles.border} focus-within:ring-4 ${cardThemeStyles.ring} hover:-translate-y-0.5 transition shadow-lg bg-black`}
      >
        <Link
          to={directToPlayer ? "/player" : "/details"}
          search={directToPlayer ? (playerSearch as any) : detailsSearch}
          onClick={() => {
            if (directToPlayer) bgAudio.pause();
            recordSportsFromTitle(`${item.title} ${item.genre || ""}`, 1.5);
          }}
          className="relative block w-full aspect-[2/3] overflow-hidden bg-black focus:outline-none"
        >
          <img
            src={posterSrc}
            alt={item.title}
            decoding="async"
            onError={() => {
              if (posterSrc !== item.image) {
                evictBrokenLocalArtwork(item.image);
                setPosterSrc(item.image);
              }
            }}
            className="w-full h-full object-fill object-center transition group-hover:scale-[1.03]"
            loading="lazy"
          />
          <CoverArtStatusTint
            mediaKey={cardStatusKey}
            isBrokenFallback={cardBrokenFlag}
            compact={true}
          />
          {isWatched && (
            <span className="absolute top-1.5 right-1.5 rounded-md bg-emerald-600/95 border border-emerald-300/50 px-1.5 py-0.5 text-[9px] font-black text-white shadow">
              ✓
            </span>
          )}
        </Link>
        <div className="px-1.5 py-1.5 bg-black/92 border-t border-white/10 flex flex-col gap-1 min-w-0">
          <div className="flex items-center justify-between gap-1 min-w-0">
            <Link
              to="/details"
              search={detailsSearch}
              className="text-[10px] font-bold text-white truncate flex-1 min-w-0 text-left hover:underline"
            >
              {item.title}
            </Link>
            {onQuickPreview && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickPreview(item);
                }}
                title="Quick Preview & Trailer"
                aria-label={`Preview ${item.title}`}
                className="h-5 w-5 shrink-0 rounded-full bg-white/10 hover:bg-white/25 border border-white/20 text-[9px] text-white flex items-center justify-center cursor-pointer"
              >
                👁
              </button>
            )}
          </div>
          {hasManageControls && (
            <div className="grid grid-cols-3 gap-1 pt-0.5 border-t border-white/10">
              {onToggleWatched && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleWatched(item);
                  }}
                  title={isWatched ? "Unmark Watched" : "Mark Watched"}
                  aria-label={isWatched ? `Unmark ${item.title} watched` : `Mark ${item.title} watched`}
                  className={`rounded-md border py-0.5 text-[9px] font-black cursor-pointer transition ${
                    isWatched
                      ? "bg-emerald-600/90 border-emerald-300/60 text-white"
                      : "bg-white/8 hover:bg-emerald-700/70 border-white/15 text-zinc-200 hover:text-white"
                  }`}
                >
                  ✓
                </button>
              )}
              {onRemoveItem && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveItem(item);
                  }}
                  title="Remove"
                  aria-label={`Remove ${item.title}`}
                  className="rounded-md border border-white/15 bg-white/8 hover:bg-amber-700/80 py-0.5 text-[10px] font-black text-zinc-200 hover:text-white cursor-pointer transition"
                >
                  −
                </button>
              )}
              {onDislikeItem && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDislikeItem(item);
                  }}
                  title="Dislike & hide from all catalogs"
                  aria-label={`Dislike ${item.title}`}
                  className="rounded-md border border-red-500/35 bg-red-950/60 hover:bg-red-700 py-0.5 text-[9px] font-black text-red-200 hover:text-white cursor-pointer transition"
                >
                  👎
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`group relative flex w-full min-w-0 flex-col overflow-hidden ${radiusClass} ${cardThemeStyles.bg} border ${cardThemeStyles.border} shadow-xl transition hover:-translate-y-1 ${cardThemeStyles.ring}`}
    >
      {/* Clean Poster Art — ZERO floating buttons blocking poster titles or faces! */}
      <Link
        to={directToPlayer ? "/player" : "/details"}
        search={directToPlayer ? (playerSearch as any) : detailsSearch}
        onClick={() => {
          if (directToPlayer) bgAudio.pause();
          recordSportsFromTitle(`${item.title} ${item.genre || ""}`, 1.5);
        }}
        className="block relative overflow-hidden w-full aspect-[2/3] bg-black focus:outline-none"
      >
        <img
          src={posterSrc}
          alt={item.title}
          decoding="async"
          onError={() => {
            if (posterSrc !== item.image) {
              evictBrokenLocalArtwork(item.image);
              setPosterSrc(item.image);
            }
          }}
          className="w-full h-full object-fill object-center transition group-hover:scale-[1.03]"
          loading="lazy"
        />
        <CoverArtStatusTint
          mediaKey={cardStatusKey}
          isBrokenFallback={cardBrokenFlag}
          compact={false}
        />
        {isWatched && (
          <span className="absolute top-2 right-2 rounded-lg bg-emerald-600/95 border border-emerald-300/50 px-2 py-0.5 text-[9.5px] font-black text-white shadow">
            ✓ Watched
          </span>
        )}
      </Link>

      {/* Dedicated Attached Info & Action Footer Wrapper Below Poster */}
      <div className="p-2.5 bg-black/92 border-t border-white/10 flex flex-col justify-between gap-2 flex-1 min-w-0 text-left">
        <div className="space-y-1 min-w-0">
          {showBadges && (
            <div className="flex items-center justify-between gap-1.5 min-w-0">
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-200 truncate max-w-[68%] border border-white/10">
                {item.genre ?? "TV"}
              </span>
              {item.year ? (
                <span className="text-[10px] text-slate-300 font-semibold shrink-0 tabular-nums">
                  {item.year}
                </span>
              ) : null}
            </div>
          )}
          <Link
            to="/details"
            search={detailsSearch}
            className={`block font-black text-white truncate hover:underline ${dimensions.text}`}
          >
            {item.title}
          </Link>
          {showBadges && item.rating && (
            <p className="text-[11px] text-yellow-300 font-bold">⭐ {item.rating}</p>
          )}
        </div>

        <div className="space-y-1.5 pt-1 border-t border-white/10">
          <div className="flex items-center gap-1">
            <Link
              to={directToPlayer ? "/player" : "/details"}
              search={directToPlayer ? (playerSearch as any) : detailsSearch}
              onClick={() => {
                if (directToPlayer) bgAudio.pause();
              }}
              className={`flex-1 text-center rounded-full bg-white/10 hover:bg-white/20 border border-white/15 py-1.5 text-[10px] font-black text-white transition focus:outline-none focus:ring-2 ${cardThemeStyles.ring}`}
            >
              WATCH →
            </Link>
            {onQuickToggleList && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickToggleList(item);
                }}
                title={inMyList ? "Remove from Watch Later" : "Save to Watch Later"}
                aria-label={inMyList ? `Remove ${item.title} from Watch Later` : `Add ${item.title} to Watch Later`}
                className={`h-7 w-7 shrink-0 rounded-full border text-xs font-black flex items-center justify-center cursor-pointer transition ${
                  inMyList
                    ? "bg-emerald-600/90 border-emerald-300 text-white"
                    : "bg-black/80 hover:bg-white/15 border-white/20 text-zinc-200 hover:text-white"
                }`}
              >
                {inMyList ? "✓" : "+"}
              </button>
            )}
            {onQuickToggleFav && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickToggleFav(item);
                }}
                title={inFavorites ? "Remove from Favorites" : "Add to Favorites"}
                aria-label={inFavorites ? `Unfavorite ${item.title}` : `Favorite ${item.title}`}
                className={`h-7 w-7 shrink-0 rounded-full border text-xs font-black flex items-center justify-center cursor-pointer transition ${
                  inFavorites
                    ? "bg-amber-500/90 border-amber-200 text-black"
                    : "bg-black/80 hover:bg-white/15 border-white/20 text-zinc-200 hover:text-amber-300"
                }`}
              >
                {inFavorites ? "★" : "☆"}
              </button>
            )}
            {onQuickPreview && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickPreview(item);
                }}
                title="Quick Preview & Trailer"
                aria-label={`Quick preview ${item.title}`}
                className="h-7 w-7 shrink-0 rounded-full bg-black/80 hover:bg-white/15 border border-white/20 text-xs text-white flex items-center justify-center cursor-pointer transition"
              >
                👁
              </button>
            )}
          </div>

          {hasManageControls && (
            <div className="flex items-center gap-1">
              {onToggleWatched && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleWatched(item);
                  }}
                  title={isWatched ? "Unmark Watched" : "Mark as Watched"}
                  className={`flex-1 rounded-lg border py-1 px-1.5 text-[9.5px] font-extrabold whitespace-nowrap cursor-pointer transition ${
                    isWatched
                      ? "bg-emerald-600/90 border-emerald-300/60 text-white"
                      : "bg-white/8 hover:bg-emerald-700/75 border-white/15 text-zinc-200 hover:text-white"
                  }`}
                >
                  {isWatched ? "✓ Watched" : "✓ Seen"}
                </button>
              )}
              {onRemoveItem && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveItem(item);
                  }}
                  title="Remove from list"
                  className="rounded-lg border border-white/15 bg-white/8 hover:bg-amber-700/80 py-1 px-2 text-[9.5px] font-black text-zinc-200 hover:text-white whitespace-nowrap cursor-pointer transition"
                >
                  −
                </button>
              )}
              {onDislikeItem && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDislikeItem(item);
                  }}
                  title="Dislike & remove from every catalog"
                  className="rounded-lg border border-red-500/35 bg-red-950/65 hover:bg-red-700 py-1 px-2 text-[9.5px] font-black text-red-200 hover:text-white whitespace-nowrap cursor-pointer transition"
                >
                  👎
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export const MemoizedMediaCard = memo(
  function MemoizedMediaCard({
    item,
    cardSize,
    appTheme,
    inMyList,
    inFavorites,
    isWatched,
    directToPlayer,
    onQuickToggleList,
    onQuickToggleFav,
    onQuickPreview,
    onToggleWatched,
    onRemoveItem,
    onDislikeItem,
  }: {
    item: MediaItem;
    cardSize: CardSize;
    appTheme: AppTheme;
    inMyList: boolean;
    inFavorites: boolean;
    isWatched?: boolean;
    directToPlayer?: boolean;
    onQuickToggleList: (item: MediaItem) => void;
    onQuickToggleFav: (item: MediaItem) => void;
    onQuickPreview: (item: MediaItem) => void;
    onToggleWatched?: (item: MediaItem) => void;
    onRemoveItem?: (item: MediaItem) => void;
    onDislikeItem?: (item: MediaItem) => void;
  }) {
    return (
      <MediaCard
        item={item}
        cardSize={cardSize}
        appTheme={appTheme}
        inMyList={inMyList}
        inFavorites={inFavorites}
        isWatched={isWatched}
        directToPlayer={directToPlayer}
        onQuickToggleList={onQuickToggleList}
        onQuickToggleFav={onQuickToggleFav}
        onQuickPreview={onQuickPreview}
        onToggleWatched={onToggleWatched}
        onRemoveItem={onRemoveItem}
        onDislikeItem={onDislikeItem}
      />
    );
  },
  (prev, next) =>
    prev.item.id === next.item.id &&
    prev.cardSize === next.cardSize &&
    prev.appTheme === next.appTheme &&
    prev.inMyList === next.inMyList &&
    prev.inFavorites === next.inFavorites &&
    prev.isWatched === next.isWatched &&
    prev.directToPlayer === next.directToPlayer &&
    prev.onToggleWatched === next.onToggleWatched &&
    prev.onRemoveItem === next.onRemoveItem &&
    prev.onDislikeItem === next.onDislikeItem
);

MemoizedMediaCard.displayName = "MemoizedMediaCard";