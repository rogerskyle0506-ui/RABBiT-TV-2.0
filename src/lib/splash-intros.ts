// src/lib/splash-intros.ts
import { getCachedBrandingConfig, isSafeHttpsUrl } from "@/lib/admin-store";
import { triggerManualCloudSyncNow } from "@/lib/cloud-profile-sync";
import { getActiveProfileId, getHouseholdProfiles } from "@/lib/profiles";
import {
  getKidsModeLocked,
  getSavedSplashIntroConfig,
  saveSplashIntroConfig,
  type SplashIntroConfig,
  type SplashIntroMode,
} from "@/lib/settings";
import {
  isCurrentUserAdmin,
  isCurrentUserModerator,
  isCurrentUserScopedModeratorOnly,
  type SocialGovernanceDoc,
} from "@/lib/social-governance";

export const SPLASH_INTROS_UPDATED_EVENT = "rabtv_splash_intros_updated";

const GITHUB_OWNER = "rogerskyle0506-ui";
const GITHUB_REPO = "RABBiT-TV-2.0";
const SPLASH_FOLDER = "Splash-intros";

// Exclusive Moderator & Admin default splash intro
export const STAFF_SPLASH_FILENAME = "gemini_generated_video_50e69e2c.mp4";
export const DEFAULT_STANDARD_SPLASH_FILENAME =
  "gemini_generated_video_0470f1fe.mp4";

// Contains "cache" so cloud-profile-sync.ts keeps these strictly local-only
const REMOTE_CACHE_KEY = "rabtv_splash_intros_remote_cache_v1";
const LAST_PLAYED_CACHE_KEY = "rabtv_splash_last_played_cache_v1";
const REMOTE_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v)$/i;

// Verified fallback catalog (matches assets/Splash-intros/ in repo)
const FALLBACK_FILENAMES = [
  "gemini_generated_video_0470f1fe.mp4",
  "gemini_generated_video_9e25e863.mp4",
  "gemini_generated_video_50e69e2c.mp4",
  "gemini_generated_video_ed92fd15.mp4",
  "gemini_generated_video_9f500882.mp4",
  "gemini_generated_video_151c69e0.mp4",
];

/**
 * Build-Time Physical APK Auto-Bundler (Vite / Rolldown Native):
 * Eagerly bundles EVERY video inside /assets/Splash-intros/ straight into the
 * compiled APK & web build so splash intros play instantaneously from local
 * device storage with zero network wait or timeouts (100% offline-ready).
 * Any future videos added to GitHub later still stream automatically via the
 * 6-hour remote folder scan until the next APK rebuild bundles them too.
 */
const BUNDLED_SPLASH_INTROS_GLOB = import.meta.glob(
  [
    "/assets/Splash-intros/*.{mp4,webm,mov,m4v,MP4,WEBM,MOV,M4V}",
    "/assets/splash-intros/*.{mp4,webm,mov,m4v,MP4,WEBM,MOV,M4V}",
  ],
  {
    eager: true,
    query: "?url",
    import: "default",
  }
) as Record<string, string>;

interface BuildBundledSplashEntry {
  id: string;
  folder: string;
  bundledUrl: string;
}

const BUNDLED_URL_BY_FILENAME = new Map<string, string>();
const BUNDLED_SPLASH_FILES: BuildBundledSplashEntry[] = (() => {
  const results: BuildBundledSplashEntry[] = [];
  const entries = Object.entries(BUNDLED_SPLASH_INTROS_GLOB).sort(([a], [b]) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" })
  );
  for (const [fullPath, resolvedUrl] of entries) {
    const parts = fullPath.split("/").filter(Boolean);
    const filename = parts[parts.length - 1] || "";
    const folder = parts.length >= 2 ? parts[parts.length - 2] : SPLASH_FOLDER;
    if (
      filename &&
      VIDEO_EXT_RE.test(filename) &&
      typeof resolvedUrl === "string" &&
      resolvedUrl.length > 0
    ) {
      const key = filename.toLowerCase();
      if (!BUNDLED_URL_BY_FILENAME.has(key)) {
        BUNDLED_URL_BY_FILENAME.set(key, resolvedUrl);
        results.push({ id: filename, folder, bundledUrl: resolvedUrl });
      }
    }
  }
  return results;
})();

export interface SplashIntroItem {
  id: string; // exact filename with .mp4
  name: string; // full filename without extension
  folder: string;
  isStaffExclusive: boolean;
  isBundledLocally: boolean;
  sources: string[];
}

interface CachedRemotePayload {
  fetchedAt: number;
  files: string[];
}

export function stripVideoExtension(filename: string): string {
  return String(filename || "").replace(/\.[^/.]+$/, "").trim();
}

export function buildSplashVideoSources(
  filename: string,
  folder = SPLASH_FOLDER,
  bundledUrl?: string
): string[] {
  const clean = String(filename || "").trim();
  const encodedFolder = encodeURIComponent(folder);
  const encodedFile = encodeURIComponent(clean);
  const resolvedBundled =
    bundledUrl || BUNDLED_URL_BY_FILENAME.get(clean.toLowerCase()) || "";

  const urls: string[] = [];
  // 1. Physically bundled APK/local asset FIRST (instant playback, 0ms network wait, works offline!)
  if (resolvedBundled) {
    urls.push(resolvedBundled);
  }
  // 2. Direct GitHub raw mirrors as fallback for brand-new videos uploaded after the APK was compiled
  urls.push(
    `https://raw.githubusercontent.com/${GITHUB_OWNER}/${GITHUB_REPO}/main/assets/${encodedFolder}/${encodedFile}`,
    `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/raw/refs/heads/main/assets/${encodedFolder}/${encodedFile}`
  );
  return urls;
}

/**
 * Only the primary/main activating account on the device can edit the splash screen.
 * Kids profiles and secondary household profiles inherit the main account's chosen
 * splash screen automatically.
 *
 * Uses earliest-created non-kids profile (immune to Cloud Sync array reordering)
 * and always allows the main Admin account when not in Kids Mode.
 */
export function isMainDeviceAccountActive(): boolean {
  if (typeof window === "undefined") return true;
  if (getKidsModeLocked()) return false;

  try {
    const profiles = getHouseholdProfiles();
    const activeId = getActiveProfileId();
    const active =
      Array.isArray(profiles) && profiles.length > 0
        ? profiles.find((p) => p.id === activeId) || profiles[0]
        : null;

    if (active?.isKids) return false;

    // Primary Admin device account is always the main activating account (unless in a Kids profile)
    if (localStorage.getItem("rabtv_is_admin") === "true" || isCurrentUserAdmin()) {
      return true;
    }

    if (!Array.isArray(profiles) || profiles.length === 0) return true;

    const nonKidsProfiles = profiles.filter((p) => !p.isKids);
    if (nonKidsProfiles.length <= 1) return true;

    // Earliest createdAt non-kids profile is the original activating account even if Cloud Sync reorders the list
    const primaryAdult = [...nonKidsProfiles].sort(
      (a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0)
    )[0];

    return !active || !primaryAdult || active.id === primaryAdult.id;
  } catch {
    return true;
  }
}

/**
 * Returns true when the device's main account has Admin or Moderator privileges.
 */
export function isCurrentUserStaffForSplash(
  govDoc?: SocialGovernanceDoc | null
): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (localStorage.getItem("rabtv_is_admin") === "true") return true;
    if (isCurrentUserAdmin()) return true;
    if (govDoc && isCurrentUserModerator(govDoc)) return true;
    if (isCurrentUserModerator()) return true;
    if (isCurrentUserScopedModeratorOnly()) return true;
  } catch {
    // ignore
  }
  return false;
}

function readCachedRemoteFiles(): CachedRemotePayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(REMOTE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedRemotePayload;
    if (!parsed || !Array.isArray(parsed.files)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Returns every available splash video for the user's role tier:
 * - Build-time auto-scraped list from assets/Splash-intros/
 * - 6h cached live GitHub folder scan (discovers newly added .mp4s automatically)
 * - Verified offline fallback list
 * Regular users do not see the Mod/Admin exclusive video.
 */
export function getSplashIntroCatalog(options?: {
  includeStaff?: boolean;
}): SplashIntroItem[] {
  const includeStaff = options?.includeStaff ?? isCurrentUserStaffForSplash();

  const byId = new Map<string, SplashIntroItem>();

  const register = (
    filename: string,
    folder = SPLASH_FOLDER,
    bundledUrl?: string
  ) => {
    const clean = String(filename || "").trim();
    if (!clean || !VIDEO_EXT_RE.test(clean)) return;
    const key = clean.toLowerCase();
    const isStaffExclusive = key === STAFF_SPLASH_FILENAME.toLowerCase();
    if (isStaffExclusive && !includeStaff) return;
    if (byId.has(key)) return;

    const resolvedBundled = bundledUrl || BUNDLED_URL_BY_FILENAME.get(key);
    byId.set(key, {
      id: clean,
      name: stripVideoExtension(clean),
      folder,
      isStaffExclusive,
      isBundledLocally: Boolean(resolvedBundled),
      sources: buildSplashVideoSources(clean, folder, resolvedBundled),
    });
  };

  // Pin staff video at the top when unlocked for Moderators & Admins
  if (includeStaff) {
    register(STAFF_SPLASH_FILENAME, SPLASH_FOLDER);
  }

  for (const item of BUNDLED_SPLASH_FILES) {
    register(item.id, item.folder || SPLASH_FOLDER, item.bundledUrl);
  }

  const cached = readCachedRemoteFiles();
  if (cached?.files) {
    for (const file of cached.files) {
      register(file, SPLASH_FOLDER);
    }
  }

  for (const fallback of FALLBACK_FILENAMES) {
    register(fallback, SPLASH_FOLDER);
  }

  return Array.from(byId.values());
}

/**
 * Scrapes GitHub assets/Splash-intros/ in the background so future uploads
 * appear in the selector automatically without waiting for an APK rebuild.
 */
export async function syncRemoteSplashIntros(
  force = false
): Promise<SplashIntroItem[]> {
  if (typeof window === "undefined") return getSplashIntroCatalog();

  const cached = readCachedRemoteFiles();
  if (!force && cached && Date.now() - cached.fetchedAt < REMOTE_CACHE_TTL_MS) {
    return getSplashIntroCatalog();
  }

  try {
    const apiUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/assets/${encodeURIComponent(
      SPLASH_FOLDER
    )}`;
    const resp = await fetch(apiUrl, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!resp.ok) return getSplashIntroCatalog();

    const data = (await resp.json()) as Array<{
      name?: string;
      type?: string;
    }>;
    if (!Array.isArray(data)) return getSplashIntroCatalog();

    const files = data
      .filter(
        (entry) =>
          entry &&
          entry.type === "file" &&
          typeof entry.name === "string" &&
          VIDEO_EXT_RE.test(entry.name)
      )
      .map((entry) => entry.name as string)
      .sort((a, b) => a.localeCompare(b));

    if (files.length > 0) {
      localStorage.setItem(
        REMOTE_CACHE_KEY,
        JSON.stringify({ fetchedAt: Date.now(), files })
      );
      window.dispatchEvent(new Event(SPLASH_INTROS_UPDATED_EVENT));
    }
  } catch {
    // Offline or rate-limited: keep build-time & cached list
  }

  return getSplashIntroCatalog();
}

/**
 * Automatically applies the Mod/Admin splash video the first time an account
 * is promoted to Moderator or Admin (and pushes to Cloud Sync).
 * Once applied, any manual change the Mod or Admin makes afterward is preserved.
 * If demoted back to regular user, strips the staff video cleanly.
 */
export function reconcileSplashRoleDefault(
  govDoc?: SocialGovernanceDoc | null
): SplashIntroConfig {
  const isStaff = isCurrentUserStaffForSplash(govDoc);
  const current = getSavedSplashIntroConfig();

  if (isStaff && !current.staffDefaultApplied) {
    const promoted = saveSplashIntroConfig({
      mode: "single",
      selectedId: STAFF_SPLASH_FILENAME,
      staffDefaultApplied: true,
    });
    void Promise.resolve(triggerManualCloudSyncNow()).catch(() => {});
    return promoted;
  }

  if (!isStaff) {
    const hasStaffSingle =
      current.selectedId.toLowerCase() === STAFF_SPLASH_FILENAME.toLowerCase();
    const cleanedSelectedIds = current.selectedIds.filter(
      (id) => id.toLowerCase() !== STAFF_SPLASH_FILENAME.toLowerCase()
    );
    const idsChanged = cleanedSelectedIds.length !== current.selectedIds.length;

    if (hasStaffSingle || idsChanged || current.staffDefaultApplied) {
      const cleaned = saveSplashIntroConfig({
        selectedId: hasStaffSingle ? "" : current.selectedId,
        selectedIds: cleanedSelectedIds,
        staffDefaultApplied: false,
      });
      void Promise.resolve(triggerManualCloudSyncNow()).catch(() => {});
      return cleaned;
    }
  }

  return current;
}

/**
 * Updates the device-wide splash config (strictly limited to the main account)
 * and immediately triggers Cloud Sync so Web & other APK devices stay in sync.
 */
export function updateSplashIntroConfigByMainAccount(
  patch: Partial<Pick<SplashIntroConfig, "mode" | "selectedId" | "selectedIds">>
): { ok: boolean; config: SplashIntroConfig } {
  const current = getSavedSplashIntroConfig();
  if (!isMainDeviceAccountActive()) {
    return { ok: false, config: current };
  }

  const isStaff = isCurrentUserStaffForSplash();
  const allowedIds = new Set(
    getSplashIntroCatalog({ includeStaff: isStaff }).map((v) => v.id)
  );

  const nextMode: SplashIntroMode = patch.mode ?? current.mode;
  let nextSelectedId =
    patch.selectedId !== undefined ? patch.selectedId : current.selectedId;
  if (nextSelectedId && !allowedIds.has(nextSelectedId)) {
    nextSelectedId = "";
  }

  const rawSelectedIds =
    patch.selectedIds !== undefined ? patch.selectedIds : current.selectedIds;
  const nextSelectedIds = rawSelectedIds.filter((id) => allowedIds.has(id));

  const saved = saveSplashIntroConfig({
    mode: nextMode,
    selectedId: nextSelectedId,
    selectedIds: nextSelectedIds,
    staffDefaultApplied: isStaff ? true : current.staffDefaultApplied,
  });

  void Promise.resolve(triggerManualCloudSyncNow()).catch(() => {});
  return { ok: true, config: saved };
}

function pickRandomWithoutImmediateRepeat(
  pool: SplashIntroItem[]
): SplashIntroItem {
  if (pool.length <= 1) return pool[0];

  let lastPlayed = "";
  try {
    lastPlayed = localStorage.getItem(LAST_PLAYED_CACHE_KEY) || "";
  } catch {
    // ignore
  }

  const candidates = pool.filter((item) => item.id !== lastPlayed);
  const pickFrom = candidates.length > 0 ? candidates : pool;
  const chosen =
    pickFrom[Math.floor(Math.random() * pickFrom.length)] || pool[0];

  try {
    localStorage.setItem(LAST_PLAYED_CACHE_KEY, chosen.id);
  } catch {
    // ignore
  }

  return chosen;
}

/**
 * Resolves the prioritized playback URLs for launch or manual Sidebar preview.
 */
export function resolveActiveSplashSources(
  previewVideoId?: string
): string[] {
  const isStaff = isCurrentUserStaffForSplash();
  const catalog = getSplashIntroCatalog({ includeStaff: isStaff });
  if (catalog.length === 0) return [];

  const isPreview = Boolean(previewVideoId);

  if (isPreview && previewVideoId) {
    const match =
      catalog.find((v) => v.id === previewVideoId) ||
      catalog.find((v) => v.name === previewVideoId);
    return match ? [...match.sources] : [];
  }

  const config = reconcileSplashRoleDefault();
  if (config.mode === "off") return [];

  const defaultFallback =
    catalog.find(
      (v) =>
        v.id ===
        (isStaff ? STAFF_SPLASH_FILENAME : DEFAULT_STANDARD_SPLASH_FILENAME)
    ) || catalog[0];

  let chosen: SplashIntroItem = defaultFallback;

  if (config.mode === "random-all") {
    chosen = pickRandomWithoutImmediateRepeat(catalog);
  } else if (config.mode === "random-selected") {
    const customPool = catalog.filter((v) => config.selectedIds.includes(v.id));
    chosen = pickRandomWithoutImmediateRepeat(
      customPool.length > 0 ? customPool : catalog
    );
  } else {
    chosen =
      (config.selectedId
        ? catalog.find((v) => v.id === config.selectedId)
        : undefined) || defaultFallback;
  }

  const urls = [...chosen.sources];
  if (defaultFallback && defaultFallback.id !== chosen.id) {
    urls.push(...defaultFallback.sources);
  }

  // Respect Admin remote branding override if explicitly set
  const customUrl = getCachedBrandingConfig().customSplashUrl || "";
  if (customUrl && isSafeHttpsUrl(customUrl)) {
    return [customUrl, ...urls];
  }

  return urls;
}