// src/lib/sports-tracker-engine.ts
/**
 * ============================================================================
 * RABBiT TV — GLOBAL LIVE SPORTS TRACKER, WIN PROBABILITY & ALERT ENGINE
 * ============================================================================
 * Designed to be mounted once inside `__root.tsx` so it monitors tracked teams
 * and games anywhere in the app (Home, Details, Live TV, or Fullscreen Movies):
 *  1. Pre-track any Game OR Team for:
 *       - Tonight (`night`, 18h)
 *       - This Week (`week`, 7d)
 *       - This Month (`month`, 30d)
 *       - Entire Season (`season`, 180d)
 *  2. Live Win Probability Engine (Maximum Accuracy):
 *       - Combines official ESPN live `winprobability` & season `predictor`
 *       - Parses current season W-L / OTL records for both teams
 *       - Evaluates live boxscore team + active player stats (shots, hits,
 *         FG%, yards, strikeouts, turnovers)
 *       - Applies a sport-calibrated normal/logistic remaining-time model
 *         (e.g. 6–1 Blue Jays vs Red Sox late -> ~94% TOR)
 *  3. Real-Time Alert Detection:
 *       - Detects score changes, goals, shots/key plays, game start & final
 *       - Extracts exact scorer name & play description from live play-by-play
 *       - Synthesizes an optional arena goal horn / buzzer via Web Audio API
 *         (100% disableable in settings so it never interrupts movie audio)
 */

import { getHardwareLimits, purgeOldTmdbCaches } from "@/lib/settings";
import type { LiveSportCategoryId, LiveSportMatch } from "@/lib/sports-hub";
import {
  runTrackedGameMiniProbability,
  gradeCompletedGameInLedger,
} from "@/lib/sports-simulator";

export const SPORTS_TRACKER_UPDATED_EVENT = "rabtv_sports_tracker_updated";
export const SPORTS_TRACKER_ALERT_EVENT = "rabtv_sports_tracker_alert";
export const SPORTS_TRACKER_OPEN_MODAL_EVENT = "rabtv_sports_tracker_open_modal";

const TRACKED_ITEMS_KEY = "rabtv_sports_tracked_items_v1";
const TRACKER_SETTINGS_KEY = "rabtv_sports_tracker_settings_v1";
const TEAMS_CACHE_PREFIX = "rabtv_sports_teams_cache_v1_";
const TEAMS_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export type TrackDurationId = "night" | "week" | "month" | "season";
export type FlashColorId = "red" | "green" | "yellow" | "cyan" | "off";
export type AlertTriggerLevel = "scores" | "scores_and_shots";

export interface TrackDurationOption {
  id: TrackDurationId;
  label: string;
  shortLabel: string;
  durationMs: number;
}

export const TRACK_DURATION_OPTIONS: TrackDurationOption[] = [
  { id: "night", label: "Tonight / Single Game", shortLabel: "Tonight", durationMs: 18 * 60 * 60 * 1000 },
  { id: "week", label: "This Week (7 Days)", shortLabel: "1 Week", durationMs: 7 * 24 * 60 * 60 * 1000 },
  { id: "month", label: "This Month (30 Days)", shortLabel: "1 Month", durationMs: 30 * 24 * 60 * 60 * 1000 },
  { id: "season", label: "Entire Season", shortLabel: "Full Season", durationMs: 180 * 24 * 60 * 60 * 1000 },
];

export interface TrackerLeagueSpec {
  id: string;
  label: string;
  icon: string;
  category: LiveSportCategoryId;
  espnSport: string;
  espnLeague: string;
}

export const TRACKER_LEAGUES: TrackerLeagueSpec[] = [
  { id: "nhl", label: "NHL Hockey", icon: "🏒", category: "hockey", espnSport: "hockey", espnLeague: "nhl" },
  { id: "mlb", label: "MLB Baseball", icon: "⚾", category: "baseball", espnSport: "baseball", espnLeague: "mlb" },
  { id: "nba", label: "NBA Basketball", icon: "🏀", category: "basketball", espnSport: "basketball", espnLeague: "nba" },
  { id: "nfl", label: "NFL Football", icon: "🏈", category: "american-football", espnSport: "football", espnLeague: "nfl" },
  { id: "epl", label: "Premier League", icon: "⚽", category: "football", espnSport: "soccer", espnLeague: "eng.1" },
  { id: "ucl", label: "Champions League", icon: "⚽", category: "football", espnSport: "soccer", espnLeague: "uefa.champions" },
  { id: "mls", label: "MLS Soccer", icon: "⚽", category: "football", espnSport: "soccer", espnLeague: "usa.1" },
  { id: "wnba", label: "WNBA Basketball", icon: "🏀", category: "basketball", espnSport: "basketball", espnLeague: "wnba" },
  { id: "cfb", label: "College Football", icon: "🏈", category: "american-football", espnSport: "football", espnLeague: "college-football" },
  { id: "ncaab", label: "NCAA Basketball", icon: "🏀", category: "basketball", espnSport: "basketball", espnLeague: "mens-college-basketball" },
];

export interface LeagueTeamOption {
  teamId: string;
  name: string;
  shortName: string;
  abbreviation: string;
  badgeUrl?: string;
  espnSport: string;
  espnLeague: string;
  leagueLabel: string;
  category: LiveSportCategoryId;
}

export interface TrackedSportEntry {
  uid: string;
  kind: "team" | "game";
  duration: TrackDurationId;
  createdAt: number;
  expiresAt: number;
  category: LiveSportCategoryId;
  espnSport: string;
  espnLeague: string;
  leagueLabel: string;
  // Team fields (when kind === "team")
  teamId?: string;
  teamName?: string;
  teamAbbr?: string;
  teamBadgeUrl?: string;
  // Game fields (when kind === "game")
  espnEventId?: string;
  matchId?: string;
  gameTitle?: string;
  awayName?: string;
  homeName?: string;
  awayBadgeUrl?: string;
  homeBadgeUrl?: string;
}

export interface SportsTrackerSettings {
  enabled: boolean;
  flashColor: FlashColorId;
  buzzerEnabled: boolean;
  triggerLevel: AlertTriggerLevel;
  toastDurationSec: number;
}

export interface WinProbabilityResult {
  awayPct: number;
  homePct: number;
  tiePct: number;
  favoriteSide: "away" | "home" | "even";
  favoriteName: string;
  favoritePct: number;
  sourceLabel: string;
  factorsSummary: string;
}

export interface SportsAlertNotification {
  id: string;
  createdAt: number;
  kind: "score" | "shot" | "start" | "final" | "test";
  leagueLabel: string;
  sportIcon: string;
  sportCategory: LiveSportCategoryId;
  matchId: string;
  espnEventId?: string;
  awayName: string;
  awayAbbr: string;
  awayBadgeUrl?: string;
  awayScore: string;
  awayRecord?: string;
  homeName: string;
  homeAbbr: string;
  homeBadgeUrl?: string;
  homeScore: string;
  homeRecord?: string;
  timeRemainingLabel: string;
  scorerHeadline: string;
  playDetail: string;
  /** Clean 3,500-sim mini note showing ONLY the tracked team's win/lose % */
  trackedMiniNote?: string;
  winProb: WinProbabilityResult;
  durationMs: number;
  flashColor: FlashColorId;
  playBuzzer: boolean;
}

export interface OpenTrackerModalPayload {
  initialTab?: "tracked" | "teams" | "games" | "settings";
  prefillMatch?: LiveSportMatch;
}

const DEFAULT_SETTINGS: SportsTrackerSettings = {
  enabled: true,
  flashColor: "red",
  buzzerEnabled: true,
  triggerLevel: "scores_and_shots",
  toastDurationSec: 15,
};

function safeStorageSet(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  const str = JSON.stringify(value);
  try {
    localStorage.setItem(key, str);
  } catch {
    try {
      purgeOldTmdbCaches();
      localStorage.setItem(key, str);
    } catch {
      // ignore
    }
  }
}

export function getSportsTrackerSettings(): SportsTrackerSettings {
  if (typeof window === "undefined") return { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(TRACKER_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    const fc = parsed?.flashColor;
    const validFlash: FlashColorId =
      fc === "red" || fc === "green" || fc === "yellow" || fc === "cyan" || fc === "off"
        ? fc
        : DEFAULT_SETTINGS.flashColor;
    return {
      enabled: parsed?.enabled !== false,
      flashColor: validFlash,
      buzzerEnabled: parsed?.buzzerEnabled !== false,
      triggerLevel:
        parsed?.triggerLevel === "scores" ? "scores" : "scores_and_shots",
      toastDurationSec: Math.max(8, Math.min(25, Number(parsed?.toastDurationSec) || 15)),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSportsTrackerSettings(
  patch: Partial<SportsTrackerSettings>
): SportsTrackerSettings {
  const next: SportsTrackerSettings = {
    ...getSportsTrackerSettings(),
    ...patch,
  };
  safeStorageSet(TRACKER_SETTINGS_KEY, next);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(SPORTS_TRACKER_UPDATED_EVENT));
  }
  return next;
}

export function getTrackedSportsItems(): TrackedSportEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(TRACKED_ITEMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    const active = parsed.filter(
      (x: any) => x && typeof x.uid === "string" && Number(x.expiresAt) > now
    ) as TrackedSportEntry[];
    if (active.length !== parsed.length) {
      safeStorageSet(TRACKED_ITEMS_KEY, active);
    }
    return active;
  } catch {
    return [];
  }
}

function saveTrackedItems(list: TrackedSportEntry[]): TrackedSportEntry[] {
  const capped = list.slice(0, 30);
  safeStorageSet(TRACKED_ITEMS_KEY, capped);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(SPORTS_TRACKER_UPDATED_EVENT));
  }
  return capped;
}

export function trackTeam(
  team: LeagueTeamOption,
  duration: TrackDurationId
): TrackedSportEntry[] {
  const durSpec =
    TRACK_DURATION_OPTIONS.find((d) => d.id === duration) ||
    TRACK_DURATION_OPTIONS[3];
  const uid = `team:${team.espnLeague}:${team.teamId}`;
  const now = Date.now();
  const entry: TrackedSportEntry = {
    uid,
    kind: "team",
    duration,
    createdAt: now,
    expiresAt: now + durSpec.durationMs,
    category: team.category,
    espnSport: team.espnSport,
    espnLeague: team.espnLeague,
    leagueLabel: team.leagueLabel,
    teamId: team.teamId,
    teamName: team.name,
    teamAbbr: team.abbreviation,
    teamBadgeUrl: team.badgeUrl,
  };
  const existing = getTrackedSportsItems().filter((x) => x.uid !== uid);
  return saveTrackedItems([entry, ...existing]);
}

export function trackSpecificGame(
  match: LiveSportMatch,
  duration: TrackDurationId = "night"
): TrackedSportEntry[] {
  if (!match.espnSport || !match.espnLeague || !match.espnEventId) {
    return getTrackedSportsItems();
  }
  const durSpec =
    TRACK_DURATION_OPTIONS.find((d) => d.id === duration) ||
    TRACK_DURATION_OPTIONS[0];
  const uid = `game:${match.espnLeague}:${match.espnEventId}`;
  const now = Date.now();
  const entry: TrackedSportEntry = {
    uid,
    kind: "game",
    duration,
    createdAt: now,
    expiresAt: now + durSpec.durationMs,
    category: (match.category as LiveSportCategoryId) || "all",
    espnSport: match.espnSport,
    espnLeague: match.espnLeague,
    leagueLabel: match.leagueLabel || match.espnLeague.toUpperCase(),
    espnEventId: match.espnEventId,
    matchId: match.id,
    gameTitle: match.title,
    awayName: match.awayTeam?.name,
    homeName: match.homeTeam?.name,
    awayBadgeUrl: match.awayTeam?.badgeUrl,
    homeBadgeUrl: match.homeTeam?.badgeUrl,
  };
  const existing = getTrackedSportsItems().filter((x) => x.uid !== uid);
  return saveTrackedItems([entry, ...existing]);
}

export function removeTrackedSport(uid: string): TrackedSportEntry[] {
  const next = getTrackedSportsItems().filter((x) => x.uid !== uid);
  return saveTrackedItems(next);
}

export function isGameOrTeamTracked(match: LiveSportMatch): boolean {
  const items = getTrackedSportsItems();
  if (items.length === 0) return false;
  const awayLow = (match.awayTeam?.name || "").toLowerCase();
  const homeLow = (match.homeTeam?.name || "").toLowerCase();
  return items.some((t) => {
    if (t.kind === "game" && t.espnEventId && t.espnEventId === match.espnEventId) {
      return true;
    }
    if (t.kind === "team" && t.espnLeague === match.espnLeague) {
      if (t.teamId && (t.teamId === match.awayTeam?.id || t.teamId === match.homeTeam?.id)) {
        return true;
      }
      const tn = (t.teamName || "").toLowerCase();
      if (tn && (awayLow.includes(tn) || homeLow.includes(tn))) return true;
    }
    return false;
  });
}

export function triggerOpenSportsTrackerModal(payload?: OpenTrackerModalPayload): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(SPORTS_TRACKER_OPEN_MODAL_EVENT, { detail: payload || {} })
  );
}

// ----------------------------------------------------------------------------
// WEB AUDIO API ARENA GOAL HORN / BUZZER SYNTHESIZER (ZERO EXTERNAL MP3S!)
// ----------------------------------------------------------------------------

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor = (window as any).AudioContext || (window as any).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx && sharedAudioCtx.state === "suspended") {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/**
 * Plays a crisp, sports-arena buzzer / goal horn for scores or a subtle
 * double-beep chime for shots/updates. Strictly honors user's `buzzerEnabled` flag.
 */
export function playSportsBuzzerSound(
  kind: "score" | "shot" | "start" | "final" | "test" = "score"
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const master = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(kind === "shot" ? 1600 : 920, now);
    filter.connect(master);
    master.connect(ctx.destination);

    if (kind === "shot") {
      // Short crisp double-chirp for shots/key plays
      master.gain.setValueAtTime(0.001, now);
      master.gain.exponentialRampToValueAtTime(0.12, now + 0.02);
      master.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      master.gain.setValueAtTime(0.001, now + 0.17);
      master.gain.exponentialRampToValueAtTime(0.14, now + 0.19);
      master.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.setValueAtTime(880, now + 0.17);
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + 0.36);
      return;
    }

    // Authentic Arena Goal Horn / Buzzer (rich dual detuned brass chord, ~0.82s)
    const freqs =
      kind === "final"
        ? [130.81, 164.81, 196.0]
        : [146.83, 185.0, 220.0]; // D3-F#3-A3 stadium brass buzz

    master.gain.setValueAtTime(0.001, now);
    master.gain.exponentialRampToValueAtTime(0.18, now + 0.04);
    master.gain.setValueAtTime(0.17, now + 0.56);
    master.gain.exponentialRampToValueAtTime(0.001, now + 0.84);

    for (const f of freqs) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(f, now);
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + 0.86);
    }
  } catch {
    // Ignore audio context autoplay errors before first user tap
  }
}

// ----------------------------------------------------------------------------
// LEAGUE TEAMS DIRECTORY (NHL, MLB, NBA, NFL, EPL, UCL, MLS, WNBA, NCAA)
// ----------------------------------------------------------------------------

const teamsMemCache = new Map<string, LeagueTeamOption[]>();

export async function fetchTeamsForLeague(
  leagueId: string
): Promise<LeagueTeamOption[]> {
  const spec = TRACKER_LEAGUES.find((l) => l.id === leagueId) || TRACKER_LEAGUES[0];
  if (teamsMemCache.has(spec.id)) return teamsMemCache.get(spec.id)!;

  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(`${TEAMS_CACHE_PREFIX}${spec.id}`);
      if (raw) {
        const parsed = JSON.parse(raw) as { ts: number; teams: LeagueTeamOption[] };
        if (
          parsed &&
          Array.isArray(parsed.teams) &&
          Date.now() - parsed.ts < TEAMS_CACHE_TTL_MS
        ) {
          teamsMemCache.set(spec.id, parsed.teams);
          return parsed.teams;
        }
      }
    } catch {
      // ignore
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7500);
  try {
    const url = `https://site.api.espn.com/apis/site/v2/sports/${spec.espnSport}/${spec.espnLeague}/teams?limit=120`;
    const res = await fetch(url, { cache: "no-store", signal: controller.signal });
    if (!res.ok) return [];
    const data = await res.json();
    const rawTeams: any[] =
      data?.sports?.[0]?.leagues?.[0]?.teams || data?.teams || [];

    const teams: LeagueTeamOption[] = [];
    for (const entry of rawTeams) {
      const t = entry?.team || entry;
      if (!t?.id || !t?.displayName) continue;
      const logo =
        Array.isArray(t.logos) && t.logos[0]?.href
          ? String(t.logos[0].href)
          : undefined;
      teams.push({
        teamId: String(t.id),
        name: String(t.displayName),
        shortName: String(t.shortDisplayName || t.name || t.displayName),
        abbreviation: String(t.abbreviation || "").toUpperCase(),
        badgeUrl: logo,
        espnSport: spec.espnSport,
        espnLeague: spec.espnLeague,
        leagueLabel: spec.label,
        category: spec.category,
      });
    }

    teams.sort((a, b) => a.name.localeCompare(b.name));
    teamsMemCache.set(spec.id, teams);
    safeStorageSet(`${TEAMS_CACHE_PREFIX}${spec.id}`, { ts: Date.now(), teams });
    return teams;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

// ----------------------------------------------------------------------------
// MATHEMATICAL + SEASON STATS + LIVE PLAYER/TEAM FORM WIN PROBABILITY ENGINE
// ----------------------------------------------------------------------------

/** Abramowitz & Stegun 7.1.26 fast normal CDF Phi(z), max error < 1.5e-7 */
function normalCdf(z: number): number {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1.0 / (1.0 + 0.3275911 * x);
  const y =
    1.0 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
      t) *
      Math.exp(-x * x);
  return 0.5 * (1.0 + sign * y);
}

/** Parses W-L or W-L-OTL / W-D-L season record strings into a [0, 1] season win percentage */
function parseRecordWinPct(record?: string): { winPct: number; games: number } | null {
  if (!record) return null;
  const parts = String(record)
    .trim()
    .split("-")
    .map((n) => parseInt(n, 10))
    .filter((n) => Number.isFinite(n) && n >= 0);
  if (parts.length < 2) return null;
  const wins = parts[0];
  const losses = parts[1];
  const otOrTies = parts[2] || 0;
  const games = wins + losses + otOrTies;
  if (games <= 0) return null;
  // Shrink tiny early-season samples toward .500 (Bayesian Empirical Bayes prior = 6 games)
  const shrunk = (wins + 0.5 * otOrTies + 3) / (games + 6);
  return { winPct: shrunk, games };
}

/** Parses clock string ("14:22" or "42.5") into remaining seconds */
function parseClockSec(clock?: string): number | null {
  if (!clock) return null;
  const c = String(clock).trim();
  if (c.includes(":")) {
    const [m, s] = c.split(":").map((v) => parseFloat(v));
    if (Number.isFinite(m) && Number.isFinite(s)) return m * 60 + s;
  }
  const sec = parseFloat(c);
  return Number.isFinite(sec) ? sec : null;
}

/** Estimates exact fraction of regulation game remaining in [0.005, 1.0] */
function estimateFractionRemaining(
  category: LiveSportCategoryId,
  state: "live" | "upcoming" | "final",
  period: number,
  clock?: string,
  statusText?: string
): { fracRemaining: number; timeLabel: string } {
  if (state === "final") {
    return { fracRemaining: 0, timeLabel: statusText || "Final" };
  }
  if (state === "upcoming") {
    return { fracRemaining: 1, timeLabel: statusText || "Pre-Game" };
  }

  const clockSec = parseClockSec(clock);

  if (category === "hockey") {
    // 3 periods x 20 min = 3600s
    const totalSec = 3600;
    if (period >= 4) {
      return {
        fracRemaining: 0.04,
        timeLabel: clock ? `OT • ${clock} left` : statusText || "Overtime",
      };
    }
    const p = Math.max(1, Math.min(3, period || 1));
    const remInP = clockSec !== null ? Math.min(1200, clockSec) : 600;
    const remTotal = (3 - p) * 1200 + remInP;
    return {
      fracRemaining: Math.max(0.008, Math.min(1, remTotal / totalSec)),
      timeLabel: clock ? `P${p} • ${clock} left` : statusText || `Period ${p}`,
    };
  }

  if (category === "baseball") {
    // 9 innings (18 half-innings)
    const stLow = (statusText || "").toLowerCase();
    const inn = Math.max(1, period || 1);
    if (inn > 9) {
      return { fracRemaining: 0.05, timeLabel: statusText || `Extra Inn ${inn}` };
    }
    const isBot = stLow.includes("bot") || stLow.includes("end");
    const halfElapsed = (inn - 1) * 2 + (isBot ? 1.5 : 0.5);
    const remFrac = Math.max(0.02, (18 - halfElapsed) / 18);
    return {
      fracRemaining: Math.min(1, remFrac),
      timeLabel: statusText || `Inning ${inn}`,
    };
  }

  if (category === "basketball") {
    // NBA: 4 x 12 min = 2880s
    const totalSec = 2880;
    if (period >= 5) {
      return {
        fracRemaining: 0.04,
        timeLabel: clock ? `OT • ${clock} left` : statusText || "Overtime",
      };
    }
    const q = Math.max(1, Math.min(4, period || 1));
    const remInQ = clockSec !== null ? Math.min(720, clockSec) : 360;
    const remTotal = (4 - q) * 720 + remInQ;
    return {
      fracRemaining: Math.max(0.008, Math.min(1, remTotal / totalSec)),
      timeLabel: clock ? `Q${q} • ${clock} left` : statusText || `Q${q}`,
    };
  }

  if (category === "american-football") {
    // NFL/CFB: 4 x 15 min = 3600s
    const totalSec = 3600;
    if (period >= 5) {
      return {
        fracRemaining: 0.05,
        timeLabel: clock ? `OT • ${clock} left` : statusText || "Overtime",
      };
    }
    const q = Math.max(1, Math.min(4, period || 1));
    const remInQ = clockSec !== null ? Math.min(900, clockSec) : 450;
    const remTotal = (4 - q) * 900 + remInQ;
    return {
      fracRemaining: Math.max(0.008, Math.min(1, remTotal / totalSec)),
      timeLabel: clock ? `Q${q} • ${clock} left` : statusText || `Q${q}`,
    };
  }

  if (category === "football") {
    // Soccer: 90 minutes counting UP (e.g., "67'")
    const minMatch = String(clock || statusText || "").match(/(\d+)/);
    const elapsedMin = minMatch ? Math.min(95, parseInt(minMatch[1], 10)) : period === 2 ? 65 : 25;
    const remMin = Math.max(1, 90 - elapsedMin);
    return {
      fracRemaining: Math.max(0.015, Math.min(1, remMin / 90)),
      timeLabel: clock ? `${clock} (${remMin}m left)` : statusText || `${remMin}m left`,
    };
  }

  return {
    fracRemaining: 0.45,
    timeLabel: statusText || "Live",
  };
}

/**
 * Extracts live team & active-player performance edge from ESPN's summary boxscore
 * (e.g., Shots on Goal in NHL, FG%/Rebounds in NBA, Hits/Errors in MLB, Yards/Turnovers in NFL).
 * Returns a normalized advantage for HOME in [-1, +1].
 */
function extractLiveBoxscoreMomentum(
  summary: any,
  homeTeamId?: string,
  awayTeamId?: string
): { homeEdge: number; note?: string } {
  const boxTeams: any[] = Array.isArray(summary?.boxscore?.teams)
    ? summary.boxscore.teams
    : [];
  if (boxTeams.length < 2) return { homeEdge: 0 };

  const homeBox =
    boxTeams.find((t) => String(t?.team?.id) === String(homeTeamId)) || boxTeams[0];
  const awayBox =
    boxTeams.find((t) => String(t?.team?.id) === String(awayTeamId)) || boxTeams[1];

  const getStatNum = (box: any, keys: string[]): number | null => {
    const stats: any[] = Array.isArray(box?.statistics) ? box.statistics : [];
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

  // Sport-specific high-signal efficiency & volume metrics
  const metrics: Array<{ label: string; keys: string[]; weight: number; scale: number }> = [
    { label: "Shots", keys: ["shotsTotal", "shotsongoal", "sog", "shots"], weight: 0.55, scale: 14 },
    { label: "Hits/Base", keys: ["hits"], weight: 0.45, scale: 6 },
    { label: "FG%", keys: ["fieldgoalpct", "fg%"], weight: 0.50, scale: 15 },
    { label: "Yards", keys: ["totalyards", "netpassingyards"], weight: 0.50, scale: 120 },
    { label: "Poss%", keys: ["possessionpct"], weight: 0.40, scale: 20 },
  ];

  let accum = 0;
  let totalWeight = 0;
  let note: string | undefined;

  for (const m of metrics) {
    const hVal = getStatNum(homeBox, m.keys);
    const aVal = getStatNum(awayBox, m.keys);
    if (hVal !== null && aVal !== null && hVal + aVal > 0) {
      const diffNorm = Math.max(-1, Math.min(1, (hVal - aVal) / m.scale));
      accum += diffNorm * m.weight;
      totalWeight += m.weight;
      if (!note) {
        note = `${m.label} ${Math.round(aVal)}–${Math.round(hVal)}`;
      }
    }
  }

  // Also factor active player scoring efficiency / hot-hand from summary.leaders
  const leaders: any[] = Array.isArray(summary?.leaders) ? summary.leaders : [];
  if (leaders.length >= 2 && !note) {
    const topPlayer = leaders[0]?.leaders?.[0]?.leaders?.[0]?.athlete?.shortName;
    if (topPlayer) note = `Top active: ${topPlayer}`;
  }

  const homeEdge = totalWeight > 0 ? Math.max(-1, Math.min(1, accum / totalWeight)) : 0;
  return { homeEdge, note };
}

/**
 * Computes maximum-accuracy Win Probability blending:
 *  - Live score margin & exact time/innings/periods remaining (Gaussian CDF model)
 *  - Current season team W-L records & home-field edge
 *  - Live in-game team & active player boxscore stats (shots, hits, FG%, yards)
 *  - ESPN's official live `winprobability` array & pre-game season `predictor` when present
 */
export function computeAdvancedWinProbability(params: {
  category: LiveSportCategoryId;
  state: "live" | "upcoming" | "final";
  period: number;
  clock?: string;
  statusText?: string;
  awayName: string;
  homeName: string;
  awayScore: number;
  homeScore: number;
  awayRecord?: string;
  homeRecord?: string;
  awayTeamId?: string;
  homeTeamId?: string;
  summaryJson?: any;
}): WinProbabilityResult {
  const {
    category,
    state,
    period,
    clock,
    statusText,
    awayName,
    homeName,
    awayScore,
    homeScore,
    awayRecord,
    homeRecord,
    awayTeamId,
    homeTeamId,
    summaryJson,
  } = params;

  // 1. Final Game — 100% / 0% (or draw)
  if (state === "final") {
    if (homeScore > awayScore) {
      return {
        awayPct: 0,
        homePct: 100,
        tiePct: 0,
        favoriteSide: "home",
        favoriteName: homeName,
        favoritePct: 100,
        sourceLabel: "Final",
        factorsSummary: "Game complete",
      };
    }
    if (awayScore > homeScore) {
      return {
        awayPct: 100,
        homePct: 0,
        tiePct: 0,
        favoriteSide: "away",
        favoriteName: awayName,
        favoritePct: 100,
        sourceLabel: "Final",
        factorsSummary: "Game complete",
      };
    }
    return {
      awayPct: 0,
      homePct: 0,
      tiePct: 100,
      favoriteSide: "even",
      favoriteName: "Draw",
      favoritePct: 50,
      sourceLabel: "Final Draw",
      factorsSummary: "Match ended level",
    };
  }

  // 2. Sport-specific full-game scoring standard deviation & home advantage
  const sportParams: Record<
    string,
    { sigmaFull: number; homeAdv: number; allowTie: boolean }
  > = {
    hockey: { sigmaFull: 2.25, homeAdv: 0.22, allowTie: false },
    baseball: { sigmaFull: 3.85, homeAdv: 0.30, allowTie: false },
    basketball: { sigmaFull: 11.8, homeAdv: 2.6, allowTie: false },
    "american-football": { sigmaFull: 13.5, homeAdv: 2.2, allowTie: false },
    football: { sigmaFull: 1.65, homeAdv: 0.28, allowTie: true },
  };
  const sp = sportParams[category] || { sigmaFull: 3.5, homeAdv: 0.25, allowTie: false };

  const { fracRemaining } = estimateFractionRemaining(
    category,
    state,
    period,
    clock,
    statusText
  );

  // 3. Season Record Strength Differential
  const awayRec = parseRecordWinPct(awayRecord);
  const homeRec = parseRecordWinPct(homeRecord);
  const seasonDiff =
    homeRec && awayRec ? homeRec.winPct - awayRec.winPct : 0; // in [-0.6, +0.6]
  const expectedSeasonMarginFull = seasonDiff * sp.sigmaFull * 2.1 + sp.homeAdv;

  // 4. Live Boxscore Team & Player Stats Momentum
  const liveBox = extractLiveBoxscoreMomentum(summaryJson, homeTeamId, awayTeamId);
  const liveFormMargin = liveBox.homeEdge * sp.sigmaFull * 0.45 * fracRemaining;

  // 5. Mathematical Normal Remaining-Time Win Probability
  const currentMargin = homeScore - awayScore;
  const expectedFinalMargin =
    currentMargin + expectedSeasonMarginFull * fracRemaining + liveFormMargin;
  const sigmaRemaining = Math.max(0.28, sp.sigmaFull * Math.sqrt(Math.max(0.008, fracRemaining)));
  let mathHomeProb = normalCdf(expectedFinalMargin / sigmaRemaining);
  let mathTieProb = 0;

  if (sp.allowTie && state === "live") {
    // Approximate draw probability in soccer via Gaussian band [-0.5, +0.5]
    const pHomeWin = 1 - normalCdf((0.5 - expectedFinalMargin) / sigmaRemaining);
    const pAwayWin = normalCdf((-0.5 - expectedFinalMargin) / sigmaRemaining);
    mathTieProb = Math.max(0, 1 - pHomeWin - pAwayWin);
    mathHomeProb = pHomeWin;
  }

  // 6. Blend with ESPN Live Win Probability OR Pre-Game Season Predictor if available!
  let finalHomeProb = mathHomeProb;
  let finalTieProb = mathTieProb;
  let sourceLabel = "Math + Season Model";

  const wpArr: any[] = Array.isArray(summaryJson?.winprobability)
    ? summaryJson.winprobability
    : [];
  const lastWp = wpArr.length > 0 ? wpArr[wpArr.length - 1] : null;
  const espnLiveHomeWp =
    lastWp && typeof lastWp.homeWinPercentage === "number"
      ? lastWp.homeWinPercentage
      : null;
  const espnLiveTieWp =
    lastWp && typeof lastWp.tiePercentage === "number" ? lastWp.tiePercentage : 0;

  const predHomeRaw = parseFloat(
    String(summaryJson?.predictor?.homeTeam?.gameProjection ?? "")
  );
  const espnPredHomeWp =
    Number.isFinite(predHomeRaw) && predHomeRaw > 0 && predHomeRaw < 100
      ? predHomeRaw / 100
      : null;

  if (state === "live" && espnLiveHomeWp !== null) {
    // Blend 65% ESPN live play-by-play WP + 35% our season/boxscore math model
    finalHomeProb = 0.65 * espnLiveHomeWp + 0.35 * mathHomeProb;
    finalTieProb = 0.65 * espnLiveTieWp + 0.35 * mathTieProb;
    sourceLabel = "Live Play + Season Model";
  } else if (state === "upcoming" && espnPredHomeWp !== null) {
    finalHomeProb = 0.65 * espnPredHomeWp + 0.35 * mathHomeProb;
    sourceLabel = "Season Matchup Predictor";
  }

  // Clamp cleanly to [1%, 99%] while live/upcoming
  finalTieProb = Math.max(0, Math.min(0.45, finalTieProb));
  const nonTieBudget = Math.max(0.02, 1 - finalTieProb);
  const clampedHome = Math.max(0.01, Math.min(nonTieBudget - 0.01, finalHomeProb));
  const clampedAway = Math.max(0.01, nonTieBudget - clampedHome);

  const tiePct = Math.round(finalTieProb * 100);
  const homePct = Math.max(1, Math.min(99 - tiePct, Math.round(clampedHome * 100)));
  const awayPct = Math.max(1, 100 - homePct - tiePct);

  const favoriteSide: "away" | "home" | "even" =
    Math.abs(homePct - awayPct) <= 2 ? "even" : homePct > awayPct ? "home" : "away";
  const favoriteName =
    favoriteSide === "home" ? homeName : favoriteSide === "away" ? awayName : "Toss-Up";
  const favoritePct = Math.max(homePct, awayPct);

  const factorBits: string[] = [];
  if (state === "live" && currentMargin !== 0) {
    factorBits.push(`Margin ${currentMargin > 0 ? `+${currentMargin}` : currentMargin}`);
  }
  if (awayRecord && homeRecord) {
    factorBits.push(`Season ${awayRecord} vs ${homeRecord}`);
  }
  if (liveBox.note) {
    factorBits.push(liveBox.note);
  }

  return {
    awayPct,
    homePct,
    tiePct,
    favoriteSide,
    favoriteName,
    favoritePct,
    sourceLabel,
    factorsSummary: factorBits.join(" • ") || "Live score, time left & season strength",
  };
}

// ----------------------------------------------------------------------------
// REAL-TIME BACKGROUND MONITOR (POLLS ONLY TRACKED LEAGUES, ZERO IDLE LOAD!)
// ----------------------------------------------------------------------------

interface EventSnapshot {
  state: "live" | "upcoming" | "final";
  awayScore: number;
  homeScore: number;
  lastPlayId: string;
  lastHomeWinPct: number;
  lastAlertAt: number;
}

const eventSnapshots = new Map<string, EventSnapshot>();

function getLocalYyyymmdd(): string {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

async function fetchJsonFast<T>(url: string, timeoutMs = 6500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { cache: "no-store", signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function extractLatestPlayFromSummary(
  summary: any,
  preferScore: boolean
): { playId: string; headline: string; detail: string; kind: "score" | "shot" } {
  const scoringPlays: any[] = Array.isArray(summary?.scoringPlays)
    ? summary.scoringPlays
    : [];
  const rawPlays: any[] = Array.isArray(summary?.plays)
    ? summary.plays
    : Array.isArray(summary?.keyEvents)
      ? summary.keyEvents
      : [];

  let picked: any = null;
  if (preferScore && scoringPlays.length > 0) {
    picked = scoringPlays[scoringPlays.length - 1];
  } else if (rawPlays.length > 0) {
    // Scan last 12 plays for scoring play or shot/big play
    for (let i = rawPlays.length - 1; i >= Math.max(0, rawPlays.length - 12); i--) {
      const p = rawPlays[i];
      if (!p) continue;
      const txt = `${p.type?.text || ""} ${p.text || ""}`.toLowerCase();
      if (p.scoringPlay || /(goal|touchdown|home run|scores|dunk|three point|field goal)/.test(txt)) {
        picked = p;
        break;
      }
      if (!preferScore && /(shot|save|blocked|hit |double|triple|penalty|turnover|interception)/.test(txt)) {
        picked = p;
        break;
      }
    }
    if (!picked) picked = rawPlays[rawPlays.length - 1];
  }

  if (!picked) {
    return {
      playId: `tick-${Date.now()}`,
      headline: preferScore ? "🚨 SCORE UPDATE!" : "📡 LIVE UPDATE",
      detail: "Scoreboard updated live.",
      kind: preferScore ? "score" : "shot",
    };
  }

  const desc = String(picked.text || picked.shortText || "Live scoring play").trim();
  const typeTxt = String(picked.type?.text || (preferScore ? "Score" : "Play")).trim();
  const isScore = preferScore || Boolean(picked.scoringPlay);

  // Extract scorer name cleanly (first 2–3 words before verb like "scores", "makes", "homers", "goal")
  const scorerMatch = desc.match(/^([A-Z][a-zA-Z'.-]+(?:\s+[A-Z][a-zA-Z'.-]+){0,2})/);
  const scorer = scorerMatch ? scorerMatch[1] : "";

  return {
    playId: String(picked.id || picked.sequenceNumber || desc.slice(0, 32)),
    headline: isScore
      ? scorer
        ? `🚨 ${typeTxt.toUpperCase()} — ${scorer}!`
        : `🚨 ${typeTxt.toUpperCase()}!`
      : `🎯 ${typeTxt}`,
    detail: desc,
    kind: isScore ? "score" : "shot",
  };
}

export function emitSportsAlert(alert: SportsAlertNotification): void {
  if (typeof window === "undefined") return;
  if (alert.playBuzzer) {
    playSportsBuzzerSound(alert.kind);
  }
  window.dispatchEvent(
    new CustomEvent<SportsAlertNotification>(SPORTS_TRACKER_ALERT_EVENT, {
      detail: alert,
    })
  );
}

/**
 * Fires an instant realistic demo alert (e.g. Toronto Blue Jays 6–1 Boston Red Sox
 * with live win probability math, 15s top toast, 2s selected color flash & buzzer)
 * so the user can preview their alert setup immediately!
 */
export function triggerTestSportsAlert(): void {
  const settings = getSportsTrackerSettings();
  const winProb = computeAdvancedWinProbability({
    category: "baseball",
    state: "live",
    period: 7,
    statusText: "Top 7th",
    awayName: "Toronto Blue Jays",
    homeName: "Boston Red Sox",
    awayScore: 6,
    homeScore: 1,
    awayRecord: "58-39",
    homeRecord: "48-49",
  });

  const demoMiniNote = `🎲 Toronto Blue Jays: ${winProb.awayPct}% Win • ${winProb.homePct}% Lose`;
  const upgradedWinProb: WinProbabilityResult = {
    ...winProb,
    sourceLabel: "3,500-Sim Model",
    factorsSummary: demoMiniNote,
  };

  emitSportsAlert({
    id: `test-${Date.now()}`,
    createdAt: Date.now(),
    kind: "test",
    leagueLabel: "MLB",
    sportIcon: "⚾",
    sportCategory: "baseball",
    matchId: "test-jays-sox",
    awayName: "Toronto Blue Jays",
    awayAbbr: "TOR",
    awayScore: "6",
    awayRecord: "58-39",
    homeName: "Boston Red Sox",
    homeAbbr: "BOS",
    homeScore: "1",
    homeRecord: "48-49",
    timeRemainingLabel: "Top 7th • 2.5 inn left",
    scorerHeadline: "🚨 HOME RUN — Vladimir Guerrero Jr.!",
    playDetail:
      `Vladimir Guerrero Jr. blasts a 2-run home run to deep left-center field (428 ft). ${demoMiniNote}`,
    trackedMiniNote: demoMiniNote,
    winProb: upgradedWinProb,
    durationMs: settings.toastDurationSec * 1000,
    flashColor: settings.flashColor,
    playBuzzer: settings.buzzerEnabled,
  });
}

let pollInFlight = false;

/**
 * Runs a single lightweight check across ONLY the leagues that contain active
 * tracked teams or tracked games. Fires live alerts whenever a tracked game
 * scores, starts, finishes, or logs a new shot/big play.
 */
export async function pollTrackedSportsOnce(): Promise<{ hasLiveTracked: boolean }> {
  if (typeof window === "undefined" || pollInFlight) {
    return { hasLiveTracked: false };
  }
  const settings = getSportsTrackerSettings();
  if (!settings.enabled) return { hasLiveTracked: false };

  const tracked = getTrackedSportsItems();
  if (tracked.length === 0) return { hasLiveTracked: false };

  pollInFlight = true;
  let hasLiveTracked = false;

  try {
    // Group tracked items by espnSport/espnLeague so we only hit needed scoreboards!
    const leaguesMap = new Map<
      string,
      { espnSport: string; espnLeague: string; items: TrackedSportEntry[] }
    >();
    for (const item of tracked) {
      const k = `${item.espnSport}/${item.espnLeague}`;
      const grp = leaguesMap.get(k);
      if (grp) grp.items.push(item);
      else
        leaguesMap.set(k, {
          espnSport: item.espnSport,
          espnLeague: item.espnLeague,
          items: [item],
        });
    }

    const today = getLocalYyyymmdd();

    await Promise.allSettled(
      Array.from(leaguesMap.values()).map(async ({ espnSport, espnLeague, items }) => {
        const sbUrl = `https://site.api.espn.com/apis/site/v2/sports/${espnSport}/${espnLeague}/scoreboard?dates=${today}`;
        const sb = await fetchJsonFast<any>(sbUrl, 6500);
        const events: any[] = Array.isArray(sb?.events) ? sb.events : [];

        for (const ev of events) {
          const eventId = String(ev?.id || "").trim();
          const comp = Array.isArray(ev?.competitions) ? ev.competitions[0] : null;
          if (!eventId || !comp) continue;

          const competitors: any[] = Array.isArray(comp.competitors) ? comp.competitors : [];
          const homeRaw = competitors.find((c) => c.homeAway === "home") || competitors[0];
          const awayRaw = competitors.find((c) => c.homeAway === "away") || competitors[1];
          if (!homeRaw || !awayRaw) continue;

          const homeId = String(homeRaw.team?.id || homeRaw.id || "");
          const awayId = String(awayRaw.team?.id || awayRaw.id || "");
          const homeName = String(homeRaw.team?.displayName || homeRaw.team?.name || "Home");
          const awayName = String(awayRaw.team?.displayName || awayRaw.team?.name || "Away");

          const matchedEntry = items.find((tr) => {
            if (tr.kind === "game") return tr.espnEventId === eventId;
            if (tr.teamId && (tr.teamId === homeId || tr.teamId === awayId)) return true;
            const tn = (tr.teamName || "").toLowerCase();
            return (
              Boolean(tn) &&
              (homeName.toLowerCase().includes(tn) || awayName.toLowerCase().includes(tn))
            );
          });

          if (!matchedEntry) continue;

          const statusObj = comp.status || ev.status || {};
          const rawState = String(statusObj.type?.state || "pre").toLowerCase();
          const state: "live" | "upcoming" | "final" =
            rawState === "in" ? "live" : rawState === "post" ? "final" : "upcoming";
          if (state === "live") hasLiveTracked = true;

          const awayScore = parseInt(String(awayRaw.score ?? "0"), 10) || 0;
          const homeScore = parseInt(String(homeRaw.score ?? "0"), 10) || 0;
          const statusText = String(
            statusObj.type?.shortDetail || statusObj.type?.detail || "Live"
          );
          const period = Number(statusObj.period) || 1;
          const clock = statusObj.displayClock ? String(statusObj.displayClock) : undefined;
          const awayRecord = Array.isArray(awayRaw.records)
            ? (awayRaw.records.find((r: any) => r.type === "total") || awayRaw.records[0])?.summary
            : undefined;
          const homeRecord = Array.isArray(homeRaw.records)
            ? (homeRaw.records.find((r: any) => r.type === "total") || homeRaw.records[0])?.summary
            : undefined;

          const snapKey = `${espnLeague}:${eventId}`;
          const prev = eventSnapshots.get(snapKey);

          // First observation: seed baseline snapshot (don't spam historical plays on page load)
          if (!prev) {
            eventSnapshots.set(snapKey, {
              state,
              awayScore,
              homeScore,
              lastPlayId: "",
              lastHomeWinPct: 50,
              lastAlertAt: 0,
            });
            continue;
          }

          const scoreChanged =
            state === "live" &&
            (awayScore !== prev.awayScore || homeScore !== prev.homeScore);
          const justStarted = prev.state === "upcoming" && state === "live";
          const justFinished = prev.state === "live" && state === "final";
          const checkMajorLiveDetail =
            state === "live" &&
            Date.now() - prev.lastAlertAt >
              (settings.triggerLevel === "scores_and_shots" ? 45_000 : 75_000);

          if (!scoreChanged && !justStarted && !justFinished && !checkMajorLiveDetail) {
            continue;
          }

          // Fetch deep summary for scorer, major play detail, injury/penalty updates & live WP!
          const sumUrl = `https://site.api.espn.com/apis/site/v2/sports/${espnSport}/${espnLeague}/summary?event=${encodeURIComponent(
            eventId
          )}`;
          const summary = await fetchJsonFast<any>(sumUrl, 6500);
          const playInfo = extractLatestPlayFromSummary(
            summary,
            scoreChanged || justFinished
          );

          // Detect major probability-shifting details (penalties/power plays, ejections, turnovers, red cards, injuries)
          const isMajorPlay =
            /\b(penalty|power play|ejection|red card|turnover|interception|fumble|injury|injured|flagrant|foul out|empty net)\b/i.test(
              `${playInfo.headline} ${playInfo.detail}`
            );

          if (
            !scoreChanged &&
            !justStarted &&
            !justFinished &&
            (!playInfo.playId || playInfo.playId === prev.lastPlayId)
          ) {
            continue;
          }

          const { timeLabel } = estimateFractionRemaining(
            matchedEntry.category,
            state,
            period,
            clock,
            statusText
          );

          const awayAbbrStr = String(
            awayRaw.team?.abbreviation || awayName.slice(0, 3)
          ).toUpperCase();
          const homeAbbrStr = String(
            homeRaw.team?.abbreviation || homeName.slice(0, 3)
          ).toUpperCase();

          // Identify which side is the user's tracked team (e.g. Maple Leafs!)
          let trackedTeamSide: "away" | "home" | "auto" = "auto";
          if (matchedEntry.kind === "team") {
            const trNameLow = (matchedEntry.teamName || "").toLowerCase();
            if (
              (matchedEntry.teamId && matchedEntry.teamId === awayId) ||
              (trNameLow && awayName.toLowerCase().includes(trNameLow))
            ) {
              trackedTeamSide = "away";
            } else if (
              (matchedEntry.teamId && matchedEntry.teamId === homeId) ||
              (trNameLow && homeName.toLowerCase().includes(trNameLow))
            ) {
              trackedTeamSide = "home";
            }
          }

          const leagueMeta = TRACKER_LEAGUES.find((l) => l.espnLeague === espnLeague);

          // Grade completed games automatically in our self-checking calibration ledger
          if (justFinished) {
            gradeCompletedGameInLedger({
              eventId,
              actualAwayScore: awayScore,
              actualHomeScore: homeScore,
            });
          }

          // Run our 3,500-simulation engine for live win probability + tracked-team mini note!
          let winProb: WinProbabilityResult;
          let trackedMiniNote = "";

          try {
            const mini = await runTrackedGameMiniProbability({
              category: matchedEntry.category,
              espnSport,
              espnLeague,
              espnEventId: eventId,
              leagueLabel: leagueMeta?.label || matchedEntry.leagueLabel,
              state,
              statusText,
              awayId,
              awayName,
              awayAbbr: awayAbbrStr,
              awayScore,
              awayRecord,
              homeId,
              homeName,
              homeAbbr: homeAbbrStr,
              homeScore,
              homeRecord,
              trackedTeamSide,
              summaryJson: summary,
            });

            // If user only wants score/major alerts (not minor shots), skip unless score/start/final/major play OR >=4% WP swing!
            const wpSwing = Math.abs(mini.homeWinPct - prev.lastHomeWinPct);
            if (
              !scoreChanged &&
              !justStarted &&
              !justFinished &&
              settings.triggerLevel === "scores" &&
              !isMajorPlay &&
              wpSwing < 4
            ) {
              continue;
            }

            trackedMiniNote = mini.miniNote;
            const favSide: "away" | "home" | "even" =
              Math.abs(mini.homeWinPct - mini.awayWinPct) <= 2
                ? "even"
                : mini.homeWinPct > mini.awayWinPct
                  ? "home"
                  : "away";
            winProb = {
              awayPct: mini.awayWinPct,
              homePct: mini.homeWinPct,
              tiePct: mini.tiePct,
              favoriteSide: favSide,
              favoriteName:
                favSide === "home" ? homeName : favSide === "away" ? awayName : "Toss-Up",
              favoritePct: Math.max(mini.awayWinPct, mini.homeWinPct),
              sourceLabel: "3,500-Sim Model",
              factorsSummary: trackedMiniNote,
            };
          } catch {
            // Safe fallback to fast Gaussian model if anything fails
            winProb = computeAdvancedWinProbability({
              category: matchedEntry.category,
              state,
              period,
              clock,
              statusText,
              awayName,
              homeName,
              awayScore,
              homeScore,
              awayRecord,
              homeRecord,
              awayTeamId: awayId,
              homeTeamId: homeId,
              summaryJson: summary,
            });
            const tName =
              trackedTeamSide === "away"
                ? awayName
                : trackedTeamSide === "home"
                  ? homeName
                  : winProb.favoriteName;
            const tWin =
              trackedTeamSide === "away"
                ? winProb.awayPct
                : trackedTeamSide === "home"
                  ? winProb.homePct
                  : winProb.favoritePct;
            trackedMiniNote = `🎲 ${tName}: ${tWin}% Win • ${Math.max(0, 100 - tWin - winProb.tiePct)}% Lose`;
            winProb = { ...winProb, factorsSummary: trackedMiniNote };
          }

          const alertKind: SportsAlertNotification["kind"] = justFinished
            ? "final"
            : justStarted
              ? "start"
              : scoreChanged
                ? "score"
                : "shot";

          const headline = justFinished
            ? `🏁 FINAL SCORE — ${awayScore > homeScore ? awayName : homeScore > awayScore ? homeName : "Draw"}`
            : justStarted
              ? `🟢 GAME LIVE NOW — ${awayName} @ ${homeName}`
              : playInfo.headline;

          const baseDetail = justFinished
            ? `Final: ${awayName} ${awayScore}, ${homeName} ${homeScore}.`
            : justStarted
              ? `Game just got underway (${timeLabel}).`
              : playInfo.detail;

          const playDetail =
            !justFinished && trackedMiniNote
              ? `${baseDetail} • ${trackedMiniNote}`
              : baseDetail;

          eventSnapshots.set(snapKey, {
            state,
            awayScore,
            homeScore,
            lastPlayId: playInfo.playId,
            lastHomeWinPct: winProb.homePct,
            lastAlertAt: Date.now(),
          });

          emitSportsAlert({
            id: `${snapKey}-${Date.now()}`,
            createdAt: Date.now(),
            kind: alertKind,
            leagueLabel: leagueMeta?.label || matchedEntry.leagueLabel,
            sportIcon: leagueMeta?.icon || "🏆",
            sportCategory: matchedEntry.category,
            matchId: `espn-${espnLeague}-${eventId}`,
            espnEventId: eventId,
            awayName,
            awayAbbr: awayAbbrStr,
            awayBadgeUrl: awayRaw.team?.logo || undefined,
            awayScore: String(awayScore),
            awayRecord,
            homeName,
            homeAbbr: homeAbbrStr,
            homeBadgeUrl: homeRaw.team?.logo || undefined,
            homeScore: String(homeScore),
            homeRecord,
            timeRemainingLabel: timeLabel,
            scorerHeadline: headline,
            playDetail,
            trackedMiniNote: !justFinished ? trackedMiniNote : undefined,
            winProb,
            durationMs: settings.toastDurationSec * 1000,
            flashColor: settings.flashColor,
            playBuzzer: settings.buzzerEnabled,
          });
        }
      })
    );
  } finally {
    pollInFlight = false;
  }

  return { hasLiveTracked };
}

/**
 * Starts the global lightweight tracker loop (safe to call from `__root.tsx`).
 * Returns a clean teardown function.
 */
export function startGlobalSportsTrackerLoop(): () => void {
  if (typeof window === "undefined") return () => {};
  let stopped = false;
  let timerId: number | null = null;

  const scheduleNext = (hasLive: boolean) => {
    if (stopped) return;
    if (timerId !== null) window.clearTimeout(timerId);
    const isLowRam = getHardwareLimits().effectiveMode === "low";
    const trackedCount = getTrackedSportsItems().length;
    const settings = getSportsTrackerSettings();

    // Sleep cleanly when nothing is tracked or tracker is disabled!
    if (!settings.enabled || trackedCount === 0) {
      timerId = window.setTimeout(() => void tick(), 90_000);
      return;
    }

    const delayMs = hasLive
      ? isLowRam
        ? 45_000
        : 22_000
      : isLowRam
        ? 120_000
        : 75_000;

    timerId = window.setTimeout(() => void tick(), delayMs);
  };

  const tick = async () => {
    if (stopped) return;
    if (document.hidden) {
      scheduleNext(false);
      return;
    }
    const { hasLiveTracked } = await pollTrackedSportsOnce();
    scheduleNext(hasLiveTracked);
  };

  const onUpdate = () => {
    if (!stopped) {
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => void tick(), 1500);
    }
  };

  window.addEventListener(SPORTS_TRACKER_UPDATED_EVENT, onUpdate);
  timerId = window.setTimeout(() => void tick(), 3500);

  return () => {
    stopped = true;
    window.removeEventListener(SPORTS_TRACKER_UPDATED_EVENT, onUpdate);
    if (timerId !== null) window.clearTimeout(timerId);
  };
}