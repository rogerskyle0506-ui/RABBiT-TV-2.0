// src/components/SportsOnDemandPanel.tsx
/**
 * ============================================================================
 * TRUE SPORTS ON DEMAND VAULT & ARMORED PUNK-NEON BROADCAST REPLAY PLAYER
 * ============================================================================
 * - 100% Real Aired Games & Classic Broadcasts (Internet Archive + TheSportsDB)
 * - Zero TMDB, Zero Anime, Zero Scripted TV Shows, Zero Video Game Gameplay
 * - Full RABBiT TV Armored Punk-Neon Graphics matching `/player` 1:1:
 *     • Armored Modal Blast Frame (`rabbit-tv-referral-modal-frame.jpg`)
 *     • Armored Top Broadcast Bar (`rabbit-tv-player-mirror-bar-background.jpg`)
 *     • Armored Tactical Control Deck (`rabbit-tv-player-control-deck-bg.jpg`)
 *     • Armored 16:9 Video Bezel (`rabbit-tv-player-overlay-frame.jpg`)
 *     • Armored Metadata Panel (`rabbit-tv-player-metadata-panel-background.jpg`)
 *     • Looping Rabbit Loading Curtain (`gemini_generated_video_9e25e863.mp4`)
 *     • Armored Play / Active / Idle / Lights-Out / Danger Buttons
 * - Mobile-first stacked layout: zero overlapping badges, zero truncated titles,
 *   zero-crop edge-to-edge Fullscreen & Cast support, low-RAM stick safe.
 */

import React, {
  useEffect,
  useState,
  useMemo,
  useCallback,
  useRef,
  memo,
} from "react";
import { createPortal } from "react-dom";
import {
  type AppTheme,
  type CardSize,
  getSavedTheme,
  getSavedCardSize,
  getShowPosterBadges,
  getHardwareLimits,
  getLargeButtons,
  getGlowIntensity,
} from "@/lib/settings";
import {
  SPORTS_ON_DEMAND_GENRES,
  fetchSportsOnDemandCatalog,
  onDemandGenreToLiveSport,
  recordSportWatch,
  recordSportsFromTitle,
  isSafeHttpUrl,
  type SportsOnDemandGenreId,
  type SportsOnDemandItem,
  type SportsOnDemandSourceFilter,
} from "@/lib/sports-hub";
import {
  triggerDeviceCastPicker,
  getCastState,
  CAST_STATE_UPDATED_EVENT,
} from "@/lib/device-cast";
import { bgAudio } from "@/lib/background-audio";
import { syncBackgroundRadioState } from "@/lib/background-keepalive";

// ─── Verified RABBiT TV Punk-Neon Graphic Assets (Synced 1:1 with player.tsx & index.tsx) ─

const IMG_SOD_TAB_ACTIVE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-tab-active.jpg";
const IMG_SOD_TAB_IDLE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-tab-idle.jpg";
const IMG_SOD_BTN_PRIMARY =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-btn-primary.jpg";
const IMG_SOD_MODAL_FRAME =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-modal-frame.jpg";
const IMG_SOD_CATALOG_VAULT =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-catalog-vault-bg.jpg";
const IMG_SOD_SECTION_BANNER =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-section-banner.jpg";
const IMG_SOD_PLAY_PRIMARY =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-play-primary.jpg";
const IMG_SOD_ACTION_ACTIVE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-button-action-active.jpg";
const IMG_SOD_ACTION_IDLE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-button-action-idle.jpg";
const IMG_SOD_ACTION_DANGER =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-button-action-danger.jpg";
const IMG_SOD_ACTION_LIGHTS =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-button-lights-out.jpg";
const IMG_SOD_CONTROL_DECK =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-control-deck-bg.jpg";
const IMG_SOD_MIRROR_BAR =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-mirror-bar-background.jpg";
const IMG_SOD_VIDEO_FRAME =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-overlay-frame.jpg";
const IMG_SOD_META_PANEL =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-metadata-panel-background.jpg";
const IMG_SOD_LOADING_VIDEO_RAW =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/gemini_generated_video_9e25e863.mp4";
const IMG_SOD_LOADING_VIDEO_FALLBACK =
  "https://github.com/rogerskyle0506-ui/RABBiT-TV-2.0/raw/refs/heads/main/assets/gemini_generated_video_9e25e863.mp4";
const IMG_SOD_DIVIDER =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/main/assets/rabbit-divider.jpg";

const SOD_STYLES = `
  :root, html[data-theme="violet"] {
    --rabtv-sod-filter: hue-rotate(-78deg) saturate(1.12) brightness(1.02);
    --rabtv-sod-play-filter: hue-rotate(-74deg) saturate(1.16) brightness(1.05);
    --rabtv-sod-glow: rgba(168, 85, 247, 0.36);
  }
  html[data-theme="red"] {
    --rabtv-sod-filter: hue-rotate(0deg) saturate(1.08) brightness(1.0);
    --rabtv-sod-play-filter: hue-rotate(0deg) saturate(1.14) brightness(1.04);
    --rabtv-sod-glow: rgba(239, 68, 68, 0.36);
  }
  html[data-theme="midnight"] {
    --rabtv-sod-filter: hue-rotate(-132deg) saturate(1.14) brightness(1.04);
    --rabtv-sod-play-filter: hue-rotate(-128deg) saturate(1.18) brightness(1.06);
    --rabtv-sod-glow: rgba(56, 189, 248, 0.36);
  }
  html[data-theme="emerald"] {
    --rabtv-sod-filter: hue-rotate(154deg) saturate(1.10) brightness(1.02);
    --rabtv-sod-play-filter: hue-rotate(150deg) saturate(1.15) brightness(1.04);
    --rabtv-sod-glow: rgba(16, 185, 129, 0.36);
  }
  html[data-theme="amber"] {
    --rabtv-sod-filter: hue-rotate(28deg) saturate(1.14) brightness(1.04);
    --rabtv-sod-play-filter: hue-rotate(24deg) saturate(1.18) brightness(1.06);
    --rabtv-sod-glow: rgba(245, 158, 11, 0.36);
  }
  html[data-theme="cyan"] {
    --rabtv-sod-filter: hue-rotate(-154deg) saturate(1.12) brightness(1.04);
    --rabtv-sod-play-filter: hue-rotate(-150deg) saturate(1.16) brightness(1.06);
    --rabtv-sod-glow: rgba(34, 211, 238, 0.36);
  }

  @keyframes rabtvSodPopIn {
    0% { opacity: 0; transform: translate3d(0, 16px, 0) scale(0.96); }
    100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
  }

  /* Armored Vault Container */
  .rabtv-sod-vault {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    background-color: #0c0a09;
    contain: layout paint;
  }
  .rabtv-sod-vault-bg {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    opacity: 0.56;
    filter: var(--rabtv-sod-filter);
    pointer-events: none;
    z-index: 0;
  }

  /* Armored Section Banner */
  .rabtv-sod-banner {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    background-color: #0c0a09;
    contain: layout paint;
  }
  .rabtv-sod-banner-bg {
    position: absolute;
    inset: 0;
    background-size: cover;
    background-position: right center;
    opacity: 0.72;
    filter: var(--rabtv-sod-filter);
    pointer-events: none;
    z-index: 0;
  }
  @media (min-width: 640px) {
    .rabtv-sod-banner-bg {
      background-size: 100% 100%;
      background-position: center center;
    }
  }
  .rabtv-sod-banner-scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(90deg, rgba(12,10,9,0.92) 0%, rgba(12,10,9,0.68) 65%, rgba(12,10,9,0.35) 100%);
    pointer-events: none;
    z-index: 1;
  }

  /* Armored Modal Shell (Blast Frame matching Referral & Admin Modals) */
  .rabtv-sod-modal-shell {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    padding: clamp(18px, 4.4%, 30px) clamp(16px, 4.8%, 34px) !important;
    background-color: #0c0a09;
    box-shadow: 0 28px 80px rgba(0, 0, 0, 0.96), 0 0 40px var(--rabtv-sod-glow);
    animation: rabtvSodPopIn 240ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }
  .rabtv-sod-modal-bg {
    position: absolute;
    inset: 0;
    background-image: url("${IMG_SOD_MODAL_FRAME}");
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    filter: var(--rabtv-sod-filter);
    pointer-events: none;
    z-index: 0;
  }

  /* Armored Broadcast Header Bar & Control Deck (Synced 1:1 with player.tsx) */
  .rabtv-sod-deck {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    padding: clamp(12px, 2.8vw, 18px) clamp(16px, 5.2%, 38px) !important;
    background-color: rgba(12, 10, 9, 0.80);
    contain: layout paint;
  }
  .rabtv-sod-deck-bg {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    opacity: 0.78;
    filter: var(--rabtv-sod-filter);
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
  .rabtv-sod-deck-scrim {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: linear-gradient(180deg, rgba(12, 10, 9, 0.38) 0%, rgba(12, 10, 9, 0.56) 100%);
    pointer-events: none;
    z-index: 1;
  }

  /* Armored 16:9 Broadcast Video Shell (Identical to player.tsx!) */
  .rabtv-sod-video-shell {
    position: relative;
    background-color: #0c0a09;
    padding: clamp(6px, 1.4vw, 12px);
    contain: layout paint;
    box-shadow: 0 22px 60px rgba(0, 0, 0, 0.94), 0 0 34px var(--rabtv-sod-glow);
  }
  .rabtv-sod-video-frame-art {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    opacity: 0.92;
    filter: var(--rabtv-sod-filter);
    pointer-events: none;
    z-index: 2;
    mix-blend-mode: lighten;
  }
  .rabtv-sod-loading-curtain {
    position: absolute;
    inset: clamp(6px, 1.4vw, 12px);
    z-index: 20;
    overflow: hidden;
    background-color: #000000;
    contain: layout paint;
  }
  .rabtv-sod-loading-video {
    width: 100%;
    height: 100%;
    display: block;
    object-fit: cover;
    object-position: center center;
  }

  /* Armored Metadata Panel (rabbit-tv-player-metadata-panel-background.jpg) */
  .rabtv-sod-meta-panel {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    padding: clamp(18px, 4.2vw, 28px) clamp(20px, 6.5%, 44px) !important;
    background-color: rgba(12, 10, 9, 0.80);
    contain: layout paint;
  }
  .rabtv-sod-meta-bg {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    opacity: 0.72;
    filter: var(--rabtv-sod-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-sod-meta-scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      180deg,
      rgba(12, 10, 9, 0.56) 0%,
      rgba(12, 10, 9, 0.48) 55%,
      rgba(12, 10, 9, 0.68) 100%
    );
    pointer-events: none;
    z-index: 1;
  }

  /* Armored Tactical Buttons (Tabs & Player Controls) */
  .rabtv-sod-btn {
    position: relative;
    overflow: hidden;
    background-color: #0c0a09;
    border: 0 !important;
    clip-path: polygon(8px 0%, calc(100% - 8px) 0%, 100% 8px, 100% calc(100% - 8px), calc(100% - 8px) 100%, 8px 100%, 0% calc(100% - 8px), 0% 8px);
    contain: layout paint;
    transition: transform 140ms ease, filter 140ms ease;
  }
  .rabtv-sod-btn:hover:not(:disabled) { transform: scale(1.03); filter: brightness(1.10); }
  .rabtv-sod-btn:active:not(:disabled) { transform: scale(0.97); }
  .rabtv-sod-btn-art {
    position: absolute;
    inset: -2px;
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    filter: var(--rabtv-sod-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-sod-btn-art--native {
    filter: saturate(1.10) brightness(1.03);
  }
  .rabtv-sod-btn-art--play {
    filter: var(--rabtv-sod-play-filter);
  }
  .rabtv-sod-btn-scrim {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 78% 72% at 50% 50%, rgba(12,10,9,0.40) 0%, rgba(12,10,9,0.16) 100%);
    pointer-events: none;
    z-index: 1;
  }
  .rabtv-sod-btn-label {
    position: relative;
    z-index: 2;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    white-space: nowrap;
    text-shadow: 0 1px 4px rgba(12,10,9,0.98), 0 0 8px rgba(12,10,9,0.85);
  }

  @media (prefers-reduced-motion: reduce) {
    .rabtv-sod-modal-shell { animation: none !important; }
    .rabtv-sod-btn { transition: none !important; }
  }
`;

const SOD_GUIDE_DISMISSED_KEY = "rabtv_sod_self_guide_dismissed_v1";

const QUICK_CLASSIC_CHIPS: Array<{ label: string; query: string }> = [
  { label: "⚾ World Series", query: "World Series" },
  { label: "🏀 NBA Finals", query: "NBA Finals" },
  { label: "🏒 Stanley Cup", query: "Stanley Cup" },
  { label: "🏈 Super Bowl", query: "Super Bowl" },
  { label: "🎾 Wimbledon", query: "Wimbledon Final" },
  { label: "⚽ World Cup", query: "World Cup Final" },
];

const THEME_ACCENTS: Record<
  AppTheme,
  {
    border: string;
    activePill: string;
    accentText: string;
    badgeBorder: string;
    glow: string;
  }
> = {
  red: {
    border: "border-red-500/40",
    activePill: "bg-gradient-to-r from-red-600 to-rose-600 border-red-300/70 text-white",
    accentText: "text-red-300",
    badgeBorder: "border-red-500/40 bg-red-950/75 text-red-200",
    glow: "shadow-[0_14px_40px_rgba(239,68,68,0.24)]",
  },
  midnight: {
    border: "border-sky-400/40",
    activePill: "bg-gradient-to-r from-blue-600 to-sky-500 border-sky-300/70 text-white",
    accentText: "text-sky-300",
    badgeBorder: "border-sky-400/40 bg-blue-950/75 text-sky-200",
    glow: "shadow-[0_14px_40px_rgba(56,189,248,0.24)]",
  },
  emerald: {
    border: "border-emerald-400/40",
    activePill: "bg-gradient-to-r from-emerald-600 to-teal-500 border-emerald-300/70 text-white",
    accentText: "text-emerald-300",
    badgeBorder: "border-emerald-400/40 bg-emerald-950/75 text-emerald-200",
    glow: "shadow-[0_14px_40px_rgba(16,185,129,0.24)]",
  },
  amber: {
    border: "border-amber-400/40",
    activePill: "bg-gradient-to-r from-amber-500 to-orange-500 border-amber-200/70 text-black",
    accentText: "text-amber-300",
    badgeBorder: "border-amber-400/40 bg-amber-950/75 text-amber-200",
    glow: "shadow-[0_14px_40px_rgba(245,158,11,0.24)]",
  },
  cyan: {
    border: "border-cyan-400/40",
    activePill: "bg-gradient-to-r from-cyan-600 to-teal-500 border-cyan-200/70 text-white",
    accentText: "text-cyan-300",
    badgeBorder: "border-cyan-400/40 bg-cyan-950/75 text-cyan-200",
    glow: "shadow-[0_14px_40px_rgba(6,182,212,0.24)]",
  },
  violet: {
    border: "border-violet-400/40",
    activePill: "bg-gradient-to-r from-violet-600 to-purple-600 border-violet-300/70 text-white",
    accentText: "text-violet-300",
    badgeBorder: "border-violet-400/40 bg-purple-950/75 text-violet-200",
    glow: "shadow-[0_14px_40px_rgba(139,92,246,0.24)]",
  },
};

function sanitizeSearchQuery(raw: string): string {
  return String(raw || "")
    .replace(/[\u200B-\u200D\uFEFF\x00-\x1F\x7F<>]/g, "")
    .trim()
    .slice(0, 80);
}

/**
 * Strict embed allowlist: guarantees only HTTPS Internet Archive or YouTube
 * nocookie/embed players can ever mount inside the broadcast replay iframe.
 */
function isTrustedBroadcastEmbedUrl(rawUrl: string): boolean {
  if (!isSafeHttpUrl(rawUrl)) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (host === "archive.org" || host.endsWith(".archive.org")) {
      return parsed.pathname.startsWith("/embed/");
    }
    if (
      host === "www.youtube-nocookie.com" ||
      host === "youtube-nocookie.com" ||
      host === "www.youtube.com" ||
      host === "youtube.com"
    ) {
      return parsed.pathname.startsWith("/embed/");
    }
    return false;
  } catch {
    return false;
  }
}

export interface SportsReplayPlayerModalProps {
  item: SportsOnDemandItem | null;
  appTheme?: AppTheme;
  onClose: () => void;
}

/**
 * Fully Armored Punk-Neon Sports Broadcast Replay Player Modal:
 * Matches RABBiT TV's main `/player` aesthetic 1:1 with custom frame artwork,
 * stacked non-overlapping mobile header, tactical armored action deck,
 * looping Rabbit loading curtain, Lights-Out cinema dim mode, edge-to-edge
 * Fullscreen, and 1-tap Cast to TV!
 */
export function SportsReplayPlayerModal({
  item,
  appTheme: propTheme,
  onClose,
}: SportsReplayPlayerModalProps) {
  const [reloadNonce, setReloadNonce] = useState(0);
  const [castMsg, setCastMsg] = useState<string | null>(null);
  const [castActive, setCastActive] = useState<boolean>(() => getCastState().active);
  const [lightsOut, setLightsOut] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [iframeReady, setIframeReady] = useState<boolean>(false);
  const [loadingVideoReady, setLoadingVideoReady] = useState<boolean>(false);
  const [loadingVideoFailed, setLoadingVideoFailed] = useState<boolean>(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const loadingVideoRef = useRef<HTMLVideoElement>(null);
  const radioWasPlayingRef = useRef(false);
  const castMsgTimerRef = useRef<number | null>(null);
  const iframeLoadTimerRef = useRef<number | null>(null);
  const activeLoadKeyRef = useRef<string>("");
  const lightsOutRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);
  const onCloseRef = useRef(onClose);
  const itemRef = useRef(item);

  onCloseRef.current = onClose;
  itemRef.current = item;
  const itemUid = item?.uid ?? "";

  useEffect(() => {
    lightsOutRef.current = lightsOut;
  }, [lightsOut]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (castMsgTimerRef.current !== null) {
        window.clearTimeout(castMsgTimerRef.current);
        castMsgTimerRef.current = null;
      }
      if (iframeLoadTimerRef.current !== null) {
        window.clearTimeout(iframeLoadTimerRef.current);
        iframeLoadTimerRef.current = null;
      }
    };
  }, []);

  const isLowRam = getHardwareLimits().effectiveMode === "low";
  const glowOff = getGlowIntensity() === "off";
  const activeTheme = propTheme || getSavedTheme();
  const accent = THEME_ACCENTS[activeTheme] || THEME_ACCENTS.violet;

  const handleSafeClose = useCallback(() => {
    try {
      if (typeof document !== "undefined") {
        if (document.fullscreenElement && document.exitFullscreen) {
          void document.exitFullscreen();
        } else if (
          (document as any).webkitFullscreenElement &&
          (document as any).webkitExitFullscreen
        ) {
          (document as any).webkitExitFullscreen();
        }
      }
    } catch {
      // ignore
    }
    if (castMsgTimerRef.current !== null) {
      window.clearTimeout(castMsgTimerRef.current);
      castMsgTimerRef.current = null;
    }
    if (iframeLoadTimerRef.current !== null) {
      window.clearTimeout(iframeLoadTimerRef.current);
      iframeLoadTimerRef.current = null;
    }
    setCastMsg(null);
    setLightsOut(false);
    if (radioWasPlayingRef.current) {
      radioWasPlayingRef.current = false;
      const stillWantsRadio =
        typeof window === "undefined" ||
        localStorage.getItem("rabtv_bg_music_state") !== "paused";
      if (stillWantsRadio) {
        bgAudio.play();
        syncBackgroundRadioState(true);
      }
    }
    onCloseRef.current();
  }, []);

  useEffect(() => {
    const activeItem = itemRef.current;
    if (!itemUid || !activeItem) {
      activeLoadKeyRef.current = "";
      if (iframeLoadTimerRef.current !== null) {
        window.clearTimeout(iframeLoadTimerRef.current);
        iframeLoadTimerRef.current = null;
      }
      return;
    }

    const currentLoadKey = `${itemUid}-${reloadNonce}`;
    activeLoadKeyRef.current = currentLoadKey;
    if (iframeLoadTimerRef.current !== null) {
      window.clearTimeout(iframeLoadTimerRef.current);
      iframeLoadTimerRef.current = null;
    }

    setIframeReady(false);
    setLoadingVideoReady(false);
    setLoadingVideoFailed(false);
    setLightsOut(false);

    if (
      typeof window !== "undefined" &&
      localStorage.getItem("rabtv_bg_music_state") !== "paused"
    ) {
      radioWasPlayingRef.current = true;
    }
    bgAudio.pause();
    syncBackgroundRadioState(false);

    if (activeItem.sportId && activeItem.sportId !== "all") {
      recordSportWatch(activeItem.sportId, 2.5, activeItem.title);
    } else {
      recordSportsFromTitle(`${activeItem.title} ${activeItem.leagueLabel || ""}`, 2.5);
    }

    // Fast fail-safe curtain lift so Archive.org / YouTube embeds are never covered indefinitely
    const curtainFallback = window.setTimeout(() => {
      if (isMountedRef.current && activeLoadKeyRef.current === currentLoadKey) {
        setIframeReady(true);
      }
    }, 2500);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (lightsOutRef.current) {
          setLightsOut(false);
        } else {
          handleSafeClose();
        }
      } else if (e.key === "l" || e.key === "L") {
        setLightsOut((v) => !v);
      }
    };
    const onFsChange = () => {
      setIsFullscreen(
        Boolean(
          document.fullscreenElement || (document as any).webkitFullscreenElement
        )
      );
    };
    const onCastChange = () => setCastActive(getCastState().active);

    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFsChange);
    document.addEventListener("webkitfullscreenchange", onFsChange);
    window.addEventListener(CAST_STATE_UPDATED_EVENT, onCastChange);
    return () => {
      window.clearTimeout(curtainFallback);
      if (iframeLoadTimerRef.current !== null) {
        window.clearTimeout(iframeLoadTimerRef.current);
        iframeLoadTimerRef.current = null;
      }
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFsChange);
      document.removeEventListener("webkitfullscreenchange", onFsChange);
      window.removeEventListener(CAST_STATE_UPDATED_EVENT, onCastChange);
    };
  }, [itemUid, reloadNonce, handleSafeClose]);

  // Auto-play loading rabbit video while tuning; curtain unmounts cleanly once iframeReady is true
  useEffect(() => {
    const v = loadingVideoRef.current;
    if (!v || loadingVideoFailed || iframeReady) return;
    v.muted = true;
    v.defaultMuted = true;
    void v.play().catch(() => {});
    return () => {
      try {
        v.pause();
      } catch {
        // ignore
      }
    };
  }, [iframeReady, loadingVideoFailed, itemUid, reloadNonce]);

  if (!item || typeof document === "undefined") return null;

  const safeEmbed = isTrustedBroadcastEmbedUrl(item.embedUrl)
    ? item.embedUrl
    : "";
  const safeExternalUrl = isSafeHttpUrl(item.watchUrl) ? item.watchUrl : "";

  const handleFullscreen = async () => {
    const el = stageRef.current as any;
    if (!el) return;
    try {
      if (document.fullscreenElement || (document as any).webkitFullscreenElement) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if ((document as any).webkitExitFullscreen) (document as any).webkitExitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      } else if (el.webkitRequestFullscreen) {
        el.webkitRequestFullscreen();
      }
    } catch {
      // ignore if iframe handles its own fullscreen
    }
  };

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
      data-theme={activeTheme}
      className={`rabtv-vidsrc-protected fixed inset-0 z-[155000] flex items-center justify-center p-2 sm:p-5 overflow-y-auto transition-colors duration-300 ${
        lightsOut ? "bg-black/98" : "bg-black/90"
      } ${isLowRam ? "" : "backdrop-blur-xl"}`}
    >
      <style>{SOD_STYLES}</style>
      <div className="fixed inset-0" onClick={handleSafeClose} aria-hidden="true" />

      {lightsOut && (
        <button
          type="button"
          onClick={() => setLightsOut(false)}
          className="rabtv-sod-btn fixed top-3 right-3 z-50 rounded-full px-4 py-2 text-xs font-black text-white shadow-2xl cursor-pointer"
        >
          <span
            className="rabtv-sod-btn-art rabtv-sod-btn-art--native"
            style={{ backgroundImage: `url(${IMG_SOD_ACTION_LIGHTS})` }}
          />
          <span className="rabtv-sod-btn-scrim" />
          <span className="rabtv-sod-btn-label">💡 Lights On (Esc)</span>
        </button>
      )}

      {/* Armored Punk-Neon Outer Blast Shell */}
      <div
        className={`rabtv-sod-modal-shell relative z-10 w-full max-w-4xl rounded-[26px] text-white max-h-[94dvh] flex flex-col my-auto ${
          lightsOut ? "ring-1 ring-white/10" : ""
        }`}
      >
        {!lightsOut && <div className="rabtv-sod-modal-bg" aria-hidden="true" />}

        <div className="relative z-10 flex flex-col gap-3 overflow-y-auto scrollbar-none pr-0.5">
          {/* ROW 1: ARMORED BROADCAST TITLE BAR (Strictly Stacked — Zero Overlapping Badges or 1-Letter Cutoff!) */}
          {!lightsOut && (
            <div
              className={`rabtv-sod-deck rounded-2xl border ${accent.border} text-left`}
            >
              <div
                className="rabtv-sod-deck-bg"
                aria-hidden="true"
                style={{ backgroundImage: `url(${IMG_SOD_MIRROR_BAR})` }}
              />
              <div className="rabtv-sod-deck-scrim" aria-hidden="true" />

              <div className="relative z-10 flex flex-col gap-1.5">
                <div className="flex items-center flex-wrap gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                      item.isFullGame
                        ? "bg-emerald-600/30 border-emerald-400/70 text-emerald-200"
                        : "bg-cyan-600/30 border-cyan-400/70 text-cyan-200"
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        iframeReady
                          ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.95)]"
                          : "bg-amber-400 animate-pulse"
                      }`}
                    />
                    {item.isFullGame ? "FULL AIRED GAME" : "AIRED REPLAY"}
                  </span>

                  <span
                    className={`whitespace-nowrap shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${accent.badgeBorder}`}
                  >
                    {item.leagueLabel}
                  </span>

                  {(item.release_date || item.year) && (
                    <span className="whitespace-nowrap shrink-0 rounded-full border border-white/15 bg-black/75 px-2.5 py-0.5 text-[10px] font-bold text-zinc-200">
                      📅 {item.release_date || item.year}
                    </span>
                  )}

                  {item.runtime && (
                    <span className="whitespace-nowrap shrink-0 rounded-full border border-amber-400/40 bg-black/75 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-200">
                      ⏱ {item.runtime}
                    </span>
                  )}
                </div>

                <h2 className="text-sm sm:text-lg md:text-xl font-black text-white leading-snug line-clamp-2 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                  {item.title}
                </h2>
              </div>
            </div>
          )}

          {/* ROW 2: ARMORED TACTICAL CONTROL DECK (100% Custom Graphic Buttons — Clean Mobile Grid!) */}
          {!lightsOut && (
            <div
              className={`rabtv-sod-deck rounded-2xl border ${accent.border}`}
            >
              <div
                className="rabtv-sod-deck-bg"
                aria-hidden="true"
                style={{ backgroundImage: `url(${IMG_SOD_CONTROL_DECK})` }}
              />
              <div className="rabtv-sod-deck-scrim" aria-hidden="true" />

              <div className="relative z-10 grid grid-cols-2 sm:grid-cols-5 gap-2">
                <button
                  type="button"
                  onClick={() => void handleFullscreen()}
                  className="rabtv-sod-btn w-full py-2.5 px-3 text-[11px] sm:text-xs font-black uppercase tracking-wide text-white cursor-pointer"
                >
                  <span
                    className="rabtv-sod-btn-art rabtv-sod-btn-art--play"
                    style={{ backgroundImage: `url(${IMG_SOD_PLAY_PRIMARY})` }}
                  />
                  <span className="rabtv-sod-btn-scrim" />
                  <span className="rabtv-sod-btn-label">⛶ Fullscreen</span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    const res = await triggerDeviceCastPicker();
                    if (!isMountedRef.current) return;
                    setCastMsg(res.message);
                    if (castMsgTimerRef.current !== null) {
                      window.clearTimeout(castMsgTimerRef.current);
                    }
                    castMsgTimerRef.current = window.setTimeout(() => {
                      castMsgTimerRef.current = null;
                      setCastMsg(null);
                    }, 3500);
                  }}
                  className="rabtv-sod-btn w-full py-2.5 px-3 text-[11px] sm:text-xs font-black text-white cursor-pointer"
                >
                  <span
                    className={`rabtv-sod-btn-art ${
                      castActive ? "rabtv-sod-btn-art--native" : ""
                    }`}
                    style={{
                      backgroundImage: `url(${
                        castActive ? IMG_SOD_ACTION_ACTIVE : IMG_SOD_ACTION_IDLE
                      })`,
                    }}
                  />
                  <span className="rabtv-sod-btn-scrim" />
                  <span className="rabtv-sod-btn-label">
                    📺 {castActive ? "Casting" : "Cast TV"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setLightsOut(true)}
                  className="rabtv-sod-btn w-full py-2.5 px-3 text-[11px] sm:text-xs font-extrabold text-white cursor-pointer"
                >
                  <span
                    className="rabtv-sod-btn-art rabtv-sod-btn-art--native"
                    style={{ backgroundImage: `url(${IMG_SOD_ACTION_LIGHTS})` }}
                  />
                  <span className="rabtv-sod-btn-scrim" />
                  <span className="rabtv-sod-btn-label">💡 Lights Out</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIframeReady(false);
                    setReloadNonce((n) => n + 1);
                  }}
                  className="rabtv-sod-btn w-full py-2.5 px-3 text-[11px] sm:text-xs font-extrabold text-white cursor-pointer"
                >
                  <span
                    className="rabtv-sod-btn-art"
                    style={{ backgroundImage: `url(${IMG_SOD_ACTION_IDLE})` }}
                  />
                  <span className="rabtv-sod-btn-scrim" />
                  <span className="rabtv-sod-btn-label">↻ Reload</span>
                </button>

                <button
                  type="button"
                  onClick={handleSafeClose}
                  className="rabtv-sod-btn col-span-2 sm:col-span-1 w-full py-2.5 px-3 text-[11px] sm:text-xs font-black text-white cursor-pointer"
                >
                  <span
                    className="rabtv-sod-btn-art rabtv-sod-btn-art--native"
                    style={{ backgroundImage: `url(${IMG_SOD_ACTION_DANGER})` }}
                  />
                  <span className="rabtv-sod-btn-scrim" />
                  <span className="rabtv-sod-btn-label">✕ Close</span>
                </button>
              </div>
            </div>
          )}

          {castMsg && (
            <p className="rounded-xl border border-emerald-400/50 bg-emerald-950/85 px-3 py-2 text-center text-[11px] font-black text-emerald-200 shadow-lg">
              📺 {castMsg}
            </p>
          )}

          {/* ROW 3: ARMORED 16:9 VIDEO STAGE (Uses rabbit-tv-player-overlay-frame.jpg + Looping Rabbit Loading Curtain!) */}
          <div
            ref={stageRef}
            className={`video-player-container ${
              isFullscreen
                ? "!p-0 !m-0 !border-0 !rounded-none !w-screen !h-screen bg-black"
                : `rabtv-sod-video-shell relative w-full aspect-video overflow-hidden rounded-2xl sm:rounded-3xl border ${accent.border}`
            } ${glowOff ? "!shadow-2xl" : ""}`}
          >
            {!isFullscreen && (
              <div
                className="rabtv-sod-video-frame-art"
                aria-hidden="true"
                style={{ backgroundImage: `url(${IMG_SOD_VIDEO_FRAME})` }}
              />
            )}

            {safeEmbed ? (
              <iframe
                key={`${item.uid}-${reloadNonce}`}
                src={safeEmbed}
                title={item.title}
                loading="eager"
                referrerPolicy="strict-origin-when-cross-origin"
                sandbox="allow-scripts allow-same-origin allow-presentation allow-popups-to-escape-sandbox"
                allowFullScreen
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                onLoad={() => {
                  const loadKey = `${item.uid}-${reloadNonce}`;
                  if (iframeLoadTimerRef.current !== null) {
                    window.clearTimeout(iframeLoadTimerRef.current);
                  }
                  iframeLoadTimerRef.current = window.setTimeout(() => {
                    iframeLoadTimerRef.current = null;
                    if (isMountedRef.current && activeLoadKeyRef.current === loadKey) {
                      setIframeReady(true);
                    }
                  }, 220);
                }}
                className={`relative z-10 h-full w-full border-0 bg-black ${
                  isFullscreen ? "rounded-none" : "rounded-xl sm:rounded-2xl"
                }`}
              />
            ) : (
              <div className="relative z-10 h-full w-full rounded-xl bg-[#0c0a09] flex flex-col items-center justify-center p-6 text-center gap-2">
                <span className="text-3xl">🛡️</span>
                <p className="text-sm font-black text-white">
                  Broadcast Embed Blocked by Security Filter
                </p>
                <p className="text-xs text-zinc-400 max-w-md">
                  This stream URL did not pass origin verification.
                </p>
              </div>
            )}

            {/* Looping Rabbit Loading Video Curtain — unmounts completely the moment iframeReady is true so it can NEVER sit overtop the playing stream! */}
            {safeEmbed && !isFullscreen && !iframeReady && (
              <div
                onClick={() => setIframeReady(true)}
                title="Click to reveal video immediately"
                className="rabtv-sod-loading-curtain rounded-xl sm:rounded-2xl cursor-pointer"
              >
                {!loadingVideoFailed && (
                  <video
                    ref={loadingVideoRef}
                    className={`rabtv-sod-loading-video relative z-10 transition-opacity duration-300 ${
                      loadingVideoReady ? "opacity-100" : "opacity-0"
                    }`}
                    autoPlay
                    loop
                    muted
                    playsInline
                    preload="auto"
                    controls={false}
                    disablePictureInPicture
                    disableRemotePlayback
                    onPlaying={() => setLoadingVideoReady(true)}
                    onCanPlay={() => setLoadingVideoReady(true)}
                    onError={() => setLoadingVideoFailed(true)}
                  >
                    <source src={IMG_SOD_LOADING_VIDEO_RAW} type="video/mp4" />
                    <source
                      src={IMG_SOD_LOADING_VIDEO_FALLBACK}
                      type="video/mp4"
                      onError={() => setLoadingVideoFailed(true)}
                    />
                  </video>
                )}

                {(!loadingVideoReady || loadingVideoFailed) && (
                  <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
                    <div
                      className={`h-10 w-10 rounded-full border-[3px] border-t-transparent animate-spin ${accent.accentText}`}
                      role="status"
                      aria-label="Loading broadcast"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ROW 4: ARMORED BROADCAST METADATA PANEL (rabbit-tv-player-metadata-panel-background.jpg) */}
          {!lightsOut && (
            <div
              className={`rabtv-sod-meta-panel rounded-2xl border ${accent.border} text-left`}
            >
              <div
                className="rabtv-sod-meta-bg"
                aria-hidden="true"
                style={{ backgroundImage: `url(${IMG_SOD_META_PANEL})` }}
              />
              <div className="rabtv-sod-meta-scrim" aria-hidden="true" />

              <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-black uppercase tracking-widest text-zinc-400">
                      {item.source === "archive_full_game"
                        ? "🏛️ Internet Archive Broadcast Vault"
                        : "🏆 Official League Replay"}
                    </span>
                    {item.scoreLabel && (
                      <span className="rounded-full bg-amber-500/20 border border-amber-400/50 px-2.5 py-0.5 text-[10.5px] font-black text-amber-200 whitespace-nowrap">
                        Final: {item.scoreLabel}
                      </span>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed line-clamp-3">
                    {item.overview}
                  </p>
                  {item.dvrPreRollHint && (
                    <p className="mt-1.5 rounded-xl border border-amber-400/45 bg-amber-950/55 px-3 py-1.5 text-[11px] font-bold text-amber-200">
                      ⏩ {item.dvrPreRollHint}
                    </p>
                  )}
                </div>

                {safeExternalUrl && (
                  <a
                    href={safeExternalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rabtv-sod-btn shrink-0 px-4 py-2.5 text-xs font-black text-white text-center"
                  >
                    <span
                      className="rabtv-sod-btn-art"
                      style={{ backgroundImage: `url(${IMG_SOD_ACTION_IDLE})` }}
                    />
                    <span className="rabtv-sod-btn-scrim" />
                    <span className="rabtv-sod-btn-label">Open Source ↗</span>
                  </a>
                )}
              </div>
            </div>
          )}

          {!lightsOut && (
            <div className="pt-0.5 text-center">
              <img
                src={IMG_SOD_DIVIDER}
                alt=""
                className="w-1/2 mx-auto h-1.5 object-contain opacity-75"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}

const ReplayBroadcastCard = memo(function ReplayBroadcastCard({
  item,
  sportIcon,
  showBadges,
  accentTextClass,
  onSelect,
}: {
  item: SportsOnDemandItem;
  sportIcon: string;
  showBadges: boolean;
  accentTextClass: string;
  onSelect: (item: SportsOnDemandItem) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      className="group text-left rounded-2xl border border-white/15 hover:border-amber-400/70 bg-black/85 overflow-hidden shadow-xl transition hover:-translate-y-1 hover:shadow-2xl cursor-pointer flex flex-col focus:outline-none focus:ring-2 focus:ring-amber-400"
    >
      {/* 16:9 Broadcast Thumbnail */}
      <div className="relative aspect-video w-full bg-zinc-950 overflow-hidden">
        {item.posterUrl && !imgFailed ? (
          <img
            src={item.posterUrl}
            alt={item.title}
            loading="lazy"
            decoding="async"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="h-full w-full flex flex-col items-center justify-center gap-1 bg-gradient-to-br from-zinc-900 via-zinc-950 to-black">
            <span className="text-3xl">{sportIcon}</span>
            <span className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
              {item.leagueLabel}
            </span>
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-black/88 via-black/15 to-transparent" />

        {showBadges && (
          <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-1.5">
            <span
              className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[9.5px] font-black uppercase tracking-wider border ${
                item.isFullGame
                  ? "bg-emerald-600/90 border-emerald-300/70 text-white"
                  : "bg-cyan-600/85 border-cyan-300/65 text-white"
              }`}
            >
              {item.isFullGame ? "📼 FULL GAME" : "📺 REPLAY"}
            </span>
            <span className="whitespace-nowrap rounded-full bg-black/85 border border-white/20 px-2 py-0.5 text-[9.5px] font-extrabold text-zinc-100">
              {item.leagueLabel}
            </span>
          </div>
        )}

        <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2 text-[10px] font-extrabold text-white">
          <span>{item.year || "Classic"}</span>
          {item.runtime && (
            <span className="whitespace-nowrap rounded-md bg-black/85 px-1.5 py-0.5 text-amber-200">
              ⏱ {item.runtime}
            </span>
          )}
        </div>

        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
          <span className="rabtv-sod-btn rounded-full px-4 py-1.5 text-xs font-black text-white shadow-2xl">
            <span
              className="rabtv-sod-btn-art rabtv-sod-btn-art--play"
              style={{ backgroundImage: `url(${IMG_SOD_PLAY_PRIMARY})` }}
            />
            <span className="rabtv-sod-btn-scrim" />
            <span className="rabtv-sod-btn-label">▶ Watch Broadcast</span>
          </span>
        </div>
      </div>

      {/* Card Details */}
      <div className="p-3 space-y-1.5 flex-1 flex flex-col justify-between bg-gradient-to-t from-black via-zinc-950 to-zinc-950/90">
        <div className="space-y-1">
          <h3 className="text-xs sm:text-sm font-black text-white line-clamp-2 leading-snug group-hover:text-amber-300 transition">
            {item.title}
          </h3>
          {item.scoreLabel && (
            <p className="text-[11px] font-extrabold text-amber-300 truncate">
              {item.scoreLabel}
            </p>
          )}
          <p className="text-[11px] text-zinc-400 line-clamp-2 leading-relaxed">
            {item.overview}
          </p>
          {item.dvrPreRollHint && (
            <p className="text-[10px] font-bold text-amber-300/95">
              ⏩ DVR Recording — scrub ahead past brief pre-game TV
            </p>
          )}
        </div>

        <div className="pt-1.5 flex items-center justify-between text-[10px] font-bold text-zinc-500 border-t border-white/10">
          <span className="truncate pr-2">
            {item.source === "archive_full_game"
              ? "Internet Archive Vault"
              : "Official League Replay"}
          </span>
          <span className={`shrink-0 font-black ${accentTextClass}`}>Play ▶</span>
        </div>
      </div>
    </button>
  );
});

export interface SportsOnDemandPanelProps {
  appTheme?: AppTheme;
  cardSize?: CardSize;
  initialGenre?: SportsOnDemandGenreId;
  /** Optional custom handler; defaults to launching the armored SportsReplayPlayerModal */
  onSelectTitle?: (item: SportsOnDemandItem) => void;
  /** Optional button to jump straight to Live Sports games */
  onGoToLiveSports?: () => void;
}

export function SportsOnDemandPanel({
  appTheme: propTheme,
  cardSize: propCardSize,
  initialGenre = "all",
  onSelectTitle,
  onGoToLiveSports,
}: SportsOnDemandPanelProps) {
  const [appTheme, setAppTheme] = useState<AppTheme>(
    () => propTheme || getSavedTheme()
  );
  const [cardSize, setCardSize] = useState<CardSize>(
    () => propCardSize || getSavedCardSize()
  );
  const [showBadges, setShowBadges] = useState<boolean>(() =>
    getShowPosterBadges()
  );
  const [isLowRam, setIsLowRam] = useState<boolean>(
    () => getHardwareLimits().effectiveMode === "low"
  );
  const [largeButtons, setLargeButtons] = useState<boolean>(() =>
    getLargeButtons()
  );

  const normalizeGenre = (g?: SportsOnDemandGenreId): SportsOnDemandGenreId =>
    !g || g === "docs" ? "all" : g;

  const [selectedGenre, setSelectedGenre] = useState<SportsOnDemandGenreId>(
    () => normalizeGenre(initialGenre)
  );
  const [sourceFilter, setSourceFilter] =
    useState<SportsOnDemandSourceFilter>("all");
  const [sortBy, setSortBy] = useState<
    "popularity.desc" | "primary_release_date.desc" | "oldest"
  >("popularity.desc");
  const [searchDraft, setSearchDraft] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<SportsOnDemandItem[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [playingItem, setPlayingItem] = useState<SportsOnDemandItem | null>(
    null
  );
  const [showSelfGuide, setShowSelfGuide] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    try {
      return localStorage.getItem(SOD_GUIDE_DISMISSED_KEY) !== "1";
    } catch {
      return true;
    }
  });

  const dismissSelfGuide = useCallback(() => {
    setShowSelfGuide(false);
    try {
      localStorage.setItem(SOD_GUIDE_DISMISSED_KEY, "1");
    } catch {
      // ignore
    }
  }, []);

  const activeAbortRef = useRef<AbortController | null>(null);
  const accent = THEME_ACCENTS[appTheme] || THEME_ACCENTS.violet;

  useEffect(() => {
    const sync = () => {
      setAppTheme(propTheme || getSavedTheme());
      setCardSize(propCardSize || getSavedCardSize());
      setShowBadges(getShowPosterBadges());
      setIsLowRam(getHardwareLimits().effectiveMode === "low");
      setLargeButtons(getLargeButtons());
    };
    sync();
    window.addEventListener("rabtv_settings_updated", sync);
    window.addEventListener("rabtv_ram_mode_updated", sync);
    return () => {
      window.removeEventListener("rabtv_settings_updated", sync);
      window.removeEventListener("rabtv_ram_mode_updated", sync);
    };
  }, [propTheme, propCardSize]);

  useEffect(() => {
    if (initialGenre) {
      setSelectedGenre(normalizeGenre(initialGenre));
      setPage(1);
    }
  }, [initialGenre]);

  const loadArchiveGames = useCallback(
    async (targetPage: number, append: boolean, force = false) => {
      activeAbortRef.current?.abort();
      const controller = new AbortController();
      activeAbortRef.current = controller;

      setCatalogError(null);
      if (append) setLoadingMore(true);
      else setLoading(true);

      const maxItemsCap = getHardwareLimits().effectiveMode === "low" ? 72 : 140;

      try {
        const res = await fetchSportsOnDemandCatalog({
          sportGenre: selectedGenre,
          sourceFilter,
          sortBy,
          query: activeQuery,
          page: targetPage,
          force,
          signal: controller.signal,
        });
        if (controller.signal.aborted || activeAbortRef.current !== controller) {
          return;
        }

        setTotalPages(res.totalPages);
        setItems((prev) => {
          if (!append) return res.items.slice(0, maxItemsCap);
          const seen = new Set(prev.map((x) => x.uid));
          const merged = [...prev];
          for (const it of res.items) {
            if (!seen.has(it.uid)) {
              seen.add(it.uid);
              merged.push(it);
            }
          }
          return merged.slice(0, maxItemsCap);
        });
      } catch (err: unknown) {
        if (
          controller.signal.aborted ||
          activeAbortRef.current !== controller ||
          (err as { name?: string })?.name === "AbortError"
        ) {
          return;
        }
        const msg =
          err instanceof Error && err.message
            ? err.message
            : "Could not reach the archived sports catalog right now.";
        setCatalogError(msg);
      } finally {
        if (!controller.signal.aborted && activeAbortRef.current === controller) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [selectedGenre, sourceFilter, sortBy, activeQuery]
  );

  useEffect(() => {
    setPage(1);
    void loadArchiveGames(1, false, false);
    return () => {
      activeAbortRef.current?.abort();
    };
  }, [loadArchiveGames]);

  const activeMeta = useMemo(
    () =>
      SPORTS_ON_DEMAND_GENRES.find((g) => g.id === selectedGenre) ||
      SPORTS_ON_DEMAND_GENRES[0],
    [selectedGenre]
  );

  const gridCols =
    cardSize === "small"
      ? "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
      : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3";

  const handleCloseReplayModal = useCallback(() => {
    setPlayingItem(null);
  }, []);

  const handleOpenItem = useCallback(
    (item: SportsOnDemandItem) => {
      const mappedSport = onDemandGenreToLiveSport(selectedGenre);
      if (mappedSport !== "all") {
        recordSportWatch(mappedSport, 2, item.title);
      } else if (item.sportId && item.sportId !== "all") {
        recordSportWatch(item.sportId, 2, item.title);
      } else {
        recordSportsFromTitle(`${item.title} ${item.leagueLabel || ""}`, 2);
      }

      if (onSelectTitle) {
        onSelectTitle(item);
        return;
      }
      setPlayingItem(item);
    },
    [selectedGenre, onSelectTitle]
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizeSearchQuery(searchDraft);
    setPage(1);
    setActiveQuery(cleaned);
  };

  return (
    <section
      data-theme={appTheme}
      className={`rabtv-sod-vault w-full rounded-3xl border ${accent.border} p-3.5 sm:p-5 space-y-4 text-white ${accent.glow}`}
      aria-label="True Sports On Demand Archive"
    >
      <style>{SOD_STYLES}</style>
      {!isLowRam && (
        <div
          className="rabtv-sod-vault-bg"
          aria-hidden="true"
          style={{ backgroundImage: `url(${IMG_SOD_CATALOG_VAULT})` }}
        />
      )}

      <div className="relative z-10 space-y-4">
        {/* Armored Section Header Banner */}
        <div
          className={`rabtv-sod-banner rounded-2xl border ${accent.border} p-3.5 sm:p-4 text-left`}
        >
          <div
            className="rabtv-sod-banner-bg"
            aria-hidden="true"
            style={{ backgroundImage: `url(${IMG_SOD_SECTION_BANNER})` }}
          />
          <div className="rabtv-sod-banner-scrim" aria-hidden="true" />

          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="whitespace-nowrap rounded-full bg-emerald-500/20 border border-emerald-400/50 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-300">
                  📼 100% Real Aired Games
                </span>
                <span className="text-[10.5px] font-bold text-zinc-300">
                  Zero Anime • Zero Scripted Shows
                </span>
              </div>
              <h2 className="text-lg sm:text-2xl font-black text-white tracking-tight drop-shadow">
                {activeMeta.icon} {activeMeta.label} — On Demand Vault
              </h2>
              <p className="text-xs text-zinc-200">{activeMeta.description}</p>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {onGoToLiveSports && (
                <button
                  type="button"
                  onClick={onGoToLiveSports}
                  className="rabtv-sod-btn px-3.5 py-2 text-xs font-black text-white cursor-pointer"
                >
                  <span
                    className="rabtv-sod-btn-art rabtv-sod-btn-art--play"
                    style={{ backgroundImage: `url(${IMG_SOD_PLAY_PRIMARY})` }}
                  />
                  <span className="rabtv-sod-btn-scrim" />
                  <span className="rabtv-sod-btn-label">🔴 Live Games →</span>
                </button>
              )}
              <button
                type="button"
                disabled={loading}
                onClick={() => void loadArchiveGames(1, false, true)}
                className="rabtv-sod-btn px-3 py-2 text-xs font-extrabold text-white cursor-pointer disabled:opacity-50"
              >
                <span
                  className="rabtv-sod-btn-art"
                  style={{ backgroundImage: `url(${IMG_SOD_ACTION_IDLE})` }}
                />
                <span className="rabtv-sod-btn-scrim" />
                <span className="rabtv-sod-btn-label">
                  {loading ? "..." : "↻ Refresh"}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Self-Guided Quick-Start Strip (Dismissible — Empowers Users to Self-Navigate Immediately) */}
        {showSelfGuide && (
          <div className="rounded-2xl border border-cyan-400/35 bg-cyan-950/35 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left">
            <p className="text-[11px] sm:text-xs text-cyan-100 leading-relaxed">
              <strong className="text-cyan-300">🧭 Quick Guide:</strong> Pick a sport or search any classic matchup below, then tap a card to launch the full-screen player with{" "}
              <strong className="text-white">📺 Cast</strong> &amp;{" "}
              <strong className="text-white">💡 Lights Out</strong>.{" "}
              <span className="text-amber-200">
                Classic DVR recordings may open on 1–2 minutes of pre-game TV — just scrub forward to tip-off.
              </span>
            </p>
            <button
              type="button"
              onClick={dismissSelfGuide}
              aria-label="Dismiss Quick Guide"
              className="self-end sm:self-center shrink-0 rounded-xl border border-cyan-300/40 bg-black/65 hover:bg-white/10 px-2.5 py-1 text-[10.5px] font-black text-cyan-200 cursor-pointer"
            >
              Got it ✓
            </button>
          </div>
        )}

        {/* Sport Category Pills (Punk-Neon Armored Tabs) */}
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-1">
          {SPORTS_ON_DEMAND_GENRES.map((genre) => {
            const isSelected = selectedGenre === genre.id;
            return (
              <button
                key={genre.id}
                type="button"
                onClick={() => {
                  setSelectedGenre(genre.id);
                  setPage(1);
                }}
                className={`rabtv-sod-btn shrink-0 ${
                  largeButtons ? "px-4 py-2.5 text-sm" : "px-3.5 py-2 text-xs"
                } font-extrabold text-white cursor-pointer`}
              >
                <span
                  className="rabtv-sod-btn-art"
                  style={{
                    backgroundImage: `url(${
                      isSelected ? IMG_SOD_TAB_ACTIVE : IMG_SOD_TAB_IDLE
                    })`,
                  }}
                />
                <span className="rabtv-sod-btn-scrim" />
                <span className="rabtv-sod-btn-label">
                  <span>{genre.icon}</span>
                  <span>{genre.shortLabel}</span>
                </span>
              </button>
            );
          })}
        </div>

        {/* Classic Game Search + Source Filter + Sort Bar */}
        <div className="flex flex-col md:flex-row gap-2.5 items-stretch md:items-center justify-between">
          <form
            onSubmit={handleSearchSubmit}
            className="flex-1 flex items-center gap-2 min-w-0"
          >
            <input
              type="search"
              dir="ltr"
              maxLength={80}
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="Search classic games (e.g. 1993 Blue Jays, Bulls Jazz, Maple Leafs, Wimbledon)..."
              className="flex-1 min-w-0 h-10 rounded-xl border border-white/20 bg-black/80 px-3.5 text-xs sm:text-sm font-bold text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
            <button
              type="submit"
              className="rabtv-sod-btn h-10 px-4 text-xs font-black text-white cursor-pointer shrink-0"
            >
              <span
                className="rabtv-sod-btn-art"
                style={{ backgroundImage: `url(${IMG_SOD_BTN_PRIMARY})` }}
              />
              <span className="rabtv-sod-btn-scrim" />
              <span className="rabtv-sod-btn-label">🔍 Search</span>
            </button>
            {activeQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchDraft("");
                  setActiveQuery("");
                  setPage(1);
                }}
                className="h-10 px-3 rounded-xl border border-white/15 bg-white/10 hover:bg-white/20 text-xs font-bold text-zinc-200 cursor-pointer shrink-0"
              >
                Clear
              </button>
            )}
          </form>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {(
              [
                { id: "all", label: "All Aired" },
                { id: "full_games", label: "📼 Full Classic Games" },
                { id: "recent_replays", label: "📺 Recent Replays" },
              ] as Array<{ id: SportsOnDemandSourceFilter; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setSourceFilter(f.id);
                  setPage(1);
                }}
                className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold cursor-pointer transition ${
                  sourceFilter === f.id
                    ? `${accent.activePill} shadow`
                    : "bg-black/75 border-white/15 text-zinc-300 hover:text-white"
                }`}
              >
                {f.label}
              </button>
            ))}

            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as any);
                setPage(1);
              }}
              aria-label="Sort classic games"
              className="h-8 rounded-xl border border-white/20 bg-black/85 px-2.5 text-[11px] font-bold text-white cursor-pointer focus:outline-none"
            >
              <option value="popularity.desc">🔥 Most Watched</option>
              <option value="primary_release_date.desc">🆕 Newest Aired</option>
              <option value="oldest">🕰️ Vintage Classics</option>
            </select>
          </div>
        </div>

        {/* 1-Tap Classic Matchup Discovery Chips (Instant Self-Exploration) */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
          <span className="text-[10px] font-black uppercase tracking-wider text-zinc-400 shrink-0 pr-1">
            Try:
          </span>
          {QUICK_CLASSIC_CHIPS.map((chip) => {
            const isChipActive =
              activeQuery.toLowerCase() === chip.query.toLowerCase();
            return (
              <button
                key={chip.query}
                type="button"
                onClick={() => {
                  const next = isChipActive ? "" : chip.query;
                  setSearchDraft(next);
                  setActiveQuery(next);
                  setPage(1);
                }}
                className={`shrink-0 rounded-full border px-2.5 py-1 text-[10.5px] font-extrabold transition cursor-pointer ${
                  isChipActive
                    ? `${accent.activePill}`
                    : "border-white/15 bg-black/70 text-zinc-300 hover:border-white/40 hover:text-white"
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        {/* Archived Games Grid (16:9 Broadcast Cards) */}
        {loading ? (
          <div className={`grid ${gridCols} gap-3.5`}>
            {Array.from({ length: isLowRam ? 6 : 9 }).map((_, idx) => (
              <div
                key={idx}
                className="rounded-2xl border border-white/10 bg-zinc-900/75 overflow-hidden animate-pulse"
              >
                <div className="aspect-video bg-zinc-800/80" />
                <div className="p-3 space-y-2">
                  <div className="h-4 w-3/4 rounded bg-zinc-800" />
                  <div className="h-3 w-1/2 rounded bg-zinc-800" />
                </div>
              </div>
            ))}
          </div>
        ) : catalogError && items.length === 0 ? (
          <div className="rounded-2xl border border-red-400/35 bg-black/80 p-8 text-center space-y-3">
            <p className="text-3xl">{activeMeta.icon}</p>
            <p className="text-sm font-black text-white">
              Could not load {activeMeta.shortLabel} broadcasts right now.
            </p>
            <p className="text-xs text-zinc-400 max-w-md mx-auto">
              {catalogError}
            </p>
            <button
              type="button"
              onClick={() => void loadArchiveGames(1, false, true)}
              className="rabtv-sod-btn px-5 py-2 text-xs font-black text-white cursor-pointer"
            >
              <span
                className="rabtv-sod-btn-art"
                style={{ backgroundImage: `url(${IMG_SOD_BTN_PRIMARY})` }}
              />
              <span className="rabtv-sod-btn-scrim" />
              <span className="rabtv-sod-btn-label">↻ Try Again</span>
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-white/12 bg-black/75 p-8 text-center space-y-2">
            <p className="text-3xl">{activeMeta.icon}</p>
            <p className="text-sm font-black text-white">
              No archived {activeMeta.shortLabel} broadcasts matched that filter.
            </p>
            <p className="text-xs text-zinc-400">
              Try switching to &ldquo;All Aired&rdquo; or searching a specific team/year like{" "}
              <strong className="text-zinc-200">World Series 1993</strong>,{" "}
              <strong className="text-zinc-200">NBA Finals 1998</strong>, or{" "}
              <strong className="text-zinc-200">Stanley Cup</strong>.
            </p>
          </div>
        ) : (
          <>
            {catalogError && (
              <div className="rounded-xl border border-amber-400/45 bg-amber-950/55 px-3.5 py-2 flex items-center justify-between gap-2 text-xs text-amber-100">
                <span className="truncate">⚠️ {catalogError}</span>
                <button
                  type="button"
                  onClick={() => void loadArchiveGames(page, page > 1, true)}
                  className="shrink-0 rounded-lg border border-amber-300/50 bg-black/60 hover:bg-black/85 px-2.5 py-1 text-[11px] font-black text-amber-200 cursor-pointer"
                >
                  ↻ Retry
                </button>
              </div>
            )}
            <div className={`grid ${gridCols} gap-3.5`}>
              {items.map((item) => (
                <ReplayBroadcastCard
                  key={item.uid}
                  item={item}
                  sportIcon={activeMeta.icon}
                  showBadges={showBadges}
                  accentTextClass={accent.accentText}
                  onSelect={handleOpenItem}
                />
              ))}
            </div>

            {page < totalPages && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => {
                    const next = page + 1;
                    setPage(next);
                    void loadArchiveGames(next, true, false);
                  }}
                  className="rabtv-sod-btn px-6 py-2.5 text-xs font-black uppercase text-white disabled:opacity-45 cursor-pointer"
                >
                  <span
                    className="rabtv-sod-btn-art"
                    style={{ backgroundImage: `url(${IMG_SOD_BTN_PRIMARY})` }}
                  />
                  <span className="rabtv-sod-btn-scrim" />
                  <span className="rabtv-sod-btn-label">
                    {loadingMore
                      ? "Loading more games..."
                      : "Load More Classic Games ↓"}
                  </span>
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Fully Armored Punk-Neon Replay Player Modal */}
      <SportsReplayPlayerModal
        item={playingItem}
        appTheme={appTheme}
        onClose={handleCloseReplayModal}
      />
    </section>
  );
}

export default SportsOnDemandPanel;