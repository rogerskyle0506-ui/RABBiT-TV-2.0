// src/lib/social-governance.ts
/**
 * ============================================================================
 * RABBiT TV — SOCIAL GOVERNANCE, FEATURE RESTORATION & MODERATOR ROLES
 * ============================================================================
 * Stored cleanly in the auto-provisioned `"community"` private Gist bucket
 * (`social_governance.json`) via `gist-client.ts`:
 *  1. Admin Feature Restoration & Removal:
 *     - Restore Chat (including reversing automatic under-18 chat removal locks!),
 *       Movie Club, or Comments/Reviews/Social Interactions for any member.
 *  2. Scoped Moderator Permissions:
 *     - Admin can grant or revoke Moderator status to trusted members.
 *     - Moderators can remove Chat, Movie Club, and any form of comment, review,
 *       message, or social interaction from disruptive users — while ALWAYS
 *       leaving media watching & media searching 100% accessible!
 *     - Moderators can NEVER modify Admins or access Keys, Billing, or Admin Vault.
 */

import {
  isGistConfigured,
  readGistJsonFile,
  patchGistFilesSerialized,
  runSerializedGistTransaction,
} from "./gist-client";
import { getOrCreateDeviceId } from "./settings";
import { getCurrentWebSession } from "./web-auth-client";

export const SOCIAL_GOVERNANCE_FILE = "social_governance.json";
export const SOCIAL_GOVERNANCE_UPDATED_EVENT = "rabtv_social_governance_updated";

const LOCAL_GOV_CACHE_KEY = "rabtv_social_governance_cache_v1";
const UNDERAGE_REMOVAL_KEY = "rabtv_chat_underage_removed_v1";
const MODERATION_COOLDOWN_KEY = "rabtv_chat_mod_cooldown_until_v1";
const MODERATION_STRIKES_KEY = "rabtv_chat_mod_strikes_v1";
const COMMUNITY_MOD_STRIKES_KEY = "rabtv_mod_strikes_v1";

export type GovernanceFeatureKey = "chat" | "movie_club" | "interactions";

export interface UserFeatureRestriction {
  userKey: string; // canonical lowercase username/handle
  userId?: string;
  displayName: string;
  chatRemoved: boolean;
  movieClubRemoved: boolean;
  interactionsRemoved: boolean; // comments, reviews, messages, watch buddy & all social interactions
  reason?: string;
  updatedBy: string;
  updatedAt: number;
  /** Set when Admin explicitly restores Chat so target device clears local underage lock! */
  chatRestoredAt?: number;
  /** Optional minimum age reset (e.g. 18) when Admin restores an account after an underage test */
  restoredMinAge?: number;
}

export interface ModeratorGrant {
  userKey: string;
  userId?: string;
  displayName: string;
  grantedBy: string;
  grantedAt: number;
}

export interface SocialGovernanceDoc {
  v: 1;
  updatedAt: number;
  restrictions: Record<string, UserFeatureRestriction>;
  moderators: Record<string, ModeratorGrant>;
}

export interface ActiveMyRestrictions {
  chatRemoved: boolean;
  movieClubRemoved: boolean;
  interactionsRemoved: boolean;
  reason?: string;
}

export function normalizeGovernanceKey(raw?: string): string {
  return String(raw || "")
    .trim()
    .replace(/\s*\((?:age[:\s]*)?\d+\)\s*$/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "");
}

function makeEmptyGovernanceDoc(): SocialGovernanceDoc {
  return {
    v: 1,
    updatedAt: 0,
    restrictions: {},
    moderators: {},
  };
}

function normalizeGovernanceDoc(raw: any): SocialGovernanceDoc {
  if (!raw || typeof raw !== "object") return makeEmptyGovernanceDoc();
  const restrictions: Record<string, UserFeatureRestriction> = {};
  if (raw.restrictions && typeof raw.restrictions === "object") {
    for (const [k, v] of Object.entries(raw.restrictions)) {
      const rec = v as any;
      if (!rec || typeof rec !== "object") continue;
      const cleanKey = normalizeGovernanceKey(rec.userKey || k);
      if (!cleanKey) continue;
      restrictions[cleanKey] = {
        userKey: cleanKey,
        userId: typeof rec.userId === "string" ? rec.userId.trim() : undefined,
        displayName: String(rec.displayName || cleanKey).slice(0, 32),
        chatRemoved: Boolean(rec.chatRemoved),
        movieClubRemoved: Boolean(rec.movieClubRemoved),
        interactionsRemoved: Boolean(rec.interactionsRemoved),
        reason: typeof rec.reason === "string" ? rec.reason.slice(0, 140) : undefined,
        updatedBy: String(rec.updatedBy || "Admin").slice(0, 32),
        updatedAt: Number(rec.updatedAt) || Date.now(),
        chatRestoredAt: Number(rec.chatRestoredAt) || undefined,
        restoredMinAge: Number(rec.restoredMinAge) || undefined,
      };
    }
  }

  const moderators: Record<string, ModeratorGrant> = {};
  if (raw.moderators && typeof raw.moderators === "object") {
    for (const [k, v] of Object.entries(raw.moderators)) {
      const rec = v as any;
      if (!rec || typeof rec !== "object") continue;
      const cleanKey = normalizeGovernanceKey(rec.userKey || k);
      if (!cleanKey) continue;
      moderators[cleanKey] = {
        userKey: cleanKey,
        userId: typeof rec.userId === "string" ? rec.userId.trim() : undefined,
        displayName: String(rec.displayName || cleanKey).slice(0, 32),
        grantedBy: String(rec.grantedBy || "Admin").slice(0, 32),
        grantedAt: Number(rec.grantedAt) || Date.now(),
      };
    }
  }

  return {
    v: 1,
    updatedAt: Number(raw.updatedAt) || Date.now(),
    restrictions,
    moderators,
  };
}

let cachedGovDoc: SocialGovernanceDoc | null = null;
let cachedGovFetchedAt = 0;

export function getCachedSocialGovernance(): SocialGovernanceDoc {
  if (cachedGovDoc) return cachedGovDoc;
  if (typeof window === "undefined") return makeEmptyGovernanceDoc();
  try {
    const raw = localStorage.getItem(LOCAL_GOV_CACHE_KEY);
    if (raw) {
      cachedGovDoc = normalizeGovernanceDoc(JSON.parse(raw));
      return cachedGovDoc;
    }
  } catch {
    // ignore corrupt cache
  }
  return makeEmptyGovernanceDoc();
}

function saveLocalGovCache(doc: SocialGovernanceDoc): void {
  cachedGovDoc = doc;
  cachedGovFetchedAt = Date.now();
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LOCAL_GOV_CACHE_KEY, JSON.stringify(doc));
  } catch {
    // ignore
  }
}

export function getCurrentActorIdentifiers(): {
  isAdmin: boolean;
  displayName: string;
  userId: string;
  keys: string[];
} {
  if (typeof window === "undefined") {
    return { isAdmin: false, displayName: "Member", userId: "", keys: [] };
  }
  const isAdmin = localStorage.getItem("rabtv_is_admin") === "true";
  const webUser = getCurrentWebSession()?.username || "";
  const profileName = localStorage.getItem("rabtv_profile_name") || webUser || "Member";
  const deviceId = getOrCreateDeviceId();
  const cleanUserId = webUser
    ? `web_${webUser.toLowerCase().replace(/[^a-z0-9._-]/g, "")}`
    : `usr_${deviceId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 28)}`;

  const durableAcctId = localStorage.getItem("rabtv_account_id_v1") || "";
  const keys = Array.from(
    new Set(
      [
        normalizeGovernanceKey(durableAcctId),
        normalizeGovernanceKey(webUser),
        normalizeGovernanceKey(profileName),
        normalizeGovernanceKey(cleanUserId),
      ].filter(Boolean)
    )
  );

  return {
    isAdmin,
    displayName: profileName.trim().slice(0, 32) || "Member",
    userId: cleanUserId,
    keys,
  };
}

export function isCurrentUserAdmin(): boolean {
  return getCurrentActorIdentifiers().isAdmin;
}

/**
 * Returns true if the current user has been granted Moderator permissions by Admin
 * (or is Admin themselves).
 */
export function isCurrentUserModerator(docOverride?: SocialGovernanceDoc): boolean {
  const actor = getCurrentActorIdentifiers();
  if (actor.isAdmin) return true;
  const doc = docOverride || getCachedSocialGovernance();
  for (const mod of Object.values(doc.moderators || {})) {
    if (!mod) continue;
    if (mod.userId && actor.userId && mod.userId === actor.userId) return true;
    if (actor.keys.includes(normalizeGovernanceKey(mod.userKey))) return true;
    if (actor.keys.includes(normalizeGovernanceKey(mod.displayName))) return true;
  }
  return false;
}

export function isCurrentUserScopedModeratorOnly(): boolean {
  const actor = getCurrentActorIdentifiers();
  if (actor.isAdmin) return false;
  return isCurrentUserModerator();
}

function findMatchingRestriction(
  doc: SocialGovernanceDoc,
  actor: { userId: string; keys: string[] }
): UserFeatureRestriction | null {
  for (const r of Object.values(doc.restrictions || {})) {
    if (!r) continue;
    if (r.userId && actor.userId && r.userId === actor.userId) return r;
    if (actor.keys.includes(normalizeGovernanceKey(r.userKey))) return r;
    if (actor.keys.includes(normalizeGovernanceKey(r.displayName))) return r;
  }
  return null;
}

/**
 * Returns the active feature restrictions for the currently logged-in user.
 * Note: Media streaming & catalog searching are NEVER restricted here!
 */
export function getMyActiveFeatureRestrictions(
  docOverride?: SocialGovernanceDoc
): ActiveMyRestrictions {
  const actor = getCurrentActorIdentifiers();
  if (actor.isAdmin) {
    return {
      chatRemoved: false,
      movieClubRemoved: false,
      interactionsRemoved: false,
    };
  }

  const doc = docOverride || getCachedSocialGovernance();
  const matched = findMatchingRestriction(doc, actor);
  if (!matched) {
    return {
      chatRemoved: false,
      movieClubRemoved: false,
      interactionsRemoved: false,
    };
  }

  return {
    chatRemoved: Boolean(matched.chatRemoved || matched.interactionsRemoved),
    movieClubRemoved: Boolean(matched.movieClubRemoved || matched.interactionsRemoved),
    interactionsRemoved: Boolean(matched.interactionsRemoved),
    reason: matched.reason,
  };
}

export function canCurrentUserUseMovieClub(): boolean {
  const r = getMyActiveFeatureRestrictions();
  return !r.movieClubRemoved && !r.interactionsRemoved;
}

export function canCurrentUserInteract(): boolean {
  const r = getMyActiveFeatureRestrictions();
  return !r.interactionsRemoved;
}

/**
 * Applies any Admin restoration pushed from the cloud directly to this device
 * (e.g., clears `rabtv_chat_underage_removed_v1` and restores age >= 18 so a
 * user whose Chat was removed can immediately use Rabbit Messenger again!).
 */
function applyCloudRestorationsToLocalDevice(doc: SocialGovernanceDoc): boolean {
  if (typeof window === "undefined") return false;
  const actor = getCurrentActorIdentifiers();
  const matched = findMatchingRestriction(doc, actor);
  if (!matched || matched.chatRemoved || !matched.chatRestoredAt) return false;

  let changed = false;
  try {
    const rawUnderage = localStorage.getItem(UNDERAGE_REMOVAL_KEY);
    if (rawUnderage) {
      let removedAt = 0;
      try {
        removedAt = Number(JSON.parse(rawUnderage)?.removedAt || 0);
      } catch {
        removedAt = 0;
      }
      if (matched.chatRestoredAt >= removedAt) {
        localStorage.removeItem(UNDERAGE_REMOVAL_KEY);
        localStorage.removeItem(MODERATION_COOLDOWN_KEY);
        localStorage.removeItem(MODERATION_STRIKES_KEY);
        localStorage.removeItem(COMMUNITY_MOD_STRIKES_KEY);
        changed = true;
      }
    }

    if (matched.restoredMinAge && matched.restoredMinAge >= 16) {
      const curAge = parseInt(localStorage.getItem("rabtv_user_age") || "0", 10);
      if (!Number.isFinite(curAge) || curAge < matched.restoredMinAge) {
        localStorage.setItem("rabtv_user_age", String(matched.restoredMinAge));
        changed = true;
      }
    }
  } catch {
    // ignore storage errors
  }

  if (changed) {
    window.dispatchEvent(new Event("rabtv_settings_updated"));
  }
  return changed;
}

/**
 * Syncs `social_governance.json` from the `"community"` private Gist bucket,
 * applies any Admin feature restorations to this device, and broadcasts updates.
 */
export async function syncMySocialGovernance(
  force = false
): Promise<SocialGovernanceDoc> {
  if (!isGistConfigured()) return getCachedSocialGovernance();
  if (!force && cachedGovDoc && Date.now() - cachedGovFetchedAt < 90_000) {
    return cachedGovDoc;
  }

  const raw = await readGistJsonFile<any>(SOCIAL_GOVERNANCE_FILE, null, {
    bucket: "community",
    force,
    maxAgeMs: force ? 0 : 90_000,
  });

  const doc = raw ? normalizeGovernanceDoc(raw) : makeEmptyGovernanceDoc();
  saveLocalGovCache(doc);
  applyCloudRestorationsToLocalDevice(doc);

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(SOCIAL_GOVERNANCE_UPDATED_EVENT));
  }
  return doc;
}

/**
 * Clears any local chat-removal / underage lockout on THIS device immediately
 * (useful when Admin tested chat removal on their own test account!).
 */
export function clearLocalChatRemovalOnThisDevice(restoreAge = 18): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(UNDERAGE_REMOVAL_KEY);
    localStorage.removeItem(MODERATION_COOLDOWN_KEY);
    localStorage.removeItem(MODERATION_STRIKES_KEY);
    localStorage.removeItem(COMMUNITY_MOD_STRIKES_KEY);
    const curAge = parseInt(localStorage.getItem("rabtv_user_age") || "0", 10);
    if (!Number.isFinite(curAge) || curAge < 16) {
      localStorage.setItem("rabtv_user_age", String(Math.max(16, restoreAge)));
    }
  } catch {
    // ignore
  }
  window.dispatchEvent(new Event("rabtv_settings_updated"));
  window.dispatchEvent(new Event(SOCIAL_GOVERNANCE_UPDATED_EVENT));
}

/**
 * Admin OR Granted Moderator action:
 *  - Moderators can REMOVE Chat, Movie Club, or Comments/Reviews/Social Interactions
 *    (watching media & searching media are NEVER restricted).
 *  - Admin can BOTH remove AND restore any feature (and optionally reset test underage locks).
 */
export async function setUserFeatureRestrictions(params: {
  displayName: string;
  userId?: string;
  chatRemoved?: boolean;
  movieClubRemoved?: boolean;
  interactionsRemoved?: boolean;
  reason?: string;
  restoreAgeTo?: number;
}): Promise<{ ok: boolean; doc?: SocialGovernanceDoc; error?: string }> {
  const actor = getCurrentActorIdentifiers();
  const isMod = isCurrentUserModerator();
  if (!actor.isAdmin && !isMod) {
    return { ok: false, error: "Admin or Moderator permissions required." };
  }

  const cleanKey = normalizeGovernanceKey(params.displayName || params.userId);
  if (!cleanKey) {
    return { ok: false, error: "Enter a valid member username or ID." };
  }

  // Protect Admin accounts from ever being restricted by a Moderator
  if (
    !actor.isAdmin &&
    (cleanKey === "admin" ||
      cleanKey === "rabbit" ||
      cleanKey === "kyle" ||
      (params.userId && params.userId.toLowerCase().includes("admin")))
  ) {
    return { ok: false, error: "Moderators cannot modify administrator accounts." };
  }

  if (!isGistConfigured()) {
    return { ok: false, error: "Cloud governance storage is offline." };
  }

  return runSerializedGistTransaction(async () => {
    const doc = await syncMySocialGovernance(true);
    const prev = doc.restrictions[cleanKey];
    const now = Date.now();

    const nextChatRemoved =
      params.chatRemoved !== undefined ? params.chatRemoved : prev?.chatRemoved ?? false;
    const nextClubRemoved =
      params.movieClubRemoved !== undefined
        ? params.movieClubRemoved
        : prev?.movieClubRemoved ?? false;
    const nextInteractionsRemoved =
      params.interactionsRemoved !== undefined
        ? params.interactionsRemoved
        : prev?.interactionsRemoved ?? false;

    // Moderators can remove features, while restoring removed features is Admin-controlled
    if (!actor.isAdmin) {
      if (
        (prev?.chatRemoved && !nextChatRemoved) ||
        (prev?.movieClubRemoved && !nextClubRemoved) ||
        (prev?.interactionsRemoved && !nextInteractionsRemoved)
      ) {
        return {
          ok: false,
          error: "Only the Admin can restore previously removed features.",
        };
      }
    }

    const restoringChat =
      actor.isAdmin && (params.chatRemoved === false || params.interactionsRemoved === false);

    doc.restrictions[cleanKey] = {
      userKey: cleanKey,
      userId: params.userId || prev?.userId,
      displayName: (params.displayName || prev?.displayName || cleanKey).trim().slice(0, 32),
      chatRemoved: nextChatRemoved,
      movieClubRemoved: nextClubRemoved,
      interactionsRemoved: nextInteractionsRemoved,
      reason:
        params.reason !== undefined
          ? params.reason.trim().slice(0, 140)
          : prev?.reason,
      updatedBy: actor.isAdmin ? `Admin (${actor.displayName})` : `Mod (${actor.displayName})`,
      updatedAt: now,
      chatRestoredAt: restoringChat ? now : prev?.chatRestoredAt,
      restoredMinAge: restoringChat
        ? Math.max(16, params.restoreAgeTo || 18)
        : prev?.restoredMinAge,
    };
    doc.updatedAt = now;

    const ok = await patchGistFilesSerialized(
      {
        [SOCIAL_GOVERNANCE_FILE]: {
          content: JSON.stringify(doc),
        },
      },
      { bucket: "community" }
    );

    if (!ok) {
      return { ok: false, error: "Failed saving governance update to cloud." };
    }

    saveLocalGovCache(doc);
    applyCloudRestorationsToLocalDevice(doc);

    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(SOCIAL_GOVERNANCE_UPDATED_EVENT));
      window.dispatchEvent(new Event("rabtv_settings_updated"));
    }
    return { ok: true, doc };
  });
}

/**
 * Strictly Admin-only: Grants or revokes Moderator permissions for a member.
 */
export async function adminSetModeratorPermission(params: {
  displayName: string;
  userId?: string;
  grant: boolean;
}): Promise<{ ok: boolean; doc?: SocialGovernanceDoc; error?: string }> {
  const actor = getCurrentActorIdentifiers();
  if (!actor.isAdmin) {
    return { ok: false, error: "Only the Admin can grant or revoke Moderator roles." };
  }

  const cleanKey = normalizeGovernanceKey(params.displayName || params.userId);
  if (!cleanKey) {
    return { ok: false, error: "Enter a member username." };
  }
  if (!isGistConfigured()) {
    return { ok: false, error: "Cloud governance storage is offline." };
  }

  return runSerializedGistTransaction(async () => {
    const doc = await syncMySocialGovernance(true);
    const now = Date.now();

    if (params.grant) {
      doc.moderators[cleanKey] = {
        userKey: cleanKey,
        userId: params.userId,
        displayName: (params.displayName || cleanKey).trim().slice(0, 32),
        grantedBy: actor.displayName,
        grantedAt: now,
      };
    } else {
      delete doc.moderators[cleanKey];
      // Also clean up any alias entry matching userId
      if (params.userId) {
        for (const [k, m] of Object.entries(doc.moderators)) {
          if (m.userId === params.userId) delete doc.moderators[k];
        }
      }
    }
    doc.updatedAt = now;

    const ok = await patchGistFilesSerialized(
      {
        [SOCIAL_GOVERNANCE_FILE]: {
          content: JSON.stringify(doc),
        },
      },
      { bucket: "community" }
    );
    if (!ok) {
      return { ok: false, error: "Could not save Moderator permissions to cloud." };
    }

    saveLocalGovCache(doc);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(SOCIAL_GOVERNANCE_UPDATED_EVENT));
    }
    return { ok: true, doc };
  });
}