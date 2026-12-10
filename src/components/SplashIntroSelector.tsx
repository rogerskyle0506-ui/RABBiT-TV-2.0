// src/components/SplashIntroSelector.tsx
import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { bgAudio } from "@/lib/background-audio";
import { CLOUD_SYNC_UPDATED_EVENT } from "@/lib/cloud-profile-sync";
import { PROFILES_UPDATED_EVENT } from "@/lib/profiles";
import {
  getLargeButtons,
  getSavedSplashIntroConfig,
  type AppTheme,
  type SplashIntroConfig,
  type SplashIntroMode,
} from "@/lib/settings";
import { SOCIAL_GOVERNANCE_UPDATED_EVENT } from "@/lib/social-governance";
import {
  DEFAULT_STANDARD_SPLASH_FILENAME,
  getSplashIntroCatalog,
  isCurrentUserStaffForSplash,
  isMainDeviceAccountActive,
  reconcileSplashRoleDefault,
  SPLASH_INTROS_UPDATED_EVENT,
  STAFF_SPLASH_FILENAME,
  syncRemoteSplashIntros,
  updateSplashIntroConfigByMainAccount,
  type SplashIntroItem,
} from "@/lib/splash-intros";
import { SplashIntro } from "@/components/SplashIntro";

export interface SplashIntroSelectorProps {
  appTheme: AppTheme;
  getPrimaryBgColor: (theme: AppTheme) => string;
  subBoxClass: string;
  subtlePillClass: string;
  accentTextClass: string;
  mutedTextClass: string;
  dividerBorderClass: string;
}

export const SplashIntroSelector: React.FC<SplashIntroSelectorProps> = ({
  appTheme,
  getPrimaryBgColor,
  subBoxClass,
  subtlePillClass,
  accentTextClass,
  mutedTextClass,
  dividerBorderClass,
}) => {
  const [canEdit, setCanEdit] = useState<boolean>(() =>
    isMainDeviceAccountActive()
  );
  const [isStaff, setIsStaff] = useState<boolean>(() =>
    isCurrentUserStaffForSplash()
  );
  const [videos, setVideos] = useState<SplashIntroItem[]>(() =>
    getSplashIntroCatalog()
  );
  const [config, setConfig] = useState<SplashIntroConfig>(() =>
    getSavedSplashIntroConfig()
  );
  const [syncing, setSyncing] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<string | null>(null);
  const resumeRadioAfterPreviewRef = useRef(false);

  const largeButtons = getLargeButtons();

  useEffect(() => {
    const refresh = () => {
      const staff = isCurrentUserStaffForSplash();
      setCanEdit(isMainDeviceAccountActive());
      setIsStaff(staff);
      setVideos(getSplashIntroCatalog({ includeStaff: staff }));
      setConfig(reconcileSplashRoleDefault());
    };

    refresh();
    void syncRemoteSplashIntros(false).then(() => refresh());

    window.addEventListener(SPLASH_INTROS_UPDATED_EVENT, refresh);
    window.addEventListener("rabtv_settings_updated", refresh);
    window.addEventListener(PROFILES_UPDATED_EVENT, refresh);
    window.addEventListener(CLOUD_SYNC_UPDATED_EVENT, refresh);
    window.addEventListener(SOCIAL_GOVERNANCE_UPDATED_EVENT, refresh);
    return () => {
      window.removeEventListener(SPLASH_INTROS_UPDATED_EVENT, refresh);
      window.removeEventListener("rabtv_settings_updated", refresh);
      window.removeEventListener(PROFILES_UPDATED_EVENT, refresh);
      window.removeEventListener(CLOUD_SYNC_UPDATED_EVENT, refresh);
      window.removeEventListener(SOCIAL_GOVERNANCE_UPDATED_EVENT, refresh);
    };
  }, []);

  const flashNotice = (msg: string) => {
    setSavedNotice(msg);
    window.setTimeout(() => setSavedNotice(null), 2600);
  };

  const applyChange = (
    patch: Partial<Pick<SplashIntroConfig, "mode" | "selectedId" | "selectedIds">>,
    toast: string
  ) => {
    const res = updateSplashIntroConfigByMainAccount(patch);
    if (!res.ok) return;
    setConfig(res.config);
    flashNotice(toast);
  };

  const handleModeChange = (mode: SplashIntroMode) => {
    if (mode === "random-selected" && config.selectedIds.length === 0) {
      const initialIds = config.selectedId
        ? [config.selectedId]
        : videos.slice(0, 2).map((v) => v.id);
      applyChange(
        { mode, selectedIds: initialIds },
        "☁️ Custom shuffle enabled & synced"
      );
      return;
    }
    applyChange({ mode }, "☁️ Splash mode saved & synced to Cloud");
  };

  const handleVideoClick = (video: SplashIntroItem) => {
    if (config.mode === "random-selected") {
      const exists = config.selectedIds.includes(video.id);
      const nextIds = exists
        ? config.selectedIds.filter((id) => id !== video.id)
        : [...config.selectedIds, video.id];
      applyChange(
        { mode: "random-selected", selectedIds: nextIds },
        `☁️ ${nextIds.length} intro${nextIds.length === 1 ? "" : "s"} in shuffle & synced`
      );
      return;
    }

    applyChange(
      { mode: "single", selectedId: video.id },
      `☁️ Selected "${video.name}" & synced`
    );
  };

  const handleStartPreview = (videoId: string) => {
    const wasPlaying =
      typeof window !== "undefined" &&
      localStorage.getItem("rabtv_bg_music_state") === "playing";
    resumeRadioAfterPreviewRef.current = wasPlaying;
    if (wasPlaying) bgAudio.pause();
    setPreviewTarget(videoId);
  };

  const handleClosePreview = () => {
    setPreviewTarget(null);
    if (resumeRadioAfterPreviewRef.current) {
      resumeRadioAfterPreviewRef.current = false;
      bgAudio.play();
    }
  };

  const handleRefreshFolder = async () => {
    setSyncing(true);
    try {
      const updated = await syncRemoteSplashIntros(true);
      setVideos(updated);
      flashNotice(`✓ Scanned ${updated.length} splash intro videos`);
    } finally {
      setSyncing(false);
    }
  };

  const activeSingleId =
    config.selectedId ||
    (isStaff ? STAFF_SPLASH_FILENAME : DEFAULT_STANDARD_SPLASH_FILENAME);

  const activeBtnClass = `${getPrimaryBgColor(appTheme)} text-white shadow-md`;
  const btnPad = largeButtons ? "py-2.5 text-xs" : "py-2 text-[11px]";

  // Secondary & Kids profiles see a read-only device lock notice
  if (!canEdit) {
    return (
      <div className={`rounded-2xl border p-3 space-y-1.5 ${subBoxClass}`}>
        <p className={`text-xs font-black ${accentTextClass}`}>
          🎬 Device Splash Intro (Locked)
        </p>
        <p className={`text-[11px] leading-relaxed ${mutedTextClass}`}>
          This device uses the single splash screen chosen by the main activating
          account. Switch back to the primary profile to customize it.
        </p>
      </div>
    );
  }

  return (
    <div className={`rounded-2xl border p-3 space-y-2.5 ${subBoxClass}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className={`text-xs font-black truncate ${accentTextClass}`}>
            🎬 Device Splash Intro ({videos.length})
          </p>
          <p className={`text-[10px] ${mutedTextClass}`}>
            1 per device (Main Account) • Syncs to Cloud
          </p>
        </div>
        <button
          type="button"
          disabled={syncing}
          onClick={() => void handleRefreshFolder()}
          className={`shrink-0 rounded-xl px-2.5 py-1 text-[10px] font-extrabold cursor-pointer transition ${subtlePillClass}`}
        >
          {syncing ? "Scanning..." : "↻ Scan"}
        </button>
      </div>

      {/* 4 Playback Mode Buttons */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => handleModeChange("single")}
          className={`rounded-xl px-2 font-extrabold cursor-pointer transition ${btnPad} ${
            config.mode === "single" ? activeBtnClass : subtlePillClass
          }`}
        >
          🎬 Single Video
        </button>
        <button
          type="button"
          onClick={() => handleModeChange("random-all")}
          className={`rounded-xl px-2 font-extrabold cursor-pointer transition ${btnPad} ${
            config.mode === "random-all" ? activeBtnClass : subtlePillClass
          }`}
        >
          🎲 Randomize All
        </button>
        <button
          type="button"
          onClick={() => handleModeChange("random-selected")}
          className={`rounded-xl px-2 font-extrabold cursor-pointer transition ${btnPad} ${
            config.mode === "random-selected" ? activeBtnClass : subtlePillClass
          }`}
        >
          ☑️ Random Pick ({config.selectedIds.length})
        </button>
        <button
          type="button"
          onClick={() => handleModeChange("off")}
          className={`rounded-xl px-2 font-extrabold cursor-pointer transition ${btnPad} ${
            config.mode === "off" ? activeBtnClass : subtlePillClass
          }`}
        >
          🚫 Off
        </button>
      </div>

      {savedNotice && (
        <p className="rounded-xl bg-emerald-950/75 border border-emerald-400/40 px-2.5 py-1 text-center text-[10.5px] font-bold text-emerald-200">
          {savedNotice}
        </p>
      )}

      {config.mode === "random-selected" && (
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <span className={mutedTextClass}>
            Tap videos below to include in your random shuffle:
          </span>
          <button
            type="button"
            onClick={() =>
              applyChange(
                {
                  mode: "random-selected",
                  selectedIds: videos.map((v) => v.id),
                },
                "☁️ All videos added to shuffle & synced"
              )
            }
            className={`shrink-0 rounded-lg px-2 py-0.5 font-extrabold cursor-pointer ${subtlePillClass}`}
          >
            Select All
          </button>
        </div>
      )}

      {/* Auto-Scraped Video List */}
      <div
        className={`pt-2 border-t space-y-1.5 max-h-56 overflow-y-auto pr-0.5 ${dividerBorderClass}`}
      >
        {videos.map((video, index) => {
          const isSingleActive =
            config.mode === "single" && activeSingleId === video.id;
          const isCheckedForShuffle =
            config.mode === "random-selected" &&
            config.selectedIds.includes(video.id);
          const isHighlighted = isSingleActive || isCheckedForShuffle;

          return (
            <div key={video.id} className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleVideoClick(video)}
                title={video.name}
                className={`flex-1 min-w-0 text-left rounded-xl px-2.5 font-bold truncate cursor-pointer transition ${btnPad} ${
                  isHighlighted ? activeBtnClass : subtlePillClass
                }`}
              >
                {config.mode === "random-selected"
                  ? isCheckedForShuffle
                    ? "☑️ "
                    : "⬜ "
                  : isSingleActive
                    ? "✓ "
                    : `${index + 1}. `}
                {video.isStaffExclusive ? "🛡️ [Mod/Admin] " : ""}
                {video.name}
              </button>
              <button
                type="button"
                onClick={() => handleStartPreview(video.id)}
                title={`Preview ${video.name}`}
                className={`shrink-0 rounded-xl px-2.5 font-black cursor-pointer transition ${btnPad} ${subtlePillClass}`}
              >
                ▶
              </button>
            </div>
          );
        })}
      </div>

      {previewTarget &&
        typeof document !== "undefined" &&
        createPortal(
          <SplashIntro
            appTheme={appTheme}
            previewSelection={previewTarget}
            onFinish={handleClosePreview}
          />,
          document.body
        )}
    </div>
  );
};
