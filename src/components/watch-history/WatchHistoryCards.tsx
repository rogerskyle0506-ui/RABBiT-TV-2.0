// src/components/watch-history/WatchHistoryCards.tsx
import React, { useMemo, useRef, useState, memo } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { PosterAppearanceClasses } from "@/lib/settings";
import {
  calculateSeriesProgress,
  getNextUnwatchedEpisode,
  dislikeTitle,
  type ShowWatchHistory,
} from "@/lib/watch-history";
import { evictBrokenLocalArtwork } from "@/lib/device-vault";
import { buildStreamStatusKey } from "@/lib/stream-status";
import { CoverArtStatusTint } from "@/components/StreamStatusOverlay";
import { bgAudio } from "@/lib/background-audio";
import type { EpisodeRadarAlert } from "@/lib/episode-radar";
import {
  type WatchHistoryThemeTokens,
  resolveRemotePosterUrl,
  resolvePosterSrc,
  formatWatchedAgo,
} from "./watch-history-theme";

/**
 * Isolated uncontrolled filter input with strict LTR flow so Android WebView
 * never reverses typed characters while filtering Watch History.
 */
export const HistoryFilterInput = memo(function HistoryFilterInput({
  tokens,
  onQueryChange,
}: {
  tokens: WatchHistoryThemeTokens;
  onQueryChange: (q: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [hasText, setHasText] = useState(false);

  const handleClear = () => {
    if (inputRef.current) {
      inputRef.current.value = "";
      inputRef.current.focus();
    }
    setHasText(false);
    onQueryChange("");
  };

  return (
    <div data-tour="history-search" className="relative flex-1 sm:w-52 min-w-0">
      <span
        className={`absolute left-3 top-1/2 -translate-y-1/2 text-xs pointer-events-none ${tokens.accentText}`}
      >
        🔍
      </span>
      <input
        ref={inputRef}
        type="search"
        dir="ltr"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        defaultValue=""
        onInput={(e) => {
          const val = (e.target as HTMLInputElement).value;
          setHasText(Boolean(val));
          onQueryChange(val);
        }}
        placeholder="Filter history..."
        style={{ direction: "ltr", unicodeBidi: "plaintext", textAlign: "left" }}
        className={`w-full h-10 rounded-xl border pl-8 pr-8 text-xs font-bold focus:outline-none transition ${tokens.inputClass}`}
      />
      {hasText && (
        <button
          type="button"
          onClick={handleClear}
          aria-label="Clear history filter"
          className={`absolute right-2.5 top-1/2 -translate-y-1/2 text-xs hover:text-white cursor-pointer ${tokens.subMutedText}`}
        >
          ✕
        </button>
      )}
    </div>
  );
});

export const MovieCard = memo(function MovieCard({
  movie,
  themeTokens,
  posterAppearance,
  posterWidth,
  largeButtons,
  clockFormat,
  glowOff,
  onEyeballClick,
  onRemove,
}: {
  movie: ShowWatchHistory;
  themeTokens: WatchHistoryThemeTokens;
  posterAppearance: PosterAppearanceClasses;
  posterWidth: "w342" | "w500";
  largeButtons: boolean;
  clockFormat: "12h" | "24h";
  glowOff: boolean;
  onEyeballClick: (
    showId: string,
    episodeId: string,
    episodeTitle: string,
    isCompleted: boolean
  ) => void;
  onRemove: () => void;
}) {
  const navigate = useNavigate();
  const singleEp = Object.values(movie.episodes)[0] || {
    episodeId: `${movie.showId}-s1-e1`,
    title: movie.title,
    confirmedCompleted: false,
    progressPercent: 0,
    updatedAt: movie.lastWatchedAt,
  };
  const isCompleted = singleEp.confirmedCompleted;
  const posterUrl = resolvePosterSrc(movie.posterPath, posterWidth);

  const pillBtnClass = largeButtons
    ? "h-8 px-2.5 text-xs"
    : "h-6 px-1.5 text-[10px]";
  const iconBtnClass = largeButtons ? "h-8 w-8 text-xs" : "h-6 w-6 text-[10px]";

  return (
    <div data-tour="history-item" className="w-full">
      <div
        className={`group relative ${posterAppearance.radiusClass} ${posterAppearance.cardFrameClass} overflow-hidden shadow-xl flex flex-col justify-between transition-all duration-300 hover:-translate-y-1.5`}
      >
        <div
          onClick={() =>
            navigate({
              to: "/details",
              search: { id: movie.showId, type: "movie" },
            })
          }
          className="relative aspect-[2/3] w-full overflow-hidden bg-black shrink-0 cursor-pointer"
        >
          {posterUrl ? (
            <img
              src={posterUrl}
              alt={movie.title}
              loading="lazy"
              onError={(e) => {
                const fallback = resolveRemotePosterUrl(movie.posterPath, posterWidth);
                if (fallback && e.currentTarget.src !== fallback) {
                  evictBrokenLocalArtwork(fallback);
                  e.currentTarget.src = fallback;
                }
              }}
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
            />
          ) : (
            <div
              className={`flex h-full w-full items-center justify-center p-2 text-center text-xs font-bold ${themeTokens.subMutedText}`}
            >
              {movie.title}
            </div>
          )}

          <CoverArtStatusTint
            mediaKey={buildStreamStatusKey({ mediaKind: "movie", id: movie.showId })}
            showPill={false}
          />
          <div className="absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/80 via-black/30 to-transparent pointer-events-none" />

          {/* Top-Left: Completion Toggle Pill */}
          <div
            className="absolute top-2 left-2 z-10"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() =>
                onEyeballClick(
                  movie.showId,
                  singleEp.episodeId,
                  movie.title,
                  isCompleted
                )
              }
              className={`inline-flex items-center justify-center whitespace-nowrap rounded-lg backdrop-blur-md border transition hover:scale-105 focus:outline-none font-bold shadow-md cursor-pointer ${pillBtnClass} ${
                isCompleted
                  ? "bg-emerald-950/90 text-emerald-300 border-emerald-400/45"
                  : themeTokens.iconBtn
              }`}
              title="Toggle Watched Status"
            >
              {isCompleted ? "👁️ ✓" : "👁️ ?"}
            </button>
          </div>

          {/* Top-Right: Dislike & Remove Controls */}
          <div
            className="absolute top-2 right-2 flex items-center gap-1 z-10"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() =>
                dislikeTitle({
                  id: movie.showId,
                  title: movie.title,
                  mediaType: "movie",
                  posterPath: movie.posterPath,
                })
              }
              className={`flex items-center justify-center rounded-lg backdrop-blur-md border transition font-bold shadow-md cursor-pointer ${iconBtnClass} ${themeTokens.iconBtn}`}
              title="Dislike & Hide Globally"
            >
              👎
            </button>
            <button
              type="button"
              data-tour="history-delete"
              onClick={onRemove}
              className={`flex items-center justify-center rounded-lg bg-black/80 text-red-300 backdrop-blur-md border border-red-500/35 transition hover:bg-red-600 hover:text-white font-bold shadow-md cursor-pointer ${iconBtnClass}`}
              title="Remove from history"
            >
              ✕
            </button>
          </div>

          {/* Bottom Poster Gradient Overlay */}
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/85 to-transparent pt-10 pb-2.5 px-3 z-10">
            <h3
              className="text-xs sm:text-sm font-bold truncate text-white drop-shadow"
              title={movie.title}
            >
              {movie.title}
            </h3>
            <div className="flex items-center justify-between gap-1 mt-0.5 text-[10px]">
              <span
                className={`font-semibold truncate ${themeTokens.mutedText}`}
              >
                {formatWatchedAgo(movie.lastWatchedAt, clockFormat)}
              </span>
              <span
                className={`font-bold shrink-0 ${
                  isCompleted ? "text-emerald-400" : themeTokens.accentText
                }`}
              >
                {isCompleted ? "✓ Done" : "In Progress"}
              </span>
            </div>
          </div>
        </div>

        {/* Direct Resume Playback Action Bar */}
        <div className={`p-2 ${themeTokens.cardFooter}`}>
          <button
            type="button"
            onClick={() => {
              bgAudio.pause();
              navigate({
                to: "/player",
                search: {
                  id: movie.showId,
                  type: "movie",
                  season: 1,
                  episode: 1,
                },
              });
            }}
            className={`w-full rounded-xl border ${
              largeButtons ? "py-2.5 text-xs" : "py-1.5 text-[10px]"
            } font-extrabold uppercase tracking-wider transition cursor-pointer focus:outline-none focus:ring-2 ${
              themeTokens.btnSecondary
            } ${themeTokens.focusRing}`}
          >
            {isCompleted ? "↻ Watch Again" : "▶ Resume Movie"}
          </button>
        </div>

        {posterAppearance.showLaserBar && !glowOff && (
          <div
            className={`absolute inset-x-3 bottom-0 h-[2px] bg-gradient-to-r ${themeTokens.laser} opacity-90 pointer-events-none`}
          />
        )}
      </div>
    </div>
  );
});

export const TvShowCard = memo(function TvShowCard({
  show,
  newEpisodeAlert,
  themeTokens,
  posterAppearance,
  posterWidth,
  largeButtons,
  clockFormat,
  glowOff,
  onEyeballClick,
  onMarkAllDone,
  onRemove,
}: {
  show: ShowWatchHistory;
  newEpisodeAlert?: EpisodeRadarAlert | null;
  themeTokens: WatchHistoryThemeTokens;
  posterAppearance: PosterAppearanceClasses;
  posterWidth: "w342" | "w500";
  largeButtons: boolean;
  clockFormat: "12h" | "24h";
  glowOff: boolean;
  onEyeballClick: (
    showId: string,
    episodeId: string,
    episodeTitle: string,
    isCompleted: boolean
  ) => void;
  onMarkAllDone: () => void;
  onRemove: () => void;
}) {
  const navigate = useNavigate();
  const progress = calculateSeriesProgress(show);
  const nextEp = useMemo(() => getNextUnwatchedEpisode(show), [show]);
  const episodesList = useMemo(
    () =>
      Object.values(show.episodes).sort((a, b) =>
        a.seasonNumber !== b.seasonNumber
          ? a.seasonNumber - b.seasonNumber
          : a.episodeNumber - b.episodeNumber
      ),
    [show.episodes]
  );
  const posterUrl = resolvePosterSrc(show.posterPath, posterWidth);
  const iconBtnClass = largeButtons ? "h-8 w-8 text-xs" : "h-6 w-6 text-[10px]";

  return (
    <div data-tour="history-item" className="w-full">
      <div
        className={`group relative ${posterAppearance.radiusClass} ${posterAppearance.cardFrameClass} overflow-hidden shadow-xl flex flex-col justify-between transition-all duration-300 hover:-translate-y-1.5`}
      >
        <div
          onClick={() =>
            navigate({
              to: "/details",
              search: { id: show.showId, type: "tv" },
            })
          }
          className="relative aspect-[2/3] w-full overflow-hidden bg-black shrink-0 cursor-pointer"
        >
          {posterUrl ? (
            <img
              src={posterUrl}
              alt={show.title}
              loading="lazy"
              onError={(e) => {
                const fallback = resolveRemotePosterUrl(show.posterPath, posterWidth);
                if (fallback && e.currentTarget.src !== fallback) {
                  evictBrokenLocalArtwork(fallback);
                  e.currentTarget.src = fallback;
                }
              }}
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
            />
          ) : (
            <div
              className={`flex h-full w-full items-center justify-center p-2 text-center text-xs font-bold ${themeTokens.subMutedText}`}
            >
              {show.title}
            </div>
          )}

          <CoverArtStatusTint
            mediaKey={buildStreamStatusKey({ mediaKind: "tv", id: show.showId })}
            showPill={false}
          />
          <div className="absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/80 via-black/30 to-transparent pointer-events-none" />

          {/* Top-Left Series / New Episode Radar Badge */}
          <div className="absolute top-2 left-2 z-10 flex flex-col items-start gap-1 pointer-events-none max-w-[70%]">
            <span
              className={`rounded-lg backdrop-blur-md border px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider ${themeTokens.badgeBg}`}
            >
              Series
            </span>
            {newEpisodeAlert && (
              <span
                className={`rounded-lg px-2 py-0.5 text-[9px] font-black uppercase tracking-wider shadow-lg truncate max-w-full ${themeTokens.btnActive}`}
              >
                {newEpisodeAlert.badgeLabel}
              </span>
            )}
          </div>

          {/* Top-Right Dislike & Remove Controls */}
          <div
            className="absolute top-2 right-2 flex items-center gap-1 z-10"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() =>
                dislikeTitle({
                  id: show.showId,
                  title: show.title,
                  mediaType: "tv",
                  posterPath: show.posterPath,
                })
              }
              className={`flex items-center justify-center rounded-lg backdrop-blur-md border transition font-bold shadow-md cursor-pointer ${iconBtnClass} ${themeTokens.iconBtn}`}
              title="Dislike & Hide Globally"
            >
              👎
            </button>
            <button
              type="button"
              data-tour="history-delete"
              onClick={onRemove}
              className={`flex items-center justify-center rounded-lg bg-black/80 text-red-300 backdrop-blur-md border border-red-500/35 transition hover:bg-red-600 hover:text-white font-bold shadow-md cursor-pointer ${iconBtnClass}`}
              title="Remove from history"
            >
              ✕
            </button>
          </div>

          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/80 to-transparent pt-10 pb-2 px-3 z-10">
            <h3
              className="text-xs sm:text-sm font-bold truncate text-white drop-shadow"
              title={show.title}
            >
              {show.title}
            </h3>
            <span
              className={`block text-[9px] font-semibold mt-0.5 ${themeTokens.mutedText}`}
            >
              {formatWatchedAgo(show.lastWatchedAt, clockFormat)}
            </span>
          </div>
        </div>

        <div className={`p-2.5 sm:p-3 space-y-2.5 shrink-0 ${themeTokens.cardFooter}`}>
          {/* Smart Direct Resume / Next Episode (or Brand-New Episode) Launcher */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                bgAudio.pause();
                const targetSeason = newEpisodeAlert
                  ? newEpisodeAlert.seasonNumber
                  : nextEp.seasonNumber;
                const targetEpisode = newEpisodeAlert
                  ? newEpisodeAlert.episodeNumber
                  : nextEp.episodeNumber;
                navigate({
                  to: "/player",
                  search: {
                    id: show.showId,
                    type: "tv",
                    season: targetSeason,
                    episode: targetEpisode,
                  },
                });
              }}
              className={`flex-1 min-w-0 rounded-xl border ${
                largeButtons ? "py-2 text-xs" : "py-1.5 text-[10px]"
              } font-extrabold uppercase tracking-wider transition cursor-pointer truncate px-2 focus:outline-none focus:ring-2 ${
                newEpisodeAlert
                  ? `${themeTokens.btnActive} border-transparent`
                  : themeTokens.btnSecondary
              } ${themeTokens.focusRing}`}
            >
              {newEpisodeAlert
                ? `▶ New S${newEpisodeAlert.seasonNumber}E${newEpisodeAlert.episodeNumber}`
                : `▶ Play ${nextEp.label}`}
            </button>

            <button
              type="button"
              onClick={onMarkAllDone}
              className={`shrink-0 rounded-xl border px-2 ${
                largeButtons ? "py-2 text-xs" : "py-1.5 text-[10px]"
              } font-extrabold transition cursor-pointer ${
                progress >= 100
                  ? "bg-emerald-950/85 border-emerald-400/45 text-emerald-300"
                  : themeTokens.btnSecondary
              }`}
              title={
                progress >= 100
                  ? "Reset show progress"
                  : "Mark all tracked episodes completed"
              }
            >
              {progress >= 100 ? "↺" : "✓ All"}
            </button>
          </div>

          <div className="space-y-1">
            <div
              className={`flex items-center justify-between text-[10px] font-bold ${themeTokens.mutedText}`}
            >
              <span className="truncate">
                Progress ({episodesList.length} ep
                {episodesList.length === 1 ? "" : "s"})
              </span>
              <span
                className={
                  progress >= 100 ? "text-emerald-400" : themeTokens.accentText
                }
              >
                {progress}%
              </span>
            </div>
            <div
              className={`h-1.5 w-full rounded-full overflow-hidden border ${themeTokens.progressTrack}`}
            >
              <div
                className={`h-full transition-all duration-300 ${
                  progress >= 100
                    ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]"
                    : themeTokens.progressFill
                }`}
                style={{ width: `${Math.max(4, progress)}%` }}
              />
            </div>
          </div>

          <div className="space-y-1 max-h-28 overflow-y-auto scrollbar-none">
            {episodesList.map((ep) => (
              <EpisodeRow
                key={ep.episodeId}
                episode={ep}
                themeTokens={themeTokens}
                largeButtons={largeButtons}
                onPlayEpisode={() => {
                  bgAudio.pause();
                  navigate({
                    to: "/player",
                    search: {
                      id: show.showId,
                      type: "tv",
                      season: ep.seasonNumber,
                      episode: ep.episodeNumber,
                    },
                  });
                }}
                onEyeballClick={() =>
                  onEyeballClick(
                    show.showId,
                    ep.episodeId,
                    `${show.title} • S${ep.seasonNumber}E${ep.episodeNumber}`,
                    ep.confirmedCompleted
                  )
                }
              />
            ))}
          </div>
        </div>

        {posterAppearance.showLaserBar && !glowOff && (
          <div
            className={`absolute inset-x-3 bottom-0 h-[2px] bg-gradient-to-r ${themeTokens.laser} opacity-90 pointer-events-none`}
          />
        )}
      </div>
    </div>
  );
});

export const EpisodeRow = memo(function EpisodeRow({
  episode,
  themeTokens,
  largeButtons,
  onPlayEpisode,
  onEyeballClick,
}: {
  episode: {
    episodeId: string;
    seasonNumber: number;
    episodeNumber: number;
    title: string;
    confirmedCompleted: boolean;
  };
  themeTokens: WatchHistoryThemeTokens;
  largeButtons: boolean;
  onPlayEpisode: () => void;
  onEyeballClick: () => void;
}) {
  const rowBtnClass = largeButtons
    ? "h-6 px-2 text-[10px]"
    : "h-5 px-1.5 text-[9px]";

  return (
    <div
      className={`flex items-center justify-between gap-1.5 rounded-lg px-2 py-1 border text-[11px] transition ${themeTokens.episodeRow}`}
    >
      <button
        type="button"
        onClick={onPlayEpisode}
        className="font-bold text-white hover:opacity-80 whitespace-nowrap truncate text-left cursor-pointer"
        title={`Play S${episode.seasonNumber}E${episode.episodeNumber}`}
      >
        ▶ S{episode.seasonNumber}E{episode.episodeNumber}
      </button>

      <button
        type="button"
        onClick={onEyeballClick}
        className={`shrink-0 inline-flex items-center justify-center whitespace-nowrap rounded-md border transition hover:scale-105 focus:outline-none font-bold cursor-pointer ${rowBtnClass} ${
          episode.confirmedCompleted
            ? "bg-emerald-950/90 text-emerald-300 border-emerald-400/45"
            : themeTokens.iconBtn
        }`}
        title={
          episode.confirmedCompleted
            ? "Marked Completed (Click to unmark)"
            : "Mark Episode Completed"
        }
        aria-label="Toggle Episode Status"
      >
        {episode.confirmedCompleted ? "👁️ ✓" : "👁️ ?"}
      </button>
    </div>
  );
});
