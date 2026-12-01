// src/components/WebAuthGate.tsx
/**
 * ============================================================================
 * 100% GITHUB-BACKED WEB LOGIN & SINGLE-DEVICE GATE (WebAuthGate.tsx)
 * ============================================================================
 * - 100% BYPASSED inside Native Android APK (`!isWebAuthEnforced()` renders
 *   children immediately with zero UI or behavioral change to the Android app).
 * - On Web Browsers (Xbox Edge, PlayStation, iPhone Safari, Firestick Silk, PC):
 *   Fails CLOSED — SplashIntro, ProfileSwitcher, Screensaver, Lobby Radio, and
 *   app routes DO NOT MOUNT until live GitHub Gist verification succeeds!
 * - Full D-Pad, Xbox/PlayStation Gamepad, Touch (16px iOS safe), & Keyboard UX.
 */

import React, { useEffect, useRef, useState } from "react";
import {
  isWebAuthEnforced,
  getCurrentWebSession,
  verifyWebSessionLive,
  loginWebAccount,
  registerWebAccount,
  logoutWebSession,
  adminListWebUsers,
  adminUnbindWebDevice,
  WEB_AUTH_UPDATED_EVENT,
  type WebSessionState,
  type AdminWebUserSummary,
} from "@/lib/web-auth-client";
import { detectWebPlatformLabel } from "@/lib/web-device-crypto";

const RABBIT_LOGO_URL =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/homelogo.png";

function evaluatePasswordStrength(pw: string): {
  score: number;
  label: string;
  color: string;
  meetsMinimum: boolean;
} {
  let score = 0;
  if (pw.length >= 10) score += 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^a-zA-Z0-9]/.test(pw)) score += 1;
  const meetsMinimum = pw.length >= 10 && score >= 3;
  if (score <= 1)
    return {
      score,
      label: "Weak (min 10 chars, mixed case + number)",
      color: "bg-red-500",
      meetsMinimum,
    };
  if (score === 2)
    return {
      score,
      label: "Fair — add a number or symbol",
      color: "bg-amber-500",
      meetsMinimum,
    };
  if (score === 3)
    return {
      score,
      label: "Strong Enterprise Password",
      color: "bg-cyan-400",
      meetsMinimum,
    };
  return {
    score,
    label: "Maximum Strength Password",
    color: "bg-emerald-400",
    meetsMinimum,
  };
}

export function WebAuthGate({
  children,
  onAuthChange,
}: {
  children: React.ReactNode;
  onAuthChange?: (authenticated: boolean) => void;
}) {
  // STRICT BYPASS: Inside compiled Android APK, render app immediately untouched!
  const enforced = isWebAuthEnforced();

  const [checking, setChecking] = useState<boolean>(() => enforced);
  const [verified, setVerified] = useState<boolean>(() => !enforced);
  const [session, setSession] = useState<WebSessionState | null>(() =>
    enforced ? getCurrentWebSession() : null
  );

  const [mode, setMode] = useState<"login" | "register">("login");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [pwPreview, setPwPreview] = useState("");

  // Admin Web Device Manager drawer state
  const [showAdminDrawer, setShowAdminDrawer] = useState(false);
  const [adminUsers, setAdminUsers] = useState<AdminWebUserSummary[]>([]);
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminStatus, setAdminStatus] = useState<string | null>(null);

  const userRef = useRef<HTMLInputElement>(null);
  const passRef = useRef<HTMLInputElement>(null);
  const keyRef = useRef<HTMLInputElement>(null);
  const ageRef = useRef<HTMLInputElement>(null);
  const adminSecretRef = useRef<HTMLInputElement>(null);

  const platformLabel = detectWebPlatformLabel();

  useEffect(() => {
    onAuthChange?.(!enforced || (verified && !checking));
  }, [enforced, verified, checking, onAuthChange]);

  useEffect(() => {
    if (!enforced) {
      setVerified(true);
      setChecking(false);
      return;
    }

    let active = true;

    const runLiveCheck = async (force = false) => {
      const ok = await verifyWebSessionLive(force);
      if (!active) return;
      setVerified(ok);
      setSession(ok ? getCurrentWebSession() : null);
      setChecking(false);
    };

    void runLiveCheck(false);

    // Continuous encrypted GitHub Gist heartbeat every 4 minutes + on tab resume
    const heartbeat = window.setInterval(() => {
      void runLiveCheck(false);
    }, 4 * 60 * 1000);

    const onVis = () => {
      if (document.visibilityState === "visible") {
        void runLiveCheck(false);
      }
    };
    const onAuthEvt = () => {
      const cur = getCurrentWebSession();
      setSession(cur);
      if (!cur) setVerified(false);
    };

    document.addEventListener("visibilitychange", onVis);
    window.addEventListener(WEB_AUTH_UPDATED_EVENT, onAuthEvt);
    return () => {
      active = false;
      window.clearInterval(heartbeat);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener(WEB_AUTH_UPDATED_EVENT, onAuthEvt);
    };
  }, [enforced]);

  // Inside Android APK -> zero overhead pass-through
  if (!enforced) {
    return <>{children}</>;
  }

  // Verified live session on Web -> render app + unobtrusive Web Session badge
  if (verified && !checking) {
    return (
      <>
        {children}
        {session && (
          <div className="fixed bottom-2.5 left-2.5 z-[99980] hidden sm:flex items-center gap-2 rounded-full border border-white/15 bg-black/80 px-3 py-1 text-[10px] font-bold text-zinc-300 backdrop-blur-md shadow-xl">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            <span>
              🔒 {session.username} • {session.platformLabel}
            </span>
            <button
              type="button"
              onClick={() => {
                void logoutWebSession().then(() => {
                  setVerified(false);
                  setSession(null);
                });
              }}
              className="ml-1 rounded-full bg-white/10 hover:bg-red-600/80 px-2 py-0.5 text-[9.5px] font-black text-white cursor-pointer transition"
            >
              Sign Out
            </button>
          </div>
        )}
      </>
    );
  }

  const pwStrength = evaluatePasswordStrength(pwPreview);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);
    setErrorCode(null);

    const username = (userRef.current?.value || "").trim();
    const password = passRef.current?.value || "";
    const activationKey = (keyRef.current?.value || "").trim();
    const rawAgeStr = (ageRef.current?.value || "").trim();
    const parsedAge = rawAgeStr ? parseInt(rawAgeStr, 10) : NaN;

    if (username.length < 3) {
      setErrorMsg("Enter a username (at least 3 characters).");
      return;
    }
    if (mode === "register" && !pwStrength.meetsMinimum) {
      setErrorMsg(
        "Password must be at least 10 characters with uppercase, lowercase, and a number or symbol."
      );
      return;
    }
    if (mode === "register" && activationKey.length < 6) {
      setErrorMsg("Enter your RABBiT TV Activation Key to bind your Web Login.");
      return;
    }
    if (mode === "register" && (!Number.isFinite(parsedAge) || parsedAge < 1 || parsedAge > 120)) {
      setErrorMsg("Please enter a valid age (1–120) for content ratings & 16+ Community Chat.");
      return;
    }
    if (mode === "login" && password.length < 6) {
      setErrorMsg("Enter your password.");
      return;
    }

    setSubmitting(true);
    try {
      const res =
        mode === "register"
          ? await registerWebAccount({
              username,
              password,
              activationKey,
              age: parsedAge,
            })
          : await loginWebAccount({ username, password });

      if (!res.ok) {
        setErrorCode(res.code || "AUTH_ERROR");
        setErrorMsg(res.error || "Authentication failed.");
        return;
      }

      if (passRef.current) passRef.current.value = "";
      if (keyRef.current) keyRef.current.value = "";
      setPwPreview("");
      setSession(getCurrentWebSession());
      setVerified(true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminLoadUsers = async () => {
    const secret = (adminSecretRef.current?.value || "").trim();
    if (!secret) {
      setAdminStatus("Enter your Admin Secret (WEB_ADMIN_SECRET or Gist ID).");
      return;
    }
    setAdminBusy(true);
    setAdminStatus(null);
    try {
      const res = await adminListWebUsers(secret);
      if (!res.ok) {
        setAdminStatus(res.error || "Unauthorized.");
        return;
      }
      setAdminUsers(res.users);
      setAdminStatus(`Loaded ${res.users.length} registered web account(s).`);
    } finally {
      setAdminBusy(false);
    }
  };

  const handleAdminUnbind = async (targetUser: string) => {
    const secret = (adminSecretRef.current?.value || "").trim();
    if (!secret) return;
    setAdminBusy(true);
    try {
      const res = await adminUnbindWebDevice(secret, targetUser);
      setAdminStatus(res.ok ? `✓ ${res.message}` : res.error || "Failed to unbind.");
      if (res.ok) {
        const refreshed = await adminListWebUsers(secret);
        if (refreshed.ok) setAdminUsers(refreshed.users);
      }
    } finally {
      setAdminBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="RABBiT TV Secure Web Sign In"
      className="fixed inset-0 z-[200000] min-h-screen w-full overflow-y-auto bg-[#0c0a09] text-white flex items-center justify-center p-4 sm:p-6"
      style={{
        backgroundImage:
          "radial-gradient(circle at 20% 15%, rgba(196,40,42,0.28), transparent 45%), radial-gradient(circle at 80% 85%, rgba(6,182,212,0.22), transparent 45%)",
      }}
    >
      <div className="w-full max-w-md rounded-3xl border border-white/15 bg-zinc-950/92 p-5 sm:p-7 shadow-[0_24px_80px_rgba(0,0,0,0.95)] space-y-5">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center space-y-2">
          <img
            src={RABBIT_LOGO_URL}
            alt="RABBiT TV"
            className="h-14 sm:h-16 w-auto object-contain drop-shadow-[0_0_20px_rgba(239,68,68,0.45)]"
          />
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-950/60 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-emerald-300">
            <span>🛡️ AES-256 Encrypted Web Access</span>
          </div>
          <p className="text-xs text-zinc-300 leading-relaxed">
            Detected Device: <strong className="text-cyan-300">{platformLabel}</strong>
          </p>
        </div>

        {checking ? (
          <div className="py-10 flex flex-col items-center gap-3 text-center">
            <div className="h-9 w-9 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
            <p className="text-xs font-bold text-zinc-300">
              Verifying encrypted device credentials...
            </p>
          </div>
        ) : showAdminDrawer ? (
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-black text-amber-300 uppercase tracking-wide">
                👑 Admin Web Device Manager
              </h2>
              <button
                type="button"
                onClick={() => setShowAdminDrawer(false)}
                className="rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
              >
                ← Back
              </button>
            </div>
            <p className="text-[11px] text-zinc-400">
              Reset a member&apos;s locked web device slot without touching their Android APK license.
            </p>
            <div className="flex gap-2">
              <input
                ref={adminSecretRef}
                type="password"
                autoComplete="off"
                placeholder="WEB_ADMIN_SECRET (or Gist ID)"
                className="flex-1 min-w-0 h-12 rounded-xl border border-white/20 bg-black/80 px-3.5 text-base font-bold text-white placeholder-zinc-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={adminBusy}
                onClick={() => void handleAdminLoadUsers()}
                className="h-12 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-black cursor-pointer shrink-0 disabled:opacity-50"
              >
                {adminBusy ? "..." : "Load"}
              </button>
            </div>
            {adminStatus && (
              <p className="text-xs font-bold text-cyan-300">{adminStatus}</p>
            )}
            <div className="max-h-60 overflow-y-auto space-y-2 pr-0.5">
              {adminUsers.map((u) => (
                <div
                  key={u.username}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/12 bg-black/70 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-black text-white truncate">
                      {u.username}{" "}
                      <span className="text-zinc-400 font-mono">(••{u.keyHint})</span>
                    </p>
                    <p className="text-[10.5px] text-zinc-400 truncate">
                      {u.webBound
                        ? `🔒 ${u.platformLabel}`
                        : "🔓 Unbound (Ready for new device)"}
                    </p>
                  </div>
                  {u.webBound && (
                    <button
                      type="button"
                      disabled={adminBusy}
                      onClick={() => void handleAdminUnbind(u.username)}
                      className="rounded-lg bg-red-600/90 hover:bg-red-500 px-2.5 py-1.5 text-[10.5px] font-black text-white cursor-pointer shrink-0"
                    >
                      Unbind
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            {/* Mode Switcher Tabs (48px Targets for D-Pad, Xbox/PS & Touch) */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setErrorMsg(null);
                  setErrorCode(null);
                }}
                className={`h-12 rounded-2xl text-xs sm:text-sm font-black transition cursor-pointer border ${
                  mode === "login"
                    ? "bg-gradient-to-r from-red-600 to-rose-600 border-red-400/70 text-white shadow-lg"
                    : "bg-black/70 border-white/15 text-zinc-300 hover:text-white"
                }`}
              >
                🔑 Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setErrorMsg(null);
                  setErrorCode(null);
                }}
                className={`h-12 rounded-2xl text-xs sm:text-sm font-black transition cursor-pointer border ${
                  mode === "register"
                    ? "bg-gradient-to-r from-cyan-600 to-blue-600 border-cyan-400/70 text-white shadow-lg"
                    : "bg-black/70 border-white/15 text-zinc-300 hover:text-white"
                }`}
              >
                ✨ First-Time Setup
              </button>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-2xl border-2 border-red-400/75 bg-red-950/90 px-4 py-3 text-xs font-bold text-red-100 leading-relaxed space-y-1"
              >
                <p>
                  {errorCode === "DEVICE_BOUND_ELSEWHERE"
                    ? "🔒 Device Lock Active"
                    : "⚠️ Access Denied"}
                </p>
                <p className="font-semibold text-white/95">{errorMsg}</p>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === "register" && (
                <div className="space-y-1">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-300">
                    RABBiT TV Activation Key
                  </label>
                  <input
                    ref={keyRef}
                    type="text"
                    dir="ltr"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="Enter your lifetime key..."
                    className="w-full h-12 rounded-xl border border-white/20 bg-black/80 px-4 text-base font-bold text-white placeholder-zinc-500 focus:outline-none"
                  />
                </div>
              )}

              {mode === "register" && (
                <div className="space-y-1">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-300">
                    Your Age (Required for Ratings &amp; 16+ Chat)
                  </label>
                  <input
                    ref={ageRef}
                    type="number"
                    min={1}
                    max={120}
                    inputMode="numeric"
                    placeholder="e.g. 25"
                    className="w-full h-12 rounded-xl border border-white/20 bg-black/80 px-4 text-base font-bold text-white placeholder-zinc-500 focus:outline-none"
                  />
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-300">
                  Profile Username
                </label>
                <input
                  ref={userRef}
                  type="text"
                  dir="ltr"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="Your username"
                  className="w-full h-12 rounded-xl border border-white/20 bg-black/80 px-4 text-base font-bold text-white placeholder-zinc-500 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-300">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="text-[11px] font-extrabold text-cyan-300 hover:text-white cursor-pointer px-2 py-0.5 rounded"
                  >
                    {showPassword ? "🙈 Hide" : "👁️ Show"}
                  </button>
                </div>
                <input
                  ref={passRef}
                  type={showPassword ? "text" : "password"}
                  dir="ltr"
                  autoComplete={mode === "register" ? "new-password" : "current-password"}
                  onInput={(e) => setPwPreview((e.target as HTMLInputElement).value)}
                  placeholder={mode === "register" ? "Min 10 chars (Aa1!)" : "Enter password"}
                  className="w-full h-12 rounded-xl border border-white/20 bg-black/80 px-4 text-base font-bold text-white placeholder-zinc-500 focus:outline-none"
                />

                {mode === "register" && pwPreview.length > 0 && (
                  <div className="space-y-1 pt-0.5">
                    <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                      <div
                        className={`h-full transition-all ${pwStrength.color}`}
                        style={{ width: `${Math.max(15, pwStrength.score * 25)}%` }}
                      />
                    </div>
                    <p className="text-[10.5px] font-bold text-zinc-300">
                      {pwStrength.label}
                    </p>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-13 rounded-2xl bg-gradient-to-r from-red-600 via-rose-600 to-amber-500 hover:brightness-110 text-sm font-black uppercase tracking-wider text-white shadow-xl transition active:scale-[0.98] cursor-pointer disabled:opacity-55"
              >
                {submitting
                  ? "🔐 Verifying Device Cryptography..."
                  : mode === "register"
                    ? "🛡️ Bind This Device & Create Login"
                    : "🔓 Verify Device & Sign In"}
              </button>
            </form>

            <div className="pt-2 border-t border-white/10 space-y-2 text-[11px] text-zinc-400">
              <p className="leading-snug">
                • Web access locks strictly to <strong className="text-zinc-200">1 browser device</strong> (IP changes &amp; Wi-Fi switches are always allowed). Your <strong className="text-emerald-300">Android APK</strong> stays completely separate and unaffected.
              </p>
              <div className="flex items-center justify-between gap-2 pt-1 text-[10px]">
                <span className="text-zinc-500">
                  🎮 Supports D-Pad • Xbox/PS Controller • Mouse • Touch
                </span>
                <button
                  type="button"
                  onClick={() => setShowAdminDrawer(true)}
                  className="text-zinc-500 hover:text-amber-300 font-bold cursor-pointer px-1.5 py-0.5 rounded"
                  title="Admin Web Device Reset"
                >
                  Admin
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}