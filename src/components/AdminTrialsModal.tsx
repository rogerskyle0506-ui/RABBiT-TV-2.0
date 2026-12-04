// src/components/AdminTrialsModal.tsx
import React, { useEffect, useState, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  type AppTheme,
  getSavedTheme,
  getHardwareLimits,
  getClockFormat,
  formatAppTime,
} from "@/lib/settings";
import {
  fetchTrialMonitorReport,
  setTrialRevokedState,
  setTrialManualVerified,
  generateAndPushKeyForTrial,
  formatTrialRemaining,
  TRIALS_UPDATED_EVENT,
  type TrialMonitorReport,
  type NormalizedTrialRecord,
} from "@/lib/trial-monitor";
import { triggerOpenAdminUnifiedInbox } from "@/lib/activation-chat";
import {
  pruneBloatedLiveFilesFromGist,
  migrateRootGistToMultiGist,
} from "@/lib/gist-client";

const IMG_TRL_FRAME =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-modal-frame.jpg";
const IMG_TRL_CARD =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-section-card.jpg";
const IMG_TRL_BTN_EMERALD =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-btn-emerald.jpg";
const IMG_TRL_TAB_ACTIVE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-tab-active.jpg";
const IMG_TRL_TAB_IDLE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-tab-idle.jpg";

const ADMIN_TRIALS_STYLES = `
  :root, html[data-theme="violet"] { --rabtv-atrl-filter: hue-rotate(-78deg) saturate(1.12) brightness(1.02); --rabtv-atrl-glow: rgba(168,85,247,0.42); }
  html[data-theme="red"] { --rabtv-atrl-filter: hue-rotate(0deg) saturate(1.08) brightness(1.0); --rabtv-atrl-glow: rgba(239,68,68,0.42); }
  html[data-theme="midnight"] { --rabtv-atrl-filter: hue-rotate(-132deg) saturate(1.14) brightness(1.04); --rabtv-atrl-glow: rgba(56,189,248,0.42); }
  html[data-theme="emerald"] { --rabtv-atrl-filter: hue-rotate(154deg) saturate(1.10) brightness(1.02); --rabtv-atrl-glow: rgba(16,185,129,0.42); }
  html[data-theme="amber"] { --rabtv-atrl-filter: hue-rotate(28deg) saturate(1.14) brightness(1.04); --rabtv-atrl-glow: rgba(245,158,11,0.42); }
  html[data-theme="cyan"] { --rabtv-atrl-filter: hue-rotate(-154deg) saturate(1.12) brightness(1.04); --rabtv-atrl-glow: rgba(34,211,238,0.42); }

  @keyframes rabtvAtrlBackdropIn {
    from { opacity: 0; }
    to { opacity: 1; }
  }
  @keyframes rabtvAtrlModalPop {
    0% { opacity: 0; transform: translate3d(0, 18px, 0) scale(0.95); }
    100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
  }
  @keyframes rabtvAtrlDropIn {
    0% { opacity: 0; transform: translate3d(0, -8px, 0) scale(0.985); }
    100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
  }
  @keyframes rabtvAtrlCardSlide {
    0% { opacity: 0; transform: translate3d(0, 12px, 0) scale(0.98); }
    100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
  }

  .rabtv-atrl-backdrop {
    animation: rabtvAtrlBackdropIn 180ms ease-out forwards;
  }
  .rabtv-atrl-shell {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    padding: clamp(16px, 3.8%, 26px) clamp(16px, 4.4%, 30px) !important;
    background-color: #0c0a09;
    animation: rabtvAtrlModalPop 260ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }
  .rabtv-atrl-shell-bg {
    position: absolute;
    inset: 0;
    background-image: url("${IMG_TRL_FRAME}");
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    filter: var(--rabtv-atrl-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-atrl-scroll {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior: contain;
    padding: 4px 6px 14px 6px;
  }
  .rabtv-atrl-pop-tile {
    position: relative;
    transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 200ms ease, border-color 200ms ease;
    will-change: transform;
  }
  .rabtv-atrl-pop-tile:hover,
  .rabtv-atrl-pop-tile:focus-within {
    transform: translateY(-2px) scale(1.035);
    box-shadow: 0 12px 28px rgba(0, 0, 0, 0.72), 0 0 20px var(--rabtv-atrl-glow);
    z-index: 10;
  }
  .rabtv-atrl-card {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    padding: 14px 16px;
    background-color: #0c0a09;
    animation: rabtvAtrlCardSlide 240ms cubic-bezier(0.22, 1, 0.36, 1) both;
    transition: transform 210ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 210ms ease;
    will-change: transform;
  }
  .rabtv-atrl-card:hover,
  .rabtv-atrl-card:focus-within {
    transform: translateY(-3px) scale(1.022);
    box-shadow: 0 16px 36px rgba(0, 0, 0, 0.85), 0 0 26px var(--rabtv-atrl-glow);
    z-index: 12;
  }
  .rabtv-atrl-card-bg {
    position: absolute;
    inset: 0;
    background-image: url("${IMG_TRL_CARD}");
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    filter: var(--rabtv-atrl-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-atrl-drop {
    animation: rabtvAtrlDropIn 200ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }
  .rabtv-atrl-btn {
    position: relative;
    overflow: hidden;
    background-color: #0c0a09;
    border: 0 !important;
    clip-path: polygon(8px 0%, calc(100% - 8px) 0%, 100% 8px, 100% calc(100% - 8px), calc(100% - 8px) 100%, 8px 100%, 0% calc(100% - 8px), 0% 8px);
    transition: transform 170ms cubic-bezier(0.22, 1, 0.36, 1), filter 160ms ease, box-shadow 180ms ease;
  }
  .rabtv-atrl-btn:hover:not(:disabled),
  .rabtv-atrl-btn:focus-visible:not(:disabled) {
    transform: translateY(-1px) scale(1.045);
    filter: brightness(1.12);
    box-shadow: 0 8px 20px var(--rabtv-atrl-glow);
    z-index: 10;
  }
  .rabtv-atrl-btn:active:not(:disabled) { transform: scale(0.96); }
  .rabtv-atrl-btn-art {
    position: absolute;
    inset: -2px;
    background-size: 100% 100%;
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-atrl-btn-scrim {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 78% 72% at 50% 50%, rgba(12,10,9,0.36) 0%, rgba(12,10,9,0.14) 100%);
    pointer-events: none;
    z-index: 1;
  }
  .rabtv-atrl-btn-label {
    position: relative;
    z-index: 2;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    text-shadow: 0 1px 4px rgba(12,10,9,0.96);
  }
  @media (prefers-reduced-motion: reduce) {
    .rabtv-atrl-backdrop, .rabtv-atrl-shell, .rabtv-atrl-card, .rabtv-atrl-drop {
      animation: none !important;
    }
    .rabtv-atrl-pop-tile, .rabtv-atrl-card, .rabtv-atrl-btn {
      transition: none !important;
    }
  }
`;

export interface AdminTrialsModalProps {
  isOpen: boolean;
  appTheme?: AppTheme;
  onClose: () => void;
}

type TrialFilterTab =
  | "active"
  | "flagged"
  | "expiring"
  | "expired"
  | "upgraded"
  | "all";

function formatDateNice(iso: string | undefined, clockFmt: "12h" | "24h"): string {
  if (!iso) return "Pre-update";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "Pre-update";
  return `${new Date(ms).toLocaleDateString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
  })} • ${formatAppTime(ms, clockFmt)}`;
}

export function AdminTrialsModal({
  isOpen,
  appTheme: propTheme,
  onClose,
}: AdminTrialsModalProps) {
  const [appTheme, setAppTheme] = useState<AppTheme>(() => propTheme || getSavedTheme());
  const [isLowRam, setIsLowRam] = useState(() => getHardwareLimits().effectiveMode === "low");
  const [clockFormat, setClockFormat] = useState(() => getClockFormat());

  const [report, setReport] = useState<TrialMonitorReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [slimmingGist, setSlimmingGist] = useState(false);
  const [migratingGists, setMigratingGists] = useState(false);
  const [showCloudDetails, setShowCloudDetails] = useState(false);
  const [filterTab, setFilterTab] = useState<TrialFilterTab>("all");
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  const showToast = useCallback((ok: boolean, text: string) => {
    setToast({ ok, text });
    window.setTimeout(() => setToast(null), 4000);
  }, []);

  const loadReport = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const next = await fetchTrialMonitorReport(force);
      setReport(next);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setAppTheme(propTheme || getSavedTheme());
    setIsLowRam(getHardwareLimits().effectiveMode === "low");
    setClockFormat(getClockFormat());
    setShowCloudDetails(false);
    void loadReport(true);

    const onUpdated = () => void loadReport(true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener(TRIALS_UPDATED_EVENT, onUpdated);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(TRIALS_UPDATED_EVENT, onUpdated);
      window.removeEventListener("keydown", onKey);
    };
  }, [isOpen, propTheme, loadReport, onClose]);

  const totalFlagged =
    (report?.criticalCount || 0) +
    (report?.suspiciousCount || 0) +
    (report?.watchCount || 0);

  const filteredRecords = useMemo(() => {
    const list = report?.records || [];
    const q = search.trim().toLowerCase();
    return list.filter((r) => {
      if (filterTab === "active" && r.status !== "active" && r.status !== "expiring_soon") {
        return false;
      }
      if (filterTab === "flagged" && r.highestSeverity === "none") {
        return false;
      }
      if (filterTab === "expiring" && r.status !== "expiring_soon") {
        return false;
      }
      if (filterTab === "expired" && r.status !== "expired") {
        return false;
      }
      if (filterTab === "upgraded" && r.status !== "upgraded" && r.status !== "revoked") {
        return false;
      }
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        String(r.age).includes(q) ||
        r.deviceId.toLowerCase().includes(q) ||
        r.hwFingerprint.toLowerCase().includes(q) ||
        r.deviceSignature.toLowerCase().includes(q) ||
        r.anomalies.some((a) => a.title.toLowerCase().includes(q) || a.detail.toLowerCase().includes(q))
      );
    });
  }, [report, filterTab, search]);

  if (!isOpen || typeof document === "undefined") return null;

  const diag = report?.gistDiagnostics;
  const hasRealCloudError = Boolean(diag && (!diag.configured || diag.lastError));
  const hasBloatedFiles = Boolean(diag && diag.bloatedLiveFiles.length > 0);
  const canAutoSplitGists = Boolean(
    diag && diag.configured && (diag.unmigratedFilesCount > 0 || diag.totalEstimatedBytes > 450 * 1024)
  );

  const handleAutoSplitGists = async () => {
    if (migratingGists) return;
    setMigratingGists(true);
    try {
      const res = await migrateRootGistToMultiGist();
      if (res.ok) {
        showToast(
          true,
          res.migratedFiles.length > 0 || res.prunedLiveFiles.length > 0
            ? `⚡ Split ${res.migratedFiles.length} file(s) into ${res.createdBuckets.length || "dedicated"} private Gist(s)! Core Gist: ${res.rootSizeBeforeKB} KB → ${res.rootSizeAfterKB} KB`
            : "✓ Your Cloud Gists are already cleanly split!"
        );
        await loadReport(true);
      } else {
        showToast(false, res.error || "⚠️ Could not split Gists right now.");
      }
    } finally {
      setMigratingGists(false);
    }
  };

  const handleSlimBloatedGist = async () => {
    if (slimmingGist) return;
    setSlimmingGist(true);
    try {
      const res = await pruneBloatedLiveFilesFromGist();
      if (res.ok) {
        showToast(
          true,
          res.removed.length > 0
            ? `🧹 Cleaned up extra TV files! Keys & trials are fast again.`
            : "✓ Cloud storage is already clean!"
        );
        await loadReport(true);
      } else {
        showToast(false, "⚠️ Could not clean cloud storage right now.");
      }
    } finally {
      setSlimmingGist(false);
    }
  };

  const handleCopyUser = (r: NormalizedTrialRecord) => {
    const text = `${r.name} (${r.age || "?"}) | Device: ${r.deviceId || "N/A"}`;
    try {
      void navigator.clipboard?.writeText(text);
      showToast(true, `📋 Copied: ${text}`);
    } catch {
      showToast(true, text);
    }
  };

  const handlePushLifetimeKey = async (r: NormalizedTrialRecord) => {
    if (busyId) return;
    setBusyId(r.recordId);
    try {
      const res = await generateAndPushKeyForTrial(r);
      if (res.ok && res.key) {
        try {
          void navigator.clipboard?.writeText(res.key);
        } catch {
          // ignore
        }
        showToast(
          true,
          res.pushedToChat
            ? `🔑 Key [${res.key}] sent straight to ${r.name}'s Upgrade Chat & copied!`
            : `🔑 Key [${res.key}] generated & copied for ${r.name}!`
        );
        await loadReport(true);
      } else {
        showToast(false, res.errorMsg || "Could not generate key.");
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleRevoke = async (r: NormalizedTrialRecord) => {
    if (busyId) return;
    setBusyId(r.recordId);
    try {
      const nextRevoked = !r.revoked;
      const ok = await setTrialRevokedState(
        r,
        nextRevoked,
        nextRevoked ? "Trial revoked by Admin" : ""
      );
      if (ok) {
        showToast(
          true,
          nextRevoked
            ? `⛔ Trial cut off for ${r.name}.`
            : `↺ Trial restored for ${r.name}.`
        );
        await loadReport(true);
      } else {
        showToast(false, "⚠️ Could not update this trial record.");
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleVerifiedDifferent = async (r: NormalizedTrialRecord) => {
    if (busyId) return;
    setBusyId(r.recordId);
    try {
      const ok = await setTrialManualVerified(r, !r.manualVerifiedDifferentPerson);
      if (ok) {
        showToast(
          true,
          !r.manualVerifiedDifferentPerson
            ? `✓ Marked ${r.name} as a separate person.`
            : `↺ Restored watch checks for ${r.name}.`
        );
        await loadReport(true);
      } else {
        showToast(false, "⚠️ Could not update record.");
      }
    } finally {
      setBusyId(null);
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
      className={`rabtv-vidsrc-protected rabtv-atrl-backdrop fixed inset-0 flex items-center justify-center bg-black/86 p-2 sm:p-5 ${
        isLowRam ? "" : "backdrop-blur-xl"
      } overflow-hidden`}
      role="dialog"
      aria-modal="true"
      aria-label="Live Trials and Anti-Bypass Monitor"
    >
      <style>{ADMIN_TRIALS_STYLES}</style>
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      <div className="rabtv-atrl-shell relative z-10 w-full max-w-4xl rounded-[26px] text-white max-h-[93dvh] h-[93dvh] sm:h-[88dvh] flex flex-col shadow-2xl">
        <div className="rabtv-atrl-shell-bg" aria-hidden="true" />

        <div className="relative z-10 flex flex-col flex-1 min-h-0 gap-2 overflow-hidden">
          {/* PINNED SLIM 1-ROW HEADER ONLY — Everything below scrolls effortlessly! */}
          <div className="flex items-center justify-between gap-2 shrink-0 border-b border-white/12 pb-2">
            <div className="min-w-0">
              <h2 className="text-sm sm:text-lg font-black uppercase tracking-tight text-amber-300 truncate">
                ⏳ Live Trials
              </h2>
              <p className="text-[10px] text-zinc-300 truncate">
                Active, expired &amp; flagged trials
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={loading}
                onClick={() => void loadReport(true)}
                className="rabtv-atrl-btn px-2.5 sm:px-3 py-1.5 text-[11px] font-extrabold text-white disabled:opacity-45 cursor-pointer"
              >
                <span
                  className="rabtv-atrl-btn-art"
                  style={{
                    backgroundImage: `url(${IMG_TRL_TAB_IDLE})`,
                    filter: "var(--rabtv-atrl-filter)",
                  }}
                />
                <span className="rabtv-atrl-btn-scrim" />
                <span className="rabtv-atrl-btn-label">
                  {loading ? "..." : "↻ Sync"}
                </span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rabtv-atrl-btn px-2.5 sm:px-3 py-1.5 text-[11px] font-extrabold text-white cursor-pointer"
              >
                <span
                  className="rabtv-atrl-btn-art"
                  style={{
                    backgroundImage: `url(${IMG_TRL_TAB_IDLE})`,
                    filter: "var(--rabtv-atrl-filter)",
                  }}
                />
                <span className="rabtv-atrl-btn-scrim" />
                <span className="rabtv-atrl-btn-label">✕ Close</span>
              </button>
            </div>
          </div>

          {/* UNIFIED SMOOTH SCROLLING BODY (Zero 0px Collapse on Phones!) */}
          <div className="rabtv-atrl-scroll space-y-2.5 scrollbar-none">
            {/* SIMPLIFIED 1-LINE CLOUD STATUS PILL (Plain English, Zero Technical Noise!) */}
            {report && (
              <div className="space-y-1.5">
                <div
                  className={`rounded-2xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] transition ${
                    hasRealCloudError
                      ? "bg-red-950/90 border-red-400/75 text-red-100"
                      : hasBloatedFiles
                        ? "bg-amber-950/85 border-amber-400/70 text-amber-100"
                        : "bg-black/75 border-white/15 text-zinc-200"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setShowCloudDetails((v) => !v)}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        hasRealCloudError
                          ? "bg-red-400 animate-ping"
                          : hasBloatedFiles
                            ? "bg-amber-400"
                            : "bg-emerald-400"
                      }`}
                    />
                    <span className="font-extrabold truncate">
                      {hasRealCloudError
                        ? !diag?.configured
                          ? "Cloud Keys Missing in Build"
                          : "Cloud Sync Issue — Tap for Details"
                        : hasBloatedFiles
                          ? "Extra TV files slowing down keys"
                          : `Cloud Synced • ${report.activeKeysCount} Active Keys • ${report.usedKeysCount} Used`}
                    </span>
                    <span
                      className={`text-[9.5px] text-zinc-400 shrink-0 transition-transform duration-200 ${
                        showCloudDetails ? "rotate-180" : ""
                      }`}
                    >
                      ▼
                    </span>
                  </button>

                  {canAutoSplitGists ? (
                    <button
                      type="button"
                      disabled={migratingGists}
                      onClick={() => void handleAutoSplitGists()}
                      className="shrink-0 rounded-xl bg-cyan-500 hover:bg-cyan-400 px-2.5 py-1 text-[10.5px] font-black text-black cursor-pointer disabled:opacity-50"
                    >
                      {migratingGists ? "Splitting..." : "⚡ Auto-Split Gists"}
                    </button>
                  ) : hasBloatedFiles ? (
                    <button
                      type="button"
                      disabled={slimmingGist}
                      onClick={() => void handleSlimBloatedGist()}
                      className="shrink-0 rounded-xl bg-amber-500 hover:bg-amber-400 px-2.5 py-1 text-[10.5px] font-black text-black cursor-pointer disabled:opacity-50"
                    >
                      {slimmingGist ? "Cleaning..." : "🧹 Clean Up"}
                    </button>
                  ) : null}
                </div>

                {showCloudDetails && diag && (
                  <div className="rabtv-atrl-drop rounded-xl border border-white/15 bg-black/80 px-3 py-2 text-[10.5px] text-zinc-300 space-y-1">
                    {diag.lastError ? (
                      <p className="text-red-300 font-bold">Issue: {diag.lastError}</p>
                    ) : (
                      <p className="text-emerald-300 font-bold">
                        ✓ Connected cleanly — all keys and trials are up to date.
                      </p>
                    )}
                    <p>
                      Keys: <strong className="text-white">{report.activeKeysCount} active</strong> /{" "}
                      <strong className="text-white">{report.usedKeysCount} used</strong> ({report.totalKeysCount} total) • Storage:{" "}
                      <strong className="text-white">{Math.round(diag.totalEstimatedBytes / 1024)} KB</strong>
                    </p>
                    {diag.activeBuckets && diag.activeBuckets.length > 0 && (
                      <p className="text-[10px] text-cyan-300 font-bold">
                        Active Gists ({diag.activeBuckets.length}):{" "}
                        {diag.activeBuckets
                          .map((b) => `${b.bucket} (${b.fileCount})`)
                          .join(" • ")}
                      </p>
                    )}
                    {diag.largestFiles && diag.largestFiles.length > 0 && (
                      <p className="text-[10px] text-zinc-400">
                        Largest on Core:{" "}
                        {diag.largestFiles
                          .slice(0, 3)
                          .map((f) => `${f.name} (${f.kb} KB)`)
                          .join(" • ")}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Compact Watchdog Status Strip */}
            {report && (
              <div
                className={`rounded-2xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] ${
                  report.criticalCount > 0
                    ? "bg-red-950/90 border-red-400/80 text-red-100"
                    : report.suspiciousCount > 0 || report.watchCount > 0
                      ? "bg-amber-950/85 border-amber-400/70 text-amber-100"
                      : "bg-emerald-950/75 border-emerald-400/45 text-emerald-200"
                }`}
              >
                <span className="font-extrabold min-w-0 flex-1">
                  {report.criticalCount > 0
                    ? `🚨 ${report.criticalCount} bypass / duplicate device alert(s)`
                    : report.suspiciousCount > 0 || report.watchCount > 0
                      ? `⚠️ ${report.suspiciousCount + report.watchCount} trial(s) flagged for review`
                      : `🛡️ Watchdog All Clear (${report.records.length} trial${report.records.length === 1 ? "" : "s"})`}
                </span>
                {totalFlagged > 0 && filterTab !== "flagged" && (
                  <button
                    type="button"
                    onClick={() => setFilterTab("flagged")}
                    className="shrink-0 rounded-xl bg-black/75 hover:bg-black border border-white/25 px-2.5 py-1 text-[10px] font-black text-white cursor-pointer"
                  >
                    View {totalFlagged} →
                  </button>
                )}
              </div>
            )}

            {/* Interactive Pop-Out KPI Tiles */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => setFilterTab("active")}
                className="rabtv-atrl-pop-tile text-left rounded-xl border border-emerald-500/35 bg-black/75 px-3 py-2 cursor-pointer"
              >
                <span className="block text-[9.5px] font-bold uppercase text-zinc-400">Active Trials</span>
                <strong className="text-lg font-black text-emerald-300">
                  {report?.activeCount ?? 0}
                </strong>
                <span className="ml-1.5 text-[10px] text-amber-300 font-bold">
                  ({report?.expiringSoonCount ?? 0} &lt;24h)
                </span>
              </button>
              <button
                type="button"
                onClick={() => setFilterTab("flagged")}
                className="rabtv-atrl-pop-tile text-left rounded-xl border border-red-500/35 bg-black/75 px-3 py-2 cursor-pointer"
              >
                <span className="block text-[9.5px] font-bold uppercase text-zinc-400">Flagged</span>
                <strong className="text-lg font-black text-red-400">
                  {(report?.criticalCount ?? 0) + (report?.suspiciousCount ?? 0)}
                </strong>
                <span className="ml-1.5 text-[10px] text-amber-300 font-bold">
                  + {report?.watchCount ?? 0} watch
                </span>
              </button>
              <button
                type="button"
                onClick={() => setFilterTab("upgraded")}
                className="rabtv-atrl-pop-tile text-left rounded-xl border border-cyan-500/35 bg-black/75 px-3 py-2 cursor-pointer"
              >
                <span className="block text-[9.5px] font-bold uppercase text-zinc-400">Upgraded</span>
                <strong className="text-lg font-black text-cyan-300">
                  {report?.upgradedCount ?? 0}
                </strong>
              </button>
              <button
                type="button"
                onClick={() => setFilterTab("all")}
                className="rabtv-atrl-pop-tile text-left rounded-xl border border-white/15 bg-black/75 px-3 py-2 cursor-pointer"
              >
                <span className="block text-[9.5px] font-bold uppercase text-zinc-400">Total / Expired</span>
                <strong className="text-lg font-black text-white">
                  {report?.records.length ?? 0}
                </strong>
                <span className="ml-1.5 text-[10px] text-zinc-400 font-bold">
                  ({report?.expiredCount ?? 0} exp)
                </span>
              </button>
            </div>

            {/* Filter Pills + Search */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-1 px-0.5">
                {(
                  [
                    { id: "all" as TrialFilterTab, label: `All (${report?.records.length ?? 0})` },
                    { id: "active" as TrialFilterTab, label: `🟢 Active (${report?.activeCount ?? 0})` },
                    { id: "flagged" as TrialFilterTab, label: `🚨 Flagged (${totalFlagged})` },
                    { id: "expiring" as TrialFilterTab, label: `⏰ <24h (${report?.expiringSoonCount ?? 0})` },
                    { id: "expired" as TrialFilterTab, label: `Expired (${report?.expiredCount ?? 0})` },
                    { id: "upgraded" as TrialFilterTab, label: `Upgraded` },
                  ]
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setFilterTab(t.id)}
                    className="rabtv-atrl-btn shrink-0 px-2.5 py-1.5 text-[10.5px] font-extrabold text-white cursor-pointer"
                  >
                    <span
                      className="rabtv-atrl-btn-art"
                      style={{
                        backgroundImage: `url(${
                          filterTab === t.id ? IMG_TRL_TAB_ACTIVE : IMG_TRL_TAB_IDLE
                        })`,
                        filter: "var(--rabtv-atrl-filter)",
                      }}
                    />
                    <span className="rabtv-atrl-btn-scrim" />
                    <span className="rabtv-atrl-btn-label whitespace-nowrap">{t.label}</span>
                  </button>
                ))}
              </div>

              <input
                type="text"
                dir="ltr"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, age, Device ID..."
                className="sm:w-60 w-full rounded-xl border border-white/15 bg-black/75 px-3 py-2 text-xs font-bold text-white placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            {toast && (
              <div
                className={`rabtv-atrl-drop rounded-xl border px-3 py-1.5 text-center text-xs font-extrabold ${
                  toast.ok
                    ? "bg-emerald-950/90 border-emerald-400/55 text-emerald-200"
                    : "bg-red-950/90 border-red-400/55 text-red-200"
                }`}
              >
                {toast.text}
              </div>
            )}

            {/* Trial Cards List */}
            <div className="space-y-2.5 pt-0.5">
              {loading && !report ? (
                <div className="rounded-2xl border border-white/10 bg-black/60 p-8 text-center text-xs text-zinc-300 font-bold">
                  Scanning trials...
                </div>
              ) : filteredRecords.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-black/60 p-8 text-center text-xs text-zinc-400 space-y-1">
                  <p className="font-bold text-zinc-200">No trials in this filter.</p>
                  <p>Switch to &ldquo;All&rdquo; to see active, expired, and upgraded trials.</p>
                </div>
              ) : (
                filteredRecords.map((r, cardIdx) => {
                  const isBusy = busyId === r.recordId;
                  const borderAccent =
                    r.highestSeverity === "critical"
                      ? "ring-2 ring-red-500/90"
                      : r.highestSeverity === "suspicious"
                        ? "ring-2 ring-orange-400/85"
                        : r.highestSeverity === "watch"
                          ? "ring-1 ring-amber-300/75"
                          : "";

                  return (
                    <div
                      key={r.recordId}
                      style={{ animationDelay: `${Math.min(cardIdx, 6) * 35}ms` }}
                      className={`rabtv-atrl-card rounded-2xl ${borderAccent}`}
                    >
                      <div className="rabtv-atrl-card-bg" aria-hidden="true" />

                      <div className="relative z-10 space-y-2.5">
                        {/* Top Row: Identity + Status Badges */}
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-sm font-black text-white">
                                👤 {r.name}
                              </span>
                              <span className="rounded-md bg-white/10 border border-white/15 px-1.5 py-0.5 text-[10px] font-extrabold text-cyan-200">
                                Age {r.age || "?"}
                              </span>
                              {r.isLegacyFormat && (
                                <span className="rounded-md bg-purple-950/85 border border-purple-400/45 px-1.5 py-0.5 text-[9.5px] font-extrabold text-purple-200">
                                  🕰️ Legacy
                                </span>
                              )}
                              {r.manualVerifiedDifferentPerson && (
                                <span className="rounded-md bg-emerald-950/85 border border-emerald-400/45 px-1.5 py-0.5 text-[9.5px] font-extrabold text-emerald-300">
                                  ✓ Verified
                                </span>
                              )}
                            </div>
                            <p className="text-[10.5px] text-zinc-300 mt-0.5">
                              📱 {r.deviceSignature} • <strong className="text-white">{r.appVersion}</strong>
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                            {r.status === "active" && (
                              <span className="rounded-full bg-emerald-500/20 border border-emerald-400/60 px-2.5 py-0.5 text-[10px] font-black text-emerald-300">
                                🟢 {formatTrialRemaining(r.remainingMs)}
                              </span>
                            )}
                            {r.status === "expiring_soon" && (
                              <span className="rounded-full bg-amber-500/25 border border-amber-400/70 px-2.5 py-0.5 text-[10px] font-black text-amber-200">
                                ⏰ {formatTrialRemaining(r.remainingMs)}
                              </span>
                            )}
                            {r.status === "expired" && (
                              <span className="rounded-full bg-zinc-800 border border-white/15 px-2.5 py-0.5 text-[10px] font-black text-zinc-300">
                                ⌛ Expired
                              </span>
                            )}
                            {r.status === "upgraded" && (
                              <span className="rounded-full bg-cyan-500/20 border border-cyan-400/60 px-2.5 py-0.5 text-[10px] font-black text-cyan-200">
                                ✅ Lifetime ({r.upgradedKey})
                              </span>
                            )}
                            {r.status === "revoked" && (
                              <span className="rounded-full bg-red-600/35 border border-red-400/80 px-2.5 py-0.5 text-[10px] font-black text-red-200">
                                ⛔ Revoked
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Watchdog Flags (if any) */}
                        {r.anomalies.length > 0 && (
                          <div className="space-y-1.5">
                            {r.anomalies.map((flag, idx) => (
                              <div
                                key={`${r.recordId}-flag-${idx}`}
                                className={`rounded-xl border px-3 py-2 text-[11px] leading-snug ${
                                  flag.severity === "critical"
                                    ? "bg-red-950/90 border-red-400/75 text-red-100"
                                    : flag.severity === "suspicious"
                                      ? "bg-orange-950/85 border-orange-400/70 text-orange-100"
                                      : "bg-amber-950/75 border-amber-300/60 text-amber-100"
                                }`}
                              >
                                <p className="font-black">{flag.title}</p>
                                <p className="opacity-90 mt-0.5">{flag.detail}</p>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Compact Details Grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 rounded-xl bg-black/75 border border-white/10 p-2.5 text-[10.5px]">
                          <div className="font-mono text-zinc-300 truncate" title={r.deviceId}>
                            <span className="text-zinc-500">Device:</span>{" "}
                            <strong className="text-white">{r.deviceId || "Legacy"}</strong>
                          </div>
                          <div className="text-zinc-300">
                            <span className="text-zinc-500">Started:</span>{" "}
                            {formatDateNice(r.claimedAt, clockFormat)}
                          </div>
                          <div className="text-zinc-300">
                            <span className="text-zinc-500">Expires:</span>{" "}
                            {formatDateNice(r.expiresAt, clockFormat)}
                          </div>
                          {r.lastSeenAt && (
                            <div className="text-zinc-300">
                              <span className="text-zinc-500">Last Seen:</span>{" "}
                              {formatDateNice(r.lastSeenAt, clockFormat)}
                            </div>
                          )}
                        </div>

                        {/* 1-Tap Admin Actions */}
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <button
                            type="button"
                            onClick={() => handleCopyUser(r)}
                            className="rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 px-2.5 py-1.5 text-[10.5px] font-extrabold text-cyan-200 cursor-pointer transition hover:scale-105"
                          >
                            📋 Copy
                          </button>

                          {r.status !== "upgraded" && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handlePushLifetimeKey(r)}
                              className="rabtv-atrl-btn px-3 py-1.5 text-[10.5px] font-black text-white disabled:opacity-45 cursor-pointer"
                            >
                              <span
                                className="rabtv-atrl-btn-art"
                                style={{ backgroundImage: `url(${IMG_TRL_BTN_EMERALD})` }}
                              />
                              <span className="rabtv-atrl-btn-scrim" />
                              <span className="rabtv-atrl-btn-label">
                                {isBusy ? "..." : "🔑 Push Key"}
                              </span>
                            </button>
                          )}

                          {r.linkedChatThreadId && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                triggerOpenAdminUnifiedInbox("chats", r.linkedChatThreadId);
                              }}
                              className="rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 px-2.5 py-1.5 text-[10.5px] font-extrabold text-amber-200 cursor-pointer transition hover:scale-105"
                            >
                              💬 Chat
                            </button>
                          )}

                          {(r.highestSeverity === "watch" ||
                            r.highestSeverity === "suspicious" ||
                            r.manualVerifiedDifferentPerson) && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleVerifiedDifferent(r)}
                              className="rounded-xl bg-emerald-950/80 hover:bg-emerald-900 border border-emerald-400/45 px-2.5 py-1.5 text-[10.5px] font-extrabold text-emerald-200 cursor-pointer transition hover:scale-105"
                            >
                              {r.manualVerifiedDifferentPerson
                                ? "↺ Undo Verified"
                                : "✓ Different Person"}
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleRevoke(r)}
                            className={`ml-auto rounded-xl border px-2.5 py-1.5 text-[10.5px] font-extrabold cursor-pointer transition hover:scale-105 ${
                              r.revoked
                                ? "bg-emerald-600/25 border-emerald-400/55 text-emerald-200"
                                : "bg-red-950/80 hover:bg-red-800 border-red-400/55 text-red-200"
                            }`}
                          >
                            {r.revoked ? "↺ Restore" : "⛔ Revoke"}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(modal, portalHost);
}

export default AdminTrialsModal;