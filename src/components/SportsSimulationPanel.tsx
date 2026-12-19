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
  type SimulationModelId,
  type SimulationModelResult,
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
  const [activeModel, setActiveModel] = useState<SimulationModelId>("ensemble");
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
      setRerunToast("🎲 Running 5,000 Period + 5,000 Full Game + 3,500 MC Ensemble…");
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
            `✓ 13,500-Sim Ensemble Batch #${manualNonce + 1} complete at ${ts} (${res.awayAbbr} ${res.projectedAwayScore} – ${res.homeAbbr} ${res.projectedHomeScore})`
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

  // Safe fallback if reading a legacy pre-v6 cached object
  const activeView: SimulationModelResult | null = bundle
    ? activeModel === "period" && bundle.periodModel
      ? bundle.periodModel
      : activeModel === "fullgame" && bundle.fullGameModel
        ? bundle.fullGameModel
        : bundle.ensembleModel || {
            id: "ensemble",
            title: "Monte Carlo Ensemble (3,500)",
            shortLabel: "MC Ensemble (3.5K)",
            badgeLabel: "⚖️ 3,500 MC Ensemble",
            description: "Combined consensus simulation across period & full-game models.",
            runCount: bundle.simulationCount || 3500,
            awayWinPct: bundle.awayWinPct,
            homeWinPct: bundle.homeWinPct,
            tiePct: bundle.tiePct,
            awayWins: 0,
            homeWins: 0,
            ties: 0,
            projectedAwayScore: bundle.projectedAwayScore,
            projectedHomeScore: bundle.projectedHomeScore,
            projectedTotalPoints: bundle.projectedTotalPoints,
            projectedMargin: bundle.projectedMargin,
            projectedWinnerSide: bundle.projectedWinnerSide,
            projectedWinnerName: bundle.projectedWinnerName,
            projectedWinnerAbbr: bundle.projectedWinnerAbbr,
            closeGameProbabilityPct: bundle.closeGameProbabilityPct,
            overtimeProbabilityPct: bundle.overtimeProbabilityPct,
            confidenceLabel: bundle.confidenceLabel,
            runs: bundle.runs,
            analystNote: bundle.analystSummary,
          }
    : null;

  const periodUnitPlural = bundle?.periodUnitPlural || "Periods";
  const agreement = bundle?.ensembleComparison;

  return (
    <section
      aria-label="3-Model Sports Simulation and Monte Carlo Ensemble Projection"
      data-theme={appTheme}
      className={`rabtv-sim-root mt-4 pt-4 border-t-2 border-dashed ${borderTone} space-y-4 text-left`}
    >
      {/* HEADER BANNER: 5,000 Period + 5,000 Full Game -> 3,500 Monte Carlo Ensemble */}
      <div className="rabtv-sim-card p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center flex-wrap gap-2">
            <span
              className={`text-[11px] font-black uppercase tracking-wider ${accentText}`}
            >
              🎲 3-Model Sim Engine (13,500 Runs)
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
            5,000 {periodUnitPlural} Sims + 5,000 Full-Game Sims → 3,500 Monte Carlo Ensemble Sims combining both. Pick any simulation below.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleRerun}
          className="self-start sm:self-center shrink-0 rounded-xl border border-white/25 bg-white/12 hover:bg-white/22 px-3.5 py-2 text-xs font-black text-white cursor-pointer disabled:opacity-60 transition inline-flex items-center gap-1.5"
        >
          <span className={loading ? "inline-block animate-spin" : ""}>↻</span>
          <span>{loading ? "Simulating 13.5K…" : "Re-Run All 3 Sims"}</span>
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
            Running 5,000 {periodUnitPlural} + 5,000 Full-Game + 3,500 MC Ensemble…
          </p>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Checking season efficiency, home/away splits, rest days, active lineups, injury reports &amp; team news morale
          </p>
        </div>
      ) : bundle && activeView ? (
        <div className="space-y-4">
          {/* 3-SECTION MODEL SELECTOR + SIDE-BY-SIDE COMPARISON STRIP */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap px-0.5">
              <span className="text-[10.5px] font-black uppercase tracking-wider text-zinc-300">
                Select Which Simulation To View
              </span>
              {agreement && (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase border whitespace-nowrap ${
                    agreement.agreementLevel === "High Agreement"
                      ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                      : agreement.agreementLevel === "Split Models"
                        ? "bg-amber-500/25 border-amber-400/60 text-amber-200"
                        : "bg-cyan-500/20 border-cyan-400/50 text-cyan-200"
                  }`}
                >
                  {agreement.agreementLevel === "High Agreement"
                    ? "✓ Models Agree"
                    : agreement.agreementLevel === "Split Models"
                      ? "⚠ Split Models"
                      : "⚡ Moderate Spread"}
                </span>
              )}
            </div>

            <div
              className="grid grid-cols-1 sm:grid-cols-3 gap-2"
              role="tablist"
              aria-label="Choose Simulation Model"
            >
              {(
                [
                  bundle.ensembleModel,
                  bundle.periodModel,
                  bundle.fullGameModel,
                ].filter(Boolean) as SimulationModelResult[]
              ).map((m) => {
                const isSelected = activeView.id === m.id;
                const icon =
                  m.id === "ensemble" ? "⚖️" : m.id === "period" ? "⏱️" : "🏟️";
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setActiveModel(m.id)}
                    className={`w-full rounded-2xl border p-3 text-left transition cursor-pointer space-y-1.5 ${
                      isSelected
                        ? "rabtv-sim-subtab-btn--active ring-1 ring-white/30"
                        : "border-white/15 bg-black/75 hover:border-white/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[11px] font-black text-white truncate">
                        {icon} {m.shortLabel}
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[9.5px] font-black tabular-nums shrink-0 ${
                          isSelected
                            ? "bg-white/20 text-white"
                            : "bg-white/8 text-zinc-300"
                        }`}
                      >
                        {m.runCount.toLocaleString()}
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-2 tabular-nums">
                      <span className="text-sm sm:text-base font-black text-white">
                        {bundle.awayAbbr} {m.projectedAwayScore} – {bundle.homeAbbr}{" "}
                        {m.projectedHomeScore}
                      </span>
                      <span
                        className={`text-[11px] font-black shrink-0 ${
                          m.projectedWinnerSide === "away"
                            ? "text-amber-300"
                            : m.projectedWinnerSide === "home"
                              ? "text-rose-300"
                              : "text-zinc-300"
                        }`}
                      >
                        {m.projectedWinnerSide === "home"
                          ? `${bundle.homeAbbr} ${m.homeWinPct}%`
                          : m.projectedWinnerSide === "away"
                            ? `${bundle.awayAbbr} ${m.awayWinPct}%`
                            : "50 / 50"}
                      </span>
                    </div>

                    <p className="text-[10px] text-zinc-400 leading-snug line-clamp-1">
                      {m.id === "ensemble"
                        ? "Third-party consensus off both models"
                        : m.id === "period"
                          ? `Simulated ${periodUnitPlural.toLowerCase()} by ${periodUnitPlural.toLowerCase().slice(0, -1)} + shots`
                          : "Holistic full-game macro matchup"}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 1. ACTIVE SIMULATION HERO CARD (Clearly Labeled Which Model You Are Viewing!) */}
          <div className="rabtv-sim-card p-4 sm:p-5 space-y-4">
            {/* Active Model Banner */}
            <div className="flex items-center justify-between gap-2 flex-wrap pb-2.5 border-b border-white/12">
              <div className="min-w-0 space-y-0.5">
                <span className={`block text-xs font-black uppercase tracking-wider ${accentText}`}>
                  Viewing: {activeView.badgeLabel}
                </span>
                <p className="text-[11px] text-zinc-400 leading-snug">
                  {activeView.description}
                </p>
              </div>
              <span className="rounded-full border border-white/15 bg-white/8 px-2.5 py-0.5 text-[10px] font-extrabold text-zinc-200 whitespace-nowrap">
                {activeView.runCount.toLocaleString()} Runs
              </span>
            </div>

            {/* Win Probabilities + Averaged Final Score */}
            <div className="space-y-2.5">
              <div className="grid grid-cols-3 items-start gap-2">
                <div className="min-w-0 text-left space-y-0.5">
                  <span className="block text-[10px] font-bold uppercase tracking-wide text-zinc-400 truncate">
                    {bundle.awayAbbr} Win
                  </span>
                  <span className="block text-xl sm:text-2xl font-black text-amber-300 tabular-nums leading-none">
                    {activeView.awayWinPct}%
                  </span>
                  <span className="block text-[10px] text-zinc-400 truncate">
                    {bundle.awaySnapshot.overallRecord.split(",")[0]}
                  </span>
                </div>

                <div className="min-w-0 text-center space-y-0.5">
                  <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">
                    {activeView.shortLabel} Avg
                  </span>
                  <span className="block text-lg sm:text-2xl font-black text-white tabular-nums leading-tight">
                    {activeView.projectedAwayScore} – {activeView.projectedHomeScore}
                  </span>
                </div>

                <div className="min-w-0 text-right space-y-0.5">
                  <span className="block text-[10px] font-bold uppercase tracking-wide text-zinc-400 truncate">
                    {bundle.homeAbbr} Win
                  </span>
                  <span className="block text-xl sm:text-2xl font-black text-rose-300 tabular-nums leading-none">
                    {activeView.homeWinPct}%
                  </span>
                  <span className="block text-[10px] text-zinc-400 truncate">
                    {bundle.homeSnapshot.overallRecord.split(",")[0]}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-center flex-wrap gap-1.5">
                <span className="inline-block rounded-full border border-white/15 bg-white/8 px-3 py-0.5 text-[10px] font-extrabold text-zinc-200 whitespace-nowrap">
                  {activeView.confidenceLabel} • Avg Total {activeView.projectedTotalPoints}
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
                  style={{ width: `${activeView.awayWinPct}%` }}
                />
                {activeView.tiePct > 0 && (
                  <div
                    className="h-full bg-zinc-500 transition-all duration-500"
                    style={{ width: `${activeView.tiePct}%` }}
                  />
                )}
                <div
                  className="h-full bg-gradient-to-r from-rose-500 to-red-500 transition-all duration-500"
                  style={{ width: `${activeView.homeWinPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-300 flex-wrap">
                <span>
                  Projected Winner:{" "}
                  <strong className={accentText}>{activeView.projectedWinnerName}</strong>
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

            {/* 4 Clean Key Telemetry Cards */}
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
                  {activeView.closeGameProbabilityPct}% / {activeView.overtimeProbabilityPct}%
                </span>
              </div>
            </div>

            {/* Active Simulation Readout */}
            <p className="text-xs sm:text-[13px] text-zinc-200 leading-relaxed rounded-xl border border-white/10 bg-black/55 px-3.5 py-2.5">
              {activeView.analystNote}
            </p>
          </div>

          {/* 2. CLEAN ORGANIZED DETAIL SUB-TABS */}
          <div className="rabtv-sim-subtabs" role="tablist" aria-label="Simulation Details">
            {(
              [
                { id: "breakdown", label: `📊 ${periodUnitPlural} & Factors` },
                { id: "scorers", label: "🎯 Shots & Scorers" },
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

          {/* SUB-TAB 1: PERIOD-BY-PERIOD PROJECTION + PER-PERIOD SHOT LEADERS + FACTOR LEDGER */}
          {activeSubTab === "breakdown" && (
            <div className="space-y-4">
              {/* Period Scoring Table (From the 5,000 Period/Quarter Sim) */}
              <div className="rabtv-sim-card p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="text-xs font-black uppercase tracking-wider text-zinc-200">
                    ⏱️ 5,000-Run Scoring By {periodUnitPlural}
                  </h4>
                  <span className="text-[10px] text-zinc-400">
                    {periodUnitPlural} Total:{" "}
                    {bundle.periodModel
                      ? `${bundle.periodModel.projectedAwayScore}–${bundle.periodModel.projectedHomeScore} (${bundle.periodModel.projectedTotalPoints})`
                      : bundle.projectedTotalPoints}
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
                        <th className="py-2 pl-3 text-right font-black text-white">TOTAL</th>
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
                          {bundle.periodModel?.projectedAwayScore ?? bundle.projectedAwayScore}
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
                          {bundle.periodModel?.projectedHomeScore ?? bundle.projectedHomeScore}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Per-Period Projected Top Shot-Makers */}
                {bundle.periodProjections.some(
                  (p) => p.awayTopShotNote || p.homeTopShotNote
                ) && (
                  <div className="pt-2 border-t border-white/10 space-y-1.5">
                    <p className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
                      🎯 Projected Lead Scorer Per {periodUnitPlural.slice(0, -1)}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {bundle.periodProjections.map((p) => (
                        <div
                          key={`shots-${p.periodLabel}`}
                          className="rounded-lg border border-white/10 bg-black/50 px-2.5 py-1.5 text-[10.5px] flex items-center justify-between gap-2"
                        >
                          <span className="font-black text-zinc-300 shrink-0">
                            {p.periodLabel}:
                          </span>
                          <span className="truncate text-zinc-200">
                            <span className="text-amber-300">{p.awayTopShotNote || "—"}</span>
                            <span className="text-zinc-500 mx-1.5">|</span>
                            <span className="text-rose-300">{p.homeTopShotNote || "—"}</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Multi-Factor Edge Ledger */}
              <div className="rabtv-sim-card p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="text-xs font-black uppercase tracking-wider text-zinc-200">
                    ⚖️ Why The Models Lean This Way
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

          {/* SUB-TAB 2: ACTIVE GAME-DAY LINEUP & WHO MADE WHAT SHOTS / SCORERS */}
          {activeSubTab === "scorers" && (
            <div className="space-y-4">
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

              {/* Projected Top Scorers + Shot Totals */}
              <div className="rabtv-sim-card p-4 space-y-3">
                <div className="space-y-0.5">
                  <h4 className="text-xs font-black uppercase tracking-wider text-zinc-200">
                    🎯 Projected Scorers &amp; Shot Breakdown (Totaled Across {periodUnitPlural})
                  </h4>
                  <p className="text-[11px] text-zinc-400">
                    Excludes Out/IR players and shifts shot volume onto active starters when a teammate is out.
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
                        {pl.shotSummary && (
                          <p className="text-[10.5px] font-bold text-cyan-200">
                            {pl.shotSummary}
                          </p>
                        )}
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
                          {pl.projectedPoints} {bundle.scoringUnit}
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

          {/* SUB-TAB 4: 10 SAMPLE RUNS FROM THE CURRENTLY SELECTED SIMULATION MODEL */}
          {activeSubTab === "runs" && (
            <div className="rabtv-sim-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h4 className="text-xs font-black uppercase tracking-wider text-zinc-200">
                  🎲 10 Sample Runs — {activeView.title}
                </h4>
                <span className="text-[11px] text-zinc-400">
                  Averaged into {bundle.awayAbbr} {activeView.projectedAwayScore} –{" "}
                  {bundle.homeAbbr} {activeView.projectedHomeScore}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {activeView.runs.map((run) => (
                  <div
                    key={`${activeView.id}-run-${run.runNumber}`}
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