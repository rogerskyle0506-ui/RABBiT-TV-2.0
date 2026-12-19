// src/components/LiveSportsArena.tsx
/**
 * ============================================================================
 * RABBiT TV — LIVE SPORTS ARENA, REAL-TIME GAME CENTER & STREAM FINDER v2
 * ============================================================================
 *  - 100% Theme-Token Driven (--rtv-* CSS variables, ZERO static hex colors!)
 *  - Carries over all 5 custom armored container plates (Top Tray, Telemetry
 *    Well, Catalog Vault, Guide Row & Browse Sheet) with 6-theme hue-shift sync
 *    and automatic Low-RAM (1–2 GB) zero-image CSS fallback.
 *  - Official Real-Time Scoreboards across NHL, NBA, NFL, MLB, Soccer, UFC,
 *    F1, Rugby & Tennis — NEVER shows empty on game nights even with 0 streams.
 *  - Interactive 3-Tab Game Center Modal:
 *      1. Box Score & Player Stats (period scores, team comparison bars, full
 *         Away/Home player stat tables for skaters, goalies, starters & bench)
 *      2. Play-by-Play & Shot/Goal Log (exact period + game clock timestamps,
 *         filterable by All / Goals / Shots / Penalties)
 *      3. Watch Live & Stream Finder (multi-server embed mirrors, matched 24/7
 *         Direct HLS M3U8 channels, live Reddit threads & social live checks)
 */

import React, { useEffect, useState, useMemo, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import {
  type AppTheme,
  getSavedTheme,
  getHardwareLimits,
  getLargeButtons,
  getReducedMotion,
  getClockFormat,
  formatAppTime,
} from "@/lib/settings";
import {
  LIVE_SPORT_CATEGORIES,
  fetchLiveSportsMatches,
  fetchMatchLiveStats,
  fetchMatchStreamBundle,
  fetchPublicSportsChannels,
  recordSportWatch,
  recordSportsFromTitle,
  normalizeSportCategoryId,
  type LiveSportCategoryId,
  type LiveSportMatch,
  type MatchLiveStatsDetail,
  type MatchStreamBundle,
  type PlayEventKind,
  type PublicSportsM3uChannel,
} from "@/lib/sports-hub";
import {
  buildStreamStatusKey,
  fetchStreamStatusMap,
  getCachedStreamStatus,
  STREAM_STATUS_UPDATED_EVENT,
  type StreamStatusMap,
} from "@/lib/stream-status";
import { usePlaybackKeepAlive } from "@/lib/playback-keepalive";
import {
  StreamStatusOverlay,
  StreamStatusActionBar,
  StreamStatusPill,
} from "@/components/StreamStatusOverlay";
import {
  SPORTS_TRACKER_UPDATED_EVENT,
  isGameOrTeamTracked,
  trackSpecificGame,
  removeTrackedSport,
  triggerOpenSportsTrackerModal,
} from "@/lib/sports-tracker-engine";
import { SportsSimulationPanel } from "@/components/SportsSimulationPanel";
import { SportsPredictionsHub } from "@/components/SportsPredictionsHub";

const IMG_TOP_TRAY =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-top-tray-bg.jpg";
const IMG_TELEMETRY_WELL =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-telemetry-well-bg.jpg";
const IMG_CATALOG_VAULT =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-catalog-vault-bg.jpg";
const IMG_GUIDE_ROW =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-guide-row-bg.jpg";
const IMG_BROWSE_SHEET =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-browse-sheet-bg.jpg";
const IMG_SECTION_BANNER =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-section-banner.jpg";
const IMG_PILL_ACTIVE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-active-crimson.jpg";
const IMG_PILL_INACTIVE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-inactive-dark.jpg";
const IMG_BTN_PLAY =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-play-primary.jpg";

const ARENA_STYLES = `
  /* Scoped Theme-Token Fallbacks Across All 6 Rabbit TV Palettes (Zero Static Component Colors!) */
  [data-theme="violet"] {
    --rabtv-lsa-filter: hue-rotate(-78deg) saturate(1.12) brightness(1.02);
    --rtv-bg-base: rgba(9, 7, 18, 0.94);
    --rtv-bg-elevated: rgba(24, 16, 46, 0.88);
    --rtv-bg-recessed: rgba(12, 9, 24, 0.86);
    --rtv-bg-modal: rgba(13, 10, 26, 0.97);
    --rtv-bg-pill: rgba(20, 14, 38, 0.82);
    --rtv-badge-bg: rgba(76, 29, 149, 0.58);
    --rtv-backdrop-scrim: rgba(6, 4, 14, 0.88);
    --rtv-border-subtle: rgba(139, 92, 246, 0.28);
    --rtv-border-accent: rgba(167, 139, 250, 0.55);
    --rtv-border-strong: rgba(196, 181, 253, 0.85);
    --rtv-accent-primary: rgb(167, 139, 250);
    --rtv-accent-secondary: rgb(129, 140, 248);
    --rtv-accent-gradient: linear-gradient(135deg, rgb(124, 58, 237), rgb(147, 51, 234), rgb(79, 70, 229));
    --rtv-accent-glow: 0 0 18px rgba(139, 92, 246, 0.36);
    --rtv-modal-shadow: 0 24px 64px rgba(0, 0, 0, 0.88), 0 0 36px rgba(139, 92, 246, 0.24);
    --rtv-neon-edge: linear-gradient(90deg, transparent, rgba(167, 139, 250, 0.9), rgba(129, 140, 248, 0.85), transparent);
    --rtv-vault-aura: radial-gradient(ellipse 85% 40% at 50% 0%, rgba(139, 92, 246, 0.16), transparent 72%);
    --rtv-grid-line: rgba(167, 139, 250, 0.06);
    --rtv-text-primary: rgb(248, 250, 252);
    --rtv-text-secondary: rgb(226, 232, 240);
    --rtv-text-muted: rgb(166, 173, 194);
    --rtv-text-accent: rgb(216, 180, 254);
    --rtv-text-on-accent: rgb(255, 255, 255);
  }
  [data-theme="red"] {
    --rabtv-lsa-filter: hue-rotate(0deg) saturate(1.08) brightness(1.0);
    --rtv-bg-base: rgba(12, 8, 9, 0.94);
    --rtv-bg-elevated: rgba(38, 13, 16, 0.88);
    --rtv-bg-recessed: rgba(18, 9, 11, 0.86);
    --rtv-bg-modal: rgba(18, 9, 11, 0.97);
    --rtv-bg-pill: rgba(34, 12, 15, 0.84);
    --rtv-badge-bg: rgba(127, 29, 29, 0.62);
    --rtv-backdrop-scrim: rgba(10, 4, 5, 0.88);
    --rtv-border-subtle: rgba(239, 68, 68, 0.28);
    --rtv-border-accent: rgba(248, 113, 113, 0.56);
    --rtv-border-strong: rgba(252, 165, 165, 0.86);
    --rtv-accent-primary: rgb(248, 113, 113);
    --rtv-accent-secondary: rgb(251, 146, 60);
    --rtv-accent-gradient: linear-gradient(135deg, rgb(220, 38, 38), rgb(225, 29, 72), rgb(234, 88, 12));
    --rtv-accent-glow: 0 0 18px rgba(239, 68, 68, 0.36);
    --rtv-modal-shadow: 0 24px 64px rgba(0, 0, 0, 0.88), 0 0 36px rgba(239, 68, 68, 0.24);
    --rtv-neon-edge: linear-gradient(90deg, transparent, rgba(239, 68, 68, 0.92), rgba(251, 113, 133, 0.85), transparent);
    --rtv-vault-aura: radial-gradient(ellipse 85% 40% at 50% 0%, rgba(239, 68, 68, 0.16), transparent 72%);
    --rtv-grid-line: rgba(248, 113, 113, 0.06);
    --rtv-text-primary: rgb(250, 250, 250);
    --rtv-text-secondary: rgb(228, 228, 231);
    --rtv-text-muted: rgb(180, 168, 170);
    --rtv-text-accent: rgb(252, 165, 165);
    --rtv-text-on-accent: rgb(255, 255, 255);
  }
  [data-theme="midnight"] {
    --rabtv-lsa-filter: hue-rotate(-132deg) saturate(1.14) brightness(1.04);
    --rtv-bg-base: rgba(7, 11, 22, 0.94);
    --rtv-bg-elevated: rgba(15, 28, 56, 0.88);
    --rtv-bg-recessed: rgba(10, 17, 34, 0.86);
    --rtv-bg-modal: rgba(10, 17, 34, 0.97);
    --rtv-bg-pill: rgba(15, 26, 52, 0.84);
    --rtv-badge-bg: rgba(30, 58, 138, 0.62);
    --rtv-backdrop-scrim: rgba(4, 8, 18, 0.88);
    --rtv-border-subtle: rgba(59, 130, 246, 0.30);
    --rtv-border-accent: rgba(56, 189, 248, 0.56);
    --rtv-border-strong: rgba(125, 211, 252, 0.86);
    --rtv-accent-primary: rgb(56, 189, 248);
    --rtv-accent-secondary: rgb(59, 130, 246);
    --rtv-accent-gradient: linear-gradient(135deg, rgb(37, 99, 235), rgb(8, 145, 178), rgb(2, 132, 199));
    --rtv-accent-glow: 0 0 18px rgba(56, 189, 248, 0.36);
    --rtv-modal-shadow: 0 24px 64px rgba(0, 0, 0, 0.88), 0 0 36px rgba(56, 189, 248, 0.24);
    --rtv-neon-edge: linear-gradient(90deg, transparent, rgba(56, 189, 248, 0.92), rgba(59, 130, 246, 0.85), transparent);
    --rtv-vault-aura: radial-gradient(ellipse 85% 40% at 50% 0%, rgba(56, 189, 248, 0.16), transparent 72%);
    --rtv-grid-line: rgba(56, 189, 248, 0.06);
    --rtv-text-primary: rgb(248, 250, 252);
    --rtv-text-secondary: rgb(226, 232, 240);
    --rtv-text-muted: rgb(162, 178, 200);
    --rtv-text-accent: rgb(125, 211, 252);
    --rtv-text-on-accent: rgb(255, 255, 255);
  }
  [data-theme="emerald"] {
    --rabtv-lsa-filter: hue-rotate(154deg) saturate(1.10) brightness(1.02);
    --rtv-bg-base: rgba(6, 15, 12, 0.94);
    --rtv-bg-elevated: rgba(12, 40, 31, 0.88);
    --rtv-bg-recessed: rgba(9, 24, 19, 0.86);
    --rtv-bg-modal: rgba(9, 24, 19, 0.97);
    --rtv-bg-pill: rgba(12, 36, 28, 0.84);
    --rtv-badge-bg: rgba(6, 78, 59, 0.62);
    --rtv-backdrop-scrim: rgba(4, 12, 9, 0.88);
    --rtv-border-subtle: rgba(16, 185, 129, 0.30);
    --rtv-border-accent: rgba(52, 211, 153, 0.56);
    --rtv-border-strong: rgba(110, 231, 183, 0.86);
    --rtv-accent-primary: rgb(52, 211, 153);
    --rtv-accent-secondary: rgb(45, 212, 191);
    --rtv-accent-gradient: linear-gradient(135deg, rgb(5, 150, 105), rgb(13, 148, 136), rgb(22, 163, 74));
    --rtv-accent-glow: 0 0 18px rgba(16, 185, 129, 0.36);
    --rtv-modal-shadow: 0 24px 64px rgba(0, 0, 0, 0.88), 0 0 36px rgba(16, 185, 129, 0.24);
    --rtv-neon-edge: linear-gradient(90deg, transparent, rgba(52, 211, 153, 0.92), rgba(45, 212, 191, 0.85), transparent);
    --rtv-vault-aura: radial-gradient(ellipse 85% 40% at 50% 0%, rgba(16, 185, 129, 0.16), transparent 72%);
    --rtv-grid-line: rgba(52, 211, 153, 0.06);
    --rtv-text-primary: rgb(245, 250, 248);
    --rtv-text-secondary: rgb(218, 234, 228);
    --rtv-text-muted: rgb(160, 186, 176);
    --rtv-text-accent: rgb(110, 231, 183);
    --rtv-text-on-accent: rgb(255, 255, 255);
  }
  [data-theme="amber"] {
    --rabtv-lsa-filter: hue-rotate(28deg) saturate(1.14) brightness(1.04);
    --rtv-bg-base: rgba(16, 12, 7, 0.94);
    --rtv-bg-elevated: rgba(44, 30, 12, 0.88);
    --rtv-bg-recessed: rgba(24, 17, 8, 0.86);
    --rtv-bg-modal: rgba(24, 17, 8, 0.97);
    --rtv-bg-pill: rgba(38, 26, 10, 0.84);
    --rtv-badge-bg: rgba(120, 53, 15, 0.62);
    --rtv-backdrop-scrim: rgba(12, 9, 4, 0.88);
    --rtv-border-subtle: rgba(245, 158, 11, 0.30);
    --rtv-border-accent: rgba(251, 191, 36, 0.56);
    --rtv-border-strong: rgba(253, 224, 71, 0.86);
    --rtv-accent-primary: rgb(251, 191, 36);
    --rtv-accent-secondary: rgb(249, 115, 22);
    --rtv-accent-gradient: linear-gradient(135deg, rgb(245, 158, 11), rgb(217, 119, 6), rgb(202, 138, 4));
    --rtv-accent-glow: 0 0 18px rgba(245, 158, 11, 0.36);
    --rtv-modal-shadow: 0 24px 64px rgba(0, 0, 0, 0.88), 0 0 36px rgba(245, 158, 11, 0.24);
    --rtv-neon-edge: linear-gradient(90deg, transparent, rgba(251, 191, 36, 0.92), rgba(249, 115, 22, 0.85), transparent);
    --rtv-vault-aura: radial-gradient(ellipse 85% 40% at 50% 0%, rgba(245, 158, 11, 0.16), transparent 72%);
    --rtv-grid-line: rgba(251, 191, 36, 0.06);
    --rtv-text-primary: rgb(252, 249, 245);
    --rtv-text-secondary: rgb(236, 228, 218);
    --rtv-text-muted: rgb(192, 178, 162);
    --rtv-text-accent: rgb(252, 211, 77);
    --rtv-text-on-accent: rgb(255, 255, 255);
  }
  [data-theme="cyan"] {
    --rabtv-lsa-filter: hue-rotate(-154deg) saturate(1.12) brightness(1.04);
    --rtv-bg-base: rgba(6, 14, 18, 0.94);
    --rtv-bg-elevated: rgba(12, 36, 46, 0.88);
    --rtv-bg-recessed: rgba(9, 22, 29, 0.86);
    --rtv-bg-modal: rgba(9, 22, 29, 0.97);
    --rtv-bg-pill: rgba(12, 32, 42, 0.84);
    --rtv-badge-bg: rgba(22, 78, 99, 0.62);
    --rtv-backdrop-scrim: rgba(4, 10, 14, 0.88);
    --rtv-border-subtle: rgba(6, 182, 212, 0.30);
    --rtv-border-accent: rgba(34, 211, 238, 0.56);
    --rtv-border-strong: rgba(103, 232, 249, 0.86);
    --rtv-accent-primary: rgb(34, 211, 238);
    --rtv-accent-secondary: rgb(45, 212, 191);
    --rtv-accent-gradient: linear-gradient(135deg, rgb(8, 145, 178), rgb(13, 148, 136), rgb(37, 99, 235));
    --rtv-accent-glow: 0 0 18px rgba(34, 211, 238, 0.36);
    --rtv-modal-shadow: 0 24px 64px rgba(0, 0, 0, 0.88), 0 0 36px rgba(34, 211, 238, 0.24);
    --rtv-neon-edge: linear-gradient(90deg, transparent, rgba(34, 211, 238, 0.92), rgba(45, 212, 191, 0.85), transparent);
    --rtv-vault-aura: radial-gradient(ellipse 85% 40% at 50% 0%, rgba(6, 182, 212, 0.16), transparent 72%);
    --rtv-grid-line: rgba(34, 211, 238, 0.06);
    --rtv-text-primary: rgb(244, 250, 252);
    --rtv-text-secondary: rgb(220, 236, 242);
    --rtv-text-muted: rgb(156, 186, 198);
    --rtv-text-accent: rgb(103, 232, 249);
    --rtv-text-on-accent: rgb(255, 255, 255);
  }

  @keyframes lsaSheetEnter {
    from { opacity: 0; transform: translateY(10px) scale(0.985); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }
  .lsa-sheet-anim {
    animation: lsaSheetEnter 180ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }

  /* Custom Container Plate Layers */
  .lsa-plate-art {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    opacity: 0.92;
    filter: var(--rabtv-lsa-filter);
    pointer-events: none;
    z-index: 0;
  }
  .lsa-plate-scrim {
    position: absolute;
    inset: 6px 12px;
    border-radius: 12px;
    background: var(--rtv-bg-base);
    opacity: 0.58;
    pointer-events: none;
    z-index: 1;
  }

  .lsa-tray {
    position: relative;
    overflow: hidden;
    border-radius: 20px;
    border: 1px solid var(--rtv-border-subtle);
    background: var(--rtv-bg-recessed);
    color: var(--rtv-text-primary);
    contain: layout paint;
  }
  .lsa-tray--rich {
    border-color: transparent;
    box-shadow: var(--rtv-accent-glow);
  }

  .lsa-vault {
    position: relative;
    overflow: hidden;
    border-radius: 26px;
    border: 1.5px solid var(--rtv-border-subtle);
    background: var(--rtv-bg-base);
    color: var(--rtv-text-primary);
    contain: layout paint;
  }
  .lsa-vault--rich {
    background-image:
      var(--rtv-vault-aura),
      linear-gradient(to right, var(--rtv-grid-line) 1px, transparent 1px),
      linear-gradient(to bottom, var(--rtv-grid-line) 1px, transparent 1px);
    background-size: 100% 100%, 28px 28px, 28px 28px;
    box-shadow: var(--rtv-modal-shadow);
  }
  .lsa-vault-art-top {
    position: absolute;
    inset-inline: 0;
    top: 0;
    height: min(640px, 100%);
    background-size: 100% auto;
    background-position: top center;
    background-repeat: no-repeat;
    opacity: 0.78;
    filter: var(--rabtv-lsa-filter);
    -webkit-mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 0.85) 55%, transparent 100%);
    mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 0.85) 55%, transparent 100%);
    pointer-events: none;
    z-index: 0;
  }
  .lsa-vault-art-bottom {
    position: absolute;
    inset-inline: 0;
    bottom: 0;
    height: min(240px, 45%);
    background-size: 100% auto;
    background-position: bottom center;
    background-repeat: no-repeat;
    opacity: 0.66;
    filter: var(--rabtv-lsa-filter);
    -webkit-mask-image: linear-gradient(to top, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 0.7) 48%, transparent 100%);
    mask-image: linear-gradient(to top, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 0.7) 48%, transparent 100%);
    pointer-events: none;
    z-index: 0;
  }

  .lsa-match-card {
    position: relative;
    overflow: hidden;
    border-radius: 20px;
    border: 1px solid var(--rtv-border-subtle);
    background: var(--rtv-bg-recessed);
    color: var(--rtv-text-primary);
    contain: layout paint;
    transition: transform 150ms ease, border-color 150ms ease;
  }
  .lsa-match-card--rich {
    border-color: transparent;
  }
  .lsa-match-card--rich:hover {
    transform: translateY(-2px);
  }
  .lsa-match-card--lowram:hover {
    border-color: var(--rtv-border-accent);
  }
  .lsa-match-card-scrim {
    position: absolute;
    inset: 8px 12px 8px 24px;
    border-radius: 12px;
    background: var(--rtv-bg-base);
    opacity: 0.62;
    pointer-events: none;
    z-index: 1;
  }

  .lsa-pill {
    background: var(--rtv-bg-pill);
    border: 1px solid var(--rtv-border-subtle);
    color: var(--rtv-text-secondary);
  }
  .lsa-pill:hover {
    border-color: var(--rtv-border-accent);
    color: var(--rtv-text-primary);
  }
  .lsa-pill--active {
    background: var(--rtv-accent-gradient);
    border-color: var(--rtv-border-strong);
    color: var(--rtv-text-on-accent);
    box-shadow: var(--rtv-accent-glow);
  }

  .lsa-badge {
    background: var(--rtv-badge-bg);
    border: 1px solid var(--rtv-border-accent);
    color: var(--rtv-text-accent);
  }
  .lsa-badge-subtle {
    background: var(--rtv-bg-base);
    border: 1px solid var(--rtv-border-subtle);
    color: var(--rtv-text-secondary);
  }
  .lsa-input {
    background: var(--rtv-bg-recessed);
    border: 1.5px solid var(--rtv-border-subtle);
    color: var(--rtv-text-primary);
  }
  .lsa-input:focus {
    border-color: var(--rtv-border-strong);
    outline: none;
  }

  .lsa-img-btn {
    position: relative;
    overflow: hidden;
    background: var(--rtv-bg-base);
    border: 0 !important;
    contain: layout paint;
    transition: transform 130ms ease;
  }
  .lsa-img-btn:hover:not(:disabled) { transform: scale(1.02); }
  .lsa-img-btn:active:not(:disabled) { transform: scale(0.97); }
  .lsa-img-btn-art {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    filter: var(--rabtv-lsa-filter);
    pointer-events: none;
    z-index: 0;
  }
  .lsa-img-btn-scrim {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 78% 72% at 50% 50%, var(--rtv-bg-recessed) 0%, transparent 100%);
    pointer-events: none;
    z-index: 1;
  }

  .lsa-modal {
    position: relative;
    overflow: hidden;
    background: var(--rtv-bg-modal);
    border: 1.5px solid var(--rtv-border-strong);
    color: var(--rtv-text-primary);
    box-shadow: var(--rtv-modal-shadow);
    contain: layout paint;
  }
  .lsa-modal-scrim {
    position: absolute;
    inset: 12px;
    border-radius: 18px;
    background: var(--rtv-bg-base);
    opacity: 0.78;
    pointer-events: none;
    z-index: 1;
  }
`;

export interface LiveSportsArenaProps {
  appTheme?: AppTheme;
  initialSport?: LiveSportCategoryId;
  /** Optional match ID passed from Homepage Carousel / Live Sport Alert to auto-open Game Center */
  autoOpenMatchId?: string;
  /** Optional handler to play a 24/7 public M3U8 sports channel inside RABBiT TV's native live-player */
  onPlayM3u8Channel?: (channel: PublicSportsM3uChannel) => void;
}

type ScheduleFilter = "all" | "live" | "upcoming" | "final" | "streams";
type GameCenterTab = "stats" | "predict" | "plays" | "watch";
type PlayFilterMode = "all" | "score" | "shot" | "penalty";

function formatMatchTime(match: LiveSportMatch, clockFmt: "12h" | "24h"): string {
  if (match.state === "live") {
    return match.statusText || "LIVE NOW";
  }
  if (match.state === "final") {
    return match.statusText || "Final";
  }
  if (!match.dateMs) return match.statusText || "Today";
  const now = Date.now();
  const diffMin = Math.round((match.dateMs - now) / 60000);
  if (diffMin > 0 && diffMin <= 60) {
    return `Starts in ${diffMin}m (${formatAppTime(match.dateMs, clockFmt)})`;
  }
  return formatAppTime(match.dateMs, clockFmt);
}

function formatSyncClock(ts: number, clockFmt: "12h" | "24h"): string {
  if (!ts) return "";
  return new Date(ts).toLocaleTimeString(undefined, {
    hour: clockFmt === "24h" ? "2-digit" : "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: clockFmt !== "24h",
  });
}

function getPlatformBadge(platform: "reddit" | "youtube" | "x" | "facebook"): {
  icon: string;
  label: string;
} {
  switch (platform) {
    case "youtube":
      return { icon: "▶️", label: "YouTube Live" };
    case "reddit":
      return { icon: "👽", label: "Reddit" };
    case "x":
      return { icon: "𝕏", label: "X Live" };
    case "facebook":
      return { icon: "📘", label: "Facebook Live" };
  }
}

export function LiveSportsArena({
  appTheme: propTheme,
  initialSport = "all",
  autoOpenMatchId,
  onPlayM3u8Channel,
}: LiveSportsArenaProps) {
  const [appTheme, setAppTheme] = useState<AppTheme>(() => propTheme || getSavedTheme());
  const [clockFormat, setClockFormat] = useState(() => getClockFormat());
  const [isLowRam, setIsLowRam] = useState(() => getHardwareLimits().effectiveMode === "low");
  const [largeButtons, setLargeButtons] = useState(() => getLargeButtons());
  const [reducedMotion, setReducedMotion] = useState(() => getReducedMotion());

  const [mode, setMode] = useState<"games" | "predictions" | "channels">("games");
  const [sport, setSport] = useState<LiveSportCategoryId>(initialSport);
  const [sportPickerOpen, setSportPickerOpen] = useState<boolean>(false);
  const [scheduleFilter, setScheduleFilter] = useState<ScheduleFilter>("all");
  const [search, setSearch] = useState<string>("");
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<number>(0);
  const [trackerTick, setTrackerTick] = useState<number>(0);

  const [matches, setMatches] = useState<LiveSportMatch[]>([]);
  const [loadingMatches, setLoadingMatches] = useState<boolean>(true);
  const [publicChannels, setPublicChannels] = useState<PublicSportsM3uChannel[]>([]);
  const [loadingChannels, setLoadingChannels] = useState<boolean>(false);

  // Interactive Game Center Modal State
  const [activeMatch, setActiveMatch] = useState<LiveSportMatch | null>(null);
  const [centerTab, setCenterTab] = useState<GameCenterTab>("stats");
  const [statsDetail, setStatsDetail] = useState<MatchLiveStatsDetail | null>(null);
  const [loadingStats, setLoadingStats] = useState<boolean>(false);
  const [boxTeamSide, setBoxTeamSide] = useState<"away" | "home">("away");
  const [playFilter, setPlayFilter] = useState<PlayFilterMode>("all");
  const [playNewestFirst, setPlayNewestFirst] = useState<boolean>(true);
  const [playPage, setPlayPage] = useState<number>(1);

  const [streamBundle, setStreamBundle] = useState<MatchStreamBundle | null>(null);
  const [loadingStreams, setLoadingStreams] = useState<boolean>(false);
  const [selectedStreamIdx, setSelectedStreamIdx] = useState<number>(0);
  const [iframeReloadKey, setIframeReloadKey] = useState<number>(0);

  const [statusMap, setStatusMap] = useState<StreamStatusMap>({});
  const playerFrameWrapRef = useRef<HTMLDivElement>(null);
  const sportsIframeRef = useRef<HTMLIFrameElement>(null);
  const autoOpenedIdRef = useRef<string>("");

  const allowAnim = !isLowRam && !reducedMotion;

  useEffect(() => {
    const syncSettings = () => {
      setAppTheme(propTheme || getSavedTheme());
      setClockFormat(getClockFormat());
      setIsLowRam(getHardwareLimits().effectiveMode === "low");
      setLargeButtons(getLargeButtons());
      setReducedMotion(getReducedMotion());
    };
    syncSettings();
    window.addEventListener("rabtv_settings_updated", syncSettings);
    window.addEventListener("rabtv_ram_mode_updated", syncSettings);
    void fetchStreamStatusMap(false).then((m) => setStatusMap({ ...m }));
    const onStatus = () => void fetchStreamStatusMap(false).then((m) => setStatusMap({ ...m }));
    window.addEventListener(STREAM_STATUS_UPDATED_EVENT, onStatus);
    const onTrackerChange = () => setTrackerTick((t) => t + 1);
    window.addEventListener(SPORTS_TRACKER_UPDATED_EVENT, onTrackerChange);
    return () => {
      window.removeEventListener("rabtv_settings_updated", syncSettings);
      window.removeEventListener("rabtv_ram_mode_updated", syncSettings);
      window.removeEventListener(STREAM_STATUS_UPDATED_EVENT, onStatus);
      window.removeEventListener(SPORTS_TRACKER_UPDATED_EVENT, onTrackerChange);
    };
  }, [propTheme]);

  const loadMatches = useCallback(
    async (force = false, silent = false) => {
      if (!silent) setLoadingMatches(true);
      try {
        const list = await fetchLiveSportsMatches(sport, {
          force,
          liveOnly: false,
        });
        setMatches(list);
        setLastSyncedAt(Date.now());
      } finally {
        if (!silent) setLoadingMatches(false);
      }
    },
    [sport]
  );

  useEffect(() => {
    if (mode !== "games") return;
    void loadMatches(false);
  }, [mode, loadMatches]);

  // Live Scoreboard Auto-Refresh (30s standard / 60s Low-RAM)
  useEffect(() => {
    if (!autoRefresh || mode !== "games") return;
    const ms = isLowRam ? 60000 : 30000;
    const id = window.setInterval(() => {
      if (!document.hidden) void loadMatches(true, true);
    }, ms);
    return () => window.clearInterval(id);
  }, [autoRefresh, mode, isLowRam, loadMatches]);

  const loadPublicChannels = useCallback(async (force = false) => {
    setLoadingChannels(true);
    try {
      const list = await fetchPublicSportsChannels(force);
      setPublicChannels(list);
    } finally {
      setLoadingChannels(false);
    }
  }, []);

  useEffect(() => {
    if (mode === "channels" && publicChannels.length === 0) {
      void loadPublicChannels(false);
    }
  }, [mode, publicChannels.length, loadPublicChannels]);

  useEffect(() => {
    if (initialSport) setSport(initialSport);
  }, [initialSport]);

  const hydrateGameCenter = useCallback(
    async (match: LiveSportMatch, force = false) => {
      setLoadingStats(true);
      setLoadingStreams(true);

      const statsTask = fetchMatchLiveStats(match, { force })
        .then((detail) => setStatsDetail(detail))
        .finally(() => setLoadingStats(false));

      const streamTask = fetchMatchStreamBundle(match, { force })
        .then((bundle) => setStreamBundle(bundle))
        .finally(() => setLoadingStreams(false));

      await Promise.allSettled([statsTask, streamTask]);
    },
    []
  );

  const handleOpenMatch = useCallback(
    (match: LiveSportMatch, preferredTab?: GameCenterTab) => {
      const detectedSport = normalizeSportCategoryId(match.category);
      if (detectedSport !== "all") {
        recordSportWatch(detectedSport, 3, match.title);
      } else {
        recordSportsFromTitle(match.title, 3);
      }

      const defaultTab: GameCenterTab =
        preferredTab || (match.sources.length > 0 ? "watch" : "stats");

      setActiveMatch(match);
      setCenterTab(defaultTab);
      setStatsDetail(null);
      setStreamBundle(null);
      setSelectedStreamIdx(0);
      setPlayFilter("all");
      setPlayPage(1);
      setBoxTeamSide("away");
      setIframeReloadKey((k) => k + 1);
      void hydrateGameCenter(match, false);
    },
    [hydrateGameCenter]
  );

  // Auto-refresh open live Game Center stats every 25s (55s Low-RAM)
  useEffect(() => {
    if (!activeMatch || !autoRefresh || activeMatch.state === "final") return;
    const ms = isLowRam ? 55000 : 25000;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      void fetchMatchLiveStats(activeMatch, { force: true }).then((d) => {
        if (d) setStatsDetail(d);
      });
    }, ms);
    return () => window.clearInterval(id);
  }, [activeMatch, autoRefresh, isLowRam]);

  // Auto-open deep-linked match
  useEffect(() => {
    if (!autoOpenMatchId || autoOpenedIdRef.current === autoOpenMatchId) return;
    if (matches.length === 0) return;
    const found = matches.find((m) => m.id === autoOpenMatchId);
    if (found) {
      autoOpenedIdRef.current = autoOpenMatchId;
      handleOpenMatch(found);
    }
  }, [autoOpenMatchId, matches, handleOpenMatch]);

  // Escape closes modals cleanly
  useEffect(() => {
    if (!activeMatch && !sportPickerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (sportPickerOpen) setSportPickerOpen(false);
        else setActiveMatch(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeMatch, sportPickerOpen]);

  const scheduleCounts = useMemo(() => {
    let live = 0;
    let upcoming = 0;
    let final = 0;
    let withStreams = 0;
    for (const m of matches) {
      if (m.state === "live") live++;
      else if (m.state === "upcoming") upcoming++;
      else final++;
      if (m.sources.length > 0) withStreams++;
    }
    return { total: matches.length, live, upcoming, final, withStreams };
  }, [matches]);

  const filteredMatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return matches.filter((m) => {
      if (scheduleFilter === "live" && m.state !== "live") return false;
      if (scheduleFilter === "upcoming" && m.state !== "upcoming") return false;
      if (scheduleFilter === "final" && m.state !== "final") return false;
      if (scheduleFilter === "streams" && m.sources.length === 0) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        (m.leagueLabel || "").toLowerCase().includes(q) ||
        (m.homeTeam?.name || "").toLowerCase().includes(q) ||
        (m.awayTeam?.name || "").toLowerCase().includes(q) ||
        (m.broadcasts || []).some((b) => b.toLowerCase().includes(q))
      );
    });
  }, [matches, scheduleFilter, search]);

  const filteredPublicChannels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return publicChannels.filter((ch) => {
      if (sport !== "all" && ch.sportTag !== sport && ch.sportTag !== "all") {
        return false;
      }
      if (!q) return true;
      return (
        ch.name.toLowerCase().includes(q) ||
        ch.group.toLowerCase().includes(q)
      );
    });
  }, [publicChannels, sport, search]);

  const embedStreams = streamBundle?.embedStreams || [];
  const activeStream = embedStreams[selectedStreamIdx] || null;
  const matchedHlsChannels = streamBundle?.matchedM3uChannels || [];
  const totalStreamCount = embedStreams.length + matchedHlsChannels.length;

  usePlaybackKeepAlive({
    active: Boolean(
      activeMatch && centerTab === "watch" && activeStream && !loadingStreams
    ),
    source: "sports-iframe",
    iframeRef: sportsIframeRef,
  });

  // Filtered & paginated plays for Low-RAM safety
  const filteredPlays = useMemo(() => {
    const base =
      playFilter === "score" && (statsDetail?.scoringPlays.length || 0) > 0
        ? statsDetail!.scoringPlays
        : statsDetail?.plays || [];

    const filtered = base.filter((p) => {
      if (playFilter === "all") return true;
      if (playFilter === "score") return p.isScoringPlay || p.kind === "score";
      if (playFilter === "shot") return p.isShotPlay || p.kind === "shot";
      if (playFilter === "penalty") return p.kind === "penalty";
      return true;
    });

    return playNewestFirst ? [...filtered].reverse() : filtered;
  }, [statsDetail, playFilter, playNewestFirst]);

  const playsPerPage = isLowRam ? 25 : 50;
  const totalPlayPages = Math.max(1, Math.ceil(filteredPlays.length / playsPerPage));
  const clampedPlayPage = Math.min(playPage, totalPlayPages);
  const pagedPlays = useMemo(() => {
    const start = (clampedPlayPage - 1) * playsPerPage;
    return filteredPlays.slice(start, start + playsPerPage);
  }, [filteredPlays, clampedPlayPage, playsPerPage]);

  const activeSportMeta = useMemo(
    () => LIVE_SPORT_CATEGORIES.find((c) => c.id === sport) || LIVE_SPORT_CATEGORIES[0],
    [sport]
  );

  const quickSportChips = useMemo(() => LIVE_SPORT_CATEGORIES.slice(0, 6), []);

  const handleFullscreen = () => {
    const el = playerFrameWrapRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen();
      } else if (el.requestFullscreen) {
        void el.requestFullscreen();
      } else if ((el as any).webkitRequestFullscreen) {
        (el as any).webkitRequestFullscreen();
      }
    } catch {
      // ignore
    }
  };

  const activeBoxTeam =
    boxTeamSide === "away"
      ? statsDetail?.awayTeam
      : statsDetail?.homeTeam;

  return (
    <section
      data-theme={appTheme}
      className="w-full space-y-4"
      style={{ color: "var(--rtv-text-primary)" }}
      aria-label="Live Sports Arena & Real-Time Game Center"
    >
      <style>{ARENA_STYLES}</style>

      {/* 1. ARMORED TOP MODE & SPORT CONTROL TRAY */}
      <div
        className={`lsa-tray ${
          isLowRam ? "p-3" : "lsa-tray--rich px-4 sm:px-6 py-3.5"
        } space-y-3`}
      >
        {!isLowRam && (
          <>
            <div
              className="lsa-plate-art"
              aria-hidden="true"
              style={{ backgroundImage: `url(${IMG_TOP_TRAY})` }}
            />
            <div className="lsa-plate-scrim" aria-hidden="true" />
          </>
        )}

        {/* Row A: Mode Switcher + Auto-Refresh + Manual Sync */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMode("games")}
              className="lsa-img-btn rounded-xl px-4 py-2 text-xs font-black cursor-pointer"
              style={{ color: "var(--rtv-text-on-accent)" }}
            >
              <span
                className="lsa-img-btn-art"
                aria-hidden="true"
                style={{
                  backgroundImage: `url(${mode === "games" ? IMG_PILL_ACTIVE : IMG_PILL_INACTIVE})`,
                }}
              />
              <span className="lsa-img-btn-scrim" aria-hidden="true" />
              <span className="relative z-10 whitespace-nowrap">
                🏆 Live & Today&apos;s Games ({scheduleCounts.live} Live • {scheduleCounts.total})
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMode("predictions")}
              className="lsa-img-btn rounded-xl px-4 py-2 text-xs font-black cursor-pointer"
              style={{ color: "var(--rtv-text-on-accent)" }}
            >
              <span
                className="lsa-img-btn-art"
                aria-hidden="true"
                style={{
                  backgroundImage: `url(${mode === "predictions" ? IMG_PILL_ACTIVE : IMG_PILL_INACTIVE})`,
                }}
              />
              <span className="lsa-img-btn-scrim" aria-hidden="true" />
              <span className="relative z-10 whitespace-nowrap">
                🎲 Predictions (3-Model)
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMode("channels")}
              className="lsa-img-btn rounded-xl px-4 py-2 text-xs font-black cursor-pointer"
              style={{ color: "var(--rtv-text-on-accent)" }}
            >
              <span
                className="lsa-img-btn-art"
                aria-hidden="true"
                style={{
                  backgroundImage: `url(${mode === "channels" ? IMG_PILL_ACTIVE : IMG_PILL_INACTIVE})`,
                }}
              />
              <span className="lsa-img-btn-scrim" aria-hidden="true" />
              <span className="relative z-10 whitespace-nowrap">
                📡 24/7 Sports Channels ({publicChannels.length || "M3U8"})
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => triggerOpenSportsTrackerModal({ initialTab: "tracked" })}
              className="lsa-badge rounded-xl px-3 py-1.5 text-[11px] font-black cursor-pointer"
              title="Pre-track teams or games with fullscreen 15s alerts & win probability"
            >
              🔔 Tracker
            </button>
            {mode === "games" && (
              <button
                type="button"
                onClick={() => setAutoRefresh((v) => !v)}
                className={`rounded-xl px-3 py-1.5 text-[11px] font-extrabold cursor-pointer ${
                  autoRefresh ? "lsa-badge" : "lsa-pill"
                }`}
                title="Automatically refreshes live scores, clocks & stats"
              >
                {autoRefresh ? "● Auto-Sync ON" : "⏸ Auto-Sync OFF"}
              </button>
            )}
            {mode !== "predictions" && (
              <button
                type="button"
                disabled={loadingMatches || loadingChannels}
                onClick={() =>
                  mode === "games"
                    ? void loadMatches(true, false)
                    : void loadPublicChannels(true)
                }
                className="lsa-pill rounded-xl px-3 py-1.5 text-[11px] font-extrabold cursor-pointer disabled:opacity-45"
              >
                {loadingMatches || loadingChannels ? "↻ Syncing…" : "↻ Refresh"}
              </button>
            )}
          </div>
        </div>

        {/* Row B: Progressive-Disclosure Sport Picker Trigger + Popular Quick Chips */}
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center gap-2">
          <button
            type="button"
            onClick={() => setSportPickerOpen(true)}
            aria-haspopup="dialog"
            className={`lsa-pill ${
              sport !== "all" ? "lsa-pill--active" : ""
            } rounded-2xl px-3.5 py-2 flex items-center justify-between gap-3 text-xs font-black cursor-pointer shrink-0 sm:min-w-[215px]`}
          >
            <span className="inline-flex items-center gap-2 truncate">
              <span>{activeSportMeta.icon}</span>
              <span className="truncate">{activeSportMeta.label}</span>
            </span>
            <span className="text-[10px] font-black uppercase opacity-90 shrink-0">
              Leagues ▾
            </span>
          </button>

          <div className="flex flex-wrap items-center gap-1.5 flex-1">
            {quickSportChips.map((cat) => {
              const active = sport === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSport(cat.id)}
                  className={`lsa-pill ${
                    active ? "lsa-pill--active" : ""
                  } rounded-full px-3 ${
                    largeButtons ? "py-2 text-xs" : "py-1.5 text-[11px]"
                  } font-extrabold inline-flex items-center gap-1 cursor-pointer`}
                >
                  <span>{cat.icon}</span>
                  <span>{cat.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Row C: Search Input */}
        {mode !== "predictions" && (
        <div className="relative z-10 flex items-center gap-2">
          <input
            type="search"
            dir="ltr"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              mode === "games"
                ? "Search team, league or network (Maple Leafs, Raptors, Oilers, NFL, Sportsnet)..."
                : "Filter 24/7 sports HLS channels..."
            }
            style={{ direction: "ltr", unicodeBidi: "plaintext", textAlign: "left" }}
            className="lsa-input w-full h-10 rounded-xl px-3.5 text-xs font-bold"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="lsa-pill rounded-xl h-10 px-3 text-xs font-black cursor-pointer shrink-0"
              aria-label="Clear sports filter"
            >
              ✕
            </button>
          )}
        </div>
        )}
      </div>

      {/* 2. MAIN SPORTS CATALOG VAULT (Custom Rabbit-Skull Plate + Low-RAM Fallback) */}
      <div
        className={`lsa-vault ${
          isLowRam ? "p-3 sm:p-4" : "lsa-vault--rich p-4 sm:p-6 pt-5 sm:pt-7"
        } space-y-4`}
      >
        {!isLowRam && (
          <>
            <div
              className="lsa-vault-art-top"
              aria-hidden="true"
              style={{ backgroundImage: `url(${IMG_CATALOG_VAULT})` }}
            />
            <div
              className="lsa-vault-art-bottom"
              aria-hidden="true"
              style={{ backgroundImage: `url(${IMG_CATALOG_VAULT})` }}
            />
          </>
        )}

        {/* Vault Section Banner */}
        <div className="relative z-10 space-y-2.5">
          <div className="rabtv-ltv-section-banner shadow-xl">
            <div
              className="rabtv-ltv-section-banner-bg"
              aria-hidden="true"
              style={{ backgroundImage: `url(${IMG_SECTION_BANNER})` }}
            />
            <div className="rabtv-ltv-section-banner-scrim" aria-hidden="true" />
            <h3 className="relative z-10 text-base sm:text-xl font-black tracking-tight truncate">
              {mode === "games"
                ? `${activeSportMeta.icon} ${activeSportMeta.label} — Today's Slate`
                : mode === "predictions"
                  ? `🎲 ${activeSportMeta.label} — 3-Model Ensemble Predictions`
                  : `📡 24/7 Sports Channels (${filteredPublicChannels.length})`}
            </h3>
          </div>

          {/* Broadcast Telemetry Well (Schedule Filter Pills + Live Sync Clock) */}
          {mode === "games" && (
            <div
              className={`lsa-tray ${
                isLowRam ? "px-3 py-2.5" : "lsa-tray--rich px-4 sm:px-6 py-3"
              } flex flex-wrap items-center justify-between gap-2`}
            >
              {!isLowRam && (
                <>
                  <div
                    className="lsa-plate-art"
                    aria-hidden="true"
                    style={{ backgroundImage: `url(${IMG_TELEMETRY_WELL})` }}
                  />
                  <div className="lsa-plate-scrim" aria-hidden="true" />
                </>
              )}

              <div className="relative z-10 flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "all" as ScheduleFilter, label: `All Today (${scheduleCounts.total})` },
                    { id: "live" as ScheduleFilter, label: `🔴 Live (${scheduleCounts.live})` },
                    { id: "upcoming" as ScheduleFilter, label: `⏰ Upcoming (${scheduleCounts.upcoming})` },
                    { id: "final" as ScheduleFilter, label: `✓ Final (${scheduleCounts.final})` },
                    { id: "streams" as ScheduleFilter, label: `📡 Streams (${scheduleCounts.withStreams})` },
                  ]
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setScheduleFilter(pill.id)}
                    className={`lsa-pill ${
                      scheduleFilter === pill.id ? "lsa-pill--active" : ""
                    } rounded-full px-2.5 py-1 text-[10.5px] font-extrabold cursor-pointer whitespace-nowrap`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>

              {lastSyncedAt > 0 && (
                <span className="relative z-10 lsa-badge-subtle rounded-full px-2.5 py-1 text-[10px] font-bold whitespace-nowrap tabular-nums">
                  🕒 Synced {formatSyncClock(lastSyncedAt, clockFormat)}
                </span>
              )}
            </div>
          )}
        </div>

        {/* MODE P: STANDALONE 3-MODEL ENSEMBLE PREDICTIONS HUB */}
        {mode === "predictions" ? (
          <div className="relative z-10">
            <SportsPredictionsHub
              appTheme={appTheme}
              initialSport={sport}
              onOpenMatchInArena={(matchObj) => {
                setMode("games");
                handleOpenMatch(matchObj, "watch");
              }}
            />
          </div>
        ) : /* MODE A: LIVE & TODAY'S SCOREBOARD GAMES */
        mode === "games" ? (
          loadingMatches ? (
            <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 gap-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-44 rounded-2xl lsa-match-card animate-pulse"
                />
              ))}
            </div>
          ) : filteredMatches.length === 0 ? (
            <div className="relative z-10 lsa-tray p-8 text-center space-y-2.5">
              <p className="text-2xl">🏟️</p>
              <p className="text-sm font-black">
                No games match this filter right now.
              </p>
              <p className="text-xs" style={{ color: "var(--rtv-text-muted)" }}>
                Try switching back to &ldquo;All Live Sports&rdquo; or &ldquo;All Today&rdquo;, or check the 24/7 Sports Channels tab.
              </p>
              {(sport !== "all" || scheduleFilter !== "all" || search) && (
                <button
                  type="button"
                  onClick={() => {
                    setSport("all");
                    setScheduleFilter("all");
                    setSearch("");
                  }}
                  className="lsa-pill lsa-pill--active rounded-xl px-4 py-2 text-xs font-black cursor-pointer"
                >
                  ↺ Show All Today&apos;s Games
                </button>
              )}
            </div>
          ) : (
            <div className="relative z-10 grid grid-cols-1 lg:grid-cols-2 gap-3">
              {filteredMatches.map((m) => {
                const catMeta = LIVE_SPORT_CATEGORIES.find(
                  (c) => c.id === m.category || c.apiSlug === m.category
                );
                const hasScores =
                  m.state !== "upcoming" &&
                  (m.awayTeam?.score !== undefined || m.homeTeam?.score !== undefined);
                const streamBadgeCount = m.sources.length;

                return (
                  <article
                    key={m.id}
                    className={`lsa-match-card ${
                      isLowRam
                        ? "lsa-match-card--lowram p-3.5"
                        : "lsa-match-card--rich py-4 pr-4 sm:pr-5 pl-6 sm:pl-8"
                    } flex flex-col justify-between gap-3`}
                  >
                    {!isLowRam && (
                      <>
                        <div
                          className="lsa-plate-art"
                          aria-hidden="true"
                          style={{ backgroundImage: `url(${IMG_GUIDE_ROW})` }}
                        />
                        <div className="lsa-match-card-scrim" aria-hidden="true" />
                      </>
                    )}

                    {/* Top Metadata Strip */}
                    <div className="relative z-10 flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                        <span className="lsa-badge rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase whitespace-nowrap">
                          {catMeta?.icon || "🏆"} {m.leagueLabel || catMeta?.shortLabel || m.category}
                        </span>
                        {m.broadcasts && m.broadcasts.length > 0 && (
                          <span className="lsa-badge-subtle rounded-full px-2 py-0.5 text-[9.5px] font-bold truncate max-w-[160px]">
                            📺 {m.broadcasts.slice(0, 2).join(" • ")}
                          </span>
                        )}
                        <StreamStatusPill
                          record={
                            statusMap[buildStreamStatusKey({ mediaKind: "sport", id: m.id })] ||
                            getCachedStreamStatus(buildStreamStatusKey({ mediaKind: "sport", id: m.id }))
                          }
                        />
                      </div>

                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                          m.state === "live"
                            ? "lsa-pill--active"
                            : "lsa-badge-subtle"
                        }`}
                      >
                        {m.state === "live" ? `● ${m.statusText}` : formatMatchTime(m, clockFormat)}
                      </span>
                    </div>

                    {/* Scoreboard Rows (Away vs Home) */}
                    <div className="relative z-10 space-y-2">
                      {m.awayTeam && m.homeTeam ? (
                        <>
                          {[
                            { side: "AWAY", team: m.awayTeam },
                            { side: "HOME", team: m.homeTeam },
                          ].map(({ side, team }) => (
                            <div
                              key={`${m.id}-${side}`}
                              className="flex items-center justify-between gap-2"
                            >
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <div
                                  className="h-8 w-8 rounded-lg flex items-center justify-center shrink-0 overflow-hidden p-1"
                                  style={{
                                    background: "var(--rtv-bg-base)",
                                    border: "1px solid var(--rtv-border-subtle)",
                                  }}
                                >
                                  {team.badgeUrl ? (
                                    <img
                                      src={team.badgeUrl}
                                      alt=""
                                      loading="lazy"
                                      className="max-h-full max-w-full object-contain"
                                    />
                                  ) : (
                                    <span className="text-[10px] font-black">
                                      {team.abbreviation || side.slice(0, 2)}
                                    </span>
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <p
                                    className={`text-xs sm:text-sm font-black truncate ${
                                      team.winner ? "underline" : ""
                                    }`}
                                  >
                                    {team.name}
                                  </p>
                                  {team.record && (
                                    <p
                                      className="text-[10px] font-bold"
                                      style={{ color: "var(--rtv-text-muted)" }}
                                    >
                                      {team.record}
                                    </p>
                                  )}
                                </div>
                              </div>

                              {/* Period mini-scores + Total Score */}
                              <div className="flex items-center gap-2 shrink-0">
                                {team.linescores && team.linescores.length > 0 && (
                                  <div
                                    className="hidden sm:flex items-center gap-1 text-[10px] font-mono tabular-nums"
                                    style={{ color: "var(--rtv-text-muted)" }}
                                  >
                                    {team.linescores.slice(0, 5).map((ls, i) => (
                                      <span key={i} className="w-5 text-center">
                                        {ls}
                                      </span>
                                    ))}
                                  </div>
                                )}
                                {hasScores && (
                                  <span
                                    className="min-w-[34px] text-center rounded-lg px-2 py-0.5 text-base sm:text-lg font-black tabular-nums"
                                    style={{
                                      background: "var(--rtv-bg-base)",
                                      border: "1px solid var(--rtv-border-accent)",
                                      color: "var(--rtv-text-primary)",
                                    }}
                                  >
                                    {team.score ?? "0"}
                                  </span>
                                )}
                              </div>
                            </div>
                          ))}
                        </>
                      ) : (
                        <h4 className="text-sm font-black leading-snug line-clamp-2">
                          {m.title}
                        </h4>
                      )}

                      {/* Quick Top Performer / Leader Preview (if game has started) */}
                      {m.leaders && m.leaders.length > 0 && (
                        <div
                          className="rounded-xl px-2.5 py-1.5 text-[10.5px] flex flex-wrap items-center gap-x-3 gap-y-1"
                          style={{
                            background: "var(--rtv-bg-base)",
                            border: "1px solid var(--rtv-border-subtle)",
                          }}
                        >
                          {m.leaders.slice(0, 2).map((ldr, idx) => (
                            <span key={idx} className="truncate">
                              <strong style={{ color: "var(--rtv-text-accent)" }}>
                                {ldr.label}:
                              </strong>{" "}
                              {ldr.playerName}
                              {ldr.teamAbbr ? ` (${ldr.teamAbbr})` : ""}{" "}
                              <span style={{ color: "var(--rtv-text-muted)" }}>
                                {ldr.displayValue}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Action Bar: Track Alert + Live Box Score / Play-by-Play + Watch */}
                    <div
                      className="relative z-10 flex flex-wrap items-center justify-between gap-2 pt-2"
                      style={{ borderTop: "1px solid var(--rtv-border-subtle)" }}
                    >
                      {m.espnEventId && (() => {
                        void trackerTick;
                        const tracked = isGameOrTeamTracked(m);
                        const gameUid = `game:${m.espnLeague}:${m.espnEventId}`;
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              if (tracked) {
                                removeTrackedSport(gameUid);
                                triggerOpenSportsTrackerModal({ initialTab: "tracked" });
                              } else {
                                trackSpecificGame(m, "night");
                              }
                            }}
                            title={
                              tracked
                                ? "Tracking active — tap to manage alerts"
                                : "Pre-track this game for live 15s pop-down score & win probability alerts"
                            }
                            className={`lsa-pill ${
                              tracked ? "lsa-pill--active" : ""
                            } rounded-xl px-3 ${
                              largeButtons ? "py-2.5 text-xs" : "py-2 text-[11px]"
                            } font-black cursor-pointer shrink-0`}
                          >
                            {tracked ? "🔔 Tracked" : "🔔 Track"}
                          </button>
                        );
                      })()}
                      <button
                        type="button"
                        onClick={() => handleOpenMatch(m, "stats")}
                        className={`lsa-pill rounded-xl px-3 ${
                          largeButtons ? "py-2.5 text-xs" : "py-2 text-[11px]"
                        } font-black cursor-pointer flex-1`}
                      >
                        📊 Box Score
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenMatch(m, "predict")}
                        className={`lsa-pill rounded-xl px-3 ${
                          largeButtons ? "py-2.5 text-xs" : "py-2 text-[11px]"
                        } font-black cursor-pointer shrink-0`}
                        title="Open 3-Model Ensemble Win Probability & Score Prediction"
                      >
                        🎲 Predict
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenMatch(m, "watch")}
                        className={`lsa-img-btn rounded-xl px-3.5 ${
                          largeButtons ? "py-2.5 text-xs" : "py-2 text-[11px]"
                        } font-black cursor-pointer flex-1`}
                        style={{ color: "var(--rtv-text-on-accent)" }}
                      >
                        <span
                          className="lsa-img-btn-art"
                          aria-hidden="true"
                          style={{
                            backgroundImage: `url(${
                              streamBadgeCount > 0 ? IMG_BTN_PLAY : IMG_PILL_INACTIVE
                            })`,
                          }}
                        />
                        <span className="lsa-img-btn-scrim" aria-hidden="true" />
                        <span className="relative z-10 whitespace-nowrap">
                          {streamBadgeCount > 0
                            ? `▶ Watch (${streamBadgeCount} Hub${streamBadgeCount === 1 ? "" : "s"})`
                            : "🔍 Find Live Streams"}
                        </span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )
        ) : /* MODE B: 24/7 PUBLIC M3U8 SPORTS CHANNELS */ loadingChannels ? (
          <div className="relative z-10 lsa-tray p-8 text-center text-xs font-bold">
            Loading free 24/7 public sports HLS channels…
          </div>
        ) : filteredPublicChannels.length === 0 ? (
          <div className="relative z-10 lsa-tray p-8 text-center text-xs">
            No 24/7 sports channels match that filter right now.
          </div>
        ) : (
          <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {filteredPublicChannels.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  if (ch.sportTag !== "all") {
                    recordSportWatch(ch.sportTag, 2, ch.name);
                  } else {
                    recordSportsFromTitle(ch.name, 2);
                  }
                  if (onPlayM3u8Channel) {
                    onPlayM3u8Channel(ch);
                  } else {
                    window.open(ch.url, "_blank", "noopener,noreferrer");
                  }
                }}
                className={`lsa-match-card ${
                  isLowRam
                    ? "lsa-match-card--lowram p-3"
                    : "lsa-match-card--rich py-3 pr-4 pl-6"
                } text-left w-full cursor-pointer flex items-center gap-3`}
              >
                {!isLowRam && (
                  <>
                    <div
                      className="lsa-plate-art"
                      aria-hidden="true"
                      style={{ backgroundImage: `url(${IMG_GUIDE_ROW})` }}
                    />
                    <div className="lsa-match-card-scrim" aria-hidden="true" />
                  </>
                )}
                <div className="relative z-10 flex items-center gap-3 w-full min-w-0">
                  <div
                    className="h-10 w-10 rounded-xl flex items-center justify-center shrink-0 overflow-hidden"
                    style={{
                      background: "var(--rtv-bg-base)",
                      border: "1px solid var(--rtv-border-subtle)",
                    }}
                  >
                    {ch.logo ? (
                      <img
                        src={ch.logo}
                        alt=""
                        loading="lazy"
                        className="h-8 w-8 object-contain"
                      />
                    ) : (
                      <span className="text-lg">📡</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-black truncate">{ch.name}</p>
                    <p
                      className="text-[10px] font-bold truncate"
                      style={{ color: "var(--rtv-text-accent)" }}
                    >
                      ● 24/7 Direct HLS • {ch.group}
                    </p>
                  </div>
                  <span
                    className="text-xs font-black shrink-0"
                    style={{ color: "var(--rtv-text-accent)" }}
                  >
                    ▶
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* PROGRESSIVE DISCLOSURE SPORT / LEAGUE PICKER SHEET */}
      {sportPickerOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            data-theme={appTheme}
            style={{ zIndex: 2147483644, background: "var(--rtv-backdrop-scrim)" }}
            className="rabtv-vidsrc-protected fixed inset-0 flex items-end sm:items-center justify-center p-3 sm:p-5"
            role="dialog"
            aria-modal="true"
            aria-label="Choose Sport or League"
            onClick={() => setSportPickerOpen(false)}
          >
            <style>{ARENA_STYLES}</style>
            <div
              onClick={(e) => e.stopPropagation()}
              className={`lsa-modal ${
                isLowRam ? "p-4" : "p-4 sm:p-5"
              } ${allowAnim ? "lsa-sheet-anim" : ""} w-full max-w-xl rounded-3xl space-y-3`}
            >
              {!isLowRam && (
                <>
                  <div
                    className="lsa-plate-art"
                    aria-hidden="true"
                    style={{ backgroundImage: `url(${IMG_BROWSE_SHEET})` }}
                  />
                  <div className="lsa-modal-scrim" aria-hidden="true" />
                </>
              )}

              <div className="relative z-10 flex items-center justify-between gap-2 pb-2" style={{ borderBottom: "1px solid var(--rtv-border-subtle)" }}>
                <h3 className="text-sm sm:text-base font-black">
                  🏆 Select Sport & League Slate
                </h3>
                <button
                  type="button"
                  onClick={() => setSportPickerOpen(false)}
                  aria-label="Close sport picker"
                  className="lsa-pill h-8 w-8 rounded-xl text-xs font-black flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[64dvh] overflow-y-auto">
                {LIVE_SPORT_CATEGORIES.map((cat) => {
                  const isSel = sport === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setSport(cat.id);
                        setSportPickerOpen(false);
                      }}
                      className={`lsa-pill ${
                        isSel ? "lsa-pill--active" : ""
                      } rounded-2xl px-3.5 py-3 flex items-center justify-between gap-2 text-left cursor-pointer`}
                    >
                      <span className="inline-flex items-center gap-2.5 text-xs sm:text-sm font-black">
                        <span className="text-lg">{cat.icon}</span>
                        <span>{cat.label}</span>
                      </span>
                      {isSel && <span className="text-xs font-black">✓</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 3-TAB INTERACTIVE GAME CENTER & MULTI-SOURCE STREAM MODAL */}
      {activeMatch &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            data-theme={appTheme}
            style={{ zIndex: 2147483645, background: "var(--rtv-backdrop-scrim)" }}
            className="rabtv-vidsrc-protected fixed inset-0 flex items-center justify-center p-2 sm:p-4 overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-label={activeMatch.title}
          >
            <style>{ARENA_STYLES}</style>
            <div
              className="fixed inset-0"
              onClick={() => setActiveMatch(null)}
              aria-hidden="true"
            />

            <div
              className={`lsa-modal ${
                isLowRam ? "p-3 sm:p-4" : "p-4 sm:p-6"
              } ${allowAnim ? "lsa-sheet-anim" : ""} relative z-10 w-full max-w-5xl rounded-[26px] max-h-[94dvh] flex flex-col`}
            >
              {!isLowRam && (
                <>
                  <div
                    className="lsa-plate-art"
                    aria-hidden="true"
                    style={{ backgroundImage: `url(${IMG_BROWSE_SHEET})` }}
                  />
                  <div className="lsa-modal-scrim" aria-hidden="true" />
                </>
              )}

              <div className="relative z-10 flex flex-col flex-1 min-h-0 gap-3 overflow-hidden">
                {/* Game Center Scoreboard Header */}
                <div
                  className="flex flex-wrap items-center justify-between gap-2 pb-2.5 shrink-0"
                  style={{ borderBottom: "1px solid var(--rtv-border-subtle)" }}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                          (statsDetail?.state || activeMatch.state) === "live"
                            ? "lsa-pill--active"
                            : "lsa-badge"
                        }`}
                      >
                        {(statsDetail?.state || activeMatch.state) === "live"
                          ? `● ${statsDetail?.statusText || activeMatch.statusText}`
                          : statsDetail?.statusText || formatMatchTime(activeMatch, clockFormat)}
                      </span>
                      {activeMatch.leagueLabel && (
                        <span className="lsa-badge-subtle rounded-full px-2 py-0.5 text-[10px] font-black">
                          {activeMatch.leagueLabel}
                        </span>
                      )}
                      {(statsDetail?.broadcasts || activeMatch.broadcasts || []).length > 0 && (
                        <span className="lsa-badge-subtle rounded-full px-2 py-0.5 text-[10px] font-bold">
                          📺 {(statsDetail?.broadcasts || activeMatch.broadcasts || []).slice(0, 3).join(", ")}
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm sm:text-lg font-black leading-tight">
                      {activeMatch.awayTeam && activeMatch.homeTeam
                        ? `${activeMatch.awayTeam.name} ${
                            statsDetail?.awayTeam?.score ?? activeMatch.awayTeam.score ?? ""
                          }  @  ${activeMatch.homeTeam.name} ${
                            statsDetail?.homeTeam?.score ?? activeMatch.homeTeam.score ?? ""
                          }`
                        : activeMatch.title}
                    </h3>

                    {(statsDetail?.venue || activeMatch.venue) && (
                      <p className="text-[10.5px]" style={{ color: "var(--rtv-text-muted)" }}>
                        📍 {statsDetail?.venue || activeMatch.venue}
                        {statsDetail?.attendance ? ` • Attendance: ${statsDetail.attendance}` : ""}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void hydrateGameCenter(activeMatch, true)}
                      disabled={loadingStats && loadingStreams}
                      className="lsa-pill rounded-xl px-3 py-1.5 text-[11px] font-extrabold cursor-pointer disabled:opacity-45"
                    >
                      ↻ Refresh
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveMatch(null)}
                      className="lsa-pill lsa-pill--active rounded-xl px-3.5 py-1.5 text-[11px] font-black cursor-pointer"
                    >
                      ✕ Close
                    </button>
                  </div>
                </div>

                {/* 4 Primary Game Center Tabs (2x2 on Portrait Phones — Zero Truncated Labels!) */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 shrink-0">
                  {(
                    [
                      { id: "stats" as GameCenterTab, label: "📊 Box Score" },
                      { id: "predict" as GameCenterTab, label: "🎲 Predictions" },
                      {
                        id: "plays" as GameCenterTab,
                        label: `⏱️ Plays (${statsDetail?.plays.length || 0})`,
                      },
                      {
                        id: "watch" as GameCenterTab,
                        label: `📺 Watch (${totalStreamCount})`,
                      },
                    ]
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setCenterTab(t.id)}
                      className={`lsa-pill ${
                        centerTab === t.id ? "lsa-pill--active" : ""
                      } rounded-xl py-2 px-2 text-[11px] sm:text-xs font-black cursor-pointer truncate`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {/* TAB 1: LIVE BOX SCORE, TEAM STATS & INDIVIDUAL PLAYER STATS */}
                {centerTab === "stats" && (
                  <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
                    {loadingStats && !statsDetail ? (
                      <div className="py-12 text-center space-y-2">
                        <div className="mx-auto h-8 w-8 rounded-full border-2 border-t-transparent animate-spin" style={{ borderColor: "var(--rtv-accent-primary)", borderTopColor: "transparent" }} />
                        <p className="text-xs font-bold">Loading live box score & player stats…</p>
                      </div>
                    ) : !statsDetail ? (
                      <div className="lsa-tray p-6 text-center space-y-2">
                        <p className="text-sm font-black">Live box score unavailable for this event.</p>
                        <p className="text-xs" style={{ color: "var(--rtv-text-muted)" }}>
                          Switch to the Watch tab to check available live streams or social game threads.
                        </p>
                      </div>
                    ) : (
                      <>
                        {/* Period / Quarter Linescore Table */}
                        {statsDetail.awayTeam && statsDetail.homeTeam && (
                          <div className="lsa-tray p-3 sm:p-4 overflow-x-auto">
                            <table className="w-full text-xs border-collapse">
                              <thead>
                                <tr style={{ borderBottom: "1px solid var(--rtv-border-subtle)", color: "var(--rtv-text-muted)" }}>
                                  <th className="text-left py-1.5 pr-3 font-black uppercase text-[10px]">Team</th>
                                  {statsDetail.periodHeaders.map((ph, idx) => (
                                    <th key={idx} className="text-center px-2 py-1.5 font-black text-[10px]">
                                      {ph}
                                    </th>
                                  ))}
                                  <th className="text-center pl-3 py-1.5 font-black text-[10px]" style={{ color: "var(--rtv-text-accent)" }}>
                                    TOTAL
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {[statsDetail.awayTeam, statsDetail.homeTeam].map((tm, idx) => (
                                  <tr
                                    key={idx}
                                    style={idx === 0 ? { borderBottom: "1px solid var(--rtv-border-subtle)" } : undefined}
                                  >
                                    <td className="py-2 pr-3 font-black whitespace-nowrap">
                                      <div className="flex items-center gap-2">
                                        {tm.badgeUrl && (
                                          <img src={tm.badgeUrl} alt="" className="h-5 w-5 object-contain shrink-0" />
                                        )}
                                        <span>{tm.teamName}</span>
                                        {tm.record && (
                                          <span className="text-[10px] font-bold" style={{ color: "var(--rtv-text-muted)" }}>
                                            ({tm.record})
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    {statsDetail.periodHeaders.map((_, pIdx) => (
                                      <td key={pIdx} className="text-center px-2 py-2 font-mono tabular-nums">
                                        {tm.linescores[pIdx] ?? "-"}
                                      </td>
                                    ))}
                                    <td className="text-center pl-3 py-2 text-sm font-black tabular-nums" style={{ color: "var(--rtv-text-accent)" }}>
                                      {tm.score}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {/* Quick Scoring Summary right inside Box Score tab */}
                        {statsDetail.scoringPlays.length > 0 && (
                          <div className="lsa-tray p-3.5 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <h4 className="text-[11px] font-black uppercase tracking-wider" style={{ color: "var(--rtv-text-accent)" }}>
                                🚨 Goals & Scoring Summary ({statsDetail.scoringPlays.length})
                              </h4>
                              <button
                                type="button"
                                onClick={() => {
                                  setPlayFilter("score");
                                  setCenterTab("plays");
                                }}
                                className="text-[10.5px] font-extrabold underline cursor-pointer"
                                style={{ color: "var(--rtv-text-accent)" }}
                              >
                                Full Timeline →
                              </button>
                            </div>
                            <div className="space-y-1.5">
                              {statsDetail.scoringPlays.slice(-6).reverse().map((sp) => (
                                <div
                                  key={sp.id}
                                  className="rounded-xl px-3 py-2 flex items-start justify-between gap-2 text-xs"
                                  style={{
                                    background: "var(--rtv-bg-base)",
                                    border: "1px solid var(--rtv-border-subtle)",
                                  }}
                                >
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-black">
                                      <span className="lsa-badge rounded px-1.5 py-0.5">
                                        {sp.periodLabel} {sp.clock ? `• ${sp.clock}` : ""}
                                      </span>
                                      {sp.teamAbbr && <span>{sp.teamAbbr}</span>}
                                      <span style={{ color: "var(--rtv-text-muted)" }}>{sp.typeLabel}</span>
                                    </div>
                                    <p className="text-[11.5px] leading-snug">{sp.description}</p>
                                  </div>
                                  {sp.awayScore !== undefined && sp.homeScore !== undefined && (
                                    <span className="lsa-badge-subtle rounded-lg px-2 py-0.5 text-[10.5px] font-black tabular-nums shrink-0">
                                      {sp.awayScore}–{sp.homeScore}
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Team Stats Comparison Bars (Shots, Hits, Power Play, Faceoffs, FG%, etc.) */}
                        {statsDetail.teamStats.length > 0 && (
                          <div className="lsa-tray p-3.5 space-y-2.5">
                            <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider">
                              <span>{statsDetail.awayTeam?.abbreviation || "AWAY"}</span>
                              <span style={{ color: "var(--rtv-text-accent)" }}>Team Stats</span>
                              <span>{statsDetail.homeTeam?.abbreviation || "HOME"}</span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              {statsDetail.teamStats.map((st) => (
                                <div key={st.name} className="space-y-1">
                                  <div className="flex items-center justify-between text-[11px] font-bold">
                                    <span className="tabular-nums font-black">{st.awayValue}</span>
                                    <span className="text-[10px] uppercase tracking-wider" style={{ color: "var(--rtv-text-muted)" }}>
                                      {st.label}
                                    </span>
                                    <span className="tabular-nums font-black">{st.homeValue}</span>
                                  </div>
                                  {st.awayPct !== undefined && st.homePct !== undefined && (
                                    <div
                                      className="h-1.5 w-full rounded-full overflow-hidden flex gap-0.5"
                                      style={{ background: "var(--rtv-bg-base)" }}
                                    >
                                      <div
                                        style={{
                                          width: `${st.awayPct}%`,
                                          background: "var(--rtv-accent-secondary)",
                                        }}
                                      />
                                      <div
                                        style={{
                                          width: `${st.homePct}%`,
                                          background: "var(--rtv-accent-primary)",
                                        }}
                                      />
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Individual Player Stats (Away / Home Switcher) */}
                        <div className="lsa-tray p-3.5 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h4 className="text-[11px] font-black uppercase tracking-wider" style={{ color: "var(--rtv-text-accent)" }}>
                              👤 Player Stats Tonight
                            </h4>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setBoxTeamSide("away")}
                                className={`lsa-pill ${
                                  boxTeamSide === "away" ? "lsa-pill--active" : ""
                                } rounded-xl px-3 py-1 text-[11px] font-black cursor-pointer`}
                              >
                                {statsDetail.awayTeam?.teamName || "Away Team"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setBoxTeamSide("home")}
                                className={`lsa-pill ${
                                  boxTeamSide === "home" ? "lsa-pill--active" : ""
                                } rounded-xl px-3 py-1 text-[11px] font-black cursor-pointer`}
                              >
                                {statsDetail.homeTeam?.teamName || "Home Team"}
                              </button>
                            </div>
                          </div>

                          {activeBoxTeam && activeBoxTeam.groups.length > 0 ? (
                            <div className="space-y-4">
                              {activeBoxTeam.groups.map((grp, gIdx) => (
                                <div key={gIdx} className="space-y-1.5">
                                  <p className="text-[10.5px] font-black uppercase tracking-wider" style={{ color: "var(--rtv-text-muted)" }}>
                                    {grp.groupLabel}
                                  </p>
                                  <div className="overflow-x-auto rounded-xl" style={{ border: "1px solid var(--rtv-border-subtle)", background: "var(--rtv-bg-base)" }}>
                                    <table className="w-full text-[11px] border-collapse">
                                      <thead>
                                        <tr style={{ borderBottom: "1px solid var(--rtv-border-subtle)", color: "var(--rtv-text-accent)" }}>
                                          <th className="text-left py-2 px-2.5 font-black whitespace-nowrap sticky left-0" style={{ background: "var(--rtv-bg-base)" }}>
                                            Player
                                          </th>
                                          {grp.columns.map((col, cIdx) => (
                                            <th key={cIdx} className="text-center py-2 px-2 font-black whitespace-nowrap">
                                              {col}
                                            </th>
                                          ))}
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {grp.players.map((pl) => (
                                          <tr
                                            key={pl.id}
                                            style={{ borderBottom: "1px solid var(--rtv-border-subtle)" }}
                                          >
                                            <td className="py-1.5 px-2.5 font-bold whitespace-nowrap sticky left-0" style={{ background: "var(--rtv-bg-base)" }}>
                                              <span>{pl.name}</span>
                                              {(pl.position || pl.jersey) && (
                                                <span className="ml-1.5 text-[9.5px]" style={{ color: "var(--rtv-text-muted)" }}>
                                                  {pl.position || ""}{pl.jersey ? ` #${pl.jersey}` : ""}
                                                </span>
                                              )}
                                            </td>
                                            {grp.columns.map((_, cIdx) => (
                                              <td key={cIdx} className="text-center py-1.5 px-2 font-mono tabular-nums whitespace-nowrap">
                                                {pl.stats[cIdx] ?? "-"}
                                              </td>
                                            ))}
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs py-4 text-center" style={{ color: "var(--rtv-text-muted)" }}>
                              {statsDetail.state === "upcoming"
                                ? "Player stats will populate live right after puck drop / tip-off."
                                : "Detailed player box score has not been published yet for this matchup."}
                            </p>
                          )}
                        </div>

                        {/* Clean 1-Tap Handoff to the Dedicated Predictions Tab (Zero Duplicate Panel in Box Score) */}
                        <div
                          className="lsa-tray p-3.5 flex flex-wrap items-center justify-between gap-2"
                          style={{ borderColor: "var(--rtv-border-accent)" }}
                        >
                          <div className="min-w-0 text-left">
                            <p className="text-xs font-black" style={{ color: "var(--rtv-text-accent)" }}>
                              🎲 3-Model Prediction Ready (13,500 Sims)
                            </p>
                            <p className="text-[11px]" style={{ color: "var(--rtv-text-muted)" }}>
                              View win odds, period projections, active lineups &amp; injury impact in the Predictions tab.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setCenterTab("predict")}
                            className="lsa-pill lsa-pill--active rounded-xl px-3.5 py-2 text-xs font-black cursor-pointer shrink-0"
                          >
                            🎲 Open Predictions →
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* TAB 2: DEDICATED 3-MODEL ENSEMBLE PREDICTIONS & WIN PROBABILITY */}
                {centerTab === "predict" && (
                  <div className="flex-1 min-h-0 overflow-y-auto pr-1">
                    <SportsSimulationPanel
                      match={activeMatch}
                      liveDetail={statsDetail}
                      appTheme={appTheme}
                    />
                  </div>
                )}

                {/* TAB 3: TIMESTAMPED PLAY-BY-PLAY, GOALS & SHOT LOG */}
                {centerTab === "plays" && (
                  <div className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            { id: "all" as PlayFilterMode, label: "All Plays" },
                            { id: "score" as PlayFilterMode, label: "🚨 Goals / Scoring" },
                            { id: "shot" as PlayFilterMode, label: "🎯 Shots" },
                            { id: "penalty" as PlayFilterMode, label: "⚠️ Penalties / Key" },
                          ]
                        ).map((pf) => (
                          <button
                            key={pf.id}
                            type="button"
                            onClick={() => {
                              setPlayFilter(pf.id);
                              setPlayPage(1);
                            }}
                            className={`lsa-pill ${
                              playFilter === pf.id ? "lsa-pill--active" : ""
                            } rounded-full px-3 py-1 text-[10.5px] font-extrabold cursor-pointer`}
                          >
                            {pf.label}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => setPlayNewestFirst((v) => !v)}
                        className="lsa-pill rounded-xl px-2.5 py-1 text-[10.5px] font-extrabold cursor-pointer"
                      >
                        {playNewestFirst ? "↓ Newest First" : "↑ From Start"}
                      </button>
                    </div>

                    <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-1">
                      {loadingStats && !statsDetail ? (
                        <div className="py-10 text-center text-xs font-bold">
                          Loading live play-by-play timeline…
                        </div>
                      ) : pagedPlays.length === 0 ? (
                        <div className="lsa-tray p-6 text-center space-y-1.5">
                          <p className="text-sm font-black">No plays logged in this filter yet.</p>
                          <p className="text-xs" style={{ color: "var(--rtv-text-muted)" }}>
                            {activeMatch.state === "upcoming"
                              ? "Every goal, shot, and key event with exact clock timestamps will stream here live once the game begins."
                              : "Try switching to All Plays."}
                          </p>
                        </div>
                      ) : (
                        pagedPlays.map((pl) => (
                          <div
                            key={pl.id}
                            className="rounded-xl px-3 py-2 flex items-start justify-between gap-2.5 text-xs"
                            style={{
                              background: pl.isScoringPlay ? "var(--rtv-bg-elevated)" : "var(--rtv-bg-recessed)",
                              border: pl.isScoringPlay
                                ? "1.5px solid var(--rtv-border-strong)"
                                : "1px solid var(--rtv-border-subtle)",
                            }}
                          >
                            <div className="min-w-0 space-y-0.5 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-black">
                                <span className="lsa-badge rounded px-1.5 py-0.5 tabular-nums">
                                  {pl.periodLabel || "LIVE"}
                                  {pl.clock ? ` • ${pl.clock}` : ""}
                                </span>
                                {pl.teamBadgeUrl && (
                                  <img src={pl.teamBadgeUrl} alt="" className="h-4 w-4 object-contain" />
                                )}
                                {pl.teamAbbr && <span>{pl.teamAbbr}</span>}
                                <span style={{ color: "var(--rtv-text-accent)" }}>
                                  {pl.isScoringPlay
                                    ? `🚨 ${pl.typeLabel}`
                                    : pl.kind === "shot"
                                      ? `🎯 ${pl.typeLabel}`
                                      : pl.kind === "penalty"
                                        ? `⚠️ ${pl.typeLabel}`
                                        : pl.typeLabel}
                                </span>
                              </div>
                              <p className="text-[11.5px] leading-snug">{pl.description}</p>
                            </div>

                            {pl.awayScore !== undefined && pl.homeScore !== undefined && (
                              <span className="lsa-badge-subtle rounded-lg px-2 py-0.5 text-[10.5px] font-black tabular-nums shrink-0">
                                {pl.awayScore}–{pl.homeScore}
                              </span>
                            )}
                          </div>
                        ))
                      )}
                    </div>

                    {totalPlayPages > 1 && (
                      <div className="flex items-center justify-center gap-3 pt-1 shrink-0">
                        <button
                          type="button"
                          disabled={clampedPlayPage <= 1}
                          onClick={() => setPlayPage((p) => Math.max(1, p - 1))}
                          className="lsa-pill rounded-xl px-3 py-1 text-xs font-extrabold cursor-pointer disabled:opacity-40"
                        >
                          ◀ Prev
                        </button>
                        <span className="text-xs font-black tabular-nums" style={{ color: "var(--rtv-text-accent)" }}>
                          Page {clampedPlayPage} / {totalPlayPages}
                        </span>
                        <button
                          type="button"
                          disabled={clampedPlayPage >= totalPlayPages}
                          onClick={() => setPlayPage((p) => Math.min(totalPlayPages, p + 1))}
                          className="lsa-pill rounded-xl px-3 py-1 text-xs font-extrabold cursor-pointer disabled:opacity-40"
                        >
                          Next ▶
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 3: WATCH LIVE PLAYER, MATCHED HLS CHANNELS & SOCIAL STREAM FINDER */}
                {centerTab === "watch" && (
                  <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
                    {/* Embed Mirror Player (when mirrors exist) */}
                    {loadingStreams ? (
                      <div className="lsa-tray p-8 text-center space-y-2">
                        <div className="mx-auto h-7 w-7 rounded-full border-2 border-t-transparent animate-spin" style={{ borderColor: "var(--rtv-accent-primary)", borderTopColor: "transparent" }} />
                        <p className="text-xs font-bold">
                          Scanning embed mirrors, matched 24/7 HLS networks & live game threads…
                        </p>
                      </div>
                    ) : activeStream ? (
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-black" style={{ color: "var(--rtv-text-accent)" }}>
                            Active Mirror: {activeStream.label} ({activeStream.language}
                            {activeStream.hd ? " • HD" : ""})
                          </span>
                          <div className="flex items-center gap-1.5">
                            {embedStreams.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedStreamIdx((i) => (i + 1) % embedStreams.length);
                                  setIframeReloadKey((k) => k + 1);
                                }}
                                className="lsa-pill lsa-pill--active rounded-xl px-3 py-1 text-[11px] font-black cursor-pointer"
                              >
                                Next Server →
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setIframeReloadKey((k) => k + 1)}
                              className="lsa-pill rounded-xl px-2.5 py-1 text-[11px] font-extrabold cursor-pointer"
                            >
                              ↻ Reload
                            </button>
                            <button
                              type="button"
                              onClick={handleFullscreen}
                              className="lsa-pill rounded-xl px-2.5 py-1 text-[11px] font-extrabold cursor-pointer"
                            >
                              ⛶ Full
                            </button>
                          </div>
                        </div>

                        <div
                          ref={playerFrameWrapRef}
                          className="relative w-full aspect-video max-h-[48dvh] rounded-2xl overflow-hidden"
                          style={{
                            background: "var(--rtv-bg-base)",
                            border: "1px solid var(--rtv-border-accent)",
                          }}
                        >
                          <StreamStatusOverlay
                            mediaKey={buildStreamStatusKey({
                              mediaKind: "sport",
                              id: activeMatch.id,
                              serverId: activeStream.label,
                            })}
                            fallbackBaseKey={buildStreamStatusKey({
                              mediaKind: "sport",
                              id: activeMatch.id,
                            })}
                            mediaKind="sport"
                            title={activeMatch.title}
                            serverLabel={activeStream.label}
                          />
                          <iframe
                            ref={sportsIframeRef}
                            key={`${activeStream.uid}-${iframeReloadKey}`}
                            src={activeStream.embedUrl}
                            title={`${activeMatch.title} - ${activeStream.label}`}
                            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                            allowFullScreen
                            className="w-full h-full border-0"
                          />
                        </div>

                        <StreamStatusActionBar
                          mediaKey={buildStreamStatusKey({
                            mediaKind: "sport",
                            id: activeMatch.id,
                            serverId: activeStream.label,
                          })}
                          fallbackBaseKey={buildStreamStatusKey({
                            mediaKind: "sport",
                            id: activeMatch.id,
                          })}
                          mediaKind="sport"
                          title={activeMatch.title}
                          serverLabel={activeStream.label}
                        />

                        {/* Server Switcher Pills */}
                        <div className="flex flex-wrap gap-1.5">
                          {embedStreams.map((st, idx) => (
                            <button
                              key={st.uid}
                              type="button"
                              onClick={() => {
                                setSelectedStreamIdx(idx);
                                setIframeReloadKey((k) => k + 1);
                              }}
                              className={`lsa-pill ${
                                idx === selectedStreamIdx ? "lsa-pill--active" : ""
                              } rounded-xl px-2.5 py-1.5 text-[10.5px] font-extrabold cursor-pointer`}
                            >
                              {idx === selectedStreamIdx ? "▶ " : ""}
                              {st.label}
                              {st.hd ? " • HD" : ""}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="lsa-tray p-4 text-center space-y-1">
                        <p className="text-xs sm:text-sm font-black">
                          No direct embed mirrors live for this matchup yet.
                        </p>
                        <p className="text-[11px]" style={{ color: "var(--rtv-text-muted)" }}>
                          Check matched 24/7 HLS network feeds or live social streams below, or follow live Box Score & Play-by-Play in Tab 1 & 2!
                        </p>
                      </div>
                    )}

                    {/* Matched 24/7 Direct HLS Channels (Broadcast Network & Team Cross-Matches!) */}
                    {matchedHlsChannels.length > 0 && (
                      <div className="lsa-tray p-3.5 space-y-2">
                        <h4 className="text-[11px] font-black uppercase tracking-wider" style={{ color: "var(--rtv-text-accent)" }}>
                          📡 Matched Direct HLS Channels ({matchedHlsChannels.length})
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {matchedHlsChannels.map((ch) => (
                            <button
                              key={ch.id}
                              type="button"
                              onClick={() => {
                                setActiveMatch(null);
                                if (onPlayM3u8Channel) {
                                  onPlayM3u8Channel(ch);
                                } else {
                                  window.open(ch.url, "_blank", "noopener,noreferrer");
                                }
                              }}
                              className="lsa-pill rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-black truncate">{ch.name}</p>
                                <p className="text-[10px] truncate" style={{ color: "var(--rtv-text-muted)" }}>
                                  {ch.matchReason || ch.group}
                                </p>
                              </div>
                              <span className="text-xs font-black shrink-0" style={{ color: "var(--rtv-text-accent)" }}>
                                ▶ Tune
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Live Reddit Game Threads & Community Mentions */}
                    {streamBundle && streamBundle.socialMentions.length > 0 && (
                      <div className="lsa-tray p-3.5 space-y-2">
                        <h4 className="text-[11px] font-black uppercase tracking-wider" style={{ color: "var(--rtv-text-accent)" }}>
                          👽 Live Reddit Game Threads & Mentions Today
                        </h4>
                        <div className="space-y-1.5">
                          {streamBundle.socialMentions.map((m) => (
                            <a
                              key={m.id}
                              href={m.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="lsa-pill rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-left block"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-black truncate">{m.title}</p>
                                <p className="text-[10px]" style={{ color: "var(--rtv-text-muted)" }}>
                                  {m.subtitle}
                                </p>
                              </div>
                              <span className="text-[10.5px] font-black shrink-0" style={{ color: "var(--rtv-text-accent)" }}>
                                Open ↗
                              </span>
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 1-Tap Social & Web Live Check (YouTube Live, Reddit, X, Facebook Live) */}
                    {streamBundle && streamBundle.socialSearchLinks.length > 0 && (
                      <div className="lsa-tray p-3.5 space-y-2">
                        <h4 className="text-[11px] font-black uppercase tracking-wider" style={{ color: "var(--rtv-text-accent)" }}>
                          🌐 Check Social & Web Live Streams (1-Tap)
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {streamBundle.socialSearchLinks.map((lnk) => {
                            const meta = getPlatformBadge(lnk.platform);
                            return (
                              <a
                                key={lnk.id}
                                href={lnk.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="lsa-pill rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 text-left"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-black truncate">
                                    {meta.icon} {meta.label}
                                  </p>
                                  <p className="text-[10px] truncate" style={{ color: "var(--rtv-text-muted)" }}>
                                    {lnk.subtitle}
                                  </p>
                                </div>
                                <span className="text-[10.5px] font-black shrink-0" style={{ color: "var(--rtv-text-accent)" }}>
                                  Search ↗
                                </span>
                              </a>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}

export default LiveSportsArena;