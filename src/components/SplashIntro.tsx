// src/components/SplashIntro.tsx
import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { getHardwareLimits, type AppTheme } from "@/lib/settings";
import {
  resolveActiveSplashSources,
  syncRemoteSplashIntros,
} from "@/lib/splash-intros";

// 1x1 transparent GIF prevents Android WebView from flashing a giant default play icon
const TRANSPARENT_POSTER =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

export interface SplashIntroProps {
  appTheme?: AppTheme;
  onFinish: () => void;
  /** Optional filename override used by Sidebar Preview button */
  previewSelection?: string;
}

const themeAccentMap: Record<
  AppTheme,
  { border: string; text: string; bg: string; glow: string }
> = {
  red: {
    border: "border-red-500/45 hover:border-red-400",
    text: "text-red-100 hover:text-white",
    bg: "bg-red-950/75 hover:bg-red-900/90",
    glow: "rgba(239, 68, 68, 0.16)",
  },
  midnight: {
    border: "border-blue-500/45 hover:border-sky-400",
    text: "text-sky-100 hover:text-white",
    bg: "bg-blue-950/75 hover:bg-blue-900/90",
    glow: "rgba(59, 130, 246, 0.16)",
  },
  emerald: {
    border: "border-emerald-500/45 hover:border-emerald-400",
    text: "text-emerald-100 hover:text-white",
    bg: "bg-emerald-950/75 hover:bg-emerald-900/90",
    glow: "rgba(16, 185, 129, 0.16)",
  },
  amber: {
    border: "border-amber-500/45 hover:border-amber-400",
    text: "text-amber-100 hover:text-white",
    bg: "bg-amber-950/75 hover:bg-amber-900/90",
    glow: "rgba(245, 158, 11, 0.16)",
  },
  cyan: {
    border: "border-cyan-500/45 hover:border-cyan-400",
    text: "text-cyan-100 hover:text-white",
    bg: "bg-cyan-950/75 hover:bg-cyan-900/90",
    glow: "rgba(6, 182, 212, 0.16)",
  },
  violet: {
    border: "border-violet-500/45 hover:border-violet-400",
    text: "text-violet-100 hover:text-white",
    bg: "bg-purple-950/75 hover:bg-purple-900/90",
    glow: "rgba(139, 92, 246, 0.16)",
  },
};

export const SplashIntro: React.FC<SplashIntroProps> = ({
  appTheme = "violet",
  onFinish,
  previewSelection,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const finishedRef = useRef(false);

  const isPreview = Boolean(previewSelection);
  const isLowRam = getHardwareLimits().effectiveMode === "low";
  const videoSources = useMemo(
    () => resolveActiveSplashSources(previewSelection),
    [previewSelection]
  );

  const [sourceIndex, setSourceIndex] = useState(0);
  const [isFadingOut, setIsFadingOut] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMutedFallback, setIsMutedFallback] = useState(false);

  const theme = themeAccentMap[appTheme] || themeAccentMap.violet;

  const completeSplash = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setIsFadingOut(true);
    window.setTimeout(() => {
      onFinish();
    }, 320);
  }, [onFinish]);

  // Dismiss native Capacitor SplashScreen immediately & refresh remote splash list
  useEffect(() => {
    if (typeof window === "undefined") return;
    const capPlugins = (
      window as unknown as {
        Capacitor?: { Plugins?: { SplashScreen?: { hide?: () => void } } };
      }
    ).Capacitor?.Plugins;
    if (capPlugins?.SplashScreen?.hide) {
      try {
        void capPlugins.SplashScreen.hide();
      } catch {
        // ignore if plugin is not configured
      }
    }
    void syncRemoteSplashIntros(false);
  }, []);

  // Skip cleanly if splash intro is turned Off
  useEffect(() => {
    if (videoSources.length === 0 && !finishedRef.current) {
      finishedRef.current = true;
      onFinish();
    }
  }, [videoSources.length, onFinish]);

  // Try playing with sound first; fallback to muted with "Tap for Sound" button
  useEffect(() => {
    const video = videoRef.current;
    if (!video || finishedRef.current || videoSources.length === 0) return;

    let cancelled = false;
    video.muted = false;
    video.volume = 1;

    const tryPlay = async () => {
      try {
        await video.play();
        if (!cancelled) {
          setIsMutedFallback(false);
          setIsPlaying(true);
        }
      } catch {
        if (cancelled || finishedRef.current) return;
        try {
          video.muted = true;
          setIsMutedFallback(true);
          await video.play();
          if (!cancelled) setIsPlaying(true);
        } catch {
          if (!cancelled) {
            setSourceIndex((prev) => {
              if (prev < videoSources.length - 1) return prev + 1;
              completeSplash();
              return prev;
            });
          }
        }
      }
    };

    void tryPlay();
    return () => {
      cancelled = true;
    };
  }, [sourceIndex, completeSplash, videoSources.length]);

  // Safety stall timeout: never trap offline users on a black screen
  useEffect(() => {
    if (isPlaying || videoSources.length === 0) return;
    const stallTimer = window.setTimeout(() => {
      if (!finishedRef.current && !isPlaying) completeSplash();
    }, 5500);
    return () => window.clearTimeout(stallTimer);
  }, [isPlaying, completeSplash, videoSources.length]);

  // Hard max duration guard in case an older TV WebView misses onEnded
  useEffect(() => {
    if (videoSources.length === 0) return;
    const maxTimer = window.setTimeout(() => {
      completeSplash();
    }, 13500);
    return () => window.clearTimeout(maxTimer);
  }, [completeSplash, videoSources.length]);

  // TV Remote / Keyboard skip support (capture phase so Escape closes ONLY the preview and leaves Sidebar open)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" ||
        e.key === "Backspace" ||
        e.key === "Enter" ||
        e.key === " "
      ) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        completeSplash();
      }
    };
    window.addEventListener("keydown", handleKeyDown, { capture: true });
    return () =>
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
  }, [completeSplash]);

  if (videoSources.length === 0) return null;

  const handleVideoError = () => {
    setSourceIndex((prev) => {
      if (prev < videoSources.length - 1) return prev + 1;
      completeSplash();
      return prev;
    });
  };

  const handleUnmute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    video.volume = 1;
    setIsMutedFallback(false);
    void video.play().catch(() => {});
  };

  const pillBlur = isLowRam ? "" : "backdrop-blur-md";

  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        if (isPreview) completeSplash();
      }}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      style={{ zIndex: isPreview ? 100100 : 100000 }}
      className={`rabtv-vidsrc-protected rabtv-splash-root fixed inset-0 ${
        isPreview ? "z-[100100]" : "z-[100000]"
      } bg-black overflow-hidden select-none transition-opacity duration-[320ms] ${
        isFadingOut ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
      role="presentation"
      aria-label="RABBiT TV Intro Animation"
    >
      <style>{`
        .rabtv-splash-root {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          width: 100vw;
          height: 100vh;
          height: 100dvh;
          min-height: 100dvh;
          margin: 0;
          padding: 0;
          overflow: hidden;
        }
        .rabtv-splash-video {
          position: absolute;
          top: 0;
          left: 0;
          width: 100% !important;
          height: 100% !important;
          max-width: none !important;
          max-height: none !important;
          object-fit: fill !important;
          display: block;
        }
        .rabtv-splash-video::-webkit-media-controls,
        .rabtv-splash-video::-webkit-media-controls-start-playback-button {
          display: none !important;
          -webkit-appearance: none !important;
        }
      `}</style>

      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(circle at center, ${theme.glow} 0%, rgba(0, 0, 0, 0.96) 72%)`,
        }}
      />

      <video
        ref={videoRef}
        key={videoSources[sourceIndex]}
        src={videoSources[sourceIndex]}
        poster={TRANSPARENT_POSTER}
        autoPlay
        playsInline
        preload="auto"
        controls={false}
        onPlaying={() => setIsPlaying(true)}
        onEnded={completeSplash}
        onError={handleVideoError}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "fill",
        }}
        className="rabtv-splash-video z-10 bg-black"
      />

      <div className="absolute bottom-6 sm:bottom-8 inset-x-4 sm:inset-x-6 z-20 flex items-center justify-between gap-3 pointer-events-none">
        <div>
          {isMutedFallback && isPlaying && (
            <button
              type="button"
              onClick={handleUnmute}
              className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-full border ${pillBlur} px-3.5 py-2 text-xs font-extrabold shadow-xl transition active:scale-95 cursor-pointer ${theme.bg} ${theme.border} ${theme.text}`}
            >
              <span>🔇 Tap for Sound</span>
            </button>
          )}
        </div>
        {isPreview && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              completeSplash();
            }}
            className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-full border ${pillBlur} px-3.5 py-2 text-xs font-extrabold shadow-xl transition active:scale-95 cursor-pointer ${theme.bg} ${theme.border} ${theme.text}`}
          >
            <span>✕ Close Preview</span>
          </button>
        )}
      </div>
    </div>
  );
};

export default SplashIntro;