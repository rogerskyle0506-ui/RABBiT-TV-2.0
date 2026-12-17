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

const BUNDLED_UPDATER_ASSETS_GLOB = import.meta.glob(
  "/assets/Updater/**/*.{jpg,jpeg,png,webp,gif,svg,JPG,JPEG,PNG,WEBP,GIF,SVG}",
  {
    eager: true,
    query: "?url",
    import: "default",
  }
) as Record<string, string>;

const BUNDLED_UPDATER_LOWER_GLOB = import.meta.glob(
  "/assets/updater/**/*.{jpg,jpeg,png,webp,gif,svg,JPG,JPEG,PNG,WEBP,GIF,SVG}",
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

  clean = safeDecodeURIComponent(clean)
    .replace(/\\/g, "/")
    // Normalize sneaky Unicode hyphens/dashes (e.g. U+2011 non-breaking hyphen, en/em-dash) to ASCII '-'
    .replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/g, "-")
    // Strip invisible zero-width/soft-hyphen chars & normalize non-breaking spaces
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, "")
    .replace(/\u00A0/g, " ")
    .replace(/^\/+/, "")
    .replace(/^assets\//i, "")
    .replace(/\/+/g, "/");

  return clean.trim().toLowerCase();
}

const BUNDLED_BY_REL_PATH = new Map<string, string>();
const BUNDLED_BY_REL_STEM = new Map<string, string>();
const BUNDLED_BY_COMPACT_BASENAME = new Map<string, string>();
const BUNDLED_BY_ROOT_FILENAME = new Map<string, string>();
const BUNDLED_BY_ANY_BASENAME_STEM = new Map<string, string>();

function stripExtension(key: string): string {
  return key.replace(/\.[a-z0-9]{2,5}$/i, "");
}

function compactStem(key: string): string {
  return stripExtension(key).replace(/[^a-z0-9]+/g, "");
}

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

    const relStem = stripExtension(relKey);
    if (relStem && !BUNDLED_BY_REL_STEM.has(relStem)) {
      BUNDLED_BY_REL_STEM.set(relStem, resolvedUrl);
    }

    const parts = relKey.split("/");
    const base = parts[parts.length - 1] || "";
    const baseStem = stripExtension(base);

    if (isRootFolder && base && !BUNDLED_BY_ROOT_FILENAME.has(base)) {
      BUNDLED_BY_ROOT_FILENAME.set(base, resolvedUrl);
    }
    if (baseStem && !BUNDLED_BY_ANY_BASENAME_STEM.has(baseStem)) {
      BUNDLED_BY_ANY_BASENAME_STEM.set(baseStem, resolvedUrl);
    }
    const baseCompact = compactStem(base);
    if (baseCompact && !BUNDLED_BY_COMPACT_BASENAME.has(baseCompact)) {
      BUNDLED_BY_COMPACT_BASENAME.set(baseCompact, resolvedUrl);
    }
  }
}

registerBundledGlobMap(BUNDLED_ROOT_IMAGES_GLOB, true);
registerBundledGlobMap(BUNDLED_NOTIFICATION_SOUNDS_GLOB, false);
registerBundledGlobMap(BUNDLED_NAV_BAR_ASSETS_GLOB, false);
registerBundledGlobMap(BUNDLED_UPDATER_ASSETS_GLOB, false);
registerBundledGlobMap(BUNDLED_UPDATER_LOWER_GLOB, false);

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
function lookupBundledOnly(relativePath: string): string {
  const key = normalizeAssetLookupKey(relativePath);
  if (!key) return "";

  const exactMatch = BUNDLED_BY_REL_PATH.get(key);
  if (exactMatch) return exactMatch;

  // Extension-agnostic match within the same folder (e.g. .png <-> .jpg <-> .webp)
  const relStem = stripExtension(key);
  if (relStem) {
    const stemMatch = BUNDLED_BY_REL_STEM.get(relStem);
    if (stemMatch) return stemMatch;
  }

  const parts = key.split("/");
  const base = parts[parts.length - 1] || "";
  if (base) {
    const rootMatch = BUNDLED_BY_ROOT_FILENAME.get(base);
    if (rootMatch) return rootMatch;
  }

  const baseStem = stripExtension(base);
  if (baseStem) {
    const anyMatch = BUNDLED_BY_ANY_BASENAME_STEM.get(baseStem);
    if (anyMatch) return anyMatch;
  }

  // Punctuation/dash-agnostic fallback against physically bundled local assets
  const baseCompact = compactStem(base);
  if (baseCompact) {
    const compactMatch = BUNDLED_BY_COMPACT_BASENAME.get(baseCompact);
    if (compactMatch) return compactMatch;
  }

  return "";
}

/**
 * Strictly local-only bundled asset resolver:
 * Returns the physically bundled APK/Web asset URL or "" if missing.
 * NEVER reaches out to GitHub over the network!
 */
export function resolveBundledAsset(relativePath: string): string {
  return lookupBundledOnly(relativePath);
}

export function resolveRepoAsset(
  relativePath: string,
  fallbackUrl?: string
): string {
  const bundled = lookupBundledOnly(relativePath);
  if (bundled) return bundled;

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
  return Boolean(lookupBundledOnly(relativePathOrUrl));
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

/**
 * Finds a physically bundled asset whose normalized relative path starts with
 * `folderPrefix` (e.g. `"updater/"` or `""` for all bundled assets) and whose
 * filename contains at least one token from `includeTokens` (ignoring dashes,
 * underscores, and spaces) while containing none of `excludeTokens`.
 */
export function findBundledAssetByTokens(
  folderPrefix: string,
  includeTokens: string[],
  excludeTokens: string[] = []
): string {
  const normPrefix = String(folderPrefix || "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/^assets\//i, "")
    .toLowerCase();

  const inc = includeTokens
    .map((t) => t.toLowerCase().replace(/[^a-z0-9]+/g, ""))
    .filter(Boolean);
  const exc = excludeTokens
    .map((t) => t.toLowerCase().replace(/[^a-z0-9]+/g, ""))
    .filter(Boolean);

  if (inc.length === 0) return "";

  for (const [relKey, url] of BUNDLED_BY_REL_PATH.entries()) {
    if (normPrefix && !relKey.startsWith(normPrefix)) continue;
    const base = relKey.split("/").pop() || relKey;
    const compact = stripExtension(base).replace(/[^a-z0-9]+/g, "");
    if (!compact) continue;
    if (exc.some((bad) => compact.includes(bad))) continue;
    if (inc.some((good) => compact.includes(good))) {
      return url;
    }
  }
  return "";
}