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
import { pruneBloatedLiveFilesFromGist } from "@/lib/gist-client";

const IMG_TRL_FRAME =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-modal-frame.jpg";
const IMG_TRL_CARD =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-section-card.jpg";
const IMG_TRL_BTN_PRIMARY =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-btn-primary.jpg";
const IMG_TRL_BTN_EMERALD =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-btn-emerald.jpg";
const IMG_TRL_TAB_ACTIVE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-tab-active.jpg";
const IMG_TRL_TAB_IDLE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-tab-idle.jpg";

const ADMIN_TRIALS_STYLES = `
  :root, html[data-theme="violet"] { --rabtv-atrl-filter: hue-rotate(-78deg) saturate(1.12) brightness(1.02); }
  html[data-theme="red"] { --rabtv-atrl-filter: hue-rotate(0deg) saturate(1.08) brightness(1.0); }
  html[data-theme="midnight"] { --rabtv-atrl-filter: hue-rotate(-132deg) saturate(1.14) brightness(1.04); }
  html[data-theme="emerald"] { --rabtv-atrl-filter: hue-rotate(154deg) saturate(1.10) brightness(1.02); }
  html[data-theme="amber"] { --rabtv-atrl-filter: hue-rotate(28deg) saturate(1.14) brightness(1.04); }
  html[data-theme="cyan"] { --rabtv-atrl-filter: hue-rotate(-154deg) saturate(1.12) brightness(1.04); }

  .rabtv-atrl-shell {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    padding: clamp(20px, 4.5%, 30px) clamp(20px, 5.2%, 34px) !important;
    background-color: #0c0a09;
  }
  .rabtv-atrl-shell-bg {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-image: url("${IMG_TRL_FRAME}");
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    filter: var(--rabtv-atrl-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-atrl-card {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    padding: 14px 16px;
    background-color: #0c0a09;
  }
  .rabtv-atrl-card-bg {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-image: url("${IMG_TRL_CARD}");
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    filter: var(--rabtv-atrl-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-atrl-btn {
    position: relative;
    overflow: hidden;
    background-color: #0c0a09;
    border: 0 !important;
    clip-path: polygon(8px 0%, calc(100% - 8px) 0%, 100% 8px, 100% calc(100% - 8px), calc(100% - 8px) 100%, 8px 100%, 0% calc(100% - 8px), 0% 8px);
    transition: transform 140ms ease, filter 140ms ease;
  }
  .rabtv-atrl-btn:hover:not(:disabled) { transform: scale(1.02); filter: brightness(1.09); }
  .rabtv-atrl-btn:active:not(:disabled) { transform: scale(0.97); }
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
  if (!iso) return "Legacy / Not recorded";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "Legacy / Not recorded";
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
  const [filterTab, setFilterTab] = useState<TrialFilterTab>("all");
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  const showToast = useCallback((ok: boolean, text: string) => {
    setToast({ ok, text });
    window.setTimeout(() => setToast(null), 4200);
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

  const handleSlimBloatedGist = async () => {
    if (slimmingGist) return;
    setSlimmingGist(true);
    try {
      const res = await pruneBloatedLiveFilesFromGist();
      if (res.ok) {
        showToast(
          true,
          res.removed.length > 0
            ? `🧹 Removed ${res.removed.join(", ")} from Auth/Keys Gist! Rescanning keys & trials...`
            : "✓ Auth/Keys Gist is already slim!"
        );
        await loadReport(true);
      } else {
        showToast(false, "⚠️ Could not slim Gist — check Gist diagnostic error above.");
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
            ? `🔑 Key [${res.key}] generated, copied & pushed straight to ${r.name}'s Upgrade Chat!`
            : `🔑 Key [${res.key}] generated & copied to clipboard for ${r.name}!`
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
        nextRevoked ? "Trial revoked by Admin (anti-abuse enforcement)" : ""
      );
      if (ok) {
        showToast(
          true,
          nextRevoked
            ? `⛔ Trial revoked for ${r.name}. Next check-in locks them out immediately.`
            : `↺ Trial restored for ${r.name}.`
        );
        await loadReport(true);
      } else {
        showToast(false, "⚠️ Could not update legacy/unindexed trial record on Gist.");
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
            ? `✓ Cleared manual-review flag for ${r.name} (marked as separate person).`
            : `↺ Restored watch checks for ${r.name}.`
        );
        await loadReport(true);
      } else {
        showToast(false, "⚠️ Could not update record on Gist.");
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
      className={`rabtv-vidsrc-protected fixed inset-0 flex items-center justify-center bg-black/86 p-2 sm:p-5 ${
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

        <div className="relative z-10 flex flex-col flex-1 min-h-0 gap-2.5 overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 shrink-0 border-b border-white/10 pb-2">
            <div className="min-w-0">
              <h2 className="text-base sm:text-xl font-black uppercase tracking-tight text-amber-300 truncate">
                ⏳ Live Trials &amp; Anti-Bypass Watchdog
              </h2>
              <p className="text-[10.5px] text-zinc-300 truncate">
                Tracks all current, expired &amp; pre-update legacy trials — flags duplicate Device IDs, wipes &amp; same Name+Age
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={loading}
                onClick={() => void loadReport(true)}
                className="rabtv-atrl-btn px-3 py-1.5 text-[11px] font-extrabold text-white disabled:opacity-45 cursor-pointer"
              >
                <span
                  className="rabtv-atrl-btn-art"
                  style={{
                    backgroundImage: `url(${IMG_TRL_TAB_IDLE})`,
                    filter: "var(--rabtv-atrl-filter)",
                  }}
                />
                <span className="rabtv-atrl-btn-scrim" />
                <span className="rabtv-atrl-btn-label">{loading ? "Scanning..." : "↻ Rescan"}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rabtv-atrl-btn px-3 py-1.5 text-[11px] font-extrabold text-white cursor-pointer"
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

          {/* Live Gist Sync & Key Health Diagnostics Banner */}
          {report?.gistDiagnostics && (
            report.gistDiagnostics.lastError ||
            !report.gistDiagnostics.configured ||
            report.gistDiagnostics.bloatedLiveFiles.length > 0 ||
            report.gistDiagnostics.truncatedFiles.length > 0
          ) && (
            <div className="shrink-0 rounded-2xl border-2 border-red-400/80 bg-red-950/90 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-red-100">
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="font-black text-amber-300">
                  🩺 Gist Connection Diagnostic •{" "}
                  {report.gistDiagnostics.configured
                    ? `Gist ${report.gistDiagnostics.gistIdPreview} • HTTP ${report.gistDiagnostics.lastHttpStatus ?? "—"} • ${Math.round(report.gistDiagnostics.totalEstimatedBytes / 1024)} KB`
                    : "MISSING BUILD SECRETS (VITE_GIST_ID / VITE_GH_PAT not baked into this build!)"}
                </p>
                {report.gistDiagnostics.lastError && (
                  <p className="text-[11px] font-bold text-red-200">
                    Error: {report.gistDiagnostics.lastError}
                  </p>
                )}
                {report.gistDiagnostics.bloatedLiveFiles.length > 0 && (
                  <p className="text-[11px] text-amber-200">
                    ⚠️ Large Live TV / EPG files ({report.gistDiagnostics.bloatedLiveFiles.join(", ")}) are inside your Keys/Trials Gist and slowing down or timing out reads! Tap Slim Gist to remove them (your keys &amp; trials stay 100% untouched).
                  </p>
                )}
                <p className="text-[10px] font-mono text-zinc-300">
                  Keys in Gist: {report.activeKeysCount} active / {report.usedKeysCount} used ({report.totalKeysCount} total) • Files: {report.gistDiagnostics.fileNames.join(", ") || "none"}
                </p>
              </div>
              {report.gistDiagnostics.bloatedLiveFiles.length > 0 && (
                <button
                  type="button"
                  disabled={slimmingGist}
                  onClick={() => void handleSlimBloatedGist()}
                  className="shrink-0 rounded-xl bg-amber-500 hover:bg-amber-400 px-3 py-2 text-[11px] font-black text-black cursor-pointer disabled:opacity-50"
                >
                  {slimmingGist ? "Cleaning..." : "🧹 Slim Gist Now"}
                </button>
              )}
            </div>
          )}

          {/* Security Watchdog Status Banner */}
          {report && (
            <div
              className={`shrink-0 rounded-2xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 ${
                report.criticalCount > 0
                  ? "bg-red-950/90 border-red-400/80 text-red-100 shadow-[0_0_24px_rgba(239,68,68,0.35)]"
                  : report.suspiciousCount > 0 || report.watchCount > 0
                    ? "bg-amber-950/85 border-amber-400/70 text-amber-100"
                    : "bg-emerald-950/80 border-emerald-400/50 text-emerald-200"
              }`}
            >
              <div className="min-w-0 flex-1 text-xs">
                {report.criticalCount > 0 ? (
                  <p className="font-black">
                    🚨 CRITICAL SECURITY ALERT: {report.criticalCount} record(s) show a Duplicate Device ID or Reinstall Hardware Bypass!
                  </p>
                ) : report.suspiciousCount > 0 ? (
                  <p className="font-black">
                    ⚠️ SUSPICIOUS ACTIVITY: {report.suspiciousCount} trial(s) match the same Name + Age on similar hardware.
                  </p>
                ) : report.watchCount > 0 ? (
                  <p className="font-extrabold">
                    🟡 MANUAL REVIEW WATCH: {report.watchCount} trial(s) share the exact same Name + Age — inspect below to verify if 2 different people or a bypass test.
                  </p>
                ) : (
                  <p className="font-extrabold">
                    🛡️ Watchdog All Clear — Zero duplicate Device IDs, reinstall bypasses, or duplicate Name+Age overlaps detected across {report.records.length} record(s).
                  </p>
                )}
              </div>
              {totalFlagged > 0 && filterTab !== "flagged" && (
                <button
                  type="button"
                  onClick={() => setFilterTab("flagged")}
                  className="shrink-0 rounded-xl bg-black/75 hover:bg-black border border-white/25 px-3 py-1 text-[10.5px] font-black text-white cursor-pointer"
                >
                  Inspect {totalFlagged} Flagged →
                </button>
              )}
            </div>
          )}

          {/* KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
            <div className="rounded-xl border border-emerald-500/35 bg-black/75 px-3 py-2">
              <span className="block text-[9.5px] font-bold uppercase text-zinc-400">Active Trials</span>
              <strong className="text-lg font-black text-emerald-300">
                {report?.activeCount ?? 0}
              </strong>
              <span className="ml-1.5 text-[10px] text-amber-300 font-bold">
                ({report?.expiringSoonCount ?? 0} &lt;24h)
              </span>
            </div>
            <div className="rounded-xl border border-red-500/35 bg-black/75 px-3 py-2">
              <span className="block text-[9.5px] font-bold uppercase text-zinc-400">🚨 Critical / Bypass</span>
              <strong className="text-lg font-black text-red-400">
                {(report?.criticalCount ?? 0) + (report?.suspiciousCount ?? 0)}
              </strong>
              <span className="ml-1.5 text-[10px] text-amber-300 font-bold">
                + {report?.watchCount ?? 0} watch
              </span>
            </div>
            <div className="rounded-xl border border-cyan-500/35 bg-black/75 px-3 py-2">
              <span className="block text-[9.5px] font-bold uppercase text-zinc-400">Upgraded Lifetime</span>
              <strong className="text-lg font-black text-cyan-300">
                {report?.upgradedCount ?? 0}
              </strong>
            </div>
            <div className="rounded-xl border border-white/15 bg-black/75 px-3 py-2">
              <span className="block text-[9.5px] font-bold uppercase text-zinc-400">Total / Legacy</span>
              <strong className="text-lg font-black text-white">
                {report?.records.length ?? 0}
              </strong>
              <span className="ml-1.5 text-[10px] text-zinc-400 font-bold">
                ({report?.legacyCount ?? 0} pre-update)
              </span>
            </div>
          </div>

          {/* Filter Pills + Search */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
              {(
                [
                  { id: "all" as TrialFilterTab, label: `All (${report?.records.length ?? 0})` },
                  { id: "active" as TrialFilterTab, label: `🟢 Active (${report?.activeCount ?? 0})` },
                  { id: "flagged" as TrialFilterTab, label: `🚨 Flagged (${totalFlagged})` },
                  { id: "expiring" as TrialFilterTab, label: `⏰ <24h (${report?.expiringSoonCount ?? 0})` },
                  { id: "expired" as TrialFilterTab, label: `Expired (${report?.expiredCount ?? 0})` },
                  { id: "upgraded" as TrialFilterTab, label: `Upgraded/Revoked` },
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
              placeholder="Search name, age, Device ID, model..."
              className="sm:w-64 w-full rounded-xl border border-white/15 bg-black/75 px-3 py-1.5 text-xs font-bold text-white placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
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

          {/* Scrollable Trial Cards */}
          <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-0.5 scrollbar-none">
            {loading && !report ? (
              <div className="rounded-2xl border border-white/10 bg-black/60 p-8 text-center text-xs text-zinc-300 font-bold">
                Scanning trial_devices.json &amp; running anti-bypass watchdog...
              </div>
            ) : filteredRecords.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-black/60 p-8 text-center text-xs text-zinc-400 space-y-1">
                <p className="font-bold text-zinc-200">No trials match this filter.</p>
                <p>Any active, expired, or pre-update trials stored in your Gist appear here automatically.</p>
              </div>
            ) : (
              filteredRecords.map((r) => {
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
                                🕰️ Pre-Update / Legacy
                              </span>
                            )}
                            {r.manualVerifiedDifferentPerson && (
                              <span className="rounded-md bg-emerald-950/85 border border-emerald-400/45 px-1.5 py-0.5 text-[9.5px] font-extrabold text-emerald-300">
                                ✓ Verified Separate Person
                              </span>
                            )}
                          </div>
                          <p className="text-[10.5px] text-zinc-300 mt-0.5">
                            📱 {r.deviceSignature} • App: <strong className="text-white">{r.appVersion}</strong>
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

                      {/* Anti-Bypass Watchdog Alerts (if any) */}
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

                      {/* Forensic Device & Activation Details Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 rounded-xl bg-black/75 border border-white/10 p-2.5 text-[10.5px]">
                        <div className="font-mono text-zinc-300 truncate" title={r.deviceId}>
                          <span className="text-zinc-500">Device ID:</span>{" "}
                          <strong className="text-white">{r.deviceId || "Not recorded (legacy)"}</strong>
                        </div>
                        <div className="font-mono text-zinc-300 truncate" title={r.hwFingerprint}>
                          <span className="text-zinc-500">HW Print:</span>{" "}
                          <strong className="text-cyan-200">{r.hwFingerprint || "Not recorded (legacy)"}</strong>
                        </div>
                        <div className="text-zinc-300">
                          <span className="text-zinc-500">Activated:</span>{" "}
                          {formatDateNice(r.claimedAt, clockFormat)}
                        </div>
                        <div className="text-zinc-300">
                          <span className="text-zinc-500">Expires:</span>{" "}
                          {formatDateNice(r.expiresAt, clockFormat)}
                        </div>
                        {r.lastSeenAt && (
                          <div className="text-zinc-300 sm:col-span-2">
                            <span className="text-zinc-500">Last Check-In:</span>{" "}
                            {formatDateNice(r.lastSeenAt, clockFormat)}
                          </div>
                        )}
                      </div>

                      {/* 1-Tap Admin Actions */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => handleCopyUser(r)}
                          className="rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 px-2.5 py-1.5 text-[10.5px] font-extrabold text-cyan-200 cursor-pointer"
                        >
                          📋 Copy Info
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
                              {isBusy ? "..." : "🔑 Push Lifetime Key"}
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
                            className="rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 px-2.5 py-1.5 text-[10.5px] font-extrabold text-amber-200 cursor-pointer"
                          >
                            💬 Open Chat
                          </button>
                        )}

                        {(r.highestSeverity === "watch" ||
                          r.highestSeverity === "suspicious" ||
                          r.manualVerifiedDifferentPerson) && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleVerifiedDifferent(r)}
                            className="rounded-xl bg-emerald-950/80 hover:bg-emerald-900 border border-emerald-400/45 px-2.5 py-1.5 text-[10.5px] font-extrabold text-emerald-200 cursor-pointer"
                          >
                            {r.manualVerifiedDifferentPerson
                              ? "↺ Undo Verified"
                              : "✓ Mark 2 Different People"}
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleRevoke(r)}
                          className={`ml-auto rounded-xl border px-2.5 py-1.5 text-[10.5px] font-extrabold cursor-pointer ${
                            r.revoked
                              ? "bg-emerald-600/25 border-emerald-400/55 text-emerald-200"
                              : "bg-red-950/80 hover:bg-red-800 border-red-400/55 text-red-200"
                          }`}
                        >
                          {r.revoked ? "↺ Restore Trial" : "⛔ Revoke Trial"}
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
  );

  return createPortal(modal, portalHost);
}

export default AdminTrialsModal;