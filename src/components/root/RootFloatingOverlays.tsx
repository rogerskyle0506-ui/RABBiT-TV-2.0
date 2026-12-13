// src/components/root/RootFloatingOverlays.tsx
import React, { useState, memo } from "react";
import { triggerOpenAdminUnifiedInbox } from "@/lib/activation-chat";
import { triggerOpenAdminTrialsModal } from "@/lib/trial-monitor";
import { triggerOpenUserChat } from "@/lib/user-chat-service";
import {
  revertAppToEnglish,
  setAppLanguagePreference,
  SUPPORTED_APP_LANGUAGES,
  dismissRegionalSyncPrompt,
  applyRegionalSuiteForProfile,
  resetRegionalSuiteToDefault,
  type PendingRegionalSyncPrompt,
  type LocaleRegionProfile,
} from "@/lib/auto-translate";
import { requestDeviceStoragePermission } from "@/lib/device-vault";
import { syncTmdbCatalogToDevice } from "@/lib/tmdb-catalog-sync";
import {
  stopCastMode,
  dismissCastHelperModal,
  type DeviceCastState,
} from "@/lib/device-cast";
import { ROOT_FOOTER_BTN_IDLE_URL } from "./root-theme";

export interface AdminStartupCatchup {
  unreadChats: number;
  flaggedTrials: number;
  chatReports: number;
}

export const RootFloatingOverlays = memo(function RootFloatingOverlays({
  webAuthenticated,
  showFirstStartModal,
  showSplashIntro,
  showTosModal,
  isPlayerRoute,
  isAdmin,
  isTrialActive,
  showTrialUpgradeChat,
  showAdminInbox,
  showAdminTrials,
  trialReplyAlert,
  adminStartupCatchup,
  regionalSyncPrompt,
  regionalSyncConfirmToast,
  activeAppLang,
  activeRegionProfile,
  userChatAllowed,
  showUserChatModal,
  incomingFriendReqCount,
  unreadUserChatCount,
  castState,
  showStoragePrompt,
  underageRemovalNotice,
  onClearTrialReplyAlert,
  onOpenTrialUpgradeChat,
  onDismissAdminCatchup,
  onDismissRegionalPrompt,
  onRegionProfileChanged,
  onShowRegionalToast,
  onCloseStoragePrompt,
  onDismissUnderageNotice,
}: {
  webAuthenticated: boolean;
  showFirstStartModal: boolean;
  showSplashIntro: boolean;
  showTosModal: boolean;
  isPlayerRoute: boolean;
  isAdmin: boolean;
  isTrialActive: boolean;
  showTrialUpgradeChat: boolean;
  showAdminInbox: boolean;
  showAdminTrials: boolean;
  trialReplyAlert: { text: string; hasKey: boolean } | null;
  adminStartupCatchup: AdminStartupCatchup | null;
  regionalSyncPrompt: PendingRegionalSyncPrompt | null;
  regionalSyncConfirmToast: string | null;
  activeAppLang: string;
  activeRegionProfile: LocaleRegionProfile | null;
  userChatAllowed: boolean;
  showUserChatModal: boolean;
  incomingFriendReqCount: number;
  unreadUserChatCount: number;
  castState: DeviceCastState;
  showStoragePrompt: boolean;
  underageRemovalNotice: number | null;
  onClearTrialReplyAlert: () => void;
  onOpenTrialUpgradeChat: () => void;
  onDismissAdminCatchup: () => void;
  onDismissRegionalPrompt: () => void;
  onRegionProfileChanged: (prof: LocaleRegionProfile | null) => void;
  onShowRegionalToast: (msg: string | null) => void;
  onCloseStoragePrompt: () => void;
  onDismissUnderageNotice: () => void;
}) {
  const [showQuickLangMenu, setShowQuickLangMenu] = useState(false);
  const [storagePromptBusy, setStoragePromptBusy] = useState(false);

  return (
    <>
  {/* TRIAL USER LIVE UPGRADE REPLY / PUSHED KEY CORNER PILL */}
  {trialReplyAlert && isTrialActive && !isAdmin && !showTrialUpgradeChat && (
    <div className="rabtv-vidsrc-protected fixed bottom-4 right-4 z-[99990] max-w-xs">
      <button
        type="button"
        onClick={() => {
          onClearTrialReplyAlert();
          onOpenTrialUpgradeChat();
        }}
        className={`w-full text-left rounded-2xl border-2 px-4 py-3 text-xs font-black text-white shadow-2xl transition hover:scale-[1.02] cursor-pointer ${
          trialReplyAlert.hasKey
            ? "bg-emerald-950/96 border-emerald-400 shadow-[0_0_26px_rgba(16,185,129,0.55)]"
            : "bg-zinc-950/96 border-amber-400 shadow-[0_0_24px_rgba(245,158,11,0.45)]"
        }`}
      >
        <span className="block">{trialReplyAlert.text}</span>
        <span className="block text-[10px] font-bold text-amber-300 mt-0.5">
          Tap here to open Upgrade Chat →
        </span>
      </button>
    </div>
  )}

  {/* ADMIN OFFLINE CATCH-UP PILL (Unread chats & critical trial bypass alerts arrived while app was closed) */}
  {isAdmin && adminStartupCatchup && !showAdminInbox && !showAdminTrials && (
    <div className="rabtv-vidsrc-protected fixed bottom-4 left-4 z-[99989] max-w-sm flex items-center gap-2 rounded-2xl border-2 border-amber-400/80 bg-zinc-950/96 px-3.5 py-2.5 text-xs text-white shadow-[0_14px_40px_rgba(0,0,0,0.92)]">
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="font-black text-amber-300">📥 Admin Catch-Up Ready</p>
        <p className="text-[11px] text-zinc-200">
          {adminStartupCatchup.chatReports > 0 && (
            <span className="text-red-300 font-extrabold">
              🚨 {adminStartupCatchup.chatReports} chat report(s){" "}
            </span>
          )}
          {adminStartupCatchup.unreadChats > 0 && (
            <span>💬 {adminStartupCatchup.unreadChats} unread chat(s) </span>
          )}
          {adminStartupCatchup.flaggedTrials > 0 && (
            <span className="text-amber-300 font-extrabold">
              ⏳ {adminStartupCatchup.flaggedTrials} trial alert(s)
            </span>
          )}
        </p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => {
            const goReports = adminStartupCatchup.chatReports > 0;
            const goTrials =
              !goReports &&
              adminStartupCatchup.unreadChats === 0 &&
              adminStartupCatchup.flaggedTrials > 0;
            onDismissAdminCatchup();
            if (goReports) {
              triggerOpenAdminUnifiedInbox("reports" as any);
            } else if (goTrials) {
              triggerOpenAdminTrialsModal();
            } else {
              triggerOpenAdminUnifiedInbox("chats");
            }
          }}
          className="rounded-xl bg-amber-500 hover:bg-amber-400 px-2.5 py-1.5 text-[10.5px] font-black text-black cursor-pointer"
        >
          Open
        </button>
        <button
          type="button"
          onClick={() => onDismissAdminCatchup()}
          className="rounded-xl bg-white/10 hover:bg-white/20 px-2 py-1.5 text-[10.5px] font-bold text-white cursor-pointer"
          aria-label="Dismiss catch-up"
        >
          ✕
        </button>
      </div>
    </div>
  )}

  {regionalSyncPrompt &&
    webAuthenticated &&
    !showFirstStartModal &&
    !showSplashIntro &&
    !showTosModal &&
    !isPlayerRoute && (
      <div
        role="dialog"
        aria-live="polite"
        aria-label="Regional Language Sync Suggestion"
        className="rabtv-vidsrc-protected fixed bottom-16 left-3 right-3 sm:left-auto sm:right-4 sm:max-w-md z-[99994]"
      >
        <div className="rounded-3xl border-2 border-cyan-400/75 bg-[#0c0a09]/96 p-4 sm:p-5 text-left text-white shadow-[0_20px_60px_rgba(0,0,0,0.95),0_0_30px_rgba(34,211,238,0.28)] backdrop-blur-xl space-y-3">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-2xl shrink-0">
                {regionalSyncPrompt.profile.flag}
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-widest text-cyan-300">
                  Smart Region Match Detected
                </p>
                <h3 className="text-sm sm:text-base font-black text-white leading-snug">
                  Switch region &amp; settings to{" "}
                  {regionalSyncPrompt.profile.regionLabel}?
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                dismissRegionalSyncPrompt(regionalSyncPrompt.profile.key);
                onDismissRegionalPrompt();
              }}
              aria-label="Dismiss region suggestion"
              className="h-7 w-7 shrink-0 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-black text-zinc-200 cursor-pointer flex items-center justify-center"
            >
              ✕
            </button>
          </div>

          <p className="text-xs text-zinc-200 leading-relaxed">
            Hey! We noticed you&apos;re using{" "}
            <strong className="text-white">
              {regionalSyncPrompt.profile.languageName}
            </strong>
            . Want us to put{" "}
            <strong className="text-cyan-200">
              {regionalSyncPrompt.profile.languageName} movies, TV shows &amp; spoken-language titles first
            </strong>{" "}
            (automatically filling any gaps with{" "}
            <strong className="text-white">
              {regionalSyncPrompt.secondaryLangLabel}
            </strong>{" "}
            so your catalog is never empty), plus align streaming region (
            {regionalSyncPrompt.profile.watchRegion}) &amp;{" "}
            {regionalSyncPrompt.profile.clockFormat} clock?
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => {
                const prof = regionalSyncPrompt.profile;
                applyRegionalSuiteForProfile(prof, {
                  includeRegionalSettings: true,
                });
                onRegionProfileChanged(prof);
                onDismissRegionalPrompt();
                onShowRegionalToast(
                  `${prof.flag} Switched to ${prof.regionLabel} — ${prof.languageName} shows & movies now appear first!`
                );
                window.setTimeout(
                  () => onShowRegionalToast(null),
                  4200
                );
              }}
              className="w-full rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 hover:brightness-110 px-3.5 py-2.5 text-xs font-black text-white shadow-lg cursor-pointer transition"
            >
              ✓ Yes, Switch All
            </button>
            <button
              type="button"
              onClick={() => {
                const prof = regionalSyncPrompt.profile;
                applyRegionalSuiteForProfile(prof, {
                  includeRegionalSettings: false,
                });
                onRegionProfileChanged(prof);
                onDismissRegionalPrompt();
                onShowRegionalToast(
                  `${prof.flag} Catalog updated — ${prof.languageName} titles now load first!`
                );
                window.setTimeout(
                  () => onShowRegionalToast(null),
                  4200
                );
              }}
              className="w-full rounded-xl border border-cyan-400/50 bg-cyan-950/70 hover:bg-cyan-900/80 px-3.5 py-2.5 text-xs font-extrabold text-cyan-100 cursor-pointer transition"
            >
              🎬 Catalog Only
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              dismissRegionalSyncPrompt(regionalSyncPrompt.profile.key);
              onDismissRegionalPrompt();
            }}
            className="w-full rounded-xl border border-white/12 bg-white/5 hover:bg-white/10 py-1.5 text-[11px] font-bold text-zinc-400 hover:text-white cursor-pointer transition"
          >
            Keep Current Region (Don&apos;t ask again for{" "}
            {regionalSyncPrompt.profile.languageName})
          </button>
        </div>
      </div>
    )}

  {/* REGIONAL SYNC CONFIRMATION TOAST */}
  {regionalSyncConfirmToast && (
    <div className="rabtv-vidsrc-protected fixed top-20 left-1/2 -translate-x-1/2 z-[99995] max-w-md w-[92%] sm:w-auto rounded-2xl border border-emerald-400/70 bg-emerald-950/95 px-4 py-2.5 text-center text-xs font-black text-emerald-100 shadow-2xl">
      {regionalSyncConfirmToast}
    </div>
  )}

  {/* 1-TAP REVERT TO ENGLISH / LANGUAGE & REGION SWITCHER PILL */}
  {(activeAppLang !== "en" || activeRegionProfile !== null) &&
    !isPlayerRoute &&
    !showSplashIntro && (
      <div
        data-no-translate="true"
        className="rabtv-vidsrc-protected fixed bottom-4 left-4 z-[99986] flex flex-col items-start gap-1.5"
      >
        {showQuickLangMenu && (
          <div className="w-56 max-h-64 overflow-y-auto rounded-2xl border border-white/25 bg-zinc-950/96 p-1.5 shadow-2xl space-y-1">
            {activeRegionProfile && (
              <button
                type="button"
                onClick={() => {
                  resetRegionalSuiteToDefault();
                  onRegionProfileChanged(null);
                  setShowQuickLangMenu(false);
                }}
                className="w-full text-left rounded-xl px-2.5 py-1.5 text-[11px] font-black text-amber-200 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 cursor-pointer transition"
              >
                🌍 Reset Catalog Region to Global
              </button>
            )}
            {SUPPORTED_APP_LANGUAGES.map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => {
                  setAppLanguagePreference(l.code);
                  setShowQuickLangMenu(false);
                }}
                className={`w-full text-left rounded-xl px-2.5 py-1.5 text-[11px] font-bold cursor-pointer transition ${
                  activeAppLang === l.code
                    ? "bg-emerald-600 text-white"
                    : "text-zinc-200 hover:bg-white/10"
                }`}
              >
                {l.nativeLabel}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-center gap-1 rounded-full border border-white/25 bg-zinc-950/92 p-1 shadow-[0_10px_28px_rgba(0,0,0,0.88)] backdrop-blur-md">
          {activeAppLang !== "en" && (
            <button
              type="button"
              onClick={() => {
                revertAppToEnglish(false);
                setShowQuickLangMenu(false);
              }}
              title="Revert UI back to original English"
              className="rounded-full bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-[11px] font-black text-white cursor-pointer transition"
            >
              ↺ English
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowQuickLangMenu((v) => !v)}
            title="Choose app language or reset regional catalog"
            className="rounded-full bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-[11px] font-bold text-zinc-100 cursor-pointer transition"
          >
            {activeRegionProfile ? activeRegionProfile.flag : "🌐"}{" "}
            {activeAppLang.toUpperCase()}
            {activeRegionProfile ? ` • ${activeRegionProfile.watchRegion}` : ""} ▾
          </button>
        </div>
      </div>
    )}

  {/* 16+ COMMUNITY CHAT FLOATING LAUNCH BUTTON (Strictly hidden for under-16, Kids Mode & video players) */}
  {userChatAllowed &&
    webAuthenticated &&
    !showFirstStartModal &&
    !showSplashIntro &&
    !isPlayerRoute &&
    !showUserChatModal && (
      <div className="rabtv-vidsrc-protected fixed bottom-4 right-4 z-[99985] flex items-center gap-2">
        {incomingFriendReqCount > 0 && (
          <button
            type="button"
            onClick={() =>
              triggerOpenUserChat({
                initialTab: "chats",
                openFriendRequests: true,
              })
            }
            aria-label={`${incomingFriendReqCount} pending friend request${incomingFriendReqCount === 1 ? "" : "s"}`}
            title={`${incomingFriendReqCount} incoming Friend Request${incomingFriendReqCount === 1 ? "" : "s"}`}
            style={{
              backgroundImage: `url(${ROOT_FOOTER_BTN_IDLE_URL})`,
              backgroundSize: "100% 100%",
              filter: "var(--rabtv-wrap-filter)",
            }}
            className="relative flex items-center gap-1.5 rounded-full border border-amber-400/75 px-3 py-2.5 text-xs font-black text-amber-200 shadow-[0_10px_30px_rgba(0,0,0,0.88),0_0_18px_rgba(245,158,11,0.45)] hover:scale-105 active:scale-95 transition cursor-pointer"
          >
            <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
              👤+
            </span>
            <span className="relative z-10 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-amber-400 px-1.5 text-[10px] font-black text-black ring-2 ring-black animate-pulse">
              {incomingFriendReqCount > 9 ? "9+" : incomingFriendReqCount}
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={() => triggerOpenUserChat({ initialTab: "chats" })}
          aria-label="Open Community Chat"
          title="Open Community Chat (16+)"
          style={{
            backgroundImage: `url(${ROOT_FOOTER_BTN_IDLE_URL})`,
            backgroundSize: "100% 100%",
            filter: "var(--rabtv-wrap-filter)",
          }}
          className="relative flex items-center gap-2 rounded-full border border-white/25 px-4 py-2.5 text-xs font-black text-white shadow-[0_10px_30px_rgba(0,0,0,0.88)] hover:scale-105 active:scale-95 transition cursor-pointer"
        >
          <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
            💬 Chat
          </span>
          {unreadUserChatCount > 0 && (
            <span className="relative z-10 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 text-[10px] font-black text-white ring-2 ring-black">
              {unreadUserChatCount > 9 ? "9+" : unreadUserChatCount}
            </span>
          )}
        </button>
      </div>
    )}

  {/* UNIVERSAL CAST HELPER MODAL (iPhone AirPlay / Android Quick Settings / Desktop Chrome Cast + Landscape TV Mode) */}
  {castState.helperModalOpen && (
    <div className="rabtv-vidsrc-protected fixed inset-0 z-[158500] flex items-center justify-center bg-black/85 p-4 backdrop-blur-md">
      <div className="max-w-md w-full rounded-3xl border-2 border-emerald-400/75 bg-zinc-950 p-6 text-left space-y-4 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-black text-emerald-300">
            {castState.helperTitle || "📺 Cast RABBiT TV to Your TV"}
          </h2>
          <button
            type="button"
            onClick={() => dismissCastHelperModal()}
            aria-label="Close cast guide"
            className="h-8 w-8 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-black text-white cursor-pointer"
          >
            ✕
          </button>
        </div>

        <ol className="space-y-2 text-xs text-zinc-200 list-decimal list-inside leading-relaxed">
          {castState.helperSteps.map((step, i) => (
            <li key={i} className="rounded-xl border border-white/10 bg-black/70 px-3 py-2">
              {step}
            </li>
          ))}
        </ol>

        <p className="text-[11px] text-emerald-200/90 bg-emerald-950/50 border border-emerald-400/35 rounded-xl px-3 py-2">
          ✓ <strong>Widescreen Landscape Cast Mode is ON</strong> — browsing stays in full TV landscape layout and fullscreen video fills 100% of your TV screen!
        </p>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={() => dismissCastHelperModal()}
            className="h-10 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 text-xs font-black text-white cursor-pointer"
          >
            ✓ Keep Casting
          </button>
          <button
            type="button"
            onClick={() => void stopCastMode()}
            className="h-10 rounded-xl border border-red-400/50 bg-red-950/75 hover:bg-red-800 text-xs font-black text-red-100 cursor-pointer"
          >
            Stop Cast Mode
          </button>
        </div>
      </div>
    </div>
  )}

  {/* NATIVE ANDROID FILE & STORAGE PERMISSION PROMPT (Saves TMDB Catalogs, Chats & Settings to Phone) */}
  {showStoragePrompt && (
    <div className="rabtv-vidsrc-protected fixed inset-0 z-[159000] flex items-center justify-center bg-black/85 p-4 backdrop-blur-md">
      <div className="max-w-md w-full rounded-3xl border-2 border-cyan-400/70 bg-zinc-950 p-6 text-center space-y-4 shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-cyan-500/20 border border-cyan-400/50 text-3xl">
          📁
        </div>
        <h2 className="text-lg font-black text-white uppercase tracking-wide">
          Allow File &amp; Storage Access
        </h2>
        <p className="text-xs text-zinc-200 leading-relaxed">
          Let <strong className="text-white">RABBiT TV</strong> save movie catalogs, chat logs, watch history, and settings directly to your phone (<span className="font-mono text-cyan-300">/Documents/RABBiT-TV</span>). This makes pages load faster and cuts down server requests.
        </p>
        <p className="text-[11px] text-zinc-400 leading-relaxed">
          On Android 11+, tapping below opens <strong className="text-zinc-200">All files access</strong> — just turn the switch <strong className="text-emerald-300">ON</strong> for RABBiT TV and press Back.
        </p>
        <div className="space-y-2 pt-1">
          <button
            type="button"
            disabled={storagePromptBusy}
            onClick={async () => {
              setStoragePromptBusy(true);
              try {
                const granted = await requestDeviceStoragePermission();
                if (granted) {
                  onCloseStoragePrompt();
                  void syncTmdbCatalogToDevice({ force: true });
                }
              } finally {
                setStoragePromptBusy(false);
              }
            }}
            className="w-full h-11 rounded-2xl bg-gradient-to-r from-emerald-600 to-cyan-600 hover:brightness-110 text-xs font-black uppercase tracking-wider text-white shadow-lg cursor-pointer disabled:opacity-50"
          >
            {storagePromptBusy ? "Opening Android Settings..." : "✓ Allow File & Storage Access"}
          </button>
          <button
            type="button"
            onClick={() => {
              try {
                sessionStorage.setItem("rabtv_storage_prompt_dismissed_v1", "1");
              } catch {
                // ignore
              }
              onCloseStoragePrompt();
            }}
            className="w-full h-10 rounded-xl border border-white/15 bg-white/8 hover:bg-white/15 text-xs font-bold text-zinc-300 cursor-pointer"
          >
            Not Now (I&apos;ll turn it on in Sidebar later)
          </button>
        </div>
      </div>
    </div>
  )}

  {/* UNDER-18 SAFETY AUTO-REMOVAL BANNER (Triggers if user admits age < 18 in chat) */}
  {underageRemovalNotice !== null && (
    <div className="rabtv-vidsrc-protected fixed inset-0 z-[160000] flex items-center justify-center bg-black/85 p-4 backdrop-blur-md">
      <div className="max-w-md w-full rounded-3xl border-2 border-amber-400/75 bg-zinc-950 p-6 text-center space-y-4 shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/20 border border-amber-400/50 text-3xl">
          🛡️
        </div>
        <h2 className="text-lg font-black text-white uppercase tracking-wide">
          Chat Removed for Your Safety
        </h2>
        <p className="text-xs text-zinc-200 leading-relaxed">
          Community Chat has been removed and your profile age has been automatically updated to{" "}
          <strong className="text-amber-300">{underageRemovalNotice}</strong>. Movies, TV shows, and age-appropriate content remain available.
        </p>
        <button
          type="button"
          onClick={() => onDismissUnderageNotice()}
          className="w-full h-11 rounded-2xl bg-amber-500 hover:bg-amber-400 text-xs font-black text-black cursor-pointer"
        >
          Understood
        </button>
      </div>
    </div>
  )}
    </>
  );
});
