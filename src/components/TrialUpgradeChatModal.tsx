// src/components/TrialUpgradeChatModal.tsx
import React, { useEffect, useState, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { resolveRepoAsset } from "@/lib/assets";
import { isAppUserIdle } from "@/lib/gist-client";
import {
  type AppTheme,
  getSavedTheme,
  getSavedUserAge,
  getHardwareLimits,
  getOrCreateDeviceId,
} from "@/lib/settings";
import {
  fetchActivationThreads,
  findMyActivationThread,
  sendUserActivationChatMessage,
  redeemPushedLifetimeKey,
  getLatestAdminMessage,
  playCustomerReplyPing,
  type ActivationRequestRecord,
} from "@/lib/activation-chat";

const SUPPORT_PHONE_RAW = "17058093865";
const SUPPORT_PHONE_DISPLAY = "(705) 809-3865";
const CHAT_COOLDOWN_KEY = "rabtv_trial_chat_cooldown_v1";

const IMG_TUC_FRAME = resolveRepoAsset(
  "rabbit-tv-referral-modal-frame.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-modal-frame.jpg"
);
const IMG_TUC_BANNER = resolveRepoAsset(
  "rabbit-tv-activation-banner.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-activation-banner.jpg"
);
const IMG_TUC_BTN_PRIMARY = resolveRepoAsset(
  "rabbit-tv-referral-btn-primary.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-btn-primary.jpg"
);
const IMG_TUC_BTN_EMERALD = resolveRepoAsset(
  "rabbit-tv-referral-btn-emerald.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-btn-emerald.jpg"
);
const IMG_TUC_TAB_IDLE = resolveRepoAsset(
  "rabbit-tv-referral-tab-idle.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-tab-idle.jpg"
);

const TRIAL_CHAT_STYLES = `
  :root, html[data-theme="violet"] { --rabtv-tuc-filter: hue-rotate(-78deg) saturate(1.12) brightness(1.02); }
  html[data-theme="red"] { --rabtv-tuc-filter: hue-rotate(0deg) saturate(1.08) brightness(1.0); }
  html[data-theme="midnight"] { --rabtv-tuc-filter: hue-rotate(-132deg) saturate(1.14) brightness(1.04); }
  html[data-theme="emerald"] { --rabtv-tuc-filter: hue-rotate(154deg) saturate(1.10) brightness(1.02); }
  html[data-theme="amber"] { --rabtv-tuc-filter: hue-rotate(28deg) saturate(1.14) brightness(1.04); }
  html[data-theme="cyan"] { --rabtv-tuc-filter: hue-rotate(-154deg) saturate(1.12) brightness(1.04); }

  @keyframes rabtvTucBackdropIn { from { opacity: 0; } to { opacity: 1; } }
  @keyframes rabtvTucModalPop {
    0% { opacity: 0; transform: translate3d(0, 18px, 0) scale(0.95); }
    100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
  }
  @keyframes rabtvTucBubbleL {
    0% { opacity: 0; transform: translate3d(-12px, 6px, 0) scale(0.97); }
    100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
  }
  @keyframes rabtvTucBubbleR {
    0% { opacity: 0; transform: translate3d(12px, 6px, 0) scale(0.97); }
    100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
  }
  .rabtv-tuc-backdrop { animation: rabtvTucBackdropIn 180ms ease-out forwards; }
  .rabtv-tuc-bubble-l { animation: rabtvTucBubbleL 220ms cubic-bezier(0.22, 1, 0.36, 1) forwards; }
  .rabtv-tuc-bubble-r { animation: rabtvTucBubbleR 220ms cubic-bezier(0.22, 1, 0.36, 1) forwards; }
  .rabtv-tuc-chip {
    transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), background-color 160ms ease, box-shadow 180ms ease;
  }
  .rabtv-tuc-chip:hover:not(:disabled),
  .rabtv-tuc-chip:focus-visible:not(:disabled) {
    transform: translateY(-2px) scale(1.03);
    box-shadow: 0 8px 22px rgba(245, 158, 11, 0.28);
  }
  .rabtv-tuc-shell {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    padding: clamp(20px, 5%, 30px) clamp(20px, 6%, 34px) !important;
    background-color: #0c0a09;
    animation: rabtvTucModalPop 260ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }
  @media (prefers-reduced-motion: reduce) {
    .rabtv-tuc-backdrop, .rabtv-tuc-shell, .rabtv-tuc-bubble-l, .rabtv-tuc-bubble-r { animation: none !important; }
    .rabtv-tuc-btn, .rabtv-tuc-chip { transition: none !important; }
  }
  .rabtv-tuc-shell-bg {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-image: url("${IMG_TUC_FRAME}");
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    filter: var(--rabtv-tuc-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-tuc-btn {
    position: relative;
    overflow: hidden;
    background-color: #0c0a09;
    border: 0 !important;
    clip-path: polygon(8px 0%, calc(100% - 8px) 0%, 100% 8px, 100% calc(100% - 8px), calc(100% - 8px) 100%, 8px 100%, 0% calc(100% - 8px), 0% 8px);
    transition: transform 140ms ease, filter 140ms ease;
  }
  .rabtv-tuc-btn:hover:not(:disabled), .rabtv-tuc-btn:focus-visible:not(:disabled) { transform: translateY(-1px) scale(1.045); filter: brightness(1.12); box-shadow: 0 10px 24px rgba(0,0,0,0.65); }
  .rabtv-tuc-btn:active:not(:disabled) { transform: scale(0.97); }
  .rabtv-tuc-btn-art {
    position: absolute;
    inset: -2px;
    background-size: 100% 100%;
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-tuc-btn-scrim {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 78% 72% at 50% 50%, rgba(12,10,9,0.36) 0%, rgba(12,10,9,0.14) 100%);
    pointer-events: none;
    z-index: 1;
  }
  .rabtv-tuc-btn-label {
    position: relative;
    z-index: 2;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    text-shadow: 0 1px 4px rgba(12,10,9,0.96);
  }
`;

export interface TrialUpgradeChatModalProps {
  isOpen: boolean;
  trialDaysRemaining?: number;
  appTheme?: AppTheme;
  onUpgraded?: () => void;
  onClose: () => void;
}

export function TrialUpgradeChatModal({
  isOpen,
  trialDaysRemaining = 0,
  appTheme: propTheme,
  onUpgraded,
  onClose,
}: TrialUpgradeChatModalProps) {
  const [appTheme, setAppTheme] = useState<AppTheme>(() => propTheme || getSavedTheme());
  const [isLowRam, setIsLowRam] = useState(() => getHardwareLimits().effectiveMode === "low");
  const [thread, setThread] = useState<ActivationRequestRecord | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [activatingKey, setActivatingKey] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [upgradedDone, setUpgradedDone] = useState(false);

  const lastAdminMsgIdRef = useRef<string>("");
  const chatEndRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);

  const profileName =
    (typeof window !== "undefined" ? localStorage.getItem("rabtv_profile_name") : "") ||
    "Member";
  const userAge = getSavedUserAge() || 18;
  const deviceId = getOrCreateDeviceId();

  const syncThread = useCallback(
    async (force = false) => {
      setSyncing(true);
      try {
        const all = await fetchActivationThreads({
          force,
          maxAgeMs: force ? 0 : 20_000,
        });
        const mine = findMyActivationThread(all, deviceId);
        if (mine) {
          const latestAdmin = getLatestAdminMessage(mine);
          if (latestAdmin && latestAdmin.id !== lastAdminMsgIdRef.current) {
            if (lastAdminMsgIdRef.current !== "") {
              playCustomerReplyPing();
            }
            lastAdminMsgIdRef.current = latestAdmin.id;
          }
          setThread(mine);
        }
      } finally {
        setSyncing(false);
      }
    },
    [deviceId]
  );

  useEffect(() => {
    if (!isOpen) return;
    setAppTheme(propTheme || getSavedTheme());
    setIsLowRam(getHardwareLimits().effectiveMode === "low");
    setUpgradedDone(false);
    setStatusMsg(null);
    void syncThread(true);

    const interval = window.setInterval(() => {
      if (!document.hidden && !isAppUserIdle()) void syncThread(false);
    }, 25_000);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearInterval(interval);
      if (closeTimerRef.current) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      window.removeEventListener("keydown", onKey);
    };
  }, [isOpen, propTheme, syncThread, onClose]);

  useEffect(() => {
    if (isOpen && thread?.messages?.length) {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [isOpen, thread?.messages?.length]);

  if (!isOpen || typeof document === "undefined") return null;

  const handleSendMessage = async (presetText?: string) => {
    if (sending) return;
    const textToSend = (presetText ?? draft).trim();
    if (!textToSend) return;

    const lastSent = Number(localStorage.getItem(CHAT_COOLDOWN_KEY) || 0);
    if (Date.now() - lastSent < 2500) {
      setStatusMsg({ ok: false, text: "⏳ Just a second before sending the next message..." });
      return;
    }

    setSending(true);
    setStatusMsg(null);
    try {
      const res = await sendUserActivationChatMessage({
        name: profileName,
        age: userAge,
        messageText: textToSend,
        deviceId,
        source: "trial_upgrade",
      });
      if (res.ok && res.thread) {
        localStorage.setItem(CHAT_COOLDOWN_KEY, String(Date.now()));
        if (!presetText) setDraft("");
        setThread(res.thread);
        setStatusMsg({
          ok: true,
          text: "✓ Message sent to Rabbit! When your lifetime key is pushed, tap Activate right below.",
        });
      } else {
        setStatusMsg({
          ok: false,
          text: res.errorMsg || "⚠️ Could not send message right now.",
        });
      }
    } finally {
      setSending(false);
    }
  };

  const handleActivatePushedKey = async (key: string) => {
    if (activatingKey) return;
    setActivatingKey(key);
    setStatusMsg(null);
    try {
      const res = await redeemPushedLifetimeKey({
        key,
        name: profileName,
        age: userAge,
        deviceId,
        threadId: thread?.id,
      });
      if (res.ok) {
        setUpgradedDone(true);
        setStatusMsg({
          ok: true,
          text: "🎉 Upgraded to Lifetime Access! Enjoy RABBiT TV forever — no ads, no monthly bills.",
        });
        onUpgraded?.();
        closeTimerRef.current = window.setTimeout(() => {
          closeTimerRef.current = null;
          onClose();
        }, 2600);
      } else {
        setStatusMsg({
          ok: false,
          text: res.errorMsg || "⚠️ Could not activate key.",
        });
      }
    } finally {
      setActivatingKey(null);
    }
  };

  const prefilledExternal = encodeURIComponent(
    `Hi Rabbit! I'm on the 7-day trial and ready to upgrade to Lifetime Access ($20). Name: ${profileName}, Age: ${userAge}`
  );

  const modal = (
    <div
      data-theme={appTheme}
      className={`rabtv-vidsrc-protected rabtv-tuc-backdrop fixed inset-0 z-[99995] flex items-center justify-center bg-black/86 p-2.5 sm:p-5 ${
        isLowRam ? "" : "backdrop-blur-xl"
      } overflow-hidden`}
      role="dialog"
      aria-modal="true"
      aria-label="Upgrade Trial to Lifetime Chat"
    >
      <style>{TRIAL_CHAT_STYLES}</style>
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      <div className="rabtv-tuc-shell relative z-10 w-full max-w-lg rounded-[26px] text-white max-h-[92dvh] flex flex-col shadow-2xl">
        <div className="rabtv-tuc-shell-bg" aria-hidden="true" />

        <div className="relative z-10 flex flex-col flex-1 min-h-0 gap-3 overflow-hidden">
          {/* Header Banner */}
          <div className="relative overflow-hidden rounded-2xl border border-white/10 min-h-[116px] p-3 flex flex-col justify-between bg-[#0c0a09] shrink-0">
            <div
              className="absolute inset-0 bg-cover bg-center opacity-85 pointer-events-none"
              style={{ backgroundImage: `url(${IMG_TUC_BANNER})` }}
              aria-hidden="true"
            />
            <div
              className="absolute inset-0 bg-gradient-to-b from-[#0c0a09]/84 via-[#0c0a09]/35 to-[#0c0a09]/92 pointer-events-none"
              aria-hidden="true"
            />

            <div className="relative z-10 flex items-center justify-between gap-2">
              <span className="rounded-full bg-black/80 border border-amber-400/50 px-2.5 py-0.5 text-[9.5px] font-black uppercase tracking-wider text-amber-300">
                ⏳ Trial ({trialDaysRemaining}d Left) → Lifetime
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void syncThread(true)}
                  className="rabtv-tuc-btn px-2.5 py-1 text-[10.5px] font-extrabold text-white cursor-pointer"
                >
                  <span
                    className="rabtv-tuc-btn-art"
                    style={{
                      backgroundImage: `url(${IMG_TUC_TAB_IDLE})`,
                      filter: "var(--rabtv-tuc-filter)",
                    }}
                  />
                  <span className="rabtv-tuc-btn-scrim" />
                  <span className="rabtv-tuc-btn-label">{syncing ? "..." : "↻ Sync"}</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rabtv-tuc-btn px-2.5 py-1 text-[10.5px] font-extrabold text-white cursor-pointer"
                >
                  <span
                    className="rabtv-tuc-btn-art"
                    style={{
                      backgroundImage: `url(${IMG_TUC_TAB_IDLE})`,
                      filter: "var(--rabtv-tuc-filter)",
                    }}
                  />
                  <span className="rabtv-tuc-btn-scrim" />
                  <span className="rabtv-tuc-btn-label">✕</span>
                </button>
              </div>
            </div>

            <div className="relative z-10 pt-4">
              <h3 className="text-base sm:text-lg font-black uppercase tracking-tight text-amber-300 drop-shadow">
                Upgrade to Lifetime Access ($20)
              </h3>
              <p className="text-[11px] font-bold text-zinc-200">
                Chatting as <strong className="text-cyan-300">{profileName}</strong> (Age {userAge}) • Rabbit can push your key straight here
              </p>
            </div>
          </div>

          {upgradedDone ? (
            <div className="rounded-2xl border-2 border-emerald-400/70 bg-emerald-950/85 p-6 text-center space-y-2">
              <div className="text-4xl">🎉</div>
              <h4 className="text-base font-black text-emerald-300 uppercase">
                Lifetime Access Unlocked!
              </h4>
              <p className="text-xs text-emerald-100">
                Your 7-day trial has been upgraded permanently. Zero ads, zero monthly bills.
              </p>
            </div>
          ) : (
            <>
              {/* Quick-Tap Starter Chips (Great for TV Remotes) */}
              {(!thread || (thread.messages || []).length === 0) && (
                <div className="flex flex-wrap gap-1.5 shrink-0">
                  {[
                    "Hi Rabbit! I sent $20 e-Transfer for Lifetime Access.",
                    "Hi Rabbit! Ready to upgrade my trial to Lifetime.",
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={sending}
                      onClick={() => void handleSendMessage(preset)}
                      className="rabtv-tuc-chip rounded-xl border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 px-2.5 py-1.5 text-[10.5px] font-bold text-amber-200 text-left cursor-pointer"
                    >
                      ⚡ {preset}
                    </button>
                  ))}
                </div>
              )}

              {/* Live 2-Way Chat Feed */}
              <div className="flex-1 min-h-[160px] max-h-[42dvh] overflow-y-auto space-y-2 rounded-2xl border border-white/12 bg-black/80 p-3 scrollbar-none">
                {!thread || (thread.messages || []).length === 0 ? (
                  <div className="py-6 text-center space-y-1.5">
                    <p className="text-xs font-extrabold text-white">
                      🐰 Direct Line to Rabbit
                    </p>
                    <p className="text-[11px] text-zinc-400 leading-relaxed">
                      Send a quick message below once you&apos;ve sent your $20 payment (or if you have a question). Rabbit will reply and push your Lifetime Unlock button right into this window!
                    </p>
                  </div>
                ) : (
                  (thread.messages || []).map((msg) => {
                    const isAdmin = msg.sender === "admin";
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          isAdmin ? "items-start" : "items-end"
                        }`}
                      >
                        <div
                          className={`max-w-[90%] rounded-2xl px-3 py-2 text-xs leading-snug break-words ${
                            isAdmin
                              ? "rabtv-tuc-bubble-l bg-emerald-950/90 border border-emerald-400/55 text-emerald-100"
                              : "rabtv-tuc-bubble-r bg-zinc-900 border border-cyan-400/40 text-white"
                          }`}
                        >
                          <span className="block text-[9.5px] font-black uppercase tracking-wider opacity-75 mb-0.5">
                            {isAdmin ? "🐰 Rabbit (Admin)" : "You"}
                          </span>
                          <p className="font-semibold">{msg.text}</p>

                          {msg.deliveredKey && (
                            <div className="mt-2 space-y-1.5 rounded-xl bg-black/85 border border-amber-400/70 p-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[10px] font-extrabold uppercase text-amber-200">
                                  Lifetime Key Pushed:
                                </span>
                                <span className="font-mono text-xs font-black text-amber-300">
                                  🔑 {msg.deliveredKey}
                                </span>
                              </div>
                              <button
                                type="button"
                                disabled={Boolean(activatingKey)}
                                onClick={() => void handleActivatePushedKey(msg.deliveredKey!)}
                                className="rabtv-tuc-btn w-full py-2 text-xs font-black uppercase tracking-wide text-white cursor-pointer disabled:opacity-50"
                              >
                                <span
                                  className="rabtv-tuc-btn-art"
                                  style={{ backgroundImage: `url(${IMG_TUC_BTN_EMERALD})` }}
                                />
                                <span className="rabtv-tuc-btn-scrim" />
                                <span className="rabtv-tuc-btn-label">
                                  {activatingKey === msg.deliveredKey
                                    ? "⚡ Activating Lifetime..."
                                    : "⚡ Activate Lifetime Access Now"}
                                </span>
                              </button>
                            </div>
                          )}
                        </div>
                        <span className="text-[9px] text-zinc-500 mt-0.5 px-1">
                          {new Date(msg.sentAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              {statusMsg && (
                <p
                  className={`text-[11px] font-bold text-center rounded-xl border px-2.5 py-1.5 shrink-0 ${
                    statusMsg.ok
                      ? "bg-emerald-950/80 border-emerald-400/50 text-emerald-200"
                      : "bg-red-950/80 border-red-400/50 text-red-200"
                  }`}
                >
                  {statusMsg.text}
                </p>
              )}

              {/* Message Input Row */}
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="text"
                  dir="ltr"
                  maxLength={240}
                  disabled={sending}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleSendMessage();
                    }
                  }}
                  placeholder="Type a message to Rabbit..."
                  className="flex-1 min-w-0 rounded-xl border border-white/20 bg-black/85 px-3 py-2.5 text-xs font-bold text-white placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
                <button
                  type="button"
                  disabled={sending || !draft.trim()}
                  onClick={() => void handleSendMessage()}
                  className="rabtv-tuc-btn px-4 py-2.5 text-xs font-black uppercase text-white disabled:opacity-45 cursor-pointer shrink-0"
                >
                  <span
                    className="rabtv-tuc-btn-art"
                    style={{
                      backgroundImage: `url(${IMG_TUC_BTN_PRIMARY})`,
                      filter: "var(--rabtv-tuc-filter)",
                    }}
                  />
                  <span className="rabtv-tuc-btn-scrim" />
                  <span className="rabtv-tuc-btn-label">{sending ? "..." : "➤ Send"}</span>
                </button>
              </div>

              {/* Direct WhatsApp / Text Backup */}
              <div className="grid grid-cols-2 gap-2 shrink-0 pt-0.5">
                <a
                  href={`https://api.whatsapp.com/send?phone=${SUPPORT_PHONE_RAW}&text=${prefilledExternal}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rabtv-tuc-btn py-2 text-[10.5px] font-extrabold text-white text-center"
                >
                  <span
                    className="rabtv-tuc-btn-art"
                    style={{ backgroundImage: `url(${IMG_TUC_BTN_EMERALD})` }}
                  />
                  <span className="rabtv-tuc-btn-scrim" />
                  <span className="rabtv-tuc-btn-label">💬 WhatsApp Rabbit</span>
                </a>
                <a
                  href={`sms:+${SUPPORT_PHONE_RAW}?body=${prefilledExternal}`}
                  className="rabtv-tuc-btn py-2 text-[10.5px] font-extrabold text-white text-center"
                >
                  <span
                    className="rabtv-tuc-btn-art"
                    style={{
                      backgroundImage: `url(${IMG_TUC_TAB_IDLE})`,
                      filter: "var(--rabtv-tuc-filter)",
                    }}
                  />
                  <span className="rabtv-tuc-btn-scrim" />
                  <span className="rabtv-tuc-btn-label">📱 Text {SUPPORT_PHONE_DISPLAY}</span>
                </a>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}

export default TrialUpgradeChatModal;