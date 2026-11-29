// src/components/LiveSportsArena.tsx
/**
 * ============================================================================
 * LIVE SPORTS ARENA & MULTI-SERVER EMBED PLAYER (LiveSportsArena.tsx)
 * ============================================================================
 * - Live Basketball, Hockey, Football (NFL/CFB), Soccer, UFC/Boxing, Baseball,
 *   Motorsport, Rugby & Tennis games with automatic 5–30+ mirror server fan-out.
 * - Also includes a 24/7 Free Public Sports M3U8 Channels drawer tab.
 * - GPU-safe full-bleed quad frames (ZERO border-image Skia clipping on TVs/projectors).
 */

import React, { useEffect, useState, useMemo, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import {
  type AppTheme,
  getSavedTheme,
  getHardwareLimits,
  getClockFormat,
  formatAppTime,
} from "@/lib/settings";
import {
  LIVE_SPORT_CATEGORIES,
  fetchLiveSportsMatches,
  fetchStreamsForMatch,
  fetchPublicSportsChannels,
  recordSportWatch,
  recordSportsFromTitle,
  normalizeSportCategoryId,
  type LiveSportCategoryId,
  type LiveSportMatch,
  type ResolvedSportStream,
  type PublicSportsM3uChannel,
} from "@/lib/sports-hub";
import {
  buildStreamStatusKey,
  fetchStreamStatusMap,
  getCachedStreamStatus,
  STREAM_STATUS_UPDATED_EVENT,
  type StreamStatusMap,
} from "@/lib/stream-status";
import { usePlaybackKeepAlive } from "@/lib/playback-keepalive";
import {
  StreamStatusOverlay,
  StreamStatusActionBar,
  StreamStatusPill,
} from "@/components/StreamStatusOverlay";

const IMG_ARENA_FRAME =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-modal-frame.jpg";
const IMG_ARENA_CARD =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-section-card.jpg";
const IMG_ARENA_TAB_ACTIVE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-tab-active.jpg";
const IMG_ARENA_TAB_IDLE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-tab-idle.jpg";
const IMG_ARENA_BTN_PRIMARY =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-btn-primary.jpg";
const IMG_ARENA_BTN_EMERALD =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-btn-emerald.jpg";

const ARENA_STYLES = `
  :root, html[data-theme="violet"] { --rabtv-lsa-filter: hue-rotate(-78deg) saturate(1.12) brightness(1.02); }
  html[data-theme="red"] { --rabtv-lsa-filter: hue-rotate(0deg) saturate(1.08) brightness(1.0); }
  html[data-theme="midnight"] { --rabtv-lsa-filter: hue-rotate(-132deg) saturate(1.14) brightness(1.04); }
  html[data-theme="emerald"] { --rabtv-lsa-filter: hue-rotate(154deg) saturate(1.10) brightness(1.02); }
  html[data-theme="amber"] { --rabtv-lsa-filter: hue-rotate(28deg) saturate(1.14) brightness(1.04); }
  html[data-theme="cyan"] { --rabtv-lsa-filter: hue-rotate(-154deg) saturate(1.12) brightness(1.04); }

  .rabtv-lsa-card {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    padding: 14px 16px;
    background-color: #0c0a09;
    transition: transform 150ms ease, filter 150ms ease;
  }
  .rabtv-lsa-card:hover { transform: translateY(-2px); filter: brightness(1.06); }
  .rabtv-lsa-card-bg {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-image: url("${IMG_ARENA_CARD}");
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    filter: var(--rabtv-lsa-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-lsa-modal-shell {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    padding: clamp(16px, 3.8%, 26px) clamp(16px, 4.5%, 30px) !important;
    background-color: #0c0a09;
  }
  .rabtv-lsa-modal-bg {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-image: url("${IMG_ARENA_FRAME}");
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    filter: var(--rabtv-lsa-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-lsa-btn {
    position: relative;
    overflow: hidden;
    background-color: #0c0a09;
    border: 0 !important;
    clip-path: polygon(8px 0%, calc(100% - 8px) 0%, 100% 8px, 100% calc(100% - 8px), calc(100% - 8px) 100%, 8px 100%, 0% calc(100% - 8px), 0% 8px);
    transition: transform 130ms ease, filter 130ms ease;
  }
  .rabtv-lsa-btn:hover:not(:disabled) { transform: scale(1.02); filter: brightness(1.1); }
  .rabtv-lsa-btn:active:not(:disabled) { transform: scale(0.97); }
  .rabtv-lsa-btn-art {
    position: absolute;
    inset: -2px;
    background-size: 100% 100%;
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-lsa-btn-scrim {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 78% 72% at 50% 50%, rgba(12,10,9,0.34) 0%, rgba(12,10,9,0.14) 100%);
    pointer-events: none;
    z-index: 1;
  }
  .rabtv-lsa-btn-label {
    position: relative;
    z-index: 2;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    text-shadow: 0 1px 4px rgba(12,10,9,0.96);
  }
`;

export interface LiveSportsArenaProps {
  appTheme?: AppTheme;
  initialSport?: LiveSportCategoryId;
  /** Optional match ID passed from Homepage Carousel / Live Sport Alert to auto-open the multi-server player */
  autoOpenMatchId?: string;
  /** Optional handler to play a 24/7 public M3U8 sports channel inside RABBiT TV's native live-player */
  onPlayM3u8Channel?: (channel: PublicSportsM3uChannel) => void;
}

function formatKickoff(dateMs: number, clockFmt: "12h" | "24h"): string {
  if (!dateMs) return "Today";
  const now = Date.now();
  const diffMin = Math.round((dateMs - now) / 60000);
  if (diffMin <= 0 && diffMin > -225) return "LIVE NOW";
  if (diffMin > 0 && diffMin < 60) return `Starts in ${diffMin}m`;
  return formatAppTime(dateMs, clockFmt);
}

export function LiveSportsArena({
  appTheme: propTheme,
  initialSport = "all",
  autoOpenMatchId,
  onPlayM3u8Channel,
}: LiveSportsArenaProps) {
  const [appTheme, setAppTheme] = useState<AppTheme>(() => propTheme || getSavedTheme());
  const [clockFormat, setClockFormat] = useState(() => getClockFormat());
  const [isLowRam, setIsLowRam] = useState(() => getHardwareLimits().effectiveMode === "low");

  const [mode, setMode] = useState<"games" | "channels">("games");
  const [sport, setSport] = useState<LiveSportCategoryId>(initialSport);
  const [liveOnly, setLiveOnly] = useState<boolean>(false);
  const [search, setSearch] = useState<string>("");

  const [matches, setMatches] = useState<LiveSportMatch[]>([]);
  const [loadingMatches, setLoadingMatches] = useState<boolean>(true);
  const [publicChannels, setPublicChannels] = useState<PublicSportsM3uChannel[]>([]);
  const [loadingChannels, setLoadingChannels] = useState<boolean>(false);

  // Active Game Multi-Server Embed Player Modal State
  const [activeMatch, setActiveMatch] = useState<LiveSportMatch | null>(null);
  const [streams, setStreams] = useState<ResolvedSportStream[]>([]);
  const [loadingStreams, setLoadingStreams] = useState<boolean>(false);
  const [selectedStreamIdx, setSelectedStreamIdx] = useState<number>(0);
  const [iframeReloadKey, setIframeReloadKey] = useState<number>(0);
  const [statusMap, setStatusMap] = useState<StreamStatusMap>({});
  const playerFrameWrapRef = useRef<HTMLDivElement>(null);
  const sportsIframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const syncTheme = () => {
      setAppTheme(propTheme || getSavedTheme());
      setClockFormat(getClockFormat());
      setIsLowRam(getHardwareLimits().effectiveMode === "low");
    };
    syncTheme();
    window.addEventListener("rabtv_settings_updated", syncTheme);
    void fetchStreamStatusMap(false).then((m) => setStatusMap({ ...m }));
    const onStatus = () => void fetchStreamStatusMap(false).then((m) => setStatusMap({ ...m }));
    window.addEventListener(STREAM_STATUS_UPDATED_EVENT, onStatus);
    return () => {
      window.removeEventListener("rabtv_settings_updated", syncTheme);
      window.removeEventListener(STREAM_STATUS_UPDATED_EVENT, onStatus);
    };
  }, [propTheme]);

  const loadMatches = useCallback(
    async (force = false) => {
      setLoadingMatches(true);
      try {
        const list = await fetchLiveSportsMatches(sport, {
          force,
          liveOnly,
        });
        setMatches(list);
      } finally {
        setLoadingMatches(false);
      }
    },
    [sport, liveOnly]
  );

  useEffect(() => {
    if (mode !== "games") return;
    void loadMatches(false);
  }, [mode, loadMatches]);

  const loadPublicChannels = useCallback(async (force = false) => {
    setLoadingChannels(true);
    try {
      const list = await fetchPublicSportsChannels(force);
      setPublicChannels(list);
    } finally {
      setLoadingChannels(false);
    }
  }, []);

  useEffect(() => {
    if (mode === "channels" && publicChannels.length === 0) {
      void loadPublicChannels(false);
    }
  }, [mode, publicChannels.length, loadPublicChannels]);

  const autoOpenedIdRef = useRef<string>("");

  useEffect(() => {
    if (initialSport) {
      setSport(initialSport);
    }
  }, [initialSport]);

  const handleOpenMatch = useCallback(async (match: LiveSportMatch) => {
    const detectedSport = normalizeSportCategoryId(match.category);
    if (detectedSport !== "all") {
      recordSportWatch(detectedSport, 3, match.title);
    } else {
      recordSportsFromTitle(match.title, 3);
    }
    setActiveMatch(match);
    setStreams([]);
    setSelectedStreamIdx(0);
    setIframeReloadKey((k) => k + 1);
    setLoadingStreams(true);
    try {
      const resolved = await fetchStreamsForMatch(match, { force: false });
      setStreams(resolved);
    } finally {
      setLoadingStreams(false);
    }
  }, []);

  // Auto-open a specific live game when deep-linked from Homepage Alert or Hero Carousel
  useEffect(() => {
    if (!autoOpenMatchId || autoOpenedIdRef.current === autoOpenMatchId) return;
    if (matches.length === 0) return;
    const found = matches.find((m) => m.id === autoOpenMatchId);
    if (found) {
      autoOpenedIdRef.current = autoOpenMatchId;
      void handleOpenMatch(found);
    }
  }, [autoOpenMatchId, matches, handleOpenMatch]);

  useEffect(() => {
    if (!activeMatch) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActiveMatch(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeMatch]);

  const filteredMatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return matches.filter((m) => {
      if (liveOnly && !m.isLive) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        (m.homeTeam?.name || "").toLowerCase().includes(q) ||
        (m.awayTeam?.name || "").toLowerCase().includes(q)
      );
    });
  }, [matches, liveOnly, search]);

  const filteredPublicChannels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return publicChannels.filter((ch) => {
      if (sport !== "all" && ch.sportTag !== sport && ch.sportTag !== "all") {
        return false;
      }
      if (!q) return true;
      return (
        ch.name.toLowerCase().includes(q) ||
        ch.group.toLowerCase().includes(q)
      );
    });
  }, [publicChannels, sport, search]);

  const activeStream = streams[selectedStreamIdx] || null;

  // Keep screensaver suppressed while a live sports stream iframe is open (fullscreen or not)
  usePlaybackKeepAlive({
    active: Boolean(activeMatch && activeStream && !loadingStreams),
    source: "sports-iframe",
    iframeRef: sportsIframeRef,
  });
  const liveCount = useMemo(
    () => matches.filter((m) => m.isLive).length,
    [matches]
  );

  const handleFullscreen = () => {
    const el = playerFrameWrapRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen();
      } else if (el.requestFullscreen) {
        void el.requestFullscreen();
      } else if ((el as any).webkitRequestFullscreen) {
        (el as any).webkitRequestFullscreen();
      }
    } catch {
      // ignore
    }
  };

  return (
    <section
      data-theme={appTheme}
      className="w-full space-y-3.5 text-white"
      aria-label="Live Sports Arena"
    >
      <style>{ARENA_STYLES}</style>

      {/* Top Mode & Refresh Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/12 bg-black/70 p-2.5">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setMode("games")}
            className="rabtv-lsa-btn px-3.5 py-2 text-xs font-black text-white cursor-pointer"
          >
            <span
              className="rabtv-lsa-btn-art"
              style={{
                backgroundImage: `url(${
                  mode === "games" ? IMG_ARENA_TAB_ACTIVE : IMG_ARENA_TAB_IDLE
                })`,
                filter: "var(--rabtv-lsa-filter)",
              }}
            />
            <span className="rabtv-lsa-btn-scrim" />
            <span className="rabtv-lsa-btn-label">
              🔴 Live Games ({liveCount} Live)
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMode("channels")}
            className="rabtv-lsa-btn px-3.5 py-2 text-xs font-black text-white cursor-pointer"
          >
            <span
              className="rabtv-lsa-btn-art"
              style={{
                backgroundImage: `url(${
                  mode === "channels" ? IMG_ARENA_TAB_ACTIVE : IMG_ARENA_TAB_IDLE
                })`,
                filter: "var(--rabtv-lsa-filter)",
              }}
            />
            <span className="rabtv-lsa-btn-scrim" />
            <span className="rabtv-lsa-btn-label">
              📡 24/7 Sports Channels ({publicChannels.length || "M3U8"})
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {mode === "games" && (
            <button
              type="button"
              onClick={() => setLiveOnly((v) => !v)}
              className={`rounded-xl border px-3 py-1.5 text-[11px] font-extrabold cursor-pointer transition ${
                liveOnly
                  ? "bg-red-600/35 border-red-400 text-red-100"
                  : "bg-black/75 border-white/15 text-zinc-300 hover:bg-white/10"
              }`}
            >
              {liveOnly ? "🔴 Showing Live Only" : "📅 Live + Today"}
            </button>
          )}
          <button
            type="button"
            disabled={loadingMatches || loadingChannels}
            onClick={() =>
              mode === "games"
                ? void loadMatches(true)
                : void loadPublicChannels(true)
            }
            className="rabtv-lsa-btn px-3 py-1.5 text-[11px] font-extrabold text-white disabled:opacity-45 cursor-pointer"
          >
            <span
              className="rabtv-lsa-btn-art"
              style={{
                backgroundImage: `url(${IMG_ARENA_TAB_IDLE})`,
                filter: "var(--rabtv-lsa-filter)",
              }}
            />
            <span className="rabtv-lsa-btn-scrim" />
            <span className="rabtv-lsa-btn-label">
              {loadingMatches || loadingChannels ? "Syncing..." : "↻ Refresh"}
            </span>
          </button>
        </div>
      </div>

      {/* Sport Category Pills (Basketball, Hockey, Football, etc.) */}
      <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-1">
        {LIVE_SPORT_CATEGORIES.map((cat) => {
          const active = sport === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSport(cat.id)}
              className="rabtv-lsa-btn shrink-0 px-3.5 py-2 text-xs font-extrabold text-white cursor-pointer"
            >
              <span
                className="rabtv-lsa-btn-art"
                style={{
                  backgroundImage: `url(${
                    active ? IMG_ARENA_TAB_ACTIVE : IMG_ARENA_TAB_IDLE
                  })`,
                  filter: "var(--rabtv-lsa-filter)",
                }}
              />
              <span className="rabtv-lsa-btn-scrim" />
              <span className="rabtv-lsa-btn-label whitespace-nowrap">
                <span>{cat.icon}</span>
                <span>{cat.shortLabel}</span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Search Bar */}
      <div className="flex items-center gap-2">
        <input
          type="text"
          dir="ltr"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={
            mode === "games"
              ? "Filter teams, leagues (Leafs, Lakers, Chiefs, NHL, NBA, NFL)..."
              : "Filter 24/7 sports channels..."
          }
          className="w-full rounded-2xl border border-white/15 bg-black/75 px-3.5 py-2 text-xs font-bold text-white placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-amber-400"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch("")}
            className="rounded-xl bg-white/10 hover:bg-white/20 px-3 py-2 text-xs font-bold text-white cursor-pointer shrink-0"
          >
            ✕
          </button>
        )}
      </div>

      {/* MODE A: LIVE & TODAY'S MULTI-MIRROR GAMES */}
      {mode === "games" ? (
        loadingMatches ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-36 rounded-2xl border border-white/10 bg-zinc-900/75 animate-pulse"
              />
            ))}
          </div>
        ) : filteredMatches.length === 0 ? (
          <div className="rounded-2xl border border-white/12 bg-black/70 p-8 text-center space-y-2">
            <p className="text-2xl">🏟️</p>
            <p className="text-sm font-black text-white">
              No games scheduled in this filter right now.
            </p>
            <p className="text-xs text-zinc-400">
              Try switching to &ldquo;All Live&rdquo;, toggling off Live Only, or checking the 24/7 Sports Channels tab.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredMatches.map((m) => {
              const catMeta = LIVE_SPORT_CATEGORIES.find(
                (c) => c.apiSlug === m.category || c.id === m.category
              );
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => void handleOpenMatch(m)}
                  className="rabtv-lsa-card rounded-2xl text-left w-full cursor-pointer focus:outline-none focus:ring-2 focus:ring-amber-400"
                >
                  <div className="rabtv-lsa-card-bg" aria-hidden="true" />
                  <div className="relative z-10 flex flex-col justify-between gap-2.5 h-full">
                    {/* Top badges */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="rounded-full bg-black/75 border border-white/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-zinc-200 truncate">
                          {catMeta?.icon || "🏆"} {catMeta?.shortLabel || m.category}
                        </span>
                        <StreamStatusPill
                          record={
                            statusMap[buildStreamStatusKey({ mediaKind: "sport", id: m.id })] ||
                            getCachedStreamStatus(buildStreamStatusKey({ mediaKind: "sport", id: m.id }))
                          }
                        />
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase border ${
                          m.isLive
                            ? "bg-red-600/90 border-red-300/70 text-white animate-pulse"
                            : "bg-black/75 border-amber-400/45 text-amber-200"
                        }`}
                      >
                        {m.isLive ? "● LIVE" : formatKickoff(m.dateMs, clockFormat)}
                      </span>
                    </div>

                    {/* Teams / Title */}
                    <div className="space-y-1.5">
                      {m.homeTeam && m.awayTeam ? (
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            {m.homeTeam.badgeUrl && (
                              <img
                                src={m.homeTeam.badgeUrl}
                                alt=""
                                loading="lazy"
                                className="h-6 w-6 object-contain shrink-0"
                              />
                            )}
                            <span className="text-xs font-black text-white truncate">
                              {m.homeTeam.name}
                            </span>
                          </div>
                          <span className="text-[10px] font-black text-amber-300 shrink-0">
                            VS
                          </span>
                          <div className="flex items-center justify-end gap-1.5 min-w-0 flex-1">
                            <span className="text-xs font-black text-white truncate text-right">
                              {m.awayTeam.name}
                            </span>
                            {m.awayTeam.badgeUrl && (
                              <img
                                src={m.awayTeam.badgeUrl}
                                alt=""
                                loading="lazy"
                                className="h-6 w-6 object-contain shrink-0"
                              />
                            )}
                          </div>
                        </div>
                      ) : (
                        <h3 className="text-sm font-black text-white leading-snug line-clamp-2">
                          {m.title}
                        </h3>
                      )}
                    </div>

                    {/* Footer Mirror Count & Play CTA */}
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10 text-[10.5px]">
                      <span className="font-bold text-cyan-300">
                        📡 {m.sources.length} Source Hub{m.sources.length === 1 ? "" : "s"}
                      </span>
                      <span className="font-black text-emerald-300">
                        ▶ Watch Multi-Server →
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )
      ) : /* MODE B: 24/7 PUBLIC M3U8 SPORTS CHANNELS */ loadingChannels ? (
        <div className="rounded-2xl border border-white/12 bg-black/70 p-8 text-center text-xs font-bold text-zinc-300">
          Loading free 24/7 public sports HLS channels...
        </div>
      ) : filteredPublicChannels.length === 0 ? (
        <div className="rounded-2xl border border-white/12 bg-black/70 p-8 text-center text-xs text-zinc-400">
          No 24/7 sports channels match that filter right now.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {filteredPublicChannels.map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => {
                if (ch.sportTag !== "all") {
                  recordSportWatch(ch.sportTag, 2, ch.name);
                } else {
                  recordSportsFromTitle(ch.name, 2);
                }
                if (onPlayM3u8Channel) {
                  onPlayM3u8Channel(ch);
                } else {
                  window.open(ch.url, "_blank", "noopener,noreferrer");
                }
              }}
              className="rabtv-lsa-card rounded-2xl text-left w-full cursor-pointer flex items-center gap-3"
            >
              <div className="rabtv-lsa-card-bg" aria-hidden="true" />
              <div className="relative z-10 flex items-center gap-3 w-full min-w-0">
                <div className="h-10 w-10 rounded-xl bg-black/80 border border-white/15 flex items-center justify-center shrink-0 overflow-hidden">
                  {ch.logo ? (
                    <img
                      src={ch.logo}
                      alt=""
                      loading="lazy"
                      className="h-8 w-8 object-contain"
                    />
                  ) : (
                    <span className="text-lg">📡</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-black text-white truncate">
                    {ch.name}
                  </p>
                  <p className="text-[10px] font-bold text-emerald-300 truncate">
                    ● 24/7 Direct HLS • {ch.group}
                  </p>
                </div>
                <span className="text-xs font-black text-amber-300 shrink-0">
                  ▶
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* MULTI-SERVER LIVE SPORTS PLAYER MODAL */}
      {activeMatch &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            data-theme={appTheme}
            style={{ zIndex: 2147483645 }}
            className={`rabtv-vidsrc-protected fixed inset-0 flex items-center justify-center bg-black/90 p-2 sm:p-4 ${
              isLowRam ? "" : "backdrop-blur-xl"
            } overflow-hidden`}
            role="dialog"
            aria-modal="true"
            aria-label={activeMatch.title}
          >
            <style>{ARENA_STYLES}</style>
            <div
              className="fixed inset-0"
              onClick={() => setActiveMatch(null)}
              aria-hidden="true"
            />

            <div className="rabtv-lsa-modal-shell relative z-10 w-full max-w-5xl rounded-[26px] text-white max-h-[95dvh] flex flex-col shadow-2xl">
              <div className="rabtv-lsa-modal-bg" aria-hidden="true" />

              <div className="relative z-10 flex flex-col flex-1 min-h-0 gap-2.5 overflow-hidden">
                {/* Player Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 shrink-0 border-b border-white/10 pb-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      {activeMatch.isLive && (
                        <span className="rounded-full bg-red-600 px-2 py-0.5 text-[9.5px] font-black uppercase text-white animate-pulse">
                          ● LIVE
                        </span>
                      )}
                      <h3 className="text-sm sm:text-base font-black text-amber-300 truncate">
                        {activeMatch.title}
                      </h3>
                    </div>
                    <p className="text-[10.5px] text-zinc-300">
                      {loadingStreams
                        ? "Scanning all mirror servers..."
                        : `${streams.length} mirror stream${streams.length === 1 ? "" : "s"} available • Tap any server below if one buffers`}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                    {streams.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedStreamIdx((i) => (i + 1) % streams.length);
                          setIframeReloadKey((k) => k + 1);
                        }}
                        className="rabtv-lsa-btn px-3 py-1.5 text-[11px] font-black text-white cursor-pointer"
                      >
                        <span
                          className="rabtv-lsa-btn-art"
                          style={{ backgroundImage: `url(${IMG_ARENA_BTN_EMERALD})` }}
                        />
                        <span className="rabtv-lsa-btn-scrim" />
                        <span className="rabtv-lsa-btn-label">Next Server →</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIframeReloadKey((k) => k + 1)}
                      className="rabtv-lsa-btn px-2.5 py-1.5 text-[11px] font-extrabold text-white cursor-pointer"
                    >
                      <span
                        className="rabtv-lsa-btn-art"
                        style={{
                          backgroundImage: `url(${IMG_ARENA_TAB_IDLE})`,
                          filter: "var(--rabtv-lsa-filter)",
                        }}
                      />
                      <span className="rabtv-lsa-btn-scrim" />
                      <span className="rabtv-lsa-btn-label">↻ Reload</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleFullscreen}
                      className="rabtv-lsa-btn px-2.5 py-1.5 text-[11px] font-extrabold text-white cursor-pointer"
                    >
                      <span
                        className="rabtv-lsa-btn-art"
                        style={{
                          backgroundImage: `url(${IMG_ARENA_TAB_IDLE})`,
                          filter: "var(--rabtv-lsa-filter)",
                        }}
                      />
                      <span className="rabtv-lsa-btn-scrim" />
                      <span className="rabtv-lsa-btn-label">⛶ Full</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveMatch(null)}
                      className="rabtv-lsa-btn px-3 py-1.5 text-[11px] font-extrabold text-white cursor-pointer"
                    >
                      <span
                        className="rabtv-lsa-btn-art"
                        style={{
                          backgroundImage: `url(${IMG_ARENA_BTN_PRIMARY})`,
                          filter: "var(--rabtv-lsa-filter)",
                        }}
                      />
                      <span className="rabtv-lsa-btn-scrim" />
                      <span className="rabtv-lsa-btn-label">✕ Close</span>
                    </button>
                  </div>
                </div>

                {/* Responsive 16:9 Stream Viewport */}
                <div
                  ref={playerFrameWrapRef}
                  className="relative w-full aspect-video max-h-[54dvh] bg-black rounded-2xl overflow-hidden border border-white/15 shrink-0"
                >
                  <StreamStatusOverlay
                    mediaKey={buildStreamStatusKey({
                      mediaKind: "sport",
                      id: activeMatch.id,
                      serverId: activeStream?.label,
                    })}
                    fallbackBaseKey={buildStreamStatusKey({
                      mediaKind: "sport",
                      id: activeMatch.id,
                    })}
                    mediaKind="sport"
                    title={activeMatch.title}
                    serverLabel={activeStream?.label}
                  />
                  {loadingStreams ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs font-bold text-zinc-300">
                      <div className="h-8 w-8 rounded-full border-2 border-amber-400 border-t-transparent animate-spin" />
                      <span>Resolving HD sports mirrors...</span>
                    </div>
                  ) : activeStream ? (
                    <iframe
                      ref={sportsIframeRef}
                      key={`${activeStream.uid}-${iframeReloadKey}`}
                      src={activeStream.embedUrl}
                      title={`${activeMatch.title} - ${activeStream.label}`}
                      allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                      allowFullScreen
                      className="w-full h-full border-0 bg-black"
                    />
                  ) : (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 gap-2">
                      <span className="text-3xl">📡</span>
                      <p className="text-sm font-black text-white">
                        Streams aren&apos;t live yet for this matchup.
                      </p>
                      <p className="text-xs text-zinc-400">
                        Feeds usually go live 10–15 minutes before kickoff. Hit Refresh closer to game time.
                      </p>
                    </div>
                  )}
                </div>

                {/* Universal 1-Tap Community Stream Health Reporter (Down / Working) */}
                <div className="shrink-0">
                  <StreamStatusActionBar
                    mediaKey={buildStreamStatusKey({
                      mediaKind: "sport",
                      id: activeMatch.id,
                      serverId: activeStream?.label,
                    })}
                    fallbackBaseKey={buildStreamStatusKey({
                      mediaKind: "sport",
                      id: activeMatch.id,
                    })}
                    mediaKind="sport"
                    title={activeMatch.title}
                    serverLabel={activeStream?.label}
                  />
                </div>

                {/* Multi-Server Mirror Selector Grid (5 to 30+ Servers) */}
                {streams.length > 0 && (
                  <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-0.5 scrollbar-none">
                    <p className="text-[10px] font-extrabold uppercase tracking-widest text-zinc-400">
                      Available Mirror Servers ({streams.length}) — Active:{" "}
                      <span className="text-emerald-300">
                        {activeStream?.label} ({activeStream?.language}
                        {activeStream?.hd ? " • HD" : ""})
                      </span>
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {streams.map((st, idx) => {
                        const isSel = idx === selectedStreamIdx;
                        return (
                          <button
                            key={st.uid}
                            type="button"
                            onClick={() => {
                              setSelectedStreamIdx(idx);
                              setIframeReloadKey((k) => k + 1);
                            }}
                            className={`rounded-xl border px-2.5 py-1.5 text-[10.5px] font-extrabold transition cursor-pointer ${
                              isSel
                                ? "bg-emerald-600/35 border-emerald-400 text-emerald-100 shadow-md"
                                : "bg-black/75 border-white/15 text-zinc-300 hover:bg-white/10"
                            }`}
                          >
                            {isSel ? "▶ " : ""}
                            {st.label}
                            {st.hd ? " • HD" : ""}
                            {st.language && st.language !== "English"
                              ? ` (${st.language})`
                              : ""}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}

export default LiveSportsArena;