// src/lib/auto-translate.ts
/**
 * ============================================================================
 * RABBiT TV — DEVICE-LANGUAGE AUTO-TRANSLATOR (ZERO HOSTED DICTIONARIES)
 * ============================================================================
 * How it works:
 *  1. Reads the device's OS/browser language automatically (`navigator.language`).
 *     - If the device is set to English -> 0 overhead, app stays native English.
 *     - If the device is set to Spanish, French, German, Arabic, etc. ->
 *       automatically translates the UI so the user can read it seamlessly!
 *  2. Zero Hosted Dictionaries on GitHub:
 *     - Tier 1: Uses the browser's built-in on-device `window.Translator` AI
 *       language pack when available (Desktop Chrome / Chromebook Plus).
 *     - Tier 2: Uses free keyless translation (`translate.googleapis.com` with
 *       automatic fallback to `api.mymemory.translated.net`) for Android phones,
 *       projectors, Fire Sticks, iOS, Safari, Firefox, Xbox & PlayStation.
 *     - Every translated phrase is cached permanently on the user's OWN device
 *       (`device-vault.ts` + `localStorage`) so each UI label is only ever
 *       translated once and loads instantly offline afterward!
 *  3. React-Safe In-Place Text Translation + Instant Revert to English:
 *     - Mutates only `Text.nodeValue` and input `placeholder` attributes (never
 *       injects wrapper `<font>` tags that crash React!).
 *     - Keeps every original English string in memory so tapping "English"
 *       reverts the entire app back to crisp original English in <5ms!
 */

import { readDeviceVaultJson, writeDeviceVaultJson } from "./device-vault";

export const APP_LANGUAGE_UPDATED_EVENT = "rabtv_app_language_updated";

const PREF_STORAGE_KEY = "rabtv_app_language_pref_v1";
const CACHE_STORAGE_PREFIX = "rabtv_cache_i18n_v1_";
const VAULT_PREF_FILE = "app_language_pref.json";
const MAX_CACHED_PHRASES_PER_LANG = 900;

export interface AppLanguageOption {
  code: string; // "auto", "en", "es", "fr", etc.
  nativeLabel: string; // Always readable in the user's own language!
  englishName: string;
  tmdbLocale: string;
  rtl?: boolean;
}

export const SUPPORTED_APP_LANGUAGES: AppLanguageOption[] = [
  { code: "auto", nativeLabel: "📱 Device Default (Auto)", englishName: "Device Default", tmdbLocale: "en-US" },
  { code: "en", nativeLabel: "🇬🇧 English (Original)", englishName: "English", tmdbLocale: "en-US" },
  { code: "es", nativeLabel: "🇪🇸 Español", englishName: "Spanish", tmdbLocale: "es-ES" },
  { code: "fr", nativeLabel: "🇫🇷 Français", englishName: "French", tmdbLocale: "fr-CA" },
  { code: "de", nativeLabel: "🇩🇪 Deutsch", englishName: "German", tmdbLocale: "de-DE" },
  { code: "pt", nativeLabel: "🇧🇷 Português", englishName: "Portuguese", tmdbLocale: "pt-BR" },
  { code: "it", nativeLabel: "🇮🇹 Italiano", englishName: "Italian", tmdbLocale: "it-IT" },
  { code: "uk", nativeLabel: "🇺🇦 Українська", englishName: "Ukrainian", tmdbLocale: "uk-UA" },
  { code: "ru", nativeLabel: "🇷🇺 Русский", englishName: "Russian", tmdbLocale: "ru-RU" },
  { code: "ar", nativeLabel: "🇸🇦 العربية", englishName: "Arabic", tmdbLocale: "ar-SA", rtl: true },
  { code: "hu", nativeLabel: "🇭🇺 Magyar", englishName: "Hungarian", tmdbLocale: "hu-HU" },
  { code: "pl", nativeLabel: "🇵🇱 Polski", englishName: "Polish", tmdbLocale: "pl-PL" },
  { code: "nl", nativeLabel: "🇳🇱 Nederlands", englishName: "Dutch", tmdbLocale: "nl-NL" },
  { code: "tr", nativeLabel: "🇹🇷 Türkçe", englishName: "Turkish", tmdbLocale: "tr-TR" },
  { code: "hi", nativeLabel: "🇮🇳 हिन्दी", englishName: "Hindi", tmdbLocale: "hi-IN" },
  { code: "pa", nativeLabel: "🇮🇳 ਪੰਜਾਬੀ", englishName: "Punjabi", tmdbLocale: "pa-IN" },
  { code: "tl", nativeLabel: "🇵🇭 Tagalog / Filipino", englishName: "Tagalog", tmdbLocale: "tl-PH" },
  { code: "zh-CN", nativeLabel: "🇨🇳 中文 (简体)", englishName: "Chinese (Simplified)", tmdbLocale: "zh-CN" },
  { code: "ja", nativeLabel: "🇯🇵 日本語", englishName: "Japanese", tmdbLocale: "ja-JP" },
  { code: "ko", nativeLabel: "🇰🇷 한국어", englishName: "Korean", tmdbLocale: "ko-KR" },
  { code: "vi", nativeLabel: "🇻🇳 Tiếng Việt", englishName: "Vietnamese", tmdbLocale: "vi-VN" },
  { code: "el", nativeLabel: "🇬🇷 Ελληνικά", englishName: "Greek", tmdbLocale: "el-GR" },
  { code: "ro", nativeLabel: "🇷🇴 Română", englishName: "Romanian", tmdbLocale: "ro-RO" },
  { code: "sv", nativeLabel: "🇸🇪 Svenska", englishName: "Swedish", tmdbLocale: "sv-SE" },
  { code: "he", nativeLabel: "🇮🇱 עברית", englishName: "Hebrew", tmdbLocale: "he-IL", rtl: true },
  { code: "ur", nativeLabel: "🇵🇰 اردو", englishName: "Urdu", tmdbLocale: "ur-PK", rtl: true },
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

// ─── Language Detection & Preference Storage ─────────────────────────────────

export function normalizeLanguageCode(raw?: string | null): string {
  if (!raw) return "en";
  const cleaned = String(raw).trim().replace("_", "-");
  if (!cleaned) return "en";
  const lower = cleaned.toLowerCase();
  if (lower === "auto") return "auto";
  if (lower.startsWith("zh-tw") || lower.startsWith("zh-hk") || lower.startsWith("zh-hant")) {
    return "zh-TW";
  }
  if (lower.startsWith("zh")) return "zh-CN";
  const base = lower.split("-")[0];
  if (base === "fil") return "tl";
  if (base === "iw") return "he";
  return base || "en";
}

export function getDeviceLanguageCode(): string {
  if (typeof navigator === "undefined") return "en";
  const raw =
    (Array.isArray(navigator.languages) && navigator.languages[0]) ||
    navigator.language ||
    "en";
  return normalizeLanguageCode(raw);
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
  const found = SUPPORTED_APP_LANGUAGES.find((l) => l.code.toLowerCase() === norm.toLowerCase());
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

export function getActiveTmdbLanguage(): string {
  const eff = getEffectiveAppLanguage();
  const match = SUPPORTED_APP_LANGUAGES.find((l) => l.code.toLowerCase() === eff.toLowerCase());
  return match?.tmdbLocale || (eff === "en" ? "en-US" : eff);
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
}

export function revertAppToEnglish(): void {
  setAppLanguagePreference("en");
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
        if (parsed && typeof parsed === "object") {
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
    if (fromVault && typeof fromVault === "object") {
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
      ttlMs: 30 * 24 * 60 * 60 * 1000, // 30 days on device disk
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

  // Use a unique numeric-looking delimiter that translation engines preserve cleanly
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

    // If batch delimiter shifted slightly, translate individually (small fallback)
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
    try {
      const res = await fetch(
        `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
          phrase
        )}&langpair=en|${encodeURIComponent(targetLang)}`
      );
      if (!res.ok) continue;
      const json = await res.json();
      const translated = String(json?.responseData?.translatedText || "").trim();
      if (translated && !translated.toUpperCase().includes("MYMEMORY WARNING")) {
        out[phrase] = translated;
      }
    } catch {
      break;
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

  // Tier 1: Built-in on-device browser AI Translator (Desktop Chrome / Chromebook Plus)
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

  // Tier 2: Free keyless client-side translation (Android Phones, Projectors, Fire Sticks, Web)
  // Chunk into ~1200-char URL-safe batches so requests stay lightning fast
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
  // Must contain at least 2 ASCII letters (skips pure emojis, numbers, clocks, symbols)
  const letters = trimmed.match(/[a-zA-Z]/g);
  if (!letters || letters.length < 2) return false;
  // Skip URLs, emails, version strings (v2.6.9.0), S1 E2 badges, or hex/device IDs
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
  if (targetLang === "en") {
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

    // 1. Walk visible text nodes safely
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
          // React updated this node dynamically -> refresh original English source!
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

    // 2. Also translate input placeholders cleanly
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

    // Apply already-cached phrases IMMEDIATELY (0ms flash!)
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

    // Fetch only uncached phrases (capped at 60 per pass so pages stay responsive)
    if (neededPhrases.size > 0 && activeTargetLang === targetLang) {
      const batch = Array.from(neededPhrases).slice(0, 60);
      await translateBatch(batch, targetLang);

      // Verify user didn't revert to English while network was in flight!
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
  if (activeTargetLang === "en") return;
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

  if (effLang === "en") {
    restoreAllNodesToOriginalEnglish();
  } else {
    void runDomTranslationPass(effLang);
  }
}

/**
 * Starts the automatic device-language watcher & React-safe live DOM translator.
 * Call once inside `__root.tsx` `useEffect`. Returns a clean teardown function.
 */
export function initDeviceAutoTranslator(): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return () => {};
  }

  // Hydrate persistent preference from device vault if localStorage was wiped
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

  applyLanguageToDocumentAndDom();

  // Watch route transitions & dynamic modals to translate new text automatically
  if (!domObserver && document.body) {
    domObserver = new MutationObserver(() => {
      if (activeTargetLang !== "en") {
        scheduleDomTranslationSweep();
      }
    });
    domObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  const onLangChange = () => applyLanguageToDocumentAndDom();
  window.addEventListener("languagechange", onLangChange);
  window.addEventListener(APP_LANGUAGE_UPDATED_EVENT, onLangChange);

  return () => {
    window.removeEventListener("languagechange", onLangChange);
    window.removeEventListener(APP_LANGUAGE_UPDATED_EVENT, onLangChange);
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
