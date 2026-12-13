// src/components/details/DetailsSections.tsx
import React, { useRef, useState, memo } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import type { PosterAppearanceClasses } from "@/lib/settings";
import { getCachedArtworkSrcSync } from "@/lib/device-vault";
import {
  SHELF_ICON_PRESETS,
  SHELF_TEMPLATE_SUGGESTIONS,
  type CustomShelf,
} from "@/lib/custom-shelves";
import {
  type DetailsThemeTokens,
  type FranchiseShelfData,
  RABBIT_TV_PLAY_PRIMARY_URL,
  RABBIT_TV_ACTION_SECONDARY_URL,
  RABBIT_TV_DETAILS_PANEL_URL,
  RABBIT_TV_STAT_CARD_URL,
} from "./details-theme";

/**
 * Isolated uncontrolled form for creating a new custom shelf inside the picker
 * so Android WebView never flips typed characters.
 */
const CreateShelfInlineForm = memo(function CreateShelfInlineForm({
  activeTheme,
  onCreate,
}: {
  activeTheme: DetailsThemeTokens;
  onCreate: (name: string, icon: string) => { ok: boolean; error?: string };
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [selectedIcon, setSelectedIcon] = useState<string>("🎬");
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const rawName = inputRef.current?.value || "";
    const res = onCreate(rawName, selectedIcon);
    if (!res.ok) {
      setErrMsg(res.error || "Could not create shelf.");
      return;
    }
    setErrMsg(null);
    if (inputRef.current) {
      inputRef.current.value = "";
      inputRef.current.blur();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`rounded-2xl border p-3 space-y-2.5 ${activeTheme.subPanel}`}
    >
      <span
        className={`block text-[10px] font-extrabold uppercase tracking-wider ${activeTheme.subMutedText}`}
      >
        + Create New Custom Shelf
      </span>

      <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
        {SHELF_ICON_PRESETS.map((ic) => (
          <button
            key={ic}
            type="button"
            onClick={() => setSelectedIcon(ic)}
            className={`h-8 w-8 shrink-0 rounded-xl border text-sm flex items-center justify-center transition cursor-pointer ${
              selectedIcon === ic
                ? `${activeTheme.btnActive} scale-105`
                : activeTheme.btnSecondary
            }`}
            aria-label={`Choose ${ic} icon`}
          >
            {ic}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <input
          ref={inputRef}
          type="text"
          dir="ltr"
          maxLength={36}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="e.g. Halloween Marathon"
          style={{ direction: "ltr", unicodeBidi: "plaintext", textAlign: "left" }}
          className={`flex-1 min-w-0 h-10 rounded-xl border px-3 text-xs font-bold focus:outline-none focus:ring-2 ${activeTheme.selectBtn} ${activeTheme.ring}`}
        />
        <button
          type="submit"
          className={`rabtv-dtl-play-cta h-10 px-4 rounded-xl text-xs font-extrabold text-white shrink-0 transition hover:scale-[1.03] active:scale-95 cursor-pointer focus:outline-none focus:ring-2 ${activeTheme.ring}`}
        >
          <span
            className="rabtv-dtl-play-cta-art"
            aria-hidden="true"
            style={{ backgroundImage: `url(${RABBIT_TV_PLAY_PRIMARY_URL})` }}
          />
          <span className="rabtv-dtl-play-cta-scrim" aria-hidden="true" />
          <span className="rabtv-dtl-cta-content">Create &amp; Add</span>
        </button>
      </div>

      {errMsg && <p className="text-[11px] font-bold text-red-400">{errMsg}</p>}
    </form>
  );
});

export const DetailsCastSection = memo(function DetailsCastSection({
  castList,
  activeTheme,
  largeButtons,
  glowOff,
  reducedMotion,
}: {
  castList: any[];
  activeTheme: DetailsThemeTokens;
  largeButtons: boolean;
  glowOff: boolean;
  reducedMotion: boolean;
}) {
  const navigate = useNavigate();
  const castScrollRef = useRef<HTMLDivElement>(null);

  if (!castList.length) return null;

  const scrollCast = (direction: "left" | "right") => {
    if (castScrollRef.current) {
      castScrollRef.current.scrollBy({
        left: direction === "left" ? -320 : 320,
        behavior: reducedMotion ? "auto" : "smooth",
      });
    }
  };

  return (
    <div className="mt-1 pt-2 pb-1 w-full space-y-3.5">
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2.5">
          <span
            className={`w-1.5 h-5 rounded-full shrink-0 ${activeTheme.accentBar}`}
          />
          <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-widest text-white">
            Cast
          </h2>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => scrollCast("left")}
            className={`${
              largeButtons ? "w-9 h-9 text-sm" : "w-7 h-7 text-xs"
            } rounded-lg border flex items-center justify-center font-bold shadow-md transition cursor-pointer focus:outline-none focus:ring-2 ${activeTheme.btnSecondary} ${activeTheme.ring}`}
            aria-label="Scroll cast left"
          >
            ◀
          </button>
          <button
            type="button"
            onClick={() => scrollCast("right")}
            className={`${
              largeButtons ? "w-9 h-9 text-sm" : "w-7 h-7 text-xs"
            } rounded-lg border flex items-center justify-center font-bold shadow-md transition cursor-pointer focus:outline-none focus:ring-2 ${activeTheme.btnSecondary} ${activeTheme.ring}`}
            aria-label="Scroll cast right"
          >
            ▶
          </button>
        </div>
      </div>

      <div
        ref={castScrollRef}
        className="flex gap-3.5 sm:gap-5 overflow-x-auto pb-2 pt-1 px-1 pr-4 scrollbar-none scroll-smooth snap-x w-full"
      >
        {castList.slice(0, 15).map((actor: any) => (
          <button
            key={actor.id}
            type="button"
            onClick={() =>
              navigate({ to: "/search", search: { q: actor.name } })
            }
            className="group flex flex-col items-center text-center shrink-0 w-24 sm:w-28 snap-start cursor-pointer focus:outline-none"
            title={`Search titles starring ${actor.name}`}
          >
            <div
              className={`p-[2.5px] rounded-full bg-gradient-to-tr ${activeTheme.avatarRing} ${
                glowOff ? "shadow-md" : activeTheme.avatarGlow
              } transition-all duration-300 mb-2 group-hover:scale-105`}
            >
              <div
                className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden border-2 ${activeTheme.avatarFrame}`}
              >
                <img
                  src={
                    actor.profile_path
                      ? `https://image.tmdb.org/t/p/w200${actor.profile_path}`
                      : "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80"
                  }
                  alt={actor.name}
                  className="w-full h-full object-cover"
                  loading="lazy"
                  decoding="async"
                />
              </div>
            </div>
            <h3 className="text-[11px] sm:text-xs font-bold text-white line-clamp-2 leading-tight w-full px-0.5">
              {actor.name}
            </h3>
            <p
              className={`text-[10px] font-medium truncate w-full px-0.5 mt-0.5 ${activeTheme.subMutedText}`}
            >
              {actor.character || "Character"}
            </p>
          </button>
        ))}
      </div>
    </div>
  );
});

export const DetailsStatsGrid = memo(function DetailsStatsGrid({
  budget,
  productionCompanies,
  originalLanguageName,
  activeTheme,
}: {
  budget: string;
  productionCompanies: string;
  originalLanguageName: string;
  activeTheme: DetailsThemeTokens;
}) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-4 mt-1 w-full">
      <div className="rabtv-dtl-stat-card rounded-2xl text-left shadow-xl transition duration-300">
        <div
          className="rabtv-dtl-stat-card-bg"
          aria-hidden="true"
          style={{ backgroundImage: `url(${RABBIT_TV_STAT_CARD_URL})` }}
        />
        <div className="rabtv-dtl-stat-card-scrim" aria-hidden="true" />
        <div className="relative z-10 min-w-0">
          <span
            className={`block text-[10px] font-bold uppercase tracking-wider mb-1 ${activeTheme.subMutedText}`}
          >
            Budget
          </span>
          <span className="text-sm sm:text-lg font-black text-white truncate block drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
            {budget}
          </span>
        </div>
      </div>

      <div className="rabtv-dtl-stat-card rounded-2xl text-left shadow-xl transition duration-300 sm:order-3">
        <div
          className="rabtv-dtl-stat-card-bg"
          aria-hidden="true"
          style={{ backgroundImage: `url(${RABBIT_TV_STAT_CARD_URL})` }}
        />
        <div className="rabtv-dtl-stat-card-scrim" aria-hidden="true" />
        <div className="relative z-10 min-w-0">
          <span
            className={`block text-[10px] font-bold uppercase tracking-wider mb-1 ${activeTheme.subMutedText}`}
          >
            Language
          </span>
          <span className="text-sm sm:text-lg font-black text-white truncate block drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
            {originalLanguageName || "English"}
          </span>
        </div>
      </div>

      <div className="rabtv-dtl-stat-card col-span-2 sm:col-span-1 sm:order-2 rounded-2xl text-left shadow-xl transition duration-300">
        <div
          className="rabtv-dtl-stat-card-bg"
          aria-hidden="true"
          style={{ backgroundImage: `url(${RABBIT_TV_STAT_CARD_URL})` }}
        />
        <div className="rabtv-dtl-stat-card-scrim" aria-hidden="true" />
        <div className="relative z-10 min-w-0">
          <span
            className={`block text-[10px] font-bold uppercase tracking-wider mb-1 ${activeTheme.subMutedText}`}
          >
            Production
          </span>
          <span
            className="text-xs sm:text-sm font-black text-white leading-snug line-clamp-3 break-words block drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]"
            title={productionCompanies}
          >
            {productionCompanies}
          </span>
        </div>
      </div>
    </div>
  );
});

export const DetailsFranchiseShelf = memo(function DetailsFranchiseShelf({
  franchiseShelfData,
  posterWidth,
  posterAppearance,
  activeTheme,
  largeButtons,
  reducedMotion,
}: {
  franchiseShelfData: FranchiseShelfData | null;
  posterWidth: "w342" | "w500";
  posterAppearance: PosterAppearanceClasses;
  activeTheme: DetailsThemeTokens;
  largeButtons: boolean;
  reducedMotion: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);

  if (!franchiseShelfData) return null;

  const scrollShelf = (direction: "left" | "right") => {
    if (scrollRef.current) {
      scrollRef.current.scrollBy({
        left: direction === "left" ? -280 : 280,
        behavior: reducedMotion ? "auto" : "smooth",
      });
    }
  };

  return (
    <section
      data-tour="franchise-collection"
      className={`rabtv-dtl-panel mt-4 w-full rounded-3xl border ${activeTheme.surfacePanel}`}
    >
      <div
        className="rabtv-dtl-panel-bg"
        aria-hidden="true"
        style={{ backgroundImage: `url(${RABBIT_TV_DETAILS_PANEL_URL})` }}
      />
      <div className="rabtv-dtl-panel-scrim" aria-hidden="true" />
      <div className="relative z-10 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-1.5 h-6 rounded-full shrink-0 ${activeTheme.accentBar}`}
            />
            <div className="min-w-0">
              <span
                className={`block text-[10px] font-extrabold uppercase tracking-wider leading-snug ${activeTheme.subMutedText}`}
              >
                🎞️ Franchise Collection
              </span>
              <h3 className="text-base sm:text-xl font-black tracking-tight text-white truncate">
                {franchiseShelfData.name}
              </h3>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
            <span
              className={`rounded-full border px-3 py-1 text-[11px] sm:text-xs font-extrabold whitespace-nowrap ${
                franchiseShelfData.watchedCount === franchiseShelfData.totalCount
                  ? "bg-emerald-950/80 border-emerald-400/45 text-emerald-300"
                  : activeTheme.badge
              }`}
            >
              ✓ {franchiseShelfData.watchedCount} of {franchiseShelfData.totalCount} Watched
            </span>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => scrollShelf("left")}
                className={`${
                  largeButtons ? "w-8 h-8 text-xs" : "w-7 h-7 text-[11px]"
                } rounded-lg border flex items-center justify-center font-bold shadow cursor-pointer ${activeTheme.btnSecondary}`}
                aria-label="Scroll franchise left"
              >
                ◀
              </button>
              <button
                type="button"
                onClick={() => scrollShelf("right")}
                className={`${
                  largeButtons ? "w-8 h-8 text-xs" : "w-7 h-7 text-[11px]"
                } rounded-lg border flex items-center justify-center font-bold shadow cursor-pointer ${activeTheme.btnSecondary}`}
                aria-label="Scroll franchise right"
              >
                ▶
              </button>
            </div>
          </div>
        </div>

        {/* Franchise Completion Progress Bar */}
        <div
          className={`h-1.5 w-full rounded-full overflow-hidden border bg-black/60 ${activeTheme.dividerBorder}`}
        >
          <div
            className={`h-full transition-all duration-500 ${
              franchiseShelfData.watchedCount === franchiseShelfData.totalCount
                ? "bg-emerald-500"
                : activeTheme.playBtn
            }`}
            style={{
              width: `${Math.max(
                franchiseShelfData.watchedCount > 0 ? 8 : 0,
                franchiseShelfData.progressPct
              )}%`,
            }}
          />
        </div>

        {/* Chronological Franchise Movie Cards — clean snap scroll & right gutter so card #2 never chops off! */}
        <div
          ref={scrollRef}
          className="flex gap-3 sm:gap-4 overflow-x-auto pb-2 pt-1 pr-4 snap-x snap-mandatory scrollbar-none scroll-smooth"
        >
          {franchiseShelfData.parts.map((part) => {
            const remotePartPoster = part.posterPath
              ? `https://image.tmdb.org/t/p/${posterWidth}${part.posterPath}`
              : "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=900&q=80";
            const partPoster =
              getCachedArtworkSrcSync(remotePartPoster) || remotePartPoster;

            return (
              <Link
                key={part.id}
                to="/details"
                search={{ id: part.id, type: "movie" }}
                className={`group shrink-0 snap-start w-[136px] sm:w-40 flex flex-col overflow-hidden ${posterAppearance.radiusClass} border transition-all duration-300 hover:-translate-y-1 focus:outline-none focus:ring-2 ${
                  activeTheme.ring
                } ${
                  part.isCurrent
                    ? `${activeTheme.btnActive} ring-2 ring-white/40`
                    : activeTheme.statCard
                }`}
              >
                <div className="relative aspect-[2/3] w-full bg-black overflow-hidden">
                  <img
                    src={partPoster}
                    alt={part.title}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <span
                    className={`absolute top-2 left-2 rounded-lg border px-1.5 py-0.5 text-[9px] font-black backdrop-blur-md ${activeTheme.subtleBadge}`}
                  >
                    #{part.orderNumber}
                  </span>
                  {part.isWatched && (
                    <span className="absolute top-2 right-2 rounded-lg bg-emerald-600/95 border border-emerald-300/40 px-1.5 py-0.5 text-[9px] font-black text-white shadow">
                      ✓
                    </span>
                  )}
                  {part.isCurrent && (
                    <span
                      className={`absolute inset-x-1.5 bottom-1.5 rounded-lg py-0.5 text-center text-[9px] font-black uppercase tracking-wider ${activeTheme.playBtn}`}
                    >
                      Now Viewing
                    </span>
                  )}
                </div>

                <div className="p-2.5 text-left space-y-0.5">
                  <p className="text-xs font-bold text-white line-clamp-1">
                    {part.title}
                  </p>
                  <div
                    className={`flex items-center justify-between gap-1 text-[10px] font-semibold ${activeTheme.subMutedText}`}
                  >
                    <span className="tabular-nums">{part.year}</span>
                    {part.rating && (
                      <span className={`shrink-0 tabular-nums ${activeTheme.text}`}>
                        ★ {part.rating}
                      </span>
                    )}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
});

export const CustomShelfPickerModal = memo(function CustomShelfPickerModal({
  isOpen,
  onClose,
  title,
  customShelves,
  itemShelfIds,
  activeTheme,
  onToggleShelf,
  onCreateShelf,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  customShelves: CustomShelf[];
  itemShelfIds: string[];
  activeTheme: DetailsThemeTokens;
  onToggleShelf: (shelfId: string, shelfName: string) => void;
  onCreateShelf: (name: string, icon: string) => { ok: boolean; error?: string };
}) {
  if (!isOpen) return null;

  return (
    <div
      className="rabtv-vidsrc-protected fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`rabtv-dtl-panel w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-3xl border scrollbar-none ${activeTheme.surfacePanel}`}
      >
        <div
          className="rabtv-dtl-panel-bg"
          aria-hidden="true"
          style={{ backgroundImage: `url(${RABBIT_TV_DETAILS_PANEL_URL})` }}
        />
        <div className="rabtv-dtl-panel-scrim" aria-hidden="true" />
        <div className="relative z-10 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-black text-white truncate">
                📚 Save to Custom Shelf
              </h3>
              <p
                className={`text-[11px] font-medium truncate ${activeTheme.subMutedText}`}
              >
                {title}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className={`h-8 w-8 shrink-0 rounded-full border text-xs font-bold flex items-center justify-center cursor-pointer ${activeTheme.btnSecondary}`}
              aria-label="Close Custom Shelf Picker"
            >
              ✕
            </button>
          </div>

          {customShelves.length > 0 ? (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5 scrollbar-none">
              {customShelves.map((shelf) => {
                const isAdded = itemShelfIds.includes(shelf.id);
                return (
                  <button
                    key={shelf.id}
                    type="button"
                    onClick={() => onToggleShelf(shelf.id, shelf.name)}
                    className={`${
                      isAdded ? "rabtv-dtl-play-cta" : "rabtv-dtl-sec-cta"
                    } w-full flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-left text-white transition cursor-pointer focus:outline-none focus:ring-2 ${
                      activeTheme.ring
                    }`}
                  >
                    <span
                      className={
                        isAdded ? "rabtv-dtl-play-cta-art" : "rabtv-dtl-sec-cta-art"
                      }
                      aria-hidden="true"
                      style={{
                        backgroundImage: `url(${
                          isAdded
                            ? RABBIT_TV_PLAY_PRIMARY_URL
                            : RABBIT_TV_ACTION_SECONDARY_URL
                        })`,
                      }}
                    />
                    <span
                      className={
                        isAdded ? "rabtv-dtl-play-cta-scrim" : "rabtv-dtl-sec-cta-scrim"
                      }
                      aria-hidden="true"
                    />
                    <div className="relative z-10 flex items-center gap-2.5 min-w-0">
                      <span className="text-lg shrink-0">{shelf.icon}</span>
                      <div className="min-w-0">
                        <span className="block text-xs font-extrabold text-white truncate drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                          {shelf.name}
                        </span>
                        <span
                          className={`block text-[10px] ${activeTheme.subMutedText}`}
                        >
                          {shelf.items.length}{" "}
                          {shelf.items.length === 1 ? "title" : "titles"}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`relative z-10 shrink-0 rounded-lg border px-2.5 py-1 text-[10px] font-black uppercase ${
                        isAdded
                          ? "bg-emerald-950/85 border-emerald-400/45 text-emerald-300"
                          : activeTheme.subtleBadge
                      }`}
                    >
                      {isAdded ? "✓ Added" : "+ Add"}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div
              className={`rounded-2xl border p-3.5 text-center space-y-2.5 ${activeTheme.subPanel}`}
            >
              <p className={`text-xs font-semibold ${activeTheme.mutedText}`}>
                No custom shelves yet! Tap a quick starter below or make your own:
              </p>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {SHELF_TEMPLATE_SUGGESTIONS.map((tpl) => (
                  <button
                    key={tpl.name}
                    type="button"
                    onClick={() => onCreateShelf(tpl.name, tpl.icon)}
                    className={`rounded-full border px-3 py-1 text-[11px] font-bold transition cursor-pointer hover:scale-105 ${activeTheme.btnSecondary}`}
                  >
                    {tpl.icon} {tpl.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <CreateShelfInlineForm
            activeTheme={activeTheme}
            onCreate={onCreateShelf}
          />
        </div>
      </div>
    </div>
  );
});
