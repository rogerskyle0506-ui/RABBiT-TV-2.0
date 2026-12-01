// src/components/CommentChatBridge.tsx
/**
 * ============================================================================
 * MOVIE & SHOW COMMENT -> PRIVATE CHAT BRIDGE (CommentChatBridge.tsx)
 * ============================================================================
 * Drop into `TitleCommunitySection.tsx` (and Movie Club):
 *  1. <ReviewChatReminderBanner /> — Reminds users to keep reviews focused on
 *     the title and take back-and-forth personal conversations to Private Chat.
 *  2. <CommentBranchToChatButton /> — 1-tap "💬 Take to Chat" button on any
 *     comment card that launches UserChatModal tagged with the movie/show!
 *
 * Strictly hidden for users under 16 or when Kids Safe Mode is locked ON.
 */

import React from "react";
import { isUserChatAllowed } from "@/lib/chat-moderation";
import {
  triggerOpenUserChat,
  getMyChatIdentity,
  getLocalBlockedUserIds,
  type ChatMediaContext,
} from "@/lib/user-chat-service";

const ACTION_BTN_BG =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-action-secondary.jpg";

export function ReviewChatReminderBanner({
  mediaTitle,
  replyCount = 0,
}: {
  mediaTitle?: string;
  replyCount?: number;
}) {
  // Strictly hidden for kids / under 16
  if (!isUserChatAllowed()) return null;

  const isBusyThread = replyCount >= 3;

  return (
    <div
      className={`rounded-2xl border px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs ${
        isBusyThread
          ? "border-amber-400/55 bg-amber-950/40 text-amber-100"
          : "border-white/15 bg-black/55 text-zinc-200"
      }`}
    >
      <div className="min-w-0 leading-snug">
        <span className="font-black text-white">
          {isBusyThread
            ? "💬 Busy conversation? Take it to Private Chat!"
            : "🎬 Keep Reviews Clean & Spoiler-Friendly"}
        </span>{" "}
        <span className="text-zinc-300">
          Use reviews for thoughts on {mediaTitle ? `"${mediaTitle}"` : "this title"}. For back-and-forth personal chats, tap{" "}
          <strong className="text-cyan-300">Take to Chat</strong> on any comment.
        </span>
      </div>
      <button
        type="button"
        onClick={() => triggerOpenUserChat({ initialTab: "chats" })}
        style={{
          backgroundImage: `url(${ACTION_BTN_BG})`,
          backgroundSize: "100% 100%",
          filter: "var(--rabtv-wrap-filter)",
        }}
        className="relative overflow-hidden rounded-xl px-3.5 py-2 text-[11px] font-black text-white shrink-0 cursor-pointer hover:brightness-110 transition border border-white/20"
      >
        <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
          💬 Open Community Chat
        </span>
      </button>
    </div>
  );
}

export function CommentBranchToChatButton({
  targetUserId,
  targetUserName,
  targetMascot,
  mediaContext,
}: {
  targetUserId: string;
  targetUserName: string;
  targetMascot?: string;
  mediaContext: ChatMediaContext;
}) {
  // Strictly hidden for kids / under 16
  if (!isUserChatAllowed()) return null;

  const me = getMyChatIdentity();
  const blocked = getLocalBlockedUserIds();
  if (!targetUserId || targetUserId === me.userId || blocked.includes(targetUserId)) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={() =>
        triggerOpenUserChat({
          targetUserId,
          targetUserName,
          targetMascot,
          mediaContext,
          initialTab: "chats",
        })
      }
      title={`Start a private 1-on-1 chat with ${targetUserName} about ${mediaContext.title}`}
      className="inline-flex items-center gap-1 rounded-full border border-cyan-400/45 bg-cyan-950/60 hover:bg-cyan-600 px-2.5 py-1 text-[10.5px] font-black text-cyan-200 hover:text-white transition cursor-pointer shrink-0"
    >
      <span>💬</span>
      <span>Take to Chat</span>
    </button>
  );
}
