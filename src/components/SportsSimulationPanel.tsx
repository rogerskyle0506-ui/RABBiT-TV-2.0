// src/components/SportsSimulationPanel.tsx
import React, { useEffect, useState, useCallback, memo } from "react";
import { type AppTheme, getClockFormat, formatAppTime } from "@/lib/settings";
import type {
  LiveSportMatch,
  MatchLiveStatsDetail,
} from "@/lib/sports-hub";
import {
  runTenGameSimulations,
  type GameSimulationBundle,
} from "@/lib/sports-simulator";

export interface SportsSimulationPanelProps {
  match: LiveSportMatch;
  liveDetail?: MatchLiveStatsDetail | null;
  appTheme?: AppTheme;
}

type SimSubTab = "breakdown" | "scorers" | "health" | "runs";

export const SportsSimulationPanel = memo(function SportsSimulationPanel({
  match,
  liveDetail,
  appTheme = "violet",
}: SportsSimulationPanelProps) {
  const [bundle, setBundle] = useState<GameSimulationBundle | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [activeSubTab, setActiveSubTab] = useState<SimSubTab>("breakdown");
  const [manualNonce, setManualNonce] = useState<number>(0);
  const [rerunToast, setRerunToast] = useState<string | null>(null);

  const latestPlay = liveDetail?.plays?.[liveDetail.plays.length - 1];
  const liveScoreKey = `${liveDetail?.state || match.state}:${
    liveDetail?.awayTeam?.score ?? match.awayTeam?.score ?? "0"
  }-${liveDetail?.homeTeam?.score ?? match.homeTeam?.score ?? "0"}:${
    liveDetail?.statusText || match.statusText || ""
  }:${liveDetail?.plays?.length || 0}:${latestPlay?.id || ""}`;

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const isManualRerun = manualNonce > 0;
    setLoading(true);
    if (isManualRerun) {
      setRerunToast("🎲 Running 5,500 fresh game simulations…");
    }

    const minSpinDelay = isManualRerun
      ? new Promise<void>((resolve) => window.setTimeout(resolve, 340))
      : Promise.resolve();

    void Promise.all([
      runTenGameSimulations({
        match,
        liveDetail,
        forceResimulate: isManualRerun,
        rerunNonce: manualNonce,
        signal: controller.signal,
      }),
      minSpinDelay,
    ])
      .then(([res]) => {
        if (!active || controller.signal.aborted) return;
        setBundle(res);
        if (isManualRerun) {
          const ts = formatAppTime(Date.now(), getClockFormat());
          setRerunToast(
            `✓ Fresh 5,500-Sim Batch #${manualNonce + 1} complete at ${ts} (${res.awayAbbr} ${res.projectedAwayScore} – ${res.homeAbbr} ${res.projectedHomeScore})`
          );
        }
      })
      .catch(() => {
        if (active && isManualRerun) {
          setRerunToast("Could not refresh simulations — try again.");
        }
      })
      .finally(() => {
        if (active && !controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [match.id, liveScoreKey, manualNonce]);

  const handleRerun = useCallback(() => {
    setManualNonce((n) => n + 1);
  }, []);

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

  const borderTone =
    appTheme === "red"
      ? "border-red-500/35"
      : appTheme === "emerald"
        ? "border-emerald-500/35"
        : appTheme === "amber"
          ? "border-amber-500/35"
          : appTheme === "cyan"
            ? "border-cyan-500/35"
            : appTheme === "midnight"
              ? "border-sky-500/35"
              : "border-violet-500/35";

  return (
    <section
      aria-label="5,500-Simulation Win Probability and Game Projection"
      data-theme={appTheme}
      className={`rabtv-sim-root mt-6 pt-5 border-t-2 border-dashed ${borderTone} space-y-4 text-left`}
    >
      {/* STRICT SEPARATION BANNER: Live Truth Above vs. Simulation Model Below */}
      <div className="rabtv-sim-card p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center flex-wrap gap-2">
            <span
              className={`text-[11px] font-black uppercase tracking-wider ${accentText}`}
            >
              🎲 5,500-Sim Projection &amp; Probability
            </span>
            {bundle && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase border whitespace-nowrap ${
                  bundle.mode === "live_updated"
                    ? "bg-red-500/20 border-red-400/50 text-red-200"
                    : bundle.mode === "postgame_recap"
                      ? "bg-zinc-800 border-white/20 text-zinc-300"
                      : "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                }`}
              >
                {bundle.mode === "live_updated"
                  ? "🔴 Live Recalculating"
                  : bundle.mode === "postgame_recap"
                    ? "🏁 Final Recap"
                    : "🔒 Pre-Game Locked"}
              </span>
            )}
          </div>
          <p className="text-[11px] text-zinc-400 leading-snug">
            Separated from live scoreboard truth above — averaged across 5,500 Monte Carlo simulations (updates automatically on scores &amp; major plays).
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleRerun}
          className="self-start sm:self-center shrink-0 rounded-xl border border-white/25 bg-white/12 hover:bg-white/22 px-3.5 py-2 text-xs font-black text-white cursor-pointer disabled:opacity-60 transition inline-flex items-center gap-1.5"
        >
          <span className={loading ? "inline-block animate-spin" : ""}>↻</span>
          <span>{loading ? "Simulating 5,500x…" : "Re-Run 5,500 Sims"}</span>
        </button>
      </div>

      {rerunToast && (
        <div
          role="status"
          aria-live="polite"
          className={`rounded-xl border px-3.5 py-2 text-xs font-black transition ${
            loading
              ? "border-amber-400/45 bg-amber-950/55 text-amber-200 animate-pulse"
              : "border-emerald-400/50 bg-emerald-950/60 text-emerald-200"
          }`}
        >
          {rerunToast}
        </div>
      )}

      {loading && !bundle ? (
        <div className="rabtv-sim-card p-6 text-center space-y-2 animate-pulse">
          <p className={`text-xs font-black uppercase tracking-wider ${accentText}`}>
            Running 5,500 Mathematical Game Simulations…
          </p>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Checking season efficiency, home/away splits, rest days, rosters, injury reports &amp; team news morale
          </p>
        </div>
      ) : bundle ? (
        <div className="space-y-4">
          {/* 1. ALWAYS-VISIBLE HERO CONSENSUS CARD (Spacious, Uncrowded on 360px Phones!) */}
          <div className="rabtv-sim-card p-4 sm:p-5 space-y-4">
            {/* Win Probabilities + Averaged Final Score (Zero Overlap Even With Long NHL Records!) */}
            <div className="space-y-2.5">
              <div className="grid grid-cols-3 items-start gap-2">
                <div className="min-w-0 text-left space-y-0.5">
                  <span className="block text-[10px] font-bold uppercase tracking-wide text-zinc-400 truncate">
                    {bundle.awayAbbr} Win
                  </span>
                  <span className="block text-xl sm:text-2xl font-black text-amber-300 tabular-nums leading-none">
                    {bundle.awayWinPct}%
                  </span>
                  <span className="block text-[10px] text-zinc-400 truncate">
                    {bundle.awaySnapshot.overallRecord.split(",")[0]}
                  </span>
                </div>

                <div className="min-w-0 text-center space-y-0.5">
                  <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">
                    5,500-Sim Avg
                  </span>
                  <span className="block text-lg sm:text-2xl font-black text-white tabular-nums leading-tight">
                    {bundle.projectedAwayScore} – {bundle.projectedHomeScore}
                  </span>
                </div>

                <div className="min-w-0 text-right space-y-0.5">
                  <span className="block text-[10px] font-bold uppercase tracking-wide text-zinc-400 truncate">
                    {bundle.homeAbbr} Win
                  </span>
                  <span className="block text-xl sm:text-2xl font-black text-rose-300 tabular-nums leading-none">
                    {bundle.homeWinPct}%
                  </span>
                  <span className="block text-[10px] text-zinc-400 truncate">
                    {bundle.homeSnapshot.overallRecord.split(",")[0]}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-center flex-wrap gap-1.5">
                <span className="inline-block rounded-full border border-white/15 bg-white/8 px-3 py-0.5 text-[10px] font-extrabold text-zinc-200 whitespace-nowrap">
                  {bundle.confidenceLabel} • Avg Total {bundle.projectedTotalPoints}
                </span>
                {bundle.marketContext.weather && (
                  <span className="inline-block rounded-full border border-cyan-400/35 bg-cyan-950/50 px-2.5 py-0.5 text-[10px] font-bold text-cyan-200 whitespace-nowrap">
                    🌦️ {bundle.marketContext.weather.displayLabel}
                  </span>
                )}
                {bundle.accuracyLedger.gradedGames > 0 && (
                  <span className="inline-block rounded-full border border-emerald-400/35 bg-emerald-950/50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200 whitespace-nowrap">
                    ✓ Model Track Record: {bundle.accuracyLedger.hitRatePct}% ({bundle.accuracyLedger.winnerHits}/{bundle.accuracyLedger.gradedGames})
                  </span>
                )}
              </div>
            </div>

            {/* Dual Split Win-Probability Progress Bar */}
            <div className="space-y-1.5">
              <div className="h-3 w-full rounded-full bg-zinc-900 overflow-hidden flex border border-white/15">
                <div
                  className="h-full bg-gradient-to-r from-amber-500 to-orange-400 transition-all duration-500"
                  style={{ width: `${bundle.awayWinPct}%` }}
                />
                {bundle.tiePct > 0 && (
                  <div
                    className="h-full bg-zinc-500 transition-all duration-500"
                    style={{ width: `${bundle.tiePct}%` }}
                  />
                )}
                <div
                  className="h-full bg-gradient-to-r from-rose-500 to-red-500 transition-all duration-500"
                  style={{ width: `${bundle.homeWinPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-300 flex-wrap">
                <span>
                  Projected Winner:{" "}
                  <strong className={accentText}>{bundle.projectedWinnerName}</strong>
                </span>
                {bundle.marketContext.spreadLabel && (
                  <span className="text-[10.5px] text-zinc-400">
                    Market: <strong className="text-zinc-200">{bundle.marketContext.spreadLabel}</strong>
                    {bundle.marketContext.overUnder
                      ? ` • O/U ${bundle.marketContext.overUnder}`
                      : ""}
                  </span>
                )}
              </div>
            </div>

            {/* 4 Clean Key Telemetry Cards (2x2 on Portrait, 4-col on sm+) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl border border-white/10 bg-white/5 p-2.5 space-y-0.5 min-w-0">
                <span className="block text-[10px] font-bold uppercase text-zinc-400">
                  ⏱ Est. Length
                </span>
                <span className="block text-xs sm:text-sm font-black text-white tabular-nums">
                  ~{bundle.estimatedTotalMinutes} mins
                </span>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/5 p-2.5 space-y-0.5 min-w-0">
                <span className="block text-[10px] font-bold uppercase text-zinc-400">
                  🕒 Est. Finish
                </span>
                <span className="block text-xs sm:text-sm font-black text-emerald-300 tabular-nums">
                  {bundle.estimatedFinishTimeLabel}
                </span>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/5 p-2.5 space-y-0.5 min-w-0">
                <span className="block text-[10px] font-bold uppercase text-zinc-400">
                  🚩 {bundle.penaltyCardLabel || "Avg Penalties"}
                </span>
                <span className="block text-xs sm:text-sm font-black text-white tabular-nums truncate">
                  {bundle.awayAbbr} {bundle.projectedAwayPenalties} • {bundle.homeAbbr}{" "}
                  {bundle.projectedHomePenalties}
                </span>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/5 p-2.5 space-y-0.5 min-w-0">
                <span className="block text-[10px] font-bold uppercase text-zinc-400">
                  🔥 Close / OT
                </span>
                <span className="block text-xs sm:text-sm font-black text-amber-200 tabular-nums">
                  {bundle.closeGameProbabilityPct}% / {bundle.overtimeProbabilityPct}%
                </span>
              </div>
            </div>

            {/* Analyst Synthesis Readout */}
            <p className="text-xs sm:text-[13px] text-zinc-200 leading-relaxed rounded-xl border border-white/10 bg-black/55 px-3.5 py-2.5">
              {bundle.analystSummary}
            </p>
          </div>

          {/* 2. CLEAN ORGANIZED SUB-TABS (Zero Bunching, Zero Truncated Labels!) */}
          <div className="rabtv-sim-subtabs" role="tablist" aria-label="Simulation Details">
            {(
              [
                { id: "breakdown", label: "📊 Breakdown" },
                { id: "scorers", label: `🎯 Lineup & Scorers` },
                { id: "health", label: `🩺 Health (${bundle.injuries.length})` },
                { id: "runs", label: "🎲 10 Sample Runs" },
              ] as Array<{ id: SimSubTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeSubTab === tab.id}
                onClick={() => setActiveSubTab(tab.id)}
                className={`rabtv-sim-subtab-btn cursor-pointer ${
                  activeSubTab === tab.id ? "rabtv-sim-subtab-btn--active" : ""
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* SUB-TAB 1: PERIOD-BY-PERIOD PROJECTION + MULTI-FACTOR EDGE LEDGER */}
          {activeSubTab === "breakdown" && (
            <div className="space-y-4">
              {/* Period Scoring Table */}
              <div className="rabtv-sim-card p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="text-xs font-black uppercase tracking-wider text-zinc-200">
                    📊 Projected Scoring Per Round / Period
                  </h4>
                  <span className="text-[10px] text-zinc-400">
                    Total Avg: {bundle.projectedTotalPoints}
                  </span>
                </div>
                <div className="rabtv-sim-table-scroll">
                  <table className="rabtv-sim-table text-xs text-left">
                    <thead>
                      <tr className="border-b border-white/15 text-[10px] uppercase text-zinc-400">
                        <th className="py-2 pr-3 font-black">Team</th>
                        {bundle.periodProjections.map((p) => (
                          <th key={p.periodLabel} className="py-2 px-2 text-center font-black">
                            {p.periodLabel}
                            {p.isActualLiveOrFinal ? " ✓" : ""}
                          </th>
                        ))}
                        <th className="py-2 pl-3 text-right font-black text-white">AVG</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10 tabular-nums">
                      <tr>
                        <td className="py-2 pr-3 font-black text-amber-300">
                          {bundle.awayAbbr}
                        </td>
                        {bundle.periodProjections.map((p) => (
                          <td
                            key={`a-${p.periodLabel}`}
                            className="py-2 px-2 text-center text-zinc-200"
                          >
                            {p.awayAvg}
                          </td>
                        ))}
                        <td className="py-2 pl-3 text-right font-black text-white">
                          {bundle.projectedAwayScore}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2 pr-3 font-black text-rose-300">
                          {bundle.homeAbbr}
                        </td>
                        {bundle.periodProjections.map((p) => (
                          <td
                            key={`h-${p.periodLabel}`}
                            className="py-2 px-2 text-center text-zinc-200"
                          >
                            {p.homeAvg}
                          </td>
                        ))}
                        <td className="py-2 pl-3 text-right font-black text-white">
                          {bundle.projectedHomeScore}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Multi-Factor Edge Ledger */}
              <div className="rabtv-sim-card p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="text-xs font-black uppercase tracking-wider text-zinc-200">
                    ⚖️ Why The Model Leans This Way
                  </h4>
                  {bundle.marketContext.headToHeadSummary && (
                    <span className="text-[10.5px] font-bold text-zinc-300">
                      {bundle.marketContext.headToHeadSummary}
                    </span>
                  )}
                </div>

                <div className="space-y-2.5">
                  {bundle.factorLedger.map((f) => (
                    <div
                      key={f.id}
                      className="rounded-xl border border-white/10 bg-white/5 p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs font-black text-white">
                          {f.icon} {f.label}
                        </span>
                        <span
                          className={`rounded-lg px-2 py-0.5 text-[10px] font-black uppercase whitespace-nowrap ${
                            f.edgeSide === "away"
                              ? "bg-amber-500/20 text-amber-200 border border-amber-400/40"
                              : f.edgeSide === "home"
                                ? "bg-rose-500/20 text-rose-200 border border-rose-400/40"
                                : "bg-zinc-800 text-zinc-300 border border-white/15"
                          }`}
                        >
                          {f.edgeSummary}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px] text-zinc-300">
                        <div className="min-w-0">
                          <span className="font-bold text-amber-300 mr-1">
                            {bundle.awayAbbr}:
                          </span>
                          <span className="break-words">{f.awayDetail}</span>
                        </div>
                        <div className="min-w-0 text-right">
                          <span className="font-bold text-rose-300 mr-1">
                            {bundle.homeAbbr}:
                          </span>
                          <span className="break-words">{f.homeDetail}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* SUB-TAB 2: ACTIVE GAME-DAY LINEUP & PROJECTED TOP SCORERS */}
          {activeSubTab === "scorers" && (
            <div className="space-y-4">
              {/* Active Game-Day Starting Lineups (Proves we simulate ONLY active starters + rotation!) */}
              <div className="rabtv-sim-card p-4 space-y-3">
                <div className="space-y-0.5">
                  <h4 className="text-xs font-black uppercase tracking-wider text-zinc-200">
                    📋 Active Game-Day Lineups Simulated
                  </h4>
                  <p className="text-[11px] text-zinc-400 leading-snug">
                    Simulates only confirmed starters &amp; key rotation (deep bench excluded except for low-probability injury subs).
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[bundle.awayLineup, bundle.homeLineup].map((lu) => (
                    <div
                      key={lu.teamSide}
                      className="rounded-xl border border-white/10 bg-white/5 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span
                          className={`text-xs font-black ${
                            lu.teamSide === "away" ? "text-amber-300" : "text-rose-300"
                          }`}
                        >
                          {lu.teamAbbr} ({lu.activeRotationSize}-Man Rotation)
                        </span>
                        <span className="rounded-full border border-white/15 bg-black/60 px-2 py-0.5 text-[9.5px] font-bold text-zinc-300">
                          {lu.sourceLabel}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {lu.starters.map((st, idx) => (
                          <span
                            key={`${lu.teamSide}-st-${idx}`}
                            className="rounded-lg border border-white/12 bg-black/65 px-2 py-1 text-[10.5px] font-bold text-zinc-100"
                          >
                            {st.name}{" "}
                            <span className="text-zinc-400 font-normal">
                              ({st.position})
                            </span>
                          </span>
                        ))}
                      </div>

                      {lu.injuryReplacement && (
                        <p className="text-[10px] text-zinc-400 leading-snug">
                          Emergency injury sub:{" "}
                          <strong className="text-zinc-200">
                            {lu.injuryReplacement.name} ({lu.injuryReplacement.position})
                          </strong>
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Projected Top Scorers */}
              <div className="rabtv-sim-card p-4 space-y-3">
                <div className="space-y-0.5">
                  <h4 className="text-xs font-black uppercase tracking-wider text-zinc-200">
                    🎯 Top Projected Scorers &amp; Scoring Odds
                  </h4>
                  <p className="text-[11px] text-zinc-400">
                    Excludes Out/IR players and shifts usage onto active starters when a teammate is out.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {bundle.topProjectedScorers.map((pl) => (
                    <div
                      key={`${pl.teamSide}-${pl.playerName}`}
                      className="rounded-xl border border-white/10 bg-white/5 p-3 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="text-xs sm:text-sm font-black text-white leading-snug break-words">
                          {pl.playerName}
                        </p>
                        <div className="flex items-center flex-wrap gap-1.5 text-[10px]">
                          <span
                            className={`font-black ${
                              pl.teamSide === "away" ? "text-amber-300" : "text-rose-300"
                            }`}
                          >
                            {pl.teamAbbr} • {pl.position}
                          </span>
                          <span className="text-zinc-400">• {pl.roleNote}</span>
                        </div>
                        <div className="flex items-center flex-wrap gap-1.5 text-[10px]">
                          <span
                            className={`rounded-md px-1.5 py-0.5 font-bold ${
                              pl.isStarter
                                ? "bg-white/12 text-white"
                                : "bg-zinc-800 text-zinc-300"
                            }`}
                          >
                            {pl.isStarter ? "STARTER" : "ROTATION"}
                          </span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 font-bold ${
                              pl.healthStatus === "Healthy"
                                ? "bg-emerald-500/15 text-emerald-300"
                                : "bg-amber-500/20 text-amber-200"
                            }`}
                          >
                            {pl.healthStatus}
                          </span>
                          {pl.usageBoosted && (
                            <span className="rounded-md bg-cyan-500/20 px-1.5 py-0.5 font-bold text-cyan-200">
                              ↑ Usage Boost
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-right shrink-0 tabular-nums space-y-0.5">
                        <span className={`block text-sm font-black ${accentText}`}>
                          {pl.projectedPoints}
                        </span>
                        <span className="block text-[10px] font-bold text-zinc-300 whitespace-nowrap">
                          {pl.scoreAnytimePct}% anytime
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* SUB-TAB 3: HEALTH / INJURIES & OFF-COURT NEWS MORALE */}
          {activeSubTab === "health" && (
            <div className="space-y-4">
              {/* Injury Report */}
              <div className="rabtv-sim-card p-4 space-y-3">
                <h4 className="text-xs font-black uppercase tracking-wider text-zinc-200">
                  🩺 Official Injury Report &amp; Availability Risk ({bundle.injuries.length})
                </h4>
                {bundle.injuries.length === 0 ? (
                  <p className="text-xs text-emerald-300 leading-relaxed">
                    ✓ No major injuries currently listed on the official pre-game report for either team.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {bundle.injuries.map((inj) => (
                      <div
                        key={inj.id}
                        className="rounded-xl border border-white/10 bg-white/5 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-xs font-black text-white break-words">
                            {inj.playerName}{" "}
                            <span className="text-[10.5px] font-bold text-zinc-400">
                              ({inj.teamAbbr} • {inj.position})
                            </span>
                          </p>
                          <p className="text-[11px] text-zinc-300 leading-snug break-words">
                            {inj.detail}
                          </p>
                        </div>
                        <span
                          className={`self-start sm:self-center shrink-0 rounded-lg px-2.5 py-1 text-[10px] font-black uppercase whitespace-nowrap ${
                            inj.inGameRiskPct >= 80
                              ? "bg-red-500/25 text-red-200 border border-red-400/40"
                              : "bg-amber-500/20 text-amber-200 border border-amber-400/40"
                          }`}
                        >
                          {inj.status} • {inj.inGameRiskPct}% Risk
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Team News, Rest Fatigue & Morale Sentiment */}
              <div className="rabtv-sim-card p-4 space-y-3">
                <div className="space-y-0.5">
                  <h4 className="text-xs font-black uppercase tracking-wider text-zinc-200">
                    📰 Team News, Schedule Fatigue &amp; Morale Sentiment
                  </h4>
                  <p className="text-[11px] text-zinc-400">
                    Parsed from recent public sports headlines (personal/family leave, returns, suspensions, road fatigue &amp; momentum).
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[bundle.awayMorale, bundle.homeMorale].map((m) => (
                    <div
                      key={m.teamSide}
                      className="rounded-xl border border-white/10 bg-white/5 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-white">
                          {m.teamAbbr} • {m.moodLabel}
                        </span>
                        <span
                          className={`text-xs font-black tabular-nums shrink-0 ${
                            m.moraleScore > 0
                              ? "text-emerald-300"
                              : m.moraleScore < 0
                                ? "text-amber-300"
                                : "text-zinc-400"
                          }`}
                        >
                          {m.moraleScore > 0 ? `+${m.moraleScore}` : m.moraleScore}
                        </span>
                      </div>
                      {m.detectedFactors.length > 0 ? (
                        <ul className="space-y-1.5">
                          {m.detectedFactors.map((f, idx) => (
                            <li
                              key={idx}
                              className="text-[11px] text-zinc-300 leading-snug break-words"
                            >
                              • {f.headline}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-[11px] text-zinc-400 leading-snug">
                          No major off-court, family, or locker-room disruptions detected in recent team news.
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* SUB-TAB 4: ALL 10 INDIVIDUAL SIMULATION RUNS (#1 – #10) */}
          {activeSubTab === "runs" && (
            <div className="rabtv-sim-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h4 className="text-xs font-black uppercase tracking-wider text-zinc-200">
                  🎲 10 Sample Runs (Out of 5,500 Simulated)
                </h4>
                <span className="text-[11px] text-zinc-400">
                  Averaged into {bundle.awayAbbr} {bundle.projectedAwayScore} –{" "}
                  {bundle.homeAbbr} {bundle.projectedHomeScore}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {bundle.runs.map((run) => (
                  <div
                    key={run.runNumber}
                    className="rounded-xl border border-white/10 bg-white/5 p-3 flex items-start justify-between gap-2.5"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs sm:text-sm font-black text-white tabular-nums">
                        Sim #{run.runNumber}: {bundle.awayAbbr} {run.awayScore} –{" "}
                        {bundle.homeAbbr} {run.homeScore}
                        {run.overtime ? " (OT)" : ""}
                      </p>
                      <p className="text-[11px] text-zinc-300 leading-snug break-words">
                        Game High: {run.topScorerLabel} • {run.totalPenalties} total{" "}
                        {bundle.penaltyUnit || "penalties"}
                      </p>
                      {run.injuryEventNote && (
                        <p className="text-[10.5px] font-semibold text-amber-300 leading-snug break-words">
                          ⚠ {run.injuryEventNote}
                        </p>
                      )}
                    </div>
                    <span
                      className={`shrink-0 rounded-lg px-2 py-1 text-[10px] font-black uppercase ${
                        run.winnerSide === "away"
                          ? "bg-amber-500/20 text-amber-200 border border-amber-400/35"
                          : run.winnerSide === "home"
                            ? "bg-rose-500/20 text-rose-200 border border-rose-400/35"
                            : "bg-zinc-700 text-zinc-200"
                      }`}
                    >
                      {run.winnerAbbr}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
});