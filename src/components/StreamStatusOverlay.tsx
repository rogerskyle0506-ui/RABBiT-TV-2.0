// src/components/StreamStatusOverlay.tsx
/**
 * ============================================================================
 * UNIVERSAL PLAYER STREAM HEALTH OVERLAY & REPORT BAR
 * ============================================================================
 * Drop into ANY player (Live TV, Live Sports, Movies, TV Shows):
 *  - <StreamStatusOverlay />: Non-blocking floating player HUD notice when a
 *    stream was marked DOWN (with date + 12-hour check-back notice) or marked
 *    WORKING AGAIN after a previous issue (with exact recovery date).
 *  - <StreamStatusActionBar />: Compact "Report Down" & "Mark Working" buttons
 *    for player toolbars so any user can report outages or confirm recovery.
 *  - <StreamStatusPill />: Compact badge for channel/game cards in guides.
 */

import React, { useEffect, useState, useCallback } from "react";
import {
  fetchStreamStatusMap,
  getCachedStreamStatus,
  reportStreamDown,
  reportStreamWorking,
  formatStreamStatusDate,
  getTwelveHourCheckBackLabel,
  STREAM_STATUS_UPDATED_EVENT,
  type StreamMediaKind,
  type StreamStatusRecord,
} from "@/lib/stream-status";

export interface StreamStatusProps {
  mediaKey: string;
  /** Optional fallback key (e.g. show/match key when checking a specific server key) */
  fallbackBaseKey?: string;
  mediaKind: StreamMediaKind;
  title: string;
  serverLabel?: string;
  /** Auto-hide floating overlay after N ms (default 14000; pass 0 to keep until dismissed) */
  autoHideMs?: number;
}

export function useStreamStatus(mediaKey: string, fallbackBaseKey?: string) {
  const [record, setRecord] = useState<StreamStatusRecord | null>(() =>
    getCachedStreamStatus(mediaKey, fallbackBaseKey)
  );

  useEffect(() => {
    setRecord(getCachedStreamStatus(mediaKey, fallbackBaseKey));

    let active = true;
    void fetchStreamStatusMap(false).then((map) => {
      if (!active) return;
      setRecord(
        map[mediaKey] ||
          (fallbackBaseKey ? map[fallbackBaseKey] : null) ||
          null
      );
    });

    const onUpdate = () => {
      setRecord(getCachedStreamStatus(mediaKey, fallbackBaseKey));
    };
    window.addEventListener(STREAM_STATUS_UPDATED_EVENT, onUpdate);
    return () => {
      active = false;
      window.removeEventListener(STREAM_STATUS_UPDATED_EVENT, onUpdate);
    };
  }, [mediaKey, fallbackBaseKey]);

  return { record, setRecord };
}

/**
 * Compact non-blocking overlay positioned at the top inside a player container.
 * Renders ONLY when a stream is currently marked "down" OR "recovered"
 * (marked working after previously being down), giving viewers just enough
 * information to read cleanly without covering the video.
 */
export function StreamStatusOverlay({
  mediaKey,
  fallbackBaseKey,
  mediaKind,
  title,
  serverLabel,
  autoHideMs = 14000,
}: StreamStatusProps) {
  const { record, setRecord } = useStreamStatus(mediaKey, fallbackBaseKey);
  const [dismissedKey, setDismissedKey] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const visibleSignature = record
    ? `${record.mediaKey}:${record.status}:${record.updatedAt}`
    : "";

  // Auto-fade gently after user has had time to read it
  useEffect(() => {
    if (!visibleSignature || !autoHideMs || autoHideMs <= 0) return;
    const t = window.setTimeout(() => {
      setDismissedKey(visibleSignature);
    }, autoHideMs);
    return () => window.clearTimeout(t);
  }, [visibleSignature, autoHideMs]);

  const handleQuickMarkWorking = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await reportStreamWorking({
        mediaKey,
        mediaKind,
        title,
        serverLabel,
      });
      if (res.record) setRecord(res.record);
      setFeedback(
        res.ok
          ? "✓ Thanks! Marked as working again for everyone."
          : res.errorMsg || "Could not update status."
      );
      window.setTimeout(() => setFeedback(null), 3500);
    } finally {
      setBusy(false);
    }
  }, [busy, mediaKey, mediaKind, title, serverLabel, setRecord]);

  const handleQuickReportDown = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await reportStreamDown({
        mediaKey,
        mediaKind,
        title,
        serverLabel,
      });
      if (res.record) setRecord(res.record);
      setFeedback(
        res.ok
          ? "⚠️ Reported down. Viewers will be alerted to check back in 12 hours."
          : res.errorMsg || "Could not report status."
      );
      window.setTimeout(() => setFeedback(null), 3500);
    } finally {
      setBusy(false);
    }
  }, [busy, mediaKey, mediaKind, title, serverLabel, setRecord]);

  if (!record) return null;
  if (record.status !== "down" && record.status !== "recovered") return null;
  if (dismissedKey === visibleSignature) return null;

  const isDown = record.status === "down";
  const downDate = formatStreamStatusDate(record.reportedDownAt);
  const workingDate = formatStreamStatusDate(record.reportedWorkingAt);
  const checkBackNote = getTwelveHourCheckBackLabel(record.reportedDownAt);

  return (
    <div
      className="pointer-events-none absolute inset-x-2 top-2 sm:inset-x-4 sm:top-3 z-30 flex justify-center"
      role="status"
      aria-live="polite"
    >
      <div
        className={`pointer-events-auto w-full max-w-xl rounded-2xl border-2 px-3.5 py-2.5 text-left shadow-[0_12px_36px_rgba(0,0,0,0.92)] backdrop-blur-md transition-all ${
          isDown
            ? "bg-red-950/92 border-red-400/80 text-red-50"
            : "bg-emerald-950/92 border-emerald-400/80 text-emerald-50"
        }`}
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0 flex-1 space-y-1">
            <p
              className={`text-[11px] sm:text-xs font-black uppercase tracking-wide ${
                isDown ? "text-amber-300" : "text-emerald-300"
              }`}
            >
              {isDown
                ? `⚠️ Stream Reported Down Since ${downDate}`
                : `✅ Reported Working Again as of ${workingDate}`}
            </p>
            <p className="text-[11px] sm:text-xs font-semibold leading-snug text-white/95">
              {isDown ? (
                <>
                  A user marked this stream as not working since{" "}
                  <strong>{downDate}</strong>. Please check back{" "}
                  <strong>{checkBackNote}</strong> to see if it changes — or tap{" "}
                  <strong>It&apos;s Working</strong> if it plays for you!
                </>
              ) : (
                <>
                  There was an issue with this stream
                  {record.reportedDownAt ? ` (since ${downDate})` : ""}, however
                  as of <strong>{workingDate}</strong> a user reported it working
                  again — it is supposedly working. Please let us know if there
                  are any more issues!
                </>
              )}
            </p>
            {feedback && (
              <p className="text-[10.5px] font-black text-amber-200 pt-0.5">
                {feedback}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => setDismissedKey(visibleSignature)}
            aria-label="Dismiss stream status notice"
            className="h-6 w-6 shrink-0 rounded-lg bg-black/55 hover:bg-black/85 text-xs font-black text-white cursor-pointer flex items-center justify-center"
          >
            ✕
          </button>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {isDown ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleQuickMarkWorking()}
              className="rounded-xl bg-emerald-600/90 hover:bg-emerald-500 border border-emerald-300/60 px-2.5 py-1 text-[10.5px] font-black text-white cursor-pointer disabled:opacity-50"
            >
              {busy ? "Saving..." : "✅ It's Working for Me!"}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleQuickReportDown()}
              className="rounded-xl bg-red-700/90 hover:bg-red-600 border border-red-300/60 px-2.5 py-1 text-[10.5px] font-black text-white cursor-pointer disabled:opacity-50"
            >
              {busy ? "Saving..." : "⚠️ Still Broken / Report Down"}
            </button>
          )}
          <span className="text-[10px] font-bold opacity-80">
            {record.serverLabel ? `Server: ${record.serverLabel}` : ""}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Always-available compact toolbar strip for EVERY player so viewers can report
 * a broken stream or confirm it is working in 1 tap.
 */
export function StreamStatusActionBar({
  mediaKey,
  fallbackBaseKey,
  mediaKind,
  title,
  serverLabel,
}: Omit<StreamStatusProps, "autoHideMs">) {
  const { record, setRecord } = useStreamStatus(mediaKey, fallbackBaseKey);
  const [busy, setBusy] = useState<"down" | "working" | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  const showNotice = (ok: boolean, text: string) => {
    setToast({ ok, text });
    window.setTimeout(() => setToast(null), 4000);
  };

  const handleReportDown = async () => {
    if (busy) return;
    setBusy("down");
    try {
      const res = await reportStreamDown({
        mediaKey,
        mediaKind,
        title,
        serverLabel,
      });
      if (res.record) setRecord(res.record);
      showNotice(
        res.ok,
        res.ok
          ? "⚠️ Marked stream as down — viewers will see a 12-hour check-back notice."
          : res.errorMsg || "Could not report stream."
      );
    } finally {
      setBusy(null);
    }
  };

  const handleMarkWorking = async () => {
    if (busy) return;
    setBusy("working");
    try {
      const res = await reportStreamWorking({
        mediaKey,
        mediaKind,
        title,
        serverLabel,
      });
      if (res.record) setRecord(res.record);
      showNotice(
        res.ok,
        res.ok
          ? res.record?.status === "recovered"
            ? "✅ Marked working again! Viewers will see the recovery update."
            : "✅ Confirmed stream is working — thank you!"
          : res.errorMsg || "Could not confirm stream."
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/12 bg-black/75 px-3 py-2 text-xs">
      <div className="flex items-center gap-2 min-w-0 flex-wrap">
        <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-zinc-400">
          Stream Status:
        </span>
        {record?.status === "down" ? (
          <span className="rounded-full bg-red-950/90 border border-red-400/60 px-2.5 py-0.5 text-[10.5px] font-black text-red-200">
            ⚠️ Down since {formatStreamStatusDate(record.reportedDownAt)} (Check back in 12h)
          </span>
        ) : record?.status === "recovered" ? (
          <span className="rounded-full bg-emerald-950/90 border border-emerald-400/60 px-2.5 py-0.5 text-[10.5px] font-black text-emerald-200">
            ✅ Working again since {formatStreamStatusDate(record.reportedWorkingAt)}
          </span>
        ) : record?.status === "working" ? (
          <span className="rounded-full bg-emerald-950/75 border border-emerald-500/45 px-2.5 py-0.5 text-[10.5px] font-bold text-emerald-300">
            ● Verified Working ({record.workingCount})
          </span>
        ) : (
          <span className="text-[10.5px] font-bold text-zinc-300">
            No issues reported
          </span>
        )}
        {toast && (
          <span
            className={`text-[10.5px] font-black ${
              toast.ok ? "text-amber-300" : "text-red-300"
            }`}
          >
            • {toast.text}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          disabled={Boolean(busy)}
          onClick={() => void handleReportDown()}
          className="rounded-xl bg-red-950/85 hover:bg-red-700 border border-red-400/55 px-2.5 py-1.5 text-[10.5px] font-extrabold text-red-100 cursor-pointer disabled:opacity-45 transition"
        >
          {busy === "down" ? "Reporting..." : "⚠️ Report Down"}
        </button>
        <button
          type="button"
          disabled={Boolean(busy)}
          onClick={() => void handleMarkWorking()}
          className="rounded-xl bg-emerald-950/85 hover:bg-emerald-700 border border-emerald-400/55 px-2.5 py-1.5 text-[10.5px] font-extrabold text-emerald-100 cursor-pointer disabled:opacity-45 transition"
        >
          {busy === "working" ? "Saving..." : "✅ Mark Working"}
        </button>
      </div>
    </div>
  );
}

/**
 * Tiny badge for Channel / Match / Poster cards so viewers see community status
 * at a glance before even opening the player.
 */
export function StreamStatusPill({
  record,
}: {
  record: StreamStatusRecord | null | undefined;
}) {
  if (!record) return null;
  if (record.status === "down") {
    return (
      <span
        title={`User reported down since ${formatStreamStatusDate(record.reportedDownAt)} — check back in 12 hours`}
        className="inline-flex items-center gap-1 rounded-full bg-red-950/92 border border-red-400/70 px-1.5 py-0.5 text-[9px] font-black uppercase text-red-200 shrink-0"
      >
        ⚠️ Down
      </span>
    );
  }
  if (record.status === "recovered") {
    return (
      <span
        title={`Had an issue, reported working again on ${formatStreamStatusDate(record.reportedWorkingAt)}`}
        className="inline-flex items-center gap-1 rounded-full bg-emerald-950/92 border border-emerald-400/70 px-1.5 py-0.5 text-[9px] font-black uppercase text-emerald-200 shrink-0"
      >
        ✅ Back Up
      </span>
    );
  }
  return null;
}
