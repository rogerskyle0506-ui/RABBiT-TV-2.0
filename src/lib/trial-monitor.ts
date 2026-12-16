// src/lib/trial-monitor.ts
/**
 * ============================================================================
 * RABBiT TV ADMIN TRIAL MONITOR & ANTI-BYPASS WATCHDOG ENGINE
 * ============================================================================
 * - Reads ALL trials from `trial_devices.json` on your private GitHub Gist,
 *   including 100% backwards-compatible parsing of legacy pre-update records
 *   (plain strings, older objects with partial fields, etc.).
 * - Cross-references `activation_requests.json` & `keys.json` so older trials
 *   are enriched with username, age, chat links, and Lifetime upgrade status.
 * - Multi-tier anti-abuse watchdog (`analyzeTrialAnomalies`):
 *     1. CRITICAL (Red): Duplicate `deviceId` activated more than once.
 *     2. CRITICAL (Red): Same `hwFingerprint` reused under a new `deviceId`
 *        (storage wipe / APK reinstall bypass).
 *     3. SUSPICIOUS (Orange): Exact same normalized Name + Age on matching
 *        device model/platform/screen signature (even if IDs changed).
 *     4. WATCH / MANUAL REVIEW (Yellow): Exact same normalized Name + Age
 *        with different or unknown devices — surfaces for manual human review
 *        so you can verify whether it's 2 different people or a bypass attempt.
 *     5. INTEGRITY (Amber): Future clock tamper or rapid-fire burst claims.
 * - Retroactive `syncActiveTrialTelemetry()` backfills current device & user
 *   metadata for trials started on older APK versions and enforces Admin
 *   revocations in real time.
 */

import {
  isGistConfigured,
  fetchGistSnapshot,
  readGistFileText,
  readGistJsonFile,
  patchGistFilesSerialized,
  runSerializedGistTransaction,
  safeJsonParse,
  generateSecureId,
  getGistDiagnostics,
  type GistDiagnostics,
} from "@/lib/gist-client";
import {
  getOrCreateDeviceId,
  getSavedUserAge,
} from "@/lib/settings";
import { APP_VERSION } from "@/lib/version";
import {
  fetchActivationThreads,
  sendAdminActivationReply,
  sanitizeChatText,
  ACTIVATION_CHAT_UPDATED_EVENT,
  type ActivationRequestRecord,
} from "@/lib/activation-chat";

export const TRIAL_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
export const OPEN_ADMIN_TRIALS_MODAL_EVENT = "rabtv_open_admin_trials_modal";
export const TRIALS_UPDATED_EVENT = "rabtv_trials_updated";
export const TRIAL_REVOKED_EVENT = "rabtv_trial_revoked";

export type TrialAnomalySeverity = "critical" | "suspicious" | "watch";

export type TrialAnomalyCode =
  | "duplicate_android_id"
  | "duplicate_device_id"
  | "duplicate_hw_fingerprint"
  | "same_identity_similar_device"
  | "same_name_and_age"
  | "clock_tamper"
  | "rapid_burst_same_hardware";

export interface DeviceHardwareProfile {
  androidIdHash: string;
  manufacturer: string;
  brand: string;
  model: string;
  device: string;
  hardware: string;
  board: string;
  osVersion: string;
  sdkInt: number;
  abi: string;
  gpu: string;
  screen: string;
  cpuCores: number;
  ramGB: number;
  timezone: string;
  language: string;
  platform: string;
  signature: string;
  source: "android_apk" | "web";
}

export interface TrialAnomalyFlag {
  code: TrialAnomalyCode;
  severity: TrialAnomalySeverity;
  title: string;
  detail: string;
  relatedRecordIds: string[];
}

export type TrialLifecycleStatus =
  | "active"
  | "expiring_soon"
  | "expired"
  | "upgraded"
  | "revoked";

export interface NormalizedTrialRecord {
  recordId: string;
  scope?: "web" | "android";
  accountId?: string;
  rawIndex: number;
  isLegacyFormat: boolean;
  name: string;
  age: number;
  deviceId: string;
  androidIdHash?: string;
  hwFingerprint: string;
  deviceSignature: string;
  deviceProfile?: Partial<DeviceHardwareProfile>;
  appVersion: string;
  claimedAt: string;
  claimedAtMs: number;
  expiresAt: string;
  expiresAtMs: number;
  lastSeenAt?: string;
  remainingMs: number;
  status: TrialLifecycleStatus;
  revoked: boolean;
  revokedReason?: string;
  upgradedKey?: string;
  manualVerifiedDifferentPerson: boolean;
  adminNote?: string;
  linkedChatThreadId?: string;
  anomalies: TrialAnomalyFlag[];
  highestSeverity: TrialAnomalySeverity | "none";
}

export interface TrialMonitorReport {
  records: NormalizedTrialRecord[];
  activeCount: number;
  expiringSoonCount: number;
  expiredCount: number;
  upgradedCount: number;
  revokedCount: number;
  legacyCount: number;
  criticalCount: number;
  suspiciousCount: number;
  watchCount: number;
  activeKeysCount: number;
  usedKeysCount: number;
  totalKeysCount: number;
  gistDiagnostics: GistDiagnostics;
  serverTimeMs: number;
  scannedAt: number;
}

export function triggerOpenAdminTrialsModal(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OPEN_ADMIN_TRIALS_MODAL_EVENT));
}

function normalizeNameForCompare(name: string): string {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function parseNameAndAgeFromLabel(rawLabel: string): { name: string; age: number } {
  const clean = sanitizeChatText(rawLabel, 60);
  if (!clean) return { name: "", age: 0 };
  const match = clean.match(/^(.+?)\s*\(\s*(?:age\s*[:=]?\s*)?(\d{1,3})\s*\)$/i);
  if (match) {
    return {
      name: sanitizeChatText(match[1], 30),
      age: parseInt(match[2], 10) || 0,
    };
  }
  return { name: clean, age: 0 };
}

/**
 * Builds a concise, privacy-safe hardware/device signature string
 * (e.g. "Android 14 • Armor X32 • 1080x2400 • 8c • America/Toronto")
 * so Admin can spot same-device reinstalls even if localStorage was wiped.
 */
export function buildLocalDeviceSignature(): string {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return "Unknown Device";
  }
  try {
    const ua = navigator.userAgent || "";
    let osTag = "Web";
    const androidMatch = ua.match(/Android\s+([0-9.]+)/i);
    if (androidMatch) {
      osTag = `Android ${androidMatch[1]}`;
    } else if (/Windows/i.test(ua)) {
      osTag = "Windows";
    } else if (/Mac OS X|Macintosh/i.test(ua)) {
      osTag = "macOS";
    } else if (/Linux/i.test(ua)) {
      osTag = "Linux";
    }

    let modelTag = "";
    const modelMatch = ua.match(/Android\s+[0-9.]+;\s*([^;)]+)/i);
    if (modelMatch && modelMatch[1]) {
      modelTag = sanitizeChatText(modelMatch[1].replace(/\s+Build\/.*$/i, ""), 28);
    } else if (/AFT[A-Z0-9]+/i.test(ua)) {
      const fireMatch = ua.match(/(AFT[A-Z0-9]+)/i);
      modelTag = fireMatch ? `FireTV ${fireMatch[1]}` : "FireTV";
    }

    const sw = window.screen?.width || 0;
    const sh = window.screen?.height || 0;
    const screenTag = sw && sh ? `${Math.min(sw, sh)}x${Math.max(sw, sh)}` : "";
    const cores = navigator.hardwareConcurrency ? `${navigator.hardwareConcurrency}c` : "";
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    const shortTz = tz.includes("/") ? tz.split("/").pop() || tz : tz;

    return [osTag, modelTag, screenTag, cores, shortTz]
      .filter(Boolean)
      .join(" • ")
      .slice(0, 96);
  } catch {
    return "Android Device";
  }
}

let cachedHwProfile: DeviceHardwareProfile | null = null;

/**
 * Collects full device hardware specs on BOTH Native Android APK and Web:
 * - On Android APK: calls `RabbitUpdater.getDeviceHardwareIdentity()` to get
 *   a SHA-256 hash of `Settings.Secure.ANDROID_ID` (persists across uninstall &
 *   reinstall!) plus Manufacturer, Model, Board, Hardware, Android OS & ABI.
 * - On All Platforms: captures WebGL GPU, Screen resolution & DPR, CPU cores,
 *   Device RAM, Timezone & Language.
 */
export async function collectFullDeviceHardwareProfile(): Promise<DeviceHardwareProfile> {
  if (cachedHwProfile) return cachedHwProfile;

  let gpu = "unknown";
  let screen = "";
  let cpuCores = 0;
  let ramGB = 0;
  let timezone = "";
  let language = "";
  let platform = "";

  if (typeof window !== "undefined" && typeof navigator !== "undefined") {
    try {
      const canvas = document.createElement("canvas");
      const gl =
        (canvas.getContext("webgl") as WebGLRenderingContext | null) ||
        (canvas.getContext("experimental-webgl") as WebGLRenderingContext | null);
      if (gl) {
        const dbg = gl.getExtension("WEBGL_debug_renderer_info");
        if (dbg) {
          const vendor = String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || "").trim();
          const renderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "").trim();
          if (vendor || renderer) gpu = `${vendor}|${renderer}`.slice(0, 90);
        }
      }
    } catch {
      // ignore WebGL restrictions
    }

    const sw = window.screen?.width || 0;
    const sh = window.screen?.height || 0;
    const dpr = Math.round((window.devicePixelRatio || 1) * 100) / 100;
    screen = sw && sh ? `${Math.min(sw, sh)}x${Math.max(sw, sh)}@${dpr}x` : "";
    cpuCores = Number(navigator.hardwareConcurrency) || 0;
    ramGB = Number((navigator as any).deviceMemory) || 0;
    try {
      timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    } catch {
      timezone = "";
    }
    language = navigator.language || "";
    platform = navigator.platform || "";
  }

  let androidIdHash = "";
  let manufacturer = "";
  let brand = "";
  let model = "";
  let device = "";
  let hardware = "";
  let board = "";
  let osVersion = "";
  let sdkInt = 0;
  let abi = "";
  let nativeSig = "";
  let source: "android_apk" | "web" = "web";

  if (typeof window !== "undefined") {
    const plugin = (window as any).Capacitor?.Plugins?.RabbitUpdater;
    if (plugin && typeof plugin.getDeviceHardwareIdentity === "function") {
      try {
        const hw = await plugin.getDeviceHardwareIdentity();
        if (hw && typeof hw === "object") {
          source = "android_apk";
          androidIdHash = String(hw.androidIdHash || "").trim().slice(0, 64);
          manufacturer = String(hw.manufacturer || "").trim().slice(0, 40);
          brand = String(hw.brand || "").trim().slice(0, 40);
          model = String(hw.model || "").trim().slice(0, 48);
          device = String(hw.device || "").trim().slice(0, 40);
          hardware = String(hw.hardware || "").trim().slice(0, 40);
          board = String(hw.board || "").trim().slice(0, 40);
          osVersion = String(hw.osVersion || "").trim().slice(0, 20);
          sdkInt = Number(hw.sdkInt) || 0;
          abi = String(hw.abi || "").trim().slice(0, 24);
          nativeSig = String(hw.signature || "").trim();
        }
      } catch {
        // non-fatal fallback to browser signals
      }
    }
  }

  const baseSignature = nativeSig || buildLocalDeviceSignature();
  const fullSignature = [
    baseSignature,
    screen,
    cpuCores ? `${cpuCores}c` : "",
    ramGB ? `${ramGB}GB` : "",
  ]
    .filter(Boolean)
    .join(" • ")
    .slice(0, 120);

  cachedHwProfile = {
    androidIdHash,
    manufacturer,
    brand,
    model,
    device,
    hardware,
    board,
    osVersion,
    sdkInt,
    abi,
    gpu,
    screen,
    cpuCores,
    ramGB,
    timezone,
    language,
    platform,
    signature: fullSignature || "Unknown Device",
    source,
  };
  return cachedHwProfile;
}

/**
 * Deterministic SHA-256 hardware fingerprint for retroactive check-ins.
 * On Android APK, anchors directly on `Settings.Secure.ANDROID_ID` hash so
 * uninstall/reinstall or language changes NEVER produce a fresh fingerprint!
 */
export async function computeMonitorHwFingerprint(): Promise<string> {
  const hw = await collectFullDeviceHardwareProfile();
  if (hw.androidIdHash) {
    return hw.androidIdHash.slice(0, 32);
  }
  return computeFallbackBrowserFp();
}

async function computeFallbackBrowserFp(): Promise<string> {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return "";
  }
  const sig = [
    navigator.platform || "",
    navigator.language || "",
    String(navigator.hardwareConcurrency || ""),
    String((navigator as any).deviceMemory || ""),
    `${window.screen?.width || 0}x${window.screen?.height || 0}x${window.screen?.colorDepth || 0}`,
    Intl.DateTimeFormat().resolvedOptions().timeZone || "",
    buildLocalDeviceSignature(),
  ].join("|");

  try {
    if (typeof crypto !== "undefined" && crypto.subtle) {
      const buf = new TextEncoder().encode(sig);
      const hashBuf = await crypto.subtle.digest("SHA-256", buf);
      return Array.from(new Uint8Array(hashBuf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("")
        .slice(0, 24);
    }
  } catch {
    // Fallback hash below
  }
  let h = 2166136261;
  for (let i = 0; i < sig.length; i++) {
    h ^= sig.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fp_${(h >>> 0).toString(16)}`;
}

/**
 * Checks whether two deviceSignature strings describe substantially the same
 * hardware/screen/model family (catches reinstalls where deviceId was reset).
 */
function areDeviceSignaturesSimilar(sigA: string, sigB: string): boolean {
  const a = String(sigA || "").toLowerCase().trim();
  const b = String(sigB || "").toLowerCase().trim();
  if (!a || !b || a === "unknown device" || b === "unknown device" || a === "legacy / pre-update") {
    return false;
  }
  if (a === b) return true;

  const partsA = a.split("•").map((p) => p.trim()).filter((p) => p.length >= 3);
  const partsB = new Set(b.split("•").map((p) => p.trim()).filter((p) => p.length >= 3));
  if (partsA.length === 0 || partsB.size === 0) return false;

  let overlap = 0;
  for (const p of partsA) {
    if (partsB.has(p)) overlap++;
  }
  // At least 2 matching hardware tokens (e.g., exact model + screen resolution or OS + screen)
  return overlap >= 2;
}

function normalizeRawTrialEntry(
  raw: any,
  index: number,
  nowMs: number,
  chats: ActivationRequestRecord[],
  keysList: any[]
): NormalizedTrialRecord | null {
  if (raw == null) return null;

  let isLegacyFormat = false;
  let recordId = "";
  let name = "";
  let age = 0;
  let deviceId = "";
  let androidIdHash = "";
  let hwFingerprint = "";
  let deviceSignature = "";
  let deviceProfile: Partial<DeviceHardwareProfile> | undefined;
  let appVersion = "";
  let claimedAtMs = 0;
  let expiresAtMs = 0;
  let lastSeenAt: string | undefined;
  let revoked = false;
  let revokedReason: string | undefined;
  let upgradedKey: string | undefined;
  let manualVerifiedDifferentPerson = false;
  let adminNote: string | undefined;

  if (typeof raw === "string") {
    // Very old legacy format: array of raw deviceId / fingerprint strings
    isLegacyFormat = true;
    const cleanStr = sanitizeChatText(raw, 80);
    if (!cleanStr) return null;
    recordId = `legacy-${index}-${cleanStr.slice(0, 10)}`;
    if (cleanStr.length >= 24 && /^[a-f0-9]+$/i.test(cleanStr)) {
      hwFingerprint = cleanStr;
    } else {
      deviceId = cleanStr;
    }
    name = "Legacy Trial User";
    deviceSignature = "Legacy / Pre-Update";
    appVersion = "Pre-Update";
  } else if (typeof raw === "object") {
    recordId = String(
      raw.recordId || raw.id || `trial-${index}-${String(raw.deviceId || raw.fpHash || raw.fingerprint || "x").slice(0, 10)}`
    );
    deviceId = sanitizeChatText(
      String(raw.deviceId || raw.device_id || raw.devId || ""),
      64
    );
    androidIdHash = sanitizeChatText(
      String(raw.androidIdHash || raw.android_id_hash || raw.deviceProfile?.androidIdHash || ""),
      64
    );
    if (raw.deviceProfile && typeof raw.deviceProfile === "object") {
      deviceProfile = raw.deviceProfile as Partial<DeviceHardwareProfile>;
    }
    hwFingerprint = sanitizeChatText(
      String(
        raw.hwFingerprint ||
          raw.fingerprint ||
          raw.fpHash ||
          raw.hardwareFingerprint ||
          raw.hardwareId ||
          raw.hash ||
          raw.fp ||
          ""
      ),
      64
    );

    const rawNameField =
      raw.name || raw.userName || raw.profileName || raw.owner || raw.usedBy || "";
    const parsedIdentity = parseNameAndAgeFromLabel(String(rawNameField));
    name = parsedIdentity.name || "Unknown User";
    age = Number(raw.age) || parsedIdentity.age || 0;

    deviceSignature = sanitizeChatText(
      String(
        raw.deviceSignature ||
          raw.deviceModel ||
          raw.deviceInfo ||
          raw.userAgent ||
          raw.platform ||
          ""
      ),
      96
    );
    appVersion = sanitizeChatText(String(raw.appVersion || raw.version || ""), 24);

    const rawStart =
      raw.claimedAt ||
      raw.startedAt ||
      raw.trialStartTimestamp ||
      raw.createdAt ||
      raw.timestamp ||
      raw.date;

    if (typeof rawStart === "number" && Number.isFinite(rawStart)) {
      claimedAtMs = rawStart > 1e12 ? rawStart : rawStart * 1000;
    } else if (typeof rawStart === "string" && rawStart.trim()) {
      const parsedTs = Date.parse(rawStart);
      if (!Number.isNaN(parsedTs)) claimedAtMs = parsedTs;
    }

    const rawExp = raw.expiresAt || raw.expiry;
    if (typeof rawExp === "number" && Number.isFinite(rawExp)) {
      expiresAtMs = rawExp > 1e12 ? rawExp : rawExp * 1000;
    } else if (typeof rawExp === "string" && rawExp.trim()) {
      const parsedExp = Date.parse(rawExp);
      if (!Number.isNaN(parsedExp)) expiresAtMs = parsedExp;
    }

    if (typeof raw.lastSeenAt === "string" && raw.lastSeenAt) {
      lastSeenAt = raw.lastSeenAt;
    }

    revoked = Boolean(raw.revoked);
    revokedReason = raw.revokedReason
      ? sanitizeChatText(String(raw.revokedReason), 120)
      : undefined;
    upgradedKey = raw.upgradedKey
      ? sanitizeChatText(String(raw.upgradedKey), 32)
      : undefined;
    manualVerifiedDifferentPerson = Boolean(raw.manualVerifiedDifferentPerson);
    adminNote = raw.adminNote
      ? sanitizeChatText(String(raw.adminNote), 160)
      : undefined;

    // Detect legacy pre-update records that didn't have the new signature/version fields
    if (!raw.deviceSignature && !raw.appVersion) {
      isLegacyFormat = true;
      if (!deviceSignature) deviceSignature = "Legacy / Pre-Update";
      if (!appVersion) appVersion = "Pre-Update";
    }
  } else {
    return null;
  }

  // Cross-reference activation_requests.json to enrich legacy records & link chat
  const matchedChat = chats.find(
    (c) =>
      (deviceId && c.deviceId && c.deviceId === deviceId) ||
      (hwFingerprint &&
        c.hwFingerprint &&
        hwFingerprint.startsWith(c.hwFingerprint.slice(0, 10))) ||
      (normalizeNameForCompare(name) &&
        normalizeNameForCompare(name) !== "unknownuser" &&
        normalizeNameForCompare(name) !== "legacytrialuser" &&
        normalizeNameForCompare(c.name) === normalizeNameForCompare(name) &&
        (age === 0 || c.age === 0 || c.age === age))
  );

  if (matchedChat) {
    if (name === "Legacy Trial User" || name === "Unknown User") {
      name = matchedChat.name;
    }
    if (!age && matchedChat.age) {
      age = matchedChat.age;
    }
    if (!deviceId && matchedChat.deviceId) {
      deviceId = matchedChat.deviceId;
    }
    if (!hwFingerprint && matchedChat.hwFingerprint) {
      hwFingerprint = matchedChat.hwFingerprint;
    }
  }

  // Cross-reference keys.json to detect if this trial user already upgraded to Lifetime
  if (!upgradedKey && Array.isArray(keysList)) {
    const normName = normalizeNameForCompare(name);
    const matchedKeyObj = keysList.find((k: any) => {
      if (!k || typeof k !== "object" || k.revoked === true) return false;
      const isClaimed = Boolean(k.webClaimed || k.apkClaimed || k.active === false);
      if (!isClaimed) return false;
      if (deviceId && k.deviceId && String(k.deviceId) === deviceId) return true;
      if (normName && normName !== "unknownuser" && normName !== "legacytrialuser") {
        const usedInfo = parseNameAndAgeFromLabel(String(k.usedBy || k.owner || ""));
        if (
          normalizeNameForCompare(usedInfo.name) === normName &&
          (age === 0 || usedInfo.age === 0 || usedInfo.age === age)
        ) {
          return true;
        }
      }
      return false;
    });
    if (matchedKeyObj?.key) {
      upgradedKey = String(matchedKeyObj.key);
    }
  }

  if (!claimedAtMs) {
    claimedAtMs = 0;
  }
  if (!expiresAtMs && claimedAtMs > 0) {
    expiresAtMs = claimedAtMs + TRIAL_DURATION_MS;
  }

  const remainingMs = expiresAtMs > 0 ? Math.max(0, expiresAtMs - nowMs) : 0;

  let status: TrialLifecycleStatus = "expired";
  if (revoked) {
    status = "revoked";
  } else if (upgradedKey) {
    status = "upgraded";
  } else if (expiresAtMs > 0 && remainingMs > 0) {
    status = remainingMs <= 24 * 60 * 60 * 1000 ? "expiring_soon" : "active";
  } else if (claimedAtMs === 0 && isLegacyFormat) {
    // Unknown timestamp on ultra-old string entry — show as expired/legacy
    status = "expired";
  }

  const rawSrc = typeof raw === "object" && raw !== null ? String(raw.source || "").toLowerCase() : "";
  const inferredScope: "web" | "android" =
    typeof raw === "object" && raw !== null && raw.scope === "web"
      ? "web"
      : typeof raw === "object" && raw !== null && raw.scope === "android"
        ? "android"
        : rawSrc === "web_trial" || appVersion.toLowerCase() === "web" || deviceId.startsWith("web_")
          ? "web"
          : "android";
  const accountId =
    typeof raw === "object" && raw !== null && typeof raw.accountId === "string"
      ? sanitizeChatText(raw.accountId, 48)
      : undefined;

  return {
    recordId,
    scope: inferredScope,
    accountId: accountId || undefined,
    rawIndex: index,
    isLegacyFormat,
    name,
    age,
    deviceId,
    androidIdHash: androidIdHash || undefined,
    hwFingerprint,
    deviceSignature: deviceSignature || "Unknown Device",
    deviceProfile,
    appVersion: appVersion || "Pre-Update",
    claimedAt: claimedAtMs > 0 ? new Date(claimedAtMs).toISOString() : "",
    claimedAtMs,
    expiresAt: expiresAtMs > 0 ? new Date(expiresAtMs).toISOString() : "",
    expiresAtMs,
    lastSeenAt,
    remainingMs,
    status,
    revoked,
    revokedReason,
    upgradedKey,
    manualVerifiedDifferentPerson,
    adminNote,
    linkedChatThreadId: matchedChat?.id,
    anomalies: [],
    highestSeverity: "none",
  };
}

/**
 * Multi-tier Anti-Bypass & Trial Glitch Detection Script.
 * Inspects every trial record against every other record to catch:
 * - Duplicate Device IDs (impossible under normal flow -> CRITICAL)
 * - Reused Hardware Fingerprints under a new Device ID (storage wipe -> CRITICAL)
 * - Same Name + Age on matching device model/specs (likely bypass -> SUSPICIOUS)
 * - Same Name + Age on different/unknown devices (manual review -> WATCH)
 * - Clock tampering or rapid burst trial claims
 */
export function analyzeTrialAnomalies(
  records: NormalizedTrialRecord[],
  serverTimeMs: number
): NormalizedTrialRecord[] {
  const byAndroidId = new Map<string, NormalizedTrialRecord[]>();
  const byDeviceId = new Map<string, NormalizedTrialRecord[]>();
  const byHwFp = new Map<string, NormalizedTrialRecord[]>();
  const byNameAge = new Map<string, NormalizedTrialRecord[]>();

  for (const r of records) {
    const aid = (r.androidIdHash || "").trim().toLowerCase();
    if (aid && aid.length >= 12) {
      const arr = byAndroidId.get(aid) || [];
      arr.push(r);
      byAndroidId.set(aid, arr);
    }
    const dev = r.deviceId.trim().toLowerCase();
    if (dev && dev.length >= 4) {
      const arr = byDeviceId.get(dev) || [];
      arr.push(r);
      byDeviceId.set(dev, arr);
    }

    const fp = r.hwFingerprint.trim().toLowerCase();
    if (fp && fp.length >= 8) {
      const arr = byHwFp.get(fp) || [];
      arr.push(r);
      byHwFp.set(fp, arr);
    }

    const normName = normalizeNameForCompare(r.name);
    if (
      normName &&
      normName !== "unknownuser" &&
      normName !== "legacytrialuser" &&
      normName !== "guest" &&
      normName !== "member" &&
      r.age > 0
    ) {
      const key = `${normName}::${r.age}`;
      const arr = byNameAge.get(key) || [];
      arr.push(r);
      byNameAge.set(key, arr);
    }
  }

  for (const r of records) {
    const flags: TrialAnomalyFlag[] = [];

    // 0. CRITICAL: Same Permanent Android Hardware ID across multiple trials (Uninstall/Reinstall Bypass!)
    const aidKey = (r.androidIdHash || "").trim().toLowerCase();
    const aidGroup = aidKey ? byAndroidId.get(aidKey) || [] : [];
    if (aidGroup.length > 1) {
      const others = aidGroup.filter((x) => x.recordId !== r.recordId);
      flags.push({
        code: "duplicate_android_id",
        severity: "critical",
        title: `🚨 SAME ANDROID HARDWARE ID (${aidGroup.length}× Trials)`,
        detail: `Permanent Android Hardware ID (${aidKey.slice(0, 12)}) was reused across ${aidGroup.length} trials (${others.map((o) => `${o.name} (${o.age})`).join(", ")}). Definite uninstall/reinstall attempt.`,
        relatedRecordIds: others.map((o) => o.recordId),
      });
    }

    // 1. CRITICAL: Same Device ID activated more than once
    const devKey = r.deviceId.trim().toLowerCase();
    const devGroup = devKey ? byDeviceId.get(devKey) || [] : [];
    if (devGroup.length > 1) {
      const others = devGroup.filter((x) => x.recordId !== r.recordId);
      flags.push({
        code: "duplicate_device_id",
        severity: "critical",
        title: `🚨 DUPLICATE DEVICE ID (${devGroup.length}× Trials)`,
        detail: `This exact Device ID (${r.deviceId.slice(0, 14)}) appears on ${devGroup.length} trial records! Someone bypassed or glitched the 1-trial-per-device lock.`,
        relatedRecordIds: others.map((o) => o.recordId),
      });
    }

    // 2. CRITICAL: Same Hardware Fingerprint with a DIFFERENT Device ID (Wipe/Reinstall Bypass)
    const fpKey = r.hwFingerprint.trim().toLowerCase();
    const fpGroup = fpKey ? byHwFp.get(fpKey) || [] : [];
    if (fpGroup.length > 1) {
      const diffDevOthers = fpGroup.filter(
        (x) =>
          x.recordId !== r.recordId &&
          x.deviceId.trim().toLowerCase() !== devKey
      );
      if (diffDevOthers.length > 0) {
        flags.push({
          code: "duplicate_hw_fingerprint",
          severity: "critical",
          title: "🚨 REINSTALL / STORAGE-WIPE BYPASS",
          detail: `Same hardware fingerprint (${r.hwFingerprint.slice(0, 12)}) activated a trial under a NEW Device ID (${diffDevOthers
            .map((o) => `${o.name} (${o.age})`)
            .join(", ")}).`,
          relatedRecordIds: diffDevOthers.map((o) => o.recordId),
        });
      }
    }

    // 3 & 4. Same Name + Exact Same Age (Distinguishes Matching Device vs Manual Review)
    const normName = normalizeNameForCompare(r.name);
    const idKey = normName && r.age > 0 ? `${normName}::${r.age}` : "";
    const identityGroup = idKey ? byNameAge.get(idKey) || [] : [];
    if (identityGroup.length > 1 && !r.manualVerifiedDifferentPerson) {
      const others = identityGroup.filter((x) => x.recordId !== r.recordId);
      const similarDeviceMatches = others.filter((o) =>
        areDeviceSignaturesSimilar(r.deviceSignature, o.deviceSignature)
      );

      if (similarDeviceMatches.length > 0) {
        flags.push({
          code: "same_identity_similar_device",
          severity: "suspicious",
          title: "⚠️ SAME NAME + AGE ON MATCHING DEVICE",
          detail: `"${r.name} (Age ${r.age})" appears ${identityGroup.length}× on matching hardware (${r.deviceSignature}) despite a different Device ID — likely a bypass/reinstall.`,
          relatedRecordIds: similarDeviceMatches.map((o) => o.recordId),
        });
      } else {
        flags.push({
          code: "same_name_and_age",
          severity: "watch",
          title: `🟡 MANUAL REVIEW: Same Name & Age (${identityGroup.length}×)`,
          detail: `"${r.name} (Age ${r.age})" appears on ${identityGroup.length} different trials. Could be two different people with the same name & age — inspect devices below or mark verified.`,
          relatedRecordIds: others.map((o) => o.recordId),
        });
      }
    }

    // 5. Clock tamper check (future claim > 15m ahead of GitHub server time)
    if (r.claimedAtMs > serverTimeMs + 15 * 60 * 1000) {
      flags.push({
        code: "clock_tamper",
        severity: "suspicious",
        title: "⚠️ CLOCK TAMPER DETECTED",
        detail:
          "Trial start timestamp is set in the future relative to server time (possible date-roll exploit attempt).",
        relatedRecordIds: [],
      });
    }

    // 6. Rapid burst check (2+ different trials on similar device within 20 mins)
    if (!r.manualVerifiedDifferentPerson && r.claimedAtMs > 0) {
      const rapidPeers = records.filter(
        (o) =>
          o.recordId !== r.recordId &&
          o.claimedAtMs > 0 &&
          Math.abs(o.claimedAtMs - r.claimedAtMs) < 20 * 60 * 1000 &&
          areDeviceSignaturesSimilar(r.deviceSignature, o.deviceSignature) &&
          !flags.some((f) => f.relatedRecordIds.includes(o.recordId))
      );
      if (rapidPeers.length > 0) {
        flags.push({
          code: "rapid_burst_same_hardware",
          severity: "suspicious",
          title: "⚡ RAPID MULTI-TRIAL BURST (<20m)",
          detail: `Another trial (${rapidPeers
            .map((p) => `${p.name} (${p.age})`)
            .join(", ")}) was activated within 20 minutes on the same device model (${r.deviceSignature}).`,
          relatedRecordIds: rapidPeers.map((p) => p.recordId),
        });
      }
    }

    r.anomalies = flags;
    if (flags.some((f) => f.severity === "critical")) {
      r.highestSeverity = "critical";
    } else if (flags.some((f) => f.severity === "suspicious")) {
      r.highestSeverity = "suspicious";
    } else if (flags.some((f) => f.severity === "watch")) {
      r.highestSeverity = "watch";
    } else {
      r.highestSeverity = "none";
    }
  }

  return records;
}

/**
 * Fetches all trials (active, expired, upgraded, revoked, and pre-update legacy),
 * cross-references chats & keys, and runs the full Anti-Bypass Watchdog.
 */
export async function fetchTrialMonitorReport(
  force = false
): Promise<TrialMonitorReport> {
  const fallbackNow = Date.now();
  if (!isGistConfigured()) {
    return {
      records: [],
      activeCount: 0,
      expiringSoonCount: 0,
      expiredCount: 0,
      upgradedCount: 0,
      revokedCount: 0,
      legacyCount: 0,
      criticalCount: 0,
      suspiciousCount: 0,
      watchCount: 0,
      activeKeysCount: 0,
      usedKeysCount: 0,
      totalKeysCount: 0,
      gistDiagnostics: getGistDiagnostics(),
      serverTimeMs: fallbackNow,
      scannedAt: fallbackNow,
    };
  }

  const snap = await fetchGistSnapshot({
    force,
    maxAgeMs: force ? 0 : 8000,
  });

  const serverTimeMs = snap?.serverTimeMs || Date.now();
  const files = snap?.files || {};

  // Locate trial_devices.json (or fallback to any *trial*.json file in Gist)
  // ALWAYS hydrate via readGistFileText() so >1MB truncated files NEVER parse as empty []!
  let rawTrials: any[] = [];
  const trialFileName =
    files["trial_devices.json"]
      ? "trial_devices.json"
      : Object.keys(files).find((k) => k.toLowerCase().includes("trial")) || "trial_devices.json";

  const [trialText, keysText] = await Promise.all([
    readGistFileText(trialFileName, { force: false, maxAgeMs: 30_000 }),
    readGistFileText("keys.json", { force: false, maxAgeMs: 30_000 }),
  ]);

  if (trialText) {
    const parsed = safeJsonParse<any>(trialText, []);
    if (Array.isArray(parsed)) {
      rawTrials = parsed;
    } else if (parsed && typeof parsed === "object" && Array.isArray(parsed.devices)) {
      rawTrials = parsed.devices;
    } else if (parsed && typeof parsed === "object") {
      rawTrials = Object.entries(parsed).map(([k, v]) =>
        typeof v === "object" && v !== null
          ? { deviceId: k, ...(v as Record<string, unknown>) }
          : { deviceId: k, claimedAt: v }
      );
    }
  }

  const parsedKeysRaw = keysText ? safeJsonParse<any>(keysText, []) : [];
  const rawKeys: any[] = Array.isArray(parsedKeysRaw)
    ? parsedKeysRaw
    : parsedKeysRaw && typeof parsedKeysRaw === "object" && Array.isArray(parsedKeysRaw.keys)
      ? parsedKeysRaw.keys
      : [];

  const activeKeysCount = rawKeys.filter((k) => {
    if (!k || typeof k !== "object" || k.revoked === true) return false;
    return !(k.webClaimed || k.apkClaimed || k.active === false);
  }).length;
  const usedKeysCount = rawKeys.filter((k) => {
    if (!k || typeof k !== "object" || k.revoked === true) return false;
    return Boolean(k.webClaimed || k.apkClaimed || k.active === false);
  }).length;

  const chats = await fetchActivationThreads({ force: false, maxAgeMs: 12000 }).catch(
    () => []
  );

  const normalized = rawTrials
    .map((entry, idx) =>
      normalizeRawTrialEntry(entry, idx, serverTimeMs, chats, rawKeys)
    )
    .filter((r): r is NormalizedTrialRecord => Boolean(r));

  // Also include any Trial Upgrade chat threads that don't yet have a matching trial_devices entry
  for (const chat of chats) {
    if (chat.source !== "trial_upgrade") continue;
    const alreadyInList = normalized.some(
      (r) =>
        (chat.deviceId && r.deviceId === chat.deviceId) ||
        r.linkedChatThreadId === chat.id
    );
    if (!alreadyInList) {
      const startMs = Date.parse(chat.requestedAt) || serverTimeMs;
      const expMs = startMs + TRIAL_DURATION_MS;
      const rem = Math.max(0, expMs - serverTimeMs);
      normalized.push({
        recordId: `chat-trial-${chat.id}`,
        rawIndex: -1,
        isLegacyFormat: true,
        name: chat.name,
        age: chat.age,
        deviceId: chat.deviceId,
        hwFingerprint: chat.hwFingerprint,
        deviceSignature: "From Trial Upgrade Chat",
        appVersion: "Unknown",
        claimedAt: chat.requestedAt,
        claimedAtMs: startMs,
        expiresAt: new Date(expMs).toISOString(),
        expiresAtMs: expMs,
        remainingMs: rem,
        status: rem > 0 ? "active" : "expired",
        revoked: false,
        manualVerifiedDifferentPerson: false,
        linkedChatThreadId: chat.id,
        anomalies: [],
        highestSeverity: "none",
      });
    }
  }

  const analyzed = analyzeTrialAnomalies(normalized, serverTimeMs);

  // Sort: Critical/Suspicious first, then Active/Expiring Soon, then newest first
  const sevWeight: Record<string, number> = {
    critical: 4,
    suspicious: 3,
    watch: 2,
    none: 1,
  };
  const statusWeight: Record<TrialLifecycleStatus, number> = {
    expiring_soon: 5,
    active: 4,
    revoked: 3,
    expired: 2,
    upgraded: 1,
  };

  analyzed.sort((a, b) => {
    const sw = sevWeight[b.highestSeverity] - sevWeight[a.highestSeverity];
    if (sw !== 0) return sw;
    const st = statusWeight[b.status] - statusWeight[a.status];
    if (st !== 0) return st;
    return (b.claimedAtMs || 0) - (a.claimedAtMs || 0);
  });

  return {
    records: analyzed,
    activeCount: analyzed.filter(
      (r) => r.status === "active" || r.status === "expiring_soon"
    ).length,
    expiringSoonCount: analyzed.filter((r) => r.status === "expiring_soon").length,
    expiredCount: analyzed.filter((r) => r.status === "expired").length,
    upgradedCount: analyzed.filter((r) => r.status === "upgraded").length,
    revokedCount: analyzed.filter((r) => r.status === "revoked").length,
    legacyCount: analyzed.filter((r) => r.isLegacyFormat).length,
    criticalCount: analyzed.filter((r) => r.highestSeverity === "critical").length,
    suspiciousCount: analyzed.filter((r) => r.highestSeverity === "suspicious").length,
    watchCount: analyzed.filter((r) => r.highestSeverity === "watch").length,
    activeKeysCount,
    usedKeysCount,
    totalKeysCount: rawKeys.length,
    gistDiagnostics: getGistDiagnostics(),
    serverTimeMs,
    scannedAt: Date.now(),
  };
}

/**
 * Runs quietly once per session on Trial devices:
 * 1. Backfills / enriches legacy pre-update trial records in `trial_devices.json`
 *    with username, age, deviceId, hwFingerprint, deviceSignature, appVersion,
 *    and lastSeenAt (WITHOUT ever altering their original claimedAt timestamp!).
 * 2. Checks if Admin revoked their trial; if revoked, expires local access
 *    immediately and dispatches TRIAL_REVOKED_EVENT.
 */
export async function syncActiveTrialTelemetry(): Promise<{
  revoked: boolean;
  synced: boolean;
}> {
  if (typeof window === "undefined") return { revoked: false, synced: false };
  if (localStorage.getItem("rabtv_is_admin") === "true") {
    return { revoked: false, synced: false };
  }
  const accessStatus = localStorage.getItem("rabtv_access_status");
  // Lifetime / permanent access can NEVER be downgraded by stale trial telemetry
  if (accessStatus === "permanent") {
    return { revoked: false, synced: false };
  }
  const hasTrialStart = Number(localStorage.getItem("rabtv_trial_start_timestamp") || 0) > 0;
  if (accessStatus !== "trial" && !(accessStatus === "expired" && hasTrialStart)) {
    return { revoked: false, synced: false };
  }
  if (!isGistConfigured()) return { revoked: false, synced: false };

  const deviceId = getOrCreateDeviceId();
  const profileName = sanitizeChatText(
    localStorage.getItem("rabtv_profile_name") || "Trial User",
    30
  );
  const age = getSavedUserAge() || 0;
  const trialStartMs =
    Number(localStorage.getItem("rabtv_trial_start_timestamp") || 0) ||
    Date.now();
  const hwProfile = await collectFullDeviceHardwareProfile();
  const hwFingerprint = await computeMonitorHwFingerprint();
  const deviceSignature = hwProfile.signature || buildLocalDeviceSignature();
  const androidIdHash = hwProfile.androidIdHash || "";

  return runSerializedGistTransaction(async () => {
    try {
      const raw = await readGistJsonFile<any[]>("trial_devices.json", [], {
        force: false,
        maxAgeMs: 45_000,
      });
      const list = Array.isArray(raw) ? [...raw] : [];
      const nowIso = new Date().toISOString();

      const matchIdx = list.findIndex((entry) => {
        if (typeof entry === "string") {
          return entry === deviceId || (hwFingerprint && entry === hwFingerprint);
        }
        if (entry && typeof entry === "object") {
          // Android telemetry strictly matches Android-scoped records (never alters Web trials)
          const eScope = String(entry.scope || "").toLowerCase();
          const eSrc = String(entry.source || "").toLowerCase();
          if (eScope === "web" || eSrc === "web_trial") return false;
          const eDev = String(entry.deviceId || entry.device_id || "").trim();
          const eAid = String(entry.androidIdHash || entry.deviceProfile?.androidIdHash || "").trim();
          const eFp = String(
            entry.hwFingerprint || entry.fingerprint || entry.fpHash || ""
          ).trim();
          return (
            (eAid && androidIdHash && eAid === androidIdHash) ||
            (eDev && eDev === deviceId) ||
            (eFp && hwFingerprint && eFp === hwFingerprint)
          );
        }
        return false;
      });

      if (matchIdx !== -1) {
        const prev = list[matchIdx];
        if (typeof prev === "object" && prev !== null && prev.upgradedKey) {
          localStorage.setItem("rabtv_access_status", "permanent");
          localStorage.removeItem("rabtv_trial_start_timestamp");
          window.dispatchEvent(new Event("rabtv_settings_updated"));
          return { revoked: false, synced: true };
        }
        if (typeof prev === "object" && prev !== null && prev.revoked === true) {
          localStorage.setItem("rabtv_access_status", "expired");
          window.dispatchEvent(new Event(TRIAL_REVOKED_EVENT));
          return { revoked: true, synced: false };
        }

        // Enrich legacy or existing entry without ever extending their original start/expiry
        const prevObj =
          typeof prev === "object" && prev !== null
            ? prev
            : { deviceId, claimedAt: new Date(trialStartMs).toISOString() };

        const preservedStart =
          prevObj.claimedAt ||
          prevObj.startedAt ||
          new Date(trialStartMs).toISOString();
        const startMs = Date.parse(preservedStart) || trialStartMs;
        const preservedExp =
          prevObj.expiresAt || new Date(startMs + TRIAL_DURATION_MS).toISOString();

        // Only PATCH if metadata actually needs enrichment or > 6h since lastSeenAt
        const lastSeenMs = prevObj.lastSeenAt ? Date.parse(prevObj.lastSeenAt) : 0;
        const needsPatch =
          typeof prev === "string" ||
          !prevObj.name ||
          !prevObj.age ||
          !prevObj.deviceSignature ||
          (androidIdHash && !prevObj.androidIdHash) ||
          !prevObj.deviceProfile ||
          prevObj.appVersion !== APP_VERSION ||
          Date.now() - lastSeenMs > 6 * 60 * 60 * 1000;

        if (!needsPatch) {
          return { revoked: false, synced: true };
        }

        list[matchIdx] = {
          ...prevObj,
          recordId: prevObj.recordId || generateSecureId("trl", 5),
          scope: "android",
          accountId: prevObj.accountId || localStorage.getItem("rabtv_account_id_v1") || undefined,
          name: profileName || prevObj.name,
          age: age || prevObj.age || 0,
          deviceId,
          androidIdHash: androidIdHash || prevObj.androidIdHash || undefined,
          hwFingerprint: prevObj.hwFingerprint || hwFingerprint,
          deviceSignature,
          deviceProfile: hwProfile,
          appVersion: APP_VERSION,
          claimedAt: preservedStart,
          expiresAt: preservedExp,
          lastSeenAt: nowIso,
        };
      } else {
        // Trial was activated on an older build before Gist logging — backfill it now!
        list.unshift({
          recordId: generateSecureId("trl", 5),
          scope: "android",
          accountId: localStorage.getItem("rabtv_account_id_v1") || undefined,
          name: profileName,
          age,
          deviceId,
          androidIdHash: androidIdHash || undefined,
          hwFingerprint,
          deviceSignature,
          deviceProfile: hwProfile,
          appVersion: APP_VERSION,
          claimedAt: new Date(trialStartMs).toISOString(),
          expiresAt: new Date(trialStartMs + TRIAL_DURATION_MS).toISOString(),
          lastSeenAt: nowIso,
          backfilledFromLegacy: true,
        });
      }

      const saved = await patchGistFilesSerialized({
        "trial_devices.json": { content: JSON.stringify(list) },
      });
      return { revoked: false, synced: saved };
    } catch {
      return { revoked: false, synced: false };
    }
  });
}

/**
 * Admin Action: Revoke (cut off) or Restore a trial entry on `trial_devices.json`.
 */
export async function setTrialRevokedState(
  record: NormalizedTrialRecord,
  revoked: boolean,
  reason = "Revoked by Admin"
): Promise<boolean> {
  if (!isGistConfigured()) return false;
  return runSerializedGistTransaction(async () => {
    try {
      const raw = await readGistJsonFile<any[]>("trial_devices.json", [], {
        force: true,
      });
      if (!Array.isArray(raw)) return false;
      const list = [...raw];
      const idx =
        record.rawIndex >= 0 && record.rawIndex < list.length
          ? record.rawIndex
          : list.findIndex(
              (item) =>
                item &&
                typeof item === "object" &&
                (item.recordId === record.recordId ||
                  (record.deviceId && item.deviceId === record.deviceId))
            );
      if (idx === -1) return false;

      const prev = list[idx];
      const base =
        typeof prev === "object" && prev !== null
          ? prev
          : {
              recordId: record.recordId,
              deviceId: record.deviceId,
              hwFingerprint: record.hwFingerprint,
              name: record.name,
              age: record.age,
            };

      list[idx] = {
        ...base,
        revoked,
        revokedReason: revoked ? sanitizeChatText(reason, 120) : undefined,
        revokedAt: revoked ? new Date().toISOString() : undefined,
      };

      const ok = await patchGistFilesSerialized({
        "trial_devices.json": { content: JSON.stringify(list) },
      });
      if (ok && typeof window !== "undefined") {
        window.dispatchEvent(new Event(TRIALS_UPDATED_EVENT));
      }
      return ok;
    } catch {
      return false;
    }
  });
}

/**
 * Admin Action: Mark a "Same Name & Age" manual-review flag as Verified (2 different people).
 */
export async function setTrialManualVerified(
  record: NormalizedTrialRecord,
  verified: boolean
): Promise<boolean> {
  if (!isGistConfigured()) return false;
  return runSerializedGistTransaction(async () => {
    try {
      const raw = await readGistJsonFile<any[]>("trial_devices.json", [], {
        force: true,
      });
      if (!Array.isArray(raw)) return false;
      const list = [...raw];
      const idx =
        record.rawIndex >= 0 && record.rawIndex < list.length
          ? record.rawIndex
          : list.findIndex(
              (item) =>
                item &&
                typeof item === "object" &&
                (item.recordId === record.recordId ||
                  (record.deviceId && item.deviceId === record.deviceId))
            );
      if (idx === -1) return false;

      const prev = list[idx];
      const base =
        typeof prev === "object" && prev !== null
          ? prev
          : {
              recordId: record.recordId,
              deviceId: record.deviceId,
              hwFingerprint: record.hwFingerprint,
              name: record.name,
              age: record.age,
            };

      list[idx] = {
        ...base,
        manualVerifiedDifferentPerson: verified,
        adminNote: verified ? "Verified 2 different people by Admin" : undefined,
      };

      const ok = await patchGistFilesSerialized({
        "trial_devices.json": { content: JSON.stringify(list) },
      });
      if (ok && typeof window !== "undefined") {
        window.dispatchEvent(new Event(TRIALS_UPDATED_EVENT));
      }
      return ok;
    } catch {
      return false;
    }
  });
}

/**
 * Admin Action: Generate a bound Lifetime Key directly from a Trial card and
 * push it straight to the user's Trial Upgrade Chat (creating a thread if needed
 * so it pops right onto their device!).
 */
export async function generateAndPushKeyForTrial(
  record: NormalizedTrialRecord
): Promise<{ ok: boolean; key?: string; pushedToChat?: boolean; errorMsg?: string }> {
  if (!isGistConfigured()) {
    return { ok: false, errorMsg: "Gist credentials unavailable." };
  }

  // If they already have a linked chat thread, reuse sendAdminActivationReply directly!
  if (record.linkedChatThreadId) {
    const res = await sendAdminActivationReply({
      threadId: record.linkedChatThreadId,
      replyText: "",
      generateKeyForUser: true,
    });
    if (res.ok && res.generatedKey) {
      return { ok: true, key: res.generatedKey, pushedToChat: true };
    }
    return { ok: false, errorMsg: res.errorMsg || "Failed to push key." };
  }

  // Otherwise atomically create key + push a proactive admin thread in activation_requests.json
  return runSerializedGistTransaction(async () => {
    try {
      const nowIso = new Date().toISOString();
      const randomEntropy =
        typeof window !== "undefined" && window.crypto?.getRandomValues
          ? window.crypto.getRandomValues(new Uint32Array(1))[0]
          : Math.floor(Math.random() * 1_000_000);
      const rawKeyStr = `${record.name.trim().toLowerCase()}-${record.age}-${Date.now()}-${randomEntropy}`;
      const createdKey = Math.abs(
        rawKeyStr
          .split("")
          .reduce((acc, ch) => (acc << 5) - acc + ch.charCodeAt(0), 0)
      ).toString();

      const rawKeys = await readGistJsonFile<any[]>("keys.json", [], { force: true });
      const keysList = Array.isArray(rawKeys) ? [...rawKeys] : [];
      keysList.push({
        key: createdKey,
        active: true,
        owner: `${record.name.trim()} (${record.age})`,
        deviceId: record.deviceId || undefined,
        createdAt: nowIso,
      });

      const existingChats = await fetchActivationThreads({ force: true });
      const newThread: ActivationRequestRecord = {
        id: generateSecureId("req", 5),
        priority: "HIGH",
        source: "trial_upgrade",
        name: record.name,
        age: record.age,
        deviceId: record.deviceId,
        hwFingerprint: record.hwFingerprint.slice(0, 12),
        note: `Lifetime Upgrade Key pushed by Admin`,
        requestedAt: nowIso,
        updatedAt: nowIso,
        seenByAdmin: true,
        unreadByAdmin: false,
        closed: false,
        messages: [
          {
            id: generateSecureId("amsg", 5),
            sender: "admin",
            text: `Here is your Lifetime Upgrade key for ${record.name} (Age ${record.age}): ${createdKey}. Tap "Activate Lifetime Access Now" below!`,
            sentAt: nowIso,
            deliveredKey: createdKey,
          },
        ],
      };

      const saved = await patchGistFilesSerialized({
        "keys.json": { content: JSON.stringify(keysList) },
        "activation_requests.json": {
          content: JSON.stringify([newThread, ...existingChats].slice(0, 80), null, 2),
        },
      });

      if (!saved) {
        return { ok: false, errorMsg: "Could not save key to Gist." };
      }

      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event(TRIALS_UPDATED_EVENT));
        window.dispatchEvent(new Event(ACTIVATION_CHAT_UPDATED_EVENT));
      }

      return { ok: true, key: createdKey, pushedToChat: Boolean(record.deviceId) };
    } catch {
      return { ok: false, errorMsg: "Network error generating lifetime key." };
    }
  });
}

export function formatTrialRemaining(ms: number): string {
  if (ms <= 0) return "Expired";
  const totalMin = Math.floor(ms / 60000);
  const days = Math.floor(totalMin / (60 * 24));
  const hrs = Math.floor((totalMin % (60 * 24)) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `${days}d ${hrs}h left`;
  if (hrs > 0) return `${hrs}h ${mins}m left`;
  return `${Math.max(1, mins)}m left`;
}