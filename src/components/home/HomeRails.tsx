// src/components/home/HomeRails.tsx
import React, { memo } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import type { MediaItem } from "@/lib/tmdb-scraper";
import type { PersonalizedSportAlert } from "@/lib/sports-hub";
import { triggerOpenUserChat } from "@/lib/user-chat-service";
import type { LiveChannel } from "@/lib/live-feed-service";
import { getChannelNowNext, formatEndsAtLabel } from "@/lib/live-epg-service";
import {
  type NavTab,
  type IndexThemeStyles,
  IMG_IDX_TOP_TRAY,
  IMG_IDX_PILL_ACTIVE,
  IMG_IDX_PILL_INACTIVE,
  IMG_IDX_SECTION_BANNER,
} from "./home-constants";
import { getDetailsSearch } from "./MediaCard";

export const SportAlertBanner = memo(function SportAlertBanner({
  activeTab,
  activeAlert,
  sportAlerts,
  activeAlertIndex,
  themeStyles,
  onNextAlert,
  onDismissAlert,
}: {
  activeTab: NavTab;
  activeAlert: PersonalizedSportAlert | null;
  sportAlerts: PersonalizedSportAlert[];
  activeAlertIndex: number;
  themeStyles: IndexThemeStyles;
  onNextAlert: () => void;
  onDismissAlert: (matchId: string) => void;
}) {
  const navigate = useNavigate();
  return (
    <>
  {activeAlert && (activeTab === "Home" || activeTab === "Sports On Demand") && (
    <div
      className={`w-full rounded-2xl border px-3.5 sm:px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-xl ${
        activeAlert.isLiveNow
          ? "bg-gradient-to-r from-red-950/92 via-zinc-950/92 to-amber-950/85 border-red-400/70"
          : "bg-gradient-to-r from-zinc-950/92 via-slate-950/90 to-cyan-950/85 border-amber-400/55"
      }`}
    >
      <div className="min-w-0 w-full sm:flex-1 space-y-1 text-left">
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className={`whitespace-nowrap shrink-0 rounded-full px-2.5 py-0.5 text-[9.5px] font-black uppercase tracking-wider ${
              activeAlert.isLiveNow
                ? "bg-red-600 text-white animate-pulse"
                : "bg-amber-500/25 border border-amber-400/60 text-amber-200"
            }`}
          >
            {activeAlert.isLiveNow ? "● LIVE NOW" : `⏰ ${activeAlert.timeLabel}`}
          </span>
          <span className="whitespace-nowrap text-[10px] font-extrabold uppercase tracking-wider text-cyan-300">
            For {activeAlert.sportLabel} Fans
          </span>
        </div>
        <p className="text-xs sm:text-sm font-black text-white line-clamp-2 sm:truncate">
          {activeAlert.headline}
        </p>
        <p className="text-[11px] text-zinc-300 line-clamp-2 sm:line-clamp-1">
          {activeAlert.subtext}
        </p>
      </div>

      <div className="flex items-center gap-1.5 shrink-0 self-start sm:self-center">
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
          {activeAlert.isLiveNow ? "▶ Watch Live" : "📡 View Game"}
        </button>
        {sportAlerts.length > 1 && (
          <button
            type="button"
            onClick={() =>
              onNextAlert()
            }
            title="Next game alert"
            className="rounded-xl bg-white/10 hover:bg-white/20 px-2.5 py-2 text-[11px] font-extrabold text-white cursor-pointer"
          >
            Next ({(activeAlertIndex % sportAlerts.length) + 1}/{sportAlerts.length})
          </button>
        )}
        <button
          type="button"
          onClick={() => onDismissAlert(activeAlert.match.id)}
          aria-label="Dismiss sport alert"
          className="rounded-xl bg-white/10 hover:bg-white/20 px-2.5 py-2 text-[11px] font-bold text-zinc-300 hover:text-white cursor-pointer"
        >
          ✕
        </button>
      </div>
    </div>
  )}
    </>
  );
});

export const HomeActionDeck = memo(function HomeActionDeck({
  activeTab,
  isLowRam,
  movieClubEnabled,
  chatVisible,
  onOpenMovieNight,
  onOpenSurpriseMe,
}: {
  activeTab: NavTab;
  isLowRam: boolean;
  movieClubEnabled: boolean;
  chatVisible: boolean;
  onOpenMovieNight: () => void;
  onOpenSurpriseMe: () => void;
}) {
  const navigate = useNavigate();
  return (
    <>
  {activeTab !== "Sports On Demand" && (
    <section
      className={`rabtv-idx-tray ${
        isLowRam ? "" : "rabtv-idx-tray--rich"
      } w-full`}
    >
      {!isLowRam && (
        <>
          <div
            className="rabtv-idx-plate-art"
            aria-hidden="true"
            style={{ backgroundImage: `url(${IMG_IDX_TOP_TRAY})` }}
          />
          <div className="rabtv-idx-plate-scrim" aria-hidden="true" />
        </>
      )}

      <div
        className={`relative z-10 w-full grid gap-2.5 sm:gap-4 ${
          movieClubEnabled && chatVisible
            ? "grid-cols-2 md:grid-cols-4"
            : movieClubEnabled || chatVisible
              ? "grid-cols-1 sm:grid-cols-3"
              : "grid-cols-2"
        }`}
      >
        <button
          type="button"
          onClick={onOpenMovieNight}
          title="Build a curated 3-movie lineup by mood, era & runtime"
          className="rabtv-idx-pill-btn w-full h-12 sm:h-14 rounded-2xl px-4 text-xs sm:text-sm font-black text-white cursor-pointer flex items-center justify-center"
        >
          <span
            className="rabtv-idx-pill-btn-bg"
            aria-hidden="true"
            style={{ backgroundImage: `url(${IMG_IDX_PILL_ACTIVE})` }}
          />
          <span className="rabtv-idx-pill-btn-scrim" aria-hidden="true" />
          <span className="relative z-10 inline-flex items-center gap-2 whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
            <span>🍿</span>
            <span>Movie Night</span>
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenSurpriseMe}
          title="Spin the Surprise Me Roulette for a random unwatched pick"
          className="rabtv-idx-pill-btn w-full h-12 sm:h-14 rounded-2xl px-4 text-xs sm:text-sm font-black text-white cursor-pointer flex items-center justify-center"
        >
          <span
            className="rabtv-idx-pill-btn-bg"
            aria-hidden="true"
            style={{ backgroundImage: `url(${IMG_IDX_PILL_INACTIVE})` }}
          />
          <span className="rabtv-idx-pill-btn-scrim" aria-hidden="true" />
          <span className="relative z-10 inline-flex items-center gap-2 whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
            <span>🎲</span>
            <span>Surprise Me</span>
          </span>
        </button>

        {movieClubEnabled && (
          <button
            type="button"
            onClick={() => navigate({ to: "/community" as any })}
            title="Open RABBiT TV Movie Club community"
            className="rabtv-idx-pill-btn w-full h-12 sm:h-14 rounded-2xl px-4 text-xs sm:text-sm font-black text-white cursor-pointer flex items-center justify-center"
          >
            <span
              className="rabtv-idx-pill-btn-bg"
              aria-hidden="true"
              style={{ backgroundImage: `url(${IMG_IDX_PILL_INACTIVE})` }}
            />
            <span className="rabtv-idx-pill-btn-scrim" aria-hidden="true" />
            <span className="relative z-10 inline-flex items-center gap-2 whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
              <span>🎬</span>
              <span>Movie Club</span>
            </span>
          </button>
        )}

        {chatVisible && (
          <button
            type="button"
            onClick={() => triggerOpenUserChat({ initialTab: "chats" })}
            title="Open Watch Buddy Messenger"
            className="rabtv-idx-pill-btn w-full h-12 sm:h-14 rounded-2xl px-4 text-xs sm:text-sm font-black text-white cursor-pointer flex items-center justify-center"
          >
            <span
              className="rabtv-idx-pill-btn-bg"
              aria-hidden="true"
              style={{ backgroundImage: `url(${IMG_IDX_PILL_INACTIVE})` }}
            />
            <span className="rabtv-idx-pill-btn-scrim" aria-hidden="true" />
            <span className="relative z-10 inline-flex items-center gap-2 whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
              <span>💬</span>
              <span>Messenger</span>
            </span>
          </button>
        )}
      </div>
    </section>
  )}
    </>
  );
});

export const ContinueWatchingRail = memo(function ContinueWatchingRail({
  activeTab,
  inProgressHistory,
  themeStyles,
  onViewAllInProgress,
}: {
  activeTab: NavTab;
  inProgressHistory: MediaItem[];
  themeStyles: IndexThemeStyles;
  onViewAllInProgress: () => void;
}) {
  return (
    <>
  {activeTab === "Home" && inProgressHistory.length > 0 && (
    <section className="w-full space-y-2.5">
      <div className="rabtv-idx-section-hdr shadow-lg">
        <div
          className="rabtv-idx-section-hdr-bg"
          aria-hidden="true"
          style={{ backgroundImage: `url(${IMG_IDX_SECTION_BANNER})` }}
        />
        <div className="rabtv-idx-section-hdr-scrim" aria-hidden="true" />
        <h3 className="relative z-10 text-sm sm:text-lg font-black text-white truncate">
          ⏳ Continue Watching ({inProgressHistory.length})
        </h3>
        <button
          type="button"
          onClick={() => {
            onViewAllInProgress();
          }}
          className="relative z-10 rounded-full bg-black/75 border border-white/20 px-3 py-1 text-[11px] font-extrabold text-white hover:bg-white/15 cursor-pointer shrink-0"
        >
          View All →
        </button>
      </div>

      <div className="w-full overflow-x-auto scrollbar-none pb-1.5">
        <div className="w-max min-w-full flex items-stretch justify-center gap-3 px-1">
        {inProgressHistory.slice(0, 12).map((h: any) => {
          const pct = Math.max(4, Math.min(99, Number(h.progressPercent) || 12));
          return (
            <Link
              key={`cw-${h.id}`}
              to="/details"
              search={getDetailsSearch(h)}
              className={`group shrink-0 w-44 sm:w-52 rounded-2xl border ${themeStyles.borderGlow} bg-black/85 overflow-hidden shadow-xl transition hover:-translate-y-0.5 flex flex-col`}
            >
              <div className="relative h-28 sm:h-32 w-full bg-black overflow-hidden">
                <img
                  src={h.image}
                  alt={h.title}
                  loading="lazy"
                  className="h-full w-full object-fill object-center group-hover:scale-[1.03] transition duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-transparent" />
                <span className="absolute top-2 right-2 rounded-full bg-black/80 border border-white/20 px-2 py-0.5 text-[9.5px] font-black text-white tabular-nums">
                  {pct}%
                </span>
                <span className="absolute bottom-2 right-2 h-8 w-8 rounded-full bg-white/95 text-black text-xs font-black flex items-center justify-center shadow-lg">
                  ▶
                </span>
              </div>
              <div className="p-2.5 space-y-1.5 text-left">
                <p className="text-xs font-black text-white truncate">{h.title}</p>
                <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${pct}%`,
                      background: "var(--idx-accent-grad)",
                    }}
                  />
                </div>
              </div>
            </Link>
          );
        })}
        </div>
      </div>
    </section>
  )}
    </>
  );
});

export const LiveTvQuickStrip = memo(function LiveTvQuickStrip({
  activeTab,
  liveTvEnabled,
  livePreviewChannels,
  epgTick,
  clockFormat,
  themeStyles,
}: {
  activeTab: NavTab;
  liveTvEnabled: boolean;
  livePreviewChannels: LiveChannel[];
  epgTick: number;
  clockFormat: "12h" | "24h";
  themeStyles: IndexThemeStyles;
}) {
  const navigate = useNavigate();
  return (
    <>
  {activeTab === "Home" &&
    liveTvEnabled &&
    livePreviewChannels.length > 0 && (
      <section className="w-full space-y-2.5">
        <div className="rabtv-idx-section-hdr shadow-lg">
          <div
            className="rabtv-idx-section-hdr-bg"
            aria-hidden="true"
            style={{ backgroundImage: `url(${IMG_IDX_SECTION_BANNER})` }}
          />
          <div className="rabtv-idx-section-hdr-scrim" aria-hidden="true" />
          <h3 className="relative z-10 text-sm sm:text-lg font-black text-white truncate">
            📡 On Air Now — Quick Live TV
          </h3>
          <button
            type="button"
            onClick={() => navigate({ to: "/live-tv" })}
            className="relative z-10 rounded-full bg-black/75 border border-white/20 px-3 py-1 text-[11px] font-extrabold text-white hover:bg-white/15 cursor-pointer shrink-0"
          >
            Full Guide →
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {livePreviewChannels.map((ch) => {
            const guide = getChannelNowNext(ch, epgTick);
            const endsStr = formatEndsAtLabel(guide.now, clockFormat);
            return (
              <Link
                key={`idx-ltv-${ch.channelId}`}
                to="/live-player"
                search={{
                  url: ch.streamUrl || ch.url,
                  title: ch.displayTitle || ch.title,
                  logo: ch.logo || "",
                  channelId: ch.channelId,
                }}
                className={`rounded-2xl border ${themeStyles.borderGlow} bg-black/80 hover:bg-black/95 p-2.5 text-left transition hover:-translate-y-0.5 flex flex-col justify-between gap-2`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div className="h-9 w-11 shrink-0 rounded-lg bg-black border border-white/15 p-1 flex items-center justify-center overflow-hidden">
                    {ch.logo ? (
                      <img
                        src={ch.logo}
                        alt={ch.displayTitle || ch.title}
                        loading="lazy"
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-[9px] font-black text-emerald-300">LIVE</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-black text-white truncate">
                      {ch.displayTitle || ch.title}
                    </p>
                    <span className="inline-flex items-center gap-1 text-[9px] font-extrabold text-emerald-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      LIVE
                    </span>
                  </div>
                </div>

                {guide.now?.title ? (
                  <div className="space-y-0.5">
                    <p className="text-[10px] font-bold text-zinc-100 truncate">
                      {guide.now.title}
                    </p>
                    {endsStr && (
                      <p className="text-[9px] text-zinc-400 truncate tabular-nums">
                        {endsStr}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-[9.5px] text-zinc-400 truncate">
                    {ch.region?.marketLabel || ch.category || "Live Broadcast"}
                  </p>
                )}
              </Link>
            );
          })}
        </div>
      </section>
    )}
    </>
  );
});
