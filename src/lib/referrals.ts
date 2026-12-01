// src/lib/referrals.ts
/**
 * ============================================================================
 * RABBiT TV — PERMANENT HARDWIRED REFERRAL ENGINE & IMMUTABLE AUDIT LEDGER
 * ============================================================================
 * 100% GitHub Gist-backed (Zero external servers or domains).
 *
 * Corporate-Grade Integrity & Anti-Loss Safeguards:
 *  1. NEVER-CHANGING HARDWIRED REFERRAL CODES:
 *     - Persisted across 3 self-healing local layers: IndexedDB + localStorage +
 *       1-year Cookie (survives cache wipes, WebView reloads, and APK updates).
 *     - Cloud-authoritative identity matching BEFORE minting any new code:
 *       matches existing cloud profiles by saved code, Web login username,
 *       deviceId, hardware attestation hash, Admin anchor, or profile+payout.
 *     - Automatically recovers & rebinds the original canonical code if an app
 *       update previously generated a duplicate code, merging any alias codes
 *       so zero referrals are ever orphaned.
 *  2. SEPARATE APPEND-ONLY SHA-256 HASH-CHAINED BACKUP LOG (`referrals_audit_ledger.json`):
 *     - Stored in its own dedicated Gist file alongside `referrals.json`.
 *     - Every registration, referral claim, status change, payout, merge, and
 *       reinstatement is atomically appended with exact date, hour, minute,
 *       second, UTC ISO timestamp, referrer/referred device IDs, hardware hashes,
 *       platform labels, and a SHA-256 chain hash (`prevHash` -> `entryHash`).
 *  3. 1-TAP ADMIN VERIFICATION & REINSTATEMENT:
 *     - Admin can verify the full SHA-256 hash chain, search backup records by
 *       account/date/device, reinstate any missing referral with 1 tap, or merge
 *       duplicate referral codes permanently.
 *  4. SERIALIZED ATOMIC GIST TRANSACTIONS:
 *     - Every write executes inside `runSerializedGistTransaction` and updates
 *       both `referrals.json` and `referrals_audit_ledger.json` in one atomic PATCH.
 */

import { getOrCreateDeviceId, purgeOldTmdbCaches } from "./settings";
import {
  isGistConfigured,
  readGistJsonFile,
  patchGistFilesSerialized,
  runSerializedGistTransaction,
  generateSecureId,
} from "./gist-client";
import {
  computeHardwareAttestationHash,
  detectWebPlatformLabel,
  isNativeAndroidApp,
} from "./web-device-crypto";
import { getCurrentWebSession } from "./web-auth-client";

// ──────────────────────────────────────────────────────────────
// Referral Program Configuration (Unlimited Referrals + Step-Up)
// ──────────────────────────────────────────────────────────────
export const LIFETIME_PRICE_CAD = 20;
export const MIN_CONFIRMED_REFERRALS = 5;
export const PAYOUT_PER_EXTRA_REFERRAL_CAD = 5; // Tier 1 rate: Friends #6 – #100
export const STEP_UP_CONFIRMED_THRESHOLD = 100; // After 100 confirmed paid friends -> $10/friend
export const STEP_UP_PAYOUT_CAD = 10; // Tier 2 rate: Friends #101+

export type PayoutMethod = "e-Transfer" | "PayPal" | "Cash";
export const PAYOUT_METHODS: PayoutMethod[] = ["e-Transfer", "PayPal", "Cash"];

export type ReferralStatus =
  | "pending"
  | "confirmed_paid"
  | "scam_attempt"
  | "rejected";

export type ReferralPayoutTier =
  | "unlock_threshold" // Confirmed #1..#5 ($0 unlock minimum)
  | "tier1_5" // Confirmed #6..#100 ($5/friend)
  | "tier2_10" // Confirmed #101+ ($10/friend)
  | "non_payable"; // Pending, Scam Attempt, or Refused/Rejected ($0)

export interface ReferrerProfile {
  code: string; // Permanent canonical code e.g. "RAB-KYLE-4F9A"
  name: string;
  deviceId: string;
  /** Additional device IDs bound to this permanent account across app updates */
  boundDeviceIds?: string[];
  /** Cross-update hardware attestation hashes bound to this account */
  boundHardwareHashes?: string[];
  /** Any legacy/duplicate codes permanently merged into this canonical code */
  aliasCodes?: string[];
  /** Web username bound on registration if using GitHub Pages web app */
  webUsername?: string;
  /** Platform label captured on registration (e.g. Android APK, Windows Desktop) */
  platformLabel?: string;
  /** Canonical Admin account anchor flag */
  isAdminAccount?: boolean;
  /** Permanently locks code against regeneration */
  codeLocked?: boolean;
  payoutMethod?: PayoutMethod;
  payoutInfo?: string; // e-Transfer email/phone, PayPal email/@handle, or Cash contact
  revoked?: boolean;
  revokedAt?: number;
  revokedReason?: string;
  createdAt: number;
  lastSyncedAt?: number;
}

export interface ReferralEntry {
  id: string;
  referrerCode: string;
  /** Preserves original code if an alias code was later merged into canonical */
  originalReferrerCode?: string;
  referrerName: string;
  referrerDeviceId: string;
  referrerHardwareHash?: string;
  referrerWebUsername?: string;
  referrerPlatform?: string;
  referredName: string;
  referredDeviceId: string;
  referredHardwareHash?: string;
  referredWebUsername?: string;
  referredPlatform?: string;
  referredContact?: string; // Optional name/email/phone to verify $20 payment
  status: ReferralStatus;
  subscriptionPrice: number;
  createdAt: number;
  confirmedAt?: number;
  flaggedScamAt?: number;
  reimbursedAt?: number;
  reimbursedPayoutId?: string;
  reimbursedAmount?: number;
  /** Cross-reference to the immutable SHA-256 backup ledger entry */
  auditEntryId?: string;
  auditHash?: string;
  reinstatedAt?: number;
  reinstatedFromAuditId?: string;
  note?: string;
}

export interface PayoutRecord {
  id: string;
  referrerCode: string;
  referrerName: string;
  amount: number;
  method: PayoutMethod | string;
  payoutDetailsUsed?: string;
  reimbursedReferralIds?: string[];
  overpaymentOverride?: boolean;
  note?: string;
  paidAt: number;
}

export interface ReferralSystemData {
  profiles: Record<string, ReferrerProfile>;
  referrals: ReferralEntry[];
  payouts: PayoutRecord[];
  updatedAt: number;
}

// ─── Immutable Cryptographic Backup Audit Ledger Types ──────────────────────

export type ReferralAuditEventType =
  | "PROFILE_REGISTERED"
  | "REFERRAL_CLAIMED"
  | "REFERRAL_MANUAL_ADDED"
  | "REFERRAL_STATUS_CHANGED"
  | "PAYOUT_RECORDED"
  | "REFERRAL_REINSTATED"
  | "CODE_RECOVERED_OR_MERGED"
  | "REFERRER_REVOKED"
  | "REFERRER_RESTORED"
  | "BACKUP_SNAPSHOT";

export interface ReferralAuditEntry {
  seq: number;
  id: string;
  eventType: ReferralAuditEventType;
  recordedAtMs: number;
  recordedAtIso: string;
  recordedDate: string; // e.g. "2026-11-30"
  recordedTime: string; // e.g. "22:54:12" (exact hour:minute:second)
  referrerCode: string;
  referrerName: string;
  referrerDeviceId: string;
  referrerHardwareHash?: string;
  referrerWebUsername?: string;
  referrerPlatform?: string;
  referrerIsAdmin?: boolean;
  referralId?: string;
  referredName?: string;
  referredDeviceId?: string;
  referredHardwareHash?: string;
  referredWebUsername?: string;
  referredPlatform?: string;
  referredContact?: string;
  status?: ReferralStatus;
  previousStatus?: ReferralStatus;
  subscriptionPrice?: number;
  amount?: number;
  payoutMethod?: string;
  mergedFromCode?: string;
  note?: string;
  prevHash: string;
  entryHash: string;
}

export interface ReferralAuditLedger {
  v: 2;
  updatedAt: number;
  entries: ReferralAuditEntry[];
}

export interface AuditLedgerIntegrityReport {
  valid: boolean;
  totalEntries: number;
  brokenAtSeq?: number;
  latestHash: string;
  verifiedAt: number;
}

export interface IdentityAnchor {
  deviceId: string;
  hardwareHash: string;
  webUsername: string;
  profileName: string;
  normalizedName: string;
  platformLabel: string;
  isAdmin: boolean;
  payoutInfo: string;
}

/** Enriched referral entry with live slot number, tier rate, and reimbursement state */
export interface EnrichedReferralEntry extends ReferralEntry {
  confirmedSlotNumber: number | null; // 1-based rank among confirmed_paid friends
  payoutTier: ReferralPayoutTier;
  payoutRate: number; // $0, $5, or $10
  isPayable: boolean; // true only for confirmed_paid #6+
  isReimbursed: boolean; // true if already paid out to the referrer
}

export interface ReferrerSummary {
  code: string;
  name: string;
  deviceId: string;
  aliasCodes: string[];
  boundDeviceCount: number;
  codeLocked: boolean;
  payoutMethod: PayoutMethod;
  payoutInfo: string;
  revoked: boolean;
  revokedReason?: string;
  pendingCount: number;
  confirmedPaidCount: number;
  scamCount: number; // Includes scam_attempt + legacy rejected
  rejectedCount: number;
  scamRatePct: number;
  isHighScamRisk: boolean;
  remainingToUnlock: number;
  isPayoutUnlocked: boolean;
  isStepUpTier: boolean; // true once >= 100 confirmed paid friends
  nextPayoutRate: number; // $5 or $10 for the next qualifying friend
  remainingToStepUp: number;
  billableReferrals: number; // Confirmed friends #6+
  tier1BillableCount: number; // Confirmed #6..#100
  tier2BillableCount: number; // Confirmed #101+
  reimbursedCount: number;
  unreimbursedCount: number;
  totalEarned: number;
  totalPaidOut: number;
  balanceOwed: number;
  grossRevenueGenerated: number;
  referrals: EnrichedReferralEntry[];
  unreimbursedBillableReferrals: EnrichedReferralEntry[];
  payouts: PayoutRecord[];
}

export interface PayoutAllocationPreview {
  requestedAmount: number;
  maxPayableOwed: number;
  selectedReferrals: EnrichedReferralEntry[];
  coveredAmount: number;
  isOverpayment: boolean;
  overpaymentExcess: number;
  unallocatedRemainder: number;
  alreadyReimbursedCount: number;
  excludedScamOrPendingCount: number;
  warnings: string[];
}

export interface FleetReferralTotals {
  totalReferrers: number;
  revokedReferrers: number;
  highScamRiskReferrers: number;
  pendingApprovals: number;
  totalConfirmedPaid: number;
  totalScamAttempts: number;
  totalGrossRevenue: number;
  totalEarnedByReferrers: number;
  totalPaidOut: number;
  totalOwedNow: number;
}

// ──────────────────────────────────────────────────────────────
// Storage, Triple-Layer Vault & Gist Constants
// ──────────────────────────────────────────────────────────────
const MY_REFERRAL_CODE_KEY = "rabtv_my_referral_code_v1";
const MY_REFERRAL_COOKIE = "rabtv_ref_code_v2";
const CLAIMED_REFERRAL_CODE_KEY = "rabtv_claimed_referral_code_v1";
const CLAIMED_REFERRAL_COOKIE = "rabtv_ref_claimed_v2";
const MY_PAYOUT_METHOD_KEY = "rabtv_my_payout_method_v1";
const MY_PAYOUT_INFO_KEY = "rabtv_my_payout_info_v1";
const REFERRAL_CACHE_KEY = "rabtv_cache_referrals_v1";
const AUDIT_CACHE_KEY = "rabtv_cache_referrals_audit_v2";
const REF_IDB_NAME = "rabtv_referral_identity_vault_v2";
const REF_IDB_STORE = "permanent_binding";

const PRIMARY_GIST_FILE = "referrals.json";
const AUDIT_GIST_FILE = "referrals_audit_ledger.json";
const MAX_AUDIT_ENTRIES = 2500;
const CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes

let memoryCache: { fetchedAt: number; data: ReferralSystemData } | null = null;
let memoryAuditCache: { fetchedAt: number; ledger: ReferralAuditLedger } | null = null;
let cachedHardwareHash: string | null = null;

function emptySystemData(): ReferralSystemData {
  return {
    profiles: {},
    referrals: [],
    payouts: [],
    updatedAt: Date.now(),
  };
}

function emptyAuditLedger(): ReferralAuditLedger {
  return {
    v: 2,
    updatedAt: Date.now(),
    entries: [],
  };
}

function sanitizeText(raw: unknown, maxLen = 80): string {
  return String(raw ?? "")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, maxLen);
}

export function normalizePayoutMethod(raw?: string): PayoutMethod {
  const lower = String(raw || "").trim().toLowerCase();
  if (lower === "paypal") return "PayPal";
  if (lower === "cash") return "Cash";
  return "e-Transfer";
}

export function normalizeReferralCode(raw: string): string {
  return String(raw || "")
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "")
    .trim()
    .slice(0, 24);
}

function normalizeNameForMatch(raw?: string): string {
  return String(raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function safeWriteJson(key: string, payload: unknown): void {
  if (typeof window === "undefined") return;
  const serialized = JSON.stringify(payload);
  try {
    localStorage.setItem(key, serialized);
  } catch {
    try {
      purgeOldTmdbCaches();
      localStorage.setItem(key, serialized);
    } catch {
      // Ignore storage quota errors on low-storage sticks
    }
  }
}

function emitReferralUpdate(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("rabtv_referrals_updated"));
  }
}

// ──────────────────────────────────────────────────────────────
// Triple-Layer Self-Healing Local Vault (IndexedDB + localStorage + Cookie)
// ──────────────────────────────────────────────────────────────

function openReferralIdb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(REF_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(REF_IDB_STORE)) {
          db.createObjectStore(REF_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGetString(key: string): Promise<string> {
  const db = await openReferralIdb();
  if (!db) return "";
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(REF_IDB_STORE, "readonly");
      const req = tx.objectStore(REF_IDB_STORE).get(key);
      req.onsuccess = () => {
        db.close();
        resolve(typeof req.result === "string" ? req.result : "");
      };
      req.onerror = () => {
        db.close();
        resolve("");
      };
    } catch {
      db.close();
      resolve("");
    }
  });
}

async function idbSetString(key: string, value: string): Promise<void> {
  const db = await openReferralIdb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(REF_IDB_STORE, "readwrite");
      tx.objectStore(REF_IDB_STORE).put(value, key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

function readRefCookie(name: string): string {
  if (typeof document === "undefined") return "";
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = document.cookie.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : "";
}

function writeRefCookie(name: string, value: string): void {
  if (typeof document === "undefined" || !value) return;
  const isHttps = typeof window !== "undefined" && window.location.protocol === "https:";
  const maxAge = 365 * 24 * 60 * 60; // 1 year
  const secureFlag = isHttps ? "; Secure" : "";
  try {
    document.cookie = `${name}=${encodeURIComponent(value)}; Max-Age=${maxAge}; Path=/; SameSite=Lax${secureFlag}`;
  } catch {
    // ignore restricted cookie contexts
  }
}

export async function persistCanonicalReferralCodeLocally(code: string): Promise<string> {
  const norm = normalizeReferralCode(code);
  if (!norm || norm.length < 6) return "";
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(MY_REFERRAL_CODE_KEY, norm);
    } catch {
      // ignore
    }
    writeRefCookie(MY_REFERRAL_COOKIE, norm);
    await idbSetString("canonical_code", norm);
  }
  return norm;
}

async function readSelfHealedLocalReferralCode(): Promise<string> {
  if (typeof window === "undefined") return "";
  const fromLs = normalizeReferralCode(localStorage.getItem(MY_REFERRAL_CODE_KEY) || "");
  const fromCookie = normalizeReferralCode(readRefCookie(MY_REFERRAL_COOKIE));
  const fromIdb = normalizeReferralCode(await idbGetString("canonical_code"));

  const best =
    (fromIdb.length >= 6 && fromIdb) ||
    (fromLs.length >= 6 && fromLs) ||
    (fromCookie.length >= 6 && fromCookie) ||
    "";

  if (best) {
    if (fromLs !== best) {
      try {
        localStorage.setItem(MY_REFERRAL_CODE_KEY, best);
      } catch {
        // ignore
      }
    }
    if (fromCookie !== best) writeRefCookie(MY_REFERRAL_COOKIE, best);
    if (fromIdb !== best) await idbSetString("canonical_code", best);
  }
  return best;
}

async function persistClaimedCodeLocally(code: string): Promise<void> {
  const norm = normalizeReferralCode(code);
  if (!norm) return;
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(CLAIMED_REFERRAL_CODE_KEY, norm);
    } catch {
      // ignore
    }
    writeRefCookie(CLAIMED_REFERRAL_COOKIE, norm);
    await idbSetString("claimed_code", norm);
  }
}

export async function getSelfHealedClaimedReferralCode(): Promise<string> {
  if (typeof window === "undefined") return "";
  const fromLs = normalizeReferralCode(localStorage.getItem(CLAIMED_REFERRAL_CODE_KEY) || "");
  const fromCookie = normalizeReferralCode(readRefCookie(CLAIMED_REFERRAL_COOKIE));
  const fromIdb = normalizeReferralCode(await idbGetString("claimed_code"));
  const best = fromIdb || fromLs || fromCookie || "";
  if (best) {
    await persistClaimedCodeLocally(best);
  }
  return best;
}

// ──────────────────────────────────────────────────────────────
// Cryptographic SHA-256 Hash Chain & Identity Anchor Builders
// ──────────────────────────────────────────────────────────────

async function sha256Hex(input: string): Promise<string> {
  const te = new TextEncoder();
  const data = te.encode(input);
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const buf = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Deterministic fallback hash for non-secure dev environments
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, "0") +
    (h2 >>> 0).toString(16).padStart(8, "0") +
    (Math.imul(h1 ^ h2, 2246822507) >>> 0).toString(16).padStart(8, "0") +
    (Math.imul(h2 ^ h1, 3266489909) >>> 0).toString(16).padStart(8, "0")
  );
}

function formatDateAndTimeParts(ms: number): {
  iso: string;
  date: string;
  time: string;
} {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  return { iso: d.toISOString(), date, time };
}

export async function getCurrentIdentityAnchor(
  overrideName?: string,
  overridePayoutInfo?: string
): Promise<IdentityAnchor> {
  const deviceId = getOrCreateDeviceId();
  if (!cachedHardwareHash) {
    try {
      cachedHardwareHash = await computeHardwareAttestationHash();
    } catch {
      cachedHardwareHash = `hw_fallback_${deviceId.slice(-10)}`;
    }
  }

  const webSession = getCurrentWebSession();
  const webUsername = (webSession?.username || "").trim().toLowerCase();
  const profileName = sanitizeText(
    overrideName ||
      (typeof window !== "undefined" ? localStorage.getItem("rabtv_profile_name") : "") ||
      webUsername ||
      "Member",
    40
  );
  const isAdmin =
    typeof window !== "undefined" && localStorage.getItem("rabtv_is_admin") === "true";
  const platformLabel = isNativeAndroidApp()
    ? "Android APK"
    : detectWebPlatformLabel();
  const payoutInfo = sanitizeText(
    overridePayoutInfo !== undefined ? overridePayoutInfo : getSavedPayoutInfo(),
    100
  );

  return {
    deviceId,
    hardwareHash: cachedHardwareHash,
    webUsername,
    profileName,
    normalizedName: normalizeNameForMatch(profileName),
    platformLabel,
    isAdmin,
    payoutInfo,
  };
}

async function computeAuditEntryHash(
  entryWithoutHash: Omit<ReferralAuditEntry, "entryHash">
): Promise<string> {
  const canonical = JSON.stringify({
    seq: entryWithoutHash.seq,
    id: entryWithoutHash.id,
    eventType: entryWithoutHash.eventType,
    recordedAtMs: entryWithoutHash.recordedAtMs,
    referrerCode: entryWithoutHash.referrerCode,
    referrerDeviceId: entryWithoutHash.referrerDeviceId,
    referralId: entryWithoutHash.referralId || "",
    referredName: entryWithoutHash.referredName || "",
    referredDeviceId: entryWithoutHash.referredDeviceId || "",
    status: entryWithoutHash.status || "",
    amount: entryWithoutHash.amount || 0,
    mergedFromCode: entryWithoutHash.mergedFromCode || "",
    prevHash: entryWithoutHash.prevHash,
  });
  return sha256Hex(canonical);
}

async function appendAuditEntry(
  ledger: ReferralAuditLedger,
  payload: Omit<
    ReferralAuditEntry,
    "seq" | "id" | "recordedAtMs" | "recordedAtIso" | "recordedDate" | "recordedTime" | "prevHash" | "entryHash"
  >,
  customTimestampMs?: number
): Promise<ReferralAuditEntry> {
  const entries = Array.isArray(ledger.entries) ? ledger.entries : [];
  const last = entries.length > 0 ? entries[entries.length - 1] : null;
  const seq = last ? last.seq + 1 : 1;
  const prevHash = last ? last.entryHash : "GENESIS";
  const now = customTimestampMs || Date.now();
  const parts = formatDateAndTimeParts(now);

  const draft: Omit<ReferralAuditEntry, "entryHash"> = {
    seq,
    id: generateSecureId("aud", 5),
    recordedAtMs: now,
    recordedAtIso: parts.iso,
    recordedDate: parts.date,
    recordedTime: parts.time,
    prevHash,
    ...payload,
  };

  const entryHash = await computeAuditEntryHash(draft);
  const fullEntry: ReferralAuditEntry = { ...draft, entryHash };
  ledger.entries = [...entries, fullEntry].slice(-MAX_AUDIT_ENTRIES);
  ledger.updatedAt = Date.now();
  return fullEntry;
}

// ──────────────────────────────────────────────────────────────
// Alias Resolution & Deterministic Hardwired Code Helpers
// ──────────────────────────────────────────────────────────────

/**
 * Builds a map from ANY alias code -> its canonical ReferrerProfile code.
 */
export function buildAliasToCanonicalMap(
  data: ReferralSystemData
): Map<string, string> {
  const map = new Map<string, string>();
  for (const [rawKey, prof] of Object.entries(data.profiles || {})) {
    const canon = normalizeReferralCode(prof?.code || rawKey);
    if (!canon) continue;
    map.set(canon, canon);
    for (const alias of prof?.aliasCodes || []) {
      const na = normalizeReferralCode(alias);
      if (na && na !== canon) {
        map.set(na, canon);
      }
    }
  }
  return map;
}

export function resolveCodeThroughAliases(
  code: string,
  data: ReferralSystemData
): string {
  const norm = normalizeReferralCode(code);
  if (!norm) return "";
  const map = buildAliasToCanonicalMap(data);
  return map.get(norm) || norm;
}

function countReferralsForCode(code: string, data: ReferralSystemData): {
  confirmed: number;
  total: number;
} {
  const norm = normalizeReferralCode(code);
  let confirmed = 0;
  let total = 0;
  for (const r of data.referrals || []) {
    if (
      normalizeReferralCode(r.referrerCode) === norm ||
      normalizeReferralCode(r.originalReferrerCode || "") === norm
    ) {
      total++;
      if (r.status === "confirmed_paid") confirmed++;
    }
  }
  return { confirmed, total };
}

/**
 * Locates ALL existing profiles in `referrals.json` that belong to the same user
 * based on hard identity anchors (saved code, webUsername, deviceId, hardwareHash,
 * Admin anchor, or exact name+payoutInfo) and selects the single canonical original code.
 */
function findMatchingProfilesForIdentity(
  data: ReferralSystemData,
  anchor: IdentityAnchor,
  localSavedCode: string
): { canonical: ReferrerProfile | null; duplicates: ReferrerProfile[] } {
  const profiles = Object.values(data.profiles || {});
  const matchedMap = new Map<string, { profile: ReferrerProfile; matchRank: number }>();

  const addMatch = (p: ReferrerProfile, rank: number) => {
    const norm = normalizeReferralCode(p.code);
    const prev = matchedMap.get(norm);
    if (!prev || rank < prev.matchRank) {
      matchedMap.set(norm, { profile: p, matchRank: rank });
    }
  };

  for (const p of profiles) {
    const pCode = normalizeReferralCode(p.code);
    const pAliases = (p.aliasCodes || []).map(normalizeReferralCode);
    const pDevices = new Set([p.deviceId, ...(p.boundDeviceIds || [])].filter(Boolean));
    const pHw = new Set(p.boundHardwareHashes || []);
    const pWeb = (p.webUsername || "").toLowerCase();
    const pNameNorm = normalizeNameForMatch(p.name);
    const pPayoutNorm = (p.payoutInfo || "").trim().toLowerCase();

    // 1. Exact Web Username match (strongest cross-device identifier)
    if (anchor.webUsername && pWeb && pWeb === anchor.webUsername) {
      addMatch(p, 1);
    }

    // 2. Exact Device ID match
    if (anchor.deviceId && pDevices.has(anchor.deviceId)) {
      addMatch(p, 2);
    }

    // 3. Exact Hardware Attestation Hash match (survives APK update / localStorage wipe!)
    if (anchor.hardwareHash && pHw.has(anchor.hardwareHash)) {
      addMatch(p, 3);
    }

    // 4. Canonical Admin Account match (prevents Admin updates from EVER spawning a second code!)
    if (
      anchor.isAdmin &&
      (p.isAdminAccount ||
        (anchor.normalizedName.length >= 3 && pNameNorm === anchor.normalizedName))
    ) {
      addMatch(p, 2);
    }

    // 5. Saved local code or alias match
    if (localSavedCode && (pCode === localSavedCode || pAliases.includes(localSavedCode))) {
      addMatch(p, 4);
    }

    // 6. Exact profile name + non-empty payout contact match
    if (
      anchor.normalizedName.length >= 3 &&
      anchor.payoutInfo.length >= 5 &&
      pNameNorm === anchor.normalizedName &&
      pPayoutNorm === anchor.payoutInfo.toLowerCase()
    ) {
      addMatch(p, 4);
    }
  }

  // Also check if any orphan referrals exist in `data.referrals` matching our deviceId, hardwareHash, or Admin name
  // even if their profile entry was somehow deleted from `data.profiles`!
  for (const r of data.referrals || []) {
    const rCode = normalizeReferralCode(r.referrerCode);
    if (!rCode || matchedMap.has(rCode)) continue;
    const sameDev = Boolean(anchor.deviceId && r.referrerDeviceId === anchor.deviceId);
    const sameHw = Boolean(
      anchor.hardwareHash && r.referrerHardwareHash === anchor.hardwareHash
    );
    const sameWeb = Boolean(
      anchor.webUsername &&
        r.referrerWebUsername &&
        r.referrerWebUsername.toLowerCase() === anchor.webUsername
    );
    const sameAdminName = Boolean(
      anchor.isAdmin &&
        anchor.normalizedName.length >= 3 &&
        normalizeNameForMatch(r.referrerName) === anchor.normalizedName
    );
    if (sameDev || sameHw || sameWeb || sameAdminName) {
      const recoveredProfile: ReferrerProfile = {
        code: rCode,
        name: r.referrerName || anchor.profileName,
        deviceId: r.referrerDeviceId || anchor.deviceId,
        boundDeviceIds: [r.referrerDeviceId, anchor.deviceId].filter(Boolean),
        boundHardwareHashes: [r.referrerHardwareHash || "", anchor.hardwareHash].filter(Boolean),
        webUsername: r.referrerWebUsername || anchor.webUsername || undefined,
        platformLabel: r.referrerPlatform || anchor.platformLabel,
        isAdminAccount: anchor.isAdmin || undefined,
        codeLocked: true,
        createdAt: r.createdAt || Date.now(),
      };
      addMatch(recoveredProfile, 1);
    }
  }

  const matched = Array.from(matchedMap.values());
  if (matched.length === 0) {
    return { canonical: null, duplicates: [] };
  }

  // Choose the ONE true canonical code:
  // Priority 1: Most confirmed_paid referrals
  // Priority 2: Most total referrals
  // Priority 3: Oldest createdAt timestamp (original registration always wins!)
  matched.sort((a, b) => {
    const ca = countReferralsForCode(a.profile.code, data);
    const cb = countReferralsForCode(b.profile.code, data);
    if (cb.confirmed !== ca.confirmed) return cb.confirmed - ca.confirmed;
    if (cb.total !== ca.total) return cb.total - ca.total;
    if ((a.profile.createdAt || 0) !== (b.profile.createdAt || 0)) {
      return (a.profile.createdAt || 0) - (b.profile.createdAt || 0);
    }
    return a.matchRank - b.matchRank;
  });

  return {
    canonical: matched[0].profile,
    duplicates: matched.slice(1).map((x) => x.profile),
  };
}

/**
 * Synchronous local getter (backward compatible).
 * Checks localStorage and Cookie immediately; call `resolveAndBindMyReferrerProfile`
 * on async boot for full IndexedDB + Cloud Gist self-healing.
 */
export function getOrCreateMyReferralCode(profileName?: string): string {
  if (typeof window === "undefined") return "RAB-USER-0000";

  const fromLs = normalizeReferralCode(
    localStorage.getItem(MY_REFERRAL_CODE_KEY) || ""
  );
  if (fromLs.length >= 6) {
    writeRefCookie(MY_REFERRAL_COOKIE, fromLs);
    return fromLs;
  }

  const fromCookie = normalizeReferralCode(readRefCookie(MY_REFERRAL_COOKIE));
  if (fromCookie.length >= 6) {
    try {
      localStorage.setItem(MY_REFERRAL_CODE_KEY, fromCookie);
    } catch {
      // ignore
    }
    return fromCookie;
  }

  // Check cached cloud referral data synchronously before minting anything!
  const cached = loadCachedData();
  if (cached) {
    const deviceId = getOrCreateDeviceId();
    const isAdmin = localStorage.getItem("rabtv_is_admin") === "true";
    const normName = normalizeNameForMatch(
      profileName || localStorage.getItem("rabtv_profile_name") || ""
    );
    const found = Object.values(cached.profiles || {}).find((p) => {
      const devs = [p.deviceId, ...(p.boundDeviceIds || [])];
      if (devs.includes(deviceId)) return true;
      if (isAdmin && (p.isAdminAccount || (normName && normalizeNameForMatch(p.name) === normName))) {
        return true;
      }
      return false;
    });
    if (found?.code) {
      const normFound = normalizeReferralCode(found.code);
      try {
        localStorage.setItem(MY_REFERRAL_CODE_KEY, normFound);
      } catch {
        // ignore
      }
      writeRefCookie(MY_REFERRAL_COOKIE, normFound);
      return normFound;
    }
  }

  const rawName =
    profileName || localStorage.getItem("rabtv_profile_name") || "USER";
  const cleanTag = rawName
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 4)
    .padEnd(4, "X");

  const deviceId = getOrCreateDeviceId();
  const deviceSuffix = deviceId
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(-4)
    .padStart(4, "7");

  const code = `RAB-${cleanTag}-${deviceSuffix}`;
  try {
    localStorage.setItem(MY_REFERRAL_CODE_KEY, code);
  } catch {
    // ignore
  }
  writeRefCookie(MY_REFERRAL_COOKIE, code);
  void idbSetString("canonical_code", code);
  return code;
}

export function getSavedPayoutMethod(): PayoutMethod {
  if (typeof window === "undefined") return "e-Transfer";
  return normalizePayoutMethod(
    localStorage.getItem(MY_PAYOUT_METHOD_KEY) || "e-Transfer"
  );
}

export function savePayoutMethodLocally(method: PayoutMethod): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(MY_PAYOUT_METHOD_KEY, normalizePayoutMethod(method));
  } catch {
    // ignore
  }
}

export function getSavedPayoutInfo(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(MY_PAYOUT_INFO_KEY) || "";
}

export function savePayoutInfoLocally(info: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(MY_PAYOUT_INFO_KEY, sanitizeText(info, 100));
  } catch {
    // ignore
  }
}

export function getClaimedReferralCode(): string {
  if (typeof window === "undefined") return "";
  return (
    localStorage.getItem(CLAIMED_REFERRAL_CODE_KEY) ||
    readRefCookie(CLAIMED_REFERRAL_COOKIE) ||
    ""
  );
}

export function isScamOrRefusedStatus(status: ReferralStatus): boolean {
  return status === "scam_attempt" || status === "rejected";
}

// ──────────────────────────────────────────────────────────────
// Core Tiered Accounting & FIFO Account Reimbursement Engine
// ──────────────────────────────────────────────────────────────

function getPayoutRateForSlot(slotNumber: number): {
  tier: ReferralPayoutTier;
  rate: number;
} {
  if (slotNumber <= MIN_CONFIRMED_REFERRALS) {
    return { tier: "unlock_threshold", rate: 0 };
  }
  if (slotNumber <= STEP_UP_CONFIRMED_THRESHOLD) {
    return { tier: "tier1_5", rate: PAYOUT_PER_EXTRA_REFERRAL_CAD };
  }
  return { tier: "tier2_10", rate: STEP_UP_PAYOUT_CAD };
}

export function computeReferrerSummary(
  code: string,
  data: ReferralSystemData
): ReferrerSummary {
  const canonicalCode = resolveCodeThroughAliases(code, data);
  const profile = data.profiles[canonicalCode];

  const matchingCodes = new Set<string>([canonicalCode]);
  for (const a of profile?.aliasCodes || []) {
    const na = normalizeReferralCode(a);
    if (na) matchingCodes.add(na);
  }

  const rawReferrals = (data.referrals || []).filter((r) =>
    matchingCodes.has(normalizeReferralCode(r.referrerCode))
  );

  const myPayouts = (data.payouts || [])
    .filter((p) => matchingCodes.has(normalizeReferralCode(p.referrerCode)))
    .sort((a, b) => (b.paidAt || 0) - (a.paidAt || 0));

  const explicitlyReimbursedIds = new Set<string>();
  let legacyUnlinkedPayoutDollars = 0;

  for (const p of myPayouts) {
    if (Array.isArray(p.reimbursedReferralIds) && p.reimbursedReferralIds.length > 0) {
      for (const id of p.reimbursedReferralIds) {
        explicitlyReimbursedIds.add(id);
      }
    } else {
      legacyUnlinkedPayoutDollars += Math.max(0, Number(p.amount) || 0);
    }
  }

  const confirmedChronological = rawReferrals
    .filter((r) => r.status === "confirmed_paid")
    .sort(
      (a, b) =>
        (a.confirmedAt || a.createdAt || 0) -
        (b.confirmedAt || b.createdAt || 0)
    );

  const slotMap = new Map<
    string,
    {
      slot: number;
      tier: ReferralPayoutTier;
      rate: number;
      isReimbursed: boolean;
    }
  >();

  let remainingLegacyDollars = legacyUnlinkedPayoutDollars;
  let tier1BillableCount = 0;
  let tier2BillableCount = 0;
  let totalEarned = 0;

  confirmedChronological.forEach((entry, idx) => {
    const slot = idx + 1;
    const { tier, rate } = getPayoutRateForSlot(slot);

    if (tier === "tier1_5") tier1BillableCount++;
    if (tier === "tier2_10") tier2BillableCount++;
    totalEarned += rate;

    let isReimbursed = false;
    if (rate > 0) {
      if (
        Boolean(entry.reimbursedAt) ||
        Boolean(entry.reimbursedPayoutId) ||
        explicitlyReimbursedIds.has(entry.id)
      ) {
        isReimbursed = true;
      } else if (remainingLegacyDollars >= rate) {
        isReimbursed = true;
        remainingLegacyDollars =
          Math.round((remainingLegacyDollars - rate) * 100) / 100;
      }
    }

    slotMap.set(entry.id, { slot, tier, rate, isReimbursed });
  });

  let pendingCount = 0;
  let confirmedPaidCount = 0;
  let scamCount = 0;
  let rejectedCount = 0;

  const enrichedReferrals: EnrichedReferralEntry[] = rawReferrals
    .map((r) => {
      if (r.status === "confirmed_paid") {
        confirmedPaidCount++;
        const meta = slotMap.get(r.id);
        const rate = meta?.rate ?? 0;
        return {
          ...r,
          confirmedSlotNumber: meta?.slot ?? null,
          payoutTier: meta?.tier ?? "unlock_threshold",
          payoutRate: rate,
          isPayable: rate > 0,
          isReimbursed: Boolean(meta?.isReimbursed),
        };
      }

      if (r.status === "pending") pendingCount++;
      if (r.status === "scam_attempt") scamCount++;
      if (r.status === "rejected") {
        rejectedCount++;
        scamCount++;
      }

      return {
        ...r,
        confirmedSlotNumber: null,
        payoutTier: "non_payable" as ReferralPayoutTier,
        payoutRate: 0,
        isPayable: false,
        isReimbursed: false,
      };
    })
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  const unreimbursedBillableReferrals = enrichedReferrals
    .filter((r) => r.status === "confirmed_paid" && r.isPayable && !r.isReimbursed)
    .sort(
      (a, b) =>
        (a.confirmedSlotNumber || 999999) - (b.confirmedSlotNumber || 999999)
    );

  const billableReferrals = tier1BillableCount + tier2BillableCount;
  const unreimbursedCount = unreimbursedBillableReferrals.length;
  const reimbursedCount = Math.max(0, billableReferrals - unreimbursedCount);

  const totalPaidOut =
    Math.round(
      myPayouts.reduce((sum, p) => sum + (Number(p.amount) || 0), 0) * 100
    ) / 100;

  const unpaidAccountDollars = unreimbursedBillableReferrals.reduce(
    (sum, r) => sum + r.payoutRate,
    0
  );
  const balanceOwed = Math.max(
    0,
    Math.round(
      Math.min(unpaidAccountDollars, Math.max(0, totalEarned - totalPaidOut)) *
        100
    ) / 100
  );

  const totalSubmitted = enrichedReferrals.length;
  const scamRatePct =
    totalSubmitted > 0 ? Math.round((scamCount / totalSubmitted) * 100) : 0;
  const isHighScamRisk =
    (scamCount >= 3 && scamRatePct >= 50) || scamCount >= 5;

  const isStepUpTier = confirmedPaidCount >= STEP_UP_CONFIRMED_THRESHOLD;
  const remainingToStepUp = Math.max(
    0,
    STEP_UP_CONFIRMED_THRESHOLD - confirmedPaidCount
  );

  const boundDevices = new Set(
    [profile?.deviceId, ...(profile?.boundDeviceIds || [])].filter(Boolean)
  );

  return {
    code: canonicalCode,
    name: profile?.name || rawReferrals[0]?.referrerName || "Member",
    deviceId: profile?.deviceId || rawReferrals[0]?.referrerDeviceId || "",
    aliasCodes: Array.from(
      new Set((profile?.aliasCodes || []).map(normalizeReferralCode))
    ).filter((c) => c && c !== canonicalCode),
    boundDeviceCount: Math.max(1, boundDevices.size),
    codeLocked: Boolean(profile?.codeLocked !== false),
    payoutMethod: normalizePayoutMethod(profile?.payoutMethod),
    payoutInfo: profile?.payoutInfo || "",
    revoked: Boolean(profile?.revoked),
    revokedReason: profile?.revokedReason,
    pendingCount,
    confirmedPaidCount,
    scamCount,
    rejectedCount,
    scamRatePct,
    isHighScamRisk,
    remainingToUnlock: Math.max(0, MIN_CONFIRMED_REFERRALS - confirmedPaidCount),
    isPayoutUnlocked: confirmedPaidCount >= MIN_CONFIRMED_REFERRALS,
    isStepUpTier,
    nextPayoutRate: isStepUpTier
      ? STEP_UP_PAYOUT_CAD
      : PAYOUT_PER_EXTRA_REFERRAL_CAD,
    remainingToStepUp,
    billableReferrals,
    tier1BillableCount,
    tier2BillableCount,
    reimbursedCount,
    unreimbursedCount,
    totalEarned,
    totalPaidOut,
    balanceOwed,
    grossRevenueGenerated: confirmedPaidCount * LIFETIME_PRICE_CAD,
    referrals: enrichedReferrals,
    unreimbursedBillableReferrals,
    payouts: myPayouts,
  };
}

export function previewPayoutAllocation(
  summary: ReferrerSummary,
  rawAmount: number
): PayoutAllocationPreview {
  const requestedAmount =
    isNaN(rawAmount) || rawAmount <= 0
      ? 0
      : Math.round(rawAmount * 100) / 100;
  const maxPayableOwed = summary.balanceOwed;

  const selectedReferrals: EnrichedReferralEntry[] = [];
  let remaining = requestedAmount;
  let coveredAmount = 0;

  for (const ref of summary.unreimbursedBillableReferrals) {
    if (ref.status !== "confirmed_paid" || !ref.isPayable || ref.isReimbursed) {
      continue;
    }
    if (remaining + 0.0001 >= ref.payoutRate) {
      selectedReferrals.push(ref);
      remaining = Math.round((remaining - ref.payoutRate) * 100) / 100;
      coveredAmount = Math.round((coveredAmount + ref.payoutRate) * 100) / 100;
    } else {
      break;
    }
  }

  const isOverpayment = requestedAmount > maxPayableOwed + 0.001;
  const overpaymentExcess = isOverpayment
    ? Math.round((requestedAmount - maxPayableOwed) * 100) / 100
    : 0;
  const unallocatedRemainder = Math.max(
    0,
    Math.round((requestedAmount - coveredAmount) * 100) / 100
  );

  const warnings: string[] = [];

  if (summary.revoked) {
    warnings.push(
      "This referrer's link is currently REVOKED. Double-check before sending funds."
    );
  }

  if (isOverpayment) {
    warnings.push(
      `OVERPAYMENT WARNING ($${overpaymentExcess.toFixed(
        2
      )} over owed): You are trying to pay $${requestedAmount.toFixed(
        2
      )}, but only $${maxPayableOwed.toFixed(
        2
      )} is owed for verified unpaid accounts. Some users may have already received funds for referred accounts, and scam/pending accounts are strictly unpayable.`
    );
  } else if (unallocatedRemainder > 0 && requestedAmount > 0) {
    warnings.push(
      `Amount $${requestedAmount.toFixed(
        2
      )} leaves $${unallocatedRemainder.toFixed(
        2
      )} unmatched (doesn't evenly match $${summary.nextPayoutRate} account tiers). Exact match for ${
        selectedReferrals.length
      } account(s) is $${coveredAmount.toFixed(2)}.`
    );
  }

  if (requestedAmount > 0 && selectedReferrals.length === 0 && !isOverpayment) {
    warnings.push(
      `Amount is too small to cover the next unpaid referral account ($${
        summary.unreimbursedBillableReferrals[0]?.payoutRate ??
        summary.nextPayoutRate
      }).`
    );
  }

  return {
    requestedAmount,
    maxPayableOwed,
    selectedReferrals,
    coveredAmount,
    isOverpayment,
    overpaymentExcess,
    unallocatedRemainder,
    alreadyReimbursedCount: summary.reimbursedCount,
    excludedScamOrPendingCount: summary.scamCount + summary.pendingCount,
    warnings,
  };
}

export function getAllReferrerSummaries(
  data: ReferralSystemData
): ReferrerSummary[] {
  const aliasMap = buildAliasToCanonicalMap(data);
  const codeSet = new Set<string>();

  for (const rawKey of Object.keys(data.profiles || {})) {
    const c = aliasMap.get(normalizeReferralCode(rawKey)) || normalizeReferralCode(rawKey);
    if (c) codeSet.add(c);
  }
  for (const r of data.referrals || []) {
    const c =
      aliasMap.get(normalizeReferralCode(r.referrerCode)) ||
      normalizeReferralCode(r.referrerCode);
    if (c) codeSet.add(c);
  }
  for (const p of data.payouts || []) {
    const c =
      aliasMap.get(normalizeReferralCode(p.referrerCode)) ||
      normalizeReferralCode(p.referrerCode);
    if (c) codeSet.add(c);
  }

  return Array.from(codeSet)
    .map((code) => computeReferrerSummary(code, data))
    .sort((a, b) => {
      if (b.balanceOwed !== a.balanceOwed) return b.balanceOwed - a.balanceOwed;
      if (b.pendingCount !== a.pendingCount)
        return b.pendingCount - a.pendingCount;
      if (b.confirmedPaidCount !== a.confirmedPaidCount) {
        return b.confirmedPaidCount - a.confirmedPaidCount;
      }
      return b.scamCount - a.scamCount;
    });
}

export function computeFleetReferralTotals(
  data: ReferralSystemData
): FleetReferralTotals {
  const summaries = getAllReferrerSummaries(data);
  let revokedReferrers = 0;
  let highScamRiskReferrers = 0;
  let pendingApprovals = 0;
  let totalConfirmedPaid = 0;
  let totalScamAttempts = 0;
  let totalEarnedByReferrers = 0;
  let totalPaidOut = 0;
  let totalOwedNow = 0;

  for (const s of summaries) {
    if (s.revoked) revokedReferrers++;
    if (s.isHighScamRisk) highScamRiskReferrers++;
    pendingApprovals += s.pendingCount;
    totalConfirmedPaid += s.confirmedPaidCount;
    totalScamAttempts += s.scamCount;
    totalEarnedByReferrers += s.totalEarned;
    totalPaidOut += s.totalPaidOut;
    totalOwedNow += s.balanceOwed;
  }

  return {
    totalReferrers: summaries.length,
    revokedReferrers,
    highScamRiskReferrers,
    pendingApprovals,
    totalConfirmedPaid,
    totalScamAttempts,
    totalGrossRevenue: totalConfirmedPaid * LIFETIME_PRICE_CAD,
    totalEarnedByReferrers,
    totalPaidOut,
    totalOwedNow,
  };
}

// ──────────────────────────────────────────────────────────────
// Private Gist Read / Write Engine (`referrals.json` + `referrals_audit_ledger.json`)
// ──────────────────────────────────────────────────────────────

function loadCachedData(): ReferralSystemData | null {
  if (memoryCache && Date.now() - memoryCache.fetchedAt < CACHE_TTL_MS) {
    return memoryCache.data;
  }
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(REFERRAL_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      parsed.data &&
      typeof parsed.fetchedAt === "number" &&
      Date.now() - parsed.fetchedAt < CACHE_TTL_MS
    ) {
      memoryCache = parsed;
      return parsed.data as ReferralSystemData;
    }
  } catch {
    // ignore corrupt cache
  }
  return null;
}

function saveCachedData(data: ReferralSystemData): void {
  const wrapped = { fetchedAt: Date.now(), data };
  memoryCache = wrapped;
  safeWriteJson(REFERRAL_CACHE_KEY, wrapped);
}

function loadCachedAuditLedger(): ReferralAuditLedger | null {
  if (memoryAuditCache && Date.now() - memoryAuditCache.fetchedAt < CACHE_TTL_MS) {
    return memoryAuditCache.ledger;
  }
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(AUDIT_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      parsed.ledger &&
      typeof parsed.fetchedAt === "number" &&
      Date.now() - parsed.fetchedAt < CACHE_TTL_MS
    ) {
      memoryAuditCache = parsed;
      return parsed.ledger as ReferralAuditLedger;
    }
  } catch {
    // ignore
  }
  return null;
}

function saveCachedAuditLedger(ledger: ReferralAuditLedger): void {
  const wrapped = { fetchedAt: Date.now(), ledger };
  memoryAuditCache = wrapped;
  safeWriteJson(AUDIT_CACHE_KEY, wrapped);
}

export async function fetchReferralSystemData(
  forceRefresh = false
): Promise<ReferralSystemData> {
  if (!forceRefresh) {
    const cached = loadCachedData();
    if (cached) return cached;
  }

  if (!isGistConfigured()) {
    return loadCachedData() || emptySystemData();
  }

  try {
    const parsed = await readGistJsonFile<Partial<ReferralSystemData> | null>(
      PRIMARY_GIST_FILE,
      null,
      { force: forceRefresh, maxAgeMs: CACHE_TTL_MS }
    );

    if (!parsed) {
      return loadCachedData() || emptySystemData();
    }

    const normalized: ReferralSystemData = {
      profiles:
        parsed &&
        typeof parsed.profiles === "object" &&
        !Array.isArray(parsed.profiles)
          ? (parsed.profiles as Record<string, ReferrerProfile>)
          : {},
      referrals: Array.isArray(parsed?.referrals) ? parsed.referrals : [],
      payouts: Array.isArray(parsed?.payouts) ? parsed.payouts : [],
      updatedAt: Number(parsed?.updatedAt) || Date.now(),
    };

    saveCachedData(normalized);
    return normalized;
  } catch (err) {
    console.error("Failed to fetch referrals.json from Gist:", err);
    return loadCachedData() || emptySystemData();
  }
}

export async function fetchReferralAuditLedger(
  forceRefresh = false
): Promise<ReferralAuditLedger> {
  if (!forceRefresh) {
    const cached = loadCachedAuditLedger();
    if (cached) return cached;
  }

  if (!isGistConfigured()) {
    return loadCachedAuditLedger() || emptyAuditLedger();
  }

  try {
    const parsed = await readGistJsonFile<Partial<ReferralAuditLedger> | null>(
      AUDIT_GIST_FILE,
      null,
      { force: forceRefresh, maxAgeMs: CACHE_TTL_MS }
    );

    const normalized: ReferralAuditLedger = {
      v: 2,
      updatedAt: Number(parsed?.updatedAt) || Date.now(),
      entries: Array.isArray(parsed?.entries) ? parsed.entries : [],
    };
    saveCachedAuditLedger(normalized);
    return normalized;
  } catch (err) {
    console.error("Failed to fetch referrals_audit_ledger.json:", err);
    return loadCachedAuditLedger() || emptyAuditLedger();
  }
}

/**
 * Atomic dual-file write: saves BOTH `referrals.json` and `referrals_audit_ledger.json`
 * in a single GitHub Gist PATCH request so primary data & backup log never drift.
 */
async function saveReferralAndAuditAtomically(
  data: ReferralSystemData,
  ledger?: ReferralAuditLedger
): Promise<boolean> {
  const nextData: ReferralSystemData = {
    ...data,
    updatedAt: Date.now(),
  };

  if (!isGistConfigured()) {
    saveCachedData(nextData);
    if (ledger) saveCachedAuditLedger(ledger);
    emitReferralUpdate();
    return false;
  }

  const files: Record<string, { content: string }> = {
    [PRIMARY_GIST_FILE]: {
      content: JSON.stringify(nextData, null, 2),
    },
  };

  if (ledger) {
    const nextLedger: ReferralAuditLedger = {
      ...ledger,
      v: 2,
      updatedAt: Date.now(),
    };
    files[AUDIT_GIST_FILE] = {
      content: JSON.stringify(nextLedger, null, 2),
    };
  }

  const ok = await patchGistFilesSerialized(files);
  if (!ok) return false;

  saveCachedData(nextData);
  if (ledger) saveCachedAuditLedger(ledger);
  emitReferralUpdate();
  return true;
}

/**
 * Cryptographically verifies the entire SHA-256 hash chain in `referrals_audit_ledger.json`.
 */
export async function verifyAuditLedgerIntegrity(
  ledger: ReferralAuditLedger
): Promise<AuditLedgerIntegrityReport> {
  const entries = Array.isArray(ledger.entries) ? ledger.entries : [];
  let expectedPrev = "GENESIS";

  for (const entry of entries) {
    if (entry.prevHash !== expectedPrev) {
      return {
        valid: false,
        totalEntries: entries.length,
        brokenAtSeq: entry.seq,
        latestHash: expectedPrev,
        verifiedAt: Date.now(),
      };
    }
    const { entryHash, ...withoutHash } = entry;
    const recomputed = await computeAuditEntryHash(withoutHash);
    if (recomputed !== entryHash) {
      return {
        valid: false,
        totalEntries: entries.length,
        brokenAtSeq: entry.seq,
        latestHash: expectedPrev,
        verifiedAt: Date.now(),
      };
    }
    expectedPrev = entryHash;
  }

  return {
    valid: true,
    totalEntries: entries.length,
    latestHash: expectedPrev,
    verifiedAt: Date.now(),
  };
}

// ──────────────────────────────────────────────────────────────
// Permanent Identity Resolution, Self-Healing & Auto-Merge
// ──────────────────────────────────────────────────────────────

function mergeDuplicateIntoCanonical(
  data: ReferralSystemData,
  canonical: ReferrerProfile,
  duplicate: ReferrerProfile
): string[] {
  const canonCode = normalizeReferralCode(canonical.code);
  const dupCode = normalizeReferralCode(duplicate.code);
  const mergedAliases = new Set<string>([
    ...(canonical.aliasCodes || []).map(normalizeReferralCode),
    ...(duplicate.aliasCodes || []).map(normalizeReferralCode),
    dupCode,
  ]);
  mergedAliases.delete(canonCode);

  const mergedDevices = new Set<string>(
    [
      canonical.deviceId,
      ...(canonical.boundDeviceIds || []),
      duplicate.deviceId,
      ...(duplicate.boundDeviceIds || []),
    ].filter(Boolean)
  );
  const mergedHw = new Set<string>(
    [
      ...(canonical.boundHardwareHashes || []),
      ...(duplicate.boundHardwareHashes || []),
    ].filter(Boolean)
  );

  canonical.aliasCodes = Array.from(mergedAliases);
  canonical.boundDeviceIds = Array.from(mergedDevices);
  canonical.boundHardwareHashes = Array.from(mergedHw);
  canonical.payoutInfo = canonical.payoutInfo || duplicate.payoutInfo || "";
  canonical.payoutMethod = canonical.payoutMethod || duplicate.payoutMethod || "e-Transfer";
  canonical.webUsername = canonical.webUsername || duplicate.webUsername;
  canonical.isAdminAccount = Boolean(canonical.isAdminAccount || duplicate.isAdminAccount);
  canonical.codeLocked = true;
  canonical.createdAt = Math.min(
    canonical.createdAt || Date.now(),
    duplicate.createdAt || Date.now()
  );

  // Re-attach all referrals & payouts from duplicate code -> canonical code cleanly
  for (const r of data.referrals || []) {
    if (normalizeReferralCode(r.referrerCode) === dupCode) {
      r.originalReferrerCode = r.originalReferrerCode || dupCode;
      r.referrerCode = canonCode;
      r.referrerName = canonical.name;
    }
  }
  for (const p of data.payouts || []) {
    if (normalizeReferralCode(p.referrerCode) === dupCode) {
      p.referrerCode = canonCode;
      p.referrerName = canonical.name;
    }
  }

  delete data.profiles[dupCode];
  data.profiles[canonCode] = canonical;
  return [dupCode];
}

/**
 * Resolves the user's ONE permanent canonical referral code from cloud + local vault,
 * auto-recovers & merges any duplicate code created after an app update, and locks
 * the canonical code across IndexedDB + localStorage + Cookie + GitHub Gist!
 */
export async function resolveAndBindMyReferrerProfile(params?: {
  name?: string;
  payoutMethod?: PayoutMethod;
  payoutInfo?: string;
  forceCloud?: boolean;
}): Promise<{
  ok: boolean;
  code: string;
  recoveredFromCode?: string;
  mergedCodes: string[];
  data: ReferralSystemData;
  error?: string;
}> {
  return runSerializedGistTransaction(async () => {
    const anchor = await getCurrentIdentityAnchor(params?.name, params?.payoutInfo);
    const localCode = await readSelfHealedLocalReferralCode();
    const cleanMethod = normalizePayoutMethod(
      params?.payoutMethod || getSavedPayoutMethod()
    );
    savePayoutMethodLocally(cleanMethod);
    if (params?.payoutInfo !== undefined) {
      savePayoutInfoLocally(anchor.payoutInfo);
    }

    const latest = await fetchReferralSystemData(params?.forceCloud !== false);
    const ledger = await fetchReferralAuditLedger(false);

    const { canonical, duplicates } = findMatchingProfilesForIdentity(
      latest,
      anchor,
      localCode
    );

    let needsCloudSave = false;
    let recoveredFromCode: string | undefined;
    const mergedCodes: string[] = [];
    let finalProfile: ReferrerProfile;

    if (canonical) {
      const canonCode = normalizeReferralCode(canonical.code);
      finalProfile = {
        ...canonical,
        code: canonCode,
        name: anchor.profileName || canonical.name,
        codeLocked: true,
      };

      // Merge any accidental duplicate codes (like post-update regenerated codes!) into canonical
      for (const dup of duplicates) {
        const dupCode = normalizeReferralCode(dup.code);
        if (dupCode && dupCode !== canonCode) {
          mergeDuplicateIntoCanonical(latest, finalProfile, dup);
          mergedCodes.push(dupCode);
          needsCloudSave = true;
        }
      }

      if (localCode && localCode !== canonCode) {
        recoveredFromCode = localCode;
        const aliasSet = new Set([
          ...(finalProfile.aliasCodes || []).map(normalizeReferralCode),
          localCode,
        ]);
        aliasSet.delete(canonCode);
        finalProfile.aliasCodes = Array.from(aliasSet);
        needsCloudSave = true;
      }

      const nextDevices = Array.from(
        new Set([finalProfile.deviceId, ...(finalProfile.boundDeviceIds || []), anchor.deviceId].filter(Boolean))
      );
      const nextHw = Array.from(
        new Set([...(finalProfile.boundHardwareHashes || []), anchor.hardwareHash].filter(Boolean))
      );

      const deviceAdded =
        nextDevices.length !==
        new Set([finalProfile.deviceId, ...(finalProfile.boundDeviceIds || [])].filter(Boolean)).size;
      const hwAdded =
        nextHw.length !== new Set(finalProfile.boundHardwareHashes || []).size;
      const payoutChanged =
        (params?.payoutInfo !== undefined && params.payoutInfo !== (finalProfile.payoutInfo || "")) ||
        (params?.payoutMethod !== undefined && cleanMethod !== normalizePayoutMethod(finalProfile.payoutMethod));
      const adminFlagAdded = anchor.isAdmin && !finalProfile.isAdminAccount;
      const webUserAdded = Boolean(anchor.webUsername && finalProfile.webUsername !== anchor.webUsername);
      const missingInProfilesMap = !latest.profiles[canonCode];

      finalProfile.boundDeviceIds = nextDevices;
      finalProfile.boundHardwareHashes = nextHw;
      finalProfile.platformLabel = anchor.platformLabel;
      finalProfile.webUsername = anchor.webUsername || finalProfile.webUsername;
      finalProfile.isAdminAccount = Boolean(anchor.isAdmin || finalProfile.isAdminAccount);
      finalProfile.payoutMethod = params?.payoutMethod ? cleanMethod : normalizePayoutMethod(finalProfile.payoutMethod);
      finalProfile.payoutInfo =
        params?.payoutInfo !== undefined ? anchor.payoutInfo : finalProfile.payoutInfo || "";
      finalProfile.lastSyncedAt = Date.now();

      latest.profiles[canonCode] = finalProfile;

      if (
        needsCloudSave ||
        deviceAdded ||
        hwAdded ||
        payoutChanged ||
        adminFlagAdded ||
        webUserAdded ||
        missingInProfilesMap
      ) {
        needsCloudSave = true;
        if (mergedCodes.length > 0 || recoveredFromCode) {
          await appendAuditEntry(ledger, {
            eventType: "CODE_RECOVERED_OR_MERGED",
            referrerCode: canonCode,
            referrerName: finalProfile.name,
            referrerDeviceId: anchor.deviceId,
            referrerHardwareHash: anchor.hardwareHash,
            referrerWebUsername: anchor.webUsername || undefined,
            referrerPlatform: anchor.platformLabel,
            referrerIsAdmin: anchor.isAdmin || undefined,
            mergedFromCode: (mergedCodes[0] || recoveredFromCode || ""),
            note: `Auto-recovered permanent code ${canonCode} and bound current device/hardware.`,
          });
        }
      }
    } else {
      // Brand-new referrer registration -> mint permanent code once & lock forever!
      const cleanTag = (anchor.profileName || "USER")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 4)
        .padEnd(4, "X");

      // Deterministic 4-char suffix derived from stable hardwareHash + webUsername + deviceId
      const seedDigest = await sha256Hex(
        `rabtv-perm-ref-v2:${anchor.webUsername || anchor.normalizedName}:${anchor.hardwareHash}:${anchor.deviceId}`
      );
      let candidateCode =
        localCode && !latest.profiles[localCode]
          ? localCode
          : `RAB-${cleanTag}-${seedDigest.slice(0, 4).toUpperCase()}`;

      // Guard against any theoretical collision
      if (latest.profiles[candidateCode]) {
        candidateCode = `RAB-${cleanTag}-${seedDigest.slice(4, 8).toUpperCase()}`;
      }

      const now = Date.now();
      finalProfile = {
        code: candidateCode,
        name: anchor.profileName,
        deviceId: anchor.deviceId,
        boundDeviceIds: [anchor.deviceId],
        boundHardwareHashes: [anchor.hardwareHash],
        aliasCodes: [],
        webUsername: anchor.webUsername || undefined,
        platformLabel: anchor.platformLabel,
        isAdminAccount: anchor.isAdmin || undefined,
        codeLocked: true,
        payoutMethod: cleanMethod,
        payoutInfo: anchor.payoutInfo,
        createdAt: now,
        lastSyncedAt: now,
      };
      latest.profiles[candidateCode] = finalProfile;
      needsCloudSave = true;

      await appendAuditEntry(ledger, {
        eventType: "PROFILE_REGISTERED",
        referrerCode: candidateCode,
        referrerName: finalProfile.name,
        referrerDeviceId: anchor.deviceId,
        referrerHardwareHash: anchor.hardwareHash,
        referrerWebUsername: anchor.webUsername || undefined,
        referrerPlatform: anchor.platformLabel,
        referrerIsAdmin: anchor.isAdmin || undefined,
        note: "Permanent hardwired referral code registered & locked.",
      });
    }

    // Self-heal all 3 local persistence layers immediately!
    await persistCanonicalReferralCodeLocally(finalProfile.code);
    if (finalProfile.payoutInfo) savePayoutInfoLocally(finalProfile.payoutInfo);
    if (finalProfile.payoutMethod) savePayoutMethodLocally(finalProfile.payoutMethod);

    // Also recover local claimed referral flag from cloud if this device claimed a friend's code
    const cloudClaim = (latest.referrals || []).find(
      (r) =>
        r.referredDeviceId === anchor.deviceId ||
        (r.referredHardwareHash && r.referredHardwareHash === anchor.hardwareHash)
    );
    if (cloudClaim?.referrerCode) {
      await persistClaimedCodeLocally(
        resolveCodeThroughAliases(cloudClaim.referrerCode, latest)
      );
    }

    if (needsCloudSave) {
      const saved = await saveReferralAndAuditAtomically(latest, ledger);
      return {
        ok: saved,
        code: finalProfile.code,
        recoveredFromCode,
        mergedCodes,
        data: latest,
        error: saved ? undefined : "Saved locally, but could not sync to GitHub Gist.",
      };
    }

    return {
      ok: true,
      code: finalProfile.code,
      recoveredFromCode,
      mergedCodes,
      data: latest,
    };
  });
}

/**
 * Backward-compatible wrapper used by ReferralModal & external callers.
 */
export async function registerOrUpdateMyReferrerProfile(params: {
  name: string;
  payoutMethod?: PayoutMethod;
  payoutInfo?: string;
}): Promise<{ ok: boolean; code: string; error?: string }> {
  const res = await resolveAndBindMyReferrerProfile({
    name: params.name,
    payoutMethod: params.payoutMethod,
    payoutInfo: params.payoutInfo,
    forceCloud: true,
  });
  return {
    ok: res.ok,
    code: res.code,
    error: res.error,
  };
}

export async function submitReferralClaim(params: {
  referrerCode: string;
  myName: string;
  myContact?: string;
}): Promise<{ ok: boolean; message: string; auditId?: string }> {
  const rawInputCode = normalizeReferralCode(params.referrerCode);
  const cleanMyName = sanitizeText(params.myName || "New Member", 40);
  const cleanContact = sanitizeText(params.myContact || "", 100);

  if (!rawInputCode || rawInputCode.length < 6) {
    return { ok: false, message: "Please enter a valid referral code." };
  }

  return runSerializedGistTransaction(async () => {
    const anchor = await getCurrentIdentityAnchor(cleanMyName);
    const existingLocalClaim = await getSelfHealedClaimedReferralCode();
    if (existingLocalClaim) {
      return {
        ok: false,
        message: `This device already claimed referral code ${existingLocalClaim}.`,
      };
    }

    const latest = await fetchReferralSystemData(true);
    const ledger = await fetchReferralAuditLedger(true);

    // Resolve alias code -> permanent canonical code automatically!
    const canonicalCode = resolveCodeThroughAliases(rawInputCode, latest);
    const referrerProfile = latest.profiles[canonicalCode];

    if (!referrerProfile) {
      return {
        ok: false,
        message: `Code "${rawInputCode}" was not found. Ask your friend to open Refer & Earn once to activate their code.`,
      };
    }

    if (referrerProfile.revoked) {
      return {
        ok: false,
        message: `Referral code "${canonicalCode}" has been deactivated by Admin and can no longer be used.`,
      };
    }

    const myLocalCode = await readSelfHealedLocalReferralCode();
    const myCodes = new Set([myLocalCode, getOrCreateMyReferralCode(cleanMyName)]);
    if (myCodes.has(canonicalCode) || myCodes.has(rawInputCode)) {
      return { ok: false, message: "You cannot use your own referral code." };
    }

    const referrerDevices = new Set([
      referrerProfile.deviceId,
      ...(referrerProfile.boundDeviceIds || []),
    ]);
    if (referrerDevices.has(anchor.deviceId)) {
      return {
        ok: false,
        message: "Self-referrals from the same device are not allowed.",
      };
    }

    const alreadyClaimedInCloud = latest.referrals.some(
      (r) =>
        r.referredDeviceId === anchor.deviceId ||
        (r.referredHardwareHash && r.referredHardwareHash === anchor.hardwareHash)
    );
    if (alreadyClaimedInCloud) {
      return {
        ok: false,
        message: "A referral has already been logged from this device.",
      };
    }

    const now = Date.now();
    const refId = generateSecureId("ref", 5);

    const auditEntry = await appendAuditEntry(
      ledger,
      {
        eventType: "REFERRAL_CLAIMED",
        referrerCode: canonicalCode,
        referrerName: referrerProfile.name,
        referrerDeviceId: referrerProfile.deviceId,
        referrerHardwareHash: referrerProfile.boundHardwareHashes?.[0],
        referrerWebUsername: referrerProfile.webUsername,
        referrerPlatform: referrerProfile.platformLabel,
        referrerIsAdmin: referrerProfile.isAdminAccount,
        referralId: refId,
        referredName: cleanMyName,
        referredDeviceId: anchor.deviceId,
        referredHardwareHash: anchor.hardwareHash,
        referredWebUsername: anchor.webUsername || undefined,
        referredPlatform: anchor.platformLabel,
        referredContact: cleanContact || undefined,
        status: "pending",
        subscriptionPrice: LIFETIME_PRICE_CAD,
        note:
          rawInputCode !== canonicalCode
            ? `Claimed via alias ${rawInputCode} -> canonical ${canonicalCode}`
            : undefined,
      },
      now
    );

    const newEntry: ReferralEntry = {
      id: refId,
      referrerCode: canonicalCode,
      originalReferrerCode: rawInputCode !== canonicalCode ? rawInputCode : undefined,
      referrerName: referrerProfile.name,
      referrerDeviceId: referrerProfile.deviceId,
      referrerHardwareHash: referrerProfile.boundHardwareHashes?.[0],
      referrerWebUsername: referrerProfile.webUsername,
      referrerPlatform: referrerProfile.platformLabel,
      referredName: cleanMyName,
      referredDeviceId: anchor.deviceId,
      referredHardwareHash: anchor.hardwareHash,
      referredWebUsername: anchor.webUsername || undefined,
      referredPlatform: anchor.platformLabel,
      referredContact: cleanContact || undefined,
      status: "pending",
      subscriptionPrice: LIFETIME_PRICE_CAD,
      createdAt: now,
      auditEntryId: auditEntry.id,
      auditHash: auditEntry.entryHash,
    };

    latest.referrals.unshift(newEntry);
    const ok = await saveReferralAndAuditAtomically(latest, ledger);

    if (ok) {
      await persistClaimedCodeLocally(canonicalCode);
      return {
        ok: true,
        auditId: auditEntry.id,
        message: `Referral linked to ${referrerProfile.name} (${canonicalCode}) & sealed in backup log (${auditEntry.recordedDate} ${auditEntry.recordedTime}). Once your $${LIFETIME_PRICE_CAD} lifetime payment is confirmed, they will get credit.`,
      };
    }

    return {
      ok: false,
      message: "Connection error while submitting referral. Please try again.",
    };
  });
}

// ──────────────────────────────────────────────────────────────
// Admin Actions (Status, Revoke, Manual Add, FIFO Payout, Backup Reinstate & Merge)
// ──────────────────────────────────────────────────────────────

export async function adminUpdateReferralStatus(
  referralId: string,
  status: ReferralStatus,
  note?: string
): Promise<{ ok: boolean; warning?: string; data?: ReferralSystemData }> {
  return runSerializedGistTransaction(async () => {
    const latest = await fetchReferralSystemData(true);
    const ledger = await fetchReferralAuditLedger(true);
    const target = latest.referrals.find((r) => r.id === referralId);
    if (!target) return { ok: false };

    const previousStatus = target.status;
    let warning: string | undefined;
    if (
      target.reimbursedAt &&
      (status === "scam_attempt" || status === "rejected" || status === "pending")
    ) {
      warning =
        "Heads-up: This referral was previously marked Reimbursed. Flagged now, and its reimbursement stamp has been cleared.";
      target.reimbursedAt = undefined;
      target.reimbursedPayoutId = undefined;
      target.reimbursedAmount = undefined;
    }

    target.status = status;
    if (status === "confirmed_paid") {
      target.confirmedAt = target.confirmedAt || Date.now();
      target.flaggedScamAt = undefined;
    } else if (status === "scam_attempt" || status === "rejected") {
      target.confirmedAt = undefined;
      target.flaggedScamAt = Date.now();
    } else {
      target.confirmedAt = undefined;
      target.flaggedScamAt = undefined;
    }

    if (note !== undefined) {
      target.note = sanitizeText(note, 140);
    }

    await appendAuditEntry(ledger, {
      eventType: "REFERRAL_STATUS_CHANGED",
      referrerCode: resolveCodeThroughAliases(target.referrerCode, latest),
      referrerName: target.referrerName,
      referrerDeviceId: target.referrerDeviceId,
      referralId: target.id,
      referredName: target.referredName,
      referredDeviceId: target.referredDeviceId,
      referredHardwareHash: target.referredHardwareHash,
      referredContact: target.referredContact,
      previousStatus,
      status,
      subscriptionPrice: target.subscriptionPrice,
      note: target.note,
    });

    const ok = await saveReferralAndAuditAtomically(latest, ledger);
    return { ok, warning, data: latest };
  });
}

export async function adminToggleReferrerRevoked(
  referrerCode: string,
  revoked: boolean,
  reason?: string
): Promise<{ ok: boolean; message: string; data?: ReferralSystemData }> {
  return runSerializedGistTransaction(async () => {
    const latest = await fetchReferralSystemData(true);
    const ledger = await fetchReferralAuditLedger(true);
    const normCode = resolveCodeThroughAliases(referrerCode, latest);
    const existing = latest.profiles[normCode];

    if (!existing) {
      const summary = computeReferrerSummary(normCode, latest);
      latest.profiles[normCode] = {
        code: normCode,
        name: summary.name,
        deviceId: summary.deviceId,
        payoutMethod: summary.payoutMethod,
        payoutInfo: summary.payoutInfo,
        codeLocked: true,
        revoked,
        revokedAt: revoked ? Date.now() : undefined,
        revokedReason: revoked
          ? sanitizeText(reason || "Revoked by Admin (High scam rate)", 120)
          : undefined,
        createdAt: Date.now(),
      };
    } else {
      existing.revoked = revoked;
      existing.revokedAt = revoked ? Date.now() : undefined;
      existing.revokedReason = revoked
        ? sanitizeText(reason || "Revoked by Admin (High scam rate)", 120)
        : undefined;
    }

    await appendAuditEntry(ledger, {
      eventType: revoked ? "REFERRER_REVOKED" : "REFERRER_RESTORED",
      referrerCode: normCode,
      referrerName: latest.profiles[normCode].name,
      referrerDeviceId: latest.profiles[normCode].deviceId,
      note: latest.profiles[normCode].revokedReason || (revoked ? "Revoked by Admin" : "Restored by Admin"),
    });

    const ok = await saveReferralAndAuditAtomically(latest, ledger);
    return {
      ok,
      message: ok
        ? revoked
          ? `🚫 Revoked referral link ${normCode}. New claims are now blocked.`
          : `✅ Restored referral link ${normCode}.`
        : "Failed to update revocation status in cloud.",
      data: latest,
    };
  });
}

export async function adminAddManualReferral(params: {
  referrerCode: string;
  referredName: string;
  referredContact?: string;
  markPaidImmediately?: boolean;
}): Promise<{ ok: boolean; message: string; data?: ReferralSystemData }> {
  return runSerializedGistTransaction(async () => {
    const latest = await fetchReferralSystemData(true);
    const ledger = await fetchReferralAuditLedger(true);
    const normCode = resolveCodeThroughAliases(params.referrerCode, latest);
    const profile = latest.profiles[normCode];

    if (!profile) {
      return { ok: false, message: `Referrer code "${normCode}" not found.` };
    }

    const isPaid = params.markPaidImmediately !== false;
    const now = Date.now();
    const refId = generateSecureId("ref_adm", 5);
    const referredName = sanitizeText(params.referredName || "Manual Friend", 40);
    const referredDevId = `manual-${now.toString(36)}`;
    const referredContact =
      sanitizeText(params.referredContact || "", 100) || undefined;

    const auditEntry = await appendAuditEntry(
      ledger,
      {
        eventType: "REFERRAL_MANUAL_ADDED",
        referrerCode: normCode,
        referrerName: profile.name,
        referrerDeviceId: profile.deviceId,
        referralId: refId,
        referredName,
        referredDeviceId: referredDevId,
        referredContact,
        status: isPaid ? "confirmed_paid" : "pending",
        subscriptionPrice: LIFETIME_PRICE_CAD,
        note: "Added by Admin",
      },
      now
    );

    const entry: ReferralEntry = {
      id: refId,
      referrerCode: normCode,
      referrerName: profile.name,
      referrerDeviceId: profile.deviceId,
      referredName,
      referredDeviceId: referredDevId,
      referredContact,
      status: isPaid ? "confirmed_paid" : "pending",
      subscriptionPrice: LIFETIME_PRICE_CAD,
      createdAt: now,
      confirmedAt: isPaid ? now : undefined,
      auditEntryId: auditEntry.id,
      auditHash: auditEntry.entryHash,
      note: "Added by Admin",
    };

    latest.referrals.unshift(entry);
    const ok = await saveReferralAndAuditAtomically(latest, ledger);
    return {
      ok,
      message: ok
        ? `Added ${entry.referredName} under ${profile.name} & sealed in backup ledger.`
        : "Failed to save to cloud.",
      data: latest,
    };
  });
}

export async function adminRecordPayout(params: {
  referrerCode: string;
  amount: number;
  method: PayoutMethod | string;
  note?: string;
  allowOverpaymentOverride?: boolean;
}): Promise<{
  ok: boolean;
  requiresOverride?: boolean;
  reimbursedCount?: number;
  message: string;
  data?: ReferralSystemData;
}> {
  const cleanAmount = Math.round(Number(params.amount) * 100) / 100;
  if (!params.referrerCode || isNaN(cleanAmount) || cleanAmount <= 0) {
    return {
      ok: false,
      message: "Enter a valid payout amount greater than $0.",
    };
  }

  return runSerializedGistTransaction(async () => {
    const latest = await fetchReferralSystemData(true);
    const ledger = await fetchReferralAuditLedger(true);
    const normCode = resolveCodeThroughAliases(params.referrerCode, latest);
    const summary = computeReferrerSummary(normCode, latest);
    const preview = previewPayoutAllocation(summary, cleanAmount);

    if (preview.isOverpayment && !params.allowOverpaymentOverride) {
      return {
        ok: false,
        requiresOverride: true,
        message:
          preview.warnings[0] ||
          `Overpayment blocked: Only $${summary.balanceOwed.toFixed(
            2
          )} is owed for verified unpaid referrals.`,
      };
    }

    const payoutId = generateSecureId("pay", 5);
    const now = Date.now();
    const reimbursedIds: string[] = [];

    for (const selected of preview.selectedReferrals) {
      const rawEntry = latest.referrals.find((r) => r.id === selected.id);
      if (
        rawEntry &&
        rawEntry.status === "confirmed_paid" &&
        !rawEntry.reimbursedAt
      ) {
        rawEntry.reimbursedAt = now;
        rawEntry.reimbursedPayoutId = payoutId;
        rawEntry.reimbursedAmount = selected.payoutRate;
        reimbursedIds.push(rawEntry.id);
      }
    }

    const normalizedMethod = normalizePayoutMethod(params.method);
    const payout: PayoutRecord = {
      id: payoutId,
      referrerCode: normCode,
      referrerName: summary.name,
      amount: cleanAmount,
      method: normalizedMethod,
      payoutDetailsUsed: summary.payoutInfo || undefined,
      reimbursedReferralIds: reimbursedIds,
      overpaymentOverride: preview.isOverpayment || undefined,
      note: sanitizeText(params.note || "", 140) || undefined,
      paidAt: now,
    };

    latest.payouts.unshift(payout);

    await appendAuditEntry(
      ledger,
      {
        eventType: "PAYOUT_RECORDED",
        referrerCode: normCode,
        referrerName: summary.name,
        referrerDeviceId: summary.deviceId,
        amount: cleanAmount,
        payoutMethod: normalizedMethod,
        note: `${reimbursedIds.length} account(s) reimbursed${payout.note ? ` • ${payout.note}` : ""}`,
      },
      now
    );

    const ok = await saveReferralAndAuditAtomically(latest, ledger);

    return {
      ok,
      reimbursedCount: reimbursedIds.length,
      message: ok
        ? `Recorded $${cleanAmount.toFixed(2)} (${normalizedMethod}) to ${
            summary.name
          } — marked ${reimbursedIds.length} referred account${
            reimbursedIds.length === 1 ? "" : "s"
          } as Reimbursed.`
        : "Failed to save payout to cloud.",
      data: latest,
    };
  });
}

// ──────────────────────────────────────────────────────────────
// Admin Backup Ledger Recovery: Snapshot, Reinstate & Code Merge
// ──────────────────────────────────────────────────────────────

/**
 * Snapshots any pre-existing profiles and referrals already inside `referrals.json`
 * into the immutable SHA-256 backup ledger (`referrals_audit_ledger.json`) so legacy
 * verified referrals (like those created before this update) are permanently protected!
 */
export async function adminBackfillAuditLedger(): Promise<{
  ok: boolean;
  addedCount: number;
  ledger: ReferralAuditLedger;
}> {
  return runSerializedGistTransaction(async () => {
    const latest = await fetchReferralSystemData(true);
    const ledger = await fetchReferralAuditLedger(true);

    const existingRefIds = new Set(
      ledger.entries.map((e) => e.referralId).filter(Boolean)
    );
    const existingProfileCodes = new Set(
      ledger.entries
        .filter((e) => e.eventType === "PROFILE_REGISTERED" || e.eventType === "BACKUP_SNAPSHOT")
        .map((e) => normalizeReferralCode(e.referrerCode))
    );

    let added = 0;

    for (const prof of Object.values(latest.profiles || {})) {
      const c = normalizeReferralCode(prof.code);
      if (!c || existingProfileCodes.has(c)) continue;
      await appendAuditEntry(
        ledger,
        {
          eventType: "BACKUP_SNAPSHOT",
          referrerCode: c,
          referrerName: prof.name,
          referrerDeviceId: prof.deviceId,
          referrerHardwareHash: prof.boundHardwareHashes?.[0],
          referrerWebUsername: prof.webUsername,
          referrerPlatform: prof.platformLabel,
          referrerIsAdmin: prof.isAdminAccount,
          note: "Initial immutable backup snapshot of referrer profile.",
        },
        prof.createdAt || Date.now()
      );
      added++;
    }

    const sortedRefs = [...(latest.referrals || [])].sort(
      (a, b) => (a.createdAt || 0) - (b.createdAt || 0)
    );
    for (const ref of sortedRefs) {
      if (existingRefIds.has(ref.id)) continue;
      const audit = await appendAuditEntry(
        ledger,
        {
          eventType: "BACKUP_SNAPSHOT",
          referrerCode: resolveCodeThroughAliases(ref.referrerCode, latest),
          referrerName: ref.referrerName,
          referrerDeviceId: ref.referrerDeviceId,
          referrerHardwareHash: ref.referrerHardwareHash,
          referralId: ref.id,
          referredName: ref.referredName,
          referredDeviceId: ref.referredDeviceId,
          referredHardwareHash: ref.referredHardwareHash,
          referredContact: ref.referredContact,
          status: ref.status,
          subscriptionPrice: ref.subscriptionPrice,
          note: "Initial immutable backup snapshot of existing referral.",
        },
        ref.createdAt || Date.now()
      );
      ref.auditEntryId = ref.auditEntryId || audit.id;
      ref.auditHash = ref.auditHash || audit.entryHash;
      added++;
    }

    if (added > 0) {
      const ok = await saveReferralAndAuditAtomically(latest, ledger);
      return { ok, addedCount: added, ledger };
    }
    return { ok: true, addedCount: 0, ledger };
  });
}

/**
 * Admin 1-Tap Reinstatement: restores a missing or mis-attached referral straight from
 * the immutable backup ledger (`referrals_audit_ledger.json`) back onto the referrer's
 * canonical account — preserving original timestamp, device proof, and status!
 */
export async function adminReinstateReferralFromAudit(params: {
  auditEntryId: string;
  targetReferrerCode?: string;
  markConfirmedPaid?: boolean;
}): Promise<{
  ok: boolean;
  message: string;
  data?: ReferralSystemData;
  ledger?: ReferralAuditLedger;
}> {
  return runSerializedGistTransaction(async () => {
    const latest = await fetchReferralSystemData(true);
    const ledger = await fetchReferralAuditLedger(true);

    const sourceAudit = ledger.entries.find((e) => e.id === params.auditEntryId);
    if (!sourceAudit || !sourceAudit.referralId || !sourceAudit.referredName) {
      return {
        ok: false,
        message: "Selected audit record is not a reinstatable referral claim.",
      };
    }

    const desiredCode = resolveCodeThroughAliases(
      params.targetReferrerCode || sourceAudit.referrerCode,
      latest
    );
    const targetProfile = latest.profiles[desiredCode];
    const targetName = targetProfile?.name || sourceAudit.referrerName;
    const targetDevId = targetProfile?.deviceId || sourceAudit.referrerDeviceId;

    // Ensure target profile exists in referrals.json
    if (!latest.profiles[desiredCode]) {
      latest.profiles[desiredCode] = {
        code: desiredCode,
        name: targetName,
        deviceId: targetDevId,
        boundDeviceIds: [targetDevId].filter(Boolean),
        boundHardwareHashes: sourceAudit.referrerHardwareHash
          ? [sourceAudit.referrerHardwareHash]
          : [],
        codeLocked: true,
        createdAt: sourceAudit.recordedAtMs || Date.now(),
      };
    }

    const existing = latest.referrals.find((r) => r.id === sourceAudit.referralId);
    const nextStatus: ReferralStatus = params.markConfirmedPaid
      ? "confirmed_paid"
      : sourceAudit.status || "confirmed_paid";
    const now = Date.now();

    if (existing) {
      // Re-attach existing referral to canonical code & update status if requested
      if (normalizeReferralCode(existing.referrerCode) !== desiredCode) {
        existing.originalReferrerCode = existing.originalReferrerCode || existing.referrerCode;
        existing.referrerCode = desiredCode;
        existing.referrerName = targetName;
      }
      if (params.markConfirmedPaid && existing.status !== "confirmed_paid") {
        existing.status = "confirmed_paid";
        existing.confirmedAt = existing.confirmedAt || now;
      }
      existing.reinstatedAt = now;
      existing.reinstatedFromAuditId = sourceAudit.id;
    } else {
      const restored: ReferralEntry = {
        id: sourceAudit.referralId,
        referrerCode: desiredCode,
        originalReferrerCode:
          normalizeReferralCode(sourceAudit.referrerCode) !== desiredCode
            ? sourceAudit.referrerCode
            : undefined,
        referrerName: targetName,
        referrerDeviceId: targetDevId,
        referrerHardwareHash: sourceAudit.referrerHardwareHash,
        referrerWebUsername: sourceAudit.referrerWebUsername,
        referrerPlatform: sourceAudit.referrerPlatform,
        referredName: sourceAudit.referredName,
        referredDeviceId: sourceAudit.referredDeviceId || `restored-${now.toString(36)}`,
        referredHardwareHash: sourceAudit.referredHardwareHash,
        referredWebUsername: sourceAudit.referredWebUsername,
        referredPlatform: sourceAudit.referredPlatform,
        referredContact: sourceAudit.referredContact,
        status: nextStatus,
        subscriptionPrice: sourceAudit.subscriptionPrice || LIFETIME_PRICE_CAD,
        createdAt: sourceAudit.recordedAtMs || now,
        confirmedAt: nextStatus === "confirmed_paid" ? now : undefined,
        auditEntryId: sourceAudit.id,
        auditHash: sourceAudit.entryHash,
        reinstatedAt: now,
        reinstatedFromAuditId: sourceAudit.id,
        note: `Reinstated by Admin from Audit #${sourceAudit.seq}`,
      };
      latest.referrals.unshift(restored);
    }

    await appendAuditEntry(ledger, {
      eventType: "REFERRAL_REINSTATED",
      referrerCode: desiredCode,
      referrerName: targetName,
      referrerDeviceId: targetDevId,
      referralId: sourceAudit.referralId,
      referredName: sourceAudit.referredName,
      referredDeviceId: sourceAudit.referredDeviceId,
      status: nextStatus,
      subscriptionPrice: sourceAudit.subscriptionPrice || LIFETIME_PRICE_CAD,
      note: `Reinstated from backup Audit #${sourceAudit.seq} (${sourceAudit.recordedDate} ${sourceAudit.recordedTime})`,
    });

    const ok = await saveReferralAndAuditAtomically(latest, ledger);
    return {
      ok,
      message: ok
        ? `♻️ Reinstated ${sourceAudit.referredName} onto ${targetName} (${desiredCode}) from Backup Audit #${sourceAudit.seq}!`
        : "Failed to save reinstated referral to GitHub Gist.",
      data: latest,
      ledger,
    };
  });
}

/**
 * Admin 1-Tap Merge: merges any orphaned/duplicate referral code permanently into
 * the user's canonical referral code so all past & future claims stay under 1 account.
 */
export async function adminMergeOrRebindReferrerCode(params: {
  duplicateCode: string;
  targetCanonicalCode: string;
}): Promise<{
  ok: boolean;
  message: string;
  data?: ReferralSystemData;
  ledger?: ReferralAuditLedger;
}> {
  const dupNorm = normalizeReferralCode(params.duplicateCode);
  const canonNorm = normalizeReferralCode(params.targetCanonicalCode);

  if (!dupNorm || !canonNorm || dupNorm === canonNorm) {
    return {
      ok: false,
      message: "Enter two different referral codes (old/duplicate code -> permanent code).",
    };
  }

  return runSerializedGistTransaction(async () => {
    const latest = await fetchReferralSystemData(true);
    const ledger = await fetchReferralAuditLedger(true);

    const canonProf = latest.profiles[canonNorm];
    const dupProf = latest.profiles[dupNorm];

    if (!canonProf) {
      return {
        ok: false,
        message: `Target permanent code "${canonNorm}" was not found in referrals.json.`,
      };
    }

    const dupObj: ReferrerProfile = dupProf || {
      code: dupNorm,
      name: canonProf.name,
      deviceId: "",
      createdAt: Date.now(),
    };

    mergeDuplicateIntoCanonical(latest, canonProf, dupObj);

    await appendAuditEntry(ledger, {
      eventType: "CODE_RECOVERED_OR_MERGED",
      referrerCode: canonNorm,
      referrerName: canonProf.name,
      referrerDeviceId: canonProf.deviceId,
      mergedFromCode: dupNorm,
      note: `Admin permanently merged ${dupNorm} -> ${canonNorm}.`,
    });

    const ok = await saveReferralAndAuditAtomically(latest, ledger);
    return {
      ok,
      message: ok
        ? `🔗 Permanently merged ${dupNorm} into ${canonNorm} (${canonProf.name}). All referrals & payouts are now unified!`
        : "Failed to merge referral codes on GitHub Gist.",
      data: latest,
      ledger,
    };
  });
}