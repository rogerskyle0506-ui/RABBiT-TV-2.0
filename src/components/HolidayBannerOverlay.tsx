// src/components/HolidayBannerOverlay.tsx
import React, { useEffect, useState, useCallback, memo } from "react";
import {
  HOLIDAY_BANNERS_UPDATED_EVENT,
  resolveActiveHolidayBanners,
  syncRemoteHolidayBanners,
  type BannerCategory,
  type HolidayBannerItem,
} from "@/lib/holiday-banners";
import { getHardwareLimits, getReducedMotion } from "@/lib/settings";

const ROTATION_INTERVAL_MS = 45_000;

function isMediaPlaybackOrFullscreen(): boolean {
  if (typeof window === "undefined") return false;
  const path = (window.location.pathname || "").toLowerCase();
  const hash = (window.location.hash || "").toLowerCase();
  if (
    path.includes("/player") ||
    path.includes("/live-player") ||
    hash.includes("/player") ||
    hash.includes("/live-player")
  ) {
    return true;
  }
  if (
    typeof document !== "undefined" &&
    Boolean(
      document.fullscreenElement ||
        (document as unknown as { webkitFullscreenElement?: Element })
          .webkitFullscreenElement
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Low-RAM & edge-extension atmospheric tint matched to each seasonal banner palette
 * so 1–2GB sticks (Fire TV / Roku / Android TV) stay fast without GPU blur while
 * still blending seamlessly edge-to-edge across wide landscape screens.
 */
function getCategoryAmbientGradient(category: BannerCategory): string {
  switch (category) {
    case "halloween":
      return "linear-gradient(to top, rgba(42, 16, 48, 0.88) 0%, rgba(120, 48, 12, 0.42) 48%, rgba(12, 8, 18, 0) 100%)";
    case "newyear":
      return "linear-gradient(to top, rgba(24, 20, 42, 0.88) 0%, rgba(161, 98, 7, 0.36) 46%, rgba(10, 10, 22, 0) 100%)";
    case "spring":
    case "summer":
      return "linear-gradient(to top, rgba(20, 42, 26, 0.86) 0%, rgba(45, 92, 52, 0.36) 48%, rgba(10, 16, 12, 0) 100%)";
    case "fall":
      return "linear-gradient(to top, rgba(46, 22, 10, 0.88) 0%, rgba(124, 58, 18, 0.38) 48%, rgba(16, 10, 8, 0) 100%)";
    case "valentines":
      return "linear-gradient(to top, rgba(48, 12, 28, 0.86) 0%, rgba(136, 24, 68, 0.36) 48%, rgba(16, 8, 14, 0) 100%)";
    case "christmas":
    case "early-winter":
    case "winter":
    default:
      return "linear-gradient(to top, rgba(16, 28, 46, 0.88) 0%, rgba(30, 58, 92, 0.40) 48%, rgba(8, 14, 24, 0) 100%)";
  }
}

export interface HolidayBannerOverlayProps {
  /** Suppressed during splash intro, activation gate, or video playback */
  hidden?: boolean;
}

/**
 * Cross-device viewport-locked bottom seasonal & holiday mascot banner overlay.
 * Engineered for iPhones, Android phones (portrait & landscape), iPads, tablets,
 * iMacs, desktops, Google TVs, Fire Sticks, Rokus, and projectors:
 * - Portrait phones & portrait tablets: 100% edge-to-edge full-width banner.
 * - Landscape phones, tablets, TVs, projectors & iMacs: trims the unused dark upper
 *   void so every pixel of height showcases the mascots cleanly without stretching,
 *   paired with a full-bleed 100vw panoramic edge-extension layer so the festive
 *   scenery flows continuously from bezel to bezel behind Scores & Chat.
 * - 100% pointer-events-none; hides automatically during playback/fullscreen or Off.
 */
export const HolidayBannerOverlay: React.FC<HolidayBannerOverlayProps> = memo(
  function HolidayBannerOverlay({ hidden = false }) {
    const [resolved, setResolved] = useState<{
      modeKey: string;
      banners: HolidayBannerItem[];
    }>(() => resolveActiveHolidayBanners());
    const [activeIndex, setActiveIndex] = useState(0);
    const [sourceIndex, setSourceIndex] = useState(0);
    const [imageLoaded, setImageLoaded] = useState(false);
    const [isSuppressed, setIsSuppressed] = useState<boolean>(() =>
      isMediaPlaybackOrFullscreen()
    );
    const [isTabHidden, setIsTabHidden] = useState(false);
    const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
      getReducedMotion()
    );
    const [isLowRam, setIsLowRam] = useState<boolean>(
      () => getHardwareLimits().effectiveMode === "low"
    );

    const refreshCatalogAndState = useCallback(() => {
      const next = resolveActiveHolidayBanners();
      setResolved((prev) => {
        if (prev.modeKey !== next.modeKey) {
          setActiveIndex(0);
          setSourceIndex(0);
          setImageLoaded(false);
        }
        return next;
      });
      setIsSuppressed(isMediaPlaybackOrFullscreen());
      setReducedMotion(getReducedMotion());
      setIsLowRam(getHardwareLimits().effectiveMode === "low");
    }, []);

    // Sync with Holiday toggle/preview, settings updates, route changes, fullscreen & remote GitHub folder
    useEffect(() => {
      if (typeof window === "undefined") return;

      refreshCatalogAndState();
      void syncRemoteHolidayBanners(false).then(() => {
        refreshCatalogAndState();
      });

      const handleVisibility = () => {
        setIsTabHidden(document.hidden);
        refreshCatalogAndState();
      };

      window.addEventListener("rabtv_holiday_updated", refreshCatalogAndState);
      window.addEventListener("rabtv_settings_updated", refreshCatalogAndState);
      window.addEventListener("rabtv_ram_mode_updated", refreshCatalogAndState);
      window.addEventListener(
        HOLIDAY_BANNERS_UPDATED_EVENT,
        refreshCatalogAndState
      );
      window.addEventListener("popstate", refreshCatalogAndState);
      window.addEventListener("hashchange", refreshCatalogAndState);
      document.addEventListener("fullscreenchange", refreshCatalogAndState);
      document.addEventListener(
        "webkitfullscreenchange",
        refreshCatalogAndState
      );
      document.addEventListener("visibilitychange", handleVisibility);

      // Lightweight route watcher for SPA navigations into player screens
      const routeTimer = window.setInterval(() => {
        const nextSuppressed = isMediaPlaybackOrFullscreen();
        setIsSuppressed((prev) =>
          prev !== nextSuppressed ? nextSuppressed : prev
        );
      }, 1500);

      // Midnight rollover check so seasonal/holiday transitions update live
      const calendarTimer = window.setInterval(
        refreshCatalogAndState,
        30 * 60 * 1000
      );

      return () => {
        window.removeEventListener(
          "rabtv_holiday_updated",
          refreshCatalogAndState
        );
        window.removeEventListener(
          "rabtv_settings_updated",
          refreshCatalogAndState
        );
        window.removeEventListener(
          "rabtv_ram_mode_updated",
          refreshCatalogAndState
        );
        window.removeEventListener(
          HOLIDAY_BANNERS_UPDATED_EVENT,
          refreshCatalogAndState
        );
        window.removeEventListener("popstate", refreshCatalogAndState);
        window.removeEventListener("hashchange", refreshCatalogAndState);
        document.removeEventListener("fullscreenchange", refreshCatalogAndState);
        document.removeEventListener(
          "webkitfullscreenchange",
          refreshCatalogAndState
        );
        document.removeEventListener("visibilitychange", handleVisibility);
        window.clearInterval(routeTimer);
        window.clearInterval(calendarTimer);
      };
    }, [refreshCatalogAndState]);

    // Gentle multi-banner rotation when a season has multiple banners (e.g. Winter / Spring)
    useEffect(() => {
      if (
        hidden ||
        isSuppressed ||
        isTabHidden ||
        reducedMotion ||
        resolved.banners.length <= 1
      ) {
        return;
      }

      const timer = window.setInterval(() => {
        setActiveIndex((prev) => (prev + 1) % resolved.banners.length);
        setSourceIndex(0);
      }, ROTATION_INTERVAL_MS);

      return () => window.clearInterval(timer);
    }, [
      hidden,
      isSuppressed,
      isTabHidden,
      reducedMotion,
      resolved.banners.length,
    ]);

    if (hidden || isSuppressed || resolved.banners.length === 0) {
      return null;
    }

    const safeBannerIdx = activeIndex % resolved.banners.length;
    const currentBanner = resolved.banners[safeBannerIdx];
    if (!currentBanner || currentBanner.sources.length === 0) {
      return null;
    }

    const currentSrc =
      currentBanner.sources[
        Math.min(sourceIndex, currentBanner.sources.length - 1)
      ];

    const handleImageError = () => {
      if (sourceIndex < currentBanner.sources.length - 1) {
        setSourceIndex((prev) => prev + 1);
        return;
      }
      if (resolved.banners.length > 1) {
        setActiveIndex((prev) => (prev + 1) % resolved.banners.length);
        setSourceIndex(0);
      }
    };

    const variantClass = currentBanner.hasTopText
      ? "rabtv-hb-dock--text"
      : "rabtv-hb-dock--scenic";

    const ambientGradient = getCategoryAmbientGradient(currentBanner.category);

    return (
      <div
        className={`rabtv-vidsrc-protected rabtv-hb-dock ${variantClass} fixed bottom-0 inset-x-0 z-[54] pointer-events-none select-none overflow-hidden flex items-end justify-center`}
        aria-hidden="true"
      >
        <style>{`
          .rabtv-hb-dock {
            width: 100vw;
            max-width: 100%;
            left: 0;
            right: 0;
            bottom: 0;
            contain: layout paint;
          }

          /* =================================================================
             PORTRAIT DEFAULT (iPhones, Android Phones & Portrait iPads/Tablets)
             Full 100% edge-to-edge width, natural 21:9 proportions, zero clipping.
             ================================================================= */
          .rabtv-hb-bleed {
            display: none;
          }

          .rabtv-hb-ambient {
            position: absolute;
            inset: 0;
            z-index: 0;
            pointer-events: none;
          }

          .rabtv-hb-stage {
            position: relative;
            z-index: 2;
            width: 100%;
            display: flex;
            align-items: flex-end;
            justify-content: center;
            overflow: hidden;
          }

          .rabtv-hb-img {
            display: block;
            width: 100%;
            height: auto;
            max-height: 29dvh;
            object-fit: cover;
            object-position: center bottom;
            transition: opacity 400ms ease;
          }

          /* Portrait Vertical Alpha Melt (applied to dock so all layers blend identically) */
          .rabtv-hb-dock--scenic {
            -webkit-mask-image: linear-gradient(
              to bottom,
              rgba(0, 0, 0, 0) 0%,
              rgba(0, 0, 0, 0) 14%,
              rgba(0, 0, 0, 0.28) 28%,
              rgba(0, 0, 0, 0.80) 46%,
              rgba(0, 0, 0, 0.97) 64%,
              rgba(0, 0, 0, 1) 100%
            );
            mask-image: linear-gradient(
              to bottom,
              rgba(0, 0, 0, 0) 0%,
              rgba(0, 0, 0, 0) 14%,
              rgba(0, 0, 0, 0.28) 28%,
              rgba(0, 0, 0, 0.80) 46%,
              rgba(0, 0, 0, 0.97) 64%,
              rgba(0, 0, 0, 1) 100%
            );
          }

          .rabtv-hb-dock--text {
            -webkit-mask-image: linear-gradient(
              to bottom,
              rgba(0, 0, 0, 0) 0%,
              rgba(0, 0, 0, 0.45) 10%,
              rgba(0, 0, 0, 0.92) 22%,
              rgba(0, 0, 0, 0.98) 38%,
              rgba(0, 0, 0, 1) 100%
            );
            mask-image: linear-gradient(
              to bottom,
              rgba(0, 0, 0, 0) 0%,
              rgba(0, 0, 0, 0.45) 10%,
              rgba(0, 0, 0, 0.92) 22%,
              rgba(0, 0, 0, 0.98) 38%,
              rgba(0, 0, 0, 1) 100%
            );
          }

          /* Portrait Tablets (iPad / iPad Pro / Android Tablet Portrait >= 640px):
             Full 100% edge-to-edge width capped cleanly so browsing stays spacious */
          @media (orientation: portrait) and (min-width: 640px) {
            .rabtv-hb-img {
              width: 100%;
              max-height: 26dvh;
              object-fit: cover;
              object-position: center bottom;
            }
          }

          /* =================================================================
             ALL LANDSCAPE & WIDESCREEN VIEWPORTS:
             Landscape iPhones/Androids, Landscape iPads/Tablets, Google TVs,
             Fire TV Sticks, Rokus, Projectors, Desktops & iMacs
             - Trims the dead-black upper 26% of scenic banners (6% on text)
               so 100% of the height budget goes to the mascots at true 21:9 aspect.
             - Extends a soft 100vw full-bleed scenic atmosphere layer behind the
               centered hero crew so the banner spans seamlessly edge-to-edge
               behind Scores & Chat with zero floating-box gaps.
             ================================================================= */
          @media (orientation: landscape) {
            .rabtv-hb-dock--scenic {
              --hb-vis-h: clamp(148px, 26dvh, 235px);
              --hb-crop-factor: 0.74;
              height: var(--hb-vis-h);
              -webkit-mask-image: linear-gradient(
                to bottom,
                rgba(0, 0, 0, 0) 0%,
                rgba(0, 0, 0, 0.24) 14%,
                rgba(0, 0, 0, 0.80) 32%,
                rgba(0, 0, 0, 0.97) 52%,
                rgba(0, 0, 0, 1) 100%
              );
              mask-image: linear-gradient(
                to bottom,
                rgba(0, 0, 0, 0) 0%,
                rgba(0, 0, 0, 0.24) 14%,
                rgba(0, 0, 0, 0.80) 32%,
                rgba(0, 0, 0, 0.97) 52%,
                rgba(0, 0, 0, 1) 100%
              );
            }

            .rabtv-hb-dock--text {
              --hb-vis-h: clamp(162px, 28dvh, 260px);
              --hb-crop-factor: 0.94;
              height: var(--hb-vis-h);
              -webkit-mask-image: linear-gradient(
                to bottom,
                rgba(0, 0, 0, 0) 0%,
                rgba(0, 0, 0, 0.55) 10%,
                rgba(0, 0, 0, 0.94) 22%,
                rgba(0, 0, 0, 1) 36%,
                rgba(0, 0, 0, 1) 100%
              );
              mask-image: linear-gradient(
                to bottom,
                rgba(0, 0, 0, 0) 0%,
                rgba(0, 0, 0, 0.55) 10%,
                rgba(0, 0, 0, 0.94) 22%,
                rgba(0, 0, 0, 1) 36%,
                rgba(0, 0, 0, 1) 100%
              );
            }

            /* Full-Width 100vw Scenic Edge Extension (fuses hero crew into full screen width) */
            .rabtv-hb-bleed {
              display: block;
              position: absolute;
              inset: 0;
              z-index: 1;
              background-size: cover;
              background-position: center 84%;
              background-repeat: no-repeat;
              transform: scale(1.08);
              filter: blur(16px) brightness(0.78) saturate(1.12);
              transition: opacity 400ms ease;
              pointer-events: none;
            }

            /* Centered Sharp Hero Mascot Stage — Feathers ONLY outer 6% edges into bleed */
            .rabtv-hb-stage {
              width: auto;
              max-width: 100vw;
              height: var(--hb-vis-h);
              align-items: flex-end;
              justify-content: center;
              -webkit-mask-image: linear-gradient(
                to right,
                rgba(0, 0, 0, 0) 0%,
                rgba(0, 0, 0, 0.86) 5%,
                rgba(0, 0, 0, 1) 10%,
                rgba(0, 0, 0, 1) 90%,
                rgba(0, 0, 0, 0.86) 95%,
                rgba(0, 0, 0, 0) 100%
              );
              mask-image: linear-gradient(
                to right,
                rgba(0, 0, 0, 0) 0%,
                rgba(0, 0, 0, 0.86) 5%,
                rgba(0, 0, 0, 1) 10%,
                rgba(0, 0, 0, 1) 90%,
                rgba(0, 0, 0, 0.86) 95%,
                rgba(0, 0, 0, 0) 100%
              );
            }

            /* Exact Native 21:9 Aspect Lock with Top Dead-Black Void Shifted Above the Stage */
            .rabtv-hb-img {
              width: min(100vw, calc((var(--hb-vis-h) / var(--hb-crop-factor)) * (21 / 9)));
              height: auto;
              max-width: 100vw;
              max-height: none;
              flex-shrink: 0;
              object-fit: cover;
              object-position: center bottom;
            }
          }

          /* Landscape Phones (iPhone / Android Landscape: max-height <= 520px):
             Generous, crystal-clear mascot crew centered between Scores & Chat
             while keeping ~70% of screen height open for browsing */
          @media (orientation: landscape) and (max-height: 520px) {
            .rabtv-hb-dock--scenic {
              --hb-vis-h: clamp(118px, 34dvh, 152px);
            }

            .rabtv-hb-dock--text {
              --hb-vis-h: clamp(128px, 37dvh, 166px);
            }
          }

          /* Large TVs, 1080p/4K Google TV, Fire TV, Roku, Projectors & iMacs (>= 1280px & tall) */
          @media (orientation: landscape) and (min-width: 1280px) and (min-height: 600px) {
            .rabtv-hb-dock--scenic {
              --hb-vis-h: clamp(185px, 26dvh, 285px);
            }

            .rabtv-hb-dock--text {
              --hb-vis-h: clamp(205px, 28.5dvh, 315px);
            }
          }

          /* Ultra-tall / 4K iMacs & 1440p+ Displays */
          @media (orientation: landscape) and (min-width: 1920px) and (min-height: 950px) {
            .rabtv-hb-dock--scenic {
              --hb-vis-h: clamp(240px, 24dvh, 310px);
            }

            .rabtv-hb-dock--text {
              --hb-vis-h: clamp(265px, 26.5dvh, 340px);
            }
          }
        `}</style>

        {/* Ground-anchoring seasonal tint (also serves as zero-blur edge fill on 1–2GB sticks) */}
        <div
          className="rabtv-hb-ambient"
          style={{ background: ambientGradient }}
        />

        {/* Full-Width 100vw Seamless Edge Extension (disabled blur on 1–2GB Low-RAM sticks) */}
        {!isLowRam && (
          <div
            className="rabtv-hb-bleed"
            style={{
              backgroundImage: `url("${currentSrc}")`,
              opacity: imageLoaded ? 0.78 : 0,
            }}
          />
        )}

        {/* Sharp, Undistorted Full-Detail Hero Mascot Crew */}
        <div className="rabtv-hb-stage">
          <img
            key={`${currentBanner.id}:${sourceIndex}`}
            src={currentSrc}
            alt=""
            decoding="async"
            loading="eager"
            draggable={false}
            onLoad={() => setImageLoaded(true)}
            onError={handleImageError}
            style={{
              opacity: imageLoaded ? (isLowRam ? 0.90 : 0.95) : 0,
            }}
            className="rabtv-hb-img"
          />
        </div>
      </div>
    );
  }
);

HolidayBannerOverlay.displayName = "HolidayBannerOverlay";

export default HolidayBannerOverlay;