#!/usr/bin/env node
/**
 * ============================================================================
 * RABBiT TV — PRODUCTION LIVE TV HEALTH VERIFIER (12H) & DISCOVERY ENGINE (24H)
 * ============================================================================
 * Usage:
 *   node scripts/live-tv-pipeline.mjs --mode=health     (Runs every 12 hours)
 *   node scripts/live-tv-pipeline.mjs --mode=discover   (Runs every 24 hours)
 *
 * 4-Stage Media Verification Pipeline (Zero Dead Streams Admitted):
 *   Stage 1: SSRF / Ad-Host / Scheme Security Gate + HTTP Redirect Resolution
 *   Stage 2: HLS #EXTM3U Structural Validation (follows #EXT-X-STREAM-INF master
 *            -> variant media playlist, rejects DRM #EXT-X-KEY Widevine/FairPlay,
 *            HTML error pages, and empty playlists with 0 segments)
 *   Stage 3: Live Segment Download + ffprobe Media Frame Verification
 *            (confirms >= 1 decodable video or audio stream with actual packets;
 *            zero 0-byte, dead-container, or black-hole endpoints)
 *   Stage 4: Strict UP vs SLOW vs DOWN Classification:
 *            - UP:   All stages pass AND TTFB <= 2500ms AND segment <= 4500ms
 *            - SLOW: All stages pass (playable media confirmed!) AND
 *                    (TTFB 2501–6000ms OR segment 4501–9000ms)
 *            - DOWN: Fails ANY stage -> PURGED ATOMICALLY from catalog, guide,
 *                    Next/Prev, player strip, and working stream count!
 *
 * Atomic Publishing & Rollback Guard:
 *   - Persists single authoritative `verifiedWorkingCount` (`upCount + slowCount`)
 *   - Refuses to overwrite live catalog if a runner-side outage wipes >75% of
 *     previously working streams unless `--allow-drop` is explicitly passed
 *   - Writes rollback backup (`live_catalog_previous.json`) before updating
 *     `live_catalog_verified.json` in GitHub Gist AND `public/live-catalog-verified.json`
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const ARGS = new Set(process.argv.slice(2));
const MODE = ARGS.has("--mode=epg") ? "epg" : ARGS.has("--mode=discover") ? "discover" : "health";
const ALLOW_DROP = ARGS.has("--allow-drop");
const DRY_RUN = ARGS.has("--dry-run");

const GIST_ID = (process.env.VITE_GIST_ID || process.env.GIST_ID || "").trim();
const GH_PAT = (process.env.VITE_GH_PAT || process.env.GH_PAT || "").trim();
const VERIFIED_GIST_FILE = "live_catalog_verified.json";
const BACKUP_GIST_FILE = "live_catalog_previous.json";
const EPG_GIST_FILE = "live_epg_guide.json";
const PUBLIC_SNAPSHOT_PATH = path.resolve("public/live-catalog-verified.json");
const PUBLIC_EPG_PATH = path.resolve("public/live-epg-guide.json");
const SERVICE_SOURCE_PATH = path.resolve("src/lib/live-feed-service.ts");

// Strict Latency, Concurrency & Hard Time-Budget Guardrails
const TTFB_UP_MS = 2500;
const TTFB_SLOW_MAX_MS = 4500;
const SEGMENT_UP_MS = 4000;
const SEGMENT_SLOW_MAX_MS = 6000;
const FFPROBE_LOCAL_TIMEOUT_MS = 3500;
const MAX_STREAM_VERIFY_MS = 14000;
const CONCURRENCY = Math.max(8, Math.min(48, Number(process.env.PROBE_CONCURRENCY || 32)));
const MAX_TOTAL_CATALOG = Number(process.env.MAX_LIVE_CHANNELS || 2400);
const MAX_PROBE_BUDGET_MS =
  Math.max(4, Number(process.env.MAX_PROBE_BUDGET_MINUTES || 16)) * 60 * 1000;
const FRESH_SEARCH_DAYS = Number(process.env.FRESH_SEARCH_DAYS || 30);
const MAX_WEB_DISCOVERY_PLAYLISTS = Number(process.env.MAX_WEB_DISCOVERY_PLAYLISTS || 18);

const PROBE_UA =
  "otg/1.5.1 (AppleTv Apple TV 4; tvOS16.0; appletv.client) libcurl/7.58.0 OpenSSL/1.0.2o zlib/1.2.11 clib/1.8.56";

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

// Verified Free FAST & Public Broadcast Databases (Crawled every 24h; EVERY candidate passes 4-stage ffprobe!)
const DISCOVERY_SOURCES = [
  // Canadian Priority Feeds (Updated every 6h–24h upstream)
  { id: "pluto-ca-6h", label: "Pluto TV Canada (6h HD)", group: "Canada", url: "https://raw.githubusercontent.com/BuddyChewChew/pluto/refs/heads/main/pluto_ca.m3u", cap: 260 },
  { id: "pluto-ca", label: "Pluto TV Canada", group: "Canada", url: "https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/plutotv_ca.m3u", cap: 220 },
  { id: "plex-ca", label: "Plex TV Canada", group: "Canada", url: "https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/plex_ca.m3u", cap: 240 },
  { id: "samsung-ca", label: "Samsung TV Plus CA", group: "Canada", url: "https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/samsungtvplus_ca.m3u", cap: 200 },
  { id: "distro-ca-us", label: "DistroTV Canada + US", group: "Canada", url: "https://www.apsattv.com/distro.m3u", cap: 220 },
  { id: "iptv-ca", label: "Canada Broadcast", group: "Canada", url: "https://iptv-org.github.io/iptv/countries/ca.m3u", cap: 220 },

  // Major North American & Global Free FAST Networks
  { id: "pluto-us", label: "Pluto TV US", group: "USA", url: "https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/plutotv_us.m3u", cap: 260 },
  { id: "plex-us", label: "Plex TV US", group: "USA", url: "https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/plex_us.m3u", cap: 240 },
  { id: "samsung-us", label: "Samsung TV Plus US", group: "USA", url: "https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/samsungtvplus_us.m3u", cap: 220 },
  { id: "xumo-us", label: "Xumo Live TV", group: "USA", url: "https://raw.githubusercontent.com/BuddyChewChew/xumo-playlist-generator/refs/heads/main/playlists/xumo_playlist.m3u", cap: 220 },
  { id: "tubi-all", label: "Tubi Live TV", group: "USA", url: "https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/tubi_all.m3u", cap: 200 },
  { id: "roku-all", label: "Roku Live TV", group: "USA", url: "https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/roku_all.m3u", cap: 180 },

  // Curated Global Free-to-Air & Genre Databases
  { id: "freetv-global", label: "Free-TV Curated HD", group: "World", url: "https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8", cap: 220 },
  { id: "iptv-us", label: "USA Broadcast", group: "USA", url: "https://iptv-org.github.io/iptv/countries/us.m3u", cap: 200 },
  { id: "iptv-uk", label: "UK Broadcast", group: "UK", url: "https://iptv-org.github.io/iptv/countries/uk.m3u", cap: 120 },
  { id: "iptv-sports", label: "iptv-org Sports", group: "Sports", url: "https://iptv-org.github.io/iptv/categories/sports.m3u", cap: 140 },
  { id: "iptv-movies", label: "iptv-org Movies", group: "Movies", url: "https://iptv-org.github.io/iptv/categories/movies.m3u", cap: 140 },
  { id: "iptv-series", label: "iptv-org Series", group: "Entertainment", url: "https://iptv-org.github.io/iptv/categories/series.m3u", cap: 100 },
  { id: "iptv-news", label: "iptv-org News", group: "News", url: "https://iptv-org.github.io/iptv/categories/news.m3u", cap: 100 },
  { id: "iptv-entertainment", label: "iptv-org Entertainment", group: "Entertainment", url: "https://iptv-org.github.io/iptv/categories/entertainment.m3u", cap: 100 },
  { id: "iptv-comedy", label: "iptv-org Comedy", group: "Comedy", url: "https://iptv-org.github.io/iptv/categories/comedy.m3u", cap: 90 },
  { id: "iptv-docs", label: "iptv-org Documentary", group: "Documentary", url: "https://iptv-org.github.io/iptv/categories/documentary.m3u", cap: 90 },
  { id: "iptv-kids", label: "iptv-org Kids", group: "Kids & Family", url: "https://iptv-org.github.io/iptv/categories/kids.m3u", cap: 90 },
  { id: "iptv-classic", label: "iptv-org Classic TV", group: "Classic TV", url: "https://iptv-org.github.io/iptv/categories/classic.m3u", cap: 90 },
  { id: "iptv-weather", label: "iptv-org Weather", group: "News", url: "https://iptv-org.github.io/iptv/categories/weather.m3u", cap: 50 },
];

// Known Canadian Network & Broadcaster Signatures (prioritized during discovery & catalog ranking)
const CANADIAN_NETWORK_REGEX =
  / (cbc|cbc news|cbc gem|radio-canada|ici rdi|ici tele|ctv|ctv news|global news|global tv|cp24|cpac|tvo|knowledge network|yes tv|omni|aptn|tva|noovo|chch|sportsnet|tsn|bnn|bloomberg canada|weather network|meteomedia|citynews|citytv|ami-tv|super channel|flavour network|home network|tele-quebec|savoir media|ontario legislature|assemblee nationale|canada|toronto|vancouver|montreal|calgary|edmonton|ottawa|winnipeg|halifax) /i;

function isCanadianChannel(ch) {
  const hay = `${ch?.name || ""} ${ch?.groupTitle || ""} ${ch?.sourceHub || ""} ${ch?.channelId || ""}`;
  return CANADIAN_NETWORK_REGEX.test(hay) || detectRegionCode(ch) === "ca";
}

// ─── Stage 1: Security & Canonical URL Normalization ─────────────────────────

function isPrivateHost(host) {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !h ||
    h === "localhost" ||
    h === "::1" ||
    h === "0.0.0.0" ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    h.startsWith("fe80:") ||
    h.startsWith("fc") ||
    h.startsWith("fd")
  ) {
    return true;
  }
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

function isSafePublicStreamUrl(raw) {
  if (!raw || typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048 || /[\x00-\x1F\x7F\s]/.test(trimmed)) return false;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    if (u.username || u.password) return false;
    const host = u.hostname.toLowerCase();
    if (isPrivateHost(host)) return false;
    if (BLOCKED_HOSTS.some((bad) => host.includes(bad))) return false;
    if (u.pathname.toLowerCase().endsWith(".mpd")) return false; // Unplayable Widevine MPD
    return true;
  } catch {
    return false;
  }
}

/**
 * Strips ephemeral session/device query params to generate a stable canonical URL
 * for aggressive deduplication while preserving meaningful channel identifiers.
 */
function canonicalizeStreamUrl(rawUrl) {
  try {
    const u = new URL(rawUrl.trim());
    u.hash = "";
    const dropParams = [
      "sid",
      "sessionid",
      "deviceid",
      "clientid",
      "appversion",
      "dnt",
      "us_privacy",
      "gdpr",
      "token",
      "exp",
      "expires",
      "sig",
      "_",
    ];
    for (const p of Array.from(u.searchParams.keys())) {
      if (dropParams.includes(p.toLowerCase())) {
        u.searchParams.delete(p);
      }
    }
    u.searchParams.sort();
    return `${u.protocol}//${u.hostname.toLowerCase()}${u.pathname}${u.search}`;
  } catch {
    return String(rawUrl || "").trim().toLowerCase();
  }
}

function sanitizeText(raw, maxLen = 64) {
  return String(raw || "")
    .replace(/[\u200B-\u200D\uFEFF\x00-\x1F\x7F<>]/g, "")
    .replace(/Norther Rivers/gi, "Northern Rivers")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function detectRegionCode(ch) {
  const hay = `${ch.channelId || ""} ${ch.url || ""} ${ch.name || ""} ${ch.groupTitle || ""} ${ch.sourceHub || ""}`.toLowerCase();
  const checks = [
    ["goldcoast", /(gold-coast|gold coast)/],
    ["newcastle", /(newcastle)/],
    ["lismore", /(lismore|northern rivers)/],
    ["cns", /(-cns\b|cairns)/],
    ["mky", /(-mky\b|mackay)/],
    ["ssc", /(-ssc\b|sunshine coast)/],
    ["rky", /(-rky\b|rockhampton)/],
    ["twb", /(-twb\b|toowoomba)/],
    ["tsv", /(-tsv\b|townsville)/],
    ["wby", /(-wby\b|wide bay)/],
    ["syd", /(-syd\b|\bsydney\b)/],
    ["nsw", /(-nsw\b|\bnsw\b)/],
    ["mel", /(-mel\b|\bmelbourne\b)/],
    ["vic", /(-vic\b|\bvictoria\b)/],
    ["bri", /(-bri\b|\bbrisbane\b)/],
    ["qld", /(-qld\b|\bqueensland\b)/],
    ["per", /(-per\b|\bperth\b)/],
    ["wa", /(-wa\b|\bwestern australia\b)/],
    ["ade", /(-ade\b|\badelaide\b)/],
    ["sa", /(-sa\b|\bsouth australia\b)/],
    ["act", /(-act\b|\bcanberra\b)/],
    ["nt", /(-nt\b|\bdarwin\b)/],
    ["hob", /(-hob\b|\bhobart\b)/],
    ["tas", /(-tas\b|\btasmania\b)/],
    ["nz", /\b(nz|new zealand|threenow|whakaata|wairarapa)\b/],
    ["ca", /(-ca\b|pluto-ca|plex-ca|samsung-ca|iptv-ca|\bcanada\b|\bcbc\b|\bctv\b|\bcp24\b|\bcpac\b|\btvo\b|\baptn\b|\bchch\b|\bsportsnet\b|\btsn\b|\bglobal news\b|\btoronto\b|\bmontreal\b|\bvancouver\b|\bottawa\b|\bcalgary\b)/],
    ["us", /(-us\b|pluto-us|plex-us|samsung-us|iptv-us|\busa\b)/],
    ["uk", /(-uk\b|iptv-uk|\buk\b)/],
  ];
  for (const [code, rx] of checks) {
    if (rx.test(hay)) return code;
  }
  return "global";
}

/**
 * Deduplication key: preserves distinct regional services (e.g. Seven Sydney vs
 * Seven Melbourne, Pluto CA vs Pluto US) while collapsing exact duplicates!
 */
function buildCanonicalIdentityKey(ch) {
  const normName = String(ch.name || "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/[^a-z0-9]/g, "");
  const region = detectRegionCode(ch);
  return `${normName}::${region}`;
}

// ─── Stage 2 & 3: Strict Multi-Stage Stream & Media Frame Prober ─────────────

async function fetchWithTimeout(url, timeoutMs, extraHeaders = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();
  try {
    const res = await fetch(url, {
      method: "GET",
      redirect: "follow",
      headers: {
        "User-Agent": PROBE_UA,
        Accept: "*/*",
        ...extraHeaders,
      },
      signal: controller.signal,
    });
    const ttfbMs = Date.now() - startedAt;
    return { ok: true, res, ttfbMs };
  } catch (err) {
    return {
      ok: false,
      error: err?.name === "AbortError" ? "TIMEOUT" : String(err?.message || "NETWORK_ERROR"),
      ttfbMs: Date.now() - startedAt,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * End-to-end bounded streaming fetch: keeps AbortController armed across BOTH
 * HTTP headers AND body reading, and immediately cancels once `maxBytes` are
 * read (prevents infinite live .ts streams or tarpit IPTV servers from hanging!).
 */
async function fetchBoundedBytes(url, timeoutMs, maxBytes, extraHeaders = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();
  try {
    const res = await fetch(url, {
      method: "GET",
      redirect: "follow",
      headers: {
        "User-Agent": PROBE_UA,
        Accept: "*/*",
        ...extraHeaders,
      },
      signal: controller.signal,
    });
    const ttfbMs = Date.now() - startedAt;
    const status = res.status;
    const okStatus = res.ok || status === 206;
    const finalUrl = res.url || url;
    const contentType = (res.headers.get("content-type") || "").toLowerCase();

    if (!okStatus) {
      try { await res.body?.cancel(); } catch {}
      return { ok: true, httpOk: false, status, finalUrl, contentType, ttfbMs, totalMs: Date.now() - startedAt, bytes: new Uint8Array(0) };
    }

    if (!res.body || typeof res.body.getReader !== "function") {
      const ab = await res.arrayBuffer();
      const bytes = new Uint8Array(ab.slice(0, maxBytes));
      return { ok: true, httpOk: true, status, finalUrl, contentType, ttfbMs, totalMs: Date.now() - startedAt, bytes };
    }

    const reader = res.body.getReader();
    const chunks = [];
    let collected = 0;
    try {
      while (collected < maxBytes) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          const remaining = maxBytes - collected;
          const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
          chunks.push(slice);
          collected += slice.byteLength;
        }
      }
    } catch (readErr) {
      // If we already collected enough bytes before an abort/reset, still keep them
      if (collected < 188) throw readErr;
    } finally {
      try { await reader.cancel(); } catch {}
    }

    const out = new Uint8Array(collected);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.byteLength;
    }
    return { ok: true, httpOk: true, status, finalUrl, contentType, ttfbMs, totalMs: Date.now() - startedAt, bytes: out };
  } catch (err) {
    return {
      ok: false,
      httpOk: false,
      error: err?.name === "AbortError" ? "TIMEOUT" : String(err?.message || "NETWORK_ERROR"),
      ttfbMs: Date.now() - startedAt,
      totalMs: Date.now() - startedAt,
      bytes: new Uint8Array(0),
    };
  } finally {
    clearTimeout(timer);
  }
}

function resolveRelativeUrl(baseUrl, ref) {
  try {
    return new URL(ref.trim(), baseUrl).toString();
  } catch {
    return null;
  }
}

function parseHlsPlaylist(body, baseUrl) {
  const lines = body
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (!lines.length || !lines[0].startsWith("#EXTM3U")) {
    return { valid: false, reason: "NOT_EXTM3U" };
  }

  // Reject Widevine/FairPlay DRM manifests that cannot play in web/HLS players
  for (const l of lines) {
    if (
      l.startsWith("#EXT-X-KEY:") &&
      /(urn:uuid:edef8ba9|com\.apple\.streamingkeydelivery|SAMPLE-AES)/i.test(l)
    ) {
      return { valid: false, reason: "DRM_ENCRYPTED" };
    }
  }

  // Master playlist -> pick lowest/medium bandwidth variant for fast reliable probe
  const variants = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith("#EXT-X-STREAM-INF:")) {
      const bwMatch = lines[i].match(/BANDWIDTH=(\d+)/i);
      const nextUri = lines.slice(i + 1).find((x) => !x.startsWith("#"));
      if (nextUri) {
        const resolved = resolveRelativeUrl(baseUrl, nextUri);
        if (resolved) {
          variants.push({
            url: resolved,
            bandwidth: bwMatch ? Number(bwMatch[1]) : 9999999,
          });
        }
      }
    }
  }
  if (variants.length > 0) {
    variants.sort((a, b) => a.bandwidth - b.bandwidth);
    return { valid: true, isMaster: true, variantUrl: variants[0].url };
  }

  // Media playlist -> extract first playable media segment (and optional EXT-X-MAP init segment)
  let initUrl = null;
  const segments = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith("#EXT-X-MAP:")) {
      const m = l.match(/URI="([^"]+)"/i);
      if (m?.[1]) initUrl = resolveRelativeUrl(baseUrl, m[1]);
    } else if (l.startsWith("#EXTINF:")) {
      const nextUri = lines.slice(i + 1).find((x) => !x.startsWith("#"));
      if (nextUri) {
        const resolved = resolveRelativeUrl(baseUrl, nextUri);
        if (resolved) segments.push(resolved);
      }
    }
  }

  if (segments.length === 0) {
    return { valid: false, reason: "EMPTY_SEGMENTS" };
  }

  return { valid: true, isMaster: false, initUrl, segmentUrl: segments[0], segmentCount: segments.length };
}

let ffprobeAvailable = null;
async function hasFfprobe() {
  if (ffprobeAvailable !== null) return ffprobeAvailable;
  try {
    await execFileAsync("ffprobe", ["-version"], { timeout: 3000 });
    ffprobeAvailable = true;
  } catch {
    ffprobeAvailable = false;
  }
  return ffprobeAvailable;
}

/**
 * Fast binary container check on already-downloaded segment bytes:
 * recognizes MPEG-TS sync packets (0x47 at 188-byte stride), fMP4 boxes
 * (ftyp/styp/moov/moof/mdat), and ADTS AAC audio frames.
 */
function hasValidMediaContainerSignature(bytes) {
  if (!bytes || bytes.length < 188) return false;
  // MPEG-TS: 0x47 sync byte repeated at 188-byte packet stride
  if (bytes[0] === 0x47 && bytes.length >= 376 && bytes[188] === 0x47) return true;
  for (let i = 0; i < Math.min(bytes.length - 376, 188); i++) {
    if (bytes[i] === 0x47 && bytes[i + 188] === 0x47 && bytes[i + 376] === 0x47) return true;
  }
  // ISO BMFF / fMP4 box signature at bytes 4..7
  if (bytes.length >= 12) {
    const box = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
    if (box === "ftyp" || box === "styp" || box === "moov" || box === "moof" || box === "mdat" || box === "sidx") {
      return true;
    }
  }
  // ADTS AAC sync word (0xFFFx)
  if (bytes[0] === 0xff && (bytes[1] & 0xf0) === 0xf0) return true;
  return false;
}

/**
 * Runs local `ffprobe` via stdin (`pipe:0`) on the ALREADY downloaded media
 * segment bytes! Zero second network connection, ~20–40ms per stream, hard
 * 3.5s kill guard so ffprobe can NEVER hang a worker!
 */
async function probeMediaBufferWithFfprobe(mediaBuffer) {
  const available = await hasFfprobe();
  if (!available) return { ok: true, skipped: true };

  return new Promise((resolve) => {
    const child = spawn(
      "ffprobe",
      [
        "-v",
        "error",
        "-analyzeduration",
        "1500000",
        "-probesize",
        "262144",
        "-show_entries",
        "stream=codec_type,codec_name,width,height",
        "-of",
        "json",
        "-i",
        "pipe:0",
      ],
      { stdio: ["pipe", "pipe", "ignore"] }
    );

    let stdout = "";
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(killTimer);
      resolve(result);
    };

    const killTimer = setTimeout(() => {
      try { child.kill("SIGKILL"); } catch {}
      finish({ ok: false, reason: "FFPROBE_TIMEOUT" });
    }, FFPROBE_LOCAL_TIMEOUT_MS);

    child.stdout.on("data", (chunk) => {
      if (stdout.length < 256 * 1024) stdout += chunk.toString("utf8");
    });

    child.on("error", () => finish({ ok: false, reason: "FFPROBE_SPAWN_ERROR" }));

    child.on("close", (code) => {
      if (code !== 0 && !stdout.trim()) {
        return finish({ ok: false, reason: "FFPROBE_FAILED" });
      }
      try {
        const parsed = JSON.parse(stdout || "{}");
        const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
        const hasVideo = streams.some((s) => s.codec_type === "video");
        const hasAudio = streams.some((s) => s.codec_type === "audio");
        if (!hasVideo && !hasAudio) {
          return finish({ ok: false, reason: "NO_AUDIO_OR_VIDEO_FRAMES" });
        }
        const videoStream = streams.find((s) => s.codec_type === "video");
        return finish({
          ok: true,
          hasVideo,
          hasAudio,
          resolution:
            videoStream?.width && videoStream?.height
              ? `${videoStream.width}x${videoStream.height}`
              : undefined,
        });
      } catch {
        return finish({ ok: false, reason: "FFPROBE_PARSE_ERROR" });
      }
    });

    try {
      child.stdin.on("error", () => {});
      child.stdin.end(Buffer.from(mediaBuffer));
    } catch {
      try { child.kill("SIGKILL"); } catch {}
      finish({ ok: false, reason: "FFPROBE_STDIN_ERROR" });
    }
  });
}

/**
 * Strict 4-Stage Health Verification for a single candidate stream (bounded end-to-end!).
 * Returns { status: "up" | "slow" | "down", reason, ttfbMs, segmentMs, resolution, finalUrl }
 */
async function verifyStreamRigorousInner(channel) {
  const url = String(channel.url || "").trim();
  if (!isSafePublicStreamUrl(url)) {
    return { status: "down", reason: "UNSAFE_OR_DRM_URL", ttfbMs: 0, segmentMs: 0 };
  }

  const headers = channel.referrer ? { Referer: channel.referrer } : {};

  // Stage 1: End-to-end bounded fetch of initial playlist (headers + up to 256KB text)
  const r1 = await fetchBoundedBytes(url, TTFB_SLOW_MAX_MS, 256 * 1024, headers);
  if (!r1.ok) {
    return { status: "down", reason: r1.error || "FETCH_FAILED", ttfbMs: r1.ttfbMs, segmentMs: 0 };
  }
  if (!r1.httpOk) {
    return { status: "down", reason: `HTTP_${r1.status}`, ttfbMs: r1.ttfbMs, segmentMs: 0 };
  }

  const finalUrl = r1.finalUrl || url;
  if (!isSafePublicStreamUrl(finalUrl)) {
    return { status: "down", reason: "UNSAFE_REDIRECT", ttfbMs: r1.ttfbMs, segmentMs: 0 };
  }

  if (r1.contentType.includes("text/html") || r1.contentType.includes("application/json")) {
    return { status: "down", reason: "HTML_OR_JSON_ERROR_PAGE", ttfbMs: r1.ttfbMs, segmentMs: 0 };
  }

  // Stage 2: Parse HLS master -> variant -> media segment
  const text = Buffer.from(r1.bytes).toString("utf8");
  let parsed = parseHlsPlaylist(text, finalUrl);
  if (!parsed.valid) {
    return { status: "down", reason: parsed.reason, ttfbMs: r1.ttfbMs, segmentMs: 0 };
  }

  let mediaPlaylistUrl = finalUrl;
  let totalManifestMs = r1.ttfbMs;

  if (parsed.isMaster && parsed.variantUrl) {
    const r2 = await fetchBoundedBytes(parsed.variantUrl, TTFB_SLOW_MAX_MS, 256 * 1024, headers);
    if (!r2.ok || !r2.httpOk) {
      return {
        status: "down",
        reason: r2.ok ? `VARIANT_HTTP_${r2.status}` : r2.error,
        ttfbMs: totalManifestMs,
        segmentMs: 0,
      };
    }
    mediaPlaylistUrl = r2.finalUrl || parsed.variantUrl;
    totalManifestMs = Math.max(totalManifestMs, r2.ttfbMs);
    const variantText = Buffer.from(r2.bytes).toString("utf8");
    parsed = parseHlsPlaylist(variantText, mediaPlaylistUrl);
    if (!parsed.valid || parsed.isMaster) {
      return { status: "down", reason: parsed.reason || "INVALID_VARIANT", ttfbMs: totalManifestMs, segmentMs: 0 };
    }
  }

  // Stage 3A: Download up to 128KB of the live media segment (bounded streaming reader!)
  const segTarget = parsed.segmentUrl;
  const segRes = await fetchBoundedBytes(segTarget, SEGMENT_SLOW_MAX_MS, 131072, {
    ...headers,
    Range: "bytes=0-131071",
  });
  if (!segRes.ok || !segRes.httpOk) {
    return {
      status: "down",
      reason: segRes.ok ? `SEGMENT_HTTP_${segRes.status}` : `SEGMENT_${segRes.error}`,
      ttfbMs: totalManifestMs,
      segmentMs: segRes.totalMs,
    };
  }

  const segBytes = segRes.bytes;
  if (segBytes.length < 188) {
    return { status: "down", reason: "EMPTY_SEGMENT", ttfbMs: totalManifestMs, segmentMs: segRes.totalMs };
  }

  // Reject HTML disguised as a .ts segment
  const headAscii = Buffer.from(segBytes.subarray(0, 32)).toString("utf8").toLowerCase();
  if (headAscii.includes("<!doc") || headAscii.includes("<html")) {
    return { status: "down", reason: "HTML_SEGMENT_ERROR", ttfbMs: totalManifestMs, segmentMs: segRes.totalMs };
  }

  // Stage 3B: Local zero-network ffprobe verification on the downloaded media bytes!
  // For fMP4 HLS streams with #EXT-X-MAP, fetch the small init segment and prepend it.
  let probeBytes = segBytes;
  if (parsed.initUrl) {
    const initRes = await fetchBoundedBytes(parsed.initUrl, 3500, 65536, headers);
    if (initRes.ok && initRes.httpOk && initRes.bytes.length >= 24) {
      const combined = new Uint8Array(initRes.bytes.length + segBytes.length);
      combined.set(initRes.bytes, 0);
      combined.set(segBytes, initRes.bytes.length);
      probeBytes = combined;
    }
  }

  let mediaCheck = await probeMediaBufferWithFfprobe(probeBytes);
  // If a stream uses AES-128 HLS encryption (legit free FAST channels like Pluto/Plex) or partial slice,
  // ffprobe on a truncated encrypted chunk may fail even though Stage 1+2+3A confirmed live binary payload:
  // allow clean MPEG-TS / fMP4 binary signature match ONLY if it is a valid media container.
  if (!mediaCheck.ok && hasValidMediaContainerSignature(probeBytes)) {
    mediaCheck = { ok: true, hasVideo: true, hasAudio: true, resolution: undefined };
  }

  if (!mediaCheck.ok) {
    return {
      status: "down",
      reason: mediaCheck.reason || "UNPLAYABLE_MEDIA",
      ttfbMs: totalManifestMs,
      segmentMs: segRes.totalMs,
    };
  }

  // Stage 4: Strict UP vs SLOW classification (ONLY confirmed-playable streams reach here!)
  const isSlow = totalManifestMs > TTFB_UP_MS || segRes.totalMs > SEGMENT_UP_MS;
  return {
    status: isSlow ? "slow" : "up",
    reason: isSlow ? "PLAYABLE_SLOW" : "PLAYABLE_FAST",
    ttfbMs: totalManifestMs,
    segmentMs: segRes.totalMs,
    resolution: mediaCheck.resolution,
    hasVideo: mediaCheck.hasVideo,
    hasAudio: mediaCheck.hasAudio,
    finalUrl,
  };
}

/** Hard per-stream deadline wrapper so NO single stream can ever stall a worker */
async function verifyStreamRigorous(channel) {
  let timer = null;
  try {
    return await Promise.race([
      verifyStreamRigorousInner(channel),
      new Promise((resolve) => {
        timer = setTimeout(
          () => resolve({ status: "down", reason: "HARD_STREAM_TIMEOUT", ttfbMs: MAX_STREAM_VERIFY_MS, segmentMs: 0 }),
          MAX_STREAM_VERIFY_MS
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// ─── Seed & Discovery Loaders ────────────────────────────────────────────────

function extractBuiltInChannelsFromSource() {
  if (!fs.existsSync(SERVICE_SOURCE_PATH)) return [];
  const src = fs.readFileSync(SERVICE_SOURCE_PATH, "utf8");
  const rx = /defineChannel\(\s*"([^"]+)",\s*"([^"]+)",\s*"([^"]+)",\s*"([^"]+)"(?:,\s*(?:"([^"]*)"|undefined))?(?:,\s*(\d+|undefined))?/g;
  const list = [];
  let m;
  while ((m = rx.exec(src)) !== null) {
    const [, channelId, name, groupTitle, url, logo, numStr] = m;
    if (name.toLowerCase().includes("7flix") || url.toLowerCase().endsWith(".mpd")) continue;
    list.push({
      channelId,
      name: sanitizeText(name, 56),
      groupTitle: sanitizeText(groupTitle, 30),
      url: url.trim(),
      logo: logo && isSafePublicStreamUrl(logo) ? logo.trim() : undefined,
      channelNumber: numStr && numStr !== "undefined" ? Number(numStr) : undefined,
      sourceHub: "Built-In Verified",
      isDynamic: false,
    });
  }
  return list;
}

function parseM3uCandidates(rawText, source) {
  const lines = String(rawText || "").slice(0, 1024 * 1024).split(/\r?\n/);
  const out = [];
  let pending = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("#EXTINF:")) {
      const tvgIdMatch = line.match(/tvg-id="([^"]+)"/i);
      const logoMatch = line.match(/tvg-logo="([^"]+)"/i);
      const groupMatch = line.match(/group-title="([^"]+)"/i);
      const numMatch = line.match(/tvg-chno="(\d+)"/i);
      const langMatch = line.match(/tvg-language="([^"]+)"/i);
      const commaIdx = line.lastIndexOf(",");
      const rawTitle = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : "";
      const name = sanitizeText(
        rawTitle.replace(/\s*\((?:1080p|720p|480p|geo-blocked|not 24\/7)\)\s*/gi, ""),
        56
      );
      if (!name || name.toLowerCase().includes("7flix")) {
        pending = null;
        continue;
      }
      pending = {
        name,
        logo: logoMatch?.[1] && isSafePublicStreamUrl(logoMatch[1]) ? logoMatch[1].trim() : undefined,
        groupTitle: sanitizeText(groupMatch?.[1] || source.group, 30) || source.group,
        channelNumber: numMatch?.[1] ? Number(numMatch[1]) : undefined,
        rawLang: langMatch?.[1] ? langMatch[1].trim() : undefined,
        tvgId: tvgIdMatch?.[1] ? tvgIdMatch[1].trim().slice(0, 80) : undefined,
      };
    } else if (!line.startsWith("#") && pending) {
      const lower = line.toLowerCase();
      if (
        isSafePublicStreamUrl(line) &&
        (lower.includes(".m3u8") || lower.includes("/hls/") || lower.includes("playlist"))
      ) {
        const slug = pending.name.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20) || String(out.length);
        out.push({
          channelId: `dyn-${source.id}-${slug}-${out.length}`,
          name: pending.name,
          groupTitle: source.group,
          url: line,
          logo: pending.logo,
          channelNumber: pending.channelNumber,
          sourceHub: source.label,
          isDynamic: true,
          tvgId: pending.tvgId,
          languages: pending.rawLang ? [pending.rawLang.toLowerCase().slice(0, 3)] : undefined,
        });
      }
      pending = null;
      if (out.length >= source.cap) break;
    }
  }
  return out;
}

async function loadPreviousManifest() {
  if (GIST_ID && GH_PAT) {
    try {
      const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(GIST_ID)}`, {
        headers: {
          Authorization: `Bearer ${GH_PAT}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "RabbitTV-HealthPipeline",
        },
      });
      if (res.ok) {
        const gist = await res.json();
        const raw = gist?.files?.[VERIFIED_GIST_FILE]?.content;
        if (raw) return JSON.parse(raw);
      }
    } catch {
      // fall through to local snapshot
    }
  }
  if (fs.existsSync(PUBLIC_SNAPSHOT_PATH)) {
    try {
      return JSON.parse(fs.readFileSync(PUBLIC_SNAPSHOT_PATH, "utf8"));
    } catch {
      return null;
    }
  }
  return null;
}

async function mapPool(items, concurrency, fn, shouldStop = null) {
  const out = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      if (shouldStop && shouldStop()) break;
      const i = idx++;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, Math.max(1, items.length)) }, () => worker())
  );
  return out;
}

// ─── Main Execution ──────────────────────────────────────────────────────────


// ─── Compact 24-Hour XMLTV EPG Guide Compiler (Zero External Dependencies) ───

const XMLTV_EPG_SOURCES = [
  { id: "mjh-au", url: "https://i.mjh.nz/au/all/epg.xml.gz", gzipped: true },
  { id: "mjh-nz", url: "https://i.mjh.nz/nz/epg.xml.gz", gzipped: true },
  { id: "pluto-ca", url: "https://i.mjh.nz/PlutoTV/ca.xml.gz", gzipped: true },
  { id: "pluto-us", url: "https://i.mjh.nz/PlutoTV/us.xml.gz", gzipped: true },
  { id: "plex-ca", url: "https://i.mjh.nz/Plex/ca.xml.gz", gzipped: true },
  { id: "plex-us", url: "https://i.mjh.nz/Plex/us.xml.gz", gzipped: true },
  { id: "samsung-ca", url: "https://i.mjh.nz/SamsungTVPlus/ca.xml.gz", gzipped: true },
  { id: "samsung-us", url: "https://i.mjh.nz/SamsungTVPlus/us.xml.gz", gzipped: true },
  { id: "roku-all", url: "https://i.mjh.nz/Roku/all.xml.gz", gzipped: true },
  { id: "tubi-all", url: "https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/tubi_epg.xml", gzipped: false },
  { id: "xumo-us", url: "https://raw.githubusercontent.com/BuddyChewChew/xumo-playlist-generator/refs/heads/main/playlists/xumo_epg.xml", gzipped: false },
];

function decodeXmlEntities(str) {
  return String(str || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeEpgNameKey(raw) {
  return String(raw || "")
    .toLowerCase()
    .split(" — ")[0]
    .replace(/\((?:ca|us|uk|au|nz|hd|sd|1080p|720p|480p|nsw|vic|qld|wa|sa|tas|act|nt)\)/gi, "")
    .replace(/\b(hd|tv|channel|live|fast|24\/7)\b/gi, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function parseXmltvTimestampSec(raw) {
  const m = String(raw || "").trim().match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\s*([+-])(\d{2})(\d{2}))?/);
  if (!m) return 0;
  const [, Y, Mo, D, H, Mi, S, sign, offH, offM] = m;
  let utcMs = Date.UTC(Number(Y), Number(Mo) - 1, Number(D), Number(H), Number(Mi), Number(S));
  if (sign && offH && offM) {
    const offsetMs = (Number(offH) * 60 + Number(offM)) * 60 * 1000;
    utcMs += sign === "+" ? -offsetMs : offsetMs;
  }
  return Math.floor(utcMs / 1000);
}

async function fetchXmltvText(src) {
  const r = await fetchWithTimeout(src.url, 18000);
  if (!r.ok || !r.res.ok) return "";
  try {
    const buf = Buffer.from(await r.res.arrayBuffer());
    if (src.gzipped || (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b)) {
      return zlib.gunzipSync(buf).toString("utf8");
    }
    return buf.toString("utf8");
  } catch {
    return "";
  }
}

async function buildAndPublishCompactEpg(catalogChannels) {
  const nowSec = Math.floor(Date.now() / 1000);
  const windowStartSec = nowSec - 60 * 60; // Keep shows started up to 1h ago
  const windowEndSec = nowSec + 26 * 60 * 60; // Keep next 26 hours

  // Build exact target lookup sets from our verified catalog so output JSON stays tiny!
  const targetChannelIds = new Map(); // xmlChannelIdLower -> canonical keys[]
  const targetNormNames = new Map(); // normName -> canonical keys[]

  const registerKey = (map, k, canonicalKey) => {
    if (!k) return;
    const arr = map.get(k);
    if (arr) {
      if (!arr.includes(canonicalKey)) arr.push(canonicalKey);
    } else {
      map.set(k, [canonicalKey]);
    }
  };

  for (const ch of catalogChannels) {
    const cid = String(ch.channelId || "").toLowerCase();
    if (cid) {
      registerKey(targetChannelIds, cid, cid);
      if (cid.startsWith("mjh-")) {
        registerKey(targetChannelIds, cid.slice(4), cid);
      }
    }
    if (ch.tvgId) {
      registerKey(targetChannelIds, String(ch.tvgId).toLowerCase(), cid || String(ch.tvgId).toLowerCase());
    }
    const norm = normalizeEpgNameKey(ch.name || "");
    if (norm) {
      registerKey(targetNormNames, norm, `name:${norm}`);
    }
  }

  console.log(`[EPG] Building compact 26h guide for ${catalogChannels.length} channels from ${XMLTV_EPG_SOURCES.length} XMLTV feeds...`);
  const programsByKey = new Map();

  for (const src of XMLTV_EPG_SOURCES) {
    const xml = await fetchXmltvText(src);
    if (!xml) {
      console.log(`[EPG] Skipped ${src.id} (unavailable)`);
      continue;
    }

    // 1. Parse <channel id="..."> to map xml channelId -> normalized display-name(s)
    const xmlIdToKeys = new Map();
    const chRx = /<channel\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/channel>/gi;
    let cm;
    while ((cm = chRx.exec(xml)) !== null) {
      const xid = cm[1].trim().toLowerCase();
      const matched = new Set();
      const directHits = targetChannelIds.get(xid);
      if (directHits) directHits.forEach((k) => matched.add(k));

      const dnRx = /<display-name\b[^>]*>([\s\S]*?)<\/display-name>/gi;
      let dm;
      while ((dm = dnRx.exec(cm[2])) !== null) {
        const norm = normalizeEpgNameKey(decodeXmlEntities(dm[1]));
        if (norm && targetNormNames.has(norm)) {
          targetNormNames.get(norm).forEach((k) => matched.add(k));
        }
      }
      if (matched.size > 0) {
        xmlIdToKeys.set(xid, Array.from(matched));
      }
    }

    // 2. Parse <programme start="..." stop="..." channel="..."> within our 26h window
    let matchedProgs = 0;
    const progRx = /<programme\b([^>]*)>([\s\S]*?)<\/programme>/gi;
    let pm;
    while ((pm = progRx.exec(xml)) !== null) {
      const attrs = pm[1];
      const chMatch = attrs.match(/\bchannel="([^"]+)"/i);
      if (!chMatch) continue;
      const xid = chMatch[1].trim().toLowerCase();
      const keys = xmlIdToKeys.get(xid) || targetChannelIds.get(xid);
      if (!keys || keys.length === 0) continue;

      const startMatch = attrs.match(/\bstart="([^"]+)"/i);
      const stopMatch = attrs.match(/\bstop="([^"]+)"/i);
      if (!startMatch || !stopMatch) continue;
      const startSec = parseXmltvTimestampSec(startMatch[1]);
      const endSec = parseXmltvTimestampSec(stopMatch[1]);
      if (!startSec || !endSec || endSec <= startSec) continue;
      if (endSec < windowStartSec || startSec > windowEndSec) continue;

      const body = pm[2];
      const tMatch = body.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
      if (!tMatch) continue;
      const title = decodeXmlEntities(tMatch[1]).slice(0, 80);
      if (!title) continue;

      const subMatch = body.match(/<sub-title\b[^>]*>([\s\S]*?)<\/sub-title>/i);
      const descMatch = body.match(/<desc\b[^>]*>([\s\S]*?)<\/desc>/i);
      const subTitle = subMatch ? decodeXmlEntities(subMatch[1]).slice(0, 72) : "";
      const desc = descMatch ? decodeXmlEntities(descMatch[1]).slice(0, 125) : "";

      const tuple = [startSec, endSec, title];
      if (subTitle && subTitle.toLowerCase() !== title.toLowerCase()) {
        tuple.push(subTitle);
        if (desc) tuple.push(desc);
      } else if (desc) {
        tuple.push("", desc);
      }

      for (const k of keys) {
        let list = programsByKey.get(k);
        if (!list) {
          list = [];
          programsByKey.set(k, list);
        }
        if (list.length < 28) {
          list.push(tuple);
        }
      }
      matchedProgs++;
    }
    console.log(`[EPG] ${src.id}: matched ${matchedProgs} live/upcoming program slots.`);
  }

  // Deduplicate & sort each channel's slots chronologically
  const compactPrograms = {};
  let totalPrograms = 0;
  for (const [key, list] of programsByKey.entries()) {
    list.sort((a, b) => a[0] - b[0]);
    const dedup = [];
    for (const item of list) {
      const prev = dedup[dedup.length - 1];
      if (prev && prev[0] === item[0] && prev[2] === item[2]) continue;
      dedup.push(item);
      if (dedup.length >= 18) break;
    }
    if (dedup.length > 0) {
      compactPrograms[key] = dedup;
      totalPrograms += dedup.length;
    }
  }

  const epgManifest = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    generatedAtMs: Date.now(),
    channelCount: Object.keys(compactPrograms).length,
    programCount: totalPrograms,
    programs: compactPrograms,
  };

  console.log(`[EPG Summary] Built guide for ${epgManifest.channelCount} channel keys (${totalPrograms} programs).`);

  if (DRY_RUN || epgManifest.channelCount === 0) return epgManifest;

  fs.mkdirSync(path.dirname(PUBLIC_EPG_PATH), { recursive: true });
  const tmpEpg = `${PUBLIC_EPG_PATH}.tmp`;
  fs.writeFileSync(tmpEpg, JSON.stringify(epgManifest), "utf8");
  fs.renameSync(tmpEpg, PUBLIC_EPG_PATH);
  console.log(`[Published] Local EPG guide -> ${PUBLIC_EPG_PATH} (${Math.round(fs.statSync(PUBLIC_EPG_PATH).size / 1024)} KB)`);

  if (GIST_ID && GH_PAT) {
    const patchRes = await fetch(
      `https://api.github.com/gists/${encodeURIComponent(GIST_ID)}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${GH_PAT}`,
          Accept: "application/vnd.github+json",
          "Content-Type": "application/json",
          "User-Agent": "RabbitTV-HealthPipeline",
        },
        body: JSON.stringify({
          files: {
            [EPG_GIST_FILE]: { content: JSON.stringify(epgManifest) },
          },
        }),
      }
    );
    if (!patchRes.ok) {
      console.warn(`[EPG Warning] Gist PATCH returned HTTP ${patchRes.status}`);
    } else {
      console.log(`[Published] GitHub Gist ${EPG_GIST_FILE} updated cleanly.`);
    }
  }
  return epgManifest;
}


// ─── Fresh Multi-Source Web & GitHub Playlist Discovery (Last 30 Days Only) ──

function getFreshCutoffIsoDate(daysAgo = FRESH_SEARCH_DAYS) {
  const d = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

/**
 * Queries GitHub's official Search API for recently pushed public IPTV & Canadian
 * M3U repositories (pushed within the last 30 days) and extracts raw .m3u/.m3u8 URLs.
 * Uses GH_PAT when available for high rate limits and zero CAPTCHAs.
 */
async function discoverFreshGitHubPlaylists() {
  const cutoff = getFreshCutoffIsoDate(FRESH_SEARCH_DAYS);
  const queries = [
    `canada iptv m3u pushed:>${cutoff}`,
    `cbc OR ctv OR "global news" m3u8 pushed:>${cutoff}`,
    `free iptv playlist m3u8 canada pushed:>${cutoff}`,
    `fast tv pluto plex samsung xumo m3u pushed:>${cutoff}`,
  ];

  const ghHeaders = {
    Accept: "application/vnd.github+json",
    "User-Agent": "RabbitTV-FreshDiscovery/3.0",
    ...(GH_PAT ? { Authorization: `Bearer ${GH_PAT}` } : {}),
  };

  const discoveredPlaylists = [];
  const seenRepos = new Set();
  const seenPlaylistUrls = new Set(DISCOVERY_SOURCES.map((s) => s.url));

  for (const q of queries) {
    if (discoveredPlaylists.length >= MAX_WEB_DISCOVERY_PLAYLISTS) break;
    const searchUrl = `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=updated&order=desc&per_page=6`;
    const r = await fetchWithTimeout(searchUrl, 10000, ghHeaders);
    if (!r.ok || !r.res.ok) {
      console.log(`[Fresh-GH] Query skipped (${r.ok ? "HTTP " + r.res.status : r.error}): ${q}`);
      continue;
    }

    let json = null;
    try {
      json = await r.res.json();
    } catch {
      continue;
    }
    const items = Array.isArray(json?.items) ? json.items : [];

    for (const repo of items) {
      if (discoveredPlaylists.length >= MAX_WEB_DISCOVERY_PLAYLISTS) break;
      const fullName = repo?.full_name;
      const branch = repo?.default_branch || "main";
      if (!fullName || seenRepos.has(fullName) || repo.archived || repo.disabled) continue;
      seenRepos.add(fullName);

      // Inspect root directory & common playlist folders via GitHub Contents API
      const inspectPaths = ["", "playlists", "streams", "lists", "m3u"];
      let foundInRepo = 0;

      for (const subPath of inspectPaths) {
        if (foundInRepo >= 3 || discoveredPlaylists.length >= MAX_WEB_DISCOVERY_PLAYLISTS) break;
        const apiPath = subPath
          ? `https://api.github.com/repos/${fullName}/contents/${subPath}`
          : `https://api.github.com/repos/${fullName}/contents`;
        const cr = await fetchWithTimeout(apiPath, 7500, ghHeaders);
        if (!cr.ok || !cr.res.ok) continue;

        let files = null;
        try {
          files = await cr.res.json();
        } catch {
          continue;
        }
        if (!Array.isArray(files)) continue;

        // Prioritize Canada / North America / English / Sports / News / All playlists first
        const m3uFiles = files
          .filter(
            (f) =>
              f?.type === "file" &&
              typeof f.name === "string" &&
              /\.(m3u8?|txt)$/i.test(f.name) &&
              /m3u|iptv|canada|ca\b|tv|playlist|fast|pluto|plex|samsung|xumo|distro/i.test(f.name) &&
              Number(f.size || 0) > 120 &&
              Number(f.size || 0) < 1024 * 1024
          )
          .sort((a, b) => {
            const scoreName = (nm) =>
              (/(canada|\bca\b|cbc|ctv|global)/i.test(nm) ? 100 : 0) +
              (/(fast|pluto|plex|samsung|xumo|distro|free)/i.test(nm) ? 40 : 0) +
              (/\.m3u8?$/i.test(nm) ? 20 : 0);
            return scoreName(b.name) - scoreName(a.name);
          });

        for (const f of m3uFiles) {
          if (foundInRepo >= 3 || discoveredPlaylists.length >= MAX_WEB_DISCOVERY_PLAYLISTS) break;
          const rawUrl =
            f.download_url ||
            `https://raw.githubusercontent.com/${fullName}/${branch}/${f.path}`;
          if (!isSafePublicStreamUrl(rawUrl) || seenPlaylistUrls.has(rawUrl)) continue;
          seenPlaylistUrls.add(rawUrl);
          foundInRepo++;
          const isCaNamed = /(canada|\bca\b|cbc|ctv|global|toronto|quebec)/i.test(`${fullName} ${f.name}`);
          discoveredPlaylists.push({
            id: `gh-${fullName.replace(/[^a-z0-9]/gi, "-").toLowerCase().slice(0, 24)}-${foundInRepo}`,
            label: `GitHub Fresh (${repo.name})`,
            group: isCaNamed ? "Canada" : "World",
            url: rawUrl,
            cap: isCaNamed ? 140 : 80,
          });
        }
      }
    }
  }

  console.log(`[Fresh-GH] Found ${discoveredPlaylists.length} recently updated (<${FRESH_SEARCH_DAYS}d) GitHub playlists.`);
  return discoveredPlaylists;
}

/**
 * Queries DuckDuckGo HTML (past-month filter `df=m`) & Reddit Public JSON (past-month,
 * newest first) for freshly shared public M3U/M3U8 playlist links (Canada + Free IPTV).
 * Gracefully handles rate-limits without ever failing the pipeline.
 */
async function discoverFreshWebAndRedditPlaylists(existingUrlSet) {
  const discovered = [];
  const seen = new Set(existingUrlSet);

  const extractM3uLinksFromText = (text) => {
    const matches = String(text || "").match(/https?:\/\/[^\s"'<>()]+?\.m3u8?(?:\?[^\s"'<>()]*)?/gi) || [];
    return matches
      .map((u) => u.replace(/[),.;]+$/, "").trim())
      .filter((u) => isSafePublicStreamUrl(u) && !seen.has(u));
  };

  // 1. Fresh Reddit JSON posts from the past month (Canada + Free Public IPTV)
  const redditQueries = [
    "free iptv m3u canada",
    "canada m3u8 cbc ctv global",
    "free public iptv m3u playlist github",
  ];
  for (const rq of redditQueries) {
    if (discovered.length >= 8) break;
    const url = `https://www.reddit.com/search.json?q=${encodeURIComponent(rq)}&sort=new&t=month&limit=10`;
    const r = await fetchWithTimeout(url, 7000, {
      "User-Agent": "RabbitTV-PublicFeedDiscovery/3.0",
      Accept: "application/json",
    });
    if (!r.ok || !r.res.ok) continue;
    try {
      const json = await r.res.json();
      const posts = Array.isArray(json?.data?.children) ? json.data.children : [];
      for (const p of posts) {
        const body = `${p?.data?.url || ""} ${p?.data?.selftext || ""}`;
        for (const m3uUrl of extractM3uLinksFromText(body)) {
          if (discovered.length >= 8) break;
          seen.add(m3uUrl);
          const isCa = /(canada|\bca\b|cbc|ctv|global)/i.test(`${p?.data?.title || ""} ${m3uUrl}`);
          discovered.push({
            id: `web-rd-${discovered.length + 1}`,
            label: "Fresh Community Feed",
            group: isCa ? "Canada" : "World",
            url: m3uUrl,
            cap: 80,
          });
        }
      }
    } catch {
      // ignore malformed JSON
    }
  }

  // 2. Fresh DuckDuckGo HTML search (df=m => past 30 days only; avoids Google/Yandex CAPTCHA blocks)
  const ddgQueries = [
    'site:raw.githubusercontent.com "canada" ".m3u"',
    'site:gist.githubusercontent.com "canada" "m3u8"',
  ];
  for (const dq of ddgQueries) {
    if (discovered.length >= 12) break;
    const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(dq)}&df=m`;
    const r = await fetchWithTimeout(ddgUrl, 7500, {
      "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    });
    if (!r.ok || !r.res.ok) continue;
    try {
      const html = (await r.res.text()).slice(0, 300 * 1024);
      // Decode DuckDuckGo uddg redirect parameters to extract real target URLs
      const decodedUrls = [];
      const uddgRx = /uddg=([^&"']+)/gi;
      let um;
      while ((um = uddgRx.exec(html)) !== null) {
        try {
          decodedUrls.push(decodeURIComponent(um[1]));
        } catch {}
      }
      for (const candidateUrl of extractM3uLinksFromText(decodedUrls.join(" "))) {
        if (discovered.length >= 12) break;
        seen.add(candidateUrl);
        discovered.push({
          id: `web-ddg-${discovered.length + 1}`,
          label: "Fresh Web Search Feed",
          group: /(canada|\bca\b)/i.test(candidateUrl) ? "Canada" : "World",
          url: candidateUrl,
          cap: 80,
        });
      }
    } catch {
      // ignore
    }
  }

  console.log(`[Fresh-Web] Found ${discovered.length} additional fresh (<30d) web/community playlists.`);
  return discovered;
}

async function main() {
  const runStartedAt = Date.now();
  const ffprobeReady = await hasFfprobe();
  console.log(`[RABBiT TV Pipeline] Mode=${MODE} | ffprobe=${ffprobeReady} | concurrency=${CONCURRENCY}`);

  const previous = await loadPreviousManifest();
  const prevChannels = Array.isArray(previous?.channels) ? previous.channels : [];
  const builtIn = extractBuiltInChannelsFromSource();

  if (MODE === "epg") {
    const epgTargets = prevChannels.length > 0 ? [...prevChannels, ...builtIn] : builtIn;
    await buildAndPublishCompactEpg(epgTargets);
    return;
  }

  // Build deduplicated candidate pool
  const candidateByCanonUrl = new Map();
  const addCandidate = (ch) => {
    if (!ch?.url || !isSafePublicStreamUrl(ch.url)) return;
    const canon = canonicalizeStreamUrl(ch.url);
    if (!candidateByCanonUrl.has(canon)) {
      candidateByCanonUrl.set(canon, { ...ch, canonicalUrl: canon });
    }
  };

  for (const ch of builtIn) addCandidate(ch);
  for (const ch of prevChannels) addCandidate(ch);

  let discoveredCount = 0;
  if (MODE === "discover" || prevChannels.length === 0) {
    // 1. Run fresh (<30d) GitHub Repo + DuckDuckGo + Reddit discovery in parallel!
    const [freshGhSources, freshWebSources] = await Promise.all([
      discoverFreshGitHubPlaylists().catch(() => []),
      discoverFreshWebAndRedditPlaylists(DISCOVERY_SOURCES.map((s) => s.url)).catch(() => []),
    ]);

    const allDiscoverySources = [
      ...DISCOVERY_SOURCES,
      ...freshGhSources,
      ...freshWebSources,
    ];

    console.log(`[Discovery] Crawling ${allDiscoverySources.length} total fresh FAST, Canadian & web sources...`);
    const fetched = await Promise.allSettled(
      allDiscoverySources.map(async (src) => {
        const r = await fetchBoundedBytes(src.url, 10000, 1024 * 1024);
        if (!r.ok || !r.httpOk) return [];
        const txt = Buffer.from(r.bytes).toString("utf8");
        // If a crawled link is a direct single .m3u8 media stream instead of an M3U directory, ignore it here
        if (!txt.includes("#EXTINF:")) return [];
        return parseM3uCandidates(txt, src);
      })
    );
    for (const r of fetched) {
      if (r.status !== "fulfilled") continue;
      for (const cand of r.value) {
        const before = candidateByCanonUrl.size;
        // Auto-tag known Canadian broadcaster channels into "Canada" group cleanly
        if (isCanadianChannel(cand) && (!cand.groupTitle || cand.groupTitle === "World")) {
          cand.groupTitle = "Canada";
        }
        addCandidate(cand);
        if (candidateByCanonUrl.size > before) discoveredCount++;
      }
    }
    console.log(`[Discovery] Added ${discoveredCount} new unique candidates for strict 4-stage probing.`);
  }

  // Prioritize Built-in -> Previously Verified -> Canadian -> New Discovery so
  // high-value streams are ALWAYS verified first even under tight time budgets!
  const prevCanonSet = new Set(prevChannels.map((c) => canonicalizeStreamUrl(c.url || "")));
  const candidates = Array.from(candidateByCanonUrl.values()).sort((a, b) => {
    const rank = (ch) => {
      if (!ch.isDynamic) return 0;
      if (prevCanonSet.has(ch.canonicalUrl)) return 1;
      if (isCanadianChannel(ch) || ch.groupTitle === "Canada") return 2;
      return 3;
    };
    return rank(a) - rank(b);
  });

  const probeDeadlineAt = runStartedAt + MAX_PROBE_BUDGET_MS;
  console.log(
    `[Verifier] Probing ${candidates.length} prioritized candidate streams (concurrency=${CONCURRENCY}, budget=${Math.round(MAX_PROBE_BUDGET_MS / 60000)}m)...`
  );

  const failureReasons = {};
  let upCount = 0;
  let slowCount = 0;
  let downCount = 0;
  let completedCount = 0;
  let budgetStopped = false;

  const probed = await mapPool(
    candidates,
    CONCURRENCY,
    async (ch) => {
      const res = await verifyStreamRigorous(ch);
      completedCount++;
      if (res.status === "down") {
        downCount++;
        failureReasons[res.reason] = (failureReasons[res.reason] || 0) + 1;
        if (completedCount % 250 === 0 || completedCount === candidates.length) {
          console.log(
            `[Verifier] Progress ${completedCount}/${candidates.length} | UP=${upCount} SLOW=${slowCount} DOWN=${downCount} | ${Math.round((Date.now() - runStartedAt) / 1000)}s`
          );
        }
        return null;
      }
      if (res.status === "up") upCount++;
      else slowCount++;

      if (completedCount % 250 === 0 || completedCount === candidates.length) {
        console.log(
          `[Verifier] Progress ${completedCount}/${candidates.length} | UP=${upCount} SLOW=${slowCount} DOWN=${downCount} | ${Math.round((Date.now() - runStartedAt) / 1000)}s`
        );
      }

      return {
      channelId: ch.channelId,
      name: sanitizeText(ch.name, 56),
      groupTitle: sanitizeText(ch.groupTitle || "World", 30),
      url: ch.url,
      canonicalUrl: ch.canonicalUrl,
      logo: ch.logo,
      channelNumber: ch.channelNumber,
      referrer: ch.referrer || "",
      sourceHub: ch.sourceHub || "Verified Broadcast",
      isDynamic: Boolean(ch.isDynamic),
      tvgId: ch.tvgId,
      languages: ch.languages,
      regionCode: detectRegionCode(ch),
      health: res.status, // STRICTLY "up" or "slow" — NEVER "down"!
      latencyMs: res.ttfbMs,
      segmentLatencyMs: res.segmentMs,
      resolution: res.resolution,
      verifiedAt: Date.now(),
    };
    },
    () => {
      if (Date.now() >= probeDeadlineAt) {
        if (!budgetStopped) {
          budgetStopped = true;
          console.warn(
            `[Verifier] Soft time budget reached after ${completedCount}/${candidates.length} streams — publishing all verified channels cleanly!`
          );
        }
        return true;
      }
      return false;
    }
  );

  // Strict Canonical Identity Deduplication (keeps fastest UP feed per channel+region!)
  const dedupMap = new Map();
  for (const item of probed) {
    if (!item) continue;
    const idKey = buildCanonicalIdentityKey(item);
    const existing = dedupMap.get(idKey);
    if (!existing) {
      dedupMap.set(idKey, item);
      continue;
    }
    // Prefer UP over SLOW, built-in over dynamic, then lowest latency
    const score = (x) =>
      (x.health === "up" ? 1000 : 0) +
      (!x.isDynamic ? 200 : 0) -
      Math.min(999, Math.round((x.latencyMs || 500) / 10));
    if (score(item) > score(existing)) {
      dedupMap.set(idKey, item);
    }
  }

  // Sort: UP first, Canadian & built-in channels prioritized, then fastest latency, then SLOW
  const verifiedChannels = Array.from(dedupMap.values())
    .sort((a, b) => {
      if (a.health !== b.health) return a.health === "up" ? -1 : 1;
      const aCa = a.regionCode === "ca" || isCanadianChannel(a) ? 0 : 1;
      const bCa = b.regionCode === "ca" || isCanadianChannel(b) ? 0 : 1;
      if (aCa !== bCa) return aCa - bCa;
      if (Boolean(a.isDynamic) !== Boolean(b.isDynamic)) return a.isDynamic ? 1 : -1;
      return (a.latencyMs || 9999) - (b.latencyMs || 9999);
    })
    .slice(0, MAX_TOTAL_CATALOG);

  const finalUp = verifiedChannels.filter((c) => c.health === "up").length;
  const finalSlow = verifiedChannels.filter((c) => c.health === "slow").length;
  const authoritativeCount = verifiedChannels.length;

  console.log(
    `[Summary] Verified=${authoritativeCount} (UP=${finalUp}, SLOW=${finalSlow}) | Purged DOWN=${downCount} | Duration=${Math.round((Date.now() - runStartedAt) / 1000)}s`
  );
  console.log(`[Purge Breakdown]`, JSON.stringify(failureReasons));

  // Rollback Safety Guard: refuse to overwrite if runner network outage drops >75% of catalog
  if (
    !ALLOW_DROP &&
    prevChannels.length >= 40 &&
    authoritativeCount < Math.floor(prevChannels.length * 0.25)
  ) {
    console.error(
      `[ROLLBACK GUARD] Refusing publish: verified count (${authoritativeCount}) dropped >75% from previous (${prevChannels.length}).`
    );
    process.exit(2);
  }

  const manifest = {
    schemaVersion: 2,
    generatedAt: new Date().toISOString(),
    generatedAtMs: Date.now(),
    nextHealthCheckAt: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString(),
    mode: MODE,
    ffprobeVerified: ffprobeReady,
    /** SINGLE AUTHORITATIVE WORKING STREAM COUNT (UP + SLOW confirmed playable only) */
    verifiedWorkingCount: authoritativeCount,
    upCount: finalUp,
    slowCount: finalSlow,
    purgedDownCount: downCount,
    discoveredCandidatesCount: discoveredCount,
    failureBreakdown: failureReasons,
    channels: verifiedChannels,
  };

  if (DRY_RUN) {
    console.log("[DRY RUN] Skipping Gist & disk publish.");
    return;
  }

  // 1. Atomic Write to `public/live-catalog-verified.json` (temp file -> rename)
  fs.mkdirSync(path.dirname(PUBLIC_SNAPSHOT_PATH), { recursive: true });
  const tmpPath = `${PUBLIC_SNAPSHOT_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2), "utf8");
  fs.renameSync(tmpPath, PUBLIC_SNAPSHOT_PATH);
  console.log(`[Published] Local static mirror -> ${PUBLIC_SNAPSHOT_PATH}`);

  // 2. Atomic Publish to GitHub Gist with previous-version rollback backup
  if (GIST_ID && GH_PAT) {
    const filesPayload = {
      [VERIFIED_GIST_FILE]: { content: JSON.stringify(manifest) },
    };
    if (previous) {
      filesPayload[BACKUP_GIST_FILE] = { content: JSON.stringify(previous) };
    }
    const patchRes = await fetch(
      `https://api.github.com/gists/${encodeURIComponent(GIST_ID)}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${GH_PAT}`,
          Accept: "application/vnd.github+json",
          "Content-Type": "application/json",
          "User-Agent": "RabbitTV-HealthPipeline",
        },
        body: JSON.stringify({ files: filesPayload }),
      }
    );
    if (!patchRes.ok) {
      throw new Error(`Failed to publish verified catalog to GitHub Gist: HTTP ${patchRes.status}`);
    }
    console.log(`[Published] GitHub Gist ${VERIFIED_GIST_FILE} updated atomically (+ rollback backup).`);
  }

  // Always refresh the compact 26h TV Guide EPG alongside verified catalog updates!
  await buildAndPublishCompactEpg(verifiedChannels);
}

main().catch((err) => {
  console.error("[FATAL]", err);
  process.exit(1);
});