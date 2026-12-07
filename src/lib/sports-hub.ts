// src/lib/sports-hub.ts
/**
 * ============================================================================
 * RABBiT TV — REAL-TIME SPORTS SCOREBOARD, DEEP STATS, STREAM FINDER &
 * TRUE ARCHIVED GAMES ON DEMAND v4 (HARDENED, BOUNDED-RAM & DVR-AWARE)
 * ============================================================================
 * 100% Client-Side, Zero Paid Servers, Zero Anime / Scripted TV Shows in Sports:
 *  1. Official Real-Time Schedules & Live Scores via ESPN Public v2 Scoreboards
 *     (NHL, NBA, NCAAB, WNBA, NFL, CFB, MLB, EPL, UCL, MLS, La Liga, Bundesliga,
 *     Serie A, UFC/MMA, F1, IndyCar, Rugby, ATP/WTA).
 *  2. Deep Live Game Center (`fetchMatchLiveStats`):
 *     - Full period/quarter linescores, team stat comparisons, individual player
 *       box scores, and timestamped Play-by-Play / Goal & Shot Logs.
 *  3. Independent Multi-Source Stream Discovery (`fetchMatchStreamBundle`):
 *     - Streamed API mirrors, verified Live TV / M3U8 cross-matching, Reddit
 *       game threads, and safe 1-tap Social/Web Live Check links.
 *  4. TRUE SPORTS ON DEMAND (ZERO TMDB, ZERO ANIME, ZERO SCRIPTED SHOWS):
 *     - Internet Archive Classic Sports Broadcast Vault (`archive.org`) — real
 *       aired full classic Baseball, Basketball, Hockey, Football, Tennis,
 *       Boxing/MMA, Soccer & Racing broadcasts playable straight in-app!
 *     - TheSportsDB Past Aired Games (`thesportsdb.com`) — recently aired pro
 *       league games with official scores & playable league replay videos!
 *     - Strict real-broadcast verification filter that blocks anime, cartoons,
 *       video game gameplay (NBA2K/Madden/FIFA/NHL), movies, trailers & podcasts.
 */

import {
  getHardwareLimits,
  getClockFormat,
  formatAppTime,
  purgeOldTmdbCaches,
} from "@/lib/settings";
import { getRawWatchHistory } from "@/lib/watch-history";
import { getVerifiedPlayableChannels } from "@/lib/live-feed-service";

// ----------------------------------------------------------------------------
// TYPES: LIVE SPORTS, BOX SCORES, PLAY-BY-PLAY & MULTI-SOURCE STREAMS
// ----------------------------------------------------------------------------

export type LiveSportCategoryId =
  | "all"
  | "basketball"
  | "hockey"
  | "american-football"
  | "football"
  | "fight"
  | "baseball"
  | "motor-sports"
  | "rugby"
  | "tennis";

export type MatchScheduleState = "live" | "upcoming" | "final";

export interface LiveSportCategoryMeta {
  id: LiveSportCategoryId;
  label: string;
  shortLabel: string;
  icon: string;
  apiSlug: string;
}

export const LIVE_SPORT_CATEGORIES: LiveSportCategoryMeta[] = [
  { id: "all", label: "All Live Sports", shortLabel: "All Live", icon: "🏆", apiSlug: "all-today" },
  { id: "hockey", label: "Hockey (NHL / Pro)", shortLabel: "Hockey", icon: "🏒", apiSlug: "hockey" },
  { id: "basketball", label: "Basketball (NBA / NCAA)", shortLabel: "Basketball", icon: "🏀", apiSlug: "basketball" },
  { id: "american-football", label: "Football (NFL / CFB)", shortLabel: "Football", icon: "🏈", apiSlug: "american-football" },
  { id: "football", label: "Soccer / World Football", shortLabel: "Soccer", icon: "⚽", apiSlug: "football" },
  { id: "fight", label: "Fight (UFC / Boxing)", shortLabel: "UFC / Fight", icon: "🥊", apiSlug: "fight" },
  { id: "baseball", label: "Baseball (MLB)", shortLabel: "Baseball", icon: "⚾", apiSlug: "baseball" },
  { id: "motor-sports", label: "Motorsport / F1 / Indy", shortLabel: "Racing", icon: "🏎️", apiSlug: "motor-sports" },
  { id: "rugby", label: "Rugby", shortLabel: "Rugby", icon: "🏉", apiSlug: "rugby" },
  { id: "tennis", label: "Tennis (ATP / WTA)", shortLabel: "Tennis", icon: "🎾", apiSlug: "tennis" },
];

export interface RawMatchSourceRef {
  source: string;
  id: string;
}

export interface LiveSportTeam {
  id?: string;
  name: string;
  shortName?: string;
  abbreviation?: string;
  badgeUrl?: string;
  score?: string;
  record?: string;
  winner?: boolean;
  linescores?: string[];
}

export interface MatchLeaderItem {
  label: string;
  playerName: string;
  displayValue: string;
  teamAbbr?: string;
  headshotUrl?: string;
}

export interface LiveSportMatch {
  id: string;
  title: string;
  category: string;
  leagueLabel?: string;
  dateMs: number;
  isLive: boolean;
  state: MatchScheduleState;
  statusText: string;
  periodLabel?: string;
  clock?: string;
  popular: boolean;
  posterUrl?: string;
  venue?: string;
  broadcasts?: string[];
  homeTeam?: LiveSportTeam;
  awayTeam?: LiveSportTeam;
  leaders?: MatchLeaderItem[];
  espnSport?: string;
  espnLeague?: string;
  espnEventId?: string;
  sources: RawMatchSourceRef[];
  providerOrigin: string;
}

export interface ResolvedSportStream {
  uid: string;
  source: string;
  streamNo: number;
  label: string;
  language: string;
  hd: boolean;
  embedUrl: string;
}

export interface PublicSportsM3uChannel {
  id: string;
  name: string;
  url: string;
  logo?: string;
  group: string;
  sportTag: LiveSportCategoryId;
  matchReason?: string;
}

export interface SocialStreamMention {
  id: string;
  platform: "reddit" | "youtube" | "x" | "facebook";
  title: string;
  subtitle: string;
  url: string;
  createdAtMs?: number;
  isLiveHint?: boolean;
}

export interface MatchStreamBundle {
  embedStreams: ResolvedSportStream[];
  matchedM3uChannels: PublicSportsM3uChannel[];
  socialMentions: SocialStreamMention[];
  socialSearchLinks: SocialStreamMention[];
  scannedAt: number;
}

export interface TeamStatComparison {
  name: string;
  label: string;
  awayValue: string;
  homeValue: string;
  awayPct?: number;
  homePct?: number;
}

export interface PlayerStatRow {
  id: string;
  name: string;
  jersey?: string;
  position?: string;
  starter?: boolean;
  stats: string[];
}

export interface PlayerStatGroup {
  groupLabel: string;
  columns: string[];
  players: PlayerStatRow[];
}

export interface TeamBoxScore {
  teamName: string;
  abbreviation: string;
  badgeUrl?: string;
  score: string;
  record?: string;
  linescores: string[];
  groups: PlayerStatGroup[];
}

export type PlayEventKind = "score" | "shot" | "penalty" | "play";

export interface MatchPlayEvent {
  id: string;
  sequence: number;
  periodLabel: string;
  clock: string;
  wallClockIso?: string;
  kind: PlayEventKind;
  typeLabel: string;
  description: string;
  teamAbbr?: string;
  teamBadgeUrl?: string;
  awayScore?: string;
  homeScore?: string;
  isScoringPlay: boolean;
  isShotPlay: boolean;
}

export interface MatchLiveStatsDetail {
  eventId: string;
  statusText: string;
  state: MatchScheduleState;
  periodHeaders: string[];
  venue?: string;
  attendance?: string;
  broadcasts: string[];
  awayTeam?: TeamBoxScore;
  homeTeam?: TeamBoxScore;
  teamStats: TeamStatComparison[];
  leaders: MatchLeaderItem[];
  scoringPlays: MatchPlayEvent[];
  plays: MatchPlayEvent[];
  fetchedAt: number;
}

// ----------------------------------------------------------------------------
// TYPES: TRUE ARCHIVED SPORTS ON DEMAND (ZERO TMDB / ZERO ANIME / REAL GAMES)
// ----------------------------------------------------------------------------

export type SportsOnDemandGenreId =
  | "all"
  | "baseball"
  | "basketball"
  | "hockey"
  | "football"
  | "tennis"
  | "combat"
  | "soccer"
  | "racing"
  | "docs";

export type SportsOnDemandSourceFilter = "all" | "full_games" | "recent_replays";

export interface SportsOnDemandGenreMeta {
  id: SportsOnDemandGenreId;
  label: string;
  shortLabel: string;
  icon: string;
  description: string;
  liveSportId: LiveSportCategoryId;
  archiveQuery: string;
  sportsDbLeagueIds: Array<{ id: string; label: string }>;
  requiredSportRegex: RegExp;
}

export const SPORTS_ON_DEMAND_GENRES: SportsOnDemandGenreMeta[] = [
  {
    id: "all",
    label: "All Classic Games",
    shortLabel: "All Games",
    icon: "🏆",
    description: "Real aired full classic games & league replays across every major sport",
    liveSportId: "all",
    archiveQuery:
      '(title:("World Series" OR "NBA Finals" OR "Stanley Cup" OR "Wimbledon" OR "World Cup Final" OR "Indy 500" OR "Super Bowl Game" OR "MLB Full Game" OR "NBA Full Game" OR "NHL Full Game" OR "NFL Full Game"))',
    sportsDbLeagueIds: [
      { id: "4424", label: "MLB" },
      { id: "4387", label: "NBA" },
      { id: "4380", label: "NHL" },
      { id: "4391", label: "NFL" },
      { id: "4464", label: "ATP Tennis" },
    ],
    requiredSportRegex:
      /\b(mlb|baseball|world\s*series|alcs|nlcs|nba|wnba|basketball|march\s*madness|nhl|hockey|stanley\s*cup|nfl|cfl|super\s*bowl|grey\s*cup|football|tennis|wimbledon|us\s*open|french\s*open|roland\s*garros|australian\s*open|atp|wta|boxing|ufc|mma|heavyweight|soccer|world\s*cup|champions\s*league|premier\s*league|fa\s*cup|formula\s*1|f1|indy\s*500|indycar|nascar|daytona\s*500|grand\s*prix|le\s*mans)\b/i,
  },
  {
    id: "baseball",
    label: "Baseball (MLB)",
    shortLabel: "Baseball",
    icon: "⚾",
    description: "Classic aired MLB games, World Series broadcasts, no-hitters & playoff replays",
    liveSportId: "baseball",
    archiveQuery:
      '(title:("World Series" OR "MLB" OR "ALCS" OR "NLCS" OR "Baseball Game" OR "Blue Jays" OR "Yankees" OR "Dodgers" OR "Red Sox"))',
    sportsDbLeagueIds: [{ id: "4424", label: "MLB" }],
    requiredSportRegex:
      /\b(mlb|baseball|world\s*series|alcs|nlcs|alds|nlds|no-hitter|perfect\s*game|all-star\s*game|blue\s*jays|yankees|dodgers|red\s*sox|cubs|mets|braves|astros|phillies|cardinals|giants|tigers|orioles|mariners|padres|rangers|twins|white\s*sox|pirates|reds|brewers|athletics|expos|inning)\b/i,
  },
  {
    id: "basketball",
    label: "Basketball (NBA / NCAA)",
    shortLabel: "Basketball",
    icon: "🏀",
    description: "Full aired NBA Finals, classic regular season games & March Madness broadcasts",
    liveSportId: "basketball",
    archiveQuery:
      '(title:("NBA Finals" OR "NBA" OR "NCAA Basketball" OR "March Madness" OR "Raptors" OR "Bulls" OR "Lakers" OR "Celtics"))',
    sportsDbLeagueIds: [{ id: "4387", label: "NBA" }],
    requiredSportRegex:
      /\b(nba|wnba|ncaa\s*basketball|march\s*madness|final\s*four|aba|raptors|bulls|lakers|celtics|warriors|knicks|pistons|spurs|heat|mavericks|bucks|sixers|76ers|suns|jazz|rockets|pacers|nuggets|thunder|supersonics|nets|hawks|cavaliers|basketball\s*(game|finals|playoff|championship|classic))\b/i,
  },
  {
    id: "hockey",
    label: "Hockey (NHL / Classic)",
    shortLabel: "Hockey",
    icon: "🏒",
    description: "Aired NHL games, Stanley Cup Finals, Hockey Night in Canada & Summit Series",
    liveSportId: "hockey",
    archiveQuery:
      '(title:("Stanley Cup" OR "NHL" OR "Hockey Night in Canada" OR "Canada Cup" OR "Maple Leafs" OR "Canadiens" OR "Oilers" OR "Red Wings"))',
    sportsDbLeagueIds: [{ id: "4380", label: "NHL" }],
    requiredSportRegex:
      /\b(nhl|stanley\s*cup|hockey\s*night|canada\s*cup|summit\s*series|world\s*juniors|maple\s*leafs|canadiens|oilers|bruins|canucks|flames|senators|jets|blackhawks|penguins|rangers|red\s*wings|avalanche|lightning|panthers|flyers|islanders|devils|capitals|nordiques|whalers|ice\s*hockey|hockey\s*(game|final|playoff|match))\b/i,
  },
  {
    id: "football",
    label: "Football (NFL / CFL)",
    shortLabel: "Football",
    icon: "🏈",
    description: "Classic aired NFL broadcasts, Super Bowls, Grey Cups & Monday Night Football",
    liveSportId: "american-football",
    archiveQuery:
      '(title:("Super Bowl" OR "NFL" OR "Monday Night Football" OR "Grey Cup" OR "CFL" OR "AFC Championship" OR "NFC Championship" OR "Rose Bowl"))',
    sportsDbLeagueIds: [{ id: "4391", label: "NFL" }],
    requiredSportRegex:
      /\b(nfl|cfl|super\s*bowl|grey\s*cup|monday\s*night\s*football|afc\s*championship|nfc\s*championship|rose\s*bowl|orange\s*bowl|sugar\s*bowl|college\s*football|cowboys|49ers|packers|steelers|patriots|chiefs|bills|eagles|bears|giants|dolphins|raiders|broncos|ravens|bengals|lions|vikings|seahawks|argonauts|tiger-cats|stampeders|football\s*(game|broadcast|classic))\b/i,
  },
  {
    id: "tennis",
    label: "Tennis (Grand Slams)",
    shortLabel: "Tennis",
    icon: "🎾",
    description: "Full classic Wimbledon, US Open, French Open, Australian Open & ATP/WTA matches",
    liveSportId: "tennis",
    archiveQuery:
      '(title:("Wimbledon" OR "US Open Tennis" OR "French Open" OR "Roland Garros" OR "Australian Open" OR "Davis Cup" OR "Tennis Final"))',
    sportsDbLeagueIds: [{ id: "4464", label: "ATP Tennis" }],
    requiredSportRegex:
      /\b(tennis|wimbledon|us\s*open|french\s*open|roland\s*garros|australian\s*open|davis\s*cup|atp|wta|federer|nadal|djokovic|sampras|agassi|mcenroe|borg|connors|serena\s*williams|venus\s*williams|graf|navratilova|sharapova|murray|alcaraz|sinner)\b/i,
  },
  {
    id: "combat",
    label: "Boxing & MMA",
    shortLabel: "Boxing & MMA",
    icon: "🥊",
    description: "Classic aired championship boxing bouts, heavyweight title fights & UFC events",
    liveSportId: "fight",
    archiveQuery:
      '(title:("Heavyweight Championship" OR "Title Fight" OR "Boxing" OR "UFC" OR "Muhammad Ali" OR "Mike Tyson" OR "George Foreman"))',
    sportsDbLeagueIds: [{ id: "4443", label: "UFC" }],
    requiredSportRegex:
      /\b(boxing|ufc|mma|heavyweight|welterweight|middleweight|lightweight|title\s*fight|championship\s*bout|fight\s*night|muhammad\s*ali|tyson|foreman|frazier|holyfield|hagler|hearns|duran|leonard|pacquiao|mayweather|lennox\s*lewis|klitschko|canelo|bellator|pride\s*fc)\b/i,
  },
  {
    id: "soccer",
    label: "Soccer / World Cup",
    shortLabel: "Soccer",
    icon: "⚽",
    description: "Full aired World Cup matches, Champions League finals & Premier League classics",
    liveSportId: "football",
    archiveQuery:
      '(title:("World Cup" OR "Champions League" OR "Premier League" OR "FA Cup" OR "Copa America" OR "Euro Final"))',
    sportsDbLeagueIds: [
      { id: "4328", label: "Premier League" },
      { id: "4480", label: "Champions League" },
    ],
    requiredSportRegex:
      /\b(world\s*cup|fifa|uefa|champions\s*league|premier\s*league|fa\s*cup|la\s*liga|serie\s*a|bundesliga|copa\s*america|euro\s*\d{2,4}|mls|soccer\s*(match|game|final)|manchester|liverpool|arsenal|chelsea|real\s*madrid|barcelona|bayern|juventus|milan|argentina|brazil|england|france|germany|italy|spain)\b/i,
  },
  {
    id: "racing",
    label: "Motorsport (F1 / Indy / NASCAR)",
    shortLabel: "Racing",
    icon: "🏎️",
    description: "Aired Formula 1 Grand Prix races, Indy 500s, Daytona 500s & Le Mans classics",
    liveSportId: "motor-sports",
    archiveQuery:
      '(title:("Formula 1" OR "Grand Prix" OR "Indy 500" OR "Indianapolis 500" OR "Daytona 500" OR "NASCAR" OR "Le Mans"))',
    sportsDbLeagueIds: [{ id: "4370", label: "Formula 1" }],
    requiredSportRegex:
      /\b(formula\s*1|f1|grand\s*prix|indy\s*500|indianapolis\s*500|indycar|daytona\s*500|nascar|le\s*mans|motogp|rally|wrc|sprint\s*cup|winston\s*cup|monaco\s*gp|silverstone|monza|spa-francorchamps|senna|prost|schumacher|earnhardt|hamilton|verstappen)\b/i,
  },
];

export interface SportsOnDemandItem {
  id: number;
  uid: string;
  media_type: "movie" | "tv";
  source: "archive_full_game" | "league_replay";
  title: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  posterUrl: string | null;
  embedUrl: string;
  watchUrl: string;
  sportId: LiveSportCategoryId;
  sportGenre: SportsOnDemandGenreId;
  leagueLabel: string;
  runtime?: string;
  scoreLabel?: string;
  downloads?: number;
  isFullGame: boolean;
  /** Intuitive hint surfaced when an authentic DVR full-game broadcast starts with brief pre-game TV */
  dvrPreRollHint?: string;
  vote_average: number;
  release_date: string;
  year: string;
  popularity: number;
  genre_ids: number[];
}

// ----------------------------------------------------------------------------
// CONFIG, OFFICIAL SCOREBOARD ENDPOINTS, MIRRORS & CACHING
// ----------------------------------------------------------------------------

interface EspnLeagueFeedSpec {
  category: LiveSportCategoryId;
  sport: string;
  league: string;
  label: string;
  priority: number;
}

const ESPN_LEAGUE_FEEDS: EspnLeagueFeedSpec[] = [
  // Hockey
  { category: "hockey", sport: "hockey", league: "nhl", label: "NHL", priority: 1 },
  // Basketball
  { category: "basketball", sport: "basketball", league: "nba", label: "NBA", priority: 1 },
  { category: "basketball", sport: "basketball", league: "mens-college-basketball", label: "NCAAB", priority: 2 },
  { category: "basketball", sport: "basketball", league: "wnba", label: "WNBA", priority: 2 },
  // American Football
  { category: "american-football", sport: "football", league: "nfl", label: "NFL", priority: 1 },
  { category: "american-football", sport: "football", league: "college-football", label: "CFB", priority: 2 },
  // Soccer
  { category: "football", sport: "soccer", league: "eng.1", label: "Premier League", priority: 1 },
  { category: "football", sport: "soccer", league: "uefa.champions", label: "Champions League", priority: 1 },
  { category: "football", sport: "soccer", league: "usa.1", label: "MLS", priority: 2 },
  { category: "football", sport: "soccer", league: "esp.1", label: "La Liga", priority: 2 },
  { category: "football", sport: "soccer", league: "ger.1", label: "Bundesliga", priority: 3 },
  { category: "football", sport: "soccer", league: "ita.1", label: "Serie A", priority: 3 },
  // Baseball
  { category: "baseball", sport: "baseball", league: "mlb", label: "MLB", priority: 1 },
  // Combat
  { category: "fight", sport: "mma", league: "ufc", label: "UFC", priority: 1 },
  // Motorsport
  { category: "motor-sports", sport: "racing", league: "f1", label: "Formula 1", priority: 1 },
  { category: "motor-sports", sport: "racing", league: "irl", label: "IndyCar", priority: 2 },
  // Rugby
  { category: "rugby", sport: "rugby-league", league: "3", label: "NRL", priority: 2 },
  // Tennis
  { category: "tennis", sport: "tennis", league: "atp", label: "ATP", priority: 2 },
  { category: "tennis", sport: "tennis", league: "wta", label: "WTA", priority: 3 },
];

const STREAMED_API_BASES = [
  "https://streamed.pk",
  "https://streamed.su",
  "https://streamed.st",
];

const PUBLIC_SPORTS_M3U_URL =
  "https://iptv-org.github.io/iptv/categories/sports.m3u";

const MATCHES_CACHE_TTL_MS = 45 * 1000;
const MATCH_STATS_CACHE_TTL_MS = 25 * 1000;
const STREAMS_CACHE_TTL_MS = 60 * 1000;
const STREAM_BUNDLE_CACHE_TTL_MS = 60 * 1000;
const PUBLIC_M3U_CACHE_KEY = "rabtv_cache_public_sports_m3u_v1";
const PUBLIC_M3U_TTL_MS = 2 * 60 * 60 * 1000;
const SOD_CATALOG_CACHE_TTL_MS = 12 * 60 * 1000;

const BLOCKED_HOSTS = [
  "doubleclick.net",
  "googlesyndication.com",
  "popads.net",
  "popcash.net",
  "adsterra.com",
  "propellerads.com",
  "exoclick.com",
  "clickadu.com",
  "hilltopads.com",
  "monetag.com",
  "adcash.com",
];

let activeStreamedBaseIndex = 0;

const matchesMemoryCache = new Map<
  string,
  { fetchedAt: number; matches: LiveSportMatch[] }
>();
const statsMemoryCache = new Map<
  string,
  { fetchedAt: number; detail: MatchLiveStatsDetail }
>();
const streamsMemoryCache = new Map<
  string,
  { fetchedAt: number; streams: ResolvedSportStream[] }
>();
const streamBundleMemoryCache = new Map<
  string,
  { fetchedAt: number; bundle: MatchStreamBundle }
>();
const sodMemoryCache = new Map<
  string,
  { fetchedAt: number; items: SportsOnDemandItem[]; totalPages: number }
>();

// In-flight deduplication prevents duplicate Archive.org / TheSportsDB calls
// when Home Hero Carousel & SportsOnDemandPanel mount concurrently.
const sodInFlightRequests = new Map<
  string,
  Promise<{ items: SportsOnDemandItem[]; totalPages: number }>
>();

function setBoundedCache<K, V>(map: Map<K, V>, key: K, value: V, maxEntries: number): void {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= maxEntries) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) map.delete(oldestKey);
  }
  map.set(key, value);
}

function isPrivateOrLocalHostname(host: string): boolean {
  if (
    !host ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "[::1]" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".localhost")
  ) {
    return true;
  }
  // Block IPv4 RFC1918 & link-local ranges against SSRF/local LAN probing
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }
  return false;
}

function safeLocalSet(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  const str = JSON.stringify(value);
  try {
    localStorage.setItem(key, str);
  } catch {
    try {
      purgeOldTmdbCaches();
      localStorage.setItem(key, str);
    } catch {
      // ignore quota failure
    }
  }
}

export function isSafeHttpUrl(raw: string): boolean {
  if (!raw || typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048 || /[\x00-\x1F\x7F\s]/.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (isPrivateOrLocalHostname(host)) {
      return false;
    }
    if (BLOCKED_HOSTS.some((bad) => host === bad || host.endsWith(`.${bad}`))) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs = 7500,
  headers?: Record<string, string>,
  signal?: AbortSignal
): Promise<T | null> {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      method: "GET",
      headers,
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

function getLocalYyyymmdd(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}${m}${day}`;
}

function normalizeTeamMatchTokens(name: string): string[] {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !["the", "fc", "sc", "cf", "city", "united", "sport", "club"].includes(w));
}

function teamsRoughlyMatch(a: LiveSportMatch, b: LiveSportMatch): boolean {
  const aHay = `${a.title} ${a.homeTeam?.name || ""} ${a.awayTeam?.name || ""} ${a.homeTeam?.shortName || ""} ${a.awayTeam?.shortName || ""}`.toLowerCase();
  const bHome = normalizeTeamMatchTokens(b.homeTeam?.name || b.title);
  const bAway = normalizeTeamMatchTokens(b.awayTeam?.name || "");

  if (bHome.length > 0 && bAway.length > 0) {
    const homeHit = bHome.some((t) => aHay.includes(t));
    const awayHit = bAway.some((t) => aHay.includes(t));
    if (homeHit && awayHit) return true;
  }

  const aTokens = normalizeTeamMatchTokens(a.title);
  const bTokens = normalizeTeamMatchTokens(b.title);
  if (aTokens.length >= 2 && bTokens.length >= 2) {
    const overlap = aTokens.filter((t) => bTokens.includes(t));
    if (overlap.length >= 2) return true;
  }
  return false;
}

// ----------------------------------------------------------------------------
// LAYER 1: OFFICIAL ESPN PUBLIC SCOREBOARD ENGINE (ALWAYS LIVE & NEVER EMPTY)
// ----------------------------------------------------------------------------

function parseEspnScoreboardEvents(
  raw: any,
  feed: EspnLeagueFeedSpec
): LiveSportMatch[] {
  const events = Array.isArray(raw?.events) ? raw.events : [];
  const out: LiveSportMatch[] = [];

  for (const ev of events) {
    if (!ev || typeof ev !== "object") continue;
    const eventId = String(ev.id || "").trim();
    if (!eventId) continue;

    const comp = Array.isArray(ev.competitions) ? ev.competitions[0] : null;
    if (!comp) continue;

    const statusObj = comp.status || ev.status || {};
    const statusType = statusObj.type || {};
    const rawState = String(statusType.state || "pre").toLowerCase();
    const state: MatchScheduleState =
      rawState === "in" ? "live" : rawState === "post" ? "final" : "upcoming";

    const dateMs = Date.parse(comp.date || ev.date || "") || 0;
    const statusText = String(
      statusType.shortDetail ||
        statusType.detail ||
        statusType.description ||
        (state === "live" ? "LIVE" : state === "final" ? "Final" : "Scheduled")
    ).trim();

    const clock = statusObj.displayClock ? String(statusObj.displayClock) : undefined;
    const periodNum = Number(statusObj.period) || 0;
    const periodLabel =
      periodNum > 0
        ? feed.category === "hockey"
          ? periodNum <= 3
            ? `P${periodNum}`
            : periodNum === 4
              ? "OT"
              : `${periodNum - 3}OT`
          : feed.category === "baseball"
            ? `Inn ${periodNum}`
            : feed.category === "football"
              ? periodNum === 1
                ? "1st Half"
                : "2nd Half"
              : periodNum <= 4
                ? `Q${periodNum}`
                : "OT"
        : undefined;

    const competitors: any[] = Array.isArray(comp.competitors) ? comp.competitors : [];
    const homeRaw = competitors.find((c) => c.homeAway === "home") || competitors[0];
    const awayRaw = competitors.find((c) => c.homeAway === "away") || competitors[1];

    const mapCompetitor = (c: any): LiveSportTeam | undefined => {
      if (!c) return undefined;
      const t = c.team || c.athlete || {};
      const name = String(t.displayName || t.shortDisplayName || t.name || "").trim();
      if (!name) return undefined;
      const logo =
        typeof t.logo === "string" && isSafeHttpUrl(t.logo)
          ? t.logo
          : Array.isArray(t.logos) && t.logos[0]?.href && isSafeHttpUrl(t.logos[0].href)
            ? t.logos[0].href
            : undefined;
      const overallRec = Array.isArray(c.records)
        ? (c.records.find((r: any) => r.type === "total") || c.records[0])?.summary
        : undefined;
      const linescores = Array.isArray(c.linescores)
        ? c.linescores.map((ls: any) => String(ls?.displayValue ?? ls?.value ?? "0"))
        : undefined;

      return {
        id: String(t.id || c.id || ""),
        name,
        shortName: String(t.shortDisplayName || t.name || name).trim(),
        abbreviation: String(t.abbreviation || "").trim() || undefined,
        badgeUrl: logo,
        score: c.score !== undefined && c.score !== null ? String(c.score) : undefined,
        record: overallRec ? String(overallRec) : undefined,
        winner: Boolean(c.winner),
        linescores,
      };
    };

    const homeTeam = mapCompetitor(homeRaw);
    const awayTeam = mapCompetitor(awayRaw);

    const title =
      awayTeam && homeTeam
        ? `${awayTeam.name} vs ${homeTeam.name}`
        : String(ev.name || ev.shortName || `${feed.label} Match`).trim();

    const broadcastSet = new Set<string>();
    if (Array.isArray(comp.broadcasts)) {
      for (const b of comp.broadcasts) {
        if (Array.isArray(b?.names)) {
          for (const n of b.names) {
            if (n && typeof n === "string") broadcastSet.add(n.trim());
          }
        }
      }
    }
    if (Array.isArray(comp.geoBroadcasts)) {
      for (const gb of comp.geoBroadcasts) {
        const nm = gb?.media?.shortName;
        if (nm && typeof nm === "string") broadcastSet.add(nm.trim());
      }
    }

    const leaders: MatchLeaderItem[] = [];
    const compLeaders = Array.isArray(comp.leaders) ? comp.leaders : [];
    for (const grp of compLeaders.slice(0, 3)) {
      const top = Array.isArray(grp?.leaders) ? grp.leaders[0] : null;
      if (!top?.athlete?.displayName) continue;
      leaders.push({
        label: String(grp.shortDisplayName || grp.displayName || grp.name || "Leader"),
        playerName: String(top.athlete.shortName || top.athlete.displayName),
        displayValue: String(top.displayValue || ""),
        teamAbbr: top.team?.id
          ? top.team.id === homeTeam?.id
            ? homeTeam?.abbreviation
            : awayTeam?.abbreviation
          : undefined,
        headshotUrl:
          typeof top.athlete.headshot === "string" && isSafeHttpUrl(top.athlete.headshot)
            ? top.athlete.headshot
            : undefined,
      });
    }

    const venueParts = [comp.venue?.fullName, comp.venue?.address?.city].filter(Boolean);

    out.push({
      id: `espn-${feed.league}-${eventId}`,
      title,
      category: feed.category,
      leagueLabel: feed.label,
      dateMs,
      isLive: state === "live",
      state,
      statusText,
      periodLabel,
      clock,
      popular: feed.priority === 1 || state === "live",
      venue: venueParts.length > 0 ? venueParts.join(" • ") : undefined,
      broadcasts: Array.from(broadcastSet).slice(0, 6),
      homeTeam,
      awayTeam,
      leaders: leaders.length > 0 ? leaders : undefined,
      espnSport: feed.sport,
      espnLeague: feed.league,
      espnEventId: eventId,
      sources: [],
      providerOrigin: "espn",
    });
  }

  return out;
}

async function fetchEspnScoreboardsForCategory(
  category: LiveSportCategoryId,
  signal?: AbortSignal
): Promise<LiveSportMatch[]> {
  const isLowRam = getHardwareLimits().effectiveMode === "low";
  const feeds = ESPN_LEAGUE_FEEDS.filter((f) => {
    if (category !== "all" && f.category !== category) return false;
    if (category === "all" && isLowRam && f.priority > 2) return false;
    return true;
  });

  const todayStr = getLocalYyyymmdd(0);
  const settled = await Promise.allSettled(
    feeds.map(async (feed) => {
      const url = `https://site.api.espn.com/apis/site/v2/sports/${feed.sport}/${feed.league}/scoreboard?dates=${todayStr}`;
      const json = await fetchJsonWithTimeout<any>(url, 7000, { Accept: "application/json" }, signal);
      return json ? parseEspnScoreboardEvents(json, feed) : [];
    })
  );

  const out: LiveSportMatch[] = [];
  for (const r of settled) {
    if (r.status === "fulfilled" && r.value.length > 0) {
      out.push(...r.value);
    }
  }
  return out;
}

// ----------------------------------------------------------------------------
// LAYER 2: DEEP LIVE BOX SCORE, PLAYER STATS & PLAY-BY-PLAY ENGINE
// ----------------------------------------------------------------------------

function classifyPlayKind(
  typeText: string,
  desc: string,
  scoringPlay: boolean
): PlayEventKind {
  if (scoringPlay) return "score";
  const hay = `${typeText} ${desc}`.toLowerCase();
  if (/(goal|touchdown|home run|field goal good|makes |three point|dunk|layup|score)/.test(hay)) {
    return "score";
  }
  if (/(shot|missed|save|blocked shot|attempts|strikeout|hit |double|triple|single|on goal)/.test(hay)) {
    return "shot";
  }
  if (/(penalty|foul|yellow card|red card|turnover|interception|fumble|power play|offside|ejection)/.test(hay)) {
    return "penalty";
  }
  return "play";
}

function parseTeamBoxScore(
  teamEntry: any,
  compEntry: any
): TeamBoxScore {
  const t = teamEntry?.team || compEntry?.team || {};
  const linescores = Array.isArray(compEntry?.linescores)
    ? compEntry.linescores.map((ls: any) => String(ls?.displayValue ?? ls?.value ?? "0"))
    : [];
  const overallRec = Array.isArray(compEntry?.record)
    ? (compEntry.record.find((r: any) => r.type === "total") || compEntry.record[0])?.displayValue
    : undefined;

  const groups: PlayerStatGroup[] = [];
  const statGroups = Array.isArray(teamEntry?.statistics) ? teamEntry.statistics : [];

  for (const grp of statGroups) {
    const rawCols: string[] = Array.isArray(grp?.labels)
      ? grp.labels.map((c: any) => String(c))
      : Array.isArray(grp?.names)
        ? grp.names.map((c: any) => String(c))
        : [];
    const athletes: any[] = Array.isArray(grp?.athletes) ? grp.athletes : [];
    if (athletes.length === 0) continue;

    const colLimit = Math.min(rawCols.length, 8);
    const columns = rawCols.slice(0, colLimit);

    const players: PlayerStatRow[] = athletes
      .filter((a) => a?.athlete?.displayName)
      .map((a, idx) => ({
        id: String(a.athlete.id || idx),
        name: String(a.athlete.shortName || a.athlete.displayName),
        jersey: a.athlete.jersey ? String(a.athlete.jersey) : undefined,
        position: a.athlete.position?.abbreviation
          ? String(a.athlete.position.abbreviation)
          : undefined,
        starter: Boolean(a.starter),
        stats: Array.isArray(a.stats)
          ? a.stats.slice(0, colLimit).map((v: any) => String(v ?? "-"))
          : [],
      }));

    if (players.length > 0) {
      groups.push({
        groupLabel: String(grp.name || grp.text || grp.type || "Players")
          .replace(/([a-z])([A-Z])/g, "$1 $2")
          .replace(/^./, (ch) => ch.toUpperCase()),
        columns,
        players,
      });
    }
  }

  return {
    teamName: String(t.displayName || t.shortDisplayName || "Team"),
    abbreviation: String(t.abbreviation || "").toUpperCase() || "TM",
    badgeUrl:
      typeof t.logo === "string" && isSafeHttpUrl(t.logo) ? t.logo : undefined,
    score: String(compEntry?.score ?? "0"),
    record: overallRec ? String(overallRec) : undefined,
    linescores,
    groups,
  };
}

export async function fetchMatchLiveStats(
  match: LiveSportMatch,
  options?: { force?: boolean; signal?: AbortSignal }
): Promise<MatchLiveStatsDetail | null> {
  if (!match.espnSport || !match.espnLeague || !match.espnEventId) {
    return null;
  }

  const cacheKey = `${match.espnLeague}:${match.espnEventId}`;
  const cached = statsMemoryCache.get(cacheKey);
  if (
    !options?.force &&
    cached &&
    Date.now() - cached.fetchedAt < MATCH_STATS_CACHE_TTL_MS
  ) {
    return cached.detail;
  }

  const url = `https://site.api.espn.com/apis/site/v2/sports/${match.espnSport}/${match.espnLeague}/summary?event=${encodeURIComponent(
    match.espnEventId
  )}`;
  const data = await fetchJsonWithTimeout<any>(
    url,
    8000,
    { Accept: "application/json" },
    options?.signal
  );
  if (!data || typeof data !== "object") return cached?.detail || null;

  const headerComp = Array.isArray(data.header?.competitions)
    ? data.header.competitions[0]
    : null;
  const statusObj = headerComp?.status || {};
  const statusType = statusObj.type || {};
  const rawState = String(statusType.state || "pre").toLowerCase();
  const state: MatchScheduleState =
    rawState === "in" ? "live" : rawState === "post" ? "final" : "upcoming";
  const statusText = String(
    statusType.shortDetail || statusType.detail || match.statusText || "Scheduled"
  );

  const headerCompetitors: any[] = Array.isArray(headerComp?.competitors)
    ? headerComp.competitors
    : [];
  const homeComp =
    headerCompetitors.find((c) => c.homeAway === "home") || headerCompetitors[0];
  const awayComp =
    headerCompetitors.find((c) => c.homeAway === "away") || headerCompetitors[1];

  const teamLookup = new Map<string, { abbr: string; logo?: string }>();
  for (const c of headerCompetitors) {
    const id = String(c?.id || c?.team?.id || "");
    if (id) {
      teamLookup.set(id, {
        abbr: String(c?.team?.abbreviation || "").toUpperCase(),
        logo:
          typeof c?.team?.logos?.[0]?.href === "string"
            ? c.team.logos[0].href
            : typeof c?.team?.logo === "string"
              ? c.team.logo
              : undefined,
      });
    }
  }

  const boxPlayers: any[] = Array.isArray(data.boxscore?.players)
    ? data.boxscore.players
    : [];
  const awayBoxRaw =
    boxPlayers.find((p) => String(p?.team?.id) === String(awayComp?.id)) ||
    boxPlayers[0];
  const homeBoxRaw =
    boxPlayers.find((p) => String(p?.team?.id) === String(homeComp?.id)) ||
    boxPlayers[1];

  const awayTeam = awayComp ? parseTeamBoxScore(awayBoxRaw, awayComp) : undefined;
  const homeTeam = homeComp ? parseTeamBoxScore(homeBoxRaw, homeComp) : undefined;

  const maxPeriods = Math.max(
    awayTeam?.linescores.length || 0,
    homeTeam?.linescores.length || 0
  );
  const periodHeaders: string[] = [];
  for (let p = 1; p <= maxPeriods; p++) {
    if (match.category === "hockey") {
      periodHeaders.push(p <= 3 ? `P${p}` : p === 4 ? "OT" : `${p - 3}OT`);
    } else if (match.category === "baseball") {
      periodHeaders.push(String(p));
    } else if (match.category === "football") {
      periodHeaders.push(p === 1 ? "1H" : p === 2 ? "2H" : "ET");
    } else {
      periodHeaders.push(p <= 4 ? `Q${p}` : `OT${p - 4}`);
    }
  }

  const teamStats: TeamStatComparison[] = [];
  const boxTeams: any[] = Array.isArray(data.boxscore?.teams)
    ? data.boxscore.teams
    : [];
  const awayStatsTeam =
    boxTeams.find((t) => String(t?.team?.id) === String(awayComp?.id)) ||
    boxTeams[0];
  const homeStatsTeam =
    boxTeams.find((t) => String(t?.team?.id) === String(homeComp?.id)) ||
    boxTeams[1];

  if (
    Array.isArray(awayStatsTeam?.statistics) &&
    Array.isArray(homeStatsTeam?.statistics)
  ) {
    const homeByName = new Map<string, any>();
    for (const s of homeStatsTeam.statistics) {
      if (s?.name) homeByName.set(String(s.name), s);
    }
    for (const aStat of awayStatsTeam.statistics) {
      const nm = String(aStat?.name || "");
      const hStat = homeByName.get(nm);
      if (!nm || !hStat) continue;
      const awayVal = String(aStat.displayValue ?? aStat.value ?? "-");
      const homeVal = String(hStat.displayValue ?? hStat.value ?? "-");
      const aNum = parseFloat(awayVal.replace(/[^0-9.]/g, ""));
      const hNum = parseFloat(homeVal.replace(/[^0-9.]/g, ""));
      let awayPct: number | undefined;
      let homePct: number | undefined;
      if (Number.isFinite(aNum) && Number.isFinite(hNum) && aNum + hNum > 0) {
        awayPct = Math.round((aNum / (aNum + hNum)) * 100);
        homePct = 100 - awayPct;
      }
      teamStats.push({
        name: nm,
        label: String(aStat.label || aStat.abbreviation || nm),
        awayValue: awayVal,
        homeValue: homeVal,
        awayPct,
        homePct,
      });
    }
  }

  const rawPlaysList: any[] = [];
  if (Array.isArray(data.plays) && data.plays.length > 0) {
    rawPlaysList.push(...data.plays);
  } else if (Array.isArray(data.drives?.previous)) {
    for (const drv of data.drives.previous) {
      if (Array.isArray(drv?.plays)) rawPlaysList.push(...drv.plays);
    }
    if (Array.isArray(data.drives?.current?.plays)) {
      rawPlaysList.push(...data.drives.current.plays);
    }
  } else if (Array.isArray(data.keyEvents)) {
    rawPlaysList.push(...data.keyEvents);
  }

  const normalizePlay = (p: any, idx: number, forceScore = false): MatchPlayEvent | null => {
    if (!p || typeof p !== "object") return null;
    const desc = String(p.text || p.shortText || p.description || "").trim();
    if (!desc) return null;

    const typeLabel = String(p.type?.text || p.scoringType?.displayName || "Play").trim();
    const isScoringPlay = forceScore || Boolean(p.scoringPlay);
    const kind = classifyPlayKind(typeLabel, desc, isScoringPlay);
    const pNum = Number(p.period?.number || p.period) || 0;
    const periodLabel =
      p.period?.displayValue ||
      (pNum > 0
        ? match.category === "hockey"
          ? pNum <= 3
            ? `P${pNum}`
            : "OT"
          : match.category === "baseball"
            ? `Inn ${pNum}`
            : `Q${pNum}`
        : "");
    const clock = String(p.clock?.displayValue || p.clock || "").trim();
    const tId = String(p.team?.id || "");
    const tMeta = tId ? teamLookup.get(tId) : undefined;

    return {
      id: String(p.id || `play-${idx}`),
      sequence: Number(p.sequenceNumber) || idx,
      periodLabel: String(periodLabel || ""),
      clock,
      wallClockIso: typeof p.wallclock === "string" ? p.wallclock : undefined,
      kind,
      typeLabel,
      description: desc,
      teamAbbr: tMeta?.abbr || p.team?.abbreviation,
      teamBadgeUrl: tMeta?.logo,
      awayScore: p.awayScore !== undefined ? String(p.awayScore) : undefined,
      homeScore: p.homeScore !== undefined ? String(p.homeScore) : undefined,
      isScoringPlay,
      isShotPlay: kind === "shot" || kind === "score",
    };
  };

  const plays: MatchPlayEvent[] = [];
  for (let i = 0; i < rawPlaysList.length; i++) {
    const ev = normalizePlay(rawPlaysList[i], i, false);
    if (ev) plays.push(ev);
  }

  const scoringPlays: MatchPlayEvent[] = [];
  if (Array.isArray(data.scoringPlays) && data.scoringPlays.length > 0) {
    for (let i = 0; i < data.scoringPlays.length; i++) {
      const ev = normalizePlay(data.scoringPlays[i], i, true);
      if (ev) scoringPlays.push(ev);
    }
  } else {
    for (const p of plays) {
      if (p.isScoringPlay) scoringPlays.push(p);
    }
  }

  const leaders: MatchLeaderItem[] = [];
  const rawLeaders = Array.isArray(data.leaders) ? data.leaders : [];
  for (const teamGrp of rawLeaders) {
    const abbr = String(teamGrp?.team?.abbreviation || "").toUpperCase();
    const cats = Array.isArray(teamGrp?.leaders) ? teamGrp.leaders : [];
    for (const cat of cats.slice(0, 3)) {
      const top = Array.isArray(cat?.leaders) ? cat.leaders[0] : null;
      if (!top?.athlete?.displayName) continue;
      leaders.push({
        label: String(cat.displayName || cat.name || "Leader"),
        playerName: String(top.athlete.shortName || top.athlete.displayName),
        displayValue: String(top.displayValue || ""),
        teamAbbr: abbr || undefined,
        headshotUrl:
          typeof top.athlete.headshot?.href === "string" && isSafeHttpUrl(top.athlete.headshot.href)
            ? top.athlete.headshot.href
            : undefined,
      });
    }
  }

  const bSet = new Set<string>(match.broadcasts || []);
  if (Array.isArray(headerComp?.broadcasts)) {
    for (const b of headerComp.broadcasts) {
      const nm = b?.media?.shortName || b?.station;
      if (nm) bSet.add(String(nm));
    }
  }
  const venueInfo = data.gameInfo?.venue;
  const venue = venueInfo?.fullName
    ? [venueInfo.fullName, venueInfo.address?.city].filter(Boolean).join(" • ")
    : match.venue;

  const detail: MatchLiveStatsDetail = {
    eventId: match.espnEventId,
    statusText,
    state,
    periodHeaders,
    venue,
    attendance:
      data.gameInfo?.attendance ? Number(data.gameInfo.attendance).toLocaleString() : undefined,
    broadcasts: Array.from(bSet).slice(0, 6),
    awayTeam,
    homeTeam,
    teamStats: teamStats.slice(0, 14),
    leaders: leaders.length > 0 ? leaders.slice(0, 6) : match.leaders || [],
    scoringPlays,
    plays: plays.slice(-300),
    fetchedAt: Date.now(),
  };

  setBoundedCache(statsMemoryCache, cacheKey, { fetchedAt: Date.now(), detail }, 32);
  return detail;
}

// ----------------------------------------------------------------------------
// LAYER 3: STREAMED API MULTI-MIRROR + LIVE TV CROSS-MATCH + SOCIAL DISCOVERY
// ----------------------------------------------------------------------------

async function fetchStreamedEndpoint<T>(
  path: string,
  timeoutMs = 5500,
  signal?: AbortSignal
): Promise<{ data: T | null; base: string }> {
  const bases = [
    STREAMED_API_BASES[activeStreamedBaseIndex],
    ...STREAMED_API_BASES.filter((_, idx) => idx !== activeStreamedBaseIndex),
  ];

  for (const base of bases) {
    if (signal?.aborted) return { data: null, base };
    const data = await fetchJsonWithTimeout<T>(
      `${base}${path}`,
      timeoutMs,
      { Accept: "application/json" },
      signal
    );
    if (data !== null) {
      const idx = STREAMED_API_BASES.indexOf(base);
      if (idx >= 0) activeStreamedBaseIndex = idx;
      return { data, base };
    }
  }
  return { data: null, base: bases[0] };
}

function buildStreamedImageUrl(
  base: string,
  kind: "badge" | "poster",
  rawVal: unknown
): string | undefined {
  if (!rawVal || typeof rawVal !== "string") return undefined;
  const trimmed = rawVal.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return isSafeHttpUrl(trimmed) ? trimmed : undefined;
  }
  if (trimmed.startsWith("/")) {
    return `${base}${trimmed}`;
  }
  if (kind === "badge") {
    return `${base}/api/images/badge/${encodeURIComponent(trimmed)}.webp`;
  }
  return `${base}/api/images/poster/${encodeURIComponent(trimmed)}.webp`;
}

function normalizeStreamedMatch(
  raw: any,
  base: string,
  nowMs: number,
  forcedLive = false
): LiveSportMatch | null {
  if (!raw || typeof raw !== "object") return null;
  const id = String(raw.id || "").trim();
  const title = String(raw.title || "").trim();
  if (!id || !title) return null;

  const rawDate = Number(raw.date) || 0;
  const dateMs = rawDate > 0 && rawDate < 1e12 ? rawDate * 1000 : rawDate;

  const isLive =
    forcedLive ||
    (dateMs > 0 && dateMs <= nowMs + 10 * 60 * 1000 && nowMs - dateMs <= 3.75 * 60 * 60 * 1000);
  const state: MatchScheduleState = isLive
    ? "live"
    : dateMs > 0 && nowMs - dateMs > 3.75 * 60 * 60 * 1000
      ? "final"
      : "upcoming";

  const sources: RawMatchSourceRef[] = Array.isArray(raw.sources)
    ? raw.sources
        .filter((s: any) => s && typeof s.source === "string" && typeof s.id === "string")
        .map((s: any) => ({
          source: String(s.source).trim(),
          id: String(s.id).trim(),
        }))
        .filter((s: RawMatchSourceRef) => s.source.length > 0 && s.id.length > 0)
    : [];

  const homeRaw = raw.teams?.home;
  const awayRaw = raw.teams?.away;

  return {
    id,
    title,
    category: normalizeSportCategoryId(String(raw.category || "all")),
    dateMs,
    isLive,
    state,
    statusText: isLive ? "LIVE" : state === "final" ? "Final" : "Scheduled",
    popular: Boolean(raw.popular),
    posterUrl: buildStreamedImageUrl(base, "poster", raw.poster),
    homeTeam: homeRaw?.name
      ? {
          name: String(homeRaw.name).trim(),
          badgeUrl: buildStreamedImageUrl(base, "badge", homeRaw.badge),
        }
      : undefined,
    awayTeam: awayRaw?.name
      ? {
          name: String(awayRaw.name).trim(),
          badgeUrl: buildStreamedImageUrl(base, "badge", awayRaw.badge),
        }
      : undefined,
    sources,
    providerOrigin: base,
  };
}

export async function fetchLiveSportsMatches(
  category: LiveSportCategoryId = "all",
  options?: { force?: boolean; liveOnly?: boolean; signal?: AbortSignal }
): Promise<LiveSportMatch[]> {
  const cacheKey = `${category}::${options?.liveOnly ? "live" : "today"}`;
  const cached = matchesMemoryCache.get(cacheKey);
  if (
    !options?.force &&
    cached &&
    Date.now() - cached.fetchedAt < MATCHES_CACHE_TTL_MS
  ) {
    return cached.matches;
  }

  const meta =
    LIVE_SPORT_CATEGORIES.find((c) => c.id === category) ||
    LIVE_SPORT_CATEGORIES[0];

  const primaryStreamedPath =
    category === "all"
      ? "/api/matches/all-today"
      : `/api/matches/${encodeURIComponent(meta.apiSlug)}`;

  const [espnMatches, primaryStreamedRes, liveStreamedRes] = await Promise.all([
    fetchEspnScoreboardsForCategory(category, options?.signal),
    fetchStreamedEndpoint<any[]>(primaryStreamedPath, 5500, options?.signal),
    fetchStreamedEndpoint<any[]>("/api/matches/live", 5000, options?.signal),
  ]);

  const nowMs = Date.now();
  const streamedPool: LiveSportMatch[] = [];
  const seenStreamedIds = new Set<string>();

  if (Array.isArray(liveStreamedRes.data)) {
    for (const raw of liveStreamedRes.data) {
      const m = normalizeStreamedMatch(raw, liveStreamedRes.base, nowMs, true);
      if (!m) continue;
      if (category !== "all" && m.category !== category) continue;
      seenStreamedIds.add(m.id);
      streamedPool.push(m);
    }
  }

  if (Array.isArray(primaryStreamedRes.data)) {
    for (const raw of primaryStreamedRes.data) {
      const m = normalizeStreamedMatch(
        raw,
        primaryStreamedRes.base,
        nowMs,
        seenStreamedIds.has(String(raw?.id || ""))
      );
      if (!m || seenStreamedIds.has(m.id)) continue;
      seenStreamedIds.add(m.id);
      streamedPool.push(m);
    }
  }

  const mergedList: LiveSportMatch[] = espnMatches.map((e) => ({
    ...e,
    sources: [...e.sources],
  }));

  for (const sm of streamedPool) {
    const matchedOfficial = mergedList.find(
      (om) =>
        (om.category === sm.category || sm.category === "all") &&
        teamsRoughlyMatch(om, sm)
    );
    if (matchedOfficial) {
      const seenSrc = new Set(
        matchedOfficial.sources.map((s) => `${s.source}:${s.id}`)
      );
      for (const s of sm.sources) {
        const k = `${s.source}:${s.id}`;
        if (!seenSrc.has(k)) {
          seenSrc.add(k);
          matchedOfficial.sources.push(s);
        }
      }
      if (!matchedOfficial.posterUrl && sm.posterUrl) {
        matchedOfficial.posterUrl = sm.posterUrl;
      }
    } else if (sm.sources.length > 0) {
      mergedList.push(sm);
    }
  }

  const maxItems = getHardwareLimits().effectiveMode === "low" ? 70 : 180;
  const stateRank: Record<MatchScheduleState, number> = {
    live: 0,
    upcoming: 1,
    final: 2,
  };

  const finalMatches = mergedList
    .filter((m) => (!options?.liveOnly ? true : m.isLive))
    .sort((a, b) => {
      if (stateRank[a.state] !== stateRank[b.state]) {
        return stateRank[a.state] - stateRank[b.state];
      }
      const aHasStr = a.sources.length > 0 ? 0 : 1;
      const bHasStr = b.sources.length > 0 ? 0 : 1;
      if (aHasStr !== bHasStr && a.state === "live") return aHasStr - bHasStr;
      if (a.popular !== b.popular) return a.popular ? -1 : 1;
      return (a.dateMs || 0) - (b.dateMs || 0);
    })
    .slice(0, maxItems);

  setBoundedCache(matchesMemoryCache, cacheKey, { fetchedAt: Date.now(), matches: finalMatches }, 24);
  return finalMatches;
}

export async function fetchStreamsForMatch(
  match: LiveSportMatch,
  options?: { force?: boolean; signal?: AbortSignal }
): Promise<ResolvedSportStream[]> {
  const cached = streamsMemoryCache.get(match.id);
  if (
    !options?.force &&
    cached &&
    Date.now() - cached.fetchedAt < STREAMS_CACHE_TTL_MS
  ) {
    return cached.streams;
  }

  const sourcesToQuery = match.sources.slice(0, 12);
  if (sourcesToQuery.length === 0) return [];

  const results = await Promise.allSettled(
    sourcesToQuery.map((ref) =>
      fetchStreamedEndpoint<any[]>(
        `/api/stream/${encodeURIComponent(ref.source)}/${encodeURIComponent(ref.id)}`,
        6000,
        options?.signal
      )
    )
  );

  const seenUrls = new Set<string>();
  const resolved: ResolvedSportStream[] = [];

  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    const ref = sourcesToQuery[i];
    if (r.status !== "fulfilled" || !Array.isArray(r.value.data)) continue;

    for (const item of r.value.data) {
      if (!item || typeof item !== "object") continue;
      const embedUrl = String(item.embedUrl || item.url || "").trim();
      if (!isSafeHttpUrl(embedUrl) || seenUrls.has(embedUrl)) continue;
      seenUrls.add(embedUrl);

      const srcName = String(item.source || ref.source || "mirror").toUpperCase();
      const streamNo = Number(item.streamNo) || resolved.length + 1;
      const language = String(item.language || "English").trim() || "English";
      const hd = Boolean(item.hd);

      resolved.push({
        uid: `${srcName}-${streamNo}-${resolved.length}`,
        source: srcName,
        streamNo,
        label: `${srcName} #${streamNo}`,
        language,
        hd,
        embedUrl,
      });
    }
  }

  resolved.sort((a, b) => {
    const aEn = a.language.toLowerCase().includes("eng") ? 1 : 0;
    const bEn = b.language.toLowerCase().includes("eng") ? 1 : 0;
    if (aEn !== bEn) return bEn - aEn;
    if (a.hd !== b.hd) return a.hd ? -1 : 1;
    return a.streamNo - b.streamNo;
  });

  const capped = resolved.slice(0, 35);
  setBoundedCache(streamsMemoryCache, match.id, { fetchedAt: Date.now(), streams: capped }, 32);
  return capped;
}

async function findMatchedDirectHlsChannels(
  match: LiveSportMatch,
  signal?: AbortSignal
): Promise<PublicSportsM3uChannel[]> {
  const pubChannels = await fetchPublicSportsChannels(false, signal);
  const verifiedLiveTv = getVerifiedPlayableChannels({ respectKidsMode: true });

  const broadcastTokens = (match.broadcasts || [])
    .map((b) => b.toLowerCase().replace(/[^a-z0-9]/g, ""))
    .filter((b) => b.length >= 2);
  const leagueLow = (match.leagueLabel || "").toLowerCase();
  const teamTokens = [
    ...normalizeTeamMatchTokens(match.awayTeam?.name || ""),
    ...normalizeTeamMatchTokens(match.homeTeam?.name || ""),
  ];

  const scored: Array<{ ch: PublicSportsM3uChannel; score: number }> = [];
  const seenUrls = new Set<string>();

  const consider = (ch: PublicSportsM3uChannel) => {
    if (!ch.url || seenUrls.has(ch.url)) return;
    const nmNorm = ch.name.toLowerCase().replace(/[^a-z0-9]/g, "");
    const nmLow = ch.name.toLowerCase();
    let score = 0;
    let reason = "";

    for (const bt of broadcastTokens) {
      if (nmNorm.includes(bt) || (bt.includes("sportsnet") && nmNorm.includes("sn"))) {
        score += 100;
        reason = `Broadcast Network (${bt.toUpperCase()})`;
        break;
      }
    }
    if (teamTokens.some((tt) => nmLow.includes(tt))) {
      score += 80;
      reason = reason || "Team Feed Match";
    }
    if (leagueLow && nmLow.includes(leagueLow)) {
      score += 55;
      reason = reason || `${match.leagueLabel} Channel`;
    }
    if (ch.sportTag !== "all" && ch.sportTag === match.category) {
      score += 30;
      reason = reason || `${getLiveSportMeta(ch.sportTag).shortLabel} 24/7 HLS`;
    }

    if (score >= 30) {
      seenUrls.add(ch.url);
      scored.push({
        ch: { ...ch, matchReason: reason || "Sports HLS" },
        score,
      });
    }
  };

  for (const lv of verifiedLiveTv) {
    const u = lv.streamUrl || lv.url;
    if (!u) continue;
    consider({
      id: lv.channelId,
      name: lv.displayTitle || lv.title,
      url: u,
      logo: lv.logo,
      group: lv.category || lv.groupTitle || "Live TV",
      sportTag: classifyM3uSportTag(`${lv.title} ${lv.category}`),
    });
  }

  for (const pc of pubChannels) {
    consider(pc);
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .map((x) => x.ch);
}

async function discoverSocialStreamMentions(
  match: LiveSportMatch,
  signal?: AbortSignal
): Promise<{ mentions: SocialStreamMention[]; searchLinks: SocialStreamMention[] }> {
  const awayShort = match.awayTeam?.shortName || match.awayTeam?.name || "";
  const homeShort = match.homeTeam?.shortName || match.homeTeam?.name || "";
  const queryBase =
    awayShort && homeShort
      ? `${awayShort} vs ${homeShort}`
      : match.title;
  const leaguePrefix = match.leagueLabel ? `${match.leagueLabel} ` : "";
  const fullLiveQuery = `${leaguePrefix}${queryBase} live stream`.trim();
  const threadQuery = `${leaguePrefix}${queryBase} game thread`.trim();

  const searchLinks: SocialStreamMention[] = [
    {
      id: `soc-yt-${match.id}`,
      platform: "youtube",
      title: `YouTube Live — ${queryBase}`,
      subtitle: "Search active live streams, watch-alongs & radio broadcasts",
      url: `https://www.youtube.com/results?search_query=${encodeURIComponent(fullLiveQuery)}&sp=EgJAAQ%253D%253D`,
      isLiveHint: match.isLive,
    },
    {
      id: `soc-rd-${match.id}`,
      platform: "reddit",
      title: `Reddit Game Threads — ${queryBase}`,
      subtitle: "Live play reactions, broadcast info & community links from today",
      url: `https://www.reddit.com/search/?q=${encodeURIComponent(threadQuery)}&sort=new&t=day`,
      isLiveHint: match.isLive,
    },
    {
      id: `soc-x-${match.id}`,
      platform: "x",
      title: `X (Twitter) Live — ${queryBase}`,
      subtitle: "Real-time beat reporter updates, highlights & stream mentions",
      url: `https://x.com/search?q=${encodeURIComponent(`${queryBase} live`)}&f=live`,
      isLiveHint: match.isLive,
    },
    {
      id: `soc-fb-${match.id}`,
      platform: "facebook",
      title: `Facebook Live — ${queryBase}`,
      subtitle: "Check public Facebook Live video broadcasts & fan pages",
      url: `https://www.facebook.com/search/videos/?q=${encodeURIComponent(fullLiveQuery)}`,
      isLiveHint: match.isLive,
    },
  ];

  const mentions: SocialStreamMention[] = [];
  try {
    const redditUrl = `https://www.reddit.com/search.json?q=${encodeURIComponent(
      `${leaguePrefix}${queryBase}`
    )}&sort=new&t=day&limit=8`;
    const rJson = await fetchJsonWithTimeout<any>(
      redditUrl,
      4500,
      { Accept: "application/json" },
      signal
    );
    const children = Array.isArray(rJson?.data?.children)
      ? rJson.data.children
      : [];
    for (const child of children) {
      const post = child?.data;
      if (!post || post.over_18 || !post.title || !post.permalink) continue;
      const postUrl = `https://www.reddit.com${post.permalink}`;
      if (!isSafeHttpUrl(postUrl)) continue;
      mentions.push({
        id: `rd-${post.id}`,
        platform: "reddit",
        title: String(post.title).slice(0, 110),
        subtitle: `r/${post.subreddit || "sports"} • ${Number(post.num_comments || 0)} comments`,
        url: postUrl,
        createdAtMs: Number(post.created_utc) ? Number(post.created_utc) * 1000 : undefined,
        isLiveHint: /game thread|live|stream/i.test(String(post.title)),
      });
      if (mentions.length >= 5) break;
    }
  } catch {
    // Gracefully skip if Reddit rate-limits or blocks CORS on device
  }

  return { mentions, searchLinks };
}

export async function fetchMatchStreamBundle(
  match: LiveSportMatch,
  options?: { force?: boolean; signal?: AbortSignal }
): Promise<MatchStreamBundle> {
  const cached = streamBundleMemoryCache.get(match.id);
  if (
    !options?.force &&
    cached &&
    Date.now() - cached.fetchedAt < STREAM_BUNDLE_CACHE_TTL_MS
  ) {
    return cached.bundle;
  }

  const [embedStreams, matchedM3uChannels, social] = await Promise.all([
    fetchStreamsForMatch(match, options),
    findMatchedDirectHlsChannels(match, options?.signal),
    discoverSocialStreamMentions(match, options?.signal),
  ]);

  const bundle: MatchStreamBundle = {
    embedStreams,
    matchedM3uChannels,
    socialMentions: social.mentions,
    socialSearchLinks: social.searchLinks,
    scannedAt: Date.now(),
  };

  setBoundedCache(streamBundleMemoryCache, match.id, { fetchedAt: Date.now(), bundle }, 24);
  return bundle;
}

// ----------------------------------------------------------------------------
// FREE 24/7 PUBLIC SPORTS M3U8 CHANNELS (iptv-org)
// ----------------------------------------------------------------------------

function classifyM3uSportTag(name: string): LiveSportCategoryId {
  const n = name.toLowerCase();
  if (/(nba|basketball|hoops|ncaa)/.test(n)) return "basketball";
  if (/(nhl|hockey|ice|khl|ohl|sportsnet|tsn|maple|leafs)/.test(n)) return "hockey";
  if (/(nfl|redzone|gridiron|cfl|super bowl)/.test(n)) return "american-football";
  if (/(ufc|mma|boxing|fight|wwe|combat|glory|bellator|impact)/.test(n)) return "fight";
  if (/(f1|formula|nascar|motor|racing|rally|motogp|mavtv|speed)/.test(n)) return "motor-sports";
  if (/(mlb|baseball|softball)/.test(n)) return "baseball";
  if (/(tennis|atp|wta|court)/.test(n)) return "tennis";
  if (/(rugby|afl|nrl)/.test(n)) return "rugby";
  if (/(soccer|fifa|uefa|premier|liga|bundesliga|serie a|bein|gol|futbol|foot)/.test(n)) return "football";
  return "all";
}

export async function fetchPublicSportsChannels(
  force = false,
  signal?: AbortSignal
): Promise<PublicSportsM3uChannel[]> {
  if (!force && typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(PUBLIC_M3U_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          fetchedAt: number;
          channels: PublicSportsM3uChannel[];
        };
        if (
          parsed &&
          Array.isArray(parsed.channels) &&
          Date.now() - parsed.fetchedAt < PUBLIC_M3U_TTL_MS
        ) {
          return parsed.channels;
        }
      }
    } catch {
      // ignore
    }
  }

  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), 9000);

  try {
    const res = await fetch(PUBLIC_SPORTS_M3U_URL, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const text = (await res.text()).slice(0, 420 * 1024);
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

    const maxChannels = getHardwareLimits().effectiveMode === "low" ? 45 : 100;
    const seenUrls = new Set<string>();
    const channels: PublicSportsM3uChannel[] = [];
    let pending: { name: string; logo?: string; group: string } | null = null;

    for (const line of lines) {
      if (line.startsWith("#EXTINF:")) {
        const logoMatch = line.match(/tvg-logo="([^"]+)"/i);
        const groupMatch = line.match(/group-title="([^"]+)"/i);
        const commaIdx = line.lastIndexOf(",");
        const name = (commaIdx >= 0 ? line.slice(commaIdx + 1) : "Sports Channel")
          .replace(/[\x00-\x1F\x7F<>]/g, "")
          .trim()
          .slice(0, 56);
        pending = {
          name: name || "Sports Channel",
          logo:
            logoMatch?.[1] && isSafeHttpUrl(logoMatch[1])
              ? logoMatch[1].trim()
              : undefined,
          group: (groupMatch?.[1] || "Sports").trim().slice(0, 30),
        };
      } else if (!line.startsWith("#")) {
        if (
          pending &&
          !seenUrls.has(line) &&
          line.startsWith("https://") &&
          line.toLowerCase().includes(".m3u8") &&
          isSafeHttpUrl(line)
        ) {
          seenUrls.add(line);
          channels.push({
            id: `pub-sport-${channels.length + 1}`,
            name: pending.name,
            url: line,
            logo: pending.logo,
            group: pending.group,
            sportTag: classifyM3uSportTag(pending.name),
          });
        }
        pending = null;
        if (channels.length >= maxChannels) break;
      }
    }

    safeLocalSet(PUBLIC_M3U_CACHE_KEY, { fetchedAt: Date.now(), channels });
    return channels;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

// ----------------------------------------------------------------------------
// TRUE SPORTS ON DEMAND ENGINE (INTERNET ARCHIVE FULL GAMES + THESPORTSDB REPLAYS)
// ZERO TMDB, ZERO ANIME, ZERO SCRIPTED SHOWS, ZERO VIDEO GAME GAMEPLAY!
// ----------------------------------------------------------------------------

const ARCHIVE_EXCLUDE_CLAUSE =
  'NOT (anime OR manga OR cartoon OR gameplay OR playthrough OR walkthrough OR longplay OR speedrun OR emulator OR nba2k OR madden OR "hello neighbor" OR minecraft OR roblox OR fortnite OR fnaf OR y2mate OR 2mate OR sitcom OR podcast OR commercial OR halftime OR "half time" OR "apple music" OR concert)';

const NON_REAL_SPORTS_BLOCK_REGEX =
  /\b(anime|manga|cartoon|hentai|kuroko|slam\s*dunk\s*(ep|episode|ova|sub|dub)|haikyuu|blue\s*lock|captain\s*tsubasa|eyeshield|prince\s*of\s*tennis|hajime\s*no\s*ippo|gameplay|playthrough|walkthrough|longplay|speedrun|no\s*commentary|let's\s*play|y2mate|2mate\.com|yt5s|savefrom|hello\s*neighbor|minecraft|roblox|fortnite|fnaf|five\s*nights\s*at\s*freddy|poppy\s*playtime|baldi|bendy\s*and\s*the\s*ink|cuphead|undertale|hollow\s*knight|subnautica|resident\s*evil|silent\s*hill|god\s*of\s*war|call\s*of\s*duty|grand\s*theft\s*auto|gta\s*(v|5|iv|sa|san\s*andreas)|super\s*mario|zelda|pokemon|sonic\s*the\s*hedgehog|act\s*[1-5]\s+v\s*\d|full\s*game\s+(act|chapter|ending|boss|mod)|nba\s*2k\d*|madden\s*\d*|ea\s*sports\s*fc|fifa\s*\d{2}\s*(career|gameplay|pack)|nhl\s*\d{2}\s*(gameplay|franchise)|mlb\s*the\s*show|wii\s*sports|tecmo|nes\s*game|snes\s*game|ps1|ps2|ps3|ps4|ps5|xbox\s*360|nintendo|emulator|trailer|teaser|commercial|tv\s*spot|podcast|reaction|unboxing|tier\s*list|movie\s*review|parody|spoof|sitcom|season\s*\d+\s*episode\s*\d+|halftime|half-time|half\s*time\s*show|apple\s*music|pepsi\s*super\s*bowl|kendrick\s*lamar|rihanna|beyonce|prince\s*-\s*super\s*bowl|shakira|jennifer\s*lopez|usher\s*super\s*bowl|national\s*anthem|opening\s*ceremony|concert|live\s*performance|press\s*conference)\b/i;

const DVR_PREROLL_HINT_REGEX =
  /\b(dvr|skip\s+ahead|recorded\s+(using|from|off)|wheel\s*of\s*fortune|jeopardy|pre-?roll|game\s+starts\s+at|tip-?off\s+at|puck\s+drop\s+at|first\s+pitch\s+at)\b/i;

const REAL_BROADCAST_MATCH_HINT_REGEX =
  /\b(vs\.?|v\.|at\s+[A-Z]|game\s*[1-7]|full\s*game|full\s*match|full\s*fight|full\s*race|world\s*series|nba\s*finals|stanley\s*cup|super\s*bowl|grey\s*cup|wimbledon|us\s*open|french\s*open|roland\s*garros|australian\s*open|davis\s*cup|playoffs?|championship|world\s*cup|champions\s*league|premier\s*league|fa\s*cup|grand\s*prix|indy\s*500|daytona\s*500|le\s*mans|all-star\s*game|no-hitter|opening\s*day|monday\s*night|hockey\s*night|bout|heavyweight|round\s*\d|broadcast|telecast|classic|replay|highlights|extended|condensed)\b/i;

function hashStringToPositiveInt(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0) || 1;
}

function stripHtmlTags(raw: string): string {
  return String(raw || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/[\x00-\x1F\x7F\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function sanitizeLuceneSearchQuery(raw: string): string {
  return String(raw || "")
    .replace(/["'<>\\()[\]{}:+*?~^!|&]/g, " ")
    .replace(/\b(AND|OR|NOT)\b/gi, " ")
    .replace(/[\x00-\x1F\x7F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

function isTrustedBroadcastEmbed(rawUrl: string): boolean {
  if (!isSafeHttpUrl(rawUrl)) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (host === "archive.org" || host.endsWith(".archive.org")) {
      return parsed.pathname.startsWith("/embed/");
    }
    if (
      host === "www.youtube-nocookie.com" ||
      host === "youtube-nocookie.com"
    ) {
      return parsed.pathname.startsWith("/embed/");
    }
    return false;
  } catch {
    return false;
  }
}

function parseRuntimeToMinutes(raw: unknown): { minutes: number; label?: string } {
  if (raw == null) return { minutes: 0 };
  const s = String(raw).trim();
  if (!s) return { minutes: 0 };

  // Format HH:MM:SS or MM:SS
  if (s.includes(":")) {
    const parts = s.split(":").map((p) => parseInt(p, 10));
    if (parts.every((n) => Number.isFinite(n))) {
      let totalSec = 0;
      if (parts.length === 3) totalSec = parts[0] * 3600 + parts[1] * 60 + parts[2];
      else if (parts.length === 2) totalSec = parts[0] * 60 + parts[1];
      const mins = Math.round(totalSec / 60);
      if (mins >= 60) {
        return { minutes: mins, label: `${Math.floor(mins / 60)}h ${mins % 60}m` };
      }
      if (mins > 0) return { minutes: mins, label: `${mins}m` };
    }
  }

  const num = parseFloat(s);
  if (Number.isFinite(num) && num > 0) {
    // Archive.org sometimes stores runtime in seconds (> 300) or minutes
    const mins = num > 420 ? Math.round(num / 60) : Math.round(num);
    if (mins >= 60) {
      return { minutes: mins, label: `${Math.floor(mins / 60)}h ${mins % 60}m` };
    }
    if (mins > 0) return { minutes: mins, label: `${mins}m` };
  }
  return { minutes: 0 };
}

function extractYouTubeVideoId(rawUrl: string): string | null {
  if (!rawUrl) return null;
  try {
    const u = new URL(rawUrl.trim());
    const host = u.hostname.toLowerCase();
    if (host.includes("youtu.be")) {
      const id = u.pathname.replace(/^\/+/, "").split("/")[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host.includes("youtube.com")) {
      const v = u.searchParams.get("v");
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = u.pathname.split("/").filter(Boolean);
      const embedIdx = parts.findIndex((p) => p === "embed" || p === "shorts" || p === "live");
      if (embedIdx >= 0 && parts[embedIdx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[embedIdx + 1])) {
        return parts[embedIdx + 1];
      }
    }
  } catch {
    // ignore
  }
  return null;
}

function inferLeagueLabelFromText(text: string, fallback: string): string {
  const t = text.toLowerCase();
  if (/\b(world\s*series|mlb|alcs|nlcs|blue\s*jays|yankees|dodgers|red\s*sox)\b/.test(t)) return "MLB";
  if (/\b(nba|raptors|lakers|bulls|celtics|warriors)\b/.test(t)) return "NBA";
  if (/\b(ncaa|march\s*madness|final\s*four)\b/.test(t)) return "NCAA";
  if (/\b(nhl|stanley\s*cup|maple\s*leafs|canadiens|oilers|hockey\s*night)\b/.test(t)) return "NHL";
  if (/\b(super\s*bowl|nfl|monday\s*night\s*football)\b/.test(t)) return "NFL";
  if (/\b(cfl|grey\s*cup)\b/.test(t)) return "CFL";
  if (/\b(wimbledon)\b/.test(t)) return "Wimbledon";
  if (/\b(us\s*open)\b/.test(t)) return "US Open";
  if (/\b(french\s*open|roland\s*garros)\b/.test(t)) return "French Open";
  if (/\b(australian\s*open)\b/.test(t)) return "Australian Open";
  if (/\b(atp|wta|davis\s*cup|tennis)\b/.test(t)) return "Tennis";
  if (/\b(ufc)\b/.test(t)) return "UFC";
  if (/\b(boxing|heavyweight|title\s*fight|bout)\b/.test(t)) return "Boxing";
  if (/\b(world\s*cup|fifa)\b/.test(t)) return "World Cup";
  if (/\b(champions\s*league|uefa)\b/.test(t)) return "Champions League";
  if (/\b(premier\s*league|fa\s*cup)\b/.test(t)) return "Premier League";
  if (/\b(formula\s*1|f1|grand\s*prix)\b/.test(t)) return "Formula 1";
  if (/\b(indy\s*500|indianapolis\s*500|indycar)\b/.test(t)) return "IndyCar";
  if (/\b(nascar|daytona\s*500)\b/.test(t)) return "NASCAR";
  return fallback;
}

function isGenuineAiredSportsBroadcast(params: {
  title: string;
  description: string;
  meta: SportsOnDemandGenreMeta;
  runtimeMinutes: number;
  hasCustomQuery: boolean;
}): boolean {
  const combined = `${params.title} ${params.description}`;

  // 1. Hard block anime, cartoons, scripted shows, video games, trailers & podcasts
  if (NON_REAL_SPORTS_BLOCK_REGEX.test(combined)) {
    return false;
  }

  // 2. Reject tiny promo/clip files when runtime metadata is available (< 3 mins)
  if (params.runtimeMinutes > 0 && params.runtimeMinutes < 3) {
    return false;
  }

  // 3. Must match real aired game/broadcast indicators (matchup, game #, finals, league, etc.)
  const hasBroadcastHint = REAL_BROADCAST_MATCH_HINT_REGEX.test(params.title) ||
    REAL_BROADCAST_MATCH_HINT_REGEX.test(combined);
  if (!hasBroadcastHint && !params.hasCustomQuery) {
    return false;
  }

  // 4. Must genuinely belong to the selected sport
  if (!params.hasCustomQuery && !params.meta.requiredSportRegex.test(combined)) {
    return false;
  }

  return true;
}

async function fetchArchiveFullGames(params: {
  meta: SportsOnDemandGenreMeta;
  customQuery?: string;
  sortBy: "popularity.desc" | "vote_average.desc" | "primary_release_date.desc" | "oldest";
  page: number;
  signal?: AbortSignal;
}): Promise<{ items: SportsOnDemandItem[]; totalPages: number }> {
  const cleanSearch = sanitizeLuceneSearchQuery(params.customQuery || "");

  const sportClause = cleanSearch
    ? `(title:(${cleanSearch}) OR subject:(${cleanSearch})) AND (title:(vs OR game OR match OR finals OR series OR bowl OR open OR fight OR race OR classic OR broadcast OR full) OR subject:(sports OR baseball OR basketball OR hockey OR football OR tennis OR boxing OR soccer OR racing))`
    : params.meta.archiveQuery;

  const fullQuery = `mediatype:movies AND ${sportClause} ${ARCHIVE_EXCLUDE_CLAUSE}`;

  const sortParam =
    params.sortBy === "primary_release_date.desc"
      ? "date desc"
      : params.sortBy === "oldest"
        ? "year asc"
        : "downloads desc";

  const rows = getHardwareLimits().effectiveMode === "low" ? 28 : 44;

  const queryArchive = async (qStr: string) => {
    const url = new URL("https://archive.org/advancedsearch.php");
    url.searchParams.set("q", qStr);
    url.searchParams.append("fl[]", "identifier");
    url.searchParams.append("fl[]", "title");
    url.searchParams.append("fl[]", "description");
    url.searchParams.append("fl[]", "year");
    url.searchParams.append("fl[]", "date");
    url.searchParams.append("fl[]", "downloads");
    url.searchParams.append("fl[]", "runtime");
    url.searchParams.append("fl[]", "subject");
    url.searchParams.append("sort[]", sortParam);
    url.searchParams.set("rows", String(rows));
    url.searchParams.set("page", String(Math.max(1, params.page)));
    url.searchParams.set("output", "json");
    // Simple CORS GET (no custom headers) so Firefox/Desktop/Android all succeed cleanly
    return fetchJsonWithTimeout<any>(url.toString(), 13000, undefined, params.signal);
  };

  let data = await queryArchive(fullQuery);
  if (!data?.response?.docs?.length && !params.signal?.aborted) {
    // Automatic lightweight fallback query without NOT clause if Solr returned empty
    data = await queryArchive(`mediatype:movies AND ${sportClause}`);
  }

  const docs: any[] = Array.isArray(data?.response?.docs) ? data.response.docs : [];
  const numFound = Number(data?.response?.numFound) || 0;
  const totalPages = Math.max(1, Math.min(25, Math.ceil(numFound / rows)));
  const items: SportsOnDemandItem[] = [];

  for (const doc of docs) {
    const identifier = String(doc?.identifier || "").trim();
    const rawTitle = Array.isArray(doc?.title) ? doc.title[0] : doc?.title;
    const title = stripHtmlTags(String(rawTitle || "")).slice(0, 120);
    if (!identifier || !title) continue;

    const rawDesc = Array.isArray(doc?.description)
      ? doc.description.join(" ")
      : String(doc?.description || "");
    const rawSubj = Array.isArray(doc?.subject)
      ? doc.subject.join(" ")
      : String(doc?.subject || "");
    const overview = stripHtmlTags(rawDesc).slice(0, 260);
    const rt = parseRuntimeToMinutes(doc?.runtime);

    if (
      !isGenuineAiredSportsBroadcast({
        title,
        description: `${overview} ${rawSubj}`,
        meta: params.meta,
        runtimeMinutes: rt.minutes,
        hasCustomQuery: Boolean(cleanSearch),
      })
    ) {
      continue;
    }

    const rawYear = String(doc?.year || "").trim();
    const rawDate = String(doc?.date || "").trim();
    const yearMatch =
      rawYear.match(/\b(19\d{2}|20\d{2})\b/) ||
      rawDate.match(/\b(19\d{2}|20\d{2})\b/) ||
      title.match(/\b(19\d{2}|20\d{2})\b/);
    const year = yearMatch ? yearMatch[1] : "";
    const releaseDate = rawDate ? rawDate.slice(0, 10) : year ? `${year}-01-01` : "";
    const downloads = Number(doc?.downloads) || 0;

    const detectedSports = inferSportsFromText(`${title} ${rawSubj}`);
    const resolvedSportId: LiveSportCategoryId =
      params.meta.liveSportId !== "all"
        ? params.meta.liveSportId
        : detectedSports[0] || "all";
    const resolvedGenre: SportsOnDemandGenreId =
      params.meta.id !== "all"
        ? params.meta.id
        : liveSportToOnDemandGenre(resolvedSportId);
    const leagueLabel = inferLeagueLabelFromText(
      `${title} ${rawSubj}`,
      params.meta.shortLabel
    );
    const isFullGame =
      rt.minutes >= 25 ||
      /\b(full\s*game|full\s*match|full\s*fight|full\s*race|game\s*[1-7]|super\s*bowl|world\s*series|stanley\s*cup|nba\s*finals|wimbledon|us\s*open|broadcast|telecast)\b/i.test(
        title
      );

    const thumbUrl = `https://archive.org/services/img/${encodeURIComponent(identifier)}`;
    const embedUrl = `https://archive.org/embed/${encodeURIComponent(identifier)}?autoplay=1`;
    const watchUrl = `https://archive.org/details/${encodeURIComponent(identifier)}`;
    if (!isTrustedBroadcastEmbed(embedUrl)) continue;

    const hasDvrPreRoll = DVR_PREROLL_HINT_REGEX.test(`${title} ${overview}`);
    const dvrPreRollHint = hasDvrPreRoll
      ? "Original TV DVR recording — scrub forward a minute or two if pre-game TV (like Jeopardy or local news) appears before tip-off."
      : undefined;

    items.push({
      id: hashStringToPositiveInt(`ia:${identifier}`),
      uid: `ia:${identifier}`,
      media_type: "movie",
      source: "archive_full_game",
      title,
      overview:
        overview ||
        `Archived ${leagueLabel} broadcast${year ? ` (${year})` : ""} — watch full game replay on RABBiT TV.`,
      poster_path: null,
      backdrop_path: null,
      posterUrl: thumbUrl,
      embedUrl,
      watchUrl,
      sportId: resolvedSportId,
      sportGenre: resolvedGenre,
      leagueLabel,
      runtime: rt.label || (isFullGame ? "Full Broadcast" : "Classic Replay"),
      downloads,
      isFullGame,
      dvrPreRollHint,
      vote_average: downloads > 5000 ? 9.2 : downloads > 1000 ? 8.6 : 8.1,
      release_date: releaseDate,
      year,
      popularity: downloads + (isFullGame ? 1500 : 0),
      genre_ids: [],
    });
  }

  return { items, totalPages };
}

async function fetchSportsDbPastLeagueReplays(params: {
  meta: SportsOnDemandGenreMeta;
  customQuery?: string;
  signal?: AbortSignal;
}): Promise<SportsOnDemandItem[]> {
  const leagues = params.meta.sportsDbLeagueIds;
  if (!leagues || leagues.length === 0) return [];

  const qLower = String(params.customQuery || "").trim().toLowerCase();

  const settled = await Promise.allSettled(
    leagues.map(async (lg) => {
      const url = `https://www.thesportsdb.com/api/v1/json/3/eventspastleague.php?id=${encodeURIComponent(
        lg.id
      )}`;
      const json = await fetchJsonWithTimeout<any>(
        url,
        7500,
        undefined,
        params.signal
      );
      return { lg, events: Array.isArray(json?.events) ? json.events : [] };
    })
  );

  const items: SportsOnDemandItem[] = [];
  const seenYt = new Set<string>();

  for (const res of settled) {
    if (res.status !== "fulfilled") continue;
    const { lg, events } = res.value;

    for (const ev of events) {
      if (!ev || typeof ev !== "object") continue;
      const rawVideo = String(ev.strVideo || "").trim();
      const ytId = extractYouTubeVideoId(rawVideo);
      if (!ytId || seenYt.has(ytId)) continue;
      seenYt.add(ytId);

      const title = String(ev.strEvent || `${ev.strAwayTeam || ""} vs ${ev.strHomeTeam || ""}`).trim();
      if (!title) continue;
      if (qLower && !`${title} ${lg.label} ${ev.dateEvent || ""}`.toLowerCase().includes(qLower)) {
        continue;
      }

      const dateStr = String(ev.dateEvent || "").trim();
      const year = dateStr.slice(0, 4);
      const hasScore =
        ev.intHomeScore !== null &&
        ev.intHomeScore !== undefined &&
        ev.intAwayScore !== null &&
        ev.intAwayScore !== undefined &&
        String(ev.intHomeScore).trim() !== "" &&
        String(ev.intAwayScore).trim() !== "";
      const scoreLabel = hasScore
        ? `${ev.strAwayTeam || "Away"} ${ev.intAwayScore} - ${ev.intHomeScore} ${ev.strHomeTeam || "Home"}`
        : undefined;

      const thumb =
        (typeof ev.strThumb === "string" && isSafeHttpUrl(ev.strThumb) ? ev.strThumb : null) ||
        `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;

      const detectedSports = inferSportsFromText(`${title} ${lg.label}`);
      const resolvedSportId: LiveSportCategoryId =
        params.meta.liveSportId !== "all"
          ? params.meta.liveSportId
          : detectedSports[0] || "all";

      items.push({
        id: hashStringToPositiveInt(`tsdb:${ev.idEvent || ytId}`),
        uid: `tsdb:${ev.idEvent || ytId}`,
        media_type: "movie",
        source: "league_replay",
        title,
        overview:
          stripHtmlTags(String(ev.strDescriptionEN || "")).slice(0, 220) ||
          `${lg.label} official aired game replay${dateStr ? ` (${dateStr})` : ""}${scoreLabel ? ` • Final: ${scoreLabel}` : ""}.`,
        poster_path: null,
        backdrop_path: null,
        posterUrl: thumb,
        embedUrl: `https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&rel=0`,
        watchUrl: `https://www.youtube.com/watch?v=${ytId}`,
        sportId: resolvedSportId,
        sportGenre: params.meta.id !== "all" ? params.meta.id : liveSportToOnDemandGenre(resolvedSportId),
        leagueLabel: lg.label,
        runtime: "Aired Replay",
        scoreLabel,
        isFullGame: false,
        vote_average: 8.5,
        release_date: dateStr,
        year,
        popularity: 5000 + (Date.parse(dateStr) ? Math.floor(Date.parse(dateStr) / 1e8) : 0),
        genre_ids: [],
      });
    }
  }

  return items;
}

export async function fetchSportsOnDemandCatalog(params: {
  sportGenre: SportsOnDemandGenreId;
  mediaFilter?: "all" | "movie" | "tv";
  sourceFilter?: SportsOnDemandSourceFilter;
  sortBy?: "popularity.desc" | "vote_average.desc" | "primary_release_date.desc" | "oldest";
  query?: string;
  page?: number;
  force?: boolean;
  signal?: AbortSignal;
}): Promise<{ items: SportsOnDemandItem[]; totalPages: number }> {
  const normalizedGenre: SportsOnDemandGenreId =
    params.sportGenre === "docs" ? "all" : params.sportGenre || "all";
  const sourceFilter: SportsOnDemandSourceFilter =
    params.sourceFilter ||
    (params.mediaFilter === "movie"
      ? "full_games"
      : params.mediaFilter === "tv"
        ? "recent_replays"
        : "all");
  const sortBy = params.sortBy || "popularity.desc";
  const page = Math.max(1, params.page || 1);
  const query = String(params.query || "").trim();

  const cacheKey = `${normalizedGenre}::${sourceFilter}::${sortBy}::${query.toLowerCase()}::${page}`;
  const cached = sodMemoryCache.get(cacheKey);
  if (
    !params.force &&
    cached &&
    Date.now() - cached.fetchedAt < SOD_CATALOG_CACHE_TTL_MS
  ) {
    return { items: cached.items, totalPages: cached.totalPages };
  }

  if (!params.force && sodInFlightRequests.has(cacheKey)) {
    return sodInFlightRequests.get(cacheKey)!;
  }

  const meta =
    SPORTS_ON_DEMAND_GENRES.find((g) => g.id === normalizedGenre) ||
    SPORTS_ON_DEMAND_GENRES[0];

  const runFetch = (async (): Promise<{
    items: SportsOnDemandItem[];
    totalPages: number;
  }> => {
    try {
      const [archiveRes, leagueReplays] = await Promise.all([
        sourceFilter === "recent_replays"
          ? Promise.resolve({ items: [] as SportsOnDemandItem[], totalPages: 1 })
          : fetchArchiveFullGames({
              meta,
              customQuery: query || undefined,
              sortBy,
              page,
              signal: params.signal,
            }),
        sourceFilter === "full_games" || page > 1
          ? Promise.resolve([] as SportsOnDemandItem[])
          : fetchSportsDbPastLeagueReplays({
              meta,
              customQuery: query || undefined,
              signal: params.signal,
            }),
      ]);

      const seen = new Set<string>();
      const combined: SportsOnDemandItem[] = [];

      const pushUnique = (item: SportsOnDemandItem) => {
        const key = `${item.uid}::${item.title.toLowerCase().slice(0, 40)}`;
        if (!seen.has(key)) {
          seen.add(key);
          combined.push(item);
        }
      };

      if (sortBy === "primary_release_date.desc") {
        for (const r of leagueReplays) pushUnique(r);
        for (const a of archiveRes.items) pushUnique(a);
        combined.sort((a, b) =>
          (b.release_date || b.year || "").localeCompare(a.release_date || a.year || "")
        );
      } else if (sortBy === "oldest") {
        for (const a of archiveRes.items) pushUnique(a);
        combined.sort((a, b) => (a.year || "9999").localeCompare(b.year || "9999"));
      } else {
        const fullFirst = [...archiveRes.items].sort((a, b) => {
          if (a.isFullGame !== b.isFullGame) return a.isFullGame ? -1 : 1;
          return (b.downloads || 0) - (a.downloads || 0);
        });
        for (const a of fullFirst) pushUnique(a);
        for (const r of leagueReplays) pushUnique(r);
      }

      const out = { items: combined, totalPages: archiveRes.totalPages };
      if (combined.length > 0) {
        setBoundedCache(
          sodMemoryCache,
          cacheKey,
          { fetchedAt: Date.now(), ...out },
          40
        );
      }
      return out;
    } finally {
      sodInFlightRequests.delete(cacheKey);
    }
  })();

  sodInFlightRequests.set(cacheKey, runFetch);
  return runFetch;
}

// ============================================================================
// PERSONALIZED SPORTS AFFINITY, CAROUSEL SLOTS & LIVE GAME ALERTS ENGINE
// ============================================================================

export const SPORTS_AFFINITY_UPDATED_EVENT = "rabtv_sports_affinity_updated";

const SPORTS_AFFINITY_STORAGE_KEY = "rabtv_sports_affinity_v1";
const SPORTS_ALERT_DISMISSED_KEY = "rabtv_sports_alert_dismissed_v1";

export interface SportAffinityEntry {
  score: number;
  watchCount: number;
  lastWatchedAt: number;
  recentTitles: string[];
}

export type SportsAffinityMap = Partial<Record<LiveSportCategoryId, SportAffinityEntry>>;

export interface WatchedSportRank {
  sport: LiveSportCategoryId;
  score: number;
  watchCount: number;
  lastWatchedAt: number;
  meta: LiveSportCategoryMeta;
  onDemandGenre: SportsOnDemandGenreId;
}

export interface PersonalizedSportAlert {
  match: LiveSportMatch;
  sport: LiveSportCategoryId;
  sportIcon: string;
  sportLabel: string;
  isLiveNow: boolean;
  timeLabel: string;
  headline: string;
  subtext: string;
}

export interface PersonalizedSportsCarouselBundle {
  watchedSports: WatchedSportRank[];
  liveMatches: Array<LiveSportMatch & { sportIcon: string; sportLabel: string }>;
  onDemandItems: Array<
    SportsOnDemandItem & {
      sportId: LiveSportCategoryId;
      sportIcon: string;
      sportLabel: string;
    }
  >;
}

const SPORT_KEYWORD_PATTERNS: Array<{ sport: LiveSportCategoryId; regex: RegExp }> = [
  {
    sport: "hockey",
    regex: /\b(hockey|nhl|stanley\s*cup|maple\s*leafs|canadiens|oilers|bruins|canucks|flames|jets|senators|blackhawks|penguins|rangers|red\s*wings|avalanche|lightning|panthers|golden\s*knights|kraken|ohl|ahl|whl|khl|canada\s*cup|summit\s*series)\b/i,
  },
  {
    sport: "basketball",
    regex: /\b(basketball|nba|wnba|ncaa\s*basketball|march\s*madness|lakers|celtics|raptors|warriors|bulls|knicks|bucks|nuggets|mavericks|heat|sixers|clippers|suns|hoops)\b/i,
  },
  {
    sport: "american-football",
    regex: /\b(nfl|super\s*bowl|redzone|cfl|grey\s*cup|quarterback|touchdown|gridiron|chiefs|bills|eagles|cowboys|49ers|packers|ravens|bengals|steelers|patriots|lions|dolphins|jets|giants|bears|broncos|raiders|seahawks|american\s*football)\b/i,
  },
  {
    sport: "football",
    regex: /\b(soccer|fifa|uefa|premier\s*league|champions\s*league|la\s*liga|bundesliga|serie\s*a|mls|world\s*cup|arsenal|chelsea|liverpool|manchester|real\s*madrid|barcelona|bayern|juventus|psg|futbol)\b/i,
  },
  {
    sport: "fight",
    regex: /\b(ufc|mma|boxing|heavyweight|fight\s*night|bellator|tyson|foreman|muhammad\s*ali|pacquiao|mayweather|mcgregor)\b/i,
  },
  {
    sport: "motor-sports",
    regex: /\b(formula\s*1|f1|nascar|motogp|indycar|indy\s*500|daytona\s*500|le\s*mans|rally|motorsport|grand\s*prix)\b/i,
  },
  {
    sport: "baseball",
    regex: /\b(mlb|baseball|world\s*series|blue\s*jays|yankees|dodgers|red\s*sox|cubs|astros|braves|phillies|alcs|nlcs)\b/i,
  },
  {
    sport: "rugby",
    regex: /\b(rugby|7afl|afl|nrl|all\s*blacks|six\s*nations)\b/i,
  },
  {
    sport: "tennis",
    regex: /\b(tennis|wimbledon|us\s*open|french\s*open|roland\s*garros|australian\s*open|atp|wta|davis\s*cup|federer|nadal|djokovic)\b/i,
  },
];

export function getLiveSportMeta(sport: LiveSportCategoryId): LiveSportCategoryMeta {
  return (
    LIVE_SPORT_CATEGORIES.find((c) => c.id === sport || c.apiSlug === sport) ||
    LIVE_SPORT_CATEGORIES[0]
  );
}

export function normalizeSportCategoryId(raw: string | undefined | null): LiveSportCategoryId {
  const s = String(raw || "").toLowerCase().trim();
  if (s === "basketball" || s === "nba") return "basketball";
  if (s === "hockey" || s === "nhl" || s === "ice-hockey") return "hockey";
  if (s === "american-football" || s === "nfl" || s === "cfb") return "american-football";
  if (s === "football" || s === "soccer") return "football";
  if (s === "fight" || s === "combat" || s === "mma" || s === "boxing" || s === "ufc") return "fight";
  if (s === "baseball" || s === "mlb") return "baseball";
  if (s === "motor-sports" || s === "motorsport" || s === "racing" || s === "f1") return "motor-sports";
  if (s === "rugby") return "rugby";
  if (s === "tennis") return "tennis";
  return "all";
}

export function liveSportToOnDemandGenre(sport: LiveSportCategoryId): SportsOnDemandGenreId {
  switch (sport) {
    case "basketball":
      return "basketball";
    case "hockey":
      return "hockey";
    case "american-football":
      return "football";
    case "football":
      return "soccer";
    case "fight":
      return "combat";
    case "motor-sports":
      return "racing";
    case "baseball":
      return "baseball";
    case "tennis":
      return "tennis";
    default:
      return "all";
  }
}

export function onDemandGenreToLiveSport(genre: SportsOnDemandGenreId): LiveSportCategoryId {
  switch (genre) {
    case "basketball":
      return "basketball";
    case "hockey":
      return "hockey";
    case "football":
      return "american-football";
    case "soccer":
      return "football";
    case "combat":
      return "fight";
    case "racing":
      return "motor-sports";
    case "baseball":
      return "baseball";
    case "tennis":
      return "tennis";
    default:
      return "all";
  }
}

export function inferSportsFromText(text: string): LiveSportCategoryId[] {
  const clean = String(text || "").trim();
  if (!clean) return [];
  const matches: LiveSportCategoryId[] = [];
  for (const rule of SPORT_KEYWORD_PATTERNS) {
    if (rule.regex.test(clean)) {
      matches.push(rule.sport);
    }
  }
  return matches;
}

function loadSportsAffinityMap(): SportsAffinityMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(SPORTS_AFFINITY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as SportsAffinityMap) : {};
  } catch {
    return {};
  }
}

export function recordSportWatch(
  sport: LiveSportCategoryId | string,
  weight = 2,
  title?: string
): void {
  if (typeof window === "undefined") return;
  const normalized = normalizeSportCategoryId(sport);
  if (normalized === "all") return;

  const map = loadSportsAffinityMap();
  const prev = map[normalized] || {
    score: 0,
    watchCount: 0,
    lastWatchedAt: 0,
    recentTitles: [],
  };

  const cleanTitle = String(title || "").trim().slice(0, 60);
  const nextTitles = cleanTitle
    ? [cleanTitle, ...prev.recentTitles.filter((t) => t !== cleanTitle)].slice(0, 8)
    : prev.recentTitles;

  map[normalized] = {
    score: Math.min(500, prev.score + Math.max(1, weight)),
    watchCount: prev.watchCount + 1,
    lastWatchedAt: Date.now(),
    recentTitles: nextTitles,
  };

  safeLocalSet(SPORTS_AFFINITY_STORAGE_KEY, map);
  window.dispatchEvent(new Event(SPORTS_AFFINITY_UPDATED_EVENT));
}

export function recordSportsFromTitle(title: string, weight = 1.5): LiveSportCategoryId[] {
  const detected = inferSportsFromText(title);
  for (const sp of detected) {
    recordSportWatch(sp, weight, title);
  }
  return detected;
}

export function getTopWatchedSports(maxCount = 4): WatchedSportRank[] {
  if (typeof window === "undefined") return [];

  const combined = new Map<
    LiveSportCategoryId,
    { score: number; watchCount: number; lastWatchedAt: number }
  >();

  const stored = loadSportsAffinityMap();
  const now = Date.now();
  for (const [k, entry] of Object.entries(stored)) {
    const sp = normalizeSportCategoryId(k);
    if (sp === "all" || !entry || entry.score <= 0) continue;
    const daysAgo = Math.max(0, (now - (entry.lastWatchedAt || 0)) / (24 * 60 * 60 * 1000));
    const recencyBoost = daysAgo < 3 ? 1.35 : daysAgo < 14 ? 1.1 : 1.0;
    combined.set(sp, {
      score: entry.score * recencyBoost,
      watchCount: entry.watchCount || 1,
      lastWatchedAt: entry.lastWatchedAt || 0,
    });
  }

  try {
    const history = getRawWatchHistory();
    for (const h of history.slice(0, 80)) {
      const label = `${h.title || ""} ${(h as any).genre || ""}`;
      const inferred = inferSportsFromText(label);
      if (inferred.length === 0) continue;
      const ts = Number((h as any).updatedAt || (h as any).watchedAt || (h as any).timestamp || 0);
      for (const sp of inferred) {
        const cur = combined.get(sp) || { score: 0, watchCount: 0, lastWatchedAt: 0 };
        cur.score += 1.5;
        cur.watchCount += 1;
        if (ts > cur.lastWatchedAt) cur.lastWatchedAt = ts;
        combined.set(sp, cur);
      }
    }
  } catch {
    // ignore history read failure
  }

  return Array.from(combined.entries())
    .filter(([, v]) => v.score > 0)
    .sort((a, b) => {
      if (Math.abs(b[1].score - a[1].score) > 0.1) return b[1].score - a[1].score;
      return b[1].lastWatchedAt - a[1].lastWatchedAt;
    })
    .slice(0, Math.max(1, maxCount))
    .map(([sport, stats]) => ({
      sport,
      score: Math.round(stats.score * 10) / 10,
      watchCount: stats.watchCount,
      lastWatchedAt: stats.lastWatchedAt,
      meta: getLiveSportMeta(sport),
      onDemandGenre: liveSportToOnDemandGenre(sport),
    }));
}

function allocateSlotsAcrossSports(
  ranks: WatchedSportRank[],
  totalSlots: number
): Array<{ rank: WatchedSportRank; slots: number }> {
  if (ranks.length === 0 || totalSlots <= 0) return [];
  const active = ranks.slice(0, Math.min(ranks.length, totalSlots));
  const totalScore = active.reduce((sum, r) => sum + Math.max(1, r.score), 0);

  const allocation = active.map((rank) => ({ rank, slots: 1 }));
  let remaining = totalSlots - allocation.length;

  while (remaining > 0) {
    let bestIdx = 0;
    let bestDeficit = -Infinity;
    for (let i = 0; i < allocation.length; i++) {
      const target = (Math.max(1, allocation[i].rank.score) / totalScore) * totalSlots;
      const deficit = target - allocation[i].slots;
      if (deficit > bestDeficit) {
        bestDeficit = deficit;
        bestIdx = i;
      }
    }
    allocation[bestIdx].slots += 1;
    remaining -= 1;
  }

  return allocation;
}

export async function fetchPersonalizedSportsCarouselSlots(options?: {
  maxLiveSlots?: number;
  maxOnDemandSlots?: number;
  includeDefaultIfEmpty?: boolean;
  signal?: AbortSignal;
}): Promise<PersonalizedSportsCarouselBundle> {
  const watchedSports = getTopWatchedSports(4);
  const maxLiveSlots = options?.maxLiveSlots ?? 3;
  const maxOnDemandSlots = options?.maxOnDemandSlots ?? 4;

  // On Home tab: stay strictly empty for non-sports viewers.
  // On Sports On Demand tab (`includeDefaultIfEmpty: true`): ALWAYS populate featured
  // live games + classic aired games even on a brand-new browser session!
  if (watchedSports.length === 0) {
    if (!options?.includeDefaultIfEmpty) {
      return { watchedSports: [], liveMatches: [], onDemandItems: [] };
    }
    const [liveList, odCat] = await Promise.all([
      fetchLiveSportsMatches("all", { signal: options?.signal }).catch(() => []),
      fetchSportsOnDemandCatalog({
        sportGenre: "all",
        sourceFilter: "all",
        sortBy: "popularity.desc",
        page: 1,
        signal: options?.signal,
      }).catch(() => ({ items: [] as SportsOnDemandItem[], totalPages: 1 })),
    ]);

    const liveMatches = liveList.slice(0, maxLiveSlots).map((m) => {
      const meta = getLiveSportMeta(normalizeSportCategoryId(m.category));
      return {
        ...m,
        sportIcon: meta.icon,
        sportLabel: meta.shortLabel,
      };
    });

    const onDemandItems = odCat.items.slice(0, maxOnDemandSlots).map((item) => {
      const sp = item.sportId && item.sportId !== "all" ? item.sportId : "all";
      const meta = getLiveSportMeta(sp);
      return {
        ...item,
        sportId: sp,
        sportIcon: meta.icon,
        sportLabel: item.leagueLabel || meta.shortLabel,
      };
    });

    return { watchedSports: [], liveMatches, onDemandItems };
  }

  const liveAlloc = allocateSlotsAcrossSports(watchedSports, maxLiveSlots);
  const odAlloc = allocateSlotsAcrossSports(watchedSports, maxOnDemandSlots);

  const [liveResults, odResults] = await Promise.all([
    Promise.allSettled(
      liveAlloc.map(async ({ rank, slots }) => {
        const matches = await fetchLiveSportsMatches(rank.sport, {
          signal: options?.signal,
        });
        return {
          rank,
          picks: matches.slice(0, slots).map((m) => ({
            ...m,
            sportIcon: rank.meta.icon,
            sportLabel: rank.meta.shortLabel,
          })),
        };
      })
    ),
    Promise.allSettled(
      odAlloc.map(async ({ rank, slots }) => {
        const cat = await fetchSportsOnDemandCatalog({
          sportGenre: rank.onDemandGenre,
          sourceFilter: "all",
          sortBy: "popularity.desc",
          page: 1,
          signal: options?.signal,
        });
        return {
          rank,
          picks: cat.items.slice(0, slots).map((item) => ({
            ...item,
            sportId: rank.sport,
            sportIcon: rank.meta.icon,
            sportLabel: rank.meta.shortLabel,
          })),
        };
      })
    ),
  ]);

  const liveMatches: PersonalizedSportsCarouselBundle["liveMatches"] = [];
  const seenMatchIds = new Set<string>();
  for (const r of liveResults) {
    if (r.status !== "fulfilled") continue;
    for (const m of r.value.picks) {
      if (!seenMatchIds.has(m.id)) {
        seenMatchIds.add(m.id);
        liveMatches.push(m);
      }
    }
  }
  liveMatches.sort((a, b) => {
    if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
    if (a.popular !== b.popular) return a.popular ? -1 : 1;
    return (a.dateMs || 0) - (b.dateMs || 0);
  });

  const onDemandItems: PersonalizedSportsCarouselBundle["onDemandItems"] = [];
  const seenOdKeys = new Set<string>();
  for (const r of odResults) {
    if (r.status !== "fulfilled") continue;
    for (const it of r.value.picks) {
      const k = it.uid || `${it.media_type}:${it.id}`;
      if (!seenOdKeys.has(k)) {
        seenOdKeys.add(k);
        onDemandItems.push(it);
      }
    }
  }

  return {
    watchedSports,
    liveMatches: liveMatches.slice(0, maxLiveSlots),
    onDemandItems: onDemandItems.slice(0, maxOnDemandSlots),
  };
}

function getDismissedAlertsMap(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(SPORTS_ALERT_DISMISSED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function dismissSportAlert(matchId: string): void {
  if (typeof window === "undefined" || !matchId) return;
  const todayKey = new Date().toISOString().slice(0, 10);
  const map = getDismissedAlertsMap();
  const pruned: Record<string, string> = {};
  for (const [k, v] of Object.entries(map)) {
    if (v === todayKey) pruned[k] = v;
  }
  pruned[matchId] = todayKey;
  safeLocalSet(SPORTS_ALERT_DISMISSED_KEY, pruned);
}

export function isSportAlertDismissed(matchId: string): boolean {
  const todayKey = new Date().toISOString().slice(0, 10);
  return getDismissedAlertsMap()[matchId] === todayKey;
}

export async function fetchPersonalizedSportAlerts(options?: {
  maxAlerts?: number;
  signal?: AbortSignal;
}): Promise<PersonalizedSportAlert[]> {
  const watchedSports = getTopWatchedSports(3);
  if (watchedSports.length === 0) return [];

  const clockFmt = getClockFormat();
  const nowMs = Date.now();
  const upcomingHorizonMs = 14 * 60 * 60 * 1000;

  const settled = await Promise.allSettled(
    watchedSports.map(async (rank) => {
      const list = await fetchLiveSportsMatches(rank.sport, {
        signal: options?.signal,
      });
      return { rank, list };
    })
  );

  const alerts: PersonalizedSportAlert[] = [];
  const seen = new Set<string>();

  for (const res of settled) {
    if (res.status !== "fulfilled") continue;
    const { rank, list } = res.value;

    for (const m of list) {
      if (seen.has(m.id) || isSportAlertDismissed(m.id)) continue;
      const isUpcomingSoon =
        !m.isLive &&
        m.dateMs > nowMs &&
        m.dateMs - nowMs <= upcomingHorizonMs;

      if (!m.isLive && !isUpcomingSoon) continue;
      seen.add(m.id);

      const formattedTime = m.dateMs ? formatAppTime(m.dateMs, clockFmt) : "Tonight";
      const diffMin = m.dateMs ? Math.round((m.dateMs - nowMs) / 60000) : 0;
      const timeLabel = m.isLive
        ? "LIVE NOW"
        : diffMin > 0 && diffMin <= 60
          ? `STARTS IN ${diffMin}M (${formattedTime})`
          : `TODAY AT ${formattedTime}`;

      const headline = m.isLive
        ? `${rank.meta.icon} ${m.title} is LIVE right now!`
        : `${rank.meta.icon} ${m.title} — Streaming ${diffMin <= 60 ? `in ${diffMin}m` : `at ${formattedTime}`}`;

      const subtext = m.isLive
        ? `${rank.meta.shortLabel} stream is live with ${m.sources.length} source hub${m.sources.length === 1 ? "" : "s"}. Tap now to watch!`
        : `${m.popular ? "Big trending " : ""}${rank.meta.shortLabel} matchup on RABBiT TV at ${formattedTime}. Tap to preview streams.`;

      alerts.push({
        match: m,
        sport: rank.sport,
        sportIcon: rank.meta.icon,
        sportLabel: rank.meta.shortLabel,
        isLiveNow: m.isLive,
        timeLabel,
        headline,
        subtext,
      });
    }
  }

  alerts.sort((a, b) => {
    if (a.isLiveNow !== b.isLiveNow) return a.isLiveNow ? -1 : 1;
    if (a.match.popular !== b.match.popular) return a.match.popular ? -1 : 1;
    return (a.match.dateMs || 0) - (b.match.dateMs || 0);
  });

  return alerts.slice(0, options?.maxAlerts ?? 5);
}