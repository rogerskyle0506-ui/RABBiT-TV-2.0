// src/lib/member-profiles.ts
/**
 * ============================================================================
 * RABBiT TV — MEMBER PUBLIC PROFILES, COMPLETE DIRECTORY & MESSAGE HANDSHAKES
 * ============================================================================
 * Stored cleanly in the auto-provisioned `"community"` private Gist bucket via
 * `gist-client.ts` (zero bloat on the Core Auth/Keys Gist!):
 *  - `member_profiles_v2.json` : Facebook-style optional public profile cards,
 *      opt-in watch activity, dedication stats, & privacy toggles.
 *  - `chat_handshakes.json`    : First-time Message Request consent gate
 *      ("X is trying to contact you — do you wish to read their message?").
 */

import {
  readGistJsonFile,
  patchGistFilesSerialized,
  runSerializedGistTransaction,
  generateSecureId,
  isGistConfigured,
  getVerifiedGitHubServerTimeMs,
  isAppUserIdle,
} from "./gist-client";
import { fetchPublicWebDirectoryUsers } from "./web-auth-client";
import { getRawWatchHistory } from "./watch-history";
import { getSavedUserAge, getOrCreateDeviceId } from "./settings";
import { getCurrentWebSession } from "./web-auth-client";
import { getActiveMascotBadge } from "./mascots";
import type {
  UserChatNetworkDoc,
  UserChatThread,
  NetworkUserProfile,
} from "./user-chat-service";

export const MEMBER_PROFILES_FILE = "member_profiles_v2.json";
export const CHAT_HANDSHAKES_FILE = "chat_handshakes.json";
export const COMMUNITY_REVIEWS_FILE = "community_reviews.json";
export const MEMBER_PROFILES_UPDATED_EVENT = "rabtv_member_profiles_updated";

const SIX_MONTHS_MS = 180 * 24 * 60 * 60 * 1000;
const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;
const TWO_YEARS_MS = 730 * 24 * 60 * 60 * 1000;

// ─── Inclusive, Respectful Facebook-Style Personal Detail Options ─────────────

export const PRONOUN_OPTIONS = [
  "Prefer not to say",
  "He/Him",
  "She/Her",
  "They/Them",
  "He/They",
  "She/They",
  "Any Pronouns",
  "Custom",
] as const;

export const GENDER_IDENTITY_OPTIONS = [
  "Prefer not to say",
  "Woman",
  "Man",
  "Non-binary",
  "Transgender Woman",
  "Transgender Man",
  "Genderfluid",
  "Agender",
  "Two-Spirit",
  "Custom",
] as const;

export const ORIENTATION_OPTIONS = [
  "Prefer not to say",
  "Straight (Heterosexual)",
  "Gay",
  "Lesbian",
  "Bisexual",
  "Pansexual",
  "Asexual",
  "Queer",
  "Questioning",
  "Custom",
] as const;

export const RELATIONSHIP_STATUS_OPTIONS = [
  "Prefer not to say",
  "Single",
  "In a relationship",
  "Engaged",
  "Married",
  "Domestic partnership",
  "Civil union",
  "It's complicated",
  "Separated",
  "Divorced",
  "Widowed",
] as const;

export const COUNTRY_OPTIONS = [
  "Prefer not to say",
  "🇨🇦 Canada",
  "🇺🇸 United States",
  "🇬🇧 United Kingdom",
  "🇦🇺 Australia",
  "🇳🇿 New Zealand",
  "🇮🇪 Ireland",
  "🇩🇪 Germany",
  "🇫🇷 France",
  "🇳🇱 Netherlands",
  "🇪🇸 Spain",
  "🇮🇹 Italy",
  "🇵🇹 Portugal",
  "🇸🇪 Sweden",
  "🇳🇴 Norway",
  "🇩🇰 Denmark",
  "🇫🇮 Finland",
  "🇵🇱 Poland",
  "🇺🇦 Ukraine",
  "🇭🇺 Hungary",
  "🇲🇽 Mexico",
  "🇧🇷 Brazil",
  "🇦🇷 Argentina",
  "🇨🇴 Colombia",
  "🇯🇲 Jamaica",
  "🇯🇵 Japan",
  "🇰🇷 South Korea",
  "🇵🇭 Philippines",
  "🇮🇳 India",
  "🇿🇦 South Africa",
  "🇳🇬 Nigeria",
  "🇦🇪 United Arab Emirates",
  "🌍 Other",
] as const;

export const FAVORITE_GENRE_OPTIONS = [
  "Action",
  "Sci-Fi",
  "Comedy",
  "Thriller",
  "Horror",
  "Drama",
  "Crime",
  "Documentary",
  "Anime",
  "Animation",
  "Fantasy",
  "Mystery",
  "Romance",
  "Western",
  "Sports",
  "Classic Cinema",
] as const;

export type ProfileCoverAccent =
  | "crimson"
  | "cyber"
  | "violet"
  | "emerald"
  | "amber"
  | "obsidian";

export const COVER_ACCENT_OPTIONS: {
  id: ProfileCoverAccent;
  label: string;
  gradient: string;
}[] = [
  {
    id: "crimson",
    label: "Grunge Crimson",
    gradient: "from-red-900/90 via-rose-950/85 to-zinc-950",
  },
  {
    id: "cyber",
    label: "Neon Cyber",
    gradient: "from-cyan-900/90 via-sky-950/85 to-zinc-950",
  },
  {
    id: "violet",
    label: "Electric Violet",
    gradient: "from-violet-900/90 via-purple-950/85 to-zinc-950",
  },
  {
    id: "emerald",
    label: "Toxic Emerald",
    gradient: "from-emerald-900/90 via-teal-950/85 to-zinc-950",
  },
  {
    id: "amber",
    label: "Street Amber",
    gradient: "from-amber-900/90 via-orange-950/85 to-zinc-950",
  },
  {
    id: "obsidian",
    label: "Midnight Steel",
    gradient: "from-zinc-800/95 via-neutral-900/90 to-black",
  },
];

// ─── Data Types ──────────────────────────────────────────────────────────────

export interface ProfileWatchedItem {
  id: string;
  title: string;
  mediaType: "movie" | "tv";
  posterUrl?: string;
  progressPercent?: number;
}

export interface ProfileCustomDetail {
  id: string;
  label: string;
  value: string;
}

export interface MemberPublicProfile {
  userId: string;
  displayName: string;
  username?: string;
  mascot: string;
  joinedAt: number;
  lastActiveAt: number;
  source?: string;
  platformLabel?: string;
  coverAccent?: ProfileCoverAccent;

  // Facebook-style "Intro" & "About" (ALL 100% OPTIONAL, never required for signup)
  bio?: string;
  country?: string;
  cityRegion?: string;
  hometown?: string;
  showAgePublicly?: boolean;
  publicAge?: number;
  pronouns?: string;
  customPronouns?: string;
  genderIdentity?: string;
  customGender?: string;
  sexualOrientation?: string;
  customOrientation?: string;
  relationshipStatus?: string;
  work?: string;
  education?: string;
  languages?: string;
  hobbies?: string;
  favoriteQuote?: string;
  favoriteMovie?: string;
  favoriteShow?: string;
  favoriteGenres?: string[];
  watchLaterNote?: string;
  customDetails?: ProfileCustomDetail[];

  // Watching & Reviews Privacy Controls
  showWatchActivity?: boolean;
  showPublicReviews?: boolean;
  moviesWatchedCount?: number;
  showsWatchedCount?: number;
  recentWatches?: ProfileWatchedItem[];
  updatedAt?: number;
}

export interface MemberProfilesDoc {
  v: 2;
  updatedAt: number;
  profiles: Record<string, MemberPublicProfile>;
}

export interface MemberTenureInfo {
  joinedAt: number;
  daysOnPlatform: number;
  durationLabel: string;
  hasBlueCheckmark: boolean; // 6+ months
  hasOneYearBadge: boolean; // 1+ year
  hasTwoYearBadge: boolean; // 2+ years
}

export interface DedicationRankInfo {
  tierTitle: string;
  tierEmoji: string;
  tierDesc: string;
  badgeClass: string;
  totalWatched: number;
  moviesCount: number;
  showsCount: number;
  moviePercent: number;
  tvPercent: number;
}

export interface PublicMemberReview {
  id: string;
  mediaTitle: string;
  mediaType?: "movie" | "tv";
  rating?: number;
  text: string;
  createdAt: number;
  authorName: string;
}

export type HandshakeStatus = "none" | "pending" | "accepted" | "declined";

export interface ChatHandshakeRecord {
  threadId: string;
  initiatorId: string;
  initiatorName: string;
  recipientId: string;
  recipientName: string;
  status: "pending" | "accepted" | "declined";
  createdAt: number;
  updatedAt: number;
}

export interface ChatHandshakesDoc {
  v: 1;
  updatedAt: number;
  handshakes: Record<string, ChatHandshakeRecord>;
}

export interface EffectiveHandshakeState {
  status: HandshakeStatus;
  initiatorId?: string;
  initiatorName?: string;
  recipientId?: string;
  recipientName?: string;
  isIncomingPendingForMe: boolean;
  isOutgoingPendingFromMe: boolean;
}

// ─── Tenure, Badges & Viewer Dedication Calculations ─────────────────────────

export function computeTenureAndBadges(joinedAtMs?: number): MemberTenureInfo {
  const now = Date.now();
  const safeJoined =
    typeof joinedAtMs === "number" && Number.isFinite(joinedAtMs) && joinedAtMs > 1_500_000_000_000
      ? Math.min(joinedAtMs, now)
      : now;
  const elapsedMs = Math.max(0, now - safeJoined);
  const days = Math.floor(elapsedMs / (24 * 60 * 60 * 1000));

  let durationLabel = "Joined today";
  if (days >= 730) {
    const yrs = Math.floor(days / 365);
    const remMo = Math.floor((days % 365) / 30);
    durationLabel =
      remMo > 0
        ? `${yrs} year${yrs === 1 ? "" : "s"}, ${remMo} mo`
        : `${yrs} year${yrs === 1 ? "" : "s"}`;
  } else if (days >= 365) {
    const remMo = Math.floor((days - 365) / 30);
    durationLabel = remMo > 0 ? `1 year, ${remMo} mo` : "1 year";
  } else if (days >= 30) {
    const mo = Math.floor(days / 30);
    durationLabel = `${mo} month${mo === 1 ? "" : "s"}`;
  } else if (days >= 7) {
    const wks = Math.floor(days / 7);
    durationLabel = `${wks} week${wks === 1 ? "" : "s"}`;
  } else if (days >= 1) {
    durationLabel = `${days} day${days === 1 ? "" : "s"}`;
  }

  return {
    joinedAt: safeJoined,
    daysOnPlatform: days,
    durationLabel,
    hasBlueCheckmark: elapsedMs >= SIX_MONTHS_MS,
    hasOneYearBadge: elapsedMs >= ONE_YEAR_MS,
    hasTwoYearBadge: elapsedMs >= TWO_YEARS_MS,
  };
}

export function computeDedicationStats(
  moviesCountRaw?: number,
  showsCountRaw?: number,
  recentWatches?: ProfileWatchedItem[]
): DedicationRankInfo {
  let moviesCount = Math.max(0, Math.floor(moviesCountRaw || 0));
  let showsCount = Math.max(0, Math.floor(showsCountRaw || 0));

  if (moviesCount === 0 && showsCount === 0 && Array.isArray(recentWatches) && recentWatches.length > 0) {
    for (const item of recentWatches) {
      if (item.mediaType === "tv") showsCount++;
      else moviesCount++;
    }
  }

  const totalWatched = moviesCount + showsCount;
  const moviePercent = totalWatched > 0 ? Math.round((moviesCount / totalWatched) * 100) : 50;
  const tvPercent = totalWatched > 0 ? 100 - moviePercent : 50;

  if (totalWatched >= 120) {
    return {
      tierTitle: "Cinema Legend",
      tierEmoji: "🏆",
      tierDesc: "Elite RABBiT TV watcher — lives and breathes movies & shows.",
      badgeClass: "border-amber-400/75 bg-amber-500/20 text-amber-200",
      totalWatched,
      moviesCount,
      showsCount,
      moviePercent,
      tvPercent,
    };
  }
  if (totalWatched >= 60) {
    const isTvLean = showsCount > moviesCount;
    return {
      tierTitle: isTvLean ? "Certified TV Buff" : "Certified Movie Buff",
      tierEmoji: "🔥",
      tierDesc: isTvLean
        ? "Dedicated binge-watcher who rarely misses a series."
        : "True film buff with an impressive movie library.",
      badgeClass: "border-rose-400/70 bg-rose-500/20 text-rose-200",
      totalWatched,
      moviesCount,
      showsCount,
      moviePercent,
      tvPercent,
    };
  }
  if (totalWatched >= 25) {
    const isTvLean = showsCount >= moviesCount;
    return {
      tierTitle: isTvLean ? "Series Regular" : "Avid Cinephile",
      tierEmoji: isTvLean ? "📺" : "🎬",
      tierDesc: "Active regular viewer with strong movie & TV taste.",
      badgeClass: "border-cyan-400/70 bg-cyan-500/20 text-cyan-200",
      totalWatched,
      moviesCount,
      showsCount,
      moviePercent,
      tvPercent,
    };
  }
  if (totalWatched >= 10) {
    return {
      tierTitle: "Weekend Binger",
      tierEmoji: "🍿",
      tierDesc: "Loves kicking back for weekend movie & show marathons.",
      badgeClass: "border-violet-400/65 bg-violet-500/20 text-violet-200",
      totalWatched,
      moviesCount,
      showsCount,
      moviePercent,
      tvPercent,
    };
  }
  if (totalWatched >= 3) {
    return {
      tierTitle: "Occasional Viewer",
      tierEmoji: "☕",
      tierDesc: "Drops in casually for a good movie or episode.",
      badgeClass: "border-emerald-400/60 bg-emerald-500/20 text-emerald-200",
      totalWatched,
      moviesCount,
      showsCount,
      moviePercent,
      tvPercent,
    };
  }
  return {
    tierTitle: "New Explorer",
    tierEmoji: "🌱",
    tierDesc: "Just getting started on RABBiT TV.",
    badgeClass: "border-zinc-500/60 bg-zinc-800/80 text-zinc-200",
    totalWatched,
    moviesCount,
    showsCount,
    moviePercent,
    tvPercent,
  };
}

// ─── Profile Text Safety Validator (Allows Respectful Identity Terms, Blocks Links/Phones/Abuse) ─

const PROFILE_LINK_REGEX =
  /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|gg|me|tv|co|ca|uk|xyz|ly|be|app|link)\b)/i;
const PROFILE_PHONE_REGEX = /(?:\+?\d[\s().-]*){7,}/;
const PROFILE_OFFPLATFORM_REGEX =
  /\b(snapchat|snap\s*me|instagram|insta|whatsapp|telegram|tiktok|discord\.gg|onlyfans|kik|cashapp|venmo|dm\s+me\s+on)\b/i;
const PROFILE_EXPLICIT_REGEX =
  /\b(nudes?|nsfw|hookup|hook\s*up|fwb|dtf|horny|porn|xxx|sexting|escort|sugar\s*daddy|sugar\s*baby)\b/i;

export function validateSafeProfileField(
  label: string,
  raw: string | undefined,
  maxLen = 140
): { ok: boolean; cleaned: string; error?: string } {
  const cleaned = String(raw || "")
    .replace(/[\u200B-\u200D\uFEFF\x00-\x1F\x7F<>]/g, "")
    .trim()
    .slice(0, maxLen);

  if (!cleaned) return { ok: true, cleaned: "" };
  if (PROFILE_LINK_REGEX.test(cleaned)) {
    return { ok: false, cleaned, error: `${label}: Web links are not allowed on public profiles.` };
  }
  if (PROFILE_PHONE_REGEX.test(cleaned)) {
    return { ok: false, cleaned, error: `${label}: Phone numbers are not allowed on public profiles.` };
  }
  if (PROFILE_OFFPLATFORM_REGEX.test(cleaned)) {
    return {
      ok: false,
      cleaned,
      error: `${label}: Off-platform social handles or contact requests are disabled for safety.`,
    };
  }
  if (PROFILE_EXPLICIT_REGEX.test(cleaned)) {
    return {
      ok: false,
      cleaned,
      error: `${label}: Please keep public profiles respectful and non-explicit.`,
    };
  }
  return { ok: true, cleaned };
}

// ─── Local Watch History Snapshot Helper ─────────────────────────────────────

export function buildLocalWatchActivitySnapshot(): {
  moviesWatchedCount: number;
  showsWatchedCount: number;
  recentWatches: ProfileWatchedItem[];
} {
  try {
    const raw = getRawWatchHistory();
    if (!Array.isArray(raw) || raw.length === 0) {
      return { moviesWatchedCount: 0, showsWatchedCount: 0, recentWatches: [] };
    }

    const uniqueMovies = new Set<string>();
    const uniqueShows = new Set<string>();
    const recent: ProfileWatchedItem[] = [];
    const seenRecent = new Set<string>();

    // Sort newest & confirmed-watched items first so "I have seen this Title." updates immediately
    const sortedRaw = [...(raw as any[])].sort((a, b) => {
      const aTs = Number(a?.updatedAt || 0) || (a?.lastWatchedAt ? Date.parse(a.lastWatchedAt) || 0 : 0);
      const bTs = Number(b?.updatedAt || 0) || (b?.lastWatchedAt ? Date.parse(b.lastWatchedAt) || 0 : 0);
      return bTs - aTs;
    });

    for (const h of sortedRaw) {
      if (!h) continue;
      const mType: "movie" | "tv" =
        h.mediaType === "tv" || h.media_type === "tv" || String(h.id || "").startsWith("tv-")
          ? "tv"
          : "movie";
      const cleanId = String(h.mediaId ?? h.id ?? "")
        .replace(/^(movie|tv)-/i, "")
        .replace(/-s\d+-e\d+$/i, "")
        .trim();
      const title = String(h.title || "").trim();
      const dedupeKey = cleanId || title.toLowerCase();
      if (!dedupeKey) continue;

      if (mType === "tv") uniqueShows.add(dedupeKey);
      else uniqueMovies.add(dedupeKey);

      const recentKey = `${mType}:${dedupeKey}`;
      if (!title || title === "Unknown Title" || seenRecent.has(recentKey)) continue;
      seenRecent.add(recentKey);

      if (recent.length < 12) {
        const imgPath = h.posterPath ?? h.poster_path ?? h.image;
        const posterUrl =
          typeof imgPath === "string" && imgPath.startsWith("http")
            ? imgPath
            : typeof imgPath === "string" && imgPath.startsWith("/")
              ? `https://image.tmdb.org/t/p/w342${imgPath}`
              : undefined;
        recent.push({
          id: cleanId || String(h.id ?? recentKey),
          title: title.slice(0, 80),
          mediaType: mType,
          posterUrl,
          progressPercent:
            h.confirmedCompleted
              ? 100
              : typeof h.progressPercent === "number"
                ? Math.round(h.progressPercent)
                : undefined,
        });
      }
    }

    const movies = uniqueMovies.size;
    const shows = uniqueShows.size;

    return {
      moviesWatchedCount: movies,
      showsWatchedCount: shows,
      recentWatches: recent,
    };
  } catch {
    return { moviesWatchedCount: 0, showsWatchedCount: 0, recentWatches: [] };
  }
}

// ─── Cloud Member Profiles Read / Write ──────────────────────────────────────

function makeEmptyProfilesDoc(): MemberProfilesDoc {
  return { v: 2, updatedAt: Date.now(), profiles: {} };
}

export async function fetchMemberProfilesDoc(force = false): Promise<MemberProfilesDoc> {
  if (!isGistConfigured()) return makeEmptyProfilesDoc();
  const parsed = await readGistJsonFile<any>(MEMBER_PROFILES_FILE, null, {
    bucket: "community",
    force,
    maxAgeMs: force ? 0 : 12_000,
  });
  if (parsed && typeof parsed === "object" && parsed.profiles && typeof parsed.profiles === "object") {
    return {
      v: 2,
      updatedAt: Number(parsed.updatedAt) || Date.now(),
      profiles: parsed.profiles as Record<string, MemberPublicProfile>,
    };
  }
  return makeEmptyProfilesDoc();
}

export async function saveMyMemberPublicProfile(
  myIdentity: { userId: string; displayName: string; mascot: string },
  updates: Partial<MemberPublicProfile>
): Promise<{ ok: boolean; profile?: MemberPublicProfile; doc?: MemberProfilesDoc; error?: string }> {
  // Validate all free-text fields safely (while keeping inclusive dropdowns 100% open!)
  const textChecks: [string, string | undefined, number][] = [
    ["Bio", updates.bio, 260],
    ["City / Region", updates.cityRegion, 60],
    ["Hometown", updates.hometown, 60],
    ["Custom Pronouns", updates.customPronouns, 40],
    ["Custom Gender", updates.customGender, 40],
    ["Custom Orientation", updates.customOrientation, 40],
    ["Work", updates.work, 90],
    ["Education", updates.education, 90],
    ["Languages", updates.languages, 90],
    ["Hobbies", updates.hobbies, 140],
    ["Favorite Quote", updates.favoriteQuote, 160],
    ["Favorite Movie", updates.favoriteMovie, 80],
    ["Favorite TV Show", updates.favoriteShow, 80],
    ["Want to Watch Next", updates.watchLaterNote, 90],
  ];

  const cleanedMap: Record<string, string | undefined> = {};
  for (const [label, val, maxLen] of textChecks) {
    if (val !== undefined) {
      const res = validateSafeProfileField(label, val, maxLen);
      if (!res.ok) return { ok: false, error: res.error };
      cleanedMap[label] = res.cleaned;
    }
  }

  let cleanedCustomDetails: ProfileCustomDetail[] | undefined = undefined;
  if (Array.isArray(updates.customDetails)) {
    cleanedCustomDetails = [];
    for (const item of updates.customDetails.slice(0, 8)) {
      const lCheck = validateSafeProfileField("Custom Detail Label", item?.label, 36);
      if (!lCheck.ok) return { ok: false, error: lCheck.error };
      const vCheck = validateSafeProfileField("Custom Detail Value", item?.value, 120);
      if (!vCheck.ok) return { ok: false, error: vCheck.error };
      if (lCheck.cleaned && vCheck.cleaned) {
        cleanedCustomDetails.push({
          id: item.id || generateSecureId("cd", 4),
          label: lCheck.cleaned,
          value: vCheck.cleaned,
        });
      }
    }
  }

  if (!isGistConfigured()) {
    return { ok: false, error: "Cloud profile storage is offline right now." };
  }

  return runSerializedGistTransaction(async () => {
    const doc = await fetchMemberProfilesDoc(true);
    const prev = doc.profiles[myIdentity.userId];
    const now = Date.now();
    const watchSnap = buildLocalWatchActivitySnapshot();
    const savedAge = getSavedUserAge();
    const showWatch =
      updates.showWatchActivity !== undefined
        ? updates.showWatchActivity
        : prev?.showWatchActivity ?? true;
    const showAge =
      updates.showAgePublicly !== undefined
        ? updates.showAgePublicly
        : prev?.showAgePublicly ?? false;

    const merged: MemberPublicProfile = {
      ...(prev || {}),
      userId: myIdentity.userId,
      displayName: myIdentity.displayName,
      username: myIdentity.displayName,
      mascot: myIdentity.mascot || prev?.mascot || "🐰",
      joinedAt: prev?.joinedAt || now,
      lastActiveAt: now,
      coverAccent: updates.coverAccent ?? prev?.coverAccent ?? "crimson",
      bio: updates.bio !== undefined ? cleanedMap["Bio"] : prev?.bio,
      country: updates.country !== undefined ? updates.country : prev?.country,
      cityRegion:
        updates.cityRegion !== undefined ? cleanedMap["City / Region"] : prev?.cityRegion,
      hometown: updates.hometown !== undefined ? cleanedMap["Hometown"] : prev?.hometown,
      showAgePublicly: showAge,
      publicAge: showAge && savedAge && savedAge >= 16 ? savedAge : undefined,
      pronouns: updates.pronouns !== undefined ? updates.pronouns : prev?.pronouns,
      customPronouns:
        updates.customPronouns !== undefined
          ? cleanedMap["Custom Pronouns"]
          : prev?.customPronouns,
      genderIdentity:
        updates.genderIdentity !== undefined ? updates.genderIdentity : prev?.genderIdentity,
      customGender:
        updates.customGender !== undefined ? cleanedMap["Custom Gender"] : prev?.customGender,
      sexualOrientation:
        updates.sexualOrientation !== undefined
          ? updates.sexualOrientation
          : prev?.sexualOrientation,
      customOrientation:
        updates.customOrientation !== undefined
          ? cleanedMap["Custom Orientation"]
          : prev?.customOrientation,
      relationshipStatus:
        updates.relationshipStatus !== undefined
          ? updates.relationshipStatus
          : prev?.relationshipStatus,
      work: updates.work !== undefined ? cleanedMap["Work"] : prev?.work,
      education: updates.education !== undefined ? cleanedMap["Education"] : prev?.education,
      languages: updates.languages !== undefined ? cleanedMap["Languages"] : prev?.languages,
      hobbies: updates.hobbies !== undefined ? cleanedMap["Hobbies"] : prev?.hobbies,
      favoriteQuote:
        updates.favoriteQuote !== undefined ? cleanedMap["Favorite Quote"] : prev?.favoriteQuote,
      favoriteMovie:
        updates.favoriteMovie !== undefined ? cleanedMap["Favorite Movie"] : prev?.favoriteMovie,
      favoriteShow:
        updates.favoriteShow !== undefined ? cleanedMap["Favorite TV Show"] : prev?.favoriteShow,
      favoriteGenres:
        updates.favoriteGenres !== undefined
          ? updates.favoriteGenres.slice(0, 8)
          : prev?.favoriteGenres,
      watchLaterNote:
        updates.watchLaterNote !== undefined
          ? cleanedMap["Want to Watch Next"]
          : prev?.watchLaterNote,
      customDetails:
        cleanedCustomDetails !== undefined ? cleanedCustomDetails : prev?.customDetails,
      showWatchActivity: showWatch,
      showPublicReviews:
        updates.showPublicReviews !== undefined
          ? updates.showPublicReviews
          : prev?.showPublicReviews ?? true,
      moviesWatchedCount: Math.max(prev?.moviesWatchedCount || 0, watchSnap.moviesWatchedCount),
      showsWatchedCount: Math.max(prev?.showsWatchedCount || 0, watchSnap.showsWatchedCount),
      recentWatches: showWatch
        ? watchSnap.recentWatches.length > 0
          ? watchSnap.recentWatches
          : prev?.recentWatches || []
        : [],
      updatedAt: now,
    };

    doc.profiles[myIdentity.userId] = merged;
    doc.updatedAt = now;

    const ok = await patchGistFilesSerialized(
      {
        [MEMBER_PROFILES_FILE]: {
          content: JSON.stringify(doc),
        },
      },
      { bucket: "community" }
    );

    if (!ok) {
      return { ok: false, error: "Could not save profile to cloud right now." };
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(MEMBER_PROFILES_UPDATED_EVENT));
    }
    return { ok: true, profile: merged, doc };
  });
}

// ─── COMPLETE SERVER DIRECTORY MERGER (FIXES "ONLY SEEING 1 USER"!) ─────────

const IGNORED_PLACEHOLDER_NAMES = new Set([
  "",
  "legacy",
  "unassigned",
  "admin recycled",
  "guest",
  "unknown",
  "member",
  "friend",
  "user",
]);

function cleanOwnerName(raw: string): string {
  // Turns "Bugs (32)" or "Bugs (Age: 32)" into "Bugs"
  return String(raw || "")
    .replace(/\s*\((?:age[:\s]*)?\d+\)\s*$/i, "")
    .replace(/[\u200B-\u200D\uFEFF\x00-\x1F\x7F<>]/g, "")
    .trim()
    .slice(0, 32);
}

function parseTimestampSafe(raw: any): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 1_500_000_000) {
    return raw > 1e12 ? raw : raw * 1000;
  }
  if (typeof raw === "string" && raw.trim()) {
    const ms = Date.parse(raw);
    if (!Number.isNaN(ms)) return ms;
  }
  return 0;
}

function normHandle(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
}

/**
 * Fetches EVERY real user across the entire RABBiT TV server by aggregating:
 *  - `user_chats_network.json`
 *  - `member_profiles_v2.json`
 *  - `web_users_vault.json` (safe public usernames only)
 *  - `community_profiles.json`
 *  - `keys.json` (claimed + assigned owners)
 *  - `trial_devices.json`
 *  - `referrals.json`
 *  - `activations.json` & `activation_requests.json`
 *
 * Uses truncation-safe `gist-client.ts` so >1 MB Gists never hide users!
 */
export async function fetchCompleteServerDirectory(options?: {
  force?: boolean;
  existingChatDoc?: UserChatNetworkDoc;
}): Promise<{
  members: MemberPublicProfile[];
  profilesById: Record<string, MemberPublicProfile>;
}> {
  const force = Boolean(options?.force);

  const [
    richDoc,
    webUsers,
    communityProfilesRaw,
    keysRaw,
    trialsRaw,
    referralsRaw,
    activationsRaw,
    requestsRaw,
  ] = await Promise.all([
    fetchMemberProfilesDoc(force).catch(() => makeEmptyProfilesDoc()),
    fetchPublicWebDirectoryUsers(force).catch(() => []),
    readGistJsonFile<any>("community_profiles.json", null, {
      bucket: "community",
      force,
      maxAgeMs: force ? 0 : 20_000,
    }).catch(() => null),
    readGistJsonFile<any>("keys.json", [], {
      force,
      maxAgeMs: force ? 0 : 25_000,
    }).catch(() => []),
    readGistJsonFile<any>("trial_devices.json", [], {
      force,
      maxAgeMs: force ? 0 : 25_000,
    }).catch(() => []),
    readGistJsonFile<any>("referrals.json", null, {
      force,
      maxAgeMs: force ? 0 : 25_000,
    }).catch(() => null),
    readGistJsonFile<any>("activations.json", [], {
      force,
      maxAgeMs: force ? 0 : 25_000,
    }).catch(() => []),
    readGistJsonFile<any>("activation_requests.json", [], {
      force,
      maxAgeMs: force ? 0 : 25_000,
    }).catch(() => []),
  ]);

  // Map by canonical handle (lowercase username) so duplicate entries across
  // keys/web/chat merge cleanly into ONE unified person with their earliest joinedAt!
  const byHandle = new Map<string, MemberPublicProfile>();
  const idAliasMap = new Map<string, string>(); // userId -> handle

  const upsertMember = (incoming: {
    userId?: string;
    displayName: string;
    mascot?: string;
    joinedAt?: number;
    lastActiveAt?: number;
    source?: string;
    platformLabel?: string;
    bio?: string;
    watchLaterNote?: string;
    rich?: Partial<MemberPublicProfile>;
    preferUserId?: boolean;
  }) => {
    const cleanName = cleanOwnerName(incoming.displayName);
    const handle = normHandle(cleanName);
    if (!handle || handle.length < 2 || IGNORED_PLACEHOLDER_NAMES.has(cleanName.toLowerCase())) {
      return;
    }

    const fallbackId = incoming.userId?.trim() || `member_${handle}`;
    const existing = byHandle.get(handle);
    const incJoined = incoming.joinedAt && incoming.joinedAt > 0 ? incoming.joinedAt : 0;
    const incActive = incoming.lastActiveAt && incoming.lastActiveAt > 0 ? incoming.lastActiveAt : 0;

    if (!existing) {
      const base: MemberPublicProfile = {
        ...(incoming.rich || {}),
        userId: fallbackId,
        displayName: cleanName,
        username: cleanName,
        mascot: incoming.mascot || incoming.rich?.mascot || "🐰",
        joinedAt: incJoined || incActive || Date.now(),
        lastActiveAt: incActive || incJoined || Date.now(),
        source: incoming.source || incoming.rich?.source,
        platformLabel: incoming.platformLabel || incoming.rich?.platformLabel,
        bio: incoming.rich?.bio ?? incoming.bio,
        watchLaterNote: incoming.rich?.watchLaterNote ?? incoming.watchLaterNote,
      };
      byHandle.set(handle, base);
      idAliasMap.set(base.userId, handle);
      if (incoming.userId) idAliasMap.set(incoming.userId, handle);
      return;
    }

    // Merge earliest join date (preserves 6-month / 1-year / 2-year badge tenure!)
    const earliestJoined =
      incJoined > 0 && existing.joinedAt > 0
        ? Math.min(existing.joinedAt, incJoined)
        : incJoined || existing.joinedAt;

    const latestActive = Math.max(existing.lastActiveAt || 0, incActive || 0);

    // Prefer an active chat/web userId over a synthetic `member_...` ID
    const shouldReplaceId =
      incoming.userId &&
      (incoming.preferUserId || existing.userId.startsWith("member_"));

    const nextProfile: MemberPublicProfile = {
      ...existing,
      ...(incoming.rich || {}),
      userId: shouldReplaceId ? incoming.userId! : existing.userId,
      displayName: existing.displayName || cleanName,
      mascot:
        (incoming.rich?.mascot && incoming.rich.mascot !== "🐰"
          ? incoming.rich.mascot
          : incoming.mascot && incoming.mascot !== "🐰"
            ? incoming.mascot
            : existing.mascot) || "🐰",
      joinedAt: earliestJoined || Date.now(),
      lastActiveAt: latestActive || Date.now(),
      source: existing.source || incoming.source,
      platformLabel: existing.platformLabel || incoming.platformLabel,
      bio: incoming.rich?.bio || existing.bio || incoming.bio,
      watchLaterNote:
        incoming.rich?.watchLaterNote || existing.watchLaterNote || incoming.watchLaterNote,
    };

    byHandle.set(handle, nextProfile);
    idAliasMap.set(nextProfile.userId, handle);
    if (incoming.userId) idAliasMap.set(incoming.userId, handle);
  };

  // 1. Existing Messenger users (`user_chats_network.json`) — highest priority userIds
  const chatUsers: NetworkUserProfile[] = Object.values(options?.existingChatDoc?.users || {});
  for (const u of chatUsers) {
    if (!u?.displayName) continue;
    upsertMember({
      userId: u.userId,
      displayName: u.displayName,
      mascot: u.mascot,
      lastActiveAt: u.lastActiveAt,
      source: u.source || "messenger",
      platformLabel: u.platformLabel,
      bio: u.bio,
      watchLaterNote: u.watchLaterNote,
      preferUserId: true,
    });
  }

  // 2. Rich Facebook-style public profiles (`member_profiles_v2.json`)
  for (const p of Object.values(richDoc.profiles || {})) {
    if (!p?.displayName) continue;
    upsertMember({
      userId: p.userId,
      displayName: p.displayName,
      mascot: p.mascot,
      joinedAt: p.joinedAt,
      lastActiveAt: p.lastActiveAt,
      rich: p,
      preferUserId: true,
    });
  }

  // 3. Registered Web Accounts (`web_users_vault.json` safe public directory)
  for (const wu of webUsers) {
    if (!wu?.username) continue;
    upsertMember({
      userId: wu.userId,
      displayName: wu.username,
      lastActiveAt: wu.lastSeenAt,
      source: "web",
      platformLabel: wu.platformLabel || "Web Browser",
    });
  }

  // 4. Community / Movie Club Profiles (`community_profiles.json`)
  const commList = Array.isArray(communityProfilesRaw)
    ? communityProfilesRaw
    : communityProfilesRaw && typeof communityProfilesRaw === "object"
      ? Object.values(communityProfilesRaw.profiles || communityProfilesRaw)
      : [];
  for (const cp of commList as any[]) {
    if (!cp || typeof cp !== "object") continue;
    const name = cp.displayName || cp.name || cp.username;
    if (!name) continue;
    upsertMember({
      userId: cp.userId || cp.id,
      displayName: String(name),
      mascot: cp.mascot || cp.avatar,
      joinedAt: parseTimestampSafe(cp.createdAt || cp.joinedAt),
      lastActiveAt: parseTimestampSafe(cp.updatedAt || cp.lastActiveAt || cp.lastSeenAt),
      source: "movie_club",
      bio: cp.bio,
    });
  }

  // 5. Claimed Lifetime Keys ONLY (`keys.json`) — NEVER turn unclaimed Admin-generated keys into phantom logins!
  const keysList = Array.isArray(keysRaw)
    ? keysRaw
    : keysRaw && typeof keysRaw === "object" && Array.isArray(keysRaw.keys)
      ? keysRaw.keys
      : [];
  for (const k of keysList as any[]) {
    if (!k || typeof k !== "object") continue;
    const isActuallyClaimed = Boolean(
      k.revoked !== true && (k.webClaimed || k.apkClaimed || k.active === false)
    );
    if (!isActuallyClaimed) continue;
    const rawOwner = k.webUsedBy || k.apkUsedBy || k.usedBy || k.owner;
    if (!rawOwner) continue;
    const joinedTs = parseTimestampSafe(k.claimedAt || k.apkClaimedAt || k.webClaimedAt);
    const activeTs = parseTimestampSafe(
      k.lastLoginAt || k.webLastLoginAt || k.apkLastLoginAt || k.claimedAt
    );
    upsertMember({
      userId: k.deviceId ? `dev_${String(k.deviceId).slice(0, 18)}` : undefined,
      displayName: String(rawOwner),
      joinedAt: joinedTs,
      lastActiveAt: activeTs,
      source: "member",
    });
  }

  // 6. Active & Historical Trials (`trial_devices.json`)
  const trialsList = Array.isArray(trialsRaw)
    ? trialsRaw
    : trialsRaw && typeof trialsRaw === "object" && Array.isArray(trialsRaw.devices)
      ? trialsRaw.devices
      : [];
  for (const tr of trialsList as any[]) {
    if (!tr || typeof tr !== "object" || tr.revoked) continue;
    const name = tr.name || tr.username;
    if (!name) continue;
    const startTs = parseTimestampSafe(tr.claimedAt || tr.startedAt || tr.createdAt);
    const seenTs = parseTimestampSafe(tr.lastSeenAt) || startTs;
    upsertMember({
      userId: tr.deviceId ? `dev_${String(tr.deviceId).slice(0, 18)}` : undefined,
      displayName: String(name),
      joinedAt: startTs,
      lastActiveAt: seenTs,
      source: "trial",
      platformLabel: tr.deviceSignature,
    });
  }

  // 7. Referral Profiles (`referrals.json`)
  const refProfiles =
    referralsRaw && typeof referralsRaw === "object" && referralsRaw.profiles
      ? Object.values(referralsRaw.profiles)
      : [];
  for (const rp of refProfiles as any[]) {
    if (!rp || typeof rp !== "object") continue;
    const name = rp.displayName || rp.name || rp.ownerName;
    if (!name) continue;
    const ts = parseTimestampSafe(rp.createdAt || rp.updatedAt);
    upsertMember({
      displayName: String(name),
      joinedAt: ts,
      lastActiveAt: ts,
      source: "referral",
    });
  }

  // 8. Activations & Activation Requests
  for (const list of [activationsRaw, requestsRaw]) {
    if (!Array.isArray(list)) continue;
    for (const item of list as any[]) {
      if (!item || typeof item !== "object") continue;
      const name = item.name || item.profileName || item.user;
      if (!name) continue;
      const ts = parseTimestampSafe(item.requestedAt || item.timestamp || item.createdAt);
      upsertMember({
        displayName: String(name),
        joinedAt: ts,
        lastActiveAt: ts,
        source: "member",
      });
    }
  }

  const members = Array.from(byHandle.values()).sort(
    (a, b) => (b.lastActiveAt || 0) - (a.lastActiveAt || 0)
  );

  const profilesById: Record<string, MemberPublicProfile> = {};
  for (const m of members) {
    profilesById[m.userId] = m;
  }
  // Also index aliases so looking up by any known userId finds the merged profile
  for (const [aliasId, handle] of idAliasMap.entries()) {
    const prof = byHandle.get(handle);
    if (prof && !profilesById[aliasId]) {
      profilesById[aliasId] = prof;
    }
  }

  return { members, profilesById };
}

// ─── Public Reviews Reader (`community_reviews.json`) ────────────────────────

export async function fetchMemberPublicReviews(
  targetUserId: string,
  targetDisplayName: string
): Promise<PublicMemberReview[]> {
  if (!isGistConfigured()) return [];
  try {
    const raw = await readGistJsonFile<any>(COMMUNITY_REVIEWS_FILE, null, {
      bucket: "community",
      force: false,
      maxAgeMs: 25_000,
    });
    if (!raw) return [];

    const collected: any[] = [];
    if (Array.isArray(raw)) {
      collected.push(...raw);
    } else if (typeof raw === "object") {
      if (Array.isArray(raw.reviews)) {
        collected.push(...raw.reviews);
      } else {
        for (const [mediaKey, bucket] of Object.entries(raw)) {
          if (Array.isArray(bucket)) {
            for (const r of bucket) {
              if (r && typeof r === "object") {
                collected.push({ ...r, _mediaKey: mediaKey });
              }
            }
          } else if (bucket && typeof bucket === "object" && Array.isArray((bucket as any).reviews)) {
            for (const r of (bucket as any).reviews) {
              if (r && typeof r === "object") {
                collected.push({ ...r, _mediaKey: mediaKey });
              }
            }
          }
        }
      }
    }

    const normTargetName = normHandle(cleanOwnerName(targetDisplayName));
    const results: PublicMemberReview[] = [];

    for (const item of collected) {
      if (!item || typeof item !== "object") continue;
      const authorId = String(item.userId || item.authorId || item.deviceId || "").trim();
      const authorName = String(
        item.authorName || item.author || item.username || item.name || ""
      ).trim();
      const text = String(item.text || item.comment || item.body || item.review || "").trim();
      if (!text) continue;

      const matchesId = Boolean(authorId && targetUserId && authorId === targetUserId);
      const matchesName = Boolean(
        authorName && normTargetName && normHandle(cleanOwnerName(authorName)) === normTargetName
      );
      if (!matchesId && !matchesName) continue;

      const ratingNum = Number(item.rating ?? item.stars ?? item.score);
      results.push({
        id: String(item.id || generateSecureId("rev", 4)),
        mediaTitle: String(
          item.mediaTitle || item.title || item.movieTitle || item._mediaKey || "Movie / Show"
        ),
        mediaType:
          item.mediaType === "tv" || String(item._mediaKey || "").startsWith("tv")
            ? "tv"
            : "movie",
        rating: Number.isFinite(ratingNum) && ratingNum > 0 ? ratingNum : undefined,
        text: text.slice(0, 320),
        createdAt: parseTimestampSafe(item.createdAt || item.timestamp || item.date) || Date.now(),
        authorName: authorName || targetDisplayName,
      });
    }

    return results.sort((a, b) => b.createdAt - a.createdAt).slice(0, 20);
  } catch {
    return [];
  }
}

// ─── FIRST-TIME MESSAGE REQUEST HANDSHAKE ENGINE (`chat_handshakes.json`) ────

function makeEmptyHandshakesDoc(): ChatHandshakesDoc {
  return { v: 1, updatedAt: Date.now(), handshakes: {} };
}

export async function fetchChatHandshakes(force = false): Promise<ChatHandshakesDoc> {
  if (!isGistConfigured()) return makeEmptyHandshakesDoc();
  const parsed = await readGistJsonFile<any>(CHAT_HANDSHAKES_FILE, null, {
    bucket: "community",
    force,
    maxAgeMs: force ? 0 : 8_000,
  });
  if (
    parsed &&
    typeof parsed === "object" &&
    parsed.handshakes &&
    typeof parsed.handshakes === "object"
  ) {
    return {
      v: 1,
      updatedAt: Number(parsed.updatedAt) || Date.now(),
      handshakes: parsed.handshakes as Record<string, ChatHandshakeRecord>,
    };
  }
  return makeEmptyHandshakesDoc();
}

/**
 * Computes whether a conversation needs acceptance before two-way chat opens:
 *  - Existing Watch Buddy friends -> automatically `"accepted"`
 *  - Existing conversations where BOTH sides have already sent a message -> `"accepted"`
 *  - Explicit handshake record -> honors `"pending"` / `"accepted"` / `"declined"`
 *  - Existing 1-sided thread started by the other person (even before handshakes existed)
 *    -> treats as `"pending"` incoming request so the recipient is asked before reading!
 */
export function getEffectiveHandshakeState(params: {
  threadId: string | null;
  handshakesDoc: ChatHandshakesDoc;
  thread: UserChatThread | null;
  myUserId: string;
  otherUserId: string | null;
  otherUserName?: string;
  myBuddiesSet: Set<string>;
}): EffectiveHandshakeState {
  const {
    threadId,
    handshakesDoc,
    thread,
    myUserId,
    otherUserId,
    otherUserName,
    myBuddiesSet,
  } = params;

  if (!threadId || !otherUserId) {
    return {
      status: "none",
      isIncomingPendingForMe: false,
      isOutgoingPendingFromMe: false,
    };
  }

  // Friends are always accepted for two-way chat
  if (myBuddiesSet.has(otherUserId)) {
    return {
      status: "accepted",
      isIncomingPendingForMe: false,
      isOutgoingPendingFromMe: false,
    };
  }

  // If both sides have already exchanged messages, two-way chat is already open
  const msgs = thread?.messages || [];
  const iSent = msgs.some((m) => m.senderId === myUserId);
  const otherSent = msgs.some((m) => m.senderId !== myUserId);
  if (iSent && otherSent) {
    return {
      status: "accepted",
      isIncomingPendingForMe: false,
      isOutgoingPendingFromMe: false,
    };
  }

  const record = handshakesDoc.handshakes?.[threadId];
  if (record) {
    if (record.status === "accepted") {
      return {
        status: "accepted",
        initiatorId: record.initiatorId,
        initiatorName: record.initiatorName,
        recipientId: record.recipientId,
        recipientName: record.recipientName,
        isIncomingPendingForMe: false,
        isOutgoingPendingFromMe: false,
      };
    }
    if (record.status === "declined") {
      return {
        status: "declined",
        initiatorId: record.initiatorId,
        initiatorName: record.initiatorName,
        recipientId: record.recipientId,
        recipientName: record.recipientName,
        isIncomingPendingForMe: false,
        isOutgoingPendingFromMe: false,
      };
    }
    // status === "pending"
    return {
      status: "pending",
      initiatorId: record.initiatorId,
      initiatorName: record.initiatorName,
      recipientId: record.recipientId,
      recipientName: record.recipientName,
      isIncomingPendingForMe: record.recipientId === myUserId,
      isOutgoingPendingFromMe: record.initiatorId === myUserId,
    };
  }

  // Legacy/untracked 1-sided thread: treat as pending message request!
  if (msgs.length > 0) {
    const firstSender = msgs[0].senderId;
    const firstSenderName = msgs[0].senderName || otherUserName || "Member";
    return {
      status: "pending",
      initiatorId: firstSender,
      initiatorName: firstSenderName,
      recipientId: firstSender === myUserId ? otherUserId : myUserId,
      recipientName: firstSender === myUserId ? otherUserName || "Member" : "You",
      isIncomingPendingForMe: firstSender !== myUserId,
      isOutgoingPendingFromMe: firstSender === myUserId,
    };
  }

  return {
    status: "none",
    isIncomingPendingForMe: false,
    isOutgoingPendingFromMe: false,
  };
}

export async function createPendingMessageRequest(params: {
  threadId: string;
  initiatorId: string;
  initiatorName: string;
  recipientId: string;
  recipientName: string;
}): Promise<{ ok: boolean; doc: ChatHandshakesDoc }> {
  return runSerializedGistTransaction(async () => {
    const doc = await fetchChatHandshakes(true);
    const existing = doc.handshakes[params.threadId];
    if (existing && existing.status === "accepted") {
      return { ok: true, doc };
    }
    const now = Date.now();
    doc.handshakes[params.threadId] = {
      threadId: params.threadId,
      initiatorId: params.initiatorId,
      initiatorName: params.initiatorName,
      recipientId: params.recipientId,
      recipientName: params.recipientName,
      status: "pending",
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    doc.updatedAt = now;

    const ok = await patchGistFilesSerialized(
      {
        [CHAT_HANDSHAKES_FILE]: { content: JSON.stringify(doc) },
      },
      { bucket: "community" }
    );
    return { ok, doc };
  });
}

export async function respondToMessageRequest(
  threadId: string,
  decision: "accepted" | "declined",
  fallbackMeta?: {
    initiatorId: string;
    initiatorName: string;
    recipientId: string;
    recipientName: string;
  }
): Promise<{ ok: boolean; doc: ChatHandshakesDoc }> {
  return runSerializedGistTransaction(async () => {
    const doc = await fetchChatHandshakes(true);
    const now = Date.now();
    const prev = doc.handshakes[threadId];
    doc.handshakes[threadId] = {
      threadId,
      initiatorId: prev?.initiatorId || fallbackMeta?.initiatorId || "",
      initiatorName: prev?.initiatorName || fallbackMeta?.initiatorName || "Member",
      recipientId: prev?.recipientId || fallbackMeta?.recipientId || "",
      recipientName: prev?.recipientName || fallbackMeta?.recipientName || "Member",
      status: decision,
      createdAt: prev?.createdAt || now,
      updatedAt: now,
    };
    doc.updatedAt = now;

    const ok = await patchGistFilesSerialized(
      {
        [CHAT_HANDSHAKES_FILE]: { content: JSON.stringify(doc) },
      },
      { bucket: "community" }
    );
    return { ok, doc };
  });
}


// ─── Automatic Watched-History & Mascot Cloud Sync (Gist-API-Friendly) ───────

const LAST_SYNCED_WATCH_COUNTS_KEY = "rabtv_last_synced_watch_counts_v1";
const WATCH_SYNC_DEBOUNCE_MS = 30_000;
const WATCH_SYNC_MIN_COOLDOWN_MS = 45_000;
let watchSyncDebounceTimer: number | null = null;
let watchSyncInFlight = false;
let lastWatchSyncPushAt = 0;

function resolveCurrentMemberCloudIdentity(): {
  userId: string;
  displayName: string;
  mascot: string;
} | null {
  if (typeof window === "undefined") return null;
  const webSess = getCurrentWebSession();
  const displayName = (
    webSess?.username ||
    localStorage.getItem("rabtv_profile_name") ||
    ""
  ).trim();
  if (!displayName || displayName.length < 2) return null;

  const userId = webSess?.username
    ? `web_${webSess.username.toLowerCase().replace(/[^a-z0-9._-]/g, "")}`
    : `dev_${getOrCreateDeviceId().slice(0, 18)}`;

  const mascot = getActiveMascotBadge() || "";
  return { userId, displayName, mascot };
}

/**
 * Automatically pushes the user's real completed Movies & TV counts + recent watches
 * to `member_profiles_v2.json` ONLY when the watched count actually changed.
 * Never fires on mid-movie progress ticks — treats Gist API like gold!
 */
export async function syncWatchedCountsToCloudProfile(force = false): Promise<boolean> {
  if (typeof window === "undefined" || !isGistConfigured() || watchSyncInFlight) {
    return false;
  }
  const identity = resolveCurrentMemberCloudIdentity();
  if (!identity) return false;

  const snap = buildLocalWatchActivitySnapshot();
  const totalNow = snap.moviesWatchedCount + snap.showsWatchedCount;
  if (!force && totalNow === 0) return false;

  const sig = `${identity.userId}:${snap.moviesWatchedCount}:${snap.showsWatchedCount}`;
  try {
    const prevSig = localStorage.getItem(LAST_SYNCED_WATCH_COUNTS_KEY);
    if (!force && prevSig === sig) return false;
  } catch {
    // ignore storage errors
  }

  if (!force && Date.now() - lastWatchSyncPushAt < WATCH_SYNC_MIN_COOLDOWN_MS) {
    return false;
  }

  watchSyncInFlight = true;
  try {
    const ok = await runSerializedGistTransaction(async () => {
      const doc = await fetchMemberProfilesDoc(force);
      const prev = doc.profiles[identity.userId];
      const now = Date.now();
      const nextMovies = Math.max(prev?.moviesWatchedCount || 0, snap.moviesWatchedCount);
      const nextShows = Math.max(prev?.showsWatchedCount || 0, snap.showsWatchedCount);

      if (
        !force &&
        prev &&
        prev.moviesWatchedCount === nextMovies &&
        prev.showsWatchedCount === nextShows
      ) {
        return true;
      }

      const showWatch = prev?.showWatchActivity ?? true;
      doc.profiles[identity.userId] = {
        ...(prev || {}),
        userId: identity.userId,
        displayName: identity.displayName,
        username: identity.displayName,
        mascot:
          identity.mascot && identity.mascot !== "🐰"
            ? identity.mascot
            : prev?.mascot || identity.mascot || "🐰",
        joinedAt: prev?.joinedAt || now,
        lastActiveAt: now,
        showWatchActivity: showWatch,
        moviesWatchedCount: nextMovies,
        showsWatchedCount: nextShows,
        recentWatches: showWatch ? snap.recentWatches : prev?.recentWatches || [],
        updatedAt: now,
      };
      doc.updatedAt = now;

      return await patchGistFilesSerialized(
        { [MEMBER_PROFILES_FILE]: { content: JSON.stringify(doc) } },
        { bucket: "community" }
      );
    });

    if (ok) {
      lastWatchSyncPushAt = Date.now();
      try {
        localStorage.setItem(LAST_SYNCED_WATCH_COUNTS_KEY, sig);
      } catch {
        // ignore
      }
      window.dispatchEvent(new Event(MEMBER_PROFILES_UPDATED_EVENT));
    }
    return ok;
  } catch {
    return false;
  } finally {
    watchSyncInFlight = false;
  }
}

/**
 * Debounced trigger (20s) hooked into `rabtv_watch_history_updated`:
 * If a user finishes or marks 3 episodes watched back-to-back, it batches into 1 single Gist write!
 */
export function scheduleWatchedHistoryCloudSync(): void {
  if (typeof window === "undefined" || !isGistConfigured()) return;
  const identity = resolveCurrentMemberCloudIdentity();
  if (!identity) return;

  const snap = buildLocalWatchActivitySnapshot();
  const sig = `${identity.userId}:${snap.moviesWatchedCount}:${snap.showsWatchedCount}`;
  try {
    if (localStorage.getItem(LAST_SYNCED_WATCH_COUNTS_KEY) === sig) return;
  } catch {
    // ignore
  }

  if (watchSyncDebounceTimer !== null) {
    window.clearTimeout(watchSyncDebounceTimer);
  }
  watchSyncDebounceTimer = window.setTimeout(() => {
    watchSyncDebounceTimer = null;
    void syncWatchedCountsToCloudProfile(false);
  }, WATCH_SYNC_DEBOUNCE_MS);
}

/**
 * Immediately syncs a newly selected profile mascot to `member_profiles_v2.json`
 * so the user's new avatar appears everywhere across chat, directory, and Admin views.
 */
export async function syncChosenMascotToCloudProfile(mascotId: string): Promise<boolean> {
  if (typeof window === "undefined" || !isGistConfigured() || !mascotId) return false;
  const identity = resolveCurrentMemberCloudIdentity();
  if (!identity) return false;

  try {
    return await runSerializedGistTransaction(async () => {
      const doc = await fetchMemberProfilesDoc(true);
      const prev = doc.profiles[identity.userId];
      const now = Date.now();
      const watchSnap = buildLocalWatchActivitySnapshot();
      doc.profiles[identity.userId] = {
        ...(prev || {}),
        userId: identity.userId,
        displayName: identity.displayName,
        username: identity.displayName,
        mascot: mascotId,
        joinedAt: prev?.joinedAt || now,
        lastActiveAt: now,
        moviesWatchedCount: Math.max(prev?.moviesWatchedCount || 0, watchSnap.moviesWatchedCount),
        showsWatchedCount: Math.max(prev?.showsWatchedCount || 0, watchSnap.showsWatchedCount),
        recentWatches:
          (prev?.showWatchActivity ?? true) && watchSnap.recentWatches.length > 0
            ? watchSnap.recentWatches
            : prev?.recentWatches || [],
        updatedAt: now,
      };
      doc.updatedAt = now;

      const ok = await patchGistFilesSerialized(
        { [MEMBER_PROFILES_FILE]: { content: JSON.stringify(doc) } },
        { bucket: "community" }
      );
      if (ok) {
        window.dispatchEvent(new Event(MEMBER_PROFILES_UPDATED_EVENT));
      }
      return ok;
    });
  } catch {
    return false;
  }
}


// ─── Universal Auto-Login & Active Session Exact-Time Tracker (APK + Web) ────

const SESSION_LOGIN_STAMP_AT_KEY = "rabtv_session_login_stamp_at_v2";
const SESSION_BOOT_STAMPED_KEY = "rabtv_session_boot_stamped_v2";
const ACTIVE_SESSION_STAMP_INTERVAL_MS = 30 * 60 * 1000; // Refresh at most once per 30 min while actively using app

/**
 * Counts auto-logins AND active open sessions (both Android APK and Web) as real logins:
 *  - Fires once on app/tab launch (even on auto-login where the user didn't retype their password/key!)
 *    and refreshes every 30 minutes ONLY while the user is actively interacting (never while idle or hidden).
 *  - Also tracks your own key (e.g. Bugz) even if the device has Admin mode enabled — ONLY skips if no
 *    key matches the active username/deviceId.
 *  - Self-heals legacy or missed-PATCH keys: if a permanent APK or Web user is actively logged in with
 *    a matching key in `keys.json`, it ensures their APK/Web slot is marked Claimed + stamps exact
 *    GitHub-server-confirmed date, hour, minute, and second!
 */
export async function recordActiveSessionLoginHeartbeat(options?: {
  forceBoot?: boolean;
}): Promise<boolean> {
  if (typeof window === "undefined" || !isGistConfigured()) return false;
  if (document.hidden || (!options?.forceBoot && isAppUserIdle())) return false;

  const isNativeApk = Boolean((window as any).Capacitor?.isNativePlatform?.());
  const webSess = !isNativeApk ? getCurrentWebSession() : null;
  const accessStatus = localStorage.getItem("rabtv_access_status");

  // Must be an authenticated permanent APK user OR signed-in Web session
  if (isNativeApk) {
    if (accessStatus !== "permanent") return false;
  } else {
    if (!webSess || !webSess.authenticated) return false;
  }

  const now = Date.now();
  const alreadyBootStamped = sessionStorage.getItem(SESSION_BOOT_STAMPED_KEY) === "1";
  const lastStamped = Number(localStorage.getItem(SESSION_LOGIN_STAMP_AT_KEY) || 0);

  // On a brand-new app launch / browser session, stamp once right away (if > 2 min since last write);
  // while the session stays open, refresh at most once every 30 minutes of active usage.
  if (alreadyBootStamped) {
    if (now - lastStamped < ACTIVE_SESSION_STAMP_INTERVAL_MS) return false;
  } else if (now - lastStamped < 2 * 60_000) {
    sessionStorage.setItem(SESSION_BOOT_STAMPED_KEY, "1");
    return false;
  }

  const rawProfileName = (
    (webSess && !webSess.isAdmin ? webSess.username : "") ||
    localStorage.getItem("rabtv_profile_name") ||
    webSess?.username ||
    ""
  ).trim();
  const profileNameLower = rawProfileName.toLowerCase();
  const profileAge = getSavedUserAge() || webSess?.age || 0;
  const deviceId = getOrCreateDeviceId();
  if (!profileNameLower && !deviceId) return false;

  try {
    const ok = await runSerializedGistTransaction(async () => {
      const rawKeys = await readGistJsonFile<any[]>("keys.json", [], {
        force: false,
        maxAgeMs: 45_000,
      });
      if (!Array.isArray(rawKeys) || rawKeys.length === 0) return false;

      const idx = rawKeys.findIndex((k: any) => {
        if (!k || typeof k !== "object" || k.revoked === true) return false;
        // 1. Direct deviceId match (strongest match for APK)
        if (isNativeApk && deviceId && (k.apkDeviceId === deviceId || k.deviceId === deviceId)) {
          return true;
        }
        // 2. Direct webUsedBy match (strongest match for Web)
        if (
          !isNativeApk &&
          profileNameLower &&
          String(k.webUsedBy || "").trim().toLowerCase() === profileNameLower
        ) {
          return true;
        }
        // 3. Owner / usedBy Name (+ optional Age) match — catches legacy keys AND self-heals keys
        //    whose initial claim PATCH dropped or didn't write deviceId!
        if (profileNameLower) {
          const candidates = [k.owner, k.usedBy, k.apkUsedBy, k.webUsedBy].filter(Boolean);
          for (const rawLabel of candidates) {
            const str = String(rawLabel).trim().toLowerCase();
            const nameOnly = str.replace(/\s*\([^)]*\)\s*/g, "").trim();
            const ageMatch = str.match(/\((?:age[:\s]*)?(\d+)\)/i);
            const keyAge = ageMatch ? parseInt(ageMatch[1], 10) : 0;
            if (nameOnly === profileNameLower && (!keyAge || !profileAge || keyAge === profileAge)) {
              return true;
            }
          }
        }
        return false;
      });

      if (idx === -1) return false;

      const ghClock = getVerifiedGitHubServerTimeMs();
      const nowIso = ghClock.iso;
      const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
      let tz = "";
      try {
        tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
      } catch {
        // ignore
      }

      const nextKeys = [...rawKeys];
      const prev = nextKeys[idx];

      if (isNativeApk) {
        const modelMatch = ua.match(/Android[^;]*;\s*([^;)]+?)(?:\s+Build\/|\))/i);
        const deviceBrand =
          modelMatch && modelMatch[1] && modelMatch[1].trim().toLowerCase() !== "k"
            ? `Android ${modelMatch[1].replace(/\bwv\b/gi, "").trim().slice(0, 32)}`
            : "Android Device";

        nextKeys[idx] = {
          ...prev,
          active: false,
          revoked: false,
          apkClaimed: true,
          apkUsedBy: prev.apkUsedBy || (profileAge ? `${rawProfileName} (Age: ${profileAge})` : rawProfileName),
          apkDeviceId: prev.apkDeviceId || deviceId,
          deviceId: prev.deviceId || deviceId,
          apkDeviceBrand: deviceBrand,
          apkTimezone: tz || prev.apkTimezone,
          apkClaimedAt: prev.apkClaimedAt || prev.claimedAt || nowIso,
          apkLastLoginAt: nowIso,
          lastLoginAt: nowIso,
          lastLoginServerConfirmed: ghClock.confirmedByGitHub,
          lastLoginPlatform: `Android APK (${deviceBrand})`,
        };
      } else {
        const apkAlready = Boolean(prev.apkClaimed || (prev.revoked !== true && prev.active === false));
        const platLabel = webSess?.platformLabel || "Web Browser";
        nextKeys[idx] = {
          ...prev,
          active: !apkAlready,
          revoked: false,
          apkClaimed: apkAlready,
          webClaimed: true,
          webUsedBy: prev.webUsedBy || rawProfileName,
          webClaimedAt: prev.webClaimedAt || nowIso,
          webPlatform: platLabel,
          webLastLoginAt: nowIso,
          lastLoginAt: nowIso,
          lastLoginServerConfirmed: ghClock.confirmedByGitHub,
          lastLoginPlatform: `Web (${platLabel})`,
        };
      }

      return await patchGistFilesSerialized({
        "keys.json": { content: JSON.stringify(nextKeys) },
      });
    });

    if (ok) {
      sessionStorage.setItem(SESSION_BOOT_STAMPED_KEY, "1");
      try {
        localStorage.setItem(SESSION_LOGIN_STAMP_AT_KEY, String(Date.now()));
      } catch {
        // ignore
      }
    }
    return ok;
  } catch {
    return false;
  }
}

// Backwards-compatible alias
export const recordPermanentApkLoginHeartbeat = () =>
  recordActiveSessionLoginHeartbeat({ forceBoot: true });