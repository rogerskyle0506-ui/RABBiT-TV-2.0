// src/routes/live-tv.tsx
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import React, { useCallback, useEffect, useMemo, useRef, useState, memo } from 'react';
import {
  fetchLiveCategories,
  fetchChannelsByCategory,
  fetchAllChannels,
  refreshLiveHealth,
  probeStreamWithLatency,
  isSafeStreamUrl,
  isChannelKidsSafe,
  getHiddenLiveChannelIds,
  hideLiveChannel,
  clearHiddenLiveChannels,
  getCustomLiveChannels,
  addCustomLiveChannel,
  removeCustomLiveChannel,
  importM3uPlaylist,
  exportChannelsAsM3u,
  getChannelReliabilityScore,
  isChannelQuarantined,
  getBackupStreamsForChannel,
  hydrateFullLiveCatalog,
  syncVerifiedCatalogSnapshot,
  getVerifiedCatalogMeta,
  getVerifiedPlayableChannels,
  purgeDeadStreamAtomically,
  CLIENT_SCAN_COOLDOWN_MS,
  formatExactScanTimestamp,
  getChannelScanStamp,
  isChannelDueForClientScan,
  recordChannelScanResult,
  flushHealthCacheToStorage,
  getScanWindowSummary,
  syncDynamicLiveChannels,
  getDynamicScrapeStatus,
  inferDynamicChannelGenre,
  LIVE_TV_LANGUAGES,
  LIVE_LANGUAGES_UPDATED_EVENT,
  getSelectedLiveLanguages,
  setSelectedLiveLanguages,
  resetSelectedLiveLanguages,
  channelMatchesSelectedLanguages,
  syncDynamicLanguagesFromIptvOrg,
  LIVE_CATALOG_UPDATED_EVENT,
  LIVE_HEALTH_UPDATED_EVENT,
  type LiveChannel,
  type LiveFeedService,
  type DynamicScrapeStatus,
} from '../lib/live-feed-service';
import {
  buildStreamStatusKey,
  fetchStreamStatusMap,
  getCachedStreamStatus,
  STREAM_STATUS_UPDATED_EVENT,
  type StreamStatusMap,
  type StreamStatusRecord,
} from '@/lib/stream-status';
import { StreamStatusPill } from '@/components/StreamStatusOverlay';
import {
  AppTheme,
  PosterShape,
  getSavedTheme,
  getHardwareLimits,
  getLargeButtons,
  getReducedMotion,
  getGlowIntensity,
  getPosterShape,
  getClockFormat,
  formatAppTime,
  getFavoriteChannelIds,
  toggleFavoriteChannel,
  MAX_FAVORITE_CHANNELS,
  getKidsModeLocked,
  getSavedUserAge,
  purgeOldTmdbCaches,
} from '@/lib/settings';
import { LiveBrowseFilterDeck, type FilterOptionItem } from '@/components/LiveBrowseFilterDeck';
import {
  getChannelDescription,
  getChannelRichMeta,
  formatEpisodeCode,
} from '@/lib/channel-descriptions';
import {
  LIVE_EPG_UPDATED_EVENT,
  syncLiveEpgGuide,
  getChannelNowNext,
  formatGuideTimeRange,
  formatEndsAtLabel,
} from '@/lib/live-epg-service';
import { channelCategories } from '@/lib/channel-categories';
import { AppWallpaper } from '@/components/AppWallpaper';
import { recordWatchHistory } from '@/lib/watch-history';
import { bgAudio } from '@/lib/background-audio';
import { LiveSportsArena } from '@/components/LiveSportsArena';
import { SportsPredictionsHub } from '@/components/SportsPredictionsHub';
import {
  normalizeSportCategoryId,
  recordSportWatch,
  recordSportsFromTitle,
  type LiveSportCategoryId,
  type LiveSportMatch,
  type PublicSportsM3uChannel,
} from '@/lib/sports-hub';

const IMG_BUTTON_WRAPPER =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-wrapper-background.jpg';
const IMG_BTN_HOME =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-button-home-primary.jpg';
const IMG_BTN_PLAY =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-play-primary.jpg';
const IMG_BTN_IDLE =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-button-action-idle.jpg';
const IMG_BTN_ACTIVE =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-button-action-active.jpg';
const IMG_BTN_DANGER =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-button-action-danger.jpg';
const IMG_PILL_TRACK =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-track-background.jpg';
const IMG_PILL_ACTIVE =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-active-crimson.jpg';
const IMG_PILL_INACTIVE =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-inactive-dark.jpg';
const IMG_INPUT_BAR =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-input-bar-background.jpg';
const IMG_DROPDOWN_TRIGGER =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-dropdown-trigger-idle.jpg';

/**
 * Viewport-locked layout rules for Live TV top utility wrapper, Back to Home
 * artwork button, and buttonwrapper-backed section headers across portrait
 * phones, landscape phones, tablets, desktops, TVs, and projectors.
 */
const IMG_LIVETV_CONTROL_DECK =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-control-deck-bg.jpg';
const IMG_LIVETV_BROADCAST_DECK =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-broadcast-deck.jpg';
const IMG_LIVETV_SECTION_BANNER =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-section-banner.jpg';
const IMG_LIVETV_CHANNEL_FRAME =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-channel-card-frame.jpg';
const IMG_LIVEPLAYER_STUDIO_BG =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-liveplayer-studio-bg.jpg';
const IMG_LIVETV_TOP_TRAY =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-top-tray-bg.jpg';
const IMG_LIVETV_TELEMETRY_WELL =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-telemetry-well-bg.jpg';
const IMG_LIVETV_CATALOG_VAULT =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-catalog-vault-bg.jpg';
const IMG_LIVETV_GUIDE_ROW =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-guide-row-bg.jpg';

const LIVETV_VIEWPORT_STYLES = `
  /* ==========================================================================
     100% THEME-DRIVEN SEMANTIC DESIGN TOKENS (6 RABBiT TV PALETTES)
     Every surface, border, glow, text tone, rivet gradient & status accent
     adapts live when the user switches themes — ZERO static component colors!
     ========================================================================== */
  :root,
  html[data-theme="violet"] {
    --rabtv-ltv-plate-filter: hue-rotate(-78deg) saturate(1.12) brightness(1.02);
    --rtv-bg-base: rgba(9, 7, 18, 0.94);
    --rtv-bg-elevated: rgba(24, 16, 46, 0.88);
    --rtv-bg-recessed: rgba(12, 9, 24, 0.86);
    --rtv-bg-modal: rgba(13, 10, 26, 0.97);
    --rtv-bg-pill: rgba(20, 14, 38, 0.82);
    --rtv-badge-bg: rgba(76, 29, 149, 0.58);
    --rtv-backdrop-scrim: rgba(6, 4, 14, 0.84);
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
  html[data-theme="red"] {
    --rabtv-ltv-plate-filter: hue-rotate(0deg) saturate(1.08) brightness(1.0);
    --rtv-bg-base: rgba(12, 8, 9, 0.94);
    --rtv-bg-elevated: rgba(38, 13, 16, 0.88);
    --rtv-bg-recessed: rgba(18, 9, 11, 0.86);
    --rtv-bg-modal: rgba(18, 9, 11, 0.97);
    --rtv-bg-pill: rgba(34, 12, 15, 0.84);
    --rtv-badge-bg: rgba(127, 29, 29, 0.62);
    --rtv-backdrop-scrim: rgba(10, 4, 5, 0.85);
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
  html[data-theme="midnight"] {
    --rabtv-ltv-plate-filter: hue-rotate(-132deg) saturate(1.14) brightness(1.04);
    --rtv-bg-base: rgba(7, 11, 22, 0.94);
    --rtv-bg-elevated: rgba(15, 28, 56, 0.88);
    --rtv-bg-recessed: rgba(10, 17, 34, 0.86);
    --rtv-bg-modal: rgba(10, 17, 34, 0.97);
    --rtv-bg-pill: rgba(15, 26, 52, 0.84);
    --rtv-badge-bg: rgba(30, 58, 138, 0.62);
    --rtv-backdrop-scrim: rgba(4, 8, 18, 0.85);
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
  html[data-theme="emerald"] {
    --rabtv-ltv-plate-filter: hue-rotate(154deg) saturate(1.10) brightness(1.02);
    --rtv-bg-base: rgba(6, 15, 12, 0.94);
    --rtv-bg-elevated: rgba(12, 40, 31, 0.88);
    --rtv-bg-recessed: rgba(9, 24, 19, 0.86);
    --rtv-bg-modal: rgba(9, 24, 19, 0.97);
    --rtv-bg-pill: rgba(12, 36, 28, 0.84);
    --rtv-badge-bg: rgba(6, 78, 59, 0.62);
    --rtv-backdrop-scrim: rgba(4, 12, 9, 0.85);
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
  html[data-theme="amber"] {
    --rabtv-ltv-plate-filter: hue-rotate(28deg) saturate(1.14) brightness(1.04);
    --rtv-bg-base: rgba(16, 12, 7, 0.94);
    --rtv-bg-elevated: rgba(44, 30, 12, 0.88);
    --rtv-bg-recessed: rgba(24, 17, 8, 0.86);
    --rtv-bg-modal: rgba(24, 17, 8, 0.97);
    --rtv-bg-pill: rgba(38, 26, 10, 0.84);
    --rtv-badge-bg: rgba(120, 53, 15, 0.62);
    --rtv-backdrop-scrim: rgba(12, 9, 4, 0.85);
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
  html[data-theme="cyan"] {
    --rabtv-ltv-plate-filter: hue-rotate(-154deg) saturate(1.12) brightness(1.04);
    --rtv-bg-base: rgba(6, 14, 18, 0.94);
    --rtv-bg-elevated: rgba(12, 36, 46, 0.88);
    --rtv-bg-recessed: rgba(9, 22, 29, 0.86);
    --rtv-bg-modal: rgba(9, 22, 29, 0.97);
    --rtv-bg-pill: rgba(12, 32, 42, 0.84);
    --rtv-badge-bg: rgba(22, 78, 99, 0.62);
    --rtv-backdrop-scrim: rgba(4, 10, 14, 0.85);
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

  /* ==========================================================================
     TASK 1: THEME-AWARE CUSTOM BACKGROUND WRAPPERS (RICH + LOW-RAM PATHS)
     Covers: Top Utility Tray, Telemetry Well, Broadcast Catalog Vault & Rows
     ========================================================================== */

  /* Shared Theme-Hue-Shifted Plate Artwork & Readability Scrim (Bypassed on Low-RAM) */
  .rabtv-rtv-plate-art {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    opacity: 0.92;
    filter: var(--rabtv-ltv-plate-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-rtv-plate-scrim {
    position: absolute;
    inset: 6px 12px;
    border-radius: 12px;
    background: var(--rtv-bg-base);
    opacity: 0.56;
    pointer-events: none;
    z-index: 1;
  }

  /* 1. Top-of-Page Utility Telemetry Tray (wraps clock, Auto-Feeds, Restore & Reset) */
  .rabtv-rtv-top-tray {
    position: relative;
    overflow: hidden;
    border-radius: 18px;
    border: 1px solid var(--rtv-border-subtle);
    background: var(--rtv-bg-recessed);
    contain: layout paint;
  }
  .rabtv-rtv-top-tray--rich {
    border-color: transparent;
    box-shadow: var(--rtv-accent-glow);
  }
  .rabtv-rtv-top-tray--lowram::before {
    content: "";
    position: absolute;
    inset-inline: 16px;
    top: 0;
    height: 1.5px;
    background: var(--rtv-neon-edge);
    pointer-events: none;
  }

  /* 2. Broadcast Telemetry Well (wraps Verified Working / Fast HD / Slow / 4h Lock pills) */
  .rabtv-rtv-telemetry-well {
    position: relative;
    overflow: hidden;
    border-radius: 18px;
    border: 1px solid var(--rtv-border-subtle);
    background: var(--rtv-bg-recessed);
    contain: layout paint;
  }
  .rabtv-rtv-telemetry-well--rich {
    border-color: transparent;
    box-shadow: var(--rtv-accent-glow);
  }
  .rabtv-rtv-telemetry-well--lowram::after {
    content: "";
    position: absolute;
    inset-inline: 24px;
    bottom: 0;
    height: 1.5px;
    background: var(--rtv-neon-edge);
    pointer-events: none;
  }

  /* 3. Broadcast Catalog Vault (wraps Channel Rows/Grid + Lower Pagination Deck) */
  .rabtv-rtv-catalog-vault {
    position: relative;
    overflow: hidden;
    border-radius: 26px;
    border: 1.5px solid var(--rtv-border-subtle);
    background: var(--rtv-bg-base);
    contain: layout paint;
  }
  .rabtv-rtv-catalog-vault--rich {
    background-image:
      var(--rtv-vault-aura),
      linear-gradient(to right, var(--rtv-grid-line) 1px, transparent 1px),
      linear-gradient(to bottom, var(--rtv-grid-line) 1px, transparent 1px);
    background-size: 100% 100%, 28px 28px, 28px 28px;
    box-shadow: var(--rtv-modal-shadow);
  }
  /* Top-anchored proportional rabbit-skull vault crown (never stretches on tall channel lists!) */
  .rabtv-rtv-vault-art-top {
    position: absolute;
    inset-inline: 0;
    top: 0;
    height: min(680px, 100%);
    background-size: 100% auto;
    background-position: top center;
    background-repeat: no-repeat;
    opacity: 0.78;
    filter: var(--rabtv-ltv-plate-filter);
    -webkit-mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 0.85) 55%, transparent 100%);
    mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 0.85) 55%, transparent 100%);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-rtv-vault-art-bottom {
    position: absolute;
    inset-inline: 0;
    bottom: 0;
    height: min(260px, 45%);
    background-size: 100% auto;
    background-position: bottom center;
    background-repeat: no-repeat;
    opacity: 0.68;
    filter: var(--rabtv-ltv-plate-filter);
    -webkit-mask-image: linear-gradient(to top, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 0.7) 48%, transparent 100%);
    mask-image: linear-gradient(to top, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 0.7) 48%, transparent 100%);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-rtv-catalog-vault::before,
  .rabtv-rtv-catalog-vault::after {
    content: "";
    position: absolute;
    inset-inline: 20px;
    height: 2px;
    background: var(--rtv-neon-edge);
    pointer-events: none;
    z-index: 2;
  }
  .rabtv-rtv-catalog-vault::before { top: 0; }
  .rabtv-rtv-catalog-vault::after { bottom: 0; }

  /* Subtle Punk-Grunge Film Grain Overlay (Disabled automatically in Low-RAM mode) */
  .rabtv-rtv-grunge-grain {
    position: absolute;
    inset: 0;
    opacity: 0.05;
    pointer-events: none;
    z-index: 0;
    background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 120 120' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='120' height='120' filter='url(%23n)'/%3E%3C/svg%3E");
    background-size: 120px 120px;
  }

  /* 4. Armored Broadcast Guide Row Plate (Custom steel+neon plate on Rich, clean CSS on Low-RAM) */
  .rabtv-epg-row {
    position: relative;
    overflow: hidden;
    background: var(--rtv-bg-recessed);
    border-color: var(--rtv-border-subtle);
    contain: layout paint;
    transition: transform 150ms ease, border-color 150ms ease, background-color 150ms ease;
  }
  .rabtv-epg-row--rich {
    border-color: transparent;
  }
  .rabtv-epg-row--rich:hover {
    transform: translateX(2px);
  }
  .rabtv-epg-row--lowram:hover {
    border-color: var(--rtv-border-accent);
    transform: none;
  }
  .rabtv-epg-row--lowram::before {
    content: "";
    position: absolute;
    left: 0;
    top: 14%;
    bottom: 14%;
    width: 3px;
    border-radius: 9999px;
    background: var(--rtv-accent-primary);
    opacity: 0.72;
    pointer-events: none;
  }
  .rabtv-epg-row-art {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    opacity: 0.94;
    filter: var(--rabtv-ltv-plate-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-epg-row-scrim {
    position: absolute;
    inset: 8px 14px 8px 26px;
    border-radius: 10px;
    background: var(--rtv-bg-base);
    opacity: 0.54;
    pointer-events: none;
    z-index: 1;
  }

  /* Broadcast Program Room Control Deck */
  .rabtv-ltv-deck {
    position: relative;
    overflow: visible;
    box-sizing: border-box;
    padding: clamp(22px, 5%, 34px) clamp(18px, 5.5%, 38px) !important;
    background-color: var(--rtv-bg-base);
  }
  .rabtv-ltv-deck-9slice {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-image: url("${IMG_LIVETV_CHANNEL_FRAME}");
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    filter: var(--rabtv-ltv-plate-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-ltv-deck-bg {
    position: absolute;
    inset: 14px;
    border-radius: 14px;
    background-size: cover;
    background-position: center bottom;
    background-repeat: no-repeat;
    opacity: 0.42;
    filter: var(--rabtv-ltv-plate-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-ltv-deck-scrim {
    position: absolute;
    inset: 14px;
    border-radius: 14px;
    background: linear-gradient(
      180deg,
      var(--rtv-bg-base) 0%,
      var(--rtv-bg-recessed) 58%,
      transparent 100%
    );
    pointer-events: none;
    z-index: 1;
  }

  /* 9-Sliced Armored Channel Card */
  .rabtv-ltv-card-plate {
    position: relative;
    overflow: hidden;
    background-color: var(--rtv-bg-base);
    contain: layout paint;
  }
  .rabtv-ltv-card-9slice {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-image: url("${IMG_LIVETV_CHANNEL_FRAME}");
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    filter: var(--rabtv-ltv-plate-filter);
    pointer-events: none;
    z-index: 0;
  }

  /* Panoramic Broadcast Section Banner (Right-Flank Mascot Protected) */
  .rabtv-ltv-section-banner {
    position: relative;
    width: 100%;
    min-height: clamp(54px, 14vw, 80px);
    box-sizing: border-box;
    padding: 12px clamp(84px, 26%, 200px) 12px clamp(20px, 6%, 44px);
    display: flex;
    align-items: center;
    justify-content: flex-start;
    border-radius: 18px;
    overflow: hidden;
    background-color: var(--rtv-bg-base);
    border: 1px solid var(--rtv-border-subtle);
    contain: layout paint;
  }
  .rabtv-ltv-section-banner-bg {
    position: absolute;
    inset: 0;
    background-size: cover;
    background-position: right center;
    background-repeat: no-repeat;
    opacity: 0.82;
    filter: var(--rabtv-ltv-plate-filter);
    pointer-events: none;
    z-index: 0;
  }
  @media (min-width: 640px) {
    .rabtv-ltv-section-banner-bg {
      background-size: 100% 100%;
      background-position: center center;
    }
  }
  .rabtv-ltv-section-banner-scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(90deg, var(--rtv-bg-base) 0%, var(--rtv-bg-recessed) 58%, transparent 100%);
    pointer-events: none;
    z-index: 1;
  }

  /* Broadcast Program Room Mascot Showcase Banner Inside Control Deck */
  .rabtv-ltv-studio-stage {
    position: relative;
    width: 100%;
    aspect-ratio: 16 / 7;
    max-height: 220px;
    border-radius: 16px;
    overflow: hidden;
    background-color: var(--rtv-bg-base);
    contain: layout paint;
  }
  .rabtv-ltv-studio-stage img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center bottom;
    display: block;
    filter: var(--rabtv-ltv-plate-filter);
  }

  /* Armored Dual Top Bar */
  .rabtv-ltv-top-wrap {
    position: relative;
    width: 100%;
    min-height: clamp(50px, 12.6vw, 60px);
    padding: 6px clamp(14px, 4.5%, 28px);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    border-radius: 9999px;
    overflow: hidden;
    contain: layout paint;
  }
  .rabtv-ltv-top-wrap-bg {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    opacity: 0.78;
    filter: var(--rabtv-ltv-plate-filter);
    pointer-events: none;
    z-index: 0;
  }

  /* 9-Sliced Armored Search Input & Dropdown */
  .rabtv-ltv-input-shell {
    position: relative;
    overflow: hidden;
    background-color: var(--rtv-bg-base);
    contain: layout paint;
  }
  .rabtv-ltv-input-9slice {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-image: url("${IMG_INPUT_BAR}");
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    filter: var(--rabtv-ltv-plate-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-ltv-dd-shell {
    position: relative;
    overflow: hidden;
    background-color: var(--rtv-bg-base);
    contain: layout paint;
  }
  .rabtv-ltv-dd-bg {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    filter: var(--rabtv-ltv-plate-filter);
    pointer-events: none;
    z-index: 0;
  }

  /* Armored Image Buttons */
  .rabtv-ltv-btn {
    position: relative;
    overflow: hidden;
    background-color: var(--rtv-bg-base);
    border: 0 !important;
    contain: layout paint;
    transition: transform 140ms ease, opacity 140ms ease;
  }
  .rabtv-ltv-btn:hover:not(:disabled) { transform: scale(1.02); }
  .rabtv-ltv-btn:active:not(:disabled) { transform: scale(0.97); }
  .rabtv-ltv-btn-bg {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    filter: var(--rabtv-ltv-plate-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-ltv-btn-scrim {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 76% 68% at 50% 50%, var(--rtv-bg-recessed) 0%, transparent 100%);
    pointer-events: none;
    z-index: 1;
  }
`;

export const Route = createFileRoute('/live-tv')({
  component: LiveTvComponent,
  validateSearch: (
    search: Record<string, unknown>
  ): { view?: 'channels' | 'sports' | 'predictions'; sport?: string; matchId?: string } => ({
    view:
      search.view === 'sports'
        ? 'sports'
        : search.view === 'predictions'
          ? 'predictions'
          : search.view === 'channels'
            ? 'channels'
            : undefined,
    sport: typeof search.sport === 'string' ? search.sport : undefined,
    matchId: typeof search.matchId === 'string' ? search.matchId : undefined,
  }),
});

export type ExtendedHealthStatus = 'online' | 'slow' | 'checking';
export type HealthFilterOption = 'all' | 'online' | 'slow';
export type LiveSortOption = 'status' | 'reliability' | 'channelNumber' | 'az';
export type LiveDensityOption = 'guide' | 'comfort' | 'compact';

// Authentic Regional Market Labels (eliminates misleading Sydney->Toronto aliasing!)
const categoryMapping: Record<string, string> = {
  Nz: 'New Zealand',
  Sydney: 'Sydney (NSW)',
  Melbourne: 'Melbourne (VIC)',
  Brisbane: 'Brisbane (QLD)',
  Perth: 'Perth (WA)',
  Adelaide: 'Adelaide (SA)',
  Canberra: 'Canberra (ACT)',
  Darwin: 'Darwin (NT)',
  Hobart: 'Hobart (TAS)',
  Au: 'Australia National',
  World: 'International',
};

const reverseCategoryMapping: Record<string, string> = Object.fromEntries(
  Object.entries(categoryMapping).map(([orig, disp]) => [disp, orig])
);

function isSafeHttpUrl(raw: string | undefined | null): boolean {
  return Boolean(raw && isSafeStreamUrl(raw, { allowLocalLan: true }));
}



function isRemovedSevenflixChannel(channel: LiveChannel): boolean {
  const hay = `${channel.title || ''} ${channel.channelId || ''} ${channel.streamUrl || ''} ${channel.url || ''}`.toLowerCase();
  return hay.includes('7flix') || hay.includes('sevenflix');
}

function getChannelKey(channel: LiveChannel): string {
  return String(
    channel.channelId || channel.streamUrl || channel.url || channel.title
  );
}

function normalizeMatchText(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Delegates to live-feed-service's hardened single-flight prober (includes
 * #EXTM3U HTML error-page detection & AbortSignal support).
 */
async function probeSingleChannelStrict(
  url: string,
  parentSignal?: AbortSignal
): Promise<{ status: 'online' | 'slow' | 'offline' | 'checking'; latencyMs: number }> {
  if (!isSafeHttpUrl(url) || parentSignal?.aborted) {
    return { status: 'offline', latencyMs: 0 };
  }
  const res = await probeStreamWithLatency(url, parentSignal);
  if (parentSignal?.aborted || res.health === 'checking') {
    return { status: 'checking', latencyMs: res.latencyMs };
  }
  if (res.health === 'online') return { status: 'online', latencyMs: res.latencyMs };
  if (res.health === 'slow') return { status: 'slow', latencyMs: res.latencyMs };
  return { status: 'offline', latencyMs: res.latencyMs };
}

interface LiveTvThemeTokens {
  bg: string;
  baseText: string;
  mutedText: string;
  subMutedText: string;
  accentText: string;
  accentBar: string;
  surfacePanel: string;
  surfaceCard: string;
  surfaceCardPinned: string;
  logoStage: string;
  dividerBorder: string;
  backCapsule: string;
  backBadge: string;
  headerIconBox: string;
  badge: string;
  subtleBadge: string;
  scanBadge: string;
  scanDot: string;
  btnActive: string;
  btnSecondary: string;
  btnPinned: string;
  btnIdle: string;
  pinActive: string;
  pinIdle: string;
  playBtn: string;
  inputClass: string;
  optionBg: string;
  toastBanner: string;
  borderHover: string;
  focusRing: string;
  laserLine: string;
  ambient: string;
}

function getLiveTvThemeTokens(theme: AppTheme): LiveTvThemeTokens {
  switch (theme) {
    case 'red':
      return {
        bg: 'bg-gradient-to-br from-zinc-950/65 via-red-950/30 to-black/75',
        baseText: 'text-zinc-100',
        mutedText: 'text-zinc-300',
        subMutedText: 'text-zinc-400',
        accentText: 'text-red-300',
        accentBar: 'bg-red-500 shadow-[0_0_15px_rgba(239,68,68,0.95)]',
        surfacePanel:
          'bg-zinc-950/66 border-red-500/30 shadow-[0_14px_42px_rgba(239,68,68,0.16)]',
        surfaceCard:
          'bg-zinc-950/72 border-red-500/25 shadow-[0_10px_28px_rgba(0,0,0,0.75)]',
        surfaceCardPinned:
          'bg-zinc-950/86 border-red-400/70 shadow-[0_10px_28px_rgba(239,68,68,0.22)]',
        logoStage:
          'bg-gradient-to-b from-zinc-900/90 via-black to-zinc-950 border-red-500/20 group-hover:border-red-400/45',
        dividerBorder: 'border-red-500/20',
        backCapsule:
          'bg-zinc-950/85 hover:bg-red-950/80 border-red-500/35 hover:border-red-400 text-zinc-100 hover:text-white',
        backBadge:
          'bg-gradient-to-tr from-red-600/65 via-rose-500/55 to-orange-500/55 border-red-400/50 text-white',
        headerIconBox:
          'bg-gradient-to-br from-red-950 via-rose-900/70 to-black border-red-500/40 shadow-[0_0_22px_rgba(239,68,68,0.28)]',
        badge: 'bg-red-950/75 border-red-500/35 text-red-200',
        subtleBadge: 'bg-black/70 border-red-500/25 text-zinc-200',
        scanBadge: 'bg-zinc-950/90 border-red-500/30 text-zinc-300',
        scanDot: 'bg-red-400',
        btnActive:
          'bg-gradient-to-r from-red-600 via-rose-600 to-orange-600 text-white shadow-lg shadow-red-600/30',
        btnSecondary:
          'bg-red-950/55 hover:bg-red-900/80 border-red-500/35 text-red-100 hover:text-white',
        btnPinned:
          'bg-red-600/35 border-red-400/75 text-white shadow-[0_0_16px_rgba(239,68,68,0.35)]',
        btnIdle:
          'bg-black/60 hover:bg-red-950/55 border-red-500/20 text-zinc-300 hover:text-white',
        pinActive:
          'bg-red-600/30 border-red-400/75 text-red-200 shadow-[0_0_10px_rgba(239,68,68,0.45)]',
        pinIdle:
          'bg-black/65 border-red-500/25 text-zinc-400 hover:text-red-200 hover:border-red-400/60',
        playBtn:
          'bg-red-950/45 group-hover:bg-gradient-to-r group-hover:from-red-600 group-hover:to-rose-600 text-zinc-100 group-hover:text-white border border-red-500/25 group-hover:border-red-400/60',
        inputClass:
          'border-red-500/30 bg-black/75 text-white placeholder-zinc-400 focus:ring-2 focus:ring-red-500 focus:border-red-400',
        optionBg: 'bg-zinc-950 text-white',
        toastBanner: 'bg-zinc-950/92 border-red-400/55 text-red-100',
        borderHover: 'hover:border-red-400/70',
        focusRing: 'focus:ring-red-500',
        laserLine: 'from-transparent via-red-500 to-rose-400',
        ambient: 'from-red-600/15 via-transparent to-transparent',
      };
    case 'midnight':
      return {
        bg: 'bg-gradient-to-br from-slate-950/65 via-blue-950/30 to-black/75',
        baseText: 'text-slate-100',
        mutedText: 'text-slate-300',
        subMutedText: 'text-slate-400',
        accentText: 'text-sky-300',
        accentBar: 'bg-sky-400 shadow-[0_0_15px_rgba(56,189,248,0.95)]',
        surfacePanel:
          'bg-slate-950/66 border-blue-500/30 shadow-[0_14px_42px_rgba(59,130,246,0.16)]',
        surfaceCard:
          'bg-slate-950/72 border-blue-500/25 shadow-[0_10px_28px_rgba(0,0,0,0.75)]',
        surfaceCardPinned:
          'bg-slate-950/86 border-sky-400/70 shadow-[0_10px_28px_rgba(56,189,248,0.22)]',
        logoStage:
          'bg-gradient-to-b from-slate-900/90 via-black to-slate-950 border-blue-500/20 group-hover:border-sky-400/45',
        dividerBorder: 'border-blue-500/20',
        backCapsule:
          'bg-slate-950/85 hover:bg-blue-950/80 border-blue-500/35 hover:border-sky-400 text-slate-100 hover:text-white',
        backBadge:
          'bg-gradient-to-tr from-blue-600/65 via-sky-500/55 to-cyan-400/55 border-sky-400/50 text-white',
        headerIconBox:
          'bg-gradient-to-br from-blue-950 via-sky-900/70 to-black border-blue-500/40 shadow-[0_0_22px_rgba(59,130,246,0.28)]',
        badge: 'bg-blue-950/75 border-blue-500/35 text-sky-200',
        subtleBadge: 'bg-black/70 border-blue-500/25 text-slate-200',
        scanBadge: 'bg-slate-950/90 border-blue-500/30 text-slate-300',
        scanDot: 'bg-sky-400',
        btnActive:
          'bg-gradient-to-r from-blue-600 via-cyan-600 to-sky-600 text-white shadow-lg shadow-blue-600/30',
        btnSecondary:
          'bg-blue-950/55 hover:bg-blue-900/80 border-blue-500/35 text-blue-100 hover:text-white',
        btnPinned:
          'bg-blue-600/35 border-sky-400/75 text-white shadow-[0_0_16px_rgba(56,189,248,0.35)]',
        btnIdle:
          'bg-black/60 hover:bg-blue-950/55 border-blue-500/20 text-slate-300 hover:text-white',
        pinActive:
          'bg-blue-600/30 border-sky-400/75 text-sky-200 shadow-[0_0_10px_rgba(56,189,248,0.45)]',
        pinIdle:
          'bg-black/65 border-blue-500/25 text-slate-400 hover:text-sky-200 hover:border-sky-400/60',
        playBtn:
          'bg-blue-950/45 group-hover:bg-gradient-to-r group-hover:from-blue-600 group-hover:to-sky-500 text-slate-100 group-hover:text-white border border-blue-500/25 group-hover:border-sky-400/60',
        inputClass:
          'border-blue-500/30 bg-black/75 text-white placeholder-slate-400 focus:ring-2 focus:ring-sky-400 focus:border-sky-400',
        optionBg: 'bg-slate-950 text-white',
        toastBanner: 'bg-slate-950/92 border-sky-400/55 text-sky-100',
        borderHover: 'hover:border-sky-400/70',
        focusRing: 'focus:ring-sky-400',
        laserLine: 'from-transparent via-sky-400 to-blue-500',
        ambient: 'from-blue-600/15 via-transparent to-transparent',
      };
    case 'emerald':
      return {
        bg: 'bg-gradient-to-br from-neutral-950/65 via-emerald-950/30 to-black/75',
        baseText: 'text-neutral-100',
        mutedText: 'text-neutral-300',
        subMutedText: 'text-neutral-400',
        accentText: 'text-emerald-300',
        accentBar: 'bg-emerald-400 shadow-[0_0_15px_rgba(52,211,153,0.95)]',
        surfacePanel:
          'bg-neutral-950/66 border-emerald-500/30 shadow-[0_14px_42px_rgba(16,185,129,0.16)]',
        surfaceCard:
          'bg-neutral-950/72 border-emerald-500/25 shadow-[0_10px_28px_rgba(0,0,0,0.75)]',
        surfaceCardPinned:
          'bg-neutral-950/86 border-emerald-400/70 shadow-[0_10px_28px_rgba(16,185,129,0.22)]',
        logoStage:
          'bg-gradient-to-b from-neutral-900/90 via-black to-neutral-950 border-emerald-500/20 group-hover:border-emerald-400/45',
        dividerBorder: 'border-emerald-500/20',
        backCapsule:
          'bg-neutral-950/85 hover:bg-emerald-950/80 border-emerald-500/35 hover:border-emerald-400 text-neutral-100 hover:text-white',
        backBadge:
          'bg-gradient-to-tr from-emerald-600/65 via-teal-500/55 to-green-400/55 border-emerald-400/50 text-white',
        headerIconBox:
          'bg-gradient-to-br from-emerald-950 via-teal-900/70 to-black border-emerald-500/40 shadow-[0_0_22px_rgba(16,185,129,0.28)]',
        badge: 'bg-emerald-950/75 border-emerald-500/35 text-emerald-200',
        subtleBadge: 'bg-black/70 border-emerald-500/25 text-neutral-200',
        scanBadge: 'bg-neutral-950/90 border-emerald-500/30 text-neutral-300',
        scanDot: 'bg-emerald-400',
        btnActive:
          'bg-gradient-to-r from-emerald-600 via-teal-600 to-green-600 text-white shadow-lg shadow-emerald-600/30',
        btnSecondary:
          'bg-emerald-950/55 hover:bg-emerald-900/80 border-emerald-500/35 text-emerald-100 hover:text-white',
        btnPinned:
          'bg-emerald-600/35 border-emerald-400/75 text-white shadow-[0_0_16px_rgba(16,185,129,0.35)]',
        btnIdle:
          'bg-black/60 hover:bg-emerald-950/55 border-emerald-500/20 text-neutral-300 hover:text-white',
        pinActive:
          'bg-emerald-600/30 border-emerald-400/75 text-emerald-200 shadow-[0_0_10px_rgba(16,185,129,0.45)]',
        pinIdle:
          'bg-black/65 border-emerald-500/25 text-neutral-400 hover:text-emerald-200 hover:border-emerald-400/60',
        playBtn:
          'bg-emerald-950/45 group-hover:bg-gradient-to-r group-hover:from-emerald-600 group-hover:to-teal-600 text-neutral-100 group-hover:text-white border border-emerald-500/25 group-hover:border-emerald-400/60',
        inputClass:
          'border-emerald-500/30 bg-black/75 text-white placeholder-neutral-400 focus:ring-2 focus:ring-emerald-400 focus:border-emerald-400',
        optionBg: 'bg-neutral-950 text-white',
        toastBanner: 'bg-neutral-950/92 border-emerald-400/55 text-emerald-100',
        borderHover: 'hover:border-emerald-400/70',
        focusRing: 'focus:ring-emerald-400',
        laserLine: 'from-transparent via-emerald-400 to-teal-400',
        ambient: 'from-emerald-600/15 via-transparent to-transparent',
      };
    case 'amber':
      return {
        bg: 'bg-gradient-to-br from-stone-950/65 via-yellow-950/30 to-black/75',
        baseText: 'text-stone-100',
        mutedText: 'text-stone-300',
        subMutedText: 'text-stone-400',
        accentText: 'text-amber-300',
        accentBar: 'bg-amber-400 shadow-[0_0_15px_rgba(251,191,36,0.95)]',
        surfacePanel:
          'bg-stone-950/66 border-amber-500/30 shadow-[0_14px_42px_rgba(245,158,11,0.16)]',
        surfaceCard:
          'bg-stone-950/72 border-amber-500/25 shadow-[0_10px_28px_rgba(0,0,0,0.75)]',
        surfaceCardPinned:
          'bg-stone-950/86 border-amber-400/70 shadow-[0_10px_28px_rgba(245,158,11,0.22)]',
        logoStage:
          'bg-gradient-to-b from-stone-900/90 via-black to-stone-950 border-amber-500/20 group-hover:border-amber-400/45',
        dividerBorder: 'border-amber-500/20',
        backCapsule:
          'bg-stone-950/85 hover:bg-amber-950/80 border-amber-500/35 hover:border-amber-400 text-stone-100 hover:text-white',
        backBadge:
          'bg-gradient-to-tr from-amber-600/65 via-yellow-500/55 to-orange-500/55 border-amber-400/50 text-white',
        headerIconBox:
          'bg-gradient-to-br from-amber-950 via-yellow-900/70 to-black border-amber-500/40 shadow-[0_0_22px_rgba(245,158,11,0.28)]',
        badge: 'bg-amber-950/75 border-amber-500/35 text-amber-200',
        subtleBadge: 'bg-black/70 border-amber-500/25 text-stone-200',
        scanBadge: 'bg-stone-950/90 border-amber-500/30 text-stone-300',
        scanDot: 'bg-amber-400',
        btnActive:
          'bg-gradient-to-r from-amber-500 via-amber-600 to-yellow-600 text-white shadow-lg shadow-amber-600/30',
        btnSecondary:
          'bg-amber-950/55 hover:bg-amber-900/80 border-amber-500/35 text-amber-100 hover:text-white',
        btnPinned:
          'bg-amber-600/35 border-amber-400/75 text-white shadow-[0_0_16px_rgba(245,158,11,0.35)]',
        btnIdle:
          'bg-black/60 hover:bg-amber-950/55 border-amber-500/20 text-stone-300 hover:text-white',
        pinActive:
          'bg-amber-600/30 border-amber-400/75 text-amber-200 shadow-[0_0_10px_rgba(245,158,11,0.45)]',
        pinIdle:
          'bg-black/65 border-amber-500/25 text-stone-400 hover:text-amber-200 hover:border-amber-400/60',
        playBtn:
          'bg-amber-950/45 group-hover:bg-gradient-to-r group-hover:from-amber-500 group-hover:to-orange-600 text-stone-100 group-hover:text-white border border-amber-500/25 group-hover:border-amber-400/60',
        inputClass:
          'border-amber-500/30 bg-black/75 text-white placeholder-stone-400 focus:ring-2 focus:ring-amber-400 focus:border-amber-400',
        optionBg: 'bg-stone-950 text-white',
        toastBanner: 'bg-stone-950/92 border-amber-400/55 text-amber-100',
        borderHover: 'hover:border-amber-400/70',
        focusRing: 'focus:ring-amber-400',
        laserLine: 'from-transparent via-amber-400 to-orange-500',
        ambient: 'from-amber-600/15 via-transparent to-transparent',
      };
    case 'cyan':
      return {
        bg: 'bg-gradient-to-br from-slate-950/65 via-cyan-950/30 to-black/75',
        baseText: 'text-slate-100',
        mutedText: 'text-slate-300',
        subMutedText: 'text-slate-400',
        accentText: 'text-cyan-300',
        accentBar: 'bg-cyan-400 shadow-[0_0_15px_rgba(34,211,238,0.95)]',
        surfacePanel:
          'bg-slate-950/66 border-cyan-500/30 shadow-[0_14px_42px_rgba(6,182,212,0.16)]',
        surfaceCard:
          'bg-slate-950/72 border-cyan-500/25 shadow-[0_10px_28px_rgba(0,0,0,0.75)]',
        surfaceCardPinned:
          'bg-slate-950/86 border-cyan-400/70 shadow-[0_10px_28px_rgba(6,182,212,0.22)]',
        logoStage:
          'bg-gradient-to-b from-slate-900/90 via-black to-slate-950 border-cyan-500/20 group-hover:border-cyan-400/45',
        dividerBorder: 'border-cyan-500/20',
        backCapsule:
          'bg-slate-950/85 hover:bg-cyan-950/80 border-cyan-500/35 hover:border-cyan-400 text-slate-100 hover:text-white',
        backBadge:
          'bg-gradient-to-tr from-cyan-600/65 via-teal-500/55 to-sky-400/55 border-cyan-400/50 text-white',
        headerIconBox:
          'bg-gradient-to-br from-cyan-950 via-teal-900/70 to-black border-cyan-500/40 shadow-[0_0_22px_rgba(6,182,212,0.28)]',
        badge: 'bg-cyan-950/75 border-cyan-500/35 text-cyan-200',
        subtleBadge: 'bg-black/70 border-cyan-500/25 text-slate-200',
        scanBadge: 'bg-slate-950/90 border-cyan-500/30 text-slate-300',
        scanDot: 'bg-cyan-400',
        btnActive:
          'bg-gradient-to-r from-cyan-600 via-teal-600 to-blue-600 text-white shadow-lg shadow-cyan-600/30',
        btnSecondary:
          'bg-cyan-950/55 hover:bg-cyan-900/80 border-cyan-500/35 text-cyan-100 hover:text-white',
        btnPinned:
          'bg-cyan-600/35 border-cyan-400/75 text-white shadow-[0_0_16px_rgba(6,182,212,0.35)]',
        btnIdle:
          'bg-black/60 hover:bg-cyan-950/55 border-cyan-500/20 text-slate-300 hover:text-white',
        pinActive:
          'bg-cyan-600/30 border-cyan-400/75 text-cyan-200 shadow-[0_0_10px_rgba(6,182,212,0.45)]',
        pinIdle:
          'bg-black/65 border-cyan-500/25 text-slate-400 hover:text-cyan-200 hover:border-cyan-400/60',
        playBtn:
          'bg-cyan-950/45 group-hover:bg-gradient-to-r group-hover:from-cyan-600 group-hover:to-blue-600 text-slate-100 group-hover:text-white border border-cyan-500/25 group-hover:border-cyan-400/60',
        inputClass:
          'border-cyan-500/30 bg-black/75 text-white placeholder-slate-400 focus:ring-2 focus:ring-cyan-400 focus:border-cyan-400',
        optionBg: 'bg-slate-950 text-white',
        toastBanner: 'bg-slate-950/92 border-cyan-400/55 text-cyan-100',
        borderHover: 'hover:border-cyan-400/70',
        focusRing: 'focus:ring-cyan-400',
        laserLine: 'from-transparent via-cyan-400 to-teal-400',
        ambient: 'from-cyan-600/15 via-transparent to-transparent',
      };
    case 'violet':
    default:
      return {
        bg: 'bg-gradient-to-br from-slate-950/65 via-purple-950/30 to-black/75',
        baseText: 'text-slate-100',
        mutedText: 'text-slate-300',
        subMutedText: 'text-slate-400',
        accentText: 'text-violet-300',
        accentBar: 'bg-violet-500 shadow-[0_0_15px_rgba(139,92,246,0.95)]',
        surfacePanel:
          'bg-slate-950/66 border-violet-500/30 shadow-[0_14px_42px_rgba(139,92,246,0.16)]',
        surfaceCard:
          'bg-slate-950/72 border-violet-500/25 shadow-[0_10px_28px_rgba(0,0,0,0.75)]',
        surfaceCardPinned:
          'bg-slate-950/86 border-violet-400/70 shadow-[0_10px_28px_rgba(139,92,246,0.22)]',
        logoStage:
          'bg-gradient-to-b from-slate-900/90 via-black to-slate-950 border-violet-500/20 group-hover:border-violet-400/45',
        dividerBorder: 'border-violet-500/20',
        backCapsule:
          'bg-slate-950/85 hover:bg-purple-950/80 border-violet-500/35 hover:border-violet-400 text-slate-100 hover:text-white',
        backBadge:
          'bg-gradient-to-tr from-violet-600/65 via-purple-500/55 to-indigo-500/55 border-violet-400/50 text-white',
        headerIconBox:
          'bg-gradient-to-br from-purple-950 via-violet-900/70 to-black border-violet-500/40 shadow-[0_0_22px_rgba(139,92,246,0.28)]',
        badge: 'bg-purple-950/75 border-violet-500/35 text-violet-200',
        subtleBadge: 'bg-black/70 border-violet-500/25 text-slate-200',
        scanBadge: 'bg-slate-950/90 border-violet-500/30 text-slate-300',
        scanDot: 'bg-violet-400',
        btnActive:
          'bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 text-white shadow-lg shadow-violet-600/30',
        btnSecondary:
          'bg-purple-950/55 hover:bg-purple-900/80 border-violet-500/35 text-purple-100 hover:text-white',
        btnPinned:
          'bg-violet-600/35 border-violet-400/75 text-white shadow-[0_0_16px_rgba(139,92,246,0.35)]',
        btnIdle:
          'bg-black/60 hover:bg-purple-950/55 border-violet-500/20 text-slate-300 hover:text-white',
        pinActive:
          'bg-violet-600/30 border-violet-400/75 text-violet-200 shadow-[0_0_10px_rgba(139,92,246,0.45)]',
        pinIdle:
          'bg-black/65 border-violet-500/25 text-slate-400 hover:text-violet-200 hover:border-violet-400/60',
        playBtn:
          'bg-purple-950/45 group-hover:bg-gradient-to-r group-hover:from-violet-600 group-hover:to-purple-600 text-slate-100 group-hover:text-white border border-violet-500/25 group-hover:border-violet-400/60',
        inputClass:
          'border-violet-500/30 bg-black/75 text-white placeholder-slate-400 focus:ring-2 focus:ring-violet-400 focus:border-violet-400',
        optionBg: 'bg-slate-950 text-white',
        toastBanner: 'bg-slate-950/92 border-violet-400/55 text-violet-100',
        borderHover: 'hover:border-violet-400/70',
        focusRing: 'focus:ring-violet-400',
        laserLine: 'from-transparent via-purple-500 to-violet-400',
        ambient: 'from-violet-600/15 via-transparent to-transparent',
      };
  }
}

/**
 * Isolated uncontrolled search input with strict LTR flow so Android WebView
 * never reverses typed characters while filtering live channels.
 */
const LiveSearchInput = memo(function LiveSearchInput({
  tokens,
  resetSignal,
  onQueryChange,
}: {
  tokens: LiveTvThemeTokens;
  resetSignal: number;
  onQueryChange: (q: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [hasText, setHasText] = useState(false);

  useEffect(() => {
    if (resetSignal > 0 && inputRef.current) {
      inputRef.current.value = '';
      setHasText(false);
    }
  }, [resetSignal]);

  const handleClear = () => {
    if (inputRef.current) {
      inputRef.current.value = '';
      inputRef.current.focus();
    }
    setHasText(false);
    onQueryChange('');
  };

  return (
    <div className="rabtv-ltv-input-shell relative flex-1 min-w-0 w-full sm:w-56 rounded-xl">
      <div className="rabtv-ltv-input-9slice" aria-hidden="true" />
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="absolute left-4 top-1/2 -translate-y-1/2 z-10 w-3.5 h-3.5 pointer-events-none text-cyan-300"
      >
        <circle cx="11" cy="11" r="8" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
      <input
        ref={inputRef}
        type="search"
        dir="ltr"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        defaultValue=""
        onInput={(e) => {
          const val = (e.target as HTMLInputElement).value;
          setHasText(Boolean(val));
          onQueryChange(val);
        }}
        placeholder="Search live channels..."
        style={{ direction: 'ltr', unicodeBidi: 'plaintext', textAlign: 'left' }}
        className="relative z-10 w-full h-10 bg-transparent pl-10 pr-8 text-xs font-bold text-white placeholder-zinc-400 focus:outline-none"
      />
      {hasText && (
        <button
          type="button"
          onClick={handleClear}
          aria-label="Clear channel search"
          className="absolute right-3.5 top-1/2 -translate-y-1/2 z-20 text-xs font-black text-zinc-400 hover:text-white cursor-pointer"
        >
          ✕
        </button>
      )}
    </div>
  );
});

function StatusBadge({
  status,
  tokens,
}: {
  status: ExtendedHealthStatus;
  tokens: LiveTvThemeTokens;
}) {
  if (status === 'online') {
    return (
      <span
        title="Verified Online"
        className="inline-flex items-center gap-1 rounded-full bg-emerald-950/90 border border-emerald-400/50 px-1.5 sm:px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-emerald-300 shrink-0"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
        <span>Live</span>
      </span>
    );
  }

  if (status === 'slow') {
    return (
      <span
        title="Confirmed playable stream with elevated latency"
        className="inline-flex items-center gap-1 rounded-full bg-amber-950/90 border border-amber-400/50 px-1.5 sm:px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-amber-300 shrink-0"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shrink-0" />
        <span>Slow</span>
      </span>
    );
  }

  return (
    <span
      title="Checking stream health..."
      className={`inline-flex items-center gap-1 rounded-full border px-1.5 sm:px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider shrink-0 ${tokens.scanBadge}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full animate-ping shrink-0 ${tokens.scanDot}`}
      />
      <span>Scan</span>
    </span>
  );
}

const ChannelCard = memo(function ChannelCard({
  channel,
  status,
  communityStatus,
  isPinned,
  lastScannedAt,
  clockFormat = '12h',
  epgTick = 0,
  onTogglePin,
  onHideChannel,
  onInspectChannel,
  tokens,
  radiusClass,
  largeButtons,
  compact,
  glowOff,
  isLowRam,
}: {
  channel: LiveChannel;
  status: ExtendedHealthStatus;
  communityStatus?: StreamStatusRecord | null;
  isPinned: boolean;
  lastScannedAt?: number;
  clockFormat?: '12h' | '24h';
  epgTick?: number;
  onTogglePin: (channelId: string, channelTitle: string) => void;
  onHideChannel: (channelId: string, channelTitle: string) => void;
  onInspectChannel: (channel: LiveChannel) => void;
  tokens: LiveTvThemeTokens;
  radiusClass: string;
  largeButtons: boolean;
  compact: boolean;
  glowOff: boolean;
  isLowRam: boolean;
}) {
  const [logoFailed, setLogoFailed] = useState(false);

  const rawStream = channel.streamUrl || channel.url || '';
  const safeStream = isSafeHttpUrl(rawStream) ? rawStream.trim() : '';
  const safeLogo = isSafeHttpUrl(channel.logo) ? channel.logo!.trim() : '';
  const channelId = getChannelKey(channel);
  const rawGroup = channel.groupTitle || (channel as any).category || '';
  const displayRegion =
    channel.region?.marketLabel ||
    (rawGroup ? categoryMapping[rawGroup] || rawGroup : '');
  const description = useMemo(
    () =>
      channel.description ||
      getChannelDescription(channel.name || channel.title, channel),
    [channel]
  );
  const guide = useMemo(
    () => getChannelNowNext(channel, epgTick || Date.now()),
    [channel, epgTick]
  );
  const nowProg = guide.now;
  const nowProgressPct = nowProg && nowProg.endMs > nowProg.startMs ? nowProg.progressPct : null;
  const nowEpCode = formatEpisodeCode(nowProg);
  const endsAtLabel = formatEndsAtLabel(nowProg, clockFormat);
  const scannedLabel = formatExactScanTimestamp(
    lastScannedAt ?? channel.lastScannedAt ?? channel.healthCheckedAt,
    clockFormat
  );

  return (
    <div
      className={`rabtv-ltv-card-plate group relative flex flex-col justify-between w-full min-w-0 box-border ${radiusClass} ${
        isLowRam ? '' : 'backdrop-blur-sm'
      } border ${
        isPinned
          ? tokens.surfaceCardPinned
          : `${tokens.surfaceCard} ${tokens.borderHover}`
      } ${
        compact ? 'p-4' : 'p-4 sm:p-5'
      } hover:-translate-y-0.5 transition-all duration-200 text-center overflow-hidden`}
    >
      <div className="rabtv-ltv-card-9slice" aria-hidden="true" />
      {/* Clean Unclipped Top Bar: Live Status Left + Pin & Hide Actions Right */}
      <div className="relative flex items-center justify-between gap-1.5 mb-2 z-20 min-w-0">
        <div className="flex items-center gap-1 min-w-0 flex-wrap">
          <StatusBadge status={status} tokens={tokens} />
          <StreamStatusPill record={communityStatus} />
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onInspectChannel(channel)}
            aria-label={`Channel details for ${channel.displayTitle || channel.title}`}
            title="Channel Info, Region & Schedule"
            className={`flex ${
              largeButtons ? 'h-8 w-8' : 'h-6 w-6'
            } shrink-0 items-center justify-center rounded-full border text-[10px] font-black transition cursor-pointer focus:outline-none focus:ring-2 ${
              tokens.focusRing
            } ${tokens.pinIdle}`}
          >
            i
          </button>
          <button
            type="button"
            onClick={() => onTogglePin(channelId, channel.displayTitle || channel.title)}
            aria-label={
              isPinned
                ? `Unpin ${channel.title} from Favorites`
                : `Pin ${channel.title} to Favorites`
            }
            title={isPinned ? 'Unpin from Favorites' : 'Pin to Top Favorites'}
            className={`flex ${
              largeButtons ? 'h-8 w-8' : 'h-6 w-6'
            } shrink-0 items-center justify-center rounded-full border transition cursor-pointer focus:outline-none focus:ring-2 ${
              tokens.focusRing
            } ${isPinned ? tokens.pinActive : tokens.pinIdle}`}
          >
            <svg
              viewBox="0 0 24 24"
              fill={isPinned ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="w-3 h-3"
            >
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => onHideChannel(channelId, channel.title)}
            aria-label={`Hide ${channel.title}`}
            title="Hide channel from guide"
            className={`flex ${
              largeButtons ? 'h-8 w-8' : 'h-6 w-6'
            } shrink-0 items-center justify-center rounded-full border transition cursor-pointer focus:outline-none focus:ring-2 ${
              tokens.focusRing
            } ${tokens.pinIdle}`}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="w-2.5 h-2.5"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      </div>

      {/* Main Clickable Watch Card Link */}
      <Link
        to="/live-player"
        search={{
          url: safeStream,
          title: channel.title,
          logo: safeLogo,
          channelId,
        }}
        onClick={() => {
          bgAudio.pause();
          recordSportsFromTitle(channel.title, 2);
          recordWatchHistory({
            id: channelId,
            title: channel.title,
            posterPath: safeLogo,
            type: 'livetv',
          });
        }}
        className={`relative z-10 flex flex-col flex-1 justify-between min-w-0 focus:outline-none focus:ring-2 ${tokens.focusRing} rounded-2xl`}
      >
        {/* High-Contrast Logo Showcase Stage */}
        <div
          className={`relative w-full ${
            compact ? 'h-16 sm:h-20 p-2 mb-2' : 'h-24 sm:h-28 p-3 mb-2.5'
          } rounded-2xl border overflow-hidden flex items-center justify-center shadow-inner ${
            tokens.logoStage
          }`}
        >
          <div
            className="absolute inset-0 pointer-events-none opacity-70 group-hover:opacity-100 transition-opacity duration-300"
            style={{
              background:
                'radial-gradient(circle at center, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0.03) 48%, transparent 74%)',
            }}
          />

          {safeLogo && !logoFailed ? (
            <img
              src={safeLogo}
              alt={channel.title}
              loading="lazy"
              decoding="async"
              onError={() => setLogoFailed(true)}
              className="relative z-10 max-h-full max-w-full w-auto h-auto object-contain drop-shadow-[0_4px_12px_rgba(0,0,0,0.85)] transform group-hover:scale-105 transition-transform duration-300"
            />
          ) : (
            <div className="relative z-10 flex flex-col items-center justify-center gap-1 px-2">
              <span
                className={`text-[11px] font-black tracking-widest uppercase line-clamp-2 ${tokens.accentText}`}
              >
                {channel.title}
              </span>
            </div>
          )}
        </div>

        {/* Channel Info, Regional Market & Graceful Optional EPG Now-Playing */}
        <div className="flex flex-col flex-1 justify-between space-y-2 z-10 min-w-0">
          <div className="min-w-0 space-y-1">
            <h4
              className={`${
                compact ? 'text-xs' : 'text-xs sm:text-sm'
              } font-black text-white tracking-tight line-clamp-1`}
            >
              {channel.displayTitle || channel.title}
            </h4>
            {displayRegion && (
              <div className="flex items-center justify-center gap-1 flex-wrap">
                <span
                  className={`inline-block rounded-full border px-2 py-0.5 text-[9px] font-extrabold truncate max-w-full ${tokens.badge}`}
                >
                  📍 {displayRegion}
                </span>
                {channel.resolution && (
                  <span className="inline-block rounded-full border border-white/15 bg-black/75 px-1.5 py-0.5 text-[8.5px] font-black text-cyan-200">
                    {channel.resolution.split('x')[1]}p
                  </span>
                )}
              </div>
            )}
            {nowProg?.title && (
              <div className="rounded-lg bg-black/75 border border-emerald-500/30 px-2 py-1.5 text-left space-y-0.5">
                <p className="text-[9.5px] font-black text-emerald-300 truncate">
                  ● {nowProg.title}
                  {nowEpCode ? ` (${nowEpCode})` : ''}
                </p>
                {endsAtLabel && (
                  <p className="text-[8.5px] font-bold text-zinc-300 truncate tabular-nums">
                    {endsAtLabel}
                  </p>
                )}
                {nowProgressPct !== null && (
                  <div className="h-1 w-full rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="h-full bg-emerald-400"
                      style={{ width: `${nowProgressPct}%` }}
                    />
                  </div>
                )}
              </div>
            )}
            {!compact && (
              <p
                className={`text-[10px] sm:text-[11px] font-medium line-clamp-2 leading-snug ${tokens.subMutedText}`}
              >
                {description}
              </p>
            )}
            {scannedLabel && (
              <p
                title={`Verified at ${scannedLabel} — locked for 4 hours`}
                className="text-[9px] font-bold text-zinc-400 truncate"
              >
                🕒 {scannedLabel}
              </p>
            )}
          </div>

          <div
            className={`rabtv-ltv-btn w-full ${
              largeButtons
                ? 'py-2.5 text-xs'
                : compact
                  ? 'py-1.5 text-[10px]'
                  : 'py-2 text-[10.5px] sm:text-[11px]'
            } px-3 rounded-xl font-extrabold uppercase tracking-wider text-white flex items-center justify-center gap-1.5`}
          >
            <span
              className="rabtv-ltv-btn-bg"
              aria-hidden="true"
              style={{ backgroundImage: `url(${IMG_BTN_PLAY})` }}
            />
            <span className="rabtv-ltv-btn-scrim" aria-hidden="true" />
            <span className="relative z-10 inline-flex items-center gap-1 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
              <span>▶</span>
              <span>Watch</span>
            </span>
          </div>
        </div>
      </Link>

      {/* Active-Theme Bottom Laser Highlight */}
      {!glowOff && (
        <div
          className={`absolute inset-x-4 bottom-0 h-[2px] bg-gradient-to-r ${tokens.laserLine} opacity-75 group-hover:opacity-100 pointer-events-none`}
        />
      )}
    </div>
  );
});


/**
 * Isolated Custom Channels & M3U Playlist Manager Modal (uses uncontrolled refs
 * so Android WebView never flips typed characters on phones, tablets, or TVs).
 */

const TruTvGuideRow = memo(function TruTvGuideRow({
  channel,
  status,
  communityStatus,
  isPinned,
  lastScannedAt,
  clockFormat,
  epgTick,
  isLowRam,
  tokens,
  onTogglePin,
  onHideChannel,
  onInspectChannel,
}: {
  channel: LiveChannel;
  status: ExtendedHealthStatus;
  communityStatus?: StreamStatusRecord | null;
  isPinned: boolean;
  lastScannedAt?: number;
  clockFormat: '12h' | '24h';
  epgTick: number;
  isLowRam: boolean;
  tokens: LiveTvThemeTokens;
  onTogglePin: (channelId: string, channelTitle: string) => void;
  onHideChannel: (channelId: string, channelTitle: string) => void;
  onInspectChannel: (channel: LiveChannel) => void;
}) {
  const [logoFailed, setLogoFailed] = useState(false);
  const channelId = getChannelKey(channel);
  const safeStream = isSafeHttpUrl(channel.streamUrl || channel.url)
    ? (channel.streamUrl || channel.url).trim()
    : '';
  const safeLogo = isSafeHttpUrl(channel.logo) ? channel.logo!.trim() : '';
  const guide = useMemo(
    () => getChannelNowNext(channel, epgTick || Date.now()),
    [channel, epgTick]
  );
  const nowProg = guide.now;
  const nextProg = guide.next;
  const progressPct = nowProg && nowProg.endMs > nowProg.startMs ? nowProg.progressPct : null;
  const nowEpCode = formatEpisodeCode(nowProg);
  const nextEpCode = formatEpisodeCode(nextProg);
  const nowRangeStr = formatGuideTimeRange(nowProg, clockFormat);
  const endsAtStr = formatEndsAtLabel(nowProg, clockFormat);
  const nextRangeStr = formatGuideTimeRange(nextProg, clockFormat);
  const scannedLabel = formatExactScanTimestamp(
    lastScannedAt ?? channel.lastScannedAt ?? channel.healthCheckedAt,
    clockFormat
  );

  return (
    <div
      className={`rabtv-epg-row ${
        isLowRam
          ? 'rabtv-epg-row--lowram p-3 sm:p-3.5 pl-4'
          : 'rabtv-epg-row--rich py-3.5 sm:py-4 pr-4 sm:pr-6 pl-7 sm:pl-10'
      } rounded-2xl border flex flex-col lg:flex-row lg:items-center gap-3 ${
        isPinned ? tokens.surfaceCardPinned : tokens.borderHover
      }`}
    >
      {!isLowRam && (
        <>
          <div
            className="rabtv-epg-row-art"
            aria-hidden="true"
            style={{ backgroundImage: `url(${IMG_LIVETV_GUIDE_ROW})` }}
          />
          <div className="rabtv-epg-row-scrim" aria-hidden="true" />
        </>
      )}

      {/* Column 1: Channel Identity, Logo & Regional Market */}
      <div className="relative z-10 flex items-center gap-3 lg:w-[310px] shrink-0 min-w-0">
        <div className="relative h-14 w-16 sm:h-16 sm:w-20 shrink-0 rounded-xl border border-white/12 bg-black/85 p-1.5 flex items-center justify-center overflow-hidden">
          {safeLogo && !logoFailed ? (
            <img
              src={safeLogo}
              alt={channel.displayTitle || channel.title}
              loading="lazy"
              decoding="async"
              onError={() => setLogoFailed(true)}
              className="max-h-full max-w-full object-contain"
            />
          ) : (
            <span className={`text-[10px] font-black text-center uppercase leading-tight ${tokens.accentText}`}>
              {channel.name.slice(0, 12)}
            </span>
          )}
          {channel.channelNumber !== undefined && (
            <span className="absolute top-0.5 left-0.5 rounded bg-black/85 px-1 text-[8.5px] font-mono font-black text-zinc-300">
              {channel.channelNumber}
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1 text-left">
          <div className="flex items-center gap-1.5 flex-wrap">
            <StatusBadge status={status} tokens={tokens} />
            <StreamStatusPill record={communityStatus} />
            {channel.resolution && (
              <span className="rounded bg-black/80 border border-white/15 px-1.5 py-0.5 text-[8.5px] font-black text-cyan-200">
                {channel.resolution.split('x')[1]}p
              </span>
            )}
          </div>
          <h4 className="text-xs sm:text-sm font-black text-white truncate">
            {channel.displayTitle || channel.title}
          </h4>
          <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
            {channel.region?.marketLabel && (
              <span className={`font-extrabold ${tokens.accentText}`}>
                📍 {channel.region.marketLabel}
              </span>
            )}
            {channel.region?.timezone && (
              <span className={tokens.subMutedText}>• {channel.region.timezone}</span>
            )}
            <span className={tokens.subMutedText}>• {channel.category}</span>
          </div>
          {scannedLabel && (
            <p
              title={`Last verified ${scannedLabel} (re-verifies exactly 4h later)`}
              className="text-[9.5px] font-bold text-zinc-400 truncate"
            >
              🕒 Scanned {scannedLabel}
            </p>
          )}
        </div>
      </div>

      {/* Column 2: Regional Positioning + Optional Now / Up-Next Program Timeline (Missing fields omitted cleanly!) */}
      <div className="relative z-10 flex-1 min-w-0 space-y-2 text-left">
        {nowProg?.title ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <div className="rounded-xl border border-emerald-500/35 bg-black/75 px-3 py-2 space-y-1 min-w-0">
              <div className="flex items-center justify-between gap-2 text-[9.5px] font-black uppercase tracking-wider text-emerald-300">
                <span className="truncate">
                  ● On Now{nowRangeStr ? ` • ${nowRangeStr}` : ''}
                </span>
                {endsAtStr && (
                  <span className="text-zinc-200 shrink-0 tabular-nums">{endsAtStr}</span>
                )}
              </div>
              <p className="text-xs font-black text-white truncate">
                {nowProg.title}
                {nowEpCode ? ` (${nowEpCode})` : ''}
              </p>
              {nowProg.episodeTitle && (
                <p className="text-[10.5px] font-semibold text-zinc-300 truncate">
                  {nowProg.episodeTitle}
                </p>
              )}
              {nowProg.synopsis && (
                <p className="text-[10px] text-zinc-400 line-clamp-1">{nowProg.synopsis}</p>
              )}
              {progressPct !== null && (
                <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              )}
            </div>

            {nextProg?.title && (
              <div className="rounded-xl border border-white/12 bg-black/60 px-3 py-2 space-y-1 min-w-0">
                <div className="flex items-center justify-between gap-2 text-[9.5px] font-black uppercase tracking-wider text-zinc-400">
                  <span className="truncate">
                    Up Next{nextRangeStr ? ` • ${nextRangeStr}` : ''}
                  </span>
                  {nextEpCode && <span className="shrink-0">{nextEpCode}</span>}
                </div>
                <p className="text-xs font-bold text-zinc-100 truncate">{nextProg.title}</p>
                {nextProg.episodeTitle && (
                  <p className="text-[10px] text-zinc-400 truncate">{nextProg.episodeTitle}</p>
                )}
              </div>
            )}
          </div>
        ) : (
          <p className={`text-[11px] sm:text-xs leading-relaxed line-clamp-2 ${tokens.mutedText}`}>
            {channel.description}
          </p>
        )}
      </div>

      {/* Column 3: Direct Tune-In & Quick Controls */}
      <div className="relative z-10 flex items-center gap-1.5 shrink-0 justify-end">
        <button
          type="button"
          onClick={() => onInspectChannel(channel)}
          title="Channel Regional Info & Mirrors"
          className={`h-9 px-2.5 rounded-xl border text-[11px] font-extrabold cursor-pointer ${tokens.btnIdle}`}
        >
          ℹ️ Info
        </button>
        <button
          type="button"
          onClick={() => onTogglePin(channelId, channel.displayTitle || channel.title)}
          title={isPinned ? 'Unpin Favorite' : 'Pin Favorite'}
          className={`h-9 w-9 rounded-xl border flex items-center justify-center text-xs cursor-pointer ${
            isPinned ? tokens.pinActive : tokens.pinIdle
          }`}
        >
          {isPinned ? '★' : '☆'}
        </button>
        <Link
          to="/live-player"
          search={{
            url: safeStream,
            title: channel.displayTitle || channel.title,
            logo: safeLogo,
            channelId,
          }}
          onClick={() => {
            bgAudio.pause();
            recordSportsFromTitle(channel.title, 2);
            recordWatchHistory({
              id: channelId,
              title: channel.displayTitle || channel.title,
              posterPath: safeLogo,
              type: 'livetv',
            });
          }}
          className="rabtv-ltv-btn h-9 px-4 rounded-xl text-xs font-black uppercase tracking-wider text-white inline-flex items-center justify-center gap-1.5"
        >
          <span
            className="rabtv-ltv-btn-bg"
            aria-hidden="true"
            style={{ backgroundImage: `url(${IMG_BTN_PLAY})` }}
          />
          <span className="rabtv-ltv-btn-scrim" aria-hidden="true" />
          <span className="relative z-10">▶ Tune</span>
        </Link>
        <button
          type="button"
          onClick={() => onHideChannel(channelId, channel.displayTitle || channel.title)}
          title="Hide channel"
          aria-label={`Hide ${channel.displayTitle || channel.title}`}
          className={`h-9 w-8 rounded-xl border text-[11px] font-bold cursor-pointer ${tokens.pinIdle}`}
        >
          ✕
        </button>
      </div>
    </div>
  );
});

const ChannelDetailModal = memo(function ChannelDetailModal({
  channel,
  status,
  isPinned,
  lastScannedAt,
  clockFormat,
  tokens,
  onClose,
  onTogglePin,
}: {
  channel: LiveChannel | null;
  status: ExtendedHealthStatus;
  isPinned: boolean;
  lastScannedAt?: number;
  clockFormat: '12h' | '24h';
  tokens: LiveTvThemeTokens;
  onClose: () => void;
  onTogglePin: (channelId: string, channelTitle: string) => void;
}) {
  useEffect(() => {
    if (!channel) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [channel, onClose]);

  if (!channel) return null;

  const rich = getChannelRichMeta(channel.name || channel.title, channel);
  const backups = getBackupStreamsForChannel(channel.channelId);
  const channelId = getChannelKey(channel);
  const safeStream = isSafeHttpUrl(channel.streamUrl || channel.url)
    ? (channel.streamUrl || channel.url).trim()
    : '';
  const safeLogo = isSafeHttpUrl(channel.logo) ? channel.logo!.trim() : '';

  return (
    <div
      className="rabtv-vidsrc-protected fixed inset-0 z-50 flex items-center justify-center bg-black/84 p-3 sm:p-5 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-lg max-h-[88dvh] overflow-y-auto scrollbar-none rounded-3xl border p-5 space-y-4 ${tokens.surfacePanel}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {safeLogo && (
              <div className="h-14 w-16 shrink-0 rounded-xl border border-white/15 bg-black/85 p-1.5 flex items-center justify-center">
                <img src={safeLogo} alt={rich.displayTitle} className="max-h-full max-w-full object-contain" />
              </div>
            )}
            <div className="min-w-0 text-left">
              <h3 className="text-base sm:text-lg font-black text-white leading-tight">
                {rich.displayTitle}
              </h3>
              <div className="flex items-center gap-1.5 flex-wrap mt-1">
                <StatusBadge status={status} tokens={tokens} />
                <span className={`rounded-full border px-2 py-0.5 text-[9.5px] font-extrabold ${tokens.badge}`}>
                  {rich.categoryIcon} {rich.category}
                </span>
                <span className="rounded-full border border-white/15 bg-black/70 px-2 py-0.5 text-[9.5px] font-bold text-zinc-200">
                  {rich.contentRating}
                </span>
                {channel.resolution && (
                  <span className="rounded-full border border-cyan-400/40 bg-cyan-950/75 px-2 py-0.5 text-[9.5px] font-black text-cyan-200">
                    {channel.resolution}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close channel info"
            className={`h-8 w-8 shrink-0 rounded-full border text-xs font-bold cursor-pointer ${tokens.btnSecondary}`}
          >
            ✕
          </button>
        </div>

        <p className={`text-xs sm:text-sm leading-relaxed text-left ${tokens.mutedText}`}>
          {rich.description}
        </p>

        {(() => {
          const ts = lastScannedAt ?? channel.lastScannedAt ?? channel.healthCheckedAt;
          const exactScanned = formatExactScanTimestamp(ts, clockFormat);
          const nextDue = ts ? formatExactScanTimestamp(ts + CLIENT_SCAN_COOLDOWN_MS, clockFormat) : null;
          if (!exactScanned) return null;
          return (
            <div className="rounded-2xl border border-cyan-500/30 bg-black/70 px-3 py-2 text-left text-[11px] space-y-0.5">
              <p className="font-extrabold text-cyan-200">
                🕒 Last Scanned: {exactScanned}
              </p>
              {nextDue && (
                <p className="text-[10px] text-zinc-400">
                  🔒 Locked for 4 hours • Next verification due: {nextDue}
                </p>
              )}
            </div>
          );
        })()}

        {rich.region && (
          <div className="rounded-2xl border border-white/12 bg-black/65 p-3 space-y-1 text-left text-xs">
            <p className={`font-black uppercase tracking-wider text-[10px] ${tokens.accentText}`}>
              📍 Regional Broadcast Profile
            </p>
            <p className="text-zinc-200 font-bold">
              {rich.region.marketLabel} • {rich.region.country} ({rich.region.timezone})
            </p>
            <p className="text-[11px] text-zinc-400">{rich.region.localFlavor}</p>
            {rich.region.sportsFocus && (
              <p className="text-[11px] text-emerald-300 font-semibold">
                🏆 Local Sports: {rich.region.sportsFocus}
              </p>
            )}
          </div>
        )}

        {(() => {
          const guide = getChannelNowNext(channel, Date.now());
          if (!guide.now && guide.upcoming.length === 0) return null;
          return (
            <div className="space-y-2 text-left">
              {guide.now?.title && (
                <div className="rounded-2xl border border-emerald-400/40 bg-emerald-950/25 p-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-black uppercase tracking-wider text-emerald-300">
                    <span>
                      ● On Now {formatGuideTimeRange(guide.now, clockFormat) ? `• ${formatGuideTimeRange(guide.now, clockFormat)}` : ''}
                    </span>
                    {formatEndsAtLabel(guide.now, clockFormat) && (
                      <span className="text-zinc-200 tabular-nums">
                        {formatEndsAtLabel(guide.now, clockFormat)}
                      </span>
                    )}
                  </div>
                  <p className="font-black text-white text-sm">{guide.now.title}</p>
                  {guide.now.episodeTitle && (
                    <p className="text-zinc-200 text-[11px] font-semibold">{guide.now.episodeTitle}</p>
                  )}
                  {guide.now.synopsis && (
                    <p className="text-zinc-300 text-[11px] leading-snug">{guide.now.synopsis}</p>
                  )}
                  {guide.now.endMs > guide.now.startMs && (
                    <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                      <div
                        className="h-full bg-emerald-400"
                        style={{ width: `${guide.now.progressPct}%` }}
                      />
                    </div>
                  )}
                </div>
              )}

              {guide.upcoming.length > 0 && (
                <div className="rounded-2xl border border-white/12 bg-black/65 p-3 space-y-1.5 text-xs">
                  <p className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
                    📅 Upcoming Schedule
                  </p>
                  <div className="space-y-1">
                    {guide.upcoming.slice(0, 5).map((slot, idx) => (
                      <div
                        key={`${slot.startMs}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="font-bold text-white truncate">{slot.title}</span>
                        <span className="text-[10px] font-mono text-zinc-400 shrink-0 tabular-nums">
                          {formatGuideTimeRange(slot, clockFormat) || ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {backups.length > 0 && (
          <div className="space-y-1.5 text-left">
            <p className={`text-[10px] font-black uppercase tracking-wider ${tokens.subMutedText}`}>
              🔄 Other Verified Regional Editions ({backups.length})
            </p>
            <div className="flex flex-wrap gap-1.5">
              {backups.slice(0, 6).map((alt) => (
                <Link
                  key={alt.channelId}
                  to="/live-player"
                  search={{
                    url: alt.streamUrl || alt.url,
                    title: alt.displayTitle || alt.title,
                    logo: alt.logo || '',
                    channelId: alt.channelId,
                  }}
                  onClick={() => {
                    bgAudio.pause();
                    onClose();
                  }}
                  className={`rounded-xl border px-2.5 py-1 text-[10.5px] font-bold transition ${tokens.btnSecondary}`}
                >
                  ▶ {alt.region?.marketLabel || alt.displayTitle}
                </Link>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 pt-2 border-t border-white/10">
          <Link
            to="/live-player"
            search={{
              url: safeStream,
              title: rich.displayTitle,
              logo: safeLogo,
              channelId,
            }}
            onClick={() => {
              bgAudio.pause();
              recordWatchHistory({
                id: channelId,
                title: rich.displayTitle,
                posterPath: safeLogo,
                type: 'livetv',
              });
              onClose();
            }}
            className={`flex-1 py-2.5 rounded-xl text-center text-xs font-black uppercase tracking-wider ${tokens.btnActive}`}
          >
            ▶ Watch Live Now
          </Link>
          <button
            type="button"
            onClick={() => onTogglePin(channelId, rich.displayTitle)}
            className={`px-4 py-2.5 rounded-xl border text-xs font-extrabold cursor-pointer ${
              isPinned ? tokens.btnPinned : tokens.btnSecondary
            }`}
          >
            {isPinned ? '★ Pinned' : '☆ Pin'}
          </button>
        </div>
      </div>
    </div>
  );
});

const CustomChannelManagerModal = memo(function CustomChannelManagerModal({
  isOpen,
  tokens,
  onClose,
  onChanged,
}: {
  isOpen: boolean;
  tokens: LiveTvThemeTokens;
  onClose: () => void;
  onChanged: (toastMsg: string) => void;
}) {
  const [tab, setTab] = useState<'single' | 'm3u'>('single');
  const [customList, setCustomList] = useState<LiveFeedService[]>(() =>
    getCustomLiveChannels()
  );
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(
    null
  );

  const nameRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const groupRef = useRef<HTMLInputElement>(null);
  const logoRef = useRef<HTMLInputElement>(null);
  const m3uTextRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setCustomList(getCustomLiveChannels());
    setFeedback(null);

    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleAddSingle = (e: React.FormEvent) => {
    e.preventDefault();
    const res = addCustomLiveChannel({
      name: nameRef.current?.value || '',
      url: urlRef.current?.value || '',
      groupTitle: groupRef.current?.value || 'Custom',
      logo: logoRef.current?.value || undefined,
    });
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error || 'Could not add channel.' });
      return;
    }
    if (nameRef.current) nameRef.current.value = '';
    if (urlRef.current) urlRef.current.value = '';
    if (groupRef.current) groupRef.current.value = '';
    if (logoRef.current) logoRef.current.value = '';
    setCustomList(getCustomLiveChannels());
    setFeedback({ ok: true, text: `✓ Added "${res.channel?.name}" to Live TV!` });
    onChanged(`✓ Added custom channel "${res.channel?.name}"`);
  };

  const handleImportM3uText = () => {
    const raw = m3uTextRef.current?.value || '';
    const res = importM3uPlaylist(raw);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error || 'Import failed.' });
      return;
    }
    if (m3uTextRef.current) m3uTextRef.current.value = '';
    setCustomList(getCustomLiveChannels());
    const msg = `✓ Imported ${res.added} channel${res.added === 1 ? '' : 's'}${
      res.skipped ? ` • ${res.skipped} skipped` : ''
    }${res.blocked ? ` • ${res.blocked} unsafe blocked` : ''}`;
    setFeedback({ ok: true, text: msg });
    onChanged(msg);
  };

  const handleImportM3uFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const res = importM3uPlaylist(text);
      if (!res.ok) {
        setFeedback({ ok: false, text: res.error || 'Could not parse M3U file.' });
        return;
      }
      setCustomList(getCustomLiveChannels());
      const msg = `✓ Loaded ${res.added} from ${file.name}${
        res.blocked ? ` (${res.blocked} unsafe blocked)` : ''
      }`;
      setFeedback({ ok: true, text: msg });
      onChanged(msg);
    } catch {
      setFeedback({ ok: false, text: 'Could not read selected file.' });
    }
  };

  const handleExportCustom = () => {
    const m3u = exportChannelsAsM3u('custom');
    const blob = new Blob([m3u], { type: 'audio/x-mpegurl' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rabbittv_custom_channels_${new Date().toISOString().slice(0, 10)}.m3u`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback({ ok: true, text: '💾 Exported custom channels M3U backup!' });
  };

  const handleDeleteCustom = (chId: string, chName: string) => {
    if (removeCustomLiveChannel(chId)) {
      setCustomList(getCustomLiveChannels());
      onChanged(`Removed custom channel "${chName}"`);
    }
  };

  return (
    <div
      className="rabtv-vidsrc-protected fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-3 sm:p-5 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-lg max-h-[88dvh] overflow-y-auto scrollbar-none rounded-3xl border p-4 sm:p-6 space-y-4 ${tokens.surfacePanel}`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-black text-white truncate">
              📡 Custom Channels & M3U Manager
            </h3>
            <p className={`text-[11px] ${tokens.subMutedText}`}>
              Add your own HLS streams or import a safe #EXTM3U playlist
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Custom Channels Manager"
            className={`h-8 w-8 shrink-0 rounded-full border text-xs font-bold flex items-center justify-center cursor-pointer ${tokens.btnSecondary}`}
          >
            ✕
          </button>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setTab('single')}
            className={`rounded-xl border py-2 text-xs font-extrabold transition cursor-pointer ${
              tab === 'single'
                ? `${tokens.btnActive} border-transparent`
                : tokens.btnIdle
            }`}
          >
            + Add Single Stream
          </button>
          <button
            type="button"
            onClick={() => setTab('m3u')}
            className={`rounded-xl border py-2 text-xs font-extrabold transition cursor-pointer ${
              tab === 'm3u'
                ? `${tokens.btnActive} border-transparent`
                : tokens.btnIdle
            }`}
          >
            📄 Import / Export M3U
          </button>
        </div>

        {feedback && (
          <div
            className={`rounded-xl border px-3 py-2 text-xs font-bold text-center ${
              feedback.ok
                ? 'bg-emerald-950/80 border-emerald-400/45 text-emerald-200'
                : 'bg-red-950/80 border-red-400/45 text-red-200'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {tab === 'single' ? (
          <form onSubmit={handleAddSingle} className="space-y-2.5">
            <input
              ref={nameRef}
              type="text"
              dir="ltr"
              maxLength={50}
              autoComplete="off"
              placeholder="Channel Name (e.g. Local Sports HD)"
              style={{ direction: 'ltr', unicodeBidi: 'plaintext', textAlign: 'left' }}
              className={`w-full h-10 rounded-xl border px-3 text-xs font-bold focus:outline-none ${tokens.inputClass}`}
            />
            <input
              ref={urlRef}
              type="url"
              dir="ltr"
              autoComplete="off"
              placeholder="Stream URL (https://.../stream.m3u8)"
              style={{ direction: 'ltr', unicodeBidi: 'plaintext', textAlign: 'left' }}
              className={`w-full h-10 rounded-xl border px-3 text-xs font-bold focus:outline-none ${tokens.inputClass}`}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                ref={groupRef}
                type="text"
                dir="ltr"
                maxLength={25}
                autoComplete="off"
                placeholder="Region / Group (default: Custom)"
                style={{ direction: 'ltr', unicodeBidi: 'plaintext', textAlign: 'left' }}
                className={`w-full h-10 rounded-xl border px-3 text-xs font-bold focus:outline-none ${tokens.inputClass}`}
              />
              <input
                ref={logoRef}
                type="url"
                dir="ltr"
                autoComplete="off"
                placeholder="Optional Logo URL (https://...)"
                style={{ direction: 'ltr', unicodeBidi: 'plaintext', textAlign: 'left' }}
                className={`w-full h-10 rounded-xl border px-3 text-xs font-bold focus:outline-none ${tokens.inputClass}`}
              />
            </div>
            <button
              type="submit"
              className={`w-full h-10 rounded-xl text-xs font-extrabold uppercase tracking-wider cursor-pointer transition ${tokens.btnActive}`}
            >
              + Save Custom Channel
            </button>
          </form>
        ) : (
          <div className="space-y-2.5">
            <textarea
              ref={m3uTextRef}
              dir="ltr"
              rows={4}
              placeholder={'#EXTM3U\n#EXTINF:-1 group-title="Custom",My Channel\nhttps://example.com/live.m3u8'}
              style={{ direction: 'ltr', unicodeBidi: 'plaintext', textAlign: 'left' }}
              className={`w-full rounded-xl border p-3 text-xs font-mono focus:outline-none ${tokens.inputClass}`}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleImportM3uText}
                className={`h-10 rounded-xl text-xs font-extrabold cursor-pointer transition ${tokens.btnActive}`}
              >
                📥 Import Pasted M3U
              </button>
              <label
                className={`h-10 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition ${tokens.btnSecondary}`}
              >
                <span>📂 Load .m3u File</span>
                <input
                  type="file"
                  accept=".m3u,.m3u8,text/plain"
                  onChange={(e) => void handleImportM3uFile(e)}
                  className="hidden"
                />
              </label>
            </div>
            {customList.length > 0 && (
              <button
                type="button"
                onClick={handleExportCustom}
                className={`w-full h-9 rounded-xl border text-[11px] font-bold cursor-pointer transition ${tokens.btnIdle}`}
              >
                💾 Export My Custom Channels ({customList.length}) as .m3u
              </button>
            )}
          </div>
        )}

        {/* Saved Custom Channels List */}
        {customList.length > 0 && (
          <div className={`pt-3 border-t space-y-2 ${tokens.dividerBorder}`}>
            <span
              className={`block text-[10px] font-extrabold uppercase tracking-wider ${tokens.subMutedText}`}
            >
              Your Custom Channels ({customList.length}/50)
            </span>
            <div className="space-y-1.5 max-h-44 overflow-y-auto scrollbar-none pr-0.5">
              {customList.map((ch) => (
                <div
                  key={ch.channelId}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${tokens.surfaceCard}`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-white truncate">
                      {ch.name}
                    </p>
                    <p className={`text-[10px] truncate ${tokens.subMutedText}`}>
                      {ch.groupTitle} • {ch.url}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteCustom(ch.channelId, ch.name)}
                    aria-label={`Delete ${ch.name}`}
                    className="h-7 w-7 shrink-0 rounded-lg bg-red-950/75 hover:bg-red-700 border border-red-500/40 text-red-200 hover:text-white text-xs font-bold cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
});


/**
 * Scrollable Multi-Language Selector for Live TV:
 * - Offers every major & regional world language (80+ languages)
 * - Supports single-language OR multilingual multi-select (e.g. French + Spanish)
 * - Respects & syncs with the user's global language setting
 * - Includes a 1-tap Reset button back to All Languages
 */
const LiveLanguageDropdown = memo(function LiveLanguageDropdown({
  selectedLanguages,
  onChangeLanguages,
  onResetLanguages,
  tokens,
  isSyncingLangs,
}: {
  selectedLanguages: string[];
  onChangeLanguages: (codes: string[]) => void;
  onResetLanguages: () => void;
  tokens: LiveTvThemeTokens;
  isSyncingLangs: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [langFilter, setLangFilter] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  const filteredLanguages = useMemo(() => {
    const q = langFilter.trim().toLowerCase();
    if (!q) return LIVE_TV_LANGUAGES;
    return LIVE_TV_LANGUAGES.filter(
      (l) =>
        l.label.toLowerCase().includes(q) ||
        (l.nativeLabel || '').toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q)
    );
  }, [langFilter]);

  const selectedSet = useMemo(() => new Set(selectedLanguages), [selectedLanguages]);

  const summaryLabel = useMemo(() => {
    if (selectedLanguages.length === 0) return '🌐 All Languages';
    const labels = selectedLanguages
      .map((code) => LIVE_TV_LANGUAGES.find((l) => l.code === code)?.label || code.toUpperCase());
    if (labels.length === 1) return `🌐 ${labels[0]}`;
    if (labels.length === 2) return `🌐 ${labels[0]} + ${labels[1]}`;
    return `🌐 ${labels[0]} +${labels.length - 1} more`;
  }, [selectedLanguages]);

  const toggleLanguage = (code: string) => {
    if (selectedSet.has(code)) {
      onChangeLanguages(selectedLanguages.filter((c) => c !== code));
    } else {
      onChangeLanguages([...selectedLanguages, code]);
    }
  };

  return (
    <div ref={wrapRef} className="relative w-full sm:w-auto sm:min-w-[190px]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Filter Live TV by Language"
        className="rabtv-ltv-dd-shell w-full h-10 rounded-xl flex items-center justify-between cursor-pointer text-left"
      >
        <div
          className="rabtv-ltv-dd-bg"
          aria-hidden="true"
          style={{ backgroundImage: `url(${IMG_DROPDOWN_TRIGGER})` }}
        />
        <span className="relative z-10 pl-6 pr-12 text-xs font-extrabold text-white truncate drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
          {isSyncingLangs ? '🌐 Loading Feeds...' : summaryLabel}
        </span>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-[83.8%] top-1/2 -translate-x-1/2 -translate-y-1/2 z-10 text-xs font-black text-cyan-300"
        >
          {open ? '▴' : '▾'}
        </span>
      </button>

      {open && (
        <div
          className={`rabtv-vidsrc-protected absolute left-0 right-0 sm:right-auto sm:w-72 mt-2 z-50 rounded-2xl border-2 bg-zinc-950/98 backdrop-blur-xl shadow-[0_18px_48px_rgba(0,0,0,0.95)] p-3 space-y-2.5 ${tokens.dividerBorder}`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-white">
              🌐 Languages (Multi-Select)
            </span>
            <button
              type="button"
              onClick={() => {
                onResetLanguages();
                setLangFilter('');
                if (searchRef.current) searchRef.current.value = '';
              }}
              className="rounded-lg bg-red-950/85 hover:bg-red-700 border border-red-400/50 px-2.5 py-1 text-[10px] font-extrabold text-red-100 cursor-pointer shrink-0"
            >
              ↺ Reset All
            </button>
          </div>

          <p className="text-[10px] text-zinc-400 leading-snug">
            Pick 1 language or check multiple for multilingual channels. Reset shows all languages.
          </p>

          <input
            ref={searchRef}
            type="search"
            dir="ltr"
            autoComplete="off"
            spellCheck={false}
            defaultValue=""
            onInput={(e) => setLangFilter((e.target as HTMLInputElement).value)}
            placeholder="Search 80+ languages..."
            style={{ direction: 'ltr', unicodeBidi: 'plaintext', textAlign: 'left' }}
            className={`w-full h-8 rounded-xl border px-3 text-xs font-bold focus:outline-none ${tokens.inputClass}`}
          />

          <div className="max-h-60 overflow-y-auto space-y-1 pr-1">
            <button
              type="button"
              onClick={() => {
                onResetLanguages();
                setOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-extrabold cursor-pointer transition ${
                selectedLanguages.length === 0
                  ? `${tokens.btnActive} border-transparent`
                  : 'bg-black/65 border-white/10 text-zinc-200 hover:bg-white/10'
              }`}
            >
              <span>🌍 All Languages (Unfiltered)</span>
              {selectedLanguages.length === 0 && <span>✓</span>}
            </button>

            {filteredLanguages.map((lang) => {
              const checked = selectedSet.has(lang.code);
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => toggleLanguage(lang.code)}
                  className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-left text-xs font-bold cursor-pointer transition ${
                    checked
                      ? `${tokens.btnPinned}`
                      : 'bg-black/55 border-white/10 text-zinc-200 hover:bg-white/10'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-white">{lang.label}</span>
                    {lang.nativeLabel && lang.nativeLabel !== lang.label && (
                      <span className="block text-[10px] text-zinc-400 truncate">
                        {lang.nativeLabel}
                      </span>
                    )}
                  </div>
                  <span
                    className={`h-4 w-4 shrink-0 rounded border flex items-center justify-center text-[10px] font-black ${
                      checked
                        ? 'bg-emerald-500 border-emerald-300 text-black'
                        : 'border-white/30 bg-black/60 text-transparent'
                    }`}
                  >
                    ✓
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setOpen(false)}
            className={`w-full py-2 rounded-xl text-xs font-extrabold cursor-pointer ${tokens.btnActive}`}
          >
            Done {selectedLanguages.length > 0 ? `(${selectedLanguages.length} Selected)` : '(All)'}
          </button>
        </div>
      )}
    </div>
  );
});

function LiveTvComponent() {
  const navigate = useNavigate();
  const routeSearch = Route.useSearch();
  const [activeMode, setActiveMode] = useState<'channels' | 'sports' | 'predictions'>(() =>
    routeSearch.view === 'sports'
      ? 'sports'
      : routeSearch.view === 'predictions'
        ? 'predictions'
        : 'channels'
  );
  const [arenaJumpMatchId, setArenaJumpMatchId] = useState<string | undefined>(
    () => routeSearch.matchId
  );
  const [arenaJumpSport, setArenaJumpSport] = useState<LiveSportCategoryId>(() =>
    normalizeSportCategoryId(routeSearch.sport)
  );
  const initialSport: LiveSportCategoryId = useMemo(
    () => arenaJumpSport || normalizeSportCategoryId(routeSearch.sport),
    [arenaJumpSport, routeSearch.sport]
  );

  useEffect(() => {
    if (
      routeSearch.view === 'sports' ||
      routeSearch.view === 'channels' ||
      routeSearch.view === 'predictions'
    ) {
      setActiveMode(routeSearch.view);
    }
    if (routeSearch.matchId) setArenaJumpMatchId(routeSearch.matchId);
    if (routeSearch.sport) setArenaJumpSport(normalizeSportCategoryId(routeSearch.sport));
  }, [routeSearch.view, routeSearch.matchId, routeSearch.sport]);

  const handleOpenPredictedMatchInArena = useCallback((match: LiveSportMatch) => {
    setArenaJumpSport(normalizeSportCategoryId(match.category));
    setArenaJumpMatchId(match.id);
    setActiveMode('sports');
  }, []);

  const handlePlayPublicSportM3u8 = useCallback(
    (ch: PublicSportsM3uChannel) => {
      bgAudio.pause();
      if (ch.sportTag !== 'all') {
        recordSportWatch(ch.sportTag, 2.5, ch.name);
      } else {
        recordSportsFromTitle(ch.name, 2);
      }
      recordWatchHistory({
        id: ch.id,
        title: ch.name,
        posterPath: ch.logo || '',
        type: 'livetv',
      });
      navigate({
        to: '/live-player',
        search: {
          url: ch.url,
          title: ch.name,
          logo: ch.logo || '',
          channelId: ch.id,
        },
      });
    },
    [navigate]
  );

  const [categories, setCategories] = useState<string[]>(['All']);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  const [dynamicStatus, setDynamicStatus] = useState<DynamicScrapeStatus>(() =>
    getDynamicScrapeStatus()
  );
  const [streamStatusMap, setStreamStatusMap] = useState<StreamStatusMap>({});

  const genreOptions = useMemo(() => {
    const base = Object.keys(channelCategories);
    const dynamicExtras = [
      'Movies',
      'Sports',
      'News',
      'Entertainment',
      'Kids & Family',
      'Comedy',
      'Crime & Mystery',
      'Documentary',
      'Music',
      'Classic TV',
      'Lifestyle & Food',
      'Gaming & Anime',
      'Pluto TV',
      'Plex TV',
      'Samsung TV Plus',
      'Tubi TV',
      'Roku TV',
    ];
    return Array.from(new Set(['All Genres', ...base, ...dynamicExtras]));
  }, []);
  const [selectedGenre, setSelectedGenre] = useState<string>('All Genres');
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>(() =>
    getSelectedLiveLanguages()
  );
  const [syncingLangFeeds, setSyncingLangFeeds] = useState<boolean>(false);
  const [statusFilter, setStatusFilter] = useState<HealthFilterOption>('all');
  const [sortBy, setSortBy] = useState<LiveSortOption>('status');
  const [density, setDensity] = useState<LiveDensityOption>('guide');
  const [pinnedOnly, setPinnedOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchResetNonce, setSearchResetNonce] = useState<number>(0);
  const [inspectedChannel, setInspectedChannel] = useState<LiveChannel | null>(null);
  const [verifiedMeta, setVerifiedMeta] = useState(() => getVerifiedCatalogMeta());
  const [clockFormat, setClockFormatState] = useState<'12h' | '24h'>(() => getClockFormat());

  // Synchronous Frame-0 hydration from cached verified pool (eliminates spinner lag!)
  const [rawChannels, setRawChannels] = useState<LiveChannel[]>(() =>
    getVerifiedPlayableChannels({
      respectKidsMode: true,
      includeCheckingWhenUnverified: true,
    })
  );
  const [healthMap, setHealthMap] = useState<Record<string, ExtendedHealthStatus>>({});
  const [scanTimeMap, setScanTimeMap] = useState<Record<string, number>>({});
  const [epgTick, setEpgTick] = useState<number>(() => Date.now());
  const isProbingRef = useRef<boolean>(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() =>
    getFavoriteChannelIds()
  );
  const [hiddenCount, setHiddenCount] = useState<number>(
    () => getHiddenLiveChannelIds().length
  );
  const [customModalOpen, setCustomModalOpen] = useState<boolean>(false);
  const [catalogRevision, setCatalogRevision] = useState<number>(0);
  const [pinToast, setPinToast] = useState<string | null>(null);

  const [loading, setLoading] = useState<boolean>(() => rawChannels.length === 0);
  const [hydratingCatalog, setHydratingCatalog] = useState<boolean>(() => rawChannels.length === 0);
  const [probing, setProbing] = useState<boolean>(false);
  const [probeProgress, setProbeProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });

  const [currentPage, setCurrentPage] = useState<number>(1);

  // Live settings wired from settings.ts
  const [appTheme, setAppTheme] = useState<AppTheme>(() => getSavedTheme());
  const [posterShape, setPosterShapeState] = useState<PosterShape>(() =>
    getPosterShape()
  );
  const [largeButtons, setLargeButtons] = useState<boolean>(() =>
    getLargeButtons()
  );
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    getReducedMotion()
  );
  const [glowOff, setGlowOff] = useState<boolean>(
    () => getGlowIntensity() === 'off'
  );
  const [isLowRam, setIsLowRam] = useState<boolean>(
    () => getHardwareLimits().effectiveMode === 'low'
  );
  const [channelsPerPage, setChannelsPerPage] = useState<number>(
    () => getHardwareLimits().liveChannelsPerPage
  );
  const [kidsSafeActive, setKidsSafeActive] = useState<boolean>(
    () => getKidsModeLocked() || getSavedUserAge() < 13
  );
  const [guideClock, setGuideClock] = useState<string>(() =>
    formatAppTime(new Date(), getClockFormat())
  );

  const probeRunIdRef = useRef<number>(0);
  const probeAbortRef = useRef<AbortController | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Sync live settings whenever Sidebar changes anything
  useEffect(() => {
    const syncSettings = () => {
      const limits = getHardwareLimits();
      setAppTheme(getSavedTheme());
      setPosterShapeState(getPosterShape());
      setLargeButtons(getLargeButtons());
      setReducedMotion(getReducedMotion());
      setGlowOff(getGlowIntensity() === 'off');
      setIsLowRam(limits.effectiveMode === 'low');
      setChannelsPerPage(limits.liveChannelsPerPage);
      setFavoriteIds(getFavoriteChannelIds());
      setKidsSafeActive(getKidsModeLocked() || getSavedUserAge() < 13);
      const cf = getClockFormat();
      setClockFormatState(cf);
      setGuideClock(formatAppTime(new Date(), cf));
      setVerifiedMeta(getVerifiedCatalogMeta());
    };

    syncSettings();
    window.addEventListener('rabtv_settings_updated', syncSettings);
    window.addEventListener('rabtv_ram_mode_updated', syncSettings);
    return () => {
      window.removeEventListener('rabtv_settings_updated', syncSettings);
      window.removeEventListener('rabtv_ram_mode_updated', syncSettings);
    };
  }, []);

  // Keep live guide clock & EPG progress bars updated smoothly (non-blocking)
  useEffect(() => {
    const onEpgUpdated = () => setEpgTick(Date.now());
    window.addEventListener(LIVE_EPG_UPDATED_EVENT, onEpgUpdated);
    void syncLiveEpgGuide(false);

    const interval = window.setInterval(() => {
      setGuideClock(formatAppTime(new Date(), getClockFormat()));
      setEpgTick(Date.now());
    }, 30000);
    return () => {
      window.removeEventListener(LIVE_EPG_UPDATED_EVENT, onEpgUpdated);
      window.clearInterval(interval);
    };
  }, []);

  // Persist buffered 4-hour scan timestamps cleanly on pagehide / unmount so zero progress is ever lost
  useEffect(() => {
    const onPageHide = () => flushHealthCacheToStorage();
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      probeAbortRef.current?.abort();
      isProbingRef.current = false;
      flushHealthCacheToStorage();
    };
  }, []);

  // Listen to structural catalog updates ONLY (never abort a running scan on health updates!)
  useEffect(() => {
    const onCatalogChange = () => {
      setHiddenCount(getHiddenLiveChannelIds().length);
      setDynamicStatus(getDynamicScrapeStatus());
      setVerifiedMeta(getVerifiedCatalogMeta());
      // Only trigger catalog reload when a scan is NOT actively running;
      // channels already scanned within 4 hours are permanently skipped either way.
      if (!isProbingRef.current) {
        setCatalogRevision((r) => r + 1);
      }
    };
    const onHealthChange = () => {
      setVerifiedMeta(getVerifiedCatalogMeta());
    };
    const onStreamStatusChange = () => {
      void fetchStreamStatusMap(false).then((m) => setStreamStatusMap({ ...m }));
    };
    const onLanguagesChange = () => {
      setSelectedLanguages(getSelectedLiveLanguages());
    };

    window.addEventListener(LIVE_CATALOG_UPDATED_EVENT, onCatalogChange);
    window.addEventListener(LIVE_HEALTH_UPDATED_EVENT, onHealthChange);
    window.addEventListener(STREAM_STATUS_UPDATED_EVENT, onStreamStatusChange);
    window.addEventListener(LIVE_LANGUAGES_UPDATED_EVENT, onLanguagesChange);

    void fetchStreamStatusMap(false).then((m) => setStreamStatusMap({ ...m }));

    return () => {
      window.removeEventListener(LIVE_CATALOG_UPDATED_EVENT, onCatalogChange);
      window.removeEventListener(LIVE_HEALTH_UPDATED_EVENT, onHealthChange);
      window.removeEventListener(STREAM_STATUS_UPDATED_EVENT, onStreamStatusChange);
      window.removeEventListener(LIVE_LANGUAGES_UPDATED_EVENT, onLanguagesChange);
    };
  }, []);

  // Deduplicate categories so "All" never appears twice
  useEffect(() => {
    let active = true;
    fetchLiveCategories()
      .then((cats) => {
        if (!active) return;
        const mapped = cats
          .map((cat) => (categoryMapping[cat] || cat).trim())
          .filter((cat) => cat.length > 0 && cat.toLowerCase() !== 'all');
        const uniqueCats = Array.from(new Set(['All', ...mapped]));
        setCategories(uniqueCats);
      })
      .catch((err) => {
        console.error('Failed to fetch live categories:', err);
      });
    return () => {
      active = false;
    };
  }, [catalogRevision]);

  /**
   * High-speed concurrent background health prober with full AbortController teardown.
   * Adapts concurrency (5 on 1-2GB sticks, 10 on 4GB+ devices) so low-RAM TVs stay responsive.
   */
  /**
   * Non-Resetting 4-Hour Timestamped Background Scanner:
   * - Checks `isChannelDueForClientScan(key)` for every channel.
   * - Any channel scanned within the exact last 4 hours (14,400,000 ms, down to the
   *   second) is NEVER rescanned—its saved status + exact timestamp are hydrated immediately.
   * - When a dead stream is detected, it is tagged `offline` with its exact timestamp
   *   and silently purged in-place WITHOUT resetting the scan counter or aborting the run!
   * - Flushes timestamps to localStorage every 10 channels + on finish so leaving the page
   *   and returning resumes cleanly from only unscanned / >4h-expired channels.
   */
  const runFastBackgroundProbe = useCallback(
    async (channelsToProbe: LiveChannel[]) => {
      probeAbortRef.current?.abort();
      const runController = new AbortController();
      probeAbortRef.current = runController;

      const runId = ++probeRunIdRef.current;
      const favSet = new Set(getFavoriteChannelIds());
      const activeLangs = getSelectedLiveLanguages();
      const now = Date.now();

      const workingMap: Record<string, ExtendedHealthStatus> = {};
      const stampTimes: Record<string, number> = {};
      const pending: LiveChannel[] = [];
      const alreadyPurgedOffline = new Set<string>();

      for (const ch of channelsToProbe) {
        const key = getChannelKey(ch);
        const savedStamp = getChannelScanStamp(key);

        if (savedStamp && !isChannelDueForClientScan(key, now)) {
          // Already scanned within exact 4-hour lock!
          if (savedStamp.health === 'offline') {
            alreadyPurgedOffline.add(key);
            continue;
          }
          workingMap[key] = savedStamp.health === 'slow' ? 'slow' : 'online';
          stampTimes[key] = savedStamp.checkedAt;
          continue;
        }

        // Also honor 12h server-verified timestamp if within the 4-hour window
        if (
          (ch.health === 'online' || ch.health === 'slow') &&
          ch.lastScannedAt &&
          now - ch.lastScannedAt < CLIENT_SCAN_COOLDOWN_MS
        ) {
          workingMap[key] = ch.health;
          stampTimes[key] = ch.lastScannedAt;
          continue;
        }

        workingMap[key] = 'checking';
        pending.push(ch);
      }

      if (alreadyPurgedOffline.size > 0) {
        setRawChannels((prev) =>
          prev.filter((c) => !alreadyPurgedOffline.has(getChannelKey(c)))
        );
      }

      setHealthMap({ ...workingMap });
      setScanTimeMap({ ...stampTimes });

      if (pending.length === 0) {
        isProbingRef.current = false;
        setProbing(false);
        setProbeProgress({ done: 0, total: 0 });
        setVerifiedMeta(getVerifiedCatalogMeta());
        return;
      }

      // Prioritize Pinned Favorites -> User's Selected Language(s) -> Built-in -> Dynamic
      pending.sort((a, b) => {
        const aFav = favSet.has(getChannelKey(a)) ? 0 : 1;
        const bFav = favSet.has(getChannelKey(b)) ? 0 : 1;
        if (aFav !== bFav) return aFav - bFav;
        if (activeLangs.length > 0) {
          const aLang = channelMatchesSelectedLanguages(a, activeLangs) ? 0 : 1;
          const bLang = channelMatchesSelectedLanguages(b, activeLangs) ? 0 : 1;
          if (aLang !== bLang) return aLang - bLang;
        }
        return (a.isDynamic ? 1 : 0) - (b.isDynamic ? 1 : 0);
      });

      isProbingRef.current = true;
      setProbing(true);
      setProbeProgress({ done: 0, total: pending.length });

      let completed = 0;
      let cursor = 0;
      let lastFlushTime = 0;
      let lastStorageFlush = 0;
      const newlyPurgedBatch = new Set<string>();
      const concurrency = getHardwareLimits().effectiveMode === 'low' ? 6 : 12;

      const flushUiBatch = () => {
        if (newlyPurgedBatch.size > 0) {
          const toDrop = new Set(newlyPurgedBatch);
          newlyPurgedBatch.clear();
          setRawChannels((prev) =>
            prev.filter((c) => !toDrop.has(getChannelKey(c)))
          );
        }
        setHealthMap({ ...workingMap });
        setScanTimeMap({ ...stampTimes });
        setProbeProgress({ done: completed, total: pending.length });
      };

      const worker = async () => {
        while (cursor < pending.length) {
          if (probeRunIdRef.current !== runId || runController.signal.aborted) return;
          const channel = pending[cursor++];
          if (!channel) continue;

          const key = getChannelKey(channel);
          // Re-verify 4h lock just before probing in case another tab/pass just scanned it
          if (!isChannelDueForClientScan(key)) {
            const stamp = getChannelScanStamp(key);
            if (stamp) {
              if (stamp.health === 'offline') {
                delete workingMap[key];
                newlyPurgedBatch.add(key);
              } else {
                workingMap[key] = stamp.health === 'slow' ? 'slow' : 'online';
                stampTimes[key] = stamp.checkedAt;
              }
            }
            completed++;
            continue;
          }

          const targetUrl = channel.streamUrl || channel.url;
          let probeOutcome: { status: 'online' | 'slow' | 'offline' | 'checking'; latencyMs: number } = {
            status: 'offline',
            latencyMs: 0,
          };
          try {
            probeOutcome = await probeSingleChannelStrict(targetUrl, runController.signal);
          } catch {
            probeOutcome = { status: 'offline', latencyMs: 0 };
          }

          if (probeRunIdRef.current !== runId || runController.signal.aborted) return;

          if (probeOutcome.status === 'offline') {
            delete workingMap[key];
            newlyPurgedBatch.add(key);
            // Silent atomic purge: saves exact 4-hour offline timestamp & removes from indexes
            // WITHOUT emitting a reload event that resets the scan counter!
            purgeDeadStreamAtomically(key, { silent: true, skipPersist: true });
          } else if (probeOutcome.status === 'online' || probeOutcome.status === 'slow') {
            const stamp = recordChannelScanResult(key, probeOutcome.status, probeOutcome.latencyMs, {
              persistNow: false,
              emitEvent: false,
            });
            workingMap[key] = probeOutcome.status;
            stampTimes[key] = stamp.checkedAt;
          }
          completed++;

          // Persist scan timestamps to localStorage every 10 channels so progress survives navigation
          if (completed - lastStorageFlush >= 10) {
            lastStorageFlush = completed;
            flushHealthCacheToStorage();
          }

          const tickNow = Date.now();
          if (completed === 1 || tickNow - lastFlushTime >= 400 || completed === pending.length) {
            lastFlushTime = tickNow;
            flushUiBatch();
          }
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(concurrency, pending.length) }, () => worker())
      );

      // Final flush so every single scanned channel's exact timestamp is persisted
      flushHealthCacheToStorage();

      if (probeRunIdRef.current === runId && !runController.signal.aborted) {
        flushUiBatch();
        isProbingRef.current = false;
        setProbing(false);
        setVerifiedMeta(getVerifiedCatalogMeta());
      }
    },
    []
  );

  const loadChannelsInstantly = useCallback(
    async (opts?: { syncSnapshot?: boolean }) => {
      const originalCategory =
        selectedCategory === 'All'
          ? 'All'
          : reverseCategoryMapping[selectedCategory] || selectedCategory;

      // Instant Frame-0 paint if we already have cached channels for this market
      const immediatePool = getVerifiedPlayableChannels({
        region: originalCategory,
        respectKidsMode: true,
        includeCheckingWhenUnverified: true,
      });

      if (immediatePool.length > 0 && !opts?.syncSnapshot) {
        setRawChannels(immediatePool);
        setLoading(false);
        setHydratingCatalog(false);
      } else {
        setLoading(immediatePool.length === 0);
        setHydratingCatalog(true);
      }

      try {
        // Hydrate full catalog + EPG in parallel without freezing an already-rendered list!
        await Promise.all([
          hydrateFullLiveCatalog({
            selectedLanguages: getSelectedLiveLanguages(),
            force: Boolean(opts?.syncSnapshot),
          }),
          syncLiveEpgGuide(Boolean(opts?.syncSnapshot)),
        ]);

        const verifiedPool = getVerifiedPlayableChannels({
          region: originalCategory,
          respectKidsMode: true,
          includeCheckingWhenUnverified: true,
        });

        setRawChannels(verifiedPool);
        setDynamicStatus(getDynamicScrapeStatus());
        setVerifiedMeta(getVerifiedCatalogMeta());
        setHydratingCatalog(false);
        setLoading(false);

        void runFastBackgroundProbe(verifiedPool);
      } catch (err) {
        console.error('Failed to load verified live channels:', err);
        setHydratingCatalog(false);
        setLoading(false);
      }
    },
    [selectedCategory, runFastBackgroundProbe]
  );

  useEffect(() => {
    void loadChannelsInstantly();
    return () => {
      probeRunIdRef.current++;
      probeAbortRef.current?.abort();
    };
  }, [loadChannelsInstantly, catalogRevision]);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedCategory, selectedGenre, selectedLanguages, statusFilter, searchQuery, pinnedOnly, sortBy]);

  useEffect(() => {
    if (selectedLanguages.length === 0) return;
    let active = true;
    setSyncingLangFeeds(true);
    void syncDynamicLanguagesFromIptvOrg(selectedLanguages, false)
      .then((added) => {
        if (active && added > 0) {
          const originalCategory =
            selectedCategory === 'All'
              ? 'All'
              : reverseCategoryMapping[selectedCategory] || selectedCategory;
          const nextPool = getVerifiedPlayableChannels({
            region: originalCategory,
            respectKidsMode: true,
            includeCheckingWhenUnverified: true,
          });
          setRawChannels(nextPool);
          setVerifiedMeta(getVerifiedCatalogMeta());
          void runFastBackgroundProbe(nextPool);
        }
      })
      .finally(() => {
        if (active) setSyncingLangFeeds(false);
      });
    return () => {
      active = false;
    };
  }, [selectedLanguages, selectedCategory, runFastBackgroundProbe]);

  const handleRefreshHealth = async () => {
    setHydratingCatalog(true);
    await hydrateFullLiveCatalog({
      selectedLanguages: getSelectedLiveLanguages(),
      force: true,
    });
    setHydratingCatalog(false);
    setDynamicStatus(getDynamicScrapeStatus());
    const originalCategory =
      selectedCategory === 'All'
        ? 'All'
        : reverseCategoryMapping[selectedCategory] || selectedCategory;
    const pool = getVerifiedPlayableChannels({
      region: originalCategory,
      respectKidsMode: true,
      includeCheckingWhenUnverified: true,
    });
    const summary = getScanWindowSummary(pool.map((c) => getChannelKey(c)));
    setRawChannels(pool);
    setVerifiedMeta(getVerifiedCatalogMeta());

    if (summary.dueForScanCount === 0) {
      const nextLabel = formatExactScanTimestamp(summary.nextDueAt, clockFormat);
      showLiveToast(
        nextLabel
          ? `✓ All ${summary.scannedWithin4hCount} channels verified within 4h • Next scan due ${nextLabel}`
          : `✓ All ${summary.scannedWithin4hCount} channels already verified within the last 4 hours.`
      );
      return;
    }

    showLiveToast(
      `📡 Verifying ${summary.dueForScanCount} due channel${summary.dueForScanCount === 1 ? '' : 's'} (skipping ${summary.scannedWithin4hCount} fresh <4h)...`
    );
    void runFastBackgroundProbe(pool);
  };

  const showLiveToast = useCallback((msg: string) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setPinToast(msg);
    toastTimerRef.current = window.setTimeout(() => setPinToast(null), 2800);
  }, []);

  const handleHideChannel = useCallback(
    (channelId: string, channelTitle: string) => {
      hideLiveChannel(channelId);
      setHiddenCount(getHiddenLiveChannelIds().length);
      showLiveToast(`🚫 Hid "${channelTitle}" — tap Restore Hidden anytime.`);
    },
    [showLiveToast]
  );

  const handleRestoreHidden = useCallback(() => {
    clearHiddenLiveChannels();
    setHiddenCount(0);
    showLiveToast('↺ Restored all hidden Live TV channels.');
  }, [showLiveToast]);

  const handleTogglePin = useCallback((channelId: string, channelTitle: string) => {
    const res = toggleFavoriteChannel(channelId);
    setFavoriteIds(res.favorites);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    if (res.limitReached) {
      setPinToast(
        `Max ${MAX_FAVORITE_CHANNELS} pinned channels reached — unpin one first.`
      );
    } else {
      setPinToast(
        res.added
          ? `Pinned "${channelTitle}" to your top Favorites.`
          : `Removed "${channelTitle}" from Favorites.`
      );
    }
    toastTimerRef.current = window.setTimeout(() => setPinToast(null), 2800);
  }, []);

  const favoriteIdSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const resolveChannelStatus = useCallback(
    (channel: LiveChannel): ExtendedHealthStatus => {
      const key = getChannelKey(channel);
      const cached = healthMap[key];
      if (cached) return cached;
      if (channel.health === 'online') return 'online';
      if (channel.health === 'slow') return 'slow';
      return 'checking';
    },
    [healthMap]
  );

  // Strip 7flix globally + apply Kids Safe Mode Lock first
  const ageSafeChannels = useMemo(() => {
    const base = rawChannels.filter((ch) => {
      if (isRemovedSevenflixChannel(ch)) return false;
      const key = getChannelKey(ch);
      if (isChannelQuarantined(key) || ch.health === 'offline') return false;
      return true;
    });
    if (!kidsSafeActive) return base;
    return base.filter((ch) => isChannelKidsSafe(ch.name || ch.title));
  }, [rawChannels, kidsSafeActive, healthMap]);

  // Live counts per Genre & per Region (computed from current verified/scannable set)
  const genreFilterItems = useMemo<FilterOptionItem[]>(() => {
    const langFiltered =
      selectedLanguages.length > 0
        ? ageSafeChannels.filter((c) => channelMatchesSelectedLanguages(c, selectedLanguages))
        : ageSafeChannels;

    const counts = new Map<string, number>();
    counts.set('All Genres', langFiltered.length);

    const lookupByGenre = new Map<string, Set<string>>();
    for (const g of genreOptions) {
      if (g === 'All Genres') continue;
      const names = channelCategories[g] || [];
      lookupByGenre.set(g, new Set(names.map(normalizeMatchText)));
      counts.set(g, 0);
    }

    for (const ch of langFiltered) {
      const normTitle = normalizeMatchText(ch.name || ch.title);
      const grpLow = (ch.groupTitle || '').toLowerCase();
      const catLow = (ch.category || '').toLowerCase();
      const dynCatLow = ch.isDynamic
        ? inferDynamicChannelGenre(ch.name || ch.title, ch.groupTitle).toLowerCase()
        : '';

      for (const g of genreOptions) {
        if (g === 'All Genres') continue;
        const gLow = g.toLowerCase();
        const allowed = lookupByGenre.get(g);
        if (
          (allowed && allowed.size > 0 && allowed.has(normTitle)) ||
          grpLow === gLow ||
          catLow === gLow ||
          (dynCatLow && dynCatLow === gLow)
        ) {
          counts.set(g, (counts.get(g) || 0) + 1);
        }
      }
    }

    return genreOptions
      .map((g) => ({
        id: g,
        label: g,
        count: counts.get(g) || 0,
      }))
      .filter((item) => item.id === 'All Genres' || item.count > 0)
      .sort((a, b) => {
        if (a.id === 'All Genres') return -1;
        if (b.id === 'All Genres') return 1;
        return b.count - a.count;
      });
  }, [ageSafeChannels, selectedLanguages, genreOptions]);

  const regionFilterItems = useMemo<FilterOptionItem[]>(() => {
    const fullPlayable = getVerifiedPlayableChannels({
      respectKidsMode: true,
      includeCheckingWhenUnverified: true,
    });
    const counts = new Map<string, number>();
    counts.set('All', fullPlayable.length);
    for (const ch of fullPlayable) {
      const disp = (categoryMapping[ch.groupTitle] || ch.groupTitle || 'International').trim();
      counts.set(disp, (counts.get(disp) || 0) + 1);
    }
    const allKeys = Array.from(new Set(['All', ...categories, ...Array.from(counts.keys())]));
    return allKeys
      .map((r) => ({
        id: r,
        label: r === 'All' ? 'All Regions' : r,
        count: counts.get(r) || 0,
      }))
      .filter((item) => item.id === 'All' || item.count > 0)
      .sort((a, b) => {
        if (a.id === 'All') return -1;
        if (b.id === 'All') return 1;
        return b.count - a.count;
      });
  }, [categories, rawChannels.length, catalogRevision]);

  // Pinned Favorites shelf matching current loaded channels
  const pinnedChannels = useMemo(() => {
    if (favoriteIds.length === 0) return [];
    const lookup = new Map<string, LiveChannel>();
    for (const ch of ageSafeChannels) {
      lookup.set(getChannelKey(ch), ch);
    }
    return favoriteIds
      .map((id) => lookup.get(id))
      .filter((ch): ch is LiveChannel => Boolean(ch));
  }, [ageSafeChannels, favoriteIds]);

  // Filter by Genre, Pinned-only, and Search Query
  const genreAndSearchFiltered = useMemo(() => {
    let list = ageSafeChannels;

    if (selectedLanguages.length > 0) {
      list = list.filter((c) =>
        channelMatchesSelectedLanguages(c, selectedLanguages)
      );
    }

    if (pinnedOnly) {
      list = list.filter((c) => favoriteIdSet.has(getChannelKey(c)));
    }

    if (selectedGenre !== 'All Genres') {
      const allowedNames = channelCategories[selectedGenre] || [];
      const allowedSet = new Set(allowedNames.map(normalizeMatchText));
      const targetLower = selectedGenre.toLowerCase();
      list = list.filter((c) => {
        if (allowedSet.size > 0 && allowedSet.has(normalizeMatchText(c.title))) {
          return true;
        }
        if ((c.groupTitle || '').toLowerCase() === targetLower) {
          return true;
        }
        if ((c.category || '').toLowerCase() === targetLower) {
          return true;
        }
        if (c.isDynamic) {
          return inferDynamicChannelGenre(c.title, c.groupTitle).toLowerCase() === targetLower;
        }
        return false;
      });
    }

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter(
        (c) =>
          (c.displayTitle || c.title).toLowerCase().includes(q) ||
          (c.region?.marketLabel || '').toLowerCase().includes(q) ||
          (c.description || '').toLowerCase().includes(q) ||
          String(c.channelNumber || '').includes(q)
      );
    }

    return list;
  }, [ageSafeChannels, selectedLanguages, pinnedOnly, favoriteIdSet, selectedGenre, searchQuery]);

  const statusCounts = useMemo(() => {
    const counts = {
      all: genreAndSearchFiltered.length,
      online: 0,
      slow: 0,
      checking: 0,
    };

    for (const ch of genreAndSearchFiltered) {
      const st = resolveChannelStatus(ch);
      if (st === 'online') counts.online++;
      else if (st === 'slow') counts.slow++;
      else counts.checking++;
    }

    return counts;
  }, [genreAndSearchFiltered, resolveChannelStatus]);

  const finalFilteredChannels = useMemo(() => {
    const filtered = genreAndSearchFiltered.filter((ch) => {
      if (statusFilter === 'all') return true;
      return resolveChannelStatus(ch) === statusFilter;
    });

    const rank: Record<ExtendedHealthStatus, number> = {
      online: 1,
      checking: 2,
      slow: 3,
    };

    return [...filtered].sort((a, b) => {
      if (sortBy === 'status') {
        const pinA = favoriteIdSet.has(getChannelKey(a)) ? 0 : 1;
        const pinB = favoriteIdSet.has(getChannelKey(b)) ? 0 : 1;
        if (pinA !== pinB) return pinA - pinB;
        const rA = rank[resolveChannelStatus(a)] || 3;
        const rB = rank[resolveChannelStatus(b)] || 3;
        if (rA !== rB) return rA - rB;
        return a.title.localeCompare(b.title);
      }
      if (sortBy === 'reliability') {
        const scoreA = getChannelReliabilityScore(getChannelKey(a));
        const scoreB = getChannelReliabilityScore(getChannelKey(b));
        if (scoreA !== scoreB) return scoreB - scoreA;
        return a.title.localeCompare(b.title);
      }
      if (sortBy === 'channelNumber') {
        const na = a.channelNumber ?? 9999;
        const nb = b.channelNumber ?? 9999;
        if (na !== nb) return na - nb;
        return a.title.localeCompare(b.title);
      }
      return a.title.localeCompare(b.title);
    });
  }, [
    genreAndSearchFiltered,
    statusFilter,
    resolveChannelStatus,
    sortBy,
    favoriteIdSet,
  ]);

  const totalPages = Math.max(
    1,
    Math.ceil(finalFilteredChannels.length / channelsPerPage)
  );

  // Clamp currentPage safely if channelsPerPage or filters shrink totalPages
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedChannels = useMemo(() => {
    const start = (currentPage - 1) * channelsPerPage;
    return finalFilteredChannels.slice(start, start + channelsPerPage);
  }, [finalFilteredChannels, currentPage, channelsPerPage]);

  const handleSurpriseChannel = () => {
    const onlinePool = finalFilteredChannels.filter(
      (ch) => resolveChannelStatus(ch) === 'online'
    );
    const pool = onlinePool.length > 0 ? onlinePool : finalFilteredChannels;
    if (!pool.length) return;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    const targetUrl = picked.streamUrl || picked.url;
    if (!isSafeHttpUrl(targetUrl)) return;
    const chId = getChannelKey(picked);
    const safeLogo = isSafeHttpUrl(picked.logo) ? picked.logo!.trim() : '';

    bgAudio.pause();
    recordWatchHistory({
      id: chId,
      title: picked.title,
      posterPath: safeLogo,
      type: 'livetv',
    });
    navigate({
      to: '/live-player',
      search: {
        url: targetUrl,
        title: picked.title,
        logo: safeLogo,
        channelId: chId,
      },
    });
  };

  const handleCategorySelect = (id: string) => {
    setSelectedCategory((prev) => (prev === id && id !== 'All' ? 'All' : id));
  };

  const handleGenreSelect = (id: string) => {
    setSelectedGenre((prev) =>
      prev === id && id !== 'All Genres' ? 'All Genres' : id
    );
  };

  const handleStatusSelect = (id: HealthFilterOption) => {
    setStatusFilter((prev) => (prev === id && id !== 'all' ? 'all' : id));
  };

  const cardRadiusClass =
    posterShape === 'sharp'
      ? 'rounded-lg'
      : posterShape === 'extra'
        ? 'rounded-[28px]'
        : 'rounded-2xl sm:rounded-3xl';

  const isCompactMode = density === 'compact' && !largeButtons;

  // Responsive viewport grid tuned for portrait phones, landscape phones, tablets, desktops & TVs
  const gridClass = isCompactMode
    ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3'
    : largeButtons
      ? 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4'
      : 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4';

  const tokens = useMemo(() => getLiveTvThemeTokens(appTheme), [appTheme]);

  const getPrimaryBgColor = useCallback(
    (theme: AppTheme) => getLiveTvThemeTokens(theme).btnActive,
    []
  );

  const hasActiveFilters =
    selectedCategory !== 'All' ||
    selectedGenre !== 'All Genres' ||
    selectedLanguages.length > 0 ||
    statusFilter !== 'all' ||
    pinnedOnly ||
    searchQuery.trim() !== '';

  const resetAllFilters = () => {
    setSelectedCategory('All');
    setSelectedGenre('All Genres');
    setSelectedLanguages(resetSelectedLiveLanguages());
    setStatusFilter('all');
    setPinnedOnly(false);
    setSearchQuery('');
    setSearchResetNonce((n) => n + 1);
  };

  const handleLanguagesChange = useCallback((codes: string[]) => {
    const saved = setSelectedLiveLanguages(codes);
    setSelectedLanguages(saved);
  }, []);

  const handleResetLanguages = useCallback(() => {
    setSelectedLanguages(resetSelectedLiveLanguages());
    showLiveToast('🌍 Language filter reset — showing all languages.');
  }, [showLiveToast]);

  return (
    <main
      className={`min-h-screen ${tokens.bg} ${tokens.baseText} transition-colors duration-300 pt-3 sm:pt-4 pb-16 px-2.5 sm:px-6 w-full max-w-full overflow-x-clip box-border relative rounded-3xl`}
    >
      <style>{LIVETV_VIEWPORT_STYLES}</style>
      <AppWallpaper backdropUrl={IMG_LIVETV_BROADCAST_DECK} />
      {!isLowRam && !reducedMotion && !glowOff && (
        <div
          className={`absolute inset-x-0 -top-12 h-80 bg-gradient-to-b ${tokens.ambient} blur-3xl z-0 pointer-events-none rounded-t-3xl`}
        />
      )}

      <header className="py-3.5 sm:py-5 max-w-7xl mx-auto space-y-3.5 sm:space-y-4 box-border relative z-10">
        {/* Top Armored Utility Row — Back to Home Left, Channel Surf Right */}
        <div className="rabtv-page-top-bar">
          <div className="rabtv-ltv-top-wrap">
            <div
              className="rabtv-ltv-top-wrap-bg"
              aria-hidden="true"
              style={{ backgroundImage: `url(${IMG_BUTTON_WRAPPER})` }}
            />
            <Link
              to="/"
              data-tour="back-to-home"
              aria-label="Back to Home"
              title="Back to Home"
              className="rabtv-ltv-btn relative z-10 rounded-full px-4 sm:px-5 py-2 text-xs font-extrabold text-white"
            >
              <span
                className="rabtv-ltv-btn-bg"
                aria-hidden="true"
                style={{ backgroundImage: `url(${IMG_BTN_HOME})` }}
              />
              <span className="rabtv-ltv-btn-scrim" aria-hidden="true" />
              <span className="relative z-10 whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                ← Back to Home
              </span>
            </Link>

            {finalFilteredChannels.length > 0 && (
              <button
                type="button"
                onClick={handleSurpriseChannel}
                className="rabtv-ltv-btn relative z-10 rounded-full px-4 sm:px-5 py-2 text-xs font-extrabold text-white cursor-pointer"
                title="Jump into a random live broadcast"
              >
                <span
                  className="rabtv-ltv-btn-bg"
                  aria-hidden="true"
                  style={{ backgroundImage: `url(${IMG_BTN_IDLE})` }}
                />
                <span className="rabtv-ltv-btn-scrim" aria-hidden="true" />
                <span className="relative z-10 whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                  🎲 Channel Surf
                </span>
              </button>
            )}
          </div>

          {/* Theme-Aware Top Utility Telemetry Tray (Custom Armored Plate + Low-RAM CSS Fallback) */}
          <div
            className={`rabtv-rtv-top-tray ${
              isLowRam
                ? 'rabtv-rtv-top-tray--lowram px-3 py-2'
                : 'rabtv-rtv-top-tray--rich px-5 sm:px-7 py-2.5'
            } flex flex-wrap items-center justify-between sm:justify-end gap-1.5 sm:gap-2 w-full`}
          >
            {!isLowRam && (
              <>
                <div
                  className="rabtv-rtv-plate-art"
                  aria-hidden="true"
                  style={{ backgroundImage: `url(${IMG_LIVETV_TOP_TRAY})` }}
                />
                <div className="rabtv-rtv-plate-scrim" aria-hidden="true" />
              </>
            )}
            <span
              className={`relative z-10 rounded-full border px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-extrabold whitespace-nowrap ${tokens.subtleBadge}`}
            >
              🕒 {guideClock}
            </span>

            <button
              type="button"
              onClick={async () => {
                showLiveToast('📡 Scraping fresh 24h Live TV sources (Pluto, Plex, Samsung, Tubi, Roku, FTA)...');
                setDynamicStatus((s) => ({ ...s, isScraping: true }));
                const scraped = await syncDynamicLiveChannels(true);
                setDynamicStatus(getDynamicScrapeStatus());
                showLiveToast(`✓ Guide updated! ${scraped.length} live dynamic channels synced.`);
              }}
              className={`relative z-10 rounded-full border px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-extrabold whitespace-nowrap cursor-pointer transition ${tokens.btnSecondary}`}
              title="Auto-scrapes Pluto TV, Plex, Samsung TV Plus, Tubi, Roku, Free-TV & iptv-org every 24h — tap to rescrape now"
            >
              {dynamicStatus.isScraping
                ? '📡 Scraping 24h Feeds...'
                : `📡 +${dynamicStatus.channelCount} Auto-Feeds (24h)`}
            </button>

            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={handleRestoreHidden}
                className={`relative z-10 inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[11px] sm:text-xs font-bold whitespace-nowrap shadow transition cursor-pointer focus:outline-none focus:ring-2 ${tokens.btnSecondary} ${tokens.focusRing}`}
                title="Restore all hidden channels back to the guide"
              >
                <span>↺ Restore Hidden ({hiddenCount})</span>
              </button>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className={`relative z-10 inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[11px] sm:text-xs font-bold whitespace-nowrap shadow transition cursor-pointer focus:outline-none focus:ring-2 ${tokens.btnIdle} ${tokens.focusRing}`}
              >
                <span>✕ Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Theme-Matched Pin Toast */}
        {pinToast && (
          <div
            className={`rounded-2xl border px-4 py-2 text-center text-xs font-extrabold shadow-xl ${tokens.toastBanner}`}
          >
            {pinToast}
          </div>
        )}

        {/* Broadcast Program Room Control Deck */}
        <div
          className={`rabtv-ltv-deck w-full max-w-full box-border rounded-3xl border ${
            isLowRam ? '' : 'backdrop-blur-md'
          } space-y-4 sm:space-y-5 ${tokens.surfacePanel}`}
        >
          <div className="pointer-events-none absolute inset-0 rounded-3xl overflow-hidden z-0">
            <div className="rabtv-ltv-deck-9slice" aria-hidden="true" />
            <div
              className="rabtv-ltv-deck-bg"
              aria-hidden="true"
              style={{ backgroundImage: `url(${IMG_LIVETV_CONTROL_DECK})` }}
            />
            <div className="rabtv-ltv-deck-scrim" aria-hidden="true" />
          </div>
          {/* Crisp Broadcast Program Room Showcase (Punk Rabbit & Raccoon at Mixing Console) */}
          <div className="relative z-10 rabtv-ltv-studio-stage border border-white/10 shadow-xl">
            <img
              src={IMG_LIVETV_CONTROL_DECK}
              alt="RABBiT TV Broadcast Control Room"
              decoding="async"
            />
            <div
              className="absolute inset-0 bg-gradient-to-b from-[#0c0a09]/85 via-[#0c0a09]/25 to-[#0c0a09]/80 pointer-events-none"
              aria-hidden="true"
            />
            <div className="absolute top-3 left-4 right-4 flex flex-wrap items-center justify-between gap-2">
              <div className="max-w-full">
                <h1 className="text-lg sm:text-2xl md:text-3xl font-black tracking-tight text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
                  Live TV & Sports
                </h1>
                <p className="text-[11px] sm:text-xs font-bold text-zinc-200/95 drop-shadow">
                  Broadcast control room • Unified genres & instant failover
                </p>
              </div>
              {kidsSafeActive && (
                <span className="rounded-full bg-emerald-950/90 border border-emerald-400/50 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                  🧒 Kids Safe
                </span>
              )}
            </div>
          </div>

          {/* Primary 3-Tab Mode Switcher: Live TV Channels | Live Sports | 10-Sim Game Predictions */}
          <div className="relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => setActiveMode('channels')}
              className="rabtv-ltv-btn py-3 px-4 sm:px-5 rounded-2xl text-xs font-black leading-snug text-white cursor-pointer flex items-center justify-center text-center"
            >
              <span
                className="rabtv-ltv-btn-bg"
                aria-hidden="true"
                style={{
                  backgroundImage: `url(${activeMode === 'channels' ? IMG_PILL_ACTIVE : IMG_PILL_INACTIVE})`,
                  opacity: activeMode === 'channels' ? 0.98 : 0.86,
                }}
              />
              <span className="rabtv-ltv-btn-scrim" aria-hidden="true" />
              <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                📺 Live TV {hydratingCatalog ? '(Loading…)' : `(${statusCounts.all})`}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveMode('sports')}
              className="rabtv-ltv-btn py-3 px-4 sm:px-5 rounded-2xl text-xs font-black leading-snug text-white cursor-pointer flex items-center justify-center text-center"
            >
              <span
                className="rabtv-ltv-btn-bg"
                aria-hidden="true"
                style={{
                  backgroundImage: `url(${activeMode === 'sports' ? IMG_PILL_ACTIVE : IMG_PILL_INACTIVE})`,
                  opacity: activeMode === 'sports' ? 0.98 : 0.86,
                }}
              />
              <span className="rabtv-ltv-btn-scrim" aria-hidden="true" />
              <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                🏆 Live Sports (NBA • NHL • NFL+)
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveMode('predictions')}
              className="rabtv-ltv-btn py-3 px-4 sm:px-5 rounded-2xl text-xs font-black leading-snug text-white cursor-pointer flex items-center justify-center text-center"
            >
              <span
                className="rabtv-ltv-btn-bg"
                aria-hidden="true"
                style={{
                  backgroundImage: `url(${activeMode === 'predictions' ? IMG_PILL_ACTIVE : IMG_PILL_INACTIVE})`,
                  opacity: activeMode === 'predictions' ? 0.98 : 0.86,
                }}
              />
              <span className="rabtv-ltv-btn-scrim" aria-hidden="true" />
              <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                🎲 Game Predictions (10-Sim)
              </span>
            </button>
          </div>

          {activeMode === 'channels' && (
          <>
          {/* Responsive Armored Search / Language / Sort / Density / Add / Refresh Toolbar */}
          <div
            className={`relative z-30 flex flex-col gap-2.5 border-b pb-4 ${tokens.dividerBorder}`}
          >
            {/* Row 1: Search + Multi-Language Dropdown + Sort */}
            <div className="flex flex-col sm:flex-row sm:flex-wrap lg:flex-nowrap items-stretch sm:items-center gap-2.5 w-full min-w-0">
              <LiveSearchInput
                tokens={tokens}
                resetSignal={searchResetNonce}
                onQueryChange={setSearchQuery}
              />

              <LiveLanguageDropdown
                selectedLanguages={selectedLanguages}
                onChangeLanguages={handleLanguagesChange}
                onResetLanguages={handleResetLanguages}
                tokens={tokens}
                isSyncingLangs={syncingLangFeeds}
              />

              <div className="rabtv-ltv-dd-shell w-full sm:w-auto sm:min-w-[176px] h-10 rounded-xl flex items-center shrink-0">
                <div
                  className="rabtv-ltv-dd-bg"
                  aria-hidden="true"
                  style={{ backgroundImage: `url(${IMG_DROPDOWN_TRIGGER})` }}
                />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as LiveSortOption)}
                  aria-label="Sort Live Channels"
                  className="relative z-10 w-full h-full bg-transparent pl-6 sm:pl-7 pr-12 text-xs font-extrabold text-white appearance-none focus:outline-none cursor-pointer"
                >
                  <option value="status" className={tokens.optionBg}>
                    Sort: Live First
                  </option>
                  <option value="reliability" className={tokens.optionBg}>
                    Sort: Most Reliable
                  </option>
                  <option value="channelNumber" className={tokens.optionBg}>
                    Sort: Channel #
                  </option>
                  <option value="az" className={tokens.optionBg}>
                    Sort: A–Z
                  </option>
                </select>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-[83.8%] top-1/2 -translate-x-1/2 -translate-y-1/2 z-10 text-xs font-black text-cyan-300"
                >
                  ▾
                </span>
              </div>
            </div>

            {/* Row 2: Compact / Add M3U / Language Reset / Refresh */}
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 w-full min-w-0">
              <button
                type="button"
                onClick={() =>
                  setDensity((d) =>
                    d === 'guide' ? 'comfort' : d === 'comfort' ? 'compact' : 'guide'
                  )
                }
                className="rabtv-ltv-btn h-10 px-5 rounded-xl text-xs font-extrabold text-white whitespace-nowrap shrink-0 cursor-pointer"
                title="Switch between TruTV Program Guide, Cards & Compact Grid"
              >
                <span
                  className="rabtv-ltv-btn-bg"
                  aria-hidden="true"
                  style={{ backgroundImage: `url(${density === 'guide' ? IMG_PILL_ACTIVE : IMG_BTN_IDLE})` }}
                />
                <span className="rabtv-ltv-btn-scrim" aria-hidden="true" />
                <span className="relative z-10">
                  {density === 'guide'
                    ? '📺 Guide View'
                    : density === 'comfort'
                      ? '▢ Cards'
                      : '▦ Compact'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setCustomModalOpen(true)}
                className="rabtv-ltv-btn h-10 px-5 rounded-xl text-xs font-extrabold text-white whitespace-nowrap shrink-0 cursor-pointer"
                title="Add Custom Stream or Import/Export M3U Playlist"
              >
                <span
                  className="rabtv-ltv-btn-bg"
                  aria-hidden="true"
                  style={{ backgroundImage: `url(${IMG_BTN_IDLE})` }}
                />
                <span className="rabtv-ltv-btn-scrim" aria-hidden="true" />
                <span className="relative z-10">+ Add / M3U</span>
              </button>

              {selectedLanguages.length > 0 && (
                <button
                  type="button"
                  onClick={handleResetLanguages}
                  className="rabtv-ltv-btn h-10 px-5 rounded-xl text-xs font-extrabold text-amber-200 whitespace-nowrap shrink-0 cursor-pointer"
                  title="Reset language filter back to All Languages"
                >
                  <span
                    className="rabtv-ltv-btn-bg"
                    aria-hidden="true"
                    style={{ backgroundImage: `url(${IMG_BTN_IDLE})` }}
                  />
                  <span className="rabtv-ltv-btn-scrim" aria-hidden="true" />
                  <span className="relative z-10">↺ All Languages</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleRefreshHealth()}
                disabled={probing}
                className="rabtv-ltv-btn w-full sm:w-auto h-10 px-6 rounded-xl text-xs font-extrabold text-white whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 flex items-center justify-center"
              >
                <span
                  className="rabtv-ltv-btn-bg"
                  aria-hidden="true"
                  style={{ backgroundImage: `url(${IMG_BTN_PLAY})` }}
                />
                <span className="rabtv-ltv-btn-scrim" aria-hidden="true" />
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  <span className={probing ? 'animate-spin inline-block' : ''}>
                    ↻
                  </span>
                  <span>
                    {probing
                      ? `Scan (${probeProgress.done}/${probeProgress.total})`
                      : 'Refresh'}
                  </span>
                </span>
              </button>
            </div>
          </div>

          {/* 1. STREAM HEALTH STATUS & PINNED FILTER BAR */}
          <div className="relative z-10 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <p
                  className={`text-[10px] sm:text-[11px] font-extrabold uppercase tracking-widest ${tokens.subMutedText}`}
                >
                  1. Stream Status & Favorites
                </p>
                {probing && (
                  <span
                    className={`text-[10px] sm:text-[11px] font-bold animate-pulse whitespace-nowrap ${tokens.accentText}`}
                  >
                    • Scanning feeds…
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setPinnedOnly((p) => !p)}
                className={`rounded-full px-3 py-1 text-[11px] font-extrabold border whitespace-nowrap shrink-0 transition cursor-pointer focus:outline-none focus:ring-2 ${
                  tokens.focusRing
                } ${pinnedOnly ? `${tokens.btnActive} border-transparent` : tokens.btnSecondary}`}
              >
                ★ Pinned ({favoriteIds.length}/{MAX_FAVORITE_CHANNELS})
              </button>
            </div>

            {/* 3 Armored Verified Stream Filter Pills (Zero Mobile Clipping!) */}
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2 pt-0.5">
              {(
                [
                  {
                    id: 'all' as HealthFilterOption,
                    shortLabel: 'All',
                    label: 'Working',
                    dot: 'bg-cyan-400',
                    count: statusCounts.all,
                  },
                  {
                    id: 'online' as HealthFilterOption,
                    shortLabel: 'HD',
                    label: 'Fast HD',
                    dot: 'bg-emerald-400',
                    count: statusCounts.online,
                  },
                  {
                    id: 'slow' as HealthFilterOption,
                    shortLabel: 'Slow',
                    label: 'Slow',
                    dot: 'bg-amber-400',
                    count: statusCounts.slow,
                  },
                ]
              ).map((st) => {
                const isSelected = statusFilter === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => handleStatusSelect(st.id)}
                    className="rabtv-ltv-btn flex items-center justify-between gap-1 sm:gap-2 px-2 sm:px-4 py-2 sm:py-2.5 rounded-xl text-[10.5px] sm:text-xs font-extrabold text-white cursor-pointer min-w-0"
                  >
                    <span
                      className="rabtv-ltv-btn-bg"
                      aria-hidden="true"
                      style={{
                        backgroundImage: `url(${isSelected ? IMG_PILL_ACTIVE : IMG_PILL_INACTIVE})`,
                        opacity: isSelected ? 0.98 : 0.88,
                      }}
                    />
                    <span className="rabtv-ltv-btn-scrim" aria-hidden="true" />
                    <span className="relative z-10 flex items-center gap-1 min-w-0">
                      <span className={`h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full shrink-0 ${st.dot}`} />
                      <span className="sm:hidden whitespace-nowrap">{st.shortLabel}</span>
                      <span className="hidden sm:inline truncate">{st.label}</span>
                    </span>
                    <span className="relative z-10 rounded-full bg-black/75 px-1.5 sm:px-2 py-0.5 text-[9.5px] sm:text-[10px] font-black text-white shrink-0 tabular-nums">
                      {st.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. REDESIGNED PROGRESSIVE-DISCLOSURE GENRES & REGIONS DECK */}
          <LiveBrowseFilterDeck
            genreOptions={genreFilterItems}
            regionOptions={regionFilterItems}
            selectedGenre={selectedGenre}
            selectedRegion={selectedCategory}
            onSelectGenre={handleGenreSelect}
            onSelectRegion={handleCategorySelect}
            isLowRam={isLowRam}
            reducedMotion={reducedMotion}
            largeButtons={largeButtons}
          />
          </>
          )}
        </div>
      </header>

      {/* Main Content Wrapper */}
      <div className="max-w-7xl mx-auto box-border relative z-10 space-y-6 sm:space-y-7">
        {activeMode === 'predictions' ? (
          <SportsPredictionsHub
            appTheme={appTheme}
            initialSport={initialSport}
            onOpenMatchInArena={handleOpenPredictedMatchInArena}
          />
        ) : activeMode === 'sports' ? (
          <LiveSportsArena
            appTheme={appTheme}
            initialSport={initialSport}
            autoOpenMatchId={arenaJumpMatchId}
            onPlayM3u8Channel={handlePlayPublicSportM3u8}
          />
        ) : (
        <>
        {/* DEDICATED PINNED FAVORITE CHANNELS SHELF (100% Theme-Matched) */}
        {pinnedChannels.length > 0 && !pinnedOnly && !searchQuery.trim() && (
          <section
            className={`rabtv-rtv-catalog-vault ${
              isLowRam ? 'p-3 sm:p-4' : 'rabtv-rtv-catalog-vault--rich p-4 sm:p-6 pt-5 sm:pt-7'
            } space-y-3`}
          >
            {!isLowRam && (
              <>
                <div
                  className="rabtv-rtv-vault-art-top"
                  aria-hidden="true"
                  style={{ backgroundImage: `url(${IMG_LIVETV_CATALOG_VAULT})` }}
                />
                <div
                  className="rabtv-rtv-vault-art-bottom"
                  aria-hidden="true"
                  style={{ backgroundImage: `url(${IMG_LIVETV_CATALOG_VAULT})` }}
                />
                <div className="rabtv-rtv-grunge-grain" aria-hidden="true" />
              </>
            )}
            <div className="relative z-10 rabtv-ltv-section-banner shadow-xl">
              <div
                className="rabtv-ltv-section-banner-bg"
                aria-hidden="true"
                style={{ backgroundImage: `url(${IMG_LIVETV_SECTION_BANNER})` }}
              />
              <div className="rabtv-ltv-section-banner-scrim" aria-hidden="true" />
              <h2 className="relative z-10 text-base sm:text-xl font-black tracking-tight text-white truncate drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                ★ Pinned Favorites
              </h2>
            </div>

            <div className={`relative z-10 ${gridClass}`}>
              {pinnedChannels.map((channel) => {
                const key = getChannelKey(channel);
                return (
                  <ChannelCard
                    key={`pinned-${key}`}
                    channel={channel}
                    status={resolveChannelStatus(channel)}
                    communityStatus={
                      streamStatusMap[buildStreamStatusKey({ mediaKind: 'livetv', id: key })] ||
                      getCachedStreamStatus(buildStreamStatusKey({ mediaKind: 'livetv', id: key }))
                    }
                    isPinned={true}
                    lastScannedAt={scanTimeMap[key]}
                    clockFormat={clockFormat}
                    epgTick={epgTick}
                    onTogglePin={handleTogglePin}
                    onHideChannel={handleHideChannel}
                    onInspectChannel={setInspectedChannel}
                    tokens={tokens}
                    radiusClass={cardRadiusClass}
                    largeButtons={largeButtons}
                    compact={isCompactMode}
                    glowOff={glowOff}
                    isLowRam={isLowRam}
                  />
                );
              })}
            </div>
          </section>
        )}

        {/* MAIN CHANNELS CATALOG VAULT (Custom Rabbit-Skull Vault Plate + Low-RAM CSS Fallback) */}
        <section
          className={`rabtv-rtv-catalog-vault ${
            isLowRam ? 'p-3 sm:p-4' : 'rabtv-rtv-catalog-vault--rich p-4 sm:p-6 pt-5 sm:pt-7'
          } space-y-4`}
        >
          {!isLowRam && (
            <>
              <div
                className="rabtv-rtv-vault-art-top"
                aria-hidden="true"
                style={{ backgroundImage: `url(${IMG_LIVETV_CATALOG_VAULT})` }}
              />
              <div
                className="rabtv-rtv-vault-art-bottom"
                aria-hidden="true"
                style={{ backgroundImage: `url(${IMG_LIVETV_CATALOG_VAULT})` }}
              />
              <div className="rabtv-rtv-grunge-grain" aria-hidden="true" />
            </>
          )}

          <div className="relative z-10 space-y-2.5">
            <div className="rabtv-ltv-section-banner shadow-xl">
              <div
                className="rabtv-ltv-section-banner-bg"
                aria-hidden="true"
                style={{ backgroundImage: `url(${IMG_LIVETV_SECTION_BANNER})` }}
              />
              <div className="rabtv-ltv-section-banner-scrim" aria-hidden="true" />
              <h3 className="relative z-10 text-base sm:text-xl font-black tracking-tight text-white truncate drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                {pinnedOnly
                  ? '★ My Pinned Channels'
                  : selectedGenre !== 'All Genres'
                    ? selectedGenre
                    : 'All Channels'}{' '}
                {selectedCategory !== 'All' ? `• ${selectedCategory}` : ''}
                {statusFilter === 'online'
                  ? ' • Fast HD'
                  : statusFilter === 'slow'
                    ? ' • Slow'
                    : ''}
              </h3>
            </div>

            {/* Wrapped Broadcast Telemetry Well (Custom Oscilloscope Plate + Low-RAM CSS Fallback) */}
            <div
              className={`rabtv-rtv-telemetry-well ${
                isLowRam
                  ? 'rabtv-rtv-telemetry-well--lowram px-3.5 py-2.5'
                  : 'rabtv-rtv-telemetry-well--rich px-5 sm:px-7 py-3'
              } flex flex-wrap items-center justify-center sm:justify-between gap-2 text-[11px] sm:text-xs font-bold`}
            >
              {!isLowRam && (
                <>
                  <div
                    className="rabtv-rtv-plate-art"
                    aria-hidden="true"
                    style={{ backgroundImage: `url(${IMG_LIVETV_TELEMETRY_WELL})` }}
                  />
                  <div className="rabtv-rtv-plate-scrim" aria-hidden="true" />
                </>
              )}
              <div className="relative z-10 flex flex-wrap items-center justify-center sm:justify-start gap-1.5 sm:gap-2">
                {hydratingCatalog ? (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 whitespace-nowrap ${tokens.badge}`}
                  >
                    <span className={`h-2 w-2 rounded-full animate-ping ${tokens.scanDot}`} />
                    <span>Loading full channel lineup…</span>
                  </span>
                ) : (
                  <>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 whitespace-nowrap ${tokens.badge}`}
                    >
                      <span>
                        {statusCounts.checking > 0
                          ? `📡 ${statusCounts.all} active (${statusCounts.online + statusCounts.slow} verified • ${statusCounts.checking} scanning)`
                          : `✓ ${statusCounts.all} verified working`}
                      </span>
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 whitespace-nowrap ${tokens.subtleBadge}`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      <span>{statusCounts.online} fast HD</span>
                    </span>
                    {statusCounts.slow > 0 && (
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 whitespace-nowrap ${tokens.subtleBadge}`}
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                        <span>{statusCounts.slow} slow</span>
                      </span>
                    )}
                  </>
                )}
              </div>

              {(() => {
                const win = getScanWindowSummary(
                  genreAndSearchFiltered.map((c) => getChannelKey(c))
                );
                const tsLabel = formatExactScanTimestamp(
                  win.latestScannedAt || verifiedMeta.generatedAt,
                  clockFormat
                );
                if (!tsLabel) return null;
                return (
                  <span
                    title="Exact last scan timestamp — channels are locked for 4 hours before re-scanning"
                    className={`relative z-10 inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] whitespace-nowrap ${tokens.subtleBadge}`}
                  >
                    🕒 Scanned {tsLabel} (4h lock)
                  </span>
                );
              })()}
            </div>
          </div>

          {loading ? (
            <div
              className={`relative z-10 rounded-3xl border ${
                isLowRam ? '' : 'backdrop-blur-sm'
              } p-10 sm:p-12 flex flex-col justify-center items-center gap-3 text-center ${
                tokens.surfacePanel
              }`}
            >
              <div
                className={`animate-spin rounded-full h-9 w-9 border-2 border-t-transparent ${tokens.accentText}`}
              />
              <p className="text-sm font-bold text-white">
                Loading & hydrating full broadcast lineup…
              </p>
            </div>
          ) : paginatedChannels.length > 0 ? (
            <>
              {density === 'guide' ? (
                <div className="relative z-10 space-y-2.5">
                  {paginatedChannels.map((channel) => {
                    const key = getChannelKey(channel);
                    return (
                      <TruTvGuideRow
                        key={key}
                        channel={channel}
                        status={resolveChannelStatus(channel)}
                        communityStatus={
                          streamStatusMap[buildStreamStatusKey({ mediaKind: 'livetv', id: key })] ||
                          getCachedStreamStatus(buildStreamStatusKey({ mediaKind: 'livetv', id: key }))
                        }
                        isPinned={favoriteIdSet.has(key)}
                        lastScannedAt={scanTimeMap[key]}
                        clockFormat={clockFormat}
                        epgTick={epgTick}
                        isLowRam={isLowRam}
                        tokens={tokens}
                        onTogglePin={handleTogglePin}
                        onHideChannel={handleHideChannel}
                        onInspectChannel={setInspectedChannel}
                      />
                    );
                  })}
                </div>
              ) : (
                <div className={`relative z-10 ${gridClass}`}>
                  {paginatedChannels.map((channel) => {
                    const key = getChannelKey(channel);
                    return (
                      <ChannelCard
                        key={key}
                        channel={channel}
                        status={resolveChannelStatus(channel)}
                        communityStatus={
                          streamStatusMap[buildStreamStatusKey({ mediaKind: 'livetv', id: key })] ||
                          getCachedStreamStatus(buildStreamStatusKey({ mediaKind: 'livetv', id: key }))
                        }
                        isPinned={favoriteIdSet.has(key)}
                        lastScannedAt={scanTimeMap[key]}
                        clockFormat={clockFormat}
                        epgTick={epgTick}
                        onTogglePin={handleTogglePin}
                        onHideChannel={handleHideChannel}
                        onInspectChannel={setInspectedChannel}
                        tokens={tokens}
                        radiusClass={cardRadiusClass}
                        largeButtons={largeButtons}
                        compact={isCompactMode}
                        glowOff={glowOff}
                        isLowRam={isLowRam}
                      />
                    );
                  })}
                </div>
              )}

              {/* Pagination Deck */}
              {totalPages > 1 && (
                <div
                  className={`relative z-10 mt-6 flex flex-wrap items-center justify-center gap-3 rounded-2xl border ${
                    isLowRam ? '' : 'backdrop-blur-sm'
                  } p-3 mx-auto w-full max-w-md shadow-2xl ${tokens.surfacePanel}`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentPage((p) => Math.max(1, p - 1));
                      window.scrollTo({
                        top: 0,
                        behavior: reducedMotion ? 'auto' : 'smooth',
                      });
                    }}
                    disabled={currentPage <= 1}
                    className={`rounded-xl border ${
                      largeButtons ? 'px-5 py-3 text-sm' : 'px-4 py-2 text-xs'
                    } font-extrabold transition disabled:opacity-40 cursor-pointer focus:outline-none focus:ring-2 ${
                      tokens.btnSecondary
                    } ${tokens.focusRing}`}
                  >
                    ◀ Prev
                  </button>

                  <span className={`text-xs font-black ${tokens.accentText}`}>
                    Page {currentPage} of {totalPages}
                  </span>

                  <button
                    type="button"
                    onClick={() => {
                      setCurrentPage((p) => Math.min(totalPages, p + 1));
                      window.scrollTo({
                        top: 0,
                        behavior: reducedMotion ? 'auto' : 'smooth',
                      });
                    }}
                    disabled={currentPage >= totalPages}
                    className={`rounded-xl ${
                      largeButtons ? 'px-5 py-3 text-sm' : 'px-4 py-2 text-xs'
                    } font-extrabold shadow transition disabled:opacity-40 cursor-pointer focus:outline-none focus:ring-2 ${
                      tokens.btnActive
                    } ${tokens.focusRing}`}
                  >
                    Next ▶
                  </button>
                </div>
              )}
            </>
          ) : (
            <div
              className={`relative z-10 rounded-3xl border ${
                isLowRam ? '' : 'backdrop-blur-sm'
              } p-8 sm:p-10 text-center space-y-3 shadow-2xl ${tokens.surfacePanel}`}
            >
              <p className="text-base font-black text-white">
                {pinnedOnly
                  ? 'You have no pinned favorite channels yet.'
                  : 'No channels match this exact status or filter combination.'}
              </p>
              <p className={`text-xs max-w-md mx-auto ${tokens.subMutedText}`}>
                {pinnedOnly
                  ? `Tap the star on any channel card (or inside the Live Player) to pin up to ${MAX_FAVORITE_CHANNELS} favorites here.`
                  : 'Try switching the Stream Status filter to All Channels or Slow / ?, or reset your region and genre filters.'}
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className={`mt-2 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold text-white shadow-lg transition cursor-pointer focus:outline-none focus:ring-2 ${tokens.btnActive} ${tokens.focusRing}`}
                >
                  <span>Show All Channels</span>
                </button>
              )}
            </div>
          )}
        </section>
        </>
        )}
      </div>

      <ChannelDetailModal
        channel={inspectedChannel}
        status={inspectedChannel ? resolveChannelStatus(inspectedChannel) : 'online'}
        isPinned={Boolean(inspectedChannel && favoriteIdSet.has(getChannelKey(inspectedChannel)))}
        lastScannedAt={inspectedChannel ? scanTimeMap[getChannelKey(inspectedChannel)] : undefined}
        clockFormat={clockFormat}
        tokens={tokens}
        onClose={() => setInspectedChannel(null)}
        onTogglePin={handleTogglePin}
      />

      <CustomChannelManagerModal
        isOpen={customModalOpen}
        tokens={tokens}
        onClose={() => setCustomModalOpen(false)}
        onChanged={(msg) => showLiveToast(msg)}
      />
    </main>
  );
}