// src/components/watch-history/watch-history-theme.ts
import { resolveRepoAsset } from "@/lib/assets";
import { type AppTheme, formatAppTime } from "@/lib/settings";
import {
  getCachedArtworkSrcSync,
  queueArtworkDownload,
} from "@/lib/device-vault";

export const IMG_WH_TIMEMACHINE_BG = resolveRepoAsset(
  "rabbit-tv-history-character-panel-timemachine.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-history-character-panel-timemachine.jpg"
);
export const IMG_WH_RADAR_PANEL = resolveRepoAsset(
  "rabbit-tv-history-radar-panel.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-history-radar-panel.jpg"
);
export const IMG_WH_CARD_FRAME = resolveRepoAsset(
  "rabbit-tv-history-card-frame.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-history-card-frame.jpg"
);
export const IMG_WH_EMPTY_STATE = resolveRepoAsset(
  "rabbit-tv-history-empty-state.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-history-empty-state.jpg"
);

// Reused Cross-Page Assets for 1:1 Consistency
export const IMG_BUTTON_WRAPPER = resolveRepoAsset(
  "rabbit-tv-button-wrapper-background.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-wrapper-background.jpg"
);
export const IMG_BTN_HOME = resolveRepoAsset(
  "rabbit-tv-search-button-home-primary.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-button-home-primary.jpg"
);
export const IMG_BTN_FILTER_IDLE = resolveRepoAsset(
  "rabbit-tv-search-button-filter-idle.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-button-filter-idle.jpg"
);
export const IMG_MODAL_PANEL = resolveRepoAsset(
  "rabbit-tv-details-panel-background.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-details-panel-background.jpg"
);

export type ActivityTab =
  | "all"
  | "in_progress"
  | "movies"
  | "tv"
  | "live"
  | "completed"
  | "disliked";

export type ActivitySort = "recent" | "progress" | "az";

export interface WatchHistoryThemeTokens {
  pageBg: string;
  baseText: string;
  mutedText: string;
  subMutedText: string;
  accentText: string;
  accentBar: string;
  badgeBg: string;
  subtleBadge: string;
  surfacePanel: string;
  subPanel: string;
  cardFooter: string;
  liveCard: string;
  liveCardPinned: string;
  logoStage: string;
  dividerBorder: string;
  backCapsule: string;
  backBadge: string;
  headerIconBox: string;
  btnActive: string;
  btnSecondary: string;
  btnTabIdle: string;
  iconBtn: string;
  iconBtnPinned: string;
  inputClass: string;
  optionBg: string;
  focusRing: string;
  progressTrack: string;
  progressFill: string;
  episodeRow: string;
  statusBanner: string;
  modalCard: string;
  ambient: string;
  laser: string;
  arrow: string;
}

export function getWatchHistoryThemeTokens(theme: AppTheme): WatchHistoryThemeTokens {
  switch (theme) {
    case "red":
      return {
        pageBg: "bg-gradient-to-br from-zinc-950/65 via-red-950/30 to-black/75",
        baseText: "text-zinc-100",
        mutedText: "text-zinc-300",
        subMutedText: "text-zinc-400",
        accentText: "text-red-400",
        accentBar: "bg-red-500 shadow-[0_0_14px_rgba(239,68,68,0.95)]",
        badgeBg: "bg-red-950/75 border-red-500/35 text-red-200",
        subtleBadge: "bg-black/75 border-red-500/25 text-zinc-200",
        surfacePanel:
          "bg-zinc-950/68 border-red-500/30 shadow-[0_12px_36px_rgba(239,68,68,0.16)]",
        subPanel: "bg-black/70 border-red-500/25",
        cardFooter:
          "bg-gradient-to-b from-zinc-950 to-black border-t border-red-500/25",
        liveCard:
          "bg-zinc-950/90 border-red-500/25 hover:border-red-400/75",
        liveCardPinned:
          "bg-zinc-950/92 border-red-400/70 shadow-[0_0_20px_rgba(239,68,68,0.22)]",
        logoStage:
          "bg-gradient-to-b from-zinc-900 via-black to-zinc-950 border-red-500/20",
        dividerBorder: "border-red-500/20",
        backCapsule:
          "bg-zinc-950/88 hover:bg-red-950/80 border-red-500/35 hover:border-red-400 text-zinc-100 hover:text-white",
        backBadge:
          "bg-gradient-to-tr from-red-600/60 via-rose-500/50 to-orange-500/50 border-red-400/50 text-white",
        headerIconBox:
          "bg-gradient-to-br from-red-950 via-rose-900/70 to-black border-red-500/40 shadow-[0_0_20px_rgba(239,68,68,0.3)]",
        btnActive:
          "bg-gradient-to-r from-red-600 via-rose-600 to-orange-600 text-white shadow-lg shadow-red-600/30",
        btnSecondary:
          "bg-red-950/60 hover:bg-red-900/80 border-red-500/35 text-red-100 hover:text-white",
        btnTabIdle:
          "bg-black/70 hover:bg-red-950/60 border-red-500/20 text-zinc-300 hover:text-white",
        iconBtn:
          "bg-black/80 hover:bg-red-900/80 border-red-500/30 text-zinc-200 hover:text-white",
        iconBtnPinned:
          "bg-red-600/35 border-red-400/75 text-red-100",
        inputClass:
          "border-red-500/30 bg-black/80 text-white placeholder-zinc-400 focus:ring-2 focus:ring-red-500 focus:border-red-400",
        optionBg: "bg-zinc-950 text-white",
        focusRing: "focus:ring-red-500",
        progressTrack: "bg-zinc-900 border-red-500/20",
        progressFill:
          "bg-gradient-to-r from-red-600 to-rose-400 shadow-[0_0_8px_rgba(239,68,68,0.8)]",
        episodeRow:
          "bg-red-950/30 hover:bg-red-950/60 border-red-500/20",
        statusBanner:
          "bg-zinc-950/95 border-red-400/55 text-red-100",
        modalCard:
          "bg-zinc-950/98 border-red-500/40 shadow-[0_20px_60px_rgba(0,0,0,0.9)]",
        ambient: "from-red-600/14 via-transparent to-transparent",
        laser: "from-transparent via-red-500 to-rose-400",
        arrow: "text-red-400 drop-shadow-[0_0_8px_rgba(248,113,113,0.85)]",
      };
    case "midnight":
      return {
        pageBg:
          "bg-gradient-to-br from-slate-950/65 via-blue-950/30 to-black/75",
        baseText: "text-slate-100",
        mutedText: "text-slate-300",
        subMutedText: "text-slate-400",
        accentText: "text-sky-300",
        accentBar: "bg-sky-400 shadow-[0_0_14px_rgba(56,189,248,0.95)]",
        badgeBg: "bg-blue-950/75 border-blue-500/35 text-sky-200",
        subtleBadge: "bg-black/75 border-blue-500/25 text-slate-200",
        surfacePanel:
          "bg-slate-950/68 border-blue-500/30 shadow-[0_12px_36px_rgba(59,130,246,0.16)]",
        subPanel: "bg-black/70 border-blue-500/25",
        cardFooter:
          "bg-gradient-to-b from-slate-950 to-black border-t border-blue-500/25",
        liveCard:
          "bg-slate-950/90 border-blue-500/25 hover:border-sky-400/75",
        liveCardPinned:
          "bg-slate-950/92 border-sky-400/70 shadow-[0_0_20px_rgba(56,189,248,0.22)]",
        logoStage:
          "bg-gradient-to-b from-slate-900 via-black to-slate-950 border-blue-500/20",
        dividerBorder: "border-blue-500/20",
        backCapsule:
          "bg-slate-950/88 hover:bg-blue-950/80 border-blue-500/35 hover:border-sky-400 text-slate-100 hover:text-white",
        backBadge:
          "bg-gradient-to-tr from-blue-600/60 via-sky-500/50 to-cyan-400/50 border-sky-400/50 text-white",
        headerIconBox:
          "bg-gradient-to-br from-blue-950 via-sky-900/70 to-black border-blue-500/40 shadow-[0_0_20px_rgba(59,130,246,0.3)]",
        btnActive:
          "bg-gradient-to-r from-blue-600 via-cyan-600 to-sky-600 text-white shadow-lg shadow-blue-600/30",
        btnSecondary:
          "bg-blue-950/60 hover:bg-blue-900/80 border-blue-500/35 text-blue-100 hover:text-white",
        btnTabIdle:
          "bg-black/70 hover:bg-blue-950/60 border-blue-500/20 text-slate-300 hover:text-white",
        iconBtn:
          "bg-black/80 hover:bg-blue-900/80 border-blue-500/30 text-slate-200 hover:text-white",
        iconBtnPinned:
          "bg-blue-600/35 border-sky-400/75 text-sky-100",
        inputClass:
          "border-blue-500/30 bg-black/80 text-white placeholder-slate-400 focus:ring-2 focus:ring-sky-400 focus:border-sky-400",
        optionBg: "bg-slate-950 text-white",
        focusRing: "focus:ring-sky-400",
        progressTrack: "bg-slate-900 border-blue-500/20",
        progressFill:
          "bg-gradient-to-r from-blue-500 to-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)]",
        episodeRow:
          "bg-blue-950/30 hover:bg-blue-950/60 border-blue-500/20",
        statusBanner:
          "bg-slate-950/95 border-sky-400/55 text-sky-100",
        modalCard:
          "bg-slate-950/98 border-blue-500/40 shadow-[0_20px_60px_rgba(0,0,0,0.9)]",
        ambient: "from-blue-600/14 via-transparent to-transparent",
        laser: "from-transparent via-sky-400 to-blue-500",
        arrow: "text-blue-400 drop-shadow-[0_0_8px_rgba(96,165,250,0.85)]",
      };
    case "emerald":
      return {
        pageBg:
          "bg-gradient-to-br from-neutral-950/65 via-emerald-950/30 to-black/75",
        baseText: "text-neutral-100",
        mutedText: "text-neutral-300",
        subMutedText: "text-neutral-400",
        accentText: "text-emerald-300",
        accentBar: "bg-emerald-400 shadow-[0_0_14px_rgba(52,211,153,0.95)]",
        badgeBg: "bg-emerald-950/75 border-emerald-500/35 text-emerald-200",
        subtleBadge: "bg-black/75 border-emerald-500/25 text-neutral-200",
        surfacePanel:
          "bg-neutral-950/68 border-emerald-500/30 shadow-[0_12px_36px_rgba(16,185,129,0.16)]",
        subPanel: "bg-black/70 border-emerald-500/25",
        cardFooter:
          "bg-gradient-to-b from-neutral-950 to-black border-t border-emerald-500/25",
        liveCard:
          "bg-neutral-950/90 border-emerald-500/25 hover:border-emerald-400/75",
        liveCardPinned:
          "bg-neutral-950/92 border-emerald-400/70 shadow-[0_0_20px_rgba(16,185,129,0.22)]",
        logoStage:
          "bg-gradient-to-b from-neutral-900 via-black to-neutral-950 border-emerald-500/20",
        dividerBorder: "border-emerald-500/20",
        backCapsule:
          "bg-neutral-950/88 hover:bg-emerald-950/80 border-emerald-500/35 hover:border-emerald-400 text-neutral-100 hover:text-white",
        backBadge:
          "bg-gradient-to-tr from-emerald-600/60 via-teal-500/50 to-green-400/50 border-emerald-400/50 text-white",
        headerIconBox:
          "bg-gradient-to-br from-emerald-950 via-teal-900/70 to-black border-emerald-500/40 shadow-[0_0_20px_rgba(16,185,129,0.3)]",
        btnActive:
          "bg-gradient-to-r from-emerald-600 via-teal-600 to-green-600 text-white shadow-lg shadow-emerald-600/30",
        btnSecondary:
          "bg-emerald-950/60 hover:bg-emerald-900/80 border-emerald-500/35 text-emerald-100 hover:text-white",
        btnTabIdle:
          "bg-black/70 hover:bg-emerald-950/60 border-emerald-500/20 text-neutral-300 hover:text-white",
        iconBtn:
          "bg-black/80 hover:bg-emerald-900/80 border-emerald-500/30 text-neutral-200 hover:text-white",
        iconBtnPinned:
          "bg-emerald-600/35 border-emerald-400/75 text-emerald-100",
        inputClass:
          "border-emerald-500/30 bg-black/80 text-white placeholder-neutral-400 focus:ring-2 focus:ring-emerald-400 focus:border-emerald-400",
        optionBg: "bg-neutral-950 text-white",
        focusRing: "focus:ring-emerald-400",
        progressTrack: "bg-neutral-900 border-emerald-500/20",
        progressFill:
          "bg-gradient-to-r from-emerald-500 to-teal-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]",
        episodeRow:
          "bg-emerald-950/30 hover:bg-emerald-950/60 border-emerald-500/20",
        statusBanner:
          "bg-neutral-950/95 border-emerald-400/55 text-emerald-100",
        modalCard:
          "bg-neutral-950/98 border-emerald-500/40 shadow-[0_20px_60px_rgba(0,0,0,0.9)]",
        ambient: "from-emerald-600/14 via-transparent to-transparent",
        laser: "from-transparent via-emerald-400 to-teal-400",
        arrow: "text-emerald-300 drop-shadow-[0_0_8px_rgba(110,231,183,0.85)]",
      };
    case "amber":
      return {
        pageBg:
          "bg-gradient-to-br from-stone-950/65 via-yellow-950/30 to-black/75",
        baseText: "text-stone-100",
        mutedText: "text-stone-300",
        subMutedText: "text-stone-400",
        accentText: "text-amber-300",
        accentBar: "bg-amber-400 shadow-[0_0_14px_rgba(251,191,36,0.95)]",
        badgeBg: "bg-amber-950/75 border-amber-500/35 text-amber-200",
        subtleBadge: "bg-black/75 border-amber-500/25 text-stone-200",
        surfacePanel:
          "bg-stone-950/68 border-amber-500/30 shadow-[0_12px_36px_rgba(245,158,11,0.16)]",
        subPanel: "bg-black/70 border-amber-500/25",
        cardFooter:
          "bg-gradient-to-b from-stone-950 to-black border-t border-amber-500/25",
        liveCard:
          "bg-stone-950/90 border-amber-500/25 hover:border-amber-400/75",
        liveCardPinned:
          "bg-stone-950/92 border-amber-400/70 shadow-[0_0_20px_rgba(245,158,11,0.22)]",
        logoStage:
          "bg-gradient-to-b from-stone-900 via-black to-stone-950 border-amber-500/20",
        dividerBorder: "border-amber-500/20",
        backCapsule:
          "bg-stone-950/88 hover:bg-amber-950/80 border-amber-500/35 hover:border-amber-400 text-stone-100 hover:text-white",
        backBadge:
          "bg-gradient-to-tr from-amber-600/60 via-yellow-500/50 to-orange-500/50 border-amber-400/50 text-white",
        headerIconBox:
          "bg-gradient-to-br from-amber-950 via-yellow-900/70 to-black border-amber-500/40 shadow-[0_0_20px_rgba(245,158,11,0.3)]",
        btnActive:
          "bg-gradient-to-r from-amber-500 via-amber-600 to-yellow-600 text-white shadow-lg shadow-amber-600/30",
        btnSecondary:
          "bg-amber-950/60 hover:bg-amber-900/80 border-amber-500/35 text-amber-100 hover:text-white",
        btnTabIdle:
          "bg-black/70 hover:bg-amber-950/60 border-amber-500/20 text-stone-300 hover:text-white",
        iconBtn:
          "bg-black/80 hover:bg-amber-900/80 border-amber-500/30 text-stone-200 hover:text-white",
        iconBtnPinned:
          "bg-amber-600/35 border-amber-400/75 text-amber-100",
        inputClass:
          "border-amber-500/30 bg-black/80 text-white placeholder-stone-400 focus:ring-2 focus:ring-amber-400 focus:border-amber-400",
        optionBg: "bg-stone-950 text-white",
        focusRing: "focus:ring-amber-400",
        progressTrack: "bg-stone-900 border-amber-500/20",
        progressFill:
          "bg-gradient-to-r from-amber-500 to-yellow-400 shadow-[0_0_8px_rgba(245,158,11,0.8)]",
        episodeRow:
          "bg-amber-950/30 hover:bg-amber-950/60 border-amber-500/20",
        statusBanner:
          "bg-stone-950/95 border-amber-400/55 text-amber-100",
        modalCard:
          "bg-stone-950/98 border-amber-500/40 shadow-[0_20px_60px_rgba(0,0,0,0.9)]",
        ambient: "from-amber-600/14 via-transparent to-transparent",
        laser: "from-transparent via-amber-400 to-orange-500",
        arrow: "text-amber-300 drop-shadow-[0_0_8px_rgba(252,211,77,0.85)]",
      };
    case "cyan":
      return {
        pageBg:
          "bg-gradient-to-br from-slate-950/65 via-cyan-950/30 to-black/75",
        baseText: "text-slate-100",
        mutedText: "text-slate-300",
        subMutedText: "text-slate-400",
        accentText: "text-cyan-300",
        accentBar: "bg-cyan-400 shadow-[0_0_14px_rgba(34,211,238,0.95)]",
        badgeBg: "bg-cyan-950/75 border-cyan-500/35 text-cyan-200",
        subtleBadge: "bg-black/75 border-cyan-500/25 text-slate-200",
        surfacePanel:
          "bg-slate-950/68 border-cyan-500/30 shadow-[0_12px_36px_rgba(6,182,212,0.16)]",
        subPanel: "bg-black/70 border-cyan-500/25",
        cardFooter:
          "bg-gradient-to-b from-slate-950 to-black border-t border-cyan-500/25",
        liveCard:
          "bg-slate-950/90 border-cyan-500/25 hover:border-cyan-400/75",
        liveCardPinned:
          "bg-slate-950/92 border-cyan-400/70 shadow-[0_0_20px_rgba(6,182,212,0.22)]",
        logoStage:
          "bg-gradient-to-b from-slate-900 via-black to-slate-950 border-cyan-500/20",
        dividerBorder: "border-cyan-500/20",
        backCapsule:
          "bg-slate-950/88 hover:bg-cyan-950/80 border-cyan-500/35 hover:border-cyan-400 text-slate-100 hover:text-white",
        backBadge:
          "bg-gradient-to-tr from-cyan-600/60 via-teal-500/50 to-sky-400/50 border-cyan-400/50 text-white",
        headerIconBox:
          "bg-gradient-to-br from-cyan-950 via-teal-900/70 to-black border-cyan-500/40 shadow-[0_0_20px_rgba(6,182,212,0.3)]",
        btnActive:
          "bg-gradient-to-r from-cyan-600 via-teal-600 to-blue-600 text-white shadow-lg shadow-cyan-600/30",
        btnSecondary:
          "bg-cyan-950/60 hover:bg-cyan-900/80 border-cyan-500/35 text-cyan-100 hover:text-white",
        btnTabIdle:
          "bg-black/70 hover:bg-cyan-950/60 border-cyan-500/20 text-slate-300 hover:text-white",
        iconBtn:
          "bg-black/80 hover:bg-cyan-900/80 border-cyan-500/30 text-slate-200 hover:text-white",
        iconBtnPinned:
          "bg-cyan-600/35 border-cyan-400/75 text-cyan-100",
        inputClass:
          "border-cyan-500/30 bg-black/80 text-white placeholder-slate-400 focus:ring-2 focus:ring-cyan-400 focus:border-cyan-400",
        optionBg: "bg-slate-950 text-white",
        focusRing: "focus:ring-cyan-400",
        progressTrack: "bg-slate-900 border-cyan-500/20",
        progressFill:
          "bg-gradient-to-r from-cyan-500 to-teal-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]",
        episodeRow:
          "bg-cyan-950/30 hover:bg-cyan-950/60 border-cyan-500/20",
        statusBanner:
          "bg-slate-950/95 border-cyan-400/55 text-cyan-100",
        modalCard:
          "bg-slate-950/98 border-cyan-500/40 shadow-[0_20px_60px_rgba(0,0,0,0.9)]",
        ambient: "from-cyan-600/14 via-transparent to-transparent",
        laser: "from-transparent via-cyan-400 to-teal-400",
        arrow: "text-cyan-300 drop-shadow-[0_0_8px_rgba(103,232,249,0.85)]",
      };
    case "violet":
    default:
      return {
        pageBg:
          "bg-gradient-to-br from-slate-950/65 via-purple-950/30 to-black/75",
        baseText: "text-slate-100",
        mutedText: "text-slate-300",
        subMutedText: "text-slate-400",
        accentText: "text-violet-300",
        accentBar: "bg-violet-500 shadow-[0_0_14px_rgba(139,92,246,0.95)]",
        badgeBg: "bg-purple-950/75 border-violet-500/35 text-violet-200",
        subtleBadge: "bg-black/75 border-violet-500/25 text-slate-200",
        surfacePanel:
          "bg-slate-950/68 border-violet-500/30 shadow-[0_12px_36px_rgba(139,92,246,0.16)]",
        subPanel: "bg-black/70 border-violet-500/25",
        cardFooter:
          "bg-gradient-to-b from-slate-950 to-black border-t border-violet-500/25",
        liveCard:
          "bg-slate-950/90 border-violet-500/25 hover:border-violet-400/75",
        liveCardPinned:
          "bg-slate-950/92 border-violet-400/70 shadow-[0_0_20px_rgba(139,92,246,0.22)]",
        logoStage:
          "bg-gradient-to-b from-slate-900 via-black to-slate-950 border-violet-500/20",
        dividerBorder: "border-violet-500/20",
        backCapsule:
          "bg-slate-950/88 hover:bg-purple-950/80 border-violet-500/35 hover:border-violet-400 text-slate-100 hover:text-white",
        backBadge:
          "bg-gradient-to-tr from-violet-600/60 via-purple-500/50 to-indigo-500/50 border-violet-400/50 text-white",
        headerIconBox:
          "bg-gradient-to-br from-purple-950 via-violet-900/70 to-black border-violet-500/40 shadow-[0_0_20px_rgba(168,85,247,0.3)]",
        btnActive:
          "bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 text-white shadow-lg shadow-violet-600/30",
        btnSecondary:
          "bg-purple-950/60 hover:bg-purple-900/80 border-violet-500/35 text-purple-100 hover:text-white",
        btnTabIdle:
          "bg-black/70 hover:bg-purple-950/60 border-violet-500/20 text-slate-300 hover:text-white",
        iconBtn:
          "bg-black/80 hover:bg-purple-900/80 border-violet-500/30 text-slate-200 hover:text-white",
        iconBtnPinned:
          "bg-violet-600/35 border-violet-400/75 text-violet-100",
        inputClass:
          "border-violet-500/30 bg-black/80 text-white placeholder-slate-400 focus:ring-2 focus:ring-violet-400 focus:border-violet-400",
        optionBg: "bg-slate-950 text-white",
        focusRing: "focus:ring-violet-400",
        progressTrack: "bg-slate-900 border-violet-500/20",
        progressFill:
          "bg-gradient-to-r from-violet-500 to-purple-400 shadow-[0_0_8px_rgba(139,92,246,0.8)]",
        episodeRow:
          "bg-purple-950/30 hover:bg-purple-950/60 border-violet-500/20",
        statusBanner:
          "bg-slate-950/95 border-violet-400/55 text-violet-100",
        modalCard:
          "bg-slate-950/98 border-violet-500/40 shadow-[0_20px_60px_rgba(0,0,0,0.9)]",
        ambient: "from-violet-600/14 via-transparent to-transparent",
        laser: "from-transparent via-purple-500 to-violet-400",
        arrow: "text-purple-400 drop-shadow-[0_0_8px_rgba(192,132,252,0.85)]",
      };
  }
}

export function resolveRemotePosterUrl(
  path: string | null | undefined,
  width: "w342" | "w500"
): string | null {
  if (!path) return null;
  if (path.startsWith("http://") || path.startsWith("https://")) {
    return width === "w342"
      ? path.replace("image.tmdb.org/t/p/w500", "image.tmdb.org/t/p/w342")
      : path;
  }
  return `https://image.tmdb.org/t/p/${width}${path}`;
}

export function resolvePosterSrc(
  path: string | null | undefined,
  width: "w342" | "w500"
): string | null {
  const remote = resolveRemotePosterUrl(path, width);
  if (!remote) return null;
  const cached = getCachedArtworkSrcSync(remote);
  if (cached && cached !== remote) return cached;
  queueArtworkDownload(remote, false);
  return remote;
}

export function formatWatchedAgo(timestamp: number, clockFormat: "12h" | "24h"): string {
  if (!timestamp) return "Recently";
  const diffMin = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago • ${formatAppTime(timestamp, clockFormat)}`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(timestamp).toLocaleDateString([], {
    month: "short",
    day: "numeric",
  });
}
