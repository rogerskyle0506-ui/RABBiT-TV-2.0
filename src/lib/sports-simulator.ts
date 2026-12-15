// src/lib/sports-simulator.ts
/**
 * ============================================================================
 * RABBiT TV — EXTENSIVE 10-RUN MONTE CARLO SPORTS SIMULATION & PROBABILITY ENGINE
 * ============================================================================
 * Strictly separated from verified live scoreboard truth:
 *
 * 1. Deep Multi-Endpoint Live Data Ingestion (100% Free Public ESPN Endpoints):
 *    - Game Summary (`summary?event={id}`): live box scores, linescores, team
 *      efficiency, leaders, official injury reports, venue/altitude/dome,
 *      officials/referees, season series (H2H), ESPN predictor & winprobability,
 *      and market consensus lines (`pickcenter`, `againstTheSpread`).
 *    - Full Season Team Statistics (`/teams/{id}/statistics`): true season PPG,
 *      Points Against, Pace / Shots / Possessions, FG%, 3PT%, FT%, Rebounds,
 *      Assists, Turnovers, Power Play % / PK % (NHL), Yards/Play (NFL),
 *      ERA/OPS (MLB), and Penalties/Fouls per game.
 *    - Team Schedule & Rest/Fatigue Engine (`/teams/{id}/schedule`): exact days
 *      of rest since last game (detects Back-to-Back 0-day fatigue, 3-in-4
 *      road grind, or extra rest), road-trip stretch, and Last-5 / Last-10
 *      scoring margin & form!
 *    - Active Roster (`/teams/{id}/roster`) + Season Leaders: real players for
 *      pre-game & in-game scorer projections with injury usage redistribution.
 *    - Team News Sentiment (`/news?team={id}`): scans recent published sports
 *      news for family/personal leave, bereavement, suspensions, trade rumors,
 *      locker-room friction, fatigue, or star returns & hot-streak momentum.
 *
 * 2. Sport-Calibrated 10-Run Mathematical Monte Carlo Simulation:
 *    - Basketball (NBA/NCAAB/WNBA): pace × offensive/defensive rating + 3PT
 *      variance + foul/free-throw bonus + blowout starter minutes adjustment.
 *    - Hockey (NHL): shot-volume × save-% + penalty-driven Power Play goals.
 *    - Football (NFL/CFB): discrete drive scoring clustering on 3s & 7s +
 *      turnover & penalty yardage impact.
 *    - Baseball (MLB): inning-by-inning Poisson runs + pitching/bullpen factor.
 *    - Soccer (EPL/UCL/MLS): half-by-half Poisson xG with realistic draw odds.
 *
 * 3. Pre-Game Lock vs. Live Auto-Recalculation:
 *    - Pre-Game (`upcoming`): Simulates 10 times ONCE and locks the readout in
 *      sessionStorage (re-runs automatically only if injury report changes or
 *      user taps Re-Run) so numbers never jitter randomly on reopen.
 *    - In-Game (`live`): Anchors finished periods to real live scores and
 *      re-simulates the remaining clock 10 times on every score/clock/play update.
 */

import {
  getClockFormat,
  formatAppTime,
  getHardwareLimits,
} from "@/lib/settings";
import type {
  LiveSportCategoryId,
  LiveSportMatch,
  MatchLiveStatsDetail,
} from "@/lib/sports-hub";

export interface TeamSplitSnapshot {
  teamId?: string;
  teamName: string;
  abbreviation: string;
  badgeUrl?: string;
  overallRecord: string;
  homeAwaySplitRecord: string;
  streak: string;
  lastTen: string;
  lastFiveRecord: string;
  recentAvgMargin: number;
  restDays: number | null; // 0 = back-to-back, 1 = normal, 2+ = rested
  isBackToBack: boolean;
  roadTripGames: number;
  ppg: number;
  pointsAgainst: number;
  fgPct: number;
  threePtPct: number;
  ftPct: number;
  reboundsOrShots: number;
  turnoversPerGame: number;
  penaltiesPerGame: number;
  paceIndex: number; // ~1.0 league avg
  atsRecord?: string;
}

export interface PlayerInjuryItem {
  id: string;
  playerName: string;
  position: string;
  teamSide: "away" | "home";
  teamAbbr: string;
  status: string;
  detail: string;
  impactWeight: number; // 0..1 severity
  inGameRiskPct: number; // 0..95 probability of sitting or exiting early
}

export interface TeamMoraleSignal {
  teamSide: "away" | "home";
  teamName: string;
  teamAbbr: string;
  moraleScore: number; // -10 to +10
  moodLabel: string;
  detectedFactors: Array<{
    category:
      | "family_personal"
      | "roster_return"
      | "locker_room"
      | "momentum"
      | "fatigue";
    headline: string;
    impact: number;
  }>;
}

export interface SimulationFactorEdge {
  id: string;
  label: string;
  icon: string;
  awayDetail: string;
  homeDetail: string;
  edgeSide: "away" | "home" | "even";
  edgePoints: number; // positive magnitude in sport scoring units
  edgeSummary: string;
}

export interface MarketContextSnapshot {
  spreadLabel?: string;
  overUnder?: number;
  espnPredictorHomePct?: number;
  liveWinProbHomePct?: number;
  venueName?: string;
  isHighAltitude?: boolean;
  isIndoor?: boolean;
  headToHeadSummary?: string;
  officialsCount?: number;
}

export type LineupSourceKind =
  | "confirmed_lineup"
  | "depth_chart"
  | "active_roster";

export interface TeamLineupSnapshot {
  teamSide: "away" | "home";
  teamAbbr: string;
  source: LineupSourceKind;
  sourceLabel: string;
  activeRotationSize: number;
  starters: Array<{ name: string; position: string; status: string }>;
  injuryReplacement?: { name: string; position: string };
}

export interface ProjectedPlayerPerformance {
  playerName: string;
  teamSide: "away" | "home";
  teamAbbr: string;
  position: string;
  projectedPoints: number;
  scoreAnytimePct: number;
  healthStatus: string;
  roleNote: string;
  isStarter: boolean;
  usageBoosted?: boolean;
}

export interface PeriodProjectionRow {
  periodLabel: string;
  awayAvg: number;
  homeAvg: number;
  isActualLiveOrFinal: boolean;
}

export interface SingleSimulationRun {
  runNumber: number;
  awayScore: number;
  homeScore: number;
  winnerSide: "away" | "home" | "tie";
  winnerAbbr: string;
  overtime: boolean;
  totalPenalties: number;
  topScorerLabel: string;
  injuryEventNote?: string;
}

export interface GameSimulationBundle {
  eventId: string;
  mode: "pregame_locked" | "live_updated" | "postgame_recap";
  simulatedAt: number;
  stateFingerprint: string;
  simulationCount: 10;

  awayAbbr: string;
  homeAbbr: string;
  awayName: string;
  homeName: string;

  // Averaged 10-Simulation Core Outcome
  awayWinPct: number;
  homeWinPct: number;
  tiePct: number;
  projectedWinnerSide: "away" | "home" | "even";
  projectedWinnerName: string;
  projectedWinnerAbbr: string;
  projectedAwayScore: number;
  projectedHomeScore: number;
  projectedMargin: number;
  projectedTotalPoints: number;
  closeGameProbabilityPct: number; // likelihood of a 1-possession / 1-goal / close finish
  confidenceLabel: "High Consensus" | "Moderate Edge" | "Toss-Up / Volatile";

  // Deep Stat Snapshots, Active Game Lineups & Factor Ledger
  awaySnapshot: TeamSplitSnapshot;
  homeSnapshot: TeamSplitSnapshot;
  awayLineup: TeamLineupSnapshot;
  homeLineup: TeamLineupSnapshot;
  factorLedger: SimulationFactorEdge[];
  marketContext: MarketContextSnapshot;

  // Granular Breakdown
  periodProjections: PeriodProjectionRow[];
  topProjectedScorers: ProjectedPlayerPerformance[];
  projectedAwayPenalties: number;
  projectedHomePenalties: number;
  scoringUnit: string;
  penaltyUnit: string;
  penaltyCardLabel: string;
  overtimeProbabilityPct: number;

  // Health & Off-Court / News Morale
  injuries: PlayerInjuryItem[];
  awayMorale: TeamMoraleSignal;
  homeMorale: TeamMoraleSignal;

  // Game Length & Finish Time Estimate
  estimatedTotalMinutes: number;
  estimatedRemainingMinutes: number;
  estimatedFinishTimeLabel: string;

  // All 10 Individual Runs + Analytical Readout
  runs: SingleSimulationRun[];
  analystSummary: string;
}

interface RosterCandidate {
  id: string;
  name: string;
  position: string;
  jersey?: string;
  avgPoints: number;
  usageRank: number;
  isStarter: boolean;
  depthOrder: number; // 1 = starter, 2 = key rotation, 3 = emergency injury replacement
}

interface ScheduleFormInfo {
  restDays: number | null;
  isBackToBack: boolean;
  roadTripGames: number;
  lastFiveRecord: string;
  lastTenRecord: string;
  recentAvgMargin: number;
  recentAvgFor: number;
  recentAvgAgainst: number;
  h2hWins: number;
  h2hLosses: number;
  h2hAvgMargin: number;
}

const SIM_CACHE_PREFIX = "rabtv_sim10_v2_";
const ROSTER_CACHE_PREFIX = "rabtv_sim_roster_v2_";
const DEPTH_CACHE_PREFIX = "rabtv_sim_depth_v1_";
const NEWS_CACHE_PREFIX = "rabtv_sim_news_v2_";
const STATS_CACHE_PREFIX = "rabtv_sim_tstats_v2_";
const SCHED_CACHE_PREFIX = "rabtv_sim_sched_v2_";

const simMemoryCache = new Map<string, GameSimulationBundle>();
const rosterMemCache = new Map<string, { ts: number; players: RosterCandidate[] }>();
const depthMemCache = new Map<string, { ts: number; players: RosterCandidate[] }>();
const newsMemCache = new Map<string, { ts: number; articles: any[] }>();
const teamStatsMemCache = new Map<string, { ts: number; stats: Record<string, number> }>();
const scheduleMemCache = new Map<string, { ts: number; events: any[] }>();

const HIGH_ALTITUDE_VENUES_RE =
  /\b(ball arena|empower field|coors field|delta center|vivint|denver|salt lake city|utah|mexico city|estadio azteca)\b/i;

function setBounded<K, V>(map: Map<K, V>, k: K, v: V, max = 36): void {
  if (map.has(k)) map.delete(k);
  else if (map.size >= max) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(k, v);
}

/** Deterministic seeded PRNG (Mulberry32) so pre-game 10-run sims stay consistent */
function createSeededRng(seedStr: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleNormal(rng: () => number, mean: number, stdDev: number): number {
  const u1 = Math.max(1e-6, rng());
  const u2 = Math.max(1e-6, rng());
  const z = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  return mean + z * stdDev;
}

/** Knuth Poisson draw for realistic discrete low-scoring sports (NHL, MLB, Soccer) */
function samplePoisson(rng: () => number, lambda: number): number {
  const lam = Math.max(0.05, Math.min(20, lambda));
  const L = Math.exp(-lam);
  let k = 0;
  let p = 1.0;
  do {
    k++;
    p *= Math.max(1e-7, rng());
  } while (p > L && k < 25);
  return Math.max(0, k - 1);
}

/** Discrete football quarter scoring clustering naturally on 0, 3, 7, 10, 14 */
function sampleFootballPeriodPoints(rng: () => number, expectedPts: number): number {
  const drives = Math.max(1, Math.round(sampleNormal(rng, 2.75, 0.7)));
  const ptsPerDrive = expectedPts / 2.75;
  const tdProb = Math.max(0.05, Math.min(0.55, (ptsPerDrive * 0.68) / 7));
  const fgProb = Math.max(0.06, Math.min(0.40, (ptsPerDrive * 0.30) / 3));
  let pts = 0;
  for (let d = 0; d < drives; d++) {
    const roll = rng();
    if (roll < tdProb) {
      // Touchdown + extra point (94% XP, 4% 2-pt, 2% miss)
      const xpRoll = rng();
      pts += xpRoll < 0.94 ? 7 : xpRoll < 0.98 ? 8 : 6;
    } else if (roll < tdProb + fgProb) {
      pts += 3;
    } else if (roll > 0.994) {
      pts += 2; // rare safety
    }
  }
  return pts;
}

async function fetchJsonSafe<T>(
  url: string,
  timeoutMs = 6500,
  signal?: AbortSignal
): Promise<T | null> {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

function getSportDefaults(category: LiveSportCategoryId): {
  periods: number;
  periodPrefix: string;
  baseScorePerTeam: number;
  minScorePerTeam: number;
  maxScorePerTeam: number;
  periodSigma: number;
  basePenaltiesPerTeam: number;
  minPenPerTeam: number;
  maxPenPerTeam: number;
  baseDurationMin: number;
  minDurationMin: number;
  maxDurationMin: number;
  homeEdgePoints: number;
  closeMarginThreshold: number;
  scoringUnit: string;
  penaltyUnit: string;
  allowTie: boolean;
} {
  switch (category) {
    case "basketball":
      return {
        periods: 4,
        periodPrefix: "Q",
        baseScorePerTeam: 113.0,
        minScorePerTeam: 95,
        maxScorePerTeam: 132,
        periodSigma: 4.5,
        basePenaltiesPerTeam: 19.6,
        minPenPerTeam: 13,
        maxPenPerTeam: 27,
        baseDurationMin: 138,
        minDurationMin: 126,
        maxDurationMin: 172,
        homeEdgePoints: 2.5,
        closeMarginThreshold: 6,
        scoringUnit: "pts",
        penaltyUnit: "fouls",
        allowTie: false,
      };
    case "hockey":
      return {
        periods: 3,
        periodPrefix: "P",
        baseScorePerTeam: 3.05,
        minScorePerTeam: 1.8,
        maxScorePerTeam: 4.8,
        periodSigma: 0.95,
        basePenaltiesPerTeam: 3.6,
        minPenPerTeam: 1.8,
        maxPenPerTeam: 6.5,
        baseDurationMin: 152,
        minDurationMin: 140,
        maxDurationMin: 185,
        homeEdgePoints: 0.24,
        closeMarginThreshold: 1,
        scoringUnit: "goals",
        penaltyUnit: "penalties",
        allowTie: false,
      };
    case "american-football":
      return {
        periods: 4,
        periodPrefix: "Q",
        baseScorePerTeam: 22.8,
        minScorePerTeam: 12,
        maxScorePerTeam: 36,
        periodSigma: 5.2,
        basePenaltiesPerTeam: 6.2,
        minPenPerTeam: 3.0,
        maxPenPerTeam: 11.0,
        baseDurationMin: 192,
        minDurationMin: 178,
        maxDurationMin: 228,
        homeEdgePoints: 2.0,
        closeMarginThreshold: 7,
        scoringUnit: "pts",
        penaltyUnit: "flags",
        allowTie: false,
      };
    case "baseball":
      return {
        periods: 9,
        periodPrefix: "I",
        baseScorePerTeam: 4.45,
        minScorePerTeam: 2.5,
        maxScorePerTeam: 6.8,
        periodSigma: 0.85,
        basePenaltiesPerTeam: 1.2,
        minPenPerTeam: 0.3,
        maxPenPerTeam: 3.2,
        baseDurationMin: 162,
        minDurationMin: 142,
        maxDurationMin: 210,
        homeEdgePoints: 0.28,
        closeMarginThreshold: 2,
        scoringUnit: "runs",
        penaltyUnit: "errors",
        allowTie: false,
      };
    case "football":
      return {
        periods: 2,
        periodPrefix: "H",
        baseScorePerTeam: 1.38,
        minScorePerTeam: 0.6,
        maxScorePerTeam: 2.9,
        periodSigma: 0.80,
        basePenaltiesPerTeam: 11.4,
        minPenPerTeam: 6.0,
        maxPenPerTeam: 18.0,
        baseDurationMin: 116,
        minDurationMin: 108,
        maxDurationMin: 132,
        homeEdgePoints: 0.28,
        closeMarginThreshold: 1,
        scoringUnit: "goals",
        penaltyUnit: "fouls",
        allowTie: true,
      };
    default:
      return {
        periods: 4,
        periodPrefix: "P",
        baseScorePerTeam: 24,
        minScorePerTeam: 10,
        maxScorePerTeam: 45,
        periodSigma: 4.2,
        basePenaltiesPerTeam: 5,
        minPenPerTeam: 1,
        maxPenPerTeam: 12,
        baseDurationMin: 145,
        minDurationMin: 120,
        maxDurationMin: 190,
        homeEdgePoints: 1.0,
        closeMarginThreshold: 4,
        scoringUnit: "pts",
        penaltyUnit: "pens",
        allowTie: false,
      };
  }
}

function parseWinPctFromRecord(rec?: string): number {
  if (!rec) return 0.5;
  const parts = String(rec)
    .trim()
    .split("-")
    .map((x) => parseInt(x, 10))
    .filter((n) => Number.isFinite(n) && n >= 0);
  if (parts.length < 2) return 0.5;
  const w = parts[0];
  const l = parts[1];
  const ot = parts[2] || 0;
  const g = w + l + ot;
  if (gamesOrZero(g) <= 0) return 0.5;
  return (w + 0.5 * ot + 2.5) / (g + 5);
}

function gamesOrZero(g: number): number {
  return Number.isFinite(g) && g > 0 ? g : 0;
}

function parseStreakBonus(streak?: string): number {
  if (!streak) return 0;
  const m = String(streak).trim().toUpperCase().match(/^([WL])(\d+)$/);
  if (!m) return 0;
  const n = Math.min(8, parseInt(m[2], 10) || 0);
  return m[1] === "W" ? n * 0.011 : -n * 0.011;
}

/** Fetches full season team statistics (`/teams/{id}/statistics`, cached 30 min) */
async function fetchSeasonTeamStats(
  sport: string,
  league: string,
  teamId?: string,
  signal?: AbortSignal
): Promise<Record<string, number>> {
  if (!teamId) return {};
  const cacheKey = `${league}:${teamId}`;
  const mem = teamStatsMemCache.get(cacheKey);
  if (mem && Date.now() - mem.ts < 30 * 60 * 1000) return mem.stats;

  if (typeof window !== "undefined") {
    try {
      const raw = sessionStorage.getItem(`${STATS_CACHE_PREFIX}${cacheKey}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Date.now() - parsed.ts < 30 * 60 * 1000 && parsed.stats) {
          setBounded(teamStatsMemCache, cacheKey, parsed);
          return parsed.stats;
        }
      }
    } catch {
      // ignore
    }
  }

  const url = `https://site.api.espn.com/apis/site/v2/sports/${sport}/${league}/teams/${encodeURIComponent(
    teamId
  )}/statistics`;
  const data = await fetchJsonSafe<any>(url, 6000, signal);
  const flat: Record<string, number> = {};

  const walkCategories = (cats: any[]) => {
    for (const cat of cats) {
      const stats: any[] = Array.isArray(cat?.stats) ? cat.stats : [];
      for (const s of stats) {
        const nm = String(s?.name || "").toLowerCase();
        const abbr = String(s?.abbreviation || "").toLowerCase();
        const val =
          typeof s?.value === "number"
            ? s.value
            : parseFloat(String(s?.displayValue || "").replace(/[^0-9.-]/g, ""));
        if (Number.isFinite(val)) {
          if (nm && flat[nm] === undefined) flat[nm] = val;
          if (abbr && flat[abbr] === undefined) flat[abbr] = val;
        }
      }
    }
  };

  if (Array.isArray(data?.results?.stats?.categories)) {
    walkCategories(data.results.stats.categories);
  }
  if (Array.isArray(data?.splits?.categories)) {
    walkCategories(data.splits.categories);
  }

  setBounded(teamStatsMemCache, cacheKey, { ts: Date.now(), stats: flat });
  try {
    sessionStorage.setItem(
      `${STATS_CACHE_PREFIX}${cacheKey}`,
      JSON.stringify({ ts: Date.now(), stats: flat })
    );
  } catch {
    // ignore
  }
  return flat;
}

/** Fetches team season schedule to compute rest days, back-to-backs, road trips, recent margin & H2H */
async function fetchTeamScheduleEvents(
  sport: string,
  league: string,
  teamId?: string,
  signal?: AbortSignal
): Promise<any[]> {
  if (!teamId) return [];
  const cacheKey = `${league}:${teamId}`;
  const mem = scheduleMemCache.get(cacheKey);
  if (mem && Date.now() - mem.ts < 30 * 60 * 1000) return mem.events;

  if (typeof window !== "undefined") {
    try {
      const raw = sessionStorage.getItem(`${SCHED_CACHE_PREFIX}${cacheKey}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Date.now() - parsed.ts < 30 * 60 * 1000 && Array.isArray(parsed.events)) {
          setBounded(scheduleMemCache, cacheKey, parsed);
          return parsed.events;
        }
      }
    } catch {
      // ignore
    }
  }

  const url = `https://site.api.espn.com/apis/site/v2/sports/${sport}/${league}/teams/${encodeURIComponent(
    teamId
  )}/schedule`;
  const data = await fetchJsonSafe<any>(url, 6000, signal);
  const events: any[] = Array.isArray(data?.events) ? data.events : [];
  setBounded(scheduleMemCache, cacheKey, { ts: Date.now(), events });
  try {
    sessionStorage.setItem(
      `${SCHED_CACHE_PREFIX}${cacheKey}`,
      JSON.stringify({ ts: Date.now(), events: events.slice(-25) })
    );
  } catch {
    // ignore
  }
  return events;
}

function analyzeScheduleForm(
  events: any[],
  teamId: string | undefined,
  opponentTeamId: string | undefined,
  gameDateMs: number,
  currentEventId?: string
): ScheduleFormInfo {
  const anchorMs = gameDateMs > 0 ? gameDateMs : Date.now();
  const completed: Array<{
    dateMs: number;
    myScore: number;
    oppScore: number;
    oppId: string;
    isAway: boolean;
    won: boolean;
  }> = [];

  for (const ev of events) {
    if (!ev || String(ev.id) === String(currentEventId)) continue;
    const comp = Array.isArray(ev.competitions) ? ev.competitions[0] : null;
    if (!comp) continue;
    const st = String(comp.status?.type?.state || "").toLowerCase();
    if (st !== "post") continue;
    const dMs = Date.parse(comp.date || ev.date || "");
    if (!Number.isFinite(dMs) || dMs >= anchorMs) continue;

    const comps: any[] = Array.isArray(comp.competitors) ? comp.competitors : [];
    const me = comps.find((c) => String(c?.team?.id || c?.id) === String(teamId));
    const opp = comps.find((c) => String(c?.team?.id || c?.id) !== String(teamId));
    if (!me || !opp) continue;

    const myScore = parseFloat(String(me.score?.value ?? me.score ?? "0")) || 0;
    const oppScore = parseFloat(String(opp.score?.value ?? opp.score ?? "0")) || 0;
    completed.push({
      dateMs: dMs,
      myScore,
      oppScore,
      oppId: String(opp?.team?.id || opp?.id || ""),
      isAway: me.homeAway === "away",
      won: Boolean(me.winner) || myScore > oppScore,
    });
  }

  completed.sort((a, b) => a.dateMs - b.dateMs);
  const lastGame = completed[completed.length - 1];
  let restDays: number | null = null;
  if (lastGame) {
    const diffHours = (anchorMs - lastGame.dateMs) / (1000 * 60 * 60);
    // Under ~30 hours between games = Back-to-Back (0 full rest days)
    restDays = diffHours < 30 ? 0 : Math.min(7, Math.max(1, Math.floor((diffHours - 6) / 24)));
  }

  // Consecutive away games leading into tonight
  let roadTripGames = 0;
  for (let i = completed.length - 1; i >= 0; i--) {
    if (completed[i].isAway) roadTripGames++;
    else break;
  }

  const last5 = completed.slice(-5);
  const last10 = completed.slice(-10);
  const w5 = last5.filter((g) => g.won).length;
  const l5 = last5.length - w5;
  const w10 = last10.filter((g) => g.won).length;
  const l10 = last10.length - w10;

  const recentSample = last10.length > 0 ? last10 : last5;
  const recentAvgFor =
    recentSample.length > 0
      ? recentSample.reduce((s, g) => s + g.myScore, 0) / recentSample.length
      : 0;
  const recentAvgAgainst =
    recentSample.length > 0
      ? recentSample.reduce((s, g) => s + g.oppScore, 0) / recentSample.length
      : 0;
  const recentAvgMargin = Number((recentAvgFor - recentAvgAgainst).toFixed(1));

  // Head-to-head games vs tonight's opponent earlier this season
  const h2hGames = opponentTeamId
    ? completed.filter((g) => g.oppId === String(opponentTeamId))
    : [];
  const h2hWins = h2hGames.filter((g) => g.won).length;
  const h2hLosses = h2hGames.length - h2hWins;
  const h2hAvgMargin =
    h2hGames.length > 0
      ? h2hGames.reduce((s, g) => s + (g.myScore - g.oppScore), 0) / h2hGames.length
      : 0;

  return {
    restDays,
    isBackToBack: restDays === 0,
    roadTripGames,
    lastFiveRecord: last5.length > 0 ? `${w5}-${l5}` : "—",
    lastTenRecord: last10.length > 0 ? `${w10}-${l10}` : "—",
    recentAvgMargin,
    recentAvgFor,
    recentAvgAgainst,
    h2hWins,
    h2hLosses,
    h2hAvgMargin,
  };
}

function pickStat(
  seasonStats: Record<string, number>,
  boxStats: any[],
  keys: string[],
  fallback: number,
  minAllowed = 0.01,
  maxAllowed = 10000
): number {
  for (const k of keys) {
    const v = seasonStats[k];
    if (v !== undefined && Number.isFinite(v) && v >= minAllowed && v <= maxAllowed) {
      return v;
    }
  }
  for (const k of keys) {
    const hit = boxStats.find(
      (s) =>
        String(s?.name || "").toLowerCase() === k ||
        String(s?.abbreviation || "").toLowerCase() === k ||
        String(s?.label || "").toLowerCase() === k
    );
    if (hit) {
      const val = parseFloat(
        String(hit.displayValue ?? hit.value ?? "").replace(/[^0-9.-]/g, "")
      );
      if (Number.isFinite(val) && val >= minAllowed && val <= maxAllowed) {
        return val;
      }
    }
  }
  return fallback;
}

function extractMarketContext(
  match: LiveSportMatch,
  summaryJson: any,
  awayForm: ScheduleFormInfo
): MarketContextSnapshot {
  const pc = Array.isArray(summaryJson?.pickcenter) ? summaryJson.pickcenter[0] : null;
  const spreadLabel = pc?.details ? String(pc.details).trim() : undefined;
  const overUnderRaw = Number(pc?.overUnder);
  const overUnder =
    Number.isFinite(overUnderRaw) && overUnderRaw > 0 ? overUnderRaw : undefined;

  const predHomeRaw = parseFloat(
    String(summaryJson?.predictor?.homeTeam?.gameProjection ?? "")
  );
  const espnPredictorHomePct =
    Number.isFinite(predHomeRaw) && predHomeRaw > 0 && predHomeRaw < 100
      ? Math.round(predHomeRaw)
      : undefined;

  const wpArr: any[] = Array.isArray(summaryJson?.winprobability)
    ? summaryJson.winprobability
    : [];
  const lastWp = wpArr.length > 0 ? wpArr[wpArr.length - 1] : null;
  const liveWinProbHomePct =
    lastWp && typeof lastWp.homeWinPercentage === "number"
      ? Math.round(lastWp.homeWinPercentage * 100)
      : undefined;

  const venueObj = summaryJson?.gameInfo?.venue;
  const venueName = venueObj?.fullName
    ? [venueObj.fullName, venueObj.address?.city].filter(Boolean).join(" • ")
    : match.venue;
  const isHighAltitude = Boolean(venueName && HIGH_ALTITUDE_VENUES_RE.test(venueName));
  const isIndoor =
    typeof venueObj?.indoor === "boolean" ? venueObj.indoor : undefined;

  const seasonSeries = Array.isArray(summaryJson?.seasonseries)
    ? summaryJson.seasonseries[0]
    : null;
  let headToHeadSummary = seasonSeries?.summary
    ? String(seasonSeries.summary).trim()
    : undefined;
  if (!headToHeadSummary && awayForm.h2hWins + awayForm.h2hLosses > 0) {
    headToHeadSummary = `Season H2H: ${match.awayTeam?.abbreviation || "AWY"} ${awayForm.h2hWins}–${awayForm.h2hLosses}`;
  }

  const officialsCount = Array.isArray(summaryJson?.gameInfo?.officials)
    ? summaryJson.gameInfo.officials.length
    : undefined;

  return {
    spreadLabel,
    overUnder,
    espnPredictorHomePct,
    liveWinProbHomePct,
    venueName,
    isHighAltitude,
    isIndoor,
    headToHeadSummary,
    officialsCount,
  };
}

function extractTeamSnapshots(
  match: LiveSportMatch,
  summaryJson: any,
  awaySeasonStats: Record<string, number>,
  homeSeasonStats: Record<string, number>,
  awayForm: ScheduleFormInfo,
  homeForm: ScheduleFormInfo
): { away: TeamSplitSnapshot; home: TeamSplitSnapshot } {
  const defaults = getSportDefaults(
    (match.category as LiveSportCategoryId) || "basketball"
  );
  const headerComp = summaryJson?.header?.competitions?.[0];
  const competitors: any[] = Array.isArray(headerComp?.competitors)
    ? headerComp.competitors
    : [];
  const homeComp =
    competitors.find((c) => c.homeAway === "home") || competitors[0];
  const awayComp =
    competitors.find((c) => c.homeAway === "away") || competitors[1];

  const extractRecords = (comp: any, fallbackL10: string) => {
    const recs: any[] = Array.isArray(comp?.record) ? comp.record : [];
    const total =
      recs.find((r) => r.type === "total")?.displayValue ||
      comp?.records?.[0]?.summary ||
      "0-0";
    const homeSplit = recs.find((r) => r.type === "home")?.displayValue || "";
    const awaySplit =
      recs.find((r) => r.type === "road" || r.type === "away")?.displayValue || "";
    const l10 =
      recs.find((r) => r.type === "lastten" || r.type === "l10")?.displayValue ||
      (fallbackL10 !== "—" ? fallbackL10 : "5-5");
    const streak = recs.find((r) => r.type === "streak")?.displayValue || "";
    return { total, homeSplit, awaySplit, l10, streak };
  };

  const atsList: any[] = Array.isArray(summaryJson?.againstTheSpread)
    ? summaryJson.againstTheSpread
    : [];
  const findAts = (teamId: string) => {
    const hit = atsList.find((x) => String(x?.team?.id) === teamId);
    const rec = Array.isArray(hit?.records) ? hit.records[0] : null;
    if (rec && rec.wins !== undefined && rec.losses !== undefined) {
      return `${rec.wins}-${rec.losses}${rec.pushes ? `-${rec.pushes}` : ""} ATS`;
    }
    return undefined;
  };

  const boxTeams: any[] = Array.isArray(summaryJson?.boxscore?.teams)
    ? summaryJson.boxscore.teams
    : [];

  const awayId = String(awayComp?.id || awayComp?.team?.id || match.awayTeam?.id || "");
  const homeId = String(homeComp?.id || homeComp?.team?.id || match.homeTeam?.id || "");

  const awayBoxStats: any[] =
    boxTeams.find((b) => String(b?.team?.id) === awayId)?.statistics || [];
  const homeBoxStats: any[] =
    boxTeams.find((b) => String(b?.team?.id) === homeId)?.statistics || [];

  const awayRecs = extractRecords(awayComp, awayForm.lastTenRecord);
  const homeRecs = extractRecords(homeComp, homeForm.lastTenRecord);

  const buildSnap = (
    teamId: string,
    name: string,
    abbr: string,
    badgeUrl: string | undefined,
    recs: ReturnType<typeof extractRecords>,
    splitRec: string,
    form: ScheduleFormInfo,
    seasonStats: Record<string, number>,
    boxStats: any[]
  ): TeamSplitSnapshot => {
    const cat = (match.category as LiveSportCategoryId) || "basketball";
    const clampedRecentFor =
      form.recentAvgFor >= defaults.minScorePerTeam && form.recentAvgFor <= defaults.maxScorePerTeam
        ? form.recentAvgFor
        : defaults.baseScorePerTeam;
    const clampedRecentAgainst =
      form.recentAvgAgainst >= defaults.minScorePerTeam && form.recentAvgAgainst <= defaults.maxScorePerTeam
        ? form.recentAvgAgainst
        : defaults.baseScorePerTeam;

    const ppgKeys =
      cat === "hockey"
        ? ["avggoals", "goalsforpergame", "goalspergame"]
        : cat === "baseball"
          ? ["avgruns", "runspergame"]
          : cat === "football"
            ? ["avggoals", "goalspergame"]
            : ["avgpoints", "pointspergame", "ppg", "totalpointspergame"];

    const paKeys =
      cat === "hockey"
        ? ["avggoalsagainst", "goalsagainstaverage", "goalsagainstpergame", "gaa"]
        : cat === "baseball"
          ? ["era", "avgrunsagainst", "runsagainstpergame"]
          : cat === "football"
            ? ["avggoalsagainst", "goalsagainstpergame"]
            : ["avgpointsagainst", "pointsagainst", "opppointspergame"];

    const penKeys =
      cat === "hockey"
        ? ["penaltiespergame", "avgpenalties"]
        : cat === "basketball"
          ? ["avgfouls", "foulspergame", "personalfoulspergame"]
          : cat === "american-football"
            ? ["penaltiespergame", "avgpenalties"]
            : cat === "baseball"
              ? ["errorspergame", "avgerrors"]
              : ["foulspergame", "avgfouls"];

    const ppg = pickStat(
      seasonStats,
      boxStats,
      ppgKeys,
      clampedRecentFor,
      defaults.minScorePerTeam,
      defaults.maxScorePerTeam
    );
    const pointsAgainst = pickStat(
      seasonStats,
      boxStats,
      paKeys,
      clampedRecentAgainst,
      defaults.minScorePerTeam,
      defaults.maxScorePerTeam
    );
    const fgPct = pickStat(
      seasonStats,
      boxStats,
      ["fieldgoalpct", "fg%", "shootingpct"],
      45,
      5,
      75
    );
    const threePtPct = pickStat(
      seasonStats,
      boxStats,
      ["threepointfieldgoalpct", "3p%", "3pt%", "powerplaypct"],
      35,
      5,
      65
    );
    const ftPct = pickStat(
      seasonStats,
      boxStats,
      ["freethrowpct", "ft%", "penaltykillpct"],
      78,
      40,
      98
    );
    const reboundsOrShots = pickStat(
      seasonStats,
      boxStats,
      ["avgrebounds", "reboundspergame", "shotspergame", "shotsongoal"],
      cat === "hockey" ? 30 : 42,
      5,
      65
    );
    const turnoversPerGame = pickStat(
      seasonStats,
      boxStats,
      ["avgturnovers", "turnoverspergame"],
      13.5,
      0.5,
      25
    );
    // Strict per-game penalty bounds so season-total PIM (like 393!) can NEVER leak in!
    let penaltiesPerGame = pickStat(
      seasonStats,
      boxStats,
      penKeys,
      defaults.basePenaltiesPerTeam,
      defaults.minPenPerTeam,
      defaults.maxPenPerTeam
    );
    if (cat === "hockey" && penaltiesPerGame === defaults.basePenaltiesPerTeam) {
      // Optional conversion from per-game PIM (typically 6–14 PIM/game -> divide by 2.2 mins per call)
      const pimPerGame = pickStat(seasonStats, boxStats, ["avgpenaltyminutes", "pimpergame"], 0, 4, 16);
      if (pimPerGame > 0) {
        penaltiesPerGame = Math.max(
          defaults.minPenPerTeam,
          Math.min(defaults.maxPenPerTeam, pimPerGame / 2.2)
        );
      }
    }

    // Derive normalized pace index around 1.0
    const paceRaw = (ppg + pointsAgainst) / Math.max(1, defaults.baseScorePerTeam * 2);
    const paceIndex = Math.max(0.86, Math.min(1.16, Number(paceRaw.toFixed(3))));

    return {
      teamId: teamId || undefined,
      teamName: name,
      abbreviation: abbr.toUpperCase(),
      badgeUrl,
      overallRecord: recs.total || "0-0",
      homeAwaySplitRecord: splitRec || recs.total || "0-0",
      streak: recs.streak || "—",
      lastTen: recs.l10 || "5-5",
      lastFiveRecord: form.lastFiveRecord,
      recentAvgMargin: form.recentAvgMargin,
      restDays: form.restDays,
      isBackToBack: form.isBackToBack,
      roadTripGames: form.roadTripGames,
      ppg: Number(ppg.toFixed(1)),
      pointsAgainst: Number(pointsAgainst.toFixed(1)),
      fgPct: Number(fgPct.toFixed(1)),
      threePtPct: Number(threePtPct.toFixed(1)),
      ftPct: Number(ftPct.toFixed(1)),
      reboundsOrShots: Number(reboundsOrShots.toFixed(1)),
      turnoversPerGame: Number(turnoversPerGame.toFixed(1)),
      penaltiesPerGame: Number(penaltiesPerGame.toFixed(1)),
      paceIndex,
      atsRecord: teamId ? findAts(teamId) : undefined,
    };
  };

  const away = buildSnap(
    awayId,
    match.awayTeam?.name || "Away",
    match.awayTeam?.abbreviation || "AWY",
    match.awayTeam?.badgeUrl,
    awayRecs,
    awayRecs.awaySplit,
    awayForm,
    awaySeasonStats,
    awayBoxStats
  );
  const home = buildSnap(
    homeId,
    match.homeTeam?.name || "Home",
    match.homeTeam?.abbreviation || "HME",
    match.homeTeam?.badgeUrl,
    homeRecs,
    homeRecs.homeSplit,
    homeForm,
    homeSeasonStats,
    homeBoxStats
  );

  return { away, home };
}

function extractInjuryReport(
  summaryJson: any,
  awayTeam: TeamSplitSnapshot,
  homeTeam: TeamSplitSnapshot
): PlayerInjuryItem[] {
  const rawInjuries: any[] = Array.isArray(summaryJson?.injuries)
    ? summaryJson.injuries
    : [];
  const out: PlayerInjuryItem[] = [];

  for (const teamBlock of rawInjuries) {
    const tId = String(teamBlock?.team?.id || "");
    const tAbbr = String(teamBlock?.team?.abbreviation || "").toUpperCase();
    const isHome =
      (homeTeam.teamId && tId === homeTeam.teamId) ||
      (homeTeam.abbreviation && tAbbr === homeTeam.abbreviation);
    const side: "away" | "home" = isHome ? "home" : "away";
    const resolvedAbbr = isHome ? homeTeam.abbreviation : awayTeam.abbreviation;

    const list: any[] = Array.isArray(teamBlock?.injuries) ? teamBlock.injuries : [];
    for (const inj of list.slice(0, 10)) {
      const athlete = inj?.athlete || {};
      const name = String(athlete.shortName || athlete.displayName || "").trim();
      if (!name) continue;
      const status = String(inj?.status || "Questionable").trim();
      const statusLow = status.toLowerCase();
      const detail = String(
        inj?.shortComment || inj?.longComment || inj?.details?.type || status
      )
        .trim()
        .slice(0, 110);

      let impactWeight = 0.25;
      let inGameRiskPct = 22;
      if (
        statusLow.includes("out") ||
        statusLow.includes("ir") ||
        statusLow.includes("injured reserve") ||
        statusLow.includes("suspended")
      ) {
        impactWeight = 0.88;
        inGameRiskPct = 96;
      } else if (statusLow.includes("doubtful")) {
        impactWeight = 0.68;
        inGameRiskPct = 80;
      } else if (statusLow.includes("questionable")) {
        impactWeight = 0.42;
        inGameRiskPct = 48;
      } else if (statusLow.includes("day-to-day") || statusLow.includes("probable")) {
        impactWeight = 0.22;
        inGameRiskPct = 24;
      }

      out.push({
        id: String(athlete.id || `${side}-${name}`),
        playerName: name,
        position: String(athlete.position?.abbreviation || "").toUpperCase() || "ATH",
        teamSide: side,
        teamAbbr: resolvedAbbr,
        status,
        detail,
        impactWeight,
        inGameRiskPct,
      });
    }
  }

  return out;
}

async function fetchTeamNewsArticles(
  sport: string,
  league: string,
  teamId?: string,
  signal?: AbortSignal
): Promise<any[]> {
  if (!teamId) return [];
  const cacheKey = `${league}:${teamId}`;
  const mem = newsMemCache.get(cacheKey);
  if (mem && Date.now() - mem.ts < 15 * 60 * 1000) return mem.articles;

  if (typeof window !== "undefined") {
    try {
      const raw = sessionStorage.getItem(`${NEWS_CACHE_PREFIX}${cacheKey}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Date.now() - parsed.ts < 15 * 60 * 1000 && Array.isArray(parsed.articles)) {
          setBounded(newsMemCache, cacheKey, parsed);
          return parsed.articles;
        }
      }
    } catch {
      // ignore
    }
  }

  const url = `https://site.api.espn.com/apis/site/v2/sports/${sport}/${league}/news?team=${encodeURIComponent(
    teamId
  )}&limit=12`;
  const data = await fetchJsonSafe<any>(url, 5500, signal);
  const articles = Array.isArray(data?.articles) ? data.articles.slice(0, 12) : [];
  setBounded(newsMemCache, cacheKey, { ts: Date.now(), articles });
  try {
    sessionStorage.setItem(
      `${NEWS_CACHE_PREFIX}${cacheKey}`,
      JSON.stringify({ ts: Date.now(), articles })
    );
  } catch {
    // ignore
  }
  return articles;
}

function analyzeTeamNewsMorale(
  side: "away" | "home",
  team: TeamSplitSnapshot,
  articles: any[]
): TeamMoraleSignal {
  let score = 0;
  const factors: TeamMoraleSignal["detectedFactors"] = [];

  const rules: Array<{
    cat: TeamMoraleSignal["detectedFactors"][number]["category"];
    re: RegExp;
    delta: number;
  }> = [
    {
      cat: "family_personal",
      re: /\b(personal reasons|family matter|bereavement|death in|passing of|paternity|birth of|grief|mourning|illness in family)\b/i,
      delta: -2.2,
    },
    {
      cat: "locker_room",
      re: /\b(suspended|suspension|fined|trade request|trade rumor|locker room|altercation|heated|benched|drama|rift|fired)\b/i,
      delta: -2.4,
    },
    {
      cat: "fatigue",
      re: /\b(back-to-back|road trip|fatigue|exhausted|short-handed|depleted|slump|skid|losing streak)\b/i,
      delta: -1.5,
    },
    {
      cat: "roster_return",
      re: /\b(returns|activated|cleared to play|back in lineup|healthy|debut|extension|tribute|jersey retirement)\b/i,
      delta: +2.3,
    },
    {
      cat: "momentum",
      re: /\b(winning streak|surging|dominant|career-high|player of the week|clinched|red-hot|momentum|rally)\b/i,
      delta: +2.0,
    },
  ];

  // Add automatic schedule fatigue factor if team is on a true back-to-back or long road trip
  if (team.isBackToBack) {
    score -= 1.4;
    factors.push({
      category: "fatigue",
      headline: `Playing on 0 days rest (Back-to-Back schedule)`,
      impact: -1.4,
    });
  } else if (side === "away" && team.roadTripGames >= 3) {
    score -= 0.9;
    factors.push({
      category: "fatigue",
      headline: `Game #${team.roadTripGames + 1} of consecutive road trip`,
      impact: -0.9,
    });
  }

  for (const art of articles.slice(0, 10)) {
    const headline = String(art?.headline || "").trim();
    const desc = String(art?.description || "").trim();
    const hay = `${headline} ${desc}`;
    if (!headline) continue;

    for (const rule of rules) {
      if (rule.re.test(hay)) {
        score += rule.delta;
        if (factors.length < 4 && !factors.some((f) => f.headline === headline)) {
          factors.push({
            category: rule.cat,
            headline: headline.slice(0, 96),
            impact: rule.delta,
          });
        }
        break;
      }
    }
  }

  const clamped = Math.max(-10, Math.min(10, Number(score.toFixed(1))));
  const moodLabel =
    clamped >= 3
      ? "High Confidence / Locked In"
      : clamped >= 1
        ? "Positive Momentum"
        : clamped <= -3
          ? "Off-Court Strain / Fatigue"
          : clamped <= -1
            ? "Mild Adversity / Tired Legs"
            : "Steady / Neutral";

  return {
    teamSide: side,
    teamName: team.teamName,
    teamAbbr: team.abbreviation,
    moraleScore: clamped,
    moodLabel,
    detectedFactors: factors,
  };
}

/** Filters out non-scoring positions (goalies, kickers/linemen/defenders, pitchers) from scorer pools */
function isScoringPositionForSport(category: LiveSportCategoryId, pos: string): boolean {
  const p = String(pos || "").toUpperCase().trim();
  if (!p) return true;
  if (category === "hockey") {
    return p !== "G" && p !== "GK";
  }
  if (category === "american-football") {
    return /^(QB|RB|FB|WR|TE|PK|K)$/.test(p);
  }
  if (category === "baseball") {
    return !/^(P|SP|RP|CP|LHP|RHP)$/.test(p);
  }
  if (category === "football") {
    return p !== "G" && p !== "GK";
  }
  return true;
}

/** Sport-realistic active game-day rotation limits (so we NEVER simulate the entire 15–53 man roster!) */
function getSportLineupLimits(category: LiveSportCategoryId): {
  starterSlots: number;
  activeRotationMax: number;
} {
  switch (category) {
    case "basketball":
      return { starterSlots: 5, activeRotationMax: 8 }; // 5 starters + 3 key bench
    case "hockey":
      return { starterSlots: 5, activeRotationMax: 9 }; // Top 2 lines + top D pair (skaters)
    case "american-football":
      return { starterSlots: 5, activeRotationMax: 7 }; // QB1, RB1, WR1, WR2, TE1 + RB2/WR3
    case "baseball":
      return { starterSlots: 9, activeRotationMax: 9 }; // Starting 9 batting order
    case "football":
      return { starterSlots: 6, activeRotationMax: 8 }; // Attacking/midfield XI core + top subs
    default:
      return { starterSlots: 5, activeRotationMax: 8 };
  }
}

/**
 * Fetches official ESPN team Depth Chart (`/teams/{id}/depthcharts`, cached 6 hours)
 * so pre-game simulations use true Starters (depth 1) & Top Rotation (depth 2)
 * instead of arbitrary full-roster lists.
 */
async function fetchTeamDepthChartCandidates(
  sport: string,
  league: string,
  category: LiveSportCategoryId,
  teamId?: string,
  signal?: AbortSignal
): Promise<RosterCandidate[]> {
  if (!teamId) return [];
  const cacheKey = `${league}:${teamId}`;
  const mem = depthMemCache.get(cacheKey);
  if (mem && Date.now() - mem.ts < 6 * 60 * 60 * 1000) return mem.players;

  if (typeof window !== "undefined") {
    try {
      const raw = sessionStorage.getItem(`${DEPTH_CACHE_PREFIX}${cacheKey}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Date.now() - parsed.ts < 6 * 60 * 60 * 1000 && Array.isArray(parsed.players)) {
          setBounded(depthMemCache, cacheKey, parsed);
          return parsed.players;
        }
      }
    } catch {
      // ignore
    }
  }

  const url = `https://site.api.espn.com/apis/site/v2/sports/${sport}/${league}/teams/${encodeURIComponent(
    teamId
  )}/depthcharts`;
  const data = await fetchJsonSafe<any>(url, 5500, signal);

  const starters: RosterCandidate[] = [];
  const backups: RosterCandidate[] = [];
  const reserves: RosterCandidate[] = [];
  const seen = new Set<string>();

  const items: any[] = Array.isArray(data?.items)
    ? data.items
    : Array.isArray(data?.depthchart)
      ? data.depthchart
      : [];

  for (const chart of items) {
    const chartName = String(chart?.name || "").toLowerCase();
    // For NFL/CFB, skip defensive & special-teams depth charts when picking scoring lineup
    if (
      category === "american-football" &&
      /(defense|defensive|special teams|nickel|dime)/i.test(chartName)
    ) {
      continue;
    }

    const posObj = chart?.positions || {};
    for (const posEntry of Object.values(posObj) as any[]) {
      const posAbbr = String(
        posEntry?.position?.abbreviation || posEntry?.position?.name || ""
      ).toUpperCase();
      if (!isScoringPositionForSport(category, posAbbr)) continue;

      const athletes: any[] = Array.isArray(posEntry?.athletes) ? posEntry.athletes : [];
      athletes.slice(0, 3).forEach((ath, depthIdx) => {
        const nm = String(ath?.shortName || ath?.displayName || "").trim();
        if (!nm) return;
        const low = nm.toLowerCase();
        if (seen.has(low)) return;
        seen.add(low);

        const cand: RosterCandidate = {
          id: String(ath?.id || `dc-${posAbbr}-${depthIdx}-${nm}`),
          name: nm,
          position: posAbbr || String(ath?.position?.abbreviation || "ATH").toUpperCase(),
          jersey: ath?.jersey ? String(ath.jersey) : undefined,
          avgPoints: 0,
          usageRank: depthIdx === 0 ? starters.length + 1 : 6 + backups.length,
          isStarter: depthIdx === 0,
          depthOrder: depthIdx + 1,
        };
        if (depthIdx === 0) starters.push(cand);
        else if (depthIdx === 1) backups.push(cand);
        else reserves.push(cand);
      });
    }
  }

  const players = [...starters, ...backups, ...reserves].map((p, idx) => ({
    ...p,
    usageRank: idx + 1,
  }));

  setBounded(depthMemCache, cacheKey, { ts: Date.now(), players });
  try {
    sessionStorage.setItem(
      `${DEPTH_CACHE_PREFIX}${cacheKey}`,
      JSON.stringify({ ts: Date.now(), players })
    );
  } catch {
    // ignore
  }
  return players;
}

async function fetchTeamRosterCandidates(
  sport: string,
  league: string,
  category: LiveSportCategoryId,
  teamId?: string,
  signal?: AbortSignal
): Promise<RosterCandidate[]> {
  if (!teamId) return [];
  const cacheKey = `${league}:${teamId}`;
  const mem = rosterMemCache.get(cacheKey);
  if (mem && Date.now() - mem.ts < 24 * 60 * 60 * 1000) return mem.players;

  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(`${ROSTER_CACHE_PREFIX}${cacheKey}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Date.now() - parsed.ts < 24 * 60 * 60 * 1000 && Array.isArray(parsed.players)) {
          setBounded(rosterMemCache, cacheKey, parsed);
          return parsed.players;
        }
      }
    } catch {
      // ignore
    }
  }

  const url = `https://site.api.espn.com/apis/site/v2/sports/${sport}/${league}/teams/${encodeURIComponent(
    teamId
  )}/roster`;
  const data = await fetchJsonSafe<any>(url, 6000, signal);
  const rawAthletes: any[] = [];
  if (Array.isArray(data?.athletes)) {
    for (const grp of data.athletes) {
      if (Array.isArray(grp?.items)) rawAthletes.push(...grp.items);
      else if (grp?.displayName) rawAthletes.push(grp);
    }
  }

  const players: RosterCandidate[] = rawAthletes
    .filter((a) => {
      if (!a?.displayName) return false;
      const st = String(a?.status?.type || a?.status?.name || "").toLowerCase();
      if (st.includes("inactive") || st.includes("injured") || st.includes("out")) return false;
      const pos = String(a?.position?.abbreviation || "").toUpperCase();
      return isScoringPositionForSport(category, pos);
    })
    .slice(0, 12)
    .map((a, idx) => ({
      id: String(a.id || idx),
      name: String(a.shortName || a.displayName),
      position: String(a.position?.abbreviation || "ATH").toUpperCase(),
      jersey: a.jersey ? String(a.jersey) : undefined,
      avgPoints: 0,
      usageRank: idx + 1,
      isStarter: idx < 5,
      depthOrder: idx < 5 ? 1 : idx < 9 ? 2 : 3,
    }));

  setBounded(rosterMemCache, cacheKey, { ts: Date.now(), players });
  try {
    localStorage.setItem(
      `${ROSTER_CACHE_PREFIX}${cacheKey}`,
      JSON.stringify({ ts: Date.now(), players })
    );
  } catch {
    // ignore
  }
  return players;
}

/**
 * Runs 10 extensive, sport-calibrated Monte Carlo simulations and averages
 * all 10 outcomes into a transparent, well-structured projection bundle.
 */
export async function runTenGameSimulations(params: {
  match: LiveSportMatch;
  liveDetail?: MatchLiveStatsDetail | null;
  forceResimulate?: boolean;
  rerunNonce?: number;
  signal?: AbortSignal;
}): Promise<GameSimulationBundle> {
  const { match, liveDetail, forceResimulate, rerunNonce = 0, signal } = params;
  const category = (match.category as LiveSportCategoryId) || "basketball";
  const defaults = getSportDefaults(category);
  const isLowRam = getHardwareLimits().effectiveMode === "low";

  const state = liveDetail?.state || match.state || "upcoming";
  const awayLiveScore =
    Number(liveDetail?.awayTeam?.score ?? match.awayTeam?.score ?? 0) || 0;
  const homeLiveScore =
    Number(liveDetail?.homeTeam?.score ?? match.homeTeam?.score ?? 0) || 0;
  const livePlayCount = liveDetail?.plays?.length || 0;
  const statusSig = liveDetail?.statusText || match.statusText || "pre";

  // Pre-game locks per eventId (runs 10 sims ONCE); live games recalculate every score/clock/play update!
  const stateFingerprint =
    state === "upcoming"
      ? `pre2:${match.id}`
      : `${state}:${match.id}:${awayLiveScore}-${homeLiveScore}:${statusSig}:${livePlayCount}`;

  if (!forceResimulate) {
    const memHit = simMemoryCache.get(stateFingerprint);
    if (memHit) return memHit;

    if (typeof window !== "undefined" && state === "upcoming") {
      try {
        const raw = sessionStorage.getItem(`${SIM_CACHE_PREFIX}${stateFingerprint}`);
        if (raw) {
          const parsed = JSON.parse(raw) as GameSimulationBundle;
          if (parsed && parsed.stateFingerprint === stateFingerprint) {
            setBounded(simMemoryCache, stateFingerprint, parsed);
            return parsed;
          }
        }
      } catch {
        // ignore
      }
    }
  }

  // 1. Fetch ESPN Summary first so we have guaranteed Away & Home team IDs, injuries, leaders & odds
  let summaryJson: any = null;
  if (match.espnSport && match.espnLeague && match.espnEventId) {
    summaryJson = await fetchJsonSafe<any>(
      `https://site.api.espn.com/apis/site/v2/sports/${match.espnSport}/${match.espnLeague}/summary?event=${encodeURIComponent(
        match.espnEventId
      )}`,
      7000,
      signal
    );
  }

  const headerComps: any[] = Array.isArray(summaryJson?.header?.competitions?.[0]?.competitors)
    ? summaryJson.header.competitions[0].competitors
    : [];
  const homeComp = headerComps.find((c) => c.homeAway === "home") || headerComps[0];
  const awayComp = headerComps.find((c) => c.homeAway === "away") || headerComps[1];
  const awayId = String(awayComp?.id || awayComp?.team?.id || match.awayTeam?.id || "");
  const homeId = String(homeComp?.id || homeComp?.team?.id || match.homeTeam?.id || "");

  // 2. Parallel deep data scrape: Season Stats + Team Schedules (Rest/B2B/H2H) + News Morale + Rosters
  const canQueryTeamEndpoints = Boolean(match.espnSport && match.espnLeague);
  const [
    awaySeasonStats,
    homeSeasonStats,
    awaySchedEvents,
    homeSchedEvents,
    awayNews,
    homeNews,
    awayDepthChart,
    homeDepthChart,
    awayRoster,
    homeRoster,
  ] = await Promise.all([
    canQueryTeamEndpoints
      ? fetchSeasonTeamStats(match.espnSport!, match.espnLeague!, awayId, signal)
      : Promise.resolve({}),
    canQueryTeamEndpoints
      ? fetchSeasonTeamStats(match.espnSport!, match.espnLeague!, homeId, signal)
      : Promise.resolve({}),
    canQueryTeamEndpoints && !isLowRam
      ? fetchTeamScheduleEvents(match.espnSport!, match.espnLeague!, awayId, signal)
      : Promise.resolve([]),
    canQueryTeamEndpoints && !isLowRam
      ? fetchTeamScheduleEvents(match.espnSport!, match.espnLeague!, homeId, signal)
      : Promise.resolve([]),
    canQueryTeamEndpoints && !isLowRam
      ? fetchTeamNewsArticles(match.espnSport!, match.espnLeague!, awayId, signal)
      : Promise.resolve([]),
    canQueryTeamEndpoints && !isLowRam
      ? fetchTeamNewsArticles(match.espnSport!, match.espnLeague!, homeId, signal)
      : Promise.resolve([]),
    canQueryTeamEndpoints
      ? fetchTeamDepthChartCandidates(match.espnSport!, match.espnLeague!, category, awayId, signal)
      : Promise.resolve([]),
    canQueryTeamEndpoints
      ? fetchTeamDepthChartCandidates(match.espnSport!, match.espnLeague!, category, homeId, signal)
      : Promise.resolve([]),
    canQueryTeamEndpoints
      ? fetchTeamRosterCandidates(match.espnSport!, match.espnLeague!, category, awayId, signal)
      : Promise.resolve([]),
    canQueryTeamEndpoints
      ? fetchTeamRosterCandidates(match.espnSport!, match.espnLeague!, category, homeId, signal)
      : Promise.resolve([]),
  ]);

  const awayForm = analyzeScheduleForm(
    awaySchedEvents,
    awayId,
    homeId,
    match.dateMs,
    match.espnEventId
  );
  const homeForm = analyzeScheduleForm(
    homeSchedEvents,
    homeId,
    awayId,
    match.dateMs,
    match.espnEventId
  );

  const teams = extractTeamSnapshots(
    match,
    summaryJson,
    awaySeasonStats,
    homeSeasonStats,
    awayForm,
    homeForm
  );
  const marketContext = extractMarketContext(match, summaryJson, awayForm);
  const injuries = extractInjuryReport(summaryJson, teams.away, teams.home);
  const awayMorale = analyzeTeamNewsMorale("away", teams.away, awayNews);
  const homeMorale = analyzeTeamNewsMorale("home", teams.home, homeNews);

  // 3. BUILD TRANSPARENT MULTI-FACTOR EDGE MODEL
  const awaySeasonWin = parseWinPctFromRecord(teams.away.overallRecord);
  const homeSeasonWin = parseWinPctFromRecord(teams.home.overallRecord);
  const awaySplitWin = parseWinPctFromRecord(teams.away.homeAwaySplitRecord);
  const homeSplitWin = parseWinPctFromRecord(teams.home.homeAwaySplitRecord);
  const awayL10Win = parseWinPctFromRecord(teams.away.lastTen);
  const homeL10Win = parseWinPctFromRecord(teams.home.lastTen);

  const awayStrength =
    0.42 * awaySeasonWin +
    0.26 * awaySplitWin +
    0.32 * awayL10Win +
    parseStreakBonus(teams.away.streak);
  const homeStrength =
    0.42 * homeSeasonWin +
    0.26 * homeSplitWin +
    0.32 * homeL10Win +
    parseStreakBonus(teams.home.streak);

  // Base Offensive vs Opponent Defensive Expectation (NO pace double-counting: PPG/PA already include pace!)
  const baseAwayOff = (teams.away.ppg + teams.home.pointsAgainst) / 2;
  const baseHomeOff = (teams.home.ppg + teams.away.pointsAgainst) / 2;

  // Individual Additive Edge Components (positive favors HOME, negative favors AWAY)
  const efficiencyEdge = baseHomeOff - baseAwayOff;
  const venueHomeEdge =
    defaults.homeEdgePoints * (marketContext.isHighAltitude ? 1.32 : 1.0);

  // Rest & Fatigue Edge (Back-to-Back costs ~2.0% margin, extra rest helps)
  const restDiff =
    teams.home.restDays !== null && teams.away.restDays !== null
      ? Math.max(-2, Math.min(2, teams.home.restDays - teams.away.restDays))
      : 0;
  const b2bDelta = (teams.away.isBackToBack ? 1 : 0) - (teams.home.isBackToBack ? 1 : 0);
  const restEdgePts =
    (b2bDelta * 0.020 + restDiff * 0.007) * defaults.baseScorePerTeam;

  // Form, Streak & Head-to-Head Edge
  const formDelta = homeStrength - awayStrength;
  const h2hNudge =
    awayForm.h2hWins + awayForm.h2hLosses > 0
      ? Math.max(-1, Math.min(1, -awayForm.h2hAvgMargin / Math.max(1, defaults.baseScorePerTeam * 0.12)))
      : 0;
  const formAndH2hEdgePts =
    (formDelta * 0.18 + h2hNudge * 0.014) * defaults.baseScorePerTeam;

  // Realistic Injury Impact (Replacement players still fill minutes: max team net drop ~5.5%, NOT 18%!)
  const awayInjSev = injuries
    .filter((i) => i.teamSide === "away")
    .reduce((s, i) => s + i.impactWeight, 0);
  const homeInjSev = injuries
    .filter((i) => i.teamSide === "home")
    .reduce((s, i) => s + i.impactWeight, 0);
  const awayInjPct = Math.min(0.055, awayInjSev * 0.011);
  const homeInjPct = Math.min(0.055, homeInjSev * 0.011);
  const injuryEdgePts = (awayInjPct - homeInjPct) * defaults.baseScorePerTeam;

  // News & Off-Court Morale Edge
  const moraleEdgePts =
    (homeMorale.moraleScore - awayMorale.moraleScore) * 0.0035 * defaults.baseScorePerTeam;

  // Combine into expected full-game scores
  let expectedAwayFull =
    baseAwayOff * (1 - awayInjPct) * (1 + awayMorale.moraleScore * 0.003) -
    (venueHomeEdge + restEdgePts + formAndH2hEdgePts) * 0.45;
  let expectedHomeFull =
    baseHomeOff * (1 - homeInjPct) * (1 + homeMorale.moraleScore * 0.003) +
    (venueHomeEdge + restEdgePts + formAndH2hEdgePts) * 0.55;

  // Market Over/Under Total Calibration (50% blend with official O/U so NBA/NHL/NFL totals stay dead-on realistic!)
  if (
    marketContext.overUnder &&
    marketContext.overUnder >= defaults.minScorePerTeam * 1.4 &&
    marketContext.overUnder <= defaults.maxScorePerTeam * 2.2
  ) {
    const curTotal = Math.max(1, expectedAwayFull + expectedHomeFull);
    const calibratedTotal = 0.50 * curTotal + 0.50 * marketContext.overUnder;
    const scale = calibratedTotal / curTotal;
    expectedAwayFull *= scale;
    expectedHomeFull *= scale;
  }

  expectedAwayFull = Math.max(
    defaults.minScorePerTeam * 0.88,
    Math.min(defaults.maxScorePerTeam * 1.06, expectedAwayFull)
  );
  expectedHomeFull = Math.max(
    defaults.minScorePerTeam * 0.88,
    Math.min(defaults.maxScorePerTeam * 1.06, expectedHomeFull)
  );

  // Build Human-Readable Factor Ledger (Every variable shown transparently!)
  const makeEdgeRow = (
    id: string,
    label: string,
    icon: string,
    awayDetail: string,
    homeDetail: string,
    homeAdvPts: number
  ): SimulationFactorEdge => {
    const absPts = Math.abs(homeAdvPts);
    const threshold = defaults.baseScorePerTeam > 50 ? 0.45 : 0.08;
    const edgeSide: "away" | "home" | "even" =
      absPts < threshold ? "even" : homeAdvPts > 0 ? "home" : "away";
    const winnerAbbr =
      edgeSide === "home"
        ? teams.home.abbreviation
        : edgeSide === "away"
          ? teams.away.abbreviation
          : "EVEN";
    const edgeSummary =
      edgeSide === "even"
        ? "Neutral"
        : `${winnerAbbr} +${absPts.toFixed(1)} ${defaults.scoringUnit}`;
    return {
      id,
      label,
      icon,
      awayDetail,
      homeDetail,
      edgeSide,
      edgePoints: Number(absPts.toFixed(2)),
      edgeSummary,
    };
  };

  const factorLedger: SimulationFactorEdge[] = [
    makeEdgeRow(
      "efficiency",
      "Offense vs. Defense",
      "⚡",
      `${teams.away.ppg} PF / ${teams.away.pointsAgainst} PA`,
      `${teams.home.ppg} PF / ${teams.home.pointsAgainst} PA`,
      efficiencyEdge
    ),
    makeEdgeRow(
      "venue",
      marketContext.isHighAltitude ? "Home & Altitude" : "Home Venue Edge",
      "🏟️",
      `Road ${teams.away.homeAwaySplitRecord}`,
      `Home ${teams.home.homeAwaySplitRecord}`,
      venueHomeEdge
    ),
    makeEdgeRow(
      "rest",
      "Rest & Fatigue",
      "🔋",
      teams.away.restDays === null
        ? "Standard rest"
        : teams.away.isBackToBack
          ? "Back-to-Back (0d)"
          : `${teams.away.restDays}d rest`,
      teams.home.restDays === null
        ? "Standard rest"
        : teams.home.isBackToBack
          ? "Back-to-Back (0d)"
          : `${teams.home.restDays}d rest`,
      restEdgePts
    ),
    makeEdgeRow(
      "form",
      "L10 Form, Streak & H2H",
      "📈",
      `L10 ${teams.away.lastTen} • ${teams.away.streak}`,
      `L10 ${teams.home.lastTen} • ${teams.home.streak}`,
      formAndH2hEdgePts
    ),
    makeEdgeRow(
      "injuries",
      "Health & Injuries",
      "🩺",
      `${injuries.filter((i) => i.teamSide === "away").length} listed`,
      `${injuries.filter((i) => i.teamSide === "home").length} listed`,
      injuryEdgePts
    ),
    makeEdgeRow(
      "morale",
      "News & Team Morale",
      "📰",
      `${awayMorale.moodLabel} (${awayMorale.moraleScore > 0 ? `+${awayMorale.moraleScore}` : awayMorale.moraleScore})`,
      `${homeMorale.moodLabel} (${homeMorale.moraleScore > 0 ? `+${homeMorale.moraleScore}` : homeMorale.moraleScore})`,
      moraleEdgePts
    ),
  ];

  // 4. EXTRACT SEASON LEADERS & REAL SCORER POOLS (With Injury Usage Redistribution!)
  const outNames = new Set(
    injuries
      .filter((i) => {
        const s = i.status.toLowerCase();
        return s.includes("out") || s.includes("ir") || s.includes("suspended");
      })
      .map((i) => i.playerName.toLowerCase())
  );

  const lineupLimits = getSportLineupLimits(category);

  const extractSummaryLeaders = (side: "away" | "home", teamId: string): Map<string, RosterCandidate> => {
    const map = new Map<string, RosterCandidate>();
    const rawLeaders: any[] = Array.isArray(summaryJson?.leaders) ? summaryJson.leaders : [];
    const teamBlock = rawLeaders.find(
      (blk) =>
        String(blk?.team?.id) === teamId ||
        String(blk?.team?.abbreviation || "").toUpperCase() ===
          (side === "away" ? teams.away.abbreviation : teams.home.abbreviation)
    );
    if (!teamBlock || !Array.isArray(teamBlock.leaders)) return map;
    for (const cat of teamBlock.leaders) {
      const catName = String(cat?.name || cat?.displayName || "").toLowerCase();
      if (!/(point|goal|score|touchdown|yard|rbi|home run|pass|rush|lead)/.test(catName)) {
        continue;
      }
      for (const l of (cat.leaders || []).slice(0, 3)) {
        const ath = l?.athlete;
        const nm = String(ath?.shortName || ath?.displayName || "").trim();
        if (!nm || outNames.has(nm.toLowerCase())) continue;
        const pos = String(ath?.position?.abbreviation || "STAR").toUpperCase();
        if (!isScoringPositionForSport(category, pos)) continue;
        const statVal = parseFloat(String(l?.displayValue || "").replace(/[^0-9.]/g, "")) || 0;
        const low = nm.toLowerCase();
        if (!map.has(low)) {
          map.set(low, {
            id: String(ath?.id || `${side}-ldr-${map.size}`),
            name: nm,
            position: pos,
            avgPoints: statVal > 0 && statVal < 60 ? statVal : 0,
            usageRank: map.size + 1,
            isStarter: true,
            depthOrder: 1,
          });
        }
      }
    }
    return map;
  };

  /** Extracts official confirmed game-day lineup from summaryJson.rosters or active boxscore starters */
  const extractConfirmedGameLineup = (
    side: "away" | "home",
    teamId: string,
    teamAbbr: string
  ): RosterCandidate[] => {
    const out: RosterCandidate[] = [];
    const seen = new Set<string>();

    // Source A: Official `summaryJson.rosters` (pre-game & live confirmed lineups)
    const rawRosters: any[] = Array.isArray(summaryJson?.rosters) ? summaryJson.rosters : [];
    const teamRosterBlock = rawRosters.find(
      (r) =>
        String(r?.team?.id) === teamId ||
        String(r?.team?.abbreviation || "").toUpperCase() === teamAbbr ||
        r?.homeAway === side
    );
    const rosterEntries: any[] = Array.isArray(teamRosterBlock?.roster)
      ? teamRosterBlock.roster
      : [];

    if (rosterEntries.length > 0) {
      const sorted = [...rosterEntries].sort((a, b) => {
        const aS = a?.starter ? 0 : 1;
        const bS = b?.starter ? 0 : 1;
        if (aS !== bS) return aS - bS;
        return (Number(a?.batOrder || a?.formationPlace || 99) - Number(b?.batOrder || b?.formationPlace || 99));
      });
      for (const entry of sorted) {
        if (entry?.active === false || entry?.didNotPlay) continue;
        const ath = entry?.athlete || entry;
        const nm = String(ath?.shortName || ath?.displayName || "").trim();
        if (!nm || seen.has(nm.toLowerCase()) || outNames.has(nm.toLowerCase())) continue;
        const pos = String(
          entry?.position?.abbreviation || ath?.position?.abbreviation || "ATH"
        ).toUpperCase();
        if (!isScoringPositionForSport(category, pos)) continue;
        seen.add(nm.toLowerCase());
        out.push({
          id: String(ath?.id || `${side}-ros-${out.length}`),
          name: nm,
          position: pos,
          jersey: ath?.jersey ? String(ath.jersey) : undefined,
          avgPoints: 0,
          usageRank: out.length + 1,
          isStarter: Boolean(entry?.starter),
          depthOrder: entry?.starter ? 1 : 2,
        });
      }
      if (out.length >= 4) return out;
    }

    // Source B: Active live boxscore starters + players who actually checked into the game (excludes DNP!)
    const liveGroups =
      side === "away"
        ? liveDetail?.awayTeam?.groups || []
        : liveDetail?.homeTeam?.groups || [];
    const starterList: RosterCandidate[] = [];
    const benchList: RosterCandidate[] = [];
    for (const grp of liveGroups) {
      const grpLow = grp.groupLabel.toLowerCase();
      if (category === "hockey" && grpLow.includes("goalie")) continue;
      if (category === "baseball" && grpLow.includes("pitch")) continue;
      if (category === "american-football" && /(defense|kicking|punting|return)/i.test(grpLow)) continue;

      for (let idx = 0; idx < grp.players.length; idx++) {
        const p = grp.players[idx];
        if (!p.name || seen.has(p.name.toLowerCase()) || outNames.has(p.name.toLowerCase())) continue;
        if (!isScoringPositionForSport(category, p.position || "")) continue;
        const ptsColIdx = grp.columns.findIndex((c) => /^(pts|g|r|td)$/i.test(c.trim()));
        const curPts = ptsColIdx >= 0 ? parseFloat(p.stats[ptsColIdx] || "0") || 0 : 0;
        seen.add(p.name.toLowerCase());
        const cand: RosterCandidate = {
          id: p.id,
          name: p.name,
          position: p.position || "ATH",
          jersey: p.jersey,
          avgPoints: curPts,
          usageRank: 1,
          isStarter: Boolean(p.starter),
          depthOrder: p.starter ? 1 : 2,
        };
        if (p.starter) starterList.push(cand);
        else benchList.push(cand);
      }
    }

    const boxCombined = [...starterList, ...benchList].map((p, idx) => ({
      ...p,
      usageRank: idx + 1,
    }));
    return boxCombined;
  };

  /**
   * Builds the strict game-day active lineup (Starters + Key Rotation ONLY)
   * plus a single emergency injury replacement kept OFF the floor unless a
   * low-probability injury event triggers in a simulation run.
   */
  const buildGameLineupPool = (
    side: "away" | "home",
    teamId: string,
    teamAbbr: string,
    depthChart: RosterCandidate[],
    rosterFallback: RosterCandidate[]
  ): {
    activeLineup: RosterCandidate[];
    injuryReplacement: RosterCandidate | null;
    lineupSnapshot: TeamLineupSnapshot;
  } => {
    const leaderMap = extractSummaryLeaders(side, teamId);
    const confirmed = extractConfirmedGameLineup(side, teamId, teamAbbr);

    let source: LineupSourceKind = "active_roster";
    let orderedCandidates: RosterCandidate[] = [];

    if (confirmed.length >= 4) {
      source = "confirmed_lineup";
      orderedCandidates = confirmed;
    } else if (depthChart.length >= 4) {
      source = "depth_chart";
      orderedCandidates = depthChart.filter((p) => !outNames.has(p.name.toLowerCase()));
    } else {
      source = "active_roster";
      orderedCandidates = [
        ...Array.from(leaderMap.values()),
        ...rosterFallback.filter((p) => !outNames.has(p.name.toLowerCase())),
      ];
    }

    // Deduplicate and enrich with known season leader scoring averages (puts real stars at top usage)
    const deduped: RosterCandidate[] = [];
    const seen = new Set<string>();

    // Ensure healthy team leaders are always included in the active starting core
    for (const ldr of leaderMap.values()) {
      const low = ldr.name.toLowerCase();
      if (outNames.has(low) || seen.has(low)) continue;
      const inOrdered = orderedCandidates.find((c) => c.name.toLowerCase() === low);
      seen.add(low);
      deduped.push({
        ...(inOrdered || ldr),
        avgPoints: Math.max(ldr.avgPoints, inOrdered?.avgPoints || 0),
        isStarter: true,
        depthOrder: 1,
      });
    }

    for (const cand of orderedCandidates) {
      const low = cand.name.toLowerCase();
      if (outNames.has(low) || seen.has(low)) continue;
      seen.add(low);
      deduped.push(cand);
    }

    // Strict game-day active rotation cap (e.g. 8-man NBA rotation, 9-man MLB lineup, NOT the whole team!)
    const activeLineup = deduped
      .slice(0, lineupLimits.activeRotationMax)
      .map((p, idx) => ({
        ...p,
        usageRank: idx + 1,
        isStarter: idx < lineupLimits.starterSlots || p.isStarter,
        depthOrder: idx < lineupLimits.starterSlots ? 1 : 2,
      }));

    // Next man up on the bench — ONLY enters a simulation run on rare injury replacement!
    const nextManUp = deduped[lineupLimits.activeRotationMax] || null;
    const injuryReplacement = nextManUp
      ? { ...nextManUp, isStarter: false, depthOrder: 3, usageRank: lineupLimits.activeRotationMax + 1 }
      : null;

    if (activeLineup.length === 0) {
      activeLineup.push({
        id: `${side}-lead`,
        name: `${teamAbbr} Primary Scorer`,
        position: "STAR",
        avgPoints: 0,
        usageRank: 1,
        isStarter: true,
        depthOrder: 1,
      });
    }

    const teamInjuries = injuries.filter((i) => i.teamSide === side);
    const lineupSnapshot: TeamLineupSnapshot = {
      teamSide: side,
      teamAbbr,
      source,
      sourceLabel:
        source === "confirmed_lineup"
          ? "Confirmed Game Lineup"
          : source === "depth_chart"
            ? "Projected Depth Chart"
            : "Active Core Rotation",
      activeRotationSize: activeLineup.length,
      starters: activeLineup.slice(0, lineupLimits.starterSlots).map((st) => {
        const inj = teamInjuries.find(
          (i) => i.playerName.toLowerCase() === st.name.toLowerCase()
        );
        return {
          name: st.name,
          position: st.position,
          status: inj ? inj.status : "Active",
        };
      }),
      injuryReplacement: injuryReplacement
        ? { name: injuryReplacement.name, position: injuryReplacement.position }
        : undefined,
    };

    return { activeLineup, injuryReplacement, lineupSnapshot };
  };

  const awayLineupData = buildGameLineupPool(
    "away",
    awayId,
    teams.away.abbreviation,
    awayDepthChart,
    awayRoster
  );
  const homeLineupData = buildGameLineupPool(
    "home",
    homeId,
    teams.home.abbreviation,
    homeDepthChart,
    homeRoster
  );
  const awayPool = awayLineupData.activeLineup;
  const homePool = homeLineupData.activeLineup;
  const awayHasOutStar = injuries.some(
    (i) => i.teamSide === "away" && i.inGameRiskPct >= 80
  );
  const homeHasOutStar = injuries.some(
    (i) => i.teamSide === "home" && i.inGameRiskPct >= 80
  );

  // Determine already-completed vs remaining periods
  const actualAwayPeriods = (liveDetail?.awayTeam?.linescores || []).map(
    (v) => parseFloat(v) || 0
  );
  const actualHomePeriods = (liveDetail?.homeTeam?.linescores || []).map(
    (v) => parseFloat(v) || 0
  );
  const completedPeriodsCount =
    state === "final"
      ? Math.max(defaults.periods, actualAwayPeriods.length)
      : state === "live"
        ? Math.max(0, Math.min(defaults.periods, actualAwayPeriods.length - 1))
        : 0;

  // 5. RUN 10 SPORT-CALIBRATED MONTE CARLO SIMULATIONS
  const effectiveSeed =
    forceResimulate || rerunNonce > 0
      ? `${stateFingerprint}:rerun:${rerunNonce}:${Date.now()}`
      : stateFingerprint;
  const rng = createSeededRng(effectiveSeed);
  const runs: SingleSimulationRun[] = [];
  const periodAwaySums = Array.from({ length: defaults.periods }, () => 0);
  const periodHomeSums = Array.from({ length: defaults.periods }, () => 0);

  let awayWins = 0;
  let homeWins = 0;
  let ties = 0;
  let otCount = 0;
  let closeGamesCount = 0;
  let totalAwayScoreSum = 0;
  let totalHomeScoreSum = 0;
  let totalAwayPenSum = 0;
  let totalHomePenSum = 0;

  const awayPlayerTotals = new Map<
    string,
    { meta: RosterCandidate; ptsSum: number; scoredRuns: number }
  >();
  const homePlayerTotals = new Map<
    string,
    { meta: RosterCandidate; ptsSum: number; scoredRuns: number }
  >();

  const questionablePool = injuries.filter(
    (i) => !outNames.has(i.playerName.toLowerCase())
  );

  const simulateOnePeriod = (expectedPeriodScore: number, scale = 1): number => {
    const exp = Math.max(0.05, expectedPeriodScore * scale);
    if (category === "american-football") {
      return sampleFootballPeriodPoints(rng, exp);
    }
    if (category === "hockey" || category === "baseball" || category === "football") {
      return samplePoisson(rng, exp);
    }
    return Math.max(0, Math.round(sampleNormal(rng, exp, defaults.periodSigma * Math.sqrt(scale))));
  };

  for (let r = 1; r <= 10; r++) {
    let runAway = 0;
    let runHome = 0;

    // Shared game-pace factor (fast up-tempo shootout vs tighter half-court/defensive grind)
    const gamePaceShift =
      category === "basketball"
        ? Math.max(0.92, Math.min(1.09, sampleNormal(rng, 1.0, 0.042)))
        : 1.0;

    // Simulate active game-day lineup ONLY; rare low-probability in-game injury brings in next backup!
    let injuryEventNote: string | undefined;
    let runAwayMult = gamePaceShift;
    let runHomeMult = gamePaceShift;
    let runAwayPool = awayPool;
    let runHomePool = homePool;

    // 1) Questionable / Day-to-Day active players carry a modest aggravation risk (~18–25% per game)
    for (const q of questionablePool) {
      if (rng() * 100 < q.inGameRiskPct * 0.36) {
        if (q.teamSide === "away") {
          runAwayMult -= 0.028;
          if (awayLineupData.injuryReplacement) {
            runAwayPool = [
              ...awayPool.filter((p) => p.name.toLowerCase() !== q.playerName.toLowerCase()),
              awayLineupData.injuryReplacement,
            ];
            if (!injuryEventNote) {
              injuryEventNote = `${q.playerName} (${q.teamAbbr}) exited — ${awayLineupData.injuryReplacement.name} stepped in`;
            }
          } else if (!injuryEventNote) {
            injuryEventNote = `${q.playerName} (${q.teamAbbr}) limited (${q.status})`;
          }
        } else {
          runHomeMult -= 0.028;
          if (homeLineupData.injuryReplacement) {
            runHomePool = [
              ...homePool.filter((p) => p.name.toLowerCase() !== q.playerName.toLowerCase()),
              homeLineupData.injuryReplacement,
            ];
            if (!injuryEventNote) {
              injuryEventNote = `${q.playerName} (${q.teamAbbr}) exited — ${homeLineupData.injuryReplacement.name} stepped in`;
            }
          } else if (!injuryEventNote) {
            injuryEventNote = `${q.playerName} (${q.teamAbbr}) limited (${q.status})`;
          }
        }
      }
    }

    // 2) Very low (~3.5%) baseline probability of an unexpected mid-game injury to a healthy starter
    if (!injuryEventNote && rng() < 0.035) {
      const hitHome = rng() < 0.5;
      const targetPool = hitHome ? homePool : awayPool;
      const sub = hitHome ? homeLineupData.injuryReplacement : awayLineupData.injuryReplacement;
      const starters = targetPool.filter((p) => p.isStarter);
      const injuredStarter = starters[Math.floor(rng() * Math.max(1, starters.length))];
      if (injuredStarter && sub) {
        if (hitHome) {
          runHomeMult -= 0.022;
          runHomePool = [...homePool.filter((p) => p.id !== injuredStarter.id), sub];
        } else {
          runAwayMult -= 0.022;
          runAwayPool = [...awayPool.filter((p) => p.id !== injuredStarter.id), sub];
        }
        injuryEventNote = `Low-prob injury sub: ${sub.name} in for ${injuredStarter.name} (${
          hitHome ? teams.home.abbreviation : teams.away.abbreviation
        })`;
      }
    }

    // Simulate team penalties/fouls first (in hockey/NFL/NBA, high penalties feed scoring!)
    const runAwayPen = Math.max(
      0,
      Math.round(
        sampleNormal(
          rng,
          teams.away.penaltiesPerGame,
          Math.max(1, teams.away.penaltiesPerGame * 0.24)
        )
      )
    );
    const runHomePen = Math.max(
      0,
      Math.round(
        sampleNormal(
          rng,
          teams.home.penaltiesPerGame,
          Math.max(1, teams.home.penaltiesPerGame * 0.24)
        )
      )
    );

    // Penalty-driven scoring boost (e.g., NHL power plays, NBA bonus free throws, NFL penalty yards)
    const penDiffForHome = runAwayPen - runHomePen;
    const penBoostFactor =
      category === "hockey" ? 0.055 : category === "basketball" ? 0.004 : 0.008;
    runHomeMult *= 1 + Math.max(-0.08, Math.min(0.08, penDiffForHome * penBoostFactor));
    runAwayMult *= 1 - Math.max(-0.08, Math.min(0.08, penDiffForHome * penBoostFactor));

    for (let p = 0; p < defaults.periods; p++) {
      if (state === "final" && p < actualAwayPeriods.length) {
        const aVal = actualAwayPeriods[p] ?? 0;
        const hVal = actualHomePeriods[p] ?? 0;
        runAway += aVal;
        runHome += hVal;
        periodAwaySums[p] += aVal;
        periodHomeSums[p] += hVal;
      } else if (state === "live" && p < completedPeriodsCount) {
        const aVal = actualAwayPeriods[p] ?? 0;
        const hVal = actualHomePeriods[p] ?? 0;
        runAway += aVal;
        runHome += hVal;
        periodAwaySums[p] += aVal;
        periodHomeSums[p] += hVal;
      } else if (
        state === "live" &&
        p === completedPeriodsCount &&
        actualAwayPeriods[p] !== undefined
      ) {
        const curA = actualAwayPeriods[p] ?? 0;
        const curH = actualHomePeriods[p] ?? 0;
        const addA = simulateOnePeriod((expectedAwayFull * runAwayMult) / defaults.periods, 0.5);
        const addH = simulateOnePeriod((expectedHomeFull * runHomeMult) / defaults.periods, 0.5);
        runAway += curA + addA;
        runHome += curH + addH;
        periodAwaySums[p] += curA + addA;
        periodHomeSums[p] += curH + addH;
      } else {
        const simA = simulateOnePeriod((expectedAwayFull * runAwayMult) / defaults.periods, 1);
        const simH = simulateOnePeriod((expectedHomeFull * runHomeMult) / defaults.periods, 1);
        runAway += simA;
        runHome += simH;
        periodAwaySums[p] += simA;
        periodHomeSums[p] += simH;
      }
    }

    if (state === "live") {
      if (runAway < awayLiveScore) runAway = awayLiveScore;
      if (runHome < homeLiveScore) runHome = homeLiveScore;
    } else if (state === "final") {
      runAway = awayLiveScore;
      runHome = homeLiveScore;
    }

    let overtime = false;
    if (runAway === runHome && state !== "final") {
      if (defaults.allowTie) {
        ties++;
      } else {
        overtime = true;
        otCount++;
        const otBoost =
          category === "basketball"
            ? Math.max(5, Math.round(sampleNormal(rng, 10, 3)))
            : category === "american-football"
              ? rng() < 0.55
                ? 6
                : 3
              : 1;
        const homeOtProb = homeStrength / Math.max(0.2, awayStrength + homeStrength);
        if (rng() < homeOtProb) runHome += otBoost;
        else runAway += otBoost;
      }
    } else if (runAway === runHome && state === "final") {
      ties++;
    }

    if (runAway > runHome) awayWins++;
    else if (runHome > runAway) homeWins++;
    if (Math.abs(runAway - runHome) <= defaults.closeMarginThreshold) {
      closeGamesCount++;
    }

    totalAwayScoreSum += runAway;
    totalHomeScoreSum += runHome;
    totalAwayPenSum += runAwayPen;
    totalHomePenSum += runHomePen;

    // Blowout factor: in a big blowout, starters share slightly less late-game usage
    const isBlowout = Math.abs(runAway - runHome) >= defaults.closeMarginThreshold * 3;
    const starterShare = isBlowout ? 0.70 : 0.79;

    const distributePlayers = (
      pool: RosterCandidate[],
      teamTotal: number,
      teamAbbr: string,
      hasOutStar: boolean,
      store: Map<string, { meta: RosterCandidate; ptsSum: number; scoredRuns: number }>
    ) => {
      // Realistic night-to-night hot-hand variance so stars & co-stars genuinely rotate leading runs
      const weights = pool.map((pl, idx) => {
        const starterMult = pl.isStarter ? 1.28 : pl.depthOrder === 3 ? 0.55 : 0.72;
        const base = pl.avgPoints > 0 ? pl.avgPoints : Math.pow(0.84, idx) * 17;
        const boost = hasOutStar && pl.isStarter && idx < 2 ? 1.12 : 1.0;
        const hotHand = 0.68 + rng() * 0.68;
        return base * starterMult * boost * hotHand;
      });
      const wSum = weights.reduce((a, b) => a + b, 0) || 1;
      let bestLabel = `${pool[0]?.name || "Star"} (${teamAbbr})`;
      let bestPts = -1;

      pool.forEach((pl, idx) => {
        const share = (weights[idx] / wSum) * teamTotal * starterShare;
        const pts =
          category === "basketball" || category === "american-football"
            ? Math.max(state === "live" ? pl.avgPoints : 0, Math.round(share))
            : Math.max(
                state === "live" ? pl.avgPoints : 0,
                rng() < Math.min(0.82, share) ? Math.max(1, Math.round(share)) : 0
              );
        const cur = store.get(pl.id) || { meta: pl, ptsSum: 0, scoredRuns: 0 };
        cur.ptsSum += pts;
        if (pts > 0) cur.scoredRuns += 1;
        store.set(pl.id, cur);

        if (pts > bestPts) {
          bestPts = pts;
          bestLabel = `${pl.name} (${teamAbbr}, ${pts})`;
        }
      });
      return { label: bestLabel, pts: bestPts };
    };

    const topAway = distributePlayers(runAwayPool, runAway, teams.away.abbreviation, awayHasOutStar, awayPlayerTotals);
    const topHome = distributePlayers(runHomePool, runHome, teams.home.abbreviation, homeHasOutStar, homePlayerTotals);
    const gameHighLabel = topAway.pts >= topHome.pts ? topAway.label : topHome.label;

    runs.push({
      runNumber: r,
      awayScore: runAway,
      homeScore: runHome,
      winnerSide: runAway > runHome ? "away" : runHome > runAway ? "home" : "tie",
      winnerAbbr:
        runAway > runHome
          ? teams.away.abbreviation
          : runHome > runAway
            ? teams.home.abbreviation
            : "TIE",
      overtime,
      totalPenalties: runAwayPen + runHomePen,
      topScorerLabel: gameHighLabel,
      injuryEventNote,
    });
  }

  // 6. AVERAGE ALL 10 SIMULATIONS + CALIBRATE WIN PROBABILITY
  const rawAvgAway = totalAwayScoreSum / 10;
  const rawAvgHome = totalHomeScoreSum / 10;
  let avgAwayScore = Math.round(rawAvgAway);
  let avgHomeScore = Math.round(rawAvgHome);
  const avgAwayPen = Number((totalAwayPenSum / 10).toFixed(1));
  const avgHomePen = Number((totalHomePenSum / 10).toFixed(1));

  const empiricalHomeProb = (homeWins + 0.5 * ties) / 10;
  const analyticalHomeProb =
    expectedHomeFull / Math.max(1, expectedAwayFull + expectedHomeFull);

  let blendedHome = 0.65 * empiricalHomeProb + 0.35 * analyticalHomeProb;
  if (state === "live" && marketContext.liveWinProbHomePct !== undefined) {
    blendedHome = 0.55 * blendedHome + 0.45 * (marketContext.liveWinProbHomePct / 100);
  } else if (state === "upcoming" && marketContext.espnPredictorHomePct !== undefined) {
    blendedHome = 0.70 * blendedHome + 0.30 * (marketContext.espnPredictorHomePct / 100);
  }

  const tiePct = defaults.allowTie ? Math.round((ties / 10) * 100) : 0;
  const homeWinPct =
    state === "final"
      ? homeLiveScore > awayLiveScore
        ? 100
        : 0
      : Math.max(3, Math.min(97 - tiePct, Math.round(blendedHome * (100 - tiePct))));
  const awayWinPct =
    state === "final"
      ? awayLiveScore > homeLiveScore
        ? 100
        : 0
      : Math.max(3, 100 - homeWinPct - tiePct);

  const projectedWinnerSide: "away" | "home" | "even" =
    Math.abs(homeWinPct - awayWinPct) <= 2
      ? "even"
      : homeWinPct > awayWinPct
        ? "home"
        : "away";
  const projectedWinnerName =
    projectedWinnerSide === "home"
      ? teams.home.teamName
      : projectedWinnerSide === "away"
        ? teams.away.teamName
        : "Toss-Up";
  const projectedWinnerAbbr =
    projectedWinnerSide === "home"
      ? teams.home.abbreviation
      : projectedWinnerSide === "away"
        ? teams.away.abbreviation
        : "EVEN";

  // In non-tie sports (NBA, NHL, NFL, MLB), never display an impossible tied average like 99 - 99!
  if (!defaults.allowTie && state !== "final" && avgAwayScore === avgHomeScore) {
    const favorHome =
      projectedWinnerSide === "home" ||
      (projectedWinnerSide === "even" &&
        (homeWinPct > awayWinPct || (homeWinPct === awayWinPct && rawAvgHome >= rawAvgAway)));
    if (favorHome) avgHomeScore += 1;
    else avgAwayScore += 1;
  }

  const maxSidePct = Math.max(awayWinPct, homeWinPct);
  const confidenceLabel: GameSimulationBundle["confidenceLabel"] =
    maxSidePct >= 66
      ? "High Consensus"
      : maxSidePct >= 56
        ? "Moderate Edge"
        : "Toss-Up / Volatile";

  const periodProjections: PeriodProjectionRow[] = Array.from(
    { length: defaults.periods },
    (_, idx) => ({
      periodLabel: `${defaults.periodPrefix}${idx + 1}`,
      awayAvg: Number((periodAwaySums[idx] / 10).toFixed(1)),
      homeAvg: Number((periodHomeSums[idx] / 10).toFixed(1)),
      isActualLiveOrFinal:
        state === "final" || (state === "live" && idx < completedPeriodsCount),
    })
  );

  const buildTopScorers = (
    store: Map<string, { meta: RosterCandidate; ptsSum: number; scoredRuns: number }>,
    side: "away" | "home",
    teamAbbr: string,
    hasOutStar: boolean
  ): ProjectedPlayerPerformance[] => {
    const teamInjuries = injuries.filter((i) => i.teamSide === side);
    return Array.from(store.values())
      .map(({ meta, ptsSum, scoredRuns }) => {
        const avgPts = Number((ptsSum / 10).toFixed(1));
        const injHit = teamInjuries.find(
          (i) => i.playerName.toLowerCase() === meta.name.toLowerCase()
        );
        return {
          playerName: meta.name,
          teamSide: side,
          teamAbbr,
          position: meta.position,
          projectedPoints: avgPts,
          scoreAnytimePct: Math.min(98, Math.max(15, Math.round((scoredRuns / 10) * 100))),
          healthStatus: injHit ? injHit.status : "Healthy",
          roleNote:
            meta.depthOrder === 3
              ? "Injury Replacement"
              : meta.isStarter
                ? meta.usageRank === 1
                  ? "Starting #1 Option"
                  : "Active Starter"
                : "Key Bench Rotation",
          isStarter: meta.isStarter,
          usageBoosted: hasOutStar && meta.isStarter && meta.usageRank <= 2,
        };
      })
      .sort((a, b) => b.projectedPoints - a.projectedPoints)
      .slice(0, 3);
  };

  const topProjectedScorers = [
    ...buildTopScorers(awayPlayerTotals, "away", teams.away.abbreviation, awayHasOutStar),
    ...buildTopScorers(homePlayerTotals, "home", teams.home.abbreviation, homeHasOutStar),
  ].sort((a, b) => b.projectedPoints - a.projectedPoints);

  const otProbabilityPct = Math.round((otCount / 10) * 100);
  const closeGameProbabilityPct = Math.round((closeGamesCount / 10) * 100);
  const penaltyExtraMin = Math.max(
    -12,
    Math.min(
      18,
      Math.round((avgAwayPen + avgHomePen - defaults.basePenaltiesPerTeam * 2) * 0.45)
    )
  );
  const otExtraMin = Math.round((otProbabilityPct / 100) * 20);
  const estimatedTotalMinutes = Math.max(
    defaults.minDurationMin,
    Math.min(
      defaults.maxDurationMin,
      defaults.baseDurationMin + penaltyExtraMin + otExtraMin
    )
  );
  const fracDone =
    state === "final"
      ? 1
      : state === "live"
        ? Math.min(0.92, Math.max(0.08, (completedPeriodsCount + 0.5) / defaults.periods))
        : 0;
  const estimatedRemainingMinutes =
    state === "final"
      ? 0
      : Math.max(5, Math.round(estimatedTotalMinutes * (1 - fracDone)));
  const startAnchorMs =
    state === "upcoming" && match.dateMs > Date.now() ? match.dateMs : Date.now();
  const estimatedFinishTimeLabel =
    state === "final"
      ? "Completed"
      : formatAppTime(
          startAnchorMs + estimatedRemainingMinutes * 60 * 1000,
          getClockFormat()
        );

  const topFactor = [...factorLedger].sort((a, b) => b.edgePoints - a.edgePoints)[0];
  const analystSummary =
    state === "final"
      ? `Final score recorded (${teams.away.abbreviation} ${awayLiveScore} – ${teams.home.abbreviation} ${homeLiveScore}). Model recap weighted ${topFactor?.label || "team efficiency"} as the biggest pre-game factor.`
      : `Across 10 simulations using active game-day lineups (${awayLineupData.lineupSnapshot.activeRotationSize}-man ${teams.away.abbreviation} vs ${homeLineupData.lineupSnapshot.activeRotationSize}-man ${teams.home.abbreviation} rotation), season splits, rest/fatigue, ${injuries.length} injury listings, and news morale, ${projectedWinnerName} wins ${Math.max(awayWins, homeWins)} of 10 runs (avg ${teams.away.abbreviation} ${avgAwayScore} – ${teams.home.abbreviation} ${avgHomeScore}). Biggest driver: ${topFactor ? `${topFactor.label} (${topFactor.edgeSummary})` : "balanced matchup"}.`;

  const bundle: GameSimulationBundle = {
    eventId: match.espnEventId || match.id,
    mode:
      state === "final"
        ? "postgame_recap"
        : state === "live"
          ? "live_updated"
          : "pregame_locked",
    simulatedAt: Date.now(),
    stateFingerprint,
    simulationCount: 10,
    awayAbbr: teams.away.abbreviation,
    homeAbbr: teams.home.abbreviation,
    awayName: teams.away.teamName,
    homeName: teams.home.teamName,
    awayWinPct,
    homeWinPct,
    tiePct,
    projectedWinnerSide,
    projectedWinnerName,
    projectedWinnerAbbr,
    projectedAwayScore: avgAwayScore,
    projectedHomeScore: avgHomeScore,
    projectedMargin: Math.abs(avgHomeScore - avgAwayScore),
    projectedTotalPoints: avgAwayScore + avgHomeScore,
    closeGameProbabilityPct,
    confidenceLabel,
    awaySnapshot: teams.away,
    homeSnapshot: teams.home,
    awayLineup: awayLineupData.lineupSnapshot,
    homeLineup: homeLineupData.lineupSnapshot,
    factorLedger,
    marketContext,
    periodProjections,
    topProjectedScorers,
    projectedAwayPenalties: avgAwayPen,
    projectedHomePenalties: avgHomePen,
    scoringUnit: defaults.scoringUnit,
    penaltyUnit: defaults.penaltyUnit,
    penaltyCardLabel:
      defaults.penaltyUnit === "fouls"
        ? "Avg Fouls"
        : defaults.penaltyUnit === "flags"
          ? "Avg Flags"
          : defaults.penaltyUnit === "errors"
            ? "Avg Errors"
            : "Avg Penalties",
    overtimeProbabilityPct: otProbabilityPct,
    injuries,
    awayMorale,
    homeMorale,
    estimatedTotalMinutes,
    estimatedRemainingMinutes,
    estimatedFinishTimeLabel,
    runs,
    analystSummary,
  };

  setBounded(simMemoryCache, stateFingerprint, bundle);
  if (typeof window !== "undefined" && state === "upcoming") {
    try {
      sessionStorage.setItem(
        `${SIM_CACHE_PREFIX}${stateFingerprint}`,
        JSON.stringify(bundle)
      );
    } catch {
      // ignore
    }
  }

  return bundle;
}