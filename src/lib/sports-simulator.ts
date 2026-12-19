// src/lib/sports-simulator.ts
/**
 * ============================================================================
 * RABBiT TV — 5,500-RUN PRO MONTE CARLO SPORTS SIMULATION & PROBABILITY ENGINE
 * ============================================================================
 * Strictly separated from verified live scoreboard truth:
 *
 * 1. 5,500 Mathematical Monte Carlo Simulations (<10ms on mobile):
 *    - Eliminates small-sample coin-flip noise (std error drops to ~0.8%).
 *    - Displays 10 representative sample runs (#1–#10) while headline Win %,
 *      Projected Score, Period Averages, Scorers, Penalties & Finish Time are
 *      computed across all 5,500 simulated games.
 *
 * 2. Full Multi-Factor Pro Analytics (100% Free Public ESPN Endpoints):
 *    - Devigged Vegas Spread & Moneyline Market Anchor (`pickcenter`)
 *    - Confirmed Starting Goalies (NHL SV%/GAA) & Starting Pitchers (MLB ERA/WHIP)
 *    - Sport-Calibrated Pythagorean Win Expectation (NBA 13.91, NFL 2.37,
 *      NHL 2.15, MLB 1.83, Soccer 1.70) + Point Differential
 *    - Sport-Specific Efficiency: NBA Four Factors (eFG%, Rebounds, Turnovers),
 *      NHL Special Teams (PP% vs PK%), Outdoor Weather (Wind/Temp/Rain/Snow)
 *    - Active Game-Day Starting Lineup & Key Rotation (Depth Chart + Confirmed
 *      Lineups) with low-probability (~3.5%) emergency injury substitution
 *    - Schedule Rest / Back-to-Back (0-day fatigue) / Road Trip / H2H
 *    - Official Injury Reports & Public Team News Morale Sentiment
 *    - Built-In Self-Checking Accuracy & Calibration Ledger (`localStorage`)
 *
 * 3. Pre-Game Lock vs. Live Event-Driven Recalculation:
 *    - Pre-Game: Runs 5,500 simulations ONCE and locks in sessionStorage.
 *    - Live: Re-runs 5,500 simulations automatically on every score change OR
 *      major probability-shifting detail (penalty/power play, turnover, red
 *      card, ejection, injury update, or ESPN live WP swing).
 *    - Tracked Game Alerts: Exports `runTrackedGameMiniProbability()` so live
 *      game tracker notifications include a clean mini note showing ONLY the
 *      tracked team's Win / Lose probability percentage.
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

export const SIMULATION_RUN_COUNT = 5500;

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
  pythagoreanWinPct: number;
  restDays: number | null;
  isBackToBack: boolean;
  roadTripGames: number;
  ppg: number;
  pointsAgainst: number;
  fgPct: number;
  threePtPct: number; // NBA 3P% | NHL Power Play %
  ftPct: number; // NBA FT% | NHL Penalty Kill %
  reboundsOrShots: number;
  turnoversPerGame: number;
  penaltiesPerGame: number;
  paceIndex: number;
  atsRecord?: string;
}

export interface ProbableStarterInfo {
  teamSide: "away" | "home";
  teamAbbr: string;
  playerName: string;
  roleLabel: string; // "Starting Goalie" | "Starting Pitcher"
  primaryStatLabel: string; // e.g. ".918 SV% • 2.41 GAA" or "3.12 ERA • 1.09 WHIP"
  impactDelta: number; // positive helps this team (reduces opponent scoring)
}

export interface WeatherImpactInfo {
  displayLabel: string;
  tempF?: number;
  windMph?: number;
  isPrecipitation: boolean;
  scoringMultiplier: number; // e.g. 0.91 in heavy wind/snow, 1.0 indoors
}

export interface PlayerInjuryItem {
  id: string;
  playerName: string;
  position: string;
  teamSide: "away" | "home";
  teamAbbr: string;
  status: string;
  detail: string;
  impactWeight: number;
  inGameRiskPct: number;
}

export interface TeamMoraleSignal {
  teamSide: "away" | "home";
  teamName: string;
  teamAbbr: string;
  moraleScore: number;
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
  edgePoints: number;
  edgeSummary: string;
}

export interface MarketContextSnapshot {
  spreadLabel?: string;
  homeSpreadNum?: number; // negative means home favored (e.g. -2.5)
  overUnder?: number;
  awayMoneyLine?: number;
  homeMoneyLine?: number;
  deviggedHomeProbPct?: number;
  espnPredictorHomePct?: number;
  liveWinProbHomePct?: number;
  venueName?: string;
  isHighAltitude?: boolean;
  isIndoor?: boolean;
  weather?: WeatherImpactInfo;
  awayProbableStarter?: ProbableStarterInfo;
  homeProbableStarter?: ProbableStarterInfo;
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

export interface SimulationAccuracySummary {
  gradedGames: number;
  winnerHits: number;
  hitRatePct: number;
  avgMarginError: number;
  brierScore: number;
  calibrationDamping: number; // 0.85..1.05 auto-calibration multiplier
}

export interface GameSimulationBundle {
  eventId: string;
  mode: "pregame_locked" | "live_updated" | "postgame_recap";
  simulatedAt: number;
  stateFingerprint: string;
  simulationCount: number;

  awayAbbr: string;
  homeAbbr: string;
  awayName: string;
  homeName: string;

  // Averaged 5,500-Simulation Core Outcome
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
  closeGameProbabilityPct: number;
  confidenceLabel: "High Consensus" | "Moderate Edge" | "Toss-Up / Volatile";

  // Deep Stat Snapshots, Active Game Lineups & Factor Ledger
  awaySnapshot: TeamSplitSnapshot;
  homeSnapshot: TeamSplitSnapshot;
  awayLineup: TeamLineupSnapshot;
  homeLineup: TeamLineupSnapshot;
  factorLedger: SimulationFactorEdge[];
  marketContext: MarketContextSnapshot;
  accuracyLedger: SimulationAccuracySummary;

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

  // 10 Sample Runs (sampled evenly from all 5,500 runs) + Analytical Readout
  runs: SingleSimulationRun[];
  analystSummary: string;
}

export interface TrackedMiniProbabilityResult {
  awayWinPct: number;
  homeWinPct: number;
  tiePct: number;
  trackedTeamName: string;
  trackedTeamAbbr: string;
  trackedWinPct: number;
  trackedLosePct: number;
  /** Ultra-clean single-line mini note showing ONLY the tracked team's win/lose % */
  miniNote: string;
  simulationCount: number;
}

interface RosterCandidate {
  id: string;
  name: string;
  position: string;
  jersey?: string;
  avgPoints: number;
  usageRank: number;
  isStarter: boolean;
  depthOrder: number;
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

interface StoredPreGamePrediction {
  eventId: string;
  category: LiveSportCategoryId;
  awayAbbr: string;
  homeAbbr: string;
  predAwayScore: number;
  predHomeScore: number;
  predHomeWinProb: number; // 0..1
  savedAt: number;
  graded?: boolean;
  actualAwayScore?: number;
  actualHomeScore?: number;
  hit?: boolean;
  marginError?: number;
  brier?: number;
}

const SIM_CACHE_PREFIX = "rabtv_sim5500_v5_";
const ROSTER_CACHE_PREFIX = "rabtv_sim_roster_v2_";
const DEPTH_CACHE_PREFIX = "rabtv_sim_depth_v1_";
const NEWS_CACHE_PREFIX = "rabtv_sim_news_v2_";
const STATS_CACHE_PREFIX = "rabtv_sim_tstats_v2_";
const SCHED_CACHE_PREFIX = "rabtv_sim_sched_v2_";
const ACCURACY_LEDGER_KEY = "rabtv_sim_accuracy_ledger_v1";

const simMemoryCache = new Map<string, GameSimulationBundle>();
const rosterMemCache = new Map<string, { ts: number; players: RosterCandidate[] }>();
const depthMemCache = new Map<string, { ts: number; players: RosterCandidate[] }>();
const newsMemCache = new Map<string, { ts: number; articles: any[] }>();
const teamStatsMemCache = new Map<string, { ts: number; stats: Record<string, number> }>();
const scheduleMemCache = new Map<string, { ts: number; events: any[] }>();

const HIGH_ALTITUDE_VENUES_RE =
  /\b(ball arena|empower field|coors field|delta center|vivint|denver|salt lake city|utah|mexico city|estadio azteca)\b/i;

const MAJOR_EVENT_RE =
  /\b(goal|touchdown|home run|penalty|power play|red card|ejection|flagrant|turnover|interception|fumble|injury|injured|foul out|pull goalie|empty net|grand slam|double play)\b/i;

function setBounded<K, V>(map: Map<K, V>, k: K, v: V, max = 36): void {
  if (map.has(k)) map.delete(k);
  else if (map.size >= max) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(k, v);
}

/** Deterministic seeded PRNG (Mulberry32) */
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

function sampleFootballPeriodPoints(rng: () => number, expectedPts: number): number {
  const drives = Math.max(1, Math.round(sampleNormal(rng, 2.75, 0.7)));
  const ptsPerDrive = expectedPts / 2.75;
  const tdProb = Math.max(0.05, Math.min(0.55, (ptsPerDrive * 0.68) / 7));
  const fgProb = Math.max(0.06, Math.min(0.40, (ptsPerDrive * 0.30) / 3));
  let pts = 0;
  for (let d = 0; d < drives; d++) {
    const roll = rng();
    if (roll < tdProb) {
      const xpRoll = rng();
      pts += xpRoll < 0.94 ? 7 : xpRoll < 0.98 ? 8 : 6;
    } else if (roll < tdProb + fgProb) {
      pts += 3;
    } else if (roll > 0.994) {
      pts += 2;
    }
  }
  return pts;
}

/** Converts American moneyline odds (e.g. -155, +135) into raw implied probability */
function americanOddsToImpliedProb(odds: number): number | null {
  if (!Number.isFinite(odds) || odds === 0 || Math.abs(odds) < 100) return null;
  if (odds < 0) return Math.abs(odds) / (Math.abs(odds) + 100);
  return 100 / (odds + 100);
}

/** Devigs a 2-way moneyline pair into true vig-free home win probability */
function devigMoneylineHomeProb(
  homeMl?: number,
  awayMl?: number
): number | null {
  if (homeMl === undefined || awayMl === undefined) return null;
  const pHome = americanOddsToImpliedProb(homeMl);
  const pAway = americanOddsToImpliedProb(awayMl);
  if (pHome === null || pAway === null || pHome + pAway <= 0) return null;
  return pHome / (pHome + pAway);
}

/** Sport-calibrated Pythagorean Win Expectation: PF^k / (PF^k + PA^k) */
function computePythagoreanWinPct(
  category: LiveSportCategoryId,
  pf: number,
  pa: number
): number {
  if (!Number.isFinite(pf) || !Number.isFinite(pa) || pf <= 0 || pa <= 0) return 0.5;
  const exp =
    category === "basketball"
      ? 13.91
      : category === "american-football"
        ? 2.37
        : category === "hockey"
          ? 2.15
          : category === "baseball"
            ? 1.83
            : 1.70;
  const pfPow = Math.pow(pf, exp);
  const paPow = Math.pow(pa, exp);
  const denom = pfPow + paPow;
  if (!Number.isFinite(denom) || denom <= 0) return 0.5;
  return Math.max(0.12, Math.min(0.88, pfPow / denom));
}

// ============================================================================
// SELF-CHECKING ACCURACY & CALIBRATION LEDGER
// ============================================================================

function readAccuracyStore(): Record<string, StoredPreGamePrediction> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(ACCURACY_LEDGER_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeAccuracyStore(store: Record<string, StoredPreGamePrediction>): void {
  if (typeof window === "undefined") return;
  try {
    // Cap to most recent 120 games so storage stays tiny on streaming sticks
    const entries = Object.entries(store)
      .sort((a, b) => (b[1].savedAt || 0) - (a[1].savedAt || 0))
      .slice(0, 120);
    localStorage.setItem(ACCURACY_LEDGER_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // ignore quota errors
  }
}

function savePreGamePredictionToLedger(rec: StoredPreGamePrediction): void {
  const store = readAccuracyStore();
  // Lock the original pre-game pick (never overwrite after grading)
  if (store[rec.eventId]?.graded) return;
  store[rec.eventId] = rec;
  writeAccuracyStore(store);
}

export function gradeCompletedGameInLedger(params: {
  eventId: string;
  actualAwayScore: number;
  actualHomeScore: number;
}): void {
  if (!params.eventId) return;
  const store = readAccuracyStore();
  const rec = store[params.eventId];
  if (!rec || rec.graded) return;

  const actualHomeWon =
    params.actualHomeScore > params.actualAwayScore
      ? 1
      : params.actualHomeScore < params.actualAwayScore
        ? 0
        : 0.5;
  const predHomeFav = rec.predHomeWinProb >= 0.5;
  const hit =
    actualHomeWon === 0.5
      ? true
      : predHomeFav
        ? actualHomeWon === 1
        : actualHomeWon === 0;

  const predMargin = rec.predHomeScore - rec.predAwayScore;
  const actualMargin = params.actualHomeScore - params.actualAwayScore;
  const marginError = Math.abs(predMargin - actualMargin);
  const brier = Math.pow(rec.predHomeWinProb - actualHomeWon, 2);

  store[params.eventId] = {
    ...rec,
    graded: true,
    actualAwayScore: params.actualAwayScore,
    actualHomeScore: params.actualHomeScore,
    hit,
    marginError: Number(marginError.toFixed(1)),
    brier: Number(brier.toFixed(4)),
  };
  writeAccuracyStore(store);
}

export function getSimulationAccuracyLedger(): SimulationAccuracySummary {
  const store = readAccuracyStore();
  const graded = Object.values(store).filter((r) => r.graded);
  if (graded.length === 0) {
    return {
      gradedGames: 0,
      winnerHits: 0,
      hitRatePct: 0,
      avgMarginError: 0,
      brierScore: 0,
      calibrationDamping: 1.0,
    };
  }

  const hits = graded.filter((r) => r.hit).length;
  const avgErr =
    graded.reduce((s, r) => s + (r.marginError || 0), 0) / graded.length;
  const avgBrier =
    graded.reduce((s, r) => s + (r.brier || 0.22), 0) / graded.length;

  // Auto-calibration damping: if historical Brier > 0.23 after 6+ graded games,
  // gently pull extreme probabilities slightly closer to 50% so odds stay honest!
  let damping = 1.0;
  if (graded.length >= 6) {
    if (avgBrier > 0.245) damping = 0.88;
    else if (avgBrier > 0.225) damping = 0.94;
    else if (avgBrier < 0.185) damping = 1.03;
  }

  return {
    gradedGames: graded.length,
    winnerHits: hits,
    hitRatePct: Math.round((hits / graded.length) * 100),
    avgMarginError: Number(avgErr.toFixed(1)),
    brierScore: Number(avgBrier.toFixed(3)),
    calibrationDamping: damping,
  };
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

function getPeriodScoringWeights(category: LiveSportCategoryId, periods: number): number[] {
  if (category === "basketball" && periods === 4) {
    // NBA: Q1/Q3 opening & halftime bursts slightly outscore tighter Q2/Q4 half-court stretches
    return [0.258, 0.246, 0.254, 0.242];
  }
  if (category === "hockey" && periods === 3) {
    // NHL: P2 long-change & P3 late push/empty-netters outscore P1
    return [0.305, 0.340, 0.355];
  }
  if (category === "american-football" && periods === 4) {
    // NFL: Q2 & Q4 two-minute drills produce the highest scoring shares
    return [0.215, 0.285, 0.230, 0.270];
  }
  if (category === "baseball" && periods === 9) {
    // MLB: 1st inning top-of-order peak, slight taper by 9th
    return [0.135, 0.105, 0.115, 0.115, 0.112, 0.110, 0.108, 0.105, 0.095];
  }
  if (category === "football" && periods === 2) {
    // Soccer: 2nd half scores noticeably more due to fatigue & open play
    return [0.455, 0.545];
  }
  return Array.from({ length: Math.max(1, periods) }, () => 1 / Math.max(1, periods));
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
  if (!Number.isFinite(g) || g <= 0) return 0.5;
  return (w + 0.5 * ot + 2.5) / (g + 5);
}

function parseStreakBonus(streak?: string): number {
  if (!streak) return 0;
  const m = String(streak).trim().toUpperCase().match(/^([WL])(\d+)$/);
  if (!m) return 0;
  const n = Math.min(8, parseInt(m[2], 10) || 0);
  return m[1] === "W" ? n * 0.011 : -n * 0.011;
}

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
    restDays = diffHours < 30 ? 0 : Math.min(7, Math.max(1, Math.floor((diffHours - 6) / 24)));
  }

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

/** Extracts confirmed Starting Goalie (NHL) or Starting Pitcher (MLB) from ESPN probables */
function extractProbableStarter(
  category: LiveSportCategoryId,
  comp: any,
  side: "away" | "home",
  teamAbbr: string
): ProbableStarterInfo | undefined {
  if (category !== "hockey" && category !== "baseball") return undefined;
  const probables: any[] = Array.isArray(comp?.probables) ? comp.probables : [];
  if (probables.length === 0) return undefined;

  const p = probables[0];
  const ath = p?.athlete || {};
  const name = String(ath.shortName || ath.displayName || "").trim();
  if (!name) return undefined;

  const stats: any[] = Array.isArray(p?.statistics) ? p.statistics : [];
  const findStat = (keys: string[]): number | null => {
    for (const k of keys) {
      const hit = stats.find(
        (s) =>
          String(s?.name || "").toLowerCase() === k ||
          String(s?.abbreviation || "").toLowerCase() === k
      );
      if (hit) {
        const v = parseFloat(String(hit.displayValue ?? hit.value ?? "").replace(/[^0-9.-]/g, ""));
        if (Number.isFinite(v)) return v;
      }
    }
    return null;
  };

  if (category === "hockey") {
    const svRaw = findStat(["savepct", "sv%", "savepercentage"]);
    const gaa = findStat(["goalsagainstaverage", "gaa", "avggoalsagainst"]);
    const svPct = svRaw !== null ? (svRaw > 1 ? svRaw / 100 : svRaw) : null;
    // League avg NHL goalie ~ .904 SV% / 2.95 GAA
    let delta = 0;
    if (svPct !== null && svPct >= 0.84 && svPct <= 0.96) {
      delta += (svPct - 0.904) * 14; // +0.015 SV% ≈ +0.21 goals saved
    }
    if (gaa !== null && gaa >= 1.2 && gaa <= 5.5) {
      delta += (2.95 - gaa) * 0.18;
    }
    delta = Math.max(-0.48, Math.min(0.48, delta));
    const statLabel = [
      svPct !== null ? `${svPct.toFixed(3)} SV%` : "",
      gaa !== null ? `${gaa.toFixed(2)} GAA` : "",
    ]
      .filter(Boolean)
      .join(" • ");

    return {
      teamSide: side,
      teamAbbr,
      playerName: name,
      roleLabel: "Starting Goalie",
      primaryStatLabel: statLabel || "Confirmed Starter",
      impactDelta: Number(delta.toFixed(2)),
    };
  }

  // MLB Starting Pitcher
  const era = findStat(["era", "earnedrunaverage"]);
  const whip = findStat(["whip"]);
  // League avg MLB starter ~ 4.15 ERA / 1.28 WHIP
  let delta = 0;
  if (era !== null && era >= 1.0 && era <= 8.5) {
    delta += (4.15 - era) * 0.28;
  }
  if (whip !== null && whip >= 0.7 && whip <= 2.1) {
    delta += (1.28 - whip) * 0.55;
  }
  delta = Math.max(-0.90, Math.min(0.90, delta));
  const statLabel = [
    era !== null ? `${era.toFixed(2)} ERA` : "",
    whip !== null ? `${whip.toFixed(2)} WHIP` : "",
  ]
    .filter(Boolean)
    .join(" • ");

  return {
    teamSide: side,
    teamAbbr,
    playerName: name,
    roleLabel: "Starting Pitcher",
    primaryStatLabel: statLabel || "Probable Starter",
    impactDelta: Number(delta.toFixed(2)),
  };
}

/** Extracts outdoor stadium weather (temperature, wind, rain/snow) from summary.gameInfo.weather */
function extractOutdoorWeather(
  category: LiveSportCategoryId,
  summaryJson: any
): WeatherImpactInfo | undefined {
  const venue = summaryJson?.gameInfo?.venue;
  if (venue?.indoor === true || category === "basketball" || category === "hockey") {
    return undefined;
  }
  const w = summaryJson?.gameInfo?.weather;
  if (!w || typeof w !== "object") return undefined;

  const tempF = Number.isFinite(Number(w.temperature)) ? Number(w.temperature) : undefined;
  const windMph = Number.isFinite(Number(w.gust || w.windSpeed || w.wind))
    ? Number(w.gust || w.windSpeed || w.wind)
    : undefined;
  const condStr = String(w.displayValue || w.conditionId || "").trim();
  const isPrecip = /\b(rain|snow|sleet|storm|shower|thunder|wet|blizzard)\b/i.test(condStr);

  let mult = 1.0;
  if (windMph !== undefined && windMph >= 14) {
    // Strong wind noticeably lowers NFL passing & MLB/Soccer scoring efficiency
    mult -= Math.min(0.11, (windMph - 12) * 0.008);
  }
  if (isPrecip) {
    mult -= 0.045;
  }
  if (tempF !== undefined && tempF <= 34) {
    mult -= 0.035; // Freezing outdoor ball/turf
  } else if (category === "baseball" && tempF !== undefined && tempF >= 84) {
    mult += 0.04; // Hot summer air carries baseballs further
  }

  const bits: string[] = [];
  if (tempF !== undefined) bits.push(`${Math.round(tempF)}°F`);
  if (condStr) bits.push(condStr);
  if (windMph !== undefined && windMph > 0) bits.push(`${Math.round(windMph)} mph wind`);
  if (bits.length === 0) return undefined;

  return {
    displayLabel: bits.join(" • "),
    tempF,
    windMph,
    isPrecipitation: isPrecip,
    scoringMultiplier: Number(Math.max(0.84, Math.min(1.06, mult)).toFixed(3)),
  };
}

function extractMarketContext(
  match: LiveSportMatch,
  category: LiveSportCategoryId,
  summaryJson: any,
  awayComp: any,
  homeComp: any,
  awayAbbr: string,
  homeAbbr: string,
  awayForm: ScheduleFormInfo
): MarketContextSnapshot {
  const pc = Array.isArray(summaryJson?.pickcenter) ? summaryJson.pickcenter[0] : null;
  const spreadLabel = pc?.details ? String(pc.details).trim() : undefined;
  const overUnderRaw = Number(pc?.overUnder);
  const overUnder =
    Number.isFinite(overUnderRaw) && overUnderRaw > 0 ? overUnderRaw : undefined;

  // Extract numeric home spread (negative means Home is favored, positive means Away is favored)
  let homeSpreadNum: number | undefined;
  const rawSpread = Number(pc?.spread);
  if (Number.isFinite(rawSpread) && rawSpread !== 0) {
    homeSpreadNum = rawSpread;
  } else if (spreadLabel) {
    const m = spreadLabel.match(/([A-Z]{2,4})\s*([+-]?\d+(?:\.\d+)?)/i);
    if (m) {
      const favTeam = m[1].toUpperCase();
      const val = parseFloat(m[2]);
      if (Number.isFinite(val)) {
        homeSpreadNum = favTeam === homeAbbr ? val : -val;
      }
    }
  }

  const homeMoneyLine = Number.isFinite(Number(pc?.homeTeamOdds?.moneyLine))
    ? Number(pc.homeTeamOdds.moneyLine)
    : undefined;
  const awayMoneyLine = Number.isFinite(Number(pc?.awayTeamOdds?.moneyLine))
    ? Number(pc.awayTeamOdds.moneyLine)
    : undefined;

  const devigHome = devigMoneylineHomeProb(homeMoneyLine, awayMoneyLine);
  const deviggedHomeProbPct =
    devigHome !== null ? Math.round(devigHome * 100) : undefined;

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
  const weather = extractOutdoorWeather(category, summaryJson);

  const awayProbableStarter = extractProbableStarter(category, awayComp, "away", awayAbbr);
  const homeProbableStarter = extractProbableStarter(category, homeComp, "home", homeAbbr);

  const seasonSeries = Array.isArray(summaryJson?.seasonseries)
    ? summaryJson.seasonseries[0]
    : null;
  let headToHeadSummary = seasonSeries?.summary
    ? String(seasonSeries.summary).trim()
    : undefined;
  if (!headToHeadSummary && awayForm.h2hWins + awayForm.h2hLosses > 0) {
    headToHeadSummary = `Season H2H: ${awayAbbr} ${awayForm.h2hWins}–${awayForm.h2hLosses}`;
  }

  const officialsCount = Array.isArray(summaryJson?.gameInfo?.officials)
    ? summaryJson.gameInfo.officials.length
    : undefined;

  return {
    spreadLabel,
    homeSpreadNum,
    overUnder,
    awayMoneyLine,
    homeMoneyLine,
    deviggedHomeProbPct,
    espnPredictorHomePct,
    liveWinProbHomePct,
    venueName,
    isHighAltitude,
    isIndoor,
    weather,
    awayProbableStarter,
    homeProbableStarter,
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
  const cat = (match.category as LiveSportCategoryId) || "basketball";
  const defaults = getSportDefaults(cat);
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
      cat === "hockey"
        ? ["powerplaypct", "pp%"]
        : ["threepointfieldgoalpct", "3p%", "3pt%"],
      cat === "hockey" ? 21 : 35,
      5,
      65
    );
    const ftPct = pickStat(
      seasonStats,
      boxStats,
      cat === "hockey" ? ["penaltykillpct", "pk%"] : ["freethrowpct", "ft%"],
      cat === "hockey" ? 80 : 78,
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

    let penaltiesPerGame = pickStat(
      seasonStats,
      boxStats,
      penKeys,
      defaults.basePenaltiesPerTeam,
      defaults.minPenPerTeam,
      defaults.maxPenPerTeam
    );
    if (cat === "hockey" && penaltiesPerGame === defaults.basePenaltiesPerTeam) {
      const pimPerGame = pickStat(
        seasonStats,
        boxStats,
        ["avgpenaltyminutes", "pimpergame"],
        0,
        4,
        16
      );
      if (pimPerGame > 0) {
        penaltiesPerGame = Math.max(
          defaults.minPenPerTeam,
          Math.min(defaults.maxPenPerTeam, pimPerGame / 2.2)
        );
      }
    }

    const paceRaw = (ppg + pointsAgainst) / Math.max(1, defaults.baseScorePerTeam * 2);
    const paceIndex = Math.max(0.86, Math.min(1.16, Number(paceRaw.toFixed(3))));
    const pythagoreanWinPct = Number(computePythagoreanWinPct(cat, ppg, pointsAgainst).toFixed(3));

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
      pythagoreanWinPct,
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

function isScoringPositionForSport(category: LiveSportCategoryId, pos: string): boolean {
  const p = String(pos || "").toUpperCase().trim();
  if (!p) return true;
  if (category === "hockey") return p !== "G" && p !== "GK";
  if (category === "american-football") return /^(QB|RB|FB|WR|TE|PK|K)$/.test(p);
  if (category === "baseball") return !/^(P|SP|RP|CP|LHP|RHP)$/.test(p);
  if (category === "football") return p !== "G" && p !== "GK";
  return true;
}

function getSportLineupLimits(category: LiveSportCategoryId): {
  starterSlots: number;
  activeRotationMax: number;
} {
  switch (category) {
    case "basketball":
      return { starterSlots: 5, activeRotationMax: 8 };
    case "hockey":
      return { starterSlots: 5, activeRotationMax: 9 };
    case "american-football":
      return { starterSlots: 5, activeRotationMax: 7 };
    case "baseball":
      return { starterSlots: 9, activeRotationMax: 9 };
    case "football":
      return { starterSlots: 6, activeRotationMax: 8 };
    default:
      return { starterSlots: 5, activeRotationMax: 8 };
  }
}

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

/** Extracts a fingerprint of the latest major probability-changing play (score, penalty, turnover, ejection, etc.) */
function buildMajorEventSignature(liveDetail?: MatchLiveStatsDetail | null): string {
  if (!liveDetail || !Array.isArray(liveDetail.plays) || liveDetail.plays.length === 0) {
    return "0";
  }
  const plays = liveDetail.plays;
  for (let i = plays.length - 1; i >= Math.max(0, plays.length - 15); i--) {
    const p = plays[i];
    if (
      p.isScoringPlay ||
      p.kind === "penalty" ||
      MAJOR_EVENT_RE.test(`${p.typeLabel} ${p.description}`)
    ) {
      return `${p.id}:${p.kind}:${p.periodLabel}:${p.clock}`;
    }
  }
  return String(plays.length);
}

/**
 * Runs 5,500 extensive, sport-calibrated Monte Carlo simulations and aggregates
 * all 5,500 outcomes into a high-precision, well-calibrated projection bundle.
 */
export async function runTenGameSimulations(params: {
  match: LiveSportMatch;
  liveDetail?: MatchLiveStatsDetail | null;
  preloadedSummaryJson?: any;
  forceResimulate?: boolean;
  rerunNonce?: number;
  signal?: AbortSignal;
}): Promise<GameSimulationBundle> {
  const {
    match,
    liveDetail,
    preloadedSummaryJson,
    forceResimulate,
    rerunNonce = 0,
    signal,
  } = params;
  const category = (match.category as LiveSportCategoryId) || "basketball";
  const defaults = getSportDefaults(category);
  const isLowRam = getHardwareLimits().effectiveMode === "low";

  const state = liveDetail?.state || match.state || "upcoming";
  const awayLiveScore =
    Number(liveDetail?.awayTeam?.score ?? match.awayTeam?.score ?? 0) || 0;
  const homeLiveScore =
    Number(liveDetail?.homeTeam?.score ?? match.homeTeam?.score ?? 0) || 0;
  const statusSig = liveDetail?.statusText || match.statusText || "pre";
  const majorEventSig = buildMajorEventSignature(liveDetail);

  // Pre-game locks per eventId (runs 5,500 sims ONCE); live games recalculate on EVERY score or major event!
  const stateFingerprint =
    state === "upcoming"
      ? `pre5500:${match.id}`
      : `${state}:${match.id}:${awayLiveScore}-${homeLiveScore}:${statusSig}:${majorEventSig}`;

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

  // 1. Fetch ESPN Summary (or reuse preloadedSummaryJson from background tracker!)
  let summaryJson: any = preloadedSummaryJson || null;
  if (!summaryJson && match.espnSport && match.espnLeague && match.espnEventId) {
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

  // 2. Parallel deep data scrape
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
  const marketContext = extractMarketContext(
    match,
    category,
    summaryJson,
    awayComp,
    homeComp,
    teams.away.abbreviation,
    teams.home.abbreviation,
    awayForm
  );
  const injuries = extractInjuryReport(summaryJson, teams.away, teams.home);
  const awayMorale = analyzeTeamNewsMorale("away", teams.away, awayNews);
  const homeMorale = analyzeTeamNewsMorale("home", teams.home, homeNews);

  // If game is Final, automatically grade any saved pre-game prediction in our calibration ledger!
  if (state === "final") {
    gradeCompletedGameInLedger({
      eventId: match.espnEventId || match.id,
      actualAwayScore: awayLiveScore,
      actualHomeScore: homeLiveScore,
    });
  }
  const accuracyLedger = getSimulationAccuracyLedger();

  // 3. BUILD PRO MULTI-FACTOR EDGE MODEL (Pythagorean + Market Devig + Four Factors + Special Teams + Weather + Goalie/Pitcher)
  const awaySeasonWin = parseWinPctFromRecord(teams.away.overallRecord);
  const homeSeasonWin = parseWinPctFromRecord(teams.home.overallRecord);
  const awaySplitWin = parseWinPctFromRecord(teams.away.homeAwaySplitRecord);
  const homeSplitWin = parseWinPctFromRecord(teams.home.homeAwaySplitRecord);
  const awayL10Win = parseWinPctFromRecord(teams.away.lastTen);
  const homeL10Win = parseWinPctFromRecord(teams.home.lastTen);

  // Blend Pythagorean Expectation (40%) + Overall Record (22%) + Home/Road Split (16%) + L10 Form (22%)
  const awayStrength =
    0.40 * teams.away.pythagoreanWinPct +
    0.22 * awaySeasonWin +
    0.16 * awaySplitWin +
    0.22 * awayL10Win +
    parseStreakBonus(teams.away.streak);
  const homeStrength =
    0.40 * teams.home.pythagoreanWinPct +
    0.22 * homeSeasonWin +
    0.16 * homeSplitWin +
    0.22 * homeL10Win +
    parseStreakBonus(teams.home.streak);

  const baseAwayOff = (teams.away.ppg + teams.home.pointsAgainst) / 2;
  const baseHomeOff = (teams.home.ppg + teams.away.pointsAgainst) / 2;

  // Sport-specific efficiency edge (NBA Four Factors / NHL Special Teams)
  let specialEfficiencyEdge = 0;
  if (category === "basketball") {
    const efgDiff = (teams.home.fgPct - teams.away.fgPct) * 0.25 + (teams.home.threePtPct - teams.away.threePtPct) * 0.12;
    const rebDiff = (teams.home.reboundsOrShots - teams.away.reboundsOrShots) * 0.16;
    const tovDiff = (teams.away.turnoversPerGame - teams.home.turnoversPerGame) * 0.35;
    specialEfficiencyEdge = Math.max(-4.5, Math.min(4.5, efgDiff + rebDiff + tovDiff));
  } else if (category === "hockey") {
    // Power Play % vs Opponent Penalty Kill %
    const homePpEdge = (teams.home.threePtPct - (100 - teams.away.ftPct)) * 0.012;
    const awayPpEdge = (teams.away.threePtPct - (100 - teams.home.ftPct)) * 0.012;
    const shotEdge = (teams.home.reboundsOrShots - teams.away.reboundsOrShots) * 0.025;
    specialEfficiencyEdge = Math.max(-0.55, Math.min(0.55, (homePpEdge - awayPpEdge) + shotEdge));
  }

  // Full Net Rating Differential (PF-PA gap) + Four Factors / Special Teams
  const rawNetRatingDiff =
    (teams.home.ppg - teams.home.pointsAgainst) -
    (teams.away.ppg - teams.away.pointsAgainst);
  const efficiencyEdge = rawNetRatingDiff * 0.72 + specialEfficiencyEdge;
  const venueHomeEdge =
    defaults.homeEdgePoints * (marketContext.isHighAltitude ? 1.25 : 1.0);

  // Starting Goalie (NHL) / Starting Pitcher (MLB) Edge
  const homeStarterDelta = marketContext.homeProbableStarter?.impactDelta || 0;
  const awayStarterDelta = marketContext.awayProbableStarter?.impactDelta || 0;
  const probableStarterEdgePts = homeStarterDelta - awayStarterDelta;

  // Rest & Fatigue Edge
  const restDiff =
    teams.home.restDays !== null && teams.away.restDays !== null
      ? Math.max(-2, Math.min(2, teams.home.restDays - teams.away.restDays))
      : 0;
  const b2bDelta = (teams.away.isBackToBack ? 1 : 0) - (teams.home.isBackToBack ? 1 : 0);
  const restEdgePts =
    (b2bDelta * 0.020 + restDiff * 0.007) * defaults.baseScorePerTeam;

  // Pythagorean Form, Streak & Head-to-Head Edge
  const formDelta = homeStrength - awayStrength;
  const h2hNudge =
    awayForm.h2hWins + awayForm.h2hLosses > 0
      ? Math.max(-1, Math.min(1, -awayForm.h2hAvgMargin / Math.max(1, defaults.baseScorePerTeam * 0.12)))
      : 0;
  const formAndH2hEdgePts =
    (formDelta * 0.16 + h2hNudge * 0.014) * defaults.baseScorePerTeam;

  // Realistic Injury Impact (applied to margin so replacement players don't falsely crush the game total!)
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

  // Combine into expected total scoring pace & pure model margin (BEFORE optional market anchor)
  const weatherMult = marketContext.weather?.scoringMultiplier ?? 1.0;
  let expectedTotal = (baseAwayOff + baseHomeOff) * weatherMult;
  if (
    marketContext.overUnder &&
    marketContext.overUnder >= defaults.minScorePerTeam * 1.4 &&
    marketContext.overUnder <= defaults.maxScorePerTeam * 2.2
  ) {
    expectedTotal = 0.55 * expectedTotal + 0.45 * marketContext.overUnder;
  }

  const pureModelHomeMargin =
    (efficiencyEdge +
      venueHomeEdge +
      probableStarterEdgePts +
      restEdgePts +
      formAndH2hEdgePts +
      injuryEdgePts +
      moraleEdgePts) *
    accuracyLedger.calibrationDamping;

  // Single, honest 22% Market Spread anchor applied ONCE before the 5,500 simulations
  // (NEVER double-counted post-simulation, so real team stats & 5,500 sims always govern!)
  let marketSpreadContributionPts = 0;
  let finalExpectedHomeMargin = pureModelHomeMargin;
  if (
    marketContext.homeSpreadNum !== undefined &&
    Math.abs(marketContext.homeSpreadNum) <= defaults.baseScorePerTeam * 0.35
  ) {
    const marketHomeMargin = -marketContext.homeSpreadNum; // -2.5 spread -> home expected +2.5
    finalExpectedHomeMargin = 0.78 * pureModelHomeMargin + 0.22 * marketHomeMargin;
    marketSpreadContributionPts = finalExpectedHomeMargin - pureModelHomeMargin;
  }

  let expectedHomeFull = expectedTotal / 2 + finalExpectedHomeMargin / 2;
  let expectedAwayFull = expectedTotal / 2 - finalExpectedHomeMargin / 2;

  expectedAwayFull = Math.max(
    defaults.minScorePerTeam * 0.88,
    Math.min(defaults.maxScorePerTeam * 1.06, expectedAwayFull)
  );
  expectedHomeFull = Math.max(
    defaults.minScorePerTeam * 0.88,
    Math.min(defaults.maxScorePerTeam * 1.06, expectedHomeFull)
  );

  // Build Human-Readable Factor Ledger
  const makeEdgeRow = (
    id: string,
    label: string,
    icon: string,
    awayDetail: string,
    homeDetail: string,
    homeAdvPts: number
  ): SimulationFactorEdge => {
    const absPts = Math.abs(homeAdvPts);
    const threshold = defaults.baseScorePerTeam > 50 ? 0.45 : 0.07;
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
      category === "basketball"
        ? "Offense, Defense & Four Factors"
        : category === "hockey"
          ? "Goals, Shots & Special Teams"
          : "Offense vs. Defense",
      "⚡",
      category === "hockey"
        ? `${teams.away.ppg} GF • ${teams.away.threePtPct}% PP / ${teams.away.ftPct}% PK`
        : `${teams.away.ppg} PF / ${teams.away.pointsAgainst} PA (Pyth ${Math.round(teams.away.pythagoreanWinPct * 100)}%)`,
      category === "hockey"
        ? `${teams.home.ppg} GF • ${teams.home.threePtPct}% PP / ${teams.home.ftPct}% PK`
        : `${teams.home.ppg} PF / ${teams.home.pointsAgainst} PA (Pyth ${Math.round(teams.home.pythagoreanWinPct * 100)}%)`,
      efficiencyEdge
    ),
    ...(marketContext.awayProbableStarter || marketContext.homeProbableStarter
      ? [
          makeEdgeRow(
            "probable_starters",
            category === "hockey" ? "Starting Goalies" : "Starting Pitchers",
            category === "hockey" ? "🥅" : "⚾",
            marketContext.awayProbableStarter
              ? `${marketContext.awayProbableStarter.playerName} (${marketContext.awayProbableStarter.primaryStatLabel})`
              : "TBD",
            marketContext.homeProbableStarter
              ? `${marketContext.homeProbableStarter.playerName} (${marketContext.homeProbableStarter.primaryStatLabel})`
              : "TBD",
            probableStarterEdgePts
          ),
        ]
      : []),
    ...(marketContext.deviggedHomeProbPct !== undefined || marketContext.spreadLabel
      ? [
          makeEdgeRow(
            "market",
            "Devigged Market & Spread",
            "💹",
            marketContext.awayMoneyLine
              ? `ML ${marketContext.awayMoneyLine > 0 ? `+${marketContext.awayMoneyLine}` : marketContext.awayMoneyLine} (${100 - (marketContext.deviggedHomeProbPct ?? 50)}%)`
              : marketContext.spreadLabel || "Even",
            marketContext.homeMoneyLine
              ? `ML ${marketContext.homeMoneyLine > 0 ? `+${marketContext.homeMoneyLine}` : marketContext.homeMoneyLine} (${marketContext.deviggedHomeProbPct ?? 50}%)`
              : marketContext.spreadLabel || "Even",
            marketSpreadContributionPts
          ),
        ]
      : []),
    makeEdgeRow(
      "venue",
      marketContext.isHighAltitude ? "Home & Altitude" : "Home Venue Edge",
      "🏟️",
      `Road ${teams.away.homeAwaySplitRecord}`,
      `Home ${teams.home.homeAwaySplitRecord}`,
      venueHomeEdge
    ),
    ...(marketContext.weather
      ? [
          makeEdgeRow(
            "weather",
            "Outdoor Weather Impact",
            "🌦️",
            marketContext.weather.displayLabel,
            `${Math.round((marketContext.weather.scoringMultiplier - 1) * 100)}% total scoring pace`,
            0
          ),
        ]
      : []),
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
      "Pythagorean Form, L10 & H2H",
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

  // 4. ACTIVE GAME-DAY STARTING LINEUP & ROTATION POOL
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

  const extractConfirmedGameLineup = (
    side: "away" | "home",
    teamId: string,
    teamAbbr: string
  ): RosterCandidate[] => {
    const out: RosterCandidate[] = [];
    const seen = new Set<string>();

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
        return Number(a?.batOrder || a?.formationPlace || 99) - Number(b?.batOrder || b?.formationPlace || 99);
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

    return [...starterList, ...benchList].map((p, idx) => ({
      ...p,
      usageRank: idx + 1,
    }));
  };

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

    const deduped: RosterCandidate[] = [];
    const seen = new Set<string>();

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

    const activeLineup = deduped
      .slice(0, lineupLimits.activeRotationMax)
      .map((p, idx) => ({
        ...p,
        usageRank: idx + 1,
        isStarter: idx < lineupLimits.starterSlots || p.isStarter,
        depthOrder: idx < lineupLimits.starterSlots ? 1 : 2,
      }));

    const nextManUp = deduped[lineupLimits.activeRotationMax] || null;
    const injuryReplacement = nextManUp
      ? {
          ...nextManUp,
          isStarter: false,
          depthOrder: 3,
          usageRank: lineupLimits.activeRotationMax + 1,
        }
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
  const awayHasOutStar = injuries.some((i) => i.teamSide === "away" && i.inGameRiskPct >= 80);
  const homeHasOutStar = injuries.some((i) => i.teamSide === "home" && i.inGameRiskPct >= 80);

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

  // 5. RUN 5,500 SPORT-CALIBRATED MONTE CARLO SIMULATIONS (Ultra-Fast Loop)
  const N = SIMULATION_RUN_COUNT;
  const effectiveSeed =
    forceResimulate || rerunNonce > 0
      ? `${stateFingerprint}:rerun:${rerunNonce}:${Date.now()}`
      : stateFingerprint;
  const rng = createSeededRng(effectiveSeed);

  // Sample 10 evenly-spaced runs out of 5,500 for the "Sample 10 Runs" tab
  const sampleStride = Math.floor(N / 10);
  const sampleRuns: SingleSimulationRun[] = [];

  const periodWeights = getPeriodScoringWeights(category, defaults.periods);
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
  let playerDistRuns = 0;

  const questionablePool = injuries.filter(
    (i) => !outNames.has(i.playerName.toLowerCase())
  );

  // Pre-compute NHL power-play / penalty-kill scoring multiplier per penalty
  const penBoostFactor =
    category === "hockey"
      ? 0.048 + ((teams.home.threePtPct + teams.away.threePtPct) / 2 - 20) * 0.001
      : category === "basketball"
        ? 0.004
        : 0.008;

  const simulateOnePeriod = (expectedPeriodScore: number, scale = 1): number => {
    const exp = Math.max(0.05, expectedPeriodScore * scale);
    if (category === "american-football") return sampleFootballPeriodPoints(rng, exp);
    if (category === "hockey" || category === "baseball" || category === "football") {
      return samplePoisson(rng, exp);
    }
    return Math.max(0, Math.round(sampleNormal(rng, exp, defaults.periodSigma * Math.sqrt(scale))));
  };

  for (let r = 1; r <= N; r++) {
    let runAway = 0;
    let runHome = 0;

    const gamePaceShift =
      category === "basketball"
        ? Math.max(0.92, Math.min(1.09, sampleNormal(rng, 1.0, 0.042)))
        : 1.0;

    let injuryEventNote: string | undefined;
    let runAwayMult = gamePaceShift;
    let runHomeMult = gamePaceShift;
    let runAwayPool = awayPool;
    let runHomePool = homePool;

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

    const penDiffForHome = runAwayPen - runHomePen;
    const clampedPenShift = Math.max(-0.08, Math.min(0.08, penDiffForHome * penBoostFactor));
    runHomeMult *= 1 + clampedPenShift;
    runAwayMult *= 1 - clampedPenShift;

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
        const pWeight = periodWeights[p] ?? (1 / defaults.periods);
        const addA = simulateOnePeriod(expectedAwayFull * runAwayMult * pWeight, 0.5);
        const addH = simulateOnePeriod(expectedHomeFull * runHomeMult * pWeight, 0.5);
        runAway += curA + addA;
        runHome += curH + addH;
        periodAwaySums[p] += curA + addA;
        periodHomeSums[p] += curH + addH;
      } else {
        const pWeight = periodWeights[p] ?? (1 / defaults.periods);
        const simA = simulateOnePeriod(expectedAwayFull * runAwayMult * pWeight, 1);
        const simH = simulateOnePeriod(expectedHomeFull * runHomeMult * pWeight, 1);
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

    // Run player scoring distribution across 500 evenly spaced iterations (of 5,500) + all 10 sample runs -> ultra fast & rock-solid averages!
    const isSampleRun = r % sampleStride === 0 && sampleRuns.length < 10;
    const shouldDistributePlayers = r % 11 === 0 || isSampleRun;

    if (shouldDistributePlayers) {
      playerDistRuns++;
      const isBlowout = Math.abs(runAway - runHome) >= defaults.closeMarginThreshold * 3;
      const starterShare = isBlowout ? 0.70 : 0.79;

      const distributePlayers = (
        pool: RosterCandidate[],
        teamTotal: number,
        teamAbbr: string,
        hasOutStar: boolean,
        store: Map<string, { meta: RosterCandidate; ptsSum: number; scoredRuns: number }>
      ) => {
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

      const topAway = distributePlayers(
        runAwayPool,
        runAway,
        teams.away.abbreviation,
        awayHasOutStar,
        awayPlayerTotals
      );
      const topHome = distributePlayers(
        runHomePool,
        runHome,
        teams.home.abbreviation,
        homeHasOutStar,
        homePlayerTotals
      );

      if (isSampleRun) {
        const gameHighLabel = topAway.pts >= topHome.pts ? topAway.label : topHome.label;
        sampleRuns.push({
          runNumber: sampleRuns.length + 1,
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
    }
  }

  // 6. AGGREGATE ALL 5,500 SIMULATIONS + DEVIGGED MARKET + AUTO-CALIBRATION
  const rawAvgAway = totalAwayScoreSum / N;
  const rawAvgHome = totalHomeScoreSum / N;
  let avgAwayScore = Math.round(rawAvgAway);
  let avgHomeScore = Math.round(rawAvgHome);
  const avgAwayPen = Number((totalAwayPenSum / N).toFixed(1));
  const avgHomePen = Number((totalHomePenSum / N).toFixed(1));

  // Empirical 5,500-run win probability — DIRECTLY matches the 5,500 simulations & projected score!
  // (Market anchor & calibration damping were already applied once before running the 5,500 sims.)
  const empiricalHomeProb = (homeWins + 0.5 * ties) / N;
  let blendedHome = empiricalHomeProb;

  if (state === "live" && marketContext.liveWinProbHomePct !== undefined) {
    // During live play, lightly blend real-time ESPN clock/possession win probability (25%)
    blendedHome = 0.75 * empiricalHomeProb + 0.25 * (marketContext.liveWinProbHomePct / 100);
  }

  const tiePct = defaults.allowTie ? Math.round((ties / N) * 100) : 0;
  const homeWinPct =
    state === "final"
      ? homeLiveScore > awayLiveScore
        ? 100
        : 0
      : Math.max(2, Math.min(98 - tiePct, Math.round(blendedHome * (100 - tiePct))));
  const awayWinPct =
    state === "final"
      ? awayLiveScore > homeLiveScore
        ? 100
        : 0
      : Math.max(2, 100 - homeWinPct - tiePct);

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

  if (!defaults.allowTie && state !== "final" && avgAwayScore === avgHomeScore) {
    const favorHome =
      projectedWinnerSide === "home" ||
      (projectedWinnerSide === "even" &&
        (homeWinPct > awayWinPct || (homeWinPct === awayWinPct && rawAvgHome >= rawAvgAway)));
    if (favorHome) avgHomeScore += 1;
    else avgAwayScore += 1;
  }

  // Save locked pre-game prediction to our self-checking Accuracy & Calibration Ledger!
  if (state === "upcoming") {
    savePreGamePredictionToLedger({
      eventId: match.espnEventId || match.id,
      category,
      awayAbbr: teams.away.abbreviation,
      homeAbbr: teams.home.abbreviation,
      predAwayScore: avgAwayScore,
      predHomeScore: avgHomeScore,
      predHomeWinProb: homeWinPct / 100,
      savedAt: Date.now(),
    });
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
      awayAvg: Number((periodAwaySums[idx] / N).toFixed(1)),
      homeAvg: Number((periodHomeSums[idx] / N).toFixed(1)),
      isActualLiveOrFinal:
        state === "final" || (state === "live" && idx < completedPeriodsCount),
    })
  );

  const denomPlayerRuns = Math.max(1, playerDistRuns);
  const buildTopScorers = (
    store: Map<string, { meta: RosterCandidate; ptsSum: number; scoredRuns: number }>,
    side: "away" | "home",
    teamAbbr: string,
    hasOutStar: boolean
  ): ProjectedPlayerPerformance[] => {
    const teamInjuries = injuries.filter((i) => i.teamSide === side);
    return Array.from(store.values())
      .map(({ meta, ptsSum, scoredRuns }) => {
        const avgPts = Number((ptsSum / denomPlayerRuns).toFixed(1));
        const injHit = teamInjuries.find(
          (i) => i.playerName.toLowerCase() === meta.name.toLowerCase()
        );
        return {
          playerName: meta.name,
          teamSide: side,
          teamAbbr,
          position: meta.position,
          projectedPoints: avgPts,
          scoreAnytimePct: Math.min(
            98,
            Math.max(12, Math.round((scoredRuns / denomPlayerRuns) * 100))
          ),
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

  const otProbabilityPct = Math.round((otCount / N) * 100);
  const closeGameProbabilityPct = Math.round((closeGamesCount / N) * 100);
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
  const winnerSimCount =
    projectedWinnerSide === "home"
      ? homeWins
      : projectedWinnerSide === "away"
        ? awayWins
        : Math.max(awayWins, homeWins);
  const analystSummary =
    state === "final"
      ? `Final score recorded (${teams.away.abbreviation} ${awayLiveScore} – ${teams.home.abbreviation} ${homeLiveScore}). Model ledger updated with final outcome.`
      : `Across ${N.toLocaleString()} mathematical simulations using active game-day lineups (${awayLineupData.lineupSnapshot.activeRotationSize}-man ${teams.away.abbreviation} vs ${homeLineupData.lineupSnapshot.activeRotationSize}-man ${teams.home.abbreviation}), Pythagorean form, devigged market odds, rest/fatigue, ${injuries.length} injury listings, and news morale, ${projectedWinnerName} takes ${winnerSimCount.toLocaleString()} of ${N.toLocaleString()} runs (avg ${teams.away.abbreviation} ${avgAwayScore} – ${teams.home.abbreviation} ${avgHomeScore}). Top driver: ${topFactor ? `${topFactor.label} (${topFactor.edgeSummary})` : "balanced matchup"}.`;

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
    simulationCount: N,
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
    accuracyLedger,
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
    runs: sampleRuns,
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

/**
 * Dedicated fast bridge for Tracked Game Notifications:
 * Runs the 5,500-simulation engine using the live ESPN summary already fetched
 * by `sports-tracker-engine.ts` and returns a clean mini note containing ONLY
 * the tracked team's win / lose percentage (e.g. "Maple Leafs: 68% Win • 32% Lose").
 */
export async function runTrackedGameMiniProbability(params: {
  category: LiveSportCategoryId;
  espnSport: string;
  espnLeague: string;
  espnEventId: string;
  leagueLabel: string;
  state: "live" | "upcoming" | "final";
  statusText: string;
  awayId: string;
  awayName: string;
  awayAbbr: string;
  awayScore: number;
  awayRecord?: string;
  homeId: string;
  homeName: string;
  homeAbbr: string;
  homeScore: number;
  homeRecord?: string;
  trackedTeamSide: "away" | "home" | "auto";
  summaryJson?: any;
}): Promise<TrackedMiniProbabilityResult> {
  const synthMatch: LiveSportMatch = {
    id: `espn-${params.espnLeague}-${params.espnEventId}`,
    title: `${params.awayName} @ ${params.homeName}`,
    category: params.category,
    leagueLabel: params.leagueLabel,
    dateMs: Date.now(),
    isLive: params.state === "live",
    state: params.state,
    statusText: params.statusText,
    popular: true,
    espnSport: params.espnSport,
    espnLeague: params.espnLeague,
    espnEventId: params.espnEventId,
    awayTeam: {
      id: params.awayId,
      name: params.awayName,
      abbreviation: params.awayAbbr,
      score: String(params.awayScore),
      record: params.awayRecord,
    },
    homeTeam: {
      id: params.homeId,
      name: params.homeName,
      abbreviation: params.homeAbbr,
      score: String(params.homeScore),
      record: params.homeRecord,
    },
    sources: [],
    providerOrigin: "espn",
  };

  const bundle = await runTenGameSimulations({
    match: synthMatch,
    preloadedSummaryJson: params.summaryJson,
    forceResimulate: params.state === "live",
  });

  const resolvedSide: "away" | "home" =
    params.trackedTeamSide === "away"
      ? "away"
      : params.trackedTeamSide === "home"
        ? "home"
        : bundle.homeWinPct >= bundle.awayWinPct
          ? "home"
          : "away";

  const trackedTeamName =
    resolvedSide === "home" ? params.homeName : params.awayName;
  const trackedTeamAbbr =
    resolvedSide === "home" ? params.homeAbbr : params.awayAbbr;
  const trackedWinPct =
    resolvedSide === "home" ? bundle.homeWinPct : bundle.awayWinPct;
  const trackedLosePct = Math.max(0, 100 - trackedWinPct - bundle.tiePct);

  const miniNote =
    bundle.tiePct > 0
      ? `🎲 ${trackedTeamName}: ${trackedWinPct}% Win • ${trackedLosePct}% Lose • ${bundle.tiePct}% Draw`
      : `🎲 ${trackedTeamName}: ${trackedWinPct}% Win • ${trackedLosePct}% Lose`;

  return {
    awayWinPct: bundle.awayWinPct,
    homeWinPct: bundle.homeWinPct,
    tiePct: bundle.tiePct,
    trackedTeamName,
    trackedTeamAbbr,
    trackedWinPct,
    trackedLosePct,
    miniNote,
    simulationCount: bundle.simulationCount,
  };
}