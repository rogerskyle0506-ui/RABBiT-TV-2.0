// src/components/home/HomeNavBars.tsx
import React, { useCallback, useEffect, useRef, useState, memo } from "react";
import { resolveRepoAsset } from "@/lib/assets";
import type { AppTheme } from "@/lib/settings";

export const navTabs = [
  "Home",
  "TV Shows",
  "Movies",
  "Live TV & Sports",
  "Sports On Demand",
  "Movie Club",
  "In Theaters",
  "My List",
] as const;
export type NavTab = (typeof navTabs)[number];

export const providerCategories = [
  "All (Default)",
  "Netflix",
  "Prime",
  "Disney+",
] as const;

export interface PuzzleNavTabConfig {
  label: string;
  icon: string;
  title: string;
  assetUrl: string;
  /** Exact width/height aspect ratio of the tightly-cropped 156px-tall puzzle PNG */
  croppedAspect: number;
  /** Left glow padding as a fraction of total PNG height (12/156 = 0.0769) */
  leftPadRatio: number;
  /** Right knob + glow overhang past the straight seam as a fraction of total PNG height */
  rightOverhangRatio: number;
  /** Legacy 2880x1440 uncropped PNG fallback transform (auto-applied only if old 4K PNG is detected) */
  legacyScaleX: number;
  legacyScaleY: number;
  legacyLeftPct: number;
  legacyTopPct: number;
  /** Glow & accent tint when active or loading */
  activeGlow: string;
  fallbackBorder: string;
}

const PUZZLE_NAV_CONFIG: Record<NavTab, PuzzleNavTabConfig> = {
  Home: {
    label: "Home",
    icon: "🏠",
    title: "Home — Featured & Personalized",
    assetUrl: resolveRepoAsset(
      "NavigationBarAssets/HomePuzzleButton.png",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/NavigationBarAssets/HomePuzzleButton.png"
    ),
    croppedAspect: 3.6218,
    leftPadRatio: 0.0769,
    rightOverhangRatio: 0.3987,
    legacyScaleX: 126.7,
    legacyScaleY: 228.5,
    legacyLeftPct: -15.3,
    legacyTopPct: -64.2,
    activeGlow: "rgba(244, 63, 94, 0.78)",
    fallbackBorder: "border-rose-500/60",
  },
  "TV Shows": {
    label: "TV Shows",
    icon: "📺",
    title: "TV Shows & Series",
    assetUrl: resolveRepoAsset(
      "NavigationBarAssets/TVShowsPuzzleButton.png",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/NavigationBarAssets/TVShowsPuzzleButton.png"
    ),
    croppedAspect: 2.3782,
    leftPadRatio: 0.0769,
    rightOverhangRatio: 0.3292,
    legacyScaleX: 165.9,
    legacyScaleY: 197.2,
    legacyLeftPct: -41.5,
    legacyTopPct: -48.6,
    activeGlow: "rgba(168, 85, 247, 0.78)",
    fallbackBorder: "border-purple-500/60",
  },
  Movies: {
    label: "Movies",
    icon: "🎬",
    title: "Movies Catalog",
    assetUrl: resolveRepoAsset(
      "NavigationBarAssets/MoviesPuzzleButton.png",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/NavigationBarAssets/MoviesPuzzleButton.png"
    ),
    croppedAspect: 2.2756,
    leftPadRatio: 0.0769,
    rightOverhangRatio: 0.3086,
    legacyScaleX: 166.7,
    legacyScaleY: 189.1,
    legacyLeftPct: -41.7,
    legacyTopPct: -44.5,
    activeGlow: "rgba(192, 132, 252, 0.80)",
    fallbackBorder: "border-violet-500/60",
  },
  "Live TV & Sports": {
    label: "Live TV",
    icon: "📡",
    title: "Live TV & Sports Broadcasts",
    assetUrl: resolveRepoAsset(
      "NavigationBarAssets/LiveTVPuzzleButton.png",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/NavigationBarAssets/LiveTVPuzzleButton.png"
    ),
    croppedAspect: 2.7692,
    leftPadRatio: 0.0769,
    rightOverhangRatio: 0.3906,
    legacyScaleX: 166.4,
    legacyScaleY: 230.0,
    legacyLeftPct: -41.6,
    legacyTopPct: -65.0,
    activeGlow: "rgba(168, 85, 247, 0.80)",
    fallbackBorder: "border-fuchsia-500/60",
  },
  "Sports On Demand": {
    label: "Sports",
    icon: "🏆",
    title: "Sports On Demand & Replays",
    assetUrl: resolveRepoAsset(
      "NavigationBarAssets/SportsPuzzleButton.png",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/NavigationBarAssets/SportsPuzzleButton.png"
    ),
    croppedAspect: 3.4487,
    leftPadRatio: 0.0769,
    rightOverhangRatio: 0.3976,
    legacyScaleX: 135.4,
    legacyScaleY: 232.9,
    legacyLeftPct: -22.4,
    legacyTopPct: -66.5,
    activeGlow: "rgba(251, 191, 36, 0.80)",
    fallbackBorder: "border-amber-500/60",
  },
  "Movie Club": {
    label: "Movie Club",
    icon: "🎭",
    title: "RABBiT TV Movie Club Community",
    assetUrl: resolveRepoAsset(
      "NavigationBarAssets/MovieClubPuzzleButton.png",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/NavigationBarAssets/MovieClubPuzzleButton.png"
    ),
    croppedAspect: 2.8782,
    leftPadRatio: 0.0769,
    rightOverhangRatio: 0.3816,
    legacyScaleX: 150.3,
    legacyScaleY: 216.1,
    legacyLeftPct: -29.1,
    legacyTopPct: -58.0,
    activeGlow: "rgba(217, 70, 239, 0.80)",
    fallbackBorder: "border-purple-400/60",
  },
  "In Theaters": {
    label: "In Theaters",
    icon: "🍿",
    title: "Movies In Theaters Now",
    assetUrl: resolveRepoAsset(
      "NavigationBarAssets/InTheatresPuzzleButton.png",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/NavigationBarAssets/InTheatresPuzzleButton.png"
    ),
    croppedAspect: 2.4551,
    leftPadRatio: 0.0769,
    rightOverhangRatio: 0.3566,
    legacyScaleX: 164.6,
    legacyScaleY: 201.5,
    legacyLeftPct: -41.0,
    legacyTopPct: -50.8,
    activeGlow: "rgba(244, 63, 94, 0.78)",
    fallbackBorder: "border-rose-400/60",
  },
  "My List": {
    label: "My Page",
    icon: "⭐",
    title: "My Page — Saved for Later, Favorites & In Progress",
    assetUrl: resolveRepoAsset(
      "NavigationBarAssets/MyPagePuzzleButton.png",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/NavigationBarAssets/MyPagePuzzleButton.png"
    ),
    croppedAspect: 3.5256,
    leftPadRatio: 0.0769,
    rightOverhangRatio: 0.0769,
    legacyScaleX: 129.0,
    legacyScaleY: 226.2,
    legacyLeftPct: -16.5,
    legacyTopPct: -63.1,
    activeGlow: "rgba(251, 191, 36, 0.82)",
    fallbackBorder: "border-amber-400/65",
  },
};

export const IMG_IDX_PILL_ACTIVE = resolveRepoAsset(
  "rabbit-tv-pill-active-crimson.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-active-crimson.jpg"
);
const IMG_IDX_PILL_INACTIVE = resolveRepoAsset(
  "rabbit-tv-pill-inactive-dark.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-inactive-dark.jpg"
);
const IMG_IDX_TOP_TRAY = resolveRepoAsset(

export const PROVIDER_LOGO_CONFIG: {
  id: (typeof providerCategories)[number];
  label: string;
  title: string;
  logoUrl: string;
  isTriple?: boolean;
}[] = [
  {
    id: "All (Default)",
    label: "All Streams",
    title: "All On-Demand Sources (Netflix, Prime Video, Disney+ & Full Catalog)",
    logoUrl: resolveRepoAsset(
      "AllDefault.jpg",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/AllDefault.jpg"
    ),
    isTriple: true,
  },
  {
    id: "Netflix",
    label: "Netflix",
    title: "Filter catalog to Netflix",
    logoUrl: resolveRepoAsset(
      "netflix-.png",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/netflix-.png"
    ),
  },
  {
    id: "Prime",
    label: "Prime Video",
    title: "Filter catalog to Prime Video",
    logoUrl: resolveRepoAsset(
      "Prime.png",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/Prime.png"
    ),
  },
  {
    id: "Disney+",
    label: "Disney+",
    title: "Filter catalog to Disney+",
    logoUrl: resolveRepoAsset(
      "disney-plus-logo-white.png",
      "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/disney-plus-logo-white.png"
    ),
  },
];

/**
 * Interlocking Puzzle Navigation Bar:
 * - Renders the 8 individual transparent PNG puzzle buttons from `/assets/NavigationBarAssets/`
 *   locked seamlessly side-by-side into ONE continuous neon puzzle strip.
 * - Calibrated per-piece seam geometry normalizes all 8 buttons to the exact same visual bar
 *   height with right knobs snapping directly inside adjacent left transparent notches.
 * - Full-width unbroken bar on desktop/TV/landscape; smooth touch-swipeable auto-centering
 *   puzzle bar on portrait phones with zero background pillar container.
 */
export const PuzzleNavBar = memo(function PuzzleNavBar({
  tabs,
  activeTab,
  onSelect,
  savedPageByTab,
}: {
  tabs: NavTab[];
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
  savedPageByTab: Partial<Record<NavTab, number>>;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Partial<Record<NavTab, HTMLButtonElement | null>>>({});
  const scrollTimerRef = useRef<number | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [imgStateByTab, setImgStateByTab] = useState<
    Partial<Record<NavTab, "cropped" | "legacy" | "error">>
  >({});

  const updateScrollCue = useCallback(() => {
    const el = viewportRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 6);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 6);
  }, []);

  useEffect(() => {
    updateScrollCue();
    window.addEventListener("resize", updateScrollCue);
    return () => {
      window.removeEventListener("resize", updateScrollCue);
      if (scrollTimerRef.current !== null) {
        window.clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = null;
      }
    };
  }, [tabs.length, updateScrollCue]);

  // Smoothly keep the active puzzle piece centered on scrollable portrait viewports
  useEffect(() => {
    const container = viewportRef.current;
    const activeBtn = btnRefs.current[activeTab];
    if (!container || !activeBtn) return;

    const idx = tabs.indexOf(activeTab);
    if (idx <= 0) {
      container.scrollTo({ left: 0, behavior: "smooth" });
    } else if (idx === tabs.length - 1) {
      container.scrollTo({ left: container.scrollWidth, behavior: "smooth" });
    } else {
      const targetLeft =
        activeBtn.offsetLeft - container.clientWidth / 2 + activeBtn.offsetWidth / 2;
      container.scrollTo({
        left: Math.max(0, targetLeft),
        behavior: "smooth",
      });
    }
    const t = window.setTimeout(updateScrollCue, 340);
    return () => window.clearTimeout(t);
  }, [activeTab, tabs, updateScrollCue]);

  const scrollStep = (dir: -1 | 1) => {
    const el = viewportRef.current;
    if (!el) return;
    const step = Math.max(200, Math.round(el.clientWidth * 0.72));
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const nextLeft =
      dir < 0
        ? el.scrollLeft - step <= 64
          ? 0
          : el.scrollLeft - step
        : el.scrollLeft + step >= maxScroll - 64
          ? maxScroll
          : el.scrollLeft + step;
    el.scrollTo({ left: Math.max(0, nextLeft), behavior: "smooth" });
    if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = window.setTimeout(() => {
      scrollTimerRef.current = null;
      updateScrollCue();
    }, 340);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = tabs[(idx + 1) % tabs.length];
      if (next) onSelect(next);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prev = tabs[(idx - 1 + tabs.length) % tabs.length];
      if (prev) onSelect(prev);
    }
  };

  const hasOverflow = canScrollLeft || canScrollRight;

  return (
    <div className="rabtv-puzzle-nav-shell">
      {hasOverflow && (
        <button
          type="button"
          onClick={() => scrollStep(-1)}
          disabled={!canScrollLeft}
          aria-label="Scroll navigation tabs left"
          className="h-8 w-7 shrink-0 rounded-full bg-black/70 hover:bg-black/95 border border-white/25 text-base font-black text-white flex items-center justify-center cursor-pointer transition active:scale-90 disabled:opacity-20 disabled:cursor-default"
        >
          ‹
        </button>
      )}

      <div
        ref={viewportRef}
        onScroll={updateScrollCue}
        className="rabtv-puzzle-nav-viewport scrollbar-none"
      >
        <div
          role="tablist"
          aria-label="RABBiT TV Categories"
          className="rabtv-puzzle-nav-strip"
        >
          {tabs.map((tab, idx) => {
            const cfg = PUZZLE_NAV_CONFIG[tab];
            const prevCfg = idx > 0 ? PUZZLE_NAV_CONFIG[tabs[idx - 1]] : null;
            const overlapRatio = prevCfg
              ? Math.max(0, prevCfg.rightOverhangRatio + cfg.leftPadRatio - 0.01)
              : 0;
            const isActive = tab === activeTab;
            const savedPg = savedPageByTab[tab];
            const imgState = imgStateByTab[tab];
            const isImageReady = imgState === "cropped" || imgState === "legacy";
            // Layer left pieces above right pieces so each right knob snaps cleanly into the
            // next piece's transparent left notch; active piece sits slightly elevated.
            const zIndex = isActive ? 30 : 20 - idx;

            return (
              <button
                key={tab}
                ref={(el) => {
                  btnRefs.current[tab] = el;
                }}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={cfg.label}
                title={cfg.title}
                onClick={() => onSelect(tab)}
                onKeyDown={(e) => handleKeyDown(e, idx)}
                style={
                  {
                    "--piece-aspect": String(cfg.croppedAspect),
                    "--piece-overlap": String(overlapRatio),
                    "--piece-glow": cfg.activeGlow,
                    zIndex,
                  } as React.CSSProperties
                }
                className={`rabtv-puzzle-piece ${
                  isActive ? "rabtv-puzzle-piece--active" : ""
                }`}
              >
                {/* Instant fallback pill visible while image loads or if image is missing — NEVER blank! */}
                {!isImageReady && (
                  <span
                    className={`rabtv-puzzle-fallback-pill border ${cfg.fallbackBorder}`}
                    aria-hidden="true"
                  >
                    <span>{cfg.icon}</span>
                    <span>{cfg.label}</span>
                  </span>
                )}

                {imgState === "legacy" ? (
                  <span className="rabtv-puzzle-piece-legacy-wrap">
                    <img
                      src={cfg.assetUrl}
                      alt={cfg.label}
                      draggable={false}
                      loading="eager"
                      className="rabtv-puzzle-piece-legacy-img"
                      style={{
                        width: `${cfg.legacyScaleX}%`,
                        height: `${cfg.legacyScaleY}%`,
                        left: `${cfg.legacyLeftPct}%`,
                        top: `${cfg.legacyTopPct}%`,
                      }}
                    />
                  </span>
                ) : imgState !== "error" ? (
                  <img
                    src={cfg.assetUrl}
                    alt={cfg.label}
                    draggable={false}
                    loading="eager"
                    onLoad={(e) => {
                      const imgEl = e.currentTarget;
                      const isLegacy4k =
                        imgEl.naturalHeight >= 600 &&
                        Math.abs(imgEl.naturalWidth / Math.max(1, imgEl.naturalHeight) - 2) < 0.15;
                      const mode: "cropped" | "legacy" = isLegacy4k ? "legacy" : "cropped";
                      setImgStateByTab((prev) =>
                        prev[tab] === mode ? prev : { ...prev, [tab]: mode }
                      );
                    }}
                    onError={() => {
                      setImgStateByTab((prev) =>
                        prev[tab] === "error" ? prev : { ...prev, [tab]: "error" }
                      );
                    }}
                    style={{ opacity: isImageReady ? 1 : 0 }}
                    className="rabtv-puzzle-piece-img"
                  />
                ) : null}

                {savedPg && savedPg > 1 && !isActive && (
                  <span className="rabtv-puzzle-page-badge" aria-hidden="true">
                    P{savedPg}
                  </span>
                )}
                {isActive && (
                  <span className="rabtv-puzzle-active-bar" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {hasOverflow && (
        <button
          type="button"
          onClick={() => scrollStep(1)}
          disabled={!canScrollRight}
          aria-label="Scroll navigation tabs right"
          className="h-8 w-7 shrink-0 rounded-full bg-black/70 hover:bg-black/95 border border-white/25 text-base font-black text-white flex items-center justify-center cursor-pointer transition active:scale-90 disabled:opacity-20 disabled:cursor-default"
        >
          ›
        </button>
      )}
    </div>
  );
});

/**
 * Clean Individual Pill Tab Bar (ZERO Background Pillar Bar, ZERO Portrait Truncation!):
 * - Displays individual armored pill buttons styled as true interactive tabs with
 *   a glowing bottom active indicator (`role="tablist"` / `role="tab"`).
 * - Automatically wraps cleanly on portrait phones so EVERY category is 100% readable
 *   and 1-tap accessible with zero horizontal clipping or awkward arrow scrolling.
 * - Supports TV Remote / Keyboard Left & Right arrow switching smoothly.
 */
export const ArmoredTabBar = memo(function ArmoredTabBar({
  options,
  activeId,
  onSelect,
  variant = "primary",
  ariaLabel = "Navigation Tabs",
  maxWidthClass = "max-w-6xl",
}: {
  options: Array<{ id: string; label: string; icon?: string; title?: string; badge?: string }>;
  activeId: string;
  onSelect: (id: string) => void;
  variant?: "primary" | "sub";
  ariaLabel?: string;
  maxWidthClass?: string;
}) {
  const isPrimary = variant === "primary";

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = options[(idx + 1) % options.length];
      if (next) onSelect(next.id);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prev = options[(idx - 1 + options.length) % options.length];
      if (prev) onSelect(prev.id);
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`rabtv-idx-tab-bar ${
        isPrimary ? "" : "rabtv-idx-tab-bar--sub"
      } ${maxWidthClass} mx-auto`}
    >
      {options.map((opt, idx) => {
        const isActive = opt.id === activeId;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            title={opt.title || opt.label}
            onClick={() => onSelect(opt.id)}
            onKeyDown={(e) => handleTabKeyDown(e, idx)}
            className={`rabtv-idx-tab-pill shrink-0 rounded-xl ${
              isPrimary
                ? "px-3 sm:px-4 py-2 text-[11.5px] sm:text-xs min-h-[36px]"
                : "px-2.5 sm:px-3.5 py-1.5 text-[10.5px] sm:text-[11.5px] min-h-[32px]"
            } font-black text-white whitespace-nowrap cursor-pointer ${
              isActive
                ? "rabtv-idx-tab-pill--active ring-1 ring-white/60 opacity-100 scale-[1.03]"
                : "opacity-82 hover:opacity-100"
            }`}
          >
            <span
              className="rabtv-idx-pill-btn-bg"
              aria-hidden="true"
              style={{
                backgroundImage: `url(${
                  isActive ? IMG_IDX_PILL_ACTIVE : IMG_IDX_PILL_INACTIVE
                })`,
                opacity: isActive ? 0.98 : 0.86,
              }}
            />
            <span className="rabtv-idx-pill-btn-scrim" aria-hidden="true" />
            <span className="relative z-10 inline-flex items-center gap-1.5 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
              {opt.icon && <span aria-hidden="true">{opt.icon}</span>}
              <span>{opt.label}</span>
              {opt.badge && (
                <span className="rounded-full bg-black/75 border border-white/25 px-1.5 py-0.2 text-[9px] font-black text-amber-200 tabular-nums">
                  {opt.badge}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
});

/**
 * Static Centered Provider Logo Pill Switcher:
 * - ZERO outer track bar & ZERO horizontal scrolling off-screen!
 * - All 4 logos sit centered left-to-right in their own individual armored pill boxes.
 * - Selected logo smoothly expands noticeably larger than unselected logos!
 */
export const ProviderLogoBar = memo(function ProviderLogoBar({
  activeProvider,
  onSelectProvider,
  appTheme,
}: {
  activeProvider: string;
  onSelectProvider: (provider: string) => void;
  appTheme: AppTheme;
}) {
  const activeIdx = Math.max(
    0,
    PROVIDER_LOGO_CONFIG.findIndex((p) => p.id === activeProvider)
  );

  const activeRingClass =
    appTheme === "red"
      ? "ring-2 ring-red-400/95 shadow-[0_0_26px_rgba(239,68,68,0.60)]"
      : appTheme === "midnight"
        ? "ring-2 ring-sky-400/95 shadow-[0_0_26px_rgba(56,189,248,0.60)]"
        : appTheme === "emerald"
          ? "ring-2 ring-emerald-400/95 shadow-[0_0_26px_rgba(52,211,153,0.60)]"
          : appTheme === "amber"
            ? "ring-2 ring-amber-400/95 shadow-[0_0_26px_rgba(251,191,36,0.60)]"
            : appTheme === "cyan"
              ? "ring-2 ring-cyan-400/95 shadow-[0_0_26px_rgba(34,211,238,0.60)]"
              : "ring-2 ring-violet-400/95 shadow-[0_0_26px_rgba(139,92,246,0.60)]";

  return (
    <div className="rabtv-idx-prov-row" role="group" aria-label="Streaming Source Filter">
      {PROVIDER_LOGO_CONFIG.map((prov, idx) => {
        const isActive = idx === activeIdx;
        return (
          <button
            key={prov.id}
            type="button"
            onClick={() => onSelectProvider(prov.id)}
            title={prov.title}
            aria-label={prov.label}
            aria-pressed={isActive}
            className={`rabtv-idx-prov-wrap flex items-center justify-center rounded-2xl p-1.5 sm:p-2 cursor-pointer focus:outline-none ${
              isActive
                ? `rabtv-idx-prov-wrap--active ${activeRingClass}`
                : "rabtv-idx-prov-wrap--idle border border-white/15"
            }`}
          >
            <span
              className="rabtv-idx-prov-wrap-bg"
              aria-hidden="true"
              style={{
                backgroundImage: `url(${
                  isActive ? IMG_IDX_PILL_ACTIVE : IMG_IDX_PILL_INACTIVE
                })`,
                opacity: isActive ? 0.98 : 0.85,
              }}
            />
            <span
              className={`relative z-10 w-full h-full rounded-xl overflow-hidden flex items-center justify-center ${
                prov.isTriple ? "bg-black/80" : "bg-black/65 px-2 py-1"
              }`}
            >
              <img
                src={prov.logoUrl}
                alt={prov.label}
                loading="eager"
                decoding="async"
                className={
                  prov.isTriple
                    ? "w-full h-full object-cover object-center"
                    : "max-h-full max-w-full w-auto h-auto object-contain drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]"
                }
              />
            </span>
          </button>
        );
      })}
    </div>
  );
});
