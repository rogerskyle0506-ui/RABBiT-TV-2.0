// src/lib/user-chat-service.ts
/**
 * ============================================================================
 * RABBiT TV — DEVICE-LOCAL CHAT LOGS + EPHEMERAL RELAY + REPORT EVIDENCE (v2)
 * ============================================================================
 * Architecture:
 *  - FULL CHAT LOGS LIVE ON EACH USER'S OWN DEVICE (`device-vault.ts` ->
 *    `/Documents/RABBiT-TV/history/chat_logs_v1.json` + localStorage mirror).
 *  - GitHub Gist (`user_chats_network.json` in the `"community"` bucket) ONLY
 *    holds member directory profiles and a tiny ephemeral `relayQueue` for
 *    messages waiting to be delivered to the recipient's device!
 *  - The moment the recipient's device receives a relay message and saves it
 *    locally, the delivered envelope is pruned off the server so chats & spam
 *    NEVER fill your GitHub Gist!
 *  - IMMUTABLE REPORT EVIDENCE: The moment a user clicks Report, the full
 *    conversation transcript (up to 40 messages from device logs + relay) is
 *    snapshotted permanently into `user_chat_reports.json` so nobody can
 *    delete evidence after being reported!
 *  - Full moderation script (`moderateCommunityText`) watches EVERY message.
 */

import { getOrCreateDeviceId } from "./settings";
import { getActiveMascotBadge } from "./mascots";
import {
  getCurrentWebSession,
  fetchPublicWebDirectoryUsers,
  adminDeleteWebAccountInApp,
} from "./web-auth-client";
import {
  isUserChatAllowed,
  isUserChatLauncherVisible,
  moderateCommunityText,
  sanitizeChatText,
  SAFE_QUICK_REACTIONS,
} from "./chat-moderation";
import {
  isGistConfigured,
  readGistJsonFile,
  patchGistFilesSerialized,
  runSerializedGistTransaction,
  getLastGistWriteError,
  isAppUserIdle,
} from "./gist-client";
import {
  readDeviceVaultJson,
  writeDeviceVaultJson,
} from "./device-vault";
import {
  getMyActiveFeatureRestrictions,
  isCurrentUserAdmin,
  isCurrentUserModerator,
  normalizeGovernanceKey,
} from "./social-governance";

export const OPEN_USER_CHAT_EVENT = "rabtv_open_user_chat";
export const USER_CHAT_UPDATED_EVENT = "rabtv_user_chat_updated";

const CHAT_GIST_FILE = "user_chats_network.json";
const REPORTS_GIST_FILE = "user_chat_reports.json";
const LOCAL_BLOCKED_KEY = "rabtv_user_chat_blocked_v1";
const LOCAL_DM_POLICY_KEY = "rabtv_user_chat_dm_policy_v1";
const LOCAL_LAST_READ_KEY = "rabtv_user_chat_last_read_v1";
const LOCAL_CHAT_LOGS_MIRROR_KEY = "rabtv_device_chat_logs_v1";
const LOCAL_FRIENDS_MIRROR_KEY = "rabtv_friends_mirror_v1";
const VAULT_CHAT_LOGS_FILE = "chat_logs_v1.json";

const MAX_LOCAL_MESSAGES_PER_THREAD = 180;
const MAX_LOCAL_THREADS = 120;
const MAX_RELAY_QUEUE_TOTAL = 160;
const RELAY_TTL_MS = 7 * 24 * 60 * 60 * 1000; // Auto-expire uncollected relay envelopes after 7d
const MIN_SEND_INTERVAL_MS = 1800;

export type DmPrivacyPolicy = "everyone" | "buddies" | "off";

export interface ChatMediaContext {
  title: string;
  mediaId?: string | number;
  mediaType?: "movie" | "tv" | "live";
  commentSnippet?: string;
}

export interface OpenUserChatPayload {
  targetUserId?: string;
  targetUserName?: string;
  targetMascot?: string;
  mediaContext?: ChatMediaContext;
  initialTab?: "chats" | "network" | "safety";
  openFriendRequests?: boolean;
}

export type FriendshipStatus =
  | "none"
  | "outgoing_pending"
  | "incoming_pending"
  | "friends";

export interface FriendRequestRecord {
  id: string;
  pairKey: string;
  fromUserId: string;
  fromName: string;
  fromMascot: string;
  toUserId: string;
  toName: string;
  toMascot: string;
  status: "pending" | "accepted" | "declined" | "removed";
  createdAt: number;
  updatedAt: number;
}

export interface MutualFriendshipRecord {
  pairKey: string;
  userIds: [string, string];
  handles: [string, string];
  names: Record<string, string>;
  mascots: Record<string, string>;
  createdAt: number;
  updatedAt: number;
  removedAt?: number;
}

export interface NetworkUserProfile {
  userId: string;
  displayName: string;
  username?: string;
  aliases?: string[];
  mascot: string;
  dmPolicy: DmPrivacyPolicy;
  buddies: string[];
  blockedIds: string[];
  lastActiveAt: number;
  bio?: string;
  nowWatching?: string;
  watchLaterNote?: string;
  platformLabel?: string;
  source?: "messenger" | "web" | "movie_club" | "member";
  sources?: string[];
  mergedIds?: string[];
  underageRemoved?: boolean;
  chatBanned?: boolean;
}

export interface UserChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderMascot: string;
  text: string;
  createdAt: number;
  mediaContext?: ChatMediaContext;
  reactions?: Record<string, string[]>;
}

export interface UserChatThread {
  id: string;
  participants: [string, string];
  participantNames: Record<string, string>;
  participantMascots: Record<string, string>;
  createdAt: number;
  updatedAt: number;
  lastPreview: string;
  lastSenderId: string;
  messages: UserChatMessage[];
  topicContext?: ChatMediaContext;
}

export interface RelayMessageEnvelope {
  id: string;
  threadId: string;
  toUserId: string;
  toUserName: string;
  toMascot: string;
  message: UserChatMessage;
  createdAt: number;
}

export interface UserChatNetworkDoc {
  v: 1;
  updatedAt: number;
  users: Record<string, NetworkUserProfile>;
  threads: Record<string, UserChatThread>;
  relayQueue?: RelayMessageEnvelope[];
  deletedIds?: string[];
  friendRequests?: Record<string, FriendRequestRecord>;
  friendships?: Record<string, MutualFriendshipRecord>;
}

export interface UserChatReport {
  id: string;
  reporterId: string;
  reporterName: string;
  reportedUserId: string;
  reportedUserName: string;
  reason: string;
  messageSnippet?: string;
  threadId?: string;
  /** Immutable server-archived snapshot captured ONLY when reported so nobody can delete evidence! */
  evidenceTranscript?: UserChatMessage[];
  createdAt: number;
  status: "open" | "reviewed";
}

// ─── Global Event Dispatcher ────────────────────────────────────────────────

export function triggerOpenUserChat(payload?: OpenUserChatPayload): void {
  if (typeof window === "undefined") return;
  if (!isUserChatLauncherVisible()) return;
  window.dispatchEvent(
    new CustomEvent<OpenUserChatPayload>(OPEN_USER_CHAT_EVENT, {
      detail: payload || {},
    })
  );
}

// ─── Current User Identity & Local Preferences ───────────────────────────────

export function getMyChatIdentity(): {
  userId: string;
  displayName: string;
  username: string;
  mascot: string;
  isAdmin: boolean;
} {
  const deviceId = getOrCreateDeviceId();
  const webUser = getCurrentWebSession()?.username;
  const savedName =
    (typeof window !== "undefined" && localStorage.getItem("rabtv_profile_name")) ||
    webUser ||
    "Member";
  const isAdmin =
    typeof window !== "undefined" && localStorage.getItem("rabtv_is_admin") === "true";

  const cleanId = webUser
    ? `web_${webUser.toLowerCase().replace(/[^a-z0-9._-]/g, "")}`
    : `usr_${deviceId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 28)}`;

  return {
    userId: cleanId,
    displayName: savedName.trim().slice(0, 28) || "Member",
    username: webUser || savedName.trim().slice(0, 28) || "Member",
    mascot: getActiveMascotBadge(),
    isAdmin,
  };
}

export function getLocalBlockedUserIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(LOCAL_BLOCKED_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function saveLocalBlockedUserIds(ids: string[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LOCAL_BLOCKED_KEY, JSON.stringify(Array.from(new Set(ids))));
  } catch {
    // ignore
  }
}

export function getLocalDmPolicy(): DmPrivacyPolicy {
  if (typeof window === "undefined") return "everyone";
  const val = localStorage.getItem(LOCAL_DM_POLICY_KEY);
  if (val === "buddies" || val === "off") return val;
  return "everyone";
}

export function setLocalDmPolicy(policy: DmPrivacyPolicy): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LOCAL_DM_POLICY_KEY, policy);
  } catch {
    // ignore
  }
}

export function getThreadReadMap(): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(LOCAL_LAST_READ_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function markThreadAsRead(threadId: string, timestamp = Date.now()): void {
  if (typeof window === "undefined" || !threadId) return;
  try {
    const map = getThreadReadMap();
    map[threadId] = Math.max(map[threadId] || 0, timestamp);
    localStorage.setItem(LOCAL_LAST_READ_KEY, JSON.stringify(map));
    window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));
  } catch {
    // ignore
  }
}

export function makeCanonicalThreadId(userA: string, userB: string): string {
  const sorted = [userA, userB].sort();
  return `dm__${sorted[0]}__${sorted[1]}`;
}

// ─── ON-DEVICE PERSISTENT CHAT LOGS STORE (`device-vault.ts` + localStorage) ─

interface LocalDeviceChatLogs {
  v: 1;
  updatedAt: number;
  threads: Record<string, UserChatThread>;
}

let localLogsMem: LocalDeviceChatLogs | null = null;
let localLogsHydratedFromVault = false;

function readLocalLogsSync(): LocalDeviceChatLogs {
  if (localLogsMem) return localLogsMem;
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(LOCAL_CHAT_LOGS_MIRROR_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && parsed.threads) {
          localLogsMem = {
            v: 1,
            updatedAt: Number(parsed.updatedAt) || Date.now(),
            threads: parsed.threads as Record<string, UserChatThread>,
          };
          return localLogsMem;
        }
      }
    } catch {
      // ignore
    }
  }
  localLogsMem = { v: 1, updatedAt: Date.now(), threads: {} };
  return localLogsMem;
}

async function ensureLocalLogsHydrated(): Promise<LocalDeviceChatLogs> {
  const cur = readLocalLogsSync();
  if (localLogsHydratedFromVault) return cur;
  localLogsHydratedFromVault = true;
  try {
    const fromVault = await readDeviceVaultJson<LocalDeviceChatLogs>(
      "history",
      VAULT_CHAT_LOGS_FILE,
      { preferShared: true }
    );
    if (fromVault && fromVault.threads && typeof fromVault.threads === "object") {
      // Merge vault logs with any localStorage logs cleanly
      const merged = mergeThreadMaps(cur.threads, fromVault.threads);
      localLogsMem = {
        v: 1,
        updatedAt: Math.max(cur.updatedAt, fromVault.updatedAt || 0, Date.now()),
        threads: merged,
      };
      persistLocalLogs(localLogsMem);
    }
  } catch {
    // non-fatal
  }
  return localLogsMem!;
}

function pruneLocalThreads(
  threads: Record<string, UserChatThread>
): Record<string, UserChatThread> {
  const entries = Object.entries(threads);
  entries.sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
  const out: Record<string, UserChatThread> = {};
  for (const [tid, t] of entries.slice(0, MAX_LOCAL_THREADS)) {
    out[tid] = {
      ...t,
      messages: (t.messages || []).slice(-MAX_LOCAL_MESSAGES_PER_THREAD),
    };
  }
  return out;
}

function persistLocalLogs(logs: LocalDeviceChatLogs): void {
  const pruned: LocalDeviceChatLogs = {
    v: 1,
    updatedAt: Date.now(),
    threads: pruneLocalThreads(logs.threads),
  };
  localLogsMem = pruned;

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(LOCAL_CHAT_LOGS_MIRROR_KEY, JSON.stringify(pruned));
    } catch {
      // If localStorage is tight, device-vault still stores full history on disk
    }
  }
  // Persist asynchronously to native Android `/Documents/RABBiT-TV/history/` or Web IndexedDB
  void writeDeviceVaultJson("history", VAULT_CHAT_LOGS_FILE, pruned, {
    ttlMs: 0,
    preferShared: true,
  });
}

function mergeMessageLists(
  listA: UserChatMessage[],
  listB: UserChatMessage[]
): UserChatMessage[] {
  const byId = new Map<string, UserChatMessage>();
  for (const m of [...(listA || []), ...(listB || [])]) {
    if (!m || !m.id) continue;
    const prev = byId.get(m.id);
    if (!prev) {
      byId.set(m.id, m);
    } else {
      // Merge reactions if both have them
      const mergedReactions = { ...(prev.reactions || {}), ...(m.reactions || {}) };
      byId.set(m.id, {
        ...prev,
        ...m,
        reactions: Object.keys(mergedReactions).length > 0 ? mergedReactions : undefined,
      });
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
    .slice(-MAX_LOCAL_MESSAGES_PER_THREAD);
}

function mergeThreadMaps(
  mapA: Record<string, UserChatThread>,
  mapB: Record<string, UserChatThread>
): Record<string, UserChatThread> {
  const out: Record<string, UserChatThread> = { ...(mapA || {}) };
  for (const [tid, incoming] of Object.entries(mapB || {})) {
    if (!incoming || !tid) continue;
    const prev = out[tid];
    if (!prev) {
      out[tid] = {
        ...incoming,
        messages: mergeMessageLists([], incoming.messages || []),
      };
    } else {
      const mergedMsgs = mergeMessageLists(prev.messages || [], incoming.messages || []);
      const newest = mergedMsgs[mergedMsgs.length - 1];
      out[tid] = {
        ...prev,
        ...incoming,
        participantNames: {
          ...(prev.participantNames || {}),
          ...(incoming.participantNames || {}),
        },
        participantMascots: {
          ...(prev.participantMascots || {}),
          ...(incoming.participantMascots || {}),
        },
        createdAt: Math.min(prev.createdAt || Date.now(), incoming.createdAt || Date.now()),
        updatedAt: Math.max(
          prev.updatedAt || 0,
          incoming.updatedAt || 0,
          newest?.createdAt || 0
        ),
        lastPreview: newest?.text?.slice(0, 90) || incoming.lastPreview || prev.lastPreview,
        lastSenderId: newest?.senderId || incoming.lastSenderId || prev.lastSenderId,
        topicContext: incoming.topicContext || prev.topicContext,
        messages: mergedMsgs,
      };
    }
  }
  return out;
}

function appendMessageToThreadMap(
  threads: Record<string, UserChatThread>,
  params: {
    threadId: string;
    participants: [string, string];
    names: Record<string, string>;
    mascots: Record<string, string>;
    message: UserChatMessage;
  }
): UserChatThread {
  const prev = threads[params.threadId];
  const mergedMsgs = mergeMessageLists(prev?.messages || [], [params.message]);
  const latest = mergedMsgs[mergedMsgs.length - 1] || params.message;
  const next: UserChatThread = {
    id: params.threadId,
    participants: params.participants,
    participantNames: {
      ...(prev?.participantNames || {}),
      ...params.names,
    },
    participantMascots: {
      ...(prev?.participantMascots || {}),
      ...params.mascots,
    },
    createdAt: prev?.createdAt || params.message.createdAt,
    updatedAt: Math.max(prev?.updatedAt || 0, latest.createdAt),
    lastPreview: latest.text.slice(0, 90),
    lastSenderId: latest.senderId,
    topicContext: params.message.mediaContext || prev?.topicContext,
    messages: mergedMsgs,
  };
  threads[params.threadId] = next;
  return next;
}

// ─── Multi-Gist Transport (Routed via `gist-client.ts` `"community"` bucket) ─

let cachedDoc: UserChatNetworkDoc | null = null;
let cachedFetchedAt = 0;
let lastMessageSentAt = 0;
let lastMessageSentText = "";

interface LocalFriendsMirror {
  updatedAt: number;
  friendRequests: Record<string, FriendRequestRecord>;
  friendships: Record<string, MutualFriendshipRecord>;
}

function readLocalFriendsMirror(): LocalFriendsMirror {
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(LOCAL_FRIENDS_MIRROR_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          return {
            updatedAt: Number(parsed.updatedAt) || 0,
            friendRequests:
              parsed.friendRequests && typeof parsed.friendRequests === "object"
                ? parsed.friendRequests
                : {},
            friendships:
              parsed.friendships && typeof parsed.friendships === "object"
                ? parsed.friendships
                : {},
          };
        }
      }
    } catch {
      // ignore
    }
  }
  return { updatedAt: 0, friendRequests: {}, friendships: {} };
}

function writeLocalFriendsMirror(doc: UserChatNetworkDoc): void {
  if (typeof window === "undefined") return;
  try {
    const mirror: LocalFriendsMirror = {
      updatedAt: Date.now(),
      friendRequests: doc.friendRequests || {},
      friendships: doc.friendships || {},
    };
    localStorage.setItem(LOCAL_FRIENDS_MIRROR_KEY, JSON.stringify(mirror));
  } catch {
    // ignore
  }
}

function mergeFriendRecordsByUpdatedAt<T extends { updatedAt?: number }>(
  cloudMap: Record<string, T> | undefined,
  localMap: Record<string, T> | undefined
): Record<string, T> {
  const out: Record<string, T> = { ...(cloudMap || {}) };
  for (const [k, loc] of Object.entries(localMap || {})) {
    if (!loc) continue;
    const cl = out[k];
    if (!cl || (loc.updatedAt || 0) > (cl.updatedAt || 0)) {
      out[k] = loc;
    }
  }
  return out;
}

function normalizeFriendHandle(userId?: string, displayName?: string): string {
  const cleanName = String(displayName || "")
    .replace(/\s*\((?:age[:\s]*)?\d+\)\s*$/i, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  if (cleanName && cleanName.length >= 2 && cleanName !== "member" && cleanName !== "friend") {
    return cleanName;
  }
  const cleanId = String(userId || "")
    .replace(/^(web_|member_|usr_|dev_)/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  return cleanId || String(userId || "").toLowerCase();
}

export function makeCanonicalFriendPairKey(
  idA: string,
  nameA: string | undefined,
  idB: string,
  nameB: string | undefined
): string {
  const hA = normalizeFriendHandle(idA, nameA);
  const hB = normalizeFriendHandle(idB, nameB);
  const sorted = [hA, hB].sort();
  return `fp__${sorted[0]}__${sorted[1]}`;
}

function matchesActor(
  actorId: string,
  actorName: string | undefined,
  candidateId: string,
  candidateName?: string
): boolean {
  if (!actorId && !actorName) return false;
  if (actorId && candidateId && actorId === candidateId) return true;
  const h1 = normalizeFriendHandle(actorId, actorName);
  const h2 = normalizeFriendHandle(candidateId, candidateName);
  return Boolean(h1 && h2 && h1 === h2);
}

function emptyNetworkDoc(): UserChatNetworkDoc {
  return {
    v: 1,
    updatedAt: Date.now(),
    users: {},
    threads: {},
    relayQueue: [],
    deletedIds: [],
    friendRequests: {},
    friendships: {},
  };
}

/**
 * Strips full conversation history before writing `user_chats_network.json` to GitHub:
 * ONLY member profiles, tombstones, and undelivered ephemeral relay envelopes live on Gist!
 */
function buildLeanCloudNetworkPayload(doc: UserChatNetworkDoc): UserChatNetworkDoc {
  const now = Date.now();
  const cleanRelay = (doc.relayQueue || [])
    .filter((env) => env && env.id && env.toUserId && now - (env.createdAt || 0) < RELAY_TTL_MS)
    .slice(-MAX_RELAY_QUEUE_TOTAL);

  return {
    v: 1,
    updatedAt: now,
    users: doc.users || {},
    // Intentionally empty on server: full chat logs stay on each user's device!
    threads: {},
    relayQueue: cleanRelay,
    deletedIds: (doc.deletedIds || []).slice(-1000),
    friendRequests: doc.friendRequests || {},
    friendships: doc.friendships || {},
  };
}

async function readCloudChatNetworkDoc(force = false): Promise<{
  ok: boolean;
  cloudDoc: UserChatNetworkDoc;
  error?: string;
}> {
  if (!isGistConfigured()) {
    return {
      ok: false,
      cloudDoc: emptyNetworkDoc(),
      error: "Community Chat sync is temporarily unavailable.",
    };
  }
  const parsed = await readGistJsonFile<any>(CHAT_GIST_FILE, null, {
    bucket: "community",
    force,
    maxAgeMs: force ? 0 : 10_000,
  });

  if (!parsed || typeof parsed !== "object") {
    return { ok: true, cloudDoc: emptyNetworkDoc() };
  }

  return {
    ok: true,
    cloudDoc: {
      v: 1,
      updatedAt: Number(parsed.updatedAt) || Date.now(),
      users: parsed.users && typeof parsed.users === "object" ? parsed.users : {},
      threads: parsed.threads && typeof parsed.threads === "object" ? parsed.threads : {},
      relayQueue: Array.isArray(parsed.relayQueue) ? parsed.relayQueue : [],
      deletedIds: Array.isArray(parsed.deletedIds)
        ? parsed.deletedIds.filter((x: any) => typeof x === "string")
        : [],
      friendRequests:
        parsed.friendRequests && typeof parsed.friendRequests === "object"
          ? parsed.friendRequests
          : {},
      friendships:
        parsed.friendships && typeof parsed.friendships === "object"
          ? parsed.friendships
          : {},
    },
  };
}

async function writeCloudChatNetworkDoc(doc: UserChatNetworkDoc): Promise<boolean> {
  const lean = buildLeanCloudNetworkPayload(doc);
  return patchGistFilesSerialized(
    {
      [CHAT_GIST_FILE]: { content: JSON.stringify(lean) },
    },
    { bucket: "community" }
  );
}

/**
 * Loads the user's complete chat view by:
 *  1. Hydrating full chat logs from the user's OWN DEVICE (`device-vault.ts`).
 *  2. Fetching member profiles + pending ephemeral relay messages from `"community"` Gist.
 *  3. Ingesting any incoming messages addressed to me (plus any legacy Gist threads) into
 *     my local device logs and automatically pruning delivered envelopes off the server!
 */
export async function fetchUserChatNetwork(
  options?: { force?: boolean; maxAgeMs?: number; skipBackgroundPrune?: boolean }
): Promise<{ ok: boolean; doc: UserChatNetworkDoc; error?: string }> {
  if (!isUserChatAllowed()) {
    return { ok: false, doc: emptyNetworkDoc(), error: "AGE_RESTRICTED" };
  }

  const now = Date.now();
  const maxAge = options?.maxAgeMs ?? 12_000;
  if (!options?.force && cachedDoc && now - cachedFetchedAt < maxAge) {
    return { ok: true, doc: cachedDoc };
  }

  const [localLogs, cloudRes] = await Promise.all([
    ensureLocalLogsHydrated(),
    readCloudChatNetworkDoc(Boolean(options?.force)),
  ]);

  const me = getMyChatIdentity();
  const cloudDoc = cloudRes.cloudDoc;
  const mergedThreads = { ...localLogs.threads };
  let localDirty = false;
  let shouldPruneServer = false;

  // 1. Absorb any legacy server-stored threads involving me into my local device log
  for (const [tid, legacyThread] of Object.entries(cloudDoc.threads || {})) {
    if (legacyThread?.participants?.includes(me.userId)) {
      const beforeCount = mergedThreads[tid]?.messages?.length || 0;
      const merged = mergeThreadMaps(mergedThreads, { [tid]: legacyThread });
      mergedThreads[tid] = merged[tid];
      if ((mergedThreads[tid]?.messages?.length || 0) > beforeCount) {
        localDirty = true;
      }
    }
  }

  // 2. Pull pending ephemeral relay envelopes addressed to me -> save locally & mark for server cleanup!
  const remainingRelay: RelayMessageEnvelope[] = [];
  for (const env of cloudDoc.relayQueue || []) {
    if (!env || !env.id || !env.message) continue;
    const isExpired = now - (env.createdAt || 0) > RELAY_TTL_MS;
    if (isExpired) {
      shouldPruneServer = true;
      continue;
    }

    const isForMe =
      env.toUserId === me.userId ||
      normalizeGovernanceKey(env.toUserName) === normalizeGovernanceKey(me.displayName);

    if (isForMe) {
      const tid = makeCanonicalThreadId(me.userId, env.message.senderId);
      const participants = [me.userId, env.message.senderId].sort() as [string, string];
      appendMessageToThreadMap(mergedThreads, {
        threadId: tid,
        participants,
        names: {
          [me.userId]: me.displayName,
          [env.message.senderId]: env.message.senderName || "Member",
        },
        mascots: {
          [me.userId]: me.mascot,
          [env.message.senderId]: env.message.senderMascot || "🐰",
        },
        message: env.message,
      });
      localDirty = true;
      shouldPruneServer = true; // Delivered to recipient's device -> prune off GitHub Gist!
      continue;
    }

    // If I sent this pending envelope from another device, mirror it to my local log too
    if (env.message.senderId === me.userId) {
      const tid = makeCanonicalThreadId(me.userId, env.toUserId);
      const participants = [me.userId, env.toUserId].sort() as [string, string];
      appendMessageToThreadMap(mergedThreads, {
        threadId: tid,
        participants,
        names: {
          [me.userId]: me.displayName,
          [env.toUserId]: env.toUserName || "Member",
        },
        mascots: {
          [me.userId]: me.mascot,
          [env.toUserId]: env.toMascot || "🐰",
        },
        message: env.message,
      });
      localDirty = true;
    }

    remainingRelay.push(env);
  }

  if (localDirty) {
    persistLocalLogs({
      v: 1,
      updatedAt: now,
      threads: mergedThreads,
    });
  }

  const localFriends = readLocalFriendsMirror();
  const mergedFriendRequests = mergeFriendRecordsByUpdatedAt(
    cloudDoc.friendRequests,
    localFriends.friendRequests
  );
  const mergedFriendships = mergeFriendRecordsByUpdatedAt(
    cloudDoc.friendships,
    localFriends.friendships
  );

  // Prune delivered/expired relay envelopes off Gist in the background ONLY on read polls
  // (NEVER during active write transactions, avoiding concurrent PATCH race collisions!)
  if (
    !options?.skipBackgroundPrune &&
    cloudRes.ok &&
    !isAppUserIdle() &&
    (shouldPruneServer || Object.keys(cloudDoc.threads || {}).length > 0)
  ) {
    const nextCloud: UserChatNetworkDoc = {
      ...cloudDoc,
      threads: {},
      relayQueue: remainingRelay,
      friendRequests: mergedFriendRequests,
      friendships: mergedFriendships,
    };
    void writeCloudChatNetworkDoc(nextCloud);
  }

  const cloudBlocked = cloudDoc.users[me.userId]?.blockedIds || [];
  if (cloudBlocked.length > 0) {
    saveLocalBlockedUserIds([...getLocalBlockedUserIds(), ...cloudBlocked]);
  }

  const hydratedDoc: UserChatNetworkDoc = {
    v: 1,
    updatedAt: Math.max(cloudDoc.updatedAt, localLogs.updatedAt, localFriends.updatedAt),
    users: cloudDoc.users,
    threads: mergedThreads,
    relayQueue: remainingRelay,
    deletedIds: cloudDoc.deletedIds || [],
    friendRequests: mergedFriendRequests,
    friendships: mergedFriendships,
  };

  if (cloudRes.ok) {
    writeLocalFriendsMirror(hydratedDoc);
  }

  cachedDoc = hydratedDoc;
  cachedFetchedAt = now;
  return { ok: cloudRes.ok, doc: hydratedDoc, error: cloudRes.error };
}

export async function syncMyNetworkProfile(options?: {
  dmPolicy?: DmPrivacyPolicy;
  bio?: string;
  watchLaterNote?: string;
}): Promise<{ ok: boolean; doc: UserChatNetworkDoc; error?: string }> {
  if (!isUserChatAllowed()) {
    return { ok: false, doc: emptyNetworkDoc(), error: "Chat is restricted." };
  }

  let safeBio: string | undefined = undefined;
  if (options?.bio !== undefined) {
    const trimmedBio = options.bio.trim();
    if (trimmedBio) {
      const bioMod = moderateCommunityText(trimmedBio);
      if (!bioMod.allowed) {
        return { ok: false, doc: cachedDoc || emptyNetworkDoc(), error: bioMod.reason };
      }
      safeBio = bioMod.cleanedText.slice(0, 110);
    } else {
      safeBio = "";
    }
  }

  let safeWatchNote: string | undefined = undefined;
  if (options?.watchLaterNote !== undefined) {
    const trimmedNote = options.watchLaterNote.trim();
    if (trimmedNote) {
      const noteMod = moderateCommunityText(trimmedNote);
      if (!noteMod.allowed) {
        return { ok: false, doc: cachedDoc || emptyNetworkDoc(), error: noteMod.reason };
      }
      safeWatchNote = noteMod.cleanedText.slice(0, 80);
    } else {
      safeWatchNote = "";
    }
  }

  return runSerializedGistTransaction(async () => {
    const fetched = await fetchUserChatNetwork({ force: true, skipBackgroundPrune: true });
    const doc = fetched.doc;
    const me = getMyChatIdentity();
    const existing = doc.users[me.userId];
    const policy = options?.dmPolicy ?? getLocalDmPolicy();
    setLocalDmPolicy(policy);

    const mergedBlocked = Array.from(
      new Set([...getLocalBlockedUserIds(), ...(existing?.blockedIds || [])])
    );
    saveLocalBlockedUserIds(mergedBlocked);

    const mergedAliases = Array.from(
      new Set(
        [
          ...(existing?.aliases || []),
          me.displayName,
          me.username,
          me.isAdmin ? "admin" : "",
        ].filter(Boolean)
      )
    );

    doc.users[me.userId] = {
      userId: me.userId,
      displayName: me.displayName,
      username: me.username,
      aliases: mergedAliases,
      mascot: me.mascot,
      source: "messenger",
      dmPolicy: policy,
      buddies: existing?.buddies || [],
      blockedIds: mergedBlocked,
      lastActiveAt: Date.now(),
      bio: safeBio !== undefined ? safeBio : existing?.bio,
      nowWatching: existing?.nowWatching,
      watchLaterNote: safeWatchNote !== undefined ? safeWatchNote : existing?.watchLaterNote,
      underageRemoved: existing?.underageRemoved ? true : false,
      chatBanned: Boolean(existing?.chatBanned),
    };

    const saved = await writeCloudChatNetworkDoc(doc);
    if (saved) {
      cachedDoc = doc;
      cachedFetchedAt = Date.now();
      window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));
    }
    return { ok: saved, doc };
  });
}

export function canMessageUser(
  doc: UserChatNetworkDoc,
  myUserId: string,
  targetUserId: string
): { allowed: boolean; reason?: string } {
  if (!isUserChatAllowed()) {
    return { allowed: false, reason: "Chat is unavailable for this account." };
  }
  const myRestrictions = getMyActiveFeatureRestrictions();
  if (myRestrictions.chatRemoved || myRestrictions.interactionsRemoved) {
    return {
      allowed: false,
      reason: "Your Community Chat access has been restricted by moderation.",
    };
  }
  if (!targetUserId || targetUserId === myUserId) {
    return { allowed: false, reason: "Select another member to message." };
  }

  const localBlocked = getLocalBlockedUserIds();
  const meProfile = doc.users[myUserId];
  const targetProfile = doc.users[targetUserId];

  if (meProfile?.chatBanned && !isCurrentUserAdmin()) {
    return {
      allowed: false,
      reason: "Your Community Chat access has been suspended by an administrator.",
    };
  }
  if (localBlocked.includes(targetUserId) || meProfile?.blockedIds?.includes(targetUserId)) {
    return {
      allowed: false,
      reason: "You have blocked this user. Unblock them in Safety to chat again.",
    };
  }
  if (targetProfile?.blockedIds?.includes(myUserId)) {
    return { allowed: false, reason: "This member is not accepting messages from you." };
  }
  if (targetProfile?.underageRemoved || targetProfile?.chatBanned) {
    return { allowed: false, reason: "This account is not eligible for Community Chat." };
  }
  if (targetProfile?.dmPolicy === "off") {
    return { allowed: false, reason: "This member currently has Direct Messages turned off." };
  }
  if (
    targetProfile?.dmPolicy === "buddies" &&
    !targetProfile.buddies?.includes(myUserId) &&
    getFriendshipStatus(doc, targetUserId, targetProfile.displayName) !== "friends"
  ) {
    return {
      allowed: false,
      reason: "This member only accepts messages from their Friends.",
    };
  }
  return { allowed: true };
}

export async function sendUserChatMessage(input: {
  targetUserId: string;
  targetUserName: string;
  targetMascot?: string;
  rawText: string;
  mediaContext?: ChatMediaContext;
}): Promise<{
  ok: boolean;
  thread?: UserChatThread;
  doc?: UserChatNetworkDoc;
  error?: string;
  underageRemoved?: number;
}> {
  if (!isUserChatAllowed()) {
    return { ok: false, error: "Community Chat is restricted for this account." };
  }

  const now = Date.now();
  if (now - lastMessageSentAt < MIN_SEND_INTERVAL_MS) {
    return { ok: false, error: "Slow down a moment before sending another message." };
  }

  // Full moderation script watches EVERY outgoing message!
  const mod = moderateCommunityText(input.rawText);
  if (!mod.allowed) {
    if (mod.severity === "underage_admission" && mod.detectedUnderage) {
      void lockCloudProfileForUnderage();
      return {
        ok: false,
        error: mod.reason,
        underageRemoved: mod.detectedUnderage,
      };
    }
    return { ok: false, error: mod.reason || "Message blocked by safety filter." };
  }

  if (
    mod.cleanedText.toLowerCase() === lastMessageSentText.toLowerCase() &&
    now - lastMessageSentAt < 25_000
  ) {
    return { ok: false, error: "Please avoid sending duplicate messages back-to-back." };
  }

  return runSerializedGistTransaction(async () => {
    const fetched = await fetchUserChatNetwork({ force: true, skipBackgroundPrune: true });
    if (!fetched.ok) {
      return { ok: false, error: fetched.error || "Could not connect to chat." };
    }

    const doc = fetched.doc;
    const me = getMyChatIdentity();
    const perm = canMessageUser(doc, me.userId, input.targetUserId);
    if (!perm.allowed) {
      return { ok: false, error: perm.reason };
    }

    if (!doc.users[me.userId]) {
      doc.users[me.userId] = {
        userId: me.userId,
        displayName: me.displayName,
        mascot: me.mascot,
        dmPolicy: getLocalDmPolicy(),
        buddies: [],
        blockedIds: getLocalBlockedUserIds(),
        lastActiveAt: now,
      };
    } else {
      doc.users[me.userId].displayName = me.displayName;
      doc.users[me.userId].mascot = me.mascot;
      doc.users[me.userId].lastActiveAt = now;
    }

    if (!doc.users[input.targetUserId]) {
      doc.users[input.targetUserId] = {
        userId: input.targetUserId,
        displayName: input.targetUserName.trim().slice(0, 28) || "Member",
        mascot: input.targetMascot || "🐰",
        dmPolicy: "everyone",
        buddies: [],
        blockedIds: [],
        lastActiveAt: now,
      };
    }

    const targetName =
      doc.users[input.targetUserId]?.displayName || input.targetUserName || "Member";
    const targetMascot =
      doc.users[input.targetUserId]?.mascot || input.targetMascot || "🐰";

    const threadId = makeCanonicalThreadId(me.userId, input.targetUserId);
    const participants = [me.userId, input.targetUserId].sort() as [string, string];

    const newMsg: UserChatMessage = {
      id: `m_${now}_${Math.random().toString(36).slice(2, 7)}`,
      senderId: me.userId,
      senderName: me.displayName,
      senderMascot: me.mascot,
      text: mod.cleanedText,
      createdAt: now,
      mediaContext: input.mediaContext,
    };

    // 1. Save message permanently to SENDER'S OWN DEVICE LOGS (`device-vault.ts` + localStorage)
    const localLogs = await ensureLocalLogsHydrated();
    const updatedThread = appendMessageToThreadMap(localLogs.threads, {
      threadId,
      participants,
      names: {
        [me.userId]: me.displayName,
        [input.targetUserId]: targetName,
      },
      mascots: {
        [me.userId]: me.mascot,
        [input.targetUserId]: targetMascot,
      },
      message: newMsg,
    });
    persistLocalLogs(localLogs);
    doc.threads[threadId] = updatedThread;

    // 2. Push ONLY a lightweight ephemeral relay envelope for recipient delivery!
    const envelope: RelayMessageEnvelope = {
      id: newMsg.id,
      threadId,
      toUserId: input.targetUserId,
      toUserName: targetName,
      toMascot: targetMascot,
      message: newMsg,
      createdAt: now,
    };
    doc.relayQueue = [...(doc.relayQueue || []), envelope].slice(-MAX_RELAY_QUEUE_TOTAL);

    const saved = await writeCloudChatNetworkDoc(doc);
    if (!saved) {
      const detail = getLastGistWriteError();
      return {
        ok: false,
        error: detail
          ? `Message failed to deliver to relay (${detail}).`
          : "Message failed to deliver to relay.",
      };
    }

    lastMessageSentAt = now;
    lastMessageSentText = mod.cleanedText;
    cachedDoc = doc;
    cachedFetchedAt = now;
    markThreadAsRead(threadId, now);
    window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));

    return { ok: true, thread: updatedThread, doc };
  });
}

export async function blockChatUserImmediately(
  targetUserId: string
): Promise<{ ok: boolean; doc?: UserChatNetworkDoc }> {
  if (!targetUserId) return { ok: false };
  const nextLocal = Array.from(new Set([...getLocalBlockedUserIds(), targetUserId]));
  saveLocalBlockedUserIds(nextLocal);
  window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));

  return runSerializedGistTransaction(async () => {
    const fetched = await fetchUserChatNetwork({ force: true, skipBackgroundPrune: true });
    const doc = fetched.doc;
    const me = getMyChatIdentity();
    const cur = doc.users[me.userId] || {
      userId: me.userId,
      displayName: me.displayName,
      mascot: me.mascot,
      dmPolicy: getLocalDmPolicy(),
      buddies: [],
      blockedIds: [],
      lastActiveAt: Date.now(),
    };

    const nowTs = Date.now();
    cur.blockedIds = Array.from(new Set([...(cur.blockedIds || []), targetUserId]));
    cur.buddies = (cur.buddies || []).filter((id) => id !== targetUserId);
    cur.lastActiveAt = nowTs;
    doc.users[me.userId] = cur;
    if (doc.users[targetUserId]?.buddies?.length) {
      doc.users[targetUserId].buddies = doc.users[targetUserId].buddies.filter(
        (id) => id !== me.userId
      );
    }
    const targetNameForBlock = doc.users[targetUserId]?.displayName;
    const blockPairKey = makeCanonicalFriendPairKey(
      me.userId,
      me.displayName,
      targetUserId,
      targetNameForBlock
    );
    if (doc.friendships?.[blockPairKey]) {
      doc.friendships[blockPairKey] = {
        ...doc.friendships[blockPairKey],
        removedAt: nowTs,
        updatedAt: nowTs,
      };
    }
    if (doc.friendRequests?.[blockPairKey]) {
      doc.friendRequests[blockPairKey] = {
        ...doc.friendRequests[blockPairKey],
        status: "removed",
        updatedAt: nowTs,
      };
    }
    writeLocalFriendsMirror(doc);

    const saved = await writeCloudChatNetworkDoc(doc);
    if (saved) {
      cachedDoc = doc;
      cachedFetchedAt = Date.now();
      window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));
    }
    return { ok: true, doc };
  });
}

export async function unblockChatUser(
  targetUserId: string
): Promise<{ ok: boolean; doc?: UserChatNetworkDoc }> {
  const nextLocal = getLocalBlockedUserIds().filter((id) => id !== targetUserId);
  saveLocalBlockedUserIds(nextLocal);
  window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));

  return runSerializedGistTransaction(async () => {
    const fetched = await fetchUserChatNetwork({ force: true, skipBackgroundPrune: true });
    const doc = fetched.doc;
    const me = getMyChatIdentity();
    if (doc.users[me.userId]) {
      doc.users[me.userId].blockedIds = (doc.users[me.userId].blockedIds || []).filter(
        (id) => id !== targetUserId
      );
      doc.users[me.userId].lastActiveAt = Date.now();
      const saved = await writeCloudChatNetworkDoc(doc);
      if (saved) {
        cachedDoc = doc;
        cachedFetchedAt = Date.now();
        window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));
      }
    }
    return { ok: true, doc };
  });
}

// ─── PERSISTENT MUTUAL FRIEND REQUESTS & FRIENDSHIPS ENGINE ──────────────────

export function getFriendshipStatus(
  doc: UserChatNetworkDoc,
  targetUserId: string,
  targetDisplayName?: string
): FriendshipStatus {
  if (!targetUserId && !targetDisplayName) return "none";
  const me = getMyChatIdentity();
  if (matchesActor(me.userId, me.displayName, targetUserId, targetDisplayName)) {
    return "none";
  }

  const resolvedName =
    targetDisplayName || doc.users[targetUserId]?.displayName || undefined;
  const pairKey = makeCanonicalFriendPairKey(
    me.userId,
    me.displayName,
    targetUserId,
    resolvedName
  );

  // 1. Check authoritative mutual friendships map first (stays friends until removed!)
  const friendship = doc.friendships?.[pairKey];
  if (friendship) {
    if (!friendship.removedAt || friendship.updatedAt > friendship.removedAt) {
      return "friends";
    }
  }

  // 2. Check pending friend requests
  const req = doc.friendRequests?.[pairKey];
  if (req && req.status === "pending") {
    const iSentIt = matchesActor(me.userId, me.displayName, req.fromUserId, req.fromName);
    return iSentIt ? "outgoing_pending" : "incoming_pending";
  }
  if (req && req.status === "accepted") {
    return "friends";
  }

  // 3. Backwards-compatible fallback for legacy mutual buddies arrays (only if never explicitly removed)
  if (!friendship?.removedAt && req?.status !== "removed") {
    const myBuddies = doc.users[me.userId]?.buddies || [];
    const targetBuddies = doc.users[targetUserId]?.buddies || [];
    if (myBuddies.includes(targetUserId) && targetBuddies.includes(me.userId)) {
      return "friends";
    }
  }

  return "none";
}

export function getIncomingFriendRequests(doc: UserChatNetworkDoc): FriendRequestRecord[] {
  if (!isUserChatAllowed()) return [];
  const me = getMyChatIdentity();
  const blocked = new Set([
    ...getLocalBlockedUserIds(),
    ...(doc.users[me.userId]?.blockedIds || []),
  ]);

  return Object.values(doc.friendRequests || {})
    .filter((req) => {
      if (!req || req.status !== "pending") return false;
      if (blocked.has(req.fromUserId)) return false;
      const isToMe = matchesActor(me.userId, me.displayName, req.toUserId, req.toName);
      const isFromMe = matchesActor(me.userId, me.displayName, req.fromUserId, req.fromName);
      return isToMe && !isFromMe;
    })
    .sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
}

export function getOutgoingFriendRequests(doc: UserChatNetworkDoc): FriendRequestRecord[] {
  if (!isUserChatAllowed()) return [];
  const me = getMyChatIdentity();
  return Object.values(doc.friendRequests || {})
    .filter((req) => {
      if (!req || req.status !== "pending") return false;
      return matchesActor(me.userId, me.displayName, req.fromUserId, req.fromName);
    })
    .sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
}

export function countIncomingFriendRequests(doc: UserChatNetworkDoc): number {
  return getIncomingFriendRequests(doc).length;
}

export function getFriendsForUser(
  doc: UserChatNetworkDoc,
  targetUserId: string,
  targetDisplayName?: string
): { userId: string; displayName: string; mascot: string; since: number }[] {
  const targetHandle = normalizeFriendHandle(targetUserId, targetDisplayName);
  const byHandle = new Map<
    string,
    { userId: string; displayName: string; mascot: string; since: number }
  >();

  for (const fs of Object.values(doc.friendships || {})) {
    if (!fs || (fs.removedAt && fs.removedAt >= fs.updatedAt)) continue;
    const isIdx0 =
      fs.userIds[0] === targetUserId || fs.handles[0] === targetHandle;
    const isIdx1 =
      fs.userIds[1] === targetUserId || fs.handles[1] === targetHandle;
    if (!isIdx0 && !isIdx1) continue;

    const otherIdx = isIdx0 ? 1 : 0;
    const otherId = fs.userIds[otherIdx];
    const otherHandle = fs.handles[otherIdx];
    const otherProfile = doc.users[otherId];
    const otherName =
      otherProfile?.displayName || fs.names?.[otherId] || fs.names?.[otherHandle] || "Member";
    const otherMascot =
      otherProfile?.mascot || fs.mascots?.[otherId] || fs.mascots?.[otherHandle] || "🐰";

    byHandle.set(otherHandle || otherId, {
      userId: otherId,
      displayName: otherName,
      mascot: otherMascot,
      since: fs.createdAt || fs.updatedAt || Date.now(),
    });
  }

  return Array.from(byHandle.values()).sort((a, b) => b.since - a.since);
}

export function getMyFriendsCount(doc: UserChatNetworkDoc): number {
  const me = getMyChatIdentity();
  return getFriendsForUser(doc, me.userId, me.displayName).length;
}

function ensureUserRecordsForFriendship(
  doc: UserChatNetworkDoc,
  me: ReturnType<typeof getMyChatIdentity>,
  target: { userId: string; displayName?: string; username?: string; mascot?: string },
  now: number
): { targetName: string; targetMascot: string } {
  if (!doc.users[me.userId]) {
    doc.users[me.userId] = {
      userId: me.userId,
      displayName: me.displayName,
      username: me.username,
      mascot: me.mascot,
      dmPolicy: getLocalDmPolicy(),
      buddies: [],
      blockedIds: getLocalBlockedUserIds(),
      lastActiveAt: now,
    };
  } else {
    doc.users[me.userId].displayName = me.displayName;
    doc.users[me.userId].mascot = me.mascot;
    doc.users[me.userId].lastActiveAt = now;
  }

  const targetName =
    doc.users[target.userId]?.displayName ||
    target.displayName?.trim().slice(0, 28) ||
    "Member";
  const targetMascot =
    doc.users[target.userId]?.mascot || target.mascot || "🐰";

  if (!doc.users[target.userId]) {
    doc.users[target.userId] = {
      userId: target.userId,
      displayName: targetName,
      username: target.username || targetName,
      mascot: targetMascot,
      dmPolicy: "everyone",
      buddies: [],
      blockedIds: [],
      lastActiveAt: now,
    };
  }

  return { targetName, targetMascot };
}

/**
 * Sends a persistent Friend Request.
 * - If the other person ALREADY sent you a pending Friend Request, automatically
 *   accepts it and creates a permanent mutual friendship for both users!
 * - Otherwise stores a `pending` request in cloud + local mirror so the recipient
 *   gets a Friend Request notification icon and can Accept or Decline.
 */
export async function sendFriendRequest(target: {
  userId: string;
  displayName?: string;
  username?: string;
  mascot?: string;
}): Promise<{
  ok: boolean;
  status: FriendshipStatus;
  doc?: UserChatNetworkDoc;
  error?: string;
}> {
  if (!isUserChatAllowed() || !target.userId) {
    return { ok: false, status: "none", error: "Chat & friends unavailable." };
  }

  return runSerializedGistTransaction(async () => {
    const fetched = await fetchUserChatNetwork({ force: true, skipBackgroundPrune: true });
    const doc = fetched.doc;
    const me = getMyChatIdentity();
    const now = Date.now();

    if (matchesActor(me.userId, me.displayName, target.userId, target.displayName)) {
      return { ok: false, status: "none", error: "You cannot add yourself." };
    }

    const { targetName, targetMascot } = ensureUserRecordsForFriendship(doc, me, target, now);
    const pairKey = makeCanonicalFriendPairKey(
      me.userId,
      me.displayName,
      target.userId,
      targetName
    );
    if (!doc.friendRequests) doc.friendRequests = {};
    if (!doc.friendships) doc.friendships = {};

    const curStatus = getFriendshipStatus(doc, target.userId, targetName);
    if (curStatus === "friends") {
      return { ok: true, status: "friends", doc };
    }

    // If they already sent us a pending request -> auto-accept & lock in mutual friendship!
    const existingReq = doc.friendRequests[pairKey];
    if (curStatus === "incoming_pending" || (existingReq && existingReq.status === "pending" && !matchesActor(me.userId, me.displayName, existingReq.fromUserId, existingReq.fromName))) {
      const hMe = normalizeFriendHandle(me.userId, me.displayName);
      const hOther = normalizeFriendHandle(target.userId, targetName);
      doc.friendRequests[pairKey] = {
        ...(existingReq || {
          id: pairKey,
          pairKey,
          fromUserId: target.userId,
          fromName: targetName,
          fromMascot: targetMascot,
          toUserId: me.userId,
          toName: me.displayName,
          toMascot: me.mascot,
          createdAt: now,
        }),
        status: "accepted",
        updatedAt: now,
      };
      doc.friendships[pairKey] = {
        pairKey,
        userIds: [me.userId, target.userId],
        handles: [hMe, hOther],
        names: {
          [me.userId]: me.displayName,
          [target.userId]: targetName,
          [hMe]: me.displayName,
          [hOther]: targetName,
        },
        mascots: {
          [me.userId]: me.mascot,
          [target.userId]: targetMascot,
          [hMe]: me.mascot,
          [hOther]: targetMascot,
        },
        createdAt: doc.friendships[pairKey]?.createdAt || now,
        updatedAt: now,
        removedAt: undefined,
      };
      doc.users[me.userId].buddies = Array.from(
        new Set([...(doc.users[me.userId].buddies || []), target.userId])
      );
      doc.users[target.userId].buddies = Array.from(
        new Set([...(doc.users[target.userId].buddies || []), me.userId])
      );

      writeLocalFriendsMirror(doc);
      const saved = await writeCloudChatNetworkDoc(doc);
      if (!saved) {
        const detail = getLastGistWriteError();
        return {
          ok: false,
          status: curStatus,
          doc,
          error: detail ? `Could not save friendship (${detail}).` : "Could not sync friendship.",
        };
      }
      cachedDoc = doc;
      cachedFetchedAt = Date.now();
      window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));
      return { ok: true, status: "friends", doc };
    }

    // Create / refresh outgoing pending friend request
    doc.friendRequests[pairKey] = {
      id: pairKey,
      pairKey,
      fromUserId: me.userId,
      fromName: me.displayName,
      fromMascot: me.mascot,
      toUserId: target.userId,
      toName: targetName,
      toMascot: targetMascot,
      status: "pending",
      createdAt: existingReq?.status === "pending" ? existingReq.createdAt : now,
      updatedAt: now,
    };

    writeLocalFriendsMirror(doc);
    const saved = await writeCloudChatNetworkDoc(doc);
    if (!saved) {
      const detail = getLastGistWriteError();
      return {
        ok: false,
        status: "none",
        doc,
        error: detail
          ? `Friend request failed to sync (${detail}).`
          : "Friend request failed to sync to relay.",
      };
    }

    cachedDoc = doc;
    cachedFetchedAt = Date.now();
    window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));
    return { ok: true, status: "outgoing_pending", doc };
  });
}

/**
 * Recipient accepts or declines an incoming Friend Request.
 * Accepting permanently adds BOTH users as mutual friends until one or both remove!
 */
export async function respondToFriendRequest(params: {
  requestId?: string;
  fromUserId: string;
  fromName?: string;
  fromMascot?: string;
  decision: "accept" | "decline";
}): Promise<{
  ok: boolean;
  status: FriendshipStatus;
  doc?: UserChatNetworkDoc;
  error?: string;
}> {
  if (!isUserChatAllowed()) {
    return { ok: false, status: "none", error: "Chat & friends unavailable." };
  }

  return runSerializedGistTransaction(async () => {
    const fetched = await fetchUserChatNetwork({ force: true, skipBackgroundPrune: true });
    const doc = fetched.doc;
    const me = getMyChatIdentity();
    const now = Date.now();

    const { targetName: fromName, targetMascot: fromMascot } =
      ensureUserRecordsForFriendship(
        doc,
        me,
        {
          userId: params.fromUserId,
          displayName: params.fromName,
          mascot: params.fromMascot,
        },
        now
      );

    const pairKey =
      params.requestId ||
      makeCanonicalFriendPairKey(me.userId, me.displayName, params.fromUserId, fromName);
    if (!doc.friendRequests) doc.friendRequests = {};
    if (!doc.friendships) doc.friendships = {};

    const prevReq = doc.friendRequests[pairKey];

    if (params.decision === "accept") {
      const hMe = normalizeFriendHandle(me.userId, me.displayName);
      const hOther = normalizeFriendHandle(params.fromUserId, fromName);

      doc.friendRequests[pairKey] = {
        id: pairKey,
        pairKey,
        fromUserId: prevReq?.fromUserId || params.fromUserId,
        fromName: prevReq?.fromName || fromName,
        fromMascot: prevReq?.fromMascot || fromMascot,
        toUserId: me.userId,
        toName: me.displayName,
        toMascot: me.mascot,
        status: "accepted",
        createdAt: prevReq?.createdAt || now,
        updatedAt: now,
      };

      doc.friendships[pairKey] = {
        pairKey,
        userIds: [me.userId, params.fromUserId],
        handles: [hMe, hOther],
        names: {
          [me.userId]: me.displayName,
          [params.fromUserId]: fromName,
          [hMe]: me.displayName,
          [hOther]: fromName,
        },
        mascots: {
          [me.userId]: me.mascot,
          [params.fromUserId]: fromMascot,
          [hMe]: me.mascot,
          [hOther]: fromMascot,
        },
        createdAt: doc.friendships[pairKey]?.createdAt || now,
        updatedAt: now,
        removedAt: undefined,
      };

      doc.users[me.userId].buddies = Array.from(
        new Set([...(doc.users[me.userId].buddies || []), params.fromUserId])
      );
      doc.users[params.fromUserId].buddies = Array.from(
        new Set([...(doc.users[params.fromUserId].buddies || []), me.userId])
      );
    } else {
      doc.friendRequests[pairKey] = {
        id: pairKey,
        pairKey,
        fromUserId: prevReq?.fromUserId || params.fromUserId,
        fromName: prevReq?.fromName || fromName,
        fromMascot: prevReq?.fromMascot || fromMascot,
        toUserId: me.userId,
        toName: me.displayName,
        toMascot: me.mascot,
        status: "declined",
        createdAt: prevReq?.createdAt || now,
        updatedAt: now,
      };
    }

    writeLocalFriendsMirror(doc);
    const saved = await writeCloudChatNetworkDoc(doc);
    if (!saved) {
      const detail = getLastGistWriteError();
      return {
        ok: false,
        status: "incoming_pending",
        doc,
        error: detail
          ? `Could not update friend request (${detail}).`
          : "Could not update friend request.",
      };
    }

    cachedDoc = doc;
    cachedFetchedAt = Date.now();
    window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));
    return {
      ok: true,
      status: params.decision === "accept" ? "friends" : "none",
      doc,
    };
  });
}

export async function cancelOutgoingFriendRequest(
  targetUserId: string,
  targetDisplayName?: string
): Promise<{ ok: boolean; doc?: UserChatNetworkDoc; error?: string }> {
  if (!isUserChatAllowed() || !targetUserId) return { ok: false };

  return runSerializedGistTransaction(async () => {
    const fetched = await fetchUserChatNetwork({ force: true, skipBackgroundPrune: true });
    const doc = fetched.doc;
    const me = getMyChatIdentity();
    const now = Date.now();
    const resolvedName =
      targetDisplayName || doc.users[targetUserId]?.displayName;
    const pairKey = makeCanonicalFriendPairKey(
      me.userId,
      me.displayName,
      targetUserId,
      resolvedName
    );
    if (!doc.friendRequests) doc.friendRequests = {};

    const prev = doc.friendRequests[pairKey];
    if (prev && prev.status === "pending") {
      doc.friendRequests[pairKey] = {
        ...prev,
        status: "removed",
        updatedAt: now,
      };
    }

    writeLocalFriendsMirror(doc);
    const saved = await writeCloudChatNetworkDoc(doc);
    if (!saved) {
      const detail = getLastGistWriteError();
      return {
        ok: false,
        doc,
        error: detail ? `Could not cancel request (${detail}).` : "Could not cancel request.",
      };
    }
    cachedDoc = doc;
    cachedFetchedAt = Date.now();
    window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));
    return { ok: true, doc };
  });
}

/**
 * Permanently removes a mutual friendship for BOTH users (so it stays removed
 * until someone sends a new Friend Request and it's accepted).
 */
export async function removeFriend(
  targetUserId: string,
  targetDisplayName?: string
): Promise<{ ok: boolean; doc?: UserChatNetworkDoc; error?: string }> {
  if (!isUserChatAllowed() || !targetUserId) return { ok: false };

  return runSerializedGistTransaction(async () => {
    const fetched = await fetchUserChatNetwork({ force: true, skipBackgroundPrune: true });
    const doc = fetched.doc;
    const me = getMyChatIdentity();
    const now = Date.now();
    const resolvedName =
      targetDisplayName || doc.users[targetUserId]?.displayName;
    const pairKey = makeCanonicalFriendPairKey(
      me.userId,
      me.displayName,
      targetUserId,
      resolvedName
    );
    if (!doc.friendships) doc.friendships = {};
    if (!doc.friendRequests) doc.friendRequests = {};

    if (doc.friendships[pairKey]) {
      doc.friendships[pairKey] = {
        ...doc.friendships[pairKey],
        removedAt: now,
        updatedAt: now,
      };
    }
    if (doc.friendRequests[pairKey]) {
      doc.friendRequests[pairKey] = {
        ...doc.friendRequests[pairKey],
        status: "removed",
        updatedAt: now,
      };
    }

    if (doc.users[me.userId]?.buddies?.length) {
      doc.users[me.userId].buddies = doc.users[me.userId].buddies.filter(
        (id) => id !== targetUserId
      );
    }
    if (doc.users[targetUserId]?.buddies?.length) {
      doc.users[targetUserId].buddies = doc.users[targetUserId].buddies.filter(
        (id) => id !== me.userId
      );
    }

    writeLocalFriendsMirror(doc);
    const saved = await writeCloudChatNetworkDoc(doc);
    if (!saved) {
      const detail = getLastGistWriteError();
      return {
        ok: false,
        doc,
        error: detail ? `Could not remove friend (${detail}).` : "Could not remove friend.",
      };
    }
    cachedDoc = doc;
    cachedFetchedAt = Date.now();
    window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));
    return { ok: true, doc };
  });
}

/**
 * Backwards-compatible wrapper that routes through the persistent Mutual Friend
 * Request system (`sendFriendRequest` / `respondToFriendRequest` / `cancelOutgoingFriendRequest` / `removeFriend`).
 */
export async function toggleWatchBuddy(
  targetUserId: string,
  targetSeed?: { displayName?: string; username?: string; mascot?: string }
): Promise<{
  ok: boolean;
  isBuddy: boolean;
  friendStatus?: FriendshipStatus;
  doc?: UserChatNetworkDoc;
  error?: string;
}> {
  if (!isUserChatAllowed() || !targetUserId) {
    return { ok: false, isBuddy: false, friendStatus: "none" };
  }

  const currentDoc =
    cachedDoc || (await fetchUserChatNetwork({ force: false })).doc;
  const curStatus = getFriendshipStatus(
    currentDoc,
    targetUserId,
    targetSeed?.displayName
  );

  if (curStatus === "friends") {
    const res = await removeFriend(targetUserId, targetSeed?.displayName);
    return {
      ok: res.ok,
      isBuddy: false,
      friendStatus: res.ok ? "none" : "friends",
      doc: res.doc,
      error: res.error,
    };
  }
  if (curStatus === "outgoing_pending") {
    const res = await cancelOutgoingFriendRequest(targetUserId, targetSeed?.displayName);
    return {
      ok: res.ok,
      isBuddy: false,
      friendStatus: res.ok ? "none" : "outgoing_pending",
      doc: res.doc,
      error: res.error,
    };
  }
  if (curStatus === "incoming_pending") {
    const res = await respondToFriendRequest({
      fromUserId: targetUserId,
      fromName: targetSeed?.displayName,
      fromMascot: targetSeed?.mascot,
      decision: "accept",
    });
    return {
      ok: res.ok,
      isBuddy: res.status === "friends",
      friendStatus: res.status,
      doc: res.doc,
      error: res.error,
    };
  }

  const res = await sendFriendRequest({
    userId: targetUserId,
    displayName: targetSeed?.displayName,
    username: targetSeed?.username,
    mascot: targetSeed?.mascot,
  });
  return {
    ok: res.ok,
    isBuddy: res.status === "friends",
    friendStatus: res.status,
    doc: res.doc,
    error: res.error,
  };
}

/**
 * REPORT-ONLY SERVER ARCHIVE:
 * Captures an IMMUTABLE snapshot of the entire conversation transcript (up to 40
 * messages from local device logs + relay) and writes it permanently to
 * `user_chat_reports.json` so neither user can ever delete evidence once reported!
 */
export async function reportChatHarassment(input: {
  reportedUserId: string;
  reportedUserName: string;
  reason: string;
  messageSnippet?: string;
  threadId?: string;
  alsoBlock?: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  if (input.alsoBlock) {
    await blockChatUserImmediately(input.reportedUserId);
  }

  if (!isGistConfigured()) {
    return { ok: false, error: "Could not reach moderation inbox." };
  }

  const me = getMyChatIdentity();
  const resolvedThreadId =
    input.threadId || makeCanonicalThreadId(me.userId, input.reportedUserId);

  // Pull complete local conversation evidence BEFORE saving to server!
  const localLogs = await ensureLocalLogsHydrated();
  const threadEvidence = (localLogs.threads[resolvedThreadId]?.messages || [])
    .slice(-40)
    .map((m) => ({
      id: m.id,
      senderId: m.senderId,
      senderName: m.senderName,
      senderMascot: m.senderMascot,
      text: sanitizeChatText(m.text).slice(0, 320),
      createdAt: m.createdAt,
    }));

  return runSerializedGistTransaction(async () => {
    const existing = await readGistJsonFile<UserChatReport[]>(REPORTS_GIST_FILE, [], {
      bucket: "community",
      force: true,
    });
    const list = Array.isArray(existing) ? existing : [];

    const report: UserChatReport = {
      id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      reporterId: me.userId,
      reporterName: me.displayName,
      reportedUserId: input.reportedUserId,
      reportedUserName: input.reportedUserName,
      reason: sanitizeChatText(input.reason).slice(0, 120),
      messageSnippet: input.messageSnippet
        ? sanitizeChatText(input.messageSnippet).slice(0, 220)
        : threadEvidence[threadEvidence.length - 1]?.text,
      threadId: resolvedThreadId,
      evidenceTranscript: threadEvidence.length > 0 ? threadEvidence : undefined,
      createdAt: Date.now(),
      status: "open",
    };

    const nextReports = [report, ...list].slice(0, 200);
    const saved = await patchGistFilesSerialized(
      {
        [REPORTS_GIST_FILE]: { content: JSON.stringify(nextReports) },
      },
      { bucket: "community" }
    );
    if (saved) {
      cachedReports = nextReports;
      cachedReportsAt = Date.now();
    }
    return { ok: saved, error: saved ? undefined : "Failed archiving chat report." };
  });
}

export function getMyVisibleThreads(doc: UserChatNetworkDoc): UserChatThread[] {
  const me = getMyChatIdentity();
  const blocked = new Set([
    ...getLocalBlockedUserIds(),
    ...(doc.users[me.userId]?.blockedIds || []),
  ]);

  return Object.values(doc.threads || {})
    .filter((t) => {
      if (!t.participants?.includes(me.userId)) return false;
      const otherId = t.participants.find((id) => id !== me.userId);
      if (!otherId || blocked.has(otherId)) return false;
      return true;
    })
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function countUnreadUserMessages(doc: UserChatNetworkDoc): number {
  if (!isUserChatAllowed()) return 0;
  const me = getMyChatIdentity();
  const readMap = getThreadReadMap();
  const threads = getMyVisibleThreads(doc);
  let unread = 0;

  for (const t of threads) {
    const lastRead = readMap[t.id] || 0;
    if (t.lastSenderId !== me.userId && (t.updatedAt || 0) > lastRead) {
      unread += 1;
    }
  }
  return unread;
}

async function lockCloudProfileForUnderage(): Promise<void> {
  try {
    const me = getMyChatIdentity();
    const res = await readCloudChatNetworkDoc(true);
    const doc = res.cloudDoc;
    const prev = doc.users[me.userId] || {
      userId: me.userId,
      displayName: me.displayName,
      username: me.username,
      mascot: me.mascot,
      dmPolicy: "off" as DmPrivacyPolicy,
      buddies: [],
      blockedIds: [],
      lastActiveAt: Date.now(),
    };
    doc.users[me.userId] = {
      ...prev,
      dmPolicy: "off",
      underageRemoved: true,
      lastActiveAt: Date.now(),
    };
    await writeCloudChatNetworkDoc(doc);
  } catch {
    // local lockout is already active
  }
}

/**
 * 1-Tap safe emoji reaction on a chat message (stored cleanly in local device logs).
 */
export async function toggleMessageReaction(input: {
  threadId: string;
  messageId: string;
  emoji: string;
}): Promise<{ ok: boolean; doc?: UserChatNetworkDoc }> {
  if (!isUserChatAllowed()) return { ok: false };
  if (!SAFE_QUICK_REACTIONS.includes(input.emoji)) return { ok: false };

  const localLogs = await ensureLocalLogsHydrated();
  const thread = localLogs.threads[input.threadId];
  if (!thread) return { ok: false };

  const me = getMyChatIdentity();
  if (!thread.participants.includes(me.userId)) return { ok: false };

  const msg = thread.messages.find((m) => m.id === input.messageId);
  if (!msg) return { ok: false };

  const nextReactions: Record<string, string[]> = { ...(msg.reactions || {}) };
  const usersForEmoji = new Set(nextReactions[input.emoji] || []);
  if (usersForEmoji.has(me.userId)) {
    usersForEmoji.delete(me.userId);
  } else {
    usersForEmoji.add(me.userId);
  }
  if (usersForEmoji.size === 0) {
    delete nextReactions[input.emoji];
  } else {
    nextReactions[input.emoji] = Array.from(usersForEmoji);
  }
  msg.reactions = nextReactions;
  persistLocalLogs(localLogs);

  if (cachedDoc) {
    cachedDoc = {
      ...cachedDoc,
      threads: { ...cachedDoc.threads, [input.threadId]: thread },
    };
  }
  window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));
  return { ok: true, doc: cachedDoc || undefined };
}

// ─── ADMIN & MODERATOR INBOX: REPORTED CHATS & RESTORATION ───────────────────

let cachedReports: UserChatReport[] = [];
let cachedReportsAt = 0;

export async function fetchChatReportsForAdmin(
  force = false
): Promise<UserChatReport[]> {
  if (!isCurrentUserAdmin() && !isCurrentUserModerator()) return [];
  if (!isGistConfigured()) return cachedReports;

  const now = Date.now();
  if (!force && cachedReports.length > 0 && now - cachedReportsAt < 12_000) {
    return cachedReports;
  }

  const parsed = await readGistJsonFile<UserChatReport[]>(REPORTS_GIST_FILE, [], {
    bucket: "community",
    force,
    maxAgeMs: force ? 0 : 12_000,
  });

  const list: UserChatReport[] = Array.isArray(parsed)
    ? [...parsed].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    : [];
  cachedReports = list;
  cachedReportsAt = now;
  return list;
}

export async function updateChatReportStatus(
  reportId: string,
  status: "open" | "reviewed"
): Promise<boolean> {
  if (!isCurrentUserAdmin() && !isCurrentUserModerator()) return false;
  return runSerializedGistTransaction(async () => {
    const list = await fetchChatReportsForAdmin(true);
    const next = list.map((r) => (r.id === reportId ? { ...r, status } : r));
    const saved = await patchGistFilesSerialized(
      {
        [REPORTS_GIST_FILE]: { content: JSON.stringify(next) },
      },
      { bucket: "community" }
    );
    if (saved) {
      cachedReports = next;
      cachedReportsAt = Date.now();
      window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));
    }
    return saved;
  });
}

/**
 * Admin / Moderator action: Bans (or Admin-restores) a user in `user_chats_network.json`.
 */
export async function adminSetUserChatBanned(input: {
  targetUserId: string;
  targetUserName?: string;
  banned: boolean;
  purgeThreadId?: string;
  resolveReportId?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const isAdmin = isCurrentUserAdmin();
  if (!isAdmin && !isCurrentUserModerator()) {
    return { ok: false, error: "Admin or Moderator permissions required." };
  }
  if (!isAdmin && !input.banned) {
    return { ok: false, error: "Only the Admin can restore removed Chat access." };
  }

  return runSerializedGistTransaction(async () => {
    const cloud = await readCloudChatNetworkDoc(true);
    const doc = cloud.cloudDoc;
    const now = Date.now();
    const existing = doc.users[input.targetUserId] || {
      userId: input.targetUserId,
      displayName: input.targetUserName || "Member",
      mascot: "🐰",
      dmPolicy: "everyone" as DmPrivacyPolicy,
      buddies: [],
      blockedIds: [],
      lastActiveAt: now,
    };

    doc.users[input.targetUserId] = {
      ...existing,
      chatBanned: input.banned,
      underageRemoved: input.banned ? existing.underageRemoved : false,
      dmPolicy: input.banned
        ? "off"
        : existing.dmPolicy === "off"
          ? "everyone"
          : existing.dmPolicy,
      lastActiveAt: now,
    };

    if (!input.banned && doc.deletedIds?.length) {
      doc.deletedIds = doc.deletedIds.filter((id) => id !== input.targetUserId);
    }

    const saved = await writeCloudChatNetworkDoc(doc);
    if (!saved) {
      return { ok: false, error: "Could not update user chat status." };
    }

    if (input.resolveReportId) {
      await updateChatReportStatus(input.resolveReportId, "reviewed");
    } else {
      window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));
    }
    return { ok: true };
  });
}

/**
 * Admin Restore Helper: Finds any matching user entries by userId OR displayName in
 * `user_chats_network.json` and clears `underageRemoved`, `chatBanned`, and `dmPolicy: "off"`.
 */
export async function adminRestoreUserChatInNetwork(
  targetDisplayName: string,
  targetUserId?: string
): Promise<boolean> {
  if (!isCurrentUserAdmin()) return false;
  const targetNorm = normalizeGovernanceKey(targetDisplayName);

  return runSerializedGistTransaction(async () => {
    const cloud = await readCloudChatNetworkDoc(true);
    const doc = cloud.cloudDoc;
    let touched = false;

    for (const [uid, prof] of Object.entries(doc.users || {})) {
      const matches =
        (targetUserId && uid === targetUserId) ||
        (targetNorm &&
          (normalizeGovernanceKey(prof.displayName) === targetNorm ||
            normalizeGovernanceKey(prof.username) === targetNorm));
      if (matches) {
        doc.users[uid] = {
          ...prof,
          underageRemoved: false,
          chatBanned: false,
          dmPolicy: prof.dmPolicy === "off" ? "everyone" : prof.dmPolicy,
          lastActiveAt: Date.now(),
        };
        touched = true;
      }
    }

    if (targetUserId && doc.deletedIds?.includes(targetUserId)) {
      doc.deletedIds = doc.deletedIds.filter((id) => id !== targetUserId);
      touched = true;
    }

    if (!touched) return true;
    const saved = await writeCloudChatNetworkDoc(doc);
    if (saved) {
      cachedDoc = null;
      window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));
    }
    return saved;
  });
}

// ─── UNIFIED GLOBAL USER DATABASE DIRECTORY (DEDUPLICATED + ADMIN CLEANUP) ───

let cachedGlobalDirectory: NetworkUserProfile[] = [];
let cachedGlobalDirectoryAt = 0;

function normalizeMatchKey(raw?: string): string {
  return String(raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "")
    .trim();
}

function canonicalNameGroupKey(raw?: string): string {
  return String(raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function sourcePriorityScore(u: NetworkUserProfile): number {
  let score = 0;
  if (u.userId.startsWith("web_")) score += 50;
  if (u.source === "messenger") score += 35;
  if (u.source === "web") score += 30;
  if (u.source === "movie_club") score += 20;
  if (u.mascot && u.mascot !== "🐰" && u.mascot !== "🎬") score += 15;
  if (u.bio || u.watchLaterNote) score += 10;
  return score;
}

function mergeProfilePair(
  a: NetworkUserProfile,
  b: NetworkUserProfile
): NetworkUserProfile {
  const scoreA = sourcePriorityScore(a);
  const scoreB = sourcePriorityScore(b);
  const primary =
    scoreA > scoreB || (scoreA === scoreB && (a.lastActiveAt || 0) >= (b.lastActiveAt || 0))
      ? a
      : b;
  const secondary = primary === a ? b : a;

  const isCustomMascot = (m?: string) =>
    Boolean(m && m !== "🐰" && m !== "🎬" && m !== "🚫");
  const chosenMascot = isCustomMascot(primary.mascot)
    ? primary.mascot
    : isCustomMascot(secondary.mascot)
      ? secondary.mascot
      : primary.mascot || secondary.mascot || "🐰";

  const mergedAliases = Array.from(
    new Set(
      [
        ...(primary.aliases || []),
        ...(secondary.aliases || []),
        primary.displayName,
        secondary.displayName,
        primary.username || "",
        secondary.username || "",
      ].filter(Boolean)
    )
  );

  const mergedIds = Array.from(
    new Set(
      [
        primary.userId,
        secondary.userId,
        ...(primary.mergedIds || []),
        ...(secondary.mergedIds || []),
      ].filter(Boolean)
    )
  );

  const mergedSources = Array.from(
    new Set(
      [
        ...(primary.sources || []),
        ...(secondary.sources || []),
        primary.source || "",
        secondary.source || "",
      ].filter(Boolean)
    )
  );

  return {
    ...secondary,
    ...primary,
    userId: primary.userId,
    displayName: primary.displayName || secondary.displayName,
    username: primary.username || secondary.username,
    mascot: chosenMascot,
    bio: primary.bio || secondary.bio,
    watchLaterNote: primary.watchLaterNote || secondary.watchLaterNote,
    platformLabel: primary.platformLabel || secondary.platformLabel,
    lastActiveAt: Math.max(primary.lastActiveAt || 0, secondary.lastActiveAt || 0),
    aliases: mergedAliases,
    mergedIds,
    sources: mergedSources,
  };
}

export async function fetchGlobalUserDirectory(options?: {
  force?: boolean;
  existingDoc?: UserChatNetworkDoc;
}): Promise<NetworkUserProfile[]> {
  if (!isUserChatAllowed()) return [];

  const now = Date.now();
  if (
    !options?.force &&
    cachedGlobalDirectory.length > 0 &&
    now - cachedGlobalDirectoryAt < 25_000
  ) {
    return cachedGlobalDirectory;
  }

  const baseDoc =
    options?.existingDoc ||
    (await fetchUserChatNetwork({ force: Boolean(options?.force) })).doc;
  const deletedSet = new Set<string>(baseDoc.deletedIds || []);
  const byId = new Map<string, NetworkUserProfile>();

  const upsert = (candidate: NetworkUserProfile) => {
    if (!candidate.userId || !candidate.displayName) return;
    if (candidate.underageRemoved || candidate.chatBanned) return;
    if (deletedSet.has(candidate.userId)) return;

    const normalizedCandidate: NetworkUserProfile = {
      ...candidate,
      mergedIds: [candidate.userId],
      sources: candidate.source ? [candidate.source] : [],
      aliases: Array.from(
        new Set(
          [
            ...(candidate.aliases || []),
            candidate.displayName,
            candidate.username || "",
          ].filter(Boolean)
        )
      ),
    };

    const prev = byId.get(candidate.userId);
    if (!prev) byId.set(candidate.userId, normalizedCandidate);
    else byId.set(candidate.userId, mergeProfilePair(prev, normalizedCandidate));
  };

  for (const u of Object.values(baseDoc.users || {})) {
    if (u && u.userId) upsert({ ...u, source: u.source || "messenger" });
  }

  const [webUsers, commRaw, refRaw, trialsRaw, reqRaw] = await Promise.all([
    fetchPublicWebDirectoryUsers(Boolean(options?.force)).catch(() => []),
    readGistJsonFile<any>("community_profiles.json", null, {
      bucket: "community",
      force: Boolean(options?.force),
      maxAgeMs: 25_000,
    }).catch(() => null),
    readGistJsonFile<any>("referrals.json", null, {
      force: Boolean(options?.force),
      maxAgeMs: 25_000,
    }).catch(() => null),
    readGistJsonFile<any>("trial_devices.json", [], {
      force: Boolean(options?.force),
      maxAgeMs: 25_000,
    }).catch(() => []),
    readGistJsonFile<any>("activation_requests.json", [], {
      force: Boolean(options?.force),
      maxAgeMs: 25_000,
    }).catch(() => []),
  ]);

  for (const wu of webUsers) {
    upsert({
      userId: wu.userId,
      displayName: wu.username,
      username: wu.username,
      aliases: [wu.username, wu.userId],
      mascot: "🐰",
      dmPolicy: "everyone",
      buddies: [],
      blockedIds: [],
      lastActiveAt: wu.lastSeenAt || now,
      platformLabel: wu.platformLabel,
      source: "web",
    });
  }

  const commList = Array.isArray(commRaw)
    ? commRaw
    : commRaw?.profiles && typeof commRaw.profiles === "object"
      ? Object.values(commRaw.profiles)
      : [];
  for (const p of commList as any[]) {
    const pid = String(p?.publicId || p?.id || p?.authorId || "").trim();
    const handle = String(p?.handle || p?.publicHandle || p?.name || "").trim();
    if (!pid || !handle) continue;
    upsert({
      userId: pid,
      displayName: handle,
      username: handle,
      mascot: String(p?.mascot || "🎬"),
      dmPolicy: "everyone",
      buddies: [],
      blockedIds: [],
      lastActiveAt: Number(p?.updatedAt || p?.lastActiveAt || 0) || now - 3600_000,
      bio: typeof p?.bio === "string" ? p.bio : undefined,
      source: "movie_club",
    });
  }

  for (const p of Object.values((refRaw?.profiles || {}) as Record<string, any>)) {
    const devId = String(p?.deviceId || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 28);
    const name = String(p?.name || "").trim();
    if (!devId || !name) continue;
    const userId = p?.webUsername
      ? `web_${String(p.webUsername).toLowerCase().replace(/[^a-z0-9._-]/g, "")}`
      : `usr_${devId}`;
    upsert({
      userId,
      displayName: name,
      username: String(p?.webUsername || name),
      aliases: [name, String(p?.webUsername || ""), p?.isAdminAccount ? "admin" : ""].filter(Boolean),
      mascot: p?.isAdminAccount ? "👑" : "🐰",
      dmPolicy: "everyone",
      buddies: [],
      blockedIds: [],
      lastActiveAt: Number(p?.lastSyncedAt || p?.createdAt || 0) || now - 7200_000,
      platformLabel: typeof p?.platformLabel === "string" ? p.platformLabel : "Android APK",
      source: "member",
    });
  }

  for (const rawList of [trialsRaw, reqRaw]) {
    const arr: any[] = Array.isArray(rawList)
      ? rawList
      : Array.isArray(rawList?.records)
        ? rawList.records
        : Array.isArray(rawList?.threads)
          ? rawList.threads
          : [];
    for (const item of arr) {
      const devId = String(item?.deviceId || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 28);
      const name = String(item?.name || item?.requesterName || "").trim();
      const ageVal = Number(item?.age || 0);
      if (ageVal > 0 && ageVal < 16) continue;
      if (!devId || !name) continue;
      upsert({
        userId: `usr_${devId}`,
        displayName: name,
        username: name,
        mascot: "🐰",
        dmPolicy: "everyone",
        buddies: [],
        blockedIds: [],
        lastActiveAt:
          Number(item?.updatedAt || item?.lastSeenAt || item?.startedAt || 0) || now - 86400_000,
        platformLabel: "App Member",
        source: "member",
      });
    }
  }

  const byCanonicalName = new Map<string, NetworkUserProfile>();
  for (const prof of byId.values()) {
    const groupKey = canonicalNameGroupKey(prof.username || prof.displayName) || prof.userId;
    const existing = byCanonicalName.get(groupKey);
    if (!existing) byCanonicalName.set(groupKey, prof);
    else byCanonicalName.set(groupKey, mergeProfilePair(existing, prof));
  }

  const list = Array.from(byCanonicalName.values());
  cachedGlobalDirectory = list;
  cachedGlobalDirectoryAt = now;
  return list;
}

export function searchDirectoryUsers(
  directory: NetworkUserProfile[],
  rawQuery: string,
  myUserId: string,
  blockedSet: Set<string>,
  myBuddiesSet: Set<string>
): NetworkUserProfile[] {
  const q = rawQuery.trim().toLowerCase();
  const qNorm = normalizeMatchKey(rawQuery);
  const myNameGroup = canonicalNameGroupKey(getMyChatIdentity().displayName);

  return directory
    .filter((u) => {
      if (!u.userId || u.userId === myUserId) return false;
      if (u.mergedIds?.includes(myUserId)) return false;
      if (
        myNameGroup &&
        canonicalNameGroupKey(u.displayName) === myNameGroup &&
        u.userId === myUserId
      ) {
        return false;
      }
      if (u.underageRemoved || u.chatBanned) return false;
      if (blockedSet.has(u.userId)) return false;
      if (!q) return true;

      const haystack = [
        u.displayName,
        u.username || "",
        u.userId,
        ...(u.mergedIds || []),
        ...(u.aliases || []),
        u.watchLaterNote || "",
        u.bio || "",
      ]
        .join(" ")
        .toLowerCase();

      if (haystack.includes(q)) return true;
      if (qNorm && normalizeMatchKey(haystack).includes(qNorm)) return true;
      return false;
    })
    .sort((a, b) => {
      if (q) {
        const aExact =
          a.displayName.toLowerCase() === q || (a.username || "").toLowerCase() === q
            ? 2
            : a.displayName.toLowerCase().startsWith(q) ||
                (a.username || "").toLowerCase().startsWith(q)
              ? 1
              : 0;
        const bExact =
          b.displayName.toLowerCase() === q || (b.username || "").toLowerCase() === q
            ? 2
            : b.displayName.toLowerCase().startsWith(q) ||
                (b.username || "").toLowerCase().startsWith(q)
              ? 1
              : 0;
        if (bExact !== aExact) return bExact - aExact;
      }

      const aBuddy = myBuddiesSet.has(a.userId) ? 1 : 0;
      const bBuddy = myBuddiesSet.has(b.userId) ? 1 : 0;
      if (bBuddy !== aBuddy) return bBuddy - aBuddy;
      return (b.lastActiveAt || 0) - (a.lastActiveAt || 0);
    });
}

// ─── ADMIN ACCOUNT MANAGER & REDUNDANT ACCOUNT DELETION ENGINE ───────────────

export type AdminAccountSourceKind =
  | "web"
  | "messenger"
  | "movie_club"
  | "referral"
  | "trial"
  | "activation";

export interface AdminRawAccountRecord {
  recordKey: string;
  userId: string;
  rawId: string;
  displayName: string;
  canonicalGroup: string;
  mascot: string;
  sourceKind: AdminAccountSourceKind;
  sourceFile: string;
  platformLabel: string;
  lastActiveAt: number;
  isDuplicate: boolean;
  duplicateCount: number;
  isPrimaryInGroup: boolean;
  detailNote?: string;
}

function adminRecordRank(r: AdminRawAccountRecord): number {
  let score = 0;
  if (r.sourceKind === "web") score += 60;
  if (r.sourceKind === "messenger") score += 45;
  if (r.sourceKind === "movie_club") score += 35;
  if (r.sourceKind === "referral") score += 25;
  if (r.sourceKind === "trial") score += 15;
  if (r.sourceKind === "activation") score += 10;
  if (r.mascot && r.mascot !== "🐰" && r.mascot !== "🎬") score += 12;
  return score;
}

export async function fetchAllRawAccountsForAdmin(
  force = true
): Promise<{ ok: boolean; records: AdminRawAccountRecord[]; error?: string }> {
  if (!isCurrentUserAdmin()) {
    return { ok: false, records: [], error: "Admin access required." };
  }
  if (!isGistConfigured()) {
    return { ok: false, records: [], error: "GitHub Gist credentials missing." };
  }

  const rawList: Omit<
    AdminRawAccountRecord,
    "isDuplicate" | "duplicateCount" | "isPrimaryInGroup"
  >[] = [];
  const now = Date.now();

  const [webUsers, netRes, commRaw, refRaw, trialsRaw, reqRaw] = await Promise.all([
    fetchPublicWebDirectoryUsers(force).catch(() => []),
    readCloudChatNetworkDoc(force).catch(() => ({ ok: false, cloudDoc: emptyNetworkDoc() })),
    readGistJsonFile<any>("community_profiles.json", null, {
      bucket: "community",
      force,
    }).catch(() => null),
    readGistJsonFile<any>("referrals.json", null, { force }).catch(() => null),
    readGistJsonFile<any>("trial_devices.json", [], { force }).catch(() => []),
    readGistJsonFile<any>("activation_requests.json", [], { force }).catch(() => []),
  ]);

  const deletedSet = new Set<string>(netRes.cloudDoc.deletedIds || []);

  for (const wu of webUsers) {
    rawList.push({
      recordKey: `web:${wu.userId}`,
      userId: wu.userId,
      rawId: wu.username.toLowerCase(),
      displayName: wu.username,
      canonicalGroup: canonicalNameGroupKey(wu.username) || wu.userId,
      mascot: "🌐",
      sourceKind: "web",
      sourceFile: "web_users_vault.json",
      platformLabel: wu.platformLabel || "Web Browser",
      lastActiveAt: wu.lastSeenAt || now,
      detailNote: "Encrypted Web Login Account",
    });
  }

  for (const u of Object.values(netRes.cloudDoc.users || {})) {
    if (!u?.userId) continue;
    rawList.push({
      recordKey: `msg:${u.userId}`,
      userId: u.userId,
      rawId: u.userId,
      displayName: u.displayName || "Member",
      canonicalGroup: canonicalNameGroupKey(u.username || u.displayName) || u.userId,
      mascot: u.mascot || "🐰",
      sourceKind: "messenger",
      sourceFile: CHAT_GIST_FILE,
      platformLabel: u.platformLabel || "Rabbit Messenger",
      lastActiveAt: u.lastActiveAt || 0,
      detailNote: u.underageRemoved
        ? "Underage Chat Removed"
        : u.chatBanned
          ? "Chat Banned"
          : u.bio || "Messenger Profile",
    });
  }

  const commEntries: [string, any][] =
    commRaw?.profiles && typeof commRaw.profiles === "object"
      ? Object.entries(commRaw.profiles)
      : Array.isArray(commRaw)
        ? commRaw.map((x: any, idx: number) => [String(x?.publicId || x?.id || idx), x])
        : [];
  for (const [k, p] of commEntries) {
    const pid = String(p?.publicId || p?.id || k || "").trim();
    const handle = String(p?.handle || p?.publicHandle || p?.name || "").trim();
    if (!pid || !handle || deletedSet.has(pid)) continue;
    rawList.push({
      recordKey: `club:community_profiles.json:${pid}`,
      userId: pid,
      rawId: k,
      displayName: handle,
      canonicalGroup: canonicalNameGroupKey(handle) || pid,
      mascot: String(p?.mascot || "🎬"),
      sourceKind: "movie_club",
      sourceFile: "community_profiles.json",
      platformLabel: "Movie Club",
      lastActiveAt: Number(p?.updatedAt || p?.lastActiveAt || 0),
      detailNote: p?.bio ? String(p.bio).slice(0, 60) : "Movie Club Public Profile",
    });
  }

  for (const [refCode, p] of Object.entries((refRaw?.profiles || {}) as Record<string, any>)) {
    const devId = String(p?.deviceId || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 28);
    const name = String(p?.name || "").trim();
    if (!name) continue;
    const uid = p?.webUsername
      ? `web_${String(p.webUsername).toLowerCase().replace(/[^a-z0-9._-]/g, "")}`
      : `usr_${devId || refCode}`;
    if (deletedSet.has(uid)) continue;
    const refCount = (refRaw?.referrals || []).filter(
      (r: any) => String(r?.referrerCode || "").toUpperCase() === refCode.toUpperCase()
    ).length;
    rawList.push({
      recordKey: `ref:${refCode}`,
      userId: uid,
      rawId: refCode,
      displayName: name,
      canonicalGroup: canonicalNameGroupKey(name) || uid,
      mascot: p?.isAdminAccount ? "👑" : "🐰",
      sourceKind: "referral",
      sourceFile: "referrals.json",
      platformLabel: p?.platformLabel || "Referral Profile",
      lastActiveAt: Number(p?.lastSyncedAt || p?.createdAt || 0),
      detailNote: `Code: ${refCode} • ${refCount} referral(s)`,
    });
  }

  for (const [fn, kind, parsed] of [
    ["trial_devices.json", "trial" as const, trialsRaw],
    ["activation_requests.json", "activation" as const, reqRaw],
  ] as const) {
    const arr: any[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.records)
        ? parsed.records
        : Array.isArray(parsed?.threads)
          ? parsed.threads
          : [];
    for (let idx = 0; idx < arr.length; idx++) {
      const item = arr[idx];
      const devId = String(item?.deviceId || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 28);
      const name = String(item?.name || item?.requesterName || "").trim();
      if (!devId || !name) continue;
      const uid = `usr_${devId}`;
      if (deletedSet.has(uid)) continue;
      rawList.push({
        recordKey: `${kind}:${item?.id || item?.recordId || devId}:${idx}`,
        userId: uid,
        rawId: String(item?.id || item?.recordId || devId),
        displayName: name,
        canonicalGroup: canonicalNameGroupKey(name) || uid,
        mascot: "🐰",
        sourceKind: kind,
        sourceFile: fn,
        platformLabel: kind === "trial" ? "Trial Device" : "Activation Request",
        lastActiveAt: Number(
          item?.updatedAt || item?.lastSeenAt || item?.startedAt || item?.requestedAt || 0
        ),
        detailNote: `Device: ${devId.slice(0, 14)}${item?.age ? ` • Age ${item.age}` : ""}`,
      });
    }
  }

  const groups = new Map<string, typeof rawList>();
  for (const r of rawList) {
    const list = groups.get(r.canonicalGroup) || [];
    list.push(r);
    groups.set(r.canonicalGroup, list);
  }

  const finalRecords: AdminRawAccountRecord[] = [];
  for (const [, list] of groups.entries()) {
    const sorted = [...list].sort((a, b) => {
      const ra = adminRecordRank(a as AdminRawAccountRecord);
      const rb = adminRecordRank(b as AdminRawAccountRecord);
      if (rb !== ra) return rb - ra;
      return (b.lastActiveAt || 0) - (a.lastActiveAt || 0);
    });
    const dupCount = sorted.length;
    sorted.forEach((item, idx) => {
      finalRecords.push({
        ...item,
        isDuplicate: dupCount > 1,
        duplicateCount: dupCount,
        isPrimaryInGroup: idx === 0,
      });
    });
  }

  finalRecords.sort((a, b) => {
    if (a.isDuplicate !== b.isDuplicate) return a.isDuplicate ? -1 : 1;
    if (a.canonicalGroup !== b.canonicalGroup) {
      return a.canonicalGroup.localeCompare(b.canonicalGroup);
    }
    if (a.isPrimaryInGroup !== b.isPrimaryInGroup) return a.isPrimaryInGroup ? -1 : 1;
    return (b.lastActiveAt || 0) - (a.lastActiveAt || 0);
  });

  return { ok: true, records: finalRecords };
}

export async function adminDeleteAccountRecords(
  records: AdminRawAccountRecord[]
): Promise<{ ok: boolean; deletedCount: number; touchedFiles: string[]; error?: string }> {
  if (!isCurrentUserAdmin()) {
    return { ok: false, deletedCount: 0, touchedFiles: [], error: "Admin access required." };
  }
  if (!records || records.length === 0) {
    return { ok: true, deletedCount: 0, touchedFiles: [] };
  }
  if (!isGistConfigured()) {
    return { ok: false, deletedCount: 0, touchedFiles: [], error: "Gist credentials missing." };
  }

  const touchedFiles = new Set<string>();
  let deletedCount = 0;

  for (const wr of records.filter((r) => r.sourceKind === "web")) {
    const res = await adminDeleteWebAccountInApp(wr.rawId || wr.displayName);
    if (res.ok && res.deleted) {
      deletedCount++;
      touchedFiles.add("web_users_vault.json");
    }
  }

  return runSerializedGistTransaction(async () => {
    const idsToRemove = new Set(records.map((r) => r.userId).filter(Boolean));
    const netCloud = (await readCloudChatNetworkDoc(true)).cloudDoc;
    const tombstoneSet = new Set(netCloud.deletedIds || []);

    for (const uid of idsToRemove) {
      tombstoneSet.add(uid);
      if (netCloud.users[uid]) {
        delete netCloud.users[uid];
        if (records.some((r) => r.sourceKind === "messenger" && r.userId === uid)) {
          deletedCount++;
        }
      }
    }
    for (const u of Object.values(netCloud.users)) {
      if (u.buddies?.length) u.buddies = u.buddies.filter((id) => !idsToRemove.has(id));
      if (u.blockedIds?.length) u.blockedIds = u.blockedIds.filter((id) => !idsToRemove.has(id));
    }
    netCloud.relayQueue = (netCloud.relayQueue || []).filter(
      (e) => !idsToRemove.has(e.toUserId) && !idsToRemove.has(e.message.senderId)
    );
    netCloud.deletedIds = Array.from(tombstoneSet).slice(-1000);
    await writeCloudChatNetworkDoc(netCloud);
    touchedFiles.add(CHAT_GIST_FILE);

    const clubRecs = records.filter((r) => r.sourceKind === "movie_club");
    if (clubRecs.length > 0) {
      const parsed = await readGistJsonFile<any>("community_profiles.json", null, {
        bucket: "community",
        force: true,
      });
      if (Array.isArray(parsed)) {
        const userIds = new Set(clubRecs.map((x) => x.userId));
        const filtered = parsed.filter(
          (p: any) => !userIds.has(String(p?.publicId || p?.id || ""))
        );
        if (filtered.length !== parsed.length) {
          await patchGistFilesSerialized(
            { "community_profiles.json": { content: JSON.stringify(filtered) } },
            { bucket: "community" }
          );
          deletedCount += parsed.length - filtered.length;
          touchedFiles.add("community_profiles.json");
        }
      }
    }

    // Batch ALL Core Gist deletions (referrals.json + trial_devices.json + activation_requests.json) into ONE PATCH!
    const coreBatchFiles: Record<string, { content: string }> = {};
    const refRecs = records.filter((r) => r.sourceKind === "referral");
    if (refRecs.length > 0) {
      const refData = await readGistJsonFile<any>("referrals.json", null, { force: true });
      if (refData?.profiles) {
        let changed = false;
        for (const rr of refRecs) {
          const code = rr.rawId;
          const hasConfirmed = (refData.referrals || []).some(
            (e: any) =>
              String(e?.referrerCode || "").toUpperCase() === code.toUpperCase() &&
              e?.status === "confirmed_paid"
          );
          if (!hasConfirmed && refData.profiles?.[code]) {
            delete refData.profiles[code];
            changed = true;
            deletedCount++;
          }
        }
        if (changed) {
          refData.updatedAt = Date.now();
          coreBatchFiles["referrals.json"] = { content: JSON.stringify(refData) };
          touchedFiles.add("referrals.json");
        }
      }
    }

    for (const [fn, kind] of [
      ["trial_devices.json", "trial"] as const,
      ["activation_requests.json", "activation"] as const,
    ]) {
      const subRecs = records.filter((r) => r.sourceKind === kind);
      if (subRecs.length === 0) continue;
      const parsed = await readGistJsonFile<any>(fn, null, { force: true });
      if (!parsed) continue;
      const targetRawIds = new Set(subRecs.map((x) => x.rawId));
      const targetDevIds = new Set(
        subRecs.map((x) => x.userId.replace(/^usr_/, "")).filter(Boolean)
      );
      const shouldRemove = (item: any) => {
        const rid = String(item?.id || item?.recordId || "");
        const did = String(item?.deviceId || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 28);
        return (rid && targetRawIds.has(rid)) || (did && targetDevIds.has(did));
      };
      let removedHere = 0;
      if (Array.isArray(parsed)) {
        const next = parsed.filter((item) => {
          if (shouldRemove(item)) {
            removedHere++;
            return false;
          }
          return true;
        });
        if (removedHere > 0) {
          coreBatchFiles[fn] = { content: JSON.stringify(next) };
          touchedFiles.add(fn);
          deletedCount += removedHere;
        }
      }
    }

    if (Object.keys(coreBatchFiles).length > 0) {
      await patchGistFilesSerialized(coreBatchFiles);
    }

    cachedDoc = null;
    cachedGlobalDirectory = [];
    cachedGlobalDirectoryAt = 0;
    window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));

    return {
      ok: true,
      deletedCount: Math.max(deletedCount, records.length),
      touchedFiles: Array.from(touchedFiles),
    };
  });
}

export async function adminPurgeAllRedundantDuplicates(): Promise<{
  ok: boolean;
  removedCount: number;
  touchedFiles: string[];
  error?: string;
}> {
  const listed = await fetchAllRawAccountsForAdmin(true);
  if (!listed.ok) {
    return { ok: false, removedCount: 0, touchedFiles: [], error: listed.error };
  }
  const redundant = listed.records.filter((r) => r.isDuplicate && !r.isPrimaryInGroup);
  if (redundant.length === 0) {
    return { ok: true, removedCount: 0, touchedFiles: [] };
  }
  const res = await adminDeleteAccountRecords(redundant);
  return {
    ok: res.ok,
    removedCount: res.deletedCount,
    touchedFiles: res.touchedFiles,
    error: res.error,
  };
}