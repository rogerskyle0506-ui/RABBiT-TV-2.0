// src/lib/activation-chat.ts
import {
  isGistConfigured,
  readGistJsonFile,
  patchGistFilesSerialized,
  runSerializedGistTransaction,
  generateSecureId,
} from "@/lib/gist-client";
import { sendPermanentActivationAlert } from "@/lib/report";
import {
  isWebAuthEnforced,
  promoteCurrentWebSessionToLifetime,
} from "@/lib/web-auth-client";

export const ACTIVATION_CHAT_UPDATED_EVENT = "rabtv_activation_chat_updated";
export const OPEN_ADMIN_UNIFIED_INBOX_EVENT = "rabtv_open_admin_unified_inbox";
export const OPEN_TRIAL_UPGRADE_CHAT_EVENT = "rabtv_open_trial_upgrade_chat";

export type AdminInboxTab = "chats" | "trials" | "bugs" | "referrals";
export type ChatThreadSource = "activation" | "trial_upgrade";

export interface ActivationChatMessage {
  id: string;
  sender: "user" | "admin";
  text: string;
  sentAt: string;
  deliveredKey?: string;
}

export interface ActivationRequestRecord {
  id: string;
  priority: "HIGH";
  source: ChatThreadSource;
  name: string;
  age: number;
  deviceId: string;
  hwFingerprint: string;
  note: string;
  requestedAt: string;
  updatedAt?: string;
  seenByAdmin?: boolean;
  unreadByAdmin?: boolean;
  closed?: boolean;
  messages?: ActivationChatMessage[];
}

const GIST_TIMEOUT_MS = 9000;
const MAX_CHAT_THREADS = 80;
const MAX_CHAT_MESSAGES_PER_THREAD = 50;

export function sanitizeChatText(raw: string, maxLen = 280): string {
  return String(raw || "")
    .replace(/[\u200B-\u200D\uFEFF\x00-\x1F\x7F<>]/g, "")
    .trim()
    .slice(0, maxLen);
}

export function triggerOpenAdminUnifiedInbox(
  tab: AdminInboxTab = "chats",
  threadId?: string
): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(OPEN_ADMIN_UNIFIED_INBOX_EVENT, {
      detail: { tab, threadId },
    })
  );
}

export function triggerOpenTrialUpgradeChat(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OPEN_TRIAL_UPGRADE_CHAT_EVENT));
}

export function normalizeActivationThread(
  raw: any
): ActivationRequestRecord | null {
  if (!raw || typeof raw !== "object" || !raw.id) return null;
  const requestedAt =
    typeof raw.requestedAt === "string" && raw.requestedAt
      ? raw.requestedAt
      : new Date().toISOString();
  const baseNote = sanitizeChatText(String(raw.note || ""), 240);

  let messages: ActivationChatMessage[] = Array.isArray(raw.messages)
    ? raw.messages
        .filter(
          (m: any) => m && typeof m === "object" && typeof m.text === "string"
        )
        .map((m: any) => ({
          id: String(m.id || generateSecureId("msg", 4)),
          sender: m.sender === "admin" ? "admin" : "user",
          text: sanitizeChatText(m.text, 280),
          sentAt:
            typeof m.sentAt === "string" && m.sentAt ? m.sentAt : requestedAt,
          deliveredKey:
            typeof m.deliveredKey === "string" && m.deliveredKey.trim()
              ? sanitizeChatText(m.deliveredKey, 32)
              : undefined,
        }))
        .slice(-MAX_CHAT_MESSAGES_PER_THREAD)
    : [];

  if (messages.length === 0 && baseNote) {
    messages = [
      {
        id: `${raw.id}-init`,
        sender: "user",
        text: baseNote,
        sentAt: requestedAt,
      },
    ];
  }

  return {
    id: String(raw.id),
    priority: "HIGH",
    source: raw.source === "trial_upgrade" ? "trial_upgrade" : "activation",
    name: sanitizeChatText(String(raw.name || "Guest"), 30) || "Guest",
    age: Number(raw.age) || 0,
    deviceId: sanitizeChatText(String(raw.deviceId || ""), 48),
    hwFingerprint: sanitizeChatText(String(raw.hwFingerprint || ""), 32),
    note: baseNote || messages[messages.length - 1]?.text || "",
    requestedAt,
    updatedAt:
      typeof raw.updatedAt === "string" && raw.updatedAt
        ? raw.updatedAt
        : messages[messages.length - 1]?.sentAt || requestedAt,
    seenByAdmin: Boolean(raw.seenByAdmin),
    unreadByAdmin:
      typeof raw.unreadByAdmin === "boolean"
        ? raw.unreadByAdmin
        : !raw.seenByAdmin,
    closed: Boolean(raw.closed),
    messages,
  };
}

export async function fetchActivationThreads(options?: {
  force?: boolean;
  maxAgeMs?: number;
}): Promise<ActivationRequestRecord[]> {
  if (!isGistConfigured()) return [];
  const raw = await readGistJsonFile<unknown[]>("activation_requests.json", [], {
    force: options?.force ?? false,
    maxAgeMs: options?.maxAgeMs ?? 5000,
    timeoutMs: GIST_TIMEOUT_MS,
  });
  if (!Array.isArray(raw)) return [];
  return raw
    .map(normalizeActivationThread)
    .filter((r): r is ActivationRequestRecord => Boolean(r))
    .sort((a, b) => {
      const ta = Date.parse(a.updatedAt || a.requestedAt) || 0;
      const tb = Date.parse(b.updatedAt || b.requestedAt) || 0;
      return tb - ta;
    });
}

export function findMyActivationThread(
  threads: ActivationRequestRecord[],
  deviceId: string,
  hwFingerprint = ""
): ActivationRequestRecord | null {
  const shortFp = hwFingerprint ? hwFingerprint.slice(0, 12) : "";
  return (
    threads.find(
      (t) =>
        (deviceId && t.deviceId === deviceId) ||
        (shortFp && t.hwFingerprint && t.hwFingerprint === shortFp)
    ) || null
  );
}

export function getLatestUserMessage(
  thread: ActivationRequestRecord
): ActivationChatMessage | null {
  const msgs = thread.messages || [];
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].sender === "user") return msgs[i];
  }
  return null;
}

export function getLatestAdminMessage(
  thread: ActivationRequestRecord
): ActivationChatMessage | null {
  const msgs = thread.messages || [];
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].sender === "admin") return msgs[i];
  }
  return null;
}

export function getLatestDeliveredKey(
  thread: ActivationRequestRecord | null
): string | null {
  if (!thread) return null;
  const msgs = thread.messages || [];
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].sender === "admin" && msgs[i].deliveredKey) {
      return msgs[i].deliveredKey || null;
    }
  }
  return null;
}

export function playCustomerReplyPing(): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(990, now + 0.14);
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 500);
  } catch {
    // ignore
  }
}

export async function sendUserActivationChatMessage(params: {
  name: string;
  age: number;
  messageText: string;
  deviceId: string;
  hwFingerprint?: string;
  source?: ChatThreadSource;
}): Promise<{
  ok: boolean;
  thread?: ActivationRequestRecord;
  errorMsg?: string;
}> {
  if (!isGistConfigured()) {
    return {
      ok: false,
      errorMsg:
        "⚠️ Direct admin chat is offline. Please use WhatsApp or Text below.",
    };
  }

  const cleanText = sanitizeChatText(params.messageText, 240);
  if (!cleanText) {
    return { ok: false, errorMsg: "⚠️ Type a message before sending." };
  }

  const cleanName = sanitizeChatText(params.name, 25) || "Member";
  const cleanAge = Number(params.age) || 0;
  const source: ChatThreadSource =
    params.source === "trial_upgrade" ? "trial_upgrade" : "activation";

  return runSerializedGistTransaction(async () => {
    try {
      const existing = await fetchActivationThreads({ force: true });
      const nowIso = new Date().toISOString();
      const shortFp = (params.hwFingerprint || "").slice(0, 12);

      const newMsg: ActivationChatMessage = {
        id: generateSecureId("umsg", 5),
        sender: "user",
        text: cleanText,
        sentAt: nowIso,
      };

      const existingIdx = existing.findIndex(
        (t) =>
          (t.deviceId && t.deviceId === params.deviceId) ||
          (shortFp && t.hwFingerprint && t.hwFingerprint === shortFp)
      );

      let updatedThread: ActivationRequestRecord;
      let nextList: ActivationRequestRecord[];

      if (existingIdx !== -1) {
        const prev = existing[existingIdx];
        const prevMsgs = Array.isArray(prev.messages) ? prev.messages : [];
        updatedThread = {
          ...prev,
          source,
          name: cleanName,
          age: cleanAge || prev.age,
          deviceId: params.deviceId,
          hwFingerprint: shortFp || prev.hwFingerprint,
          note: cleanText,
          updatedAt: nowIso,
          seenByAdmin: false,
          unreadByAdmin: true,
          closed: false,
          messages: [...prevMsgs, newMsg].slice(-MAX_CHAT_MESSAGES_PER_THREAD),
        };
        nextList = [
          updatedThread,
          ...existing.filter((_, i) => i !== existingIdx),
        ].slice(0, MAX_CHAT_THREADS);
      } else {
        updatedThread = {
          id: generateSecureId("req", 5),
          priority: "HIGH",
          source,
          name: cleanName,
          age: cleanAge,
          deviceId: params.deviceId,
          hwFingerprint: shortFp,
          note: cleanText,
          requestedAt: nowIso,
          updatedAt: nowIso,
          seenByAdmin: false,
          unreadByAdmin: true,
          closed: false,
          messages: [newMsg],
        };
        nextList = [updatedThread, ...existing].slice(0, MAX_CHAT_THREADS);
      }

      const saved = await patchGistFilesSerialized({
        "activation_requests.json": {
          content: JSON.stringify(nextList),
        },
      });

      if (!saved) {
        return {
          ok: false,
          errorMsg:
            "⚠️ Could not deliver message right now. Retry or use WhatsApp/Text.",
        };
      }

      if (existingIdx === -1) {
        try {
          const tag =
            source === "trial_upgrade"
              ? "TRIAL UPGRADE CHAT"
              : "LIVE ACTIVATION CHAT";
          void sendPermanentActivationAlert(
            `${tag}: ${cleanName} (Age ${cleanAge}) - ${cleanText}`
          );
        } catch {
          // ignore
        }
      }

      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event(ACTIVATION_CHAT_UPDATED_EVENT));
      }

      return { ok: true, thread: updatedThread };
    } catch {
      return {
        ok: false,
        errorMsg: "⚠️ Network error while sending message. Try WhatsApp/Text.",
      };
    }
  });
}

export async function sendAdminActivationReply(params: {
  threadId: string;
  replyText: string;
  generateKeyForUser?: boolean;
}): Promise<{
  ok: boolean;
  thread?: ActivationRequestRecord;
  generatedKey?: string;
  errorMsg?: string;
}> {
  if (!isGistConfigured()) {
    return { ok: false, errorMsg: "Gist credentials unavailable." };
  }

  return runSerializedGistTransaction(async () => {
    try {
      const existing = await fetchActivationThreads({ force: true });
      const idx = existing.findIndex((t) => t.id === params.threadId);
      if (idx === -1) {
        return { ok: false, errorMsg: "Chat thread no longer exists." };
      }

      const target = existing[idx];
      const nowIso = new Date().toISOString();
      const filesToPatch: Record<string, { content: string }> = {};
      let createdKey: string | undefined;

      if (params.generateKeyForUser) {
        const randomEntropy =
          typeof window !== "undefined" && window.crypto?.getRandomValues
            ? window.crypto.getRandomValues(new Uint32Array(1))[0]
            : Math.floor(Math.random() * 1_000_000);
        const rawKeyStr = `${target.name.trim().toLowerCase()}-${target.age}-${Date.now()}-${randomEntropy}`;
        createdKey = Math.abs(
          rawKeyStr
            .split("")
            .reduce((acc, ch) => (acc << 5) - acc + ch.charCodeAt(0), 0)
        ).toString();

        const rawKeys = await readGistJsonFile<any[]>("keys.json", [], {
          force: true,
        });
        const keysList = Array.isArray(rawKeys) ? [...rawKeys] : [];
        keysList.push({
          key: createdKey,
          active: true,
          owner: `${target.name.trim()} (${target.age})`,
          createdAt: nowIso,
        });
        filesToPatch["keys.json"] = {
          content: JSON.stringify(keysList),
        };
      }

      const cleanReply =
        sanitizeChatText(params.replyText, 260) ||
        (createdKey
          ? target.source === "trial_upgrade"
            ? `Here is your Lifetime Upgrade key for ${target.name} (Age ${target.age}): ${createdKey}. Tap "Activate Lifetime Now" below!`
            : `Here is your Lifetime Unlock key for ${target.name} (Age ${target.age}): ${createdKey}. Tap "Fill Key" below and hit Enter!`
          : "");

      if (!cleanReply) {
        return { ok: false, errorMsg: "Reply cannot be empty." };
      }

      const adminMsg: ActivationChatMessage = {
        id: generateSecureId("amsg", 5),
        sender: "admin",
        text: cleanReply,
        sentAt: nowIso,
        deliveredKey: createdKey,
      };

      const prevMsgs = Array.isArray(target.messages) ? target.messages : [];
      const updatedThread: ActivationRequestRecord = {
        ...target,
        updatedAt: nowIso,
        seenByAdmin: true,
        unreadByAdmin: false,
        closed: false,
        messages: [...prevMsgs, adminMsg].slice(-MAX_CHAT_MESSAGES_PER_THREAD),
      };

      const nextList = [
        updatedThread,
        ...existing.filter((_, i) => i !== idx),
      ].slice(0, MAX_CHAT_THREADS);

      filesToPatch["activation_requests.json"] = {
        content: JSON.stringify(nextList),
      };

      const saved = await patchGistFilesSerialized(filesToPatch);
      if (!saved) {
        return { ok: false, errorMsg: "Failed to push reply to Gist." };
      }

      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event(ACTIVATION_CHAT_UPDATED_EVENT));
      }

      return { ok: true, thread: updatedThread, generatedKey: createdKey };
    } catch {
      return { ok: false, errorMsg: "Network error sending reply." };
    }
  });
}

export async function markAdminThreadRead(threadId: string): Promise<boolean> {
  if (!isGistConfigured()) return false;
  return runSerializedGistTransaction(async () => {
    try {
      const existing = await fetchActivationThreads({ force: true });
      const target = existing.find((t) => t.id === threadId);
      if (!target || (!target.unreadByAdmin && target.seenByAdmin)) return true;

      const updated = existing.map((t) =>
        t.id === threadId
          ? { ...t, seenByAdmin: true, unreadByAdmin: false }
          : t
      );
      const ok = await patchGistFilesSerialized({
        "activation_requests.json": {
          content: JSON.stringify(updated),
        },
      });
      if (ok && typeof window !== "undefined") {
        window.dispatchEvent(new Event(ACTIVATION_CHAT_UPDATED_EVENT));
      }
      return ok;
    } catch {
      return false;
    }
  });
}

export async function closeAdminActivationThread(
  threadId: string
): Promise<boolean> {
  if (!isGistConfigured()) return false;
  return runSerializedGistTransaction(async () => {
    try {
      const existing = await fetchActivationThreads({ force: true });
      const updated = existing.map((t) =>
        t.id === threadId
          ? { ...t, seenByAdmin: true, unreadByAdmin: false, closed: true }
          : t
      );
      const ok = await patchGistFilesSerialized({
        "activation_requests.json": {
          content: JSON.stringify(updated),
        },
      });
      if (ok && typeof window !== "undefined") {
        window.dispatchEvent(new Event(ACTIVATION_CHAT_UPDATED_EVENT));
      }
      return ok;
    } catch {
      return false;
    }
  });
}

export async function reopenAdminActivationThread(
  threadId: string
): Promise<boolean> {
  if (!isGistConfigured()) return false;
  return runSerializedGistTransaction(async () => {
    try {
      const existing = await fetchActivationThreads({ force: true });
      const updated = existing.map((t) =>
        t.id === threadId ? { ...t, closed: false } : t
      );
      const ok = await patchGistFilesSerialized({
        "activation_requests.json": {
          content: JSON.stringify(updated),
        },
      });
      if (ok && typeof window !== "undefined") {
        window.dispatchEvent(new Event(ACTIVATION_CHAT_UPDATED_EVENT));
      }
      return ok;
    } catch {
      return false;
    }
  });
}

/**
 * 1-Tap Trial-to-Lifetime Redemption:
 * Verifies and atomically consumes a key pushed by Admin inside Trial Upgrade Chat,
 * upgrades localStorage immediately to permanent Lifetime Access, and closes the thread.
 */
export async function redeemPushedLifetimeKey(params: {
  key: string;
  name: string;
  age: number;
  deviceId: string;
  threadId?: string;
}): Promise<{ ok: boolean; errorMsg?: string }> {
  const cleanKey = sanitizeChatText(params.key, 32);
  if (!cleanKey) return { ok: false, errorMsg: "Unlock key is empty." };
  if (!isGistConfigured()) {
    return { ok: false, errorMsg: "Verification server unavailable." };
  }

  return runSerializedGistTransaction(async () => {
    try {
      const rawKeys = await readGistJsonFile<any[]>("keys.json", [], {
        force: true,
      });
      if (!Array.isArray(rawKeys)) {
        return { ok: false, errorMsg: "Could not load keys registry." };
      }

      const keysList = [...rawKeys];
      const isWebNow = isWebAuthEnforced();
      const matchedIndex = keysList.findIndex((item: any) =>
        typeof item === "object" && item !== null
          ? String(item.key).trim() === cleanKey
          : String(item).trim() === cleanKey
      );

      if (matchedIndex === -1) {
        return {
          ok: false,
          errorMsg: "⚠️ Invalid unlock key. Ask Rabbit to push a fresh key.",
        };
      }

      const targetItem = keysList[matchedIndex];
      if (typeof targetItem === "object" && targetItem !== null) {
        const isRevoked = targetItem.revoked === true;
        if (isRevoked) {
          return {
            ok: false,
            errorMsg: "⚠️ This unlock key has been revoked by Rabbit.",
          };
        }
        const apkClaimed = Boolean(
          targetItem.apkClaimed || (!isRevoked && targetItem.active === false)
        );
        if (isWebNow && targetItem.webClaimed === true) {
          return {
            ok: false,
            errorMsg: "⚠️ This key's Web slot has already been redeemed.",
          };
        }
        if (!isWebNow && apkClaimed) {
          return {
            ok: false,
            errorMsg: "⚠️ This key's Android APK slot has already been redeemed.",
          };
        }
      }

      const nowIso = new Date().toISOString();
      if (typeof targetItem === "object" && targetItem !== null) {
        const apkAlready = Boolean(
          targetItem.apkClaimed || (targetItem.revoked !== true && targetItem.active === false)
        );
        keysList[matchedIndex] = isWebNow
          ? {
              ...targetItem,
              active: !apkAlready,
              revoked: false,
              apkClaimed: apkAlready,
              webClaimed: true,
              webUsedBy: params.name,
              webClaimedAt: targetItem.webClaimedAt || nowIso,
              webDeviceId: params.deviceId,
              webLastLoginAt: nowIso,
              lastLoginAt: nowIso,
              lastLoginPlatform: "Web",
              usedBy: targetItem.usedBy || `${params.name} (Age: ${params.age})`,
              claimedAt: targetItem.claimedAt || nowIso,
            }
          : {
              ...targetItem,
              active: false,
              revoked: false,
              apkClaimed: true,
              apkUsedBy: `${params.name} (Age: ${params.age})`,
              apkDeviceId: params.deviceId,
              apkClaimedAt: targetItem.apkClaimedAt || nowIso,
              apkLastLoginAt: nowIso,
              lastLoginAt: nowIso,
              lastLoginPlatform: "Android APK",
              usedBy: `${params.name} (Age: ${params.age})`,
              deviceId: params.deviceId,
              claimedAt: targetItem.claimedAt || nowIso,
            };
      } else {
        keysList[matchedIndex] = {
          key: cleanKey,
          active: isWebNow ? true : false,
          revoked: false,
          webClaimed: isWebNow,
          apkClaimed: !isWebNow,
          usedBy: `${params.name} (Age: ${params.age})`,
          deviceId: params.deviceId,
          claimedAt: nowIso,
          lastLoginAt: nowIso,
          lastLoginPlatform: isWebNow ? "Web" : "Android APK",
        };
      }

      const filesToPatch: Record<string, { content: string }> = {
        "keys.json": { content: JSON.stringify(keysList) },
      };

      // Also mark the upgrade chat thread resolved with a confirmation note
      if (params.threadId) {
        const existing = await fetchActivationThreads({ force: true });
        const nextThreads = existing.map((t) =>
          t.id === params.threadId
            ? {
                ...t,
                closed: true,
                unreadByAdmin: false,
                updatedAt: nowIso,
                messages: [
                  ...(t.messages || []),
                  {
                    id: generateSecureId("sys", 4),
                    sender: "user" as const,
                    text: "✅ Upgraded to Lifetime Access using pushed key!",
                    sentAt: nowIso,
                  },
                ].slice(-MAX_CHAT_MESSAGES_PER_THREAD),
              }
            : t
        );
        filesToPatch["activation_requests.json"] = {
          content: JSON.stringify(nextThreads),
        };
      }

      // Also mark the user's trial_devices.json record as upgraded to Lifetime!
      try {
        const rawTrials = await readGistJsonFile<any[]>("trial_devices.json", [], {
          force: true,
        });
        if (Array.isArray(rawTrials)) {
          const normTargetName = params.name.trim().toLowerCase();
          let changed = false;
          const nextTrials = rawTrials.map((entry: any) => {
            if (!entry || typeof entry !== "object") return entry;
            const eDev = String(entry.deviceId || entry.device_id || "").trim();
            const eName = String(entry.name || "").trim().toLowerCase();
            if (
              (params.deviceId && eDev && eDev === params.deviceId) ||
              (normTargetName && eName && eName === normTargetName)
            ) {
              changed = true;
              return {
                ...entry,
                upgradedKey: cleanKey,
                upgradedAt: nowIso,
              };
            }
            return entry;
          });
          if (changed) {
            filesToPatch["trial_devices.json"] = {
              content: JSON.stringify(nextTrials),
            };
          }
        }
      } catch {
        // non-fatal
      }

      const saved = await patchGistFilesSerialized(filesToPatch);
      if (!saved) {
        return {
          ok: false,
          errorMsg: "⚠️ Network error confirming upgrade. Please tap again.",
        };
      }

      if (typeof window !== "undefined") {
        localStorage.setItem("rabtv_access_status", "permanent");
        localStorage.removeItem("rabtv_trial_start_timestamp");
      }

      // If logged in via Web Browser, promote web_users_vault.json & live signed WebSessionState
      // so the bottom-left Web Tools pill drops "7d left" immediately and stays Lifetime!
      if (isWebAuthEnforced()) {
        await promoteCurrentWebSessionToLifetime({
          activationKey: cleanKey,
          usernameHint: params.name,
        });
      }

      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("rabtv_settings_updated"));
        window.dispatchEvent(new Event(ACTIVATION_CHAT_UPDATED_EVENT));
      }

      try {
        sendPermanentActivationAlert(params.name);
      } catch {
        // ignore
      }

      return { ok: true };
    } catch {
      return {
        ok: false,
        errorMsg: "⚠️ Network error while activating Lifetime Access.",
      };
    }
  });
}