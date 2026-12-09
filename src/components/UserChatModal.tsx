// src/components/UserChatModal.tsx
/**
 * ============================================================================
 * RABBiT TV — COMMUNITY MESSENGER, MESSAGE REQUEST GATE & FACEBOOK PROFILES
 * ============================================================================
 * - Complete Server User Directory: Aggregates every registered member across
 *   keys, trials, web accounts, community profiles, and Messenger via the
 *   truncation-safe Multi-Gist engine (fixes "only seeing 1 user"!).
 * - First-Time Message Request Handshake:
 *     * Anyone can send a first message to a new member (e.g. Bugs).
 *     * On the recipient's side, the message is held behind a clear consent prompt:
 *       "X is trying to contact you. Do you wish to read their message?"
 *     * Clicking Yes immediately opens full two-way chat for both users!
 *     * Includes "+ Add Friend" right inside the chat header if not friends yet.
 * - Global User Search + Grunge-Neon Facebook-Style Public Profiles:
 *     * Search any username on the server to open their full public profile page
 *       with auto Milestone Badges (6mo Blue Checkmark, 1-Yr Vet, 2-Yr Legend),
 *       Viewer Dedication Rank, opt-in Recent Watches & Public Reviews, and
 *       100% optional inclusive Facebook-style Personal Details!
 * - Strictly Text & Safe Emojis ONLY (zero links, zero phones, zero media uploads).
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import { MascotAvatar } from "@/components/MascotAvatar";
import {
  MemberProfileView,
  MemberMilestoneBadges,
} from "@/components/MemberProfileView";
import type { AppTheme } from "@/lib/settings";
import {
  getUserChatAgeStatus,
  MIN_CHAT_AGE,
  MAX_CHAT_MESSAGE_LENGTH,
  SAFE_CHAT_EMOJIS,
  SAFE_QUICK_REACTIONS,
} from "@/lib/chat-moderation";
import { saveWebAccountAge } from "@/lib/web-auth-client";
import { syncMySocialGovernance } from "@/lib/social-governance";
import {
  fetchCompleteServerDirectory,
  fetchChatHandshakes,
  getEffectiveHandshakeState,
  createPendingMessageRequest,
  respondToMessageRequest,
  computeDedicationStats,
  MEMBER_PROFILES_UPDATED_EVENT,
  type MemberPublicProfile,
  type ChatHandshakesDoc,
} from "@/lib/member-profiles";
import {
  fetchUserChatNetwork,
  fetchGlobalUserDirectory,
  syncMyNetworkProfile,
  sendUserChatMessage,
  toggleMessageReaction,
  blockChatUserImmediately,
  unblockChatUser,
  toggleWatchBuddy,
  getFriendshipStatus,
  getIncomingFriendRequests,
  getOutgoingFriendRequests,
  getFriendsForUser,
  getMyFriendsCount,
  sendFriendRequest,
  respondToFriendRequest,
  cancelOutgoingFriendRequest,
  removeFriend,
  reportChatHarassment,
  canMessageUser,
  getMyChatIdentity,
  getLocalBlockedUserIds,
  getLocalDmPolicy,
  getThreadReadMap,
  markThreadAsRead,
  makeCanonicalThreadId,
  getMyVisibleThreads,
  USER_CHAT_UPDATED_EVENT,
  type UserChatNetworkDoc,
  type UserChatThread,
  type NetworkUserProfile,
  type ChatMediaContext,
  type DmPrivacyPolicy,
  type OpenUserChatPayload,
} from "@/lib/user-chat-service";

const ASSET_BASE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets";

const ASSETS = {
  cardFrame: `${ASSET_BASE}/rabbit-tv-community-card-frame.jpg`,
  headerWall: `${ASSET_BASE}/rootheaderrabbittv.jpg`,
  logo: `${ASSET_BASE}/homelogo.png`,
  pillTrack: `${ASSET_BASE}/rabbit-tv-pill-track-background.jpg`,
  pillActive: `${ASSET_BASE}/rabbit-tv-pill-active-crimson.jpg`,
  pillIdle: `${ASSET_BASE}/rabbit-tv-pill-inactive-dark.jpg`,
  actionBtn: `${ASSET_BASE}/rabbit-tv-button-action-secondary.jpg`,
  // Dedicated Dark Grunge-Neon Chat Interface Asset System
  chatHeaderBar: `${ASSET_BASE}/rabbit-tv-chat-header-bar.jpg`,
  chatAvatarFrame: `${ASSET_BASE}/rabbit-tv-chat-avatar-frame.jpg`,
  chatBubbleIncoming: `${ASSET_BASE}/rabbit-tv-chat-bubble-incoming.jpg`,
  chatBubbleOutgoing: `${ASSET_BASE}/rabbit-tv-chat-bubble-outgoing.jpg`,
  chatInputBar: `${ASSET_BASE}/rabbit-tv-chat-input-bar.jpg`,
  chatBtnSend: `${ASSET_BASE}/rabbit-tv-chat-btn-send.jpg`,
  chatBtnAttach: `${ASSET_BASE}/rabbit-tv-chat-btn-attach.jpg`,
  chatEmptyState: `${ASSET_BASE}/rabbit-tv-chat-empty-state.jpg`,
  chatFadeTop: `${ASSET_BASE}/rabbit-tv-chat-fade-top.jpg`,
  chatFadeBottom: `${ASSET_BASE}/rabbit-tv-chat-fade-bottom.jpg`,
  chatTypingIndicator: `${ASSET_BASE}/rabbit-tv-chat-typing-indicator.jpg`,
};

const CHAT_WALLPAPER_STORAGE_KEY = "rabtv_chat_wallpaper_v1";

interface ChatWallpaperOption {
  id: string;
  label: string;
  url: string | null;
}

const CHAT_WALLPAPER_OPTIONS: ChatWallpaperOption[] = [
  { id: "wp-a", label: "Radio Console", url: `${ASSET_BASE}/rabbit-tv-chat-wallpaper-a.jpg` },
  { id: "wp-b", label: "Garage Lounge", url: `${ASSET_BASE}/rabbit-tv-chat-wallpaper-b.jpg` },
  { id: "wp-c", label: "Radar Station", url: `${ASSET_BASE}/rabbit-tv-chat-wallpaper-c.jpg` },
  { id: "wp-4", label: "Backdrop 4", url: `${ASSET_BASE}/Backgroundoption4.jpg` },
  { id: "wp-5", label: "Backdrop 5", url: `${ASSET_BASE}/backgroundoption5.jpg` },
  { id: "wp-7", label: "Backdrop 6", url: `${ASSET_BASE}/backgroundoption7.jpg` },
  { id: "none", label: "Pitch Dark", url: null },
];

function getSavedChatWallpaperId(): string {
  if (typeof window === "undefined") return "wp-a";
  try {
    const saved = localStorage.getItem(CHAT_WALLPAPER_STORAGE_KEY);
    if (saved && CHAT_WALLPAPER_OPTIONS.some((w) => w.id === saved)) {
      return saved;
    }
  } catch {
    // ignore
  }
  return "wp-a";
}

const MESSENGER_VIEWPORT_STYLES = `
  .rabtv-msg-backdrop {
    position: fixed;
    inset: 0;
    z-index: 150000;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(5, 4, 8, 0.88);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    padding: 0;
    box-sizing: border-box;
    overflow: hidden;
  }

  .rabtv-msg-shell {
    position: relative;
    width: 100vw;
    height: 100vh;
    height: 100dvh;
    max-width: 100vw;
    max-height: 100dvh;
    display: flex;
    flex-direction: column;
    background-color: #0b0a0e;
    overflow: hidden;
    box-sizing: border-box;
    padding-top: env(safe-area-inset-top, 0px);
    padding-bottom: env(safe-area-inset-bottom, 0px);
    padding-left: env(safe-area-inset-left, 0px);
    padding-right: env(safe-area-inset-right, 0px);
  }

  .rabtv-msg-frame-bg {
    position: absolute;
    inset: 0;
    background-image: url("${ASSETS.cardFrame}");
    background-size: 100% 100%;
    background-repeat: no-repeat;
    opacity: 0.24;
    filter: var(--rabtv-wrap-filter);
    pointer-events: none;
    z-index: 0;
  }

  .rabtv-msg-header {
    position: relative;
    z-index: 10;
    flex: 0 0 auto;
    min-height: clamp(52px, 7.2dvh, 68px);
    padding: clamp(7px, 1.2dvh, 12px) clamp(10px, 2vw, 20px);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.12);
    background-color: rgba(12, 10, 14, 0.94);
    overflow: hidden;
    box-sizing: border-box;
  }

  .rabtv-msg-header-wall {
    position: absolute;
    inset: 0;
    background-image: url("${ASSETS.headerWall}");
    background-size: cover;
    background-position: center center;
    opacity: 0.34;
    pointer-events: none;
    z-index: 0;
  }

  .rabtv-msg-tabs-bar {
    position: relative;
    z-index: 10;
    flex: 0 0 auto;
    padding: clamp(5px, 0.9dvh, 9px) clamp(10px, 2vw, 18px);
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    background-color: rgba(10, 9, 13, 0.90);
    box-sizing: border-box;
  }

  .rabtv-msg-pill-track {
    position: relative;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: clamp(4px, 1vw, 8px);
    padding: 4px;
    border-radius: 16px;
    overflow: hidden;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background-image: url("${ASSETS.pillTrack}");
    background-size: 100% 100%;
  }

  .rabtv-msg-body {
    position: relative;
    z-index: 10;
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    overflow: hidden;
    box-sizing: border-box;
  }

  .rabtv-msg-rail {
    flex: 1 1 100%;
    width: 100%;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: rgba(10, 9, 14, 0.78);
  }

  .rabtv-msg-stage {
    flex: 1 1 100%;
    width: 100%;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: rgba(7, 6, 10, 0.86);
  }

  .rabtv-msg-pane-hidden {
    display: none !important;
  }

  .rabtv-msg-scroll {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior: contain;
    box-sizing: border-box;
  }

  .rabtv-msg-active-strip {
    display: flex;
    align-items: center;
    gap: 10px;
    overflow-x: auto;
    overflow-y: hidden;
    padding: 8px 12px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    scrollbar-width: none;
    flex: 0 0 auto;
    box-sizing: border-box;
  }
  .rabtv-msg-active-strip::-webkit-scrollbar {
    display: none;
  }

  .rabtv-msg-bubble {
    max-width: min(82%, 510px);
    min-width: 0;
    overflow-wrap: anywhere;
    word-break: break-word;
    white-space: pre-wrap;
    box-sizing: border-box;
  }

  .rabtv-msg-composer {
    flex: 0 0 auto;
    padding: clamp(7px, 1.1dvh, 12px) clamp(10px, 2vw, 18px);
    border-top: 1px solid rgba(255, 255, 255, 0.12);
    background: rgba(12, 10, 16, 0.97);
    box-sizing: border-box;
  }

  .rabtv-msg-emoji-tray {
    max-height: clamp(128px, 24dvh, 196px);
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
  }

  @keyframes rabtvMsgBackdropIn { from { opacity: 0; } to { opacity: 1; } }
  @keyframes rabtvMsgShellPop {
    0% { opacity: 0; transform: translate3d(0, 18px, 0) scale(0.955); }
    100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
  }
  @keyframes rabtvMsgSheetUp {
    0% { opacity: 0; transform: translate3d(0, 20px, 0) scale(0.96); }
    100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
  }
  @keyframes rabtvMsgDropIn {
    0% { opacity: 0; transform: translate3d(0, -8px, 0) scale(0.97); }
    100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
  }
  @keyframes rabtvMsgBubbleInL {
    0% { opacity: 0; transform: translate3d(-12px, 5px, 0) scale(0.97); }
    100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
  }
  @keyframes rabtvMsgBubbleInR {
    0% { opacity: 0; transform: translate3d(12px, 5px, 0) scale(0.97); }
    100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
  }

  .rabtv-msg-backdrop {
    animation: rabtvMsgBackdropIn 180ms ease-out forwards;
  }
  .rabtv-msg-shell {
    animation: rabtvMsgShellPop 260ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }
  .rabtv-msg-sheet {
    animation: rabtvMsgSheetUp 230ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }
  .rabtv-msg-drop {
    animation: rabtvMsgDropIn 190ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }
  .rabtv-msg-bubble-in-l {
    animation: rabtvMsgBubbleInL 210ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }
  .rabtv-msg-bubble-in-r {
    animation: rabtvMsgBubbleInR 210ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }

  .rabtv-msg-pop-row {
    position: relative;
    transition: transform 195ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 195ms ease, border-color 180ms ease, background-color 180ms ease;
    will-change: transform;
  }
  .rabtv-msg-pop-row:hover,
  .rabtv-msg-pop-row:focus-visible,
  .rabtv-msg-pop-row:focus-within {
    transform: translateY(-2px) scale(1.028);
    box-shadow: 0 12px 26px rgba(0, 0, 0, 0.78), 0 0 20px var(--rabtv-neon-glow);
    z-index: 12;
  }
  .rabtv-msg-pop-row:active {
    transform: scale(0.98);
  }
  .rabtv-msg-avatar-pop {
    transition: transform 190ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .rabtv-msg-avatar-pop:hover,
  .rabtv-msg-avatar-pop:focus-visible {
    transform: translateY(-3px) scale(1.12);
    z-index: 12;
  }
  .rabtv-msg-art-btn {
    position: relative;
    overflow: hidden;
    background-color: #141218;
    contain: layout paint;
    transition: transform 170ms cubic-bezier(0.22, 1, 0.36, 1), filter 160ms ease;
  }
  .rabtv-msg-art-btn:hover,
  .rabtv-msg-art-btn:focus-visible {
    transform: scale(1.06);
  }
  @media (prefers-reduced-motion: reduce) {
    .rabtv-msg-backdrop, .rabtv-msg-shell, .rabtv-msg-sheet, .rabtv-msg-drop, .rabtv-msg-bubble-in-l, .rabtv-msg-bubble-in-r {
      animation: none !important;
    }
    .rabtv-msg-pop-row, .rabtv-msg-avatar-pop, .rabtv-msg-art-btn {
      transition: none !important;
    }
  }

  @media (min-width: 768px) {
    .rabtv-msg-backdrop {
      padding: clamp(10px, 2.2dvh, 26px) clamp(12px, 2.4vw, 30px);
    }

    .rabtv-msg-shell {
      width: min(96vw, 1180px);
      height: min(91dvh, 820px);
      border-radius: 26px;
      border: 1.5px solid rgba(255, 255, 255, 0.18);
      box-shadow: 0 28px 90px rgba(0, 0, 0, 0.94), 0 0 38px var(--rabtv-neon-glow);
    }

    .rabtv-msg-rail {
      flex: 0 0 clamp(270px, 32vw, 360px);
      max-width: clamp(270px, 32vw, 360px);
      border-right: 1px solid rgba(255, 255, 255, 0.10);
    }

    .rabtv-msg-stage {
      flex: 1 1 auto;
    }

    .rabtv-msg-pane-hidden {
      display: flex !important;
    }

    .rabtv-msg-bubble {
      max-width: min(72%, 530px);
    }
  }

  /* Armored Chat Header Skin (Pixel-Calibrated 108% x 140% past outer margin) */
  .rabtv-msg-header-bar-art {
    position: absolute;
    inset: 0;
    background-image: url("${ASSETS.chatHeaderBar}");
    background-size: 108% 140%;
    background-position: center center;
    background-repeat: no-repeat;
    opacity: 0.46;
    pointer-events: none;
    z-index: 0;
  }

  /* Circular Armored Neon Avatar Frame */
  .rabtv-msg-avatar-ring {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 9999px;
    padding: 3.5px;
    background-color: #0b0a0e;
    background-image: url("${ASSETS.chatAvatarFrame}");
    background-size: 132% 132%;
    background-position: center center;
    background-repeat: no-repeat;
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.85);
    flex-shrink: 0;
  }

  /* Full-Messenger Selectable Wallpaper Behind BOTH Main Messages List AND Chat Stage! */
  .rabtv-msg-body {
    position: relative;
  }
  .rabtv-msg-body-wallpaper {
    position: absolute;
    inset: 0;
    background-size: cover;
    background-position: center center;
    background-repeat: no-repeat;
    pointer-events: none;
    z-index: 0;
    transition: background-image 260ms ease, opacity 260ms ease;
  }
  .rabtv-msg-body-scrim {
    position: absolute;
    inset: 0;
    background: radial-gradient(
      ellipse 94% 88% at 38% 50%,
      rgba(9, 8, 12, 0.52) 0%,
      rgba(9, 8, 12, 0.42) 55%,
      rgba(7, 6, 10, 0.68) 100%
    );
    pointer-events: none;
    z-index: 1;
  }
  .rabtv-msg-rail {
    position: relative;
    z-index: 5;
    background: rgba(10, 9, 14, 0.52) !important;
  }
  .rabtv-msg-stage {
    position: relative;
    z-index: 5;
    background: transparent !important;
  }

  /* Scroll Feed Wrapper with Top & Bottom Grunge Fade Overlays */
  .rabtv-msg-feed-wrap {
    position: relative;
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    z-index: 5;
  }
  .rabtv-msg-fade-top {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 32px;
    background-image: url("${ASSETS.chatFadeTop}");
    background-size: 100% 100%;
    background-repeat: no-repeat;
    opacity: 0.82;
    -webkit-mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 0) 100%);
    mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 0) 100%);
    pointer-events: none;
    z-index: 12;
  }
  .rabtv-msg-fade-bottom {
    position: absolute;
    bottom: 0;
    left: 0;
    right: 0;
    height: 32px;
    background-image: url("${ASSETS.chatFadeBottom}");
    background-size: 100% 100%;
    background-repeat: no-repeat;
    opacity: 0.82;
    -webkit-mask-image: linear-gradient(to top, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 0) 100%);
    mask-image: linear-gradient(to top, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 0) 100%);
    pointer-events: none;
    z-index: 12;
  }

  /* Pixel-Calibrated Armored Incoming (Cyan) & Outgoing (Crimson) Chat Bubbles (Zero Outer Box Margin!) */
  .rabtv-msg-bubble-armored {
    position: relative;
    overflow: hidden;
    min-width: 112px;
    border-radius: 14px;
    border: 0 !important;
    background-color: transparent;
    background-repeat: no-repeat;
    filter: drop-shadow(0 6px 16px rgba(0, 0, 0, 0.85));
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.98);
  }
  .rabtv-msg-bubble-armored--in {
    background-image:
      linear-gradient(180deg, rgba(8, 12, 16, 0.34), rgba(8, 12, 16, 0.48)),
      url("${ASSETS.chatBubbleIncoming}");
    background-size: 115% 136%;
    background-position: 50% 60%;
    padding: 15px 22px 24px 24px;
  }
  .rabtv-msg-bubble-armored--out {
    background-image:
      linear-gradient(180deg, rgba(16, 8, 10, 0.32), rgba(16, 8, 10, 0.48)),
      url("${ASSETS.chatBubbleOutgoing}");
    background-size: 118% 142%;
    background-position: 50% 60%;
    padding: 15px 24px 24px 22px;
  }

  /* Pixel-Calibrated Armored Chat Row Cards (Main Messages List & Directory) */
  .rabtv-msg-row-card {
    background-color: rgba(11, 10, 14, 0.84);
    background-image:
      linear-gradient(180deg, rgba(11, 10, 15, 0.62), rgba(11, 10, 15, 0.78)),
      url("${ASSETS.actionBtn}");
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
  }
  .rabtv-msg-row-card--active {
    background-image:
      linear-gradient(180deg, rgba(8, 22, 30, 0.56), rgba(8, 14, 22, 0.72)),
      url("${ASSETS.chatBubbleIncoming}");
    background-size: 116% 148%;
    background-position: 50% 42%;
  }

  /* Pixel-Calibrated Armored Input / Search Bar (112% x 176% crops out black outer margin!) */
  .rabtv-msg-input-shell {
    position: relative;
    flex: 1 1 auto;
    min-width: 0;
    min-height: 48px;
    border-radius: 9999px;
    background-color: #0b0a0e;
    background-image:
      linear-gradient(180deg, rgba(10, 10, 14, 0.28), rgba(10, 10, 14, 0.44)),
      url("${ASSETS.chatInputBar}");
    background-size: 112% 176%;
    background-position: center center;
    background-repeat: no-repeat;
    overflow: hidden;
    display: flex;
    align-items: center;
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.75);
  }
  .rabtv-msg-input-shell--sm {
    min-height: 40px;
  }
  .rabtv-msg-input-field {
    position: relative;
    z-index: 5;
    width: 100%;
    min-width: 0;
    min-height: 44px;
    max-height: 96px;
    resize: none;
    background: transparent !important;
    border: 0 !important;
    padding: 11px 24px !important;
    color: #ffffff;
    font-size: 14px;
    font-weight: 600;
    line-height: 1.3;
  }
  .rabtv-msg-input-field--search {
    min-height: 38px;
    padding: 8px 22px !important;
    font-size: 12.5px;
  }
  .rabtv-msg-input-field:focus {
    outline: none;
  }

  /* Pixel-Calibrated Armored Send Button (142% x 142% fills square edge-to-edge!) */
  .rabtv-msg-send-btn {
    position: relative;
    width: 48px;
    height: 48px;
    border-radius: 13px;
    background-color: #0b0a0e;
    background-image: url("${ASSETS.chatBtnSend}");
    background-size: 142% 142%;
    background-position: center center;
    background-repeat: no-repeat;
    border: 0;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.88), 0 0 14px rgba(239, 68, 68, 0.30);
    cursor: pointer;
    flex-shrink: 0;
    transition: transform 150ms ease, filter 150ms ease, opacity 150ms ease;
  }
  .rabtv-msg-send-btn:hover:not(:disabled) {
    transform: scale(1.06);
    filter: brightness(1.12);
  }
  .rabtv-msg-send-btn:active:not(:disabled) {
    transform: scale(0.95);
  }

  /* Pixel-Calibrated Armored Typing / Transmitting Indicator Pill (204% x 194%) */
  .rabtv-msg-typing-pill {
    width: 92px;
    height: 38px;
    border-radius: 9999px;
    background-color: #0b0a0e;
    background-image: url("${ASSETS.chatTypingIndicator}");
    background-size: 204% 194%;
    background-position: center center;
    background-repeat: no-repeat;
    border: 0;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.85);
  }

  /* Feathered Empty-State Illustration Card */
  .rabtv-msg-empty-art {
    width: min(100%, 400px);
    aspect-ratio: 16 / 9;
    border-radius: 20px;
    overflow: hidden;
    border: 1px solid rgba(255, 255, 255, 0.14);
    box-shadow: 0 18px 46px rgba(0, 0, 0, 0.88);
    background-color: #0b0a0e;
  }

  /* Short Landscape Phone Optimization (Fixes cramped 45px message area in landscape!) */
  @media (max-height: 540px) {
    .rabtv-msg-header { min-height: 42px; padding: 3px 10px; }
    .rabtv-msg-header-sub { display: none !important; }
    .rabtv-msg-tabs-bar { padding: 3px 10px; }
    .rabtv-msg-tabs-bar button { height: 34px !important; }
    .rabtv-msg-thread-bar { padding: 4px 10px !important; }
    .rabtv-msg-active-strip { padding: 4px 10px; }
    .rabtv-msg-composer { padding: 5px 10px; }
    .rabtv-msg-composer-footer { display: none !important; }
    .rabtv-msg-empty-art { width: min(100%, 240px); }
  }
`;

function formatShortTime(ts: number): string {
  try {
    const d = new Date(ts);
    const diffMs = Date.now() - ts;
    if (diffMs < 60_000) return "Just now";
    if (diffMs < 24 * 60 * 60 * 1000) {
      return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    }
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

function isRecentlyActive(ts: number): boolean {
  return Date.now() - (ts || 0) < 15 * 60 * 1000;
}

const REPORT_REASONS = [
  "Harassment or Bullying",
  "Sexual Content or Inappropriate Behavior",
  "Hate Speech or Slurs",
  "Phone Number, Link, or Off-Platform Solicitation",
  "Underage User Concern (Under 18)",
];

export function UserChatModal({
  isOpen,
  initialPayload,
  appTheme,
  onClose,
}: {
  isOpen: boolean;
  initialPayload?: OpenUserChatPayload | null;
  appTheme: AppTheme;
  onClose: () => void;
}) {
  // FAIL-CLOSED 16+ & KIDS-LOCK GUARD
  const [ageStatus, setAgeStatus] = useState(() => getUserChatAgeStatus());
  const chatAllowed = ageStatus.allowed;
  const needsWebAgePrompt = !chatAllowed && ageStatus.reason === "age_missing";
  const [agePromptInput, setAgePromptInput] = useState("");
  const [agePromptError, setAgePromptError] = useState<string | null>(null);
  const [agePromptSaving, setAgePromptSaving] = useState(false);

  // Complete Server Directory + Handshakes + Rich Profiles
  const [serverMembers, setServerMembers] = useState<MemberPublicProfile[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, MemberPublicProfile>>({});
  const [handshakesDoc, setHandshakesDoc] = useState<ChatHandshakesDoc>({
    v: 1,
    updatedAt: 0,
    handshakes: {},
  });
  const [handshakeBusy, setHandshakeBusy] = useState(false);
  const [railSearch, setRailSearch] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setAgeStatus(getUserChatAgeStatus());
    void syncMySocialGovernance(false).then(() => {
      setAgeStatus(getUserChatAgeStatus());
    });
  }, [isOpen]);

  const [tab, setTab] = useState<"chats" | "network" | "safety">("chats");
  const [doc, setDoc] = useState<UserChatNetworkDoc>({
    v: 1,
    updatedAt: 0,
    users: {},
    threads: {},
  });
  const [loading, setLoading] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Active conversation
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedUserName, setSelectedUserName] = useState<string>("");
  const [selectedUserMascot, setSelectedUserMascot] = useState<string>("🐰");
  const [pendingContext, setPendingContext] = useState<ChatMediaContext | null>(null);
  const [mobileShowStage, setMobileShowStage] = useState(false);

  // Composer + Safe Emoji Picker + Message Reactions
  const [draftText, setDraftText] = useState("");
  const [sending, setSending] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [reactingMessageId, setReactingMessageId] = useState<string | null>(null);
  const [chatWallpaperId, setChatWallpaperId] = useState<string>(() =>
    getSavedChatWallpaperId()
  );
  const [showWallpaperPicker, setShowWallpaperPicker] = useState(false);
  const [showFriendRequestsPanel, setShowFriendRequestsPanel] = useState(false);
  const [friendActionBusy, setFriendActionBusy] = useState(false);
  const [confirmRemoveFriendInThread, setConfirmRemoveFriendInThread] = useState(false);

  const activeWallpaper = useMemo(
    () =>
      CHAT_WALLPAPER_OPTIONS.find((w) => w.id === chatWallpaperId) ||
      CHAT_WALLPAPER_OPTIONS[0],
    [chatWallpaperId]
  );

  const handleSelectWallpaper = (id: string) => {
    setChatWallpaperId(id);
    try {
      localStorage.setItem(CHAT_WALLPAPER_STORAGE_KEY, id);
    } catch {
      // ignore
    }
    const chosen = CHAT_WALLPAPER_OPTIONS.find((w) => w.id === id);
    if (chosen) flashToast(`🖼️ Chat wallpaper: ${chosen.label}`);
  };

  // Full Grunge-Neon Facebook-Style Public Profile Page State
  const [viewingProfile, setViewingProfile] = useState<MemberPublicProfile | null>(null);

  // Directory Search & Privacy Policy
  const [searchTerm, setSearchTerm] = useState("");
  const [dmPolicy, setDmPolicy] = useState<DmPrivacyPolicy>(() => getLocalDmPolicy());

  // Instant Report & Block Modals
  const [reportTarget, setReportTarget] = useState<{
    userId: string;
    userName: string;
    messageSnippet?: string;
    threadId?: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);
  const [reportBusy, setReportBusy] = useState(false);

  const [confirmBlockTarget, setConfirmBlockTarget] = useState<{
    userId: string;
    userName: string;
  } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const me = getMyChatIdentity();

  const flashToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 3400);
  };

  // Escape key closes topmost sheet cleanly
  useEffect(() => {
    if (!isOpen || !chatAllowed) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (reportTarget) setReportTarget(null);
        else if (viewingProfile) setViewingProfile(null);
        else if (confirmBlockTarget) setConfirmBlockTarget(null);
        else if (showFriendRequestsPanel) setShowFriendRequestsPanel(false);
        else if (showWallpaperPicker) setShowWallpaperPicker(false);
        else if (showEmojiPicker) setShowEmojiPicker(false);
        else if (reactingMessageId) setReactingMessageId(null);
        else if (mobileShowStage && window.innerWidth < 768) setMobileShowStage(false);
        else onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    isOpen,
    chatAllowed,
    reportTarget,
    viewingProfile,
    confirmBlockTarget,
    showFriendRequestsPanel,
    showWallpaperPicker,
    showEmojiPicker,
    reactingMessageId,
    mobileShowStage,
    onClose,
  ]);

  // Apply incoming launch payload
  useEffect(() => {
    if (!isOpen || !chatAllowed) return;
    if (initialPayload?.initialTab) setTab(initialPayload.initialTab);
    else setTab("chats");
    if (initialPayload?.openFriendRequests) {
      setShowFriendRequestsPanel(true);
      setShowWallpaperPicker(false);
    }

    if (initialPayload?.targetUserId && initialPayload.targetUserId !== me.userId) {
      setSelectedUserId(initialPayload.targetUserId);
      setSelectedUserName(initialPayload.targetUserName || "Member");
      setSelectedUserMascot(initialPayload.targetMascot || "🐰");
      setPendingContext(initialPayload.mediaContext || null);
      setMobileShowStage(true);
      setComposerError(null);
    }
  }, [isOpen, chatAllowed, initialPayload, me.userId]);

  // Initial sync + 16s background poll while open (Loads ALL Server Users + Handshakes!)
  useEffect(() => {
    if (!isOpen || !chatAllowed) return;
    let cancelled = false;

    const loadAll = async (force = false) => {
      if (force) setLoading(true);
      const res = await fetchUserChatNetwork({ force, maxAgeMs: 9_000 });
      if (cancelled) return;
      setDoc(res.doc);
      setSyncError(res.ok ? null : res.error || null);

      const [completeDir, legacyDir, hsDoc] = await Promise.all([
        fetchCompleteServerDirectory({ force, existingChatDoc: res.doc }).catch(() => ({
          members: [],
          profilesById: {},
        })),
        fetchGlobalUserDirectory({ force, existingDoc: res.doc }).catch(() => []),
        fetchChatHandshakes(force).catch(() => ({ v: 1 as const, updatedAt: 0, handshakes: {} })),
      ]);

      if (cancelled) return;

      // Merge any extra users from legacyDir into completeDir so literally EVERY user appears!
      const mergedByHandle = new Map<string, MemberPublicProfile>();
      const byId: Record<string, MemberPublicProfile> = { ...completeDir.profilesById };

      for (const m of completeDir.members) {
        const key = m.displayName.trim().toLowerCase();
        mergedByHandle.set(key, m);
        byId[m.userId] = m;
      }
      for (const lu of legacyDir as NetworkUserProfile[]) {
        if (!lu?.displayName) continue;
        const key = lu.displayName.trim().toLowerCase();
        if (!mergedByHandle.has(key)) {
          const prof: MemberPublicProfile = {
            userId: lu.userId,
            displayName: lu.displayName,
            username: lu.username || lu.displayName,
            mascot: lu.mascot || "🐰",
            joinedAt: lu.lastActiveAt || Date.now(),
            lastActiveAt: lu.lastActiveAt || Date.now(),
            source: lu.source,
            platformLabel: lu.platformLabel,
            bio: lu.bio,
            watchLaterNote: lu.watchLaterNote,
          };
          mergedByHandle.set(key, prof);
          byId[prof.userId] = prof;
        } else if (!byId[lu.userId]) {
          byId[lu.userId] = mergedByHandle.get(key)!;
        }
      }

      const sortedMembers = Array.from(mergedByHandle.values()).sort(
        (a, b) => (b.lastActiveAt || 0) - (a.lastActiveAt || 0)
      );

      setServerMembers(sortedMembers);
      setProfilesById(byId);
      setHandshakesDoc(hsDoc);
      setLoading(false);
    };

    // Throttle profile heartbeat PATCH to once every 5 min so opening Messenger
    // never collides with an immediate message send on the GitHub Gist relay!
    const lastProfileSyncTs = Number(
      sessionStorage.getItem("rabtv_chat_last_profile_sync_ts") || "0"
    );
    if (Date.now() - lastProfileSyncTs > 5 * 60 * 1000) {
      sessionStorage.setItem("rabtv_chat_last_profile_sync_ts", String(Date.now()));
      void syncMyNetworkProfile().then((r) => {
        if (!cancelled) setDoc(r.doc);
      });
    }
    void loadAll(true);

    const timer = window.setInterval(() => {
      if (!document.hidden) void loadAll(false);
    }, 16_000);

    const onUpdated = () => void loadAll(false);
    window.addEventListener(USER_CHAT_UPDATED_EVENT, onUpdated);
    window.addEventListener(MEMBER_PROFILES_UPDATED_EVENT, onUpdated);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener(USER_CHAT_UPDATED_EVENT, onUpdated);
      window.removeEventListener(MEMBER_PROFILES_UPDATED_EVENT, onUpdated);
    };
  }, [isOpen, chatAllowed, me.userId]);

  const blockedSet = useMemo(() => {
    return new Set([
      ...getLocalBlockedUserIds(),
      ...(doc.users[me.userId]?.blockedIds || []),
    ]);
  }, [doc, me.userId]);

  const myFriendsList = useMemo(
    () => getFriendsForUser(doc, me.userId, me.displayName),
    [doc, me.userId, me.displayName]
  );

  const myBuddiesSet = useMemo(() => {
    const set = new Set<string>();
    for (const f of myFriendsList) {
      set.add(f.userId);
    }
    for (const m of serverMembers) {
      if (getFriendshipStatus(doc, m.userId, m.displayName) === "friends") {
        set.add(m.userId);
      }
    }
    return set;
  }, [doc, myFriendsList, serverMembers]);

  const incomingFriendRequests = useMemo(
    () => getIncomingFriendRequests(doc),
    [doc]
  );

  const outgoingFriendRequests = useMemo(
    () => getOutgoingFriendRequests(doc),
    [doc]
  );

  const visibleThreads = useMemo(() => getMyVisibleThreads(doc), [doc]);
  const readMap = useMemo(() => getThreadReadMap(), [doc, selectedUserId]);

  // Count incoming pending Message Requests waiting for my "Yes"
  const incomingRequestsCount = useMemo(() => {
    let count = 0;
    for (const t of visibleThreads) {
      const otherId = t.participants.find((id) => id !== me.userId) || null;
      const hs = getEffectiveHandshakeState({
        threadId: t.id,
        handshakesDoc,
        thread: t,
        myUserId: me.userId,
        otherUserId: otherId,
        myBuddiesSet,
      });
      if (hs.isIncomingPendingForMe) count++;
    }
    return count;
  }, [visibleThreads, handshakesDoc, me.userId, myBuddiesSet]);

  const activeThreadId = selectedUserId
    ? makeCanonicalThreadId(me.userId, selectedUserId)
    : null;
  const activeThread: UserChatThread | null =
    activeThreadId && doc.threads[activeThreadId] ? doc.threads[activeThreadId] : null;

  const activeHandshake = useMemo(
    () =>
      getEffectiveHandshakeState({
        threadId: activeThreadId,
        handshakesDoc,
        thread: activeThread,
        myUserId: me.userId,
        otherUserId: selectedUserId,
        otherUserName: selectedUserName,
        myBuddiesSet,
      }),
    [
      activeThreadId,
      handshakesDoc,
      activeThread,
      me.userId,
      selectedUserId,
      selectedUserName,
      myBuddiesSet,
    ]
  );

  useEffect(() => {
    setComposerError(null);
    setConfirmRemoveFriendInThread(false);
  }, [selectedUserId, activeHandshake.isOutgoingPendingFromMe, activeHandshake.status]);

  useEffect(() => {
    if (!isOpen || !activeThread || activeHandshake.isIncomingPendingForMe) return;
    markThreadAsRead(activeThread.id, activeThread.updatedAt || Date.now());
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [
    isOpen,
    activeThread?.id,
    activeThread?.messages?.length,
    activeHandshake.isIncomingPendingForMe,
  ]);

  // ALL non-blocked server members (excluding self) — NEVER filtered down to 1!
  const allOtherMembers = useMemo(() => {
    const myNorm = me.displayName.trim().toLowerCase();
    return serverMembers.filter((m) => {
      if (m.userId === me.userId) return false;
      if (m.displayName.trim().toLowerCase() === myNorm) return false;
      if (blockedSet.has(m.userId)) return false;
      return true;
    });
  }, [serverMembers, me.userId, me.displayName, blockedSet]);

  const filterMembersByQuery = (list: MemberPublicProfile[], qRaw: string) => {
    const q = qRaw.trim().toLowerCase();
    const sorted = [...list].sort((a, b) => {
      const aFriend = myBuddiesSet.has(a.userId) ? 1 : 0;
      const bFriend = myBuddiesSet.has(b.userId) ? 1 : 0;
      if (aFriend !== bFriend) return bFriend - aFriend;
      return (b.lastActiveAt || 0) - (a.lastActiveAt || 0);
    });
    if (!q) return sorted;
    return sorted.filter((u) => {
      const haystack = [
        u.displayName,
        u.username || "",
        u.country || "",
        u.cityRegion || "",
        u.bio || "",
        u.favoriteMovie || "",
        u.favoriteShow || "",
        ...(u.favoriteGenres || []),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  };

  const networkDirectory = useMemo(
    () => filterMembersByQuery(allOtherMembers, searchTerm),
    [allOtherMembers, searchTerm, myBuddiesSet]
  );

  const railQuickMatches = useMemo(() => {
    if (!railSearch.trim()) return [];
    return filterMembersByQuery(allOtherMembers, railSearch).slice(0, 10);
  }, [allOtherMembers, railSearch, myBuddiesSet]);

  const activeStripMembers = useMemo(() => {
    return allOtherMembers.slice(0, 18);
  }, [allOtherMembers]);

  const myProfileObject = useMemo<MemberPublicProfile>(() => {
    const existing = profilesById[me.userId];
    return {
      ...(existing || {}),
      userId: me.userId,
      displayName: me.displayName,
      username: me.displayName,
      mascot: me.mascot || existing?.mascot || "🐰",
      joinedAt: existing?.joinedAt || Date.now(),
      lastActiveAt: Date.now(),
    };
  }, [profilesById, me.userId, me.displayName, me.mascot]);

  const blockedList = useMemo(() => {
    return Array.from(blockedSet).map((id) => ({
      userId: id,
      displayName:
        profilesById[id]?.displayName || doc.users[id]?.displayName || `Member (${id.slice(-5)})`,
      mascot: profilesById[id]?.mascot || doc.users[id]?.mascot || "🚫",
    }));
  }, [blockedSet, profilesById, doc.users]);

  if (!isOpen || (!chatAllowed && !needsWebAgePrompt)) {
    return null;
  }

  const handleConfirmWebAge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (agePromptSaving) return;
    const parsed = parseInt(agePromptInput.trim(), 10);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 120) {
      setAgePromptError("Please enter a valid age between 1 and 120.");
      return;
    }
    setAgePromptSaving(true);
    setAgePromptError(null);
    try {
      try {
        localStorage.setItem("rabtv_user_age", String(parsed));
      } catch {
        // ignore
      }
      await saveWebAccountAge(parsed);
      window.dispatchEvent(new Event("rabtv_settings_updated"));
      const nextStatus = getUserChatAgeStatus();
      setAgeStatus(nextStatus);
      if (!nextStatus.allowed) {
        setAgePromptError(
          `Community Chat requires members to be at least ${MIN_CHAT_AGE} years old. Closing chat for your safety.`
        );
        window.setTimeout(() => onClose(), 1800);
      }
    } finally {
      setAgePromptSaving(false);
    }
  };

  if (needsWebAgePrompt) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Confirm Age for Rabbit Messenger"
        data-theme={appTheme}
        className="rabtv-msg-backdrop"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <style>{MESSENGER_VIEWPORT_STYLES}</style>
        <div className="w-full max-w-md rounded-3xl border border-white/20 bg-zinc-950 p-6 text-white shadow-2xl space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <img src={ASSETS.logo} alt="RABBiT TV" className="h-8 w-auto" />
              <h2 className="text-base font-black uppercase tracking-wide text-cyan-300">
                16+ Age Confirmation
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
          <p className="text-xs text-zinc-300 leading-relaxed">
            Rabbit Messenger &amp; Movie Club Chat is strictly for members aged{" "}
            <strong className="text-amber-300">{MIN_CHAT_AGE}+</strong>. Confirm your age once to save it to your account and unlock Community Chat across your devices.
          </p>
          {agePromptError && (
            <div className="rounded-xl border border-red-400/60 bg-red-950/85 px-3 py-2 text-xs font-bold text-red-100">
              {agePromptError}
            </div>
          )}
          <form onSubmit={handleConfirmWebAge} className="space-y-3">
            <input
              type="number"
              min={1}
              max={120}
              inputMode="numeric"
              value={agePromptInput}
              onChange={(e) => setAgePromptInput(e.target.value)}
              placeholder="Enter your age (e.g. 28)"
              className="w-full h-12 rounded-xl border border-white/20 bg-black/85 px-4 text-base font-bold text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-cyan-400"
              required
            />
            <button
              type="submit"
              disabled={agePromptSaving}
              className="w-full h-12 rounded-2xl bg-gradient-to-r from-red-600 via-rose-600 to-amber-500 hover:brightness-110 text-xs font-black uppercase tracking-wider text-white cursor-pointer disabled:opacity-50"
            >
              {agePromptSaving ? "Verifying..." : "✓ Save Age & Open Messenger"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const openConversation = (
    userId: string,
    displayName: string,
    mascot?: string,
    mediaCtx?: ChatMediaContext | null
  ) => {
    if (blockedSet.has(userId)) {
      flashToast("Unblock this user in Safety before messaging them.");
      return;
    }
    setViewingProfile(null);
    setSelectedUserId(userId);
    setSelectedUserName(displayName);
    setSelectedUserMascot(mascot || "🐰");
    if (mediaCtx !== undefined) setPendingContext(mediaCtx);
    setComposerError(null);
    setShowEmojiPicker(false);
    setReactingMessageId(null);
    setTab("chats");
    setMobileShowStage(true);
    const tid = makeCanonicalThreadId(me.userId, userId);
    markThreadAsRead(tid, Date.now());
  };

  const openMemberProfilePage = (
    userId: string,
    fallbackName?: string,
    fallbackMascot?: string
  ) => {
    if (!userId) return;
    if (userId === me.userId) {
      setViewingProfile(myProfileObject);
      return;
    }
    const existing =
      profilesById[userId] ||
      allOtherMembers.find(
        (m) =>
          m.userId === userId ||
          (fallbackName && m.displayName.toLowerCase() === fallbackName.toLowerCase())
      );

    if (existing) {
      setViewingProfile(existing);
      return;
    }

    const chatFallback = doc.users[userId];
    setViewingProfile({
      userId,
      displayName: chatFallback?.displayName || fallbackName || "Member",
      username: chatFallback?.displayName || fallbackName || "Member",
      mascot: chatFallback?.mascot || fallbackMascot || "🐰",
      joinedAt: chatFallback?.lastActiveAt || Date.now(),
      lastActiveAt: chatFallback?.lastActiveAt || Date.now(),
      bio: chatFallback?.bio,
      watchLaterNote: chatFallback?.watchLaterNote,
    });
  };

  const handleSendText = async (overrideText?: string) => {
    if (sending || !selectedUserId) return;
    setComposerError(null);

    // Prevent follow-up spam while waiting for first-time recipient acceptance
    if (activeHandshake.isOutgoingPendingFromMe) {
      setComposerError(
        `Waiting for ${selectedUserName} to accept your message request before two-way chat unlocks.`
      );
      return;
    }
    if (activeHandshake.status === "declined") {
      setComposerError(`${selectedUserName} declined this message request.`);
      return;
    }

    const text = (overrideText !== undefined ? overrideText : draftText).trim();
    if (!text) return;

    const isFirstContact =
      activeHandshake.status === "none" && !myBuddiesSet.has(selectedUserId);

    setSending(true);
    try {
      const payload = {
        targetUserId: selectedUserId,
        targetUserName: selectedUserName || "Member",
        targetMascot: selectedUserMascot,
        rawText: text,
        mediaContext: pendingContext || undefined,
      };
      let res = await sendUserChatMessage(payload);

      // Auto-retry once after short backoff if relay had a transient GitHub Gist write conflict
      if (
        !res.ok &&
        !res.underageRemoved &&
        /relay|network|timeout|conflict|409|422|failed/i.test(res.error || "")
      ) {
        await new Promise((resolve) => window.setTimeout(resolve, 1100));
        res = await sendUserChatMessage(payload);
      }

      if (res.underageRemoved) {
        setDraftText("");
        onClose();
        return;
      }

      if (!res.ok) {
        setComposerError(res.error || "Message failed to deliver to relay.");
        return;
      }

      setComposerError(null);
      if (res.doc) setDoc(res.doc);
      if (overrideText === undefined) setDraftText("");
      setPendingContext(null);
      setShowEmojiPicker(false);

      // Register formal pending Message Request on first-time contact!
      if (isFirstContact && activeThreadId) {
        const hsRes = await createPendingMessageRequest({
          threadId: activeThreadId,
          initiatorId: me.userId,
          initiatorName: me.displayName,
          recipientId: selectedUserId,
          recipientName: selectedUserName || "Member",
        });
        setHandshakesDoc(hsRes.doc);
        flashToast(
          `📩 Message request sent to ${selectedUserName}! Two-way chat unlocks when they accept.`
        );
      }

      window.setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 60);
    } finally {
      setSending(false);
    }
  };

  const handleRespondHandshake = async (decision: "accepted" | "declined") => {
    if (!activeThreadId || !selectedUserId || handshakeBusy) return;
    setHandshakeBusy(true);
    try {
      const res = await respondToMessageRequest(activeThreadId, decision, {
        initiatorId: activeHandshake.initiatorId || selectedUserId,
        initiatorName: activeHandshake.initiatorName || selectedUserName || "Member",
        recipientId: me.userId,
        recipientName: me.displayName,
      });
      setHandshakesDoc(res.doc);
      if (decision === "accepted") {
        markThreadAsRead(activeThreadId, Date.now());
        flashToast(`✓ Chat unlocked with ${selectedUserName}! You can now message both ways.`);
      } else {
        flashToast(`Declined message request from ${selectedUserName}.`);
        setSelectedUserId(null);
        setSelectedUserName("");
        setMobileShowStage(false);
      }
    } finally {
      setHandshakeBusy(false);
    }
  };

  const handleSendMovieInviteFromProfile = async (
    target: MemberPublicProfile,
    movieTitle: string
  ) => {
    const cleanTitle = movieTitle.trim();
    if (!cleanTitle) return;
    const tid = makeCanonicalThreadId(me.userId, target.userId);
    const curHs = getEffectiveHandshakeState({
      threadId: tid,
      handshakesDoc,
      thread: doc.threads[tid] || null,
      myUserId: me.userId,
      otherUserId: target.userId,
      otherUserName: target.displayName,
      myBuddiesSet,
    });

    const res = await sendUserChatMessage({
      targetUserId: target.userId,
      targetUserName: target.displayName,
      targetMascot: target.mascot,
      rawText: `🍿 Movie Night Invite: Want to watch "${cleanTitle}" later?`,
      mediaContext: { title: cleanTitle },
    });
    if (res.underageRemoved) {
      onClose();
      return;
    }
    if (!res.ok) {
      flashToast(`⚠️ ${res.error || "Could not send invite."}`);
      return;
    }
    if (res.doc) setDoc(res.doc);
    if (curHs.status === "none" && !myBuddiesSet.has(target.userId)) {
      const hsRes = await createPendingMessageRequest({
        threadId: tid,
        initiatorId: me.userId,
        initiatorName: me.displayName,
        recipientId: target.userId,
        recipientName: target.displayName,
      });
      setHandshakesDoc(hsRes.doc);
    }
    openConversation(target.userId, target.displayName, target.mascot, null);
    flashToast(`🍿 Sent Movie Night invite to ${target.displayName}!`);
  };

  const handleReactionTap = async (threadId: string, messageId: string, emoji: string) => {
    setReactingMessageId(null);
    const res = await toggleMessageReaction({ threadId, messageId, emoji });
    if (res.doc) setDoc(res.doc);
  };

  const handleImmediateBlock = async (userId: string, userName: string) => {
    setConfirmBlockTarget(null);
    setViewingProfile(null);
    const res = await blockChatUserImmediately(userId);
    if (res.doc) setDoc(res.doc);
    if (selectedUserId === userId) {
      setSelectedUserId(null);
      setSelectedUserName("");
      setMobileShowStage(false);
    }
    flashToast(`🚫 Blocked ${userName} immediately. All messages hidden.`);
  };

  const handleSubmitReport = async (alsoBlock: boolean) => {
    if (!reportTarget || reportBusy) return;
    setReportBusy(true);
    try {
      const res = await reportChatHarassment({
        reportedUserId: reportTarget.userId,
        reportedUserName: reportTarget.userName,
        reason: reportReason,
        messageSnippet: reportTarget.messageSnippet,
        threadId: reportTarget.threadId,
        alsoBlock,
      });
      if (alsoBlock) {
        setViewingProfile(null);
        if (selectedUserId === reportTarget.userId) {
          setSelectedUserId(null);
          setSelectedUserName("");
          setMobileShowStage(false);
        }
      }
      setReportTarget(null);
      flashToast(
        res.ok
          ? alsoBlock
            ? `🛡️ Reported & blocked ${reportTarget.userName}.`
            : `🚩 Report sent to RABBiT TV Moderation.`
          : res.error || "Report recorded."
      );
      const fresh = await fetchUserChatNetwork({ force: true });
      if (fresh.ok) setDoc(fresh.doc);
    } finally {
      setReportBusy(false);
    }
  };

  const handlePolicyUpdate = async (next: DmPrivacyPolicy) => {
    setDmPolicy(next);
    const res = await syncMyNetworkProfile({ dmPolicy: next });
    if (res.ok) {
      setDoc(res.doc);
      flashToast("🛡️ Privacy setting updated.");
    }
  };

  const handleSendFriendRequest = async (
    targetId: string,
    targetName: string,
    targetMascot?: string
  ) => {
    if (friendActionBusy || !targetId) return;
    setFriendActionBusy(true);
    try {
      const found = profilesById[targetId];
      const res = await sendFriendRequest({
        userId: targetId,
        displayName: found?.displayName || targetName,
        username: found?.username || targetName,
        mascot: found?.mascot || targetMascot || "🐰",
      });
      if (res.doc) setDoc(res.doc);
      if (!res.ok) {
        flashToast(`⚠️ ${res.error || "Could not send friend request."}`);
        return;
      }
      if (res.status === "friends") {
        // Also unlock DM handshake automatically since you are now mutual friends!
        const tid = makeCanonicalThreadId(me.userId, targetId);
        void respondToMessageRequest(tid, "accepted", {
          initiatorId: targetId,
          initiatorName: found?.displayName || targetName,
          recipientId: me.userId,
          recipientName: me.displayName,
        }).then((r) => setHandshakesDoc(r.doc));
        flashToast(`✓ You and ${targetName} are now Friends!`);
      } else {
        flashToast(`📩 Friend request sent to ${targetName}!`);
      }
    } finally {
      setFriendActionBusy(false);
    }
  };

  const handleRespondFriendRequest = async (
    fromUserId: string,
    fromName: string,
    decision: "accept" | "decline",
    requestId?: string,
    fromMascot?: string
  ) => {
    if (friendActionBusy) return;
    setFriendActionBusy(true);
    try {
      const found = profilesById[fromUserId];
      const res = await respondToFriendRequest({
        requestId,
        fromUserId,
        fromName: found?.displayName || fromName,
        fromMascot: found?.mascot || fromMascot || "🐰",
        decision,
      });
      if (res.doc) setDoc(res.doc);
      if (!res.ok) {
        flashToast(`⚠️ ${res.error || "Could not update friend request."}`);
        return;
      }
      if (decision === "accept") {
        const tid = makeCanonicalThreadId(me.userId, fromUserId);
        void respondToMessageRequest(tid, "accepted", {
          initiatorId: fromUserId,
          initiatorName: found?.displayName || fromName,
          recipientId: me.userId,
          recipientName: me.displayName,
        }).then((r) => setHandshakesDoc(r.doc));
        flashToast(`✓ Accepted! You and ${fromName} are now permanent Friends!`);
      } else {
        flashToast(`Declined friend request from ${fromName}.`);
      }
    } finally {
      setFriendActionBusy(false);
    }
  };

  const handleCancelFriendRequest = async (targetId: string, targetName: string) => {
    if (friendActionBusy) return;
    setFriendActionBusy(true);
    try {
      const found = profilesById[targetId];
      const res = await cancelOutgoingFriendRequest(
        targetId,
        found?.displayName || targetName
      );
      if (res.doc) setDoc(res.doc);
      if (res.ok) flashToast(`Cancelled friend request to ${targetName}.`);
      else flashToast(`⚠️ ${res.error || "Could not cancel request."}`);
    } finally {
      setFriendActionBusy(false);
    }
  };

  const handleRemoveFriend = async (targetId: string, targetName: string) => {
    if (friendActionBusy) return;
    setFriendActionBusy(true);
    setConfirmRemoveFriendInThread(false);
    try {
      const found = profilesById[targetId];
      const res = await removeFriend(targetId, found?.displayName || targetName);
      if (res.doc) setDoc(res.doc);
      if (res.ok) flashToast(`Removed ${targetName} from Friends.`);
      else flashToast(`⚠️ ${res.error || "Could not remove friend."}`);
    } finally {
      setFriendActionBusy(false);
    }
  };

  const handleBuddyToggle = async (targetId: string, targetName: string) => {
    const st = getFriendshipStatus(doc, targetId, targetName);
    if (st === "friends") {
      await handleRemoveFriend(targetId, targetName);
    } else if (st === "outgoing_pending") {
      await handleCancelFriendRequest(targetId, targetName);
    } else if (st === "incoming_pending") {
      await handleRespondFriendRequest(targetId, targetName, "accept");
    } else {
      await handleSendFriendRequest(targetId, targetName);
    }
  };

  const handleComposerPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items || []);
    if (items.some((item) => item.kind === "file")) {
      e.preventDefault();
      setComposerError("Text & safe emojis only — photo, video, and audio uploads are disabled.");
    }
  };

  const handleComposerDrop = (e: React.DragEvent<HTMLTextAreaElement>) => {
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      e.preventDefault();
      setComposerError("Text & safe emojis only — file, photo, audio, and video uploads are disabled.");
    }
  };

  const insertSafeEmoji = (emoji: string) => {
    setDraftText((prev) =>
      prev.length + emoji.length <= MAX_CHAT_MESSAGE_LENGTH ? prev + emoji : prev
    );
    composerRef.current?.focus();
  };

  const permissionCheck = selectedUserId
    ? canMessageUser(doc, me.userId, selectedUserId)
    : { allowed: false };

  // Build mutual persistent friend list for whichever profile is currently open
  const viewedProfileFriends = viewingProfile
    ? getFriendsForUser(doc, viewingProfile.userId, viewingProfile.displayName).map((f) => {
        const known =
          profilesById[f.userId] ||
          serverMembers.find(
            (m) => m.displayName.toLowerCase() === f.displayName.toLowerCase()
          );
        if (known) return known;
        return {
          userId: f.userId,
          displayName: f.displayName,
          username: f.displayName,
          mascot: f.mascot || "🐰",
          joinedAt: f.since,
          lastActiveAt: f.since,
        } as MemberPublicProfile;
      })
    : [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="RABBiT TV Community Messenger"
      data-theme={appTheme}
      className="rabtv-msg-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <style>{MESSENGER_VIEWPORT_STYLES}</style>

      <div className="rabtv-msg-shell text-white">
        <div className="rabtv-msg-frame-bg" aria-hidden="true" />

        {/* TOP HEADER (Armored Rabbit Chat Header Bar + 1-Tap Wallpaper Picker) */}
        <div className="rabtv-msg-header">
          <div className="rabtv-msg-header-wall" aria-hidden="true" />
          <div className="rabtv-msg-header-bar-art" aria-hidden="true" />
          <div className="relative z-10 flex items-center gap-2 sm:gap-2.5 min-w-0">
            <img
              src={ASSETS.logo}
              alt="RABBiT TV"
              className="h-7 sm:h-9 w-auto object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h2 className="text-xs sm:text-base font-black tracking-wide text-white truncate drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                  Rabbit Messenger
                </h2>
                <span className="hidden md:inline-flex rounded-full border border-emerald-400/45 bg-emerald-950/75 px-2 py-0.5 text-[9.5px] font-black uppercase tracking-wider text-emerald-300 shrink-0">
                  Text Only • Safe Guard
                </span>
              </div>
              <p className="rabtv-msg-header-sub text-[10px] sm:text-[10.5px] text-zinc-300 truncate">
                {allOtherMembers.length + 1} Members • Consent Chat
              </p>
            </div>
          </div>

          <div className="relative z-10 flex items-center gap-1 sm:gap-2 shrink-0">
            {/* SEPARATE FRIEND REQUESTS NOTIFICATION ICON */}
            <button
              type="button"
              onClick={() => {
                setShowFriendRequestsPanel((v) => !v);
                setShowWallpaperPicker(false);
              }}
              title={
                incomingFriendRequests.length > 0
                  ? `${incomingFriendRequests.length} incoming Friend Request(s)`
                  : "Friend Requests"
              }
              aria-label="Friend Requests"
              className={`relative h-9 px-2 sm:px-2.5 rounded-xl border text-[11px] font-black cursor-pointer transition flex items-center gap-1 ${
                showFriendRequestsPanel
                  ? "border-emerald-400 bg-emerald-600 text-white shadow-lg"
                  : incomingFriendRequests.length > 0
                    ? "border-amber-400/80 bg-amber-950/85 text-amber-200 shadow-[0_0_16px_rgba(245,158,11,0.4)] animate-pulse"
                    : "border-white/20 bg-black/75 hover:bg-white/15 text-zinc-200"
              }`}
            >
              <span>👤+</span>
              {incomingFriendRequests.length > 0 && (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-400 px-1 text-[9.5px] font-black text-black">
                  {incomingFriendRequests.length > 9 ? "9+" : incomingFriendRequests.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowWallpaperPicker((v) => !v);
                setShowFriendRequestsPanel(false);
              }}
              title="Choose Chat Background Wallpaper (6 Styles)"
              aria-label="Choose Chat Background Wallpaper"
              className={`h-9 px-2 sm:px-3 rounded-xl border text-[11px] font-black cursor-pointer transition flex items-center gap-1 ${
                showWallpaperPicker
                  ? "border-cyan-400 bg-cyan-600 text-white shadow-lg"
                  : "border-white/20 bg-black/75 hover:bg-white/15 text-cyan-200"
              }`}
            >
              <span>🖼️</span>
              <span className="hidden sm:inline">Backdrop</span>
            </button>
            <button
              type="button"
              onClick={() => setViewingProfile(myProfileObject)}
              title="Open & Edit Your Public Profile Page"
              className="h-9 px-2 sm:px-3 rounded-xl border border-cyan-400/50 bg-cyan-950/75 hover:bg-cyan-600 text-[11px] font-black text-white cursor-pointer transition flex items-center gap-1.5"
            >
              <MascotAvatar mascot={me.mascot} size="xs" rounded="full" />
              <span className="hidden sm:inline">Profile</span>
            </button>
            <button
              type="button"
              onClick={() =>
                void Promise.all([
                  fetchUserChatNetwork({ force: true }).then((r) => setDoc(r.doc)),
                  fetchCompleteServerDirectory({ force: true }).then((d) => {
                    setServerMembers(d.members);
                    setProfilesById(d.profilesById);
                  }),
                  fetchChatHandshakes(true).then(setHandshakesDoc),
                ])
              }
              title="Refresh messages & server directory"
              className="h-9 w-9 rounded-xl border border-white/20 bg-black/70 hover:bg-white/15 flex items-center justify-center text-sm cursor-pointer transition"
            >
              🔄
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Messenger"
              className="h-9 px-2.5 sm:px-3.5 rounded-xl border border-red-400/50 bg-red-950/80 hover:bg-red-600 text-xs font-black text-white cursor-pointer transition"
            >
              <span>✕</span>
              <span className="hidden sm:inline ml-1">Close</span>
            </button>
          </div>
        </div>

        {/* SLIDE-DOWN FRIEND REQUESTS NOTIFICATION PANEL (Incoming Accept/Decline + Sent Pending) */}
        {showFriendRequestsPanel && (
          <div className="rabtv-msg-drop relative z-30 px-3 py-3 border-b border-amber-400/40 bg-zinc-950/97 backdrop-blur-xl space-y-3 max-h-[52dvh] overflow-y-auto shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                  👤+ Friend Requests
                </span>
                <span className="rounded-full border border-emerald-400/40 bg-emerald-950/60 px-2 py-0.5 text-[10px] font-black text-emerald-200">
                  ★ {getMyFriendsCount(doc)} Friends
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowFriendRequestsPanel(false)}
                className="rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-0.5 text-[10.5px] font-black text-white cursor-pointer"
              >
                Done ✕
              </button>
            </div>

            {incomingFriendRequests.length === 0 ? (
              <p className="text-xs text-zinc-400 py-1">
                No incoming friend requests right now. When someone sends you a request, this icon lights up so you can accept or decline!
              </p>
            ) : (
              <div className="space-y-2">
                <p className="text-[10px] font-black uppercase tracking-wider text-cyan-300">
                  Incoming Requests ({incomingFriendRequests.length})
                </p>
                {incomingFriendRequests.map((req) => (
                  <div
                    key={req.pairKey}
                    className="rounded-2xl border border-amber-400/50 bg-black/80 p-2.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setShowFriendRequestsPanel(false);
                        openMemberProfilePage(req.fromUserId, req.fromName, req.fromMascot);
                      }}
                      className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer flex-1"
                    >
                      <span className="rabtv-msg-avatar-ring">
                        <MascotAvatar mascot={req.fromMascot || "🐰"} size="sm" rounded="full" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-black text-white truncate">
                          {req.fromName}
                        </p>
                        <p className="text-[10px] text-amber-200 truncate">
                          Wants to be your friend • {formatShortTime(req.updatedAt)}
                        </p>
                      </div>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={friendActionBusy}
                        onClick={() =>
                          void handleRespondFriendRequest(
                            req.fromUserId,
                            req.fromName,
                            "accept",
                            req.pairKey,
                            req.fromMascot
                          )
                        }
                        className="h-8 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:brightness-110 text-[11px] font-black text-white cursor-pointer disabled:opacity-50"
                      >
                        ✓ Accept
                      </button>
                      <button
                        type="button"
                        disabled={friendActionBusy}
                        onClick={() =>
                          void handleRespondFriendRequest(
                            req.fromUserId,
                            req.fromName,
                            "decline",
                            req.pairKey,
                            req.fromMascot
                          )
                        }
                        className="h-8 px-2.5 rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 text-[11px] font-bold text-zinc-200 cursor-pointer disabled:opacity-50"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {outgoingFriendRequests.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-white/10">
                <p className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
                  Sent Requests — Waiting for Acceptance ({outgoingFriendRequests.length})
                </p>
                {outgoingFriendRequests.map((req) => (
                  <div
                    key={`out-${req.pairKey}`}
                    className="rounded-xl border border-white/12 bg-black/65 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="truncate font-bold text-zinc-200">
                      ⏳ {req.toName}
                    </span>
                    <button
                      type="button"
                      disabled={friendActionBusy}
                      onClick={() =>
                        void handleCancelFriendRequest(req.toUserId, req.toName)
                      }
                      className="rounded-lg border border-white/15 bg-white/10 hover:bg-red-600 px-2.5 py-1 text-[10px] font-black text-white cursor-pointer shrink-0"
                    >
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SLIDE-DOWN LIVE CHAT WALLPAPER PICKER (6 Custom Grunge-Neon Wallpapers + Pitch Dark) */}
        {showWallpaperPicker && (
          <div className="rabtv-msg-drop relative z-30 px-3 py-2.5 border-b border-cyan-400/35 bg-zinc-950/96 backdrop-blur-xl space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-cyan-300">
                🖼️ Choose Chat Wallpaper ({activeWallpaper.label})
              </span>
              <button
                type="button"
                onClick={() => setShowWallpaperPicker(false)}
                className="rounded-lg bg-white/10 hover:bg-white/20 px-2 py-0.5 text-[10.5px] font-black text-white cursor-pointer"
              >
                Done ✕
              </button>
            </div>
            <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
              {CHAT_WALLPAPER_OPTIONS.map((wp) => {
                const selected = chatWallpaperId === wp.id;
                return (
                  <button
                    key={wp.id}
                    type="button"
                    onClick={() => handleSelectWallpaper(wp.id)}
                    className={`group shrink-0 w-24 sm:w-28 rounded-xl overflow-hidden border-2 text-left transition cursor-pointer ${
                      selected
                        ? "border-cyan-400 ring-2 ring-cyan-400/50 scale-[1.03] shadow-lg"
                        : "border-white/15 hover:border-white/45 opacity-85 hover:opacity-100"
                    }`}
                  >
                    <div
                      className="h-12 sm:h-14 w-full bg-zinc-950 bg-cover bg-center relative"
                      style={
                        wp.url
                          ? { backgroundImage: `url(${wp.url})` }
                          : {
                              backgroundImage:
                                "radial-gradient(circle at 50% 50%, #1c1922 0%, #09080c 100%)",
                            }
                      }
                    >
                      {selected && (
                        <span className="absolute top-1 right-1 rounded-full bg-cyan-500 text-black text-[9px] font-black px-1.5 py-0.5">
                          ✓
                        </span>
                      )}
                    </div>
                    <div className="bg-black/90 px-1.5 py-1 text-[9.5px] font-extrabold text-zinc-100 truncate text-center">
                      {wp.label}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* NAVIGATION PILL BAR */}
        <div className="rabtv-msg-tabs-bar">
          <div className="rabtv-msg-pill-track">
            {(
              [
                {
                  id: "chats",
                  shortLabel:
                    incomingRequestsCount > 0
                      ? `💬 ${visibleThreads.length} • 📩${incomingRequestsCount}`
                      : `💬 Chats (${visibleThreads.length})`,
                  label:
                    incomingRequestsCount > 0
                      ? `💬 Chats (${visibleThreads.length}) • 📩 ${incomingRequestsCount}`
                      : `💬 Chats (${visibleThreads.length})`,
                },
                {
                  id: "network",
                  shortLabel: `👥 Users (${allOtherMembers.length})`,
                  label: `👥 All Members (${allOtherMembers.length})`,
                },
                {
                  id: "safety",
                  shortLabel: `🛡️ Safe (${blockedList.length})`,
                  label: `🛡️ Safety (${blockedList.length})`,
                },
              ] as const
            ).map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    if (item.id !== "chats") setMobileShowStage(false);
                  }}
                  style={{
                    backgroundImage: `url(${active ? ASSETS.pillActive : ASSETS.pillIdle})`,
                    backgroundSize: "100% 100%",
                    filter: active ? "var(--rabtv-wrap-filter)" : undefined,
                  }}
                  className={`h-10 sm:h-11 rounded-xl px-1.5 sm:px-2 text-[10.5px] sm:text-xs font-black tracking-wide truncate cursor-pointer transition ${
                    active
                      ? "text-white ring-1 ring-white/40 shadow-lg"
                      : "text-zinc-300 hover:text-white opacity-85 hover:opacity-100"
                  }`}
                >
                  <span className="drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                    <span className="sm:hidden">{item.shortLabel}</span>
                    <span className="hidden sm:inline">{item.label}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {(toastMsg || syncError) && (
          <div className="relative z-20 px-3 py-2 bg-zinc-900/95 border-b border-white/10 text-xs font-bold text-center text-cyan-200">
            {toastMsg || `⚠️ ${syncError}`}
          </div>
        )}

        {/* MAIN VIEWPORT BODY (Full-Window Selectable Grunge-Neon Wallpaper) */}
        <div className="rabtv-msg-body">
          {activeWallpaper.url && (
            <div
              className="rabtv-msg-body-wallpaper"
              aria-hidden="true"
              style={{ backgroundImage: `url(${activeWallpaper.url})` }}
            />
          )}
          <div className="rabtv-msg-body-scrim" aria-hidden="true" />
          {/* ─── TAB: SAFETY & PRIVACY ─── */}
          {tab === "safety" ? (
            <div className="rabtv-msg-scroll relative z-10 w-full p-3.5 sm:p-6">
              <div className="max-w-2xl mx-auto space-y-5">
                <div className="rounded-2xl border border-white/15 bg-black/65 p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-black uppercase tracking-wider text-cyan-300">
                      🖼️ Chat Background Wallpaper
                    </h3>
                    <span className="text-[10.5px] font-bold text-zinc-400">
                      Active: {activeWallpaper.label}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                    {CHAT_WALLPAPER_OPTIONS.map((wp) => {
                      const selected = chatWallpaperId === wp.id;
                      return (
                        <button
                          key={`safety-wp-${wp.id}`}
                          type="button"
                          onClick={() => handleSelectWallpaper(wp.id)}
                          className={`rounded-xl overflow-hidden border-2 text-left transition cursor-pointer ${
                            selected
                              ? "border-cyan-400 ring-2 ring-cyan-400/45 shadow-lg"
                              : "border-white/15 hover:border-white/40 opacity-85 hover:opacity-100"
                          }`}
                        >
                          <div
                            className="h-16 w-full bg-zinc-950 bg-cover bg-center relative"
                            style={
                              wp.url
                                ? { backgroundImage: `url(${wp.url})` }
                                : {
                                    backgroundImage:
                                      "radial-gradient(circle at 50% 50%, #1c1922 0%, #09080c 100%)",
                                  }
                            }
                          >
                            {selected && (
                              <span className="absolute top-1 right-1 rounded-full bg-cyan-500 text-black text-[9px] font-black px-1.5 py-0.5">
                                ✓ Active
                              </span>
                            )}
                          </div>
                          <div className="bg-black/90 px-2 py-1 text-[10px] font-extrabold text-zinc-100 truncate text-center">
                            {wp.label}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/15 bg-black/65 p-4 sm:p-5 space-y-3">
                  <h3 className="text-sm font-black uppercase tracking-wider text-cyan-300">
                    🔒 Who Can Send You Message Requests
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(
                      [
                        { id: "everyone", title: "Everyone", desc: "Must ask before reading" },
                        { id: "buddies", title: "Friends Only", desc: "Only starred Watch Buddies" },
                        { id: "off", title: "DMs Off", desc: "Block all new messages" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => void handlePolicyUpdate(opt.id)}
                        className={`rounded-xl border p-3 text-left cursor-pointer transition ${
                          dmPolicy === opt.id
                            ? "border-cyan-400 bg-cyan-950/60 text-white shadow-lg"
                            : "border-white/15 bg-zinc-950/75 text-zinc-300 hover:border-white/35"
                        }`}
                      >
                        <p className="text-xs font-black">{opt.title}</p>
                        <p className="text-[10.5px] text-zinc-400 mt-0.5">{opt.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/15 bg-black/65 p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-black uppercase tracking-wider text-red-300">
                      🚫 Blocked Users ({blockedList.length})
                    </h3>
                    <span className="text-[10.5px] text-zinc-400">
                      Instant permanent hide &amp; block
                    </span>
                  </div>
                  {blockedList.length === 0 ? (
                    <p className="text-xs text-zinc-400 py-3">
                      You have not blocked anyone. Tap <strong>🚫 Block</strong> inside any chat or profile page to block someone immediately.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {blockedList.map((b) => (
                        <div
                          key={b.userId}
                          className="flex items-center justify-between gap-3 rounded-xl border border-white/12 bg-zinc-950/85 px-3.5 py-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <MascotAvatar mascot={b.mascot} size="sm" rounded="full" />
                            <span className="text-xs font-black text-white truncate">
                              {b.displayName}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void unblockChatUser(b.userId).then((r) => {
                                if (r.doc) setDoc(r.doc);
                                flashToast(`Unblocked ${b.displayName}.`);
                              })
                            }
                            className="rounded-lg border border-white/20 bg-white/10 hover:bg-emerald-600 px-3 py-1.5 text-[11px] font-black text-white cursor-pointer shrink-0 transition"
                          >
                            Unblock
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-emerald-400/25 bg-emerald-950/25 p-4 text-[11.5px] text-zinc-200 space-y-1.5 leading-relaxed">
                  <p className="font-black text-emerald-300">🛡️ Zero-Tolerance Safety &amp; Consent Chat</p>
                  <p>• <strong>Message Request Consent:</strong> First-time messages from non-friends require your approval before opening two-way chat.</p>
                  <p>• <strong>Zero Links or Phone Numbers:</strong> External URLs, phone numbers, and off-platform solicitation are blocked automatically.</p>
                  <p>• <strong>Text-Only Messenger:</strong> Photo, video, and audio uploads are permanently disabled for member safety.</p>
                  <p>• <strong>Private Device-Saved Chat Logs:</strong> Your conversations are stored locally on your own device (not kept on our server). Chat transcripts are archived to moderation ONLY if reported so evidence cannot be deleted.</p>
                  <p>• <strong>Respectful Public Profiles:</strong> All personal profile details are 100% optional and never required for registration.</p>
                </div>
              </div>
            </div>
          ) : tab === "network" ? (
            /* ─── TAB: ALL SERVER MEMBERS DIRECTORY & PROFILE SEARCH ─── */
            <div className="rabtv-msg-scroll relative z-10 w-full p-3.5 sm:p-5">
              <div className="max-w-3xl mx-auto space-y-4">
                {/* My Public Profile Banner */}
                <div className="rounded-2xl border border-cyan-400/35 bg-gradient-to-r from-cyan-950/55 via-black/75 to-zinc-950 p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <MascotAvatar mascot={me.mascot} size="sm" rounded="full" />
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-black text-white flex items-center gap-1.5 flex-wrap">
                        <span>{me.displayName}</span>
                        <MemberMilestoneBadges joinedAt={myProfileObject.joinedAt} />
                        <span className="text-[10px] text-cyan-300">(You)</span>
                      </p>
                      <p className="text-[10.5px] text-zinc-300 truncate">
                        Customize your Facebook-style public profile, watch activity, reviews &amp; optional personal details.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setViewingProfile(myProfileObject)}
                    className="h-9 px-3.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-xs font-black text-white cursor-pointer shrink-0 transition"
                  >
                    🪪 Open My Profile
                  </button>
                </div>

                {/* Global Server Search */}
                <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
                  <div className="rabtv-msg-input-shell rabtv-msg-input-shell--sm">
                    <input
                      type="search"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Search ANY user by name, country, bio, or movie..."
                      className="rabtv-msg-input-field rabtv-msg-input-field--search placeholder-zinc-400"
                    />
                  </div>
                  <span className="text-[11px] font-bold text-amber-300 px-1 shrink-0">
                    👥 {networkDirectory.length} Showing • ⭐ {myBuddiesSet.size} Friends
                  </span>
                </div>

                {loading && networkDirectory.length === 0 ? (
                  <div className="py-10 text-center text-xs text-zinc-400">
                    Loading all server members...
                  </div>
                ) : networkDirectory.length === 0 ? (
                  <div className="rounded-2xl border border-white/12 bg-black/55 p-8 text-center space-y-2">
                    <p className="text-2xl">🎬</p>
                    <p className="text-sm font-black text-white">No Matching Members</p>
                    <p className="text-xs text-zinc-400 max-w-md mx-auto">
                      Try clearing your search filter or tapping 🔄 to refresh the full server directory.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {networkDirectory.map((u) => {
                      const isBuddy = myBuddiesSet.has(u.userId);
                      const online = isRecentlyActive(u.lastActiveAt);
                      const ded = computeDedicationStats(
                        u.moviesWatchedCount,
                        u.showsWatchedCount,
                        u.recentWatches
                      );
                      return (
                        <div
                          key={u.userId}
                          className="rabtv-msg-pop-row rabtv-msg-row-card rounded-2xl border border-white/15 p-3.5 flex items-center justify-between gap-2.5 min-w-0 hover:border-cyan-400/45"
                        >
                          <button
                            type="button"
                            onClick={() => openMemberProfilePage(u.userId, u.displayName, u.mascot)}
                            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer flex-1"
                          >
                            <div className="relative shrink-0">
                              <span className="rabtv-msg-avatar-ring">
                                <MascotAvatar mascot={u.mascot} size="sm" rounded="full" />
                              </span>
                              {online && (
                                <span
                                  title="Active now"
                                  className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-emerald-400 ring-2 ring-zinc-950"
                                />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-black text-white truncate flex items-center gap-1">
                                <span className="truncate">{u.displayName}</span>
                                <MemberMilestoneBadges joinedAt={u.joinedAt} compact />
                                {(() => {
                                  const fSt = getFriendshipStatus(doc, u.userId, u.displayName);
                                  if (fSt === "friends") return <span title="Friends">⭐</span>;
                                  if (fSt === "outgoing_pending") return <span title="Friend Request Sent">⏳</span>;
                                  if (fSt === "incoming_pending") return <span title="Sent You a Friend Request!">📩</span>;
                                  return null;
                                })()}
                              </p>
                              <p className="text-[10.5px] text-zinc-400 truncate">
                                {u.country && u.country !== "Prefer not to say"
                                  ? `${u.country} • `
                                  : ""}
                                {ded.tierEmoji} {ded.tierTitle}
                              </p>
                            </div>
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openMemberProfilePage(u.userId, u.displayName, u.mascot)}
                              title="View Full Profile Page"
                              className="h-9 px-2.5 rounded-xl border border-white/15 bg-white/8 hover:bg-white/18 text-[10.5px] font-black text-cyan-200 cursor-pointer transition"
                            >
                              🪪 Profile
                            </button>
                            <button
                              type="button"
                              onClick={() => openConversation(u.userId, u.displayName, u.mascot, null)}
                              title={`Message ${u.displayName}`}
                              className="rabtv-msg-art-btn h-9 px-3 rounded-xl border border-white/20 text-[11px] font-black text-white cursor-pointer hover:brightness-110 transition"
                              style={{
                                backgroundImage: `url(${ASSETS.actionBtn})`,
                                backgroundSize: "100% 100%",
                                filter: "var(--rabtv-wrap-filter)",
                              }}
                            >
                              <span className="relative z-10 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                💬
                              </span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* ─── TAB: MESSENGER SPLIT-PANE / MOBILE SINGLE-PANE CHATS ─── */
            <>
              {/* LEFT CONVERSATIONS RAIL + ALL MEMBERS STRIP + GLOBAL PROFILE SEARCH */}
              <aside
                className={`rabtv-msg-rail ${
                  mobileShowStage ? "rabtv-msg-pane-hidden" : ""
                }`}
              >
                {/* Horizontal Active & Server Members Profile Strip */}
                {activeStripMembers.length > 0 && (
                  <div className="rabtv-msg-active-strip">
                    {activeStripMembers.map((u) => {
                      const online = isRecentlyActive(u.lastActiveAt);
                      return (
                        <button
                          key={u.userId}
                          type="button"
                          onClick={() => openMemberProfilePage(u.userId, u.displayName, u.mascot)}
                          className="rabtv-msg-avatar-pop flex flex-col items-center gap-1 shrink-0 w-14 cursor-pointer group"
                          title={`Open ${u.displayName}'s profile`}
                        >
                          <div className="relative">
                            <span className="rabtv-msg-avatar-ring">
                              <MascotAvatar
                                mascot={u.mascot}
                                size="sm"
                                rounded="full"
                                className="group-hover:scale-105 transition"
                              />
                            </span>
                            <span
                              className={`absolute bottom-0 right-0 h-3 w-3 rounded-full ring-2 ring-zinc-950 ${
                                online ? "bg-emerald-400" : "bg-zinc-500"
                              }`}
                            />
                          </div>
                          <span className="text-[10px] font-bold text-zinc-200 truncate w-full text-center">
                            {u.displayName}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="px-3 py-2 border-b border-white/10 space-y-2 shrink-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-zinc-300">
                      Messages
                      {incomingRequestsCount > 0 && (
                        <span className="ml-1.5 rounded-full bg-amber-500 text-black px-1.5 py-0.5 text-[9.5px] font-black">
                          {incomingRequestsCount} Req
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTab("network")}
                      className="rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1 text-[10.5px] font-black text-cyan-300 cursor-pointer"
                    >
                      👥 All Users ({allOtherMembers.length})
                    </button>
                  </div>
                  <div className="rabtv-msg-input-shell rabtv-msg-input-shell--sm">
                    <input
                      type="search"
                      value={railSearch}
                      onChange={(e) => setRailSearch(e.target.value)}
                      placeholder="Search any user to view profile or chat..."
                      className="rabtv-msg-input-field rabtv-msg-input-field--search placeholder-zinc-400"
                    />
                  </div>
                  {railQuickMatches.length > 0 && (
                    <div className="rabtv-msg-drop space-y-1 max-h-48 overflow-y-auto pt-1">
                      {railQuickMatches.map((u) => {
                        const isBuddy = myBuddiesSet.has(u.userId);
                        return (
                          <div
                            key={`rq-${u.userId}`}
                            className="flex items-center justify-between gap-1.5 rounded-xl border border-cyan-400/25 bg-cyan-950/35 px-2.5 py-1.5"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                openMemberProfilePage(u.userId, u.displayName, u.mascot)
                              }
                              className="flex items-center gap-2 min-w-0 text-left flex-1 cursor-pointer"
                            >
                              <MascotAvatar mascot={u.mascot} size="sm" rounded="full" />
                              <span className="text-xs font-black text-white truncate flex items-center gap-1">
                                <span className="truncate">{u.displayName}</span>
                                <MemberMilestoneBadges joinedAt={u.joinedAt} compact />
                                {isBuddy ? "⭐" : ""}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openMemberProfilePage(u.userId, u.displayName, u.mascot)
                              }
                              className="rounded-lg border border-white/15 bg-black/60 px-2 py-1 text-[10px] font-black text-cyan-200 cursor-pointer shrink-0"
                            >
                              Profile
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRailSearch("");
                                openConversation(u.userId, u.displayName, u.mascot, null);
                              }}
                              className="rounded-lg bg-red-600/90 hover:bg-red-500 px-2 py-1 text-[10px] font-black text-white cursor-pointer shrink-0"
                            >
                              💬
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="rabtv-msg-feed-wrap">
                  <div className="rabtv-msg-fade-top" aria-hidden="true" />
                  <div className="rabtv-msg-scroll p-2.5 pt-4 pb-6 space-y-2">
                  {loading && visibleThreads.length === 0 ? (
                    <div className="py-12 text-center text-xs text-zinc-400">
                      Loading messages...
                    </div>
                  ) : visibleThreads.length === 0 ? (
                    <div className="p-5 text-center space-y-2.5">
                      <p className="text-2xl">💬</p>
                      <p className="text-xs font-black text-white">No Chats Yet</p>
                      <p className="text-[11px] text-zinc-400 leading-relaxed">
                        Browse <strong>All Members ({allOtherMembers.length})</strong> or search any username above to view their profile and send a message request!
                      </p>
                      <button
                        type="button"
                        onClick={() => setTab("network")}
                        className="mt-1 rounded-xl bg-cyan-600 hover:bg-cyan-500 px-3.5 py-2 text-xs font-black text-white cursor-pointer"
                      >
                        Browse All Server Members
                      </button>
                    </div>
                  ) : (
                    visibleThreads.map((t) => {
                      const otherId = t.participants.find((id) => id !== me.userId) || "";
                      const otherProfile = profilesById[otherId];
                      const otherName =
                        otherProfile?.displayName || t.participantNames?.[otherId] || "Member";
                      const otherMascot =
                        otherProfile?.mascot || t.participantMascots?.[otherId] || "🐰";
                      const isSelected = selectedUserId === otherId;
                      const isUnread =
                        t.lastSenderId !== me.userId &&
                        (t.updatedAt || 0) > (readMap[t.id] || 0);
                      const otherOnline = isRecentlyActive(
                        otherProfile?.lastActiveAt || doc.users[otherId]?.lastActiveAt || 0
                      );

                      const rowHs = getEffectiveHandshakeState({
                        threadId: t.id,
                        handshakesDoc,
                        thread: t,
                        myUserId: me.userId,
                        otherUserId: otherId,
                        otherUserName: otherName,
                        myBuddiesSet,
                      });

                      if (rowHs.status === "declined" && rowHs.recipientId === me.userId) {
                        return null;
                      }

                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => openConversation(otherId, otherName, otherMascot, null)}
                          className={`rabtv-msg-pop-row rabtv-msg-row-card w-full text-left rounded-2xl px-3.5 py-3 flex items-center gap-2.5 cursor-pointer border min-w-0 ${
                            rowHs.isIncomingPendingForMe
                              ? "border-amber-400/75 shadow-md"
                              : isSelected
                                ? "rabtv-msg-row-card--active border-cyan-400/70 shadow-md"
                                : "border-white/15 hover:border-cyan-400/45"
                          }`}
                        >
                          <div className="relative shrink-0">
                            <span className="rabtv-msg-avatar-ring">
                              <MascotAvatar mascot={otherMascot} size="sm" rounded="full" />
                            </span>
                            {otherOnline && (
                              <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-emerald-400 ring-2 ring-black" />
                            )}
                            {(isUnread || rowHs.isIncomingPendingForMe) && (
                              <span className="absolute -top-0.5 -right-0.5 h-3 w-3 rounded-full bg-amber-400 ring-2 ring-black animate-pulse" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-xs font-black text-white truncate flex items-center gap-1">
                                <span className="truncate">{otherName}</span>
                                <MemberMilestoneBadges joinedAt={otherProfile?.joinedAt} compact />
                                {myBuddiesSet.has(otherId) ? "⭐" : ""}
                              </span>
                              <span className="text-[10px] text-zinc-400 shrink-0">
                                {formatShortTime(t.updatedAt)}
                              </span>
                            </div>

                            {rowHs.isIncomingPendingForMe ? (
                              <p className="text-[11px] font-black text-amber-300 truncate">
                                📩 Trying to contact you — Tap to accept
                              </p>
                            ) : rowHs.isOutgoingPendingFromMe ? (
                              <p className="text-[11px] font-bold text-cyan-300 truncate">
                                ⏳ Request sent — Waiting for reply
                              </p>
                            ) : (
                              <>
                                {t.topicContext?.title && (
                                  <p className="text-[10px] font-bold text-amber-300 truncate">
                                    🎬 {t.topicContext.title}
                                  </p>
                                )}
                                <p
                                  className={`text-[11px] truncate ${
                                    isUnread ? "font-bold text-white" : "text-zinc-400"
                                  }`}
                                >
                                  {t.lastSenderId === me.userId ? "You: " : ""}
                                  {t.lastPreview}
                                </p>
                              </>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                  </div>
                  <div className="rabtv-msg-fade-bottom" aria-hidden="true" />
                </div>
              </aside>

              {/* RIGHT MESSENGER CONVERSATION STAGE (User-Selectable Grunge-Neon Wallpaper) */}
              <section
                className={`rabtv-msg-stage ${
                  mobileShowStage ? "" : "rabtv-msg-pane-hidden"
                }`}
              >


                {!selectedUserId ? (
                  <div className="relative z-10 flex-1 flex flex-col items-center justify-center p-5 text-center space-y-3.5 overflow-y-auto">
                    <div className="rabtv-msg-empty-art">
                      <img
                        src={ASSETS.chatEmptyState}
                        alt="Waiting for messages"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <h3 className="text-base font-black text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                      Find Any Member or Open a Chat
                    </h3>
                    <p className="text-xs text-zinc-300 max-w-sm leading-relaxed">
                      Click any profile picture to open their Grunge-Neon Profile Page, switch your chat wallpaper anytime, add friends, or send a first-time Message Request.
                    </p>
                    <button
                      type="button"
                      onClick={() => setTab("network")}
                      className="rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:brightness-110 px-4 py-2 text-xs font-black text-white cursor-pointer shadow-lg"
                    >
                      👥 Browse All {allOtherMembers.length} Members
                    </button>
                  </div>
                ) : (
                  <>
                    {/* CLICKABLE MESSENGER THREAD HEADER (Name ALWAYS Visible on Portrait & Landscape!) */}
                    <div className="rabtv-msg-thread-bar relative z-10 flex items-center justify-between gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-2 border-b border-white/12 bg-black/84 backdrop-blur-md shrink-0 min-w-0">
                      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => setMobileShowStage(false)}
                          aria-label="Back to Chats"
                          className="md:hidden h-9 px-2 sm:px-2.5 rounded-xl border border-white/20 bg-white/10 text-xs font-black text-white cursor-pointer shrink-0"
                        >
                          <span>←</span>
                          <span className="hidden sm:inline ml-1">Back</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openMemberProfilePage(
                              selectedUserId,
                              selectedUserName,
                              selectedUserMascot
                            )
                          }
                          title="Click to open full profile page"
                          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer group rounded-xl px-1 py-0.5 hover:bg-white/8 transition"
                        >
                          <div className="relative shrink-0">
                            <span className="rabtv-msg-avatar-ring">
                              <MascotAvatar mascot={selectedUserMascot} size="sm" rounded="full" />
                            </span>
                            {isRecentlyActive(
                              profilesById[selectedUserId]?.lastActiveAt ||
                                doc.users[selectedUserId]?.lastActiveAt ||
                                0
                            ) && (
                              <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-black" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs sm:text-sm font-black text-white group-hover:text-cyan-300 truncate flex items-center gap-1 transition">
                              <span className="truncate">{selectedUserName}</span>
                              <MemberMilestoneBadges
                                joinedAt={profilesById[selectedUserId]?.joinedAt}
                                compact
                              />
                              <span className="text-zinc-400 text-[10px] shrink-0">▾</span>
                            </p>
                            <p className="hidden sm:block text-[10px] text-zinc-400 truncate">
                              {myBuddiesSet.has(selectedUserId)
                                ? "⭐ Watch Buddy Friend • View Profile"
                                : "Tap to view full profile page"}
                            </p>
                          </div>
                        </button>
                      </div>

                      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                        {(() => {
                          const fStatus = getFriendshipStatus(
                            doc,
                            selectedUserId,
                            selectedUserName
                          );
                          if (fStatus === "friends") {
                            return (
                              <button
                                type="button"
                                disabled={friendActionBusy}
                                onClick={() => setConfirmRemoveFriendInThread((v) => !v)}
                                title="Friends — tap to manage"
                                className="h-9 px-2 sm:px-2.5 rounded-xl border border-emerald-400/70 bg-emerald-500/20 text-emerald-200 text-[11px] sm:text-xs font-black cursor-pointer transition whitespace-nowrap"
                              >
                                <span className="sm:hidden">★</span>
                                <span className="hidden sm:inline">✓ Friends</span>
                              </button>
                            );
                          }
                          if (fStatus === "outgoing_pending") {
                            return (
                              <button
                                type="button"
                                disabled={friendActionBusy}
                                onClick={() =>
                                  void handleCancelFriendRequest(
                                    selectedUserId,
                                    selectedUserName
                                  )
                                }
                                title="Friend request pending — tap to cancel"
                                className="h-9 px-2 sm:px-2.5 rounded-xl border border-amber-400/65 bg-amber-500/20 text-amber-200 text-[11px] sm:text-xs font-black cursor-pointer transition whitespace-nowrap"
                              >
                                <span className="sm:hidden">⏳</span>
                                <span className="hidden sm:inline">⏳ Sent</span>
                              </button>
                            );
                          }
                          if (fStatus === "incoming_pending") {
                            return (
                              <button
                                type="button"
                                disabled={friendActionBusy}
                                onClick={() =>
                                  void handleRespondFriendRequest(
                                    selectedUserId,
                                    selectedUserName,
                                    "accept",
                                    undefined,
                                    selectedUserMascot
                                  )
                                }
                                title={`${selectedUserName} sent you a Friend Request — tap to accept!`}
                                className="h-9 px-2 sm:px-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 text-white text-[11px] sm:text-xs font-black cursor-pointer transition whitespace-nowrap shadow-md"
                              >
                                ✓ Accept
                              </button>
                            );
                          }
                          return (
                            <button
                              type="button"
                              disabled={friendActionBusy}
                              onClick={() =>
                                void handleSendFriendRequest(
                                  selectedUserId,
                                  selectedUserName,
                                  selectedUserMascot
                                )
                              }
                              title="Send Friend Request"
                              className="h-9 px-2 sm:px-2.5 rounded-xl border border-cyan-400/60 bg-cyan-950/60 text-cyan-200 hover:bg-cyan-600 hover:text-white text-[11px] sm:text-xs font-black cursor-pointer transition whitespace-nowrap"
                            >
                              <span className="sm:hidden">+👤</span>
                              <span className="hidden sm:inline">+ Add Friend</span>
                            </button>
                          );
                        })()}
                        <button
                          type="button"
                          onClick={() =>
                            setReportTarget({
                              userId: selectedUserId,
                              userName: selectedUserName,
                              threadId: activeThread?.id,
                              messageSnippet: activeThread?.lastPreview,
                            })
                          }
                          title="Report harassment or safety issue"
                          className="h-9 w-9 sm:w-auto sm:px-2.5 rounded-xl border border-amber-400/45 bg-amber-950/60 hover:bg-amber-600 text-[11px] font-black text-amber-200 hover:text-white cursor-pointer transition flex items-center justify-center"
                        >
                          🚩
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmBlockTarget({
                              userId: selectedUserId,
                              userName: selectedUserName,
                            })
                          }
                          title="Block this user immediately"
                          className="h-9 px-2 sm:px-3 rounded-xl border border-red-400/70 bg-red-600/90 hover:bg-red-500 text-[11px] font-black text-white cursor-pointer transition shadow-md flex items-center gap-1"
                        >
                          <span>🚫</span>
                          <span className="hidden sm:inline">Block</span>
                        </button>
                      </div>
                    </div>

                    {/* SAFE REMOVE FRIEND CONFIRMATION STRIP */}
                    {confirmRemoveFriendInThread &&
                      selectedUserId &&
                      getFriendshipStatus(doc, selectedUserId, selectedUserName) === "friends" && (
                        <div className="relative z-10 px-3 py-2 bg-zinc-900/95 border-b border-emerald-400/40 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
                          <p className="font-bold text-zinc-100 min-w-0">
                            ✓ You and <strong>{selectedUserName}</strong> are Friends. Remove friend for both of you?
                          </p>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={friendActionBusy}
                              onClick={() =>
                                void handleRemoveFriend(selectedUserId, selectedUserName)
                              }
                              className="rounded-lg bg-red-600 hover:bg-red-500 px-3 py-1 text-[11px] font-black text-white cursor-pointer"
                            >
                              Remove Friend
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveFriendInThread(false)}
                              className="rounded-lg bg-white/15 hover:bg-white/25 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                            >
                              Keep Friends
                            </button>
                          </div>
                        </div>
                      )}

                    {/* INSTANT BLOCK CONFIRMATION STRIP */}
                    {confirmBlockTarget && (
                      <div className="relative z-10 px-3 py-2.5 bg-red-950/95 border-b border-red-400/60 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
                        <p className="font-bold text-red-100 min-w-0">
                          🚫 Immediately block <strong>{confirmBlockTarget.userName}</strong>? They will be permanently blocked from messaging you.
                        </p>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              void handleImmediateBlock(
                                confirmBlockTarget.userId,
                                confirmBlockTarget.userName
                              )
                            }
                            className="rounded-lg bg-red-600 hover:bg-red-500 px-3 py-1.5 text-[11px] font-black text-white cursor-pointer"
                          >
                            Yes, Block Now
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmBlockTarget(null)}
                            className="rounded-lg bg-white/15 hover:bg-white/25 px-2.5 py-1.5 text-[11px] font-bold text-white cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {/* ============================================================= */}
                    {/* INCOMING FIRST-TIME MESSAGE REQUEST CONSENT GATE (RECIPIENT)  */}
                    {/* ============================================================= */}
                    {activeHandshake.isIncomingPendingForMe ? (
                      <div className="relative z-10 flex-1 flex items-center justify-center p-5">
                        <div className="rabtv-msg-sheet w-full max-w-md rounded-3xl border-2 border-amber-400/75 bg-gradient-to-b from-amber-950/50 via-zinc-950 to-black p-6 text-center space-y-4 shadow-[0_20px_70px_rgba(0,0,0,0.95)]">
                          <div className="flex justify-center">
                            <MascotAvatar mascot={selectedUserMascot} size="lg" rounded="full" />
                          </div>
                          <div className="space-y-1.5">
                            <span className="inline-block rounded-full border border-amber-400/60 bg-amber-500/20 px-3 py-0.5 text-[10px] font-black uppercase tracking-widest text-amber-200">
                              📩 New Message Request
                            </span>
                            <h3 className="text-base sm:text-lg font-black text-white">
                              {selectedUserName} is trying to contact you.
                            </h3>
                            <p className="text-xs text-zinc-300 leading-relaxed">
                              Do you wish to read their message? If you click <strong>Yes</strong>, it will open two-way chat so both of you can message each other.
                            </p>
                          </div>

                          <div className="space-y-2 pt-1">
                            <button
                              type="button"
                              disabled={handshakeBusy}
                              onClick={() => void handleRespondHandshake("accepted")}
                              className="w-full h-11 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:brightness-110 text-xs font-black uppercase tracking-wider text-white shadow-lg cursor-pointer disabled:opacity-50 transition"
                            >
                              {handshakeBusy ? "Opening Chat..." : "✓ Yes, Read Message & Open Chat"}
                            </button>
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  openMemberProfilePage(
                                    selectedUserId,
                                    selectedUserName,
                                    selectedUserMascot
                                  )
                                }
                                className="h-10 rounded-xl border border-cyan-400/50 bg-cyan-950/50 hover:bg-cyan-600 text-xs font-black text-cyan-200 hover:text-white cursor-pointer transition"
                              >
                                🪪 View Profile
                              </button>
                              <button
                                type="button"
                                disabled={handshakeBusy}
                                onClick={() => void handleRespondHandshake("declined")}
                                className="h-10 rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 text-xs font-black text-zinc-200 cursor-pointer transition"
                              >
                                ✕ Decline
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <>
                        {/* MOVIE CONTEXT BANNER */}
                        {(pendingContext || activeThread?.topicContext) && (
                          <div className="relative z-10 px-3 py-2 bg-indigo-950/75 backdrop-blur-md border-b border-indigo-400/30 flex items-center justify-between gap-2 text-[11px] shrink-0 min-w-0">
                            <div className="min-w-0">
                              <span className="font-black text-indigo-200">
                                🎬 Talking about:{" "}
                                {(pendingContext || activeThread?.topicContext)?.title}
                              </span>
                              {(pendingContext || activeThread?.topicContext)?.commentSnippet && (
                                <p className="text-[10.5px] text-zinc-300 truncate italic">
                                  &ldquo;
                                  {(pendingContext || activeThread?.topicContext)?.commentSnippet}
                                  &rdquo;
                                </p>
                              )}
                            </div>
                            {pendingContext && (
                              <button
                                type="button"
                                onClick={() => setPendingContext(null)}
                                className="text-zinc-400 hover:text-white text-xs px-1.5 cursor-pointer shrink-0"
                                aria-label="Clear movie tag"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        )}

                        {/* MESSENGER-STYLE GROUPED CHAT BUBBLES FEED (With Top & Bottom Scroll Fades) */}
                        <div className="rabtv-msg-feed-wrap">
                          <div className="rabtv-msg-fade-top" aria-hidden="true" />
                          <div className="rabtv-msg-scroll p-3 sm:p-4 pt-5 pb-6 space-y-2.5">
                          {!activeThread || activeThread.messages.length === 0 ? (
                            <div className="py-6 flex flex-col items-center text-center space-y-3">
                              <div className="rabtv-msg-empty-art">
                                <img
                                  src={ASSETS.chatEmptyState}
                                  alt="Waiting for first message"
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="rabtv-msg-avatar-ring">
                                  <MascotAvatar mascot={selectedUserMascot} size="sm" rounded="full" />
                                </span>
                                <p className="text-sm font-black text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                                  {selectedUserName}
                                </p>
                              </div>
                              <p className="text-[11.5px] text-zinc-200 max-w-xs mx-auto leading-relaxed bg-black/55 rounded-xl px-3 py-2 border border-white/10">
                                {myBuddiesSet.has(selectedUserId)
                                  ? "You are Watch Buddy friends! Say hello or plan a movie night."
                                  : `Send your first message below — ${selectedUserName} will be asked if they'd like to read it and open two-way chat!`}
                              </p>
                            </div>
                          ) : (
                            activeThread.messages.map((m, idx) => {
                              const mine = m.senderId === me.userId;
                              const nextMsg = activeThread.messages[idx + 1];
                              const isLastInGroup = !nextMsg || nextMsg.senderId !== m.senderId;
                              const reactionEntries = Object.entries(m.reactions || {}).filter(
                                ([, users]) => users.length > 0
                              );

                              return (
                                <div
                                  key={m.id}
                                  className={`flex items-end gap-2 ${
                                    mine ? "justify-end" : "justify-start"
                                  } min-w-0`}
                                >
                                  {!mine && (
                                    <div className="w-7 shrink-0">
                                      {isLastInGroup ? (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            openMemberProfilePage(
                                              m.senderId,
                                              m.senderName,
                                              m.senderMascot
                                            )
                                          }
                                          title={`View ${m.senderName}'s profile`}
                                          className="cursor-pointer rounded-full focus:outline-none"
                                        >
                                          <MascotAvatar
                                            mascot={m.senderMascot || selectedUserMascot}
                                            size="xs"
                                            rounded="full"
                                          />
                                        </button>
                                      ) : (
                                        <span className="block w-7" />
                                      )}
                                    </div>
                                  )}

                                  <div
                                    className={`flex flex-col ${
                                      mine ? "items-end" : "items-start"
                                    } min-w-0 max-w-full`}
                                  >
                                    <div className="relative flex items-center gap-1.5 max-w-full">
                                      {mine && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setReactingMessageId((cur) =>
                                              cur === m.id ? null : m.id
                                            )
                                          }
                                          title="React with safe emoji"
                                          className="opacity-65 hover:opacity-100 text-xs px-1 cursor-pointer shrink-0"
                                        >
                                          ☺
                                        </button>
                                      )}

                                      <div
                                        className={`rabtv-msg-bubble rabtv-msg-bubble-armored text-xs sm:text-[13.5px] leading-relaxed ${
                                          mine
                                            ? "rabtv-msg-bubble-in-r rabtv-msg-bubble-armored--out text-white"
                                            : "rabtv-msg-bubble-in-l rabtv-msg-bubble-armored--in text-zinc-100"
                                        }`}
                                      >
                                        {m.mediaContext?.title && (
                                          <div className="mb-1.5 rounded-xl bg-black/40 border border-white/10 px-2.5 py-1 text-[10px] font-bold text-amber-300">
                                            🎬 {m.mediaContext.title}
                                          </div>
                                        )}
                                        <p className="m-0">{m.text}</p>
                                      </div>

                                      {!mine && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setReactingMessageId((cur) =>
                                              cur === m.id ? null : m.id
                                            )
                                          }
                                          title="React with safe emoji"
                                          className="opacity-65 hover:opacity-100 text-xs px-1 cursor-pointer shrink-0"
                                        >
                                          ☺
                                        </button>
                                      )}
                                    </div>

                                    {reactingMessageId === m.id && (
                                      <div className="rabtv-msg-drop mt-1 inline-flex items-center gap-1 rounded-full border border-white/20 bg-zinc-950/95 px-2 py-1 shadow-xl">
                                        {SAFE_QUICK_REACTIONS.map((em) => (
                                          <button
                                            key={em}
                                            type="button"
                                            onClick={() =>
                                              void handleReactionTap(activeThread.id, m.id, em)
                                            }
                                            className="h-7 w-7 rounded-full hover:bg-white/15 flex items-center justify-center text-sm cursor-pointer transition hover:scale-110"
                                          >
                                            {em}
                                          </button>
                                        ))}
                                      </div>
                                    )}

                                    {reactionEntries.length > 0 && (
                                      <div className="flex flex-wrap gap-1 mt-1 px-1">
                                        {reactionEntries.map(([em, users]) => {
                                          const iReacted = users.includes(me.userId);
                                          return (
                                            <button
                                              key={em}
                                              type="button"
                                              onClick={() =>
                                                void handleReactionTap(activeThread.id, m.id, em)
                                              }
                                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-bold cursor-pointer transition ${
                                                iReacted
                                                  ? "border-cyan-400/70 bg-cyan-950/70 text-white"
                                                  : "border-white/15 bg-black/75 text-zinc-300"
                                              }`}
                                            >
                                              <span>{em}</span>
                                              <span>{users.length}</span>
                                            </button>
                                          );
                                        })}
                                      </div>
                                    )}

                                    {isLastInGroup && (
                                      <div className="flex items-center gap-2 mt-0.5 px-1.5 text-[10px] text-zinc-400">
                                        <span>{formatShortTime(m.createdAt)}</span>
                                        {!mine && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setReportTarget({
                                                userId: m.senderId,
                                                userName: m.senderName,
                                                messageSnippet: m.text,
                                                threadId: activeThread.id,
                                              })
                                            }
                                            className="text-zinc-500 hover:text-amber-300 font-bold cursor-pointer"
                                          >
                                            Report
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );
                            })
                          )}
                          {sending && (
                            <div className="flex justify-end pr-2 pt-1" aria-label="Sending message">
                              <div className="rabtv-msg-typing-pill animate-pulse" />
                            </div>
                          )}
                          <div ref={messagesEndRef} />
                          </div>
                          <div className="rabtv-msg-fade-bottom" aria-hidden="true" />
                        </div>

                        {/* MESSENGER COMPOSER (Honors Pending Outgoing Request & Declined State!) */}
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleSendText();
                          }}
                          className="rabtv-msg-composer relative z-10 space-y-2"
                        >
                          {composerError && !activeHandshake.isOutgoingPendingFromMe && (
                            <div
                              role="alert"
                              className="rounded-xl border border-red-400/75 bg-red-950/92 px-3 py-2 text-[11px] font-bold text-red-100 flex items-center justify-between gap-2"
                            >
                              <span className="min-w-0 truncate">🛡️ {composerError}</span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {draftText.trim() && (
                                  <button
                                    type="button"
                                    disabled={sending}
                                    onClick={() => void handleSendText()}
                                    className="rounded-lg bg-red-600 hover:bg-red-500 px-2.5 py-1 text-[10px] font-black text-white cursor-pointer"
                                  >
                                    ↻ Retry
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setComposerError(null)}
                                  aria-label="Dismiss error"
                                  className="rounded-lg bg-white/10 hover:bg-white/20 px-1.5 py-1 text-[10px] font-black text-white cursor-pointer"
                                >
                                  ✕
                                </button>
                              </div>
                            </div>
                          )}

                          {showEmojiPicker &&
                            permissionCheck.allowed &&
                            !activeHandshake.isOutgoingPendingFromMe &&
                            activeHandshake.status !== "declined" && (
                              <div className="rabtv-msg-drop rabtv-msg-emoji-tray rounded-2xl border border-white/15 bg-black/90 p-2.5 grid grid-cols-8 sm:grid-cols-12 gap-1">
                                {SAFE_CHAT_EMOJIS.map((em) => (
                                  <button
                                    key={em}
                                    type="button"
                                    onClick={() => insertSafeEmoji(em)}
                                    className="h-9 rounded-xl hover:bg-white/15 flex items-center justify-center text-lg cursor-pointer transition duration-150 hover:scale-125 active:scale-90"
                                  >
                                    {em}
                                  </button>
                                ))}
                              </div>
                            )}

                          {activeHandshake.isOutgoingPendingFromMe ? (
                            <div className="rounded-xl border border-cyan-400/45 bg-cyan-950/45 px-3.5 py-2.5 text-center text-xs font-bold text-cyan-100">
                              ⏳ Message request sent to <strong>{selectedUserName}</strong>. Two-way chat unlocks as soon as they click <strong>Yes</strong>!
                            </div>
                          ) : activeHandshake.status === "declined" ? (
                            <div className="rounded-xl border border-white/15 bg-black/70 px-3.5 py-2.5 text-center text-xs font-bold text-zinc-400">
                              ✕ {selectedUserName} declined this message request.
                            </div>
                          ) : !permissionCheck.allowed ? (
                            <div className="rounded-xl border border-white/12 bg-black/65 px-3 py-2.5 text-center text-xs font-bold text-zinc-300">
                              🔒 {permissionCheck.reason}
                            </div>
                          ) : (
                            <>
                              <div className="flex items-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setShowEmojiPicker((v) => !v)}
                                  title="Open Safe Emoji Picker"
                                  className={`h-11 w-11 rounded-2xl border flex items-center justify-center text-lg cursor-pointer shrink-0 transition ${
                                    showEmojiPicker
                                      ? "border-cyan-400 bg-cyan-950/75 shadow-[0_0_12px_rgba(34,211,238,0.4)]"
                                      : "border-white/20 bg-black/80 hover:bg-white/15"
                                  }`}
                                >
                                  😊
                                </button>
                                <div className="rabtv-msg-input-shell">
                                  <textarea
                                    ref={composerRef}
                                    rows={1}
                                    maxLength={MAX_CHAT_MESSAGE_LENGTH}
                                    value={draftText}
                                    onPaste={handleComposerPaste}
                                    onDrop={handleComposerDrop}
                                    onChange={(e) => {
                                      setDraftText(e.target.value);
                                      if (composerError) setComposerError(null);
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter" && !e.shiftKey) {
                                        e.preventDefault();
                                        void handleSendText();
                                      }
                                    }}
                                    placeholder={
                                      activeHandshake.status === "none" &&
                                      !myBuddiesSet.has(selectedUserId)
                                        ? `Message request to ${selectedUserName}...`
                                        : `Aa — Message ${selectedUserName}...`
                                    }
                                    className="rabtv-msg-input-field placeholder-zinc-400"
                                  />
                                </div>
                                {draftText.trim() ? (
                                  <button
                                    type="submit"
                                    disabled={sending}
                                    aria-label="Send message"
                                    title="Send message"
                                    className="rabtv-msg-send-btn disabled:opacity-45"
                                  />
                                ) : (
                                  <button
                                    type="button"
                                    disabled={sending}
                                    onClick={() => void handleSendText("👍")}
                                    title="Send quick Thumbs Up"
                                    className="h-11 w-11 rounded-2xl border border-cyan-400/55 bg-gradient-to-r from-cyan-700 to-blue-700 hover:brightness-110 text-lg flex items-center justify-center shadow-lg cursor-pointer shrink-0 disabled:opacity-45 transition"
                                  >
                                    👍
                                  </button>
                                )}
                              </div>
                              <div className="rabtv-msg-composer-footer flex items-center justify-between text-[10px] text-zinc-400 px-1">
                                <span>🛡️ Text &amp; Safe Emojis Only • No Links, Phones, or Media Uploads</span>
                                <span
                                  className={
                                    draftText.length > MAX_CHAT_MESSAGE_LENGTH - 50
                                      ? "text-amber-300 font-black"
                                      : ""
                                  }
                                >
                                  {draftText.length} / {MAX_CHAT_MESSAGE_LENGTH}
                                </span>
                              </div>
                            </>
                          )}
                        </form>
                      </>
                    )}
                  </>
                )}
              </section>
            </>
          )}
        </div>

        {/* FULL GRUNGE-NEON FACEBOOK-STYLE PUBLIC PROFILE PAGE OVERLAY */}
        {viewingProfile && (
          <MemberProfileView
            profile={viewingProfile}
            isOwnProfile={viewingProfile.userId === me.userId}
            isFriend={
              getFriendshipStatus(doc, viewingProfile.userId, viewingProfile.displayName) ===
              "friends"
            }
            friendStatus={getFriendshipStatus(
              doc,
              viewingProfile.userId,
              viewingProfile.displayName
            )}
            friendBusy={friendActionBusy}
            myIdentity={me}
            friendProfiles={viewedProfileFriends}
            onClose={() => setViewingProfile(null)}
            onStartMessage={(prof) =>
              openConversation(prof.userId, prof.displayName, prof.mascot, null)
            }
            onToggleFriend={(prof) => void handleBuddyToggle(prof.userId, prof.displayName)}
            onAcceptFriendRequest={(prof) =>
              void handleRespondFriendRequest(
                prof.userId,
                prof.displayName,
                "accept",
                undefined,
                prof.mascot
              )
            }
            onDeclineFriendRequest={(prof) =>
              void handleRespondFriendRequest(
                prof.userId,
                prof.displayName,
                "decline",
                undefined,
                prof.mascot
              )
            }
            onCancelFriendRequest={(prof) =>
              void handleCancelFriendRequest(prof.userId, prof.displayName)
            }
            onRemoveFriend={(prof) => void handleRemoveFriend(prof.userId, prof.displayName)}
            onSendMovieInvite={(prof, movieTitle) =>
              handleSendMovieInviteFromProfile(prof, movieTitle)
            }
            onReportUser={(prof) => {
              setViewingProfile(null);
              setReportTarget({
                userId: prof.userId,
                userName: prof.displayName,
              });
            }}
            onBlockUser={(prof) => void handleImmediateBlock(prof.userId, prof.displayName)}
            onOpenOtherProfile={(other) => setViewingProfile(other)}
            onProfileSaved={(updated) => {
              setViewingProfile(updated);
              setProfilesById((prev) => ({ ...prev, [updated.userId]: updated }));
              setServerMembers((prev) => {
                const idx = prev.findIndex((p) => p.userId === updated.userId);
                if (idx === -1) return [updated, ...prev];
                const copy = [...prev];
                copy[idx] = updated;
                return copy;
              });
            }}
          />
        )}

        {/* INSTANT HARASSMENT REPORT & BLOCK MODAL SHEET */}
        {reportTarget && (
          <div className="absolute inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
            <div className="rabtv-msg-sheet w-full max-w-md rounded-3xl border border-amber-400/50 bg-zinc-950 p-5 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-black uppercase tracking-wide text-amber-300">
                  🚩 Report {reportTarget.userName}
                </h3>
                <button
                  type="button"
                  onClick={() => setReportTarget(null)}
                  className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {reportTarget.messageSnippet && (
                <div className="rounded-xl border border-white/10 bg-black/70 p-2.5 text-[11px] text-zinc-300 italic break-words">
                  &ldquo;{reportTarget.messageSnippet.slice(0, 160)}&rdquo;
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-[11px] font-black uppercase tracking-wider text-zinc-300">
                  Reason
                </label>
                <div className="space-y-1.5">
                  {REPORT_REASONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setReportReason(r)}
                      className={`w-full text-left rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer transition ${
                        reportReason === r
                          ? "border-amber-400 bg-amber-950/60 text-white"
                          : "border-white/12 bg-black/60 text-zinc-300 hover:border-white/30"
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  disabled={reportBusy}
                  onClick={() => void handleSubmitReport(true)}
                  className="h-11 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-black text-white cursor-pointer disabled:opacity-50"
                >
                  🚫 Report &amp; Block Now
                </button>
                <button
                  type="button"
                  disabled={reportBusy}
                  onClick={() => void handleSubmitReport(false)}
                  className="h-11 rounded-xl border border-amber-400/50 bg-amber-950/60 hover:bg-amber-600 text-xs font-black text-white cursor-pointer disabled:opacity-50"
                >
                  🚩 Send Report Only
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}