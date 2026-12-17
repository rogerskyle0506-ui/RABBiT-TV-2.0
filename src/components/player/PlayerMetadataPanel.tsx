// src/components/player/PlayerMetadataPanel.tsx
// Memoized Cinema Metadata Panel, Starring Cast strip, and Similar Recommended
// Titles grid. Completely isolated from video telemetry ticks & stream tuning
// so playback progress updates never re-diff the poster grid or cast row.

import React from "react";
import type {
  AppTheme,
  CardSize,
  PosterAppearanceClasses,
} from "@/lib/settings";
import { MediaCard } from "@/routes/index";
import type { MediaItem } from "@/lib/tmdb-scraper";
import {
  type PlayerThemeTokens,
  RABBIT_TV_BUTTON_WRAPPER_URL,
  RABBIT_TV_PLAYER_METADATA_PANEL_URL,
  RABBIT_TV_PLAYER_ACTION_ACTIVE_URL,
  RABBIT_TV_PLAYER_ACTION_IDLE_URL,
  RABBIT_TV_PLAYER_ACTION_DANGER_URL,
} from "./player-theme";

export interface CastMemberSummary {
  id: number | string;
  name: string;
  character: string;
  profilePath: string | null;
}

export interface PlayerMetadataPanelProps {
  inferredMediaType: "movie" | "tv";
  title: string;
  overview: string;
  episodeName?: string;
  episodeOverview?: string;
  season: number;
  episode: number;
  genres: string;
  rating: string;
  releaseYear: string;
  runtimeMinutes: number | null;
  estimatedCompletion: string;
  imdbLink: string;
  inMyList: boolean;
  isCurrentItemWatched: boolean;
  largeButtons: boolean;
  topCast: CastMemberSummary[];
  mappedRecommendations: MediaItem[];
  gridColsClass: string;
  cardSize: CardSize;
  appTheme: AppTheme;
  posterAppearance: PosterAppearanceClasses;
  posterWidth: "w342" | "w500";
  themeTokens: PlayerThemeTokens;
  onToggleMyList: () => void;
  onToggleWatched: () => void;
  onReportBrokenStream: () => void;
  onDislikeTitle: () => void;
  onSelectActor: (actorName: string) => void;
}

export const PlayerMetadataPanel = React.memo(function PlayerMetadataPanel({
  inferredMediaType,
  title,
  overview,
  episodeName,
  episodeOverview,
  season,
  episode,
  genres,
  rating,
  releaseYear,
  runtimeMinutes,
  estimatedCompletion,
  imdbLink,
  inMyList,
  isCurrentItemWatched,
  largeButtons,
  topCast,
  mappedRecommendations,
  gridColsClass,
  cardSize,
  appTheme,
  posterAppearance,
  posterWidth,
  themeTokens,
  onToggleMyList,
  onToggleWatched,
  onReportBrokenStream,
  onDislikeTitle,
  onSelectActor,
}: PlayerMetadataPanelProps) {
  return (
    <>
      {/* Unified High-End Cinema Metadata, Quick Actions & Overview Panel (rabbit-tv-player-metadata-panel-background.jpg) */}
      <div
        data-tour="details-metadata"
        className={`rabtv-plr-meta-panel w-full rounded-3xl border p-4 sm:p-7 ${themeTokens.surfacePanel}`}
      >
        <div
          className="rabtv-plr-meta-panel-bg"
          aria-hidden="true"
          style={{
            backgroundImage: `url(${RABBIT_TV_PLAYER_METADATA_PANEL_URL})`,
          }}
        />
        <div className="rabtv-plr-meta-panel-scrim" aria-hidden="true" />
        <div className="relative z-10 flex flex-col gap-4">
          {/* Compact Organized Title & Metadata Header */}
          <div
            className={`space-y-2.5 text-left border-b pb-4 ${themeTokens.dividerBorder}`}
          >
            <div className="flex items-center flex-wrap gap-1.5">
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[9.5px] sm:text-[10px] font-bold uppercase tracking-wider ${themeTokens.badge}`}
              >
                {genres}
              </span>
              {inferredMediaType === "tv" && (
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[9.5px] sm:text-[10px] font-extrabold uppercase tracking-wider ${themeTokens.badge}`}
                >
                  S{season} • E{episode}
                </span>
              )}
            </div>

            <h1 className="text-xl sm:text-3xl md:text-4xl font-black text-white tracking-tight leading-tight">
              {title}
              {inferredMediaType === "tv" && episodeName
                ? ` — ${episodeName}`
                : ""}
            </h1>

            {/* Unified Compact Metadata Row (Clean & Scannable on Narrow Screens) */}
            <div className="flex items-center flex-wrap gap-x-2 gap-y-1.5 text-[11px] sm:text-xs font-bold">
              {rating !== "N/A" && (
                <span className={`font-extrabold ${themeTokens.text}`}>
                  ★ {rating}
                </span>
              )}
              {releaseYear && (
                <span className={themeTokens.mutedText}>• {releaseYear}</span>
              )}
              {runtimeMinutes && (
                <span className={themeTokens.mutedText}>
                  • {runtimeMinutes}m
                </span>
              )}
              <span
                data-tour="finish-time"
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] sm:text-[11px] font-bold ${themeTokens.badge}`}
              >
                <span>Ends</span>
                <strong className="text-white">{estimatedCompletion}</strong>
              </span>
              <a
                href={imdbLink}
                target="_blank"
                rel="noopener noreferrer"
                data-tour="imdb-link"
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] sm:text-[11px] font-extrabold transition hover:brightness-110 focus:outline-none focus:ring-2 ${themeTokens.subtleBadge} ${themeTokens.ring}`}
                title="View Official IMDb Listing"
              >
                IMDb ↗
              </a>
            </div>
          </div>

          {/* Symmetrical 2x2 Mobile / 4-Column Desktop Quick Actions Grid (Clean Labels, Zero Clutter) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5 w-full">
            <button
              type="button"
              onClick={onToggleMyList}
              className={`rabtv-plr-btn w-full flex items-center justify-center rounded-xl ${
                largeButtons ? "py-3 text-xs" : "py-2.5 text-[11px] sm:text-xs"
              } font-extrabold text-white whitespace-nowrap transition hover:scale-[1.02] active:scale-95 cursor-pointer focus:outline-none focus:ring-2 ${themeTokens.ring}`}
            >
              <span
                className={`rabtv-plr-btn-art ${
                  inMyList
                    ? "rabtv-plr-btn-art--active"
                    : "rabtv-plr-btn-art--idle"
                }`}
                aria-hidden="true"
                style={{
                  backgroundImage: `url(${
                    inMyList
                      ? RABBIT_TV_PLAYER_ACTION_ACTIVE_URL
                      : RABBIT_TV_PLAYER_ACTION_IDLE_URL
                  })`,
                }}
              />
              <span className="rabtv-plr-btn-scrim" aria-hidden="true" />
              <span className="rabtv-plr-btn-label">
                {inMyList ? "In My List" : "Add to My List"}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleWatched}
              className={`rabtv-plr-btn w-full flex items-center justify-center rounded-xl ${
                largeButtons ? "py-3 text-xs" : "py-2.5 text-[11px] sm:text-xs"
              } font-extrabold text-white whitespace-nowrap transition hover:scale-[1.02] active:scale-95 cursor-pointer focus:outline-none focus:ring-2 ${themeTokens.ring}`}
            >
              <span
                className={`rabtv-plr-btn-art ${
                  isCurrentItemWatched
                    ? "rabtv-plr-btn-art--active"
                    : "rabtv-plr-btn-art--idle"
                }`}
                aria-hidden="true"
                style={{
                  backgroundImage: `url(${
                    isCurrentItemWatched
                      ? RABBIT_TV_PLAYER_ACTION_ACTIVE_URL
                      : RABBIT_TV_PLAYER_ACTION_IDLE_URL
                  })`,
                }}
              />
              <span className="rabtv-plr-btn-scrim" aria-hidden="true" />
              <span className="rabtv-plr-btn-label">
                {isCurrentItemWatched ? "✓ Watched" : "Mark Watched"}
              </span>
            </button>

            <button
              type="button"
              data-tour="report-broken"
              onClick={onReportBrokenStream}
              className={`rabtv-plr-btn w-full flex items-center justify-center rounded-xl ${
                largeButtons ? "py-3 text-xs" : "py-2.5 text-[11px] sm:text-xs"
              } font-extrabold text-white whitespace-nowrap transition hover:scale-[1.02] active:scale-95 cursor-pointer focus:outline-none focus:ring-2 ${themeTokens.ring}`}
              title="Report if this stream fails to load"
            >
              <span
                className="rabtv-plr-btn-art rabtv-plr-btn-art--danger"
                aria-hidden="true"
                style={{
                  backgroundImage: `url(${RABBIT_TV_PLAYER_ACTION_DANGER_URL})`,
                }}
              />
              <span className="rabtv-plr-btn-scrim" aria-hidden="true" />
              <span className="rabtv-plr-btn-label">Report Broken</span>
            </button>

            <button
              type="button"
              onClick={onDislikeTitle}
              className={`rabtv-plr-btn w-full flex items-center justify-center rounded-xl ${
                largeButtons ? "py-3 text-xs" : "py-2.5 text-[11px] sm:text-xs"
              } font-bold text-white whitespace-nowrap transition hover:scale-[1.02] active:scale-95 cursor-pointer focus:outline-none focus:ring-2 ${themeTokens.ring}`}
              title="Hide this title from catalogs"
            >
              <span
                className="rabtv-plr-btn-art rabtv-plr-btn-art--danger"
                aria-hidden="true"
                style={{
                  backgroundImage: `url(${RABBIT_TV_PLAYER_ACTION_DANGER_URL})`,
                }}
              />
              <span className="rabtv-plr-btn-scrim" aria-hidden="true" />
              <span className="rabtv-plr-btn-label">Dislike</span>
            </button>
          </div>

          {/* Overview Paragraph */}
          <div className="space-y-1.5 text-left">
            <h3
              className={`text-[10px] uppercase tracking-widest font-extrabold ${themeTokens.subMutedText}`}
            >
              Synopsis & Overview
            </h3>
            <p
              className={`text-xs sm:text-sm md:text-base leading-relaxed max-w-4xl ${themeTokens.mutedText}`}
            >
              {inferredMediaType === "tv" && episodeOverview
                ? episodeOverview
                : overview}
            </p>
          </div>
        </div>
      </div>

      {/* Top Cast Strip (Zero Extra API Calls — Tap Any Actor for Filmography!) */}
      {topCast.length > 0 && (
        <section className="w-full space-y-3 pt-1">
          <div className="flex items-center gap-2.5 px-1">
            <span
              className={`w-1.5 h-6 rounded-full shrink-0 ${themeTokens.accentBar}`}
            />
            <h2 className="text-base sm:text-lg font-black tracking-tight text-white">
              🎭 Starring Cast
            </h2>
          </div>

          <div className="flex gap-4 overflow-x-auto pb-2 px-1 scrollbar-none">
            {topCast.map((actor) => (
              <button
                key={actor.id}
                type="button"
                onClick={() => onSelectActor(actor.name)}
                className="group flex flex-col items-center text-center shrink-0 w-20 sm:w-24 cursor-pointer focus:outline-none"
                title={`Search titles starring ${actor.name}`}
              >
                <div
                  className={`p-[2px] rounded-full bg-gradient-to-tr ${themeTokens.avatarRing} shadow-lg group-hover:scale-105 transition-transform mb-1.5`}
                >
                  <div
                    className={`w-14 h-14 sm:w-16 sm:h-16 rounded-full overflow-hidden border-2 flex items-center justify-center ${themeTokens.avatarFrame}`}
                  >
                    {actor.profilePath ? (
                      <img
                        src={`https://image.tmdb.org/t/p/w185${actor.profilePath}`}
                        alt={actor.name}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-xl">🎭</span>
                    )}
                  </div>
                </div>
                <span className="text-[11px] font-bold text-white truncate w-full">
                  {actor.name}
                </span>
                {actor.character && (
                  <span
                    className={`text-[9px] truncate w-full ${themeTokens.subMutedText}`}
                  >
                    {actor.character}
                  </span>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Similar Recommended Titles */}
      {mappedRecommendations.length > 0 && (
        <div
          className={`rabtv-vidsrc-protected w-full mt-2 pt-6 border-t space-y-4 ${themeTokens.dividerBorder}`}
        >
          <div className="rabtv-vidsrc-protected rabtv-plr-heading-ribbon mb-3">
            <div
              className="rabtv-vidsrc-protected rabtv-plr-heading-bg"
              aria-hidden="true"
              style={{
                backgroundImage: `url(${RABBIT_TV_BUTTON_WRAPPER_URL})`,
              }}
            />
            <h2 className="rabtv-vidsrc-protected rabtv-plr-heading-title font-black tracking-tight text-white truncate drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
              ✨ Similar Recommended Titles
            </h2>
          </div>

          <div className={gridColsClass}>
            {mappedRecommendations.map((item) => (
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
    </>
  );
});
