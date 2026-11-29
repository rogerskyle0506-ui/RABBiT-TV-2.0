// src/lib/stream-status.ts
/**
 * ============================================================================
 * UNIVERSAL COMMUNITY STREAM HEALTH & RECOVERY TRACKER (stream-status.ts)
 * ============================================================================
 * Works across EVERY player and EVERY stream in RABBiT TV:
 *  - Live TV Channels (built-in, dynamic 24h scraped, and custom M3U)
 *  - Live Sports Matchups & Individual Mirror Servers
 *  - Movies & TV Episodes (and per-server embed sources)
 *
 * 100% GitHub-Gist backed (`stream_status.json`) via `gist-client.ts` with:
 *  - ETag conditional GET caching (zero rate-limit burn on 304)
 *  - Serialized atomic read-modify-write transactions
 *  - Local cache for instant zero-flicker overlays when a player opens
 *  - 12-hour check-back guidance when reported down
 *  - Full "Recovered / Working Again" state when a user confirms it works
 *    after a previous down report
 */

import {
  isGistConfigured,
  readGistJsonFile,
  patchGistFilesSerialized,
  runSerializedGistTransaction,
} from "@/lib/gist-client";
import { purgeOldTmdbCaches } from "@/lib/settings";

export const STREAM_STATUS_UPDATED_EVENT = "rabtv_stream_status_updated";
export const STREAM_CHECK_BACK_HOURS = 12;

const GIST_STATUS_FILENAME = "stream_status.json";
const LOCAL_CACHE_KEY = "rabtv_cache_stream_status_v1";
const VOTE_COOLDOWN_KEY = "rabtv_stream_vote_cooldown_v1";
const VOTE_COOLDOWN_MS = 60 * 1000; // 60s per stream anti-spam guard
const MAX_STORED_RECORDS = 600;
const STATUS_MAX_AGE_MS = 30 * 1000;

export type StreamMediaKind = "livetv" | "sport" | "movie" | "tv";
export type CommunityStreamState = "working" | "down" | "recovered";

export interface StreamStatusRecord {
  mediaKey: string;
  mediaKind: StreamMediaKind;
  title: string;
  serverLabel?: string;
  status: CommunityStreamState;
  reportedDownAt?: string;
  reportedDownBy?: string;
  downCount: number;
  reportedWorkingAt?: string;
  reportedWorkingBy?: string;
  workingCount: number;
  hadPreviousIssue: boolean;
  updatedAt: string;
}

export type StreamStatusMap = Record<string, StreamStatusRecord>;

let memoryMap: StreamStatusMap | null = null;
let lastFetchedAt = 0;

function sanitizeLabel(raw: string | undefined | null, maxLen = 80): string {
  return String(raw || "")
    .replace(/[\u200B-\u200D\uFEFF\x00-\x1F\x7F<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function getCurrentReporterName(): string {
  if (typeof window === "undefined") return "Viewer";
  const saved = localStorage.getItem("rabtv_profile_name");
  return sanitizeLabel(saved, 24) || "Viewer";
}

function loadLocalStatusMap(): StreamStatusMap {
  if (memoryMap) return memoryMap;
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) {
      memoryMap = {};
      return memoryMap;
    }
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      memoryMap = parsed as StreamStatusMap;
      return memoryMap;
    }
  } catch {
    // ignore corrupt cache
  }
  memoryMap = {};
  return memoryMap;
}

function saveLocalStatusMap(map: StreamStatusMap): void {
  memoryMap = map;
  if (typeof window === "undefined") return;
  const serialized = JSON.stringify(map);
  try {
    localStorage.setItem(LOCAL_CACHE_KEY, serialized);
  } catch {
    try {
      purgeOldTmdbCaches();
      localStorage.setItem(LOCAL_CACHE_KEY, serialized);
    } catch {
      // ignore
    }
  }
}

function normalizeRecordMap(raw: unknown): StreamStatusMap {
  const out: StreamStatusMap = {};
  if (!raw || typeof raw !== "object") return out;

  const entries: Array<[string, any]> = Array.isArray(raw)
    ? raw.map((item: any) => [String(item?.mediaKey || ""), item])
    : Object.entries(raw as Record<string, any>);

  for (const [key, item] of entries) {
    if (!key || !item || typeof item !== "object") continue;
    const cleanKey = sanitizeLabel(key, 140);
    if (!cleanKey) continue;
    const status: CommunityStreamState =
      item.status === "down"
        ? "down"
        : item.status === "recovered"
          ? "recovered"
          : "working";
    const kind: StreamMediaKind =
      item.mediaKind === "livetv" ||
      item.mediaKind === "sport" ||
      item.mediaKind === "movie" ||
      item.mediaKind === "tv"
        ? item.mediaKind
        : "livetv";

    out[cleanKey] = {
      mediaKey: cleanKey,
      mediaKind: kind,
      title: sanitizeLabel(item.title, 80) || "Stream",
      serverLabel: item.serverLabel ? sanitizeLabel(item.serverLabel, 40) : undefined,
      status,
      reportedDownAt:
        typeof item.reportedDownAt === "string" ? item.reportedDownAt : undefined,
      reportedDownBy: item.reportedDownBy
        ? sanitizeLabel(item.reportedDownBy, 24)
        : undefined,
      downCount: Math.max(0, Number(item.downCount) || 0),
      reportedWorkingAt:
        typeof item.reportedWorkingAt === "string"
          ? item.reportedWorkingAt
          : undefined,
      reportedWorkingBy: item.reportedWorkingBy
        ? sanitizeLabel(item.reportedWorkingBy, 24)
        : undefined,
      workingCount: Math.max(0, Number(item.workingCount) || 0),
      hadPreviousIssue: Boolean(item.hadPreviousIssue || item.reportedDownAt),
      updatedAt:
        typeof item.updatedAt === "string" && item.updatedAt
          ? item.updatedAt
          : new Date().toISOString(),
    };
  }
  return out;
}

function pruneStatusMap(map: StreamStatusMap): StreamStatusMap {
  const entries = Object.entries(map);
  if (entries.length <= MAX_STORED_RECORDS) return map;
  entries.sort((a, b) => {
    const ta = Date.parse(a[1]?.updatedAt || "") || 0;
    const tb = Date.parse(b[1]?.updatedAt || "") || 0;
    return tb - ta;
  });
  return Object.fromEntries(entries.slice(0, MAX_STORED_RECORDS));
}

function checkVoteCooldown(mediaKey: string): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = localStorage.getItem(VOTE_COOLDOWN_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    const last = Number(parsed[mediaKey] || 0);
    const remaining = VOTE_COOLDOWN_MS - (Date.now() - last);
    return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
  } catch {
    return 0;
  }
}

function recordVoteCooldown(mediaKey: string): void {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(VOTE_COOLDOWN_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    const now = Date.now();
    const pruned: Record<string, number> = {};
    for (const [k, ts] of Object.entries(parsed)) {
      if (now - ts < VOTE_COOLDOWN_MS * 10) pruned[k] = ts;
    }
    pruned[mediaKey] = now;
    localStorage.setItem(VOTE_COOLDOWN_KEY, JSON.stringify(pruned));
  } catch {
    // ignore
  }
}

/**
 * Deterministic key builder so every player across the app shares exact status keys.
 */
export function buildStreamStatusKey(params: {
  mediaKind: StreamMediaKind;
  id: string;
  season?: number | string;
  episode?: number | string;
  serverId?: string;
}): string {
  const cleanId = sanitizeLabel(params.id, 80)
    .toLowerCase()
    .replace(/[^a-z0-9:_-]/g, "_");
  const parts = [params.mediaKind, cleanId];
  if (params.mediaKind === "tv" && params.season && params.episode) {
    parts.push(`s${params.season}e${params.episode}`);
  }
  if (params.serverId) {
    const cleanSrv = sanitizeLabel(params.serverId, 32)
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "_");
    if (cleanSrv) parts.push(`srv_${cleanSrv}`);
  }
  return parts.join(":");
}

export function formatStreamStatusDate(iso: string | undefined): string {
  if (!iso) return "recently";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "recently";
  return new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatStreamStatusDateTime(iso: string | undefined): string {
  if (!iso) return "recently";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "recently";
  const d = new Date(ms);
  return `${d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  })} at ${d.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  })}`;
}

export function getTwelveHourCheckBackLabel(reportedDownAt?: string): string {
  if (!reportedDownAt) return "in 12 hours";
  const ms = Date.parse(reportedDownAt);
  if (Number.isNaN(ms)) return "in 12 hours";
  const targetMs = ms + STREAM_CHECK_BACK_HOURS * 60 * 60 * 1000;
  const remainingMs = targetMs - Date.now();
  if (remainingMs <= 0) {
    return "now (12+ hours have passed — please test & mark if working!)";
  }
  const hrs = Math.ceil(remainingMs / (60 * 60 * 1000));
  return hrs <= 1
    ? "in about 1 hour (12-hour window)"
    : `in ${hrs} hours (check back 12 hours after report)`;
}

/**
 * Instant synchronous lookup from local/memory cache (zero UI lag).
 */
export function getCachedStreamStatus(
  mediaKey: string,
  fallbackBaseKey?: string
): StreamStatusRecord | null {
  const map = loadLocalStatusMap();
  return (
    map[mediaKey] ||
    (fallbackBaseKey ? map[fallbackBaseKey] : null) ||
    null
  );
}

/**
 * Fetches the global community stream status registry from your private Gist
 * using ETag conditional caching (`304 Not Modified` = 0 rate-limit cost).
 */
export async function fetchStreamStatusMap(
  force = false
): Promise<StreamStatusMap> {
  const local = loadLocalStatusMap();
  if (!force && lastFetchedAt > 0 && Date.now() - lastFetchedAt < STATUS_MAX_AGE_MS) {
    return local;
  }
  if (!isGistConfigured()) return local;

  try {
    const raw = await readGistJsonFile<Record<string, unknown>>(
      GIST_STATUS_FILENAME,
      {},
      { force, maxAgeMs: force ? 0 : STATUS_MAX_AGE_MS, timeoutMs: 8000 }
    );
    const normalized = normalizeRecordMap(raw);
    lastFetchedAt = Date.now();
    saveLocalStatusMap(normalized);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(STREAM_STATUS_UPDATED_EVENT));
    }
    return normalized;
  } catch {
    return local;
  }
}

/**
 * Reports a stream/media item as DOWN globally on GitHub Gist.
 */
export async function reportStreamDown(params: {
  mediaKey: string;
  mediaKind: StreamMediaKind;
  title: string;
  serverLabel?: string;
}): Promise<{ ok: boolean; record?: StreamStatusRecord; errorMsg?: string }> {
  const cleanKey = sanitizeLabel(params.mediaKey, 140);
  if (!cleanKey) return { ok: false, errorMsg: "Missing stream identifier." };

  const waitSec = checkVoteCooldown(cleanKey);
  if (waitSec > 0) {
    return {
      ok: false,
      errorMsg: `Please wait ${waitSec}s before updating this stream again.`,
    };
  }

  const reporter = getCurrentReporterName();
  const nowIso = new Date().toISOString();

  const applyMutation = (currentMap: StreamStatusMap): StreamStatusRecord => {
    const prev = currentMap[cleanKey];
    const nextRecord: StreamStatusRecord = {
      mediaKey: cleanKey,
      mediaKind: params.mediaKind,
      title: sanitizeLabel(params.title, 80) || prev?.title || "Stream",
      serverLabel: params.serverLabel
        ? sanitizeLabel(params.serverLabel, 40)
        : prev?.serverLabel,
      status: "down",
      // Preserve earliest continuous down date if already down; otherwise set today
      reportedDownAt:
        prev?.status === "down" && prev.reportedDownAt
          ? prev.reportedDownAt
          : nowIso,
      reportedDownBy: reporter,
      downCount: (prev?.downCount || 0) + 1,
      reportedWorkingAt: prev?.reportedWorkingAt,
      reportedWorkingBy: prev?.reportedWorkingBy,
      workingCount: prev?.workingCount || 0,
      hadPreviousIssue: true,
      updatedAt: nowIso,
    };
    currentMap[cleanKey] = nextRecord;
    return nextRecord;
  };

  if (!isGistConfigured()) {
    const local = { ...loadLocalStatusMap() };
    const rec = applyMutation(local);
    saveLocalStatusMap(pruneStatusMap(local));
    recordVoteCooldown(cleanKey);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(STREAM_STATUS_UPDATED_EVENT));
    }
    return { ok: true, record: rec };
  }

  return runSerializedGistTransaction(async () => {
    try {
      const remoteRaw = await readGistJsonFile<Record<string, unknown>>(
        GIST_STATUS_FILENAME,
        {},
        { force: true }
      );
      const map = normalizeRecordMap(remoteRaw);
      const rec = applyMutation(map);
      const pruned = pruneStatusMap(map);

      const saved = await patchGistFilesSerialized({
        [GIST_STATUS_FILENAME]: { content: JSON.stringify(pruned, null, 2) },
      });

      saveLocalStatusMap(pruned);
      recordVoteCooldown(cleanKey);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event(STREAM_STATUS_UPDATED_EVENT));
      }

      if (!saved) {
        return {
          ok: true,
          record: rec,
          errorMsg: "Saved locally (Gist busy — will sync shortly).",
        };
      }
      return { ok: true, record: rec };
    } catch {
      return {
        ok: false,
        errorMsg: "Could not report stream status right now.",
      };
    }
  });
}

/**
 * Reports a stream/media item as WORKING globally on GitHub Gist.
 * If it was previously reported down, sets status to `"recovered"` so viewers
 * see the clear recovery notice with the exact date it was reported working again.
 */
export async function reportStreamWorking(params: {
  mediaKey: string;
  mediaKind: StreamMediaKind;
  title: string;
  serverLabel?: string;
}): Promise<{ ok: boolean; record?: StreamStatusRecord; errorMsg?: string }> {
  const cleanKey = sanitizeLabel(params.mediaKey, 140);
  if (!cleanKey) return { ok: false, errorMsg: "Missing stream identifier." };

  const waitSec = checkVoteCooldown(cleanKey);
  if (waitSec > 0) {
    return {
      ok: false,
      errorMsg: `Please wait ${waitSec}s before updating this stream again.`,
    };
  }

  const reporter = getCurrentReporterName();
  const nowIso = new Date().toISOString();

  const applyMutation = (currentMap: StreamStatusMap): StreamStatusRecord => {
    const prev = currentMap[cleanKey];
    const hadIssue = Boolean(
      prev && (prev.status === "down" || prev.hadPreviousIssue || prev.reportedDownAt)
    );
    const nextRecord: StreamStatusRecord = {
      mediaKey: cleanKey,
      mediaKind: params.mediaKind,
      title: sanitizeLabel(params.title, 80) || prev?.title || "Stream",
      serverLabel: params.serverLabel
        ? sanitizeLabel(params.serverLabel, 40)
        : prev?.serverLabel,
      status: hadIssue ? "recovered" : "working",
      reportedDownAt: prev?.reportedDownAt,
      reportedDownBy: prev?.reportedDownBy,
      downCount: prev?.downCount || 0,
      reportedWorkingAt: nowIso,
      reportedWorkingBy: reporter,
      workingCount: (prev?.workingCount || 0) + 1,
      hadPreviousIssue: hadIssue,
      updatedAt: nowIso,
    };
    currentMap[cleanKey] = nextRecord;
    return nextRecord;
  };

  if (!isGistConfigured()) {
    const local = { ...loadLocalStatusMap() };
    const rec = applyMutation(local);
    saveLocalStatusMap(pruneStatusMap(local));
    recordVoteCooldown(cleanKey);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(STREAM_STATUS_UPDATED_EVENT));
    }
    return { ok: true, record: rec };
  }

  return runSerializedGistTransaction(async () => {
    try {
      const remoteRaw = await readGistJsonFile<Record<string, unknown>>(
        GIST_STATUS_FILENAME,
        {},
        { force: true }
      );
      const map = normalizeRecordMap(remoteRaw);
      const rec = applyMutation(map);
      const pruned = pruneStatusMap(map);

      const saved = await patchGistFilesSerialized({
        [GIST_STATUS_FILENAME]: { content: JSON.stringify(pruned, null, 2) },
      });

      saveLocalStatusMap(pruned);
      recordVoteCooldown(cleanKey);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event(STREAM_STATUS_UPDATED_EVENT));
      }

      if (!saved) {
        return {
          ok: true,
          record: rec,
          errorMsg: "Saved locally (Gist busy — will sync shortly).",
        };
      }
      return { ok: true, record: rec };
    } catch {
      return {
        ok: false,
        errorMsg: "Could not save working status right now.",
      };
    }
  });
}
