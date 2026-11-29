// src/lib/sports-hub.ts
/**
 * ============================================================================
 * RABBiT TV LIVE SPORTS & SPORTS ON DEMAND ENGINE (sports-hub.ts)
 * ============================================================================
 * 100% Client-Side, Zero Paid Servers:
 *  - Live Games & Multi-Mirror Embeds via Streamed API (streamed.pk -> streamed.su failover)
 *    with concurrent multi-source fan-out (resolves 5 to 30+ mirrors per game)
 *  - Free Public 24/7 Sports M3U8 Channels via iptv-org public sports playlist
 *  - Sports On Demand Catalog via TMDB dynamic keyword resolution + discover
 *    (Football, Hockey, Basketball, Boxing & MMA, Racing, Soccer, Baseball, Sports Docs)
 *  - Respects Kids Safe Mode, User Age, Low-RAM 1-2GB stick limits & Data Saver
 */

import {
  getHardwareLimits,
  getKidsModeLocked,
  getSavedUserAge,
  getDataSaverMode,
  getClockFormat,
  formatAppTime,
  purgeOldTmdbCaches,
} from "@/lib/settings";
import { getRawWatchHistory } from "@/lib/watch-history";

// ----------------------------------------------------------------------------
// TYPES: LIVE SPORTS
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

export interface LiveSportCategoryMeta {
  id: LiveSportCategoryId;
  label: string;
  shortLabel: string;
  icon: string;
  apiSlug: string;
}

export const LIVE_SPORT_CATEGORIES: LiveSportCategoryMeta[] = [
  { id: "all", label: "All Live Sports", shortLabel: "All Live", icon: "🏆", apiSlug: "all-today" },
  { id: "basketball", label: "Basketball (NBA / NCAA)", shortLabel: "Basketball", icon: "🏀", apiSlug: "basketball" },
  { id: "hockey", label: "Hockey (NHL / Pro)", shortLabel: "Hockey", icon: "🏒", apiSlug: "hockey" },
  { id: "american-football", label: "Football (NFL / CFB)", shortLabel: "Football", icon: "🏈", apiSlug: "american-football" },
  { id: "football", label: "Soccer / World Football", shortLabel: "Soccer", icon: "⚽", apiSlug: "football" },
  { id: "fight", label: "Fight (UFC / Boxing)", shortLabel: "UFC / Fight", icon: "🥊", apiSlug: "fight" },
  { id: "baseball", label: "Baseball (MLB)", shortLabel: "Baseball", icon: "⚾", apiSlug: "baseball" },
  { id: "motor-sports", label: "Motorsport / F1 / NASCAR", shortLabel: "Racing", icon: "🏎️", apiSlug: "motor-sports" },
  { id: "rugby", label: "Rugby", shortLabel: "Rugby", icon: "🏉", apiSlug: "rugby" },
  { id: "tennis", label: "Tennis", shortLabel: "Tennis", icon: "🎾", apiSlug: "tennis" },
];

export interface RawMatchSourceRef {
  source: string;
  id: string;
}

export interface LiveSportTeam {
  name: string;
  badgeUrl?: string;
}

export interface LiveSportMatch {
  id: string;
  title: string;
  category: string;
  dateMs: number;
  isLive: boolean;
  popular: boolean;
  posterUrl?: string;
  homeTeam?: LiveSportTeam;
  awayTeam?: LiveSportTeam;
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
}

// ----------------------------------------------------------------------------
// TYPES: SPORTS ON DEMAND (TMDB)
// ----------------------------------------------------------------------------

export type SportsOnDemandGenreId =
  | "all"
  | "football"
  | "hockey"
  | "basketball"
  | "combat"
  | "racing"
  | "soccer"
  | "baseball"
  | "docs";

export interface SportsOnDemandGenreMeta {
  id: SportsOnDemandGenreId;
  label: string;
  shortLabel: string;
  icon: string;
  description: string;
  keywordQueries: string[];
  fallbackSearchTerms: string[];
  requireDocGenre?: boolean;
}

export const SPORTS_ON_DEMAND_GENRES: SportsOnDemandGenreMeta[] = [
  {
    id: "all",
    label: "All Sports",
    shortLabel: "All Sports",
    icon: "🏆",
    description: "Top movies, series, rivalries & documentaries across every sport",
    keywordQueries: ["sports", "athlete", "championship", "coach"],
    fallbackSearchTerms: ["sports", "championship"],
  },
  {
    id: "football",
    label: "Football",
    shortLabel: "Football",
    icon: "🏈",
    description: "NFL classics, gridiron dramas, quarterbacks & football documentaries",
    keywordQueries: ["american football", "nfl", "super bowl", "football player"],
    fallbackSearchTerms: ["american football", "nfl", "quarterback"],
  },
  {
    id: "hockey",
    label: "Hockey",
    shortLabel: "Hockey",
    icon: "🏒",
    description: "NHL legends, ice hockey classics, Miracle moments & rink stories",
    keywordQueries: ["ice hockey", "hockey", "nhl", "hockey player"],
    fallbackSearchTerms: ["ice hockey", "hockey", "nhl"],
  },
  {
    id: "basketball",
    label: "Basketball",
    shortLabel: "Basketball",
    icon: "🏀",
    description: "NBA dynasties, streetball, college hoops & basketball biopics",
    keywordQueries: ["basketball", "nba", "basketball player", "basketball coach"],
    fallbackSearchTerms: ["basketball", "nba"],
  },
  {
    id: "combat",
    label: "Boxing & MMA",
    shortLabel: "Boxing & MMA",
    icon: "🥊",
    description: "Heavyweight bouts, UFC fighters, martial arts & ring legends",
    keywordQueries: ["boxing", "mixed martial arts", "ufc", "boxer"],
    fallbackSearchTerms: ["boxing", "mma", "ufc"],
  },
  {
    id: "racing",
    label: "Motorsport",
    shortLabel: "Motorsport",
    icon: "🏎️",
    description: "Formula 1, NASCAR, rally racing, Le Mans & speed documentaries",
    keywordQueries: ["auto racing", "formula one", "nascar", "car race"],
    fallbackSearchTerms: ["formula 1", "racing", "nascar"],
  },
  {
    id: "soccer",
    label: "Soccer",
    shortLabel: "Soccer",
    icon: "⚽",
    description: "World Cup stories, Premier League docs & world football classics",
    keywordQueries: ["soccer", "world cup", "football club", "soccer player"],
    fallbackSearchTerms: ["soccer", "world cup"],
  },
  {
    id: "baseball",
    label: "Baseball",
    shortLabel: "Baseball",
    icon: "⚾",
    description: "MLB greats, World Series sagas, ballparks & diamond classics",
    keywordQueries: ["baseball", "major league baseball", "baseball player"],
    fallbackSearchTerms: ["baseball", "world series"],
  },
  {
    id: "docs",
    label: "Sports Docs",
    shortLabel: "Sports Docs",
    icon: "🎬",
    description: "True sports stories, behind-the-scenes series & 30-for-30 style films",
    keywordQueries: ["sports", "athlete", "olympics", "championship"],
    fallbackSearchTerms: ["sports documentary", "olympics"],
    requireDocGenre: true,
  },
];

export interface SportsOnDemandItem {
  id: number;
  media_type: "movie" | "tv";
  title: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  posterUrl: string | null;
  vote_average: number;
  release_date: string;
  year: string;
  popularity: number;
  genre_ids: number[];
}

// ----------------------------------------------------------------------------
// CONFIG, MIRRORS & CACHING
// ----------------------------------------------------------------------------

const STREAMED_API_BASES = [
  "https://streamed.pk",
  "https://streamed.su",
];

const PUBLIC_SPORTS_M3U_URL =
  "https://iptv-org.github.io/iptv/categories/sports.m3u";

const MATCHES_CACHE_TTL_MS = 90 * 1000; // 90s live freshness
const STREAMS_CACHE_TTL_MS = 60 * 1000; // 60s per-match stream freshness
const PUBLIC_M3U_CACHE_KEY = "rabtv_cache_public_sports_m3u_v1";
const PUBLIC_M3U_TTL_MS = 2 * 60 * 60 * 1000; // 2h
const TMDB_KW_CACHE_KEY = "rabtv_cache_sports_tmdb_kw_v1";
const TMDB_KW_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const SOD_CATALOG_CACHE_TTL_MS = 10 * 60 * 1000; // 10m in-memory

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
const streamsMemoryCache = new Map<
  string,
  { fetchedAt: number; streams: ResolvedSportStream[] }
>();
const sodMemoryCache = new Map<
  string,
  { fetchedAt: number; items: SportsOnDemandItem[]; totalPages: number }
>();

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
    if (!host || host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0") {
      return false;
    }
    if (BLOCKED_HOSTS.some((bad) => host.includes(bad))) return false;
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

async function fetchStreamedEndpoint<T>(
  path: string,
  timeoutMs = 7000,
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

function normalizeLiveMatch(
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

  // Consider live if explicitly from /live OR started within the last 3.75 hours and <= 10 min from kickoff
  const isLive =
    forcedLive ||
    (dateMs > 0 && dateMs <= nowMs + 10 * 60 * 1000 && nowMs - dateMs <= 3.75 * 60 * 60 * 1000);

  const sources: RawMatchSourceRef[] = Array.isArray(raw.sources)
    ? raw.sources
        .filter((s: any) => s && typeof s.source === "string" && typeof s.id === "string")
        .map((s: any) => ({
          source: String(s.source).trim(),
          id: String(s.id).trim(),
        }))
        .filter((s: RawMatchSourceRef) => s.source.length > 0 && s.id.length > 0)
    : [];

  if (sources.length === 0) return null;

  const homeRaw = raw.teams?.home;
  const awayRaw = raw.teams?.away;

  return {
    id,
    title,
    category: String(raw.category || "sports").toLowerCase().trim(),
    dateMs,
    isLive,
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

/**
 * Fetches live & today's scheduled sports matches for a given category.
 * Merges `/api/matches/live` with the category feed so live games are
 * always pinned to the very top with accurate LIVE badges.
 */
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

  const primaryPath = options?.liveOnly
    ? category === "all"
      ? "/api/matches/live"
      : `/api/matches/${encodeURIComponent(meta.apiSlug)}`
    : category === "all"
      ? "/api/matches/all-today"
      : `/api/matches/${encodeURIComponent(meta.apiSlug)}`;

  const [primaryRes, liveRes] = await Promise.all([
    fetchStreamedEndpoint<any[]>(primaryPath, 7500, options?.signal),
    fetchStreamedEndpoint<any[]>("/api/matches/live", 6500, options?.signal),
  ]);

  const nowMs = Date.now();
  const liveIds = new Set<string>();
  const mergedMap = new Map<string, LiveSportMatch>();

  if (Array.isArray(liveRes.data)) {
    for (const raw of liveRes.data) {
      const m = normalizeLiveMatch(raw, liveRes.base, nowMs, true);
      if (!m) continue;
      liveIds.add(m.id);
      if (category === "all" || m.category === meta.apiSlug) {
        mergedMap.set(m.id, m);
      }
    }
  }

  if (Array.isArray(primaryRes.data)) {
    for (const raw of primaryRes.data) {
      const forcedLive = liveIds.has(String(raw?.id || ""));
      const m = normalizeLiveMatch(raw, primaryRes.base, nowMs, forcedLive);
      if (!m) continue;
      if (options?.liveOnly && !m.isLive) continue;
      const existing = mergedMap.get(m.id);
      if (existing) {
        // Merge any extra sources from both endpoints
        const seenSrc = new Set(existing.sources.map((s) => `${s.source}:${s.id}`));
        for (const s of m.sources) {
          const key = `${s.source}:${s.id}`;
          if (!seenSrc.has(key)) {
            seenSrc.add(key);
            existing.sources.push(s);
          }
        }
      } else {
        mergedMap.set(m.id, m);
      }
    }
  }

  const maxItems = getHardwareLimits().effectiveMode === "low" ? 60 : 140;
  const list = Array.from(mergedMap.values())
    .sort((a, b) => {
      if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
      if (a.popular !== b.popular) return a.popular ? -1 : 1;
      if (b.sources.length !== a.sources.length) {
        return b.sources.length - a.sources.length;
      }
      return (a.dateMs || 0) - (b.dateMs || 0);
    })
    .slice(0, maxItems);

  matchesMemoryCache.set(cacheKey, { fetchedAt: Date.now(), matches: list });
  return list;
}

/**
 * Resolves ALL available mirror servers (5 to 30+ sources) for a live match
 * concurrently, deduplicates embed URLs, and ranks HD + English streams first.
 */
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
  const results = await Promise.allSettled(
    sourcesToQuery.map((ref) =>
      fetchStreamedEndpoint<any[]>(
        `/api/stream/${encodeURIComponent(ref.source)}/${encodeURIComponent(ref.id)}`,
        6500,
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

  // Sort: English + HD first, then HD, then streamNo
  resolved.sort((a, b) => {
    const aEn = a.language.toLowerCase().includes("eng") ? 1 : 0;
    const bEn = b.language.toLowerCase().includes("eng") ? 1 : 0;
    if (aEn !== bEn) return bEn - aEn;
    if (a.hd !== b.hd) return a.hd ? -1 : 1;
    return a.streamNo - b.streamNo;
  });

  const capped = resolved.slice(0, 35);
  streamsMemoryCache.set(match.id, { fetchedAt: Date.now(), streams: capped });
  return capped;
}

// ----------------------------------------------------------------------------
// FREE 24/7 PUBLIC SPORTS M3U8 CHANNELS (iptv-org)
// ----------------------------------------------------------------------------

function classifyM3uSportTag(name: string): LiveSportCategoryId {
  const n = name.toLowerCase();
  if (/(nba|basketball|hoops|ncaa)/.test(n)) return "basketball";
  if (/(nhl|hockey|ice|khl|ohl)/.test(n)) return "hockey";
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
// SPORTS ON DEMAND (TMDB DYNAMIC KEYWORD DISCOVERY)
// ----------------------------------------------------------------------------

function getTmdbAuth(): { apiKey: string; readToken: string } {
  const env = (import.meta as any).env || {};
  return {
    apiKey: String(env.VITE_TMDB_API_KEY || "").trim(),
    readToken: String(env.VITE_TMDB_READ_TOKEN || env.TMDB_ACCESS_TOKEN || "").trim(),
  };
}

async function fetchTmdbJson<T>(
  endpointPath: string,
  params: Record<string, string | number | boolean> = {},
  signal?: AbortSignal
): Promise<T | null> {
  const { apiKey, readToken } = getTmdbAuth();
  if (!apiKey && !readToken) return null;

  const url = new URL(`https://api.themoviedb.org/3${endpointPath}`);
  if (apiKey) url.searchParams.set("api_key", apiKey);
  url.searchParams.set("language", "en-US");
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") {
      url.searchParams.set(k, String(v));
    }
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  if (readToken) {
    headers.Authorization = `Bearer ${readToken}`;
  }

  return fetchJsonWithTimeout<T>(url.toString(), 7500, headers, signal);
}

function loadKeywordCache(): Record<string, { id: number; ts: number }> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(TMDB_KW_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function resolveTmdbKeywordIds(
  queries: string[],
  signal?: AbortSignal
): Promise<number[]> {
  const cache = loadKeywordCache();
  const now = Date.now();
  const ids: number[] = [];
  let dirty = false;

  const missing: string[] = [];
  for (const q of queries) {
    const key = q.toLowerCase().trim();
    const hit = cache[key];
    if (hit && now - hit.ts < TMDB_KW_TTL_MS && hit.id > 0) {
      ids.push(hit.id);
    } else {
      missing.push(key);
    }
  }

  if (missing.length > 0) {
    const responses = await Promise.allSettled(
      missing.map((q) =>
        fetchTmdbJson<{ results?: { id: number; name: string }[] }>(
          "/search/keyword",
          { query: q, page: 1 },
          signal
        )
      )
    );
    for (let i = 0; i < responses.length; i++) {
      const r = responses[i];
      const q = missing[i];
      if (r.status !== "fulfilled" || !Array.isArray(r.value?.results)) continue;
      const exact =
        r.value.results.find((item) => item.name.toLowerCase() === q) ||
        r.value.results[0];
      if (exact && exact.id > 0) {
        ids.push(exact.id);
        cache[q] = { id: exact.id, ts: now };
        dirty = true;
      }
    }
    if (dirty) safeLocalSet(TMDB_KW_CACHE_KEY, cache);
  }

  return Array.from(new Set(ids));
}

function normalizeTmdbSportsItem(
  raw: any,
  mediaType: "movie" | "tv",
  posterSize: string
): SportsOnDemandItem | null {
  if (!raw || typeof raw !== "object" || !raw.id) return null;
  if (raw.adult === true) return null;
  const title = String(raw.title || raw.name || "").trim();
  if (!title) return null;
  const posterPath =
    typeof raw.poster_path === "string" && raw.poster_path
      ? raw.poster_path
      : null;
  const releaseDate = String(raw.release_date || raw.first_air_date || "");

  return {
    id: Number(raw.id),
    media_type: mediaType,
    title,
    overview: String(raw.overview || "").trim(),
    poster_path: posterPath,
    backdrop_path:
      typeof raw.backdrop_path === "string" ? raw.backdrop_path : null,
    posterUrl: posterPath
      ? `https://image.tmdb.org/t/p/${posterSize}${posterPath}`
      : null,
    vote_average: Number(raw.vote_average) || 0,
    release_date: releaseDate,
    year: releaseDate ? releaseDate.slice(0, 4) : "",
    popularity: Number(raw.popularity) || 0,
    genre_ids: Array.isArray(raw.genre_ids) ? raw.genre_ids : [],
  };
}

export async function fetchSportsOnDemandCatalog(params: {
  sportGenre: SportsOnDemandGenreId;
  mediaFilter?: "all" | "movie" | "tv";
  sortBy?: "popularity.desc" | "vote_average.desc" | "primary_release_date.desc";
  page?: number;
  force?: boolean;
  signal?: AbortSignal;
}): Promise<{ items: SportsOnDemandItem[]; totalPages: number }> {
  const mediaFilter = params.mediaFilter || "all";
  const sortBy = params.sortBy || "popularity.desc";
  const page = Math.max(1, params.page || 1);
  const kidsSafe = getKidsModeLocked() || getSavedUserAge() < 13;
  const posterSize =
    getDataSaverMode() || getHardwareLimits().effectiveMode === "low"
      ? "w342"
      : "w500";

  const cacheKey = `${params.sportGenre}::${mediaFilter}::${sortBy}::${page}::${kidsSafe ? "kids" : "std"}`;
  const cached = sodMemoryCache.get(cacheKey);
  if (
    !params.force &&
    cached &&
    Date.now() - cached.fetchedAt < SOD_CATALOG_CACHE_TTL_MS
  ) {
    return { items: cached.items, totalPages: cached.totalPages };
  }

  const meta =
    SPORTS_ON_DEMAND_GENRES.find((g) => g.id === params.sportGenre) ||
    SPORTS_ON_DEMAND_GENRES[0];

  const kwIds = await resolveTmdbKeywordIds(meta.keywordQueries, params.signal);
  const kwParam = kwIds.join("|"); // OR across related keywords for rich catalog depth

  const commonParams: Record<string, string | number | boolean> = {
    include_adult: false,
    page,
    sort_by: sortBy,
  };
  if (kwParam) commonParams.with_keywords = kwParam;
  if (meta.requireDocGenre) commonParams.with_genres = "99";
  if (sortBy === "vote_average.desc") commonParams["vote_count.gte"] = 40;
  if (kidsSafe) {
    commonParams.certification_country = "US";
    commonParams["certification.lte"] = "PG";
  }

  const tasks: Promise<{ type: "movie" | "tv"; data: any }>[] = [];

  if (mediaFilter === "all" || mediaFilter === "movie") {
    tasks.push(
      fetchTmdbJson<any>("/discover/movie", commonParams, params.signal).then(
        (data) => ({ type: "movie" as const, data })
      )
    );
  }
  if (mediaFilter === "all" || mediaFilter === "tv") {
    const tvParams = { ...commonParams };
    if (sortBy === "primary_release_date.desc") {
      tvParams.sort_by = "first_air_date.desc";
    }
    delete tvParams.certification_country;
    delete tvParams["certification.lte"];
    tasks.push(
      fetchTmdbJson<any>("/discover/tv", tvParams, params.signal).then(
        (data) => ({ type: "tv" as const, data })
      )
    );
  }

  const responses = await Promise.all(tasks);
  const seen = new Set<string>();
  const collected: SportsOnDemandItem[] = [];
  let maxPages = 1;

  for (const res of responses) {
    if (!res.data || !Array.isArray(res.data.results)) continue;
    maxPages = Math.max(maxPages, Math.min(20, Number(res.data.total_pages) || 1));
    for (const raw of res.data.results) {
      const item = normalizeTmdbSportsItem(raw, res.type, posterSize);
      if (!item || !item.poster_path) continue;
      const key = `${item.media_type}:${item.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        collected.push(item);
      }
    }
  }

  // Fallback search if TMDB keyword discovery returned too few items
  if (collected.length < 6 && meta.fallbackSearchTerms.length > 0) {
    const term = meta.fallbackSearchTerms[0];
    const fbMovie =
      mediaFilter !== "tv"
        ? await fetchTmdbJson<any>(
            "/search/movie",
            { query: term, page, include_adult: false },
            params.signal
          )
        : null;
    const fbTv =
      mediaFilter !== "movie"
        ? await fetchTmdbJson<any>(
            "/search/tv",
            { query: term, page, include_adult: false },
            params.signal
          )
        : null;

    for (const [type, data] of [
      ["movie", fbMovie],
      ["tv", fbTv],
    ] as const) {
      if (!data || !Array.isArray(data.results)) continue;
      for (const raw of data.results) {
        const item = normalizeTmdbSportsItem(raw, type, posterSize);
        if (!item || !item.poster_path) continue;
        const key = `${item.media_type}:${item.id}`;
        if (!seen.has(key)) {
          seen.add(key);
          collected.push(item);
        }
      }
    }
  }

  collected.sort((a, b) => {
    if (sortBy === "vote_average.desc") return b.vote_average - a.vote_average;
    if (sortBy === "primary_release_date.desc") {
      return (b.release_date || "").localeCompare(a.release_date || "");
    }
    return b.popularity - a.popularity;
  });

  const out = { items: collected, totalPages: maxPages };
  sodMemoryCache.set(cacheKey, { fetchedAt: Date.now(), ...out });
  return out;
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
    regex: /\b(hockey|nhl|stanley\s*cup|maple\s*leafs|canadiens|oilers|bruins|canucks|flames|jets|senators|blackhawks|penguins|rangers|red\s*wings|avalanche|lightning|panthers|golden\s*knights|kraken|ohl|ahl|whl|khl|miracle\s*on\s*ice|mighty\s*ducks|slap\s*shot|goon|ice\s*rink)\b/i,
  },
  {
    sport: "basketball",
    regex: /\b(basketball|nba|wnba|wnbl|ncaa\s*basketball|march\s*madness|lakers|celtics|raptors|warriors|bulls|knicks|bucks|nuggets|mavericks|heat|sixers|clippers|suns|hoops|space\s*jam|hoosiers|coach\s*carter|last\s*dance|hustle|he\s*got\s*game|white\s*men\s*can't\s*jump)\b/i,
  },
  {
    sport: "american-football",
    regex: /\b(nfl|super\s*bowl|redzone|cfl|grey\s*cup|quarterback|touchdown|gridiron|chiefs|bills|eagles|cowboys|49ers|packers|ravens|bengals|steelers|patriots|lions|dolphins|jets|giants|bears|broncos|raiders|seahawks|friday\s*night\s*lights|remember\s*the\s*titans|blind\s*side|any\s*given\s*sunday|longest\s*yard|rudy|draft\s*day|hard\s*knocks|american\s*football)\b/i,
  },
  {
    sport: "football",
    regex: /\b(soccer|fifa|uefa|premier\s*league|champions\s*league|la\s*liga|bundesliga|serie\s*a|mls|world\s*cup|arsenal|chelsea|liverpool|manchester|real\s*madrid|barcelona|bayern|juventus|psg|messi|ronaldo|ted\s*lasso|welcome\s*to\s*wrexham|bend\s*it\s*like\s*beckham|sunderland|futbol)\b/i,
  },
  {
    sport: "fight",
    regex: /\b(ufc|mma|boxing|heavyweight|fight\s*night|bellator|wwe|wrestling|rocky|creed|raging\s*bull|million\s*dollar\s*baby|warrior|southpaw|the\s*fighter|cinderella\s*man|ali|tyson|mcgregor)\b/i,
  },
  {
    sport: "motor-sports",
    regex: /\b(formula\s*1|f1|nascar|motogp|indycar|le\s*mans|rally|motorsport|racing\.com|sky\s*racing|drive\s*to\s*survive|ford\s*v\s*ferrari|rush|talladega|days\s*of\s*thunder|gran\s*turismo|senna|top\s*gear)\b/i,
  },
  {
    sport: "baseball",
    regex: /\b(mlb|baseball|world\s*series|blue\s*jays|yankees|dodgers|red\s*sox|cubs|astros|braves|phillies|moneyball|sandlot|field\s*of\s*dreams|major\s*league|bull\s*durham|42|a\s*league\s*of\s*their\s*own)\b/i,
  },
  {
    sport: "rugby",
    regex: /\b(rugby|7afl|afl|nrl|all\s*blacks|six\s*nations|invictus)\b/i,
  },
  {
    sport: "tennis",
    regex: /\b(tennis|wimbledon|us\s*open|french\s*open|australian\s*open|atp|wta|king\s*richard|challengers|break\s*point)\b/i,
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

/**
 * Records a user's watch interaction with a specific sport so their Hero Carousel
 * and Live Game Alerts adapt strictly to the sports they actually watch.
 */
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

/**
 * Infers sport(s) from any movie, show, or live TV channel title and logs affinity.
 */
export function recordSportsFromTitle(title: string, weight = 1.5): LiveSportCategoryId[] {
  const detected = inferSportsFromText(title);
  for (const sp of detected) {
    recordSportWatch(sp, weight, title);
  }
  return detected;
}

/**
 * Returns ONLY the sports the current user actually watches (ranked highest to lowest),
 * combining explicit Sports Affinity tracking with passive mining of their existing
 * Watch History (`rabtv_watch_history`). Returns `[]` for non-sports viewers so zero
 * unwanted sports are pushed into their carousel or alerts.
 */
export function getTopWatchedSports(maxCount = 4): WatchedSportRank[] {
  if (typeof window === "undefined") return [];

  const combined = new Map<
    LiveSportCategoryId,
    { score: number; watchCount: number; lastWatchedAt: number }
  >();

  // 1. Explicit affinity map (with gentle recency bonus)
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

  // 2. Passive mining of existing Watch History (works retroactively!)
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

/**
 * Computes how many carousel slots each watched sport should receive proportionally.
 * e.g. 1 sport -> [3], 2 sports -> [2, 1] or [2, 2], 3 sports -> [2, 1, 1]
 */
function allocateSlotsAcrossSports(
  ranks: WatchedSportRank[],
  totalSlots: number
): Array<{ rank: WatchedSportRank; slots: number }> {
  if (ranks.length === 0 || totalSlots <= 0) return [];
  const active = ranks.slice(0, Math.min(ranks.length, totalSlots));
  const totalScore = active.reduce((sum, r) => sum + Math.max(1, r.score), 0);

  // Give every top watched sport at least 1 slot, then distribute remaining by share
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

/**
 * Fetches personalized Hero Carousel slots (both Live Games AND On-Demand Sports)
 * strictly matching ONLY the sports the user watches.
 */
export async function fetchPersonalizedSportsCarouselSlots(options?: {
  maxLiveSlots?: number;
  maxOnDemandSlots?: number;
  signal?: AbortSignal;
}): Promise<PersonalizedSportsCarouselBundle> {
  const watchedSports = getTopWatchedSports(4);
  if (watchedSports.length === 0) {
    return { watchedSports: [], liveMatches: [], onDemandItems: [] };
  }

  const maxLiveSlots = options?.maxLiveSlots ?? 3;
  const maxOnDemandSlots = options?.maxOnDemandSlots ?? 4;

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
          mediaFilter: "all",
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
      const k = `${it.media_type}:${it.id}`;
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
  // Prune stale days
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

/**
 * Generates live & upcoming marquee game alerts strictly for the sports this user
 * watches (e.g. NHL playoffs, NBA matchups, NFL Sunday, Soccer derbies).
 */
export async function fetchPersonalizedSportAlerts(options?: {
  maxAlerts?: number;
  signal?: AbortSignal;
}): Promise<PersonalizedSportAlert[]> {
  const watchedSports = getTopWatchedSports(3);
  if (watchedSports.length === 0) return [];

  const clockFmt = getClockFormat();
  const nowMs = Date.now();
  const upcomingHorizonMs = 14 * 60 * 60 * 1000; // Next 14 hours (today/tonight)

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
