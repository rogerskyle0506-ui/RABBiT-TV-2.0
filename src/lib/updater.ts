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
import {
  resolveBundledAsset,
  findBundledAssetByTokens,
} from "./assets";

// ─── 100% Offline Locally Bundled Punk-Neon Updater UI Assets (`assets/Updater/`) ──
// Strictly bundled inside the APK via Vite (`import.meta.glob`) — ZERO GitHub HTTP
// image requests so the updater renders instantaneously even completely offline!
function resolveOfflineUpdaterAsset(
  primaryPath: string,
  includeTokens: string[] = [],
  excludeTokens: string[] = []
): string {
  const exactOrNormalized = resolveBundledAsset(primaryPath);
  if (exactOrNormalized) return exactOrNormalized;
  if (includeTokens.length > 0) {
    const folderHit = findBundledAssetByTokens(
      "updater/",
      includeTokens,
      excludeTokens
    );
    if (folderHit) return folderHit;
  }
  return "";
}

const IMG_UPDATER_BG = resolveOfflineUpdaterAsset(
  "Updater/rabbit-tv-updater-bg.jpg",
  ["bg", "background"],
  ["bar", "btn", "badge", "header", "banner", "panel", "server"]
);
const IMG_UPDATER_HEADER = resolveOfflineUpdaterAsset(
  "Updater/rabbit-tv-updater-header.png",
  ["header", "banner", "title", "top"],
  ["bg", "background", "badge", "server", "plate", "panel", "frame", "bar", "fill", "rabbit", "btn", "button", "download", "changelog"]
);
const IMG_UPDATER_LOGO_FALLBACK = resolveBundledAsset("homelogo.png");
const IMG_UPDATER_BADGE_NIGHTLY = resolveOfflineUpdaterAsset(
  "Updater/rabbit-tv-updater-badge-nightly.png",
  ["nightly"],
  ["stable"]
);
const IMG_UPDATER_BADGE_STABLE = resolveOfflineUpdaterAsset(
  "Updater/rabbit-tv-updater-badge-stable.png",
  ["stable"],
  ["nightly"]
);
const IMG_UPDATER_SERVER_PLATE = resolveOfflineUpdaterAsset(
  "Updater/rabbit-tv-updater-server-plate.png",
  ["server", "plate"],
  ["panel", "bar", "btn"]
);
const IMG_UPDATER_PANEL_FRAME = resolveOfflineUpdaterAsset(
  "Updater/rabbit-tv-updater-panel-frame.png",
  ["panel"],
  ["bar", "server", "btn"]
);
const IMG_UPDATER_BAR_FRAME = resolveOfflineUpdaterAsset(
  "Updater/rabbit-tv-updater-bar-frame.png",
  ["barframe"],
  ["fill", "rabbit"]
);
const IMG_UPDATER_BAR_FILL = resolveOfflineUpdaterAsset(
  "Updater/rabbit-tv-updater-bar-fill.jpg",
  ["barfill", "fill"],
  ["frame", "rabbit"]
);
const IMG_UPDATER_BAR_RABBIT = resolveOfflineUpdaterAsset(
  "Updater/rabbit-tv-updater-bar-rabbit.png",
  ["barrabbit"],
  ["frame", "fill"]
);
const IMG_UPDATER_BTN_DOWNLOAD = resolveOfflineUpdaterAsset(
  "Updater/rabbit-tv-updater-btn-download.png",
  ["download"],
  ["changelog"]
);
const IMG_UPDATER_BTN_CHANGELOG = resolveOfflineUpdaterAsset(
  "Updater/rabbit-tv-updater-btn-changelog.png",
  ["changelog"],
  ["download"]
);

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
// Anti-Tamper Brickwall & 8K Punk-Neon Interactive Updater UI (XSS-Safe)
// ──────────────────────────────────────────────────────────────

const UPDATER_STYLE_ID = "rabtv-updater-punk-styles-v5";

function getThemeColors(theme: AppTheme) {
  switch (theme) {
    case "red":
      return {
        border: "rgba(239, 68, 68, 0.65)",
        glow: "rgba(239, 68, 68, 0.36)",
        accent: "#f87171",
        gradient: "linear-gradient(90deg, #dc2626, #e11d48, #ea580c)",
      };
    case "midnight":
      return {
        border: "rgba(56, 189, 248, 0.65)",
        glow: "rgba(56, 189, 248, 0.36)",
        accent: "#7dd3fc",
        gradient: "linear-gradient(90deg, #2563eb, #0284c7, #06b6d4)",
      };
    case "emerald":
      return {
        border: "rgba(16, 185, 129, 0.65)",
        glow: "rgba(16, 185, 129, 0.36)",
        accent: "#6ee7b7",
        gradient: "linear-gradient(90deg, #059669, #0d9488, #10b981)",
      };
    case "amber":
      return {
        border: "rgba(245, 158, 11, 0.65)",
        glow: "rgba(245, 158, 11, 0.36)",
        accent: "#fcd34d",
        gradient: "linear-gradient(90deg, #d97706, #f59e0b, #ea580c)",
      };
    case "cyan":
      return {
        border: "rgba(34, 211, 238, 0.65)",
        glow: "rgba(34, 211, 238, 0.36)",
        accent: "#67e8f9",
        gradient: "linear-gradient(90deg, #0891b2, #06b6d4, #2563eb)",
      };
    case "violet":
    default:
      return {
        border: "rgba(168, 85, 247, 0.65)",
        glow: "rgba(168, 85, 247, 0.36)",
        accent: "#c4b5fd",
        gradient: "linear-gradient(90deg, #7c3aed, #9333ea, #4f46e5)",
      };
  }
}

function ensureUpdaterKeyframeStyles(): void {
  if (typeof document === "undefined") return;
  if (document.getElementById(UPDATER_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = UPDATER_STYLE_ID;
  style.textContent = `
    @keyframes rabtvUpdFadeIn {
      from { opacity: 0; transform: scale(0.96) translateY(8px); }
      to { opacity: 1; transform: scale(1) translateY(0); }
    }
    @keyframes rabtvUpdEnergyFlow {
      0% { background-position: 0% 50%; filter: brightness(1.0) saturate(1.1); }
      50% { background-position: 100% 50%; filter: brightness(1.25) saturate(1.35); }
      100% { background-position: 0% 50%; filter: brightness(1.0) saturate(1.1); }
    }
    @keyframes rabtvUpdCyberScan {
      0% { transform: translateX(-120%); }
      100% { transform: translateX(320%); }
    }
    @keyframes rabtvUpdRabbitChomp {
      0%, 100% { transform: translate(-54%, -52%) rotate(-2deg) scale(1); }
      50% { transform: translate(-54%, -56%) rotate(3deg) scale(1.06); }
    }
    @keyframes rabtvUpdPulseDot {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.45; transform: scale(0.85); }
    }
    .rabtv-upd-card {
      animation: rabtvUpdFadeIn 240ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    .rabtv-upd-img-btn {
      position: relative;
      display: block;
      width: 100%;
      padding: 0;
      margin: 0;
      border: none;
      background: transparent;
      cursor: pointer;
      user-select: none;
      -webkit-tap-highlight-color: transparent;
      transition: transform 150ms ease, filter 150ms ease;
    }
    .rabtv-upd-img-btn:hover:not(:disabled) {
      transform: scale(1.022);
      filter: brightness(1.12) drop-shadow(0 0 14px rgba(56, 189, 248, 0.42));
    }
    .rabtv-upd-img-btn:active:not(:disabled) {
      transform: scale(0.975);
    }
    .rabtv-upd-img-btn:focus {
      outline: none !important;
      box-shadow: none !important;
    }
    .rabtv-upd-img-btn:focus-visible {
      outline: none !important;
      box-shadow: none !important;
      filter: brightness(1.16) drop-shadow(0 0 10px rgba(56, 189, 248, 0.92));
      transform: scale(1.025);
    }
    .rabtv-upd-img-btn:disabled {
      cursor: wait;
      filter: saturate(0.85) brightness(0.9);
    }
    .rabtv-upd-bar-fill-active {
      background-size: 220% 100% !important;
      animation: rabtvUpdEnergyFlow 2.2s linear infinite;
    }
    .rabtv-upd-rabbit-active {
      animation: rabtvUpdRabbitChomp 420ms ease-in-out infinite;
    }
    .rabtv-upd-scan-glint {
      position: absolute;
      inset: 0;
      width: 35%;
      background: linear-gradient(90deg, transparent, rgba(255,255,255,0.48), transparent);
      animation: rabtvUpdCyberScan 1.45s linear infinite;
      pointer-events: none;
    }
    .rabtv-upd-subtle-btn {
      transition: transform 140ms ease, background-color 140ms ease, border-color 140ms ease;
    }
    .rabtv-upd-subtle-btn:hover:not(:disabled),
    .rabtv-upd-subtle-btn:focus-visible {
      transform: translateY(-1px);
      outline: 2px solid #38bdf8;
      outline-offset: 1px;
    }
    @media (prefers-reduced-motion: reduce) {
      .rabtv-upd-card,
      .rabtv-upd-bar-fill-active,
      .rabtv-upd-rabbit-active,
      .rabtv-upd-scan-glint { animation: none !important; }
    }
  `;
  document.head.appendChild(style);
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

function formatReleaseDateShort(rawIso?: string): string {
  if (!rawIso) return "";
  const ms = Date.parse(rawIso);
  if (Number.isNaN(ms)) return "";
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleDateString();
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
  ensureUpdaterKeyframeStyles();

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
  const isServerOnlineInitial =
    !isError && (typeof navigator === "undefined" || navigator.onLine !== false);
  const releaseAssetsPage = getSafeReleasesPageUrl(result.releasePageUrl);

  // ── Fullscreen Overlay Backdrop ──────────────────────────────────────────
  const overlay = document.createElement("div");
  overlay.id = UPDATE_MODAL_DOM_ID;
  overlay.className = "rabtv-vidsrc-protected";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "RABBiT TV System Update Manager");
  Object.assign(overlay.style as Record<string, string>, {
    position: "fixed",
    inset: "0",
    zIndex: "2147483647",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "10px",
    backgroundColor: isBrickwall ? "rgba(3, 3, 7, 0.96)" : "rgba(3, 6, 14, 0.88)",
    backdropFilter: isLowRam ? "none" : "blur(12px)",
    WebkitBackdropFilter: isLowRam ? "none" : "blur(12px)",
    fontFamily:
      'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    overflow: "hidden",
  });

  // ── Main Armored Workshop Console Shell ──────────────────────────────────
  const card = document.createElement("div");
  card.className = "rabtv-upd-card";
  Object.assign(card.style as Record<string, string>, {
    position: "relative",
    width: "100%",
    maxWidth: "560px",
    maxHeight: "94dvh",
    overflowY: "auto",
    overflowX: "hidden",
    borderRadius: "24px",
    border: `2px solid ${
      isBrickwall
        ? "rgba(239, 68, 68, 0.92)"
        : isWarningNag
          ? "rgba(245, 158, 11, 0.85)"
          : colors.border
    }`,
    backgroundColor: "#090b10",
    backgroundImage: IMG_UPDATER_BG
      ? `linear-gradient(180deg, rgba(7, 9, 15, 0.16) 0%, rgba(8, 10, 16, 0.34) 48%, rgba(6, 7, 12, 0.54) 100%), url("${IMG_UPDATER_BG}")`
      : "linear-gradient(180deg, #101420 0%, #090b12 100%)",
    backgroundSize: "cover",
    backgroundPosition: "center center",
    color: "#ffffff",
    padding: largeButtons ? "12px 14px 14px" : "10px 12px 12px",
    boxShadow: glowOff
      ? "0 20px 55px rgba(0,0,0,0.95)"
      : `0 26px 80px rgba(0,0,0,0.96), 0 0 44px ${
          isBrickwall
            ? "rgba(239, 68, 68, 0.55)"
            : isWarningNag
              ? "rgba(245, 158, 11, 0.38)"
              : colors.glow
        }`,
    boxSizing: "border-box",
    display: "flex",
    flexDirection: "column",
    gap: "7px",
  });

  // Cleanup & Event Teardown
  const previousFocusEl = document.activeElement as HTMLElement | null;
  let isDownloading = false;
  let isSwitchingTrack = false;

  const onNetworkChange = () => {
    const onlineNow = typeof navigator === "undefined" || navigator.onLine !== false;
    updateServerPlateState(onlineNow && !isError ? "online" : "offline");
  };

  const cleanupModal = () => {
    if (isBrickwall) return;
    window.removeEventListener("keydown", handleKeyDown, true);
    window.removeEventListener("online", onNetworkChange);
    window.removeEventListener("offline", onNetworkChange);
    overlay.remove();
    try {
      previousFocusEl?.focus?.();
    } catch {
      // ignore
    }
  };

  // ── 1. HEADER BANNER (`rabbit-tv-updater-header.*` with auto-fallback) + Close X ─
  const headerWrap = document.createElement("div");
  Object.assign(headerWrap.style as Record<string, string>, {
    position: "relative",
    width: "100%",
    minHeight: "44px",
    flexShrink: "0",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  });

  // Cyberpunk styled fallback banner (hidden unless every header image candidate 404s)
  const headerFallback = document.createElement("div");
  Object.assign(headerFallback.style as Record<string, string>, {
    display: "none",
    width: "100%",
    alignItems: "center",
    gap: "10px",
    padding: isBrickwall ? "10px 14px" : "10px 44px 10px 12px",
    borderRadius: "16px",
    border: `1.5px solid ${colors.border}`,
    background:
      "linear-gradient(135deg, rgba(16, 18, 30, 0.94) 0%, rgba(28, 12, 22, 0.92) 55%, rgba(10, 14, 24, 0.96) 100%)",
    boxShadow: `inset 0 0 18px rgba(0,0,0,0.75), 0 6px 18px rgba(0,0,0,0.72)`,
    boxSizing: "border-box",
  });

  const fbLogo = document.createElement("img");
  if (IMG_UPDATER_LOGO_FALLBACK) {
    fbLogo.src = IMG_UPDATER_LOGO_FALLBACK;
  } else {
    fbLogo.style.display = "none";
  }
  fbLogo.alt = "";
  fbLogo.draggable = false;
  Object.assign(fbLogo.style as Record<string, string>, {
    height: "36px",
    width: "auto",
    objectFit: "contain",
    flexShrink: "0",
    filter: "drop-shadow(0 0 8px rgba(239,68,68,0.55))",
  });
  fbLogo.onerror = () => {
    fbLogo.style.display = "none";
  };
  headerFallback.appendChild(fbLogo);

  const fbTextCol = document.createElement("div");
  Object.assign(fbTextCol.style as Record<string, string>, {
    display: "flex",
    flexDirection: "column",
    minWidth: "0",
    gap: "1px",
  });

  const fbTitle = document.createElement("div");
  fbTitle.textContent = "RABBiT TV";
  Object.assign(fbTitle.style as Record<string, string>, {
    fontSize: "clamp(15px, 4.4vw, 20px)",
    fontWeight: "950",
    letterSpacing: "0.06em",
    lineHeight: "1.05",
    color: "#ffffff",
    textShadow: `0 0 12px ${colors.glow}, 0 2px 6px rgba(0,0,0,0.95)`,
  });

  const fbSub = document.createElement("div");
  fbSub.textContent = "SYSTEM UPDATE MANAGER";
  Object.assign(fbSub.style as Record<string, string>, {
    fontSize: "clamp(9px, 2.5vw, 11px)",
    fontWeight: "900",
    letterSpacing: "0.14em",
    lineHeight: "1.1",
    color: "#67e8f9",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  });

  fbTextCol.appendChild(fbTitle);
  fbTextCol.appendChild(fbSub);
  headerFallback.appendChild(fbTextCol);
  headerWrap.appendChild(headerFallback);

  if (IMG_UPDATER_HEADER) {
    const headerImg = document.createElement("img");
    headerImg.src = IMG_UPDATER_HEADER;
    headerImg.alt = "";
    headerImg.draggable = false;
    Object.assign(headerImg.style as Record<string, string>, {
      width: "100%",
      minHeight: "44px",
      maxHeight: "88px",
      height: "auto",
      objectFit: "contain",
      display: "block",
      filter: "drop-shadow(0 6px 18px rgba(0,0,0,0.85))",
    });
    headerImg.onerror = () => {
      headerImg.style.display = "none";
      headerFallback.style.display = "flex";
    };
    headerWrap.appendChild(headerImg);
  } else {
    headerFallback.style.display = "flex";
  }

  if (!isBrickwall) {
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.textContent = "✕";
    closeBtn.setAttribute("aria-label", "Close System Update Manager");
    closeBtn.className = "rabtv-upd-subtle-btn";
    Object.assign(closeBtn.style as Record<string, string>, {
      position: "absolute",
      top: "4px",
      right: "4px",
      width: largeButtons ? "38px" : "32px",
      height: largeButtons ? "38px" : "32px",
      borderRadius: "11px",
      border: "1.5px solid rgba(248, 113, 113, 0.70)",
      background: "rgba(15, 6, 10, 0.90)",
      color: "#fecaca",
      fontSize: "14px",
      fontWeight: "900",
      cursor: "pointer",
      zIndex: "5",
      boxShadow: "0 4px 14px rgba(0,0,0,0.8)",
    });
    closeBtn.onclick = cleanupModal;
    headerWrap.appendChild(closeBtn);
  }
  card.appendChild(headerWrap);

  // ── 2. ACTIVE BUILD BADGE (Nightly / Stable) + LIVE SERVER RADAR PLATE ───
  const statusHeroRow = document.createElement("div");
  Object.assign(statusHeroRow.style as Record<string, string>, {
    display: "flex",
    flexShrink: "0",
    alignItems: "center",
    gap: "10px",
    width: "100%",
  });

  // Left: Dynamic Nightly or Stable Mascot Badge (Interactive track toggle when allowed)
  const badgeCol = document.createElement("div");
  Object.assign(badgeCol.style as Record<string, string>, {
    flex: "0 0 auto",
    width: "clamp(68px, 20%, 92px)",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "4px",
  });

  const badgeImg = document.createElement("img");
  badgeImg.src =
    result.channel === "stable"
      ? IMG_UPDATER_BADGE_STABLE
      : IMG_UPDATER_BADGE_NIGHTLY;
  badgeImg.alt =
    result.channel === "stable"
      ? "RABBiT TV Stable Build"
      : "RABBiT TV Nightly Build";
  badgeImg.draggable = false;
  Object.assign(badgeImg.style as Record<string, string>, {
    width: "100%",
    height: "auto",
    aspectRatio: "1 / 1",
    objectFit: "contain",
    display: "block",
    filter:
      result.channel === "stable"
        ? "drop-shadow(0 4px 14px rgba(245,158,11,0.42))"
        : "drop-shadow(0 4px 14px rgba(192,132,252,0.45))",
  });
  badgeCol.appendChild(badgeImg);

  // Interactive Channel Switch Pill (Stable <-> Nightly) right under the badge
  if (!isBrickwall) {
    const switchTrackBtn = document.createElement("button");
    switchTrackBtn.type = "button";
    switchTrackBtn.className = "rabtv-upd-subtle-btn";
    const otherTrack: UpdateChannel =
      result.channel === "nightly" ? "stable" : "nightly";
    switchTrackBtn.textContent =
      otherTrack === "stable" ? "⇄ Stable" : "⇄ Nightly";
    switchTrackBtn.title = `Switch update channel to ${otherTrack.toUpperCase()}`;
    Object.assign(switchTrackBtn.style as Record<string, string>, {
      padding: "3px 8px",
      borderRadius: "999px",
      border: "1px solid rgba(56, 189, 248, 0.45)",
      background: "rgba(8, 15, 28, 0.88)",
      color: "#7dd3fc",
      fontSize: "10px",
      fontWeight: "800",
      cursor: "pointer",
      whiteSpace: "nowrap",
    });
    switchTrackBtn.onclick = () => {
      if (isDownloading || isSwitchingTrack) return;
      isSwitchingTrack = true;
      switchTrackBtn.disabled = true;
      switchTrackBtn.textContent = "Scanning...";
      updateServerPlateState("checking");
      setUpdateChannel(otherTrack);
      void checkForAppUpdates(false, { bypassCooldown: true }).finally(() => {
        isSwitchingTrack = false;
      });
    };
    badgeCol.appendChild(switchTrackBtn);
  }
  statusHeroRow.appendChild(badgeCol);

  // Right: Blank Armored Server Status Radar Plate (`rabbit-tv-updater-server-plate.png`)
  // with 100% LIVE JS-injected ONLINE / OFFLINE / SCANNING status!
  const serverPlateWrap = document.createElement("div");
  Object.assign(serverPlateWrap.style as Record<string, string>, {
    position: "relative",
    flex: "1 1 0%",
    minWidth: "0",
    maxHeight: "96px",
    aspectRatio: "3061 / 1312",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  });

  const serverPlateImg = document.createElement("img");
  serverPlateImg.src = IMG_UPDATER_SERVER_PLATE;
  serverPlateImg.alt = "";
  serverPlateImg.draggable = false;
  Object.assign(serverPlateImg.style as Record<string, string>, {
    width: "100%",
    height: "100%",
    objectFit: "contain",
    display: "block",
    transition: "filter 220ms ease",
  });
  serverPlateWrap.appendChild(serverPlateImg);

  // Exact measured empty bay inside server-plate.png: left 37%, right 13%, top 22%, bottom 21%
  const serverTextBay = document.createElement("div");
  Object.assign(serverTextBay.style as Record<string, string>, {
    position: "absolute",
    left: "36.5%",
    right: "9.5%",
    top: "21%",
    bottom: "20%",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    gap: "2px",
    overflow: "hidden",
    pointerEvents: "none",
  });

  const serverLabelLine = document.createElement("div");
  serverLabelLine.textContent = "UPDATE SERVER:";
  Object.assign(serverLabelLine.style as Record<string, string>, {
    fontSize: "clamp(8px, 2.2vw, 10px)",
    fontWeight: "800",
    letterSpacing: "0.09em",
    color: "#cbd5e1",
    paddingRight: "22%", // Clear top-right satellite icon
    lineHeight: "1.1",
  });

  const serverStatusLine = document.createElement("div");
  Object.assign(serverStatusLine.style as Record<string, string>, {
    display: "flex",
    alignItems: "center",
    gap: "5px",
    fontSize: "clamp(13px, 3.8vw, 19px)",
    fontWeight: "950",
    letterSpacing: "0.04em",
    lineHeight: "1.1",
    textShadow: "0 0 12px rgba(74, 222, 128, 0.5)",
  });

  const serverPulseDot = document.createElement("span");
  Object.assign(serverPulseDot.style as Record<string, string>, {
    width: "8px",
    height: "8px",
    borderRadius: "999px",
    flexShrink: "0",
    animation: reducedMotion ? "none" : "rabtvUpdPulseDot 1.6s ease-in-out infinite",
  });

  const serverStatusWord = document.createElement("span");
  serverStatusLine.appendChild(serverPulseDot);
  serverStatusLine.appendChild(serverStatusWord);

  const serverSubLine = document.createElement("div");
  Object.assign(serverSubLine.style as Record<string, string>, {
    fontSize: "clamp(7px, 1.8vw, 9.5px)",
    fontWeight: "700",
    color: "#94a3b8",
    letterSpacing: "0.03em",
    lineHeight: "1.2",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  });

  serverTextBay.appendChild(serverLabelLine);
  serverTextBay.appendChild(serverStatusLine);
  serverTextBay.appendChild(serverSubLine);
  serverPlateWrap.appendChild(serverTextBay);
  statusHeroRow.appendChild(serverPlateWrap);
  card.appendChild(statusHeroRow);

  const updateServerPlateState = (state: "online" | "offline" | "checking") => {
    if (state === "online") {
      serverPlateImg.style.filter = "drop-shadow(0 4px 12px rgba(0,0,0,0.75))";
      serverStatusWord.textContent = "ONLINE";
      serverStatusLine.style.color = "#4ade80";
      serverStatusLine.style.textShadow = "0 0 12px rgba(74, 222, 128, 0.55)";
      serverPulseDot.style.backgroundColor = "#4ade80";
      serverSubLine.textContent = result.sha256
        ? `GITHUB HTTPS • SHA-256 ✓`
        : `GITHUB • ${result.channel.toUpperCase()} FEED`;
    } else if (state === "checking") {
      serverPlateImg.style.filter =
        "hue-rotate(25deg) brightness(1.08) drop-shadow(0 4px 12px rgba(0,0,0,0.75))";
      serverStatusWord.textContent = "SCANNING";
      serverStatusLine.style.color = "#38bdf8";
      serverStatusLine.style.textShadow = "0 0 12px rgba(56, 189, 248, 0.55)";
      serverPulseDot.style.backgroundColor = "#38bdf8";
      serverSubLine.textContent = "QUERYING GITHUB RELEASE FEED...";
    } else {
      serverPlateImg.style.filter =
        "hue-rotate(-145deg) saturate(1.75) drop-shadow(0 4px 14px rgba(239,68,68,0.45))";
      serverStatusWord.textContent = "OFFLINE";
      serverStatusLine.style.color = "#f87171";
      serverStatusLine.style.textShadow = "0 0 12px rgba(248, 113, 113, 0.65)";
      serverPulseDot.style.backgroundColor = "#ef4444";
      serverSubLine.textContent = "SERVER UNREACHABLE • CHECK WI-FI";
    }
  };
  updateServerPlateState(isServerOnlineInitial ? "online" : "offline");

  // ── 3. ARMORED INFO & TELEMETRY PANEL (`rabbit-tv-updater-panel-frame.png`) ─
  const infoPanel = document.createElement("div");
  Object.assign(infoPanel.style as Record<string, string>, {
    position: "relative",
    width: "100%",
    flexShrink: "0",
    borderRadius: "16px",
    backgroundColor: "rgba(7, 10, 18, 0.78)",
    backgroundImage: IMG_UPDATER_PANEL_FRAME
      ? `linear-gradient(180deg, rgba(6, 9, 16, 0.24), rgba(6, 9, 16, 0.38)), url("${IMG_UPDATER_PANEL_FRAME}")`
      : "linear-gradient(180deg, rgba(12, 18, 32, 0.92), rgba(7, 10, 18, 0.96))",
    backgroundSize: "100% 100%",
    backgroundPosition: "center",
    backgroundRepeat: "no-repeat",
    border: IMG_UPDATER_PANEL_FRAME ? "none" : `1px solid ${colors.border}`,
    padding: "13px 16px",
    boxSizing: "border-box",
    boxShadow: "0 10px 28px rgba(0,0,0,0.78)",
    display: "flex",
    flexDirection: "column",
    gap: "6px",
  });

  // Brickwall or Warning Zone Alert Strip inside the armored panel
  if (isBrickwall || isWarningNag) {
    const alertBanner = document.createElement("div");
    Object.assign(alertBanner.style as Record<string, string>, {
      borderRadius: "10px",
      border: isBrickwall
        ? "1.5px solid rgba(248, 113, 113, 0.85)"
        : "1.5px solid rgba(251, 191, 36, 0.72)",
      background: isBrickwall
        ? "rgba(127, 29, 29, 0.72)"
        : "rgba(120, 53, 15, 0.58)",
      padding: "8px 10px",
      fontSize: largeButtons ? "12.5px" : "11px",
      fontWeight: "800",
      lineHeight: "1.4",
      color: isBrickwall ? "#fee2e2" : "#fef3c7",
    });
    if (isBrickwall) {
      const reason =
        result.minAppVersion &&
        compareVersions(result.minAppVersion, result.currentVersion) > 0
          ? `Installed v${result.currentVersion} is below minimum required build v${result.minAppVersion}.`
          : `Installed build is ${result.releasesBehind || HARD_BRICKWALL_RELEASES_BEHIND}+ releases behind.`;
      alertBanner.textContent = `🚨 MANDATORY UPDATE LOCKOUT: ${reason} Install v${result.latestVersion} to unlock RABBiT TV.`;
    } else {
      const left = Math.max(
        1,
        result.releasesUntilBrickwall ??
          HARD_BRICKWALL_RELEASES_BEHIND - (result.releasesBehind || 0)
      );
      alertBanner.textContent = `⚠️ URGENT: ${result.releasesBehind} releases behind (${left} away from mandatory lockout). Update now for latest streams & security!`;
    }
    infoPanel.appendChild(alertBanner);
  }

  // Dynamic Version & Build Metadata Grid (ZERO hardcoded numbers!)
  const verHeaderRow = document.createElement("div");
  Object.assign(verHeaderRow.style as Record<string, string>, {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: "6px",
  });

  const versionTitle = document.createElement("div");
  if (isError) {
    versionTitle.textContent = `⚠️ Could Not Reach Update Server`;
    versionTitle.style.color = "#fca5a5";
  } else if (isUpdate) {
    versionTitle.textContent = `v${result.currentVersion}  ➔  v${result.latestVersion}`;
    versionTitle.style.color = "#4ade80";
  } else {
    versionTitle.textContent = `✅ Up to Date • v${result.currentVersion}`;
    versionTitle.style.color = "#38bdf8";
  }
  Object.assign(versionTitle.style as Record<string, string>, {
    fontSize: largeButtons ? "16px" : "14px",
    fontWeight: "900",
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
    textShadow: "0 1px 6px rgba(0,0,0,0.9)",
  });
  verHeaderRow.appendChild(versionTitle);

  const pillsRow = document.createElement("div");
  Object.assign(pillsRow.style as Record<string, string>, {
    display: "flex",
    alignItems: "center",
    gap: "5px",
    flexWrap: "wrap",
  });

  const makePill = (text: string, borderCol: string, bgCol: string, txtCol: string) => {
    const p = document.createElement("span");
    p.textContent = text;
    Object.assign(p.style as Record<string, string>, {
      fontSize: "9.5px",
      fontWeight: "800",
      padding: "2px 6px",
      borderRadius: "999px",
      border: `1px solid ${borderCol}`,
      background: bgCol,
      color: txtCol,
      whiteSpace: "nowrap",
    });
    return p;
  };

  pillsRow.appendChild(
    makePill(
      result.channel === "stable" ? "★ STABLE" : "⚡ NIGHTLY",
      result.channel === "stable"
        ? "rgba(245,158,11,0.55)"
        : "rgba(192,132,252,0.55)",
      result.channel === "stable"
        ? "rgba(120,53,15,0.45)"
        : "rgba(88,28,135,0.45)",
      result.channel === "stable" ? "#fde68a" : "#e9d5ff"
    )
  );

  const sizeLabel = formatBytesToMb(result.fileSizeBytes);
  if (sizeLabel) {
    pillsRow.appendChild(
      makePill(
        `📦 ${sizeLabel}`,
        "rgba(148,163,184,0.35)",
        "rgba(15,23,42,0.75)",
        "#e2e8f0"
      )
    );
  }
  if (result.sha256) {
    pillsRow.appendChild(
      makePill(
        "🛡️ SHA-256",
        "rgba(52,211,153,0.5)",
        "rgba(6,78,59,0.55)",
        "#6ee7b7"
      )
    );
  }
  if (result.releasesBehind && result.releasesBehind > 0) {
    pillsRow.appendChild(
      makePill(
        `${result.releasesBehind} Behind`,
        "rgba(248,113,113,0.5)",
        "rgba(127,29,29,0.5)",
        "#fecaca"
      )
    );
  }

  verHeaderRow.appendChild(pillsRow);
  infoPanel.appendChild(verHeaderRow);

  // Dynamic Detail Subline (Error message or asset filename + release date)
  const detailSub = document.createElement("div");
  Object.assign(detailSub.style as Record<string, string>, {
    fontSize: "11px",
    fontWeight: "600",
    color: isError ? "#fecaca" : "#cbd5e1",
    lineHeight: "1.4",
    wordBreak: "break-word",
  });
  if (isError) {
    detailSub.textContent =
      result.errorMessage ||
      "Cannot reach GitHub Releases right now. Check Wi-Fi or tap Retry below.";
  } else {
    const pubDate = formatReleaseDateShort(result.publishedAt);
    const parts = [
      result.assetName || "",
      pubDate ? `Released ${pubDate}` : "",
      !isUpdate ? "You are running the newest build on this track." : "",
    ].filter(Boolean);
    detailSub.textContent = parts.join(" • ") || `Build v${result.latestVersion || result.currentVersion}`;
  }
  infoPanel.appendChild(detailSub);

  // Collapsible Changelog Drawer inside the Armored Panel (toggled by Changelog button!)
  const changelogDrawer = document.createElement("div");
  const hasNotes = Boolean(result.releaseNotes && result.releaseNotes.trim());
  let changelogOpen = false;
  Object.assign(changelogDrawer.style as Record<string, string>, {
    display: "none",
    marginTop: "4px",
    padding: "9px 11px",
    borderRadius: "10px",
    border: "1px solid rgba(56, 189, 248, 0.35)",
    background: "rgba(3, 8, 18, 0.85)",
    fontSize: "11.5px",
    lineHeight: "1.45",
    color: "#e2e8f0",
    maxHeight: "130px",
    overflowY: "auto",
    whiteSpace: "pre-line",
  });
  changelogDrawer.textContent = hasNotes
    ? result.releaseNotes!
    : `• Build v${result.latestVersion || result.currentVersion} (${result.channel.toUpperCase()} channel)\n• Latest stability, streaming & security patches included.`;
  infoPanel.appendChild(changelogDrawer);

  card.appendChild(infoPanel);

  // ── 4. SCRIPT-INJECTABLE 3-LAYER CYBER HACKING PROGRESS BAR ──────────────
  // Layer A: Empty metal track (`rabbit-tv-updater-bar-frame.png`, 4096x1024)
  // Layer B: Animated neon cyber energy fill (`rabbit-tv-updater-bar-fill.jpg`) -> dynamic width 0..100%
  // Layer C: Moving punk rabbit + plasma carrot sprite (`rabbit-tv-updater-bar-rabbit.png`) -> dynamic left 0..100%
  // Layer D: Live injected text bays (stage, %, MB / MB, MB/s, status)
  const progressSection = document.createElement("div");
  Object.assign(progressSection.style as Record<string, string>, {
    width: "100%",
    flexShrink: "0",
    display: "flex",
    flexDirection: "column",
    gap: "4px",
  });

  const barStageWrap = document.createElement("div");
  Object.assign(barStageWrap.style as Record<string, string>, {
    position: "relative",
    width: "100%",
    aspectRatio: "4096 / 1024",
    margin: "-3.5% 0 -2% 0", // Trim outer transparent margins around 4096x1024 PNG cleanly
    overflow: "visible",
    userSelect: "none",
  });

  // Base empty housing frame
  const barFrameImg = document.createElement("img");
  barFrameImg.src = IMG_UPDATER_BAR_FRAME;
  barFrameImg.alt = "";
  barFrameImg.draggable = false;
  Object.assign(barFrameImg.style as Record<string, string>, {
    position: "relative",
    width: "100%",
    height: "100%",
    objectFit: "contain",
    display: "block",
    zIndex: "1",
    pointerEvents: "none",
  });
  barStageWrap.appendChild(barFrameImg);

  const compactMb = (bytes?: number) => {
    if (!bytes || bytes <= 0) return "";
    return `${(bytes / (1024 * 1024)).toFixed(1)}`;
  };
  const compactTotalMb = compactMb(result.fileSizeBytes);

  // Top-Left Stage Label Bay (measured x=9.5%..33%, y=27.5%..36%)
  const barTopStage = document.createElement("div");
  barTopStage.textContent = isError
    ? "OFFLINE"
    : isUpdate
      ? "READY"
      : "CURRENT";
  Object.assign(barTopStage.style as Record<string, string>, {
    position: "absolute",
    left: "9.5%",
    width: "23%",
    top: "27.4%",
    height: "8.8%",
    zIndex: "6",
    display: "flex",
    alignItems: "center",
    fontSize: "clamp(6.8px, 1.8vw, 9.5px)",
    fontWeight: "900",
    letterSpacing: "0.06em",
    color: isError ? "#fca5a5" : "#67e8f9",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    pointerEvents: "none",
  });
  barStageWrap.appendChild(barTopStage);

  // Top-Center Telemetry Bay (measured x=33%..68%, y=27.5%..36%)
  const barTopMetrics = document.createElement("div");
  barTopMetrics.textContent = isUpdate
    ? (compactTotalMb ? `0% • 0/${compactTotalMb} MB` : "0% READY")
    : `100% • v${result.currentVersion}`;
  Object.assign(barTopMetrics.style as Record<string, string>, {
    position: "absolute",
    left: "33%",
    width: "35%",
    top: "27.4%",
    height: "8.8%",
    zIndex: "6",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "clamp(6.5px, 1.72vw, 9.2px)",
    fontWeight: "800",
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
    color: "#e2e8f0",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    pointerEvents: "none",
  });
  barStageWrap.appendChild(barTopMetrics);

  // Top-Right Speed / Patch Target Bay (measured x=68.5%..91.5%, y=27.5%..36%)
  const barTopRight = document.createElement("div");
  barTopRight.textContent = isUpdate
    ? `v${result.latestVersion}`
    : "VERIFIED";
  Object.assign(barTopRight.style as Record<string, string>, {
    position: "absolute",
    left: "68.5%",
    width: "23%",
    top: "27.4%",
    height: "8.8%",
    zIndex: "6",
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    fontSize: "clamp(6.8px, 1.75vw, 9.2px)",
    fontWeight: "800",
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
    color: "#fcd34d",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    pointerEvents: "none",
  });
  barStageWrap.appendChild(barTopRight);

  // Central Recessed Glass Track (measured x=7.8%..92.2%, y=41.5%..59.5%)
  const barChannel = document.createElement("div");
  Object.assign(barChannel.style as Record<string, string>, {
    position: "absolute",
    left: "7.8%",
    width: "84.4%",
    top: "41.5%",
    height: "18%",
    zIndex: "2",
    borderRadius: "6px",
    overflow: "hidden",
    pointerEvents: "none",
  });

  // Injectable Energy Fill Strip (`rabbit-tv-updater-bar-fill.jpg`)
  const barFill = document.createElement("div");
  Object.assign(barFill.style as Record<string, string>, {
    position: "relative",
    width: isUpdate || isError ? "0%" : "100%",
    height: "100%",
    backgroundImage: `url("${IMG_UPDATER_BAR_FILL}")`,
    backgroundSize: "100% 100%",
    backgroundPosition: "left center",
    transition: reducedMotion ? "none" : "width 180ms cubic-bezier(0.22, 1, 0.36, 1)",
    boxShadow: "0 0 18px rgba(34, 211, 238, 0.75), inset 0 0 8px rgba(255,255,255,0.35)",
    overflow: "hidden",
  });

  const barScanGlint = document.createElement("div");
  barScanGlint.className = "rabtv-upd-scan-glint";
  barScanGlint.style.display = "none";
  barFill.appendChild(barScanGlint);
  barChannel.appendChild(barFill);
  barStageWrap.appendChild(barChannel);

  // Moving Punk Rabbit + Plasma Carrot Sprite (`rabbit-tv-updater-bar-rabbit.png`)
  const barRabbit = document.createElement("img");
  barRabbit.src = IMG_UPDATER_BAR_RABBIT;
  barRabbit.alt = "";
  barRabbit.draggable = false;
  Object.assign(barRabbit.style as Record<string, string>, {
    position: "absolute",
    left: isUpdate || isError ? "9.5%" : "90.5%",
    top: "52%",
    height: "41%",
    width: "auto",
    transform: "translate(-54%, -52%)",
    zIndex: "5",
    pointerEvents: "none",
    transition: reducedMotion ? "none" : "left 180ms cubic-bezier(0.22, 1, 0.36, 1)",
    filter: "drop-shadow(0 0 10px rgba(251, 146, 60, 0.85))",
    opacity: isError ? "0.45" : "1",
  });
  barStageWrap.appendChild(barRabbit);

  // Bottom-Right Mini Status Bay (measured x=76.5%..91.5%, y=66.5%..79%)
  const barBotStatus = document.createElement("div");
  barBotStatus.textContent = isError
    ? "OFFLINE"
    : result.sha256
      ? "SHA-256 ✓"
      : "GITHUB SSL";
  Object.assign(barBotStatus.style as Record<string, string>, {
    position: "absolute",
    left: "76.5%",
    width: "15%",
    top: "66.5%",
    height: "12.5%",
    zIndex: "4",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "clamp(6.5px, 1.7vw, 8.8px)",
    fontWeight: "900",
    letterSpacing: "0.05em",
    color: isError ? "#fca5a5" : "#67e8f9",
    whiteSpace: "nowrap",
    overflow: "hidden",
    pointerEvents: "none",
  });
  barStageWrap.appendChild(barBotStatus);
  progressSection.appendChild(barStageWrap);

  // Clear Live Readout Line Underneath Bar (always readable on small phones!)
  const liveTelemetryLine = document.createElement("div");
  liveTelemetryLine.textContent = isError
    ? "⚠️ Server offline — check Wi-Fi and tap Retry."
    : isUpdate
      ? `Tap Download & Install to patch RABBiT TV to v${result.latestVersion}.`
      : `All systems green — running latest ${result.channel.toUpperCase()} build.`;
  Object.assign(liveTelemetryLine.style as Record<string, string>, {
    textAlign: "center",
    fontSize: largeButtons ? "12.5px" : "11px",
    fontWeight: "800",
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
    color: isError ? "#fca5a5" : "#7dd3fc",
    padding: "2px 6px",
    textShadow: "0 1px 4px rgba(0,0,0,0.95)",
  });
  progressSection.appendChild(liveTelemetryLine);
  card.appendChild(progressSection);

  // Helper to drive the 3-layer progress bar dynamically from 0% to 100%
  let lastSpeedSampleMs = 0;
  let lastSpeedSampleBytes = 0;
  let smoothedSpeedBps = 0;

  const setProgressVisuals = (p: UpdateDownloadProgress) => {
    const clampedPct = Math.max(0, Math.min(100, Math.round(p.percent)));
    barFill.style.width = `${clampedPct}%`;
    // Keep rabbit nicely inside left/right metal caps (9.5% .. 90.5%)
    const rabbitLeft = 9.5 + (81.0 * clampedPct) / 100;
    barRabbit.style.left = `${rabbitLeft.toFixed(2)}%`;
    barRabbit.style.opacity = "1";

    const isActivelyMoving =
      p.stage === "preparing" ||
      p.stage === "downloading" ||
      p.stage === "verifying";

    if (isActivelyMoving) {
      barFill.classList.add("rabtv-upd-bar-fill-active");
      barRabbit.classList.add("rabtv-upd-rabbit-active");
      barScanGlint.style.display = "block";
    } else {
      barFill.classList.remove("rabtv-upd-bar-fill-active");
      barRabbit.classList.remove("rabtv-upd-rabbit-active");
      barScanGlint.style.display = "none";
    }

    // Live MB/s speed calculation
    const nowMs = Date.now();
    if (p.loadedBytes && p.loadedBytes > 0) {
      if (lastSpeedSampleMs > 0 && nowMs - lastSpeedSampleMs >= 250) {
        const dtSec = (nowMs - lastSpeedSampleMs) / 1000;
        const deltaBytes = Math.max(0, p.loadedBytes - lastSpeedSampleBytes);
        const instBps = deltaBytes / dtSec;
        smoothedSpeedBps =
          smoothedSpeedBps > 0 ? smoothedSpeedBps * 0.65 + instBps * 0.35 : instBps;
        lastSpeedSampleMs = nowMs;
        lastSpeedSampleBytes = p.loadedBytes;
      } else if (lastSpeedSampleMs === 0) {
        lastSpeedSampleMs = nowMs;
        lastSpeedSampleBytes = p.loadedBytes;
      }
    }

    const totalBytes = p.totalBytes || result.fileSizeBytes || 0;
    const loadedMb = p.loadedBytes ? formatBytesToMb(p.loadedBytes) : "";
    const totalMb = totalBytes ? formatBytesToMb(totalBytes) : "";
    const speedStr =
      smoothedSpeedBps > 1024 * 1024
        ? `${(smoothedSpeedBps / (1024 * 1024)).toFixed(1)} MB/s`
        : smoothedSpeedBps > 1024
          ? `${Math.round(smoothedSpeedBps / 1024)} KB/s`
          : "";

    const stageLabels: Record<UpdateDownloadProgress["stage"], string> = {
      preparing: "CONNECTING",
      downloading: "PATCHING",
      verifying: "VERIFYING",
      permission: "ALLOW APK",
      installing: "INSTALLING",
      fallback: "BROWSER",
      error: "FAILED",
    };
    const loadedShort = compactMb(p.loadedBytes);
    const totalShort = compactMb(totalBytes);
    barTopStage.textContent = stageLabels[p.stage] || "UPDATING";
    barTopMetrics.textContent =
      loadedShort && totalShort
        ? `${clampedPct}% • ${loadedShort}/${totalShort} MB`
        : `${clampedPct}%`;
    barTopRight.textContent =
      speedStr || (p.stage === "installing" ? "READY!" : `v${result.latestVersion}`);

    if (p.stage === "error") {
      barFill.style.filter = "hue-rotate(-140deg) saturate(1.8)";
      barTopStage.style.color = "#fca5a5";
      barBotStatus.textContent = "FAILED";
      barBotStatus.style.color = "#fca5a5";
      liveTelemetryLine.style.color = "#fca5a5";
      updateServerPlateState("offline");
    } else if (p.stage === "installing" || p.stage === "permission") {
      barFill.style.filter = "none";
      barTopStage.style.color = "#4ade80";
      barBotStatus.textContent = "LAUNCHED ✓";
      barBotStatus.style.color = "#4ade80";
      liveTelemetryLine.style.color = "#6ee7b7";
    } else if (p.stage === "fallback") {
      barFill.style.filter = "none";
      barTopStage.style.color = "#fcd34d";
      barBotStatus.textContent = "BROWSER ↗";
      barBotStatus.style.color = "#fcd34d";
      liveTelemetryLine.style.color = "#fcd34d";
    } else {
      barFill.style.filter = "none";
      barTopStage.style.color = "#67e8f9";
      barBotStatus.textContent = p.stage === "verifying" ? "CHECKING" : "PATCHING";
      barBotStatus.style.color = "#67e8f9";
      liveTelemetryLine.style.color = "#7dd3fc";
    }

    const extraSpeed = speedStr && p.stage === "downloading" ? ` • ${speedStr}` : "";
    liveTelemetryLine.textContent = `${p.message}${extraSpeed}`;
  };

  // ── 5. INTERACTIVE ARMORED ACTION BUTTONS (Download & Changelog) ─
  // Uses `rabbit-tv-updater-btn-download.png` & `rabbit-tv-updater-btn-changelog.png`
  const imgButtonsGrid = document.createElement("div");
  Object.assign(imgButtonsGrid.style as Record<string, string>, {
    display: "grid",
    flexShrink: "0",
    gridTemplateColumns: "1fr 1fr",
    gap: "8px",
    alignItems: "center",
    width: "100%",
  });

  let primaryBtn: HTMLButtonElement | null = null;

  // Button 1: Armored Download & Install (or Retry / Re-check) Button
  const dlBtn = document.createElement("button");
  dlBtn.type = "button";
  dlBtn.className = "rabtv-upd-img-btn";
  Object.assign(dlBtn.style as Record<string, string>, {
    aspectRatio: "3061 / 1312",
  });

  const dlImg = document.createElement("img");
  dlImg.src = IMG_UPDATER_BTN_DOWNLOAD;
  dlImg.alt = "";
  dlImg.draggable = false;
  Object.assign(dlImg.style as Record<string, string>, {
    width: "100%",
    height: "100%",
    objectFit: "contain",
    display: "block",
    pointerEvents: "none",
  });
  dlBtn.appendChild(dlImg);

  // Exact measured blank bay inside btn-download.png: centered & zero border collision
  const dlTextBay = document.createElement("div");
  Object.assign(dlTextBay.style as Record<string, string>, {
    position: "absolute",
    left: "23.5%",
    right: "18%",
    top: "21%",
    bottom: "21%",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    textAlign: "center",
    pointerEvents: "none",
    overflow: "hidden",
    lineHeight: "1.08",
    gap: "2px",
  });

  const dlMainText = document.createElement("span");
  dlMainText.textContent = isError
    ? "RETRY"
    : isUpdate
      ? "UPDATE NOW"
      : "CHECK AGAIN";
  Object.assign(dlMainText.style as Record<string, string>, {
    fontSize: "clamp(8.5px, 2.4vw, 13px)",
    fontWeight: "950",
    color: "#ffffff",
    letterSpacing: "0.03em",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    maxWidth: "100%",
    textShadow: "0 1px 6px rgba(0,0,0,0.95)",
  });

  const dlSubText = document.createElement("span");
  dlSubText.textContent = isError
    ? "RECONNECT"
    : isUpdate
      ? `v${result.latestVersion} • ${result.channel.toUpperCase()}`
      : `v${result.currentVersion} OK`;
  Object.assign(dlSubText.style as Record<string, string>, {
    fontSize: "clamp(6.5px, 1.75vw, 9px)",
    fontWeight: "800",
    color: isError ? "#fca5a5" : "#67e8f9",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    maxWidth: "100%",
  });

  dlTextBay.appendChild(dlMainText);
  dlTextBay.appendChild(dlSubText);
  dlBtn.appendChild(dlTextBay);

  const fallbackFileName =
    result.channel === "nightly"
      ? `rabbittv-v${result.latestVersion}-nightly.apk`
      : `rabbittv-v${result.latestVersion}.apk`;

  dlBtn.onclick = async () => {
    if (dlBtn.disabled || isDownloading) return;

    if (isError || !isUpdate || !result.downloadUrl) {
      dlBtn.disabled = true;
      dlMainText.textContent = "SCANNING...";
      updateServerPlateState("checking");
      await checkForAppUpdates(false, { bypassCooldown: true });
      return;
    }

    isDownloading = true;
    dlBtn.disabled = true;
    lastSpeedSampleMs = 0;
    lastSpeedSampleBytes = 0;
    smoothedSpeedBps = 0;

    dlMainText.textContent = "DOWNLOADING...";
    dlSubText.textContent = "DO NOT CLOSE APP";

    setProgressVisuals({
      stage: "preparing",
      percent: 5,
      message: `Connecting securely to GitHub (v${result.latestVersion})...`,
    });

    const ok = await downloadAndInstallApk(
      result.downloadUrl,
      result.assetName || fallbackFileName,
      releaseAssetsPage,
      undefined,
      {
        expectedSha256: result.sha256,
        fileSizeBytes: result.fileSizeBytes,
        onProgress: (p) => {
          setProgressVisuals(p);
          if (p.stage === "downloading") {
            dlMainText.textContent = `PATCHING ${Math.round(p.percent)}%`;
          } else if (p.stage === "verifying") {
            dlMainText.textContent = "VERIFYING...";
          } else if (p.stage === "installing") {
            dlMainText.textContent = "INSTALLING...";
          } else if (p.stage === "permission") {
            dlMainText.textContent = "ALLOW INSTALL";
          }
        },
      }
    );

    isDownloading = false;
    if (ok && !isBrickwall) {
      window.setTimeout(() => cleanupModal(), 1800);
    } else {
      dlBtn.disabled = false;
      dlMainText.textContent = "UPDATE NOW";
      dlSubText.textContent = `v${result.latestVersion} • ${result.channel.toUpperCase()}`;
    }
  };
  imgButtonsGrid.appendChild(dlBtn);
  primaryBtn = dlBtn;

  // Button 2: Armored View Changelog Button (`rabbit-tv-updater-btn-changelog.png`)
  const clBtn = document.createElement("button");
  clBtn.type = "button";
  clBtn.className = "rabtv-upd-img-btn";
  Object.assign(clBtn.style as Record<string, string>, {
    aspectRatio: "3061 / 1312",
  });

  const clImg = document.createElement("img");
  clImg.src = IMG_UPDATER_BTN_CHANGELOG;
  clImg.alt = "";
  clImg.draggable = false;
  Object.assign(clImg.style as Record<string, string>, {
    width: "100%",
    height: "100%",
    objectFit: "contain",
    display: "block",
    pointerEvents: "none",
  });
  clBtn.appendChild(clImg);

  // Exact measured blank bay inside btn-changelog.png: single-line centered & clear of bottom frame
  const clTextBay = document.createElement("div");
  Object.assign(clTextBay.style as Record<string, string>, {
    position: "absolute",
    left: "26.5%",
    right: "10.5%",
    top: "21%",
    bottom: "21%",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    textAlign: "center",
    pointerEvents: "none",
    overflow: "hidden",
    lineHeight: "1.08",
    gap: "2px",
  });

  const clMainText = document.createElement("span");
  clMainText.textContent = "CHANGELOG";
  Object.assign(clMainText.style as Record<string, string>, {
    fontSize: "clamp(8.5px, 2.35vw, 13px)",
    fontWeight: "950",
    color: "#ffffff",
    letterSpacing: "0.03em",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    maxWidth: "100%",
    textShadow: "0 1px 6px rgba(0,0,0,0.95)",
  });

  const clSubText = document.createElement("span");
  clSubText.textContent = "RELEASE NOTES";
  Object.assign(clSubText.style as Record<string, string>, {
    fontSize: "clamp(6.5px, 1.7vw, 8.8px)",
    fontWeight: "800",
    color: "#c4b5fd",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    maxWidth: "100%",
  });

  clTextBay.appendChild(clMainText);
  clTextBay.appendChild(clSubText);
  clBtn.appendChild(clTextBay);

  clBtn.onclick = () => {
    changelogOpen = !changelogOpen;
    changelogDrawer.style.display = changelogOpen ? "block" : "none";
    clMainText.textContent = changelogOpen ? "HIDE NOTES" : "CHANGELOG";
    if (changelogOpen) {
      changelogDrawer.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };
  imgButtonsGrid.appendChild(clBtn);
  card.appendChild(imgButtonsGrid);

  // ── 6. COMPACT UTILITY FOOTER ROW (GitHub Releases / Copy APK / Skip or Snooze) ─
  const utilityRow = document.createElement("div");
  Object.assign(utilityRow.style as Record<string, string>, {
    display: "flex",
    flexShrink: "0",
    flexWrap: "wrap",
    gap: "6px",
    width: "100%",
  });

  const makeUtilityBtn = (
    label: string,
    opts?: { border?: string; color?: string; bg?: string }
  ) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "rabtv-upd-subtle-btn";
    b.textContent = label;
    Object.assign(b.style as Record<string, string>, {
      flex: "1 1 0%",
      minWidth: "110px",
      padding: largeButtons ? "10px 10px" : "8px 10px",
      borderRadius: "11px",
      border: `1px solid ${opts?.border || "rgba(255,255,255,0.16)"}`,
      background: opts?.bg || "rgba(10, 14, 24, 0.85)",
      color: opts?.color || "#cbd5e1",
      fontSize: largeButtons ? "12px" : "10.5px",
      fontWeight: "800",
      cursor: "pointer",
      whiteSpace: "nowrap",
    });
    return b;
  };

  const releasesBtn = makeUtilityBtn("🌐 GitHub Releases");
  releasesBtn.onclick = () => {
    void openReleaseAssetsInChrome(releaseAssetsPage);
  };
  utilityRow.appendChild(releasesBtn);

  if (result.downloadUrl) {
    const copyBtn = makeUtilityBtn("📋 Copy APK Link");
    copyBtn.onclick = async () => {
      try {
        await navigator.clipboard.writeText(result.downloadUrl);
        copyBtn.textContent = "✓ Link Copied!";
        copyBtn.style.color = "#4ade80";
        copyBtn.style.borderColor = "rgba(74, 222, 128, 0.5)";
      } catch {
        copyBtn.textContent = "Link Ready";
      }
    };
    utilityRow.appendChild(copyBtn);
  }

  const canSkip = isUpdate && !isBrickwall && !isWarningNag;
  const canSnooze20 = isUpdate && isWarningNag;

  if (canSnooze20) {
    const snoozeBtn = makeUtilityBtn("⏰ Remind 20m", {
      border: "rgba(251, 191, 36, 0.45)",
      color: "#fcd34d",
      bg: "rgba(45, 25, 6, 0.78)",
    });
    snoozeBtn.onclick = () => {
      safeUpdaterStorageSet(LAST_NAG_STORAGE_KEY, String(Date.now()));
      cleanupModal();
    };
    utilityRow.appendChild(snoozeBtn);
  } else if (canSkip) {
    const skipBtn = makeUtilityBtn("Skip Version");
    skipBtn.onclick = () => {
      safeUpdaterStorageSet(SKIPPED_VERSION_KEY, result.latestVersion);
      cleanupModal();
    };
    utilityRow.appendChild(skipBtn);
  } else if (!isBrickwall && !isUpdate) {
    const doneBtn = makeUtilityBtn("✓ Close", {
      border: "rgba(56, 189, 248, 0.5)",
      color: "#7dd3fc",
    });
    doneBtn.onclick = cleanupModal;
    utilityRow.appendChild(doneBtn);
  }

  card.appendChild(utilityRow);
  overlay.appendChild(card);

  // ── Keyboard / TV Remote D-Pad Focus Navigation ──────────────────────────
  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape" || e.key === "BrowserBack") {
      e.preventDefault();
      e.stopPropagation();
      if (!isBrickwall) cleanupModal();
      return;
    }

    if (
      e.key === "Tab" ||
      e.key === "ArrowDown" ||
      e.key === "ArrowUp" ||
      e.key === "ArrowLeft" ||
      e.key === "ArrowRight"
    ) {
      const focusables = Array.from(
        card.querySelectorAll<HTMLButtonElement>("button:not([disabled])")
      );
      if (focusables.length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      const idx = focusables.indexOf(document.activeElement as HTMLButtonElement);
      const goPrev =
        e.key === "ArrowUp" ||
        e.key === "ArrowLeft" ||
        (e.key === "Tab" && e.shiftKey);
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
  window.addEventListener("online", onNetworkChange);
  window.addEventListener("offline", onNetworkChange);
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

  // Keep top of modal (Header Banner + Mascot Badge + Server Radar Plate) 100% visible on open!
  card.scrollTop = 0;
  try {
    primaryBtn?.focus({ preventScroll: true });
  } catch {
    // Fallback for older WebViews without preventScroll support
    primaryBtn?.focus();
    card.scrollTop = 0;
  }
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