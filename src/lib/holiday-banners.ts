// src/lib/holiday-banners.ts
import {
  getActiveHoliday,
  getHolidayEffectsEnabled,
  getHolidayPreviewOverride,
  type Holiday,
} from "@/lib/holiday-theme";

export const HOLIDAY_BANNERS_UPDATED_EVENT = "rabtv_holiday_banners_updated";

const GITHUB_OWNER = "rogerskyle0506-ui";
const GITHUB_REPO = "RABBiT-TV-2.0";
const BANNER_FOLDER = "HolidayBanners";

// Contains "cache" so cloud-profile-sync.ts keeps this strictly local-only
const REMOTE_BANNER_CACHE_KEY = "rabtv_holiday_banners_remote_cache_v1";
const REMOTE_BANNER_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const IMAGE_EXT_RE = /\.(jpg|jpeg|png|webp)$/i;

export type BannerCategory =
  | "newyear"
  | "halloween"
  | "christmas"
  | "valentines"
  | "early-winter"
  | "winter"
  | "spring"
  | "summer"
  | "fall";

export interface HolidayBannerItem {
  id: string; // exact filename inside assets/HolidayBanners/
  category: BannerCategory;
  /** True when the banner contains headline greeting text near the upper third (needs gentler top fade) */
  hasTopText: boolean;
  sources: string[];
}

interface CachedRemoteBannerPayload {
  fetchedAt: number;
  files: string[];
}

// Verified files from assets/HolidayBanners/ (additional files are auto-scraped at build & runtime)
const FALLBACK_BANNER_FILENAMES = [
  "RabbitMascotsNewYears.jpg",
  "RabbitMascotsHalloween.jpg",
  "RabbitMascotsFall.jpg",
  "RabbitMascotsEarlyWinter.jpg",
  "RabbitMascotsWinterPark.jpg",
  "RabbitMascotsWinterIceRink.jpg",
];

/**
 * Build-Time Auto-Scraper (Vite / Rolldown Native):
 * Automatically discovers and bundles every image inside /assets/HolidayBanners/
 * so banners load instantly offline in both Android APK and GitHub Pages builds.
 */
const BUNDLED_HOLIDAY_BANNERS_GLOB = import.meta.glob(
  [
    "/assets/HolidayBanners/*.{jpg,jpeg,png,webp,JPG,JPEG,PNG,WEBP}",
    "/assets/holidaybanners/*.{jpg,jpeg,png,webp,JPG,JPEG,PNG,WEBP}",
  ],
  {
    eager: true,
    query: "?url",
    import: "default",
  }
) as Record<string, string>;

function extractFilename(filePath: string): string {
  const parts = String(filePath || "").split("/").filter(Boolean);
  return parts[parts.length - 1] || "";
}

/**
 * Classifies any banner filename inside assets/HolidayBanners/ into its
 * holiday or seasonal bucket automatically.
 */
export function classifyHolidayBannerFilename(filename: string): BannerCategory {
  const lower = String(filename || "").toLowerCase();

  if (
    lower.includes("newyear") ||
    lower.includes("new_year") ||
    lower.includes("new-year") ||
    lower.includes("nye")
  ) {
    return "newyear";
  }

  if (
    lower.includes("halloween") ||
    lower.includes("spooky") ||
    lower.includes("trick")
  ) {
    return "halloween";
  }

  if (
    lower.includes("valentine") ||
    lower.includes("heart") ||
    lower.includes("cupid")
  ) {
    return "valentines";
  }

  if (
    lower.includes("christmas") ||
    lower.includes("xmas") ||
    lower.includes("santa")
  ) {
    return "christmas";
  }

  if (
    lower.includes("earlywinter") ||
    lower.includes("early_winter") ||
    lower.includes("early-winter")
  ) {
    return "early-winter";
  }

  if (
    lower.includes("winter") ||
    lower.includes("snow") ||
    lower.includes("ice") ||
    lower.includes("frost") ||
    lower.includes("firepit") ||
    lower.includes("cocoa")
  ) {
    return "winter";
  }

  if (
    lower.includes("spring") ||
    lower.includes("picnic") ||
    lower.includes("meadow") ||
    lower.includes("creek") ||
    lower.includes("blossom") ||
    lower.includes("easter")
  ) {
    return "spring";
  }

  if (
    lower.includes("summer") ||
    lower.includes("beach") ||
    lower.includes("sun")
  ) {
    return "summer";
  }

  if (
    lower.includes("fall") ||
    lower.includes("autumn") ||
    lower.includes("harvest") ||
    lower.includes("thanksgiving") ||
    lower.includes("pumpkin")
  ) {
    return "fall";
  }

  return "winter";
}

function bannerHasTopGreetingText(
  filename: string,
  category: BannerCategory
): boolean {
  const lower = filename.toLowerCase();
  return (
    category === "newyear" ||
    category === "halloween" ||
    lower.includes("happy")
  );
}

function buildBannerSources(
  filename: string,
  bundledUrl?: string
): string[] {
  const encodedFolder = encodeURIComponent(BANNER_FOLDER);
  const encodedFile = encodeURIComponent(filename);
  const urls: string[] = [];

  if (bundledUrl) {
    urls.push(bundledUrl);
  }
  urls.push(
    `https://raw.githubusercontent.com/${GITHUB_OWNER}/${GITHUB_REPO}/main/assets/${encodedFolder}/${encodedFile}`,
    `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/raw/refs/heads/main/assets/${encodedFolder}/${encodedFile}`
  );
  return urls;
}

function readCachedRemoteBanners(): CachedRemoteBannerPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(REMOTE_BANNER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedRemoteBannerPayload;
    if (!parsed || !Array.isArray(parsed.files)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Returns every discovered banner from:
 * 1. Build-time Vite auto-imported assets/HolidayBanners/
 * 2. Cached live GitHub folder scan (discovers new uploads without waiting for APK rebuild)
 * 3. Built-in verified fallback list
 */
export function getHolidayBannerCatalog(): HolidayBannerItem[] {
  const byId = new Map<string, HolidayBannerItem>();

  const register = (filename: string, bundledUrl?: string) => {
    const clean = String(filename || "").trim();
    if (!clean || !IMAGE_EXT_RE.test(clean)) return;
    const key = clean.toLowerCase();
    if (byId.has(key)) return;

    const category = classifyHolidayBannerFilename(clean);
    byId.set(key, {
      id: clean,
      category,
      hasTopText: bannerHasTopGreetingText(clean, category),
      sources: buildBannerSources(clean, bundledUrl),
    });
  };

  // 1. Build-time bundled banners (instant offline loading)
  const globEntries = Object.entries(BUNDLED_HOLIDAY_BANNERS_GLOB).sort(
    ([a], [b]) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" })
  );
  for (const [filePath, resolvedUrl] of globEntries) {
    const filename = extractFilename(filePath);
    if (filename) register(filename, resolvedUrl);
  }

  // 2. Cached remote GitHub folder scrape
  const cached = readCachedRemoteBanners();
  if (cached?.files) {
    for (const file of cached.files) {
      register(file);
    }
  }

  // 3. Built-in verified fallback filenames
  for (const fallback of FALLBACK_BANNER_FILENAMES) {
    register(fallback);
  }

  return Array.from(byId.values());
}

/**
 * Scrapes GitHub assets/HolidayBanners/ in the background so any newly uploaded
 * holiday or seasonal banner is picked up automatically.
 */
export async function syncRemoteHolidayBanners(
  force = false
): Promise<HolidayBannerItem[]> {
  if (typeof window === "undefined") return getHolidayBannerCatalog();

  const cached = readCachedRemoteBanners();
  if (
    !force &&
    cached &&
    Date.now() - cached.fetchedAt < REMOTE_BANNER_CACHE_TTL_MS
  ) {
    return getHolidayBannerCatalog();
  }

  try {
    const apiUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/assets/${encodeURIComponent(
      BANNER_FOLDER
    )}`;
    const resp = await fetch(apiUrl, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!resp.ok) return getHolidayBannerCatalog();

    const data = (await resp.json()) as Array<{
      name?: string;
      type?: string;
    }>;
    if (!Array.isArray(data)) return getHolidayBannerCatalog();

    const files = data
      .filter(
        (entry) =>
          entry &&
          entry.type === "file" &&
          typeof entry.name === "string" &&
          IMAGE_EXT_RE.test(entry.name)
      )
      .map((entry) => entry.name as string)
      .sort((a, b) => a.localeCompare(b));

    if (files.length > 0) {
      localStorage.setItem(
        REMOTE_BANNER_CACHE_KEY,
        JSON.stringify({ fetchedAt: Date.now(), files })
      );
      window.dispatchEvent(new Event(HOLIDAY_BANNERS_UPDATED_EVENT));
    }
  } catch {
    // Offline or rate-limited: keep bundled & cached banners
  }

  return getHolidayBannerCatalog();
}

export type CalendarSeason =
  | "early-winter"
  | "winter"
  | "spring"
  | "summer"
  | "fall";

/**
 * Determines the current Northern Hemisphere season for automatic banner matching.
 */
export function getCalendarSeason(date: Date = new Date()): CalendarSeason {
  const month = date.getMonth() + 1; // 1–12
  const day = date.getDate();

  // Early Winter transition: Nov 15 – Dec 9
  if ((month === 11 && day >= 15) || (month === 12 && day <= 9)) {
    return "early-winter";
  }

  // Peak / Deep Winter: Dec 10 – Mar 19
  if (month === 12 || month === 1 || month === 2 || (month === 3 && day <= 19)) {
    return "winter";
  }

  // Spring: Mar 20 – Jun 20
  if (
    (month === 3 && day >= 20) ||
    month === 4 ||
    month === 5 ||
    (month === 6 && day <= 20)
  ) {
    return "spring";
  }

  // Summer: Jun 21 – Sep 21
  if (
    (month === 6 && day >= 21) ||
    month === 7 ||
    month === 8 ||
    (month === 9 && day <= 21)
  ) {
    return "summer";
  }

  // Fall / Autumn: Sep 22 – Nov 14
  return "fall";
}

/**
 * Resolves the active pool of Holiday / Seasonal bottom banners for the current
 * date and user's Holiday Overlay preference:
 * - Respects Sidebar Holiday Overlay "Off" toggle completely.
 * - Matches active Holidays first (Halloween, New Year's, Christmas, Valentine's).
 * - In "Auto (Calendar)" mode outside exact holiday dates, matches the active season
 *   (Fall, Early Winter, Winter, Spring, Summer) so the app stays festive year-round.
 */
export function resolveActiveHolidayBanners(
  date: Date = new Date()
): {
  modeKey: string;
  banners: HolidayBannerItem[];
} {
  const override = getHolidayPreviewOverride();
  if (override === "off") {
    return { modeKey: "off", banners: [] };
  }
  if (override === "auto" && !getHolidayEffectsEnabled()) {
    return { modeKey: "off", banners: [] };
  }

  const catalog = getHolidayBannerCatalog();
  if (catalog.length === 0) {
    return { modeKey: "empty", banners: [] };
  }

  const byCat = (cat: BannerCategory) =>
    catalog.filter((item) => item.category === cat);

  const activeHoliday: Holiday = getActiveHoliday(date);

  // 1. Halloween (Calendar window Oct 17 – Nov 1 or Sidebar preview)
  if (activeHoliday === "halloween") {
    const matches = byCat("halloween");
    return {
      modeKey: "halloween",
      banners: matches.length > 0 ? matches : byCat("fall"),
    };
  }

  // 2. New Year's (Calendar window Dec 30 – Jan 2 or Sidebar preview)
  if (activeHoliday === "newyear") {
    const matches = byCat("newyear");
    return {
      modeKey: "newyear",
      banners: matches.length > 0 ? matches : byCat("winter"),
    };
  }

  // 3. Christmas (Calendar window Dec 10 – Dec 28 or Sidebar preview)
  if (activeHoliday === "christmas") {
    const christmasAndWinter = [
      ...byCat("christmas"),
      ...byCat("winter"),
      ...byCat("early-winter"),
    ];
    return { modeKey: "christmas", banners: christmasAndWinter };
  }

  // 4. Valentine's (Calendar window Feb 7 – Feb 16 or Sidebar preview)
  if (activeHoliday === "valentines") {
    const valBanners = byCat("valentines");
    return {
      modeKey: "valentines",
      banners:
        valBanners.length > 0
          ? valBanners
          : [...byCat("winter"), ...byCat("early-winter")],
    };
  }

  // 5. Auto Seasonal Mode (outside exact holiday windows)
  const season = getCalendarSeason(date);

  if (season === "early-winter") {
    const early = byCat("early-winter");
    const winter = byCat("winter");
    return {
      modeKey: "early-winter",
      banners: early.length > 0 ? [...early, ...winter] : winter,
    };
  }

  if (season === "winter") {
    return {
      modeKey: "winter",
      banners: [...byCat("winter"), ...byCat("early-winter")],
    };
  }

  if (season === "fall") {
    return {
      modeKey: "fall",
      banners: byCat("fall"),
    };
  }

  if (season === "spring") {
    return {
      modeKey: "spring",
      banners: byCat("spring"),
    };
  }

  // Summer: use summer banners if added, otherwise spring outdoor banners if present
  const summer = byCat("summer");
  return {
    modeKey: "summer",
    banners: summer.length > 0 ? summer : byCat("spring"),
  };
}
