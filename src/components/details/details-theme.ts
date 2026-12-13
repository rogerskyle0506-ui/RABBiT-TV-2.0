// src/components/details/details-theme.ts
import { resolveRepoAsset } from "@/lib/assets";
import { type AppTheme, purgeOldTmdbCaches } from "@/lib/settings";

export const MY_LIST_STORAGE_KEY = "rabtv_my_list";
export const FAVORITES_STORAGE_KEY = "rabtv_favorites";

export const RABBIT_TV_BUTTON_WRAPPER_URL = resolveRepoAsset(
  "rabbit-tv-button-wrapper-background.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-wrapper-background.jpg"
);
export const RABBIT_TV_PILL_TRACK_URL = resolveRepoAsset(
  "rabbit-tv-pill-track-background.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-track-background.jpg"
);
export const RABBIT_TV_PILL_INACTIVE_URL = resolveRepoAsset(
  "rabbit-tv-pill-inactive-dark.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-inactive-dark.jpg"
);
export const RABBIT_TV_PILL_ACTIVE_URL = resolveRepoAsset(
  "rabbit-tv-pill-active-crimson.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-active-crimson.jpg"
);
export const RABBIT_TV_PLAY_PRIMARY_URL = resolveRepoAsset(
  "rabbit-tv-button-play-primary.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-play-primary.jpg"
);
export const RABBIT_TV_ACTION_SECONDARY_URL = resolveRepoAsset(
  "rabbit-tv-button-action-secondary.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-action-secondary.jpg"
);
export const RABBIT_TV_DETAILS_PANEL_URL = resolveRepoAsset(
  "rabbit-tv-details-panel-background.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-details-panel-background.jpg"
);
export const RABBIT_TV_TRAILER_BADGE_URL = resolveRepoAsset(
  "rabbit-tv-badge-trailer-square.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-badge-trailer-square.jpg"
);
export const RABBIT_TV_STAT_CARD_URL = resolveRepoAsset(
  "rabbit-tv-stat-card-background.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-stat-card-background.jpg"
);
export const RABBIT_TV_HOME_BTN_URL = resolveRepoAsset(
  "rabbit-tv-search-button-home-primary.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-button-home-primary.jpg"
);

export interface FranchiseShelfPart extends FranchisePart {
  orderNumber: number;
  isCurrent: boolean;
  isWatched: boolean;
}

export interface FranchiseShelfData {
  name: string;
  parts: FranchiseShelfPart[];
  watchedCount: number;
  totalCount: number;
  progressPct: number;
}

export interface DetailsThemeTokens {
  pageBg: string;
  baseText: string;
  mutedText: string;
  subMutedText: string;
  text: string;
  textLight: string;
  bg: string;
  border: string;
  ring: string;
  accentBar: string;
  badge: string;
  subtleBadge: string;
  surfacePanel: string;
  subPanel: string;
  dropdownMenu: string;
  selectBtn: string;
  dividerBorder: string;
  backCapsule: string;
  backBadge: string;
  posterShadow: string;
  trailerBtn: string;
  trailerPlayDot: string;
  trailerBackBg: string;
  playBtn: string;
  btnSecondary: string;
  btnActive: string;
  statCard: string;
  avatarFrame: string;
  avatarRing: string;
  avatarGlow: string;
  ambient: string;
  laserLine: string;
  arrow: string;
}

export function getDetailsThemeTokens(theme: AppTheme): DetailsThemeTokens {
  switch (theme) {
    case "red":
      return {
        pageBg: "bg-gradient-to-br from-zinc-950/65 via-red-950/30 to-black/75",
        baseText: "text-zinc-100",
        mutedText: "text-zinc-300",
        subMutedText: "text-zinc-400",
        text: "text-red-400",
        textLight: "text-red-200",
        bg: "bg-red-600",
        border: "border-red-500",
        ring: "focus:ring-red-500",
        accentBar: "bg-red-500 shadow-[0_0_15px_rgba(239,68,68,0.95)]",
        badge: "text-red-200 border-red-500/35 bg-red-950/75",
        subtleBadge: "text-zinc-200 border-red-500/25 bg-black/75",
        surfacePanel:
          "bg-zinc-950/68 border-red-500/30 shadow-[0_16px_50px_rgba(239,68,68,0.18)]",
        subPanel: "bg-black/70 border-red-500/25",
        dropdownMenu: "bg-zinc-950/98 border-red-500/35 shadow-2xl",
        selectBtn:
          "border-red-500/30 bg-black/75 text-white hover:border-red-400/60",
        dividerBorder: "border-red-500/20",
        backCapsule:
          "bg-zinc-950/88 hover:bg-red-950/80 border-red-500/35 hover:border-red-400 text-zinc-100 hover:text-white",
        backBadge:
          "bg-gradient-to-tr from-red-600/60 via-rose-500/50 to-orange-500/50 border-red-400/50 text-white",
        posterShadow:
          "border-red-500/35 shadow-[0_20px_50px_rgba(0,0,0,0.9),0_0_26px_rgba(239,68,68,0.25)]",
        trailerBtn:
          "bg-zinc-950/85 hover:bg-red-950/90 border-red-400/55 hover:border-red-300 text-red-100 shadow-[0_0_20px_rgba(239,68,68,0.4)]",
        trailerPlayDot:
          "border-red-300/75 bg-gradient-to-tr from-red-600/70 to-orange-500/60 text-white",
        trailerBackBg: "from-zinc-950/95 via-red-950/40 to-black/95",
        playBtn:
          "bg-gradient-to-r from-red-600 via-rose-600 to-orange-600 text-white shadow-[0_0_25px_rgba(239,68,68,0.45)] hover:shadow-[0_0_35px_rgba(239,68,68,0.7)]",
        btnSecondary:
          "bg-zinc-950/85 hover:bg-red-950/70 border-red-500/35 hover:border-red-400 text-red-100 hover:text-white",
        btnActive:
          "bg-red-600/35 border-red-400 text-white shadow-[0_0_22px_rgba(239,68,68,0.45)]",
        statCard:
          "bg-zinc-950/85 border-red-500/25 hover:border-red-400/60 shadow-[0_10px_28px_rgba(0,0,0,0.65)]",
        avatarFrame: "bg-zinc-950 border-zinc-950",
        avatarRing: "from-red-500 via-rose-400 to-orange-400",
        avatarGlow:
          "shadow-[0_0_16px_rgba(239,68,68,0.3)] group-hover:shadow-[0_0_24px_rgba(239,68,68,0.55)]",
        ambient: "from-red-600/18 via-transparent to-transparent",
        laserLine: "from-transparent via-red-500 to-rose-400",
        arrow: "text-red-400 drop-shadow-[0_0_8px_rgba(248,113,113,0.85)]",
      };
    case "midnight":
      return {
        pageBg:
          "bg-gradient-to-br from-slate-950/65 via-blue-950/30 to-black/75",
        baseText: "text-slate-100",
        mutedText: "text-slate-300",
        subMutedText: "text-slate-400",
        text: "text-sky-300",
        textLight: "text-sky-100",
        bg: "bg-blue-600",
        border: "border-blue-500",
        ring: "focus:ring-sky-400",
        accentBar: "bg-sky-400 shadow-[0_0_15px_rgba(56,189,248,0.95)]",
        badge: "text-sky-200 border-blue-500/35 bg-blue-950/75",
        subtleBadge: "text-slate-200 border-blue-500/25 bg-black/75",
        surfacePanel:
          "bg-slate-950/68 border-blue-500/30 shadow-[0_16px_50px_rgba(59,130,246,0.18)]",
        subPanel: "bg-black/70 border-blue-500/25",
        dropdownMenu: "bg-slate-950/98 border-blue-500/35 shadow-2xl",
        selectBtn:
          "border-blue-500/30 bg-black/75 text-white hover:border-sky-400/60",
        dividerBorder: "border-blue-500/20",
        backCapsule:
          "bg-slate-950/88 hover:bg-blue-950/80 border-blue-500/35 hover:border-sky-400 text-slate-100 hover:text-white",
        backBadge:
          "bg-gradient-to-tr from-blue-600/60 via-sky-500/50 to-cyan-400/50 border-sky-400/50 text-white",
        posterShadow:
          "border-blue-500/35 shadow-[0_20px_50px_rgba(0,0,0,0.9),0_0_26px_rgba(59,130,246,0.25)]",
        trailerBtn:
          "bg-slate-950/85 hover:bg-blue-950/90 border-sky-400/55 hover:border-sky-300 text-sky-100 shadow-[0_0_20px_rgba(56,189,248,0.4)]",
        trailerPlayDot:
          "border-sky-300/75 bg-gradient-to-tr from-blue-600/70 to-cyan-500/60 text-white",
        trailerBackBg: "from-slate-950/95 via-blue-950/40 to-black/95",
        playBtn:
          "bg-gradient-to-r from-blue-600 via-sky-500 to-cyan-500 text-white shadow-[0_0_25px_rgba(56,189,248,0.45)] hover:shadow-[0_0_35px_rgba(56,189,248,0.7)]",
        btnSecondary:
          "bg-slate-950/85 hover:bg-blue-950/70 border-blue-500/35 hover:border-sky-400 text-blue-100 hover:text-white",
        btnActive:
          "bg-blue-600/35 border-sky-400 text-white shadow-[0_0_22px_rgba(56,189,248,0.45)]",
        statCard:
          "bg-slate-950/85 border-blue-500/25 hover:border-sky-400/60 shadow-[0_10px_28px_rgba(0,0,0,0.65)]",
        avatarFrame: "bg-slate-950 border-slate-950",
        avatarRing: "from-cyan-400 via-sky-500 to-blue-500",
        avatarGlow:
          "shadow-[0_0_16px_rgba(59,130,246,0.3)] group-hover:shadow-[0_0_24px_rgba(56,189,248,0.55)]",
        ambient: "from-blue-600/18 via-transparent to-transparent",
        laserLine: "from-transparent via-sky-400 to-blue-500",
        arrow: "text-blue-400 drop-shadow-[0_0_8px_rgba(96,165,250,0.85)]",
      };
    case "emerald":
      return {
        pageBg:
          "bg-gradient-to-br from-neutral-950/65 via-emerald-950/30 to-black/75",
        baseText: "text-neutral-100",
        mutedText: "text-neutral-300",
        subMutedText: "text-neutral-400",
        text: "text-emerald-300",
        textLight: "text-emerald-100",
        bg: "bg-emerald-600",
        border: "border-emerald-500",
        ring: "focus:ring-emerald-400",
        accentBar: "bg-emerald-400 shadow-[0_0_15px_rgba(52,211,153,0.95)]",
        badge: "text-emerald-200 border-emerald-500/35 bg-emerald-950/75",
        subtleBadge: "text-neutral-200 border-emerald-500/25 bg-black/75",
        surfacePanel:
          "bg-neutral-950/68 border-emerald-500/30 shadow-[0_16px_50px_rgba(16,185,129,0.18)]",
        subPanel: "bg-black/70 border-emerald-500/25",
        dropdownMenu: "bg-neutral-950/98 border-emerald-500/35 shadow-2xl",
        selectBtn:
          "border-emerald-500/30 bg-black/75 text-white hover:border-emerald-400/60",
        dividerBorder: "border-emerald-500/20",
        backCapsule:
          "bg-neutral-950/88 hover:bg-emerald-950/80 border-emerald-500/35 hover:border-emerald-400 text-neutral-100 hover:text-white",
        backBadge:
          "bg-gradient-to-tr from-emerald-600/60 via-teal-500/50 to-green-400/50 border-emerald-400/50 text-white",
        posterShadow:
          "border-emerald-500/35 shadow-[0_20px_50px_rgba(0,0,0,0.9),0_0_26px_rgba(16,185,129,0.25)]",
        trailerBtn:
          "bg-neutral-950/85 hover:bg-emerald-950/90 border-emerald-400/55 hover:border-emerald-300 text-emerald-100 shadow-[0_0_20px_rgba(16,185,129,0.4)]",
        trailerPlayDot:
          "border-emerald-300/75 bg-gradient-to-tr from-emerald-600/70 to-teal-500/60 text-white",
        trailerBackBg: "from-neutral-950/95 via-emerald-950/40 to-black/95",
        playBtn:
          "bg-gradient-to-r from-emerald-600 via-teal-600 to-green-600 text-white shadow-[0_0_25px_rgba(52,211,153,0.45)] hover:shadow-[0_0_35px_rgba(52,211,153,0.7)]",
        btnSecondary:
          "bg-neutral-950/85 hover:bg-emerald-950/70 border-emerald-500/35 hover:border-emerald-400 text-emerald-100 hover:text-white",
        btnActive:
          "bg-emerald-600/35 border-emerald-400 text-white shadow-[0_0_22px_rgba(52,211,153,0.45)]",
        statCard:
          "bg-neutral-950/85 border-emerald-500/25 hover:border-emerald-400/60 shadow-[0_10px_28px_rgba(0,0,0,0.65)]",
        avatarFrame: "bg-neutral-950 border-neutral-950",
        avatarRing: "from-emerald-400 via-teal-400 to-green-500",
        avatarGlow:
          "shadow-[0_0_16px_rgba(16,185,129,0.3)] group-hover:shadow-[0_0_24px_rgba(52,211,153,0.55)]",
        ambient: "from-emerald-600/18 via-transparent to-transparent",
        laserLine: "from-transparent via-emerald-400 to-teal-400",
        arrow: "text-emerald-300 drop-shadow-[0_0_8px_rgba(110,231,183,0.85)]",
      };
    case "amber":
      return {
        pageBg:
          "bg-gradient-to-br from-stone-950/65 via-yellow-950/30 to-black/75",
        baseText: "text-stone-100",
        mutedText: "text-stone-300",
        subMutedText: "text-stone-400",
        text: "text-amber-300",
        textLight: "text-amber-100",
        bg: "bg-amber-600",
        border: "border-amber-500",
        ring: "focus:ring-amber-400",
        accentBar: "bg-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.95)]",
        badge: "text-amber-200 border-amber-500/35 bg-amber-950/75",
        subtleBadge: "text-stone-200 border-amber-500/25 bg-black/75",
        surfacePanel:
          "bg-stone-950/68 border-amber-500/30 shadow-[0_16px_50px_rgba(245,158,11,0.18)]",
        subPanel: "bg-black/70 border-amber-500/25",
        dropdownMenu: "bg-stone-950/98 border-amber-500/35 shadow-2xl",
        selectBtn:
          "border-amber-500/30 bg-black/75 text-white hover:border-amber-400/60",
        dividerBorder: "border-amber-500/20",
        backCapsule:
          "bg-stone-950/88 hover:bg-amber-950/80 border-amber-500/35 hover:border-amber-400 text-stone-100 hover:text-white",
        backBadge:
          "bg-gradient-to-tr from-amber-600/60 via-yellow-500/50 to-orange-500/50 border-amber-400/50 text-white",
        posterShadow:
          "border-amber-500/35 shadow-[0_20px_50px_rgba(0,0,0,0.9),0_0_26px_rgba(245,158,11,0.25)]",
        trailerBtn:
          "bg-stone-950/85 hover:bg-amber-950/90 border-amber-400/55 hover:border-amber-300 text-amber-100 shadow-[0_0_20px_rgba(245,158,11,0.4)]",
        trailerPlayDot:
          "border-amber-300/75 bg-gradient-to-tr from-amber-600/70 to-orange-500/60 text-white",
        trailerBackBg: "from-stone-950/95 via-amber-950/40 to-black/95",
        playBtn:
          "bg-gradient-to-r from-amber-500 via-amber-600 to-yellow-600 text-white shadow-[0_0_25px_rgba(245,158,11,0.45)] hover:shadow-[0_0_35px_rgba(245,158,11,0.7)]",
        btnSecondary:
          "bg-stone-950/85 hover:bg-amber-950/70 border-amber-500/35 hover:border-amber-400 text-amber-100 hover:text-white",
        btnActive:
          "bg-amber-600/35 border-amber-400 text-white shadow-[0_0_22px_rgba(245,158,11,0.45)]",
        statCard:
          "bg-stone-950/85 border-amber-500/25 hover:border-amber-400/60 shadow-[0_10px_28px_rgba(0,0,0,0.65)]",
        avatarFrame: "bg-stone-950 border-stone-950",
        avatarRing: "from-amber-400 via-yellow-400 to-orange-500",
        avatarGlow:
          "shadow-[0_0_16px_rgba(245,158,11,0.3)] group-hover:shadow-[0_0_24px_rgba(245,158,11,0.55)]",
        ambient: "from-amber-600/18 via-transparent to-transparent",
        laserLine: "from-transparent via-amber-400 to-orange-500",
        arrow: "text-amber-300 drop-shadow-[0_0_8px_rgba(252,211,77,0.85)]",
      };
    case "cyan":
      return {
        pageBg:
          "bg-gradient-to-br from-slate-950/65 via-cyan-950/30 to-black/75",
        baseText: "text-slate-100",
        mutedText: "text-slate-300",
        subMutedText: "text-slate-400",
        text: "text-cyan-300",
        textLight: "text-cyan-100",
        bg: "bg-cyan-600",
        border: "border-cyan-500",
        ring: "focus:ring-cyan-400",
        accentBar: "bg-cyan-400 shadow-[0_0_15px_rgba(34,211,238,0.95)]",
        badge: "text-cyan-200 border-cyan-500/35 bg-cyan-950/75",
        subtleBadge: "text-slate-200 border-cyan-500/25 bg-black/75",
        surfacePanel:
          "bg-slate-950/68 border-cyan-500/30 shadow-[0_16px_50px_rgba(6,182,212,0.18)]",
        subPanel: "bg-black/70 border-cyan-500/25",
        dropdownMenu: "bg-slate-950/98 border-cyan-500/35 shadow-2xl",
        selectBtn:
          "border-cyan-500/30 bg-black/75 text-white hover:border-cyan-400/60",
        dividerBorder: "border-cyan-500/20",
        backCapsule:
          "bg-slate-950/88 hover:bg-cyan-950/80 border-cyan-500/35 hover:border-cyan-400 text-slate-100 hover:text-white",
        backBadge:
          "bg-gradient-to-tr from-cyan-600/60 via-teal-500/50 to-sky-400/50 border-cyan-400/50 text-white",
        posterShadow:
          "border-cyan-500/35 shadow-[0_20px_50px_rgba(0,0,0,0.9),0_0_26px_rgba(6,182,212,0.25)]",
        trailerBtn:
          "bg-slate-950/85 hover:bg-cyan-950/90 border-cyan-400/55 hover:border-cyan-300 text-cyan-100 shadow-[0_0_20px_rgba(6,182,212,0.4)]",
        trailerPlayDot:
          "border-cyan-300/75 bg-gradient-to-tr from-cyan-600/70 to-teal-500/60 text-white",
        trailerBackBg: "from-slate-950/95 via-cyan-950/40 to-black/95",
        playBtn:
          "bg-gradient-to-r from-cyan-600 via-teal-600 to-blue-600 text-white shadow-[0_0_25px_rgba(34,211,238,0.45)] hover:shadow-[0_0_35px_rgba(34,211,238,0.7)]",
        btnSecondary:
          "bg-slate-950/85 hover:bg-cyan-950/70 border-cyan-500/35 hover:border-cyan-400 text-cyan-100 hover:text-white",
        btnActive:
          "bg-cyan-600/35 border-cyan-400 text-white shadow-[0_0_22px_rgba(34,211,238,0.45)]",
        statCard:
          "bg-slate-950/85 border-cyan-500/25 hover:border-cyan-400/60 shadow-[0_10px_28px_rgba(0,0,0,0.65)]",
        avatarFrame: "bg-slate-950 border-slate-950",
        avatarRing: "from-cyan-400 via-teal-400 to-sky-500",
        avatarGlow:
          "shadow-[0_0_16px_rgba(6,182,212,0.3)] group-hover:shadow-[0_0_24px_rgba(34,211,238,0.55)]",
        ambient: "from-cyan-600/18 via-transparent to-transparent",
        laserLine: "from-transparent via-cyan-400 to-teal-400",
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
        text: "text-violet-300",
        textLight: "text-violet-100",
        bg: "bg-violet-600",
        border: "border-violet-500",
        ring: "focus:ring-violet-400",
        accentBar: "bg-violet-500 shadow-[0_0_15px_rgba(139,92,246,0.95)]",
        badge: "text-violet-200 border-violet-500/35 bg-purple-950/75",
        subtleBadge: "text-slate-200 border-violet-500/25 bg-black/75",
        surfacePanel:
          "bg-slate-950/68 border-violet-500/30 shadow-[0_16px_50px_rgba(139,92,246,0.18)]",
        subPanel: "bg-black/70 border-violet-500/25",
        dropdownMenu: "bg-slate-950/98 border-violet-500/35 shadow-2xl",
        selectBtn:
          "border-violet-500/30 bg-black/75 text-white hover:border-violet-400/60",
        dividerBorder: "border-violet-500/20",
        backCapsule:
          "bg-slate-950/88 hover:bg-purple-950/80 border-violet-500/35 hover:border-violet-400 text-slate-100 hover:text-white",
        backBadge:
          "bg-gradient-to-tr from-violet-600/60 via-purple-500/50 to-indigo-500/50 border-violet-400/50 text-white",
        posterShadow:
          "border-violet-500/35 shadow-[0_20px_50px_rgba(0,0,0,0.9),0_0_26px_rgba(139,92,246,0.25)]",
        trailerBtn:
          "bg-slate-950/85 hover:bg-purple-950/90 border-violet-400/55 hover:border-violet-300 text-violet-100 shadow-[0_0_20px_rgba(139,92,246,0.4)]",
        trailerPlayDot:
          "border-violet-300/75 bg-gradient-to-tr from-violet-600/70 to-indigo-500/60 text-white",
        trailerBackBg: "from-slate-950/95 via-purple-950/40 to-black/95",
        playBtn:
          "bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 text-white shadow-[0_0_25px_rgba(139,92,246,0.45)] hover:shadow-[0_0_35px_rgba(139,92,246,0.7)]",
        btnSecondary:
          "bg-slate-950/85 hover:bg-purple-950/70 border-violet-500/35 hover:border-violet-400 text-purple-100 hover:text-white",
        btnActive:
          "bg-violet-600/35 border-violet-400 text-white shadow-[0_0_22px_rgba(139,92,246,0.45)]",
        statCard:
          "bg-slate-950/85 border-violet-500/25 hover:border-violet-400/60 shadow-[0_10px_28px_rgba(0,0,0,0.65)]",
        avatarFrame: "bg-slate-950 border-slate-950",
        avatarRing: "from-violet-400 via-purple-500 to-indigo-500",
        avatarGlow:
          "shadow-[0_0_16px_rgba(139,92,246,0.3)] group-hover:shadow-[0_0_24px_rgba(139,92,246,0.55)]",
        ambient: "from-violet-600/18 via-transparent to-transparent",
        laserLine: "from-transparent via-purple-500 to-violet-400",
        arrow: "text-purple-400 drop-shadow-[0_0_8px_rgba(192,132,252,0.85)]",
      };
  }
}

export interface FranchisePart {
  id: string;
  title: string;
  posterPath: string | null;
  releaseDate: string;
  year: string;
  rating?: string;
  adult?: boolean;
}

export interface FranchiseCollection {
  id: number;
  name: string;
  parts: FranchisePart[];
}

export const COLLECTION_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

export function safeSaveCollectionCache(key: string, payload: unknown): void {
  if (typeof window === "undefined") return;
  const serialized = JSON.stringify(payload);
  try {
    localStorage.setItem(key, serialized);
  } catch {
    try {
      purgeOldTmdbCaches();
      localStorage.setItem(key, serialized);
    } catch {
      // ignore if critically full
    }
  }
}
