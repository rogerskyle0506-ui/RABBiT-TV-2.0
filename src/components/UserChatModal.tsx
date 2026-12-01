// src/components/UserChatModal.tsx
/**
 * ============================================================================
 * RABBiT TV — VIEWPORT-LOCKED USER-TO-USER CHAT & MOVIE CLUB NETWORK (16+)
 * ============================================================================
 * - Strictly 16+ & Kids-Mode gated (fail-closed: never mounts for under-16).
 * - Separate from User-to-Admin support chat (uses `user_chats_network.json`).
 * - Viewport-engineered across ALL screens:
 *     * 320px–639px Portrait Phones: full 100dvh single-pane Inbox <-> Chat
 *     * Short Landscape Phones (<= 520px h): compact header/composer geometry
 *     * Tablets, Desktops, Xbox Edge, Android TV & Projectors: responsive
 *       split-pane inside min(96vw, 1140px) x min(90dvh, 800px)
 * - Constrained message bubbles (`max-width: min(84%, 520px)`, `overflow-wrap:
 *   anywhere`, `word-break: break-word`) prevent any message from ever clipping
 *   or causing horizontal overflow on any viewport.
 * - Uses official RABBiT TV Punk-Neon theme assets with `var(--rabtv-wrap-filter)`.
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import { MascotAvatar } from "@/components/MascotAvatar";
import type { AppTheme } from "@/lib/settings";
import {
  isUserChatAllowed,
  MAX_CHAT_MESSAGE_LENGTH,
} from "@/lib/chat-moderation";
import {
  fetchUserChatNetwork,
  syncMyNetworkProfile,
  sendUserChatMessage,
  blockChatUserImmediately,
  unblockChatUser,
  toggleWatchBuddy,
  reportChatHarassment,
  canMessageUser,
  getMyChatIdentity,
  getLocalBlockedUserIds,
  getLocalDmPolicy,
  getThreadReadMap,
  markThreadAsRead,
  makeCanonicalThreadId,
  getMyVisibleThreads,
  USER_CHAT_UPDATED_EVENT,
  type UserChatNetworkDoc,
  type UserChatThread,
  type NetworkUserProfile,
  type ChatMediaContext,
  type DmPrivacyPolicy,
  type OpenUserChatPayload,
} from "@/lib/user-chat-service";

const ASSETS = {
  cardFrame:
    "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-community-card-frame.jpg",
  headerWall:
    "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rootheaderrabbittv.jpg",
  logo:
    "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/homelogo.png",
  pillTrack:
    "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-track-background.jpg",
  pillActive:
    "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-active-crimson.jpg",
  pillIdle:
    "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-inactive-dark.jpg",
  actionBtn:
    "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-action-secondary.jpg",
};

const USER_CHAT_VIEWPORT_STYLES = `
  .rabtv-uchat-backdrop {
    position: fixed;
    inset: 0;
    z-index: 150000;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(6, 5, 7, 0.86);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    padding: 0;
    box-sizing: border-box;
    overflow: hidden;
  }

  /* Viewport-locked shell: 100% dvh on phones, centered armored stage on tablets/TVs */
  .rabtv-uchat-shell {
    position: relative;
    width: 100vw;
    height: 100vh;
    height: 100dvh;
    max-width: 100vw;
    max-height: 100dvh;
    display: flex;
    flex-direction: column;
    background-color: #0c0a09;
    overflow: hidden;
    box-sizing: border-box;
    padding-top: env(safe-area-inset-top, 0px);
    padding-bottom: env(safe-area-inset-bottom, 0px);
    padding-left: env(safe-area-inset-left, 0px);
    padding-right: env(safe-area-inset-right, 0px);
  }

  .rabtv-uchat-frame-bg {
    position: absolute;
    inset: 0;
    background-image: url("${ASSETS.cardFrame}");
    background-size: 100% 100%;
    background-repeat: no-repeat;
    opacity: 0.28;
    filter: var(--rabtv-wrap-filter);
    pointer-events: none;
    z-index: 0;
  }

  .rabtv-uchat-header {
    position: relative;
    z-index: 10;
    flex: 0 0 auto;
    min-height: clamp(54px, 7.5dvh, 72px);
    padding: clamp(8px, 1.4dvh, 14px) clamp(12px, 2.2vw, 22px);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.12);
    background-color: rgba(12, 10, 9, 0.92);
    overflow: hidden;
    box-sizing: border-box;
  }

  .rabtv-uchat-header-wall {
    position: absolute;
    inset: 0;
    background-image: url("${ASSETS.headerWall}");
    background-size: cover;
    background-position: center center;
    opacity: 0.34;
    pointer-events: none;
    z-index: 0;
  }

  .rabtv-uchat-tabs-bar {
    position: relative;
    z-index: 10;
    flex: 0 0 auto;
    padding: clamp(6px, 1dvh, 10px) clamp(10px, 2vw, 18px);
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    background-color: rgba(10, 9, 12, 0.88);
    box-sizing: border-box;
  }

  .rabtv-uchat-pill-track {
    position: relative;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: clamp(4px, 1vw, 8px);
    padding: 4px;
    border-radius: 16px;
    overflow: hidden;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background-image: url("${ASSETS.pillTrack}");
    background-size: 100% 100%;
  }

  .rabtv-uchat-body {
    position: relative;
    z-index: 10;
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    overflow: hidden;
    box-sizing: border-box;
  }

  .rabtv-uchat-rail {
    flex: 1 1 100%;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: rgba(10, 9, 12, 0.72);
  }

  .rabtv-uchat-stage {
    flex: 1 1 100%;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: rgba(7, 6, 9, 0.82);
  }

  .rabtv-uchat-scroll {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior: contain;
    box-sizing: border-box;
  }

  /* Constrained Message Bubble: ZERO cutoff or horizontal blow-out on ANY device! */
  .rabtv-uchat-bubble {
    max-width: min(86%, 520px);
    min-width: 0;
    overflow-wrap: anywhere;
    word-break: break-word;
    white-space: pre-wrap;
    box-sizing: border-box;
  }

  .rabtv-uchat-composer {
    flex: 0 0 auto;
    padding: clamp(8px, 1.2dvh, 12px) clamp(10px, 2vw, 18px);
    border-top: 1px solid rgba(255, 255, 255, 0.12);
    background: rgba(12, 10, 14, 0.96);
    box-sizing: border-box;
  }

  .rabtv-uchat-art-btn {
    position: relative;
    overflow: hidden;
    background-color: #141216;
    contain: layout paint;
  }

  /* Tablet, Desktop, Xbox Edge, Android TV & Projectors (>= 768px) */
  @media (min-width: 768px) {
    .rabtv-uchat-backdrop {
      padding: clamp(12px, 2.5dvh, 28px) clamp(14px, 2.5vw, 32px);
    }

    .rabtv-uchat-shell {
      width: min(96vw, 1140px);
      height: min(90dvh, 800px);
      border-radius: 26px;
      border: 1.5px solid rgba(255, 255, 255, 0.18);
      box-shadow: 0 28px 90px rgba(0, 0, 0, 0.92), 0 0 36px var(--rabtv-neon-glow);
    }

    .rabtv-uchat-rail {
      flex: 0 0 clamp(250px, 31vw, 340px);
      max-width: clamp(250px, 31vw, 340px);
      border-right: 1px solid rgba(255, 255, 255, 0.10);
    }

    .rabtv-uchat-stage {
      flex: 1 1 auto;
    }

    .rabtv-uchat-bubble {
      max-width: min(76%, 540px);
    }
  }

  /* Short Phone Landscape Guard (<= 500px height): maximize message feed height */
  @media (max-height: 500px) {
    .rabtv-uchat-header {
      min-height: 44px;
      padding: 5px 12px;
    }
    .rabtv-uchat-tabs-bar {
      padding: 4px 10px;
    }
    .rabtv-uchat-composer {
      padding: 6px 10px;
    }
  }
`;

function formatShortTime(ts: number): string {
  try {
    const d = new Date(ts);
    const diffMs = Date.now() - ts;
    if (diffMs < 60_000) return "Just now";
    if (diffMs < 24 * 60 * 60 * 1000) {
      return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    }
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

function isRecentlyActive(ts: number): boolean {
  return Date.now() - (ts || 0) < 15 * 60 * 1000;
}

const REPORT_REASONS = [
  "Harassment or Bullying",
  "Hate Speech or Slurs",
  "Unwanted Sexual / Explicit Content",
  "Spam, Phishing, or Scam",
  "Underage User Concern",
];

export function UserChatModal({
  isOpen,
  initialPayload,
  appTheme,
  onClose,
}: {
  isOpen: boolean;
  initialPayload?: OpenUserChatPayload | null;
  appTheme: AppTheme;
  onClose: () => void;
}) {
  // HARD FAIL-CLOSED 16+ & KIDS SAFE MODE GUARD
  const chatAllowed = isUserChatAllowed();

  const [tab, setTab] = useState<"chats" | "network" | "safety">("chats");
  const [doc, setDoc] = useState<UserChatNetworkDoc>({
    v: 1,
    updatedAt: 0,
    users: {},
    threads: {},
  });
  const [loading, setLoading] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Selected target conversation
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedUserName, setSelectedUserName] = useState<string>("");
  const [selectedUserMascot, setSelectedUserMascot] = useState<string>("🐰");
  const [pendingContext, setPendingContext] = useState<ChatMediaContext | null>(null);

  // Mobile single-pane toggle (Inbox list vs Active chat)
  const [mobileShowStage, setMobileShowStage] = useState(false);

  // Composer state
  const [draftText, setDraftText] = useState("");
  const [sending, setSending] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);

  // Network directory search
  const [searchTerm, setSearchTerm] = useState("");
  const [dmPolicy, setDmPolicy] = useState<DmPrivacyPolicy>(() => getLocalDmPolicy());

  // Instant Report & Block overlay inside the modal
  const [reportTarget, setReportTarget] = useState<{
    userId: string;
    userName: string;
    messageSnippet?: string;
    threadId?: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);
  const [reportBusy, setReportBusy] = useState(false);

  // Confirm immediate 1-tap block banner
  const [confirmBlockTarget, setConfirmBlockTarget] = useState<{
    userId: string;
    userName: string;
  } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const me = getMyChatIdentity();

  const flashToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 3400);
  };

  // Handle Escape key cleanly (for Keyboard, Xbox/PS B/Circle, TV Back)
  useEffect(() => {
    if (!isOpen || !chatAllowed) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (reportTarget) {
          setReportTarget(null);
        } else if (confirmBlockTarget) {
          setConfirmBlockTarget(null);
        } else if (mobileShowStage && window.innerWidth < 768) {
          setMobileShowStage(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, chatAllowed, reportTarget, confirmBlockTarget, mobileShowStage, onClose]);

  // Apply incoming launch payload (e.g., branched directly from a Movie/TV Comment!)
  useEffect(() => {
    if (!isOpen || !chatAllowed) return;
    if (initialPayload?.initialTab) {
      setTab(initialPayload.initialTab);
    } else {
      setTab("chats");
    }
    if (initialPayload?.targetUserId && initialPayload.targetUserId !== me.userId) {
      setSelectedUserId(initialPayload.targetUserId);
      setSelectedUserName(initialPayload.targetUserName || "Member");
      setSelectedUserMascot(initialPayload.targetMascot || "🐰");
      setPendingContext(initialPayload.mediaContext || null);
      setMobileShowStage(true);
      setComposerError(null);
    }
  }, [isOpen, chatAllowed, initialPayload, me.userId]);

  // Initial sync + 18-second smart polling while open
  useEffect(() => {
    if (!isOpen || !chatAllowed) return;
    let cancelled = false;

    const load = async (force = false) => {
      if (force) setLoading(true);
      const res = await fetchUserChatNetwork({ force, maxAgeMs: 10_000 });
      if (cancelled) return;
      setDoc(res.doc);
      setSyncError(res.ok ? null : res.error || null);
      setLoading(false);
    };

    // Ensure current 16+ user is visible in the network directory on first open
    void syncMyNetworkProfile().then((r) => {
      if (!cancelled) setDoc(r.doc);
    });
    void load(true);

    const timer = window.setInterval(() => {
      if (!document.hidden) void load(false);
    }, 18_000);

    const onUpdated = () => void load(false);
    window.addEventListener(USER_CHAT_UPDATED_EVENT, onUpdated);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener(USER_CHAT_UPDATED_EVENT, onUpdated);
    };
  }, [isOpen, chatAllowed]);

  const blockedSet = useMemo(() => {
    return new Set([
      ...getLocalBlockedUserIds(),
      ...(doc.users[me.userId]?.blockedIds || []),
    ]);
  }, [doc, me.userId]);

  const myBuddiesSet = useMemo(() => {
    return new Set(doc.users[me.userId]?.buddies || []);
  }, [doc, me.userId]);

  const visibleThreads = useMemo(() => getMyVisibleThreads(doc), [doc]);
  const readMap = useMemo(() => getThreadReadMap(), [doc, selectedUserId]);

  const activeThreadId = selectedUserId
    ? makeCanonicalThreadId(me.userId, selectedUserId)
    : null;
  const activeThread: UserChatThread | null =
    activeThreadId && doc.threads[activeThreadId] ? doc.threads[activeThreadId] : null;

  // Mark active thread read & scroll smoothly to latest message
  useEffect(() => {
    if (!isOpen || !activeThread) return;
    markThreadAsRead(activeThread.id, activeThread.updatedAt || Date.now());
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [isOpen, activeThread?.id, activeThread?.messages?.length]);

  const networkDirectory = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return Object.values(doc.users || {})
      .filter((u) => {
        if (!u.userId || u.userId === me.userId) return false;
        if (blockedSet.has(u.userId)) return false;
        if (!q) return true;
        return u.displayName.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const aBuddy = myBuddiesSet.has(a.userId) ? 1 : 0;
        const bBuddy = myBuddiesSet.has(b.userId) ? 1 : 0;
        if (aBuddy !== bBuddy) return bBuddy - aBuddy;
        return (b.lastActiveAt || 0) - (a.lastActiveAt || 0);
      });
  }, [doc.users, me.userId, blockedSet, myBuddiesSet, searchTerm]);

  const blockedList = useMemo(() => {
    return Array.from(blockedSet).map((id) => ({
      userId: id,
      displayName: doc.users[id]?.displayName || `Member (${id.slice(-5)})`,
      mascot: doc.users[id]?.mascot || "🚫",
    }));
  }, [blockedSet, doc.users]);

  // HARD RETURN NULL IF CLOSED OR UNDER 16 / KIDS MODE
  if (!isOpen || !chatAllowed) {
    return null;
  }

  const openConversation = (
    userId: string,
    displayName: string,
    mascot?: string,
    mediaCtx?: ChatMediaContext | null
  ) => {
    if (blockedSet.has(userId)) {
      flashToast("Unblock this user in Safety before messaging them.");
      return;
    }
    setSelectedUserId(userId);
    setSelectedUserName(displayName);
    setSelectedUserMascot(mascot || "🐰");
    if (mediaCtx !== undefined) setPendingContext(mediaCtx);
    setComposerError(null);
    setTab("chats");
    setMobileShowStage(true);
    const tid = makeCanonicalThreadId(me.userId, userId);
    markThreadAsRead(tid, Date.now());
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (sending || !selectedUserId) return;
    setComposerError(null);

    const text = draftText.trim();
    if (!text) return;

    setSending(true);
    try {
      const res = await sendUserChatMessage({
        targetUserId: selectedUserId,
        targetUserName: selectedUserName || "Member",
        targetMascot: selectedUserMascot,
        rawText: text,
        mediaContext: pendingContext || undefined,
      });

      if (!res.ok) {
        setComposerError(res.error || "Message could not be sent.");
        return;
      }

      if (res.doc) setDoc(res.doc);
      setDraftText("");
      setPendingContext(null);
      window.setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 60);
    } finally {
      setSending(false);
    }
  };

  const handleImmediateBlock = async (userId: string, userName: string) => {
    setConfirmBlockTarget(null);
    const res = await blockChatUserImmediately(userId);
    if (res.doc) setDoc(res.doc);
    if (selectedUserId === userId) {
      setSelectedUserId(null);
      setSelectedUserName("");
      setMobileShowStage(false);
    }
    flashToast(`🚫 Blocked ${userName} immediately. All messages hidden.`);
  };

  const handleSubmitReport = async (alsoBlock: boolean) => {
    if (!reportTarget || reportBusy) return;
    setReportBusy(true);
    try {
      const res = await reportChatHarassment({
        reportedUserId: reportTarget.userId,
        reportedUserName: reportTarget.userName,
        reason: reportReason,
        messageSnippet: reportTarget.messageSnippet,
        threadId: reportTarget.threadId,
        alsoBlock,
      });
      if (alsoBlock && selectedUserId === reportTarget.userId) {
        setSelectedUserId(null);
        setSelectedUserName("");
        setMobileShowStage(false);
      }
      setReportTarget(null);
      if (res.ok) {
        flashToast(
          alsoBlock
            ? `🛡️ Reported & blocked ${reportTarget.userName}.`
            : `🚩 Report sent to RABBiT TV Moderation.`
        );
      } else {
        flashToast(res.error || "Report recorded locally.");
      }
      const fresh = await fetchUserChatNetwork({ force: true });
      if (fresh.ok) setDoc(fresh.doc);
    } finally {
      setReportBusy(false);
    }
  };

  const handlePolicyUpdate = async (next: DmPrivacyPolicy) => {
    setDmPolicy(next);
    const res = await syncMyNetworkProfile({ dmPolicy: next });
    if (res.ok) {
      setDoc(res.doc);
      flashToast("🛡️ Privacy setting updated.");
    }
  };

  const handleBuddyToggle = async (targetId: string, targetName: string) => {
    const res = await toggleWatchBuddy(targetId);
    if (res.doc) setDoc(res.doc);
    if (res.ok) {
      flashToast(
        res.isBuddy
          ? `⭐ Added ${targetName} as a Watch Buddy!`
          : `Removed ${targetName} from Watch Buddies.`
      );
    }
  };

  const permissionCheck = selectedUserId
    ? canMessageUser(doc, me.userId, selectedUserId)
    : { allowed: false };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="RABBiT TV Community Chat"
      data-theme={appTheme}
      className="rabtv-uchat-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <style>{USER_CHAT_VIEWPORT_STYLES}</style>

      <div className="rabtv-uchat-shell text-white">
        <div className="rabtv-uchat-frame-bg" aria-hidden="true" />

        {/* TOP HEADER */}
        <div className="rabtv-uchat-header">
          <div className="rabtv-uchat-header-wall" aria-hidden="true" />
          <div className="relative z-10 flex items-center gap-2.5 min-w-0">
            <img
              src={ASSETS.logo}
              alt="RABBiT TV"
              className="h-8 sm:h-9 w-auto object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h2 className="text-sm sm:text-base font-black tracking-wide text-white truncate">
                  Community Chat
                </h2>
                <span className="rounded-full border border-emerald-400/45 bg-emerald-950/75 px-2 py-0.5 text-[9.5px] font-black uppercase tracking-wider text-emerald-300 shrink-0">
                  16+ • Moderated
                </span>
              </div>
              <p className="text-[10.5px] text-zinc-300 truncate">
                Private Watch Buddy Messages • Zero Tolerance for Harassment
              </p>
            </div>
          </div>

          <div className="relative z-10 flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void fetchUserChatNetwork({ force: true }).then((r) => setDoc(r.doc))}
              title="Refresh messages"
              className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl border border-white/20 bg-black/70 hover:bg-white/15 flex items-center justify-center text-sm cursor-pointer transition"
            >
              🔄
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Community Chat"
              className="h-9 sm:h-10 px-3 sm:px-3.5 rounded-xl border border-red-400/50 bg-red-950/80 hover:bg-red-600 text-xs font-black text-white cursor-pointer transition"
            >
              ✕ Close
            </button>
          </div>
        </div>

        {/* NAVIGATION PILL BAR (Uses Official Repo Pill Track & Crimson/Dark Assets) */}
        <div className="rabtv-uchat-tabs-bar">
          <div className="rabtv-uchat-pill-track">
            {(
              [
                { id: "chats", label: `💬 Chats (${visibleThreads.length})` },
                { id: "network", label: `🌐 Network (${networkDirectory.length})` },
                { id: "safety", label: `🛡️ Safety (${blockedList.length})` },
              ] as const
            ).map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    if (item.id !== "chats") setMobileShowStage(false);
                  }}
                  style={{
                    backgroundImage: `url(${active ? ASSETS.pillActive : ASSETS.pillIdle})`,
                    backgroundSize: "100% 100%",
                    filter: active ? "var(--rabtv-wrap-filter)" : undefined,
                  }}
                  className={`h-10 sm:h-11 rounded-xl px-2 text-[11px] sm:text-xs font-black tracking-wide truncate cursor-pointer transition ${
                    active
                      ? "text-white ring-1 ring-white/40 shadow-lg"
                      : "text-zinc-300 hover:text-white opacity-85 hover:opacity-100"
                  }`}
                >
                  <span className="drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* TOAST / SYNC ALERTS */}
        {(toastMsg || syncError) && (
          <div className="relative z-20 px-3 py-2 bg-zinc-900/95 border-b border-white/10 text-xs font-bold text-center text-cyan-200">
            {toastMsg || `⚠️ ${syncError}`}
          </div>
        )}

        {/* MAIN VIEWPORT BODY */}
        <div className="rabtv-uchat-body">
          {/* ─── TAB: SAFETY & BLOCKED USERS ─── */}
          {tab === "safety" ? (
            <div className="rabtv-uchat-scroll w-full p-3.5 sm:p-6">
              <div className="max-w-2xl mx-auto space-y-5">
                <div className="rounded-2xl border border-white/15 bg-black/65 p-4 sm:p-5 space-y-3">
                  <h3 className="text-sm font-black uppercase tracking-wider text-cyan-300">
                    🔒 Who Can Message You
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(
                      [
                        { id: "everyone", title: "Everyone (16+)", desc: "Any verified 16+ member" },
                        { id: "buddies", title: "Watch Buddies", desc: "Only people you star" },
                        { id: "off", title: "DMs Off", desc: "Nobody can start new chats" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => void handlePolicyUpdate(opt.id)}
                        className={`rounded-xl border p-3 text-left cursor-pointer transition ${
                          dmPolicy === opt.id
                            ? "border-cyan-400 bg-cyan-950/60 text-white shadow-lg"
                            : "border-white/15 bg-zinc-950/75 text-zinc-300 hover:border-white/35"
                        }`}
                      >
                        <p className="text-xs font-black">{opt.title}</p>
                        <p className="text-[10.5px] text-zinc-400 mt-0.5">{opt.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/15 bg-black/65 p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-black uppercase tracking-wider text-red-300">
                      🚫 Blocked Users ({blockedList.length})
                    </h3>
                    <span className="text-[10.5px] text-zinc-400">
                      Blocked users cannot message or see you
                    </span>
                  </div>
                  {blockedList.length === 0 ? (
                    <p className="text-xs text-zinc-400 py-3">
                      You have not blocked anyone. You can block any user instantly with 1 tap inside any conversation.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {blockedList.map((b) => (
                        <div
                          key={b.userId}
                          className="flex items-center justify-between gap-3 rounded-xl border border-white/12 bg-zinc-950/85 px-3.5 py-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <MascotAvatar mascot={b.mascot} size="sm" rounded="full" />
                            <span className="text-xs font-black text-white truncate">
                              {b.displayName}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void unblockChatUser(b.userId).then((r) => {
                                if (r.doc) setDoc(r.doc);
                                flashToast(`Unblocked ${b.displayName}.`);
                              })
                            }
                            className="rounded-lg border border-white/20 bg-white/10 hover:bg-emerald-600 px-3 py-1.5 text-[11px] font-black text-white cursor-pointer shrink-0 transition"
                          >
                            Unblock
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-emerald-400/25 bg-emerald-950/25 p-4 text-[11.5px] text-zinc-200 space-y-1.5 leading-relaxed">
                  <p className="font-black text-emerald-300">🛡️ RABBiT TV Community Standards</p>
                  <p>• Chat is strictly locked to members aged <strong>16 and older</strong> and automatically disabled in Kids Safe Mode.</p>
                  <p>• Hate speech, slurs, profanity, threats, spam links, and harassment are automatically blocked with 3-strike safety cooldowns.</p>
                  <p>• Keep movie &amp; show reviews clean — use <strong>Take to Chat</strong> on any comment to continue 1-on-1 conversations privately.</p>
                </div>
              </div>
            </div>
          ) : tab === "network" ? (
            /* ─── TAB: MOVIE CLUB NETWORK & WATCH BUDDIES DIRECTORY ─── */
            <div className="rabtv-uchat-scroll w-full p-3.5 sm:p-5">
              <div className="max-w-3xl mx-auto space-y-4">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="search"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search Movie Club members by name..."
                    className="flex-1 min-w-0 h-11 rounded-xl border border-white/20 bg-black/80 px-4 text-base font-bold text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                  />
                  <div className="flex items-center gap-2 text-[11px] text-zinc-400 px-1">
                    <span>⭐ {myBuddiesSet.size} Watch Buddies</span>
                  </div>
                </div>

                {networkDirectory.length === 0 ? (
                  <div className="rounded-2xl border border-white/12 bg-black/55 p-8 text-center space-y-2">
                    <p className="text-2xl">🎬</p>
                    <p className="text-sm font-black text-white">No Members Found Yet</p>
                    <p className="text-xs text-zinc-400 max-w-md mx-auto">
                      Members appear here as soon as they open Community Chat or post a Movie Club comment. You can also tap <strong>💬 Take to Chat</strong> on any movie review!
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {networkDirectory.map((u: NetworkUserProfile) => {
                      const isBuddy = myBuddiesSet.has(u.userId);
                      const online = isRecentlyActive(u.lastActiveAt);
                      return (
                        <div
                          key={u.userId}
                          className="rounded-2xl border border-white/12 bg-zinc-950/85 p-3.5 flex items-center justify-between gap-2.5 min-w-0"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="relative shrink-0">
                              <MascotAvatar mascot={u.mascot} size="sm" rounded="full" />
                              {online && (
                                <span
                                  title="Recently active"
                                  className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-zinc-950"
                                />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-black text-white truncate">
                                {u.displayName} {isBuddy ? "⭐" : ""}
                              </p>
                              <p className="text-[10.5px] text-zinc-400 truncate">
                                {u.dmPolicy === "off"
                                  ? "DMs Off"
                                  : u.dmPolicy === "buddies"
                                    ? "Watch Buddies Only"
                                    : online
                                      ? "Active now"
                                      : `Seen ${formatShortTime(u.lastActiveAt)}`}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleBuddyToggle(u.userId, u.displayName)}
                              title={isBuddy ? "Remove Watch Buddy" : "Add Watch Buddy"}
                              className={`h-9 w-9 rounded-xl border text-xs font-black cursor-pointer transition ${
                                isBuddy
                                  ? "border-amber-400/70 bg-amber-500/20 text-amber-300"
                                  : "border-white/15 bg-white/5 text-zinc-300 hover:text-amber-300"
                              }`}
                            >
                              {isBuddy ? "★" : "☆"}
                            </button>
                            <button
                              type="button"
                              onClick={() => openConversation(u.userId, u.displayName, u.mascot, null)}
                              className="rabtv-uchat-art-btn h-9 px-3 rounded-xl border border-white/20 text-[11px] font-black text-white cursor-pointer hover:brightness-110 transition"
                              style={{
                                backgroundImage: `url(${ASSETS.actionBtn})`,
                                backgroundSize: "100% 100%",
                                filter: "var(--rabtv-wrap-filter)",
                              }}
                            >
                              <span className="relative z-10 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                💬 Chat
                              </span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* ─── TAB: SPLIT-PANE (DESKTOP/TV) / SINGLE-PANE (PHONE) CHATS ─── */
            <>
              {/* LEFT CONVERSATIONS RAIL */}
              <aside
                className={`rabtv-uchat-rail ${
                  mobileShowStage ? "hidden md:flex" : "flex"
                }`}
              >
                <div className="px-3 py-2.5 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
                  <span className="text-[11px] font-black uppercase tracking-wider text-zinc-300">
                    Direct Messages
                  </span>
                  <button
                    type="button"
                    onClick={() => setTab("network")}
                    className="rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1 text-[10.5px] font-black text-cyan-300 cursor-pointer"
                  >
                    + Find Member
                  </button>
                </div>

                <div className="rabtv-uchat-scroll p-2 space-y-1.5">
                  {loading && visibleThreads.length === 0 ? (
                    <div className="py-12 text-center text-xs text-zinc-400">
                      Loading conversations...
                    </div>
                  ) : visibleThreads.length === 0 ? (
                    <div className="p-5 text-center space-y-2.5">
                      <p className="text-2xl">💬</p>
                      <p className="text-xs font-black text-white">No Conversations Yet</p>
                      <p className="text-[11px] text-zinc-400 leading-relaxed">
                        Find members in the <strong>Network</strong> tab or tap{" "}
                        <strong>Take to Chat</strong> on any movie review!
                      </p>
                      <button
                        type="button"
                        onClick={() => setTab("network")}
                        className="mt-1 rounded-xl bg-cyan-600 hover:bg-cyan-500 px-3.5 py-2 text-xs font-black text-white cursor-pointer"
                      >
                        Browse Movie Club Network
                      </button>
                    </div>
                  ) : (
                    visibleThreads.map((t) => {
                      const otherId = t.participants.find((id) => id !== me.userId) || "";
                      const otherName = t.participantNames?.[otherId] || "Member";
                      const otherMascot = t.participantMascots?.[otherId] || "🐰";
                      const isSelected = selectedUserId === otherId;
                      const isUnread =
                        t.lastSenderId !== me.userId &&
                        (t.updatedAt || 0) > (readMap[t.id] || 0);

                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => openConversation(otherId, otherName, otherMascot, null)}
                          className={`w-full text-left rounded-2xl p-2.5 flex items-center gap-2.5 transition cursor-pointer border min-w-0 ${
                            isSelected
                              ? "border-cyan-400/70 bg-cyan-950/45 shadow-md"
                              : "border-white/8 bg-black/50 hover:bg-white/8"
                          }`}
                        >
                          <div className="relative shrink-0">
                            <MascotAvatar mascot={otherMascot} size="sm" rounded="full" />
                            {isUnread && (
                              <span className="absolute -top-0.5 -right-0.5 h-3 w-3 rounded-full bg-red-500 ring-2 ring-black" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-xs font-black text-white truncate">
                                {otherName} {myBuddiesSet.has(otherId) ? "⭐" : ""}
                              </span>
                              <span className="text-[10px] text-zinc-400 shrink-0">
                                {formatShortTime(t.updatedAt)}
                              </span>
                            </div>
                            {t.topicContext?.title && (
                              <p className="text-[10px] font-bold text-amber-300 truncate">
                                🎬 {t.topicContext.title}
                              </p>
                            )}
                            <p
                              className={`text-[11px] truncate ${
                                isUnread ? "font-bold text-white" : "text-zinc-400"
                              }`}
                            >
                              {t.lastSenderId === me.userId ? "You: " : ""}
                              {t.lastPreview}
                            </p>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </aside>

              {/* RIGHT ACTIVE CONVERSATION STAGE */}
              <section
                className={`rabtv-uchat-stage ${
                  mobileShowStage ? "flex" : "hidden md:flex"
                }`}
              >
                {!selectedUserId ? (
                  <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
                    <div className="h-14 w-14 rounded-2xl border border-white/15 bg-white/5 flex items-center justify-center text-3xl">
                      🍿
                    </div>
                    <h3 className="text-base font-black text-white">
                      Select a Watch Buddy to Chat
                    </h3>
                    <p className="text-xs text-zinc-400 max-w-sm leading-relaxed">
                      Pick an existing conversation on the left or find someone in the{" "}
                      <strong>Network</strong> tab. Every chat has 1-tap instant Block &amp; Report protection.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* ACTIVE CONVERSATION SUB-HEADER WITH IMMEDIATE 1-TAP BLOCK & REPORT */}
                    <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-white/12 bg-black/75 shrink-0 min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => setMobileShowStage(false)}
                          className="md:hidden h-9 px-2.5 rounded-xl border border-white/20 bg-white/10 text-xs font-black text-white cursor-pointer shrink-0"
                        >
                          ← Back
                        </button>
                        <MascotAvatar mascot={selectedUserMascot} size="sm" rounded="full" />
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-black text-white truncate">
                            {selectedUserName}
                          </p>
                          <p className="text-[10px] text-zinc-400 truncate">
                            {myBuddiesSet.has(selectedUserId) ? "⭐ Watch Buddy" : "Movie Club Member"}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleBuddyToggle(selectedUserId, selectedUserName)}
                          title="Toggle Watch Buddy"
                          className={`h-9 px-2.5 rounded-xl border text-xs font-black cursor-pointer transition ${
                            myBuddiesSet.has(selectedUserId)
                              ? "border-amber-400/70 bg-amber-500/20 text-amber-300"
                              : "border-white/15 bg-white/5 text-zinc-200 hover:text-amber-300"
                          }`}
                        >
                          {myBuddiesSet.has(selectedUserId) ? "★ Buddy" : "☆ Buddy"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setReportTarget({
                              userId: selectedUserId,
                              userName: selectedUserName,
                              threadId: activeThread?.id,
                              messageSnippet: activeThread?.lastPreview,
                            })
                          }
                          title="Report harassment or abuse"
                          className="h-9 px-2.5 rounded-xl border border-amber-400/45 bg-amber-950/60 hover:bg-amber-600 text-[11px] font-black text-amber-200 hover:text-white cursor-pointer transition"
                        >
                          🚩 <span className="hidden sm:inline">Report</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmBlockTarget({
                              userId: selectedUserId,
                              userName: selectedUserName,
                            })
                          }
                          title="Block this user immediately"
                          className="h-9 px-2.5 sm:px-3 rounded-xl border border-red-400/70 bg-red-600/90 hover:bg-red-500 text-[11px] font-black text-white cursor-pointer transition shadow-md"
                        >
                          🚫 Block
                        </button>
                      </div>
                    </div>

                    {/* INSTANT BLOCK CONFIRMATION STRIP */}
                    {confirmBlockTarget && (
                      <div className="px-3 py-2.5 bg-red-950/95 border-b border-red-400/60 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
                        <p className="font-bold text-red-100 min-w-0">
                          🚫 Immediately block <strong>{confirmBlockTarget.userName}</strong>? They will not be able to message you.
                        </p>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              void handleImmediateBlock(
                                confirmBlockTarget.userId,
                                confirmBlockTarget.userName
                              )
                            }
                            className="rounded-lg bg-red-600 hover:bg-red-500 px-3 py-1.5 text-[11px] font-black text-white cursor-pointer"
                          >
                            Yes, Block Now
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmBlockTarget(null)}
                            className="rounded-lg bg-white/15 hover:bg-white/25 px-2.5 py-1.5 text-[11px] font-bold text-white cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {/* MOVIE/SHOW CONTEXT BANNER (When Branched Off a Title Review!) */}
                    {(pendingContext || activeThread?.topicContext) && (
                      <div className="px-3 py-2 bg-indigo-950/55 border-b border-indigo-400/30 flex items-center justify-between gap-2 text-[11px] shrink-0 min-w-0">
                        <div className="min-w-0">
                          <span className="font-black text-indigo-200">
                            🎬 Talking about:{" "}
                            {(pendingContext || activeThread?.topicContext)?.title}
                          </span>
                          {(pendingContext || activeThread?.topicContext)?.commentSnippet && (
                            <p className="text-[10.5px] text-zinc-300 truncate italic">
                              &ldquo;
                              {(pendingContext || activeThread?.topicContext)?.commentSnippet}
                              &rdquo;
                            </p>
                          )}
                        </div>
                        {pendingContext && (
                          <button
                            type="button"
                            onClick={() => setPendingContext(null)}
                            className="text-zinc-400 hover:text-white text-xs px-1.5 cursor-pointer shrink-0"
                            aria-label="Clear movie tag"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    )}

                    {/* MESSAGES FEED (Constrained Widths + Smooth Overflow) */}
                    <div className="rabtv-uchat-scroll p-3 sm:p-4 space-y-2.5">
                      {!activeThread || activeThread.messages.length === 0 ? (
                        <div className="py-10 text-center space-y-1.5">
                          <p className="text-xs font-black text-zinc-200">
                            Start your private conversation with {selectedUserName}
                          </p>
                          <p className="text-[11px] text-zinc-400">
                            Keep it friendly — profanity &amp; hate speech are automatically filtered.
                          </p>
                        </div>
                      ) : (
                        activeThread.messages.map((m) => {
                          const mine = m.senderId === me.userId;
                          return (
                            <div
                              key={m.id}
                              className={`flex flex-col ${
                                mine ? "items-end" : "items-start"
                              } min-w-0`}
                            >
                              <div
                                className={`rabtv-uchat-bubble rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed shadow-md border ${
                                  mine
                                    ? "bg-gradient-to-br from-red-700/90 to-rose-800/90 border-red-400/40 text-white rounded-br-sm"
                                    : "bg-zinc-900/95 border-white/12 text-zinc-100 rounded-bl-sm"
                                }`}
                              >
                                {m.mediaContext?.title && (
                                  <div className="mb-1.5 rounded-lg bg-black/40 border border-white/10 px-2 py-1 text-[10px] font-bold text-amber-300">
                                    🎬 {m.mediaContext.title}
                                  </div>
                                )}
                                <p className="m-0">{m.text}</p>
                              </div>
                              <div className="flex items-center gap-2 mt-1 px-1 text-[10px] text-zinc-400">
                                <span>{formatShortTime(m.createdAt)}</span>
                                {!mine && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setReportTarget({
                                        userId: m.senderId,
                                        userName: m.senderName,
                                        messageSnippet: m.text,
                                        threadId: activeThread.id,
                                      })
                                    }
                                    className="text-zinc-500 hover:text-amber-300 font-bold cursor-pointer"
                                  >
                                    Report
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                      <div ref={messagesEndRef} />
                    </div>

                    {/* CONSTRAINED COMPOSER (16px iOS-Safe, 500-Char Counter, Instant Error Display) */}
                    <form onSubmit={handleSend} className="rabtv-uchat-composer space-y-2">
                      {composerError && (
                        <div
                          role="alert"
                          className="rounded-xl border border-red-400/70 bg-red-950/90 px-3 py-2 text-[11px] font-bold text-red-100"
                        >
                          ⚠️ {composerError}
                        </div>
                      )}

                      {!permissionCheck.allowed ? (
                        <div className="rounded-xl border border-white/12 bg-black/65 px-3 py-2.5 text-center text-xs font-bold text-zinc-300">
                          🔒 {permissionCheck.reason}
                        </div>
                      ) : (
                        <>
                          <div className="flex items-end gap-2">
                            <textarea
                              ref={composerRef}
                              rows={1}
                              maxLength={MAX_CHAT_MESSAGE_LENGTH}
                              value={draftText}
                              onChange={(e) => {
                                setDraftText(e.target.value);
                                if (composerError) setComposerError(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" && !e.shiftKey) {
                                  e.preventDefault();
                                  void handleSend();
                                }
                              }}
                              placeholder={`Message ${selectedUserName}...`}
                              className="flex-1 min-w-0 max-h-28 min-h-[44px] resize-none rounded-2xl border border-white/20 bg-black/85 px-3.5 py-2.5 text-base font-semibold text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                            />
                            <button
                              type="submit"
                              disabled={sending || !draftText.trim()}
                              className="h-11 px-4 sm:px-5 rounded-2xl bg-gradient-to-r from-red-600 to-rose-600 hover:brightness-110 text-xs sm:text-sm font-black text-white shadow-lg cursor-pointer shrink-0 disabled:opacity-45 transition"
                            >
                              {sending ? "..." : "Send"}
                            </button>
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-zinc-400 px-1">
                            <span>🛡️ Moderated 16+ Chat • Links disabled for safety</span>
                            <span
                              className={
                                draftText.length > MAX_CHAT_MESSAGE_LENGTH - 50
                                  ? "text-amber-300 font-black"
                                  : ""
                              }
                            >
                              {draftText.length} / {MAX_CHAT_MESSAGE_LENGTH}
                            </span>
                          </div>
                        </>
                      )}
                    </form>
                  </>
                )}
              </section>
            </>
          )}
        </div>

        {/* INSTANT HARASSMENT REPORT & BLOCK MODAL SHEET */}
        {reportTarget && (
          <div className="absolute inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-3xl border border-amber-400/50 bg-zinc-950 p-5 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-black uppercase tracking-wide text-amber-300">
                  🚩 Report {reportTarget.userName}
                </h3>
                <button
                  type="button"
                  onClick={() => setReportTarget(null)}
                  className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {reportTarget.messageSnippet && (
                <div className="rounded-xl border border-white/10 bg-black/70 p-2.5 text-[11px] text-zinc-300 italic break-words">
                  &ldquo;{reportTarget.messageSnippet.slice(0, 160)}&rdquo;
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-[11px] font-black uppercase tracking-wider text-zinc-300">
                  Reason
                </label>
                <div className="space-y-1.5">
                  {REPORT_REASONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setReportReason(r)}
                      className={`w-full text-left rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer transition ${
                        reportReason === r
                          ? "border-amber-400 bg-amber-950/60 text-white"
                          : "border-white/12 bg-black/60 text-zinc-300 hover:border-white/30"
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  disabled={reportBusy}
                  onClick={() => void handleSubmitReport(true)}
                  className="h-11 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-black text-white cursor-pointer disabled:opacity-50"
                >
                  🚫 Report &amp; Block Now
                </button>
                <button
                  type="button"
                  disabled={reportBusy}
                  onClick={() => void handleSubmitReport(false)}
                  className="h-11 rounded-xl border border-amber-400/50 bg-amber-950/60 hover:bg-amber-600 text-xs font-black text-white cursor-pointer disabled:opacity-50"
                >
                  🚩 Send Report Only
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
