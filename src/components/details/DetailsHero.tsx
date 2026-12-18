// src/components/details/DetailsHero.tsx
import React, { memo } from "react";
import { Link } from "@tanstack/react-router";
import { evictBrokenLocalArtwork } from "@/lib/device-vault";
import { buildStreamStatusKey } from "@/lib/stream-status";
import { CoverArtStatusTint } from "@/components/StreamStatusOverlay";
import {
  type DetailsThemeTokens,
  RABBIT_TV_BUTTON_WRAPPER_URL,
  RABBIT_TV_HOME_BTN_URL,
  RABBIT_TV_ACTION_SECONDARY_URL,
  RABBIT_TV_TRAILER_BADGE_URL,
} from "./details-theme";

export const DetailsTopUtilityBar = memo(function DetailsTopUtilityBar({
  imdbLink,
  activeTheme,
}: {
  imdbLink: string;
  activeTheme: DetailsThemeTokens;
}) {
  return (
    <div className="rabtv-page-top-bar mb-4">
      <div className="rabtv-dual-wrapper rabtv-dtl-action-plate">
        <div
          className="rabtv-art-bg"
          aria-hidden="true"
          style={{
            backgroundImage: `url(${RABBIT_TV_BUTTON_WRAPPER_URL})`,
          }}
        />
        <Link
          to="/"
          data-tour="back-to-home"
          aria-label="Back to Home"
          title="Back to Home"
          className={`rabtv-wrap-pill-btn rabtv-dtl-sec-cta font-extrabold text-white transition hover:scale-[1.03] active:scale-95 focus:outline-none focus:ring-2 ${activeTheme.ring}`}
        >
          <span
            className="rabtv-dtl-sec-cta-art"
            aria-hidden="true"
            style={{ backgroundImage: `url(${RABBIT_TV_HOME_BTN_URL})` }}
          />
          <span className="rabtv-dtl-sec-cta-scrim" aria-hidden="true" />
          <span className="rabtv-dtl-cta-content truncate">← Back to Home</span>
        </Link>

        <a
          href={imdbLink}
          target="_blank"
          rel="noopener noreferrer"
          data-tour="imdb-link"
          className={`rabtv-wrap-pill-btn rabtv-dtl-sec-cta font-extrabold text-white transition hover:scale-[1.03] active:scale-95 focus:outline-none focus:ring-2 ${activeTheme.ring}`}
          title="View Official IMDb Listing"
        >
          <span
            className="rabtv-dtl-sec-cta-art"
            aria-hidden="true"
            style={{ backgroundImage: `url(${RABBIT_TV_ACTION_SECONDARY_URL})` }}
          />
          <span className="rabtv-dtl-sec-cta-scrim" aria-hidden="true" />
          <span className="rabtv-dtl-cta-content truncate">⭐ IMDb ↗</span>
        </a>
      </div>
    </div>
  );
});

export const DetailsHeroCard = memo(function DetailsHeroCard({
  mediaId,
  inferredMediaType,
  title,
  poster,
  remotePoster,
  backdropUrl,
  remoteBackdrop,
  rating,
  releaseYear,
  originalLanguageName,
  isBrokenFallback,
  mediaStatusBadge,
  heroPosterRadius,
  glowOff,
  reducedMotion,
  activeTheme,
  isFlipped,
  trailerKey,
  trailerLoaded = false,
  onSetFlipped,
}: {
  mediaId: string;
  inferredMediaType: "movie" | "tv";
  title: string;
  poster: string;
  remotePoster: string;
  backdropUrl: string | null;
  remoteBackdrop: string | null;
  rating: string;
  releaseYear: string;
  originalLanguageName: string;
  isBrokenFallback: boolean;
  mediaStatusBadge: React.ReactNode;
  heroPosterRadius: string;
  glowOff: boolean;
  reducedMotion: boolean;
  activeTheme: DetailsThemeTokens;
  isFlipped: boolean;
  trailerKey: string | null;
  trailerLoaded?: boolean;
  onSetFlipped: (flipped: boolean) => void;
}) {
  return (
    <div
      data-tour="card-flip"
      className="rabtv-dtl-hero-stage rabtv-flip-scene select-none"
      onClick={() => !isFlipped && onSetFlipped(true)}
    >
      <div
        className={`rabtv-flip-card ${
          isFlipped ? "rabtv-flip-card--flipped" : ""
        } ${heroPosterRadius}`}
      >
        {/* Front Face: Cover Art & Metadata (Zero backdrop-blur inside preserve-3d so Blink never bleeds through!) */}
        <div
          aria-hidden={isFlipped}
          className={`rabtv-flip-face rabtv-flip-face--front ${heroPosterRadius} border bg-black cursor-pointer ${
            glowOff ? "shadow-2xl" : activeTheme.posterShadow
          }`}
        >
          <img
            src={backdropUrl || poster}
            alt={title}
            decoding="async"
            onError={(e) => {
              const imgEl = e.currentTarget;
              const fb = remoteBackdrop || remotePoster;
              if (imgEl.src !== fb) {
                evictBrokenLocalArtwork(fb);
                imgEl.src = fb;
              }
            }}
            className="hidden sm:block rabtv-dtl-hero-cover-img"
          />
          <img
            src={poster}
            alt={title}
            decoding="async"
            onError={(e) => {
              const imgEl = e.currentTarget;
              if (imgEl.src !== remotePoster) {
                evictBrokenLocalArtwork(remotePoster);
                imgEl.src = remotePoster;
              }
            }}
            className="block sm:hidden rabtv-dtl-hero-cover-img"
          />
          <CoverArtStatusTint
            mediaKey={buildStreamStatusKey({
              mediaKind: inferredMediaType,
              id: mediaId,
            })}
            isBrokenFallback={isBrokenFallback}
            showPill={true}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/18 to-transparent pointer-events-none" />
          {mediaStatusBadge}

          {/* Clean Bottom Overlay Bar */}
          <div className="absolute inset-x-3 bottom-3 z-20 flex items-end justify-between gap-2 pointer-events-none">
            <div
              className={`inline-flex items-center flex-wrap gap-1.5 rounded-full bg-black/88 border px-3 py-1.5 text-[10px] sm:text-[11px] font-bold shadow-xl min-w-0 max-w-[calc(100%-90px)] sm:max-w-[75%] ${activeTheme.subtleBadge}`}
            >
              {rating !== "N/A" && (
                <>
                  <span className={`font-extrabold whitespace-nowrap ${activeTheme.text}`}>
                    ★ {rating}
                  </span>
                  <span className="opacity-30">|</span>
                </>
              )}
              {releaseYear && (
                <>
                  <span className="whitespace-nowrap">{releaseYear}</span>
                  <span className="opacity-30">|</span>
                </>
              )}
              <span className="truncate max-w-[68px] sm:max-w-none">
                {originalLanguageName || "English"}
              </span>
              <span className="opacity-30">|</span>
              <span className="uppercase tracking-wider text-white whitespace-nowrap">
                {inferredMediaType}
              </span>
            </div>

            <button
              type="button"
              data-tour="details-trailer"
              onClick={(e) => {
                e.stopPropagation();
                onSetFlipped(true);
              }}
              className={`pointer-events-auto rabtv-dtl-trailer-badge group flex flex-col items-center justify-center gap-1 px-2 py-2 text-white transition-transform duration-300 hover:scale-105 active:scale-95 focus:outline-none focus:ring-2 shrink-0 ${
                activeTheme.ring
              } ${reducedMotion ? "" : "animate-heartbeat-slow"}`}
            >
              <span
                className="rabtv-dtl-trailer-badge-bg"
                aria-hidden="true"
                style={{ backgroundImage: `url(${RABBIT_TV_TRAILER_BADGE_URL})` }}
              />
              <span className="rabtv-dtl-trailer-badge-scrim" aria-hidden="true" />
              <span
                className={`relative z-10 flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-full border text-[10px] group-hover:scale-110 transition-transform shadow-md ${activeTheme.trailerPlayDot}`}
              >
                ▶
              </span>
              <span className="relative z-10 text-[9px] sm:text-[10px] font-extrabold leading-tight text-center drop-shadow-[0_1px_4px_rgba(0,0,0,0.96)]">
                Click for
                <br />
                Trailer
              </span>
            </button>
          </div>
        </div>

        {/* Back Face: Dedicated Clean Solid Cinema Trailer Stage (Zero Front Bleed, Never Reversed!) */}
        <div
          aria-hidden={!isFlipped}
          onClick={(e) => e.stopPropagation()}
          className={`rabtv-flip-face rabtv-flip-face--back ${heroPosterRadius} flex flex-col border ${activeTheme.border}/55 bg-[#06060a] shadow-2xl`}
        >
          <div
            className={`relative z-10 flex items-center justify-between gap-2.5 px-3.5 py-2.5 border-b bg-[#0c0c12] shrink-0 ${activeTheme.dividerBorder}`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`inline-flex h-2 w-2 rounded-full shrink-0 ${activeTheme.accentBar}`}
                aria-hidden="true"
              />
              <span className={`text-xs sm:text-sm font-black truncate ${activeTheme.text}`}>
                🎬 Official Trailer — {title}
              </span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSetFlipped(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 shrink-0 text-[11px] font-extrabold border hover:scale-105 active:scale-95 transition cursor-pointer shadow-md ${activeTheme.btnSecondary}`}
              title="Close Trailer & Return to Cover"
              aria-label="Close Trailer"
            >
              <span>✕</span>
              <span className="hidden sm:inline">Back to Cover</span>
            </button>
          </div>

          <div className="relative z-10 flex-1 w-full h-full flex items-center justify-center bg-black">
            {isFlipped && trailerKey ? (
              <iframe
                key={trailerKey}
                src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(
                  trailerKey
                )}?autoplay=1&controls=1&modestbranding=1&rel=0`}
                title={`${title} Official Trailer`}
                className="w-full h-full border-0 bg-black"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            ) : isFlipped && trailerLoaded ? (
              <div className="flex flex-col items-center justify-center p-6 text-center gap-3 max-w-sm">
                <span className="text-3xl">🎞️</span>
                <p className="text-sm font-black text-white">
                  No Official Trailer Available
                </p>
                <p className={`text-xs leading-relaxed ${activeTheme.subMutedText}`}>
                  TMDB does not have a YouTube trailer listed for &ldquo;{title}&rdquo; right now.
                </p>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSetFlipped(false);
                  }}
                  className={`rounded-xl border px-4 py-2 text-xs font-extrabold cursor-pointer transition ${activeTheme.btnSecondary}`}
                >
                  ← Return to Cover Art
                </button>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center p-4 text-center gap-2.5">
                <div
                  className={`w-8 h-8 rounded-full border-2 border-t-transparent ${activeTheme.border} animate-spin`}
                />
                <span className={`text-xs font-bold ${activeTheme.subMutedText}`}>
                  Loading official trailer...
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});