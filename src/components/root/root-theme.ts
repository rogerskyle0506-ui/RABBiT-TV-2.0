// src/components/root/root-theme.ts
import { resolveRepoAsset } from "@/lib/assets";
import {
  type AppTheme,
  DISCLAIMER_ACCEPTED_KEY,
} from "@/lib/settings";

export const TRIAL_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
export const STARTUP_ROUTED_KEY = "rabtv_startup_tab_applied";

export const HEADER_ICON_URL = "https://avatars.githubusercontent.com/u/330663733?v=4";

export const RABBITHEADERWALL = resolveRepoAsset(
  "rootheaderrabbittv.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rootheaderrabbittv.jpg"
);

export const RABBIT_LOGO_URL = resolveRepoAsset(
  "homelogo.png",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/homelogo.png"
);

export const SIDEBAR_BUTTON_BG_URL = resolveRepoAsset(
  "sidebar.png",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/sidebar.png"
);

export const SEARCHWRAPPER = resolveRepoAsset(
  "search.png",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/search.png"
);

export const BUTTON_WRAPPER_URL = resolveRepoAsset(
  "buttonwrapper.png",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/buttonwrapper.png"
);

export const SEARCH_BUTTON_URL = resolveRepoAsset(
  "searchbutton.png",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/searchbutton.png"
);

export const BACK_TO_HOME_BTN_URL = resolveRepoAsset(
  "Backtohome.png",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/Backtohome.png"
);

export const TV_DETAILS_BTN_URL = resolveRepoAsset(
  "TvDetails.png",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/TvDetails.png"
);

export const REAL_SURPRISE_ME_BTN_URL = resolveRepoAsset(
  "real_surprisemmebutton.png",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/real_surprisemmebutton.png"
);

export const ROOT_FOOTER_CARD_FRAME_URL = resolveRepoAsset(
  "rabbit-tv-community-card-frame.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-community-card-frame.jpg"
);

export const ROOT_FOOTER_BTN_IDLE_URL = resolveRepoAsset(
  "rabbit-tv-button-action-secondary.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-action-secondary.jpg"
);


export const ALL_THEMES_LIST: { id: AppTheme; label: string }[] = [
  { id: "violet", label: "🟣 Violet / Neon" },
  { id: "red", label: "🔴 Red & Black" },
  { id: "midnight", label: "🔵 Midnight & Black" },
  { id: "emerald", label: "🟢 Emerald / Teal" },
  { id: "amber", label: "🟠 Amber / Gold" },
  { id: "cyan", label: "🔷 Cyan / Sky" },
];

export const themeStatusBarMap: Record<AppTheme, string> = {
  violet: "#0f0728",
  red: "#180505",
  midnight: "#050b1a",
  emerald: "#021a12",
  amber: "#1c1505",
  cyan: "#021820",
};

export interface RootThemeTokens {
  bodyBg: string;
  bodyText: string;
  headerBg: string;
  headerBorder: string;
  glowClass: string;
  cardBg: string;
  profileBtn: string;
  avatarFrame: string;
  searchInput: string;
  searchIcon: string;
  searchSubmitBtn: string;
  trialBadge: string;
  footerShell: string;
  footerText: string;
  footerSubText: string;
  footerLink: string;
  footerBtn: string;
  footerVersion: string;
  clockPill: string;
  primaryAccent: string;
  primaryBg: string;
  focusRing: string;
  artTint: string;
}

export function getRootThemeTokens(theme: AppTheme): RootThemeTokens {
  switch (theme) {
    case "red":
      return {
        bodyBg: "bg-gradient-to-br from-zinc-950/78 via-red-950/30 to-black/82",
        bodyText: "text-zinc-100",
        headerBg: "bg-red-950/25 backdrop-blur-md",
        headerBorder: "border-red-500/35",
        glowClass: "border-red-500/50 shadow-[0_0_15px_rgba(239,68,68,0.38)]",
        cardBg: "bg-zinc-950/90 border-red-500/30 shadow-2xl backdrop-blur-xl",
        profileBtn: "text-red-100",
        avatarFrame: "bg-transparent",
        searchInput:
          "border-red-500/30 bg-black/55 text-white placeholder-zinc-300 focus:ring-2 focus:ring-red-500 focus:border-red-400/60",
        searchIcon: "text-red-300",
        searchSubmitBtn: "text-red-100 hover:text-white",
        trialBadge:
          "bg-red-950/50 border-red-500/35 text-red-200 backdrop-blur-md",
        footerShell:
          "border-red-500/20 bg-zinc-950/55 shadow-[0_8px_30px_rgba(239,68,68,0.12)]",
        footerText: "text-zinc-300",
        footerSubText: "text-zinc-400",
        footerLink: "text-red-300 hover:text-red-200",
        footerBtn:
          "bg-red-950/45 hover:bg-red-900/70 border-red-500/30 text-red-100 hover:text-white backdrop-blur-sm",
        footerVersion:
          "bg-black/50 border-red-500/25 text-zinc-300",
        clockPill:
          "bg-zinc-950/60 border-red-500/35 text-red-100 backdrop-blur-md shadow-[0_6px_20px_rgba(239,68,68,0.2)]",
        primaryAccent: "text-red-400",
        primaryBg:
          "bg-gradient-to-r from-red-600 via-rose-600 to-orange-600 text-white shadow-lg shadow-red-600/30",
        focusRing: "focus:ring-red-500",
        artTint: "bg-red-950/15",
      };
    case "midnight":
      return {
        bodyBg: "bg-gradient-to-br from-slate-950/78 via-blue-950/30 to-black/82",
        bodyText: "text-slate-100",
        headerBg: "bg-blue-950/25 backdrop-blur-md",
        headerBorder: "border-blue-500/35",
        glowClass: "border-blue-500/50 shadow-[0_0_15px_rgba(59,130,246,0.38)]",
        cardBg: "bg-slate-950/90 border-blue-500/30 shadow-2xl backdrop-blur-xl",
        profileBtn: "text-blue-100",
        avatarFrame: "bg-transparent",
        searchInput:
          "border-blue-500/30 bg-black/55 text-white placeholder-slate-300 focus:ring-2 focus:ring-sky-400 focus:border-sky-400/60",
        searchIcon: "text-sky-300",
        searchSubmitBtn: "text-sky-100 hover:text-white",
        trialBadge:
          "bg-blue-950/50 border-blue-500/35 text-sky-200 backdrop-blur-md",
        footerShell:
          "border-blue-500/20 bg-slate-950/55 shadow-[0_8px_30px_rgba(59,130,246,0.12)]",
        footerText: "text-slate-300",
        footerSubText: "text-slate-400",
        footerLink: "text-sky-300 hover:text-sky-200",
        footerBtn:
          "bg-blue-950/45 hover:bg-blue-900/70 border-blue-500/30 text-blue-100 hover:text-white backdrop-blur-sm",
        footerVersion:
          "bg-black/50 border-blue-500/25 text-slate-300",
        clockPill:
          "bg-slate-950/60 border-blue-500/35 text-sky-100 backdrop-blur-md shadow-[0_6px_20px_rgba(59,130,246,0.2)]",
        primaryAccent: "text-sky-300",
        primaryBg:
          "bg-gradient-to-r from-blue-600 via-cyan-600 to-sky-600 text-white shadow-lg shadow-blue-600/30",
        focusRing: "focus:ring-sky-400",
        artTint: "bg-blue-950/15",
      };
    case "emerald":
      return {
        bodyBg: "bg-gradient-to-br from-neutral-950/78 via-emerald-950/30 to-black/82",
        bodyText: "text-neutral-100",
        headerBg: "bg-emerald-950/25 backdrop-blur-md",
        headerBorder: "border-emerald-500/35",
        glowClass: "border-emerald-500/50 shadow-[0_0_15px_rgba(16,185,129,0.38)]",
        cardBg: "bg-neutral-950/90 border-emerald-500/30 shadow-2xl backdrop-blur-xl",
        profileBtn: "text-emerald-100",
        avatarFrame: "bg-transparent",
        searchInput:
          "border-emerald-500/30 bg-black/55 text-white placeholder-neutral-300 focus:ring-2 focus:ring-emerald-400 focus:border-emerald-400/60",
        searchIcon: "text-emerald-300",
        searchSubmitBtn: "text-emerald-100 hover:text-white",
        trialBadge:
          "bg-emerald-950/50 border-emerald-500/35 text-emerald-200 backdrop-blur-md",
        footerShell:
          "border-emerald-500/20 bg-neutral-950/55 shadow-[0_8px_30px_rgba(16,185,129,0.12)]",
        footerText: "text-neutral-300",
        footerSubText: "text-neutral-400",
        footerLink: "text-emerald-300 hover:text-emerald-200",
        footerBtn:
          "bg-emerald-950/45 hover:bg-emerald-900/70 border-emerald-500/30 text-emerald-100 hover:text-white backdrop-blur-sm",
        footerVersion:
          "bg-black/50 border-emerald-500/25 text-neutral-300",
        clockPill:
          "bg-neutral-950/60 border-emerald-500/35 text-emerald-100 backdrop-blur-md shadow-[0_6px_20px_rgba(16,185,129,0.2)]",
        primaryAccent: "text-emerald-300",
        primaryBg:
          "bg-gradient-to-r from-emerald-600 via-teal-600 to-green-600 text-white shadow-lg shadow-emerald-600/30",
        focusRing: "focus:ring-emerald-400",
        artTint: "bg-emerald-950/15",
      };
    case "amber":
      return {
        bodyBg: "bg-gradient-to-br from-stone-950/78 via-yellow-950/30 to-black/82",
        bodyText: "text-stone-100",
        headerBg: "bg-yellow-950/25 backdrop-blur-md",
        headerBorder: "border-amber-500/35",
        glowClass: "border-amber-500/50 shadow-[0_0_15px_rgba(245,158,11,0.38)]",
        cardBg: "bg-stone-950/90 border-amber-500/30 shadow-2xl backdrop-blur-xl",
        profileBtn: "text-amber-100",
        avatarFrame: "bg-transparent",
        searchInput:
          "border-amber-500/30 bg-black/55 text-white placeholder-stone-300 focus:ring-2 focus:ring-amber-400 focus:border-amber-400/60",
        searchIcon: "text-amber-300",
        searchSubmitBtn: "text-amber-100 hover:text-white",
        trialBadge:
          "bg-amber-950/50 border-amber-500/35 text-amber-200 backdrop-blur-md",
        footerShell:
          "border-amber-500/20 bg-stone-950/55 shadow-[0_8px_30px_rgba(245,158,11,0.12)]",
        footerText: "text-stone-300",
        footerSubText: "text-stone-400",
        footerLink: "text-amber-300 hover:text-amber-200",
        footerBtn:
          "bg-amber-950/45 hover:bg-amber-900/70 border-amber-500/30 text-amber-100 hover:text-white backdrop-blur-sm",
        footerVersion:
          "bg-black/50 border-amber-500/25 text-stone-300",
        clockPill:
          "bg-stone-950/60 border-amber-500/35 text-amber-100 backdrop-blur-md shadow-[0_6px_20px_rgba(245,158,11,0.2)]",
        primaryAccent: "text-amber-300",
        primaryBg:
          "bg-gradient-to-r from-amber-500 via-amber-600 to-yellow-600 text-white shadow-lg shadow-amber-600/30",
        focusRing: "focus:ring-amber-400",
        artTint: "bg-amber-950/15",
      };
    case "cyan":
      return {
        bodyBg: "bg-gradient-to-br from-slate-950/78 via-cyan-950/30 to-black/82",
        bodyText: "text-slate-100",
        headerBg: "bg-cyan-950/25 backdrop-blur-md",
        headerBorder: "border-cyan-500/35",
        glowClass: "border-cyan-500/50 shadow-[0_0_15px_rgba(6,182,212,0.38)]",
        cardBg: "bg-slate-950/90 border-cyan-500/30 shadow-2xl backdrop-blur-xl",
        profileBtn: "text-cyan-100",
        avatarFrame: "bg-transparent",
        searchInput:
          "border-cyan-500/30 bg-black/55 text-white placeholder-slate-300 focus:ring-2 focus:ring-cyan-400 focus:border-cyan-400/60",
        searchIcon: "text-cyan-300",
        searchSubmitBtn: "text-cyan-100 hover:text-white",
        trialBadge:
          "bg-cyan-950/50 border-cyan-500/35 text-cyan-200 backdrop-blur-md",
        footerShell:
          "border-cyan-500/20 bg-slate-950/55 shadow-[0_8px_30px_rgba(6,182,212,0.12)]",
        footerText: "text-slate-300",
        footerSubText: "text-slate-400",
        footerLink: "text-cyan-300 hover:text-cyan-200",
        footerBtn:
          "bg-cyan-950/45 hover:bg-cyan-900/70 border-cyan-500/30 text-cyan-100 hover:text-white backdrop-blur-sm",
        footerVersion:
          "bg-black/50 border-cyan-500/25 text-slate-300",
        clockPill:
          "bg-slate-950/60 border-cyan-500/35 text-cyan-100 backdrop-blur-md shadow-[0_6px_20px_rgba(6,182,212,0.2)]",
        primaryAccent: "text-cyan-300",
        primaryBg:
          "bg-gradient-to-r from-cyan-600 via-teal-600 to-blue-600 text-white shadow-lg shadow-cyan-600/30",
        focusRing: "focus:ring-cyan-400",
        artTint: "bg-cyan-950/15",
      };
    case "violet":
    default:
      return {
        bodyBg: "bg-gradient-to-br from-slate-950/78 via-purple-950/30 to-black/82",
        bodyText: "text-slate-100",
        headerBg: "bg-purple-950/25 backdrop-blur-md",
        headerBorder: "border-violet-500/35",
        glowClass: "border-violet-500/50 shadow-[0_0_15px_rgba(139,92,246,0.38)]",
        cardBg: "bg-slate-950/90 border-violet-500/30 shadow-2xl backdrop-blur-xl",
        profileBtn: "text-purple-100",
        avatarFrame: "bg-transparent",
        searchInput:
          "border-violet-500/30 bg-black/55 text-white placeholder-slate-300 focus:ring-2 focus:ring-violet-400 focus:border-violet-400/60",
        searchIcon: "text-violet-300",
        searchSubmitBtn: "text-purple-100 hover:text-white",
        trialBadge:
          "bg-purple-950/50 border-violet-500/35 text-violet-200 backdrop-blur-md",
        footerShell:
          "border-violet-500/20 bg-slate-950/55 shadow-[0_8px_30px_rgba(139,92,246,0.12)]",
        footerText: "text-slate-300",
        footerSubText: "text-slate-400",
        footerLink: "text-violet-300 hover:text-violet-200",
        footerBtn:
          "bg-purple-950/45 hover:bg-purple-900/70 border-violet-500/30 text-purple-100 hover:text-white backdrop-blur-sm",
        footerVersion:
          "bg-black/50 border-violet-500/25 text-slate-300",
        clockPill:
          "bg-slate-950/60 border-violet-500/35 text-purple-100 backdrop-blur-md shadow-[0_6px_20px_rgba(139,92,246,0.2)]",
        primaryAccent: "text-violet-400",
        primaryBg:
          "bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 text-white shadow-lg shadow-violet-600/30",
        focusRing: "focus:ring-violet-400",
        artTint: "bg-purple-950/15",
      };
  }
}

export function verifyCurrentAccess(): boolean {
  if (typeof window === "undefined") return false;
  const status = localStorage.getItem("rabtv_access_status");
  const profileName = localStorage.getItem("rabtv_profile_name");

  if (!status || !profileName) return false;

  if (status === "permanent") return true;
  if (status === "trial") {
    const startTime = Number(
      localStorage.getItem("rabtv_trial_start_timestamp") || 0
    );
    if (Date.now() - startTime < TRIAL_DURATION_MS) return true;
    localStorage.setItem("rabtv_access_status", "expired");
    return false;
  }
  if (localStorage.getItem(DISCLAIMER_ACCEPTED_KEY) === "true") {
    localStorage.setItem("rabtv_access_status", "permanent");
    return true;
  }
  return false;
}
