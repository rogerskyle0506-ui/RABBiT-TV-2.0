// src/components/watch-history/WatchHistoryModals.tsx
import React, { memo } from "react";
import type { ClearHistoryScope } from "@/lib/watch-history";
import {
  type WatchHistoryThemeTokens,
  IMG_MODAL_PANEL,
} from "./watch-history-theme";

export interface VerifyTarget {
  showId: string;
  episodeId: string;
  title: string;
}

export interface ClearScopeConfirm {
  scope: ClearHistoryScope;
  label: string;
}

export const VerifyCompletionModal = memo(function VerifyCompletionModal({
  target,
  themeTokens,
  onConfirm,
}: {
  target: VerifyTarget | null;
  themeTokens: WatchHistoryThemeTokens;
  onConfirm: (completed: boolean) => void;
}) {
  if (!target) return null;

  return (
    <div className="rabtv-vidsrc-protected fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
      <div
        className={`rabtv-wh-plate w-full max-w-sm max-h-[90dvh] overflow-y-auto space-y-4 rounded-3xl border p-6 text-center ${themeTokens.modalCard}`}
        style={{
          backgroundImage: `linear-gradient(rgba(12,10,9,0.78), rgba(12,10,9,0.84)), url(${IMG_MODAL_PANEL})`,
          backgroundSize: "100% 100%",
        }}
      >
        <div
          className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border text-3xl shadow-inner ${themeTokens.subPanel}`}
        >
          👁️
        </div>
        <h3 className="text-lg font-black text-white">Verify Completion</h3>
        <p className={`text-xs leading-relaxed ${themeTokens.mutedText}`}>
          Did you finish watching{" "}
          <strong className={themeTokens.accentText}>{target.title}</strong>?
        </p>
        <div className="grid grid-cols-2 gap-3 pt-2">
          <button
            type="button"
            onClick={() => onConfirm(true)}
            className="rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 py-2.5 text-xs font-bold text-white shadow-lg transition cursor-pointer"
          >
            Yes, Completed (✓)
          </button>
          <button
            type="button"
            onClick={() => onConfirm(false)}
            className={`rounded-xl border py-2.5 text-xs font-bold transition cursor-pointer ${themeTokens.btnSecondary}`}
          >
            Not Yet (?)
          </button>
        </div>
      </div>
    </div>
  );
});

export const BulkClearConfirmModal = memo(function BulkClearConfirmModal({
  confirmClearScope,
  themeTokens,
  onConfirm,
  onCancel,
}: {
  confirmClearScope: ClearScopeConfirm | null;
  themeTokens: WatchHistoryThemeTokens;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!confirmClearScope) return null;

  return (
    <div className="rabtv-vidsrc-protected fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
      <div
        className={`rabtv-wh-plate w-full max-w-sm max-h-[90dvh] overflow-y-auto space-y-4 rounded-3xl border-2 p-6 text-center ${themeTokens.modalCard}`}
        style={{
          backgroundImage: `linear-gradient(rgba(12,10,9,0.78), rgba(12,10,9,0.84)), url(${IMG_MODAL_PANEL})`,
          backgroundSize: "100% 100%",
        }}
      >
        <div
          className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border text-3xl ${themeTokens.subPanel}`}
        >
          🧹
        </div>
        <h3 className="text-lg font-black text-white">Confirm Action</h3>
        <p className={`text-xs leading-relaxed ${themeTokens.mutedText}`}>
          Are you sure you want to{" "}
          <strong className={themeTokens.accentText}>
            {confirmClearScope.label}
          </strong>
          ? Your license, PIN, and saved My Page lists will stay untouched.
        </p>
        <div className="grid grid-cols-2 gap-3 pt-2">
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-xl bg-gradient-to-r from-red-600 to-orange-600 py-2.5 text-xs font-black text-white shadow-lg cursor-pointer"
          >
            ✓ Confirm
          </button>
          <button
            type="button"
            onClick={onCancel}
            className={`rounded-xl border py-2.5 text-xs font-bold cursor-pointer ${themeTokens.btnSecondary}`}
          >
            ✕ Cancel
          </button>
        </div>
      </div>
    </div>
  );
});
