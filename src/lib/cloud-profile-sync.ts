// src/lib/cloud-profile-sync.ts
/**
 * ============================================================================
 * RABBiT TV — DURABLE ACCOUNT-BOUND CLOUD PROFILE, PREFERENCES & WATCH HISTORY
 * SYNC ENGINE v2 (Pull-Before-Push, Tombstone-Aware, Non-Destructive Migration)
 * ============================================================================
 * Identity & Persistence Guarantees (within the current Gist architecture):
 *  1. Durable Account Identity (`accountId`) Separate from Mutable Display Name:
 *     - Binds cloud snapshots to durable account IDs (`acct_admin_rabbit`,
 *       `acct_web_<user>`, `acct_apk_<hash>`, or explicit custom handle) instead
 *       of mutable display names (`rabtv_profile_name`) or ephemeral device IDs.
 *     - Renaming a display name or changing an avatar NEVER creates a new
 *       cloud account or detaches watch history/favorites.
 *  2. Non-Destructive, Repeatable Legacy Migration (v1 -> v2):
 *     - Reads existing v1 name-keyed records (e.g. `accounts["rabbit"]` or
 *       `accounts["bugz"]`) as read-only migration candidates if the canonical
 *       `accountId` record does not exist yet — preserving legacy records intact
 *       and never renaming or deleting user data during migration.
 *  3. Strict Pull-Before-Push Anti-Wipe Barrier:
 *     - On any fresh/cleared browser or reinstalled APK (`hydratedForAccount !== accountId`),
 *       local boot-default writes are tagged with baseline timestamp `1` and NEVER
 *       pushed to the cloud before the initial remote pull completes.
 *     - Existing remote data ALWAYS wins over empty local defaults.
 *  4. Explicit Deletion Tombstones (Deleted Items Stay Deleted):
 *     - Tracks `deletedKeys` (deleted preference/storage keys), `deletedItems`
 *       (removed favorites, My List entries, watch history items, pinned channels),
 *       and `deletedProfiles` (removed household profile IDs) with timestamps so
 *       deliberate removals are never resurrected by stale remote state.
 *  5. Per-Profile Household Merge by Stable `profile.id`:
 *     - Household profiles merge deterministically by immutable `profile.id`,
 *       preserving viewer-profile-specific prefs & isolated lists without leaking
 *       one household member's settings into another member's profile.
 *  6. Strict Secret & Transient Exclusion:
 *     - NEVER uploads transient caches, session tokens, passwords, PIN hashes,
 *       activation credentials, device tokens/secrets, lockouts, or admin-only state.
 *  7. Honest Sync Status & Safe Lifecycle Flushes:
 *     - Never reports `"synced"` when a cloud write fails; preserves `pendingDirty`
 *       for safe retry on `online`, `visibilitychange`, navigation, and debounced flush.
 *
 * Known Architectural Limitation:
 *  - Because this build uses client-held Gist storage prior to next month's
 *    server migration, offline/unauthenticated devices rely on cached local data
 *    until re-authenticated online, and strong server-side arbitration requires
 *    the upcoming dedicated backend.
 */

import { getOrCreateDeviceId, applyAllSettingsToDocument } from "./settings";
import { getCurrentWebSession } from "./web-auth-client";
import { isNativeAndroidApp, detectWebPlatformLabel } from "./web-device-crypto";
import { MASCOT_UPDATED_EVENT } from "./mascots";
import {
  PROFILES_STORAGE_KEY,
  DELETED_PROFILES_KEY,
  PROFILES_UPDATED_EVENT,
  type HouseholdProfile,
} from "./profiles";
import {
  WATCH_HISTORY_TOMBSTONES_KEY,
  invalidateWatchHistoryCaches,
} from "./watch-history";

export const CLOUD_SYNC_UPDATED_EVENT = "rabtv_cloud_sync_updated";
export const DURABLE_ACCOUNT_ID_KEY = "rabtv_account_id_v1";

const SYNC_GIST_FILE = "account_cloud_sync.json";
const CUSTOM_HANDLE_KEY = "rabtv_cloud_sync_handle_v1";
const KEY_TIMESTAMPS_STORE_KEY = "rabtv_cloud_sync_key_ts_v1";
const DELETED_KEYS_STORE_KEY = "rabtv_cloud_sync_deleted_keys_v1";
const DELETED_ITEMS_STORE_KEY = "rabtv_cloud_sync_deleted_items_v1";
const SYNC_META_STORE_KEY = "rabtv_cloud_sync_meta_v1";

const NORMAL_DEBOUNCE_MS = 3_500;
const PLAYBACK_DEBOUNCE_MS = 12_000;
const HEARTBEAT_PULL_MS = 90_000;
const MAX_VALUE_CHARS = 95_000;
const MAX_HISTORY_ITEMS = 240;
const MAX_TOMBSTONES_PER_BUCKET = 300;
const TOMBSTONE_RETENTION_MS = 90 * 24 * 60 * 60 * 1000; // 90 days

export interface CloudSyncAccountSnapshot {
  schemaVersion?: number;
  accountKey: string;
  /** Legacy lookup aliases migrated into this durable account key (read-only audit) */
  migratedFromKeys?: string[];
  displayName: string;
  updatedAt: number;
  lastDeviceId: string;
  lastPlatform: string;
  /** Synced localStorage key -> serialized string value */
  values: Record<string, string>;
  /** Per-key last-modified epoch ms for deterministic LWW merge */
  keyTimestamps: Record<string, number>;
  /** Explicit deleted-key tombstones (storageKey -> deletedAt epoch ms) */
  deletedKeys?: Record<string, number>;
  /** Explicit deleted-item tombstones per collection key (storageKey -> itemKey -> deletedAt) */
  deletedItems?: Record<string, Record<string, number>>;
}

export interface CloudSyncVaultSchema {
  v: 1 | 2;
  updatedAt: number;
  accounts: Record<string, CloudSyncAccountSnapshot>;
  /** Non-destructive v1 snapshot archive preserved before any schema upgrade */
  legacyArchiveV1?: Record<string, CloudSyncAccountSnapshot>;
}

export interface CloudSyncStatus {
  enabled: boolean;
  accountKey: string;
  state: "idle" | "syncing" | "synced" | "cached_offline" | "error";
  lastSyncedAt: number;
  confirmedCloudSavedAt: number;
  hasPendingChanges: boolean;
  initialPullDone: boolean;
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
let hydratedAccountKey = "";
let cachedEtag: string | null = null;
let cachedVault: CloudSyncVaultSchema | null = null;
let cachedFetchedAt = 0;

let currentStatus: CloudSyncStatus = {
  enabled: false,
  accountKey: "",
  state: "idle",
  lastSyncedAt: 0,
  confirmedCloudSavedAt: 0,
  hasPendingChanges: false,
  initialPullDone: false,
  lastDirection: null,
  syncedKeyCount: 0,
};

// ─── Strict Key Classification (Account/Profile Preferences vs Strictly Local) ─

const EXACT_LOCAL_ONLY_KEYS = new Set<string>([
  "rabtv_device_id",
  "rabtv_access_status",
  "rabtv_trial_start_timestamp",
  "rabtv_is_admin",
  "rabtv_disclaimer_accepted",
  "rabtv_disclaimer_accepted_v1",
  "rabtv_web_gh_session_v2",
  "rabtv_web_device_token_v1",
  "rabtv_web_device_token_v2",
  "rabtv_web_did_v1",
  "rabtv_access_integrity_sig_v1",
  "rabtv_secure_vault_v1",
  "rabtv_monotonic_clock_guard_v1",
  "rabtv_session_verified",
  "rabtv_startup_tab_applied",
  "rabtv_heart_dance_default_v2",
  "rabtv_ram_mode",
  "rabtv_tv_overscan",
  "rabtv_data_saver",
  "rabtv_helpful_mouse",
  "rabtv_storage_prompt_dismissed_v1",
  "rabtv_sleep_timer_triggered",
  DURABLE_ACCOUNT_ID_KEY,
  CUSTOM_HANDLE_KEY,
  KEY_TIMESTAMPS_STORE_KEY,
  DELETED_KEYS_STORE_KEY,
  DELETED_ITEMS_STORE_KEY,
  SYNC_META_STORE_KEY,
]);

const LOCAL_ONLY_SUBSTRINGS = [
  "cache",
  "tmdb",
  "etag",
  "token",
  "session",
  "device_id",
  "web_did",
  "tos_",
  "walkthrough",
  "tour_",
  "last_notified",
  "last_admin_msg",
  "last_report",
  "pin_lockout",
  "pin_fail",
  "pin_hash",
  "age_lock_pin",
  "passcode",
  "password",
  "secret",
  "lockout",
  "strikes",
  "cooldown",
  "activation_",
  "access_integrity",
  "monotonic_clock",
  "mod_strikes",
  "mod_cooldown",
  "cloud_sync",
  "trial_",
  "admin_",
  "web_admin",
  "update_dismiss",
  "sleep_timer",
  "zero_trust_vault",
];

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
  "rabbit_tv_disliked_titles",
]);

export function isSyncableStorageKey(key: string): boolean {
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
    !lower.includes("token") &&
    !lower.includes("admin")
  ) {
    return true;
  }
  return false;
}

function isPlaybackProgressKey(key: string): boolean {
  const lower = key.toLowerCase();
  return (
    lower === "rabtv_watch_history" ||
    lower === "rabtv_watch_history_v2" ||
    lower === "rabtv_recent_live_channels" ||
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
    lower.includes("pinned") ||
    lower.includes("disliked")
  );
}

function isHouseholdProfilesKey(key: string): boolean {
  return key === PROFILES_STORAGE_KEY;
}

function isTombstoneMapKey(key: string): boolean {
  return key === DELETED_PROFILES_KEY || key === WATCH_HISTORY_TOMBSTONES_KEY;
}

// ─── Durable Account Identity Resolution (Separated from Display Names) ──────

export function normalizeSyncAccountKey(raw?: string | null): string {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "")
    .slice(0, 48);
}

export function setDurableAccountId(accountId: string): string {
  const norm = normalizeSyncAccountKey(accountId);
  if (typeof window === "undefined") return norm;
  try {
    if (!norm) {
      localStorage.removeItem(DURABLE_ACCOUNT_ID_KEY);
    } else {
      localStorage.setItem(DURABLE_ACCOUNT_ID_KEY, norm);
    }
  } catch {
    // ignore
  }
  return norm;
}

/**
 * Resolves the durable Person/Account identity for cloud sync:
 *  1. Explicit custom sync handle if user manually linked one in Sidebar
 *  2. Authenticated Web session's durable `accountId` (e.g. `acct_admin_rabbit`,
 *     `acct_web_<username>`)
 *  3. Stored durable `rabtv_account_id_v1` (bound on Android activation or login)
 *  4. Admin canonical ID (`acct_admin_rabbit`) when `rabtv_is_admin === "true"`
 *
 * NOTE: A mutable display name (`rabtv_profile_name`) is NEVER used as the
 * primary durable account key once an account ID is present. Legacy name-keyed
 * cloud records are discovered read-only via `getLegacyAccountLookupKeys()`.
 */
export function getActiveCloudSyncAccountKey(): string {
  if (typeof window === "undefined") return "";
  try {
    const custom = normalizeSyncAccountKey(localStorage.getItem(CUSTOM_HANDLE_KEY));
    if (custom.length >= 2) return custom;

    const webSess = getCurrentWebSession();
    if (webSess?.authenticated) {
      if (webSess.isAdmin) return "acct_admin_rabbit";
      if (webSess.accountId) {
        const normId = normalizeSyncAccountKey(webSess.accountId);
        if (normId.length >= 3) return normId;
      }
      const webUser = normalizeSyncAccountKey(webSess.username);
      if (webUser.length >= 2) return `acct_web_${webUser}`;
    }

    const storedAcctId = normalizeSyncAccountKey(
      localStorage.getItem(DURABLE_ACCOUNT_ID_KEY)
    );
    if (storedAcctId.length >= 3) return storedAcctId;

    if (localStorage.getItem("rabtv_is_admin") === "true") {
      return "acct_admin_rabbit";
    }

    // Legacy fallback ONLY for pre-migration Android installations that have not
    // yet re-authenticated or migrated to a durable accountId
    const legacyName = normalizeSyncAccountKey(
      localStorage.getItem("rabtv_profile_name")
    );
    if (legacyName.length >= 2 && legacyName !== "friend" && legacyName !== "menu") {
      return legacyName;
    }
  } catch {
    // ignore
  }
  return "";
}

/**
 * Returns ordered legacy v1 lookup keys (e.g. `"rabbit"`, `"bugz"`) used ONLY
 * to recover pre-existing cloud data non-destructively when migrating into a
 * durable `acct_*` key.
 */
const ADMIN_RESERVED_LEGACY_KEYS = new Set<string>([
  "rabbit",
  "acct_web_rabbit",
  "acct_admin_rabbit",
]);

export function getLegacyAccountLookupKeys(primaryKey: string): string[] {
  const isAdminPrimary = primaryKey === "acct_admin_rabbit";
  const candidates: string[] = [];
  const push = (k: string) => {
    const norm = normalizeSyncAccountKey(k);
    if (!norm || norm === primaryKey || candidates.includes(norm)) return;
    // Strictly isolate Rabbit's legacy cloud data from any non-admin account
    if (!isAdminPrimary && ADMIN_RESERVED_LEGACY_KEYS.has(norm)) return;
    candidates.push(norm);
  };

  if (primaryKey === "acct_admin_rabbit") {
    push("rabbit");
    push("acct_web_rabbit");
  }
  if (primaryKey.startsWith("acct_web_")) {
    push(primaryKey.slice("acct_web_".length));
  }

  if (typeof window !== "undefined") {
    try {
      const webSess = getCurrentWebSession();
      if (webSess?.username) push(webSess.username);
      const custom = localStorage.getItem(CUSTOM_HANDLE_KEY);
      if (custom) push(custom);
      const profName = localStorage.getItem("rabtv_profile_name");
      if (
        profName &&
        profName.trim().toLowerCase() !== "friend" &&
        profName.trim().toLowerCase() !== "menu"
      ) {
        push(profName);
      }
    } catch {
      // ignore
    }
  }

  return candidates;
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
  hydratedAccountKey = "";
  currentStatus = {
    ...currentStatus,
    accountKey: getActiveCloudSyncAccountKey(),
    initialPullDone: false,
  };
  emitStatus();
  return norm;
}

export function resetCloudSyncSessionState(): void {
  hydratedAccountKey = "";
  pendingDirty = false;
  if (debounceTimer !== null && typeof window !== "undefined") {
    window.clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  currentStatus = {
    enabled: false,
    accountKey: "",
    state: "idle",
    lastSyncedAt: 0,
    confirmedCloudSavedAt: 0,
    hasPendingChanges: false,
    initialPullDone: false,
    lastDirection: null,
    syncedKeyCount: 0,
  };
  emitStatus();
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

// ─── Local Per-Key Timestamps & Explicit Deletion Tombstone Ledgers ──────────

function safeParseRecord<T>(key: string): Record<string, T> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, T>)
      : {};
  } catch {
    return {};
  }
}

function safeWriteRecord(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore
  }
}

function loadLocalKeyTimestamps(): Record<string, number> {
  return safeParseRecord<number>(KEY_TIMESTAMPS_STORE_KEY);
}

function saveLocalKeyTimestamps(map: Record<string, number>): void {
  safeWriteRecord(KEY_TIMESTAMPS_STORE_KEY, map);
}

function loadLocalDeletedKeys(): Record<string, number> {
  return safeParseRecord<number>(DELETED_KEYS_STORE_KEY);
}

function saveLocalDeletedKeys(map: Record<string, number>): void {
  safeWriteRecord(DELETED_KEYS_STORE_KEY, pruneTimestampMap(map));
}

function loadLocalDeletedItems(): Record<string, Record<string, number>> {
  return safeParseRecord<Record<string, number>>(DELETED_ITEMS_STORE_KEY);
}

function saveLocalDeletedItems(map: Record<string, Record<string, number>>): void {
  const cleaned: Record<string, Record<string, number>> = {};
  for (const [k, inner] of Object.entries(map)) {
    if (inner && typeof inner === "object") {
      const pruned = pruneTimestampMap(inner);
      if (Object.keys(pruned).length > 0) cleaned[k] = pruned;
    }
  }
  safeWriteRecord(DELETED_ITEMS_STORE_KEY, cleaned);
}

function pruneTimestampMap(
  map: Record<string, number>,
  now = Date.now()
): Record<string, number> {
  const entries = Object.entries(map).filter(
    ([, ts]) =>
      typeof ts === "number" &&
      Number.isFinite(ts) &&
      ts > 0 &&
      now - ts < TOMBSTONE_RETENTION_MS
  );
  if (entries.length <= MAX_TOMBSTONES_PER_BUCKET) {
    return Object.fromEntries(entries);
  }
  return Object.fromEntries(
    entries.sort((a, b) => b[1] - a[1]).slice(0, MAX_TOMBSTONES_PER_BUCKET)
  );
}

function recordLocalKeyMutation(key: string, ts: number): void {
  const map = loadLocalKeyTimestamps();
  map[key] = ts;
  saveLocalKeyTimestamps(map);

  // If key was previously tombstoned and user recreated it with a real edit, clear deletion tombstone
  if (ts > 1) {
    const delMap = loadLocalDeletedKeys();
    if (delMap[key] && ts > delMap[key]) {
      delete delMap[key];
      saveLocalDeletedKeys(delMap);
    }
  }
}

function recordLocalKeyDeletion(key: string, ts = Date.now()): void {
  const delMap = loadLocalDeletedKeys();
  delMap[key] = ts;
  saveLocalDeletedKeys(delMap);
}

function detectAndRecordRemovedCollectionItems(
  key: string,
  prevVal: string | null,
  nextVal: string,
  ts: number
): void {
  if (!prevVal || (!isCollectionListKey(key) && !isPlaybackProgressKey(key) && !isHouseholdProfilesKey(key))) {
    return;
  }
  try {
    const prevParsed = JSON.parse(prevVal);
    const nextParsed = JSON.parse(nextVal);
    if (!Array.isArray(prevParsed) || !Array.isArray(nextParsed)) return;

    const nextKeys = new Set<string>();
    for (const item of nextParsed) {
      const ik = isHouseholdProfilesKey(key)
        ? String(item?.id || "")
        : extractItemKey(item);
      if (ik) nextKeys.add(ik);
    }

    const removed: string[] = [];
    for (const item of prevParsed) {
      const ik = isHouseholdProfilesKey(key)
        ? String(item?.id || "")
        : extractItemKey(item);
      if (ik && !nextKeys.has(ik)) removed.push(ik);
    }

    if (removed.length > 0) {
      const allDel = loadLocalDeletedItems();
      const bucket = { ...(allDel[key] || {}) };
      for (const rk of removed) bucket[rk] = ts;
      allDel[key] = pruneTimestampMap(bucket, ts);
      saveLocalDeletedItems(allDel);
    }
  } catch {
    // non-array JSON
  }
}

function loadLastSyncMeta(): {
  lastSyncedAt: number;
  confirmedCloudSavedAt: number;
  accountKey: string;
} {
  if (typeof window === "undefined") {
    return { lastSyncedAt: 0, confirmedCloudSavedAt: 0, accountKey: "" };
  }
  try {
    const raw = localStorage.getItem(SYNC_META_STORE_KEY);
    if (!raw) return { lastSyncedAt: 0, confirmedCloudSavedAt: 0, accountKey: "" };
    const parsed = JSON.parse(raw);
    return {
      lastSyncedAt: Number(parsed?.lastSyncedAt || 0),
      confirmedCloudSavedAt: Number(parsed?.confirmedCloudSavedAt || parsed?.lastSyncedAt || 0),
      accountKey: String(parsed?.accountKey || ""),
    };
  } catch {
    return { lastSyncedAt: 0, confirmedCloudSavedAt: 0, accountKey: "" };
  }
}

function saveLastSyncMeta(
  accountKey: string,
  lastSyncedAt: number,
  confirmedCloudSavedAt: number
): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      SYNC_META_STORE_KEY,
      JSON.stringify({ accountKey, lastSyncedAt, confirmedCloudSavedAt })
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
      v: 2,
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
      v: parsed.v === 2 ? 2 : 1,
      updatedAt: Number(parsed.updatedAt) || Date.now(),
      accounts: parsed.accounts || {},
      legacyArchiveV1: parsed.legacyArchiveV1,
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
  const empty: CloudSyncVaultSchema = { v: 2, updatedAt: Date.now(), accounts: {} };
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
    const fileEntry = gist?.files?.[SYNC_GIST_FILE];
    let raw = fileEntry?.content || "";
    if (fileEntry?.truncated && fileEntry?.raw_url) {
      const rawRes = await fetch(fileEntry.raw_url, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (rawRes.ok) raw = await rawRes.text();
    }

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
  vault: CloudSyncVaultSchema,
  options?: { keepalive?: boolean }
): Promise<{ ok: boolean; error?: string }> {
  const cfg = getSyncGistConfig();
  if (!cfg.pat || !cfg.gistId) return { ok: false, error: "Gist not configured." };

  vault.v = 2;
  vault.updatedAt = Date.now();
  const encrypted = await encryptSyncVault(cfg.secret, vault);
  const bodyStr = JSON.stringify({
    files: {
      [SYNC_GIST_FILE]: { content: encrypted },
    },
  });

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
        body: bodyStr,
        keepalive: Boolean(options?.keepalive) && bodyStr.length < 60_000,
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

// ─── Pure Deterministic Merge & Migration Engine (Unit-Testable!) ────────────

export function extractItemKey(item: any): string | null {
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
    item.dislikedAt ??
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

function mergeTimestampMaps(
  a?: Record<string, number>,
  b?: Record<string, number>,
  now = Date.now()
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const src of [a, b]) {
    if (!src || typeof src !== "object") continue;
    for (const [k, v] of Object.entries(src)) {
      const num = Number(v);
      if (!Number.isFinite(num) || num <= 0) continue;
      if (!out[k] || num > out[k]) out[k] = num;
    }
  }
  return pruneTimestampMap(out, now);
}

function mergeCollectionWithTombstones(
  localRaw: string,
  remoteRaw: string,
  localTs: number,
  remoteTs: number,
  tombstones: Record<string, number>,
  sortByTimestampDesc: boolean
): string {
  try {
    const localParsed = JSON.parse(localRaw);
    const remoteParsed = JSON.parse(remoteRaw);

    if (Array.isArray(localParsed) && Array.isArray(remoteParsed)) {
      const map = new Map<string, { item: any; ts: number }>();

      const ingest = (arr: any[], fallbackTs: number) => {
        for (const item of arr) {
          const k = extractItemKey(item);
          if (!k) continue;
          const itemTs = extractItemTimestamp(item) || fallbackTs;
          const delTs = tombstones[k] || 0;
          // Deliberate removal wins over any older copy of the same item!
          if (delTs > 0 && delTs >= itemTs) continue;

          const prev = map.get(k);
          if (!prev || itemTs >= prev.ts) {
            map.set(k, { item, ts: itemTs });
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

      const entries = Array.from(map.values());
      if (sortByTimestampDesc) {
        entries.sort((a, b) => b.ts - a.ts);
      }
      return JSON.stringify(entries.slice(0, MAX_HISTORY_ITEMS).map((e) => e.item));
    }
  } catch {
    // fallback to LWW
  }
  return remoteTs >= localTs ? remoteRaw : localRaw;
}

/**
 * Merges Household Profile lists strictly by immutable `profile.id`, respecting
 * explicit `deletedProfileIds` tombstones. Renaming a profile or updating its
 * avatar on one device updates that `profile.id` without creating duplicates!
 */
function mergeHouseholdProfilesValues(
  localRaw: string,
  remoteRaw: string,
  localTs: number,
  remoteTs: number,
  deletedProfiles: Record<string, number>
): string {
  try {
    const localArr = JSON.parse(localRaw) as HouseholdProfile[];
    const remoteArr = JSON.parse(remoteRaw) as HouseholdProfile[];
    if (!Array.isArray(localArr) || !Array.isArray(remoteArr)) {
      return remoteTs >= localTs ? remoteRaw : localRaw;
    }

    const byId = new Map<string, HouseholdProfile>();
    const pickTs = (p: HouseholdProfile, fallback: number) =>
      Number(p.updatedAt || p.lastUsedAt || p.createdAt || fallback);

    const ingest = (arr: HouseholdProfile[], fallbackTs: number) => {
      for (const p of arr) {
        if (!p || typeof p !== "object" || !p.id) continue;
        const pTs = pickTs(p, fallbackTs);
        const delTs = deletedProfiles[p.id] || 0;
        if (delTs > 0 && delTs >= pTs) continue;

        const prev = byId.get(p.id);
        if (!prev) {
          byId.set(p.id, p);
          continue;
        }
        const prevTs = pickTs(prev, fallbackTs);
        const newer = pTs >= prevTs ? p : prev;
        const older = pTs >= prevTs ? prev : p;
        // Preserve per-profile data & prefs from both devices when non-overlapping
        byId.set(p.id, {
          ...older,
          ...newer,
          id: older.id,
          data: { ...(older.data || {}), ...(newer.data || {}) },
          prefs: { ...(older.prefs || {}), ...(newer.prefs || {}) },
          updatedAt: Math.max(pTs, prevTs),
        });
      }
    };

    if (remoteTs >= localTs) {
      ingest(localArr, localTs);
      ingest(remoteArr, remoteTs);
    } else {
      ingest(remoteArr, remoteTs);
      ingest(localArr, localTs);
    }

    return JSON.stringify(Array.from(byId.values()).slice(0, 6));
  } catch {
    return remoteTs >= localTs ? remoteRaw : localRaw;
  }
}

export interface PureMergeInput {
  localValues: Record<string, string>;
  localTimestamps: Record<string, number>;
  localDeletedKeys: Record<string, number>;
  localDeletedItems: Record<string, Record<string, number>>;
  remoteSnapshot: CloudSyncAccountSnapshot | null;
  /** True on a fresh/cleared device before initial cloud hydration has ever completed */
  isFreshLocalStore: boolean;
  now?: number;
}

export interface PureMergeResult {
  mergedValues: Record<string, string>;
  mergedTimestamps: Record<string, number>;
  mergedDeletedKeys: Record<string, number>;
  mergedDeletedItems: Record<string, Record<string, number>>;
  keysToRemoveLocally: string[];
  localDiffersFromMerged: boolean;
  remoteDiffersFromMerged: boolean;
}

/**
 * Pure deterministic conflict resolver used by both live Cloud Sync and unit tests.
 * Rules:
 *  - Pull-before-push: on a fresh local store (`isFreshLocalStore`), remote keys
 *    and remote deletions ALWAYS win over empty/boot-default local keys (`lTs <= 1`).
 *  - Concurrent edits to different keys preserve BOTH edits.
 *  - Deliberate deletions (`deletedKeys`, `deletedItems`, `deletedProfiles`)
 *    stay deleted when `deletedAt >= itemTs` — stale remote data cannot resurrect them.
 */
export function mergeAccountSnapshotsPure(input: PureMergeInput): PureMergeResult {
  const now = input.now ?? Date.now();
  const remote = input.remoteSnapshot;

  const mergedDeletedKeys = mergeTimestampMaps(
    input.localDeletedKeys,
    remote?.deletedKeys,
    now
  );

  const mergedDeletedItems: Record<string, Record<string, number>> = {};
  const allDelItemBuckets = new Set<string>([
    ...Object.keys(input.localDeletedItems || {}),
    ...Object.keys(remote?.deletedItems || {}),
  ]);
  for (const bk of allDelItemBuckets) {
    const mergedBucket = mergeTimestampMaps(
      input.localDeletedItems?.[bk],
      remote?.deletedItems?.[bk],
      now
    );
    if (Object.keys(mergedBucket).length > 0) {
      mergedDeletedItems[bk] = mergedBucket;
    }
  }

  // Merge deleted household profile tombstones from both local & remote DELETED_PROFILES_KEY
  let deletedProfilesMap: Record<string, number> = {
    ...(mergedDeletedItems[PROFILES_STORAGE_KEY] || {}),
  };
  for (const rawDelProf of [
    input.localValues[DELETED_PROFILES_KEY],
    remote?.values?.[DELETED_PROFILES_KEY],
  ]) {
    if (!rawDelProf) continue;
    try {
      const parsed = JSON.parse(rawDelProf);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        deletedProfilesMap = mergeTimestampMaps(deletedProfilesMap, parsed, now);
      }
    } catch {
      // ignore
    }
  }

  const allKeys = new Set<string>([
    ...Object.keys(input.localValues || {}),
    ...Object.keys(remote?.values || {}),
    ...Object.keys(mergedDeletedKeys),
  ]);

  const mergedValues: Record<string, string> = {};
  const mergedTimestamps: Record<string, number> = {};
  const keysToRemoveLocally: string[] = [];

  let localDiffersFromMerged = false;
  let remoteDiffersFromMerged = !remote;

  for (const k of allKeys) {
    if (!isSyncableStorageKey(k)) continue;

    const hasLocal = Object.prototype.hasOwnProperty.call(input.localValues, k);
    const hasRemote = Boolean(
      remote?.values && Object.prototype.hasOwnProperty.call(remote.values, k)
    );
    const lVal = hasLocal ? input.localValues[k] : "";
    const rVal = hasRemote ? remote!.values[k] : "";

    // On a fresh/cleared device, boot-initialized local keys have timestamp 1 so remote ALWAYS wins
    const rawLTs = hasLocal ? input.localTimestamps[k] || 1 : 0;
    const lTs = input.isFreshLocalStore && rawLTs <= 1 ? 1 : rawLTs;
    const rTs = hasRemote ? remote!.keyTimestamps?.[k] || remote!.updatedAt || 2 : 0;
    const delTs = mergedDeletedKeys[k] || 0;

    // Explicit key-level deletion check: if deletedAt >= newest write, keep key deleted!
    const newestWriteTs = Math.max(lTs, rTs);
    if (delTs > 0 && delTs >= newestWriteTs) {
      if (hasLocal) {
        keysToRemoveLocally.push(k);
        localDiffersFromMerged = true;
      }
      if (hasRemote) {
        remoteDiffersFromMerged = true;
      }
      continue;
    }

    let chosenVal = "";
    let chosenTs = now;

    if (hasLocal && !hasRemote) {
      // On a fresh/cleared local store where remote exists, ignore empty boot defaults if remote intentionally omitted them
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
    } else if (isTombstoneMapKey(k)) {
      try {
        const lObj = JSON.parse(lVal);
        const rObj = JSON.parse(rVal);
        chosenVal = JSON.stringify(mergeTimestampMaps(lObj, rObj, now));
      } catch {
        chosenVal = rTs >= lTs ? rVal : lVal;
      }
      chosenTs = Math.max(lTs, rTs);
      if (chosenVal !== lVal) localDiffersFromMerged = true;
      if (chosenVal !== rVal) remoteDiffersFromMerged = true;
    } else if (isHouseholdProfilesKey(k)) {
      if (input.isFreshLocalStore && lTs <= 1) {
        chosenVal = rVal;
        chosenTs = rTs;
        localDiffersFromMerged = true;
      } else {
        chosenVal = mergeHouseholdProfilesValues(
          lVal,
          rVal,
          lTs,
          rTs,
          deletedProfilesMap
        );
        chosenTs = Math.max(lTs, rTs);
        if (chosenVal !== lVal) localDiffersFromMerged = true;
        if (chosenVal !== rVal) remoteDiffersFromMerged = true;
      }
    } else if (isPlaybackProgressKey(k)) {
      if (input.isFreshLocalStore && lTs <= 1) {
        chosenVal = rVal;
        chosenTs = rTs;
        localDiffersFromMerged = true;
      } else {
        chosenVal = mergeCollectionWithTombstones(
          lVal,
          rVal,
          lTs,
          rTs,
          mergedDeletedItems[k] || {},
          true
        );
        chosenTs = Math.max(lTs, rTs);
        if (chosenVal !== lVal) localDiffersFromMerged = true;
        if (chosenVal !== rVal) remoteDiffersFromMerged = true;
      }
    } else if (isCollectionListKey(k)) {
      if (input.isFreshLocalStore && lTs <= 1) {
        chosenVal = rVal;
        chosenTs = rTs;
        localDiffersFromMerged = true;
      } else {
        chosenVal = mergeCollectionWithTombstones(
          lVal,
          rVal,
          lTs,
          rTs,
          mergedDeletedItems[k] || {},
          false
        );
        chosenTs = Math.max(lTs, rTs);
        if (chosenVal !== lVal) localDiffersFromMerged = true;
        if (chosenVal !== rVal) remoteDiffersFromMerged = true;
      }
    } else {
      // Field-level Last-Write-Wins (theme, mascot, card size, accessibility, etc.)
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

  // Ensure deletedProfilesMap is also mirrored into DELETED_PROFILES_KEY when non-empty
  if (Object.keys(deletedProfilesMap).length > 0) {
    const serializedDelProf = JSON.stringify(deletedProfilesMap);
    if (mergedValues[DELETED_PROFILES_KEY] !== serializedDelProf) {
      mergedValues[DELETED_PROFILES_KEY] = serializedDelProf;
      mergedTimestamps[DELETED_PROFILES_KEY] = now;
      localDiffersFromMerged = true;
      remoteDiffersFromMerged = true;
    }
  }

  return {
    mergedValues,
    mergedTimestamps,
    mergedDeletedKeys,
    mergedDeletedItems,
    keysToRemoveLocally,
    localDiffersFromMerged,
    remoteDiffersFromMerged,
  };
}

/**
 * Resolves a remote snapshot for `accountKey`, checking non-destructive legacy
 * v1 keys (e.g. `"rabbit"` or username) if the canonical durable key does not
 * exist yet. Repeatable and never deletes or renames existing legacy entries!
 */
export function resolveRemoteSnapshotWithLegacyMigration(
  vault: CloudSyncVaultSchema,
  accountKey: string,
  legacyLookupKeys: string[]
): {
  snapshot: CloudSyncAccountSnapshot | null;
  migratedFromKeys: string[];
} {
  const direct = vault.accounts[accountKey];
  if (direct && Object.keys(direct.values || {}).length > 0) {
    return {
      snapshot: direct,
      migratedFromKeys: direct.migratedFromKeys || [],
    };
  }

  for (const legacyKey of legacyLookupKeys) {
    const candidate = vault.accounts[legacyKey];
    if (candidate && Object.keys(candidate.values || {}).length > 0) {
      return {
        snapshot: {
          ...candidate,
          accountKey,
          migratedFromKeys: Array.from(
            new Set([...(candidate.migratedFromKeys || []), legacyKey])
          ),
        },
        migratedFromKeys: Array.from(
          new Set([...(candidate.migratedFromKeys || []), legacyKey])
        ),
      };
    }
  }

  return { snapshot: direct || null, migratedFromKeys: [] };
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
      timestamps[k] = tsMap[k] || 1;
    }
  } catch {
    // ignore
  }

  return { values, timestamps };
}

function applyMergedValuesToLocalStorage(mergeRes: PureMergeResult): number {
  if (typeof window === "undefined") return 0;
  let changedKeys = 0;
  isApplyingRemote = true;
  try {
    for (const delKey of mergeRes.keysToRemoveLocally) {
      if (!isSyncableStorageKey(delKey)) continue;
      if (localStorage.getItem(delKey) !== null) {
        try {
          localStorage.removeItem(delKey);
          changedKeys++;
        } catch {
          // ignore
        }
      }
    }

    for (const [k, v] of Object.entries(mergeRes.mergedValues)) {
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

    saveLocalKeyTimestamps(mergeRes.mergedTimestamps);
    saveLocalDeletedKeys(mergeRes.mergedDeletedKeys);
    saveLocalDeletedItems(mergeRes.mergedDeletedItems);
  } finally {
    isApplyingRemote = false;
  }

  if (changedKeys > 0) {
    try {
      invalidateWatchHistoryCaches();
    } catch {
      // ignore
    }
    try {
      applyAllSettingsToDocument();
    } catch {
      // ignore
    }
    window.dispatchEvent(new Event("rabtv_settings_updated"));
    window.dispatchEvent(new Event("rabtv_holiday_updated"));
    window.dispatchEvent(new Event(MASCOT_UPDATED_EVENT));
    window.dispatchEvent(new Event(PROFILES_UPDATED_EVENT));
    window.dispatchEvent(new Event("rabtv_watch_history_updated"));
    window.dispatchEvent(new Event("rabtv_catalog_updated"));
    window.dispatchEvent(new Event("rabtv_disliked_updated"));
    window.dispatchEvent(new Event("rabtv_live_catalog_updated"));
    window.dispatchEvent(new Event("rabtv_referrals_updated"));
  }
  return changedKeys;
}

// ─── Core Two-Way Pull-Before-Push Sync Routine ──────────────────────────────

export async function runCloudProfileSync(options?: {
  force?: boolean;
  reason?: string;
  keepalive?: boolean;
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
    const isOfflineNow = typeof navigator !== "undefined" && navigator.onLine === false;
    const prevMeta = loadLastSyncMeta();

    if (isOfflineNow) {
      currentStatus = {
        ...currentStatus,
        enabled: true,
        accountKey,
        state: "cached_offline",
        lastSyncedAt: prevMeta.accountKey === accountKey ? prevMeta.lastSyncedAt : 0,
        confirmedCloudSavedAt:
          prevMeta.accountKey === accountKey ? prevMeta.confirmedCloudSavedAt : 0,
        hasPendingChanges: pendingDirty,
        error: "Offline — showing cached local profile. Pending edits will sync when back online.",
      };
      emitStatus();
      return currentStatus;
    }

    currentStatus = {
      ...currentStatus,
      enabled: true,
      accountKey,
      state: "syncing",
      hasPendingChanges: pendingDirty,
      error: undefined,
    };
    emitStatus();

    try {
      // STEP 1 (STRICT PULL-BEFORE-PUSH): Always read remote vault FIRST before writing anything!
      const readRes = await readCloudSyncVault(Boolean(options?.force));
      if (!readRes.ok) {
        currentStatus = {
          ...currentStatus,
          state: "error",
          hasPendingChanges: pendingDirty,
          error: readRes.error || "Sync unavailable — local changes kept safely for retry.",
        };
        emitStatus();
        return currentStatus;
      }

      const vault = readRes.vault;
      const legacyLookupKeys = getLegacyAccountLookupKeys(accountKey);
      const { snapshot: remoteAcct, migratedFromKeys } =
        resolveRemoteSnapshotWithLegacyMigration(vault, accountKey, legacyLookupKeys);

      const { values: localValues, timestamps: localTs } = collectLocalSyncableValues();
      const localDeletedKeys = loadLocalDeletedKeys();
      const localDeletedItems = loadLocalDeletedItems();

      const hasSyncedThisAccountBefore =
        prevMeta.accountKey === accountKey && prevMeta.lastSyncedAt > 0;
      const isFreshLocalStore =
        hydratedAccountKey !== accountKey && !hasSyncedThisAccountBefore;

      const now = Date.now();
      const mergeRes = mergeAccountSnapshotsPure({
        localValues,
        localTimestamps: localTs,
        localDeletedKeys,
        localDeletedItems,
        remoteSnapshot: remoteAcct,
        isFreshLocalStore,
        now,
      });

      // STEP 2: Apply remote / merged values locally BEFORE considering any remote push!
      let appliedLocalCount = 0;
      if (mergeRes.localDiffersFromMerged) {
        appliedLocalCount = applyMergedValuesToLocalStorage(mergeRes);
      } else {
        saveLocalKeyTimestamps(mergeRes.mergedTimestamps);
        saveLocalDeletedKeys(mergeRes.mergedDeletedKeys);
        saveLocalDeletedItems(mergeRes.mergedDeletedItems);
      }

      // Mark initial pull complete for this account now that remote data has been safely hydrated
      hydratedAccountKey = accountKey;

      // STEP 3: Only push to cloud if there is real merged/migrated state to persist
      //         AND we are NOT pushing an empty blank local store over an existing remote record!
      const shouldPushRemote =
        (mergeRes.remoteDiffersFromMerged ||
          pendingDirty ||
          migratedFromKeys.length > 0) &&
        Object.keys(mergeRes.mergedValues).length > 0;

      let pushedRemote = false;
      let confirmedCloudSavedAt =
        prevMeta.accountKey === accountKey ? prevMeta.confirmedCloudSavedAt : 0;

      if (shouldPushRemote) {
        // Non-destructive v1 backup before writing v2 schema for the first time
        if (vault.v === 1 && !vault.legacyArchiveV1) {
          vault.legacyArchiveV1 = JSON.parse(JSON.stringify(vault.accounts || {}));
        }

        const displayName =
          mergeRes.mergedValues["rabtv_profile_name"] ||
          getCurrentWebSession()?.username ||
          accountKey;
        const platform = isNativeAndroidApp()
          ? "Android APK"
          : detectWebPlatformLabel();

        vault.accounts[accountKey] = {
          schemaVersion: 2,
          accountKey,
          migratedFromKeys: migratedFromKeys.length > 0 ? migratedFromKeys : undefined,
          displayName,
          updatedAt: now,
          lastDeviceId: getOrCreateDeviceId(),
          lastPlatform: platform,
          values: mergeRes.mergedValues,
          keyTimestamps: mergeRes.mergedTimestamps,
          deletedKeys: mergeRes.mergedDeletedKeys,
          deletedItems: mergeRes.mergedDeletedItems,
        };

        const writeRes = await writeCloudSyncVault(vault, {
          keepalive: options?.keepalive,
        });
        if (!writeRes.ok) {
          // NEVER falsely report saved! Retain pendingDirty for safe automatic retry.
          pendingDirty = true;
          currentStatus = {
            ...currentStatus,
            state: "error",
            initialPullDone: true,
            hasPendingChanges: true,
            confirmedCloudSavedAt,
            error: writeRes.error || "Could not save changes to cloud. Will retry automatically.",
          };
          emitStatus();
          return currentStatus;
        }
        pushedRemote = true;
        pendingDirty = false;
        confirmedCloudSavedAt = now;
      } else if (remoteAcct) {
        confirmedCloudSavedAt = Math.max(confirmedCloudSavedAt, remoteAcct.updatedAt || now);
      }

      saveLastSyncMeta(accountKey, now, confirmedCloudSavedAt);
      currentStatus = {
        enabled: true,
        accountKey,
        state: "synced",
        lastSyncedAt: now,
        confirmedCloudSavedAt,
        hasPendingChanges: false,
        initialPullDone: true,
        lastDirection:
          appliedLocalCount > 0 && pushedRemote
            ? "merged"
            : pushedRemote
              ? "push"
              : "pull",
        syncedKeyCount: Object.keys(mergeRes.mergedValues).length,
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

/**
 * Awaits the initial cloud profile pull immediately after authentication BEFORE
 * default household profiles are initialized on a cleared/reinstalled device.
 */
export async function hydrateCloudProfileBeforeInit(): Promise<CloudSyncStatus> {
  installStorageMutationHook();
  return runCloudProfileSync({ force: true, reason: "pre_init_hydrate" });
}

export async function triggerManualCloudSyncNow(): Promise<CloudSyncStatus> {
  pendingDirty = true;
  return runCloudProfileSync({ force: true, reason: "manual" });
}

// ─── Automatic localStorage Mutation Interceptor (Pull-Before-Push Safe!) ────

function scheduleDebouncedPush(delayMs: number): void {
  if (typeof window === "undefined") return;
  const activeKey = getActiveCloudSyncAccountKey();
  // Do NOT schedule a push before initial pull completes for this account!
  if (!activeKey || hydratedAccountKey !== activeKey) return;

  pendingDirty = true;
  currentStatus = { ...currentStatus, hasPendingChanges: true };
  if (debounceTimer !== null) window.clearTimeout(debounceTimer);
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
        const activeKey = getActiveCloudSyncAccountKey();
        const isHydrated = Boolean(activeKey && hydratedAccountKey === activeKey);
        const now = Date.now();

        if (isHydrated) {
          detectAndRecordRemovedCollectionItems(key, prevVal, String(value), now);
          recordLocalKeyMutation(key, now);
          scheduleDebouncedPush(
            isPlaybackProgressKey(key) ? PLAYBACK_DEBOUNCE_MS : NORMAL_DEBOUNCE_MS
          );
        } else {
          // Pre-hydration boot default write: tag with timestamp 1 so cloud ALWAYS wins!
          const existingTs = loadLocalKeyTimestamps()[key] || 0;
          if (existingTs === 0) {
            recordLocalKeyMutation(key, 1);
          }
        }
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
        const activeKey = getActiveCloudSyncAccountKey();
        if (activeKey && hydratedAccountKey === activeKey) {
          recordLocalKeyDeletion(key, Date.now());
          scheduleDebouncedPush(NORMAL_DEBOUNCE_MS);
        }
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

  // 1. Immediate startup pull (0ms delay so fresh logins restore BEFORE user edits)
  void runCloudProfileSync({ force: true, reason: "startup" });

  // 2. Periodic gentle pull while tab/app is visible (ETag-cached)
  heartbeatTimer = window.setInterval(() => {
    if (!document.hidden && getActiveCloudSyncAccountKey()) {
      void runCloudProfileSync({ force: false, reason: "heartbeat" });
    }
  }, HEARTBEAT_PULL_MS);

  // 3. Flush reliably on app backgrounding, window blur, online reconnect & pagehide
  const flushNowIfDirty = (reason: string, keepalive = false) => {
    const activeKey = getActiveCloudSyncAccountKey();
    if (!activeKey || hydratedAccountKey !== activeKey || !pendingDirty) return;
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    void runCloudProfileSync({ force: true, reason, keepalive });
  };

  const onVisibility = () => {
    if (!getActiveCloudSyncAccountKey()) return;
    if (document.hidden) {
      flushNowIfDirty("background_flush", true);
    } else {
      void runCloudProfileSync({ force: true, reason: "resume_pull" });
    }
  };

  const onWindowBlur = () => {
    flushNowIfDirty("blur_flush", false);
  };

  const onOnline = () => {
    if (getActiveCloudSyncAccountKey()) {
      void runCloudProfileSync({ force: true, reason: "online_recovery" });
    }
  };

  const onPageHide = () => {
    flushNowIfDirty("pagehide_flush", true);
  };

  const onAppEvent = () => {
    if (!isApplyingRemote) {
      scheduleDebouncedPush(NORMAL_DEBOUNCE_MS);
    }
  };

  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("blur", onWindowBlur);
  window.addEventListener("online", onOnline);
  window.addEventListener("pagehide", onPageHide);
  window.addEventListener("rabtv_settings_updated", onAppEvent);
  window.addEventListener(MASCOT_UPDATED_EVENT, onAppEvent);
  window.addEventListener(PROFILES_UPDATED_EVENT, onAppEvent);
  window.addEventListener("rabtv_holiday_updated", onAppEvent);

  return () => {
    syncInitialized = false;
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (heartbeatTimer !== null) {
      window.clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("blur", onWindowBlur);
    window.removeEventListener("online", onOnline);
    window.removeEventListener("pagehide", onPageHide);
    window.removeEventListener("rabtv_settings_updated", onAppEvent);
    window.removeEventListener(MASCOT_UPDATED_EVENT, onAppEvent);
    window.removeEventListener(PROFILES_UPDATED_EVENT, onAppEvent);
    window.removeEventListener("rabtv_holiday_updated", onAppEvent);
  };
}
