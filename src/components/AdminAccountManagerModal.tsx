// src/components/AdminAccountManagerModal.tsx
/**
 * ============================================================================
 * RABBiT TV — ADMIN ACCOUNT MANAGER & REDUNDANT DUPLICATE DELETION TOOL
 * ============================================================================
 * Launched directly from the Admin Sidebar ("👑 Admin Live Command & Watchdog").
 * - Lists every raw account across Web Logins, Rabbit Messenger, Movie Club,
 *   Referrals, Trials, and Activations.
 * - Highlights repeat/redundant accounts (e.g. Bugz x3, Rabbit x3, Kyle x2).
 * - Lets Admin delete any individual redundant account OR purge all redundant
 *   duplicates across the GitHub Gist in 1 tap (preserving the primary account).
 * - Viewport-locked across phones (100dvh), tablets, PCs, Xbox/PS & TVs.
 */

import React, { useEffect, useMemo, useState, useCallback, useRef } from "react";
import { resolveRepoAsset } from "@/lib/assets";
import { MascotAvatar } from "@/components/MascotAvatar";
import type { AppTheme } from "@/lib/settings";
import {
  fetchAllRawAccountsForAdmin,
  adminDeleteAccountRecords,
  adminPurgeAllRedundantDuplicates,
  type AdminRawAccountRecord,
  type AdminAccountSourceKind,
} from "@/lib/user-chat-service";

const ASSETS = {
  cardFrame: resolveRepoAsset(
    "rabbit-tv-community-card-frame.jpg",
    "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-community-card-frame.jpg"
  ),
  headerWall: resolveRepoAsset(
    "rootheaderrabbittv.jpg",
    "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rootheaderrabbittv.jpg"
  ),
  logo: resolveRepoAsset(
    "homelogo.png",
    "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/homelogo.png"
  ),
};

const ACCOUNT_MGR_STYLES = `
  .rabtv-acct-backdrop {
    position: fixed;
    inset: 0;
    z-index: 2147483645;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(5, 4, 8, 0.90);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    padding: 0;
    box-sizing: border-box;
    overflow: hidden;
  }

  .rabtv-acct-shell {
    position: relative;
    width: 100vw;
    height: 100vh;
    height: 100dvh;
    max-width: 100vw;
    max-height: 100dvh;
    display: flex;
    flex-direction: column;
    background-color: #0b0a0e;
    overflow: hidden;
    box-sizing: border-box;
    padding-top: env(safe-area-inset-top, 0px);
    padding-bottom: env(safe-area-inset-bottom, 0px);
    padding-left: env(safe-area-inset-left, 0px);
    padding-right: env(safe-area-inset-right, 0px);
  }

  .rabtv-acct-frame-bg {
    position: absolute;
    inset: 0;
    background-image: url("${ASSETS.cardFrame}");
    background-size: 100% 100%;
    background-repeat: no-repeat;
    opacity: 0.22;
    filter: var(--rabtv-wrap-filter);
    pointer-events: none;
    z-index: 0;
  }

  @media (min-width: 768px) {
    .rabtv-acct-backdrop {
      padding: clamp(12px, 2.5dvh, 28px) clamp(16px, 3vw, 36px);
    }
    .rabtv-acct-shell {
      width: min(96vw, 920px);
      height: min(90dvh, 800px);
      border-radius: 26px;
      border: 1.5px solid rgba(255, 255, 255, 0.18);
      box-shadow: 0 28px 90px rgba(0, 0, 0, 0.95);
    }
  }
`;

type SourceFilter = "all" | "duplicates" | AdminAccountSourceKind;

function sourceBadgeMeta(kind: AdminAccountSourceKind): {
  label: string;
  cls: string;
} {
  switch (kind) {
    case "web":
      return {
        label: "🌐 Web Login",
        cls: "bg-cyan-950/85 border-cyan-400/55 text-cyan-200",
      };
    case "messenger":
      return {
        label: "💬 Messenger",
        cls: "bg-purple-950/85 border-purple-400/55 text-purple-200",
      };
    case "movie_club":
      return {
        label: "🎬 Movie Club",
        cls: "bg-amber-950/85 border-amber-400/55 text-amber-200",
      };
    case "referral":
      return {
        label: "💸 Referral",
        cls: "bg-emerald-950/85 border-emerald-400/55 text-emerald-200",
      };
    case "trial":
      return {
        label: "⏳ Trial",
        cls: "bg-orange-950/85 border-orange-400/55 text-orange-200",
      };
    case "activation":
    default:
      return {
        label: "🔐 Activation",
        cls: "bg-zinc-900 border-zinc-400/45 text-zinc-200",
      };
  }
}

function formatDateShort(ms: number): string {
  if (!ms) return "Unknown date";
  try {
    return new Date(ms).toLocaleDateString([], {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

export function AdminAccountManagerModal({
  isOpen,
  appTheme = "violet",
  onClose,
}: {
  isOpen: boolean;
  appTheme?: AppTheme;
  onClose: () => void;
}) {
  const [records, setRecords] = useState<AdminRawAccountRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [filter, setFilter] = useState<SourceFilter>("duplicates");
  const [search, setSearch] = useState("");
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [confirmPurgeAll, setConfirmPurgeAll] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const bannerTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    };
  }, []);

  const flashBanner = useCallback((ok: boolean, text: string) => {
    setStatusBanner({ ok, text });
    if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => {
      setStatusBanner((cur) => (cur?.text === text ? null : cur));
      bannerTimerRef.current = null;
    }, 4500);
  }, []);

  const loadAccounts = useCallback(async (force = true) => {
    setLoading(true);
    try {
      const res = await fetchAllRawAccountsForAdmin(force);
      if (res.ok) {
        setRecords(res.records);
        const dupCount = res.records.filter(
          (r) => r.isDuplicate && !r.isPrimaryInGroup
        ).length;
        if (dupCount === 0) {
          setFilter((prev) => (prev === "duplicates" ? "all" : prev));
        }
      } else {
        flashBanner(false, res.error || "Could not load accounts.");
      }
    } finally {
      setLoading(false);
    }
  }, [flashBanner]);

  useEffect(() => {
    if (!isOpen) return;
    setConfirmDeleteKey(null);
    setConfirmPurgeAll(false);
    void loadAccounts(false);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, loadAccounts, onClose]);

  const redundantCount = useMemo(
    () => records.filter((r) => r.isDuplicate && !r.isPrimaryInGroup).length,
    [records]
  );

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (filter === "duplicates" && !r.isDuplicate) return false;
      if (filter !== "all" && filter !== "duplicates" && r.sourceKind !== filter) {
        return false;
      }
      if (!q) return true;
      return [
        r.displayName,
        r.userId,
        r.rawId,
        r.sourceFile,
        r.platformLabel,
        r.detailNote || "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [records, filter, search]);

  if (!isOpen) return null;

  const handleDeleteSingle = async (rec: AdminRawAccountRecord) => {
    if (busyKey) return;
    setBusyKey(rec.recordKey);
    setConfirmDeleteKey(null);
    try {
      const res = await adminDeleteAccountRecords([rec]);
      if (res.ok) {
        setRecords((prev) => {
          const remaining = prev.filter((x) => x.recordKey !== rec.recordKey);
          const groupCounts = new Map<string, number>();
          for (const item of remaining) {
            groupCounts.set(item.canonicalGroup, (groupCounts.get(item.canonicalGroup) || 0) + 1);
          }
          const seenPrimary = new Set<string>();
          return remaining.map((item) => {
            const cnt = groupCounts.get(item.canonicalGroup) || 1;
            const isPrimary = !seenPrimary.has(item.canonicalGroup);
            seenPrimary.add(item.canonicalGroup);
            return {
              ...item,
              isDuplicate: cnt > 1,
              duplicateCount: cnt,
              isPrimaryInGroup: isPrimary,
            };
          });
        });
        flashBanner(
          true,
          `🗑️ Permanently deleted "${rec.displayName}" from ${rec.sourceFile} & tombstoned ID.`
        );
      } else {
        flashBanner(false, res.error || "Could not delete account.");
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handlePurgeAllDuplicates = async () => {
    if (busyKey) return;
    setBusyKey("__purge_all__");
    setConfirmPurgeAll(false);
    try {
      const res = await adminPurgeAllRedundantDuplicates();
      if (res.ok) {
        flashBanner(
          true,
          `🧹 Cleaned ${res.removedCount} redundant duplicate account(s) across ${res.touchedFiles.length} Gist file(s)! Primary accounts preserved.`
        );
        await loadAccounts(true);
      } else {
        flashBanner(false, res.error || "Could not purge duplicates.");
      }
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Admin Account Manager and Duplicate Cleaner"
      data-theme={appTheme}
      className="rabtv-acct-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <style>{ACCOUNT_MGR_STYLES}</style>

      <div className="rabtv-acct-shell text-white">
        <div className="rabtv-acct-frame-bg" aria-hidden="true" />

        {/* HEADER */}
        <div className="relative z-10 flex items-center justify-between gap-2.5 px-4 py-3 border-b border-white/15 bg-black/90 shrink-0 overflow-hidden">
          <div
            className="absolute inset-0 bg-cover bg-center opacity-25 pointer-events-none"
            style={{ backgroundImage: `url(${ASSETS.headerWall})` }}
            aria-hidden="true"
          />
          <div className="relative z-10 flex items-center gap-2.5 min-w-0">
            <img
              src={ASSETS.logo}
              alt="RABBiT TV"
              className="h-8 w-auto object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-black uppercase tracking-wide text-amber-300 truncate">
                  🗑️ Manage &amp; Delete Accounts
                </h2>
                {redundantCount > 0 && (
                  <span className="rounded-full bg-red-600/90 border border-red-300/60 px-2 py-0.5 text-[10px] font-black text-white shrink-0">
                    ⚠️ {redundantCount} Redundant
                  </span>
                )}
              </div>
              <p className="text-[10.5px] text-zinc-300 truncate">
                Delete test or duplicate accounts across Web, Messenger, Movie Club, Trials &amp; Referrals
              </p>
            </div>
          </div>

          <div className="relative z-10 flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={loading || Boolean(busyKey)}
              onClick={() => void loadAccounts(true)}
              className="h-9 px-3 rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 text-xs font-extrabold text-white cursor-pointer disabled:opacity-45"
            >
              {loading ? "..." : "↻ Sync"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3 rounded-xl border border-red-400/55 bg-red-950/85 hover:bg-red-600 text-xs font-black text-white cursor-pointer"
            >
              ✕ Close
            </button>
          </div>
        </div>

        {/* FILTER + SEARCH + 1-TAP DEDUPE BAR */}
        <div className="relative z-10 px-4 py-3 border-b border-white/10 bg-zinc-950/92 space-y-2.5 shrink-0">
          {statusBanner && (
            <div
              className={`rounded-xl border px-3 py-2 text-xs font-extrabold text-center ${
                statusBanner.ok
                  ? "bg-emerald-950/90 border-emerald-400/55 text-emerald-200"
                  : "bg-red-950/90 border-red-400/60 text-red-200"
              }`}
            >
              {statusBanner.text}
            </div>
          )}

          {/* 1-Tap Clean All Redundant Duplicates */}
          {redundantCount > 0 && (
            <div className="rounded-2xl border border-amber-400/50 bg-amber-950/35 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <p className="font-black text-amber-300">
                  🧹 {redundantCount} Redundant Duplicate Account
                  {redundantCount === 1 ? "" : "s"} Detected
                </p>
                <p className="text-[11px] text-zinc-200">
                  Auto-clean keeps the single primary account for each username and permanently deletes stale duplicate records.
                </p>
              </div>
              {confirmPurgeAll ? (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={Boolean(busyKey)}
                    onClick={() => void handlePurgeAllDuplicates()}
                    className="h-9 px-3 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-black text-white cursor-pointer disabled:opacity-45"
                  >
                    {busyKey === "__purge_all__" ? "Cleaning..." : "Yes, Purge All"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmPurgeAll(false)}
                    className="h-9 px-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={Boolean(busyKey)}
                  onClick={() => setConfirmPurgeAll(true)}
                  className="h-9 px-3.5 rounded-xl bg-gradient-to-r from-red-600 to-amber-500 hover:brightness-110 text-xs font-black text-white cursor-pointer shrink-0 disabled:opacity-45"
                >
                  🧹 Clean All Duplicates ({redundantCount})
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "duplicates", label: `⚠️ Duplicates (${records.filter((r) => r.isDuplicate).length})` },
                { id: "all", label: `All (${records.length})` },
                { id: "web", label: "🌐 Web" },
                { id: "messenger", label: "💬 Messenger" },
                { id: "movie_club", label: "🎬 Club" },
                { id: "trial", label: "⏳ Trials" },
                { id: "referral", label: "💸 Referrals" },
              ] as { id: SourceFilter; label: string }[]
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`rounded-lg border px-2.5 py-1 text-[10.5px] font-extrabold cursor-pointer transition ${
                  filter === f.id
                    ? "bg-amber-500/25 border-amber-400 text-amber-200"
                    : "bg-black/70 border-white/15 text-zinc-300 hover:bg-white/10"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <input
            type="search"
            dir="ltr"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search username, device ID, or Gist file (e.g. Bugz, Rabbit, Kyle)..."
            className="w-full h-10 rounded-xl border border-white/20 bg-black/85 px-3.5 text-sm font-bold text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
          />
        </div>

        {/* SCROLLABLE ACCOUNTS LIST */}
        <div className="relative z-10 flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4 space-y-2 scrollbar-none">
          {loading && records.length === 0 ? (
            <div className="py-16 text-center text-xs text-zinc-400">
              Scanning all Gist account registries...
            </div>
          ) : filteredRecords.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-black/60 p-8 text-center space-y-1.5 text-xs text-zinc-400">
              <p className="text-2xl">✨</p>
              <p className="font-bold text-zinc-200">No accounts in this view.</p>
              <p>Switch to &ldquo;All&rdquo; to browse every active member account.</p>
            </div>
          ) : (
            filteredRecords.map((rec) => {
              const badge = sourceBadgeMeta(rec.sourceKind);
              const isConfirming = confirmDeleteKey === rec.recordKey;
              const isBusy = busyKey === rec.recordKey;

              return (
                <div
                  key={rec.recordKey}
                  className={`rounded-2xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    rec.isDuplicate && !rec.isPrimaryInGroup
                      ? "border-amber-400/55 bg-amber-950/20"
                      : "border-white/12 bg-zinc-950/85"
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <MascotAvatar
                      mascot={rec.mascot}
                      size="sm"
                      rounded="full"
                      className="shrink-0 mt-0.5"
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <strong className="text-xs sm:text-sm font-black text-white truncate">
                          {rec.displayName}
                        </strong>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[9.5px] font-black uppercase ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                        {rec.isDuplicate && rec.isPrimaryInGroup && (
                          <span className="rounded-full bg-emerald-950/90 border border-emerald-400/55 px-2 py-0.5 text-[9px] font-black uppercase text-emerald-200">
                            ★ Primary (Keep)
                          </span>
                        )}
                        {rec.isDuplicate && !rec.isPrimaryInGroup && (
                          <span className="rounded-full bg-red-950/90 border border-red-400/65 px-2 py-0.5 text-[9px] font-black uppercase text-red-200">
                            Redundant Copy (x{rec.duplicateCount})
                          </span>
                        )}
                      </div>
                      <p className="text-[10.5px] text-zinc-300 truncate">
                        {rec.detailNote || rec.platformLabel} • {formatDateShort(rec.lastActiveAt)}
                      </p>
                      <p className="font-mono text-[9.5px] text-zinc-500 break-all">
                        ID: {rec.userId} • File: {rec.sourceFile}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 justify-end">
                    {isConfirming ? (
                      <>
                        <button
                          type="button"
                          disabled={Boolean(busyKey)}
                          onClick={() => void handleDeleteSingle(rec)}
                          className="h-9 px-3 rounded-xl bg-red-600 hover:bg-red-500 text-[11px] font-black text-white cursor-pointer disabled:opacity-45"
                        >
                          {isBusy ? "Deleting..." : "Confirm Delete"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteKey(null)}
                          className="h-9 px-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-[11px] font-bold text-white cursor-pointer"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => setConfirmDeleteKey(rec.recordKey)}
                        className="h-9 px-3 rounded-xl border border-red-400/60 bg-red-950/80 hover:bg-red-600 text-[11px] font-black text-red-100 hover:text-white cursor-pointer disabled:opacity-45 transition"
                      >
                        🗑️ Delete
                      </button>
                    )}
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

export default AdminAccountManagerModal;