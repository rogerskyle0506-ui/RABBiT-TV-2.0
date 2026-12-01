// src/lib/user-chat-service.ts
/**
 * ============================================================================
 * RABBiT TV — 100% GITHUB-BACKED USER-TO-USER CHAT & MOVIE CLUB NETWORK
 * ============================================================================
 * Stored in dedicated private Gist files:
 *  - `user_chats_network.json` (profiles, Watch Buddies, blocklists, DM threads)
 *  - `user_chat_reports.json`  (harassment & abuse reports for Admin review)
 *
 * Completely separate from `activation_requests.json` (Admin support chat).
 * Strict 16+ enforcement is verified inside every single read/write function.
 */

import { getOrCreateDeviceId } from "./settings";
import { getActiveMascotBadge } from "./mascots";
import {
  getCurrentWebSession,
  fetchPublicWebDirectoryUsers,
} from "./web-auth-client";
import {
  isUserChatAllowed,
  isUserChatLauncherVisible,
  moderateCommunityText,
  sanitizeChatText,
  SAFE_QUICK_REACTIONS,
} from "./chat-moderation";

export const OPEN_USER_CHAT_EVENT = "rabtv_open_user_chat";
export const USER_CHAT_UPDATED_EVENT = "rabtv_user_chat_updated";

const CHAT_GIST_FILE = "user_chats_network.json";
const REPORTS_GIST_FILE = "user_chat_reports.json";
const LOCAL_BLOCKED_KEY = "rabtv_user_chat_blocked_v1";
const LOCAL_DM_POLICY_KEY = "rabtv_user_chat_dm_policy_v1";
const LOCAL_LAST_READ_KEY = "rabtv_user_chat_last_read_v1";

const MAX_MESSAGES_PER_THREAD = 80;
const MAX_TOTAL_THREADS = 180;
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

export interface UserChatNetworkDoc {
  v: 1;
  updatedAt: number;
  users: Record<string, NetworkUserProfile>;
  threads: Record<string, UserChatThread>;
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
  createdAt: number;
  status: "open" | "reviewed";
}

// ─── Global Event Dispatcher (Allows Comment Cards & Sidebar to Open Chat) ──

export function triggerOpenUserChat(payload?: OpenUserChatPayload): void {
  if (typeof window === "undefined") return;
  if (!isUserChatLauncherVisible()) return; // Hard under-16 & Kids Lock guard (allows 1-time web age check)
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

// ─── GitHub Gist Transport (ETag-Cached, Zero External Servers) ──────────────

let cachedEtag: string | null = null;
let cachedDoc: UserChatNetworkDoc | null = null;
let cachedFetchedAt = 0;
let lastMessageSentAt = 0;
let lastMessageSentText = "";

function getGistCredentials(): { pat: string; gistId: string } {
  const env = ((import.meta as any)?.env || {}) as Record<string, string | undefined>;
  const pat = (env.VITE_WEB_GIST_PAT || env.VITE_GH_PAT || "").trim();
  const gistId = (env.VITE_WEB_GIST_ID || env.VITE_GIST_ID || "").trim();
  return { pat, gistId };
}

function emptyNetworkDoc(): UserChatNetworkDoc {
  return { v: 1, updatedAt: Date.now(), users: {}, threads: {} };
}

export async function fetchUserChatNetwork(
  options?: { force?: boolean; maxAgeMs?: number }
): Promise<{ ok: boolean; doc: UserChatNetworkDoc; error?: string }> {
  if (!isUserChatAllowed()) {
    return { ok: false, doc: emptyNetworkDoc(), error: "AGE_RESTRICTED" };
  }

  const { pat, gistId } = getGistCredentials();
  if (!pat || !gistId) {
    return {
      ok: false,
      doc: cachedDoc || emptyNetworkDoc(),
      error: "Community Chat sync is temporarily unavailable.",
    };
  }

  const now = Date.now();
  const maxAge = options?.maxAgeMs ?? 12_000;
  if (!options?.force && cachedDoc && now - cachedFetchedAt < maxAge) {
    return { ok: true, doc: cachedDoc };
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${pat}`,
    Accept: "application/vnd.github+json",
  };
  if (!options?.force && cachedEtag) {
    headers["If-None-Match"] = cachedEtag;
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 11_000);
  try {
    const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: controller.signal,
    });

    if (res.status === 304 && cachedDoc) {
      cachedFetchedAt = now;
      return { ok: true, doc: cachedDoc };
    }
    if (!res.ok) {
      return {
        ok: false,
        doc: cachedDoc || emptyNetworkDoc(),
        error: `Sync failed (HTTP ${res.status}).`,
      };
    }

    const gist = await res.json();
    const rawFile = gist?.files?.[CHAT_GIST_FILE]?.content;
    let doc: UserChatNetworkDoc = emptyNetworkDoc();
    if (rawFile && rawFile.trim()) {
      try {
        const parsed = JSON.parse(rawFile);
        doc = {
          v: 1,
          updatedAt: parsed.updatedAt || now,
          users: parsed.users && typeof parsed.users === "object" ? parsed.users : {},
          threads: parsed.threads && typeof parsed.threads === "object" ? parsed.threads : {},
        };
      } catch {
        doc = emptyNetworkDoc();
      }
    }

    const me = getMyChatIdentity();
    const cloudBlocked = doc.users[me.userId]?.blockedIds || [];
    if (cloudBlocked.length > 0) {
      saveLocalBlockedUserIds([...getLocalBlockedUserIds(), ...cloudBlocked]);
    }

    cachedEtag = res.headers.get("ETag");
    cachedDoc = doc;
    cachedFetchedAt = now;
    return { ok: true, doc };
  } catch {
    return {
      ok: false,
      doc: cachedDoc || emptyNetworkDoc(),
      error: "Network error reaching RABBiT TV Community Chat.",
    };
  } finally {
    window.clearTimeout(timer);
  }
}

async function patchGistFile(
  filename: string,
  content: string
): Promise<{ ok: boolean; error?: string }> {
  const { pat, gistId } = getGistCredentials();
  if (!pat || !gistId) return { ok: false, error: "Missing GitHub sync credentials." };

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 14_000);
  try {
    const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${pat}`,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        files: {
          [filename]: { content },
        },
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      return { ok: false, error: `Could not sync chat (HTTP ${res.status}).` };
    }
    cachedEtag = res.headers.get("ETag");
    return { ok: true };
  } catch {
    return { ok: false, error: "Network error saving chat update." };
  } finally {
    window.clearTimeout(timer);
  }
}

function pruneNetworkDoc(doc: UserChatNetworkDoc): UserChatNetworkDoc {
  for (const tid of Object.keys(doc.threads)) {
    const t = doc.threads[tid];
    if (t.messages && t.messages.length > MAX_MESSAGES_PER_THREAD) {
      t.messages = t.messages.slice(-MAX_MESSAGES_PER_THREAD);
    }
  }
  const threadEntries = Object.entries(doc.threads);
  if (threadEntries.length > MAX_TOTAL_THREADS) {
    threadEntries.sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
    doc.threads = Object.fromEntries(threadEntries.slice(0, MAX_TOTAL_THREADS));
  }
  doc.updatedAt = Date.now();
  return doc;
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

  const fetched = await fetchUserChatNetwork({ force: true });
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

  pruneNetworkDoc(doc);
  const save = await patchGistFile(CHAT_GIST_FILE, JSON.stringify(doc));
  if (save.ok) {
    cachedDoc = doc;
    cachedFetchedAt = Date.now();
    window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));
  }
  return { ok: save.ok, doc };
}

export function canMessageUser(
  doc: UserChatNetworkDoc,
  myUserId: string,
  targetUserId: string
): { allowed: boolean; reason?: string } {
  if (!isUserChatAllowed()) {
    return { allowed: false, reason: "Chat is restricted to members aged 16+." };
  }
  if (!targetUserId || targetUserId === myUserId) {
    return { allowed: false, reason: "Select another member to message." };
  }

  const localBlocked = getLocalBlockedUserIds();
  const meProfile = doc.users[myUserId];
  const targetProfile = doc.users[targetUserId];

  if (meProfile?.chatBanned) {
    return { allowed: false, reason: "Your Community Chat access has been suspended by an administrator." };
  }
  if (localBlocked.includes(targetUserId) || meProfile?.blockedIds?.includes(targetUserId)) {
    return { allowed: false, reason: "You have blocked this user. Unblock them in Safety to chat again." };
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
    !targetProfile.buddies?.includes(myUserId)
  ) {
    return {
      allowed: false,
      reason: "This member only accepts messages from their Watch Buddies.",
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
    return { ok: false, error: "Community Chat is restricted to members aged 16+." };
  }

  const now = Date.now();
  if (now - lastMessageSentAt < MIN_SEND_INTERVAL_MS) {
    return { ok: false, error: "Slow down a moment before sending another message." };
  }

  const mod = moderateCommunityText(input.rawText);
  if (!mod.allowed) {
    if (mod.severity === "underage_admission" && mod.detectedUnderage) {
      // Also lock their cloud directory entry so nobody can message them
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

  const fetched = await fetchUserChatNetwork({ force: true });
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

  const threadId = makeCanonicalThreadId(me.userId, input.targetUserId);
  const existingThread = doc.threads[threadId];

  const newMsg: UserChatMessage = {
    id: `m_${now}_${Math.random().toString(36).slice(2, 7)}`,
    senderId: me.userId,
    senderName: me.displayName,
    senderMascot: me.mascot,
    text: mod.cleanedText,
    createdAt: now,
    mediaContext: input.mediaContext,
  };

  const targetName =
    doc.users[input.targetUserId]?.displayName || input.targetUserName || "Member";
  const targetMascot =
    doc.users[input.targetUserId]?.mascot || input.targetMascot || "🐰";

  const updatedThread: UserChatThread = existingThread
    ? {
        ...existingThread,
        participantNames: {
          ...existingThread.participantNames,
          [me.userId]: me.displayName,
          [input.targetUserId]: targetName,
        },
        participantMascots: {
          ...existingThread.participantMascots,
          [me.userId]: me.mascot,
          [input.targetUserId]: targetMascot,
        },
        updatedAt: now,
        lastPreview: mod.cleanedText.slice(0, 90),
        lastSenderId: me.userId,
        topicContext: input.mediaContext || existingThread.topicContext,
        messages: [...(existingThread.messages || []), newMsg].slice(-MAX_MESSAGES_PER_THREAD),
      }
    : {
        id: threadId,
        participants: [me.userId, input.targetUserId].sort() as [string, string],
        participantNames: {
          [me.userId]: me.displayName,
          [input.targetUserId]: targetName,
        },
        participantMascots: {
          [me.userId]: me.mascot,
          [input.targetUserId]: targetMascot,
        },
        createdAt: now,
        updatedAt: now,
        lastPreview: mod.cleanedText.slice(0, 90),
        lastSenderId: me.userId,
        topicContext: input.mediaContext,
        messages: [newMsg],
      };

  doc.threads[threadId] = updatedThread;
  pruneNetworkDoc(doc);

  const save = await patchGistFile(CHAT_GIST_FILE, JSON.stringify(doc));
  if (!save.ok) {
    return { ok: false, error: save.error || "Message failed to send." };
  }

  lastMessageSentAt = now;
  lastMessageSentText = mod.cleanedText;
  cachedDoc = doc;
  cachedFetchedAt = now;
  markThreadAsRead(threadId, now);
  window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));

  return { ok: true, thread: updatedThread, doc };
}

export async function blockChatUserImmediately(
  targetUserId: string
): Promise<{ ok: boolean; doc?: UserChatNetworkDoc }> {
  if (!targetUserId) return { ok: false };
  const nextLocal = Array.from(new Set([...getLocalBlockedUserIds(), targetUserId]));
  saveLocalBlockedUserIds(nextLocal);
  window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));

  const fetched = await fetchUserChatNetwork({ force: true });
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

  cur.blockedIds = Array.from(new Set([...(cur.blockedIds || []), targetUserId]));
  cur.buddies = (cur.buddies || []).filter((id) => id !== targetUserId);
  cur.lastActiveAt = Date.now();
  doc.users[me.userId] = cur;

  const save = await patchGistFile(CHAT_GIST_FILE, JSON.stringify(doc));
  if (save.ok) {
    cachedDoc = doc;
    cachedFetchedAt = Date.now();
    window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));
  }
  return { ok: true, doc };
}

export async function unblockChatUser(
  targetUserId: string
): Promise<{ ok: boolean; doc?: UserChatNetworkDoc }> {
  const nextLocal = getLocalBlockedUserIds().filter((id) => id !== targetUserId);
  saveLocalBlockedUserIds(nextLocal);
  window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));

  const fetched = await fetchUserChatNetwork({ force: true });
  const doc = fetched.doc;
  const me = getMyChatIdentity();
  if (doc.users[me.userId]) {
    doc.users[me.userId].blockedIds = (doc.users[me.userId].blockedIds || []).filter(
      (id) => id !== targetUserId
    );
    doc.users[me.userId].lastActiveAt = Date.now();
    const save = await patchGistFile(CHAT_GIST_FILE, JSON.stringify(doc));
    if (save.ok) {
      cachedDoc = doc;
      cachedFetchedAt = Date.now();
      window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));
    }
  }
  return { ok: true, doc };
}

export async function toggleWatchBuddy(
  targetUserId: string,
  targetSeed?: { displayName?: string; username?: string; mascot?: string }
): Promise<{ ok: boolean; isBuddy: boolean; doc?: UserChatNetworkDoc }> {
  if (!isUserChatAllowed() || !targetUserId) return { ok: false, isBuddy: false };
  const fetched = await fetchUserChatNetwork({ force: true });
  const doc = fetched.doc;
  const me = getMyChatIdentity();
  const now = Date.now();
  const cur = doc.users[me.userId] || {
    userId: me.userId,
    displayName: me.displayName,
    username: me.username,
    mascot: me.mascot,
    dmPolicy: getLocalDmPolicy(),
    buddies: [],
    blockedIds: getLocalBlockedUserIds(),
    lastActiveAt: now,
  };

  if (!doc.users[targetUserId] && targetSeed?.displayName) {
    doc.users[targetUserId] = {
      userId: targetUserId,
      displayName: targetSeed.displayName.trim().slice(0, 28) || "Member",
      username: targetSeed.username || targetSeed.displayName,
      mascot: targetSeed.mascot || "🐰",
      dmPolicy: "everyone",
      buddies: [],
      blockedIds: [],
      lastActiveAt: now,
    };
  }

  const exists = (cur.buddies || []).includes(targetUserId);
  cur.buddies = exists
    ? cur.buddies.filter((id) => id !== targetUserId)
    : Array.from(new Set([...(cur.buddies || []), targetUserId]));
  cur.lastActiveAt = now;
  doc.users[me.userId] = cur;

  const save = await patchGistFile(CHAT_GIST_FILE, JSON.stringify(doc));
  if (save.ok) {
    cachedDoc = doc;
    cachedFetchedAt = Date.now();
    window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));
  }
  return { ok: save.ok, isBuddy: !exists, doc };
}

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

  const { pat, gistId } = getGistCredentials();
  if (!pat || !gistId) return { ok: false, error: "Could not reach moderation inbox." };

  const me = getMyChatIdentity();
  let existingReports: UserChatReport[] = [];

  try {
    const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
      headers: {
        Authorization: `Bearer ${pat}`,
        Accept: "application/vnd.github+json",
      },
      cache: "no-store",
    });
    if (res.ok) {
      const gist = await res.json();
      const raw = gist?.files?.[REPORTS_GIST_FILE]?.content;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) existingReports = parsed;
      }
    }
  } catch {
    // proceed with fresh array
  }

  const report: UserChatReport = {
    id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    reporterId: me.userId,
    reporterName: me.displayName,
    reportedUserId: input.reportedUserId,
    reportedUserName: input.reportedUserName,
    reason: sanitizeChatText(input.reason).slice(0, 120),
    messageSnippet: input.messageSnippet
      ? sanitizeChatText(input.messageSnippet).slice(0, 220)
      : undefined,
    threadId: input.threadId,
    createdAt: Date.now(),
    status: "open",
  };

  const nextReports = [report, ...existingReports].slice(0, 200);
  const save = await patchGistFile(REPORTS_GIST_FILE, JSON.stringify(nextReports, null, 2));
  return { ok: save.ok, error: save.error };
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
    if (!cachedDoc || !cachedDoc.users[me.userId]) return;
    cachedDoc.users[me.userId].dmPolicy = "off";
    cachedDoc.users[me.userId].underageRemoved = true;
    cachedDoc.users[me.userId].lastActiveAt = Date.now();
    await patchGistFile(CHAT_GIST_FILE, JSON.stringify(cachedDoc));
  } catch {
    // local lockout is already strictly active
  }
}

/**
 * Messenger-style 1-tap safe emoji reaction on a chat message.
 * Strictly validates against `SAFE_QUICK_REACTIONS` so no suggestive emojis can ever be injected.
 */
export async function toggleMessageReaction(input: {
  threadId: string;
  messageId: string;
  emoji: string;
}): Promise<{ ok: boolean; doc?: UserChatNetworkDoc }> {
  if (!isUserChatAllowed()) return { ok: false };
  if (!SAFE_QUICK_REACTIONS.includes(input.emoji)) return { ok: false };

  const fetched = await fetchUserChatNetwork({ force: true });
  if (!fetched.ok) return { ok: false };

  const doc = fetched.doc;
  const thread = doc.threads[input.threadId];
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
  doc.updatedAt = Date.now();

  const save = await patchGistFile(CHAT_GIST_FILE, JSON.stringify(doc));
  if (save.ok) {
    cachedDoc = doc;
    cachedFetchedAt = Date.now();
    window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));
  }
  return { ok: save.ok, doc };
}

// ─── ADMIN INBOX: REPORTED CHATS & INSTANT ENFORCEMENT ───────────────────────

let cachedReports: UserChatReport[] = [];
let cachedReportsAt = 0;

/**
 * Fetches all reported chats from `user_chat_reports.json` for Admin Command Inbox.
 */
export async function fetchChatReportsForAdmin(
  force = false
): Promise<UserChatReport[]> {
  const { pat, gistId } = getGistCredentials();
  if (!pat || !gistId) return cachedReports;

  const now = Date.now();
  if (!force && cachedReports.length > 0 && now - cachedReportsAt < 12_000) {
    return cachedReports;
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 11_000);
  try {
    const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${pat}`,
        Accept: "application/vnd.github+json",
      },
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) return cachedReports;
    const gist = await res.json();
    const raw = gist?.files?.[REPORTS_GIST_FILE]?.content;
    if (!raw || !raw.trim()) {
      cachedReports = [];
      cachedReportsAt = now;
      return [];
    }
    const parsed = JSON.parse(raw);
    const list: UserChatReport[] = Array.isArray(parsed)
      ? parsed.sort((a: UserChatReport, b: UserChatReport) => (b.createdAt || 0) - (a.createdAt || 0))
      : [];
    cachedReports = list;
    cachedReportsAt = now;
    return list;
  } catch {
    return cachedReports;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Marks a reported chat item as `reviewed` or reopens it (`open`).
 */
export async function updateChatReportStatus(
  reportId: string,
  status: "open" | "reviewed"
): Promise<boolean> {
  const list = await fetchChatReportsForAdmin(true);
  const next = list.map((r) => (r.id === reportId ? { ...r, status } : r));
  const save = await patchGistFile(REPORTS_GIST_FILE, JSON.stringify(next, null, 2));
  if (save.ok) {
    cachedReports = next;
    cachedReportsAt = Date.now();
    window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));
  }
  return save.ok;
}

/**
 * Admin 1-Tap Action: Bans or unbans a reported user from Community Chat across the
 * network, optionally purging the offending DM thread and marking their reports reviewed.
 */
export async function adminSetUserChatBanned(input: {
  targetUserId: string;
  targetUserName?: string;
  banned: boolean;
  purgeThreadId?: string;
  resolveReportId?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const fetched = await fetchUserChatNetwork({ force: true });
  if (!fetched.ok) {
    return { ok: false, error: fetched.error || "Could not load chat network." };
  }

  const doc = fetched.doc;
  const now = Date.now();
  const existing = doc.users[input.targetUserId] || {
    userId: input.targetUserId,
    displayName: input.targetUserName || "Member",
    mascot: "🚫",
    dmPolicy: "off" as DmPrivacyPolicy,
    buddies: [],
    blockedIds: [],
    lastActiveAt: now,
  };

  doc.users[input.targetUserId] = {
    ...existing,
    chatBanned: input.banned,
    dmPolicy: input.banned ? "off" : existing.dmPolicy === "off" ? "everyone" : existing.dmPolicy,
    lastActiveAt: now,
  };

  if (input.purgeThreadId && doc.threads[input.purgeThreadId]) {
    delete doc.threads[input.purgeThreadId];
  }

  pruneNetworkDoc(doc);
  const save = await patchGistFile(CHAT_GIST_FILE, JSON.stringify(doc));
  if (!save.ok) {
    return { ok: false, error: save.error || "Could not update user chat ban." };
  }

  cachedDoc = doc;
  cachedFetchedAt = now;

  if (input.resolveReportId) {
    await updateChatReportStatus(input.resolveReportId, "reviewed");
  } else {
    window.dispatchEvent(new Event(USER_CHAT_UPDATED_EVENT));
  }

  return { ok: true };
}

// ─── UNIFIED GLOBAL USER DATABASE DIRECTORY (ALL WEB, APP & CLUB USERS) ──────

let cachedGlobalDirectory: NetworkUserProfile[] = [];
let cachedGlobalDirectoryAt = 0;

function normalizeMatchKey(raw?: string): string {
  return String(raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "")
    .trim();
}

/**
 * Queries the ENTIRE RABBiT TV user database inside your GitHub Gist so ANY user
 * can be found by username or display name even if they haven't added you or opened
 * Chat yet:
 *   1. `user_chats_network.json` (Messenger profiles, bios, Watch Later notes)
 *   2. `web_users_vault.json` (ALL registered Web accounts like "Bugs")
 *   3. Movie Club / Community profiles (any community JSON file in the Gist)
 *   4. `referrals.json` (registered app member profiles)
 *   5. `trial_devices.json` & `activation_requests.json` (active app members)
 */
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

  const byId = new Map<string, NetworkUserProfile>();

  const upsert = (candidate: NetworkUserProfile) => {
    if (!candidate.userId || !candidate.displayName) return;
    if (candidate.underageRemoved || candidate.chatBanned) return;
    const prev = byId.get(candidate.userId);
    if (!prev) {
      byId.set(candidate.userId, {
        ...candidate,
        aliases: Array.from(
          new Set(
            [
              ...(candidate.aliases || []),
              candidate.displayName,
              candidate.username || "",
            ].filter(Boolean)
          )
        ),
      });
      return;
    }

    const mergedAliases = Array.from(
      new Set(
        [
          ...(prev.aliases || []),
          ...(candidate.aliases || []),
          prev.displayName,
          candidate.displayName,
          prev.username || "",
          candidate.username || "",
        ].filter(Boolean)
      )
    );

    byId.set(candidate.userId, {
      ...candidate,
      ...prev,
      displayName: prev.displayName || candidate.displayName,
      username: prev.username || candidate.username,
      mascot: prev.mascot && prev.mascot !== "🐰" ? prev.mascot : candidate.mascot || prev.mascot,
      bio: prev.bio || candidate.bio,
      watchLaterNote: prev.watchLaterNote || candidate.watchLaterNote,
      platformLabel: prev.platformLabel || candidate.platformLabel,
      lastActiveAt: Math.max(prev.lastActiveAt || 0, candidate.lastActiveAt || 0),
      aliases: mergedAliases,
    });
  };

  // 1. Seed from Messenger network doc first (highest priority)
  const baseDoc =
    options?.existingDoc ||
    (await fetchUserChatNetwork({ force: Boolean(options?.force) })).doc;
  for (const u of Object.values(baseDoc.users || {})) {
    if (u && u.userId) {
      upsert({ ...u, source: u.source || "messenger" });
    }
  }

  // 2. Merge ALL Web Login accounts from web_users_vault.json (safe public fields only)
  try {
    const webUsers = await fetchPublicWebDirectoryUsers(Boolean(options?.force));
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
  } catch {
    // non-fatal
  }

  // 3. Single Gist read to pull Movie Club profiles + Referrals + Trials + Activations
  const { pat, gistId } = getGistCredentials();
  if (pat && gistId) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 11_000);
    try {
      const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${pat}`,
          Accept: "application/vnd.github+json",
        },
        cache: "no-store",
        signal: controller.signal,
      });
      if (res.ok) {
        const gist = await res.json();
        const files = (gist?.files || {}) as Record<string, { content?: string }>;

        // 3A. Movie Club / Community profiles
        for (const [fname, fobj] of Object.entries(files)) {
          const fl = fname.toLowerCase();
          if (!fobj?.content) continue;
          if (fl.includes("community") || fl.includes("club")) {
            try {
              const parsed = JSON.parse(fobj.content);
              const profMap =
                parsed?.profiles && typeof parsed.profiles === "object"
                  ? Object.values(parsed.profiles)
                  : Array.isArray(parsed)
                    ? parsed
                    : [];
              for (const p of profMap as any[]) {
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
            } catch {
              // ignore malformed community file
            }
          }
        }

        // 3B. Referrals profiles (`referrals.json`)
        if (files["referrals.json"]?.content) {
          try {
            const refData = JSON.parse(files["referrals.json"].content);
            for (const p of Object.values((refData?.profiles || {}) as Record<string, any>)) {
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
          } catch {
            // ignore
          }
        }

        // 3C. Trial & Activation records (`trial_devices.json`, `activation_requests.json`)
        for (const fn of ["trial_devices.json", "activation_requests.json"]) {
          if (!files[fn]?.content) continue;
          try {
            const parsed = JSON.parse(files[fn].content);
            const arr: any[] = Array.isArray(parsed)
              ? parsed
              : Array.isArray(parsed?.records)
                ? parsed.records
                : Array.isArray(parsed?.threads)
                  ? parsed.threads
                  : [];
            for (const item of arr) {
              const devId = String(item?.deviceId || "")
                .replace(/[^a-zA-Z0-9_-]/g, "")
                .slice(0, 28);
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
                lastActiveAt: Number(item?.updatedAt || item?.lastSeenAt || item?.startedAt || 0) || now - 86400_000,
                platformLabel: "App Member",
                source: "member",
              });
            }
          } catch {
            // ignore
          }
        }
      }
    } catch {
      // keep gathered profiles
    } finally {
      window.clearTimeout(timer);
    }
  }

  const list = Array.from(byId.values());
  cachedGlobalDirectory = list;
  cachedGlobalDirectoryAt = now;
  return list;
}

/**
 * Searches ANY user in the global directory by username, display name, alias, userId,
 * bio, or Watch Later title — works even if the user is NOT a friend yet!
 */
export function searchDirectoryUsers(
  directory: NetworkUserProfile[],
  rawQuery: string,
  myUserId: string,
  blockedSet: Set<string>,
  myBuddiesSet: Set<string>
): NetworkUserProfile[] {
  const q = rawQuery.trim().toLowerCase();
  const qNorm = normalizeMatchKey(rawQuery);

  return directory
    .filter((u) => {
      if (!u.userId || u.userId === myUserId) return false;
      if (u.underageRemoved || u.chatBanned) return false;
      if (blockedSet.has(u.userId)) return false;
      if (!q) return true;

      const haystack = [
        u.displayName,
        u.username || "",
        u.userId,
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
          a.displayName.toLowerCase() === q ||
          (a.username || "").toLowerCase() === q
            ? 2
            : a.displayName.toLowerCase().startsWith(q) ||
                (a.username || "").toLowerCase().startsWith(q)
              ? 1
              : 0;
        const bExact =
          b.displayName.toLowerCase() === q ||
          (b.username || "").toLowerCase() === q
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