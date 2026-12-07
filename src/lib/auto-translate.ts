// src/lib/auto-translate.ts
/**
 * ============================================================================
 * RABBiT TV — DEVICE-LANGUAGE AUTO-TRANSLATOR & SMART REGIONAL SYNC ENGINE v2
 * ============================================================================
 * How it works:
 *  1. Reads the device's full OS/browser locale (`navigator.languages` & `navigator.language`):
 *     - Recognizes both non-English languages (Russian, Spanish, French, German,
 *       Ukrainian, Arabic, Hungarian, Japanese, Korean, Hindi, etc.) AND
 *       regional English variants (British `en-GB`, Australian `en-AU`, Canadian `en-CA`).
 *     - Also captures the user's secondary fallback language (defaulting to English)
 *       so regional catalogs ALWAYS put primary-language shows & movies first,
 *       then backfill cleanly without EVER showing an empty catalog!
 *  2. Zero Hosted Dictionaries on GitHub:
 *     - Tier 1: Uses the browser's built-in on-device `window.Translator` AI
 *       language pack when available (Desktop Chrome / Chromebook Plus).
 *     - Tier 2: Uses free keyless translation (`translate.googleapis.com` with
 *       automatic fallback to `api.mymemory.translated.net`) for Android phones,
 *       projectors, Fire Sticks, iOS, Safari, Firefox, Xbox & PlayStation.
 *     - Every translated phrase is cached permanently on the user's OWN device
 *       (`device-vault.ts` + `localStorage`) with bounded LRU size caps.
 *  3. Smart Regional Sync Prompt ("Hey, we noticed you're using [Language]..."):
 *     - Automatically offers to align Region Catalog Feed, Watch Providers,
 *       TMDB metadata locale, and Regional Clock format (12h/24h) in 1 tap!
 *     - Persists user choice ("Switch All", "Catalog Only", or "Keep Current")
 *       so it never nags repeatedly, while re-offering whenever the user
 *       explicitly picks a new language.
 */

import { readDeviceVaultJson, writeDeviceVaultJson } from "./device-vault";
import { setClockFormat, purgeOldTmdbCaches } from "./settings";

export const APP_LANGUAGE_UPDATED_EVENT = "rabtv_app_language_updated";
export const REGION_PROFILE_UPDATED_EVENT = "rabtv_region_profile_updated";
export const REGION_SYNC_PROMPT_EVENT = "rabtv_region_sync_prompt";

const PREF_STORAGE_KEY = "rabtv_app_language_pref_v1";
const REGION_PROFILE_STORAGE_KEY = "rabtv_active_region_profile_v1";
const REGION_PROMPT_DECISIONS_KEY = "rabtv_region_prompt_decisions_v1";
const GLOBAL_FEED_STORAGE_KEY = "rabtv_global_feed";
const CACHE_STORAGE_PREFIX = "rabtv_cache_i18n_v1_";
const VAULT_PREF_FILE = "app_language_pref.json";
const VAULT_REGION_FILE = "app_region_profile.json";
const MAX_CACHED_PHRASES_PER_LANG = 900;

export interface AppLanguageOption {
  code: string; // "auto", "en", "en-GB", "en-AU", "ru", "es", "fr", etc.
  nativeLabel: string; // Always readable in the user's own language!
  englishName: string;
  tmdbLocale: string;
  rtl?: boolean;
  /** False for English regional variants (British / Australian / Canadian) so UI skips translation */
  uiTranslate?: boolean;
}

export interface LocaleRegionProfile {
  /** Unique normalized profile key (e.g. "ru", "en-GB", "de", "uk", "es") */
  key: string;
  /** App language code to store in PREF_STORAGE_KEY */
  langCode: string;
  /** Friendly English name (e.g. "Russian", "British English", "Ukrainian") */
  languageName: string;
  /** Native display name with flag (e.g. "🇷🇺 Русский", "🇬🇧 English (British / UK)") */
  nativeLabel: string;
  /** Flag emoji */
  flag: string;
  /** Friendly region description (e.g. "Russia / Russian-Language", "United Kingdom (UK)") */
  regionLabel: string;
  /** Matching GlobalFeedOption value for `rabtv_global_feed` */
  globalFeedOption: string;
  /** TMDB `with_original_language` ISO 639-1 code */
  originalLanguage: string;
  /** Optional TMDB `with_origin_country` ISO 3166-1 code (set for country-specific regions like GB, CA, AU, DE) */
  originCountry?: string;
  /** TMDB `watch_region` ISO 3166-1 code for Netflix/Prime/Disney+ */
  watchRegion: string;
  /** TMDB metadata `language` param (e.g. "ru-RU", "en-GB", "es-ES") */
  tmdbLocale: string;
  /** Standard clock format for this region */
  clockFormat: "12h" | "24h";
  /** Whether to auto-offer the Regional Sync Prompt when detected from OS */
  promptOnAutoDetect: boolean;
  /** True if UI stays native English (e.g. en-GB / en-AU) */
  isEnglishVariant?: boolean;
}

export const SUPPORTED_APP_LANGUAGES: AppLanguageOption[] = [
  { code: "auto", nativeLabel: "📱 Device Default (Auto)", englishName: "Device Default", tmdbLocale: "en-US", uiTranslate: false },
  { code: "en", nativeLabel: "🇺🇸 English (Original)", englishName: "English", tmdbLocale: "en-US", uiTranslate: false },
  { code: "en-GB", nativeLabel: "🇬🇧 English (British / UK)", englishName: "British English", tmdbLocale: "en-GB", uiTranslate: false },
  { code: "en-CA", nativeLabel: "🇨🇦 English (Canada)", englishName: "Canadian English", tmdbLocale: "en-CA", uiTranslate: false },
  { code: "en-AU", nativeLabel: "🇦🇺 English (Australia)", englishName: "Australian English", tmdbLocale: "en-AU", uiTranslate: false },
  { code: "es", nativeLabel: "🇪🇸 Español", englishName: "Spanish", tmdbLocale: "es-ES", uiTranslate: true },
  { code: "fr", nativeLabel: "🇫🇷 Français", englishName: "French", tmdbLocale: "fr-CA", uiTranslate: true },
  { code: "de", nativeLabel: "🇩🇪 Deutsch", englishName: "German", tmdbLocale: "de-DE", uiTranslate: true },
  { code: "pt", nativeLabel: "🇧🇷 Português", englishName: "Portuguese", tmdbLocale: "pt-BR", uiTranslate: true },
  { code: "it", nativeLabel: "🇮🇹 Italiano", englishName: "Italian", tmdbLocale: "it-IT", uiTranslate: true },
  { code: "uk", nativeLabel: "🇺🇦 Українська", englishName: "Ukrainian", tmdbLocale: "uk-UA", uiTranslate: true },
  { code: "ru", nativeLabel: "🇷🇺 Русский", englishName: "Russian", tmdbLocale: "ru-RU", uiTranslate: true },
  { code: "ar", nativeLabel: "🇸🇦 العربية", englishName: "Arabic", tmdbLocale: "ar-SA", rtl: true, uiTranslate: true },
  { code: "hu", nativeLabel: "🇭🇺 Magyar", englishName: "Hungarian", tmdbLocale: "hu-HU", uiTranslate: true },
  { code: "pl", nativeLabel: "🇵🇱 Polski", englishName: "Polish", tmdbLocale: "pl-PL", uiTranslate: true },
  { code: "nl", nativeLabel: "🇳🇱 Nederlands", englishName: "Dutch", tmdbLocale: "nl-NL", uiTranslate: true },
  { code: "tr", nativeLabel: "🇹🇷 Türkçe", englishName: "Turkish", tmdbLocale: "tr-TR", uiTranslate: true },
  { code: "hi", nativeLabel: "🇮🇳 हिन्दी", englishName: "Hindi", tmdbLocale: "hi-IN", uiTranslate: true },
  { code: "pa", nativeLabel: "🇮🇳 ਪੰਜਾਬੀ", englishName: "Punjabi", tmdbLocale: "pa-IN", uiTranslate: true },
  { code: "tl", nativeLabel: "🇵🇭 Tagalog / Filipino", englishName: "Tagalog", tmdbLocale: "tl-PH", uiTranslate: true },
  { code: "zh-CN", nativeLabel: "🇨🇳 中文 (简体)", englishName: "Chinese (Simplified)", tmdbLocale: "zh-CN", uiTranslate: true },
  { code: "ja", nativeLabel: "🇯🇵 日本語", englishName: "Japanese", tmdbLocale: "ja-JP", uiTranslate: true },
  { code: "ko", nativeLabel: "🇰🇷 한국어", englishName: "Korean", tmdbLocale: "ko-KR", uiTranslate: true },
  { code: "vi", nativeLabel: "🇻🇳 Tiếng Việt", englishName: "Vietnamese", tmdbLocale: "vi-VN", uiTranslate: true },
  { code: "el", nativeLabel: "🇬🇷 Ελληνικά", englishName: "Greek", tmdbLocale: "el-GR", uiTranslate: true },
  { code: "ro", nativeLabel: "🇷🇴 Română", englishName: "Romanian", tmdbLocale: "ro-RO", uiTranslate: true },
  { code: "sv", nativeLabel: "🇸🇪 Svenska", englishName: "Swedish", tmdbLocale: "sv-SE", uiTranslate: true },
  { code: "he", nativeLabel: "🇮🇱 עברית", englishName: "Hebrew", tmdbLocale: "he-IL", rtl: true, uiTranslate: true },
  { code: "ur", nativeLabel: "🇵🇰 اردو", englishName: "Urdu", tmdbLocale: "ur-PK", rtl: true, uiTranslate: true },
];

export const LOCALE_REGION_PROFILES: LocaleRegionProfile[] = [
  {
    key: "ru",
    langCode: "ru",
    languageName: "Russian",
    nativeLabel: "🇷🇺 Русский",
    flag: "🇷🇺",
    regionLabel: "Russian (RU)",
    globalFeedOption: "Russian",
    originalLanguage: "ru",
    watchRegion: "RU",
    tmdbLocale: "ru-RU",
    clockFormat: "24h",
    promptOnAutoDetect: true,
  },
  {
    key: "en-GB",
    langCode: "en-GB",
    languageName: "British English",
    nativeLabel: "🇬🇧 English (British / UK)",
    flag: "🇬🇧",
    regionLabel: "United Kingdom (UK)",
    globalFeedOption: "British",
    originalLanguage: "en",
    originCountry: "GB",
    watchRegion: "GB",
    tmdbLocale: "en-GB",
    clockFormat: "24h",
    promptOnAutoDetect: true,
    isEnglishVariant: true,
  },
  {
    key: "en-AU",
    langCode: "en-AU",
    languageName: "Australian English",
    nativeLabel: "🇦🇺 English (Australia)",
    flag: "🇦🇺",
    regionLabel: "Australia (AU)",
    globalFeedOption: "Australian",
    originalLanguage: "en",
    originCountry: "AU",
    watchRegion: "AU",
    tmdbLocale: "en-AU",
    clockFormat: "12h",
    promptOnAutoDetect: true,
    isEnglishVariant: true,
  },
  {
    key: "en-CA",
    langCode: "en-CA",
    languageName: "Canadian English",
    nativeLabel: "🇨🇦 English (Canada)",
    flag: "🇨🇦",
    regionLabel: "Canada (CA)",
    globalFeedOption: "Canada (All)",
    originalLanguage: "en",
    originCountry: "CA",
    watchRegion: "CA",
    tmdbLocale: "en-CA",
    clockFormat: "12h",
    promptOnAutoDetect: false,
    isEnglishVariant: true,
  },
  {
    key: "uk",
    langCode: "uk",
    languageName: "Ukrainian",
    nativeLabel: "🇺🇦 Українська",
    flag: "🇺🇦",
    regionLabel: "Ukraine (UA)",
    globalFeedOption: "Ukrainian",
    originalLanguage: "uk",
    watchRegion: "UA",
    tmdbLocale: "uk-UA",
    clockFormat: "24h",
    promptOnAutoDetect: true,
  },
  {
    key: "de",
    langCode: "de",
    languageName: "German",
    nativeLabel: "🇩🇪 Deutsch",
    flag: "🇩🇪",
    regionLabel: "Germany / German (DE)",
    globalFeedOption: "German",
    originalLanguage: "de",
    originCountry: "DE",
    watchRegion: "DE",
    tmdbLocale: "de-DE",
    clockFormat: "24h",
    promptOnAutoDetect: true,
  },
  {
    key: "es",
    langCode: "es",
    languageName: "Spanish",
    nativeLabel: "🇪🇸 Español",
    flag: "🇪🇸",
    regionLabel: "Spanish (ES / LATAM)",
    globalFeedOption: "Spanish",
    originalLanguage: "es",
    watchRegion: "ES",
    tmdbLocale: "es-ES",
    clockFormat: "24h",
    promptOnAutoDetect: true,
  },
  {
    key: "fr",
    langCode: "fr",
    languageName: "French",
    nativeLabel: "🇫🇷 Français",
    flag: "🇫🇷",
    regionLabel: "French (FR / QC)",
    globalFeedOption: "French",
    originalLanguage: "fr",
    watchRegion: "FR",
    tmdbLocale: "fr-FR",
    clockFormat: "24h",
    promptOnAutoDetect: true,
  },
  {
    key: "pt",
    langCode: "pt",
    languageName: "Portuguese",
    nativeLabel: "🇧🇷 Português",
    flag: "🇧🇷",
    regionLabel: "Portuguese (BR / PT)",
    globalFeedOption: "Portuguese",
    originalLanguage: "pt",
    watchRegion: "BR",
    tmdbLocale: "pt-BR",
    clockFormat: "24h",
    promptOnAutoDetect: true,
  },
  {
    key: "it",
    langCode: "it",
    languageName: "Italian",
    nativeLabel: "🇮🇹 Italiano",
    flag: "🇮🇹",
    regionLabel: "Italy (IT)",
    globalFeedOption: "Italian",
    originalLanguage: "it",
    watchRegion: "IT",
    tmdbLocale: "it-IT",
    clockFormat: "24h",
    promptOnAutoDetect: true,
  },
  {
    key: "hu",
    langCode: "hu",
    languageName: "Hungarian",
    nativeLabel: "🇭🇺 Magyar",
    flag: "🇭🇺",
    regionLabel: "Hungary (HU)",
    globalFeedOption: "Hungarian",
    originalLanguage: "hu",
    watchRegion: "HU",
    tmdbLocale: "hu-HU",
    clockFormat: "24h",
    promptOnAutoDetect: true,
  },
  {
    key: "ar",
    langCode: "ar",
    languageName: "Arabic",
    nativeLabel: "🇸🇦 العربية",
    flag: "🇸🇦",
    regionLabel: "Arabic / Middle East",
    globalFeedOption: "Arabic / Islamic",
    originalLanguage: "ar",
    watchRegion: "SA",
    tmdbLocale: "ar-SA",
    clockFormat: "12h",
    promptOnAutoDetect: true,
  },
  {
    key: "pl",
    langCode: "pl",
    languageName: "Polish",
    nativeLabel: "🇵🇱 Polski",
    flag: "🇵🇱",
    regionLabel: "Poland (PL)",
    globalFeedOption: "Polish",
    originalLanguage: "pl",
    watchRegion: "PL",
    tmdbLocale: "pl-PL",
    clockFormat: "24h",
    promptOnAutoDetect: true,
  },
  {
    key: "nl",
    langCode: "nl",
    languageName: "Dutch",
    nativeLabel: "🇳🇱 Nederlands",
    flag: "🇳🇱",
    regionLabel: "Netherlands (NL)",
    globalFeedOption: "Dutch",
    originalLanguage: "nl",
    watchRegion: "NL",
    tmdbLocale: "nl-NL",
    clockFormat: "24h",
    promptOnAutoDetect: true,
  },
  {
    key: "tr",
    langCode: "tr",
    languageName: "Turkish",
    nativeLabel: "🇹🇷 Türkçe",
    flag: "🇹🇷",
    regionLabel: "Turkey (TR)",
    globalFeedOption: "Turkish",
    originalLanguage: "tr",
    watchRegion: "TR",
    tmdbLocale: "tr-TR",
    clockFormat: "24h",
    promptOnAutoDetect: true,
  },
  {
    key: "hi",
    langCode: "hi",
    languageName: "Hindi",
    nativeLabel: "🇮🇳 हिन्दी",
    flag: "🇮🇳",
    regionLabel: "India / Hindi (IN)",
    globalFeedOption: "Hindi / Indian",
    originalLanguage: "hi",
    watchRegion: "IN",
    tmdbLocale: "hi-IN",
    clockFormat: "12h",
    promptOnAutoDetect: true,
  },
  {
    key: "pa",
    langCode: "pa",
    languageName: "Punjabi",
    nativeLabel: "🇮🇳 ਪੰਜਾਬੀ",
    flag: "🇮🇳",
    regionLabel: "Punjabi (IN)",
    globalFeedOption: "Punjabi",
    originalLanguage: "pa",
    watchRegion: "IN",
    tmdbLocale: "pa-IN",
    clockFormat: "12h",
    promptOnAutoDetect: true,
  },
  {
    key: "tl",
    langCode: "tl",
    languageName: "Tagalog",
    nativeLabel: "🇵🇭 Tagalog / Filipino",
    flag: "🇵🇭",
    regionLabel: "Philippines (PH)",
    globalFeedOption: "Tagalog / Filipino",
    originalLanguage: "tl",
    watchRegion: "PH",
    tmdbLocale: "tl-PH",
    clockFormat: "12h",
    promptOnAutoDetect: true,
  },
  {
    key: "zh-CN",
    langCode: "zh-CN",
    languageName: "Chinese",
    nativeLabel: "🇨🇳 中文 (简体)",
    flag: "🇨🇳",
    regionLabel: "Chinese (CN / TW / HK)",
    globalFeedOption: "Chinese",
    originalLanguage: "zh",
    watchRegion: "HK",
    tmdbLocale: "zh-CN",
    clockFormat: "24h",
    promptOnAutoDetect: true,
  },
  {
    key: "ja",
    langCode: "ja",
    languageName: "Japanese",
    nativeLabel: "🇯🇵 日本語",
    flag: "🇯🇵",
    regionLabel: "Japan (JP)",
    globalFeedOption: "Japanese",
    originalLanguage: "ja",
    watchRegion: "JP",
    tmdbLocale: "ja-JP",
    clockFormat: "24h",
    promptOnAutoDetect: true,
  },
  {
    key: "ko",
    langCode: "ko",
    languageName: "Korean",
    nativeLabel: "🇰🇷 한국어",
    flag: "🇰🇷",
    regionLabel: "South Korea (KR)",
    globalFeedOption: "Korean",
    originalLanguage: "ko",
    watchRegion: "KR",
    tmdbLocale: "ko-KR",
    clockFormat: "12h",
    promptOnAutoDetect: true,
  },
  {
    key: "vi",
    langCode: "vi",
    languageName: "Vietnamese",
    nativeLabel: "🇻🇳 Tiếng Việt",
    flag: "🇻🇳",
    regionLabel: "Vietnam (VN)",
    globalFeedOption: "Vietnamese",
    originalLanguage: "vi",
    watchRegion: "VN",
    tmdbLocale: "vi-VN",
    clockFormat: "24h",
    promptOnAutoDetect: true,
  },
  {
    key: "el",
    langCode: "el",
    languageName: "Greek",
    nativeLabel: "🇬🇷 Ελληνικά",
    flag: "🇬🇷",
    regionLabel: "Greece (GR)",
    globalFeedOption: "Greek",
    originalLanguage: "el",
    watchRegion: "GR",
    tmdbLocale: "el-GR",
    clockFormat: "24h",
    promptOnAutoDetect: true,
  },
  {
    key: "ro",
    langCode: "ro",
    languageName: "Romanian",
    nativeLabel: "🇷🇴 Română",
    flag: "🇷🇴",
    regionLabel: "Romania (RO)",
    globalFeedOption: "Romanian",
    originalLanguage: "ro",
    watchRegion: "RO",
    tmdbLocale: "ro-RO",
    clockFormat: "24h",
    promptOnAutoDetect: true,
  },
  {
    key: "sv",
    langCode: "sv",
    languageName: "Swedish",
    nativeLabel: "🇸🇪 Svenska",
    flag: "🇸🇪",
    regionLabel: "Sweden (SE)",
    globalFeedOption: "Swedish",
    originalLanguage: "sv",
    watchRegion: "SE",
    tmdbLocale: "sv-SE",
    clockFormat: "24h",
    promptOnAutoDetect: true,
  },
  {
    key: "he",
    langCode: "he",
    languageName: "Hebrew",
    nativeLabel: "🇮🇱 עברית",
    flag: "🇮🇱",
    regionLabel: "Israel (IL)",
    globalFeedOption: "Hebrew",
    originalLanguage: "he",
    watchRegion: "IL",
    tmdbLocale: "he-IL",
    clockFormat: "24h",
    promptOnAutoDetect: true,
  },
  {
    key: "ur",
    langCode: "ur",
    languageName: "Urdu",
    nativeLabel: "🇵🇰 اردو",
    flag: "🇵🇰",
    regionLabel: "Pakistan / Urdu (PK)",
    globalFeedOption: "Urdu",
    originalLanguage: "ur",
    watchRegion: "PK",
    tmdbLocale: "ur-PK",
    clockFormat: "12h",
    promptOnAutoDetect: true,
  },
];

const RTL_LANG_CODES = new Set(["ar", "he", "iw", "fa", "ur", "ps", "sd", "yi"]);

// Brand names, technical abbreviations & labels that should NEVER be mangled by machine translation
const NEVER_TRANSLATE_EXACT = new Set([
  "RABBiT TV",
  "RABBiTTV",
  "RABTV",
  "Rabbit TV",
  "TMDB",
  "IMDb",
  "Netflix",
  "Prime",
  "Prime Video",
  "Disney+",
  "YouTube",
  "GitHub",
  "WhatsApp",
  "HD",
  "4K",
  "UHD",
  "SD",
  "CC",
  "APK",
  "JSON",
  "PIN",
  "OK",
  "ON",
  "OFF",
  "S",
  "M",
  "L",
  "XL",
  "RAM",
  "1080p",
  "720p",
  "480p",
  "12H",
  "24H",
]);

const SKIP_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "TEXTAREA",
  "CODE",
  "PRE",
  "SVG",
  "PATH",
  "IFRAME",
  "CANVAS",
  "VIDEO",
  "AUDIO",
]);

// ─── Language Detection, Regional English Preservation & Secondary Fallback ──

export function normalizeLanguageCode(raw?: string | null): string {
  if (!raw) return "en";
  const cleaned = String(raw).trim().replace(/_/g, "-");
  if (!cleaned) return "en";
  const lower = cleaned.toLowerCase();
  if (lower === "auto") return "auto";
  if (lower === "en-gb" || lower === "en-uk") return "en-GB";
  if (lower === "en-au") return "en-AU";
  if (lower === "en-ca") return "en-CA";
  if (lower.startsWith("zh-tw") || lower.startsWith("zh-hk") || lower.startsWith("zh-hant")) {
    return "zh-CN";
  }
  if (lower.startsWith("zh")) return "zh-CN";
  const base = lower.split("-")[0];
  if (base === "fil") return "tl";
  if (base === "iw") return "he";
  return base || "en";
}

export function isEnglishVariant(code?: string | null): boolean {
  const norm = normalizeLanguageCode(code);
  return norm === "en" || norm.startsWith("en-");
}

export function getDeviceLanguageCode(): string {
  if (typeof navigator === "undefined") return "en";
  const raw =
    (Array.isArray(navigator.languages) && navigator.languages[0]) ||
    navigator.language ||
    "en";
  return normalizeLanguageCode(raw);
}

/**
 * Reads the device's ordered language preferences and returns the user's best
 * secondary ISO 639-1 language (different from `primaryIso`) — falling back to `"en"`
 * so regional catalogs can seamlessly backfill without ever showing an empty grid.
 */
export function getSecondaryFallbackLanguage(primaryIso?: string | null): string {
  const primaryBase = String(primaryIso || "en").toLowerCase().split("-")[0];
  if (typeof navigator !== "undefined" && Array.isArray(navigator.languages)) {
    for (const rawLang of navigator.languages) {
      const base = normalizeLanguageCode(rawLang).toLowerCase().split("-")[0];
      if (base && base !== "auto" && base !== primaryBase && /^[a-z]{2}$/.test(base)) {
        return base;
      }
    }
  }
  return primaryBase === "en" ? "en" : "en";
}

export function getSavedAppLanguagePreference(): string {
  if (typeof window === "undefined") return "auto";
  try {
    const saved = localStorage.getItem(PREF_STORAGE_KEY);
    if (saved && saved.trim()) {
      return normalizeLanguageCode(saved);
    }
  } catch {
    // ignore
  }
  return "auto";
}

export function getEffectiveAppLanguage(): string {
  const pref = getSavedAppLanguagePreference();
  if (pref === "auto") {
    return getDeviceLanguageCode();
  }
  return pref;
}

export function isLanguageRtl(langCode: string): boolean {
  const base = normalizeLanguageCode(langCode).toLowerCase().split("-")[0];
  return RTL_LANG_CODES.has(base);
}

export function getLanguageDisplayLabel(langCode: string): string {
  const norm = normalizeLanguageCode(langCode);
  const found = SUPPORTED_APP_LANGUAGES.find(
    (l) => l.code.toLowerCase() === norm.toLowerCase()
  );
  if (found) return found.nativeLabel;
  try {
    if (typeof Intl !== "undefined" && typeof (Intl as any).DisplayNames === "function") {
      const dn = new (Intl as any).DisplayNames([norm, "en"], { type: "language" });
      const label = dn.of(norm);
      if (label) return label;
    }
  } catch {
    // ignore
  }
  return norm.toUpperCase();
}

export function getLocaleRegionProfile(code?: string | null): LocaleRegionProfile | null {
  const norm = normalizeLanguageCode(code);
  if (!norm || norm === "auto" || norm === "en") return null;

  const exact = LOCALE_REGION_PROFILES.find(
    (p) => p.key.toLowerCase() === norm.toLowerCase() || p.langCode.toLowerCase() === norm.toLowerCase()
  );
  if (exact) return exact;

  const base = norm.toLowerCase().split("-")[0];
  return (
    LOCALE_REGION_PROFILES.find((p) => p.key.toLowerCase() === base) || null
  );
}

export function getRegionProfileForGlobalFeed(feedName?: string | null): LocaleRegionProfile | null {
  if (!feedName) return null;
  const trimmed = feedName.trim();
  if (!trimmed || trimmed === "All (Default)" || trimmed === "English") return null;

  const exact = LOCALE_REGION_PROFILES.find(
    (p) => p.globalFeedOption.toLowerCase() === trimmed.toLowerCase()
  );
  if (exact) return exact;

  // Handle legacy Canadian regional sub-feeds gracefully
  if (
    trimmed === "Ontario / Toronto" ||
    trimmed === "Atlantic Canada" ||
    trimmed === "Western Canada"
  ) {
    return getLocaleRegionProfile("en-CA");
  }
  return null;
}

export function getActiveRegionProfile(): LocaleRegionProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const activeFeed = localStorage.getItem(GLOBAL_FEED_STORAGE_KEY);
    if (activeFeed && activeFeed !== "All (Default)") {
      const fromFeed = getRegionProfileForGlobalFeed(activeFeed);
      if (fromFeed) return fromFeed;
    }
    const raw = localStorage.getItem(REGION_PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { key?: string };
      if (parsed?.key) {
        return getLocaleRegionProfile(parsed.key);
      }
    }
  } catch {
    // ignore corrupt storage
  }
  return null;
}

export function getActiveTmdbLanguage(): string {
  const activeRegion = getActiveRegionProfile();
  if (activeRegion?.tmdbLocale) return activeRegion.tmdbLocale;

  const eff = getEffectiveAppLanguage();
  const match = SUPPORTED_APP_LANGUAGES.find(
    (l) => l.code.toLowerCase() === eff.toLowerCase()
  );
  return match?.tmdbLocale || (isEnglishVariant(eff) ? "en-US" : eff);
}

// ─── Smart Regional Sync Prompt State & Atomic Suite Applier ────────────────

interface PromptDecisionsMap {
  [profileKey: string]: {
    status: "accepted" | "dismissed";
    updatedAt: number;
  };
}

function loadPromptDecisions(): PromptDecisionsMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(REGION_PROMPT_DECISIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as PromptDecisionsMap)
      : {};
  } catch {
    return {};
  }
}

function savePromptDecision(profileKey: string, status: "accepted" | "dismissed"): void {
  if (typeof window === "undefined" || !profileKey) return;
  try {
    const map = loadPromptDecisions();
    map[profileKey] = { status, updatedAt: Date.now() };
    localStorage.setItem(REGION_PROMPT_DECISIONS_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

function clearPromptDecision(profileKey: string): void {
  if (typeof window === "undefined" || !profileKey) return;
  try {
    const map = loadPromptDecisions();
    if (map[profileKey]) {
      delete map[profileKey];
      localStorage.setItem(REGION_PROMPT_DECISIONS_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore
  }
}

export interface PendingRegionalSyncPrompt {
  profile: LocaleRegionProfile;
  source: "system_os" | "manual_language_switch";
  secondaryLangCode: string;
  secondaryLangLabel: string;
}

/**
 * Evaluates whether the user should be shown the friendly interactive Regional
 * Sync Toast ("Hey, we noticed you're using Russian / British...").
 */
export function getPendingRegionalSyncPrompt(options?: {
  ignoreDismissed?: boolean;
  source?: "system_os" | "manual_language_switch";
}): PendingRegionalSyncPrompt | null {
  if (typeof window === "undefined") return null;

  const pref = getSavedAppLanguagePreference();
  const effectiveLang = getEffectiveAppLanguage();
  const profile = getLocaleRegionProfile(effectiveLang);
  if (!profile) return null;

  const source: "system_os" | "manual_language_switch" =
    options?.source || (pref === "auto" ? "system_os" : "manual_language_switch");

  // On passive OS auto-detect, only prompt for profiles flagged for auto-detect
  if (source === "system_os" && !profile.promptOnAutoDetect) {
    return null;
  }

  // Already synced to this exact region feed -> no prompt needed!
  const currentFeed = localStorage.getItem(GLOBAL_FEED_STORAGE_KEY) || "All (Default)";
  if (currentFeed.toLowerCase() === profile.globalFeedOption.toLowerCase()) {
    return null;
  }

  // Respect prior decision unless user just explicitly picked this language
  if (!options?.ignoreDismissed) {
    const decisions = loadPromptDecisions();
    if (decisions[profile.key]) {
      return null;
    }
  }

  const secondaryCode = getSecondaryFallbackLanguage(profile.originalLanguage);
  return {
    profile,
    source,
    secondaryLangCode: secondaryCode,
    secondaryLangLabel:
      secondaryCode === "en" ? "English" : getLanguageDisplayLabel(secondaryCode),
  };
}

export function dismissRegionalSyncPrompt(profileKey: string): void {
  savePromptDecision(profileKey, "dismissed");
}

/**
 * Atomically switches the user's Catalog Region Feed, TMDB priority language,
 * Watch Providers region, and (optionally) Regional Clock Format (12h/24h),
 * then purges stale catalog caches and notifies all mounted screens to refresh immediately!
 */
export function applyRegionalSuiteForProfile(
  profile: LocaleRegionProfile,
  options?: { includeRegionalSettings?: boolean }
): void {
  if (typeof window === "undefined") return;
  const includeSettings = options?.includeRegionalSettings !== false;

  try {
    localStorage.setItem(GLOBAL_FEED_STORAGE_KEY, profile.globalFeedOption);
    localStorage.setItem(
      REGION_PROFILE_STORAGE_KEY,
      JSON.stringify({
        key: profile.key,
        globalFeedOption: profile.globalFeedOption,
        updatedAt: Date.now(),
      })
    );
  } catch {
    // ignore storage errors
  }

  void writeDeviceVaultJson(
    "settings",
    VAULT_REGION_FILE,
    {
      key: profile.key,
      globalFeedOption: profile.globalFeedOption,
      updatedAt: Date.now(),
    },
    { ttlMs: 0, preferShared: true }
  );

  savePromptDecision(profile.key, "accepted");

  if (includeSettings) {
    try {
      setClockFormat(profile.clockFormat);
    } catch {
      // non-fatal
    }
  }

  // Purge stale default-region TMDB caches so Home/Movies/TV populate fresh regional hits immediately
  try {
    purgeOldTmdbCaches();
  } catch {
    // ignore
  }

  // Notify Index, Sidebar, TMDB Scraper & Root immediately
  window.dispatchEvent(
    new CustomEvent("rabtv_global_feed_updated", {
      detail: profile.globalFeedOption,
    })
  );
  window.dispatchEvent(
    new CustomEvent(REGION_PROFILE_UPDATED_EVENT, {
      detail: profile,
    })
  );
  window.dispatchEvent(new Event("rabtv_settings_updated"));
}

/**
 * Syncs `REGION_PROFILE_STORAGE_KEY` when a user manually changes the Region dropdown in Sidebar.
 */
export function syncRegionProfileFromGlobalFeed(feedName: string): void {
  if (typeof window === "undefined") return;
  const profile = getRegionProfileForGlobalFeed(feedName);
  try {
    if (profile) {
      localStorage.setItem(
        REGION_PROFILE_STORAGE_KEY,
        JSON.stringify({
          key: profile.key,
          globalFeedOption: profile.globalFeedOption,
          updatedAt: Date.now(),
        })
      );
      savePromptDecision(profile.key, "accepted");
    } else {
      localStorage.removeItem(REGION_PROFILE_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
  window.dispatchEvent(
    new CustomEvent(REGION_PROFILE_UPDATED_EVENT, {
      detail: profile,
    })
  );
}

export function resetRegionalSuiteToDefault(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(GLOBAL_FEED_STORAGE_KEY, "All (Default)");
    localStorage.removeItem(REGION_PROFILE_STORAGE_KEY);
  } catch {
    // ignore
  }
  void writeDeviceVaultJson(
    "settings",
    VAULT_REGION_FILE,
    { key: null, globalFeedOption: "All (Default)", updatedAt: Date.now() },
    { ttlMs: 0, preferShared: true }
  );
  try {
    purgeOldTmdbCaches();
  } catch {
    // ignore
  }
  window.dispatchEvent(
    new CustomEvent("rabtv_global_feed_updated", { detail: "All (Default)" })
  );
  window.dispatchEvent(
    new CustomEvent(REGION_PROFILE_UPDATED_EVENT, { detail: null })
  );
  window.dispatchEvent(new Event("rabtv_settings_updated"));
}

export function setAppLanguagePreference(code: string): void {
  if (typeof window === "undefined") return;
  const norm = normalizeLanguageCode(code);
  try {
    localStorage.setItem(PREF_STORAGE_KEY, norm);
  } catch {
    // ignore
  }
  void writeDeviceVaultJson("settings", VAULT_PREF_FILE, { pref: norm }, {
    ttlMs: 0,
    preferShared: true,
  });

  applyLanguageToDocumentAndDom();
  window.dispatchEvent(new Event(APP_LANGUAGE_UPDATED_EVENT));

  // If the user explicitly switched to a language/regional English (e.g. Russian or British)
  // whose catalog region isn't active yet, offer the interactive Regional Sync Toast!
  const effectiveAfter = getEffectiveAppLanguage();
  const matchedProfile = getLocaleRegionProfile(effectiveAfter);
  if (matchedProfile) {
    clearPromptDecision(matchedProfile.key);
    const pending = getPendingRegionalSyncPrompt({
      ignoreDismissed: true,
      source: "manual_language_switch",
    });
    if (pending) {
      window.dispatchEvent(
        new CustomEvent(REGION_SYNC_PROMPT_EVENT, { detail: pending })
      );
    }
  }
}

export function revertAppToEnglish(alsoResetRegion = false): void {
  setAppLanguagePreference("en");
  if (alsoResetRegion) {
    resetRegionalSuiteToDefault();
  }
}

// ─── Per-Language Device-Local Translation Cache ─────────────────────────────

const memCaches = new Map<string, Record<string, string>>();
const hydratedVaultLangs = new Set<string>();
const persistTimers = new Map<string, number>();

function getLangCacheSync(lang: string): Record<string, string> {
  const existing = memCaches.get(lang);
  if (existing) return existing;
  let loaded: Record<string, string> = {};
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(`${CACHE_STORAGE_PREFIX}${lang}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          loaded = parsed as Record<string, string>;
        }
      }
    } catch {
      // ignore
    }
  }
  memCaches.set(lang, loaded);
  return loaded;
}

async function hydrateLangCacheFromVault(lang: string): Promise<void> {
  if (hydratedVaultLangs.has(lang)) return;
  hydratedVaultLangs.add(lang);
  try {
    const fromVault = await readDeviceVaultJson<Record<string, string>>(
      "catalog_cache",
      `i18n_cache_${lang}.json`,
      { preferShared: false }
    );
    if (fromVault && typeof fromVault === "object" && !Array.isArray(fromVault)) {
      const cur = getLangCacheSync(lang);
      const merged = { ...fromVault, ...cur };
      memCaches.set(lang, merged);
      schedulePersistLangCache(lang);
    }
  } catch {
    // non-fatal
  }
}

function schedulePersistLangCache(lang: string): void {
  if (typeof window === "undefined") return;
  const prevTimer = persistTimers.get(lang);
  if (prevTimer) window.clearTimeout(prevTimer);

  const timer = window.setTimeout(() => {
    persistTimers.delete(lang);
    const map = memCaches.get(lang);
    if (!map) return;

    // Cap entries so 1-2GB Fire Sticks & phones stay super lean
    const keys = Object.keys(map);
    let trimmed = map;
    if (keys.length > MAX_CACHED_PHRASES_PER_LANG) {
      trimmed = {};
      for (const k of keys.slice(-MAX_CACHED_PHRASES_PER_LANG)) {
        trimmed[k] = map[k];
      }
      memCaches.set(lang, trimmed);
    }

    try {
      localStorage.setItem(`${CACHE_STORAGE_PREFIX}${lang}`, JSON.stringify(trimmed));
    } catch {
      // If localStorage is tight, device-vault still stores it on disk
    }
    void writeDeviceVaultJson("catalog_cache", `i18n_cache_${lang}.json`, trimmed, {
      ttlMs: 30 * 24 * 60 * 60 * 1000,
      preferShared: false,
    });
  }, 900);

  persistTimers.set(lang, timer);
}

// ─── 2-Tier Zero-Hosted-Dictionary Translation Transport ─────────────────────

const builtInTranslators = new Map<string, any>();
const builtInFailedLangs = new Set<string>();

async function tryBrowserBuiltInTranslator(
  text: string,
  targetLang: string
): Promise<string | null> {
  if (typeof self === "undefined" || !("Translator" in self)) return null;
  if (builtInFailedLangs.has(targetLang)) return null;
  try {
    let translator = builtInTranslators.get(targetLang);
    if (!translator) {
      const TranslatorApi = (self as any).Translator;
      if (typeof TranslatorApi?.availability === "function") {
        const avail = await TranslatorApi.availability({
          sourceLanguage: "en",
          targetLanguage: targetLang,
        });
        if (avail === "unavailable") {
          builtInFailedLangs.add(targetLang);
          return null;
        }
      }
      translator = await TranslatorApi.create({
        sourceLanguage: "en",
        targetLanguage: targetLang,
      });
      builtInTranslators.set(targetLang, translator);
    }
    const out = await translator.translate(text);
    return typeof out === "string" && out.trim() ? out.trim() : null;
  } catch {
    builtInFailedLangs.add(targetLang);
    return null;
  }
}

async function fetchGoogleTranslateBatch(
  phrases: string[],
  targetLang: string
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  if (phrases.length === 0) return out;

  const SEP = "\n[[[991827]]]\n";
  const joined = phrases.join(SEP);

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 7500);
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(
      targetLang
    )}&dt=t&q=${encodeURIComponent(joined)}`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return out;
    const data = await res.json();
    if (!Array.isArray(data) || !Array.isArray(data[0])) return out;

    let combined = "";
    for (const seg of data[0]) {
      if (Array.isArray(seg) && typeof seg[0] === "string") {
        combined += seg[0];
      }
    }

    const parts = combined.split(/\s*\[\[\[\s*991827\s*\]\]\]\s*/);
    if (parts.length === phrases.length) {
      for (let i = 0; i < phrases.length; i++) {
        const translated = parts[i].trim();
        if (translated) out[phrases[i]] = translated;
      }
      return out;
    }

    for (const phrase of phrases.slice(0, 8)) {
      const singleRes = await fetch(
        `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(
          targetLang
        )}&dt=t&q=${encodeURIComponent(phrase)}`,
        { signal: controller.signal }
      );
      if (singleRes.ok) {
        const sd = await singleRes.json();
        if (Array.isArray(sd?.[0])) {
          const t = sd[0].map((s: any) => (Array.isArray(s) ? s[0] : "")).join("").trim();
          if (t) out[phrase] = t;
        }
      }
    }
  } catch {
    // Fall through to MyMemory backup below
  } finally {
    window.clearTimeout(timer);
  }
  return out;
}

async function fetchMyMemoryFallback(
  phrases: string[],
  targetLang: string
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const phrase of phrases.slice(0, 6)) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(
        `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
          phrase
        )}&langpair=en|${encodeURIComponent(targetLang)}`,
        { signal: controller.signal }
      );
      if (!res.ok) continue;
      const json = await res.json();
      const translated = String(json?.responseData?.translatedText || "").trim();
      if (translated && !translated.toUpperCase().includes("MYMEMORY WARNING")) {
        out[phrase] = translated;
      }
    } catch {
      break;
    } finally {
      window.clearTimeout(timer);
    }
  }
  return out;
}

async function translateBatch(
  phrases: string[],
  targetLang: string
): Promise<Record<string, string>> {
  const cache = getLangCacheSync(targetLang);
  const missing = phrases.filter((p) => !cache[p]);
  if (missing.length === 0) return cache;

  if (typeof self !== "undefined" && "Translator" in self && !builtInFailedLangs.has(targetLang)) {
    const resolvedHere: Record<string, string> = {};
    for (const p of missing) {
      const t = await tryBrowserBuiltInTranslator(p, targetLang);
      if (t) resolvedHere[p] = t;
      else break;
    }
    if (Object.keys(resolvedHere).length === missing.length) {
      Object.assign(cache, resolvedHere);
      schedulePersistLangCache(targetLang);
      return cache;
    }
  }

  const chunks: string[][] = [];
  let curChunk: string[] = [];
  let curLen = 0;
  for (const p of missing) {
    if (curChunk.length >= 22 || curLen + p.length > 1100) {
      if (curChunk.length > 0) chunks.push(curChunk);
      curChunk = [p];
      curLen = p.length;
    } else {
      curChunk.push(p);
      curLen += p.length;
    }
  }
  if (curChunk.length > 0) chunks.push(curChunk);

  let updated = false;
  for (const chunk of chunks) {
    let result = await fetchGoogleTranslateBatch(chunk, targetLang);
    if (Object.keys(result).length === 0) {
      result = await fetchMyMemoryFallback(chunk, targetLang);
    }
    for (const [orig, tr] of Object.entries(result)) {
      if (tr) {
        cache[orig] = tr;
        updated = true;
      }
    }
  }

  if (updated) {
    schedulePersistLangCache(targetLang);
  }
  return cache;
}

// ─── React-Safe Live DOM Text Walker & Instant Revert Engine ─────────────────

interface TrackedTextRecord {
  original: string;
  applied: string;
}

interface TrackedPlaceholderRecord {
  original: string;
  applied: string;
}

const trackedTextNodes = new WeakMap<Text, TrackedTextRecord>();
const activeTextNodes = new Set<Text>();

const trackedPlaceholders = new WeakMap<HTMLElement, TrackedPlaceholderRecord>();
const activePlaceholderEls = new Set<HTMLElement>();

let domObserver: MutationObserver | null = null;
let sweepDebounceTimer: number | null = null;
let translatingBusy = false;
let activeTargetLang = "en";

function isNodeExcluded(el: Element | null): boolean {
  let cur: Element | null = el;
  while (cur) {
    if (SKIP_TAGS.has(cur.tagName)) return true;
    if (
      cur.getAttribute("data-no-translate") === "true" ||
      cur.getAttribute("translate") === "no" ||
      cur.classList?.contains("notranslate") ||
      cur.getAttribute("contenteditable") === "true"
    ) {
      return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

function shouldTranslatePhrase(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length < 2 || trimmed.length > 340) return false;
  if (NEVER_TRANSLATE_EXACT.has(trimmed)) return false;
  const letters = trimmed.match(/[a-zA-Z]/g);
  if (!letters || letters.length < 2) return false;
  if (/^(https?:\/\/|www\.|v\d+\.\d+|S\d+\s*[•·-]?\s*E\d+|\d+:\d+|#[0-9a-f]{3,8}$)/i.test(trimmed)) {
    return false;
  }
  return true;
}

function splitLeadingTrailingWhitespace(raw: string): {
  lead: string;
  core: string;
  trail: string;
} {
  const m = raw.match(/^(\s*)([\s\S]*?)(\s*)$/);
  return {
    lead: m?.[1] || "",
    core: m?.[2] || "",
    trail: m?.[3] || "",
  };
}

function restoreAllNodesToOriginalEnglish(): void {
  activeTextNodes.forEach((node) => {
    if (!node.isConnected) {
      activeTextNodes.delete(node);
      return;
    }
    const rec = trackedTextNodes.get(node);
    if (rec && node.nodeValue === rec.applied) {
      node.nodeValue = rec.original;
      rec.applied = rec.original;
    }
  });

  activePlaceholderEls.forEach((el) => {
    if (!el.isConnected) {
      activePlaceholderEls.delete(el);
      return;
    }
    const rec = trackedPlaceholders.get(el);
    if (rec && el.getAttribute("placeholder") === rec.applied) {
      el.setAttribute("placeholder", rec.original);
      rec.applied = rec.original;
    }
  });
}

async function runDomTranslationPass(targetLang: string): Promise<void> {
  if (typeof document === "undefined" || !document.body) return;
  if (isEnglishVariant(targetLang)) {
    restoreAllNodesToOriginalEnglish();
    return;
  }
  if (translatingBusy) return;
  translatingBusy = true;

  try {
    await hydrateLangCacheFromVault(targetLang);
    const cache = getLangCacheSync(targetLang);

    const textTargets: Array<{ node: Text; lead: string; core: string; trail: string }> = [];
    const placeholderTargets: Array<{ el: HTMLElement; core: string }> = [];
    const neededPhrases = new Set<string>();

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let current = walker.nextNode() as Text | null;
    while (current) {
      const parentEl = current.parentElement;
      if (parentEl && !isNodeExcluded(parentEl)) {
        const curVal = current.nodeValue || "";
        let rec = trackedTextNodes.get(current);
        if (!rec) {
          rec = { original: curVal, applied: curVal };
          trackedTextNodes.set(current, rec);
        } else if (curVal !== rec.applied) {
          rec.original = curVal;
          rec.applied = curVal;
        }

        const { lead, core, trail } = splitLeadingTrailingWhitespace(rec.original);
        if (shouldTranslatePhrase(core)) {
          textTargets.push({ node: current, lead, core, trail });
          activeTextNodes.add(current);
          if (!cache[core]) neededPhrases.add(core);
        }
      }
      current = walker.nextNode() as Text | null;
    }

    const inputs = document.body.querySelectorAll<HTMLElement>(
      "input[placeholder], textarea[placeholder]"
    );
    inputs.forEach((el) => {
      if (isNodeExcluded(el)) return;
      const curPh = el.getAttribute("placeholder") || "";
      let rec = trackedPlaceholders.get(el);
      if (!rec) {
        rec = { original: curPh, applied: curPh };
        trackedPlaceholders.set(el, rec);
      } else if (curPh !== rec.applied) {
        rec.original = curPh;
        rec.applied = curPh;
      }
      const core = rec.original.trim();
      if (shouldTranslatePhrase(core)) {
        placeholderTargets.push({ el, core });
        activePlaceholderEls.add(el);
        if (!cache[core]) neededPhrases.add(core);
      }
    });

    for (const item of textTargets) {
      const tr = cache[item.core];
      if (tr) {
        const nextVal = `${item.lead}${tr}${item.trail}`;
        if (item.node.nodeValue !== nextVal) {
          item.node.nodeValue = nextVal;
        }
        const rec = trackedTextNodes.get(item.node);
        if (rec) rec.applied = nextVal;
      }
    }
    for (const item of placeholderTargets) {
      const tr = cache[item.core];
      if (tr && item.el.getAttribute("placeholder") !== tr) {
        item.el.setAttribute("placeholder", tr);
        const rec = trackedPlaceholders.get(item.el);
        if (rec) rec.applied = tr;
      }
    }

    if (neededPhrases.size > 0 && activeTargetLang === targetLang) {
      const batch = Array.from(neededPhrases).slice(0, 60);
      await translateBatch(batch, targetLang);

      if (activeTargetLang !== targetLang) return;

      const updatedCache = getLangCacheSync(targetLang);
      for (const item of textTargets) {
        if (!item.node.isConnected) continue;
        const tr = updatedCache[item.core];
        if (tr) {
          const nextVal = `${item.lead}${tr}${item.trail}`;
          if (item.node.nodeValue !== nextVal) {
            item.node.nodeValue = nextVal;
          }
          const rec = trackedTextNodes.get(item.node);
          if (rec) rec.applied = nextVal;
        }
      }
      for (const item of placeholderTargets) {
        if (!item.el.isConnected) continue;
        const tr = updatedCache[item.core];
        if (tr && item.el.getAttribute("placeholder") !== tr) {
          item.el.setAttribute("placeholder", tr);
          const rec = trackedPlaceholders.get(item.el);
          if (rec) rec.applied = tr;
        }
      }
    }
  } finally {
    translatingBusy = false;
  }
}

function scheduleDomTranslationSweep(): void {
  if (typeof window === "undefined") return;
  if (isEnglishVariant(activeTargetLang)) return;
  if (sweepDebounceTimer) window.clearTimeout(sweepDebounceTimer);
  sweepDebounceTimer = window.setTimeout(() => {
    sweepDebounceTimer = null;
    void runDomTranslationPass(activeTargetLang);
  }, 220);
}

export function applyLanguageToDocumentAndDom(): void {
  if (typeof document === "undefined") return;
  const effLang = getEffectiveAppLanguage();
  activeTargetLang = effLang;

  document.documentElement.lang = effLang;
  document.documentElement.dir = isLanguageRtl(effLang) ? "rtl" : "ltr";
  document.documentElement.setAttribute("data-app-lang", effLang);

  if (isEnglishVariant(effLang)) {
    restoreAllNodesToOriginalEnglish();
  } else {
    void runDomTranslationPass(effLang);
  }
}

/**
 * Starts the automatic device-language watcher, regional sync detector & React-safe live DOM translator.
 * Call once inside `__root.tsx` `useEffect`. Returns a clean teardown function.
 */
export function initDeviceAutoTranslator(): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return () => {};
  }

  // Hydrate persistent language & region preferences from device vault if localStorage was wiped
  if (!localStorage.getItem(PREF_STORAGE_KEY)) {
    void readDeviceVaultJson<{ pref?: string }>("settings", VAULT_PREF_FILE, {
      preferShared: true,
    }).then((saved) => {
      if (saved?.pref) {
        try {
          localStorage.setItem(PREF_STORAGE_KEY, normalizeLanguageCode(saved.pref));
        } catch {
          // ignore
        }
        applyLanguageToDocumentAndDom();
        window.dispatchEvent(new Event(APP_LANGUAGE_UPDATED_EVENT));
      }
    });
  }

  if (!localStorage.getItem(GLOBAL_FEED_STORAGE_KEY)) {
    void readDeviceVaultJson<{ key?: string | null; globalFeedOption?: string }>(
      "settings",
      VAULT_REGION_FILE,
      { preferShared: true }
    ).then((savedReg) => {
      if (savedReg?.globalFeedOption && savedReg.globalFeedOption !== "All (Default)") {
        try {
          localStorage.setItem(GLOBAL_FEED_STORAGE_KEY, savedReg.globalFeedOption);
          if (savedReg.key) {
            localStorage.setItem(REGION_PROFILE_STORAGE_KEY, JSON.stringify(savedReg));
          }
        } catch {
          // ignore
        }
        window.dispatchEvent(
          new CustomEvent("rabtv_global_feed_updated", {
            detail: savedReg.globalFeedOption,
          })
        );
      }
    });
  }

  applyLanguageToDocumentAndDom();

  if (!domObserver && document.body) {
    domObserver = new MutationObserver(() => {
      if (!isEnglishVariant(activeTargetLang)) {
        scheduleDomTranslationSweep();
      }
    });
    domObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  const onLangChange = () => {
    applyLanguageToDocumentAndDom();
    const pending = getPendingRegionalSyncPrompt({ source: "system_os" });
    if (pending) {
      window.dispatchEvent(
        new CustomEvent(REGION_SYNC_PROMPT_EVENT, { detail: pending })
      );
    }
  };

  window.addEventListener("languagechange", onLangChange);
  window.addEventListener(APP_LANGUAGE_UPDATED_EVENT, applyLanguageToDocumentAndDom);

  return () => {
    window.removeEventListener("languagechange", onLangChange);
    window.removeEventListener(APP_LANGUAGE_UPDATED_EVENT, applyLanguageToDocumentAndDom);
    if (sweepDebounceTimer) {
      window.clearTimeout(sweepDebounceTimer);
      sweepDebounceTimer = null;
    }
    if (domObserver) {
      domObserver.disconnect();
      domObserver = null;
    }
  };
}