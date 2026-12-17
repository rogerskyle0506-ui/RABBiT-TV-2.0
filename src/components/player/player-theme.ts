// src/components/player/player-theme.ts
// Bundled player UI artwork (via Vite resolveRepoAsset), viewport-locked CSS
// injector, and 6-theme color token definitions for /player.

import type { AppTheme } from "@/lib/settings";
import { resolveRepoAsset } from "@/lib/assets";

export const RABBIT_TV_BUTTON_WRAPPER_URL = resolveRepoAsset(
  "rabbit-tv-button-wrapper-background.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-wrapper-background.jpg"
);

export const RABBIT_TV_PLAY_PRIMARY_URL = resolveRepoAsset(
  "rabbit-tv-button-play-primary.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-play-primary.jpg"
);

export const RABBIT_TV_PILL_INACTIVE_URL = resolveRepoAsset(
  "rabbit-tv-pill-inactive-dark.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-inactive-dark.jpg"
);

export const RABBIT_TV_PILL_ACTIVE_URL = resolveRepoAsset(
  "rabbit-tv-pill-active-crimson.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-active-crimson.jpg"
);

export const RABBIT_TV_PLAYER_ACTION_ACTIVE_URL = resolveRepoAsset(
  "rabbit-tv-player-button-action-active.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-button-action-active.jpg"
);

export const RABBIT_TV_PLAYER_ACTION_DANGER_URL = resolveRepoAsset(
  "rabbit-tv-player-button-action-danger.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-button-action-danger.jpg"
);

export const RABBIT_TV_PLAYER_ACTION_IDLE_URL = resolveRepoAsset(
  "rabbit-tv-player-button-action-idle.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-button-action-idle.jpg"
);

export const RABBIT_TV_PLAYER_LIGHTS_OUT_URL = resolveRepoAsset(
  "rabbit-tv-player-button-lights-out.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-button-lights-out.jpg"
);

export const RABBIT_TV_PLAYER_CONTROL_DECK_URL = resolveRepoAsset(
  "rabbit-tv-player-control-deck-bg.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-control-deck-bg.jpg"
);

export const RABBIT_TV_PLAYER_METADATA_PANEL_URL = resolveRepoAsset(
  "rabbit-tv-player-metadata-panel-background.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-metadata-panel-background.jpg"
);

export const RABBIT_TV_PLAYER_MIRROR_BAR_URL = resolveRepoAsset(
  "rabbit-tv-player-mirror-bar-background.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-mirror-bar-background.jpg"
);

export const RABBIT_TV_PLAYER_OVERLAY_FRAME_URL = resolveRepoAsset(
  "rabbit-tv-player-overlay-frame.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-overlay-frame.jpg"
);

export const RABBIT_TV_HOME_BTN_URL = resolveRepoAsset(
  "rabbit-tv-search-button-home-primary.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-button-home-primary.jpg"
);

export const TV_DETAILS_BTN_URL = resolveRepoAsset(
  "TvDetails.png",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/TvDetails.png"
);

export const RABBIT_TV_LOADING_VIDEO_RAW_URL =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/gemini_generated_video_9e25e863.mp4";

export const RABBIT_TV_LOADING_VIDEO_FALLBACK_URL =
  "https://github.com/rogerskyle0506-ui/RABBiT-TV-2.0/raw/refs/heads/main/assets/gemini_generated_video_9e25e863.mp4";

/**
 * Viewport-locked layout rules for Player top utility wrapper (single
 * buttonwrapper.png holding BOTH Back to Home + TV/Movie Details side-by-side)
 * and recommended catalog header across portrait, landscape, tablet, desktop & TV.
 */
export const PLAYER_VIEWPORT_STYLES = `
  /* 6-Theme Hue-Shift Tokens Synced 1:1 with index.tsx & details.tsx */
  :root,
  html[data-theme="violet"] {
    --rabtv-plr-plate-filter: hue-rotate(-78deg) saturate(1.12) brightness(1.02);
    --rabtv-plr-play-filter: hue-rotate(-74deg) saturate(1.16) brightness(1.05);
  }

  html[data-theme="red"] {
    --rabtv-plr-plate-filter: hue-rotate(0deg) saturate(1.08) brightness(1.0);
    --rabtv-plr-play-filter: hue-rotate(0deg) saturate(1.14) brightness(1.04);
  }

  html[data-theme="midnight"] {
    --rabtv-plr-plate-filter: hue-rotate(-132deg) saturate(1.14) brightness(1.04);
    --rabtv-plr-play-filter: hue-rotate(-128deg) saturate(1.18) brightness(1.06);
  }

  html[data-theme="emerald"] {
    --rabtv-plr-plate-filter: hue-rotate(154deg) saturate(1.10) brightness(1.02);
    --rabtv-plr-play-filter: hue-rotate(150deg) saturate(1.15) brightness(1.04);
  }

  html[data-theme="amber"] {
    --rabtv-plr-plate-filter: hue-rotate(28deg) saturate(1.14) brightness(1.04);
    --rabtv-plr-play-filter: hue-rotate(24deg) saturate(1.18) brightness(1.06);
  }

  html[data-theme="cyan"] {
    --rabtv-plr-plate-filter: hue-rotate(-154deg) saturate(1.12) brightness(1.04);
    --rabtv-plr-play-filter: hue-rotate(-150deg) saturate(1.16) brightness(1.06);
  }

  /* Landscape Full-Width Top Utility Wrapper */
  @media (min-width: 640px) {
    .rabtv-plr-action-plate {
      width: 100% !important;
      max-width: 100% !important;
      padding: 0 3.5% !important;
    }
  }

  /* Top Dual-Wrapper Industrial Backplate (rabbit-tv-button-wrapper-background.jpg) */
  .rabtv-plr-action-plate .rabtv-art-bg {
    background-size: 100% 100%;
    opacity: 0.74;
    filter: var(--rabtv-plr-plate-filter);
    -webkit-mask-image: radial-gradient(
      ellipse 86% 78% at 50% 50%,
      rgba(12, 10, 9, 1) 66%,
      rgba(12, 10, 9, 0.78) 88%,
      rgba(12, 10, 9, 0.32) 100%
    );
    mask-image: radial-gradient(
      ellipse 86% 78% at 50% 50%,
      rgba(12, 10, 9, 1) 66%,
      rgba(12, 10, 9, 0.78) 88%,
      rgba(12, 10, 9, 0.32) 100%
    );
  }

  /* TV Control Deck & Mirror Switcher Bar (overflow: visible so dropdowns never clip) */
  .rabtv-plr-deck {
    position: relative;
    box-sizing: border-box;
    padding: clamp(16px, 4.2vw, 24px) clamp(34px, 12.5%, 72px) !important;
    background-color: rgba(12, 10, 9, 0.74);
    overflow: visible;
  }

  .rabtv-plr-deck-bg {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    opacity: 0.72;
    filter: var(--rabtv-plr-plate-filter);
    -webkit-mask-image: radial-gradient(
      ellipse 95% 88% at 50% 50%,
      rgba(12, 10, 9, 1) 74%,
      rgba(12, 10, 9, 0.72) 93%,
      rgba(12, 10, 9, 0.34) 100%
    );
    mask-image: radial-gradient(
      ellipse 95% 88% at 50% 50%,
      rgba(12, 10, 9, 1) 74%,
      rgba(12, 10, 9, 0.72) 93%,
      rgba(12, 10, 9, 0.34) 100%
    );
    pointer-events: none;
    z-index: 0;
  }

  .rabtv-plr-deck-scrim {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: linear-gradient(180deg, rgba(12, 10, 9, 0.34) 0%, rgba(12, 10, 9, 0.50) 100%);
    pointer-events: none;
    z-index: 1;
  }

  /* Video Player Decorative Frame Overlay (16:9 perimeter bezel, lighten-blended so center video is 100% unobstructed) */
  .rabtv-plr-video-shell {
    position: relative;
    background-color: #0c0a09;
    padding: clamp(6px, 1.4vw, 12px);
    contain: layout paint;
  }

  .rabtv-plr-video-frame-art {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    opacity: 0.92;
    filter: var(--rabtv-plr-plate-filter);
    pointer-events: none;
    z-index: 2;
    mix-blend-mode: lighten;
  }

  /* Full-Viewport Looping Loading Video Curtain (100% x 100% inside the armored player bezel, unstretched via object-fit: cover) */
  .rabtv-plr-loading-curtain {
    position: absolute;
    inset: clamp(6px, 1.4vw, 12px);
    z-index: 20;
    overflow: hidden;
    background-color: #000000;
    contain: layout paint;
  }

  .rabtv-plr-loading-video {
    width: 100%;
    height: 100%;
    display: block;
    object-fit: cover;
    object-position: center center;
  }

  /* Cinema Metadata Panel (rabbit-tv-player-metadata-panel-background.jpg with bottom-right rabbit projector scene) */
  .rabtv-plr-meta-panel {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    padding: clamp(28px, 6.8vw, 44px) clamp(32px, 10%, 62px) !important;
    background-color: rgba(12, 10, 9, 0.74);
    contain: layout paint;
  }

  .rabtv-plr-meta-panel-bg {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    opacity: 0.70;
    filter: var(--rabtv-plr-plate-filter);
    -webkit-mask-image: radial-gradient(
      ellipse 96% 94% at 50% 50%,
      rgba(12, 10, 9, 1) 74%,
      rgba(12, 10, 9, 0.74) 93%,
      rgba(12, 10, 9, 0.34) 100%
    );
    mask-image: radial-gradient(
      ellipse 96% 94% at 50% 50%,
      rgba(12, 10, 9, 1) 74%,
      rgba(12, 10, 9, 0.74) 93%,
      rgba(12, 10, 9, 0.34) 100%
    );
    pointer-events: none;
    z-index: 0;
  }

  .rabtv-plr-meta-panel-scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      180deg,
      rgba(12, 10, 9, 0.54) 0%,
      rgba(12, 10, 9, 0.46) 55%,
      rgba(12, 10, 9, 0.62) 100%
    );
    pointer-events: none;
    z-index: 1;
  }

  /* Tactical Action Buttons (Idle / Active / Danger / Lights-Out / Primary Play) */
  .rabtv-plr-btn {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    padding-inline: clamp(16px, 5vw, 26px) !important;
    background-color: #0c0a09;
    border: 0 !important;
    box-shadow: none !important;
    contain: layout paint;
  }

  .rabtv-plr-btn-art {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    pointer-events: none;
    z-index: 0;
    transition: transform 160ms ease, filter 180ms ease, opacity 160ms ease;
    -webkit-mask-image: radial-gradient(
      ellipse 92% 82% at 50% 50%,
      rgba(12, 10, 9, 1) 72%,
      rgba(12, 10, 9, 0.60) 94%,
      transparent 100%
    );
    mask-image: radial-gradient(
      ellipse 92% 82% at 50% 50%,
      rgba(12, 10, 9, 1) 72%,
      rgba(12, 10, 9, 0.60) 94%,
      transparent 100%
    );
  }

  .rabtv-plr-btn-art--idle {
    opacity: 0.90;
    filter: var(--rabtv-plr-plate-filter) brightness(0.96);
  }

  .rabtv-plr-btn-art--active {
    opacity: 0.98;
    filter: saturate(1.08) brightness(1.04);
  }

  .rabtv-plr-btn-art--danger {
    opacity: 0.96;
    filter: saturate(1.12) brightness(1.02);
  }

  .rabtv-plr-btn-art--lights {
    opacity: 0.96;
    filter: saturate(1.06) brightness(1.02);
  }

  .rabtv-plr-btn-art--primary {
    opacity: 0.96;
    filter: var(--rabtv-plr-play-filter);
  }

  .rabtv-plr-btn:hover .rabtv-plr-btn-art {
    transform: scale(1.03);
    filter: brightness(1.12) saturate(1.12);
  }

  .rabtv-plr-btn-scrim {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 76% 68% at 50% 50%, rgba(12, 10, 9, 0.44) 0%, rgba(12, 10, 9, 0.16) 100%);
    pointer-events: none;
    z-index: 1;
  }

  .rabtv-plr-btn-label {
    position: relative;
    z-index: 2;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-width: 0;
    text-shadow: 0 1px 4px rgba(12, 10, 9, 0.96), 0 0 10px rgba(12, 10, 9, 0.85);
  }

  /* Self-contained, adblocker-safe (no "banner" keyword) blended heading ribbon for /player */
  .rabtv-plr-heading-ribbon {
    position: relative;
    width: 100%;
    height: clamp(42px, 11vw, 52px);
    padding: 0 clamp(26px, 11.5%, 56px);
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    border-radius: 9999px;
    overflow: hidden;
    contain: layout paint;
  }

  .rabtv-plr-heading-bg {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    background-repeat: no-repeat;
    background-position: center center;
    opacity: 0.74;
    filter: var(--rabtv-plr-plate-filter);
    -webkit-mask-image: radial-gradient(
      ellipse 86% 78% at 50% 50%,
      rgba(12, 10, 9, 1) 66%,
      rgba(12, 10, 9, 0.78) 88%,
      rgba(12, 10, 9, 0.32) 100%
    );
    mask-image: radial-gradient(
      ellipse 86% 78% at 50% 50%,
      rgba(12, 10, 9, 1) 66%,
      rgba(12, 10, 9, 0.78) 88%,
      rgba(12, 10, 9, 0.32) 100%
    );
    pointer-events: none;
    z-index: 0;
  }

  .rabtv-plr-heading-title {
    position: relative;
    z-index: 6;
    font-size: clamp(12.5px, 3.4vw, 18.5px);
    line-height: 1.1;
    text-align: center;
  }

  @media (min-width: 640px) {
    .rabtv-plr-heading-ribbon {
      height: clamp(48px, 4.8vw, 60px);
      padding: 0 clamp(38px, 11.5%, 72px);
    }

    .rabtv-plr-heading-title {
      font-size: clamp(15px, 1.6vw, 20.5px);
    }
  }

  @media (min-width: 640px) and (max-height: 500px) {
    .rabtv-plr-heading-ribbon {
      height: 40px;
      padding: 0 11.5%;
    }
  }

  @media (min-width: 1280px) {
    .rabtv-plr-heading-ribbon {
      height: clamp(54px, 4vw, 64px);
    }
  }
`;

const PLAYER_STYLE_TAG_ID = "rabtv-player-viewport-styles-v1";

export function ensurePlayerViewportStyles(): void {
  if (typeof document === "undefined" || !document.head) return;
  if (document.getElementById(PLAYER_STYLE_TAG_ID)) return;
  const styleEl = document.createElement("style");
  styleEl.id = PLAYER_STYLE_TAG_ID;
  styleEl.className = "rabtv-vidsrc-protected";
  styleEl.textContent = PLAYER_VIEWPORT_STYLES;
  document.head.appendChild(styleEl);
}

export interface PlayerThemeTokens {
  pageBg: string;
  baseText: string;
  mutedText: string;
  subMutedText: string;
  surfacePanel: string;
  dropdownMenu: string;
  selectBtn: string;
  dividerBorder: string;
  backCapsule: string;
  backBadge: string;
  btnSecondary: string;
  btnActivePill: string;
  text: string;
  bg: string;
  ring: string;
  accentBar: string;
  badge: string;
  subtleBadge: string;
  episodeActive: string;
  episodeIdle: string;
  episodeThumb: string;
  toastBanner: string;
  lightsOnBtn: string;
  playerFrame: string;
  ambient: string;
  playerGlow: string;
  laserLine: string;
  avatarFrame: string;
  avatarRing: string;
  nextBtn: string;
}

export function getPlayerThemeTokens(theme: AppTheme): PlayerThemeTokens {
  switch (theme) {
    case "red":
      return {
        pageBg: "bg-gradient-to-br from-zinc-950/65 via-red-950/30 to-black/75",
        baseText: "text-zinc-100",
        mutedText: "text-zinc-300",
        subMutedText: "text-zinc-400",
        surfacePanel:
          "bg-zinc-950/68 border-red-500/30 shadow-[0_16px_50px_rgba(0,0,0,0.8)]",
        dropdownMenu:
          "bg-zinc-950/98 border-red-500/35 shadow-2xl",
        selectBtn:
          "border-red-500/30 bg-black/75 text-white hover:border-red-400/60",
        dividerBorder: "border-red-500/20",
        backCapsule:
          "bg-zinc-950/88 hover:bg-red-950/80 border-red-500/35 hover:border-red-400 text-zinc-100 hover:text-white",
        backBadge:
          "bg-gradient-to-tr from-red-600/60 via-rose-500/50 to-orange-500/50 border-red-400/50 text-white",
        btnSecondary:
          "bg-red-950/55 hover:bg-red-900/80 border-red-500/30 text-red-100 hover:text-white",
        btnActivePill:
          "bg-red-600/35 border-red-400/75 text-red-100",
        text: "text-red-400",
        bg: "bg-red-600",
        ring: "focus:ring-red-500",
        accentBar: "bg-red-500 shadow-[0_0_15px_rgba(239,68,68,0.95)]",
        badge: "text-red-200 border-red-500/35 bg-red-950/75",
        subtleBadge: "text-zinc-200 border-red-500/25 bg-black/75",
        episodeActive: "bg-red-950/80 border-red-400/75 ring-1 ring-red-400/50",
        episodeIdle: "bg-black/65 border-red-500/20 hover:bg-red-950/45",
        episodeThumb: "bg-zinc-900 border-red-500/25",
        toastBanner: "bg-zinc-950/95 border-red-400/55 text-red-100",
        lightsOnBtn:
          "bg-red-950/90 hover:bg-red-900 border-red-400/65 text-red-100",
        playerFrame: "border-red-500/35",
        ambient: "from-red-600/20 via-rose-600/5 to-transparent",
        playerGlow:
          "shadow-[0_25px_70px_rgba(0,0,0,0.95),0_0_38px_rgba(239,68,68,0.24)]",
        laserLine: "from-transparent via-red-500 to-rose-400",
        avatarFrame: "bg-zinc-950 border-zinc-950",
        avatarRing: "from-red-500 via-rose-400 to-orange-400",
        nextBtn:
          "bg-gradient-to-r from-red-600 via-rose-600 to-orange-600 text-white shadow-[0_0_20px_rgba(239,68,68,0.45)]",
      };
    case "midnight":
      return {
        pageBg:
          "bg-gradient-to-br from-slate-950/65 via-blue-950/30 to-black/75",
        baseText: "text-slate-100",
        mutedText: "text-slate-300",
        subMutedText: "text-slate-400",
        surfacePanel:
          "bg-slate-950/68 border-blue-500/30 shadow-[0_16px_50px_rgba(0,0,0,0.8)]",
        dropdownMenu:
          "bg-slate-950/98 border-blue-500/35 shadow-2xl",
        selectBtn:
          "border-blue-500/30 bg-black/75 text-white hover:border-sky-400/60",
        dividerBorder: "border-blue-500/20",
        backCapsule:
          "bg-slate-950/88 hover:bg-blue-950/80 border-blue-500/35 hover:border-sky-400 text-slate-100 hover:text-white",
        backBadge:
          "bg-gradient-to-tr from-blue-600/60 via-sky-500/50 to-cyan-400/50 border-sky-400/50 text-white",
        btnSecondary:
          "bg-blue-950/55 hover:bg-blue-900/80 border-blue-500/30 text-blue-100 hover:text-white",
        btnActivePill:
          "bg-blue-600/35 border-sky-400/75 text-sky-100",
        text: "text-sky-300",
        bg: "bg-blue-600",
        ring: "focus:ring-sky-400",
        accentBar: "bg-sky-400 shadow-[0_0_15px_rgba(56,189,248,0.95)]",
        badge: "text-sky-200 border-blue-500/35 bg-blue-950/75",
        subtleBadge: "text-slate-200 border-blue-500/25 bg-black/75",
        episodeActive: "bg-blue-950/80 border-sky-400/75 ring-1 ring-sky-400/50",
        episodeIdle: "bg-black/65 border-blue-500/20 hover:bg-blue-950/45",
        episodeThumb: "bg-slate-900 border-blue-500/25",
        toastBanner: "bg-slate-950/95 border-sky-400/55 text-sky-100",
        lightsOnBtn:
          "bg-blue-950/90 hover:bg-blue-900 border-sky-400/65 text-sky-100",
        playerFrame: "border-blue-500/35",
        ambient: "from-blue-600/20 via-sky-500/5 to-transparent",
        playerGlow:
          "shadow-[0_25px_70px_rgba(0,0,0,0.95),0_0_38px_rgba(56,189,248,0.24)]",
        laserLine: "from-transparent via-sky-400 to-blue-500",
        avatarFrame: "bg-slate-950 border-slate-950",
        avatarRing: "from-cyan-400 via-sky-500 to-blue-500",
        nextBtn:
          "bg-gradient-to-r from-blue-600 via-sky-500 to-cyan-500 text-white shadow-[0_0_20px_rgba(56,189,248,0.45)]",
      };
    case "emerald":
      return {
        pageBg:
          "bg-gradient-to-br from-neutral-950/65 via-emerald-950/30 to-black/75",
        baseText: "text-neutral-100",
        mutedText: "text-neutral-300",
        subMutedText: "text-neutral-400",
        surfacePanel:
          "bg-neutral-950/68 border-emerald-500/30 shadow-[0_16px_50px_rgba(0,0,0,0.8)]",
        dropdownMenu:
          "bg-neutral-950/98 border-emerald-500/35 shadow-2xl",
        selectBtn:
          "border-emerald-500/30 bg-black/75 text-white hover:border-emerald-400/60",
        dividerBorder: "border-emerald-500/20",
        backCapsule:
          "bg-neutral-950/88 hover:bg-emerald-950/80 border-emerald-500/35 hover:border-emerald-400 text-neutral-100 hover:text-white",
        backBadge:
          "bg-gradient-to-tr from-emerald-600/60 via-teal-500/50 to-green-400/50 border-emerald-400/50 text-white",
        btnSecondary:
          "bg-emerald-950/55 hover:bg-emerald-900/80 border-emerald-500/30 text-emerald-100 hover:text-white",
        btnActivePill:
          "bg-emerald-600/35 border-emerald-400/75 text-emerald-100",
        text: "text-emerald-300",
        bg: "bg-emerald-600",
        ring: "focus:ring-emerald-400",
        accentBar: "bg-emerald-400 shadow-[0_0_15px_rgba(52,211,153,0.95)]",
        badge: "text-emerald-200 border-emerald-500/35 bg-emerald-950/75",
        subtleBadge: "text-neutral-200 border-emerald-500/25 bg-black/75",
        episodeActive:
          "bg-emerald-950/80 border-emerald-400/75 ring-1 ring-emerald-400/50",
        episodeIdle: "bg-black/65 border-emerald-500/20 hover:bg-emerald-950/45",
        episodeThumb: "bg-neutral-900 border-emerald-500/25",
        toastBanner: "bg-neutral-950/95 border-emerald-400/55 text-emerald-100",
        lightsOnBtn:
          "bg-emerald-950/90 hover:bg-emerald-900 border-emerald-400/65 text-emerald-100",
        playerFrame: "border-emerald-500/35",
        ambient: "from-emerald-600/20 via-teal-500/5 to-transparent",
        playerGlow:
          "shadow-[0_25px_70px_rgba(0,0,0,0.95),0_0_38px_rgba(52,211,153,0.24)]",
        laserLine: "from-transparent via-emerald-400 to-teal-400",
        avatarFrame: "bg-neutral-950 border-neutral-950",
        avatarRing: "from-emerald-400 via-teal-400 to-green-500",
        nextBtn:
          "bg-gradient-to-r from-emerald-600 via-teal-600 to-green-600 text-white shadow-[0_0_20px_rgba(52,211,153,0.45)]",
      };
    case "amber":
      return {
        pageBg:
          "bg-gradient-to-br from-stone-950/65 via-yellow-950/30 to-black/75",
        baseText: "text-stone-100",
        mutedText: "text-stone-300",
        subMutedText: "text-stone-400",
        surfacePanel:
          "bg-stone-950/68 border-amber-500/30 shadow-[0_16px_50px_rgba(0,0,0,0.8)]",
        dropdownMenu:
          "bg-stone-950/98 border-amber-500/35 shadow-2xl",
        selectBtn:
          "border-amber-500/30 bg-black/75 text-white hover:border-amber-400/60",
        dividerBorder: "border-amber-500/20",
        backCapsule:
          "bg-stone-950/88 hover:bg-amber-950/80 border-amber-500/35 hover:border-amber-400 text-stone-100 hover:text-white",
        backBadge:
          "bg-gradient-to-tr from-amber-600/60 via-yellow-500/50 to-orange-500/50 border-amber-400/50 text-white",
        btnSecondary:
          "bg-amber-950/55 hover:bg-amber-900/80 border-amber-500/30 text-amber-100 hover:text-white",
        btnActivePill:
          "bg-amber-600/35 border-amber-400/75 text-amber-100",
        text: "text-amber-300",
        bg: "bg-amber-600",
        ring: "focus:ring-amber-400",
        accentBar: "bg-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.95)]",
        badge: "text-amber-200 border-amber-500/35 bg-amber-950/75",
        subtleBadge: "text-stone-200 border-amber-500/25 bg-black/75",
        episodeActive:
          "bg-amber-950/80 border-amber-400/75 ring-1 ring-amber-400/50",
        episodeIdle: "bg-black/65 border-amber-500/20 hover:bg-amber-950/45",
        episodeThumb: "bg-stone-900 border-amber-500/25",
        toastBanner: "bg-stone-950/95 border-amber-400/55 text-amber-100",
        lightsOnBtn:
          "bg-amber-950/90 hover:bg-amber-900 border-amber-400/65 text-amber-100",
        playerFrame: "border-amber-500/35",
        ambient: "from-amber-600/20 via-yellow-500/5 to-transparent",
        playerGlow:
          "shadow-[0_25px_70px_rgba(0,0,0,0.95),0_0_38px_rgba(245,158,11,0.24)]",
        laserLine: "from-transparent via-amber-400 to-orange-500",
        avatarFrame: "bg-stone-950 border-stone-950",
        avatarRing: "from-amber-400 via-yellow-400 to-orange-500",
        nextBtn:
          "bg-gradient-to-r from-amber-500 via-amber-600 to-yellow-600 text-white shadow-[0_0_20px_rgba(245,158,11,0.45)]",
      };
    case "cyan":
      return {
        pageBg:
          "bg-gradient-to-br from-slate-950/65 via-cyan-950/30 to-black/75",
        baseText: "text-slate-100",
        mutedText: "text-slate-300",
        subMutedText: "text-slate-400",
        surfacePanel:
          "bg-slate-950/68 border-cyan-500/30 shadow-[0_16px_50px_rgba(0,0,0,0.8)]",
        dropdownMenu:
          "bg-slate-950/98 border-cyan-500/35 shadow-2xl",
        selectBtn:
          "border-cyan-500/30 bg-black/75 text-white hover:border-cyan-400/60",
        dividerBorder: "border-cyan-500/20",
        backCapsule:
          "bg-slate-950/88 hover:bg-cyan-950/80 border-cyan-500/35 hover:border-cyan-400 text-slate-100 hover:text-white",
        backBadge:
          "bg-gradient-to-tr from-cyan-600/60 via-teal-500/50 to-sky-400/50 border-cyan-400/50 text-white",
        btnSecondary:
          "bg-cyan-950/55 hover:bg-cyan-900/80 border-cyan-500/30 text-cyan-100 hover:text-white",
        btnActivePill:
          "bg-cyan-600/35 border-cyan-400/75 text-cyan-100",
        text: "text-cyan-300",
        bg: "bg-cyan-600",
        ring: "focus:ring-cyan-400",
        accentBar: "bg-cyan-400 shadow-[0_0_15px_rgba(34,211,238,0.95)]",
        badge: "text-cyan-200 border-cyan-500/35 bg-cyan-950/75",
        subtleBadge: "text-slate-200 border-cyan-500/25 bg-black/75",
        episodeActive:
          "bg-cyan-950/80 border-cyan-400/75 ring-1 ring-cyan-400/50",
        episodeIdle: "bg-black/65 border-cyan-500/20 hover:bg-cyan-950/45",
        episodeThumb: "bg-slate-900 border-cyan-500/25",
        toastBanner: "bg-slate-950/95 border-cyan-400/55 text-cyan-100",
        lightsOnBtn:
          "bg-cyan-950/90 hover:bg-cyan-900 border-cyan-400/65 text-cyan-100",
        playerFrame: "border-cyan-500/35",
        ambient: "from-cyan-600/20 via-sky-500/5 to-transparent",
        playerGlow:
          "shadow-[0_25px_70px_rgba(0,0,0,0.95),0_0_38px_rgba(34,211,238,0.24)]",
        laserLine: "from-transparent via-cyan-400 to-teal-400",
        avatarFrame: "bg-slate-950 border-slate-950",
        avatarRing: "from-cyan-400 via-teal-400 to-sky-500",
        nextBtn:
          "bg-gradient-to-r from-cyan-600 via-teal-600 to-blue-600 text-white shadow-[0_0_20px_rgba(34,211,238,0.45)]",
      };
    case "violet":
    default:
      return {
        pageBg:
          "bg-gradient-to-br from-slate-950/65 via-purple-950/30 to-black/75",
        baseText: "text-slate-100",
        mutedText: "text-slate-300",
        subMutedText: "text-slate-400",
        surfacePanel:
          "bg-slate-950/68 border-violet-500/30 shadow-[0_16px_50px_rgba(0,0,0,0.8)]",
        dropdownMenu:
          "bg-slate-950/98 border-violet-500/35 shadow-2xl",
        selectBtn:
          "border-violet-500/30 bg-black/75 text-white hover:border-violet-400/60",
        dividerBorder: "border-violet-500/20",
        backCapsule:
          "bg-slate-950/88 hover:bg-purple-950/80 border-violet-500/35 hover:border-violet-400 text-slate-100 hover:text-white",
        backBadge:
          "bg-gradient-to-tr from-violet-600/60 via-purple-500/50 to-indigo-500/50 border-violet-400/50 text-white",
        btnSecondary:
          "bg-purple-950/55 hover:bg-purple-900/80 border-violet-500/30 text-purple-100 hover:text-white",
        btnActivePill:
          "bg-violet-600/35 border-violet-400/75 text-violet-100",
        text: "text-violet-300",
        bg: "bg-violet-600",
        ring: "focus:ring-violet-400",
        accentBar: "bg-violet-500 shadow-[0_0_15px_rgba(139,92,246,0.95)]",
        badge: "text-violet-200 border-violet-500/35 bg-purple-950/75",
        subtleBadge: "text-slate-200 border-violet-500/25 bg-black/75",
        episodeActive:
          "bg-purple-950/80 border-violet-400/75 ring-1 ring-violet-400/50",
        episodeIdle: "bg-black/65 border-violet-500/20 hover:bg-purple-950/45",
        episodeThumb: "bg-slate-900 border-violet-500/25",
        toastBanner: "bg-slate-950/95 border-violet-400/55 text-violet-100",
        lightsOnBtn:
          "bg-purple-950/90 hover:bg-purple-900 border-violet-400/65 text-violet-100",
        playerFrame: "border-violet-500/35",
        ambient: "from-violet-600/20 via-purple-500/5 to-transparent",
        playerGlow:
          "shadow-[0_25px_70px_rgba(0,0,0,0.95),0_0_38px_rgba(168,85,247,0.24)]",
        laserLine: "from-transparent via-purple-500 to-violet-400",
        avatarFrame: "bg-slate-950 border-slate-950",
        avatarRing: "from-violet-400 via-purple-500 to-indigo-500",
        nextBtn:
          "bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 text-white shadow-[0_0_20px_rgba(139,92,246,0.45)]",
      };
  }
}

export function themeStylesAutoplay(tokens: PlayerThemeTokens): string {
  return `${tokens.subtleBadge}`;
}
