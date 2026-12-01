// src/lib/cloud-profile-sync.ts
/**
 * ============================================================================
 * RABBiT TV — SEAMLESS CROSS-DEVICE CLOUD PROFILE, THEME, FAVORITES &
 * WATCH HISTORY SYNC ENGINE (100% GitHub Gist-Backed, AES-256-GCM Encrypted)
 * ============================================================================
 * Automatically syncs every user modification between Android APK (Projector,
 * Phone, Fire TV, Android TV) and Web App (PC, Xbox, PlayStation, iPhone):
 *   • Profile picture / mascot badge, greeting style, age, display name
 *   • Themes, card sizes, poster shapes/styles/layouts, glow, holiday overlay
 *   • Favorites, My List, Custom Watchlist Shelves, Pinned Live TV Channels
 *   • Watch History, Continue Watching & Video/TV Resume Progress
 *   • Background Radio station & volume, Global Feed, Subtitles, Accessibility
 *   • Referral code binding, Payout method/info, Chat DM privacy & blocklist
 *
 * Security & Architecture:
 *   - Zero external servers or domains: stores an AES-256-GCM encrypted vault
 *     file (`account_cloud_sync.json`) inside your private GitHub Gist.
 *   - Strictly NEVER syncs device locks, web sessions, APK activation/admin
 *     flags, RAM hardware profiles, or TMDB caches.
 *   - Per-key timestamps + intelligent Watch History & Favorites merging so
 *     watching a movie on Projector and another on Web preserves BOTH!
 *   - Transparent `Storage.prototype` mutation hook automatically detects ANY
 *     write on any page (details, player, live-tv, sidebar, history) without
 *     modifying 20+ route files, with smart debouncing & ETag caching.
 */

import { getOrCreateDeviceId, applyAllSettingsToDocument } from "./settings";
import { getCurrentWebSession } from "./web-auth-client";
import { isNativeAndroidApp, detectWebPlatformLabel } from "./web-device-crypto";
import { MASCOT_UPDATED_EVENT } from "./mascots";
import { PROFILES_UPDATED_EVENT } from "./profiles";

export const CLOUD_SYNC_UPDATED_EVENT = "rabtv_cloud_sync_updated";

const SYNC_GIST_FILE = "account_cloud_sync.json";
const CUSTOM_HANDLE_KEY = "rabtv_cloud_sync_handle_v1";
const KEY_TIMESTAMPS_STORE_KEY = "rabtv_cloud_sync_key_ts_v1";
const SYNC_META_STORE_KEY = "rabtv_cloud_sync_meta_v1";

const NORMAL_DEBOUNCE_MS = 3_500;
const PLAYBACK_DEBOUNCE_MS = 12_000;
const HEARTBEAT_PULL_MS = 90_000;
const MAX_VALUE_CHARS = 95_000; // Per-key safety cap
const MAX_HISTORY_ITEMS = 240;

export interface CloudSyncAccountSnapshot {
  accountKey: string;
  displayName: string;
  updatedAt: number;
  lastDeviceId: string;
  lastPlatform: string;
  /** Synced localStorage key -> serialized string value */
  values: Record<string, string>;
  /** Per-key last-modified epoch ms for conflict-free field-level LWW merge */
  keyTimestamps: Record<string, number>;
}

interface CloudSyncVaultSchema {
  v: 1;
  updatedAt: number;
  accounts: Record<string, CloudSyncAccountSnapshot>;
}

export interface CloudSyncStatus {
  enabled: boolean;
  accountKey: string;
  state: "idle" | "syncing" | "synced" | "error";
  lastSyncedAt: number;
  lastDirection: "pull" | "push" | "merged" | null;
  syncedKeyCount: number;
  lastPlatform?: string;
  error?: string;
}

const te = new TextEncoder();
const td = new TextDecoder();

let isApplyingRemote = false;
let storageHookInstalled = false;
let syncInitialized = false;
let debounceTimer: number | null = null;
let heartbeatTimer: number | null = null;
let syncInFlight: Promise<CloudSyncStatus> | null = null;
let pendingDirty = false;
let cachedEtag: string | null = null;
let cachedVault: CloudSyncVaultSchema | null = null;
let cachedFetchedAt = 0;

let currentStatus: CloudSyncStatus = {
  enabled: false,
  accountKey: "",
  state: "idle",
  lastSyncedAt: 0,
  lastDirection: null,
  syncedKeyCount: 0,
};

// ─── Key Classification (What Syncs vs What Stays Strictly Device-Local) ─────

const EXACT_LOCAL_ONLY_KEYS = new Set<string>([
  "rabtv_device_id",
  "rabtv_access_status",
  "rabtv_trial_start_timestamp",
  "rabtv_is_admin",
  "rabtv_disclaimer_accepted_v1",
  "rabtv_web_gh_session_v2",
  "rabtv_web_device_token_v1",
  "rabtv_web_device_token_v2",
  "rabtv_startup_tab_applied",
  "rabtv_heart_dance_default_v2",
  "rabtv_ram_mode",
  "rabtv_tv_overscan",
  "rabtv_data_saver",
  "rabtv_helpful_mouse",
  CUSTOM_HANDLE_KEY,
  KEY_TIMESTAMPS_STORE_KEY,
  SYNC_META_STORE_KEY,
]);

const LOCAL_ONLY_SUBSTRINGS = [
  "cache",
  "tmdb",
  "etag",
  "token",
  "session",
  "device_id",
  "tos_",
  "walkthrough",
  "tour_",
  "last_notified",
  "last_admin_msg",
  "last_report",
  "pin_lockout",
  "pin_fail",
  "mod_strikes",
  "mod_cooldown",
  "cloud_sync",
  "trial_",
  "admin_bg_",
  "update_dismiss",
  "sleep_timer",
];

// Additional non-`rabtv_` keys commonly used for watch history / favorites / resume
const EXTRA_SYNCABLE_EXACT_KEYS = new Set<string>([
  "watchHistory",
  "watch_history",
  "continueWatching",
  "continue_watching",
  "myList",
  "my_list",
  "favorites",
  "watchlist",
  "customShelves",
  "custom_shelves",
  "favoriteChannels",
  "favorite_channels",
]);

function isSyncableStorageKey(key: string): boolean {
  if (!key || typeof key !== "string") return false;
  if (EXACT_LOCAL_ONLY_KEYS.has(key)) return false;

  const lower = key.toLowerCase();
  for (const sub of LOCAL_ONLY_SUBSTRINGS) {
    if (lower.includes(sub)) return false;
  }

  if (lower.startsWith("rabtv_")) return true;
  if (EXTRA_SYNCABLE_EXACT_KEYS.has(key)) return true;
  if (
    lower.startsWith("rabbit_") &&
    !lower.includes("cache") &&
    !lower.includes("token")
  ) {
    return true;
  }
  return false;
}

function isPlaybackProgressKey(key: string): boolean {
  const lower = key.toLowerCase();
  return (
    lower.includes("history") ||
    lower.includes("continue") ||
    lower.includes("progress") ||
    lower.includes("resume") ||
    lower.includes("watched")
  );
}

function isCollectionListKey(key: string): boolean {
  const lower = key.toLowerCase();
  return (
    lower.includes("my_list") ||
    lower.includes("mylist") ||
    lower.includes("favorite") ||
    lower.includes("watchlist") ||
    lower.includes("bookmark") ||
    lower.includes("pinned")
  );
}

// ─── Account Handle Resolution (Links Projector "bugz" <-> Web "bugz") ───────

export function normalizeSyncAccountKey(raw?: string | null): string {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "")
    .slice(0, 32);
}

/**
 * Resolves the unified cross-device account handle:
 *  1. Explicit custom sync handle if user linked one in Sidebar
 *  2. Authenticated Web username (when logged into Web App)
 *  3. Active APK `rabtv_profile_name` (on Projector / Android Phone / Fire TV)
 */
export function getActiveCloudSyncAccountKey(): string {
  if (typeof window === "undefined") return "";
  try {
    const custom = normalizeSyncAccountKey(localStorage.getItem(CUSTOM_HANDLE_KEY));
    if (custom.length >= 2) return custom;

    const webUser = normalizeSyncAccountKey(getCurrentWebSession()?.username);
    if (webUser.length >= 2) return webUser;

    const profileName = normalizeSyncAccountKey(
      localStorage.getItem("rabtv_profile_name")
    );
    if (profileName.length >= 2 && profileName !== "friend" && profileName !== "menu") {
      return profileName;
    }
  } catch {
    // ignore
  }
  return "";
}

export function setCustomCloudSyncHandle(rawHandle: string): string {
  const norm = normalizeSyncAccountKey(rawHandle);
  if (typeof window === "undefined") return norm;
  try {
    if (!norm) {
      localStorage.removeItem(CUSTOM_HANDLE_KEY);
    } else {
      localStorage.setItem(CUSTOM_HANDLE_KEY, norm);
    }
  } catch {
    // ignore
  }
  currentStatus = { ...currentStatus, accountKey: getActiveCloudSyncAccountKey() };
  emitStatus();
  return norm;
}

export function getCloudSyncStatus(): CloudSyncStatus {
  return { ...currentStatus };
}

function emitStatus(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<CloudSyncStatus>(CLOUD_SYNC_UPDATED_EVENT, {
        detail: { ...currentStatus },
      })
    );
  }
}

// ─── Local Per-Key Timestamp Ledger ──────────────────────────────────────────

function loadLocalKeyTimestamps(): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(KEY_TIMESTAMPS_STORE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveLocalKeyTimestamps(map: Record<string, number>): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(KEY_TIMESTAMPS_STORE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

function recordLocalKeyMutation(key: string, ts = Date.now()): void {
  const map = loadLocalKeyTimestamps();
  map[key] = ts;
  saveLocalKeyTimestamps(map);
}

function loadLastSyncMeta(): { lastSyncedAt: number; accountKey: string } {
  if (typeof window === "undefined") return { lastSyncedAt: 0, accountKey: "" };
  try {
    const raw = localStorage.getItem(SYNC_META_STORE_KEY);
    if (!raw) return { lastSyncedAt: 0, accountKey: "" };
    const parsed = JSON.parse(raw);
    return {
      lastSyncedAt: Number(parsed?.lastSyncedAt || 0),
      accountKey: String(parsed?.accountKey || ""),
    };
  } catch {
    return { lastSyncedAt: 0, accountKey: "" };
  }
}

function saveLastSyncMeta(accountKey: string, lastSyncedAt: number): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      SYNC_META_STORE_KEY,
      JSON.stringify({ accountKey, lastSyncedAt })
    );
  } catch {
    // ignore
  }
}

// ─── AES-256-GCM Encryption & GitHub Gist Transport ──────────────────────────

function getSyncGistConfig(): { pat: string; gistId: string; secret: string } {
  const env = ((import.meta as any)?.env || {}) as Record<string, string | undefined>;
  const pat = (env.VITE_WEB_GIST_PAT || env.VITE_GH_PAT || "").trim();
  const gistId = (env.VITE_WEB_GIST_ID || env.VITE_GIST_ID || "").trim();
  const secret = (
    env.VITE_WEB_VAULT_SECRET ||
    `rabtv-gh-vault-v2:${gistId || "default"}:${pat.slice(-12)}`
  ).trim();
  return { pat, gistId, secret };
}

function b64uEncode(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function b64uDecode(str: string): Uint8Array {
  const padded =
    str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveSyncAesKey(secret: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    te.encode(`rabtv-cloud-sync-aes256-v1:${secret}`)
  );
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

async function encryptSyncVault(
  secret: string,
  vault: CloudSyncVaultSchema
): Promise<string> {
  const key = await deriveSyncAesKey(secret);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const cipherBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    te.encode(JSON.stringify(vault))
  );
  return JSON.stringify(
    {
      alg: "AES-256-GCM",
      v: 1,
      iv: b64uEncode(iv),
      ct: b64uEncode(new Uint8Array(cipherBuf)),
      updatedAt: vault.updatedAt,
    },
    null,
    2
  );
}

async function decryptSyncVault(
  secret: string,
  rawContent: string
): Promise<CloudSyncVaultSchema | null> {
  try {
    const env = JSON.parse(rawContent);
    if (!env || env.alg !== "AES-256-GCM" || !env.iv || !env.ct) return null;
    const key = await deriveSyncAesKey(secret);
    const plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64uDecode(env.iv) },
      key,
      b64uDecode(env.ct)
    );
    const parsed = JSON.parse(td.decode(plainBuf)) as CloudSyncVaultSchema;
    if (!parsed || typeof parsed.accounts !== "object") return null;
    return {
      v: 1,
      updatedAt: Number(parsed.updatedAt) || Date.now(),
      accounts: parsed.accounts || {},
    };
  } catch {
    return null;
  }
}

async function readCloudSyncVault(force = false): Promise<{
  ok: boolean;
  vault: CloudSyncVaultSchema;
  error?: string;
}> {
  const empty: CloudSyncVaultSchema = { v: 1, updatedAt: Date.now(), accounts: {} };
  const cfg = getSyncGistConfig();
  if (!cfg.pat || !cfg.gistId) {
    return { ok: false, vault: cachedVault || empty, error: "Gist not configured." };
  }

  const now = Date.now();
  if (!force && cachedVault && now - cachedFetchedAt < 18_000) {
    return { ok: true, vault: cachedVault };
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${cfg.pat}`,
    Accept: "application/vnd.github+json",
  };
  if (!force && cachedEtag) {
    headers["If-None-Match"] = cachedEtag;
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(
      `https://api.github.com/gists/${encodeURIComponent(cfg.gistId)}`,
      {
        method: "GET",
        headers,
        cache: "no-store",
        signal: controller.signal,
      }
    );

    if (res.status === 304 && cachedVault) {
      cachedFetchedAt = now;
      return { ok: true, vault: cachedVault };
    }
    if (!res.ok) {
      return {
        ok: false,
        vault: cachedVault || empty,
        error: `Cloud Sync read HTTP ${res.status}`,
      };
    }

    const gist = await res.json();
    const raw = gist?.files?.[SYNC_GIST_FILE]?.content;
    if (!raw || !raw.trim()) {
      cachedEtag = res.headers.get("ETag");
      cachedVault = empty;
      cachedFetchedAt = now;
      return { ok: true, vault: empty };
    }

    const decoded = await decryptSyncVault(cfg.secret, raw);
    if (!decoded) {
      return {
        ok: false,
        vault: cachedVault || empty,
        error: "Could not decrypt cloud sync vault.",
      };
    }

    cachedEtag = res.headers.get("ETag");
    cachedVault = decoded;
    cachedFetchedAt = now;
    return { ok: true, vault: decoded };
  } catch {
    return {
      ok: false,
      vault: cachedVault || empty,
      error: "Network error during cloud sync read.",
    };
  } finally {
    window.clearTimeout(timer);
  }
}

async function writeCloudSyncVault(
  vault: CloudSyncVaultSchema
): Promise<{ ok: boolean; error?: string }> {
  const cfg = getSyncGistConfig();
  if (!cfg.pat || !cfg.gistId) return { ok: false, error: "Gist not configured." };

  vault.updatedAt = Date.now();
  const encrypted = await encryptSyncVault(cfg.secret, vault);

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 14_000);
  try {
    const res = await fetch(
      `https://api.github.com/gists/${encodeURIComponent(cfg.gistId)}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${cfg.pat}`,
          Accept: "application/vnd.github+json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          files: {
            [SYNC_GIST_FILE]: { content: encrypted },
          },
        }),
        signal: controller.signal,
      }
    );

    if (!res.ok) {
      return { ok: false, error: `Cloud Sync save HTTP ${res.status}` };
    }
    cachedEtag = res.headers.get("ETag");
    cachedVault = vault;
    cachedFetchedAt = Date.now();
    return { ok: true };
  } catch {
    return { ok: false, error: "Network error saving cloud sync." };
  } finally {
    window.clearTimeout(timer);
  }
}

// ─── Smart Conflict-Free Merging (Watch History, Favorites & Settings) ───────

function extractItemKey(item: any): string | null {
  if (typeof item === "string" || typeof item === "number") {
    return `prim:${String(item)}`;
  }
  if (!item || typeof item !== "object") return null;
  const id =
    item.id ??
    item.mediaId ??
    item.tmdbId ??
    item.channelId ??
    item.streamId ??
    item.url ??
    item.slug ??
    item.title;
  if (id === undefined || id === null || id === "") return null;
  const type = item.mediaType ?? item.type ?? "";
  const season = item.season ?? item.seasonNumber ?? "";
  const ep = item.episode ?? item.episodeNumber ?? "";
  return `${type}:${id}:${season}:${ep}`;
}

function extractItemTimestamp(item: any): number {
  if (!item || typeof item !== "object") return 0;
  const raw =
    item.updatedAt ??
    item.lastWatchedAt ??
    item.lastWatched ??
    item.watchedAt ??
    item.timestamp ??
    item.addedAt ??
    item.createdAt ??
    0;
  if (typeof raw === "number") return raw;
  const parsed = Date.parse(String(raw));
  return Number.isNaN(parsed) ? 0 : parsed;
}

function pruneSerializedValue(key: string, val: string): string {
  if (val.length <= MAX_VALUE_CHARS && !isPlaybackProgressKey(key)) return val;
  try {
    const parsed = JSON.parse(val);
    if (Array.isArray(parsed) && parsed.length > MAX_HISTORY_ITEMS) {
      const sorted = [...parsed]
        .sort((a, b) => extractItemTimestamp(b) - extractItemTimestamp(a))
        .slice(0, MAX_HISTORY_ITEMS);
      const compact = JSON.stringify(sorted);
      if (compact.length <= MAX_VALUE_CHARS) return compact;
    }
  } catch {
    // not JSON
  }
  return val.length <= MAX_VALUE_CHARS ? val : val.slice(0, MAX_VALUE_CHARS);
}

/**
 * Merges two Watch History / Continue Watching JSON payloads without losing
 * titles watched on either the Projector or the Web browser!
 */
function mergePlaybackHistoryValues(
  localRaw: string,
  remoteRaw: string,
  localTs: number,
  remoteTs: number
): string {
  try {
    const localParsed = JSON.parse(localRaw);
    const remoteParsed = JSON.parse(remoteRaw);

    if (Array.isArray(localParsed) && Array.isArray(remoteParsed)) {
      const map = new Map<string, any>();
      const ingest = (arr: any[], fallbackTs: number) => {
        for (const item of arr) {
          const k = extractItemKey(item);
          if (!k) continue;
          const prev = map.get(k);
          if (!prev) {
            map.set(k, item);
            continue;
          }
          const tPrev = extractItemTimestamp(prev) || fallbackTs;
          const tCur = extractItemTimestamp(item) || fallbackTs;
          if (tCur >= tPrev) {
            map.set(k, item);
          }
        }
      };

      if (remoteTs >= localTs) {
        ingest(localParsed, localTs);
        ingest(remoteParsed, remoteTs);
      } else {
        ingest(remoteParsed, remoteTs);
        ingest(localParsed, localTs);
      }

      const merged = Array.from(map.values())
        .sort((a, b) => extractItemTimestamp(b) - extractItemTimestamp(a))
        .slice(0, MAX_HISTORY_ITEMS);
      return JSON.stringify(merged);
    }

    if (
      localParsed &&
      remoteParsed &&
      typeof localParsed === "object" &&
      typeof remoteParsed === "object" &&
      !Array.isArray(localParsed) &&
      !Array.isArray(remoteParsed)
    ) {
      const merged: Record<string, any> =
        remoteTs >= localTs
          ? { ...localParsed, ...remoteParsed }
          : { ...remoteParsed, ...localParsed };
      for (const k of Object.keys(merged)) {
        if (k in localParsed && k in remoteParsed) {
          const tl = extractItemTimestamp(localParsed[k]) || localTs;
          const tr = extractItemTimestamp(remoteParsed[k]) || remoteTs;
          merged[k] = tr >= tl ? remoteParsed[k] : localParsed[k];
        }
      }
      return JSON.stringify(merged);
    }
  } catch {
    // fall back to LWW
  }
  return remoteTs >= localTs ? remoteRaw : localRaw;
}

/**
 * Union-merges Favorites / My List / Pinned Channels ONLY when both devices
 * edited the list concurrently since the last sync; otherwise honors the newer edit
 * so intentional removals sync cleanly too!
 */
function mergeCollectionListValues(
  localRaw: string,
  remoteRaw: string,
  localTs: number,
  remoteTs: number,
  lastSyncedAt: number
): string {
  const bothEditedSinceLastSync =
    lastSyncedAt > 0 && localTs > lastSyncedAt && remoteTs > lastSyncedAt;

  if (!bothEditedSinceLastSync) {
    return remoteTs >= localTs ? remoteRaw : localRaw;
  }

  try {
    const localParsed = JSON.parse(localRaw);
    const remoteParsed = JSON.parse(remoteRaw);
    if (Array.isArray(localParsed) && Array.isArray(remoteParsed)) {
      const seen = new Map<string, any>();
      for (const item of [...remoteParsed, ...localParsed]) {
        const k = extractItemKey(item);
        if (k) seen.set(k, item);
      }
      return JSON.stringify(Array.from(seen.values()));
    }
  } catch {
    // fallback
  }
  return remoteTs >= localTs ? remoteRaw : localRaw;
}

function collectLocalSyncableValues(): {
  values: Record<string, string>;
  timestamps: Record<string, number>;
} {
  const values: Record<string, string> = {};
  const tsMap = loadLocalKeyTimestamps();
  const timestamps: Record<string, number> = {};

  if (typeof window === "undefined") return { values, timestamps };

  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !isSyncableStorageKey(k)) continue;
      const v = localStorage.getItem(k);
      if (v === null) continue;
      values[k] = pruneSerializedValue(k, v);
      // Keys that existed locally before sync was installed get timestamp 1 so
      // newer cloud data from another device cleanly wins on a fresh web login!
      timestamps[k] = tsMap[k] || 1;
    }
  } catch {
    // ignore
  }

  return { values, timestamps };
}

function applyMergedValuesToLocalStorage(
  mergedValues: Record<string, string>,
  mergedTimestamps: Record<string, number>
): number {
  if (typeof window === "undefined") return 0;
  let changedKeys = 0;
  isApplyingRemote = true;
  try {
    for (const [k, v] of Object.entries(mergedValues)) {
      if (!isSyncableStorageKey(k)) continue;
      const existing = localStorage.getItem(k);
      if (existing !== v) {
        try {
          localStorage.setItem(k, v);
          changedKeys++;
        } catch {
          // ignore quota error
        }
      }
    }
    saveLocalKeyTimestamps(mergedTimestamps);
  } finally {
    isApplyingRemote = false;
  }

  if (changedKeys > 0) {
    try {
      applyAllSettingsToDocument();
    } catch {
      // ignore
    }
    window.dispatchEvent(new Event("rabtv_settings_updated"));
    window.dispatchEvent(new Event("rabtv_holiday_updated"));
    window.dispatchEvent(new Event(MASCOT_UPDATED_EVENT));
    window.dispatchEvent(new Event(PROFILES_UPDATED_EVENT));
    window.dispatchEvent(new Event("rabtv_referrals_updated"));
  }
  return changedKeys;
}

// ─── Core Two-Way Bidirectional Sync Routine ─────────────────────────────────

export async function runCloudProfileSync(options?: {
  force?: boolean;
  reason?: string;
}): Promise<CloudSyncStatus> {
  if (typeof window === "undefined") return currentStatus;

  const accountKey = getActiveCloudSyncAccountKey();
  if (!accountKey) {
    currentStatus = {
      ...currentStatus,
      enabled: false,
      accountKey: "",
      state: "idle",
    };
    emitStatus();
    return currentStatus;
  }

  if (syncInFlight) return syncInFlight;

  syncInFlight = (async (): Promise<CloudSyncStatus> => {
    currentStatus = {
      ...currentStatus,
      enabled: true,
      accountKey,
      state: "syncing",
      error: undefined,
    };
    emitStatus();

    try {
      const readRes = await readCloudSyncVault(Boolean(options?.force));
      if (!readRes.ok) {
        currentStatus = {
          ...currentStatus,
          state: "error",
          error: readRes.error || "Sync unavailable",
        };
        emitStatus();
        return currentStatus;
      }

      const vault = readRes.vault;
      const remoteAcct = vault.accounts[accountKey];
      const { values: localValues, timestamps: localTs } = collectLocalSyncableValues();
      const meta = loadLastSyncMeta();
      const lastSyncedAt = meta.accountKey === accountKey ? meta.lastSyncedAt : 0;

      const allKeys = new Set<string>([
        ...Object.keys(localValues),
        ...Object.keys(remoteAcct?.values || {}),
      ]);

      const mergedValues: Record<string, string> = {};
      const mergedTimestamps: Record<string, number> = {};
      let localDiffersFromMerged = false;
      let remoteDiffersFromMerged = !remoteAcct;

      const now = Date.now();

      for (const k of allKeys) {
        if (!isSyncableStorageKey(k)) continue;
        const hasLocal = Object.prototype.hasOwnProperty.call(localValues, k);
        const hasRemote = Boolean(
          remoteAcct?.values && Object.prototype.hasOwnProperty.call(remoteAcct.values, k)
        );
        const lVal = hasLocal ? localValues[k] : "";
        const rVal = hasRemote ? remoteAcct!.values[k] : "";
        const lTs = hasLocal ? localTs[k] || 1 : 0;
        const rTs = hasRemote ? remoteAcct!.keyTimestamps?.[k] || remoteAcct!.updatedAt || 1 : 0;

        let chosenVal = "";
        let chosenTs = now;

        if (hasLocal && !hasRemote) {
          chosenVal = lVal;
          chosenTs = lTs > 1 ? lTs : now;
          remoteDiffersFromMerged = true;
        } else if (!hasLocal && hasRemote) {
          chosenVal = rVal;
          chosenTs = rTs;
          localDiffersFromMerged = true;
        } else if (lVal === rVal) {
          chosenVal = lVal;
          chosenTs = Math.max(lTs, rTs);
        } else if (isPlaybackProgressKey(k)) {
          chosenVal = mergePlaybackHistoryValues(lVal, rVal, lTs, rTs);
          chosenTs = Math.max(lTs, rTs);
          if (chosenVal !== lVal) localDiffersFromMerged = true;
          if (chosenVal !== rVal) remoteDiffersFromMerged = true;
        } else if (isCollectionListKey(k)) {
          chosenVal = mergeCollectionListValues(lVal, rVal, lTs, rTs, lastSyncedAt);
          chosenTs = Math.max(lTs, rTs);
          if (chosenVal !== lVal) localDiffersFromMerged = true;
          if (chosenVal !== rVal) remoteDiffersFromMerged = true;
        } else {
          // Field-level Last-Write-Wins (e.g. theme, mascot, age, radio, subtitles)
          // Special rule for first-time sync on a fresh web login: if local key has default
          // timestamp `1` and remote has a real timestamp > 1, cloud ALWAYS wins!
          if (rTs >= lTs) {
            chosenVal = rVal;
            chosenTs = rTs;
            localDiffersFromMerged = true;
          } else {
            chosenVal = lVal;
            chosenTs = lTs;
            remoteDiffersFromMerged = true;
          }
        }

        mergedValues[k] = pruneSerializedValue(k, chosenVal);
        mergedTimestamps[k] = chosenTs;
      }

      // 1. Apply any newer cloud changes locally (instant UI refresh for theme, mascot, lists, history!)
      let appliedLocalCount = 0;
      if (localDiffersFromMerged) {
        appliedLocalCount = applyMergedValuesToLocalStorage(
          mergedValues,
          mergedTimestamps
        );
      } else {
        saveLocalKeyTimestamps(mergedTimestamps);
      }

      // 2. Push any newer local modifications back up to the encrypted GitHub Gist vault!
      let pushedRemote = false;
      if (remoteDiffersFromMerged || pendingDirty) {
        const displayName =
          mergedValues["rabtv_profile_name"] ||
          getCurrentWebSession()?.username ||
          accountKey;
        const platform = isNativeAndroidApp()
          ? "Android APK"
          : detectWebPlatformLabel();

        vault.accounts[accountKey] = {
          accountKey,
          displayName,
          updatedAt: now,
          lastDeviceId: getOrCreateDeviceId(),
          lastPlatform: platform,
          values: mergedValues,
          keyTimestamps: mergedTimestamps,
        };

        const writeRes = await writeCloudSyncVault(vault);
        if (!writeRes.ok) {
          currentStatus = {
            ...currentStatus,
            state: "error",
            error: writeRes.error || "Could not push changes to cloud.",
          };
          emitStatus();
          return currentStatus;
        }
        pushedRemote = true;
        pendingDirty = false;
      }

      saveLastSyncMeta(accountKey, now);
      currentStatus = {
        enabled: true,
        accountKey,
        state: "synced",
        lastSyncedAt: now,
        lastDirection:
          appliedLocalCount > 0 && pushedRemote
            ? "merged"
            : pushedRemote
              ? "push"
              : "pull",
        syncedKeyCount: Object.keys(mergedValues).length,
        lastPlatform: vault.accounts[accountKey]?.lastPlatform,
        error: undefined,
      };
      emitStatus();
      return currentStatus;
    } finally {
      syncInFlight = null;
    }
  })();

  return syncInFlight;
}

export async function triggerManualCloudSyncNow(): Promise<CloudSyncStatus> {
  pendingDirty = true;
  return runCloudProfileSync({ force: true, reason: "manual" });
}

// ─── Automatic localStorage Mutation Interceptor (Zero-Touch Capture!) ───────

function scheduleDebouncedPush(delayMs: number): void {
  if (typeof window === "undefined") return;
  pendingDirty = true;
  if (debounceTimer) window.clearTimeout(debounceTimer);
  debounceTimer = window.setTimeout(() => {
    debounceTimer = null;
    if (!getActiveCloudSyncAccountKey()) return;
    void runCloudProfileSync({ force: true, reason: "debounced_mutation" });
  }, delayMs);
}

function installStorageMutationHook(): void {
  if (typeof window === "undefined" || storageHookInstalled) return;
  storageHookInstalled = true;

  try {
    const origSetItem = Storage.prototype.setItem;
    const origRemoveItem = Storage.prototype.removeItem;

    Storage.prototype.setItem = function (key: string, value: string): void {
      const prevVal = this === window.localStorage ? this.getItem(key) : null;
      origSetItem.call(this, key, value);
      if (
        this === window.localStorage &&
        !isApplyingRemote &&
        isSyncableStorageKey(key) &&
        prevVal !== String(value)
      ) {
        recordLocalKeyMutation(key, Date.now());
        scheduleDebouncedPush(
          isPlaybackProgressKey(key) ? PLAYBACK_DEBOUNCE_MS : NORMAL_DEBOUNCE_MS
        );
      }
    };

    Storage.prototype.removeItem = function (key: string): void {
      const hadVal = this === window.localStorage ? this.getItem(key) !== null : false;
      origRemoveItem.call(this, key);
      if (
        this === window.localStorage &&
        !isApplyingRemote &&
        hadVal &&
        isSyncableStorageKey(key)
      ) {
        recordLocalKeyMutation(key, Date.now());
        scheduleDebouncedPush(NORMAL_DEBOUNCE_MS);
      }
    };
  } catch {
    // Non-fatal fallback: explicit app events still trigger sync
  }
}

/**
 * Starts the automatic cross-device Cloud Profile Sync engine.
 * Safe to call once in `__root.tsx`; returns a cleanup callback.
 */
export function initCloudProfileSync(): () => void {
  if (typeof window === "undefined") return () => {};

  installStorageMutationHook();

  if (syncInitialized) {
    void runCloudProfileSync({ force: true, reason: "reinit" });
    return () => {};
  }
  syncInitialized = true;

  // 1. Immediate startup pull/merge so fresh web logins inherit Projector theme/mascot/history!
  const bootTimer = window.setTimeout(() => {
    void runCloudProfileSync({ force: true, reason: "startup" });
  }, 1200);

  // 2. Periodic gentle pull while tab/app is visible (ETag-cached -> near-zero bandwidth)
  heartbeatTimer = window.setInterval(() => {
    if (!document.hidden && getActiveCloudSyncAccountKey()) {
      void runCloudProfileSync({ force: false, reason: "heartbeat" });
    }
  }, HEARTBEAT_PULL_MS);

  // 3. Flush immediately on minimize / tab switch, and pull immediately on return
  const onVisibility = () => {
    if (!getActiveCloudSyncAccountKey()) return;
    if (document.hidden) {
      if (pendingDirty) {
        if (debounceTimer) {
          window.clearTimeout(debounceTimer);
          debounceTimer = null;
        }
        void runCloudProfileSync({ force: true, reason: "background_flush" });
      }
    } else {
      void runCloudProfileSync({ force: true, reason: "resume_pull" });
    }
  };

  const onPageHide = () => {
    if (pendingDirty && getActiveCloudSyncAccountKey()) {
      void runCloudProfileSync({ force: true, reason: "pagehide_flush" });
    }
  };

  const onAppEvent = () => {
    if (!isApplyingRemote && getActiveCloudSyncAccountKey()) {
      scheduleDebouncedPush(NORMAL_DEBOUNCE_MS);
    }
  };

  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", onPageHide);
  window.addEventListener("rabtv_settings_updated", onAppEvent);
  window.addEventListener(MASCOT_UPDATED_EVENT, onAppEvent);
  window.addEventListener(PROFILES_UPDATED_EVENT, onAppEvent);
  window.addEventListener("rabtv_holiday_updated", onAppEvent);

  return () => {
    syncInitialized = false;
    window.clearTimeout(bootTimer);
    if (debounceTimer) window.clearTimeout(debounceTimer);
    if (heartbeatTimer) window.clearInterval(heartbeatTimer);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", onPageHide);
    window.removeEventListener("rabtv_settings_updated", onAppEvent);
    window.removeEventListener(MASCOT_UPDATED_EVENT, onAppEvent);
    window.removeEventListener(PROFILES_UPDATED_EVENT, onAppEvent);
    window.removeEventListener("rabtv_holiday_updated", onAppEvent);
  };
}
