// src/lib/assets.ts
/**
 * ============================================================================
 * RABBiT TV — PHYSICAL APK & WEB UI ASSET AUTO-BUNDLER (ZERO NETWORK WAIT)
 * ============================================================================
 * Eagerly bundles every UI image placed in `/assets/` (and notification alert
 * sounds in `/assets/Notification-sounds/`) directly into the compiled Vite /
 * Capacitor APK bundle using native `import.meta.glob(..., { eager: true })`.
 *
 * Benefits:
 *  - Instant offline rendering of Header, Logo, Search Bar, Sidebar Frames,
 *    Buttons, Activation Vault, Walkthrough Tour, and Dividers directly off
 *    device storage with ZERO GitHub network requests or pop-in delay.
 *  - Scoped strictly to root `/assets/*.{img}` and `/assets/Notification-sounds/*.{audio}`
 *    so it NEVER duplicates `/assets/mascots/`, `/assets/HolidayBanners/`,
 *    `/assets/Splash-intros/`, or root `.mp4` videos.
 *  - Automatic case-insensitive & URI-decoded lookup with safe fallback to the
 *    original GitHub Raw URL if a file is ever missing at build time.
 *  - 100% SSR-safe (never touches `window` or `document` at module load).
 */

const GITHUB_OWNER = "rogerskyle0506-ui";
const GITHUB_REPO = "RABBiT-TV-2.0";

/**
 * Single-string-literal globs (optimal for Vite 8 / Rolldown static analysis):
 * Matches ONLY direct image files inside `/assets/` (non-recursive) and audio
 * files inside `/assets/Notification-sounds/`.
 */
const BUNDLED_ROOT_IMAGES_GLOB = import.meta.glob(
  "/assets/*.{jpg,jpeg,png,webp,gif,svg,JPG,JPEG,PNG,WEBP,GIF,SVG}",
  {
    eager: true,
    query: "?url",
    import: "default",
  }
) as Record<string, string>;

const BUNDLED_NOTIFICATION_SOUNDS_GLOB = import.meta.glob(
  "/assets/Notification-sounds/*.{mp3,wav,ogg,m4a,MP3,WAV,OGG,M4A}",
  {
    eager: true,
    query: "?url",
    import: "default",
  }
) as Record<string, string>;

const BUNDLED_NAV_BAR_ASSETS_GLOB = import.meta.glob(
  "/assets/NavigationBarAssets/*.{jpg,jpeg,png,webp,gif,svg,JPG,JPEG,PNG,WEBP,GIF,SVG}",
  {
    eager: true,
    query: "?url",
    import: "default",
  }
) as Record<string, string>;

function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Extracts a clean, normalized relative key under `assets/` from either:
 *  - A filename or relative path ("homelogo.png", "/assets/Backtohome.png",
 *    "Notification-sounds/Soviet%20Power%20Supreme.mp3")
 *  - A full GitHub Raw URL pointing to this repo's `assets/` folder
 */
function normalizeAssetLookupKey(input: string): string {
  let clean = String(input || "").trim();
  if (!clean) return "";

  // Strip query string and hash fragment if present
  const qIdx = clean.indexOf("?");
  if (qIdx !== -1) clean = clean.slice(0, qIdx);
  const hIdx = clean.indexOf("#");
  if (hIdx !== -1) clean = clean.slice(0, hIdx);

  // If a full GitHub raw/blob URL was passed, extract the portion after `/assets/`
  const repoAssetsMatch = clean.match(
    /^https?:\/\/(?:raw\.githubusercontent\.com|github\.com)\/[^/]+\/[^/]+\/(?:(?:raw\/)?(?:refs\/heads\/)?)?[^/]+\/assets\/(.+)$/i
  );
  if (repoAssetsMatch && repoAssetsMatch[1]) {
    clean = repoAssetsMatch[1];
  }

  clean = clean
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/^assets\//i, "")
    .replace(/\/+/g, "/");

  return safeDecodeURIComponent(clean).trim().toLowerCase();
}

const BUNDLED_BY_REL_PATH = new Map<string, string>();
const BUNDLED_BY_ROOT_FILENAME = new Map<string, string>();

function registerBundledGlobMap(
  globMap: Record<string, string>,
  isRootFolder: boolean
): void {
  const entries = Object.entries(globMap).sort(([a], [b]) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" })
  );

  for (const [fullPath, resolvedUrl] of entries) {
    if (typeof resolvedUrl !== "string" || !resolvedUrl.trim()) continue;
    const relKey = normalizeAssetLookupKey(fullPath);
    if (!relKey) continue;

    if (!BUNDLED_BY_REL_PATH.has(relKey)) {
      BUNDLED_BY_REL_PATH.set(relKey, resolvedUrl);
    }

    if (isRootFolder) {
      const parts = relKey.split("/");
      const base = parts[parts.length - 1] || "";
      if (base && !BUNDLED_BY_ROOT_FILENAME.has(base)) {
        BUNDLED_BY_ROOT_FILENAME.set(base, resolvedUrl);
      }
    }
  }
}

registerBundledGlobMap(BUNDLED_ROOT_IMAGES_GLOB, true);
registerBundledGlobMap(BUNDLED_NOTIFICATION_SOUNDS_GLOB, false);
registerBundledGlobMap(BUNDLED_NAV_BAR_ASSETS_GLOB, false);

/**
 * Builds the canonical GitHub Raw CDN URL for a relative path inside `assets/`.
 * Used strictly as an automatic fallback if an asset was not present locally at build time.
 */
export function buildGitHubRawAssetUrl(relativePath: string): string {
  const clean = String(relativePath || "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/^assets\//i, "");

  const encodedPath = clean
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(safeDecodeURIComponent(segment)))
    .join("/");

  return `https://raw.githubusercontent.com/${GITHUB_OWNER}/${GITHUB_REPO}/refs/heads/main/assets/${encodedPath}`;
}

/**
 * Resolves a repo UI asset (image or notification sound) to its physically
 * bundled local APK/web URL FIRST. Falls back cleanly to `fallbackUrl` (or the
 * canonical GitHub Raw URL) only if the file was not found in `/assets/` at build time.
 */
export function resolveRepoAsset(
  relativePath: string,
  fallbackUrl?: string
): string {
  const key = normalizeAssetLookupKey(relativePath);
  if (key) {
    const exactMatch = BUNDLED_BY_REL_PATH.get(key);
    if (exactMatch) return exactMatch;

    if (!key.includes("/")) {
      const rootMatch = BUNDLED_BY_ROOT_FILENAME.get(key);
      if (rootMatch) return rootMatch;
    }
  }

  if (fallbackUrl && fallbackUrl.trim()) {
    return fallbackUrl.trim();
  }
  return buildGitHubRawAssetUrl(relativePath);
}

/**
 * Convenience resolver that accepts either a full GitHub Raw asset URL or a
 * relative asset path and swaps it for the bundled local APK asset when available.
 */
export function resolveRepoAssetUrl(urlOrPath: string): string {
  const raw = String(urlOrPath || "").trim();
  if (!raw) return "";
  return resolveRepoAsset(raw, /^https?:\/\//i.test(raw) ? raw : undefined);
}

/**
 * Returns true if the given asset path or GitHub URL is physically bundled inside the build.
 */
export function isRepoAssetBundled(relativePathOrUrl: string): boolean {
  const key = normalizeAssetLookupKey(relativePathOrUrl);
  if (!key) return false;
  if (BUNDLED_BY_REL_PATH.has(key)) return true;
  if (!key.includes("/") && BUNDLED_BY_ROOT_FILENAME.has(key)) return true;
  return false;
}

/**
 * Diagnostic helper returning the total count of UI images & alert sounds bundled into the APK.
 */
export function getBundledAssetCount(): number {
  return BUNDLED_BY_REL_PATH.size;
}

/**
 * Returns a sorted list of all normalized relative asset keys bundled into this build.
 */
export function getAllBundledAssetKeys(): string[] {
  return Array.from(BUNDLED_BY_REL_PATH.keys()).sort();
}