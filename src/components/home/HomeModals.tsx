// src/components/home/HomeModals.tsx
import React, { useCallback, useEffect, useRef, useState, memo } from "react";
import { createPortal } from "react-dom";
import { Link } from "@tanstack/react-router";
import type { MediaItem } from "@/lib/tmdb-scraper";
import {
  type AppTheme,
  getUiClickSounds,
  playSoftUiClick,
} from "@/lib/settings";
import { isTitleDisliked } from "@/lib/watch-history";
import { isTitleBroken } from "@/lib/broken-links";
import { bgAudio } from "@/lib/background-audio";
import { syncBackgroundRadioState } from "@/lib/background-keepalive";
import { triggerOpenUserChat } from "@/lib/user-chat-service";
import {
  MOVIE_NIGHT_VIBES,
  IMG_IDX_BROWSE_SHEET,
  MY_LIST_STORAGE_KEY,
  TMDB_API_KEY,
  TMDB_BASE_URL,
  toggleItemInStorageList,
  type QuickPreviewDetails,
  type IndexThemeStyles,
} from "./home-constants";
import { getDetailsSearch, getHeroBackdropUrl } from "./MediaCard";

const tapClick = () => {
  if (getUiClickSounds()) playSoftUiClick();
};

/* ============================================================================
 * MODAL 1: 🍿 MOVIE NIGHT CURATED LINEUP PLANNER
 * ========================================================================== */
export const MovieNightModal = memo(function MovieNightModal({
  isOpen,
  onClose,
  appTheme,
  themeStyles,
  isLowRam,
  userAge,
  items,
  watchedIdSet,
  myListIdSet,
  chatVisible,
  onQuickToggleList,
  onReloadLists,
  flashToast,
}: {
  isOpen: boolean;
  onClose: () => void;
  appTheme: AppTheme;
  themeStyles: IndexThemeStyles;
  isLowRam: boolean;
  userAge: number;
  items: MediaItem[];
  watchedIdSet: Set<string>;
  myListIdSet: Set<string>;
  chatVisible: boolean;
  onQuickToggleList: (item: MediaItem) => void;
  onReloadLists: () => void;
  flashToast: (msg: string) => void;
}) {
  const [mnVibe, setMnVibe] = useState<string>("action");
  const [mnRuntime, setMnRuntime] = useState<"any" | "short" | "standard" | "epic">("any");
  const [mnEra, setMnEra] = useState<"any" | "2020s" | "2010s" | "classic">("any");
  const [mnMinRating, setMnMinRating] = useState<"6.0" | "7.0" | "7.5">("7.0");
  const [mnLineup, setMnLineup] = useState<MediaItem[]>([]);
  const [mnLoading, setMnLoading] = useState(false);

  const rollMovieNightLineup = useCallback(
    async (
      vibeId = mnVibe,
      runtime = mnRuntime,
      era = mnEra,
      minRating = mnMinRating
    ) => {
      setMnLoading(true);
      const vibe = MOVIE_NIGHT_VIBES.find((v) => v.id === vibeId) || MOVIE_NIGHT_VIBES[0];

      try {
        if (!TMDB_API_KEY) {
          const fallback = items
            .filter((x) => !isTitleDisliked(x.id) && !isTitleBroken(x.id))
            .sort(() => Math.random() - 0.5)
            .slice(0, 3);
          setMnLineup(fallback);
          return;
        }

        const randPage = Math.floor(Math.random() * 4) + 1;
        const qs = new URLSearchParams({
          api_key: TMDB_API_KEY,
          language: "en-US",
          include_adult: "false",
          sort_by: "popularity.desc",
          "vote_average.gte": minRating,
          "vote_count.gte": "120",
          page: String(randPage),
        });
        if (vibe.genres) qs.set("with_genres", vibe.genres);
        if (runtime === "short") qs.set("with_runtime.lte", "100");
        else if (runtime === "standard") {
          qs.set("with_runtime.gte", "95");
          qs.set("with_runtime.lte", "130");
        } else if (runtime === "epic") qs.set("with_runtime.gte", "130");

        if (era === "2020s") qs.set("primary_release_date.gte", "2020-01-01");
        else if (era === "2010s") {
          qs.set("primary_release_date.gte", "2010-01-01");
          qs.set("primary_release_date.lte", "2019-12-31");
        } else if (era === "classic") {
          qs.set("primary_release_date.gte", "1975-01-01");
          qs.set("primary_release_date.lte", "2005-12-31");
        }
        if (userAge < 13) {
          qs.set("certification_country", "US");
          qs.set("certification.lte", "PG");
        }

        const res = await fetch(`${TMDB_BASE_URL}discover/movie?${qs.toString()}`);
        const data = await res.json();
        const raw: any[] = Array.isArray(data?.results) ? data.results : [];
        const cleanPool: MediaItem[] = [];

        for (const r of raw) {
          if (!r?.id || !r?.poster_path || !r?.title) continue;
          const sid = String(r.id);
          if (
            watchedIdSet.has(sid) ||
            isTitleDisliked(sid) ||
            isTitleDisliked(`movie-${sid}`) ||
            isTitleBroken(sid) ||
            isTitleBroken(`movie-${sid}`)
          ) {
            continue;
          }
          cleanPool.push({
            id: `movie-${sid}`,
            title: String(r.title),
            description: String(r.overview || ""),
            image: `https://image.tmdb.org/t/p/w500${r.poster_path}`,
            backdrop: r.backdrop_path
              ? `https://image.tmdb.org/t/p/w1280${r.backdrop_path}`
              : undefined,
            href: `/details?id=${sid}&type=movie`,
            genre: vibe.label,
            year: String(r.release_date || "").slice(0, 4),
            rating: r.vote_average ? Number(r.vote_average).toFixed(1) : undefined,
            mediaType: "movie",
            releaseDate: r.release_date,
          } as MediaItem);
        }

        const safeFallback = items
          .filter((x) => !isTitleDisliked(x.id) && !isTitleBroken(x.id))
          .slice(0, 3);
        const shuffled = cleanPool.sort(() => Math.random() - 0.5).slice(0, 3);
        setMnLineup(shuffled.length > 0 ? shuffled : safeFallback);
      } catch {
        setMnLineup(
          items
            .filter((x) => !isTitleDisliked(x.id) && !isTitleBroken(x.id))
            .slice(0, 3)
        );
      } finally {
        setMnLoading(false);
      }
    },
    [mnVibe, mnRuntime, mnEra, mnMinRating, items, userAge, watchedIdSet]
  );

  useEffect(() => {
    if (isOpen && mnLineup.length === 0) {
      void rollMovieNightLineup();
    }
  }, [isOpen, mnLineup.length, rollMovieNightLineup]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  return (
    <>
  {isOpen &&
    typeof document !== "undefined" &&
    createPortal(
      <div
        data-theme={appTheme}
        style={{ zIndex: 2147483644 }}
        className="rabtv-vidsrc-protected fixed inset-0 bg-black/85 flex items-center justify-center p-2.5 sm:p-5 overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label="Movie Night Planner"
        onClick={() => onClose()}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className={`rabtv-idx-modal w-full max-w-4xl max-h-[92dvh] rounded-3xl ${
            isLowRam ? "p-4" : "p-4 sm:p-6"
          } flex flex-col gap-4 text-white`}
        >
          {!isLowRam && (
            <>
              <div
                className="rabtv-idx-plate-art"
                aria-hidden="true"
                style={{ backgroundImage: `url(${IMG_IDX_BROWSE_SHEET})` }}
              />
              <div className="rabtv-idx-modal-scrim" aria-hidden="true" />
            </>
          )}

          {/* Header */}
          <div className="relative z-10 flex items-center justify-between gap-2 pb-2 border-b border-white/15 shrink-0">
            <div>
              <h2 className="text-base sm:text-xl font-black text-white">
                🍿 Movie Night Planner
              </h2>
              <p className="text-[11px] text-zinc-300">
                Pick your vibe, runtime &amp; era — we&apos;ll build a fresh 3-movie lineup you haven&apos;t watched yet.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onClose()}
              aria-label="Close Movie Night Planner"
              className="h-9 w-9 rounded-xl border border-white/20 bg-black/80 hover:bg-white/15 text-xs font-black text-white cursor-pointer"
            >
              ✕
            </button>
          </div>

          <div className="relative z-10 flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
            {/* Vibe Selector */}
            <div className="space-y-1.5">
              <p className="text-[10.5px] font-black uppercase tracking-widest" style={{ color: "var(--idx-text-accent)" }}>
                1. Choose Tonight&apos;s Vibe
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {MOVIE_NIGHT_VIBES.map((v) => {
                  const sel = mnVibe === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        setMnVibe(v.id);
                        void rollMovieNightLineup(v.id, mnRuntime, mnEra, mnMinRating);
                      }}
                      className={`rounded-xl border px-3 py-2 text-left text-xs font-black cursor-pointer transition ${
                        sel
                          ? `${themeStyles.btnActive} border-transparent`
                          : "bg-black/70 border-white/15 text-zinc-200 hover:border-white/40"
                      }`}
                    >
                      <span className="mr-1.5">{v.icon}</span>
                      <span>{v.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Runtime, Era & Min Rating Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="rounded-xl border border-white/15 bg-black/70 p-2.5 space-y-1">
                <span className="text-[10px] font-black uppercase text-zinc-400">Runtime</span>
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      ["any", "Any"],
                      ["short", "<100m"],
                      ["standard", "1.5–2h"],
                      ["epic", "2h+"],
                    ] as const
                  ).map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setMnRuntime(id);
                        void rollMovieNightLineup(mnVibe, id, mnEra, mnMinRating);
                      }}
                      className={`rounded-lg px-2 py-1 text-[10.5px] font-extrabold cursor-pointer ${
                        mnRuntime === id ? themeStyles.btnActive : "bg-white/10 text-zinc-300"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-white/15 bg-black/70 p-2.5 space-y-1">
                <span className="text-[10px] font-black uppercase text-zinc-400">Era</span>
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      ["any", "Any"],
                      ["2020s", "2020s"],
                      ["2010s", "2010s"],
                      ["classic", "Classic"],
                    ] as const
                  ).map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setMnEra(id);
                        void rollMovieNightLineup(mnVibe, mnRuntime, id, mnMinRating);
                      }}
                      className={`rounded-lg px-2 py-1 text-[10.5px] font-extrabold cursor-pointer ${
                        mnEra === id ? themeStyles.btnActive : "bg-white/10 text-zinc-300"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-white/15 bg-black/70 p-2.5 space-y-1">
                <span className="text-[10px] font-black uppercase text-zinc-400">Min Rating</span>
                <div className="flex flex-wrap gap-1">
                  {(["6.0", "7.0", "7.5"] as const).map((rt) => (
                    <button
                      key={rt}
                      type="button"
                      onClick={() => {
                        setMnMinRating(rt);
                        void rollMovieNightLineup(mnVibe, mnRuntime, mnEra, rt);
                      }}
                      className={`rounded-lg px-2.5 py-1 text-[10.5px] font-extrabold cursor-pointer ${
                        mnMinRating === rt ? themeStyles.btnActive : "bg-white/10 text-zinc-300"
                      }`}
                    >
                      ⭐ {rt}+
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Generated 3-Title Lineup */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-[10.5px] font-black uppercase tracking-widest" style={{ color: "var(--idx-text-accent)" }}>
                  2. Tonight&apos;s Triple-Feature Lineup
                </p>
                <button
                  type="button"
                  disabled={mnLoading}
                  onClick={() => void rollMovieNightLineup()}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-black text-white cursor-pointer disabled:opacity-50 ${themeStyles.btnActive}`}
                >
                  {mnLoading ? "🎲 Building Lineup..." : "🎲 Re-Roll Lineup"}
                </button>
              </div>

              {mnLoading ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-64 rounded-2xl bg-black/60 border border-white/10 animate-pulse" />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {mnLineup.map((pick, idx) => {
                    const slotLabel =
                      idx === 0 ? "🏆 Main Feature" : idx === 1 ? "🍿 Co-Feature" : "✨ Wildcard";
                    return (
                      <div
                        key={pick.id}
                        className="rounded-2xl border border-white/15 bg-black/80 overflow-hidden flex flex-col justify-between"
                      >
                        <div className="relative h-44 bg-black overflow-hidden">
                          <img
                            src={getHeroBackdropUrl(pick)}
                            alt={pick.title}
                            className="h-full w-full object-cover object-center"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/30 to-transparent" />
                          <span className="absolute top-2 left-2 rounded-full bg-black/80 border border-white/20 px-2.5 py-0.5 text-[9.5px] font-black text-amber-200">
                            {slotLabel}
                          </span>
                          {pick.rating && (
                            <span className="absolute top-2 right-2 rounded-full bg-black/80 px-2 py-0.5 text-[10px] font-black text-yellow-300">
                              ⭐ {pick.rating}
                            </span>
                          )}
                          <div className="absolute inset-x-2.5 bottom-2 text-left">
                            <p className="text-sm font-black text-white truncate">{pick.title}</p>
                            <p className="text-[10px] text-zinc-300">{pick.year}</p>
                          </div>
                        </div>

                        <div className="p-2.5 space-y-2 text-left">
                          <p className="text-[11px] text-zinc-300 line-clamp-2">
                            {pick.description || "Curated for your Movie Night!"}
                          </p>
                          <div className="flex items-center gap-1.5">
                            <Link
                              to="/details"
                              search={getDetailsSearch(pick)}
                              onClick={() => onClose()}
                              className={`flex-1 rounded-xl py-2 text-center text-[11px] font-black text-white ${themeStyles.btnActive}`}
                            >
                              ▶ Watch
                            </Link>
                            <button
                              type="button"
                              onClick={() => onQuickToggleList(pick)}
                              className="rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 px-2.5 py-2 text-[11px] font-black text-white cursor-pointer"
                              title="Save to Watch Later"
                            >
                              🔖
                            </button>
                            {chatVisible && (
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  triggerOpenUserChat({ initialTab: "chats" });
                                  flashToast(`💬 Open Messenger to invite a friend to "${pick.title}"!`);
                                }}
                                className="rounded-xl border border-cyan-400/40 bg-cyan-950/60 hover:bg-cyan-800/70 px-2.5 py-2 text-[11px] font-black text-cyan-200 cursor-pointer"
                                title="Invite a Watch Buddy in Messenger"
                              >
                                💬
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Footer Actions */}
          {mnLineup.length > 0 && (
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/15 shrink-0">
              <button
                type="button"
                onClick={() => {
                  for (const m of mnLineup) {
                    if (!myListIdSet.has(String(m.id).replace(/^(movie|tv)-/i, ""))) {
                      toggleItemInStorageList(MY_LIST_STORAGE_KEY, m);
                    }
                  }
                  onReloadLists();
                  flashToast("🍿 Saved entire 3-movie lineup to Watch Later!");
                }}
                className="rounded-xl border border-emerald-400/50 bg-emerald-950/70 hover:bg-emerald-800/70 px-4 py-2 text-xs font-black text-emerald-100 cursor-pointer"
              >
                🔖 Save All 3 to Watch Later
              </button>
              <button
                type="button"
                onClick={() => onClose()}
                className="rounded-xl border border-white/20 bg-black/75 px-4 py-2 text-xs font-black text-zinc-200 cursor-pointer"
              >
                Done
              </button>
            </div>
          )}
        </div>
      </div>,
      document.body
    )}
    </>
  );
});

/* ============================================================================
 * MODAL 2: 🎲 SURPRISE ME ROULETTE
 * ========================================================================== */
export const SurpriseMeModal = memo(function SurpriseMeModal({
  isOpen,
  onClose,
  appTheme,
  themeStyles,
  isLowRam,
  reducedMotion,
  userAge,
  items,
  watchedIdSet,
  onQuickToggleList,
}: {
  isOpen: boolean;
  onClose: () => void;
  appTheme: AppTheme;
  themeStyles: IndexThemeStyles;
  isLowRam: boolean;
  reducedMotion: boolean;
  userAge: number;
  items: MediaItem[];
  watchedIdSet: Set<string>;
  onQuickToggleList: (item: MediaItem) => void;
}) {
  const [surpriseSpinning, setSurpriseSpinning] = useState(false);
  const [surprisePick, setSurprisePick] = useState<MediaItem | null>(null);
  const [surpriseType, setSurpriseType] = useState<"any" | "movie" | "tv">("any");

  const spinSurpriseMe = useCallback(
    async (kind: "any" | "movie" | "tv" = surpriseType) => {
      tapClick();
      setSurpriseSpinning(true);

      try {
        const pool: MediaItem[] = [];

        if (TMDB_API_KEY) {
          const targetKind =
            kind === "any" ? (Math.random() > 0.35 ? "movie" : "tv") : kind;
          const randPage = Math.floor(Math.random() * 8) + 1;
          const qs = new URLSearchParams({
            api_key: TMDB_API_KEY,
            language: "en-US",
            include_adult: "false",
            sort_by: "popularity.desc",
            "vote_average.gte": "6.7",
            "vote_count.gte": "150",
            page: String(randPage),
          });
          if (userAge < 13 && targetKind === "movie") {
            qs.set("certification_country", "US");
            qs.set("certification.lte", "PG");
          }
          const res = await fetch(`${TMDB_BASE_URL}discover/${targetKind}?${qs.toString()}`);
          const data = await res.json();
          for (const r of data?.results || []) {
            if (!r?.id || !r?.poster_path) continue;
            const title = r.title || r.name;
            if (!title) continue;
            const sid = String(r.id);
            if (
              watchedIdSet.has(sid) ||
              isTitleDisliked(sid) ||
              isTitleBroken(sid)
            ) {
              continue;
            }
            pool.push({
              id: `${targetKind}-${sid}`,
              title: String(title),
              description: String(r.overview || ""),
              image: `https://image.tmdb.org/t/p/w500${r.poster_path}`,
              backdrop: r.backdrop_path
                ? `https://image.tmdb.org/t/p/w1280${r.backdrop_path}`
                : undefined,
              href: `/details?id=${sid}&type=${targetKind}`,
              genre: targetKind === "tv" ? "TV SERIES" : "SURPRISE PICK",
              year: String(r.release_date || r.first_air_date || "").slice(0, 4),
              rating: r.vote_average ? Number(r.vote_average).toFixed(1) : undefined,
              mediaType: targetKind,
              releaseDate: r.release_date || r.first_air_date,
            } as MediaItem);
          }
        }

        const usable =
          pool.length > 0
            ? pool
            : items.filter((i) => !isTitleDisliked(i.id) && !isTitleBroken(i.id));

        const chosen =
          usable.length > 0
            ? usable[Math.floor(Math.random() * usable.length)]
            : null;

        if (!isLowRam && !reducedMotion) {
          await new Promise((r) => setTimeout(r, 340));
        }
        setSurprisePick(chosen);
      } catch {
        const safeItems = items.filter((i) => !isTitleDisliked(i.id) && !isTitleBroken(i.id));
        const fallback = safeItems[Math.floor(Math.random() * Math.max(1, safeItems.length))] || null;
        setSurprisePick(fallback);
      } finally {
        setSurpriseSpinning(false);
      }
    },
    [surpriseType, items, userAge, watchedIdSet, isLowRam, reducedMotion]
  );

  useEffect(() => {
    if (isOpen) {
      void spinSurpriseMe(surpriseType);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  return (
    <>
  {isOpen &&
    typeof document !== "undefined" &&
    createPortal(
      <div
        data-theme={appTheme}
        style={{ zIndex: 2147483645 }}
        className="rabtv-vidsrc-protected fixed inset-0 bg-black/85 flex items-center justify-center p-3 sm:p-5 overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label="Surprise Me Picker"
        onClick={() => onClose()}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className={`rabtv-idx-modal w-full max-w-xl rounded-3xl ${
            isLowRam ? "p-4" : "p-5 sm:p-6"
          } space-y-4 text-white`}
        >
          {!isLowRam && (
            <>
              <div
                className="rabtv-idx-plate-art"
                aria-hidden="true"
                style={{ backgroundImage: `url(${IMG_IDX_BROWSE_SHEET})` }}
              />
              <div className="rabtv-idx-modal-scrim" aria-hidden="true" />
            </>
          )}

          <div className="relative z-10 flex items-center justify-between gap-2 pb-2 border-b border-white/15">
            <h2 className="text-base sm:text-lg font-black text-white">
              🎲 Surprise Me Roulette
            </h2>
            <button
              type="button"
              onClick={() => onClose()}
              aria-label="Close Surprise Me"
              className="h-8 w-8 rounded-xl border border-white/20 bg-black/80 text-xs font-black text-white cursor-pointer"
            >
              ✕
            </button>
          </div>

          {/* Format Switcher */}
          <div className="relative z-10 grid grid-cols-3 gap-1.5">
            {(
              [
                ["any", "🎲 Movies & TV"],
                ["movie", "🎬 Movies Only"],
                ["tv", "📺 TV Only"],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setSurpriseType(k);
                  void spinSurpriseMe(k);
                }}
                className={`rounded-xl py-2 text-[11px] font-black cursor-pointer border ${
                  surpriseType === k
                    ? `${themeStyles.btnActive} border-transparent`
                    : "bg-black/75 border-white/15 text-zinc-200"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {/* Pick Display */}
          <div className="relative z-10">
            {surpriseSpinning ? (
              <div className="h-64 rounded-2xl border border-white/15 bg-black/75 flex flex-col items-center justify-center gap-3">
                <span className="text-4xl animate-spin">🎲</span>
                <p className="text-xs font-black uppercase tracking-widest text-amber-300">
                  Spinning the RABBiT Vault…
                </p>
              </div>
            ) : surprisePick ? (
              <div className="rounded-2xl border border-white/15 bg-black/80 overflow-hidden">
                <div className="relative h-56 bg-black">
                  <img
                    src={getHeroBackdropUrl(surprisePick)}
                    alt={surprisePick.title}
                    className="h-full w-full object-cover object-center"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/35 to-transparent" />
                  <div className="absolute inset-x-4 bottom-3 text-left space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="rounded-full bg-black/80 border border-amber-400/50 px-2.5 py-0.5 text-[10px] font-black text-amber-200">
                        {surprisePick.genre}
                      </span>
                      {surprisePick.rating && (
                        <span className="rounded-full bg-black/80 px-2 py-0.5 text-[10px] font-black text-yellow-300">
                          ⭐ {surprisePick.rating}
                        </span>
                      )}
                      {surprisePick.year && (
                        <span className="text-[11px] font-bold text-zinc-300">
                          {surprisePick.year}
                        </span>
                      )}
                    </div>
                    <h3 className="text-xl font-black text-white leading-tight">
                      {surprisePick.title}
                    </h3>
                  </div>
                </div>

                <div className="p-4 space-y-3 text-left">
                  <p className="text-xs text-zinc-200 leading-relaxed line-clamp-3">
                    {surprisePick.description || "Ready to stream right now on RABBiT TV."}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to="/details"
                      search={getDetailsSearch(surprisePick)}
                      onClick={() => onClose()}
                      className={`flex-1 rounded-xl py-2.5 text-center text-xs font-black uppercase text-white ${themeStyles.btnActive}`}
                    >
                      ▶ Watch Now
                    </Link>
                    <button
                      type="button"
                      onClick={() => void spinSurpriseMe(surpriseType)}
                      className="rounded-xl border border-amber-400/50 bg-amber-950/70 hover:bg-amber-800/70 px-4 py-2.5 text-xs font-black text-amber-100 cursor-pointer"
                    >
                      🎲 Spin Again
                    </button>
                    <button
                      type="button"
                      onClick={() => onQuickToggleList(surprisePick)}
                      className="rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 px-3 py-2.5 text-xs font-black text-white cursor-pointer"
                      title="Save to Watch Later"
                    >
                      🔖
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-center text-xs text-zinc-300 py-8">
                Tap Spin Again to pull a random title.
              </p>
            )}
          </div>
        </div>
      </div>,
      document.body
    )}
    </>
  );
});

/* ============================================================================
 * MODAL 3: 👁 QUICK-PEEK & OFFICIAL TRAILER PREVIEW
 * ========================================================================== */
export const QuickPreviewModal = memo(function QuickPreviewModal({
  previewItem,
  onClose,
  appTheme,
  themeStyles,
  isLowRam,
  myListIdSet,
  favIdSet,
  onQuickToggleList,
  onQuickToggleFav,
}: {
  previewItem: MediaItem | null;
  onClose: () => void;
  appTheme: AppTheme;
  themeStyles: IndexThemeStyles;
  isLowRam: boolean;
  myListIdSet: Set<string>;
  favIdSet: Set<string>;
  onQuickToggleList: (item: MediaItem) => void;
  onQuickToggleFav: (item: MediaItem) => void;
}) {
  const [previewMeta, setPreviewMeta] = useState<QuickPreviewDetails | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [showTrailerFrame, setShowTrailerFrame] = useState(false);
  const radioWasPlayingBeforePreviewRef = useRef<boolean>(false);
  const previewAbortRef = useRef<AbortController | null>(null);
  const previewRequestIdRef = useRef<number>(0);

  const handleCloseQuickPreview = useCallback(
    (resumeRadio = true) => {
      previewRequestIdRef.current += 1;
      previewAbortRef.current?.abort();
      previewAbortRef.current = null;
      setLoadingPreview(false);
      setPreviewMeta(null);
      setShowTrailerFrame(false);
      if (resumeRadio && radioWasPlayingBeforePreviewRef.current) {
        radioWasPlayingBeforePreviewRef.current = false;
        const userStillWantsRadio =
          typeof window === "undefined" ||
          localStorage.getItem("rabtv_bg_music_state") !== "paused";
        if (userStillWantsRadio) {
          bgAudio.play();
          syncBackgroundRadioState(true);
        }
      } else if (!resumeRadio) {
        radioWasPlayingBeforePreviewRef.current = false;
      }
      onClose();
    },
    [onClose]
  );

  useEffect(() => {
    if (!previewItem) return;

    previewRequestIdRef.current += 1;
    const reqId = previewRequestIdRef.current;
    previewAbortRef.current?.abort();
    previewAbortRef.current = null;

    if (typeof window !== "undefined") {
      const musicPref = localStorage.getItem("rabtv_bg_music_state") || "playing";
      if (musicPref === "playing") {
        radioWasPlayingBeforePreviewRef.current = true;
        bgAudio.pause();
        syncBackgroundRadioState(false);
      } else {
        radioWasPlayingBeforePreviewRef.current = false;
      }
    }

    setPreviewMeta(null);
    setShowTrailerFrame(false);
    setLoadingPreview(true);

    const { id, type } = getDetailsSearch(previewItem);
    if (!TMDB_API_KEY || !id) {
      setPreviewMeta({
        genres: previewItem.genre ? [previewItem.genre] : [],
        cast: [],
        overview:
          previewItem.description || "Open full details to watch or explore cast & episodes.",
      });
      setLoadingPreview(false);
      return;
    }

    const controller = new AbortController();
    previewAbortRef.current = controller;

    fetch(
      `${TMDB_BASE_URL}${type}/${encodeURIComponent(id)}?api_key=${TMDB_API_KEY}&append_to_response=videos,credits`,
      { signal: controller.signal }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (previewRequestIdRef.current !== reqId || controller.signal.aborted) return;
        if (!data) {
          setPreviewMeta({
            genres: previewItem.genre ? [previewItem.genre] : [],
            cast: [],
            overview: previewItem.description || "",
          });
          return;
        }
        const vids: any[] = Array.isArray(data.videos?.results) ? data.videos.results : [];
        const trailer =
          vids.find((v) => v.site === "YouTube" && v.type === "Trailer" && v.official) ||
          vids.find((v) => v.site === "YouTube" && v.type === "Trailer") ||
          vids.find((v) => v.site === "YouTube");

        const mins = Number(data.runtime || data.episode_run_time?.[0] || 0);
        const runtimeLabel =
          mins > 0
            ? mins >= 60
              ? `${Math.floor(mins / 60)}h ${mins % 60}m`
              : `${mins}m`
            : data.number_of_seasons
              ? `${data.number_of_seasons} Season${data.number_of_seasons === 1 ? "" : "s"}`
              : undefined;

        setPreviewMeta({
          runtimeLabel,
          genres: Array.isArray(data.genres)
            ? data.genres.map((g: any) => String(g.name)).slice(0, 4)
            : [],
          cast: Array.isArray(data.credits?.cast)
            ? data.credits.cast.slice(0, 5).map((c: any) => String(c.name))
            : [],
          trailerKey: trailer?.key ? String(trailer.key) : undefined,
          tagline: data.tagline ? String(data.tagline) : undefined,
          overview: String(data.overview || previewItem.description || ""),
        });
      })
      .catch((err: unknown) => {
        if (
          previewRequestIdRef.current !== reqId ||
          controller.signal.aborted ||
          (err as { name?: string })?.name === "AbortError"
        ) {
          return;
        }
        setPreviewMeta({
          genres: previewItem.genre ? [previewItem.genre] : [],
          cast: [],
          overview: previewItem.description || "",
        });
      })
      .finally(() => {
        if (previewRequestIdRef.current === reqId && !controller.signal.aborted) {
          setLoadingPreview(false);
        }
        if (previewAbortRef.current === controller) {
          previewAbortRef.current = null;
        }
      });

    return () => {
      controller.abort();
    };
  }, [previewItem]);

  useEffect(() => {
    if (!previewItem) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleCloseQuickPreview(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previewItem, handleCloseQuickPreview]);

  return (
    <>
  {previewItem &&
    typeof document !== "undefined" &&
    createPortal(
      <div
        data-theme={appTheme}
        style={{ zIndex: 2147483646 }}
        className="rabtv-vidsrc-protected fixed inset-0 bg-black/88 flex items-center justify-center p-2.5 sm:p-5 overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label={previewItem.title}
        onClick={() => handleCloseQuickPreview(true)}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className={`rabtv-idx-modal w-full max-w-2xl max-h-[90dvh] rounded-3xl ${
            isLowRam ? "p-3.5" : "p-4 sm:p-6"
          } flex flex-col gap-3 text-white overflow-y-auto`}
        >
          {!isLowRam && (
            <>
              <div
                className="rabtv-idx-plate-art"
                aria-hidden="true"
                style={{ backgroundImage: `url(${IMG_IDX_BROWSE_SHEET})` }}
              />
              <div className="rabtv-idx-modal-scrim" aria-hidden="true" />
            </>
          )}

          {/* Backdrop OR Embedded YouTube Trailer */}
          <div className="relative z-10 w-full aspect-video rounded-2xl overflow-hidden bg-black border border-white/15 shrink-0">
            {showTrailerFrame && previewMeta?.trailerKey ? (
              <iframe
                src={`https://www.youtube.com/embed/${encodeURIComponent(
                  previewMeta.trailerKey
                )}?autoplay=1&rel=0`}
                title={`${previewItem.title} Trailer`}
                allow="autoplay; fullscreen; encrypted-media"
                allowFullScreen
                className="w-full h-full border-0"
              />
            ) : (
              <>
                <img
                  src={getHeroBackdropUrl(previewItem)}
                  alt={previewItem.title}
                  className="w-full h-full object-cover object-center"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent" />
                {previewMeta?.trailerKey && (
                  <button
                    type="button"
                    onClick={() => setShowTrailerFrame(true)}
                    className="absolute inset-0 m-auto h-14 w-14 rounded-full bg-red-600/95 hover:bg-red-500 text-white text-xl font-black flex items-center justify-center shadow-2xl cursor-pointer transition hover:scale-110"
                    aria-label="Play Official Trailer"
                    title="Play Official Trailer"
                  >
                    ▶
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={() => handleCloseQuickPreview(true)}
              aria-label="Close Preview"
              className="absolute top-3 right-3 h-8 w-8 rounded-full bg-black/80 hover:bg-black border border-white/25 text-xs font-black text-white cursor-pointer flex items-center justify-center"
            >
              ✕
            </button>
          </div>

          {/* Metadata & Interactive Actions */}
          <div className="relative z-10 space-y-2.5 text-left">
            <div className="flex flex-wrap items-center gap-2">
              {previewItem.rating && (
                <span className="rounded-full bg-black/80 border border-yellow-400/45 px-2.5 py-0.5 text-[10.5px] font-black text-yellow-300">
                  ⭐ {previewItem.rating}
                </span>
              )}
              {previewItem.year && (
                <span className="rounded-full bg-black/80 border border-white/15 px-2.5 py-0.5 text-[10.5px] font-bold text-zinc-200">
                  {previewItem.year}
                </span>
              )}
              {previewMeta?.runtimeLabel && (
                <span className="rounded-full bg-black/80 border border-white/15 px-2.5 py-0.5 text-[10.5px] font-bold text-zinc-200">
                  ⏱ {previewMeta.runtimeLabel}
                </span>
              )}
              {previewMeta?.genres.map((g) => (
                <span
                  key={g}
                  className="rounded-full bg-black/80 border border-white/15 px-2.5 py-0.5 text-[10px] font-extrabold text-zinc-200"
                >
                  {g}
                </span>
              ))}
            </div>

            <h3 className="text-xl sm:text-2xl font-black text-white leading-tight">
              {previewItem.title}
            </h3>

            {previewMeta?.tagline && (
              <p className="text-xs italic text-amber-200/90">
                &ldquo;{previewMeta.tagline}&rdquo;
              </p>
            )}

            {loadingPreview ? (
              <p className="text-xs text-zinc-400 animate-pulse">Loading cast &amp; trailer…</p>
            ) : (
              <>
                <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed">
                  {previewMeta?.overview || previewItem.description}
                </p>
                {previewMeta && previewMeta.cast.length > 0 && (
                  <p className="text-[11px] text-zinc-400">
                    <strong className="text-zinc-200">Starring:</strong>{" "}
                    {previewMeta.cast.join(", ")}
                  </p>
                )}
              </>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <Link
                to="/details"
                search={getDetailsSearch(previewItem)}
                onClick={() => handleCloseQuickPreview(false)}
                className={`flex-1 rounded-xl py-2.5 px-4 text-center text-xs font-black uppercase text-white ${themeStyles.btnActive}`}
              >
                ▶ Watch Full Title
              </Link>
              {previewMeta?.trailerKey && !showTrailerFrame && (
                <button
                  type="button"
                  onClick={() => setShowTrailerFrame(true)}
                  className="rounded-xl border border-red-400/50 bg-red-950/70 hover:bg-red-800/70 px-4 py-2.5 text-xs font-black text-red-100 cursor-pointer"
                >
                  🎬 Play Trailer
                </button>
              )}
              <button
                type="button"
                onClick={() => onQuickToggleList(previewItem)}
                className="rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 px-3.5 py-2.5 text-xs font-black text-white cursor-pointer"
              >
                {myListIdSet.has(String(previewItem.id).replace(/^(movie|tv)-/i, ""))
                  ? "✓ Saved"
                  : "+ List"}
              </button>
              <button
                type="button"
                onClick={() => onQuickToggleFav(previewItem)}
                className="rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 px-3.5 py-2.5 text-xs font-black text-amber-300 cursor-pointer"
              >
                {favIdSet.has(String(previewItem.id).replace(/^(movie|tv)-/i, ""))
                  ? "★ Fav"
                  : "☆ Fav"}
              </button>
            </div>
          </div>
        </div>
      </div>,
      document.body
    )}
    </>
  );
});