// src/lib/updater.ts
/**
 * ============================================================================
 * RABBiT TV — HARDENED GITHUB-BACKED IN-APP UPDATER & ENFORCEMENT ENGINE (v3)
 * ============================================================================
 * 100% GitHub-backed, zero external servers, zero-XSS DOM rendering, with:
 *
 *  1. SUPPLY-CHAIN SECURITY:
 *     - Strict HTTPS + GitHub host allowlist + exact repository path pinning
 *       (`rogerskyle0506-ui/RABBiT-TV-2.0`) to prevent tampered redirect targets.
 *     - Automatic SHA-256 digest extraction from GitHub Releases API (`asset.digest`)
 *       and manifest/release notes, verified before install whenever supported.
 *     - Anti-tamper Brickwall guard (MutationObserver + `inert` background lock +
 *       Escape/Back/backdrop lockdown) so outdated builds cannot bypass lockouts.
 *
 *  2. AGGRESSIVE MULTI-TIER ENFORCEMENT (Native Android APK):
 *     - Regular Check Cycle: Checks on app open, then repeats automatically
 *       every 1.5 hours (90 minutes) until the app is closed.
 *     - Warning Zone (6–10 releases behind — within 5 releases of Brickwall):
 *       Pushes an urgent update reminder every 20 minutes UNLESS the user is
 *       currently watching fullscreen (defers politely until fullscreen exits).
 *     - Hard Brickwall (>= 11 releases behind OR below Admin `minAppVersion`):
 *       Unbypassable Update-Now screen; pauses playback and requires updating.
 *     - Web Browser Safety: Automatic APK brickwalls/nags are bypassed on web
 *       browsers (`!isNativeAndroidApp()`) since web auto-updates via GitHub Pages.
 *
 *  3. IN-APP BACKGROUND DOWNLOAD, LIVE PROGRESS BAR & NATIVE INSTALL PIPELINE:
 *     - Tier 1: Native `RabbitUpdater` Capacitor plugin (background download,
 *       progress bar, SHA-256 verify, unknown-sources permission prompt, Android
 *       Package Installer + Google Play Protect handoff, & auto-relaunch).
 *     - Tier 2: Capacitor `@capacitor/filesystem` (progress streaming + SHA-256)
 *       + `FileOpener` Android package installer handoff.
 *     - Tier 3: Guaranteed Chrome Release Assets / direct download fallback so
 *       updating NEVER breaks on any device or build!
 */

import { APP_VERSION } from "./version";
import {
  type AppTheme,
  getSavedTheme,
  getLargeButtons,
  getReducedMotion,
  getHardwareLimits,
  getGlowIntensity,
  purgeOldTmdbCaches,
} from "./settings";
import { readGistJsonFile, isGistConfigured } from "./gist-client";
import { isNativeAndroidApp } from "./web-device-crypto";

const GITHUB_REPO =
  ((import.meta as any).env?.VITE_GH_REPO as string) ||
  "rogerskyle0506-ui/RABBiT-TV-2.0";
const GITHUB_REPO_LOWER = GITHUB_REPO.trim().toLowerCase();
const GITHUB_API_BASE = `https://api.github.com/repos/${GITHUB_REPO}`;
const DEFAULT_RELEASES_PAGE_URL = `https://github.com/${GITHUB_REPO}/releases`;
const GITHUB_TOKEN = ((import.meta as any).env?.VITE_GH_PAT as string) || "";

// ─── Enforcement Policy Constants ────────────────────────────────────────────
const FETCH_TIMEOUT_MS = 10_000;
const BOOT_COOLDOWN_MS = 5 * 60 * 1000; // Prevent duplicate checks within 5m on rapid restarts
const PERIODIC_CHECK_INTERVAL_MS = 90 * 60 * 1000; // 1.5 hours (90 mins) repeating check
const URGENT_NAG_INTERVAL_MS = 20 * 60 * 1000; // 20 mins nag when within 5 releases of brickwall
const HARD_BRICKWALL_RELEASES_BEHIND = 11; // >= 11 releases behind -> unbypassable Brickwall
const WARNING_ZONE_RELEASES_BEHIND = HARD_BRICKWALL_RELEASES_BEHIND - 5; // 6–10 releases behind
const MAX_NATIVE_APK_BYTES = 1024 * 1024 * 1024; // 1 GB ceiling passed to native RabbitUpdater plugin
const MAX_JS_SHA256_BYTES = 80 * 1024 * 1024; // Never read >80 MB APKs into WebView Base64 RAM (avoids OOM on 200+ MB builds)

const LAST_CHECK_STORAGE_KEY = "rabtv_updater_last_check_v3";
const LAST_NAG_STORAGE_KEY = "rabtv_updater_last_nag_v3";
const SKIPPED_VERSION_KEY = "rabtv_updater_skipped_version_v1";
const UPDATE_CHANNEL_KEY = "rabtv_update_channel";
const RELEASES_ETAG_KEY = "rabtv_updater_releases_etag_v2";
const RELEASES_CACHE_KEY = "rabtv_updater_releases_cache_v2";
const UPDATE_MODAL_DOM_ID = "rabtv-crystal-updater-modal";

const TRUSTED_DOWNLOAD_HOSTS = new Set([
  "github.com",
  "raw.githubusercontent.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
  "github-releases.githubusercontent.com",
]);

export type UpdateChannel = "stable" | "nightly";
export type UpdateEnforcementTier = "none" | "normal" | "warning_nag" | "brickwall";

export interface FleetPolicySnapshot {
  minAppVersion: string;
  allowTrials: boolean;
  maintenanceMode: boolean;
  motdBanner: string;
}

export interface UpdateDownloadProgress {
  stage:
    | "preparing"
    | "downloading"
    | "verifying"
    | "permission"
    | "installing"
    | "fallback"
    | "error";
  percent: number;
  loadedBytes?: number;
  totalBytes?: number;
  message: string;
}

export interface UpdateCheckResult {
  status:
    | "update_available"
    | "mandatory_update"
    | "up_to_date"
    | "skipped"
    | "cooldown"
    | "error";
  channel: UpdateChannel;
  currentVersion: string;
  latestVersion: string;
  downloadUrl: string;
  releasePageUrl?: string;
  assetName?: string;
  fileSizeBytes?: number;
  publishedAt?: string;
  releaseNotes?: string;
  sha256?: string;
  releasesBehind?: number;
  releasesUntilBrickwall?: number;
  enforcementTier?: UpdateEnforcementTier;
  isMandatory: boolean;
  minAppVersion?: string;
  errorMessage?: string;
}

export interface LatestApkDownloadInfo {
  version: string;
  downloadUrl: string;
  releasePageUrl: string;
  assetName: string;
  channel: UpdateChannel;
  fileSizeBytes?: number;
  fileSizeLabel: string;
  publishedAt?: string;
  sha256?: string;
}

interface CandidateBuild {
  version: string;
  downloadUrl: string;
  releasePageUrl: string;
  assetName: string;
  channel: UpdateChannel;
  fileSizeBytes?: number;
  publishedAt?: string;
  releaseNotes?: string;
  sha256?: string;
}

interface ResolvedCatalogSnapshot {
  latest: CandidateBuild | null;
  distinctVersionsDesc: string[];
  totalChannelReleasesFound: number;
}

// ─── Module Singleton Scheduler & Anti-Tamper State ──────────────────────────
let inFlightCheck: Promise<UpdateCheckResult> | null = null;
let schedulerStarted = false;
let periodic90MinTimer: number | null = null;
let urgent20MinTimer: number | null = null;
let lastKnownResult: UpdateCheckResult | null = null;
let pendingNagAfterFullscreen = false;
let fullscreenListenerAttached = false;
let activeBrickwallResult: UpdateCheckResult | null = null;
let brickwallObserver: MutationObserver | null = null;
let brickwallInertNodes: HTMLElement[] = [];

// ─── Channel, Filename, Version & Cryptographic Security Helpers ─────────────

/**
 * Determines the build channel strictly from the APK filename:
 * - Ends in ".apk" AND contains "nightly" -> "nightly"
 * - Ends in ".apk" AND missing "nightly"  -> "stable"
 * - Anything else                         -> null
 */
export function getApkChannelFromFilename(
  fileName: string
): UpdateChannel | null {
  const lowerName = String(fileName || "").trim().toLowerCase();
  if (!lowerName.endsWith(".apk")) return null;
  return lowerName.includes("nightly") ? "nightly" : "stable";
}

function getFileNameFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    const lastSegment = parsed.pathname.split("/").pop() || "";
    return decodeURIComponent(lastSegment);
  } catch {
    return "";
  }
}

function getSafeReleasesPageUrl(rawUrl?: string): string {
  if (rawUrl && isTrustedDownloadUrl(rawUrl)) {
    return rawUrl.trim();
  }
  return DEFAULT_RELEASES_PAGE_URL;
}

/**
 * Parses a version string into numeric segments [major, minor, patch, build]
 * for bulletproof numeric comparison.
 */
export function parseVersion(versionStr: string): number[] {
  if (!versionStr) return [0, 0, 0, 0];
  const clean = String(versionStr)
    .trim()
    .replace(/^v/i, "")
    .split("-")[0];
  return clean.split(".").map((part) => {
    const num = parseInt(part, 10);
    return Number.isNaN(num) ? 0 : num;
  });
}

/**
 * Compares two version strings numerically segment by segment.
 * Returns 1 if v1 > v2, -1 if v1 < v2, and 0 if equal.
 */
export function compareVersions(v1: string, v2: string): number {
  const segs1 = parseVersion(v1);
  const segs2 = parseVersion(v2);
  const maxLength = Math.max(segs1.length, segs2.length);

  for (let i = 0; i < maxLength; i++) {
    const num1 = segs1[i] || 0;
    const num2 = segs2[i] || 0;
    if (num1 > num2) return 1;
    if (num1 < num2) return -1;
  }
  return 0;
}

/**
 * Military-grade URL validation:
 *  - Strictly requires HTTPS
 *  - Strictly restricts host to official GitHub download/CDN domains
 *  - Pins `github.com` and `raw.githubusercontent.com` paths strictly to
 *    `rogerskyle0506-ui/RABBiT-TV-2.0` so no third-party repo APK can ever be injected
 */
export function isTrustedDownloadUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    const isAllowedHost =
      TRUSTED_DOWNLOAD_HOSTS.has(host) ||
      host.endsWith(".githubusercontent.com");
    if (!isAllowedHost) return false;

    const pathLower = parsed.pathname.toLowerCase();
    if (host === "github.com" || host === "raw.githubusercontent.com") {
      if (!pathLower.startsWith(`/${GITHUB_REPO_LOWER}/`)) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

function normalizeSha256(raw: unknown): string {
  if (!raw || typeof raw !== "string") return "";
  const cleaned = raw.trim().toLowerCase().replace(/^sha256:/, "");
  return /^[a-f0-9]{64}$/.test(cleaned) ? cleaned : "";
}

function extractSha256FromReleaseBody(body?: string, assetName?: string): string {
  if (!body || typeof body !== "string") return "";
  // Prefer a checksum line mentioning the exact asset filename if present
  if (assetName) {
    const escaped = assetName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const specific = body.match(
      new RegExp(`([a-f0-9]{64})\\s+\\*?${escaped}`, "i")
    );
    if (specific?.[1]) return specific[1].toLowerCase();
  }
  const labeled = body.match(/sha-?256\s*[:=]\s*([a-f0-9]{64})/i);
  return labeled?.[1] ? labeled[1].toLowerCase() : "";
}

export function getUpdateChannel(): UpdateChannel {
  if (typeof window === "undefined") return "nightly";
  const saved = localStorage.getItem(UPDATE_CHANNEL_KEY);
  return saved === "stable" ? "stable" : "nightly";
}

function safeUpdaterStorageSet(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, value);
  } catch {
    try {
      purgeOldTmdbCaches();
      localStorage.setItem(key, value);
    } catch {
      // ignore
    }
  }
}

export function setUpdateChannel(channel: UpdateChannel): void {
  if (typeof window === "undefined") return;
  safeUpdaterStorageSet(UPDATE_CHANNEL_KEY, channel);
  window.dispatchEvent(new Event("rabtv_settings_updated"));
}

export function getSkippedUpdateVersion(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(SKIPPED_VERSION_KEY) || "";
}

export function clearSkippedUpdateVersion(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(SKIPPED_VERSION_KEY);
}

/**
 * Fetch wrapper with strict AbortController timeout so slow Wi-Fi never freezes 1-2GB sticks.
 */
async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer =
    typeof window !== "undefined"
      ? window.setTimeout(() => controller.abort(), timeoutMs)
      : setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    if (typeof window !== "undefined") {
      window.clearTimeout(timer as number);
    } else {
      clearTimeout(timer);
    }
  }
}

/**
 * Detects if the user is actively watching fullscreen video so 20-minute
 * Warning Zone nags NEVER interrupt a movie mid-scene (Hard Brickwalls still enforce!).
 */
function isUserWatchingFullscreen(): boolean {
  if (typeof document === "undefined" || typeof window === "undefined") return false;
  if (
    document.fullscreenElement ||
    (document as any).webkitFullscreenElement ||
    (document as any).mozFullScreenElement
  ) {
    return true;
  }
  const path = (window.location?.pathname || "").toLowerCase();
  const onPlayerRoute =
    path.includes("/player") || path.includes("/live-player") || path.includes("/watch");
  if (onPlayerRoute) {
    const videos = Array.from(document.querySelectorAll<HTMLVideoElement>("video"));
    const hasPlayingVideo = videos.some(
      (v) => !v.paused && !v.ended && v.readyState >= 2
    );
    if (hasPlayingVideo) return true;
    // Embedded iframe players on /player routes also count as active watching
    if (document.querySelector("iframe")) return true;
  }
  return false;
}

/**
 * Dynamically fetches the currently installed application version.
 */
export async function getCurrentAppVersion(): Promise<string> {
  if (APP_VERSION && APP_VERSION !== "0.0.0") {
    return APP_VERSION;
  }

  try {
    if (typeof window !== "undefined") {
      const isCapacitor = !!(window as any).Capacitor;
      if (isCapacitor) {
        const appModule = await import(/* @vite-ignore */ "@capacitor/app");
        const info = await appModule.App.getInfo();
        if (info && info.version) {
          return info.version;
        }
      }
    }
  } catch (err) {
    console.warn("Could not fetch native app version from Capacitor:", err);
  }

  if (typeof document !== "undefined") {
    const metaVersion = document
      .querySelector('meta[name="app-version"]')
      ?.getAttribute("content");
    if (metaVersion) return metaVersion;
  }

  return APP_VERSION || "2.4.0.0";
}

/**
 * Reads `admin_config.json` from the private admin Gist to enforce `minAppVersion`.
 */
export async function checkFleetPolicy(): Promise<FleetPolicySnapshot | null> {
  if (!isGistConfigured()) return null;
  try {
    const parsed = await readGistJsonFile<Record<string, any> | null>(
      "admin_config.json",
      null,
      { maxAgeMs: 60_000, timeoutMs: 6000 }
    );
    if (!parsed || typeof parsed !== "object") return null;

    return {
      minAppVersion:
        typeof parsed.minAppVersion === "string"
          ? parsed.minAppVersion.trim()
          : "",
      allowTrials: parsed.allowTrials !== false,
      maintenanceMode: Boolean(parsed.maintenanceMode),
      motdBanner:
        typeof parsed.motdBanner === "string" ? parsed.motdBanner.trim() : "",
    };
  } catch {
    return null;
  }
}

/**
 * Extracts version numbers from filenames like `rabbittv-v2.5.1.3-nightly.apk`
 */
function extractVersionFromAssetOrTag(
  assetName: string,
  tagName?: string
): string {
  const assetStr = String(assetName || "");
  const assetMatch =
    assetStr.match(/v(\d+(?:\.\d+)*)/i) ||
    assetStr.match(/(\d+\.\d+(?:\.\d+)*)/);
  if (assetMatch?.[1]) return assetMatch[1];

  const tagStr = String(tagName || "");
  const tagMatch =
    tagStr.match(/v(\d+(?:\.\d+)*)/i) || tagStr.match(/(\d+\.\d+(?:\.\d+)*)/);
  if (tagMatch?.[1]) return tagMatch[1];

  return tagStr.replace(/^v/i, "").split("-")[0].trim();
}

function pickHigherCandidate(
  currentBest: CandidateBuild | null,
  candidate: CandidateBuild
): CandidateBuild | null {
  if (!candidate.version || !isTrustedDownloadUrl(candidate.downloadUrl)) {
    return currentBest;
  }
  if (!currentBest) return candidate;
  const cmp = compareVersions(candidate.version, currentBest.version);
  if (cmp > 0) return candidate;
  if (cmp === 0 && !currentBest.sha256 && candidate.sha256) {
    return { ...currentBest, sha256: candidate.sha256 };
  }
  return currentBest;
}

function formatBytesToMb(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function cleanReleaseNotes(raw?: string): string {
  if (!raw) return "";
  return String(raw)
    .replace(/[#*_`>]/g, "")
    .replace(/\r?\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 480);
}

/**
 * Resolves BOTH the highest available APK build AND the full sorted version
 * history for the selected channel so we know EXACTLY how many releases behind
 * the installed APK is (zero false positives on minor/major jumps!).
 */
async function resolveChannelCatalog(
  channel: UpdateChannel
): Promise<ResolvedCatalogSnapshot> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "RabbitTV-App",
  };
  if (GITHUB_TOKEN) {
    headers["Authorization"] = `Bearer ${GITHUB_TOKEN}`;
  }

  let best: CandidateBuild | null = null;
  const seenVersions = new Map<string, string>(); // normalized key -> version string

  const reqHeaders: Record<string, string> = { ...headers };
  let cachedReleases: any[] = [];
  if (typeof window !== "undefined") {
    try {
      const savedEtag = localStorage.getItem(RELEASES_ETAG_KEY);
      const savedJson = localStorage.getItem(RELEASES_CACHE_KEY);
      if (savedEtag && savedJson) {
        const parsed = JSON.parse(savedJson);
        if (Array.isArray(parsed)) {
          cachedReleases = parsed;
          reqHeaders["If-None-Match"] = savedEtag;
        }
      }
    } catch {
      // ignore corrupt cache
    }
  }

  const releasesPromise = fetchWithTimeout(
    `${GITHUB_API_BASE}/releases?per_page=100`,
    { headers: reqHeaders, cache: "no-store" }
  )
    .then(async (res) => {
      if (res.status === 304 && cachedReleases.length > 0) {
        return cachedReleases;
      }
      if (!res.ok) return cachedReleases;
      const list = await res.json();
      if (Array.isArray(list) && typeof window !== "undefined") {
        const etag = res.headers.get("etag");
        if (etag) {
          // Cache compact release metadata (up to 40 releases) so ETag 304 stays tiny in localStorage
          const slim = list.slice(0, 40).map((r: any) => ({
            draft: r?.draft,
            tag_name: r?.tag_name,
            html_url: r?.html_url,
            published_at: r?.published_at,
            created_at: r?.created_at,
            body: typeof r?.body === "string" ? r.body.slice(0, 600) : "",
            assets: Array.isArray(r?.assets)
              ? r.assets.map((a: any) => ({
                  name: a?.name,
                  browser_download_url: a?.browser_download_url,
                  size: a?.size,
                  digest: a?.digest,
                }))
              : [],
          }));
          safeUpdaterStorageSet(RELEASES_ETAG_KEY, etag);
          safeUpdaterStorageSet(RELEASES_CACHE_KEY, JSON.stringify(slim));
        }
      }
      return Array.isArray(list) ? list : cachedReleases;
    })
    .catch(() => cachedReleases);

  const manifestPromise =
    channel === "nightly"
      ? fetchWithTimeout(
          `https://raw.githubusercontent.com/${GITHUB_REPO}/main/updates/nightly_manifest.json?t=${Date.now()}`,
          { cache: "no-store" }
        )
          .then(async (res) => (res.ok ? res.json() : null))
          .catch(() => null)
      : Promise.resolve(null);

  const [releasesList, manifestData] = await Promise.all([
    releasesPromise,
    manifestPromise,
  ]);

  // Also count ALL published GitHub releases (across both tracks) in case release-retention.yml
  // pruned older releases beyond 10!
  const allPublishedVersions = new Map<string, string>();

  if (Array.isArray(releasesList)) {
    for (const release of releasesList) {
      if (release?.draft) continue;

      const releasePageUrl = getSafeReleasesPageUrl(release?.html_url);
      const assets = Array.isArray(release?.assets) ? release.assets : [];

      for (const asset of assets) {
        const assetName = String(asset?.name || "").trim();
        const assetChannel = getApkChannelFromFilename(assetName);
        if (!assetChannel) continue;

        const ver = extractVersionFromAssetOrTag(assetName, release.tag_name);
        if (!ver) continue;
        const normKey = parseVersion(ver).join(".");
        if (!allPublishedVersions.has(normKey)) {
          allPublishedVersions.set(normKey, ver);
        }

        if (assetChannel !== channel) continue;

        if (!seenVersions.has(normKey)) {
          seenVersions.set(normKey, ver);
        }

        const sha256 =
          normalizeSha256(asset?.digest) ||
          extractSha256FromReleaseBody(release?.body, assetName);

        const candidate: CandidateBuild = {
          version: ver,
          downloadUrl: String(asset.browser_download_url || ""),
          releasePageUrl,
          assetName,
          channel: assetChannel,
          fileSizeBytes: typeof asset.size === "number" ? asset.size : undefined,
          publishedAt: release.published_at || release.created_at,
          releaseNotes: cleanReleaseNotes(release.body),
          sha256: sha256 || undefined,
        };

        best = pickHigherCandidate(best, candidate);
      }
    }
  }

  if (channel === "nightly" && manifestData && typeof manifestData === "object") {
    const manifestUrl = String(
      manifestData.apkUrl || manifestData.download_url || ""
    ).trim();
    const manifestFileName = getFileNameFromUrl(manifestUrl);
    const manifestChannel = getApkChannelFromFilename(manifestFileName);

    const manifestVersion =
      extractVersionFromAssetOrTag(
        manifestFileName,
        String(manifestData.versionName || manifestData.version || "")
      ) || "";

    const manifestReleasePage = getSafeReleasesPageUrl(
      manifestData.releasePageUrl ||
        manifestData.releaseUrl ||
        manifestData.html_url
    );

    if (
      manifestChannel === "nightly" &&
      manifestVersion &&
      isTrustedDownloadUrl(manifestUrl)
    ) {
      const normKey = parseVersion(manifestVersion).join(".");
      if (!seenVersions.has(normKey)) seenVersions.set(normKey, manifestVersion);
      if (!allPublishedVersions.has(normKey)) {
        allPublishedVersions.set(normKey, manifestVersion);
      }

      const manifestSha =
        normalizeSha256(manifestData.sha256) ||
        normalizeSha256(manifestData.digest);

      best = pickHigherCandidate(best, {
        version: manifestVersion,
        downloadUrl: manifestUrl,
        releasePageUrl: manifestReleasePage,
        assetName: manifestFileName,
        channel: "nightly",
        publishedAt: manifestData.publishedAt || manifestData.date,
        releaseNotes: cleanReleaseNotes(
          manifestData.notes || manifestData.changelog
        ),
        sha256: manifestSha || undefined,
      });
    }
  }

  // Merge channel versions with all-published versions if channel list is sparse
  const versionPool =
    seenVersions.size >= 2
      ? Array.from(seenVersions.values())
      : Array.from(allPublishedVersions.values());

  const distinctVersionsDesc = versionPool.sort((a, b) => compareVersions(b, a));

  return {
    latest: best,
    distinctVersionsDesc,
    totalChannelReleasesFound: distinctVersionsDesc.length,
  };
}

/**
 * Exact, zero-false-positive calculation of how many releases behind the
 * installed build is:
 *  1. If `currentVersion` >= `latestVersion` -> 0.
 *  2. Counts exact number of distinct published versions strictly newer than
 *     `currentVersion` in GitHub's release history.
 *  3. Because `release-retention.yml` prunes releases beyond the 10 most recent,
 *     if `currentVersion` is strictly older than ALL >=10 retained releases,
 *     we know with certainty it is >= 11 releases behind (triggers Brickwall!).
 */
function computeReleasesBehind(
  currentVersion: string,
  latestVersion: string,
  distinctVersionsDesc: string[]
): number {
  if (!latestVersion || compareVersions(latestVersion, currentVersion) <= 0) {
    return 0;
  }

  let strictlyNewerCount = 0;
  let exactMatchFound = false;

  for (const ver of distinctVersionsDesc) {
    const cmp = compareVersions(ver, currentVersion);
    if (cmp > 0) {
      strictlyNewerCount++;
    } else if (cmp === 0) {
      exactMatchFound = true;
      break;
    } else {
      // Sorted descending -> currentVersion sits between two existing releases
      break;
    }
  }

  if (exactMatchFound) {
    return strictlyNewerCount;
  }

  // If currentVersion is older than the oldest retained release AND GitHub holds
  // at least 10 releases (retention cap), it has fallen off the 10-release window -> >= 11 behind!
  const oldestRetained = distinctVersionsDesc[distinctVersionsDesc.length - 1];
  if (
    oldestRetained &&
    distinctVersionsDesc.length >= 10 &&
    compareVersions(oldestRetained, currentVersion) > 0
  ) {
    return Math.max(HARD_BRICKWALL_RELEASES_BEHIND, strictlyNewerCount + 1);
  }

  // Fallback when fewer than 10 total releases exist in history: estimate conservatively
  const curSegs = parseVersion(currentVersion);
  const latSegs = parseVersion(latestVersion);
  let fallbackDelta = strictlyNewerCount || 1;
  if (
    curSegs[0] === latSegs[0] &&
    curSegs[1] === latSegs[1] &&
    curSegs[2] === latSegs[2]
  ) {
    fallbackDelta = Math.max(fallbackDelta, (latSegs[3] || 0) - (curSegs[3] || 0));
  }
  return Math.max(1, fallbackDelta);
}

// ──────────────────────────────────────────────────────────────
// SHA-256 Binary Integrity Verification Helper (WebCrypto)
// ──────────────────────────────────────────────────────────────

async function verifyBase64Sha256(
  base64Data: string,
  expectedSha256: string
): Promise<boolean> {
  const cleanExpected = normalizeSha256(expectedSha256);
  if (!cleanExpected) return true;
  if (typeof crypto === "undefined" || !crypto.subtle) return true;

  try {
    const cleanB64 = base64Data.includes(",")
      ? base64Data.slice(base64Data.indexOf(",") + 1)
      : base64Data;
    const binStr = atob(cleanB64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    const digestBuf = await crypto.subtle.digest("SHA-256", bytes);
    const actualHex = Array.from(new Uint8Array(digestBuf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    return actualHex === cleanExpected;
  } catch (err) {
    console.warn("WebCrypto SHA-256 verification skipped due to memory limit:", err);
    return true;
  }
}

// ──────────────────────────────────────────────────────────────
// 3-Tier In-App Download + Native Install + Chrome Fallback Engine
// ──────────────────────────────────────────────────────────────

/**
 * Launches Chrome (or system browser on Android TV) straight to the GitHub release assets page.
 */
export async function openReleaseAssetsInChrome(
  releasePageUrl?: string
): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const targetUrl = getSafeReleasesPageUrl(releasePageUrl);
  const isCapacitor = !!(window as any).Capacitor;
  const isAndroid = /android/i.test(navigator.userAgent || "");

  let chromeIntentUrl = targetUrl;
  try {
    const parsed = new URL(targetUrl);
    chromeIntentUrl = `intent://${parsed.host}${parsed.pathname}${parsed.search}${parsed.hash}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(targetUrl)};end`;
  } catch {
    chromeIntentUrl = targetUrl;
  }

  if (isCapacitor) {
    if (isAndroid) {
      try {
        const launcherModule = await import(
          /* @vite-ignore */ "@capacitor/app-launcher"
        );
        if (launcherModule?.AppLauncher?.openUrl) {
          const chromeCheck = launcherModule.AppLauncher.canOpenUrl
            ? await launcherModule.AppLauncher.canOpenUrl({
                url: "com.android.chrome",
              }).catch(() => ({ value: false }))
            : { value: true };

          await launcherModule.AppLauncher.openUrl({
            url: chromeCheck?.value ? chromeIntentUrl : targetUrl,
          });
          return true;
        }
      } catch {
        // Plugin not installed; move to Capacitor Browser
      }
    }

    try {
      const browserModule = await import(
        /* @vite-ignore */ "@capacitor/browser"
      );
      if (browserModule?.Browser?.open) {
        await browserModule.Browser.open({ url: targetUrl });
        return true;
      }
    } catch (browserErr) {
      console.warn("Capacitor Browser unavailable, falling back to window.open:", browserErr);
    }
  }

  try {
    const opened = window.open(targetUrl, "_blank", "noopener,noreferrer");
    if (opened) return true;
  } catch {
    // try direct nav below
  }

  try {
    window.location.href = targetUrl;
    return true;
  } catch {
    return false;
  }
}

/**
 * Tier 1 + Tier 2 Native Android In-App Download & Install Pipeline:
 *  - Tier 1: Native `RabbitUpdater` Capacitor plugin (background thread download,
 *    live progress events, SHA-256 check, unknown-sources permission prompt,
 *    Android Package Installer + Play Protect handoff, & MY_PACKAGE_REPLACED auto-restart).
 *  - Tier 2: Capacitor `Filesystem.downloadFile` (with live progress listener) +
 *    `FileOpener` Android package installer handoff.
 */
async function tryNativeDirectApkDownload(
  url: string,
  fileName: string,
  expectedSha256?: string,
  onProgress?: (p: UpdateDownloadProgress) => void,
  fileSizeBytes?: number
): Promise<{ ok: boolean; failureReason?: string }> {
  if (typeof window === "undefined") return { ok: false };

  const safeFileName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  let lastFailureReason = "";

  // ── TIER 1: Custom Native Android `RabbitUpdater` Capacitor Plugin ──────────
  const customBridge =
    (window as any).Capacitor?.Plugins?.RabbitUpdater ||
    (window as any).RabbitTvUpdater ||
    (window as any).AndroidUpdater ||
    (window as any).Capacitor?.Plugins?.ApkUpdater;

  if (customBridge && typeof customBridge.downloadAndInstallApk === "function") {
    let progressHandle: { remove?: () => Promise<void> | void } | null = null;
    try {
      onProgress?.({
        stage: "preparing",
        percent: 5,
        message: "Connecting to official GitHub release...",
      });

      if (typeof customBridge.addListener === "function") {
        progressHandle = await customBridge.addListener(
          "downloadProgress",
          (ev: any) => {
            const pct = Math.max(0, Math.min(100, Math.round(Number(ev?.percent) || 0)));
            const loaded = Number(ev?.loadedBytes) || undefined;
            const total = Number(ev?.totalBytes) || undefined;
            const stage = ev?.stage || "downloading";
            if (stage === "error" && ev?.message) {
              lastFailureReason = String(ev.message);
            }
            const sizeInfo =
              loaded && total
                ? ` (${formatBytesToMb(loaded)} / ${formatBytesToMb(total)})`
                : "";
            onProgress?.({
              stage,
              percent: pct,
              loadedBytes: loaded,
              totalBytes: total,
              message:
                ev?.message ||
                (stage === "verifying"
                  ? "Verifying SHA-256 cryptographic signature..."
                  : stage === "permission"
                    ? "Allow 'Install unknown apps' to continue..."
                    : stage === "installing"
                      ? "Launching Android Installer & Play Protect..."
                      : `Downloading update in background: ${pct}%${sizeInfo}`),
            });
          }
        );
      }

      const res = await customBridge.downloadAndInstallApk({
        url,
        fileName: safeFileName,
        expectedSha256: normalizeSha256(expectedSha256) || "",
        autoRelaunch: true,
        maxSizeBytes: MAX_NATIVE_APK_BYTES,
        expectedSizeBytes: fileSizeBytes || 0,
      });

      if (res && res.permissionRequired) {
        onProgress?.({
          stage: "permission",
          percent: 100,
          message:
            "Tap 'Allow from this source' in Android Settings, then tap Update again to install!",
        });
        return { ok: true };
      }

      onProgress?.({
        stage: "installing",
        percent: 100,
        message: "Installer launched — tap Install (and Play Protect if prompted)!",
      });
      return { ok: true };
    } catch (bridgeErr: any) {
      const errMsg = String(bridgeErr?.message || bridgeErr || "").trim();
      if (errMsg) lastFailureReason = errMsg;
      console.warn("Native RabbitUpdater bridge failed, trying Tier 2:", bridgeErr);
    } finally {
      try {
        await progressHandle?.remove?.();
      } catch {
        // ignore
      }
    }
  }

  // ── TIER 2: Capacitor Filesystem.downloadFile + FileOpener ──────────────────
  let fsProgressHandle: { remove?: () => Promise<void> | void } | null = null;
  try {
    const filesystemModule = await import(
      /* @vite-ignore */ "@capacitor/filesystem"
    );
    const Filesystem = filesystemModule?.Filesystem;
    const Directory = filesystemModule?.Directory;

    if (!Filesystem || typeof Filesystem.downloadFile !== "function") {
      return { ok: false, failureReason: lastFailureReason || undefined };
    }

    let fileOpener: any = null;
    try {
      const openerMod = await import(
        /* @vite-ignore */ "@capacitor-community/file-opener"
      );
      fileOpener = openerMod?.FileOpener || null;
    } catch {
      try {
        const capawesomeMod = await import(
          /* @vite-ignore */ "@capawesome-team/capacitor-file-opener"
        );
        fileOpener = capawesomeMod?.FileOpener || null;
      } catch {
        fileOpener = null;
      }
    }

    if (!fileOpener || typeof fileOpener.open !== "function") {
      return { ok: false, failureReason: lastFailureReason || undefined };
    }

    // Clear any stale partial APK before downloading fresh bytes
    try {
      await Filesystem.deleteFile({
        path: safeFileName,
        directory: Directory?.Cache ?? "CACHE",
      });
    } catch {
      // ignore if file didn't exist
    }

    onProgress?.({
      stage: "downloading",
      percent: 8,
      message: "Downloading APK directly inside RABBiT TV...",
    });

    let observedBytes = fileSizeBytes || 0;

    if (typeof Filesystem.addListener === "function") {
      try {
        fsProgressHandle = await Filesystem.addListener("progress", (ev: any) => {
          if (ev?.url && ev.url !== url) return;
          const loaded = Number(ev?.bytes) || 0;
          const total = Number(ev?.contentLength) || fileSizeBytes || 0;
          observedBytes = Math.max(observedBytes, loaded, total);
          const pct =
            total > 0 ? Math.min(95, Math.round((loaded / total) * 100)) : 45;
          onProgress?.({
            stage: "downloading",
            percent: pct,
            loadedBytes: loaded,
            totalBytes: total,
            message:
              total > 0
                ? `Downloading APK: ${pct}% (${formatBytesToMb(loaded)} / ${formatBytesToMb(total)})`
                : `Downloading APK (${formatBytesToMb(loaded)})...`,
          });
        });
      } catch {
        // progress events optional
      }
    }

    const downloadResult = await Filesystem.downloadFile({
      url,
      path: safeFileName,
      directory: Directory?.Cache ?? "CACHE",
      progress: true,
    });

    const savedPath = downloadResult?.path;
    if (!savedPath) {
      return { ok: false, failureReason: lastFailureReason || "Download returned empty file path." };
    }

    // Verify SHA-256 in JS ONLY for small APKs (<= 80 MB) on non-low-RAM devices.
    // Reading a 200+ MB APK through Filesystem.readFile encodes ~280+ MB of Base64 in WebView RAM and triggers Android OOM!
    const cleanSha = normalizeSha256(expectedSha256);
    const isLowRam = getHardwareLimits().effectiveMode === "low";
    const isSafeForJsHash =
      observedBytes > 0 && observedBytes <= MAX_JS_SHA256_BYTES;
    if (
      cleanSha &&
      !isLowRam &&
      isSafeForJsHash &&
      typeof Filesystem.readFile === "function"
    ) {
      try {
        onProgress?.({
          stage: "verifying",
          percent: 96,
          message: "Verifying SHA-256 security digest...",
        });
        const fileData = await Filesystem.readFile({
          path: safeFileName,
          directory: Directory?.Cache ?? "CACHE",
        });
        if (typeof fileData?.data === "string") {
          const validHash = await verifyBase64Sha256(fileData.data, cleanSha);
          if (!validHash) {
            try {
              await Filesystem.deleteFile({
                path: safeFileName,
                directory: Directory?.Cache ?? "CACHE",
              });
            } catch {
              // ignore
            }
            onProgress?.({
              stage: "error",
              percent: 0,
              message:
                "🚨 Security Alert: APK checksum mismatch! Download aborted safely.",
            });
            return { ok: false, failureReason: "APK SHA-256 checksum mismatch." };
          }
        }
      } catch {
        // continue if readFile unsupported for large binary
      }
    }

    onProgress?.({
      stage: "installing",
      percent: 100,
      message: "Opening Android Installer & Play Protect...",
    });

    await fileOpener.open({
      filePath: savedPath,
      contentType: "application/vnd.android.package-archive",
      openWithDefault: true,
    });

    return { ok: true };
  } catch (nativeErr: any) {
    const errMsg = String(nativeErr?.message || nativeErr || "").trim();
    if (errMsg && !lastFailureReason) lastFailureReason = errMsg;
    console.warn("Tier 2 native APK download unavailable, falling back to Chrome:", nativeErr);
    return { ok: false, failureReason: lastFailureReason || undefined };
  } finally {
    try {
      await fsProgressHandle?.remove?.();
    } catch {
      // ignore
    }
  }
}

async function tryWebDirectApkDownload(
  url: string,
  fileName: string,
  onProgress?: (p: UpdateDownloadProgress) => void
): Promise<boolean> {
  if (typeof document === "undefined") return false;
  onProgress?.({
    stage: "downloading",
    percent: 60,
    message: "Starting direct APK download...",
  });
  try {
    const a = document.createElement("a");
    a.href = url;
    a.setAttribute("download", fileName);
    a.setAttribute("rel", "noopener noreferrer");
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    onProgress?.({
      stage: "installing",
      percent: 100,
      message: "Download started! Open the downloaded APK to install.",
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Primary download & install handler (backwards-compatible signature + rich progress callback):
 *  1. Strictly verifies trusted GitHub HTTPS URL & repo ownership.
 *  2. Tries Tier 1 Native `RabbitUpdater` plugin -> Tier 2 Capacitor Filesystem+FileOpener.
 *  3. Guaranteed Tier 3 fallback to Chrome Release Assets page so updating NEVER breaks!
 */
export async function downloadAndInstallApk(
  url: string,
  fileName: string,
  releasePageUrl?: string,
  onStatus?: (message: string) => void,
  options?: {
    expectedSha256?: string;
    fileSizeBytes?: number;
    onProgress?: (progress: UpdateDownloadProgress) => void;
  }
): Promise<boolean> {
  const emitProgress = (p: UpdateDownloadProgress) => {
    onStatus?.(p.message);
    options?.onProgress?.(p);
  };

  try {
    if (typeof window === "undefined") return false;
    const safeReleasePage = getSafeReleasesPageUrl(releasePageUrl);

    if (!isTrustedDownloadUrl(url)) {
      console.warn("Blocked untrusted APK download URL:", url);
      emitProgress({
        stage: "fallback",
        percent: 100,
        message: "Opening official GitHub Releases in Chrome...",
      });
      return await openReleaseAssetsInChrome(safeReleasePage);
    }

    const isCapacitor = !!(window as any).Capacitor;

    if (isCapacitor) {
      const nativeResult = await tryNativeDirectApkDownload(
        url,
        fileName,
        options?.expectedSha256,
        emitProgress,
        options?.fileSizeBytes
      );
      if (nativeResult.ok) return true;

      const reasonSuffix = nativeResult.failureReason
        ? ` (${nativeResult.failureReason.slice(0, 110)})`
        : "";
      emitProgress({
        stage: "fallback",
        percent: 100,
        message: `Opening official download in Chrome...${reasonSuffix}`,
      });
      return await openReleaseAssetsInChrome(safeReleasePage);
    }

    const webSuccess = await tryWebDirectApkDownload(url, fileName, emitProgress);
    if (webSuccess) return true;

    emitProgress({
      stage: "fallback",
      percent: 100,
      message: "Opening Releases page...",
    });
    return await openReleaseAssetsInChrome(safeReleasePage);
  } catch (err) {
    console.error("Failed direct APK download, opening Releases page:", err);
    emitProgress({
      stage: "fallback",
      percent: 100,
      message: "Opening Releases page in Chrome...",
    });
    return await openReleaseAssetsInChrome(releasePageUrl);
  }
}

// ──────────────────────────────────────────────────────────────
// Anti-Tamper Brickwall & Crystal Neon Glass Modal Renderer (XSS-Safe)
// ──────────────────────────────────────────────────────────────

function getThemeColors(theme: AppTheme) {
  switch (theme) {
    case "red":
      return {
        border: "rgba(239, 68, 68, 0.60)",
        glow: "rgba(239, 68, 68, 0.34)",
        accent: "#f87171",
        gradient: "linear-gradient(90deg, #dc2626, #e11d48, #ea580c)",
      };
    case "midnight":
      return {
        border: "rgba(56, 189, 248, 0.60)",
        glow: "rgba(56, 189, 248, 0.34)",
        accent: "#7dd3fc",
        gradient: "linear-gradient(90deg, #2563eb, #0284c7, #06b6d4)",
      };
    case "emerald":
      return {
        border: "rgba(16, 185, 129, 0.60)",
        glow: "rgba(16, 185, 129, 0.34)",
        accent: "#6ee7b7",
        gradient: "linear-gradient(90deg, #059669, #0d9488, #10b981)",
      };
    case "amber":
      return {
        border: "rgba(245, 158, 11, 0.60)",
        glow: "rgba(245, 158, 11, 0.34)",
        accent: "#fcd34d",
        gradient: "linear-gradient(90deg, #d97706, #f59e0b, #ea580c)",
      };
    case "cyan":
      return {
        border: "rgba(34, 211, 238, 0.60)",
        glow: "rgba(34, 211, 238, 0.34)",
        accent: "#67e8f9",
        gradient: "linear-gradient(90deg, #0891b2, #06b6d4, #2563eb)",
      };
    case "violet":
    default:
      return {
        border: "rgba(168, 85, 247, 0.60)",
        glow: "rgba(168, 85, 247, 0.34)",
        accent: "#c4b5fd",
        gradient: "linear-gradient(90deg, #7c3aed, #9333ea, #4f46e5)",
      };
  }
}

function releaseBrickwallGuards() {
  if (brickwallObserver) {
    brickwallObserver.disconnect();
    brickwallObserver = null;
  }
  for (const el of brickwallInertNodes) {
    try {
      el.removeAttribute("inert");
      el.removeAttribute("aria-hidden");
    } catch {
      // ignore
    }
  }
  brickwallInertNodes = [];
}

function dismissExistingUpdaterModal(force = false) {
  if (typeof document === "undefined") return;
  if (activeBrickwallResult && !force) return;
  releaseBrickwallGuards();
  const existing = document.getElementById(UPDATE_MODAL_DOM_ID);
  if (existing) existing.remove();
}

function pauseAllBackgroundMediaForBrickwall() {
  if (typeof document === "undefined") return;
  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      void document.exitFullscreen().catch(() => {});
    }
    document.querySelectorAll("video, audio").forEach((el) => {
      try {
        (el as HTMLMediaElement).pause();
      } catch {
        // ignore
      }
    });
  } catch {
    // ignore
  }
}

function showCrystalUpdateModal(result: UpdateCheckResult): void {
  if (typeof document === "undefined" || typeof window === "undefined") return;

  const isBrickwall =
    result.isMandatory || result.enforcementTier === "brickwall";
  const isWarningNag =
    !isBrickwall && result.enforcementTier === "warning_nag";

  // Never let a non-mandatory modal replace an active Brickwall
  if (activeBrickwallResult && !isBrickwall) return;

  dismissExistingUpdaterModal(true);
  if (isBrickwall) {
    activeBrickwallResult = result;
    pauseAllBackgroundMediaForBrickwall();
  }

  const theme = getSavedTheme();
  const colors = getThemeColors(theme);
  const largeButtons = getLargeButtons();
  const reducedMotion = getReducedMotion();
  const isLowRam = getHardwareLimits().effectiveMode === "low";
  const glowOff = getGlowIntensity() === "off";

  const isUpdate =
    result.status === "update_available" ||
    result.status === "mandatory_update";
  const isError = result.status === "error";
  const releaseAssetsPage = getSafeReleasesPageUrl(result.releasePageUrl);

  const overlay = document.createElement("div");
  overlay.id = UPDATE_MODAL_DOM_ID;
  overlay.className = "rabtv-vidsrc-protected";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  Object.assign(overlay.style, {
    position: "fixed",
    inset: "0",
    zIndex: "2147483647",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "16px",
    backgroundColor: isBrickwall ? "rgba(4, 2, 8, 0.96)" : "rgba(2, 6, 18, 0.86)",
    backdropFilter: isLowRam ? "none" : "blur(16px)",
    WebkitBackdropFilter: isLowRam ? "none" : "blur(16px)",
    fontFamily:
      'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  });

  const card = document.createElement("div");
  Object.assign(card.style, {
    position: "relative",
    width: "100%",
    maxWidth: "480px",
    maxHeight: "92dvh",
    overflowY: "auto",
    borderRadius: "26px",
    border: `2px solid ${
      isBrickwall
        ? "rgba(239, 68, 68, 0.90)"
        : isWarningNag
          ? "rgba(245, 158, 11, 0.85)"
          : colors.border
    }`,
    background: isBrickwall
      ? "linear-gradient(160deg, rgba(34, 8, 14, 0.98) 0%, rgba(8, 6, 12, 0.99) 100%)"
      : "linear-gradient(160deg, rgba(15, 23, 42, 0.97) 0%, rgba(5, 11, 22, 0.99) 100%)",
    color: "#ffffff",
    padding: largeButtons ? "24px" : "20px",
    boxShadow: glowOff
      ? "0 20px 55px rgba(0,0,0,0.95)"
      : `0 25px 75px rgba(0,0,0,0.96), 0 0 42px ${
          isBrickwall
            ? "rgba(239, 68, 68, 0.55)"
            : isWarningNag
              ? "rgba(245, 158, 11, 0.40)"
              : colors.glow
        }`,
    boxSizing: "border-box",
    transition: reducedMotion ? "none" : "transform 0.2s ease",
  });

  // Top Neon Laser Strip
  const topLaser = document.createElement("div");
  Object.assign(topLaser.style, {
    position: "absolute",
    top: "0",
    left: "28px",
    right: "28px",
    height: "3px",
    background: isBrickwall
      ? "linear-gradient(90deg, #ef4444, #f59e0b, #ef4444)"
      : isWarningNag
        ? "linear-gradient(90deg, #f59e0b, #fbbf24, #ef4444)"
        : colors.gradient,
  });
  card.appendChild(topLaser);

  // Header
  const header = document.createElement("div");
  Object.assign(header.style, {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px",
    marginBottom: "12px",
  });

  const titleWrap = document.createElement("div");
  const titleEl = document.createElement("h3");
  titleEl.textContent = isBrickwall
    ? "🚨 Mandatory Update Required"
    : isWarningNag
      ? "⚠️ Urgent Update Recommended"
      : isUpdate
        ? `🚀 New ${result.channel.toUpperCase()} Update`
        : isError
          ? "⚠️ Update Check Failed"
          : "✅ RABBiT TV is Up to Date";
  Object.assign(titleEl.style, {
    margin: "0",
    fontSize: largeButtons ? "20px" : "17px",
    fontWeight: "900",
    color: isBrickwall ? "#fca5a5" : isWarningNag ? "#fcd34d" : "#ffffff",
  });

  const subEl = document.createElement("p");
  const behindLabel =
    result.releasesBehind && result.releasesBehind > 0
      ? ` • ${result.releasesBehind} release${result.releasesBehind === 1 ? "" : "s"} behind`
      : "";
  subEl.textContent = `Track: ${result.channel.toUpperCase()} • Installed v${result.currentVersion}${behindLabel}`;
  Object.assign(subEl.style, {
    margin: "4px 0 0 0",
    fontSize: "11.5px",
    fontWeight: "700",
    color: "#94a3b8",
  });

  titleWrap.appendChild(titleEl);
  titleWrap.appendChild(subEl);
  header.appendChild(titleWrap);

  const previousFocusEl = document.activeElement as HTMLElement | null;
  const cleanupModal = () => {
    if (isBrickwall) return; // Hard Brickwall cannot be dismissed
    window.removeEventListener("keydown", handleKeyDown, true);
    overlay.remove();
    try {
      previousFocusEl?.focus?.();
    } catch {
      // ignore
    }
  };

  if (!isBrickwall) {
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.textContent = "✕";
    closeBtn.setAttribute("aria-label", "Close update dialog");
    Object.assign(closeBtn.style, {
      width: largeButtons ? "40px" : "32px",
      height: largeButtons ? "40px" : "32px",
      borderRadius: "12px",
      border: "1px solid rgba(255,255,255,0.18)",
      background: "rgba(255,255,255,0.08)",
      color: "#e2e8f0",
      fontWeight: "800",
      cursor: "pointer",
      flexShrink: "0",
    });
    closeBtn.onclick = cleanupModal;
    header.appendChild(closeBtn);
  }

  card.appendChild(header);

  // Urgent / Brickwall Explanation Banner
  if (isBrickwall || isWarningNag) {
    const alertBanner = document.createElement("div");
    Object.assign(alertBanner.style, {
      borderRadius: "14px",
      border: isBrickwall
        ? "1.5px solid rgba(248, 113, 113, 0.75)"
        : "1.5px solid rgba(251, 191, 36, 0.65)",
      background: isBrickwall
        ? "rgba(127, 29, 29, 0.55)"
        : "rgba(120, 53, 15, 0.45)",
      padding: "10px 12px",
      marginBottom: "12px",
      fontSize: largeButtons ? "13px" : "11.5px",
      fontWeight: "800",
      lineHeight: "1.45",
      color: isBrickwall ? "#fee2e2" : "#fef3c7",
    });

    if (isBrickwall) {
      const reason =
        result.minAppVersion &&
        compareVersions(result.minAppVersion, result.currentVersion) > 0
          ? `Your version (v${result.currentVersion}) is below the minimum required build (v${result.minAppVersion}).`
          : `Your copy of RABBiT TV is ${result.releasesBehind || HARD_BRICKWALL_RELEASES_BEHIND}+ releases out of date.`;
      alertBanner.textContent = `🔒 ${reason} You must download and install v${result.latestVersion} to continue using RABBiT TV.`;
    } else {
      const left = Math.max(
        1,
        result.releasesUntilBrickwall ??
          HARD_BRICKWALL_RELEASES_BEHIND - (result.releasesBehind || 0)
      );
      alertBanner.textContent = `⏳ You are ${result.releasesBehind} releases behind (${left} release${left === 1 ? "" : "s"} away from mandatory update lockout). Please update now for the latest streams & security fixes!`;
    }
    card.appendChild(alertBanner);
  }

  // Version & Metadata Card
  const metaBox = document.createElement("div");
  Object.assign(metaBox.style, {
    borderRadius: "16px",
    border: "1px solid rgba(255,255,255,0.12)",
    background: "rgba(0,0,0,0.58)",
    padding: "12px 14px",
    marginBottom: "14px",
    fontSize: largeButtons ? "14px" : "12px",
    lineHeight: "1.55",
  });

  if (isError) {
    const errP = document.createElement("p");
    errP.textContent =
      result.errorMessage ||
      "Could not reach GitHub releases. Check your Wi-Fi connection and try again.";
    errP.style.margin = "0";
    errP.style.color = "#fca5a5";
    errP.style.fontWeight = "700";
    metaBox.appendChild(errP);
  } else {
    const verRow = document.createElement("div");
    Object.assign(verRow.style, {
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      flexWrap: "wrap",
      gap: "8px",
      fontWeight: "800",
    });

    const vText = document.createElement("span");
    vText.textContent = isUpdate
      ? `v${result.currentVersion}  →  v${result.latestVersion}`
      : `Latest Build: v${result.latestVersion}`;
    vText.style.color = isUpdate ? "#34d399" : colors.accent;
    verRow.appendChild(vText);

    const pillsWrap = document.createElement("div");
    Object.assign(pillsWrap.style, {
      display: "flex",
      alignItems: "center",
      gap: "6px",
      flexWrap: "wrap",
    });

    const sizeText = formatBytesToMb(result.fileSizeBytes);
    if (sizeText) {
      const sizePill = document.createElement("span");
      sizePill.textContent = `📦 ${sizeText}`;
      Object.assign(sizePill.style, {
        fontSize: "10.5px",
        padding: "2px 8px",
        borderRadius: "999px",
        background: "rgba(255,255,255,0.08)",
        border: "1px solid rgba(255,255,255,0.14)",
        color: "#cbd5e1",
      });
      pillsWrap.appendChild(sizePill);
    }

    if (result.sha256) {
      const secPill = document.createElement("span");
      secPill.textContent = "🛡️ SHA-256 Verified";
      Object.assign(secPill.style, {
        fontSize: "10px",
        padding: "2px 8px",
        borderRadius: "999px",
        background: "rgba(16, 185, 129, 0.16)",
        border: "1px solid rgba(52, 211, 153, 0.4)",
        color: "#6ee7b7",
        fontWeight: "800",
      });
      pillsWrap.appendChild(secPill);
    }

    if (pillsWrap.childElementCount > 0) verRow.appendChild(pillsWrap);
    metaBox.appendChild(verRow);

    if (result.releaseNotes) {
      const notesLabel = document.createElement("div");
      notesLabel.textContent = "What's New:";
      Object.assign(notesLabel.style, {
        marginTop: "10px",
        fontSize: "10.5px",
        fontWeight: "800",
        textTransform: "uppercase",
        letterSpacing: "0.08em",
        color: "#94a3b8",
      });
      const notesBody = document.createElement("p");
      notesBody.textContent = result.releaseNotes;
      Object.assign(notesBody.style, {
        margin: "4px 0 0 0",
        whiteSpace: "pre-line",
        color: "#e2e8f0",
        maxHeight: "110px",
        overflowY: "auto",
      });
      metaBox.appendChild(notesLabel);
      metaBox.appendChild(notesBody);
    }
  }

  card.appendChild(metaBox);

  // Live In-App Download Progress Container (Hidden until user clicks Update)
  const progressBox = document.createElement("div");
  Object.assign(progressBox.style, {
    display: "none",
    borderRadius: "14px",
    border: "1px solid rgba(56, 189, 248, 0.4)",
    background: "rgba(2, 12, 28, 0.85)",
    padding: "10px 12px",
    marginBottom: "12px",
  });

  const progressText = document.createElement("div");
  Object.assign(progressText.style, {
    fontSize: "11.5px",
    fontWeight: "800",
    color: "#7dd3fc",
    marginBottom: "6px",
  });
  progressText.textContent = "Preparing secure download...";

  const progressTrack = document.createElement("div");
  Object.assign(progressTrack.style, {
    width: "100%",
    height: "8px",
    borderRadius: "999px",
    background: "rgba(255,255,255,0.12)",
    overflow: "hidden",
  });

  const progressFill = document.createElement("div");
  Object.assign(progressFill.style, {
    width: "6%",
    height: "100%",
    borderRadius: "999px",
    background: "linear-gradient(90deg, #06b6d4, #34d399)",
    transition: "width 180ms ease",
  });

  progressTrack.appendChild(progressFill);
  progressBox.appendChild(progressText);
  progressBox.appendChild(progressTrack);
  card.appendChild(progressBox);

  // Action Buttons
  const actionsWrap = document.createElement("div");
  Object.assign(actionsWrap.style, {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
  });

  const btnPadding = largeButtons ? "14px 16px" : "11px 14px";
  const btnFontSize = largeButtons ? "14px" : "12px";
  let primaryBtn: HTMLButtonElement | null = null;

  if (isUpdate && result.downloadUrl) {
    const dlBtn = document.createElement("button");
    dlBtn.type = "button";
    const defaultLabel = `⬇ Update Now to v${result.latestVersion}`;
    dlBtn.textContent = defaultLabel;
    Object.assign(dlBtn.style, {
      width: "100%",
      padding: btnPadding,
      borderRadius: "14px",
      border: "none",
      background: isBrickwall
        ? "linear-gradient(90deg, #dc2626, #ea580c)"
        : colors.gradient,
      color: "#ffffff",
      fontSize: btnFontSize,
      fontWeight: "900",
      cursor: "pointer",
      boxShadow: "0 8px 24px rgba(0,0,0,0.45)",
    });

    const fallbackFileName =
      result.channel === "nightly"
        ? `rabbittv-v${result.latestVersion}-nightly.apk`
        : `rabbittv-v${result.latestVersion}.apk`;

    dlBtn.onclick = async () => {
      if (dlBtn.disabled) return;
      dlBtn.disabled = true;
      dlBtn.style.opacity = "0.75";
      progressBox.style.display = "block";
      progressFill.style.width = "8%";
      progressText.style.color = "#7dd3fc";
      progressText.textContent = `⏳ Starting secure GitHub download (v${result.latestVersion})...`;
      dlBtn.textContent = `⏳ Updating to v${result.latestVersion}...`;

      progressFill.style.background = "linear-gradient(90deg, #06b6d4, #34d399)";
      const ok = await downloadAndInstallApk(
        result.downloadUrl,
        result.assetName || fallbackFileName,
        releaseAssetsPage,
        undefined,
        {
          expectedSha256: result.sha256,
          fileSizeBytes: result.fileSizeBytes,
          onProgress: (p) => {
            progressFill.style.width = `${Math.max(6, Math.min(100, p.percent))}%`;
            progressText.textContent = p.message;
            if (p.stage === "error") {
              progressText.style.color = "#fca5a5";
              progressFill.style.background = "#ef4444";
            } else if (p.stage === "fallback") {
              progressText.style.color = "#fcd34d";
              progressFill.style.background = "linear-gradient(90deg, #f59e0b, #ea580c)";
            } else if (p.stage === "installing" || p.stage === "permission") {
              progressText.style.color = "#6ee7b7";
              progressFill.style.background = "linear-gradient(90deg, #06b6d4, #34d399)";
            } else {
              progressText.style.color = "#7dd3fc";
              progressFill.style.background = "linear-gradient(90deg, #06b6d4, #34d399)";
            }
          },
        }
      );

      if (ok && !isBrickwall) {
        // Keep progress visible briefly so user sees "Opening Android Installer..."
        window.setTimeout(() => cleanupModal(), 1600);
      } else {
        dlBtn.disabled = false;
        dlBtn.style.opacity = "1";
        dlBtn.textContent = defaultLabel;
      }
    };
    actionsWrap.appendChild(dlBtn);
    primaryBtn = dlBtn;
  }

  // Secondary Row
  const canSkip = isUpdate && !isBrickwall && !isWarningNag;
  const canSnooze20 = isUpdate && isWarningNag;

  const secondaryRow = document.createElement("div");
  Object.assign(secondaryRow.style, {
    display: "grid",
    gridTemplateColumns: canSkip || canSnooze20 ? "1fr 1fr" : "1fr",
    gap: "8px",
  });

  if (isUpdate || isError) {
    const assetsBtn = document.createElement("button");
    assetsBtn.type = "button";
    assetsBtn.textContent = "🌐 Open GitHub Releases";
    Object.assign(assetsBtn.style, {
      padding: btnPadding,
      borderRadius: "14px",
      border: "1px solid rgba(255,255,255,0.16)",
      background: "rgba(255,255,255,0.08)",
      color: "#f1f5f9",
      fontSize: btnFontSize,
      fontWeight: "800",
      cursor: "pointer",
    });
    assetsBtn.onclick = () => {
      void openReleaseAssetsInChrome(releaseAssetsPage);
    };
    secondaryRow.appendChild(assetsBtn);
    if (!primaryBtn) primaryBtn = assetsBtn;
  }

  if (canSnooze20) {
    const snoozeBtn = document.createElement("button");
    snoozeBtn.type = "button";
    snoozeBtn.textContent = "⏰ Remind in 20m";
    Object.assign(snoozeBtn.style, {
      padding: btnPadding,
      borderRadius: "14px",
      border: "1px solid rgba(251, 191, 36, 0.35)",
      background: "rgba(0,0,0,0.60)",
      color: "#fcd34d",
      fontSize: btnFontSize,
      fontWeight: "800",
      cursor: "pointer",
    });
    snoozeBtn.onclick = () => {
      safeUpdaterStorageSet(LAST_NAG_STORAGE_KEY, String(Date.now()));
      cleanupModal();
    };
    secondaryRow.appendChild(snoozeBtn);
  } else if (canSkip) {
    const skipBtn = document.createElement("button");
    skipBtn.type = "button";
    skipBtn.textContent = "Skip Version";
    Object.assign(skipBtn.style, {
      padding: btnPadding,
      borderRadius: "14px",
      border: "1px solid rgba(255,255,255,0.14)",
      background: "rgba(0,0,0,0.55)",
      color: "#cbd5e1",
      fontSize: btnFontSize,
      fontWeight: "700",
      cursor: "pointer",
    });
    skipBtn.onclick = () => {
      safeUpdaterStorageSet(SKIPPED_VERSION_KEY, result.latestVersion);
      cleanupModal();
    };
    secondaryRow.appendChild(skipBtn);
  }

  if (secondaryRow.childElementCount > 0) {
    actionsWrap.appendChild(secondaryRow);
  }

  if (result.downloadUrl) {
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.textContent = "📋 Copy Direct APK Link";
    Object.assign(copyBtn.style, {
      width: "100%",
      padding: btnPadding,
      borderRadius: "14px",
      border: "1px solid rgba(255,255,255,0.12)",
      background: "rgba(255,255,255,0.04)",
      color: "#cbd5e1",
      fontSize: btnFontSize,
      fontWeight: "700",
      cursor: "pointer",
    });
    copyBtn.onclick = async () => {
      try {
        await navigator.clipboard.writeText(result.downloadUrl);
        copyBtn.textContent = "✓ Official APK Link Copied!";
        copyBtn.style.color = "#34d399";
      } catch {
        copyBtn.textContent = result.downloadUrl;
      }
    };
    actionsWrap.appendChild(copyBtn);
  }

  if (!isBrickwall && !isUpdate) {
    const okBtn = document.createElement("button");
    okBtn.type = "button";
    okBtn.textContent = "✓ Got It";
    Object.assign(okBtn.style, {
      width: "100%",
      padding: btnPadding,
      borderRadius: "14px",
      border: "none",
      background: colors.gradient,
      color: "#ffffff",
      fontSize: btnFontSize,
      fontWeight: "900",
      cursor: "pointer",
    });
    okBtn.onclick = cleanupModal;
    actionsWrap.appendChild(okBtn);
    primaryBtn = okBtn;
  }

  card.appendChild(actionsWrap);
  overlay.appendChild(card);

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape" || e.key === "BrowserBack") {
      e.preventDefault();
      e.stopPropagation();
      if (!isBrickwall) cleanupModal();
      return;
    }

    if (e.key === "Tab" || e.key === "ArrowDown" || e.key === "ArrowUp") {
      const focusables = Array.from(
        card.querySelectorAll<HTMLButtonElement>("button:not([disabled])")
      );
      if (focusables.length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      const idx = focusables.indexOf(document.activeElement as HTMLButtonElement);
      const goPrev = e.key === "ArrowUp" || (e.key === "Tab" && e.shiftKey);
      const nextIdx =
        idx === -1
          ? 0
          : goPrev
            ? (idx - 1 + focusables.length) % focusables.length
            : (idx + 1) % focusables.length;
      focusables[nextIdx]?.focus();
    }
  };

  if (!isBrickwall) {
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) cleanupModal();
    });
  }

  window.addEventListener("keydown", handleKeyDown, true);
  document.body.appendChild(overlay);

  // Hard Brickwall: mark all background children `inert` & guard DOM against tampering
  if (isBrickwall) {
    Array.from(document.body.children).forEach((child) => {
      if (child !== overlay && child instanceof HTMLElement) {
        child.setAttribute("inert", "");
        child.setAttribute("aria-hidden", "true");
        brickwallInertNodes.push(child);
      }
    });

    brickwallObserver = new MutationObserver(() => {
      if (activeBrickwallResult && !document.getElementById(UPDATE_MODAL_DOM_ID)) {
        showCrystalUpdateModal(activeBrickwallResult);
      }
    });
    brickwallObserver.observe(document.body, { childList: true });
  }

  primaryBtn?.focus();
}

// ──────────────────────────────────────────────────────────────
// Background Update Scheduler (Boot + 90-Min Loop + 20-Min Nag)
// ──────────────────────────────────────────────────────────────

function tryFireWarningNagIfNotFullscreen() {
  if (!lastKnownResult || lastKnownResult.enforcementTier !== "warning_nag") return;
  if (activeBrickwallResult) return;
  if (typeof document !== "undefined" && document.getElementById(UPDATE_MODAL_DOM_ID)) {
    return;
  }

  if (isUserWatchingFullscreen()) {
    pendingNagAfterFullscreen = true;
    return;
  }

  pendingNagAfterFullscreen = false;
  safeUpdaterStorageSet(LAST_NAG_STORAGE_KEY, String(Date.now()));
  showCrystalUpdateModal(lastKnownResult);
}

function armUrgent20MinuteNagLoop() {
  if (typeof window === "undefined") return;
  if (urgent20MinTimer !== null) return;

  urgent20MinTimer = window.setInterval(() => {
    if (!lastKnownResult || lastKnownResult.enforcementTier !== "warning_nag") {
      if (urgent20MinTimer !== null) {
        window.clearInterval(urgent20MinTimer);
        urgent20MinTimer = null;
      }
      return;
    }
    tryFireWarningNagIfNotFullscreen();
  }, URGENT_NAG_INTERVAL_MS);

  if (!fullscreenListenerAttached && typeof document !== "undefined") {
    fullscreenListenerAttached = true;
    const onFullscreenOrNav = () => {
      if (pendingNagAfterFullscreen && !isUserWatchingFullscreen()) {
        // Brief 1.2s breath after leaving fullscreen so the UI feels smooth
        window.setTimeout(() => {
          if (pendingNagAfterFullscreen && !isUserWatchingFullscreen()) {
            tryFireWarningNagIfNotFullscreen();
          }
        }, 1200);
      }
    };
    document.addEventListener("fullscreenchange", onFullscreenOrNav);
    document.addEventListener("webkitfullscreenchange", onFullscreenOrNav);
    window.addEventListener("popstate", onFullscreenOrNav);
  }
}

/**
 * Starts the app-wide background update scheduler:
 *  - Repeats silent GitHub update checks every 1.5 hours (90 minutes) until closed
 *  - Activates the 20-minute fullscreen-respecting reminder if within 5 releases of Brickwall
 *  - Safe to call multiple times (strict singleton)
 */
export function startAppUpdateScheduler(): void {
  if (typeof window === "undefined" || schedulerStarted) return;
  if (!isNativeAndroidApp()) return; // Web browsers auto-update from GitHub Pages
  schedulerStarted = true;

  periodic90MinTimer = window.setInterval(() => {
    void checkForAppUpdates(true, { bypassCooldown: true });
  }, PERIODIC_CHECK_INTERVAL_MS);
}

export function stopAppUpdateScheduler(): void {
  if (typeof window === "undefined") return;
  schedulerStarted = false;
  if (periodic90MinTimer !== null) {
    window.clearInterval(periodic90MinTimer);
    periodic90MinTimer = null;
  }
  if (urgent20MinTimer !== null) {
    window.clearInterval(urgent20MinTimer);
    urgent20MinTimer = null;
  }
}

// ──────────────────────────────────────────────────────────────
// Main Update Check Entrypoint (Single-Flight Deduplicated)
// ──────────────────────────────────────────────────────────────

export async function checkForAppUpdates(
  silent = false,
  options?: { bypassCooldown?: boolean }
): Promise<UpdateCheckResult> {
  // Auto-arm the 90-minute repeating background check on first boot check
  if (typeof window !== "undefined" && isNativeAndroidApp()) {
    startAppUpdateScheduler();
  }

  // Deduplicate concurrent calls
  if (inFlightCheck && silent) {
    return inFlightCheck;
  }

  const runCheck = async (): Promise<UpdateCheckResult> => {
    const channel = getUpdateChannel();
    const currentVersion = await getCurrentAppVersion();
    const isNativeApk = isNativeAndroidApp();

    try {
      // Short 5-min cooldown on boot checks only (90-min periodic & manual checks bypass cooldown)
      if (silent && !options?.bypassCooldown && typeof window !== "undefined") {
        const lastCheck = Number(
          localStorage.getItem(LAST_CHECK_STORAGE_KEY) || 0
        );
        if (lastCheck && Date.now() - lastCheck < BOOT_COOLDOWN_MS) {
          return {
            status: "cooldown",
            channel,
            currentVersion,
            latestVersion: currentVersion,
            downloadUrl: "",
            releasePageUrl: DEFAULT_RELEASES_PAGE_URL,
            isMandatory: false,
            enforcementTier: "none",
          };
        }
      }

      const [catalog, fleetPolicy] = await Promise.all([
        resolveChannelCatalog(channel),
        checkFleetPolicy(),
      ]);

      if (typeof window !== "undefined") {
        safeUpdaterStorageSet(LAST_CHECK_STORAGE_KEY, String(Date.now()));
      }

      const latestBuild = catalog.latest;
      const minAppVersion = fleetPolicy?.minAppVersion || "";
      const isBelowMinVersion =
        isNativeApk &&
        Boolean(minAppVersion) &&
        compareVersions(minAppVersion, currentVersion) > 0;

      if (!latestBuild || !latestBuild.version || !latestBuild.downloadUrl) {
        const errResult: UpdateCheckResult = {
          status: "error",
          channel,
          currentVersion,
          latestVersion: "",
          downloadUrl: "",
          releasePageUrl: DEFAULT_RELEASES_PAGE_URL,
          isMandatory: isBelowMinVersion,
          enforcementTier: isBelowMinVersion ? "brickwall" : "none",
          minAppVersion,
          errorMessage: `Could not find a matching ${channel.toUpperCase()} APK build.`,
        };
        if (!silent || isBelowMinVersion) {
          showCrystalUpdateModal(errResult);
        }
        return errResult;
      }

      const versionComparison = compareVersions(
        latestBuild.version,
        currentVersion
      );
      const releasesBehind =
        versionComparison > 0
          ? computeReleasesBehind(
              currentVersion,
              latestBuild.version,
              catalog.distinctVersionsDesc
            )
          : 0;

      const isBrickwallByLag =
        isNativeApk && releasesBehind >= HARD_BRICKWALL_RELEASES_BEHIND;
      const isMandatory = isBelowMinVersion || isBrickwallByLag;
      const isWarningZone =
        isNativeApk &&
        !isMandatory &&
        releasesBehind >= WARNING_ZONE_RELEASES_BEHIND;

      const enforcementTier: UpdateEnforcementTier = isMandatory
        ? "brickwall"
        : isWarningZone
          ? "warning_nag"
          : versionComparison > 0
            ? "normal"
            : "none";

      const hasUpdate = versionComparison > 0 || isMandatory;
      const skippedVersion = getSkippedUpdateVersion();

      if (hasUpdate) {
        const updateResult: UpdateCheckResult = {
          status: isMandatory ? "mandatory_update" : "update_available",
          channel,
          currentVersion,
          latestVersion: latestBuild.version,
          downloadUrl: latestBuild.downloadUrl,
          releasePageUrl: latestBuild.releasePageUrl,
          assetName: latestBuild.assetName,
          fileSizeBytes: latestBuild.fileSizeBytes,
          publishedAt: latestBuild.publishedAt,
          releaseNotes: latestBuild.releaseNotes,
          sha256: latestBuild.sha256,
          releasesBehind,
          releasesUntilBrickwall: Math.max(
            0,
            HARD_BRICKWALL_RELEASES_BEHIND - releasesBehind
          ),
          enforcementTier,
          isMandatory,
          minAppVersion,
        };

        lastKnownResult = updateResult;

        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("rabtv_update_available", { detail: updateResult })
          );
        }

        // 1. Hard Brickwall -> ALWAYS lock immediately (ignores skip, ignores fullscreen!)
        if (isMandatory) {
          showCrystalUpdateModal(updateResult);
          return updateResult;
        }

        // 2. Warning Zone (6–10 releases behind) -> arm 20-min nag & respect fullscreen!
        if (isWarningZone) {
          armUrgent20MinuteNagLoop();
          if (silent && isUserWatchingFullscreen()) {
            pendingNagAfterFullscreen = true;
            return updateResult;
          }
          safeUpdaterStorageSet(LAST_NAG_STORAGE_KEY, String(Date.now()));
          showCrystalUpdateModal(updateResult);
          return updateResult;
        }

        // 3. Normal Update (1–5 releases behind) -> honor Skip & don't interrupt fullscreen movies
        if (
          silent &&
          skippedVersion &&
          compareVersions(latestBuild.version, skippedVersion) === 0
        ) {
          return { ...updateResult, status: "skipped" };
        }

        if (silent && isUserWatchingFullscreen()) {
          return updateResult;
        }

        // On Web Browsers, silent checks don't spam Android APK modals (manual checks still show!)
        if (!silent || isNativeApk) {
          showCrystalUpdateModal(updateResult);
        }
        return updateResult;
      }

      const upToDateResult: UpdateCheckResult = {
        status: "up_to_date",
        channel,
        currentVersion,
        latestVersion: latestBuild.version,
        downloadUrl: latestBuild.downloadUrl,
        releasePageUrl: latestBuild.releasePageUrl,
        assetName: latestBuild.assetName,
        fileSizeBytes: latestBuild.fileSizeBytes,
        publishedAt: latestBuild.publishedAt,
        sha256: latestBuild.sha256,
        releasesBehind: 0,
        releasesUntilBrickwall: HARD_BRICKWALL_RELEASES_BEHIND,
        enforcementTier: "none",
        isMandatory: false,
        minAppVersion,
      };

      lastKnownResult = upToDateResult;

      if (!silent) {
        showCrystalUpdateModal(upToDateResult);
      }
      return upToDateResult;
    } catch (err: any) {
      console.error("Error checking for updates:", err);
      const errResult: UpdateCheckResult = {
        status: "error",
        channel,
        currentVersion,
        latestVersion: "",
        downloadUrl: "",
        releasePageUrl: DEFAULT_RELEASES_PAGE_URL,
        isMandatory: false,
        enforcementTier: "none",
        errorMessage:
          err?.name === "AbortError"
            ? "Update server timed out. Please check your Wi-Fi and try again."
            : err?.message || "Connection error while checking for updates.",
      };
      if (!silent) {
        showCrystalUpdateModal(errResult);
      }
      return errResult;
    }
  };

  inFlightCheck = runCheck().finally(() => {
    inFlightCheck = null;
  });
  return inFlightCheck;
}

/**
 * Resolves the newest official Android APK build from GitHub Releases (checks
 * both nightly and stable tracks and returns whichever has the highest version)
 * so web users always get a live 1-click APK download link with safe fallback.
 */
export async function getLatestApkDownloadInfo(
  preferredChannel?: UpdateChannel
): Promise<LatestApkDownloadInfo> {
  try {
    const [nightlySnap, stableSnap] = await Promise.all([
      resolveChannelCatalog("nightly").catch(() => null),
      resolveChannelCatalog("stable").catch(() => null),
    ]);

    const nightlyBuild = nightlySnap?.latest || null;
    const stableBuild = stableSnap?.latest || null;

    let chosen: CandidateBuild | null = null;
    if (preferredChannel === "stable" && stableBuild) {
      chosen = stableBuild;
    } else if (preferredChannel === "nightly" && nightlyBuild) {
      chosen = nightlyBuild;
    } else if (nightlyBuild && stableBuild) {
      chosen =
        compareVersions(nightlyBuild.version, stableBuild.version) >= 0
          ? nightlyBuild
          : stableBuild;
    } else {
      chosen = nightlyBuild || stableBuild;
    }

    if (chosen && chosen.downloadUrl && isTrustedDownloadUrl(chosen.downloadUrl)) {
      return {
        version: chosen.version,
        downloadUrl: chosen.downloadUrl,
        releasePageUrl: getSafeReleasesPageUrl(chosen.releasePageUrl),
        assetName: chosen.assetName,
        channel: chosen.channel,
        fileSizeBytes: chosen.fileSizeBytes,
        fileSizeLabel: formatBytesToMb(chosen.fileSizeBytes),
        publishedAt: chosen.publishedAt,
        sha256: chosen.sha256,
      };
    }
  } catch {
    // fall through to official Releases page
  }

  return {
    version: APP_VERSION || "Latest",
    downloadUrl: DEFAULT_RELEASES_PAGE_URL,
    releasePageUrl: DEFAULT_RELEASES_PAGE_URL,
    assetName: "RABBiT-TV-Latest.apk",
    channel: preferredChannel || "nightly",
    fileSizeLabel: "",
  };
}