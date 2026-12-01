// src/lib/chat-moderation.ts
/**
 * ============================================================================
 * RABBiT TV — SHARED COMMUNITY MODERATION & STRICT 16+ SAFETY ENGINE
 * ============================================================================
 * Shared between User-to-User Chat AND Movie/TV Comments.
 *
 * Enforces:
 *  1. Strict 16+ Age Gate + Kids Safe Mode hard lockout (Fail-Closed!).
 *  2. Multi-pass obfuscation stripping (zero-width chars, bidi overrides,
 *     diacritics, leetspeak, repeated characters, punctuation splitting).
 *  3. Zero-tolerance Hate Speech, Threats, Self-Harm & Predatory Safety Shield.
 *  4. Profanity & Harassment Filter with automatic 3-strike 5-minute cooldown.
 *  5. Anti-phishing / scam link & message length / line-break constraints.
 */

import { getKidsModeLocked } from "./settings";

export const MIN_CHAT_AGE = 16;
export const MAX_CHAT_MESSAGE_LENGTH = 500;
export const MAX_CHAT_LINE_BREAKS = 8;

const MODERATION_STRIKES_KEY = "rabtv_chat_mod_strikes_v1";
const MODERATION_COOLDOWN_KEY = "rabtv_chat_mod_cooldown_until_v1";

export interface AgeGateStatus {
  allowed: boolean;
  age: number | null;
  isAdmin: boolean;
  kidsLocked: boolean;
  reason: "ok" | "kids_mode" | "under_16" | "age_missing";
}

export interface ModerationResult {
  allowed: boolean;
  cleanedText: string;
  severity: "none" | "profanity" | "hate_speech" | "harassment" | "safety" | "spam";
  reason?: string;
  cooldownRemainingSec?: number;
}

/**
 * STRICT FAIL-CLOSED 16+ AGE CHECK.
 * Returns `allowed: false` if:
 *  - Kids Safe Mode is locked ON
 *  - User age is missing / invalid / under 16
 * Admins always pass so they can moderate & respond.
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

  const rawAge = (localStorage.getItem("rabtv_user_age") || "").trim();
  const parsedAge = rawAge ? parseInt(rawAge, 10) : NaN;
  const validAge = Number.isFinite(parsedAge) && parsedAge >= 1 && parsedAge <= 120 ? parsedAge : null;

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

// ─── Unicode & Layout-Attack Sanitizer ───────────────────────────────────────

/**
 * Strips invisible zero-width characters, bidirectional override attacks
 * (Trojan Source / RTL layout breakers), and control codes while keeping
 * normal emojis, punctuation, and safe line breaks intact.
 */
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

// ─── Multi-Pass Evasion Normalizer (Leetspeak, Accents, Repetition, Dots) ───

function escapeRegexTerm(term: string): string {
  return term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeForModeration(input: string): { spaced: string; compact: string } {
  let s = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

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
  };
  s = s.replace(/[@4831!|0$57+]/g, (ch) => leetMap[ch] || ch);

  const spaced = s
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const compact = s
    .replace(/[^a-z]/g, "")
    .replace(/(.)\1+/g, "$1");

  return { spaced, compact };
}

// ─── Zero-Tolerance Pattern Lists ───────────────────────────────────────────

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
  "send nudes",
  "nude pics",
  "cp links",
  "child porn",
];

const PROFANITY_AND_HARASSMENT_PATTERNS: RegExp[] = [
  /\bf+u+c+k+(?:i+n+g*|e+d*|e+r+s*|o+f+f*)?\b/i,
  /\bm+o+t+h+e+r+f+u+c+k+/i,
  /\bs+h+i+t+(?:t+y*|h+e+a+d*|s*)?\b/i,
  /\bb+i+t+c+h+(?:e+s*|y*|i+n+g*)?\b/i,
  /\ba+s+s+h+o+l+e+s?\b/i,
  /\bc+u+n+t+s?\b/i,
  /\bd+i+c+k+h+e+a+d+s?\b/i,
  /\bw+h+o+r+e+s?\b/i,
  /\bs+l+u+t+s?\b/i,
  /\bb+a+s+t+a+r+d+s?\b/i,
  /\bd+o+u+c+h+e+b+a+g+s?\b/i,
  /\bp+r+i+c+k+s?\b/i,
  /\bc+o+c+k+s+u+c+k+/i,
  /\bstfu\b/i,
  /\bgtfo\b/i,
  /\bsuck my\b/i,
  /\bshut the f/i,
  /\byou are pathetic\b/i,
  /\byou are trash\b/i,
  /\bnobody likes you\b/i,
];

const SPAM_LINK_RE =
  /(?:https?:\/\/|www\.|bit\.ly\/|tinyurl\.com\/|t\.me\/|discord\.gg\/|onlyfans\.com|cash\.app|paypal\.me)/i;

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
 */
export function moderateCommunityText(
  rawText: string,
  options?: { allowLinks?: boolean }
): ModerationResult {
  const activeCooldown = getModerationCooldownSec();
  if (activeCooldown > 0) {
    return {
      allowed: false,
      cleanedText: "",
      severity: "safety",
      cooldownRemainingSec: activeCooldown,
      reason: `Chat safety cooldown active (${Math.ceil(activeCooldown / 60)} min remaining) after repeated guideline violations.`,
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

  if (!options?.allowLinks && SPAM_LINK_RE.test(cleaned)) {
    return {
      allowed: false,
      cleanedText: cleaned,
      severity: "spam",
      reason: "External links and promotional URLs are blocked to protect members from phishing and scams.",
    };
  }

  const { spaced, compact } = normalizeForModeration(cleaned);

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
