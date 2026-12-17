// src/components/player/EpisodeControlDeck.tsx
// Memoized TV Season & Episode Control Deck with isolated dropdown & guide-drawer
// state so opening menus or browsing episodes NEVER re-renders PlayerPage or the
// active video <iframe>.

import React, { useState, useEffect, useRef } from "react";
import {
  type PlayerThemeTokens,
  RABBIT_TV_PLAYER_CONTROL_DECK_URL,
  RABBIT_TV_PILL_ACTIVE_URL,
  RABBIT_TV_PILL_INACTIVE_URL,
  RABBIT_TV_PLAYER_ACTION_IDLE_URL,
  RABBIT_TV_PLAYER_ACTION_ACTIVE_URL,
  RABBIT_TV_PLAY_PRIMARY_URL,
  themeStylesAutoplay,
} from "./player-theme";

export interface EpisodeControlDeckProps {
  mediaId: string;
  season: number;
  episode: number;
  validSeasons: any[];
  currentSeasonObj: any;
  currentEpisodeObj: any;
  seasonEpisodes: any[];
  completedEpisodesSet: Set<string>;
  canGoPrevEpisode: boolean;
  canGoNextEpisode: boolean;
  currentSeasonMaxEp: number;
  nextSeasonObj: any;
  autoPlayNext: boolean;
  largeButtons: boolean;
  themeTokens: PlayerThemeTokens;
  onSelectSeason: (seasonNumber: number) => void;
  onSelectEpisode: (episodeNumber: number) => void;
  onPrevEpisode: () => void;
  onNextEpisode: () => void;
  onToggleAutoPlay: (checked: boolean) => void;
}

export const EpisodeControlDeck = React.memo(function EpisodeControlDeck({
  mediaId,
  season,
  episode,
  validSeasons,
  currentSeasonObj,
  currentEpisodeObj,
  seasonEpisodes,
  completedEpisodesSet,
  canGoPrevEpisode,
  canGoNextEpisode,
  currentSeasonMaxEp,
  nextSeasonObj,
  autoPlayNext,
  largeButtons,
  themeTokens,
  onSelectSeason,
  onSelectEpisode,
  onPrevEpisode,
  onNextEpisode,
  onToggleAutoPlay,
}: EpisodeControlDeckProps) {
  const [isSeasonOpen, setIsSeasonOpen] = useState(false);
  const [isEpisodeOpen, setIsEpisodeOpen] = useState(false);
  const [showEpisodeDrawer, setShowEpisodeDrawer] = useState(false);

  const seasonRef = useRef<HTMLDivElement>(null);
  const episodeRef = useRef<HTMLDivElement>(null);

  // Close menus cleanly when switching titles
  useEffect(() => {
    setIsSeasonOpen(false);
    setIsEpisodeOpen(false);
    setShowEpisodeDrawer(false);
  }, [mediaId]);

  // Close dropdowns on outside click or Escape key (isolated here — zero parent re-renders)
  useEffect(() => {
    if (!isSeasonOpen && !isEpisodeOpen) return;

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

    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (e.key === "Escape") {
        setIsSeasonOpen(false);
        setIsEpisodeOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isSeasonOpen, isEpisodeOpen]);

  return (
    <div
      data-tour="player-controls"
      className={`rabtv-plr-deck w-full flex flex-col gap-3 rounded-3xl border p-3.5 sm:p-5 relative z-20 ${themeTokens.surfacePanel}`}
    >
      <div
        className="rabtv-plr-deck-bg"
        aria-hidden="true"
        style={{ backgroundImage: `url(${RABBIT_TV_PLAYER_CONTROL_DECK_URL})` }}
      />
      <div className="rabtv-plr-deck-scrim" aria-hidden="true" />
      <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm font-semibold relative flex-1 min-w-0">
          {/* Season Selector */}
          <div
            className="relative min-w-0"
            ref={seasonRef}
            data-tour="season-selector"
          >
            <span
              className={`block text-[10px] font-bold uppercase tracking-wider mb-1 pl-1 ${themeTokens.subMutedText}`}
            >
              Season
            </span>
            <button
              type="button"
              onClick={() => {
                setIsSeasonOpen((prev) => !prev);
                setIsEpisodeOpen(false);
              }}
              className={`rabtv-plr-btn flex items-center justify-between w-full gap-3 rounded-xl px-3.5 text-white ${
                largeButtons ? "py-3 text-sm" : "py-2.5 text-xs sm:text-sm"
              } font-bold shadow-lg focus:outline-none focus:ring-4 ${
                themeTokens.ring
              } transition cursor-pointer`}
            >
              <span
                className={`rabtv-plr-btn-art ${
                  isSeasonOpen
                    ? "rabtv-plr-btn-art--primary"
                    : "rabtv-plr-btn-art--idle"
                }`}
                aria-hidden="true"
                style={{
                  backgroundImage: `url(${
                    isSeasonOpen
                      ? RABBIT_TV_PILL_ACTIVE_URL
                      : RABBIT_TV_PILL_INACTIVE_URL
                  })`,
                }}
              />
              <span className="rabtv-plr-btn-scrim" aria-hidden="true" />
              <span className="relative z-10 truncate drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                {currentSeasonObj
                  ? currentSeasonObj.name
                  : `Season ${season}`}
              </span>
              <span className="relative z-10 shrink-0">▾</span>
            </button>
            {isSeasonOpen && (
              <div
                className={`rabtv-vidsrc-protected absolute left-0 right-0 mt-2 z-[999] max-h-60 overflow-y-auto rounded-2xl border backdrop-blur-xl p-1 ${themeTokens.dropdownMenu}`}
              >
                {validSeasons.map((s: any) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      onSelectSeason(s.season_number);
                      setIsSeasonOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 text-xs font-semibold rounded-xl transition cursor-pointer ${
                      season === s.season_number
                        ? `${themeTokens.bg} text-white font-black`
                        : `${themeTokens.mutedText} hover:bg-white/10 hover:text-white`
                    }`}
                  >
                    {s.name} ({s.episode_count} Eps)
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Episode Selector */}
          <div className="relative min-w-0" ref={episodeRef}>
            <span
              className={`block text-[10px] font-bold uppercase tracking-wider mb-1 pl-1 ${themeTokens.subMutedText}`}
            >
              Episode
            </span>
            <button
              type="button"
              onClick={() => {
                setIsEpisodeOpen((prev) => !prev);
                setIsSeasonOpen(false);
              }}
              className={`rabtv-plr-btn flex items-center justify-between w-full gap-3 rounded-xl px-3.5 text-white ${
                largeButtons ? "py-3 text-sm" : "py-2.5 text-xs sm:text-sm"
              } font-bold shadow-lg focus:outline-none focus:ring-4 ${
                themeTokens.ring
              } transition cursor-pointer`}
            >
              <span
                className={`rabtv-plr-btn-art ${
                  isEpisodeOpen
                    ? "rabtv-plr-btn-art--primary"
                    : "rabtv-plr-btn-art--idle"
                }`}
                aria-hidden="true"
                style={{
                  backgroundImage: `url(${
                    isEpisodeOpen
                      ? RABBIT_TV_PILL_ACTIVE_URL
                      : RABBIT_TV_PILL_INACTIVE_URL
                  })`,
                }}
              />
              <span className="rabtv-plr-btn-scrim" aria-hidden="true" />
              <span className="relative z-10 truncate drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                {currentEpisodeObj
                  ? `Ep ${currentEpisodeObj.episode_number}: ${currentEpisodeObj.name}`
                  : `Episode ${episode}`}
              </span>
              <span className="relative z-10 shrink-0">▾</span>
            </button>
            {isEpisodeOpen && (
              <div
                className={`rabtv-vidsrc-protected absolute left-0 right-0 mt-2 z-[999] max-h-60 overflow-y-auto rounded-2xl border backdrop-blur-xl p-1 ${themeTokens.dropdownMenu}`}
              >
                {seasonEpisodes.length > 0 ? (
                  seasonEpisodes.map((ep: any) => {
                    const epWatched = completedEpisodesSet.has(
                      `s${season}-e${ep.episode_number}`
                    );
                    return (
                      <button
                        key={ep.id}
                        type="button"
                        onClick={() => {
                          onSelectEpisode(ep.episode_number);
                          setIsEpisodeOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-2 text-left px-3 py-2 text-xs font-semibold rounded-xl transition cursor-pointer ${
                          episode === ep.episode_number
                            ? `${themeTokens.bg} text-white font-black`
                            : `${themeTokens.mutedText} hover:bg-white/10 hover:text-white`
                        }`}
                      >
                        <span className="truncate">
                          Ep {ep.episode_number}: {ep.name}
                        </span>
                        {epWatched && (
                          <span className="text-[10px] text-emerald-300 font-black shrink-0">
                            ✓
                          </span>
                        )}
                      </button>
                    );
                  })
                ) : (
                  <div
                    className={`px-3 py-2 text-xs font-bold ${themeTokens.subMutedText}`}
                  >
                    Loading episodes...
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Smart Cross-Season Prev / Next Episode & Synced Autoplay Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onPrevEpisode}
            disabled={!canGoPrevEpisode}
            className={`rabtv-plr-btn rounded-xl text-white ${
              largeButtons ? "px-4 py-3 text-sm" : "px-3.5 py-2.5 text-xs"
            } font-bold transition hover:scale-[1.03] active:scale-95 disabled:opacity-40 disabled:pointer-events-none cursor-pointer focus:outline-none focus:ring-2 ${
              themeTokens.ring
            }`}
          >
            <span
              className="rabtv-plr-btn-art rabtv-plr-btn-art--idle"
              aria-hidden="true"
              style={{
                backgroundImage: `url(${RABBIT_TV_PLAYER_ACTION_IDLE_URL})`,
              }}
            />
            <span className="rabtv-plr-btn-scrim" aria-hidden="true" />
            <span className="rabtv-plr-btn-label">◀ Prev</span>
          </button>
          <button
            type="button"
            data-tour="player-next-episode"
            onClick={onNextEpisode}
            disabled={!canGoNextEpisode}
            className={`rabtv-plr-btn rounded-xl text-white ${
              largeButtons ? "px-5 py-3 text-sm" : "px-4 py-2.5 text-xs"
            } font-extrabold tracking-wide transition transform hover:-translate-y-0.5 active:scale-95 disabled:opacity-40 disabled:pointer-events-none cursor-pointer focus:outline-none focus:ring-2 ${
              themeTokens.ring
            }`}
          >
            <span
              className="rabtv-plr-btn-art rabtv-plr-btn-art--primary"
              aria-hidden="true"
              style={{
                backgroundImage: `url(${RABBIT_TV_PLAY_PRIMARY_URL})`,
              }}
            />
            <span className="rabtv-plr-btn-scrim" aria-hidden="true" />
            <span className="rabtv-plr-btn-label">
              {episode >= currentSeasonMaxEp && nextSeasonObj
                ? `Season ${nextSeasonObj.season_number} Ep 1 ▶`
                : canGoNextEpisode
                  ? "Next Episode ▶"
                  : "Season Finale"}
            </span>
          </button>

          {seasonEpisodes.length > 0 && (
            <button
              type="button"
              onClick={() => setShowEpisodeDrawer((v) => !v)}
              className={`rabtv-plr-btn rounded-xl text-white ${
                largeButtons ? "px-4 py-3 text-sm" : "px-3 py-2.5 text-xs"
              } font-bold transition hover:scale-[1.03] active:scale-95 cursor-pointer focus:outline-none focus:ring-2 ${
                themeTokens.ring
              }`}
            >
              <span
                className={`rabtv-plr-btn-art ${
                  showEpisodeDrawer
                    ? "rabtv-plr-btn-art--active"
                    : "rabtv-plr-btn-art--idle"
                }`}
                aria-hidden="true"
                style={{
                  backgroundImage: `url(${
                    showEpisodeDrawer
                      ? RABBIT_TV_PLAYER_ACTION_ACTIVE_URL
                      : RABBIT_TV_PLAYER_ACTION_IDLE_URL
                  })`,
                }}
              />
              <span className="rabtv-plr-btn-scrim" aria-hidden="true" />
              <span className="rabtv-plr-btn-label">
                📺 {showEpisodeDrawer ? "Hide Guide" : "Episodes"}
              </span>
            </button>
          )}

          <label
            data-tour="player-autoplay"
            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer select-none ${themeStylesAutoplay(
              themeTokens
            )}`}
          >
            <input
              type="checkbox"
              checked={autoPlayNext}
              onChange={(e) => onToggleAutoPlay(e.target.checked)}
              className="h-4 w-4 rounded focus:outline-none"
            />
            <span>Autoplay</span>
          </label>
        </div>
      </div>

      {/* Expandable Visual Episode Guide Strip */}
      {showEpisodeDrawer && seasonEpisodes.length > 0 && (
        <div
          className={`relative z-10 pt-3 border-t grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto pr-1 scrollbar-none ${themeTokens.dividerBorder}`}
        >
          {seasonEpisodes.map((ep: any) => {
            const isActive = ep.episode_number === episode;
            const isDone = completedEpisodesSet.has(
              `s${season}-e${ep.episode_number}`
            );
            return (
              <button
                key={ep.id}
                type="button"
                onClick={() => {
                  onSelectEpisode(ep.episode_number);
                  setShowEpisodeDrawer(false);
                }}
                className={`flex items-center gap-2.5 rounded-2xl border p-2 text-left transition cursor-pointer ${
                  isActive
                    ? themeTokens.episodeActive
                    : themeTokens.episodeIdle
                }`}
              >
                <div
                  className={`relative h-14 w-24 shrink-0 rounded-xl overflow-hidden border ${themeTokens.episodeThumb}`}
                >
                  {ep.still_path ? (
                    <img
                      src={`https://image.tmdb.org/t/p/w300${ep.still_path}`}
                      alt={ep.name}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div
                      className={`flex h-full w-full items-center justify-center text-[10px] font-black ${themeTokens.subMutedText}`}
                    >
                      EP {ep.episode_number}
                    </div>
                  )}
                  {isDone && (
                    <span className="absolute top-1 right-1 rounded-md bg-emerald-600/95 px-1.5 py-0.5 text-[9px] font-black text-white">
                      ✓
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-extrabold text-white truncate">
                    {ep.episode_number}. {ep.name || `Episode ${ep.episode_number}`}
                  </p>
                  <p
                    className={`text-[10px] mt-0.5 ${themeTokens.subMutedText}`}
                  >
                    {ep.runtime ? `${ep.runtime}m` : ""}
                    {ep.runtime && ep.air_date ? " • " : ""}
                    {ep.air_date || ""}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
});
