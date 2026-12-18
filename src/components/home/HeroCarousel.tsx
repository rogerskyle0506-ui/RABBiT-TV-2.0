// src/components/home/HeroCarousel.tsx
import React, { useEffect, useState, memo } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import type { MediaItem } from "@/lib/tmdb-scraper";
import {
  recordSportWatch,
  recordSportsFromTitle,
  normalizeSportCategoryId,
  type SportsOnDemandItem,
} from "@/lib/sports-hub";
import {
  type NavTab,
  type MoodPresetId,
  type HeroCarouselSlide,
  type IndexThemeStyles,
  IMG_IDX_DETAILS_PANEL_BG,
  IMG_IDX_PLAY_BTN,
  IMG_IDX_BTN_IDLE,
  IMG_IDX_BTN_ACTIVE,
} from "./home-constants";
import { getDetailsSearch, getPlayerSearch, getHeroBackdropUrl } from "./MediaCard";
import { bgAudio } from "@/lib/background-audio";

interface HeroCarouselProps {
  carouselSlides: HeroCarouselSlide[];
  activeTab: NavTab;
  moodPreset: MoodPresetId;
  loading: boolean;
  error: string | null;
  isLowRam: boolean;
  reducedMotion: boolean;
  largeButtons: boolean;
  themeStyles: IndexThemeStyles;
  myListIdSet: Set<string>;
  directToPlayer?: boolean;
  onOpenQuickPreview: (item: MediaItem) => void;
  onQuickToggleList: (item: MediaItem) => void;
  onOpenSportReplay: (item: SportsOnDemandItem) => void;
}

export const HeroCarousel = memo(function HeroCarousel({
  carouselSlides,
  activeTab,
  moodPreset,
  loading,
  error,
  isLowRam,
  reducedMotion,
  largeButtons,
  themeStyles,
  myListIdSet,
  directToPlayer = false,
  onOpenQuickPreview,
  onQuickToggleList,
  onOpenSportReplay,
}: HeroCarouselProps) {
  const navigate = useNavigate();
  const [currentHeroIndex, setCurrentHeroIndex] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);

  useEffect(() => {
    setCurrentHeroIndex(0);
  }, [carouselSlides.length, activeTab, moodPreset]);

  useEffect(() => {
    if (carouselSlides.length <= 1 || heroPaused || reducedMotion) return;

    const interval = window.setInterval(() => {
      setCurrentHeroIndex((prevIndex) => (prevIndex + 1) % carouselSlides.length);
    }, 6000);

    return () => window.clearInterval(interval);
  }, [carouselSlides.length, heroPaused, reducedMotion]);

  const safeHeroIndex =
    carouselSlides.length > 0 ? currentHeroIndex % carouselSlides.length : 0;
  const activeSlide = carouselSlides.length > 0 ? carouselSlides[safeHeroIndex] : null;

  return (
    <>
    {activeSlide ? (
      <div className="rabtv-idx-hero-stack">
        {activeSlide.kind === "media" ? (
          <>
            {/* WRAPPER 1: STANDALONE FULL-SIZE PRISTINE HERO BANNER (ZERO OVERLAYS!) */}
            <section className="w-full" aria-label="Featured Cover Art">
              <Link
                to={directToPlayer ? "/player" : "/details"}
                search={
                  directToPlayer
                    ? (getPlayerSearch(activeSlide.item) as any)
                    : getDetailsSearch(activeSlide.item)
                }
                onClick={() => {
                  if (directToPlayer) bgAudio.pause();
                  recordSportsFromTitle(
                    `${activeSlide.item.title} ${activeSlide.item.genre || ""}`,
                    1.5
                  );
                }}
                className="rabtv-idx-hero-banner-wrap group focus:outline-none"
                aria-label={`Watch ${activeSlide.item.title}`}
              >
                <img
                  src={getHeroBackdropUrl(activeSlide.item)}
                  alt={activeSlide.item.title}
                  className="rabtv-idx-hero-banner-img"
                />
              </Link>
            </section>

            {/* WRAPPER 2: SEPARATE CUSTOM-ARMORED INFO & CONTROLS WRAPPER */}
            <section
              aria-label="Featured Title Details"
              className={`rabtv-idx-hero-info-wrap ${
                isLowRam ? "" : "rabtv-idx-hero-info-wrap--rich"
              }`}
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

              <div className="relative z-10 space-y-3 text-left">
                {/* Row 1: Metadata Badges Left + Carousel Controls Right */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span
                      className={`rounded-full border border-white/20 bg-black/80 px-3 py-1 text-[10px] font-black uppercase tracking-[0.14em] ${themeStyles.accentText}`}
                    >
                      ★{" "}
                      {activeSlide.item.matchReason ||
                        `Featured • ${activeSlide.item.genre ?? "Entertainment"}`}
                    </span>
                    <span className="rounded-full border border-white/15 bg-black/80 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-cyan-200">
                      {getDetailsSearch(activeSlide.item).type === "tv"
                        ? "📺 TV Series"
                        : "🎬 Movie"}
                    </span>
                    {activeSlide.item.rating && (
                      <span className="rounded-full border border-yellow-400/45 bg-black/80 px-2.5 py-1 text-[10.5px] font-black text-yellow-300">
                        ⭐ {activeSlide.item.rating}
                      </span>
                    )}
                    {activeSlide.item.year && (
                      <span className="rounded-full border border-white/15 bg-black/75 px-2.5 py-1 text-[10.5px] font-bold text-slate-200 tabular-nums">
                        {activeSlide.item.year}
                      </span>
                    )}
                  </div>

                  {carouselSlides.length > 1 && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-label={heroPaused ? "Resume hero slideshow" : "Pause hero slideshow"}
                        onClick={() => setHeroPaused((p) => !p)}
                        className="h-8 w-8 rounded-full bg-black/80 hover:bg-white/15 border border-white/25 text-xs font-black text-white cursor-pointer flex items-center justify-center"
                        title={heroPaused ? "Resume auto-cycle" : "Pause auto-cycle"}
                      >
                        {heroPaused ? "▶" : "❚❚"}
                      </button>
                      <button
                        type="button"
                        aria-label="Previous featured slide"
                        onClick={() =>
                          setCurrentHeroIndex(
                            (prev) => (prev - 1 + carouselSlides.length) % carouselSlides.length
                          )
                        }
                        className="h-8 w-8 rounded-full bg-black/80 hover:bg-white/15 border border-white/25 text-xs font-black text-white cursor-pointer flex items-center justify-center"
                      >
                        ◀
                      </button>
                      <span className="rounded-full bg-black/80 border border-white/20 px-2.5 py-1 text-[10.5px] font-extrabold text-zinc-200 tabular-nums">
                        {safeHeroIndex + 1} / {carouselSlides.length}
                      </span>
                      <button
                        type="button"
                        aria-label="Next featured slide"
                        onClick={() =>
                          setCurrentHeroIndex((prev) => (prev + 1) % carouselSlides.length)
                        }
                        className="h-8 w-8 rounded-full bg-black/80 hover:bg-white/15 border border-white/25 text-xs font-black text-white cursor-pointer flex items-center justify-center"
                      >
                        ▶
                      </button>
                    </div>
                  )}
                </div>

                {/* Row 2: Title & Description */}
                <div className="space-y-1">
                  <h2 className="text-xl sm:text-3xl lg:text-4xl font-black text-white leading-tight line-clamp-2 drop-shadow">
                    {activeSlide.item.title}
                  </h2>
                  {activeSlide.item.description && (
                    <p className="text-xs sm:text-sm leading-relaxed text-slate-200 line-clamp-3 max-w-4xl">
                      {activeSlide.item.description}
                    </p>
                  )}
                </div>

                {/* Row 3: Custom Armored Action Buttons + Slide Jump Dots */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={directToPlayer ? "/player" : "/details"}
                      search={
                        directToPlayer
                          ? (getPlayerSearch(activeSlide.item) as any)
                          : getDetailsSearch(activeSlide.item)
                      }
                      onClick={() => {
                        if (directToPlayer) bgAudio.pause();
                        recordSportsFromTitle(
                          `${activeSlide.item.title} ${activeSlide.item.genre || ""}`,
                          1.5
                        );
                      }}
                      className={`rabtv-idx-art-btn inline-flex items-center justify-center gap-2 rounded-2xl px-6 sm:px-7 ${
                        largeButtons ? "py-3 text-sm" : "py-2.5 text-xs sm:text-sm"
                      } font-black uppercase tracking-wider text-white`}
                    >
                      <span
                        className="rabtv-idx-art-btn-bg"
                        aria-hidden="true"
                        style={{ backgroundImage: `url(${IMG_IDX_PLAY_BTN})` }}
                      />
                      <span className="rabtv-idx-art-btn-scrim" aria-hidden="true" />
                      <span className="relative z-10 inline-flex items-center gap-1.5 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                        <span>▶</span>
                        <span>Watch Now</span>
                      </span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => onOpenQuickPreview(activeSlide.item)}
                      className={`rabtv-idx-art-btn inline-flex items-center justify-center gap-1.5 rounded-2xl px-5 ${
                        largeButtons ? "py-3 text-sm" : "py-2.5 text-xs sm:text-sm"
                      } font-extrabold text-white cursor-pointer`}
                    >
                      <span
                        className="rabtv-idx-art-btn-bg"
                        aria-hidden="true"
                        style={{ backgroundImage: `url(${IMG_IDX_BTN_IDLE})` }}
                      />
                      <span className="rabtv-idx-art-btn-scrim" aria-hidden="true" />
                      <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                        🎬 Trailer &amp; Info
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onQuickToggleList(activeSlide.item)}
                      className={`rabtv-idx-art-btn inline-flex items-center justify-center gap-1.5 rounded-2xl px-5 ${
                        largeButtons ? "py-3 text-sm" : "py-2.5 text-xs sm:text-sm"
                      } font-extrabold text-white cursor-pointer`}
                    >
                      <span
                        className="rabtv-idx-art-btn-bg"
                        aria-hidden="true"
                        style={{
                          backgroundImage: `url(${
                            myListIdSet.has(String(activeSlide.item.id).replace(/^(movie|tv)-/i, ""))
                              ? IMG_IDX_BTN_ACTIVE
                              : IMG_IDX_BTN_IDLE
                          })`,
                        }}
                      />
                      <span className="rabtv-idx-art-btn-scrim" aria-hidden="true" />
                      <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                        {myListIdSet.has(String(activeSlide.item.id).replace(/^(movie|tv)-/i, ""))
                          ? "✓ In My List"
                          : "+ My List"}
                      </span>
                    </button>
                  </div>

                  {carouselSlides.length > 1 && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {carouselSlides.slice(0, 12).map((sl, idx) => (
                        <button
                          key={sl.key}
                          type="button"
                          onClick={() => setCurrentHeroIndex(idx)}
                          aria-label={`Jump to featured slide ${idx + 1}`}
                          className={`h-2 rounded-full transition-all cursor-pointer ${
                            idx === safeHeroIndex
                              ? "w-6 bg-white shadow"
                              : "w-2 bg-white/30 hover:bg-white/60"
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>
          </>
        ) : activeSlide.kind === "live_sport" ? (
          <>
            {/* WRAPPER 1: STANDALONE FULL-SIZE LIVE SPORT VISUAL STAGE */}
            <section className="w-full" aria-label="Featured Live Game">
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
                className="rabtv-idx-hero-banner-wrap w-full cursor-pointer focus:outline-none flex items-center justify-center bg-gradient-to-br from-zinc-950 via-slate-950 to-black"
              >
                {activeSlide.match.posterUrl ? (
                  <img
                    src={activeSlide.match.posterUrl}
                    alt={activeSlide.match.title}
                    className="rabtv-idx-hero-banner-img"
                  />
                ) : activeSlide.match.homeTeam && activeSlide.match.awayTeam ? (
                  <div className="flex items-center justify-center gap-8 sm:gap-14 px-6">
                    <div className="flex flex-col items-center gap-2 max-w-[38%]">
                      {activeSlide.match.awayTeam.badgeUrl && (
                        <img
                          src={activeSlide.match.awayTeam.badgeUrl}
                          alt={activeSlide.match.awayTeam.name}
                          style={{ width: "88px", height: "88px", objectFit: "contain" }}
                        />
                      )}
                      <span className="text-base sm:text-xl font-black text-white text-center line-clamp-1">
                        {activeSlide.match.awayTeam.name}
                      </span>
                    </div>
                    <span className="text-2xl sm:text-4xl font-black text-amber-300">VS</span>
                    <div className="flex flex-col items-center gap-2 max-w-[38%]">
                      {activeSlide.match.homeTeam.badgeUrl && (
                        <img
                          src={activeSlide.match.homeTeam.badgeUrl}
                          alt={activeSlide.match.homeTeam.name}
                          style={{ width: "88px", height: "88px", objectFit: "contain" }}
                        />
                      )}
                      <span className="text-base sm:text-xl font-black text-white text-center line-clamp-1">
                        {activeSlide.match.homeTeam.name}
                      </span>
                    </div>
                  </div>
                ) : (
                  <span className="text-6xl">{activeSlide.match.sportIcon}</span>
                )}
              </button>
            </section>

            {/* WRAPPER 2: SEPARATE CUSTOM-ARMORED LIVE SPORT DETAILS WRAPPER */}
            <section
              aria-label="Featured Live Game Details"
              className={`rabtv-idx-hero-info-wrap ${
                isLowRam ? "" : "rabtv-idx-hero-info-wrap--rich"
              }`}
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

              <div className="relative z-10 space-y-3 text-left">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-widest ${
                        activeSlide.match.isLive
                          ? "bg-red-600 text-white animate-pulse"
                          : "bg-amber-500/25 border border-amber-400/60 text-amber-200"
                      }`}
                    >
                      {activeSlide.match.isLive ? "● LIVE GAME & STATS" : "⏰ TODAY'S GAME"}
                    </span>
                    <span className="rounded-full bg-black/80 border border-cyan-400/45 px-2.5 py-1 text-[10.5px] font-extrabold text-cyan-200">
                      {activeSlide.match.sportIcon} {activeSlide.match.sportLabel}
                    </span>
                  </div>

                  {carouselSlides.length > 1 && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setHeroPaused((p) => !p)}
                        className="h-8 w-8 rounded-full bg-black/80 border border-white/25 text-xs font-black text-white cursor-pointer flex items-center justify-center"
                      >
                        {heroPaused ? "▶" : "❚❚"}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setCurrentHeroIndex(
                            (prev) => (prev - 1 + carouselSlides.length) % carouselSlides.length
                          )
                        }
                        className="h-8 w-8 rounded-full bg-black/80 border border-white/25 text-xs font-black text-white cursor-pointer flex items-center justify-center"
                      >
                        ◀
                      </button>
                      <span className="rounded-full bg-black/80 border border-white/20 px-2.5 py-1 text-[10.5px] font-extrabold text-zinc-200 tabular-nums">
                        {safeHeroIndex + 1} / {carouselSlides.length}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCurrentHeroIndex((prev) => (prev + 1) % carouselSlides.length)
                        }
                        className="h-8 w-8 rounded-full bg-black/80 border border-white/25 text-xs font-black text-white cursor-pointer flex items-center justify-center"
                      >
                        ▶
                      </button>
                    </div>
                  )}
                </div>

                <h2 className="text-xl sm:text-3xl font-black text-white leading-tight">
                  {activeSlide.match.title}
                </h2>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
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
                    className="rabtv-idx-art-btn rounded-2xl px-6 py-2.5 text-xs sm:text-sm font-black uppercase text-white cursor-pointer"
                  >
                    <span
                      className="rabtv-idx-art-btn-bg"
                      aria-hidden="true"
                      style={{ backgroundImage: `url(${IMG_IDX_PLAY_BTN})` }}
                    />
                    <span className="rabtv-idx-art-btn-scrim" aria-hidden="true" />
                    <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                      ▶ Open Game Center &amp; Live Stats
                    </span>
                  </button>

                  {carouselSlides.length > 1 && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {carouselSlides.slice(0, 12).map((sl, idx) => (
                        <button
                          key={sl.key}
                          type="button"
                          onClick={() => setCurrentHeroIndex(idx)}
                          aria-label={`Jump to featured slide ${idx + 1}`}
                          className={`h-2 rounded-full transition-all cursor-pointer ${
                            idx === safeHeroIndex ? "w-6 bg-white shadow" : "w-2 bg-white/30"
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>
          </>
        ) : (
          <>
            {/* WRAPPER 1: STANDALONE FULL-SIZE SPORTS ON DEMAND BANNER (ZERO OVERLAYS!) */}
            <section className="w-full" aria-label="Featured Sports On Demand">
              <button
                type="button"
                onClick={() => {
                  recordSportWatch(activeSlide.item.sportId, 2, activeSlide.item.title);
                  onOpenSportReplay(activeSlide.item);
                }}
                className="rabtv-idx-hero-banner-wrap group focus:outline-none w-full cursor-pointer"
              >
                {activeSlide.item.posterUrl && (
                  <img
                    src={activeSlide.item.posterUrl}
                    alt={activeSlide.item.title}
                    className="!object-cover !object-center w-full h-full block"
                  />
                )}
              </button>
            </section>

            {/* WRAPPER 2: SEPARATE CUSTOM-ARMORED SPORTS ON DEMAND INFO WRAPPER */}
            <section
              aria-label="Featured Sports On Demand Details"
              className={`rabtv-idx-hero-info-wrap ${
                isLowRam ? "" : "rabtv-idx-hero-info-wrap--rich"
              }`}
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

              <div className="relative z-10 space-y-3 text-left">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full bg-black/80 border border-amber-400/60 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-amber-200">
                    {activeSlide.item.sportIcon} {activeSlide.item.sportLabel} On Demand • For You
                  </span>

                  {carouselSlides.length > 1 && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setHeroPaused((p) => !p)}
                        className="h-8 w-8 rounded-full bg-black/80 border border-white/25 text-xs font-black text-white cursor-pointer flex items-center justify-center"
                      >
                        {heroPaused ? "▶" : "❚❚"}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setCurrentHeroIndex(
                            (prev) => (prev - 1 + carouselSlides.length) % carouselSlides.length
                          )
                        }
                        className="h-8 w-8 rounded-full bg-black/80 border border-white/25 text-xs font-black text-white cursor-pointer flex items-center justify-center"
                      >
                        ◀
                      </button>
                      <span className="rounded-full bg-black/80 border border-white/20 px-2.5 py-1 text-[10.5px] font-extrabold text-zinc-200 tabular-nums">
                        {safeHeroIndex + 1} / {carouselSlides.length}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCurrentHeroIndex((prev) => (prev + 1) % carouselSlides.length)
                        }
                        className="h-8 w-8 rounded-full bg-black/80 border border-white/25 text-xs font-black text-white cursor-pointer flex items-center justify-center"
                      >
                        ▶
                      </button>
                    </div>
                  )}
                </div>

                <h2 className="text-xl sm:text-3xl font-black text-white leading-tight">
                  {activeSlide.item.title}
                </h2>
                <p className="text-xs sm:text-sm text-slate-200 line-clamp-2">
                  {activeSlide.item.overview || `Watch ${activeSlide.item.sportLabel} on demand`}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      recordSportWatch(activeSlide.item.sportId, 2, activeSlide.item.title);
                      onOpenSportReplay(activeSlide.item);
                    }}
                    className="rabtv-idx-art-btn inline-flex items-center gap-2 rounded-2xl px-6 py-2.5 text-xs sm:text-sm font-black uppercase text-white cursor-pointer"
                  >
                    <span
                      className="rabtv-idx-art-btn-bg"
                      aria-hidden="true"
                      style={{ backgroundImage: `url(${IMG_IDX_PLAY_BTN})` }}
                    />
                    <span className="rabtv-idx-art-btn-scrim" aria-hidden="true" />
                    <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                      ▶ Watch Game Replay
                    </span>
                  </button>

                  {carouselSlides.length > 1 && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {carouselSlides.slice(0, 12).map((sl, idx) => (
                        <button
                          key={sl.key}
                          type="button"
                          onClick={() => setCurrentHeroIndex(idx)}
                          aria-label={`Jump to featured slide ${idx + 1}`}
                          className={`h-2 rounded-full transition-all cursor-pointer ${
                            idx === safeHeroIndex ? "w-6 bg-white shadow" : "w-2 bg-white/30"
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>
          </>
        )}
      </div>
    ) : activeTab !== "Sports On Demand" ? (
      <section className="rabtv-idx-hero-banner-wrap flex items-center justify-center">
        <div className="text-slate-300 text-center px-4 text-sm font-bold">
          {loading ? `Loading ${activeTab}...` : error ?? "No media found in this section."}
        </div>
      </section>
    ) : null}
    </>
  );
});

HeroCarousel.displayName = "HeroCarousel";