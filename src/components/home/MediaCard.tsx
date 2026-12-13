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

export function getDetailsSearch(item: MediaItem): { id: string; type: "movie" | "tv" } {
  const cleanId = String(item.id).replace(/^(movie|tv)-/i, "");
  const type: "movie" | "tv" =
    item.mediaType === "tv" || String(item.id).toLowerCase().startsWith("tv-")
      ? "tv"
      : "movie";
  return { id: cleanId, type };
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
  onQuickToggleList,
  onQuickToggleFav,
  onQuickPreview,
}: {
  item: MediaItem;
  cardSize?: CardSize;
  appTheme?: AppTheme;
  posterAppearance?: any;
  posterWidth?: string;
  largeButtons?: boolean;
  inMyList?: boolean;
  inFavorites?: boolean;
  onQuickToggleList?: (item: MediaItem) => void;
  onQuickToggleFav?: (item: MediaItem) => void;
  onQuickPreview?: (item: MediaItem) => void;
}) {
  const [cardSize, setCardSize] = useState<CardSize>(() => getSavedCardSize());
  const [appTheme, setAppTheme] = useState<AppTheme>(() => getSavedTheme());
  const [posterShape, setPosterShapeState] = useState<PosterShape>(() => getPosterShape());
  const [showBadges, setShowBadges] = useState<boolean>(() => getShowPosterBadges());

  useEffect(() => {
    const handleSettingsUpdate = () => {
      setCardSize(getSavedCardSize());
      setAppTheme(getSavedTheme());
      setPosterShapeState(getPosterShape());
      setShowBadges(getShowPosterBadges());
    };

    window.addEventListener("rabtv_settings_updated", handleSettingsUpdate);
    return () =>
      window.removeEventListener("rabtv_settings_updated", handleSettingsUpdate);
  }, []);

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
          to="/details"
          search={detailsSearch}
          onClick={() => recordSportsFromTitle(`${item.title} ${item.genre || ""}`, 1.5)}
          className="relative block w-full aspect-[2/3] overflow-hidden bg-black focus:outline-none"
        >
          <img
            src={posterSrc}
            alt={item.title}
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
        </Link>
        <div className="px-1.5 py-1.5 bg-black/92 border-t border-white/10 flex items-center justify-between gap-1 min-w-0">
          <Link
            to="/details"
            search={detailsSearch}
            className="text-[10px] font-bold text-white truncate flex-1 min-w-0 text-left"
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
      </div>
    );
  }

  return (
    <div
      className={`group relative flex w-full min-w-0 flex-col overflow-hidden ${radiusClass} ${cardThemeStyles.bg} border ${cardThemeStyles.border} shadow-xl transition hover:-translate-y-1 ${cardThemeStyles.ring}`}
    >
      {/* Clean Poster Art — ZERO floating buttons blocking poster titles or faces! */}
      <Link
        to="/details"
        search={detailsSearch}
        onClick={() => recordSportsFromTitle(`${item.title} ${item.genre || ""}`, 1.5)}
        className="block relative overflow-hidden w-full aspect-[2/3] bg-black focus:outline-none"
      >
        <img
          src={posterSrc}
          alt={item.title}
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

        <div className="flex items-center gap-1 pt-1 border-t border-white/10">
          <Link
            to="/details"
            search={detailsSearch}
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
    onQuickToggleList,
    onQuickToggleFav,
    onQuickPreview,
  }: {
    item: MediaItem;
    cardSize: CardSize;
    appTheme: AppTheme;
    inMyList: boolean;
    inFavorites: boolean;
    onQuickToggleList: (item: MediaItem) => void;
    onQuickToggleFav: (item: MediaItem) => void;
    onQuickPreview: (item: MediaItem) => void;
  }) {
    return (
      <MediaCard
        item={item}
        cardSize={cardSize}
        appTheme={appTheme}
        inMyList={inMyList}
        inFavorites={inFavorites}
        onQuickToggleList={onQuickToggleList}
        onQuickToggleFav={onQuickToggleFav}
        onQuickPreview={onQuickPreview}
      />
    );
  },
  (prev, next) =>
    prev.item.id === next.item.id &&
    prev.cardSize === next.cardSize &&
    prev.appTheme === next.appTheme &&
    prev.inMyList === next.inMyList &&
    prev.inFavorites === next.inFavorites
);

MemoizedMediaCard.displayName = "MemoizedMediaCard";
