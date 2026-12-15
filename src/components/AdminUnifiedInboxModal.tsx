// src/components/AdminUnifiedInboxModal.tsx
import React, { useEffect, useState, useMemo, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import {
  type AppTheme,
  getSavedTheme,
  getHardwareLimits,
  getClockFormat,
  formatAppTime,
} from "@/lib/settings";
import {
  fetchActivationThreads,
  sendAdminActivationReply,
  markAdminThreadRead,
  closeAdminActivationThread,
  reopenAdminActivationThread,
  type ActivationRequestRecord,
  type AdminInboxTab,
} from "@/lib/activation-chat";
import { fetchBugSystemData, updateBugReportStatus, type BugReport } from "@/lib/bugReports";
import {
  fetchReferralSystemData,
  computeReferrerSummary,
  LIFETIME_PRICE_CAD,
  type ReferralSystemData,
} from "@/lib/referrals";
import {
  fetchGistSnapshot,
  patchGistFilesSerialized,
  runSerializedGistTransaction,
  safeJsonParse,
} from "@/lib/gist-client";
import {
  fetchTrialMonitorReport,
  generateAndPushKeyForTrial,
  setTrialRevokedState,
  triggerOpenAdminTrialsModal,
  formatTrialRemaining,
  type TrialMonitorReport,
} from "@/lib/trial-monitor";
import {
  fetchChatReportsForAdmin,
  updateChatReportStatus,
  adminSetUserChatBanned,
  type UserChatReport,
} from "@/lib/user-chat-service";

const IMG_INBOX_FRAME =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-modal-frame.jpg";
const IMG_INBOX_CARD =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-section-card.jpg";
const IMG_INBOX_BTN_PRIMARY =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-btn-primary.jpg";
const IMG_INBOX_BTN_EMERALD =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-btn-emerald.jpg";
const IMG_INBOX_TAB_ACTIVE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-tab-active.jpg";
const IMG_INBOX_TAB_IDLE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-tab-idle.jpg";

const ADMIN_INBOX_STYLES = `
  :root, html[data-theme="violet"] { --rabtv-ainb-filter: hue-rotate(-78deg) saturate(1.12) brightness(1.02); }
  html[data-theme="red"] { --rabtv-ainb-filter: hue-rotate(0deg) saturate(1.08) brightness(1.0); }
  html[data-theme="midnight"] { --rabtv-ainb-filter: hue-rotate(-132deg) saturate(1.14) brightness(1.04); }
  html[data-theme="emerald"] { --rabtv-ainb-filter: hue-rotate(154deg) saturate(1.10) brightness(1.02); }
  html[data-theme="amber"] { --rabtv-ainb-filter: hue-rotate(28deg) saturate(1.14) brightness(1.04); }
  html[data-theme="cyan"] { --rabtv-ainb-filter: hue-rotate(-154deg) saturate(1.12) brightness(1.04); }

  .rabtv-ainb-shell {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    padding: clamp(20px, 4.5%, 30px) clamp(20px, 5.2%, 34px) !important;
    background-color: #0c0a09;
  }
  .rabtv-ainb-shell-bg {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-image: url("${IMG_INBOX_FRAME}");
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    filter: var(--rabtv-ainb-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-ainb-card {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    padding: 14px 16px;
    background-color: #0c0a09;
  }
  .rabtv-ainb-card-bg {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-image: url("${IMG_INBOX_CARD}");
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    filter: var(--rabtv-ainb-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-ainb-btn {
    position: relative;
    overflow: hidden;
    background-color: #0c0a09;
    border: 0 !important;
    clip-path: polygon(8px 0%, calc(100% - 8px) 0%, 100% 8px, 100% calc(100% - 8px), calc(100% - 8px) 100%, 8px 100%, 0% calc(100% - 8px), 0% 8px);
    transition: transform 140ms ease, filter 140ms ease;
  }
  .rabtv-ainb-btn:hover:not(:disabled) { transform: scale(1.02); filter: brightness(1.09); }
  .rabtv-ainb-btn:active:not(:disabled) { transform: scale(0.97); }
  .rabtv-ainb-btn-art {
    position: absolute;
    inset: -2px;
    background-size: 100% 100%;
    filter: var(--rabtv-ainb-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-ainb-btn-scrim {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 78% 72% at 50% 50%, rgba(12,10,9,0.36) 0%, rgba(12,10,9,0.14) 100%);
    pointer-events: none;
    z-index: 1;
  }
  .rabtv-ainb-btn-label {
    position: relative;
    z-index: 2;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    text-shadow: 0 1px 4px rgba(12,10,9,0.96);
  }
  @media (max-height: 540px) {
    .rabtv-ainb-shell {
      padding: 14px 22px !important;
    }
  }
`;

export type UnifiedInboxTab = AdminInboxTab | "reports";

interface AdminUnifiedInboxModalProps {
  isOpen: boolean;
  initialTab?: UnifiedInboxTab;
  initialThreadId?: string;
  appTheme?: AppTheme;
  onClose: () => void;
}

type ChatFilter = "unread" | "open" | "closed" | "all";
type BugFilter = "pending" | "in_progress" | "completed" | "all";
type ReportFilter = "open" | "reviewed" | "all";

function formatShortTime(tsOrIso: string | number | undefined, clockFormat: "12h" | "24h"): string {
  if (!tsOrIso) return "Recent";
  const ms = typeof tsOrIso === "number" ? tsOrIso : Date.parse(tsOrIso);
  if (Number.isNaN(ms)) return "Recent";
  const diffMin = Math.max(0, Math.floor((Date.now() - ms) / 60000));
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago • ${formatAppTime(ms, clockFormat)}`;
  return `${new Date(ms).toLocaleDateString([], { month: "short", day: "numeric" })} • ${formatAppTime(ms, clockFormat)}`;
}

async function updateBugStatusDirect(
  reportId: string,
  nextStatus: "pending" | "in_progress" | "completed"
): Promise<boolean> {
  // Primary path: Multi-Gist ops-bucket aware updater via bugReports.ts
  const primaryOk = await updateBugReportStatus(reportId, nextStatus);
  if (primaryOk) return true;

  // Legacy fallback for any custom-named bug file still sitting on Root Gist
  return runSerializedGistTransaction(async () => {
    try {
      const snap = await fetchGistSnapshot({ force: true });
      if (!snap?.files) return false;

      let targetFileName = "";
      let parsedObj: any = null;
      for (const [fn, payload] of Object.entries(snap.files)) {
        if (!fn.toLowerCase().includes("bug")) continue;
        const data = safeJsonParse<any>(payload?.content, null);
        if (data && Array.isArray(data.reports) && data.reports.some((r: any) => r?.id === reportId)) {
          targetFileName = fn;
          parsedObj = data;
          break;
        }
        if (Array.isArray(data) && data.some((r: any) => r?.id === reportId)) {
          targetFileName = fn;
          parsedObj = data;
          break;
        }
      }

      if (!targetFileName || !parsedObj) return false;

      if (Array.isArray(parsedObj)) {
        const nextArr = parsedObj.map((r: any) =>
          r?.id === reportId ? { ...r, status: nextStatus } : r
        );
        return await patchGistFilesSerialized({
          [targetFileName]: { content: JSON.stringify(nextArr) },
        });
      }

      const nextObj = {
        ...parsedObj,
        reports: parsedObj.reports.map((r: any) =>
          r?.id === reportId ? { ...r, status: nextStatus } : r
        ),
      };
      return await patchGistFilesSerialized({
        [targetFileName]: { content: JSON.stringify(nextObj) },
      });
    } catch {
      return false;
    }
  });
}

export function AdminUnifiedInboxModal({
  isOpen,
  initialTab = "chats",
  initialThreadId,
  appTheme: propTheme,
  onClose,
}: AdminUnifiedInboxModalProps) {
  const [activeTab, setActiveTab] = useState<UnifiedInboxTab>(initialTab);
  const [appTheme, setAppTheme] = useState<AppTheme>(() => propTheme || getSavedTheme());
  const [clockFormat, setClockFormat] = useState(() => getClockFormat());
  const [isLowRam, setIsLowRam] = useState(() => getHardwareLimits().effectiveMode === "low");

  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  // Tab 1: Activation & Trial Upgrade Chats
  const [threads, setThreads] = useState<ActivationRequestRecord[]>([]);
  const [chatFilter, setChatFilter] = useState<ChatFilter>("open");
  const [selectedThreadId, setSelectedThreadId] = useState<string>(initialThreadId || "");
  const [chatSearch, setChatSearch] = useState("");
  const [replyDraft, setReplyDraft] = useState("");
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Tab 2: Bug Reports
  const [bugReports, setBugReports] = useState<BugReport[]>([]);
  const [bugFilter, setBugFilter] = useState<BugFilter>("pending");

  // Tab 3: Referrals & Payouts
  const [referralData, setReferralData] = useState<ReferralSystemData | null>(null);

  // Tab 4: Live Trials & Anti-Bypass Summary
  const [trialReport, setTrialReport] = useState<TrialMonitorReport | null>(null);

  // Tab 5: Reported User-to-User Chats (Harassment, Sexuality, Phone/Link Violations)
  const [chatReports, setChatReports] = useState<UserChatReport[]>([]);
  const [reportFilter, setReportFilter] = useState<ReportFilter>("open");

  const showToast = useCallback((ok: boolean, text: string) => {
    setToast({ ok, text });
    window.setTimeout(() => setToast(null), 3800);
  }, []);

  const syncAllInboxes = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const [chatList, bugSys, refSys, trlRep, reportedChats] = await Promise.all([
        fetchActivationThreads({ force, maxAgeMs: force ? 0 : 8000 }).catch(() => []),
        fetchBugSystemData(force).catch(() => ({ reports: [] as BugReport[] })),
        fetchReferralSystemData(force).catch(() => null),
        fetchTrialMonitorReport(force).catch(() => null),
        fetchChatReportsForAdmin(force).catch(() => [] as UserChatReport[]),
      ]);

      setThreads(chatList);
      const sortedBugs = [...(bugSys?.reports || [])].sort(
        (a, b) => (b.timestamp || 0) - (a.timestamp || 0)
      );
      setBugReports(sortedBugs);
      setReferralData(refSys);
      setTrialReport(trlRep);
      setChatReports(reportedChats);

      setSelectedThreadId((prev) => {
        if (prev && chatList.some((t) => t.id === prev)) return prev;
        const firstUnread = chatList.find((t) => !t.closed && t.unreadByAdmin);
        const firstOpen = chatList.find((t) => !t.closed);
        return firstUnread?.id || firstOpen?.id || chatList[0]?.id || "";
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    if (initialThreadId) setSelectedThreadId(initialThreadId);
    setAppTheme(propTheme || getSavedTheme());
    setClockFormat(getClockFormat());
    setIsLowRam(getHardwareLimits().effectiveMode === "low");
    void syncAllInboxes(true);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, initialTab, initialThreadId, propTheme, syncAllInboxes, onClose]);

  const unreadChatsCount = useMemo(
    () => threads.filter((t) => !t.closed && t.unreadByAdmin).length,
    [threads]
  );
  const openChatsCount = useMemo(
    () => threads.filter((t) => !t.closed).length,
    [threads]
  );
  const pendingBugsCount = useMemo(
    () => bugReports.filter((b) => b.status === "pending").length,
    [bugReports]
  );
  const openChatReportsCount = useMemo(
    () => chatReports.filter((r) => r.status === "open").length,
    [chatReports]
  );

  const referralSummaries = useMemo(() => {
    if (!referralData) return { pendingClaims: 0, owedMembers: [] as any[], pendingList: [] as any[] };
    const codes = Object.keys(referralData.profiles || {});
    const owedMembers: { code: string; name: string; method: string; info: string; owed: number; confirmed: number }[] = [];
    const pendingList: { id: string; referrerCode: string; referredName: string; contact?: string; createdAt: string }[] = [];

    for (const code of codes) {
      const sum = computeReferrerSummary(code, referralData);
      const prof = referralData.profiles[code];
      if (sum.balanceOwed > 0) {
        owedMembers.push({
          code,
          name: prof?.name || code,
          method: prof?.payoutMethod || "e-Transfer",
          info: prof?.payoutInfo || "Not provided yet",
          owed: sum.balanceOwed,
          confirmed: sum.confirmedPaidCount,
        });
      }
      for (const r of sum.referrals) {
        if (r.status === "pending") {
          pendingList.push({
            id: r.id,
            referrerCode: code,
            referredName: r.referredName,
            contact: (r as any).referredContact || "",
            createdAt: r.createdAt,
          });
        }
      }
    }

    return {
      pendingClaims: pendingList.length,
      owedMembers: owedMembers.sort((a, b) => b.owed - a.owed),
      pendingList,
    };
  }, [referralData]);

  const filteredThreads = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    return threads.filter((t) => {
      if (chatFilter === "unread" && (!t.unreadByAdmin || t.closed)) return false;
      if (chatFilter === "open" && t.closed) return false;
      if (chatFilter === "closed" && !t.closed) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.note.toLowerCase().includes(q) ||
        t.deviceId.toLowerCase().includes(q) ||
        (t.messages || []).some((m) => m.text.toLowerCase().includes(q))
      );
    });
  }, [threads, chatFilter, chatSearch]);

  const selectedThread = useMemo(
    () =>
      threads.find((t) => t.id === selectedThreadId) ||
      filteredThreads[0] ||
      null,
    [threads, filteredThreads, selectedThreadId]
  );

  useEffect(() => {
    if (activeTab === "chats" && selectedThread) {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [activeTab, selectedThread?.id, selectedThread?.messages?.length]);

  const filteredBugs = useMemo(() => {
    if (bugFilter === "all") return bugReports;
    return bugReports.filter((b) => b.status === bugFilter);
  }, [bugReports, bugFilter]);

  const filteredChatReports = useMemo(() => {
    if (reportFilter === "all") return chatReports;
    return chatReports.filter((r) => r.status === reportFilter);
  }, [chatReports, reportFilter]);

  if (!isOpen || typeof document === "undefined") return null;

  const handleSelectThread = (thread: ActivationRequestRecord) => {
    setSelectedThreadId(thread.id);
    if (thread.unreadByAdmin) {
      setThreads((prev) =>
        prev.map((t) =>
          t.id === thread.id ? { ...t, unreadByAdmin: false, seenByAdmin: true } : t
        )
      );
      void markAdminThreadRead(thread.id);
    }
  };

  const handleSendAdminReply = async (generateKey = false) => {
    if (!selectedThread || busy) return;
    if (!generateKey && !replyDraft.trim()) return;

    setBusy(true);
    try {
      const res = await sendAdminActivationReply({
        threadId: selectedThread.id,
        replyText: replyDraft,
        generateKeyForUser: generateKey,
      });
      if (res.ok && res.thread) {
        setReplyDraft("");
        setThreads((prev) =>
          prev.map((t) => (t.id === res.thread!.id ? res.thread! : t))
        );
        showToast(
          true,
          res.generatedKey
            ? `🔑 Key [${res.generatedKey}] generated & pushed directly to ${selectedThread.name}!`
            : `✓ Reply sent straight to ${selectedThread.name}!`
        );
      } else {
        showToast(false, res.errorMsg || "Could not send reply.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleToggleCloseThread = async (thread: ActivationRequestRecord) => {
    if (busy) return;
    setBusy(true);
    try {
      const ok = thread.closed
        ? await reopenAdminActivationThread(thread.id)
        : await closeAdminActivationThread(thread.id);
      if (ok) {
        setThreads((prev) =>
          prev.map((t) =>
            t.id === thread.id
              ? { ...t, closed: !thread.closed, unreadByAdmin: false }
              : t
          )
        );
        showToast(
          true,
          thread.closed
            ? `↺ Reopened ${thread.name}'s chat.`
            : `✓ Marked ${thread.name}'s chat resolved.`
        );
      } else {
        showToast(false, "Could not update thread status.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleBugStatusChange = async (
    reportId: string,
    nextStatus: "pending" | "in_progress" | "completed"
  ) => {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await updateBugStatusDirect(reportId, nextStatus);
      if (ok) {
        setBugReports((prev) =>
          prev.map((b) => (b.id === reportId ? { ...b, status: nextStatus } : b))
        );
        showToast(true, `✓ Bug ticket updated to ${nextStatus.replace("_", " ")}.`);
      } else {
        showToast(false, "⚠️ Could not update bug status on Gist.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleChatReportStatus = async (
    reportId: string,
    nextStatus: "open" | "reviewed"
  ) => {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await updateChatReportStatus(reportId, nextStatus);
      if (ok) {
        setChatReports((prev) =>
          prev.map((r) => (r.id === reportId ? { ...r, status: nextStatus } : r))
        );
        showToast(
          true,
          nextStatus === "reviewed"
            ? "✓ Chat report marked as reviewed."
            : "↺ Chat report reopened."
        );
      } else {
        showToast(false, "⚠️ Could not update chat report status.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleBanReportedUserFromChat = async (
    rep: UserChatReport,
    purgeThread = false
  ) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await adminSetUserChatBanned({
        targetUserId: rep.reportedUserId,
        targetUserName: rep.reportedUserName,
        banned: true,
        purgeThreadId: purgeThread ? rep.threadId : undefined,
        resolveReportId: rep.id,
      });
      if (res.ok) {
        setChatReports((prev) =>
          prev.map((r) => (r.id === rep.id ? { ...r, status: "reviewed" } : r))
        );
        showToast(
          true,
          purgeThread
            ? `⛔ Banned ${rep.reportedUserName} from Community Chat & purged thread.`
            : `⛔ Banned ${rep.reportedUserName} from Community Chat.`
        );
      } else {
        showToast(false, res.error || "Could not ban user from chat.");
      }
    } finally {
      setBusy(false);
    }
  };

  const portalHost =
    document.fullscreenElement ||
    (document as any).webkitFullscreenElement ||
    document.body;

  const modal = (
    <div
      data-theme={appTheme}
      onClick={(e) => e.stopPropagation()}
      style={{ zIndex: 2147483646 }}
      className={`rabtv-vidsrc-protected fixed inset-0 flex items-center justify-center bg-black/86 p-2 sm:p-5 ${
        isLowRam ? "" : "backdrop-blur-xl"
      } overflow-hidden`}
      role="dialog"
      aria-modal="true"
      aria-label="Admin Command Inbox"
    >
      <style>{ADMIN_INBOX_STYLES}</style>
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      <div className="rabtv-ainb-shell relative z-10 w-full max-w-4xl rounded-[26px] text-white max-h-[93dvh] h-[93dvh] sm:h-[88dvh] flex flex-col shadow-2xl">
        <div className="rabtv-ainb-shell-bg" aria-hidden="true" />

        <div className="relative z-10 flex flex-col flex-1 min-h-0 gap-2.5 overflow-hidden">
          {/* Top Header */}
          <div className="flex items-center justify-between gap-2 shrink-0 border-b border-white/10 pb-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-xl font-black uppercase tracking-tight text-amber-300 truncate">
                  📥 Admin Command Inbox
                </h2>
                {unreadChatsCount + openChatReportsCount + pendingBugsCount + referralSummaries.pendingClaims > 0 && (
                  <span className="rounded-full bg-red-600/90 border border-red-300/60 px-2 py-0.5 text-[10px] font-black text-white">
                    {unreadChatsCount + openChatReportsCount + pendingBugsCount + referralSummaries.pendingClaims} ACTIONABLE
                  </span>
                )}
              </div>
              <p className="text-[10.5px] text-zinc-300 truncate">
                All offline &amp; live user chats, bug reports, and referral claims saved on your private Gist
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={loading}
                onClick={() => void syncAllInboxes(true)}
                className="rabtv-ainb-btn px-3 py-1.5 text-[11px] font-extrabold text-white disabled:opacity-45 cursor-pointer"
              >
                <span className="rabtv-ainb-btn-art" style={{ backgroundImage: `url(${IMG_INBOX_TAB_IDLE})` }} />
                <span className="rabtv-ainb-btn-scrim" />
                <span className="rabtv-ainb-btn-label">{loading ? "Syncing..." : "↻ Sync"}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rabtv-ainb-btn px-3 py-1.5 text-[11px] font-extrabold text-white cursor-pointer"
              >
                <span className="rabtv-ainb-btn-art" style={{ backgroundImage: `url(${IMG_INBOX_TAB_IDLE})` }} />
                <span className="rabtv-ainb-btn-scrim" />
                <span className="rabtv-ainb-btn-label">✕ Close</span>
              </button>
            </div>
          </div>

          {/* 5 Main Inbox Tabs (Includes Reported Chats Moderation) */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 sm:gap-2 shrink-0">
            {(
              [
                {
                  id: "chats" as UnifiedInboxTab,
                  label: `💬 Chats (${unreadChatsCount > 0 ? `${unreadChatsCount} New` : openChatsCount})`,
                },
                {
                  id: "reports" as UnifiedInboxTab,
                  label:
                    openChatReportsCount > 0
                      ? `🚨 Reports (${openChatReportsCount})`
                      : `🛡️ Reports (${chatReports.length})`,
                },
                {
                  id: "trials" as UnifiedInboxTab,
                  label:
                    (trialReport?.criticalCount || 0) + (trialReport?.suspiciousCount || 0) > 0
                      ? `⏳ Trials (🚨 ${(trialReport?.criticalCount || 0) + (trialReport?.suspiciousCount || 0)})`
                      : `⏳ Trials (${trialReport?.activeCount ?? 0})`,
                },
                {
                  id: "bugs" as UnifiedInboxTab,
                  label: `🐞 Bugs (${pendingBugsCount})`,
                },
                {
                  id: "referrals" as UnifiedInboxTab,
                  label: `💸 Referrals (${referralSummaries.pendingClaims})`,
                },
              ]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className="rabtv-ainb-btn w-full py-2 px-2 text-[10.5px] sm:text-xs font-black uppercase tracking-wide text-white cursor-pointer"
              >
                <span
                  className="rabtv-ainb-btn-art"
                  style={{
                    backgroundImage: `url(${
                      activeTab === t.id ? IMG_INBOX_TAB_ACTIVE : IMG_INBOX_TAB_IDLE
                    })`,
                  }}
                />
                <span className="rabtv-ainb-btn-scrim" />
                <span className="rabtv-ainb-btn-label truncate">{t.label}</span>
              </button>
            ))}
          </div>

          {toast && (
            <div
              className={`shrink-0 rounded-xl border px-3 py-1.5 text-center text-xs font-extrabold ${
                toast.ok
                  ? "bg-emerald-950/90 border-emerald-400/55 text-emerald-200"
                  : "bg-red-950/90 border-red-400/55 text-red-200"
              }`}
            >
              {toast.text}
            </div>
          )}

          {/* TAB 1: ACTIVATION & TRIAL UPGRADE CHATS */}
          {activeTab === "chats" && (
            <div className="flex-1 min-h-0 flex flex-col sm:grid sm:grid-cols-12 gap-2.5 overflow-hidden">
              {/* Left Thread List */}
              <div className="sm:col-span-5 flex flex-col min-h-0 max-h-[34%] sm:max-h-full gap-2 overflow-hidden">
                <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                  {(
                    [
                      { id: "open" as ChatFilter, label: `Open (${openChatsCount})` },
                      { id: "unread" as ChatFilter, label: `Unread (${unreadChatsCount})` },
                      { id: "closed" as ChatFilter, label: "Resolved" },
                      { id: "all" as ChatFilter, label: "All" },
                    ]
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setChatFilter(f.id)}
                      className={`rounded-lg border px-2 py-1 text-[10px] font-extrabold cursor-pointer ${
                        chatFilter === f.id
                          ? "bg-amber-500/25 border-amber-400 text-amber-200"
                          : "bg-black/65 border-white/15 text-zinc-300 hover:bg-white/10"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  dir="ltr"
                  value={chatSearch}
                  onChange={(e) => setChatSearch(e.target.value)}
                  placeholder="Search user name or message..."
                  className="shrink-0 w-full rounded-xl border border-white/15 bg-black/75 px-3 py-1.5 text-xs font-bold text-white placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-amber-400"
                />

                <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-0.5 scrollbar-none">
                  {filteredThreads.length === 0 ? (
                    <div className="rounded-2xl border border-white/10 bg-black/60 p-5 text-center text-xs text-zinc-400">
                      No chats in this view. Messages sent while you&apos;re offline automatically appear here!
                    </div>
                  ) : (
                    filteredThreads.map((t) => {
                      const isSelected = selectedThread?.id === t.id;
                      const lastMsg = (t.messages || [])[(t.messages || []).length - 1];
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => handleSelectThread(t)}
                          className={`w-full text-left rounded-2xl border p-2.5 transition cursor-pointer ${
                            isSelected
                              ? "bg-amber-500/18 border-amber-400/80 shadow-lg"
                              : "bg-black/65 border-white/12 hover:bg-white/10"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-xs font-black text-white truncate">
                              {t.unreadByAdmin && !t.closed ? "🔴 " : ""}
                              {t.name} ({t.age || "?"})
                            </span>
                            <span
                              className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-black uppercase border ${
                                t.source === "trial_upgrade"
                                  ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-200"
                                  : "bg-amber-500/20 border-amber-400/50 text-amber-200"
                              }`}
                            >
                              {t.source === "trial_upgrade" ? "⏳ Trial" : "🔐 New"}
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-300 truncate mt-1">
                            {lastMsg?.sender === "admin" ? "You: " : ""}
                            {lastMsg?.text || t.note}
                          </p>
                          <div className="flex items-center justify-between text-[9.5px] text-zinc-500 mt-1">
                            <span>{formatShortTime(t.updatedAt || t.requestedAt, clockFormat)}</span>
                            <span>{t.closed ? "✓ Resolved" : `${(t.messages || []).length} msgs`}</span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right Active Conversation Pane */}
              <div className="sm:col-span-7 flex flex-col flex-1 min-h-0 rounded-2xl border border-white/15 bg-black/75 p-3 gap-2 overflow-hidden">
                {selectedThread ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2 shrink-0">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h3 className="text-sm font-black text-white truncate">
                            {selectedThread.name} (Age {selectedThread.age || "?"})
                          </h3>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[9.5px] font-black uppercase border ${
                              selectedThread.source === "trial_upgrade"
                                ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-200"
                                : "bg-amber-500/20 border-amber-400/50 text-amber-200"
                            }`}
                          >
                            {selectedThread.source === "trial_upgrade"
                              ? "⏳ Trial Upgrade"
                              : "🔐 Welcome Gate"}
                          </span>
                        </div>
                        <p className="text-[10px] font-mono text-zinc-400 truncate">
                          Device: {selectedThread.deviceId.slice(0, 16) || "Unknown"}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            try {
                              void navigator.clipboard?.writeText(
                                `${selectedThread.name} (${selectedThread.age})`
                              );
                              showToast(true, `📋 Copied "${selectedThread.name} (${selectedThread.age})"`);
                            } catch {
                              // ignore
                            }
                          }}
                          className="rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 px-2 py-1 text-[10px] font-extrabold text-cyan-200 cursor-pointer"
                        >
                          📋 Copy
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleToggleCloseThread(selectedThread)}
                          className={`rounded-lg border px-2 py-1 text-[10px] font-extrabold cursor-pointer ${
                            selectedThread.closed
                              ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                              : "bg-emerald-600/25 border-emerald-400/50 text-emerald-200"
                          }`}
                        >
                          {selectedThread.closed ? "↺ Reopen" : "✓ Resolve"}
                        </button>
                      </div>
                    </div>

                    {/* Message History */}
                    <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1 scrollbar-none">
                      {(selectedThread.messages || []).map((msg) => {
                        const isAdminMsg = msg.sender === "admin";
                        return (
                          <div
                            key={msg.id}
                            className={`flex flex-col ${
                              isAdminMsg ? "items-end" : "items-start"
                            }`}
                          >
                            <div
                              className={`max-w-[88%] rounded-2xl px-3 py-2 text-xs leading-snug break-words ${
                                isAdminMsg
                                  ? "bg-emerald-950/90 border border-emerald-400/50 text-emerald-100"
                                  : "bg-zinc-900 border border-amber-400/40 text-white"
                              }`}
                            >
                              <span className="block text-[9.5px] font-black uppercase tracking-wider opacity-75 mb-0.5">
                                {isAdminMsg ? "🐰 You (Admin)" : `👤 ${selectedThread.name}`}
                              </span>
                              <p className="font-semibold">{msg.text}</p>
                              {msg.deliveredKey && (
                                <div className="mt-1.5 rounded-lg bg-black/80 border border-amber-400/60 px-2 py-1 font-mono text-[11px] font-black text-amber-300">
                                  🔑 Key Pushed: {msg.deliveredKey}
                                </div>
                              )}
                            </div>
                            <span className="text-[9px] text-zinc-500 mt-0.5 px-1">
                              {formatShortTime(msg.sentAt, clockFormat)}
                            </span>
                          </div>
                        );
                      })}
                      <div ref={chatEndRef} />
                    </div>

                    {/* Reply Composer + 1-Tap Push Key */}
                    <div className="shrink-0 space-y-2 pt-2 border-t border-white/10">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          dir="ltr"
                          maxLength={240}
                          disabled={busy}
                          value={replyDraft}
                          onChange={(e) => setReplyDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !e.shiftKey) {
                              e.preventDefault();
                              void handleSendAdminReply(false);
                            }
                          }}
                          placeholder={`Reply directly to ${selectedThread.name}...`}
                          className="flex-1 min-w-0 rounded-xl border border-white/20 bg-black/85 px-3 py-2 text-xs font-bold text-white placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-amber-400"
                        />
                        <button
                          type="button"
                          disabled={busy || !replyDraft.trim()}
                          onClick={() => void handleSendAdminReply(false)}
                          className="rabtv-ainb-btn px-4 py-2 text-xs font-black text-white disabled:opacity-40 cursor-pointer shrink-0"
                        >
                          <span className="rabtv-ainb-btn-art" style={{ backgroundImage: `url(${IMG_INBOX_BTN_EMERALD})` }} />
                          <span className="rabtv-ainb-btn-scrim" />
                          <span className="rabtv-ainb-btn-label">Send</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSendAdminReply(true)}
                        className="rabtv-ainb-btn w-full py-2.5 text-xs font-black uppercase tracking-wide text-white disabled:opacity-45 cursor-pointer"
                      >
                        <span className="rabtv-ainb-btn-art" style={{ backgroundImage: `url(${IMG_INBOX_BTN_PRIMARY})` }} />
                        <span className="rabtv-ainb-btn-scrim" />
                        <span className="rabtv-ainb-btn-label">
                          {busy ? "⚡ Generating & Pushing..." : `🔑 Generate & Push Lifetime Key to ${selectedThread.name}`}
                        </span>
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-center text-xs text-zinc-400 gap-2 p-6">
                    <span className="text-3xl">💬</span>
                    <p className="font-bold text-zinc-200">Select a user conversation on the left</p>
                    <p>You can read messages sent while offline, reply directly, and push lifetime unlock keys in 1 tap.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB: REPORTED USER-TO-USER CHATS (HARASSMENT & SAFETY MODERATION) */}
          {activeTab === "reports" && (
            <div className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(
                    [
                      { id: "open" as ReportFilter, label: `🚨 Open (${openChatReportsCount})` },
                      { id: "reviewed" as ReportFilter, label: "✓ Reviewed" },
                      { id: "all" as ReportFilter, label: `All (${chatReports.length})` },
                    ]
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setReportFilter(f.id)}
                      className={`rounded-lg border px-2.5 py-1 text-[10.5px] font-extrabold cursor-pointer ${
                        reportFilter === f.id
                          ? "bg-red-500/25 border-red-400 text-red-200"
                          : "bg-black/65 border-white/15 text-zinc-300 hover:bg-white/10"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <span className="text-[10px] font-bold text-zinc-400">
                  Source: user_chat_reports.json
                </span>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-0.5 scrollbar-none">
                {filteredChatReports.length === 0 ? (
                  <div className="rounded-2xl border border-white/10 bg-black/60 p-8 text-center text-xs text-zinc-400 space-y-1">
                    <p className="text-2xl">🛡️</p>
                    <p className="font-bold text-zinc-200">No reported chats in this view.</p>
                    <p>Any harassment, sexual content, phone/link, or underage reports filed in Rabbit Messenger appear here immediately.</p>
                  </div>
                ) : (
                  filteredChatReports.map((rep) => (
                    <div
                      key={rep.id}
                      className={`rabtv-ainb-card rounded-2xl ${
                        rep.status === "open" ? "ring-2 ring-red-500/75" : ""
                      }`}
                    >
                      <div className="rabtv-ainb-card-bg" aria-hidden="true" />
                      <div className="relative z-10 space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-black text-red-300">
                              🚨 Reported: {rep.reportedUserName}
                            </span>{" "}
                            <span className="font-mono text-[10px] text-zinc-400">
                              ({rep.reportedUserId})
                            </span>
                          </div>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[9.5px] font-black uppercase ${
                              rep.status === "open"
                                ? "bg-red-950/90 border-red-400/70 text-red-200"
                                : "bg-emerald-950/80 border-emerald-400/50 text-emerald-200"
                            }`}
                          >
                            {rep.status === "open" ? "Open Alert" : "✓ Reviewed"}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-zinc-300">
                          <span>
                            Filed by <strong className="text-white">{rep.reporterName}</strong> • Reason:{" "}
                            <strong className="text-amber-300">{rep.reason}</strong>
                          </span>
                          <span className="text-zinc-400">
                            {formatShortTime(rep.createdAt, clockFormat)}
                          </span>
                        </div>

                        {rep.messageSnippet && (
                          <p className="rounded-xl bg-black/80 border border-red-400/35 p-2.5 text-xs font-semibold text-zinc-100 break-words italic">
                            &ldquo;{rep.messageSnippet}&rdquo;
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleBanReportedUserFromChat(rep, false)}
                            className="rounded-lg bg-red-600/90 hover:bg-red-500 border border-red-300/60 px-2.5 py-1 text-[10.5px] font-black text-white cursor-pointer disabled:opacity-45"
                          >
                            ⛔ Ban User from Chat
                          </button>
                          {rep.threadId && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleBanReportedUserFromChat(rep, true)}
                              className="rounded-lg bg-red-950/90 hover:bg-red-700 border border-red-400/60 px-2.5 py-1 text-[10.5px] font-extrabold text-red-100 cursor-pointer disabled:opacity-45"
                            >
                              🗑️ Ban &amp; Purge Thread
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleChatReportStatus(
                                rep.id,
                                rep.status === "open" ? "reviewed" : "open"
                              )
                            }
                            className="rounded-lg bg-emerald-600/25 hover:bg-emerald-600/45 border border-emerald-400/50 px-2.5 py-1 text-[10.5px] font-extrabold text-emerald-200 cursor-pointer disabled:opacity-45"
                          >
                            {rep.status === "open" ? "✓ Mark Reviewed" : "↺ Reopen"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              try {
                                void navigator.clipboard?.writeText(rep.reportedUserId);
                                showToast(true, `📋 Copied user ID: ${rep.reportedUserId}`);
                              } catch {
                                // ignore
                              }
                            }}
                            className="rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 px-2 py-1 text-[10px] font-extrabold text-cyan-200 cursor-pointer"
                          >
                            📋 Copy ID
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB 2: LIVE TRIALS & ANTI-BYPASS WATCHDOG */}
          {activeTab === "trials" && (
            <div className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 shrink-0 rounded-2xl border border-amber-400/40 bg-black/75 px-3 py-2 text-xs">
                <span className="font-bold text-zinc-200">
                  Active: <strong className="text-emerald-300">{trialReport?.activeCount ?? 0}</strong> •
                  Flagged: <strong className="text-red-400">{(trialReport?.criticalCount ?? 0) + (trialReport?.suspiciousCount ?? 0)}</strong> •
                  Watch: <strong className="text-amber-300">{trialReport?.watchCount ?? 0}</strong> •
                  Total: <strong className="text-white">{trialReport?.records.length ?? 0}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    triggerOpenAdminTrialsModal();
                  }}
                  className="rounded-xl bg-amber-500/25 hover:bg-amber-500/40 border border-amber-400/60 px-2.5 py-1 text-[10.5px] font-black text-amber-200 cursor-pointer"
                >
                  🔍 Open Full Trials Monitor ↗
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-0.5 scrollbar-none">
                {!trialReport || trialReport.records.length === 0 ? (
                  <div className="rounded-2xl border border-white/10 bg-black/60 p-8 text-center text-xs text-zinc-400">
                    No trial activations logged yet.
                  </div>
                ) : (
                  trialReport.records.map((r) => (
                    <div
                      key={r.recordId}
                      className={`rabtv-ainb-card rounded-2xl ${
                        r.highestSeverity === "critical"
                          ? "ring-2 ring-red-500/90"
                          : r.highestSeverity === "suspicious"
                            ? "ring-2 ring-orange-400/80"
                            : r.highestSeverity === "watch"
                              ? "ring-1 ring-amber-300/70"
                              : ""
                      }`}
                    >
                      <div className="rabtv-ainb-card-bg" aria-hidden="true" />
                      <div className="relative z-10 space-y-1.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-black text-white">
                            👤 {r.name} (Age {r.age || "?"}){" "}
                            {r.isLegacyFormat && (
                              <span className="text-[9.5px] font-bold text-purple-300">• Pre-Update</span>
                            )}
                          </span>
                          <span className="text-[10px] font-black text-emerald-300">
                            {r.status === "revoked"
                              ? "⛔ Revoked"
                              : r.status === "upgraded"
                                ? `✅ Lifetime (${r.upgradedKey})`
                                : r.status === "expired"
                                  ? "⌛ Expired"
                                  : `🟢 ${formatTrialRemaining(r.remainingMs)}`}
                          </span>
                        </div>
                        <p className="font-mono text-[10px] text-zinc-300 truncate">
                          Device: {r.deviceId || "Legacy"} • {r.deviceSignature}
                        </p>
                        {r.anomalies.map((a, idx) => (
                          <p
                            key={`${r.recordId}-a-${idx}`}
                            className={`rounded-lg border px-2 py-1 text-[10.5px] font-bold ${
                              a.severity === "critical"
                                ? "bg-red-950/90 border-red-400/75 text-red-200"
                                : a.severity === "suspicious"
                                  ? "bg-orange-950/85 border-orange-400/65 text-orange-200"
                                  : "bg-amber-950/75 border-amber-300/55 text-amber-200"
                            }`}
                          >
                            {a.title}: {a.detail}
                          </p>
                        ))}
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {r.status !== "upgraded" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  const res = await generateAndPushKeyForTrial(r);
                                  showToast(
                                    res.ok,
                                    res.ok
                                      ? `🔑 Key [${res.key}] pushed to ${r.name}!`
                                      : res.errorMsg || "Failed"
                                  );
                                  if (res.ok) await syncAllInboxes(true);
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="rounded-lg bg-emerald-600/30 hover:bg-emerald-600/50 border border-emerald-400/60 px-2.5 py-1 text-[10px] font-extrabold text-emerald-200 cursor-pointer"
                            >
                              🔑 Push Key
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                const ok = await setTrialRevokedState(r, !r.revoked);
                                showToast(
                                  ok,
                                  ok
                                    ? !r.revoked
                                      ? `⛔ Revoked ${r.name}'s trial.`
                                      : `↺ Restored ${r.name}'s trial.`
                                    : "Could not update trial."
                                );
                                if (ok) await syncAllInboxes(true);
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="rounded-lg bg-red-950/80 hover:bg-red-800 border border-red-400/55 px-2.5 py-1 text-[10px] font-extrabold text-red-200 cursor-pointer"
                          >
                            {r.revoked ? "↺ Restore" : "⛔ Revoke"}
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB 2: BUG REPORTS INBOX */}
          {activeTab === "bugs" && (
            <div className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden">
              <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                {(
                  [
                    { id: "pending" as BugFilter, label: `⏳ Pending (${pendingBugsCount})` },
                    { id: "in_progress" as BugFilter, label: "🔧 Working" },
                    { id: "completed" as BugFilter, label: "✓ Fixed" },
                    { id: "all" as BugFilter, label: `All (${bugReports.length})` },
                  ]
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setBugFilter(f.id)}
                    className={`rounded-lg border px-2.5 py-1 text-[10.5px] font-extrabold cursor-pointer ${
                      bugFilter === f.id
                        ? "bg-amber-500/25 border-amber-400 text-amber-200"
                        : "bg-black/65 border-white/15 text-zinc-300 hover:bg-white/10"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-0.5 scrollbar-none">
                {filteredBugs.length === 0 ? (
                  <div className="rounded-2xl border border-white/10 bg-black/60 p-8 text-center text-xs text-zinc-400">
                    ✨ No bug reports in this tab.
                  </div>
                ) : (
                  filteredBugs.map((bug) => (
                    <div key={bug.id} className="rabtv-ainb-card rounded-2xl">
                      <div className="rabtv-ainb-card-bg" aria-hidden="true" />
                      <div className="relative z-10 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-extrabold text-white">
                            👤 {bug.name || "User"}{" "}
                            <span className="font-mono text-[10px] text-zinc-400">
                              (ID ...{bug.codeSuffix})
                            </span>
                          </span>
                          <span className="text-[10px] text-zinc-400">
                            {formatShortTime(bug.timestamp, clockFormat)}
                          </span>
                        </div>
                        <p className="rounded-xl bg-black/75 border border-white/10 p-2.5 text-xs font-semibold text-zinc-100 break-words">
                          &ldquo;{bug.message}&rdquo;
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(["pending", "in_progress", "completed"] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={busy || bug.status === st}
                              onClick={() => void handleBugStatusChange(bug.id, st)}
                              className={`rounded-lg border px-2.5 py-1 text-[10px] font-extrabold uppercase cursor-pointer disabled:opacity-50 ${
                                bug.status === st
                                  ? "bg-emerald-600/30 border-emerald-400 text-emerald-200"
                                  : "bg-black/70 border-white/15 text-zinc-300 hover:bg-white/10"
                              }`}
                            >
                              {st === "pending" ? "⏳ Pending" : st === "in_progress" ? "🔧 Working" : "✓ Fixed"}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB 3: REFERRALS & PAYOUTS OVERVIEW */}
          {activeTab === "referrals" && (
            <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-0.5 scrollbar-none">
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
                  ⏳ Pending ${LIFETIME_PRICE_CAD} Referral Claims ({referralSummaries.pendingList.length})
                </h3>
                {referralSummaries.pendingList.length === 0 ? (
                  <div className="rounded-2xl border border-white/10 bg-black/60 p-4 text-xs text-zinc-400 text-center">
                    No pending referral claims right now.
                  </div>
                ) : (
                  referralSummaries.pendingList.map((claim) => (
                    <div key={claim.id} className="rabtv-ainb-card rounded-2xl">
                      <div className="rabtv-ainb-card-bg" aria-hidden="true" />
                      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          <p className="font-extrabold text-white">
                            👤 {claim.referredName} → Code{" "}
                            <span className="font-mono text-amber-300">{claim.referrerCode}</span>
                          </p>
                          {claim.contact && (
                            <p className="text-[10.5px] text-zinc-300">Note: {claim.contact}</p>
                          )}
                        </div>
                        <span className="text-[10px] text-zinc-400">
                          {formatShortTime(claim.createdAt, clockFormat)}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-2 pt-2 border-t border-white/10">
                <h3 className="text-xs font-black uppercase tracking-wider text-emerald-300">
                  💵 Unpaid Referral Balances Owed ({referralSummaries.owedMembers.length})
                </h3>
                {referralSummaries.owedMembers.length === 0 ? (
                  <div className="rounded-2xl border border-white/10 bg-black/60 p-4 text-xs text-zinc-400 text-center">
                    All referral payouts are caught up!
                  </div>
                ) : (
                  referralSummaries.owedMembers.map((m) => (
                    <div key={m.code} className="rabtv-ainb-card rounded-2xl">
                      <div className="rabtv-ainb-card-bg" aria-hidden="true" />
                      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          <p className="font-extrabold text-white">
                            {m.name} (<span className="font-mono text-cyan-300">{m.code}</span>) • {m.confirmed} confirmed
                          </p>
                          <p className="text-[10.5px] text-zinc-300">
                            {m.method}: <strong className="text-white">{m.info}</strong>
                          </p>
                        </div>
                        <span className="rounded-full bg-emerald-500/20 border border-emerald-400/50 px-3 py-1 text-xs font-black text-emerald-300">
                          ${m.owed.toFixed(2)} Owed
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <p className="text-[10.5px] text-zinc-400 text-center pt-1">
                Tip: Confirm $20 payments or mark payouts reimbursed inside the full Referral Manager in Admin Panel.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modal, portalHost);
}

export default AdminUnifiedInboxModal;