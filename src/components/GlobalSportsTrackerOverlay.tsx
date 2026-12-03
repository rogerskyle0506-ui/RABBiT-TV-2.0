// src/components/GlobalSportsTrackerOverlay.tsx
/**
 * ============================================================================
 * RABBiT TV — GLOBAL FULLSCREEN-SAFE LIVE SPORTS TRACKER & ALERT OVERLAY
 * ============================================================================
 * Mounted ONCE inside `__root.tsx` so it works everywhere in the app — Home,
 * Movie Details, Live TV, and even INSIDE Fullscreen Movie/TV playback!
 *  - Dynamically portals the 15-second Top Navigation Toast + 2-second Color
 *    Flash into `document.fullscreenElement || document.body` so alerts pop
 *    down seamlessly over fullscreen video!
 *  - Shows Current Score, Who Scored / Shot Detail, Time Remaining, and
 *    Real-Time Mathematical + Season-Stats Win Probability Bar.
 *  - 2-second double-pulse screen color flash (Red / Green / Yellow / Cyan / Off)
 *  - Optional Web Audio Arena Buzzer / Goal Horn with 1-tap Disable toggle
 *  - Interactive 4-Tab Tracker Manager Modal (Pre-track Teams or Games for
 *    Tonight, This Week, This Month, or Entire Season!)
 */

import React, { useCallback, useEffect, useMemo, useRef, useState, memo } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "@tanstack/react-router";
import {
  type AppTheme,
  getHardwareLimits,
  getReducedMotion,
} from "@/lib/settings";
import {
  fetchLiveSportsMatches,
  type LiveSportMatch,
} from "@/lib/sports-hub";
import {
  SPORTS_TRACKER_UPDATED_EVENT,
  SPORTS_TRACKER_ALERT_EVENT,
  SPORTS_TRACKER_OPEN_MODAL_EVENT,
  TRACK_DURATION_OPTIONS,
  TRACKER_LEAGUES,
  getSportsTrackerSettings,
  saveSportsTrackerSettings,
  getTrackedSportsItems,
  trackTeam,
  trackSpecificGame,
  removeTrackedSport,
  fetchTeamsForLeague,
  triggerTestSportsAlert,
  startGlobalSportsTrackerLoop,
  type TrackDurationId,
  type FlashColorId,
  type LeagueTeamOption,
  type TrackedSportEntry,
  type SportsTrackerSettings,
  type SportsAlertNotification,
  type OpenTrackerModalPayload,
} from "@/lib/sports-tracker-engine";

const IMG_BROWSE_SHEET =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-browse-sheet-bg.jpg";
const IMG_BTN_SECONDARY =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-action-secondary.jpg";

const OVERLAY_STYLES = `
  @keyframes rabtvStToastDrop {
    from { opacity: 0; transform: translate3d(-50%, -26px, 0) scale(0.97); }
    to { opacity: 1; transform: translate3d(-50%, 0, 0) scale(1); }
  }
  .rabtv-st-toast {
    animation: rabtvStToastDrop 240ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }

  @keyframes rabtvStCountdown {
    from { transform: scaleX(1); }
    to { transform: scaleX(0); }
  }
  .rabtv-st-countdown-fill {
    transform-origin: left center;
    animation-name: rabtvStCountdown;
    animation-timing-function: linear;
    animation-fill-mode: forwards;
  }

  /* 2-Second Double-Pulse Screen Color Flash (Zero pointer blocking!) */
  @keyframes rabtvStScreenFlash {
    0%   { opacity: 0; }
    16%  { opacity: 0.92; }
    38%  { opacity: 0.14; }
    64%  { opacity: 0.88; }
    100% { opacity: 0; }
  }
  .rabtv-st-flash-layer {
    position: fixed;
    inset: 0;
    pointer-events: none;
    z-index: 2147483646;
    animation: rabtvStScreenFlash 2000ms ease-in-out forwards;
  }
  .rabtv-st-flash--red {
    background: radial-gradient(ellipse at center, rgba(239, 68, 68, 0.14) 28%, rgba(239, 68, 68, 0.56) 100%);
    box-shadow: inset 0 0 85px 18px rgba(239, 68, 68, 0.85);
  }
  .rabtv-st-flash--green {
    background: radial-gradient(ellipse at center, rgba(16, 185, 129, 0.14) 28%, rgba(16, 185, 129, 0.54) 100%);
    box-shadow: inset 0 0 85px 18px rgba(16, 185, 129, 0.85);
  }
  .rabtv-st-flash--yellow {
    background: radial-gradient(ellipse at center, rgba(250, 204, 21, 0.15) 28%, rgba(250, 204, 21, 0.52) 100%);
    box-shadow: inset 0 0 85px 18px rgba(250, 204, 21, 0.85);
  }
  .rabtv-st-flash--cyan {
    background: radial-gradient(ellipse at center, rgba(34, 211, 238, 0.14) 28%, rgba(34, 211, 238, 0.52) 100%);
    box-shadow: inset 0 0 85px 18px rgba(34, 211, 238, 0.85);
  }
`;

export interface GlobalSportsTrackerOverlayProps {
  appTheme: AppTheme;
  isPlayerRoute?: boolean;
  hideLauncher?: boolean;
}

type ManagerTab = "tracked" | "teams" | "games" | "settings";

function getFlashAccentHex(color: FlashColorId): string {
  switch (color) {
    case "green":
      return "border-emerald-400/80 shadow-[0_18px_50px_rgba(16,185,129,0.45)]";
    case "yellow":
      return "border-yellow-400/80 shadow-[0_18px_50px_rgba(250,204,21,0.42)]";
    case "cyan":
      return "border-cyan-400/80 shadow-[0_18px_50px_rgba(34,211,238,0.42)]";
    case "red":
    default:
      return "border-red-400/80 shadow-[0_18px_50px_rgba(239,68,68,0.45)]";
  }
}

function formatExpiryRemaining(expiresAt: number): string {
  const diffMs = Math.max(0, expiresAt - Date.now());
  const hrs = Math.ceil(diffMs / (60 * 60 * 1000));
  if (hrs <= 24) return `${hrs}h left`;
  const days = Math.ceil(hrs / 24);
  return `${days}d left`;
}

export const GlobalSportsTrackerOverlay = memo(function GlobalSportsTrackerOverlay({
  appTheme,
  isPlayerRoute = false,
  hideLauncher = false,
}: GlobalSportsTrackerOverlayProps) {
  const navigate = useNavigate();
  const [isLowRam, setIsLowRam] = useState(() => getHardwareLimits().effectiveMode === "low");
  const [reducedMotion, setReducedMotion] = useState(() => getReducedMotion());

  const [trackedItems, setTrackedItems] = useState<TrackedSportEntry[]>(() =>
    getTrackedSportsItems()
  );
  const [settings, setSettings] = useState<SportsTrackerSettings>(() =>
    getSportsTrackerSettings()
  );

  // Fullscreen-aware portal target so toasts & 2s flash appear OVER fullscreen movies!
  const [portalTarget, setPortalTarget] = useState<Element | null>(() =>
    typeof document !== "undefined"
      ? document.fullscreenElement || (document as any).webkitFullscreenElement || document.body
      : null
  );

  // Active 15-Second Top Toast + 2-Second Color Flash State
  const [activeAlert, setActiveAlert] = useState<SportsAlertNotification | null>(null);
  const [alertQueue, setAlertQueue] = useState<SportsAlertNotification[]>([]);
  const [flashTrigger, setFlashTrigger] = useState<{
    key: number;
    color: FlashColorId;
  } | null>(null);

  const dismissTimerRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  // Manager Modal State
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [modalTab, setModalTab] = useState<ManagerTab>("tracked");
  const [selectedLeagueId, setSelectedLeagueId] = useState<string>("nhl");
  const [selectedDuration, setSelectedDuration] = useState<TrackDurationId>("season");
  const [teamSearch, setTeamSearch] = useState<string>("");
  const [leagueTeams, setLeagueTeams] = useState<LeagueTeamOption[]>([]);
  const [loadingTeams, setLoadingTeams] = useState<boolean>(false);
  const [todayGames, setTodayGames] = useState<LiveSportMatch[]>([]);
  const [loadingGames, setLoadingGames] = useState<boolean>(false);
  const [modalToast, setModalToast] = useState<string | null>(null);

  const flashModalNote = useCallback((msg: string) => {
    setModalToast(msg);
    window.setTimeout(() => setModalToast(null), 2600);
  }, []);

  // Track Fullscreen Element dynamically so notifications work INSIDE fullscreen video!
  useEffect(() => {
    const syncFsTarget = () => {
      const fsEl =
        document.fullscreenElement || (document as any).webkitFullscreenElement;
      setPortalTarget(fsEl || document.body);
    };
    syncFsTarget();
    document.addEventListener("fullscreenchange", syncFsTarget);
    document.addEventListener("webkitfullscreenchange", syncFsTarget);
    return () => {
      document.removeEventListener("fullscreenchange", syncFsTarget);
      document.removeEventListener("webkitfullscreenchange", syncFsTarget);
    };
  }, []);

  // Start the global lightweight background tracker loop once in __root.tsx
  useEffect(() => {
    const stopLoop = startGlobalSportsTrackerLoop();

    const syncLocal = () => {
      setTrackedItems(getTrackedSportsItems());
      setSettings(getSportsTrackerSettings());
      setIsLowRam(getHardwareLimits().effectiveMode === "low");
      setReducedMotion(getReducedMotion());
    };

    const onOpenModal = (e: Event) => {
      const payload = ((e as CustomEvent<OpenTrackerModalPayload>)?.detail ||
        {}) as OpenTrackerModalPayload;
      if (payload.prefillMatch) {
        const next = trackSpecificGame(payload.prefillMatch, "night");
        setTrackedItems(next);
        setModalTab("tracked");
        flashModalNote(`🔔 Tracking "${payload.prefillMatch.title}" for tonight!`);
      } else if (payload.initialTab) {
        setModalTab(payload.initialTab);
      }
      setModalOpen(true);
    };

    const onAlert = (e: Event) => {
      const incoming = (e as CustomEvent<SportsAlertNotification>)?.detail;
      if (!incoming) return;
      setAlertQueue((q) => [...q.slice(-4), incoming]);
    };

    window.addEventListener(SPORTS_TRACKER_UPDATED_EVENT, syncLocal);
    window.addEventListener("rabtv_settings_updated", syncLocal);
    window.addEventListener("rabtv_ram_mode_updated", syncLocal);
    window.addEventListener(SPORTS_TRACKER_OPEN_MODAL_EVENT, onOpenModal);
    window.addEventListener(SPORTS_TRACKER_ALERT_EVENT, onAlert);

    return () => {
      stopLoop();
      window.removeEventListener(SPORTS_TRACKER_UPDATED_EVENT, syncLocal);
      window.removeEventListener("rabtv_settings_updated", syncLocal);
      window.removeEventListener("rabtv_ram_mode_updated", syncLocal);
      window.removeEventListener(SPORTS_TRACKER_OPEN_MODAL_EVENT, onOpenModal);
      window.removeEventListener(SPORTS_TRACKER_ALERT_EVENT, onAlert);
      if (dismissTimerRef.current) window.clearTimeout(dismissTimerRef.current);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    };
  }, [flashModalNote]);

  // Drain alert queue one by one (each stays cleanly at the top for 15 seconds + 2s screen flash!)
  useEffect(() => {
    if (activeAlert || alertQueue.length === 0) return;
    const [next, ...rest] = alertQueue;
    setActiveAlert(next);
    setAlertQueue(rest);

    if (next.flashColor !== "off" && !reducedMotion) {
      setFlashTrigger({ key: Date.now(), color: next.flashColor });
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      flashTimerRef.current = window.setTimeout(() => setFlashTrigger(null), 2050);
    }

    if (dismissTimerRef.current) window.clearTimeout(dismissTimerRef.current);
    dismissTimerRef.current = window.setTimeout(() => {
      setActiveAlert(null);
    }, next.durationMs || 15_000);
  }, [activeAlert, alertQueue, reducedMotion]);

  const dismissCurrentAlert = useCallback(() => {
    if (dismissTimerRef.current) window.clearTimeout(dismissTimerRef.current);
    setActiveAlert(null);
  }, []);

  // Load league teams when Teams tab is open
  useEffect(() => {
    if (!modalOpen || modalTab !== "teams") return;
    let active = true;
    setLoadingTeams(true);
    void fetchTeamsForLeague(selectedLeagueId)
      .then((list) => {
        if (active) setLeagueTeams(list);
      })
      .finally(() => {
        if (active) setLoadingTeams(false);
      });
    return () => {
      active = false;
    };
  }, [modalOpen, modalTab, selectedLeagueId]);

  // Load today's games when Games tab is open
  useEffect(() => {
    if (!modalOpen || modalTab !== "games") return;
    let active = true;
    setLoadingGames(true);
    void fetchLiveSportsMatches("all", { force: false })
      .then((list) => {
        if (active) setTodayGames(list.filter((m) => Boolean(m.espnEventId)));
      })
      .finally(() => {
        if (active) setLoadingGames(false);
      });
    return () => {
      active = false;
    };
  }, [modalOpen, modalTab]);

  // Escape closes manager modal
  useEffect(() => {
    if (!modalOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModalOpen(false);
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [modalOpen]);

  const filteredTeams = useMemo(() => {
    const q = teamSearch.trim().toLowerCase();
    if (!q) return leagueTeams;
    return leagueTeams.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.abbreviation.toLowerCase().includes(q)
    );
  }, [leagueTeams, teamSearch]);

  const trackedUidSet = useMemo(
    () => new Set(trackedItems.map((t) => t.uid)),
    [trackedItems]
  );

  const activeGradient =
    appTheme === "red"
      ? "from-red-600 via-rose-600 to-orange-600"
      : appTheme === "midnight"
        ? "from-blue-600 via-cyan-600 to-sky-600"
        : appTheme === "emerald"
          ? "from-emerald-600 via-teal-600 to-green-600"
          : appTheme === "amber"
            ? "from-amber-500 via-amber-600 to-yellow-600"
            : appTheme === "cyan"
              ? "from-cyan-600 via-teal-600 to-blue-600"
              : "from-violet-600 via-purple-600 to-indigo-600";

  return (
    <>
      <style>{OVERLAY_STYLES}</style>

      {/* 1. COMPACT GLOBAL FLOATING TRACKER PILL (Bottom-Left — hidden on video players & fullscreen) */}
      {!hideLauncher && !isPlayerRoute && !modalOpen && (
        <div className="rabtv-vidsrc-protected fixed bottom-4 left-4 z-[99984]">
          <button
            type="button"
            onClick={() => {
              setModalTab(trackedItems.length > 0 ? "tracked" : "teams");
              setModalOpen(true);
            }}
            aria-label="Open Live Sports Game & Team Tracker"
            title="Track Teams & Live Games (Alerts work even in Fullscreen Movies!)"
            style={{
              backgroundImage: `url(${IMG_BTN_SECONDARY})`,
              backgroundSize: "100% 100%",
              filter: "var(--rabtv-wrap-filter)",
            }}
            className="relative flex items-center gap-1.5 rounded-full border border-white/25 px-3.5 py-2.5 text-xs font-black text-white shadow-[0_10px_30px_rgba(0,0,0,0.88)] hover:scale-105 active:scale-95 transition cursor-pointer"
          >
            <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
              🔔 Scores
            </span>
            {trackedItems.length > 0 && (
              <span className="relative z-10 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-emerald-500 px-1.5 text-[10px] font-black text-black ring-2 ring-black tabular-nums">
                {trackedItems.length}
              </span>
            )}
          </button>
        </div>
      )}

      {/* 2. FULLSCREEN-SAFE 2-SECOND COLOR FLASH + 15-SECOND TOP POP-DOWN NAVIGATION TOAST */}
      {portalTarget &&
        createPortal(
          <>
            <style>{OVERLAY_STYLES}</style>

            {/* 2-Second Screen Edge Color Flash (Red / Green / Yellow / Cyan) */}
            {flashTrigger && flashTrigger.color !== "off" && (
              <div
                key={`flash-${flashTrigger.key}`}
                aria-hidden="true"
                className={`rabtv-st-flash-layer rabtv-st-flash--${flashTrigger.color}`}
              />
            )}

            {/* 15-Second Top Pop-Down Live Sports Navigation Toast */}
            {activeAlert && (
              <div
                key={activeAlert.id}
                role="status"
                aria-live="polite"
                style={{ zIndex: 2147483647 }}
                className={`rabtv-vidsrc-protected rabtv-st-toast fixed top-3 left-1/2 w-[min(94vw,540px)] rounded-2xl border-2 bg-zinc-950/95 text-white overflow-hidden ${
                  isLowRam ? "" : "backdrop-blur-xl"
                } ${getFlashAccentHex(activeAlert.flashColor)}`}
              >
                <div className="p-3 sm:p-3.5 space-y-2.5 text-left">
                  {/* Top Row: Event Type + League + Time Remaining + Dismiss */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      <span className="rounded-full bg-red-600/90 px-2 py-0.5 text-[9.5px] font-black uppercase tracking-wider text-white shrink-0">
                        {activeAlert.sportIcon} {activeAlert.leagueLabel}
                      </span>
                      <span className="rounded-full border border-white/15 bg-black/80 px-2 py-0.5 text-[9.5px] font-extrabold text-cyan-200 truncate">
                        ⏱ {activeAlert.timeRemainingLabel}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {activeAlert.kind !== "test" && (
                        <button
                          type="button"
                          onClick={() => {
                            dismissCurrentAlert();
                            if (document.fullscreenElement) {
                              void document.exitFullscreen().catch(() => {});
                            }
                            navigate({
                              to: "/live-tv" as any,
                              search: {
                                view: "sports",
                                sport: activeAlert.sportCategory,
                                matchId: activeAlert.matchId,
                              } as any,
                            });
                          }}
                          className={`rounded-lg bg-gradient-to-r ${activeGradient} px-2.5 py-1 text-[10px] font-black text-white cursor-pointer`}
                        >
                          📊 Stats
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={dismissCurrentAlert}
                        aria-label="Dismiss sports notification"
                        className="h-6 w-6 rounded-lg border border-white/20 bg-black/80 hover:bg-white/15 text-[10px] font-black text-zinc-200 flex items-center justify-center cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  {/* Center Row: Live Scoreboard + Who Scored / Play Detail */}
                  <div className="rounded-xl border border-white/12 bg-black/75 px-3 py-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      {/* Away Team */}
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        {activeAlert.awayBadgeUrl && (
                          <img
                            src={activeAlert.awayBadgeUrl}
                            alt=""
                            className="h-6 w-6 object-contain shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <span className="block text-xs font-black text-white truncate">
                            {activeAlert.awayName}
                          </span>
                          {activeAlert.awayRecord && (
                            <span className="block text-[9px] text-zinc-400">
                              {activeAlert.awayRecord}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Score */}
                      <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/10 border border-white/15 shrink-0 font-mono text-base sm:text-lg font-black tabular-nums">
                        <span className="text-white">{activeAlert.awayScore}</span>
                        <span className="text-zinc-500 text-xs">–</span>
                        <span className="text-white">{activeAlert.homeScore}</span>
                      </div>

                      {/* Home Team */}
                      <div className="flex items-center justify-end gap-1.5 min-w-0 flex-1 text-right">
                        <div className="min-w-0">
                          <span className="block text-xs font-black text-white truncate">
                            {activeAlert.homeName}
                          </span>
                          {activeAlert.homeRecord && (
                            <span className="block text-[9px] text-zinc-400">
                              {activeAlert.homeRecord}
                            </span>
                          )}
                        </div>
                        {activeAlert.homeBadgeUrl && (
                          <img
                            src={activeAlert.homeBadgeUrl}
                            alt=""
                            className="h-6 w-6 object-contain shrink-0"
                          />
                        )}
                      </div>
                    </div>

                    <div className="pt-1 border-t border-white/10 space-y-0.5">
                      <p className="text-[11px] font-black text-amber-300 truncate">
                        {activeAlert.scorerHeadline}
                      </p>
                      <p className="text-[10.5px] text-zinc-200 leading-snug line-clamp-2">
                        {activeAlert.playDetail}
                      </p>
                    </div>
                  </div>

                  {/* Win Probability Mathematical + Season Stats Bar */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[10px] font-black">
                      <span className="text-emerald-300 tabular-nums">
                        {activeAlert.awayAbbr} {activeAlert.winProb.awayPct}%
                      </span>
                      <span className="text-zinc-300 text-[9.5px] truncate">
                        Win Prob: <strong className="text-white">{activeAlert.winProb.favoriteName} ({activeAlert.winProb.favoritePct}%)</strong>
                      </span>
                      <span className="text-sky-300 tabular-nums">
                        {activeAlert.homeAbbr} {activeAlert.winProb.homePct}%
                      </span>
                    </div>

                    <div className="h-2 w-full rounded-full bg-white/15 overflow-hidden flex">
                      <div
                        className="h-full bg-emerald-400 transition-all"
                        style={{ width: `${activeAlert.winProb.awayPct}%` }}
                      />
                      {activeAlert.winProb.tiePct > 0 && (
                        <div
                          className="h-full bg-zinc-400"
                          style={{ width: `${activeAlert.winProb.tiePct}%` }}
                        />
                      )}
                      <div
                        className="h-full bg-sky-400 transition-all"
                        style={{ width: `${activeAlert.winProb.homePct}%` }}
                      />
                    </div>

                    <p className="text-[9px] font-bold text-zinc-400 truncate">
                      📈 {activeAlert.winProb.sourceLabel} • {activeAlert.winProb.factorsSummary}
                    </p>
                  </div>
                </div>

                {/* 15-Second Auto-Dismiss Countdown Bar */}
                <div className="h-1 w-full bg-white/10 overflow-hidden">
                  <div
                    className={`rabtv-st-countdown-fill h-full w-full bg-gradient-to-r ${activeGradient}`}
                    style={{ animationDuration: `${activeAlert.durationMs}ms` }}
                  />
                </div>
              </div>
            )}
          </>,
          portalTarget
        )}

      {/* 3. INTERACTIVE GLOBAL SPORTS TRACKER MANAGER MODAL */}
      {modalOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            data-theme={appTheme}
            style={{ zIndex: 2147483645 }}
            className="rabtv-vidsrc-protected fixed inset-0 bg-black/86 flex items-center justify-center p-2.5 sm:p-5 overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Live Sports Game & Team Tracker"
            onClick={() => setModalOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative overflow-hidden w-full max-w-2xl max-h-[90dvh] rounded-3xl border border-white/25 bg-zinc-950/96 text-white shadow-2xl flex flex-col p-4 sm:p-5 gap-3"
            >
              {!isLowRam && (
                <>
                  <div
                    className="pointer-events-none absolute inset-0 opacity-70"
                    style={{
                      backgroundImage: `url(${IMG_BROWSE_SHEET})`,
                      backgroundSize: "100% 100%",
                      filter: "var(--rabtv-wrap-filter)",
                    }}
                    aria-hidden="true"
                  />
                  <div
                    className="pointer-events-none absolute inset-3 rounded-2xl bg-black/80"
                    aria-hidden="true"
                  />
                </>
              )}

              {/* Modal Header */}
              <div className="relative z-10 flex items-center justify-between gap-2 pb-2 border-b border-white/15 shrink-0">
                <div className="min-w-0 text-left">
                  <h2 className="text-base sm:text-lg font-black text-white truncate">
                    🔔 Live Sports Game &amp; Team Tracker
                  </h2>
                  <p className="text-[11px] text-zinc-300">
                    Pop-down score, scorer &amp; win probability alerts — even in Fullscreen Movies!
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label="Close Sports Tracker"
                  className="h-8 w-8 shrink-0 rounded-xl border border-white/20 bg-black/80 hover:bg-white/15 text-xs font-black text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {modalToast && (
                <div className="relative z-10 rounded-xl border border-emerald-400/50 bg-emerald-950/85 px-3 py-1.5 text-center text-xs font-black text-emerald-100 shrink-0">
                  {modalToast}
                </div>
              )}

              {/* 4 Navigation Tabs */}
              <div className="relative z-10 grid grid-cols-4 gap-1.5 shrink-0">
                {(
                  [
                    ["tracked", `Active (${trackedItems.length})`],
                    ["teams", "+ Team"],
                    ["games", "+ Game"],
                    ["settings", "⚙ Alerts"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setModalTab(id)}
                    className={`rounded-xl py-2 px-2 text-[10.5px] sm:text-xs font-black cursor-pointer border transition ${
                      modalTab === id
                        ? `bg-gradient-to-r ${activeGradient} border-white/40 text-white`
                        : "bg-black/75 border-white/15 text-zinc-300 hover:text-white"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* TAB 1: CURRENTLY TRACKED TEAMS & GAMES */}
              {modalTab === "tracked" && (
                <div className="relative z-10 flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-1">
                  {trackedItems.length === 0 ? (
                    <div className="rounded-2xl border border-white/12 bg-black/70 p-6 text-center space-y-3">
                      <p className="text-2xl">🏟️</p>
                      <p className="text-sm font-black text-white">
                        No teams or games tracked yet.
                      </p>
                      <p className="text-xs text-zinc-400 max-w-md mx-auto">
                        Pre-track your favorite team (like the Maple Leafs or Blue Jays) for tonight, this week, this month, or the full season — and get live pop-down alerts anywhere in the app.
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setModalTab("teams")}
                          className={`rounded-xl bg-gradient-to-r ${activeGradient} px-4 py-2 text-xs font-black text-white cursor-pointer`}
                        >
                          + Pre-Track a Team
                        </button>
                        <button
                          type="button"
                          onClick={() => setModalTab("games")}
                          className="rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-xs font-black text-white cursor-pointer"
                        >
                          + Track Tonight&apos;s Games
                        </button>
                      </div>
                    </div>
                  ) : (
                    trackedItems.map((item) => (
                      <div
                        key={item.uid}
                        className="rounded-2xl border border-white/15 bg-black/75 p-3 flex items-center justify-between gap-2.5 text-left"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {item.teamBadgeUrl || item.awayBadgeUrl ? (
                            <img
                              src={item.teamBadgeUrl || item.awayBadgeUrl}
                              alt=""
                              className="h-9 w-9 rounded-xl bg-black/80 border border-white/15 p-1 object-contain shrink-0"
                            />
                          ) : (
                            <span className="h-9 w-9 rounded-xl bg-black/80 border border-white/15 flex items-center justify-center text-base shrink-0">
                              🔔
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-black text-white truncate">
                              {item.kind === "team" ? item.teamName : item.gameTitle}
                            </p>
                            <div className="flex items-center gap-1.5 flex-wrap text-[10px] text-zinc-300">
                              <span className="rounded bg-white/10 px-1.5 py-0.5 font-extrabold">
                                {item.leagueLabel}
                              </span>
                              <span className="text-emerald-300 font-bold">
                                {TRACK_DURATION_OPTIONS.find((d) => d.id === item.duration)?.shortLabel || item.duration}
                              </span>
                              <span className="text-zinc-400">
                                • {formatExpiryRemaining(item.expiresAt)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            const next = removeTrackedSport(item.uid);
                            setTrackedItems(next);
                            flashModalNote("Removed from tracked alerts.");
                          }}
                          className="rounded-xl border border-red-500/40 bg-red-950/75 hover:bg-red-700 px-3 py-1.5 text-[11px] font-black text-red-100 cursor-pointer shrink-0"
                        >
                          Remove
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* TAB 2: PRE-TRACK ANY TEAM (NIGHT / WEEK / MONTH / ENTIRE SEASON) */}
              {modalTab === "teams" && (
                <div className="relative z-10 flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden">
                  {/* Duration Selector */}
                  <div className="space-y-1 shrink-0 text-left">
                    <span className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
                      1. How long to track?
                    </span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {TRACK_DURATION_OPTIONS.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => setSelectedDuration(d.id)}
                          className={`rounded-xl py-1.5 px-1.5 text-[10.5px] font-black border cursor-pointer ${
                            selectedDuration === d.id
                              ? `bg-gradient-to-r ${activeGradient} border-white/40 text-white`
                              : "bg-black/75 border-white/15 text-zinc-300"
                          }`}
                        >
                          {d.shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* League Picker + Team Search */}
                  <div className="flex flex-col sm:flex-row gap-2 shrink-0">
                    <select
                      value={selectedLeagueId}
                      onChange={(e) => {
                        setSelectedLeagueId(e.target.value);
                        setTeamSearch("");
                      }}
                      aria-label="Select sports league"
                      className="h-9 sm:w-48 rounded-xl border border-white/20 bg-black/85 px-3 text-xs font-extrabold text-white focus:outline-none cursor-pointer"
                    >
                      {TRACKER_LEAGUES.map((l) => (
                        <option key={l.id} value={l.id} className="bg-zinc-950 text-white">
                          {l.icon} {l.label}
                        </option>
                      ))}
                    </select>

                    <input
                      type="search"
                      dir="ltr"
                      value={teamSearch}
                      onChange={(e) => setTeamSearch(e.target.value)}
                      placeholder="Search team (Leafs, Blue Jays, Raptors, Chiefs)..."
                      style={{ direction: "ltr", unicodeBidi: "plaintext", textAlign: "left" }}
                      className="flex-1 h-9 rounded-xl border border-white/20 bg-black/80 px-3 text-xs font-bold text-white placeholder-zinc-400 focus:outline-none focus:border-white/50"
                    />
                  </div>

                  {/* Teams Grid */}
                  <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 pr-1">
                    {loadingTeams ? (
                      <div className="col-span-full py-8 text-center text-xs font-bold text-zinc-300">
                        Loading official league teams…
                      </div>
                    ) : filteredTeams.length === 0 ? (
                      <div className="col-span-full py-8 text-center text-xs text-zinc-400">
                        No teams match &ldquo;{teamSearch}&rdquo;.
                      </div>
                    ) : (
                      filteredTeams.map((tm) => {
                        const uid = `team:${tm.espnLeague}:${tm.teamId}`;
                        const isTracked = trackedUidSet.has(uid);
                        return (
                          <button
                            key={uid}
                            type="button"
                            onClick={() => {
                              if (isTracked) {
                                setTrackedItems(removeTrackedSport(uid));
                                flashModalNote(`Stopped tracking ${tm.name}.`);
                              } else {
                                setTrackedItems(trackTeam(tm, selectedDuration));
                                flashModalNote(
                                  `🔔 Tracking ${tm.name} (${
                                    TRACK_DURATION_OPTIONS.find((d) => d.id === selectedDuration)?.shortLabel
                                  })!`
                                );
                              }
                            }}
                            className={`rounded-2xl border p-2.5 flex items-center justify-between gap-2 text-left cursor-pointer transition ${
                              isTracked
                                ? "bg-emerald-950/60 border-emerald-400/70 text-white"
                                : "bg-black/75 border-white/15 hover:border-white/40 text-zinc-100"
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {tm.badgeUrl && (
                                <img
                                  src={tm.badgeUrl}
                                  alt=""
                                  loading="lazy"
                                  className="h-8 w-8 object-contain shrink-0"
                                />
                              )}
                              <div className="min-w-0">
                                <p className="text-xs font-black truncate">{tm.name}</p>
                                <p className="text-[10px] text-zinc-400">
                                  {tm.abbreviation} • {tm.leagueLabel}
                                </p>
                              </div>
                            </div>
                            <span
                              className={`rounded-lg px-2 py-1 text-[10px] font-black shrink-0 ${
                                isTracked
                                  ? "bg-emerald-500 text-black"
                                  : "bg-white/10 text-zinc-200"
                              }`}
                            >
                              {isTracked ? "✓ Tracked" : "+ Track"}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: TRACK SPECIFIC GAMES PLAYING TODAY / TONIGHT */}
              {modalTab === "games" && (
                <div className="relative z-10 flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
                  {loadingGames ? (
                    <div className="py-10 text-center text-xs font-bold text-zinc-300">
                      Loading today&apos;s live &amp; upcoming games…
                    </div>
                  ) : todayGames.length === 0 ? (
                    <div className="py-10 text-center text-xs text-zinc-400">
                      No scheduled games returned right now. You can pre-track any team for the week, month, or season in the &ldquo;+ Team&rdquo; tab!
                    </div>
                  ) : (
                    todayGames.slice(0, 40).map((g) => {
                      const uid = `game:${g.espnLeague}:${g.espnEventId}`;
                      const isTracked = trackedUidSet.has(uid);
                      return (
                        <div
                          key={g.id}
                          className="rounded-2xl border border-white/15 bg-black/75 p-3 flex items-center justify-between gap-2 text-left"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-1.5 text-[10px]">
                              <span className="rounded bg-white/10 px-1.5 py-0.5 font-black text-zinc-200">
                                {g.leagueLabel || g.category}
                              </span>
                              <span
                                className={
                                  g.state === "live"
                                    ? "font-black text-red-400"
                                    : "font-bold text-zinc-400"
                                }
                              >
                                {g.state === "live" ? `● ${g.statusText}` : g.statusText}
                              </span>
                            </div>
                            <p className="text-xs sm:text-sm font-black text-white truncate">
                              {g.title}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              if (isTracked) {
                                setTrackedItems(removeTrackedSport(uid));
                                flashModalNote("Stopped tracking game.");
                              } else {
                                setTrackedItems(trackSpecificGame(g, "night"));
                                flashModalNote(`🔔 Tracking "${g.title}" tonight!`);
                              }
                            }}
                            className={`rounded-xl px-3 py-1.5 text-[11px] font-black cursor-pointer shrink-0 ${
                              isTracked
                                ? "bg-emerald-500 text-black"
                                : `bg-gradient-to-r ${activeGradient} text-white`
                            }`}
                          >
                            {isTracked ? "✓ Tracking" : "🔔 Track"}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* TAB 4: ALERT SETTINGS (FLASH COLOR, BUZZER TOGGLE, TRIGGER LEVEL & TEST!) */}
              {modalTab === "settings" && (
                <div className="relative z-10 flex-1 min-h-0 overflow-y-auto space-y-3 pr-1 text-left">
                  {/* Master Enable */}
                  <div className="rounded-2xl border border-white/15 bg-black/75 p-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs sm:text-sm font-black text-white">
                        Live Pop-Down Notifications
                      </p>
                      <p className="text-[10.5px] text-zinc-400">
                        Pop down from top for 15 seconds anywhere in the app (including fullscreen).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSettings(saveSportsTrackerSettings({ enabled: !settings.enabled }))
                      }
                      className={`rounded-xl px-3.5 py-2 text-xs font-black cursor-pointer shrink-0 ${
                        settings.enabled
                          ? "bg-emerald-500 text-black"
                          : "bg-white/10 text-zinc-300"
                      }`}
                    >
                      {settings.enabled ? "ON" : "OFF"}
                    </button>
                  </div>

                  {/* Buzzer / Goal Horn Sound Toggle */}
                  <div className="rounded-2xl border border-white/15 bg-black/75 p-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs sm:text-sm font-black text-white">
                        🔊 Buzzer / Goal Horn Sound
                      </p>
                      <p className="text-[10.5px] text-zinc-400">
                        Play a quick arena buzzer on scores &amp; plays. Turn OFF during movies for silent alerts.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSettings(
                          saveSportsTrackerSettings({
                            buzzerEnabled: !settings.buzzerEnabled,
                          })
                        )
                      }
                      className={`rounded-xl px-3.5 py-2 text-xs font-black cursor-pointer shrink-0 ${
                        settings.buzzerEnabled
                          ? "bg-emerald-500 text-black"
                          : "bg-red-950/80 border border-red-400/50 text-red-200"
                      }`}
                    >
                      {settings.buzzerEnabled ? "🔊 Sound ON" : "🔇 Muted"}
                    </button>
                  </div>

                  {/* 2-Second Screen Color Flash Picker */}
                  <div className="rounded-2xl border border-white/15 bg-black/75 p-3 space-y-2">
                    <div>
                      <p className="text-xs sm:text-sm font-black text-white">
                        ⚡ 2-Second Screen Flash Color
                      </p>
                      <p className="text-[10.5px] text-zinc-400">
                        Flashes the screen edges twice for 2 seconds when a tracked alert arrives.
                      </p>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {(
                        [
                          { id: "red" as FlashColorId, label: "🔴 Red", cls: "bg-red-600/80 border-red-300" },
                          { id: "green" as FlashColorId, label: "🟢 Green", cls: "bg-emerald-600/80 border-emerald-300" },
                          { id: "yellow" as FlashColorId, label: "🟡 Yellow", cls: "bg-yellow-500/85 border-yellow-200 text-black" },
                          { id: "cyan" as FlashColorId, label: "🔵 Cyan", cls: "bg-cyan-600/80 border-cyan-300" },
                          { id: "off" as FlashColorId, label: "⊘ Off", cls: "bg-zinc-800 border-zinc-400" },
                        ]
                      ).map((opt) => {
                        const sel = settings.flashColor === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setSettings(saveSportsTrackerSettings({ flashColor: opt.id }))
                            }
                            className={`rounded-xl py-2 px-1.5 text-[10.5px] font-black border cursor-pointer transition ${
                              sel
                                ? `${opt.cls} ring-2 ring-white scale-105`
                                : "bg-black/70 border-white/15 text-zinc-300 hover:text-white"
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Alert Trigger Level */}
                  <div className="rounded-2xl border border-white/15 bg-black/75 p-3 space-y-2">
                    <p className="text-xs sm:text-sm font-black text-white">
                      🎯 Notify Me On
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSettings(saveSportsTrackerSettings({ triggerLevel: "scores" }))
                        }
                        className={`rounded-xl py-2 px-3 text-xs font-black border cursor-pointer ${
                          settings.triggerLevel === "scores"
                            ? `bg-gradient-to-r ${activeGradient} border-white/40 text-white`
                            : "bg-black/70 border-white/15 text-zinc-300"
                        }`}
                      >
                        🚨 Goals / Scores Only
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSettings(
                            saveSportsTrackerSettings({ triggerLevel: "scores_and_shots" })
                          )
                        }
                        className={`rounded-xl py-2 px-3 text-xs font-black border cursor-pointer ${
                          settings.triggerLevel === "scores_and_shots"
                            ? `bg-gradient-to-r ${activeGradient} border-white/40 text-white`
                            : "bg-black/70 border-white/15 text-zinc-300"
                        }`}
                      >
                        🎯 Scores + Shots / Plays
                      </button>
                    </div>
                  </div>

                  {/* Instant Test Button */}
                  <button
                    type="button"
                    onClick={() => {
                      setModalOpen(false);
                      triggerTestSportsAlert();
                    }}
                    className={`w-full rounded-2xl bg-gradient-to-r ${activeGradient} py-3 text-xs sm:text-sm font-black uppercase tracking-wider text-white shadow-xl cursor-pointer transition hover:scale-[1.01]`}
                  >
                    ⚡ Test 15s Alert + 2s {settings.flashColor.toUpperCase()} Flash
                    {settings.buzzerEnabled ? " + Buzzer" : " (Muted)"}
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
});

export default GlobalSportsTrackerOverlay;
