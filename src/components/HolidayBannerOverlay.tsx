// src/components/HolidayBannerOverlay.tsx
import React, { useEffect, useState, useCallback, memo } from "react";
import {
  HOLIDAY_BANNERS_UPDATED_EVENT,
  resolveActiveHolidayBanners,
  syncRemoteHolidayBanners,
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

export interface HolidayBannerOverlayProps {
  /** Suppressed during splash intro, activation gate, or video playback */
  hidden?: boolean;
}

/**
 * Viewport-locked bottom seasonal & holiday mascot banner overlay.
 * - Stays fixed at the very bottom of the screen while scrolling.
 * - 100% pointer-events-none so it never blocks scrolling or taps.
 * - Seamless vertical & side alpha gradient mask blends the dark upper
 *   backdrop cleanly into any RABBiT TV neon theme.
 * - Automatically hides during video playback, fullscreen, or when Holiday Overlay is Off.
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
      // If all mirrors for this banner failed and another banner exists, advance
      if (resolved.banners.length > 1) {
        setActiveIndex((prev) => (prev + 1) % resolved.banners.length);
        setSourceIndex(0);
      }
    };

    const maskClass = currentBanner.hasTopText
      ? "rabtv-holiday-banner-mask--text"
      : "rabtv-holiday-banner-mask--scenic";

    return (
      <div
        className="rabtv-vidsrc-protected rabtv-holiday-banner-dock fixed bottom-0 inset-x-0 z-[54] pointer-events-none select-none overflow-hidden flex items-end justify-center"
        aria-hidden="true"
      >
        <style>{`
          .rabtv-holiday-banner-dock {
            width: 100vw;
            max-width: 100%;
            padding-bottom: env(safe-area-inset-bottom, 0px);
            contain: layout paint;
          }

          /* Soft bottom ground-anchoring veil so the banner sits smoothly over scrolling rows */
          .rabtv-holiday-banner-dock::before {
            content: "";
            position: absolute;
            inset-inline: 0;
            bottom: 0;
            height: 58%;
            background: linear-gradient(
              to top,
              rgba(8, 6, 12, 0.72) 0%,
              rgba(8, 6, 12, 0.32) 55%,
              rgba(8, 6, 12, 0) 100%
            );
            pointer-events: none;
            z-index: 0;
          }

          .rabtv-holiday-banner-frame {
            position: relative;
            z-index: 1;
            display: flex;
            align-items: flex-end;
            justify-content: center;
            width: 100%;
            overflow: hidden;
          }

          /* Portrait Phones (< 640px): Edge-to-edge full-width 21:9 strip (never distorted) */
          .rabtv-holiday-banner-img {
            display: block;
            width: 100%;
            height: auto;
            max-height: 29dvh;
            object-fit: cover;
            object-position: center bottom;
            transition: opacity 420ms ease;
          }

          /* Seamless top-edge alpha melt for scenic banners (pure black upper 35%) */
          .rabtv-holiday-banner-mask--scenic {
            -webkit-mask-image: linear-gradient(
              to bottom,
              rgba(0, 0, 0, 0) 0%,
              rgba(0, 0, 0, 0) 16%,
              rgba(0, 0, 0, 0.24) 30%,
              rgba(0, 0, 0, 0.78) 46%,
              rgba(0, 0, 0, 0.96) 62%,
              rgba(0, 0, 0, 1) 100%
            );
            mask-image: linear-gradient(
              to bottom,
              rgba(0, 0, 0, 0) 0%,
              rgba(0, 0, 0, 0) 16%,
              rgba(0, 0, 0, 0.24) 30%,
              rgba(0, 0, 0, 0.78) 46%,
              rgba(0, 0, 0, 0.96) 62%,
              rgba(0, 0, 0, 1) 100%
            );
          }

          /* Gentler upper alpha melt for Happy Halloween / Happy New Year's text banners */
          .rabtv-holiday-banner-mask--text {
            -webkit-mask-image: linear-gradient(
              to bottom,
              rgba(0, 0, 0, 0) 0%,
              rgba(0, 0, 0, 0.45) 10%,
              rgba(0, 0, 0, 0.90) 22%,
              rgba(0, 0, 0, 0.98) 38%,
              rgba(0, 0, 0, 1) 100%
            );
            mask-image: linear-gradient(
              to bottom,
              rgba(0, 0, 0, 0) 0%,
              rgba(0, 0, 0, 0.45) 10%,
              rgba(0, 0, 0, 0.90) 22%,
              rgba(0, 0, 0, 0.98) 38%,
              rgba(0, 0, 0, 1) 100%
            );
          }

          /* Tablets, Landscape Phones, PCs, TVs & Projectors (>= 640px):
             Keep exact 21:9 proportions, cap height so browsing stays spacious,
             and feather BOTH the top AND left/right edges into the app background! */
          @media (min-width: 640px) {
            .rabtv-holiday-banner-frame {
              width: auto;
              max-width: min(100vw, 960px);
              -webkit-mask-image: linear-gradient(
                to right,
                rgba(0, 0, 0, 0) 0%,
                rgba(0, 0, 0, 0.92) 7%,
                rgba(0, 0, 0, 1) 14%,
                rgba(0, 0, 0, 1) 86%,
                rgba(0, 0, 0, 0.92) 93%,
                rgba(0, 0, 0, 0) 100%
              );
              mask-image: linear-gradient(
                to right,
                rgba(0, 0, 0, 0) 0%,
                rgba(0, 0, 0, 0.92) 7%,
                rgba(0, 0, 0, 1) 14%,
                rgba(0, 0, 0, 1) 86%,
                rgba(0, 0, 0, 0.92) 93%,
                rgba(0, 0, 0, 0) 100%
              );
            }

            .rabtv-holiday-banner-img {
              width: auto;
              height: clamp(112px, 22dvh, 235px);
              max-width: min(100vw, 960px);
              max-height: 26dvh;
              object-fit: contain;
              object-position: center bottom;
            }
          }

          /* Short Phone Landscape Guard (keeps banner sleek between Scores & Chat pills) */
          @media (min-width: 640px) and (max-height: 500px) {
            .rabtv-holiday-banner-img {
              height: clamp(92px, 31dvh, 138px);
              max-height: 33dvh;
            }
          }

          /* Large TVs, 4K Displays & Projectors (>= 1280px) */
          @media (min-width: 1280px) {
            .rabtv-holiday-banner-frame {
              max-width: min(92vw, 1140px);
            }

            .rabtv-holiday-banner-img {
              height: clamp(150px, 22dvh, 260px);
              max-width: min(92vw, 1140px);
              max-height: 25dvh;
            }
          }
        `}</style>

        <div className="rabtv-holiday-banner-frame">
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
              opacity: imageLoaded ? (isLowRam ? 0.88 : 0.93) : 0,
            }}
            className={`rabtv-holiday-banner-img ${maskClass}`}
          />
        </div>
      </div>
    );
  }
);

HolidayBannerOverlay.displayName = "HolidayBannerOverlay";

export default HolidayBannerOverlay;
