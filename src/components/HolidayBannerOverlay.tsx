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
 * Clean 100% full-width bottom seasonal & holiday mascot banner overlay.
 * - Spans 100% edge-to-edge across every device (portrait & landscape iPhones,
 *   Android phones, iPads, tablets, Google TVs, Fire Sticks, Rokus, projectors & iMacs).
 * - Zero blur, zero frosting, zero background boxes — just the crisp banner artwork
 *   with a smooth top-edge alpha fade so it blends seamlessly into the app.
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

    return (
      <div
        className={`rabtv-vidsrc-protected rabtv-hb-dock ${variantClass} fixed bottom-0 inset-x-0 z-[54] pointer-events-none select-none overflow-hidden flex items-end`}
        aria-hidden="true"
      >
        <style>{`
          .rabtv-hb-dock {
            width: 100%;
            left: 0;
            right: 0;
            bottom: 0;
            contain: layout paint;
          }

          /* =================================================================
             PORTRAIT (iPhones, Android Phones & Portrait iPads/Tablets):
             100% full width, natural 21:9 aspect ratio, smooth top alpha fade.
             ================================================================= */
          .rabtv-hb-img {
            display: block;
            width: 100%;
            height: auto;
            max-height: 30dvh;
            object-fit: cover;
            object-position: center bottom;
            flex-shrink: 0;
            transition: opacity 380ms ease;
          }

          /* Smooth vertical fade-to-transparent at top edge (no side fade, no frosting) */
          .rabtv-hb-dock--scenic {
            -webkit-mask-image: linear-gradient(
              to bottom,
              rgba(0, 0, 0, 0) 0%,
              rgba(0, 0, 0, 0) 14%,
              rgba(0, 0, 0, 0.30) 30%,
              rgba(0, 0, 0, 0.82) 48%,
              rgba(0, 0, 0, 0.98) 66%,
              rgba(0, 0, 0, 1) 100%
            );
            mask-image: linear-gradient(
              to bottom,
              rgba(0, 0, 0, 0) 0%,
              rgba(0, 0, 0, 0) 14%,
              rgba(0, 0, 0, 0.30) 30%,
              rgba(0, 0, 0, 0.82) 48%,
              rgba(0, 0, 0, 0.98) 66%,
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

          /* =================================================================
             LANDSCAPE (Landscape Phones, iPads, Google TVs, Fire Sticks,
             Rokus, Projectors, Desktops & iMacs):
             Strictly 100% full width edge-to-edge. Shifts the empty dark upper
             30% void out of frame so only the festive scene & mascots render,
             keeping a clean compact height that never blocks browsing.
             ================================================================= */
          @media (orientation: landscape) {
            .rabtv-hb-dock--scenic {
              --hb-h: clamp(140px, 28dvh, 260px);
              --hb-crop: 0.70;
              height: var(--hb-h);
              -webkit-mask-image: linear-gradient(
                to bottom,
                rgba(0, 0, 0, 0) 0%,
                rgba(0, 0, 0, 0.25) 14%,
                rgba(0, 0, 0, 0.82) 34%,
                rgba(0, 0, 0, 0.98) 56%,
                rgba(0, 0, 0, 1) 100%
              );
              mask-image: linear-gradient(
                to bottom,
                rgba(0, 0, 0, 0) 0%,
                rgba(0, 0, 0, 0.25) 14%,
                rgba(0, 0, 0, 0.82) 34%,
                rgba(0, 0, 0, 0.98) 56%,
                rgba(0, 0, 0, 1) 100%
              );
            }

            .rabtv-hb-dock--text {
              --hb-h: clamp(156px, 31dvh, 290px);
              --hb-crop: 0.92;
              height: var(--hb-h);
              -webkit-mask-image: linear-gradient(
                to bottom,
                rgba(0, 0, 0, 0) 0%,
                rgba(0, 0, 0, 0.55) 10%,
                rgba(0, 0, 0, 0.95) 24%,
                rgba(0, 0, 0, 1) 38%,
                rgba(0, 0, 0, 1) 100%
              );
              mask-image: linear-gradient(
                to bottom,
                rgba(0, 0, 0, 0) 0%,
                rgba(0, 0, 0, 0.55) 10%,
                rgba(0, 0, 0, 0.95) 24%,
                rgba(0, 0, 0, 1) 38%,
                rgba(0, 0, 0, 1) 100%
              );
            }

            .rabtv-hb-img {
              width: 100%;
              height: calc(var(--hb-h) / var(--hb-crop));
              max-height: none;
              object-fit: fill;
              object-position: center bottom;
            }
          }

          /* Short Landscape Phones (iPhone / Android Landscape: max-height <= 520px) */
          @media (orientation: landscape) and (max-height: 520px) {
            .rabtv-hb-dock--scenic {
              --hb-h: clamp(118px, 34dvh, 152px);
            }

            .rabtv-hb-dock--text {
              --hb-h: clamp(132px, 38dvh, 168px);
            }
          }

          /* Large TVs, 1080p/4K Google TV, Fire TV, Roku, Projectors & iMacs */
          @media (orientation: landscape) and (min-width: 1280px) and (min-height: 600px) {
            .rabtv-hb-dock--scenic {
              --hb-h: clamp(200px, 28dvh, 320px);
            }

            .rabtv-hb-dock--text {
              --hb-h: clamp(220px, 31dvh, 355px);
            }
          }
        `}</style>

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
    );
  }
);

HolidayBannerOverlay.displayName = "HolidayBannerOverlay";

export default HolidayBannerOverlay;