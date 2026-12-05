// src/components/ModeratorControlModal.tsx
/**
 * ============================================================================
 * RABBiT TV — SCOPED MODERATOR CONTROL PANEL
 * ============================================================================
 * Accessible ONLY to users explicitly granted Moderator status by the Admin.
 * Moderators can:
 *  - Remove Chat (Rabbit Messenger) from disruptive members
 *  - Remove Movie Club access (profiles, feed, Watch Buddies)
 *  - Remove Comments, Reviews, Messages & ALL Social Interactions
 *    (media watching & searching ALWAYS remain 100% accessible!)
 *  - Review Reported Chats & immutable server-archived evidence transcripts
 * Moderators can NEVER access Admin Vault, Keys, Billing, Payouts, or Admin accounts.
 */

import React, { useEffect, useMemo, useState, useCallback } from "react";
import { MascotAvatar } from "@/components/MascotAvatar";
import type { AppTheme } from "@/lib/settings";
import {
  syncMySocialGovernance,
  setUserFeatureRestrictions,
  normalizeGovernanceKey,
  isCurrentUserAdmin,
  isCurrentUserModerator,
  type SocialGovernanceDoc,
} from "@/lib/social-governance";
import {
  fetchCompleteServerDirectory,
  type MemberPublicProfile,
} from "@/lib/member-profiles";
import {
  fetchChatReportsForAdmin,
  updateChatReportStatus,
  adminSetUserChatBanned,
  type UserChatReport,
} from "@/lib/user-chat-service";

const CARD_FRAME_BG =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-community-card-frame.jpg";

export function ModeratorControlModal({
  isOpen,
  appTheme = "violet",
  onClose,
}: {
  isOpen: boolean;
  appTheme?: AppTheme;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"members" | "reports">("members");
  const [govDoc, setGovDoc] = useState<SocialGovernanceDoc>({
    v: 1,
    updatedAt: 0,
    restrictions: {},
    moderators: {},
  });
  const [members, setMembers] = useState<MemberPublicProfile[]>([]);
  const [reports, setReports] = useState<UserChatReport[]>([]);
  const [search, setSearch] = useState("");
  const [reasonNote, setReasonNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [expandedReportId, setExpandedReportId] = useState<string | null>(null);

  const isAdmin = isCurrentUserAdmin();
  const isMod = isCurrentUserModerator(govDoc);

  const flash = useCallback((ok: boolean, text: string) => {
    setStatusMsg({ ok, text });
    window.setTimeout(() => setStatusMsg(null), 4000);
  }, []);

  const refreshAll = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const [gov, dir, reps] = await Promise.all([
        syncMySocialGovernance(force),
        fetchCompleteServerDirectory({ force }).catch(() => ({
          members: [],
          profilesById: {},
        })),
        fetchChatReportsForAdmin(force).catch(() => []),
      ]);
      setGovDoc(gov);
      setMembers(dir.members);
      setReports(reps);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    void refreshAll(true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, refreshAll, onClose]);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      const key = normalizeGovernanceKey(m.displayName);
      if (!isAdmin && (key === "admin" || key === "rabbit" || key === "kyle")) {
        return false;
      }
      if (!q) return true;
      return (
        m.displayName.toLowerCase().includes(q) ||
        m.userId.toLowerCase().includes(q)
      );
    });
  }, [members, search, isAdmin]);

  if (!isOpen || (!isAdmin && !isMod)) return null;

  const handleApplyRemoval = async (
    member: { displayName: string; userId?: string },
    patch: {
      chatRemoved?: boolean;
      movieClubRemoved?: boolean;
      interactionsRemoved?: boolean;
    },
    label: string
  ) => {
    const key = normalizeGovernanceKey(member.displayName);
    if (busyKey) return;
    setBusyKey(key);
    try {
      const res = await setUserFeatureRestrictions({
        displayName: member.displayName,
        userId: member.userId,
        ...patch,
        reason: reasonNote.trim() || `Moderation action: ${label}`,
      });
      if (res.ok && res.doc) {
        setGovDoc(res.doc);
        if (patch.chatRemoved && member.userId) {
          void adminSetUserChatBanned({
            targetUserId: member.userId,
            targetUserName: member.displayName,
            banned: true,
          });
        }
        flash(true, `🛡️ Applied "${label}" to ${member.displayName}. Media playback & search remain untouched.`);
      } else {
        flash(false, res.error || "Could not update member restrictions.");
      }
    } finally {
      setBusyKey(null);
    }
  };

  const openReportCount = reports.filter((r) => r.status === "open").length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="RABBiT TV Moderator Control Panel"
      data-theme={appTheme}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="rabtv-vidsrc-protected fixed inset-0 z-[155000] flex items-center justify-center bg-black/88 backdrop-blur-xl p-2 sm:p-5 overflow-hidden"
    >
      <div className="relative w-full max-w-3xl max-h-[92dvh] h-[92dvh] sm:h-[85dvh] rounded-[26px] border border-cyan-400/45 bg-zinc-950 text-white shadow-2xl flex flex-col overflow-hidden p-4 sm:p-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage: `url(${CARD_FRAME_BG})`,
            backgroundSize: "100% 100%",
          }}
        />

        {/* Header */}
        <div className="relative z-10 flex items-center justify-between gap-2 pb-3 border-b border-white/12 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-lg font-black uppercase tracking-wide text-cyan-300 truncate">
              🛡️ Moderator Control Panel
            </h2>
            <p className="text-[10.5px] text-zinc-300 truncate">
              Remove Chat, Movie Club, or Comments/Reviews • Watching &amp; Search stay open
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={loading}
              onClick={() => void refreshAll(true)}
              className="h-9 px-3 rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 text-xs font-black text-white cursor-pointer"
            >
              {loading ? "..." : "↻ Sync"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3 rounded-xl border border-red-400/50 bg-red-950/80 hover:bg-red-600 text-xs font-black text-white cursor-pointer"
            >
              ✕ Close
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="relative z-10 grid grid-cols-2 gap-2 py-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setTab("members")}
            className={`h-10 rounded-xl text-xs font-black cursor-pointer transition ${
              tab === "members"
                ? "bg-gradient-to-r from-cyan-600 to-blue-600 text-white shadow-lg"
                : "border border-white/15 bg-black/65 text-zinc-300 hover:text-white"
            }`}
          >
            👥 Member Restrictions ({filteredMembers.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("reports")}
            className={`h-10 rounded-xl text-xs font-black cursor-pointer transition ${
              tab === "reports"
                ? "bg-gradient-to-r from-red-600 to-amber-600 text-white shadow-lg"
                : "border border-white/15 bg-black/65 text-zinc-300 hover:text-white"
            }`}
          >
            🚩 Reported Chats &amp; Evidence ({openReportCount} Open)
          </button>
        </div>

        {statusMsg && (
          <div
            className={`relative z-10 mb-2 rounded-xl border px-3 py-2 text-center text-xs font-extrabold shrink-0 ${
              statusMsg.ok
                ? "border-emerald-400/60 bg-emerald-950/85 text-emerald-200"
                : "border-red-400/65 bg-red-950/90 text-red-200"
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        {/* Scrollable Content */}
        <div className="relative z-10 flex-1 min-h-0 overflow-y-auto overflow-x-hidden space-y-2.5 pr-0.5">
          {tab === "members" ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search member by username..."
                  className="h-10 rounded-xl border border-white/20 bg-black/80 px-3 text-xs font-bold text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                />
                <input
                  type="text"
                  maxLength={120}
                  value={reasonNote}
                  onChange={(e) => setReasonNote(e.target.value)}
                  placeholder="Optional moderation reason note..."
                  className="h-10 rounded-xl border border-white/20 bg-black/80 px-3 text-xs font-bold text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                />
              </div>

              {filteredMembers.length === 0 ? (
                <div className="rounded-2xl border border-white/12 bg-black/60 p-8 text-center text-xs text-zinc-400">
                  No matching members found.
                </div>
              ) : (
                filteredMembers.map((m) => {
                  const key = normalizeGovernanceKey(m.displayName);
                  const r = govDoc.restrictions[key];
                  const isBusy = busyKey === key;

                  return (
                    <div
                      key={m.userId}
                      className="rounded-2xl border border-white/12 bg-black/75 p-3 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <MascotAvatar mascot={m.mascot} size="sm" rounded="full" />
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-black text-white truncate">
                              {m.displayName}
                            </p>
                            <div className="flex flex-wrap gap-1 mt-0.5">
                              {r?.chatRemoved && (
                                <span className="rounded-full bg-red-600/25 border border-red-400/60 px-2 py-0.5 text-[9.5px] font-black text-red-200">
                                  💬 Chat Removed
                                </span>
                              )}
                              {r?.movieClubRemoved && (
                                <span className="rounded-full bg-amber-600/25 border border-amber-400/60 px-2 py-0.5 text-[9.5px] font-black text-amber-200">
                                  🎬 Movie Club Removed
                                </span>
                              )}
                              {r?.interactionsRemoved && (
                                <span className="rounded-full bg-rose-600/30 border border-rose-400/70 px-2 py-0.5 text-[9.5px] font-black text-rose-200">
                                  🚫 All Social Interactions Removed
                                </span>
                              )}
                              {!r?.chatRemoved && !r?.movieClubRemoved && !r?.interactionsRemoved && (
                                <span className="text-[10px] text-emerald-300 font-bold">
                                  ✓ Full Access Active
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy || Boolean(r?.chatRemoved)}
                          onClick={() =>
                            void handleApplyRemoval(m, { chatRemoved: true }, "Remove Chat")
                          }
                          className="h-8 px-2.5 rounded-xl border border-red-400/50 bg-red-950/75 hover:bg-red-600 text-[10.5px] font-black text-white cursor-pointer disabled:opacity-40"
                        >
                          🔇 Remove Chat
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || Boolean(r?.movieClubRemoved)}
                          onClick={() =>
                            void handleApplyRemoval(
                              m,
                              { movieClubRemoved: true },
                              "Remove Movie Club"
                            )
                          }
                          className="h-8 px-2.5 rounded-xl border border-amber-400/50 bg-amber-950/75 hover:bg-amber-600 text-[10.5px] font-black text-white cursor-pointer disabled:opacity-40"
                        >
                          🎬 Remove Movie Club
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || Boolean(r?.interactionsRemoved)}
                          onClick={() =>
                            void handleApplyRemoval(
                              m,
                              {
                                chatRemoved: true,
                                movieClubRemoved: true,
                                interactionsRemoved: true,
                              },
                              "Remove All Social Interactions"
                            )
                          }
                          className="h-8 px-2.5 rounded-xl border border-rose-400/60 bg-rose-950/85 hover:bg-rose-600 text-[10.5px] font-black text-white cursor-pointer disabled:opacity-40"
                        >
                          🚫 Remove All Comments/Reviews/Chat
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </>
          ) : reports.length === 0 ? (
            <div className="rounded-2xl border border-white/12 bg-black/60 p-8 text-center text-xs text-zinc-400">
              No reported chats on the server.
            </div>
          ) : (
            reports.map((rep) => {
              const expanded = expandedReportId === rep.id;
              const transcript = rep.evidenceTranscript || [];
              return (
                <div
                  key={rep.id}
                  className={`rounded-2xl border p-3.5 space-y-2.5 ${
                    rep.status === "open"
                      ? "border-red-400/65 bg-red-950/25"
                      : "border-white/12 bg-black/65 opacity-80"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-black text-white">
                        🚩 Reported: <span className="text-red-300">{rep.reportedUserName}</span>{" "}
                        <span className="text-zinc-400 font-normal">by {rep.reporterName}</span>
                      </p>
                      <p className="text-[11px] text-amber-300 font-bold">{rep.reason}</p>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[9.5px] font-black uppercase ${
                        rep.status === "open"
                          ? "bg-red-600 text-white"
                          : "bg-emerald-700/60 text-emerald-200"
                      }`}
                    >
                      {rep.status}
                    </span>
                  </div>

                  {rep.messageSnippet && (
                    <p className="rounded-xl border border-white/10 bg-black/70 px-3 py-2 text-[11px] italic text-zinc-200">
                      &ldquo;{rep.messageSnippet}&rdquo;
                    </p>
                  )}

                  {transcript.length > 0 && (
                    <div>
                      <button
                        type="button"
                        onClick={() => setExpandedReportId(expanded ? null : rep.id)}
                        className="text-[11px] font-black text-cyan-300 hover:underline cursor-pointer"
                      >
                        {expanded
                          ? `▲ Hide Immutable Evidence Transcript (${transcript.length} msgs)`
                          : `▼ View Immutable Evidence Transcript (${transcript.length} msgs)`}
                      </button>
                      {expanded && (
                        <div className="mt-2 max-h-48 overflow-y-auto rounded-xl border border-cyan-400/30 bg-black/85 p-2.5 space-y-1.5 text-[11px]">
                          {transcript.map((m) => (
                            <div key={m.id} className="border-b border-white/8 pb-1 last:border-0">
                              <strong className="text-cyan-200">{m.senderName}:</strong>{" "}
                              <span className="text-zinc-200">{m.text}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        void handleApplyRemoval(
                          { displayName: rep.reportedUserName, userId: rep.reportedUserId },
                          {
                            chatRemoved: true,
                            movieClubRemoved: true,
                            interactionsRemoved: true,
                          },
                          `Report: ${rep.reason}`
                        ).then(() => updateChatReportStatus(rep.id, "reviewed"))
                      }
                      className="h-8 px-3 rounded-xl bg-red-600 hover:bg-red-500 text-[10.5px] font-black text-white cursor-pointer"
                    >
                      🚫 Remove All Social &amp; Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void updateChatReportStatus(
                          rep.id,
                          rep.status === "open" ? "reviewed" : "open"
                        ).then(() => refreshAll(true))
                      }
                      className="h-8 px-3 rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 text-[10.5px] font-bold text-white cursor-pointer"
                    >
                      {rep.status === "open" ? "✓ Mark Reviewed" : "↺ Reopen"}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export default ModeratorControlModal;
