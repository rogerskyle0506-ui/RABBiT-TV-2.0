// src/components/SportsPredictionsHub.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState, memo } from "react";
import {
  type AppTheme,
  getSavedTheme,
  getLargeButtons,
  getClockFormat,
  formatAppTime,
  getHardwareLimits,
} from "@/lib/settings";
import {
  LIVE_SPORT_CATEGORIES,
  fetchLiveSportsMatches,
  fetchMatchLiveStats,
  getLiveSportMeta,
  type LiveSportCategoryId,
  type LiveSportMatch,
  type MatchLiveStatsDetail,
} from "@/lib/sports-hub";
import { SportsSimulationPanel } from "@/components/SportsSimulationPanel";

export interface SportsPredictionsHubProps {
  appTheme?: AppTheme;
  initialSport?: LiveSportCategoryId;
  onOpenMatchInArena?: (match: LiveSportMatch) => void;
}

const SUPPORTED_SIM_SPORTS: LiveSportCategoryId[] = [
  "all",
  "basketball",
  "hockey",
  "american-football",
  "baseball",
  "football",
];

export const SportsPredictionsHub = memo(function SportsPredictionsHub({
  appTheme: propTheme,
  initialSport = "all",
  onOpenMatchInArena,
}: SportsPredictionsHubProps) {
  const [appTheme, setAppTheme] = useState<AppTheme>(() => propTheme || getSavedTheme());
  const [largeButtons, setLargeButtons] = useState<boolean>(() => getLargeButtons());
  const [clockFormat, setClockFormat] = useState<"12h" | "24h">(() => getClockFormat());
  const [selectedSport, setSelectedSport] = useState<LiveSportCategoryId>(
    SUPPORTED_SIM_SPORTS.includes(initialSport) ? initialSport : "all"
  );

  const [matches, setMatches] = useState<LiveSportMatch[]>([]);
  const [loadingMatches, setLoadingMatches] = useState<boolean>(true);
  const [selectedMatchId, setSelectedMatchId] = useState<string>("");
  const [liveDetail, setLiveDetail] = useState<MatchLiveStatsDetail | null>(null);
  const [loadingLiveDetail, setLoadingLiveDetail] = useState<boolean>(false);

  const simSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sync = () => {
      setAppTheme(propTheme || getSavedTheme());
      setLargeButtons(getLargeButtons());
      setClockFormat(getClockFormat());
    };
    sync();
    window.addEventListener("rabtv_settings_updated", sync);
    return () => window.removeEventListener("rabtv_settings_updated", sync);
  }, [propTheme]);

  const loadMatches = useCallback(
    async (force = false, signal?: AbortSignal) => {
      setLoadingMatches(true);
      try {
        const list = await fetchLiveSportsMatches(selectedSport, { force, signal });
        if (signal?.aborted) return;
        // Prioritize Live games, then Today's Upcoming games, then Finals
        const teamSportMatches = list.filter((m) =>
          Boolean(m.awayTeam?.name && m.homeTeam?.name)
        );
        setMatches(teamSportMatches);
        setSelectedMatchId((prev) =>
          prev && teamSportMatches.some((m) => m.id === prev)
            ? prev
            : teamSportMatches[0]?.id || ""
        );
      } catch {
        // non-fatal
      } finally {
        if (!signal?.aborted) setLoadingMatches(false);
      }
    },
    [selectedSport]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadMatches(false, controller.signal);
    return () => controller.abort();
  }, [loadMatches]);

  const selectedMatch = useMemo(
    () => matches.find((m) => m.id === selectedMatchId) || matches[0] || null,
    [matches, selectedMatchId]
  );

  // Fetch live scoreboard/boxscore for the selected game; auto-refresh while game is LIVE
  useEffect(() => {
    if (!selectedMatch) {
      setLiveDetail(null);
      return;
    }
    let active = true;
    const controller = new AbortController();

    const pullDetail = async (force = false) => {
      setLoadingLiveDetail(true);
      try {
        const det = await fetchMatchLiveStats(selectedMatch, {
          force,
          signal: controller.signal,
        });
        if (active && !controller.signal.aborted) {
          setLiveDetail(det);
        }
      } catch {
        // non-fatal
      } finally {
        if (active && !controller.signal.aborted) {
          setLoadingLiveDetail(false);
        }
      }
    };

    void pullDetail(false);

    // Live games auto-refresh every 25s (45s on low-RAM sticks) so 5,500-sim probabilities update live!
    const isLowRam = getHardwareLimits().effectiveMode === "low";
    const intervalMs = selectedMatch.isLive ? (isLowRam ? 45_000 : 25_000) : 0;
    const timer =
      intervalMs > 0
        ? window.setInterval(() => {
            if (!document.hidden) void pullDetail(true);
          }, intervalMs)
        : null;

    return () => {
      active = false;
      controller.abort();
      if (timer !== null) window.clearInterval(timer);
    };
  }, [selectedMatch?.id, selectedMatch?.isLive]);

  const handleSelectGame = useCallback((matchId: string) => {
    setSelectedMatchId(matchId);
    // Smoothly bring the simulation card into view on mobile screens
    window.requestAnimationFrame(() => {
      simSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }, []);

  const sportTabs = useMemo(
    () =>
      LIVE_SPORT_CATEGORIES.filter((c) => SUPPORTED_SIM_SPORTS.includes(c.id)),
    []
  );

  const accentText =
    appTheme === "red"
      ? "text-red-300"
      : appTheme === "emerald"
        ? "text-emerald-300"
        : appTheme === "amber"
          ? "text-amber-300"
          : appTheme === "cyan"
            ? "text-cyan-300"
            : appTheme === "midnight"
              ? "text-sky-300"
              : "text-violet-300";

  return (
    <section
      aria-label="Game Predictions and 5,500-Simulation Hub"
      data-theme={appTheme}
      className="rabtv-sim-root w-full space-y-4 text-left"
    >
      {/* Clear, Easy-to-Read Hub Header */}
      <div className="rabtv-sim-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <span
            className={`inline-block text-[11px] font-black uppercase tracking-wider ${accentText}`}
          >
            🎲 RABBiT TV Game Predictions
          </span>
          <h2 className="text-lg sm:text-2xl font-black text-white leading-tight">
            5,500-Simulation Matchup Predictor
          </h2>
          <p className="text-xs sm:text-sm text-zinc-300 leading-snug">
            Tap any game below to see 5,500 simulated outcomes, projected score, top scorers, injury risk &amp; finish time — no tracking required.
          </p>
        </div>

        <button
          type="button"
          disabled={loadingMatches}
          onClick={() => void loadMatches(true)}
          className={`self-start sm:self-center shrink-0 rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 ${
            largeButtons ? "px-4 py-2.5 text-sm" : "px-3.5 py-2 text-xs"
          } font-black text-white cursor-pointer disabled:opacity-50`}
        >
          {loadingMatches ? "Refreshing..." : "↻ Refresh Slate"}
        </button>
      </div>

      {/* Simple 1-Tap Sport Filter Bar */}
      <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-1">
        {sportTabs.map((cat) => {
          const isSel = selectedSport === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedSport(cat.id)}
              className={`shrink-0 rounded-xl border ${
                largeButtons ? "px-4 py-2.5 text-sm" : "px-3.5 py-2 text-xs"
              } font-black whitespace-nowrap cursor-pointer transition ${
                isSel
                  ? "rabtv-sim-subtab-btn--active"
                  : "border-white/15 bg-black/75 text-zinc-200 hover:border-white/40 hover:text-white"
              }`}
            >
              <span className="mr-1.5">{cat.icon}</span>
              <span>{cat.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Today's Matchup Selector Grid (Big Clear Tap Targets — Zero Clutter) */}
      {loadingMatches ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-28 rounded-2xl border border-white/10 bg-black/60 animate-pulse"
            />
          ))}
        </div>
      ) : matches.length === 0 ? (
        <div className="rabtv-sim-card p-6 text-center space-y-2">
          <p className="text-sm font-black text-white">
            No scheduled games found in this sport right now.
          </p>
          <p className="text-xs text-zinc-400">
            Try switching to &ldquo;All Live&rdquo; above to see today&apos;s full slate.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {matches.slice(0, 18).map((m) => {
            const isSel = selectedMatch?.id === m.id;
            const meta = getLiveSportMeta(m.category as LiveSportCategoryId);
            const timeLabel = m.isLive
              ? `🔴 ${m.statusText || "LIVE"}`
              : m.state === "final"
                ? `🏁 ${m.statusText || "Final"}`
                : m.dateMs
                  ? `🕒 ${formatAppTime(m.dateMs, clockFormat)}`
                  : m.statusText || "Today";

            return (
              <button
                key={m.id}
                type="button"
                onClick={() => handleSelectGame(m.id)}
                className={`w-full text-left rounded-2xl border p-3.5 transition cursor-pointer space-y-2 ${
                  isSel
                    ? "rabtv-sim-subtab-btn--active"
                    : "border-white/15 bg-black/80 hover:border-white/40"
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10.5px] font-black">
                  <span className="truncate text-zinc-300">
                    {meta.icon} {m.leagueLabel || meta.shortLabel}
                  </span>
                  <span
                    className={`shrink-0 ${
                      m.isLive ? "text-red-300" : "text-zinc-300"
                    }`}
                  >
                    {timeLabel}
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs sm:text-sm font-black text-white">
                    <span className="truncate">
                      {m.awayTeam?.name || "Away"}
                    </span>
                    <span className="tabular-nums shrink-0 text-amber-300">
                      {m.state === "upcoming"
                        ? m.awayTeam?.record || ""
                        : m.awayTeam?.score ?? "0"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs sm:text-sm font-black text-white">
                    <span className="truncate">
                      {m.homeTeam?.name || "Home"}
                    </span>
                    <span className="tabular-nums shrink-0 text-rose-300">
                      {m.state === "upcoming"
                        ? m.homeTeam?.record || ""
                        : m.homeTeam?.score ?? "0"}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10 text-[10.5px] font-bold">
                  <span className={isSel ? accentText : "text-zinc-400"}>
                    {isSel ? "✓ Viewing 5,500-Sim Prediction" : "Tap for 5,500-Sim Prediction →"}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* SELECTED GAME: LIVE SCOREBOARD TRUTH ABOVE + 5,500-SIMULATION PANEL STRICTLY BELOW */}
      {selectedMatch && (
        <div ref={simSectionRef} className="rabtv-sim-card p-4 sm:p-5 space-y-4">
          {/* Verified Live / Pre-Game Match Header (Strictly Above Simulation) */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/15">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center flex-wrap gap-2">
                <span className="rounded-full bg-white/10 border border-white/15 px-2.5 py-0.5 text-[10px] font-black uppercase text-white">
                  {selectedMatch.leagueLabel || selectedMatch.category}
                </span>
                <span
                  className={`text-xs font-black ${
                    selectedMatch.isLive ? "text-red-300" : "text-zinc-300"
                  }`}
                >
                  {liveDetail?.statusText || selectedMatch.statusText}
                </span>
                {loadingLiveDetail && (
                  <span className="text-[10px] text-zinc-400 animate-pulse">
                    Syncing live stats…
                  </span>
                )}
              </div>
              <h3 className="text-base sm:text-xl font-black text-white leading-snug break-words">
                {selectedMatch.awayTeam?.name || "Away"}{" "}
                <span className="text-amber-300 tabular-nums">
                  {liveDetail?.awayTeam?.score ?? selectedMatch.awayTeam?.score ?? "0"}
                </span>{" "}
                @ {selectedMatch.homeTeam?.name || "Home"}{" "}
                <span className="text-rose-300 tabular-nums">
                  {liveDetail?.homeTeam?.score ?? selectedMatch.homeTeam?.score ?? "0"}
                </span>
              </h3>
              {(liveDetail?.venue || selectedMatch.venue) && (
                <p className="text-xs text-zinc-400">
                  📍 {liveDetail?.venue || selectedMatch.venue}
                </p>
              )}
            </div>

            {onOpenMatchInArena && (
              <button
                type="button"
                onClick={() => onOpenMatchInArena(selectedMatch)}
                className={`self-start sm:self-center shrink-0 rounded-xl border border-white/25 bg-white/10 hover:bg-white/20 ${
                  largeButtons ? "px-4 py-2.5 text-sm" : "px-3.5 py-2 text-xs"
                } font-black text-white cursor-pointer`}
              >
                📺 Watch / Full Box Score →
              </button>
            )}
          </div>

          {/* Strictly Separated 5,500-Simulation Projection & Probability Panel */}
          <SportsSimulationPanel
            match={selectedMatch}
            liveDetail={liveDetail}
            appTheme={appTheme}
          />
        </div>
      )}
    </section>
  );
});