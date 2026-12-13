// src/components/root/RootChrome.tsx
import React, { useRef, memo } from "react";
import { Link } from "@tanstack/react-router";
import { APP_VERSION } from "@/lib/version";
import { MascotAvatar } from "@/components/MascotAvatar";
import { isWebAuthEnforced } from "@/lib/web-auth-client";
import { triggerOpenTrialUpgradeChat } from "@/lib/activation-chat";
import { triggerRabbitWalkthrough } from "@/components/InteractiveWalkthrough";
import { triggerOpenUserChat } from "@/lib/user-chat-service";
import { purgeOldTmdbCaches } from "@/lib/settings";
import type {
  BrandingAndFlagsConfig,
  UserEnforcementRecord,
} from "@/lib/admin-store";
import type { DeviceCastState } from "@/lib/device-cast";
import {
  type RootThemeTokens,
  RABBITHEADERWALL,
  RABBIT_LOGO_URL,
  SIDEBAR_BUTTON_BG_URL,
  SEARCHWRAPPER,
  ROOT_FOOTER_CARD_FRAME_URL,
  ROOT_FOOTER_BTN_IDLE_URL,
} from "./root-theme";

/**
 * Isolated uncontrolled Header Search Bar:
 * 1) Never triggers RootComponent re-renders on keystrokes (eliminates Android WebView
 *    IME caret-reset-to-0 bug that reverses typed words like "talk" -> "klat").
 * 2) Allows empty submission to navigate directly to /search.
 * 3) Uses viewport-locked aspect ratios so search.png and buttonwrapper.png never
 *    squish or drift across phones, tablets, TVs, and projectors.
 */
export const HeaderSearchBar = memo(function HeaderSearchBar({
  tokens,
  onSubmitQuery,
  castActive,
  castDisplayName,
  onCastClick,
}: {
  tokens: RootThemeTokens;
  onSubmitQuery: (query: string) => void;
  castActive: boolean;
  castDisplayName?: string;
  onCastClick: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = (inputRef.current?.value || "").trim();
    onSubmitQuery(raw);
    if (inputRef.current) {
      inputRef.current.value = "";
      inputRef.current.blur();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      data-tour="header-search"
      className="rabtv-hdr-search-form"
    >
      <div className="rabtv-hdr-search-shell bg-transparent border-0 opacity-95 hover:opacity-100 focus-within:opacity-100 transition-opacity">
        <div
          className="rabtv-hdr-search-bg"
          aria-hidden="true"
          style={{
            backgroundImage: `url(${SEARCHWRAPPER})`,
          }}
        />
        <input
          ref={inputRef}
          type="search"
          dir="ltr"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="search"
          defaultValue=""
          data-tour="global-search-input"
          placeholder="Search movies & TV..."
          style={{ direction: "ltr", unicodeBidi: "plaintext", textAlign: "left" }}
          className="rabtv-hdr-search-input bg-transparent font-bold text-white placeholder-slate-200/75 focus:outline-none drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]"
        />
        {/* Transparent interactive submit button aligned directly over the Search button in search.png */}
        <button
          type="submit"
          aria-label="Search"
          title="Search"
          className={`rabtv-hdr-search-pill-hit focus:outline-none focus-visible:ring-2 ${tokens.focusRing}`}
        />
      </div>
      <button
        type="button"
        onClick={onCastClick}
        aria-label={castActive ? "Stop Casting / Manage TV Cast" : "Cast to TV"}
        title={
          castActive
            ? `Casting${castDisplayName ? ` to ${castDisplayName}` : " Active"} — Tap to stop or manage`
            : "Cast RABBiT TV to your TV (Smart View / AirPlay / Chromecast)"
        }
        className={`relative h-9 w-9 sm:h-10 sm:w-10 shrink-0 rounded-full border flex items-center justify-center transition hover:scale-105 active:scale-95 cursor-pointer shadow-lg ${
          castActive
            ? "bg-emerald-600/95 border-emerald-300 text-white shadow-[0_0_16px_rgba(16,185,129,0.6)]"
            : "bg-black/75 hover:bg-black/95 border-white/25 text-zinc-100"
        }`}
      >
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4 shrink-0 fill-current"
          aria-hidden="true"
        >
          <path d="M21 3H3c-1.1 0-2 .9-2 2v3h2V5h18v14h-7v2h7c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM1 18v3h3c0-1.66-1.34-3-3-3zm0-4v2c2.76 0 5 2.24 5 5h2c0-3.87-3.13-7-7-7zm0-4v2c4.97 0 9 4.03 9 9h2c0-6.08-4.93-11-11-11z" />
        </svg>
        {castActive && (
          <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-300 ring-2 ring-black animate-pulse" />
        )}
      </button>
    </form>
  );
});

/**
 * Global Crash-Recovery Error Boundary (Theme-Matched via CSS Custom Properties)
 */
export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; errorMessage: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      errorMessage: error?.message || "Unexpected rendering error",
    };
  }

  componentDidCatch(error: Error) {
    console.error("RABBiT TV caught route error:", error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="mx-auto my-12 max-w-lg rounded-3xl p-6 sm:p-8 text-center shadow-2xl space-y-4 border"
          style={{
            backgroundColor: "var(--app-surface)",
            borderColor: "var(--app-border)",
          }}
        >
          <div
            className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border text-3xl"
            style={{
              backgroundColor: "var(--app-accent-soft)",
              borderColor: "var(--app-border)",
            }}
          >
            🛠️
          </div>
          <h2 className="text-xl font-black text-white">
            Oops — This Screen Hit a Bump
          </h2>
          <p
            className="text-xs sm:text-sm leading-relaxed"
            style={{ color: "var(--app-muted)" }}
          >
            Your saved lists, license, and watch history are completely safe.
            Tap below to reload cleanly.
          </p>
          <p
            className="rounded-xl bg-black/60 border p-2 text-[10px] font-mono truncate"
            style={{
              borderColor: "var(--app-border)",
              color: "var(--app-accent)",
            }}
          >
            {this.state.errorMessage}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-xl py-3 px-4 text-xs font-black text-white shadow-lg cursor-pointer"
              style={{ backgroundColor: "var(--app-accent-strong)" }}
            >
              🔄 Reload App
            </button>
            <button
              type="button"
              onClick={() => {
                purgeOldTmdbCaches();
                window.location.href = "/";
              }}
              className="rounded-xl bg-black/60 hover:bg-black/80 border py-3 px-4 text-xs font-extrabold cursor-pointer"
              style={{
                borderColor: "var(--app-border)",
                color: "var(--app-accent)",
              }}
            >
              🧹 Clear Cache & Fix
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export const RootStatusBanners = memo(function RootStatusBanners({
  isAdmin,
  activeEnforcement,
  isOffline,
  remoteBranding,
  motdDismissed,
  onDismissMotd,
}: {
  isAdmin: boolean;
  activeEnforcement: UserEnforcementRecord | null;
  isOffline: boolean;
  remoteBranding: BrandingAndFlagsConfig;
  motdDismissed: boolean;
  onDismissMotd: () => void;
}) {
  return (
    <>
  {/* Account Ban / Suspension Full-Screen Enforcement Lock (Never locks Admin devices) */}
  {!isAdmin &&
    activeEnforcement &&
    (activeEnforcement.type === "ban" ||
      activeEnforcement.type === "suspend") && (
      <div className="rabtv-vidsrc-protected fixed inset-0 z-[100001] flex items-center justify-center bg-[#0c0a09]/96 p-5 backdrop-blur-xl">
        <div className="max-w-md w-full rounded-3xl border border-[#C4282A]/60 bg-[#141210] p-7 text-center space-y-4 shadow-2xl">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#C4282A]/20 border border-[#C4282A]/50 text-3xl">
            🚫
          </div>
          <h2 className="text-lg font-black text-white uppercase tracking-wide">
            {activeEnforcement.type === "ban"
              ? "Account Terminated"
              : "Account Suspended"}
          </h2>
          <p className="text-xs text-[#E8DCC8] leading-relaxed">
            {activeEnforcement.note ||
              "Access to RABBiT TV has been restricted by an administrator."}
          </p>
          <p className="text-[11px] font-mono text-[#8C8175]">
            Reason Code: {activeEnforcement.reasonCode.toUpperCase()}
            {activeEnforcement.expiresAt
              ? ` • Lifts ${new Date(activeEnforcement.expiresAt).toLocaleString()}`
              : " • Permanent"}
          </p>
        </div>
      </div>
    )}

  {/* Live Wi-Fi Offline Warning Banner (Semantic Alert) */}
  {isOffline && (
    <div className="rabtv-vidsrc-protected sticky top-0 z-50 w-full bg-red-700/95 border-b border-red-400/60 px-4 py-2 text-center text-xs font-extrabold text-white shadow-lg">
      📡 No Internet Connection — Waiting for Wi-Fi to reconnect...
    </div>
  )}

  {/* Admin Remote Maintenance Mode or Global MOTD Banner */}
  {remoteBranding.maintenanceMode ? (
    <div className="rabtv-vidsrc-protected sticky top-0 z-50 w-full bg-[#C4282A]/95 border-b border-red-300/45 px-4 py-2 text-center text-xs font-extrabold text-white shadow-lg">
      🛠️ {remoteBranding.motdBanner || "RABBiT TV Maintenance in Progress — Some streams may momentarily refresh."}
    </div>
  ) : (
    remoteBranding.motdBanner &&
    !motdDismissed && (
      <div className="rabtv-vidsrc-protected sticky top-0 z-50 w-full bg-[#141210]/95 border-b border-cyan-500/35 px-4 py-2 flex items-center justify-center gap-3 text-center text-xs font-bold text-[#E8DCC8] shadow-lg">
        <span>📢 {remoteBranding.motdBanner}</span>
        <button
          type="button"
          onClick={() => onDismissMotd()}
          aria-label="Dismiss announcement"
          className="text-xs font-black text-cyan-300 hover:text-white cursor-pointer shrink-0"
        >
          ✕
        </button>
      </div>
    )
  )}
    </>
  );
});

export const RootHeader = memo(function RootHeader({
  isPlayerRoute,
  showFirstStartModal,
  savedProfileName,
  profileMascot,
  isAdmin,
  isTrialActive,
  trialDaysRemaining,
  showCornerClock,
  cornerClockText,
  kidsLocked,
  tokens,
  castState,
  onToggleProfileMenu,
  onSubmitQuery,
  onCastClick,
}: {
  isPlayerRoute: boolean;
  showFirstStartModal: boolean;
  savedProfileName: string;
  profileMascot: string;
  isAdmin: boolean;
  isTrialActive: boolean;
  trialDaysRemaining: number;
  showCornerClock: boolean;
  cornerClockText: string;
  kidsLocked: boolean;
  tokens: RootThemeTokens;
  castState: DeviceCastState;
  onToggleProfileMenu: () => void;
  onSubmitQuery: (query: string) => void;
  onCastClick: () => void;
}) {
  return (
    <>
  {/* Viewport-Proportional Theme-Matched Glass Header */}
  <header
    data-tour="app-header"
    className={`rabtv-vidsrc-protected rabtv-hdr-bar sticky top-0 z-40 border-b border-white/5 transition-colors duration-300 relative overflow-hidden flex items-center bg-black/78 backdrop-blur-md shadow-[0_8px_24px_rgba(0,0,0,0.72)] ${
      isPlayerRoute ? "rabtv-header-player-route" : ""
    }`}
  >
    {/* Clean Punk Neon Header Wallpaper with Smooth Bottom Fade */}
    <div className="absolute inset-0 pointer-events-none opacity-48">
      <img
        src={RABBITHEADERWALL}
        alt=""
        className="w-full h-full object-cover object-center brightness-105 contrast-105"
      />
    </div>
    <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-black/25 to-black/75 pointer-events-none" />
    <div className="rabtv-hdr-laser" aria-hidden="true" />

    <div className="relative z-10 rabtv-hdr-inner">
      {/* LEFT: Viewport-Locked Sidebar Menu / Profile Pill + Optional TV Badges */}
      <div className="rabtv-hdr-profile-wrap">
        {!showFirstStartModal && (savedProfileName || isWebAuthEnforced()) && (
          <>
            <button
              type="button"
              data-tour="sidebar-toggle"
              aria-label="Open menu"
              onClick={() => onToggleProfileMenu()}
              style={{
                backgroundImage: `url(${SIDEBAR_BUTTON_BG_URL})`,
                backgroundSize: "100% 126%",
                backgroundRepeat: "no-repeat",
                backgroundPosition: "center center",
              }}
              className={`rabtv-hdr-profile-btn rounded-full bg-transparent border-0 font-black text-white opacity-95 hover:opacity-100 transition hover:scale-[1.02] active:scale-95 cursor-pointer group focus:outline-none focus:ring-2 ${tokens.profileBtn} ${tokens.focusRing}`}
            >
              <div className="rabtv-hdr-profile-avatar">
                <MascotAvatar
                  mascot={profileMascot}
                  size="sm"
                  rounded="full"
                  className="!w-full !h-full !border-0 !bg-transparent !shadow-none !rounded-[50%] [&_img]:w-full [&_img]:h-full [&_img]:object-cover [&_img]:scale-[1.12]"
                  alt={savedProfileName || "Menu"}
                />
              </div>
              <span className="rabtv-hdr-profile-label relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                <strong className="text-white">{savedProfileName || "Menu"}</strong>
                {isAdmin
                  ? " 👑"
                  : isTrialActive
                    ? ` (${trialDaysRemaining}d)`
                    : ""}
              </span>
            </button>

            {showCornerClock && cornerClockText && !isPlayerRoute && (
              <span
                data-tour="corner-clock"
                className={`hidden xl:inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-[11px] font-extrabold tracking-wider shrink-0 ${tokens.clockPill}`}
              >
                🕒 {cornerClockText}
              </span>
            )}
            {kidsLocked && (
              <span
                className="hidden xl:inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[10px] font-extrabold uppercase tracking-wider shrink-0"
                title="Kids Safe Mode Locked"
              >
                🧒 Kids
              </span>
            )}
            {isTrialActive && !isAdmin && (
              <button
                type="button"
                onClick={() => triggerOpenTrialUpgradeChat()}
                title="Open Live Upgrade Chat with Rabbit"
                className={`hidden xl:flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-extrabold shrink-0 transition hover:scale-105 cursor-pointer ${tokens.trialBadge}`}
              >
                <span>⏳ {trialDaysRemaining}d • Upgrade 💬</span>
              </button>
            )}
          </>
        )}
      </div>

      {/* ROW 2 (Portrait) / CENTER (Landscape, Tablet, PC, TV): Unclipped Search Bar */}
      {!showFirstStartModal && (
        <HeaderSearchBar
          tokens={tokens}
          onSubmitQuery={onSubmitQuery}
          castActive={castState.active}
          castDisplayName={castState.displayName}
          onCastClick={onCastClick}
        />
      )}

      {/* RIGHT: Viewport-Scaled Borderless Neon Rabbit Home Logo */}
      <div className="rabtv-hdr-logo-wrap">
        <Link
          to="/"
          data-tour="home-logo"
          aria-label="Rabbit TV Home"
          title="Back to Home"
          className={`rabtv-hdr-logo bg-transparent border-0 text-white opacity-95 hover:opacity-100 focus:outline-none focus:ring-2 rounded-full transition-all hover:scale-[1.03] active:scale-95 ${tokens.focusRing}`}
        >
          <img
            src={RABBIT_LOGO_URL}
            alt="Rabbit TV Home"
            decoding="async"
            className="rabtv-hdr-logo-img"
          />
        </Link>
      </div>
    </div>
  </header>
    </>
  );
});

export const RootFooter = memo(function RootFooter({
  showFirstStartModal,
  userChatAllowed,
  tokens,
  onOpenExternal,
  onOpenTos,
}: {
  showFirstStartModal: boolean;
  userChatAllowed: boolean;
  tokens: RootThemeTokens;
  onOpenExternal: (url: string, e?: React.MouseEvent) => Promise<void>;
  onOpenTos: () => void;
}) {
  return (
    <>
  {/* Theme-Matched Global Attribution Footer: Official TMDB Link, ToS, Tour & Version */}
  {!showFirstStartModal && (
    <footer
      data-tour="app-footer"
      className="mx-auto max-w-7xl px-2.5 sm:px-6 pb-44 sm:pb-36"
    >
      <div className="rabtv-root-footer-plate rounded-3xl shadow-2xl">
        <div className="rabtv-root-footer-9slice" aria-hidden="true" style={{ backgroundImage: `url(${ROOT_FOOTER_CARD_FRAME_URL})` }} />
        <div className="relative z-10 flex flex-col lg:flex-row items-center justify-between gap-4 text-center lg:text-left">
          <div className="space-y-1 flex-1 min-w-0 max-w-full">
            <p
              className={`text-[11px] sm:text-xs leading-relaxed ${tokens.footerText}`}
            >
              Metadata, posters &amp; trailers powered by{" "}
              <a
                href="https://www.themoviedb.org"
                target="_blank"
                rel="noopener noreferrer"
                data-tour="tmdb-link"
                onClick={(e) =>
                  void onOpenExternal("https://www.themoviedb.org", e)
                }
                className={`inline-flex items-center gap-1 font-extrabold underline underline-offset-2 transition cursor-pointer ${tokens.footerLink}`}
              >
                TMDB (themoviedb.org) ↗
              </a>
            </p>
            <p className={`text-[10px] leading-snug ${tokens.footerSubText}`}>
              This product uses the TMDB API but is not endorsed or
              certified by TMDB.
            </p>
          </div>

          <div className="flex items-center justify-center lg:justify-end gap-2 flex-wrap max-w-full">
            <button
              type="button"
              data-tour="footer-tos"
              onClick={() => {
                onOpenTos();
              }}
              className="rabtv-root-footer-btn rounded-xl text-[11px] font-extrabold text-white transition hover:scale-[1.03] active:scale-95 cursor-pointer"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-0 opacity-90"
                style={{
                  backgroundImage: `url(${ROOT_FOOTER_BTN_IDLE_URL})`,
                  backgroundSize: "100% 100%",
                  filter: "var(--rabtv-wrap-filter)",
                }}
              />
              <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                Terms of Service
              </span>
            </button>
            <button
              type="button"
              data-tour="footer-walkthrough"
              onClick={() => triggerRabbitWalkthrough(0)}
              className="rabtv-root-footer-btn rounded-xl text-[11px] font-extrabold text-white transition hover:scale-[1.03] active:scale-95 cursor-pointer"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-0 opacity-90"
                style={{
                  backgroundImage: `url(${ROOT_FOOTER_BTN_IDLE_URL})`,
                  backgroundSize: "100% 100%",
                  filter: "var(--rabtv-wrap-filter)",
                }}
              />
              <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                App Tour
              </span>
            </button>
            {userChatAllowed && (
              <button
                type="button"
                onClick={() => triggerOpenUserChat({ initialTab: "chats" })}
                className="rabtv-root-footer-btn rounded-xl text-[11px] font-extrabold text-white transition hover:scale-[1.03] active:scale-95 cursor-pointer"
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-0 opacity-90"
                  style={{
                    backgroundImage: `url(${ROOT_FOOTER_BTN_IDLE_URL})`,
                    backgroundSize: "100% 100%",
                    filter: "var(--rabtv-wrap-filter)",
                  }}
                />
                <span className="relative z-10 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                  💬 Community Chat
                </span>
              </button>
            )}
            <span
              data-tour="app-version"
              className={`rounded-xl border px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wider ${tokens.footerVersion}`}
            >
              RABBiT TV v{APP_VERSION}
            </span>
          </div>
        </div>
      </div>
    </footer>
  )}
    </>
  );
});