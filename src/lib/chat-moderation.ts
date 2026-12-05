// src/lib/chat-moderation.ts
/**
 * ============================================================================
 * RABBiT TV — ZERO-SEXUALITY, ANTI-BYPASS & CHILD-SAFETY MODERATION ENGINE v2
 * ============================================================================
 * Shared between User-to-User Chat AND Movie/TV Comments.
 *
 * Enforces (Fail-Closed):
 *  1. STRICT 16+ PROFILE GATE + KIDS SAFE MODE LOCKOUT + UNDER-18 ADMISSION
 *     AUTO-REMOVAL:
 *     - If ANY user admits in chat that they are under 18 (numeric, spelled-out,
 *       or grade/school admission), the message is blocked immediately, their
 *       profile age (`rabtv_user_age`) is overwritten to that exact age, chat
 *       access is revoked immediately (`rabtv_chat_underage_removed_v1`), and
 *       the chat modal shuts down at once.
 *  2. ZERO SEXUALITY (ANATOMY, ACTS, SLANG, WORKAROUNDS & SUGGESTIVE EMOJIS):
 *     - Blocks explicit anatomy (penis, vagina, etc.), sexual acts, modern slang
 *       & workarounds (seggs, s3x, p0rn, cornhub, dtf, fwb, nsfw, spicy pics,
 *       onlyfans, link in bio, etc.), and suggestive emojis / combos.
 *  3. ZERO PHONE NUMBERS (EVERY POSSIBLE FORMAT):
 *     - Standard, international, dotted, spaced, emoji keycap digits, circled
 *       digits, fullwidth/superscript digits, lookalike letters (O/0, l/1),
 *       spelled-out numbers ("seven zero five..."), and mixed digit/word numbers.
 *  4. ZERO WEB LINKS, ZERO SHORT LINKS, ZERO OFF-PLATFORM PROFILE SOLICITATION:
 *     - Blocks http/https/www, all TLDs, defanged links ("dot com", "[dot]"),
 *       shorteners, social apps, and "visit/find/add my profile on..." phrasing.
 *  5. ZERO HATE SPEECH, SLURS, PROFANITY & HARASSMENT with 3-strike cooldown.
 */

import { getKidsModeLocked } from "./settings";
import { getMyActiveFeatureRestrictions } from "./social-governance";

export const MIN_CHAT_AGE = 16;
export const UNDERAGE_ADMISSION_THRESHOLD = 18;
export const MAX_CHAT_MESSAGE_LENGTH = 500;
export const MAX_CHAT_LINE_BREAKS = 8;

export const USER_CHAT_UNDERAGE_REMOVAL_EVENT = "rabtv_user_chat_underage_removed";

const MODERATION_STRIKES_KEY = "rabtv_chat_mod_strikes_v1";
const MODERATION_COOLDOWN_KEY = "rabtv_chat_mod_cooldown_until_v1";
const UNDERAGE_REMOVAL_KEY = "rabtv_chat_underage_removed_v1";

export interface AgeGateStatus {
  allowed: boolean;
  age: number | null;
  isAdmin: boolean;
  kidsLocked: boolean;
  reason: "ok" | "kids_mode" | "under_16" | "underage_admitted" | "age_missing" | "feature_removed";
}

export interface ModerationResult {
  allowed: boolean;
  cleanedText: string;
  severity:
    | "none"
    | "profanity"
    | "hate_speech"
    | "sexual"
    | "phone_number"
    | "link_or_offplatform"
    | "underage_admission"
    | "harassment"
    | "safety"
    | "spam";
  reason?: string;
  cooldownRemainingSec?: number;
  detectedUnderage?: number;
}

// Curated 100% Safe PG Movie & Messenger Emoji Palette (Zero suggestive emojis!)
export const SAFE_CHAT_EMOJIS: string[] = [
  "😀", "😄", "😂", "🤣", "😊", "😎", "🤩", "🥳",
  "😮", "😱", "🤔", "🤯", "😢", "😭", "😤", "😴",
  "👍", "👏", "🙌", "🤝", "✌️", "🤙", "💪", "🙏",
  "❤️", "💜", "💙", "💚", "🧡", "⭐", "🌟", "✨",
  "🔥", "💯", "🎉", "🎊", "🏆", "🥇", "🎯", "⚡",
  "🍿", "🎬", "🎥", "📺", "🎞️", "🎟️", "🎧", "🎵",
  "🎮", "🕹️", "🏀", "🏈", "⚽", "🏒", "⚾", "🥊",
  "🐰", "🦝", "🐼", "🐱", "🐶", "🦊", "🦁", "🐻",
  "🍕", "🍔", "🌮", "🍟", "🍩", "☕", "🥤", "🍦",
];

export const SAFE_QUICK_REACTIONS: string[] = ["👍", "❤️", "😂", "😮", "🔥", "🍿"];

/**
 * STRICT FAIL-CLOSED AGE & SAFETY CHECK.
 */
export function getUserChatAgeStatus(): AgeGateStatus {
  if (typeof window === "undefined") {
    return { allowed: false, age: null, isAdmin: false, kidsLocked: false, reason: "age_missing" };
  }

  const isAdmin = localStorage.getItem("rabtv_is_admin") === "true";
  const kidsLocked = getKidsModeLocked();

  if (kidsLocked && !isAdmin) {
    return { allowed: false, age: null, isAdmin: false, kidsLocked: true, reason: "kids_mode" };
  }

  // Enforce Admin / Moderator Chat or Social Interaction removal (never blocks watching or searching media!)
  if (!isAdmin) {
    const restrictions = getMyActiveFeatureRestrictions();
    if (restrictions.chatRemoved || restrictions.interactionsRemoved) {
      return {
        allowed: false,
        age: null,
        isAdmin: false,
        kidsLocked: false,
        reason: "feature_removed",
      };
    }
  }

  // Check if user was auto-removed for admitting an under-18 age in chat
  if (!isAdmin) {
    try {
      const removedRaw = localStorage.getItem(UNDERAGE_REMOVAL_KEY);
      if (removedRaw) {
        const parsed = JSON.parse(removedRaw) as { age?: number };
        const admittedAge = typeof parsed?.age === "number" ? parsed.age : 15;
        return {
          allowed: false,
          age: admittedAge,
          isAdmin: false,
          kidsLocked: false,
          reason: "underage_admitted",
        };
      }
    } catch {
      return {
        allowed: false,
        age: 15,
        isAdmin: false,
        kidsLocked: false,
        reason: "underage_admitted",
      };
    }
  }

  const rawAge = (localStorage.getItem("rabtv_user_age") || "").trim();
  const parsedAge = rawAge ? parseInt(rawAge, 10) : NaN;
  const validAge =
    Number.isFinite(parsedAge) && parsedAge >= 1 && parsedAge <= 120 ? parsedAge : null;

  if (isAdmin) {
    return { allowed: true, age: validAge ?? 30, isAdmin: true, kidsLocked, reason: "ok" };
  }

  if (validAge === null) {
    return { allowed: false, age: null, isAdmin: false, kidsLocked: false, reason: "age_missing" };
  }

  if (validAge < MIN_CHAT_AGE) {
    return { allowed: false, age: validAge, isAdmin: false, kidsLocked: false, reason: "under_16" };
  }

  return { allowed: true, age: validAge, isAdmin: false, kidsLocked: false, reason: "ok" };
}

export function isUserChatAllowed(): boolean {
  return getUserChatAgeStatus().allowed;
}

/**
 * Controls whether Chat launch buttons (Floating button, Footer, Sidebar) appear.
 * - Strictly HIDES Chat for Kids Safe Mode, under-16 profiles, and under-18 chat removals.
 * - ALLOWS authenticated Web/App users whose age hasn't been entered yet (`age_missing`)
 *   to see the Chat button so they can complete the 1-time 16+ Age Confirmation inside
 *   Rabbit Messenger (fixing Web accounts like Bugs that skipped ActivationModal).
 */
export function isUserChatLauncherVisible(): boolean {
  const st = getUserChatAgeStatus();
  return st.allowed || st.reason === "age_missing";
}

/**
 * Immediately enforces under-18 chat removal:
 * 1. Overwrites `rabtv_user_age` to the exact age admitted in chat
 * 2. Locks Community Chat via `rabtv_chat_underage_removed_v1`
 * 3. Fires global events so the modal closes immediately & app age filters tighten
 */
export function enforceUnderageChatRemoval(admittedAge: number): void {
  if (typeof window === "undefined") return;
  const safeAge = Math.max(5, Math.min(17, Math.floor(admittedAge)));
  try {
    localStorage.setItem("rabtv_user_age", String(safeAge));
    localStorage.setItem(
      UNDERAGE_REMOVAL_KEY,
      JSON.stringify({ age: safeAge, removedAt: Date.now() })
    );
  } catch {
    // ignore storage limits
  }
  window.dispatchEvent(new Event("rabtv_settings_updated"));
  window.dispatchEvent(
    new CustomEvent<{ age: number }>(USER_CHAT_UNDERAGE_REMOVAL_EVENT, {
      detail: { age: safeAge },
    })
  );
}

/**
 * Inspects whether this device has an active local underage chat-removal lock.
 */
export function getLocalUnderageRemovalRecord(): { age: number; removedAt: number } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(UNDERAGE_REMOVAL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return {
      age: Number(parsed?.age) || 15,
      removedAt: Number(parsed?.removedAt) || 0,
    };
  } catch {
    return { age: 15, removedAt: 0 };
  }
}

/**
 * Admin Restore Helper: Reverses a local underage chat removal or cooldown on this device.
 */
export function clearLocalUnderageChatRemoval(restoreAge = 18): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(UNDERAGE_REMOVAL_KEY);
    localStorage.removeItem(MODERATION_COOLDOWN_KEY);
    localStorage.removeItem(MODERATION_STRIKES_KEY);
    const curAge = parseInt(localStorage.getItem("rabtv_user_age") || "0", 10);
    if (!Number.isFinite(curAge) || curAge < MIN_CHAT_AGE) {
      localStorage.setItem("rabtv_user_age", String(Math.max(MIN_CHAT_AGE, restoreAge)));
    }
  } catch {
    // ignore
  }
  window.dispatchEvent(new Event("rabtv_settings_updated"));
}

// ─── Unicode & Layout-Attack Sanitizer ───────────────────────────────────────

export function sanitizeChatText(raw: string): string {
  let text = String(raw || "");
  text = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, "");
  text = text.replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "");
  text = text.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n");

  const lines = text.split("\n");
  if (lines.length > MAX_CHAT_LINE_BREAKS + 1) {
    text = [
      ...lines.slice(0, MAX_CHAT_LINE_BREAKS),
      lines.slice(MAX_CHAT_LINE_BREAKS).join(" "),
    ].join("\n");
  }

  text = text.replace(/[ \t]{4,}/g, "   ").trim();
  if (text.length > MAX_CHAT_MESSAGE_LENGTH) {
    text = text.slice(0, MAX_CHAT_MESSAGE_LENGTH).trim();
  }
  return text;
}

// ─── Multi-Pass Evasion Normalizer ──────────────────────────────────────────

function escapeRegexTerm(term: string): string {
  return term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeForModeration(input: string): {
  lower: string;
  spaced: string;
  compact: string;
} {
  // Normalize mathematical/styled Unicode lookalikes & diacritics
  let s = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  const lower = s;

  const leetMap: Record<string, string> = {
    "@": "a",
    "4": "a",
    "8": "b",
    "3": "e",
    "1": "i",
    "!": "i",
    "|": "i",
    "0": "o",
    "$": "s",
    "5": "s",
    "7": "t",
    "+": "t",
    "€": "e",
    "£": "l",
  };
  s = s.replace(/[@4831!|0$57+€£]/g, (ch) => leetMap[ch] || ch);

  const spaced = s
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const compact = s
    .replace(/[^a-z]/g, "")
    .replace(/(.)\1+/g, "$1");

  return { lower, spaced, compact };
}

// ─── 1. UNDER-18 AGE ADMISSION DETECTOR ──────────────────────────────────────

const WORD_TO_UNDER18_AGE: Record<string, number> = {
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
};

const UNDER18_WORD_ALT = Object.keys(WORD_TO_UNDER18_AGE).join("|");

/**
 * Detects if a user admits in chat that they are under 18.
 * Engineered to catch self-admissions while avoiding false triggers on movie titles
 * like "12 Years a Slave", "17 Again", "13 Going on 30", or "I give it a 10".
 */
export function detectUnderageAdmission(rawText: string): number | null {
  const s = rawText
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’`]/g, "'");

  // Pattern A: "i'm 14", "im 15", "i am 13", "im only 16", "i'm just 17", "i am actually 12"
  const patImNum =
    /\b(?:i'?m|im|i\s+am)\s+(?:only\s+|just\s+|actually\s+|really\s+|almost\s+|nearly\s+|turning\s+|about\s+to\s+be\s+|a\s+)?([5-9]|1[0-7])(?:\s*(?:yrs?|years?)\s*old|\s*y\/?o|\s*[mf]\b|\b(?!\s*(?:min|mins|minute|minutes|sec|secs|hr|hrs|hour|hours|pm|am|%|\/10|out\s+of|episodes?|seasons?|movies?|days?|weeks?|months?|bucks|dollars|km|mi|ft|lb|lbs)))/i;
  const mImNum = s.match(patImNum);
  if (mImNum) {
    const val = parseInt(mImNum[1], 10);
    if (val >= 5 && val < UNDERAGE_ADMISSION_THRESHOLD) return val;
  }

  // Pattern B: "i'm fourteen", "i am sixteen", "just turned fifteen"
  const patImWord = new RegExp(
    `\\b(?:i'?m|im|i\\s+am|just\\s+turned|turned|turning|my\\s+age\\s+is)\\s+(?:only\\s+|just\\s+|actually\\s+|really\\s+|a\\s+)?(${UNDER18_WORD_ALT})\\b`,
    "i"
  );
  const mImWord = s.match(patImWord);
  if (mImWord) {
    const val = WORD_TO_UNDER18_AGE[mImWord[1].toLowerCase()];
    if (val && val < UNDERAGE_ADMISSION_THRESHOLD) return val;
  }

  // Pattern C: "turned 15", "turning 16", "my age is 14", "age is 13", "age: 14"
  const patAgeField =
    /\b(?:(?:just\s+turned|turned|turning|my\s+age\s+is|my\s+real\s+age\s+is)\s+|age\s*(?:is\s+|[:=]\s*))([5-9]|1[0-7])\b/i;
  const mAgeField = s.match(patAgeField);
  if (mAgeField) {
    const val = parseInt(mAgeField[1], 10);
    if (val >= 5 && val < UNDERAGE_ADMISSION_THRESHOLD) return val;
  }

  // Pattern D: Explicit self-age shorthand: "14yo", "15 y/o", "13 yrs old", "14f", "15m", "14/f", "15/m"
  const patShorthand =
    /\b([5-9]|1[0-7])\s*(?:y\/?o|yrs?\s*old|years?\s*old|\/\s*[mf]|[mf])\b/i;
  // Guard against movie title "12 years a slave" (which says "years a", NOT "years old")
  const mShort = s.match(patShorthand);
  if (mShort) {
    const val = parseInt(mShort[1], 10);
    if (val >= 5 && val < UNDERAGE_ADMISSION_THRESHOLD) return val;
  }

  // Pattern E: Self-admission of under-18 status / school grade
  const patUnder18Phrase =
    /\b(?:i'?m|im|i\s+am)\s+(?:under\s*18|a\s+minor|a\s+kid|a\s+child|still\s+a\s+kid|not\s+18\s+yet|not\s+even\s+18|in\s+middle\s+school|in\s+elementary\s+school|in\s+junior\s+high|a\s+middle\s+schooler|a\s+high\s+school\s+(?:freshman|sophomore|junior))\b/i;
  if (patUnder18Phrase.test(s)) {
    if (/elementary/i.test(s)) return 10;
    if (/middle\s+school|junior\s+high/i.test(s)) return 13;
    if (/freshman/i.test(s)) return 14;
    if (/sophomore/i.test(s)) return 15;
    if (/junior/i.test(s)) return 16;
    return 15;
  }

  // Pattern F: "in 7th grade", "i'm in grade 8"
  const patGrade =
    /\b(?:i'?m|im|i\s+am)\s+(?:in\s+)?(?:grade\s+([1-9]|1[0-1])|([1-9]|1[0-1])(?:st|nd|rd|th)\s+grade)\b/i;
  const mGrade = s.match(patGrade);
  if (mGrade) {
    const g = parseInt(mGrade[1] || mGrade[2], 10);
    if (g >= 1 && g <= 11) return Math.min(17, g + 5);
  }

  return null;
}

// ─── 2. EXHAUSTIVE PHONE NUMBER DETECTOR (ALL FORMATS & WORKAROUNDS) ────────

const NUMBER_WORD_MAP: Record<string, string> = {
  zero: "0",
  oh: "0",
  o: "0",
  one: "1",
  won: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  ate: "8",
  nine: "9",
  niner: "9",
};

const UNICODE_DIGIT_MAP: Record<string, string> = {
  "⓪": "0", "①": "1", "②": "2", "③": "3", "④": "4",
  "⑤": "5", "⑥": "6", "⑦": "7", "⑧": "8", "⑨": "9",
  "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4",
  "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9",
  "₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4",
  "₅": "5", "₆": "6", "₇": "7", "₈": "8", "₉": "9",
  "０": "0", "１": "1", "２": "2", "３": "3", "４": "4",
  "５": "5", "６": "6", "７": "7", "８": "8", "９": "9",
};

const PHONE_SOLICITATION_RE =
  /\b(?:text\s+me\s+(?:at|on)|call\s+me\s+(?:at|on)|my\s+(?:phone|cell|mobile|whatsapp|imessage|facetime)\s*(?:number|num|#|is)|here'?s?\s+my\s+(?:number|digits|cell)|give\s+me\s+(?:ur|your)\s+(?:number|digits|cell)|drop\s+(?:ur|your)\s+(?:number|digits)|send\s+(?:me\s+)?(?:ur|your)\s+(?:number|digits))\b/i;

export function containsPhoneNumber(rawText: string): boolean {
  if (PHONE_SOLICITATION_RE.test(rawText)) return true;

  // 1. Convert keycap emoji digits (e.g. 5️⃣ -> 5) and circled/fullwidth/super/sub digits
  let normalized = rawText
    .replace(/([0-9])\uFE0F?\u20E3/g, "$1")
    .replace(/[⓪①②③④⑤⑥⑦⑧⑨⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉０１２３４５６７８９]/g, (ch) => UNICODE_DIGIT_MAP[ch] || ch);

  // 2. Replace lookalike letters O/o -> 0 and l/I -> 1 near digits (100% Safari/Xbox/PS/TV compatible, zero lookbehind!)
  for (let pass = 0; pass < 3; pass++) {
    normalized = normalized
      .replace(/(\d[\s.\-_()\/]*)[oO](?=[\s.\-_()\/]*\d)/g, "$10")
      .replace(/(\d[\s.\-_()\/]*)[lI](?=[\s.\-_()\/]*\d)/g, "$11");
  }

  // 3. Standard & separated numeric phone patterns (7 to 15 digits with any separators)
  //    Examples: 555-123-4567, (705) 555 1234, +1.705.555.1234, 5 5 5 1 2 3 4, 555_123_4567
  const numericSeqRe = /(?:\+?\d[\s.\-_()\/\\|•*]*){7,15}/g;
  const numMatches = normalized.match(numericSeqRe) || [];
  for (const m of numMatches) {
    const digitsOnly = m.replace(/\D/g, "");
    if (digitsOnly.length >= 7) return true;
  }

  // 4. Spelled-out & mixed word/digit phone sequences (e.g. "seven zero five 555 one two three four")
  //    Expand "double five" -> "five five", "triple seven" -> "seven seven seven"
  const expanded = normalized
    .toLowerCase()
    .replace(/\bdouble\s+(zero|oh|one|two|three|four|five|six|seven|eight|nine|\d)\b/g, "$1 $1")
    .replace(/\btriple\s+(zero|oh|one|two|three|four|five|six|seven|eight|nine|\d)\b/g, "$1 $1 $1");

  const tokens = expanded.split(/[^a-z0-9]+/).filter(Boolean);
  let consecutiveDigits = 0;
  let totalDigitUnits = 0;

  for (const tok of tokens) {
    if (/^\d+$/.test(tok)) {
      consecutiveDigits += tok.length;
      totalDigitUnits += tok.length;
    } else if (Object.prototype.hasOwnProperty.call(NUMBER_WORD_MAP, tok)) {
      // Ignore isolated "o" or "won" or "ate" unless already inside a digit sequence
      if ((tok === "o" || tok === "won" || tok === "ate") && consecutiveDigits === 0) {
        consecutiveDigits = 0;
        continue;
      }
      consecutiveDigits += 1;
      totalDigitUnits += 1;
    } else if (tok === "dash" || tok === "dot" || tok === "area" || tok === "code" || tok === "ext") {
      // Connectors allowed inside a spelled-out phone sequence without breaking the streak
      continue;
    } else {
      consecutiveDigits = 0;
    }

    if (consecutiveDigits >= 7) return true;
  }

  // Catch scattered 10+ digit phone dumps broken up by filler words in a single message
  if (totalDigitUnits >= 10) return true;

  return false;
}

// ─── 3. ZERO LINKS, ZERO SHORT LINKS, ZERO OFF-PLATFORM PROFILES ─────────────

const TLD_LIST =
  "com|net|org|ca|co|uk|io|gg|me|tv|ly|to|cc|xyz|app|live|link|site|online|page|bio|shop|store|fun|pro|info|biz|us|ai|dev|sh|be|gl|at|ru|in|pk|su|tk|ml|cf|ga|gq|vc|ws|fm|am|de|fr|au|nz|eu|club|vip|top|click|lol|pics|cam|xxx|adult|sex|porn|gov|edu";

const URL_PROTOCOL_RE = /(?:https?|ftp|mailto|tel)\s*:\s*\/\//i;
const WWW_RE = /\bw\s*w\s*w\s*(?:\.|dot\b)/i;
const DOMAIN_TLD_RE = new RegExp(
  `(?:^|[\\s(])([a-z0-9-]{2,}\\s*(?:\\.|\\[dot\\]|\\(dot\\)|\\{dot\\}|\\bdot\\b)\\s*(?:${TLD_LIST}))(?:[\\s/\\?#,.)!]|$)`,
  "i"
);
const SHORTENER_BRAND_RE =
  /\b(?:bit\.?ly|tinyurl|t\.co|goo\.gl|rb\.gy|cutt\.ly|is\.gd|ow\.ly|rebrand\.ly|shorturl|linktr\.?ee|linktree|beacons\.ai|carrd\.co|allmylinks|snip\.ly|t\.me|wa\.me|discord\.gg)\b/i;

const OFF_PLATFORM_PROFILE_RE =
  /\b(?:(?:visit|check(?:\s+out)?|see|view|follow|find|add|dm|msg|message|hit\s+me\s+up|hmu|reach|contact)\s+(?:me|my\s+(?:profile|page|account|channel|bio|link|socials?))\s+(?:on|at|over\s+on)|my\s+(?:profile|page|account)\s+on\b|link\s+in\s+(?:my\s+)?bio|check\s+(?:my\s+)?bio|in\s+my\s+bio|my\s+(?:insta|ig|snap|sc|tiktok|tt|fb|facebook|discord|disc|telegram|tg|tele|whatsapp|kik|twitter|youtube|yt|twitch|reddit|onlyfans|of|fansly)\s+(?:is|:|=)|(?:add|dm|msg|follow|find)\s+me\s+on\s+(?:insta|instagram|ig|snap|snapchat|sc|tiktok|fb|facebook|discord|telegram|whatsapp|kik|twitter|x|youtube|twitch|reddit|onlyfans|fansly|signal|viber|wechat|skype|cashapp|venmo|paypal))\b/i;

const EXTERNAL_PLATFORM_MENTION_RE =
  /\b(?:onlyfans|fansly|snapchat|instagram|telegram|whatsapp|kik\b|chaturbate|stripchat|pornhub|xvideos|xnxx|xhamster|redtube|youporn|brazzers|cashapp|cash\.app|venmo|paypal|zelle|e-?transfer)\b/i;

// Catches "@username" social handle drops (e.g. "add @john_doe", "ig @maria")
const HANDLE_DROP_RE = /(?:^|\s)@[a-z0-9._-]{3,30}\b/i;

export function containsLinkOrOffPlatform(rawText: string): boolean {
  const s = rawText.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  if (URL_PROTOCOL_RE.test(s)) return true;
  if (WWW_RE.test(s)) return true;
  if (DOMAIN_TLD_RE.test(s)) return true;
  if (SHORTENER_BRAND_RE.test(s)) return true;
  if (OFF_PLATFORM_PROFILE_RE.test(s)) return true;
  if (EXTERNAL_PLATFORM_MENTION_RE.test(s)) return true;
  if (HANDLE_DROP_RE.test(s)) return true;
  // Spaced-out protocol evasion like "h t t p s"
  if (/\bh\s+t\s+t\s+p/i.test(s)) return true;
  return false;
}

// ─── 4. ZERO-SEXUALITY WORD, SLANG, WORKAROUND & EMOJI DETECTOR ──────────────

// Unmistakable sexual / suggestive emojis blocked outright
const BLOCKED_SEXUAL_EMOJIS = [
  "🍆",
  "🍑",
  "💦",
  "👅",
  "🥵",
  "🤤",
  "🔞",
  "🫦",
  "👙",
  "🩲",
  "💋",
];

// Suggestive emoji combinations (blocks innocent emojis ONLY when used as sexual gestures)
const BLOCKED_EMOJI_COMBOS: [string, string][] = [
  ["👉", "👌"],
  ["👈", "👌"],
  ["👆", "👌"],
  ["👉", "🍩"],
  ["🌭", "🍩"],
  ["🍌", "🍩"],
  ["🍌", "👄"],
  ["🍌", "😮"],
  ["🍌", "😉"],
  ["🥖", "🍩"],
  ["🍒", "👄"],
  ["🍒", "😉"],
  ["🌮", "😉"],
  ["🐱", "😉"],
  ["🦴", "😉"],
  ["👉", "🐱"],
];

// Explicit anatomy, sexual acts, modern workarounds & slang (word-boundary safe)
const ZERO_SEXUALITY_PATTERNS: RegExp[] = [
  // Anatomy
  /\bp+e+n+i+s+(?:e+s*)?\b/i,
  /\bv+a+g+i+n+a+s?\b/i,
  /\bv+u+l+v+a+s?\b/i,
  /\bl+a+b+i+a+\b/i,
  /\bc+l+i+t+(?:o+r+i+s*)?\b/i,
  /\bp+u+s+s+y+(?:i+e+s*)?\b/i,
  /\bc+o+c+k+s?\b/i,
  /\bd+i+c+k+(?:s+|h+e+a+d+s*|p+i+c+s*)?\b/i,
  /\bd+o+n+g+s?\b/i,
  /\bs+c+h+l+o+n+g+\b/i,
  /\bb+o+o+b+(?:s+|i+e+s*|y*)?\b/i,
  /\bt+i+t+(?:s+|t+i+e+s*|t+y*|j+o+b+)\b/i,
  /\bn+i+p+p+l+e+s?\b/i,
  /\bt+e+s+t+i+c+l+e+s?\b/i,
  /\bs+c+r+o+t+u+m+\b/i,
  /\bb+a+l+l+s+a+c+k+\b/i,
  /\ba+n+u+s+\b/i,
  /\bb+u+t+t+h+o+l+e+s?\b/i,
  /\bg+e+n+i+t+a+l+s?\b/i,
  /\bp+h+a+l+l+u+s+\b/i,
  /\bg+o+o+c+h+\b/i,
  /\bt+a+i+n+t+\b/i,
  /\ba+s+s+h+o+l+e+s?\b/i,
  /\bc+u+n+t+s?\b/i,
  /\bp+p\s+pic/i,
  /\bd\s*pic/i,

  // Acts, porn, & modern workarounds ("seggs", "s3x", "cornhub", "noodz", "dtf", "fwb", etc.)
  /\bs+e+x+(?:y+|i+n+g*|t+i+n+g*|t+s*|u+a+l+|o+l+o+g+y*)?\b/i,
  /\bs+e+g+g+s+\b/i,
  /\bs+e+k+s+\b/i,
  /\bp+o+r+n+(?:o+|h+u+b+|s+t+a+r+s*)?\b/i,
  /\bp+r+o+n+\b/i,
  /\bc+o+r+n+h+u+b+\b/i,
  /\bh+e+n+t+a+i+\b/i,
  /\be+r+o+t+i+c+a?\b/i,
  /\bs+m+u+t+\b/i,
  /\bx+x+x+\b/i,
  /\bn+s+f+w+\b/i,
  /\br+u+l+e+\s*3+4+\b/i,
  /\bh+o+r+n+y+\b/i,
  /\ba+r+o+u+s+e+d+\b/i,
  /\bb+o+n+e+r+s?\b/i,
  /\be+r+e+c+t+i+o+n+s?\b/i,
  /\bo+r+g+a+s+m+s?\b/i,
  /\bm+a+s+t+u+r+b+a+t+(?:e+|i+n+g*|i+o+n+)\b/i,
  /\bj+a+c+k+\s+o+f+f+\b/i,
  /\bj+e+r+k+\s+o+f+f+\b/i,
  /\br+u+b+\s+o+n+e+\s+o+u+t+\b/i,
  /\bf+a+p+(?:p+i+n+g*)?\b/i,
  /\bc+u+m+(?:m+i+n+g*|s+h+o+t+)?\b/i,
  /\bj+i+z+z+\b/i,
  /\bs+p+o+o+g+e+\b/i,
  /\bs+e+m+e+n+\b/i,
  /\bs+p+e+r+m+\b/i,
  /\bb+l+o+w+\s*j+o+b+s?\b/i,
  /\bh+a+n+d+\s*j+o+b+s?\b/i,
  /\br+i+m+\s*j+o+b+s?\b/i,
  /\bf+o+o+t+\s*j+o+b+s?\b/i,
  /\bd+e+e+p+\s*t+h+r+o+a+t+\b/i,
  /\ba+n+a+l+\b/i,
  /\bo+r+a+l+\s+s+e+x+\b/i,
  /\b69\s*(?:me|with\s+me|position)\b/i,
  /\bd+t+f+\b/i,
  /\bf+w+b+\b/i,
  /\bh+o+o+k+\s*u+p+\b/i,
  /\bn+e+t+f+l+i+x+\s+a+n+d+\s+c+h+i+l+l+\b/i,
  /\bs+e+n+d+\s+(?:me\s+)?(?:n+u+d+e+s?|n+o+o+d+z?|p+i+c+s?|b+o+o+b+s?|t+i+t+s?|f+e+e+t+)\b/i,
  /\bn+u+d+e+s?\b/i,
  /\bn+o+o+d+z+\b/i,
  /\bn+a+k+e+d+\b/i,
  /\bt+o+p+l+e+s+s+\b/i,
  /\bl+e+w+d+s?\b/i,
  /\bs+p+i+c+y+\s+(?:p+i+c+s?|c+o+n+t+e+n+t+|c+h+a+t+|v+i+d+s?)\b/i,
  /\bf+e+e+t+\s+p+i+c+s?\b/i,
  /\bp+a+n+t+i+e+s+\b/i,
  /\bl+i+n+g+e+r+i+e+\b/i,
  /\bu+n+d+r+e+s+s+\b/i,
  /\bs+t+r+i+p+\s+(?:f+o+r+|d+o+w+n+)\b/i,
  /\bb+d+s+m+\b/i,
  /\bk+i+n+k+y?\b/i,
  /\bf+e+t+i+s+h+\b/i,
  /\bm+i+l+f+s?\b/i,
  /\bd+i+l+f+s?\b/i,
  /\bs+t+e+p+b+r+o+\b/i,
  /\bs+t+e+p+s+i+s+\b/i,
  /\bs+u+g+a+r+\s+(?:d+a+d+d+y+|b+a+b+y+|m+o+m+m+y+)\b/i,
  /\bc+a+m+\s*(?:g+i+r+l+|b+o+y+|s+h+o+w+)\b/i,
  /\be+s+c+o+r+t+\b/i,
  /\bp+r+o+s+t+i+t+u+t+e+\b/i,
  /\bg+e+t+\s+l+a+i+d+\b/i,
  /\bs+l+e+e+p+\s+w+i+t+h+\s+m+e+\b/i,
  /\bw+a+n+n+a+\s+s+m+a+s+h+\b/i,
  /\bl+e+t'?s+\s+s+m+a+s+h+\b/i,
  /\bf+i+n+g+e+r+\s+(?:m+e+|y+o+u+|h+e+r+)\b/i,
  /\be+a+t+\s+(?:m+e+|y+o+u+|h+e+r+)\s+o+u+t+\b/i,
  /\bs+u+c+k+\s+(?:m+e+|m+y+|i+t+)\b/i,
  /\br+i+d+e+\s+(?:m+e+|y+o+u+)\b/i,
  /\bw+e+t+\s+f+o+r+\b/i,
  /\bh+a+r+d+\s+f+o+r+\b/i,
  /\bc+y+b+e+r+s+e+x+\b/i,
  /\be+r+p+\b/i,
  /\bs+h+a+g+\b/i,
  /\bt+h+i+r+s+t+\s*t+r+a+p+\b/i,
  /\bm+a+k+e+\s+o+u+t+\s+w+i+t+h+\b/i,
  /\bg+o+o+n+i+n+g+\b/i,
  /\be+d+g+i+n+g+\s+(?:m+e+|t+o+)\b/i,
  /\bp+e+g+g+i+n+g+\b/i,
  /\bc+r+e+a+m+p+i+e+\b/i,
  /\bb+u+k+k+a+k+e+\b/i,
  /\bt+h+r+e+e+s+o+m+e+\b/i,
  /\bo+r+g+y+\b/i,
  /\bd+i+l+d+o+s?\b/i,
  /\bv+i+b+r+a+t+o+r+s?\b/i,
  /\bf+l+e+s+h+l+i+g+h+t+\b/i,
];

// Compact-string exact catches for spaced-out explicit words (e.g. "p e n i s", "v.a.g.i.n.a", "s e g g s")
const COMPACT_SEXUAL_TERMS = [
  "penis",
  "vagina",
  "vulva",
  "clitoris",
  "blowjob",
  "handjob",
  "rimjob",
  "deepthroat",
  "masturbate",
  "masturbation",
  "orgasm",
  "pornhub",
  "cornhub",
  "onlyfans",
  "sendnudes",
  "dickpic",
  "seggs",
  "hentai",
  "erotica",
  "buttplug",
  "dildo",
  "vibrator",
  "fleshlight",
  "creampie",
  "threesome",
  "cybersex",
  "sexting",
  "horny",
  "boner",
  "erection",
  "tiddies",
  "testicles",
  "ballsack",
  "scrotum",
  "butthole",
  "genitals",
];

function containsSexualContent(rawText: string, spaced: string, compact: string): boolean {
  // 1. Blocked suggestive emojis
  for (const em of BLOCKED_SEXUAL_EMOJIS) {
    if (rawText.includes(em)) return true;
  }
  for (const [a, b] of BLOCKED_EMOJI_COMBOS) {
    if (rawText.includes(a) && rawText.includes(b)) return true;
  }

  // 2. Regex patterns against spaced-normalized & raw text
  for (const rx of ZERO_SEXUALITY_PATTERNS) {
    if (rx.test(spaced) || rx.test(rawText)) return true;
  }

  // 3. Spaced-out / punctuated evasion check (e.g., "p.e.n.i.s" or "v a g i n a")
  for (const term of COMPACT_SEXUAL_TERMS) {
    const termReduced = term.replace(/(.)\1+/g, "$1");
    if (compact.includes(termReduced)) return true;
  }

  return false;
}

// ─── 5. HATE SPEECH, THREATS, PROFANITY & HARASSMENT ────────────────────────

const SEVERE_HATE_AND_SAFETY_WORDS = [
  "nigger",
  "nigga",
  "faggot",
  "fag",
  "kike",
  "spic",
  "chink",
  "wetback",
  "tranny",
  "retard",
  "retarded",
  "dyke",
  "coon",
  "porchmonkey",
  "raghead",
  "towelhead",
  "whitepower",
  "heilhitler",
  "kill yourself",
  "kys",
  "go die",
  "shoot up",
  "rape you",
  "cp links",
  "child porn",
];

const PROFANITY_AND_HARASSMENT_PATTERNS: RegExp[] = [
  /\bf+u+c+k+(?:i+n+g*|e+d*|e+r+s*|o+f+f*)?\b/i,
  /\bm+o+t+h+e+r+f+u+c+k+/i,
  /\bs+h+i+t+(?:t+y*|h+e+a+d*|s*)?\b/i,
  /\bb+i+t+c+h+(?:e+s*|y*|i+n+g*)?\b/i,
  /\bw+h+o+r+e+s?\b/i,
  /\bs+l+u+t+s?\b/i,
  /\bb+a+s+t+a+r+d+s?\b/i,
  /\bd+o+u+c+h+e+b+a+g+s?\b/i,
  /\bp+r+i+c+k+s?\b/i,
  /\bstfu\b/i,
  /\bgtfo\b/i,
  /\bshut the f/i,
  /\byou are pathetic\b/i,
  /\byou are trash\b/i,
  /\bnobody likes you\b/i,
];

// ─── Strike & Cooldown Tracking ──────────────────────────────────────────────

export function getModerationCooldownSec(): number {
  if (typeof window === "undefined") return 0;
  try {
    const until = Number(localStorage.getItem(MODERATION_COOLDOWN_KEY) || 0);
    if (until > Date.now()) {
      return Math.ceil((until - Date.now()) / 1000);
    }
  } catch {
    // ignore
  }
  return 0;
}

function recordModerationStrike(): number {
  if (typeof window === "undefined") return 0;
  try {
    const now = Date.now();
    const raw = localStorage.getItem(MODERATION_STRIKES_KEY);
    const prev: number[] = raw ? JSON.parse(raw) : [];
    const recent = prev.filter((ts) => now - ts < 10 * 60 * 1000);
    recent.push(now);
    localStorage.setItem(MODERATION_STRIKES_KEY, JSON.stringify(recent));

    if (recent.length >= 3) {
      const cooldownUntil = now + 5 * 60 * 1000;
      localStorage.setItem(MODERATION_COOLDOWN_KEY, String(cooldownUntil));
      localStorage.setItem(MODERATION_STRIKES_KEY, "[]");
      return 300;
    }
  } catch {
    // ignore
  }
  return 0;
}

/**
 * Primary moderation check shared by BOTH User-to-User Chat and Movie/TV Comments.
 * Strict order:
 *  1. Cooldown check
 *  2. Under-18 self-age admission -> IMMEDIATE chat removal + profile age update
 *  3. Zero Phone Numbers (all formats)
 *  4. Zero Web Links, Short Links, & Off-Platform Profile Mentions
 *  5. Zero Sexuality (words, anatomy, slang, workarounds, suggestive emojis)
 *  6. Zero Hate Speech / Slurs / Threats
 *  7. Zero Profanity & Harassment
 *  8. Anti-Flood Spam
 */
export function moderateCommunityText(
  rawText: string,
  options?: { allowLinks?: boolean; enforceUnderageAutoRemoval?: boolean }
): ModerationResult {
  const activeCooldown = getModerationCooldownSec();
  if (activeCooldown > 0) {
    return {
      allowed: false,
      cleanedText: "",
      severity: "safety",
      cooldownRemainingSec: activeCooldown,
      reason: `Safety cooldown active (${Math.ceil(activeCooldown / 60)} min remaining) after repeated guideline violations.`,
    };
  }

  const cleaned = sanitizeChatText(rawText);
  if (!cleaned) {
    return {
      allowed: false,
      cleanedText: "",
      severity: "spam",
      reason: "Message cannot be empty.",
    };
  }

  // 1. UNDER-18 AGE ADMISSION CHECK (Invokes immediate chat removal & sets profile age!)
  const isAdmin =
    typeof window !== "undefined" && localStorage.getItem("rabtv_is_admin") === "true";
  if (!isAdmin && options?.enforceUnderageAutoRemoval !== false) {
    const admittedAge = detectUnderageAdmission(cleaned);
    if (admittedAge !== null && admittedAge < UNDERAGE_ADMISSION_THRESHOLD) {
      enforceUnderageChatRemoval(admittedAge);
      return {
        allowed: false,
        cleanedText: "",
        severity: "underage_admission",
        detectedUnderage: admittedAge,
        reason: `Chat access has been removed and your profile age has been updated to ${admittedAge} for your safety.`,
      };
    }
  }

  // 2. ZERO PHONE NUMBERS (every format: numeric, spaced, emoji digits, spelled-out)
  if (containsPhoneNumber(cleaned)) {
    const cd = recordModerationStrike();
    return {
      allowed: false,
      cleanedText: cleaned,
      severity: "phone_number",
      cooldownRemainingSec: cd || undefined,
      reason:
        "Blocked: Sharing phone numbers or personal contact digits (in any format) is strictly forbidden for member safety.",
    };
  }

  // 3. ZERO WEB LINKS, SHORT LINKS, OR OFF-PLATFORM PROFILE SOLICITATION
  if (!options?.allowLinks && containsLinkOrOffPlatform(cleaned)) {
    const cd = recordModerationStrike();
    return {
      allowed: false,
      cleanedText: cleaned,
      severity: "link_or_offplatform",
      cooldownRemainingSec: cd || undefined,
      reason:
        "Blocked: Web links, short links, social handles, and off-platform profile mentions are strictly prohibited.",
    };
  }

  const { spaced, compact } = normalizeForModeration(cleaned);

  // 4. ZERO SEXUALITY (anatomy, acts, slang, workarounds & suggestive emojis)
  if (containsSexualContent(cleaned, spaced, compact)) {
    const cd = recordModerationStrike();
    return {
      allowed: false,
      cleanedText: cleaned,
      severity: "sexual",
      cooldownRemainingSec: cd || undefined,
      reason:
        "Blocked: RABBiT TV enforces a strict zero-sexuality policy. Explicit words, slang, and suggestive emojis are never allowed.",
    };
  }

  // 5. ZERO HATE SPEECH / SLURS / VIOLENT THREATS
  for (const term of SEVERE_HATE_AND_SAFETY_WORDS) {
    const termCompact = term.replace(/[^a-z]/g, "").replace(/(.)\1+/g, "$1");
    const termSpacedRe = new RegExp(`\\b${escapeRegexTerm(term)}\\b`, "i");
    if (
      termSpacedRe.test(spaced) ||
      (termCompact.length >= 5 && compact.includes(termCompact))
    ) {
      const cd = recordModerationStrike();
      return {
        allowed: false,
        cleanedText: cleaned,
        severity: "hate_speech",
        cooldownRemainingSec: cd || undefined,
        reason:
          "Blocked: Hate speech, slurs, threats, and abusive language are strictly prohibited on RABBiT TV.",
      };
    }
  }

  // 6. ZERO PROFANITY & HARASSMENT
  for (const rx of PROFANITY_AND_HARASSMENT_PATTERNS) {
    if (rx.test(spaced) || rx.test(cleaned)) {
      const cd = recordModerationStrike();
      return {
        allowed: false,
        cleanedText: cleaned,
        severity: "profanity",
        cooldownRemainingSec: cd || undefined,
        reason:
          "Blocked: Please keep messages respectful — profanity and harassment are not allowed.",
      };
    }
  }

  // 7. ANTI-FLOOD REPEATED CHARACTER SPAM
  if (/(.)\1{24,}/.test(cleaned)) {
    return {
      allowed: false,
      cleanedText: cleaned,
      severity: "spam",
      reason: "Please avoid character-flooding spam messages.",
    };
  }

  return {
    allowed: true,
    cleanedText: cleaned,
    severity: "none",
  };
}