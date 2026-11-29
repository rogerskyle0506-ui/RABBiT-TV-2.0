// src/components/SportsOnDemandPanel.tsx
/**
 * ============================================================================
 * SPORTS ON DEMAND CATALOG PANEL (SportsOnDemandPanel.tsx)
 * ============================================================================
 * Drop-in Homepage Tab View:
 *  - Replaces standard Movie/TV genres with Sports Categories:
 *    All Sports, Football, Hockey, Basketball, Boxing & MMA, Motorsport,
 *    Soccer, Baseball, Sports Docs
 *  - Plays every title directly through RABBiT TV's existing /details player
 *  - GPU-safe full-bleed quad cards & theme-matched punk-neon pills
 */

import React, { useEffect, useState, useMemo, useCallback } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  type AppTheme,
  type CardSize,
  getSavedTheme,
  getSavedCardSize,
  getShowPosterBadges,
} from "@/lib/settings";
import {
  SPORTS_ON_DEMAND_GENRES,
  fetchSportsOnDemandCatalog,
  onDemandGenreToLiveSport,
  recordSportWatch,
  recordSportsFromTitle,
  type SportsOnDemandGenreId,
  type SportsOnDemandItem,
} from "@/lib/sports-hub";

const IMG_SOD_TAB_ACTIVE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-tab-active.jpg";
const IMG_SOD_TAB_IDLE =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-tab-idle.jpg";
const IMG_SOD_BTN_PRIMARY =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-btn-primary.jpg";

const SOD_STYLES = `
  :root, html[data-theme="violet"] { --rabtv-sod-filter: hue-rotate(-78deg) saturate(1.12) brightness(1.02); }
  html[data-theme="red"] { --rabtv-sod-filter: hue-rotate(0deg) saturate(1.08) brightness(1.0); }
  html[data-theme="midnight"] { --rabtv-sod-filter: hue-rotate(-132deg) saturate(1.14) brightness(1.04); }
  html[data-theme="emerald"] { --rabtv-sod-filter: hue-rotate(154deg) saturate(1.10) brightness(1.02); }
  html[data-theme="amber"] { --rabtv-sod-filter: hue-rotate(28deg) saturate(1.14) brightness(1.04); }
  html[data-theme="cyan"] { --rabtv-sod-filter: hue-rotate(-154deg) saturate(1.12) brightness(1.04); }

  .rabtv-sod-btn {
    position: relative;
    overflow: hidden;
    background-color: #0c0a09;
    border: 0 !important;
    clip-path: polygon(8px 0%, calc(100% - 8px) 0%, 100% 8px, 100% calc(100% - 8px), calc(100% - 8px) 100%, 8px 100%, 0% calc(100% - 8px), 0% 8px);
    transition: transform 130ms ease, filter 130ms ease;
  }
  .rabtv-sod-btn:hover:not(:disabled) { transform: scale(1.02); filter: brightness(1.09); }
  .rabtv-sod-btn:active:not(:disabled) { transform: scale(0.97); }
  .rabtv-sod-btn-art {
    position: absolute;
    inset: -2px;
    background-size: 100% 100%;
    filter: var(--rabtv-sod-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-sod-btn-scrim {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 78% 72% at 50% 50%, rgba(12,10,9,0.34) 0%, rgba(12,10,9,0.14) 100%);
    pointer-events: none;
    z-index: 1;
  }
  .rabtv-sod-btn-label {
    position: relative;
    z-index: 2;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    text-shadow: 0 1px 4px rgba(12,10,9,0.96);
  }
`;

export interface SportsOnDemandPanelProps {
  appTheme?: AppTheme;
  cardSize?: CardSize;
  initialGenre?: SportsOnDemandGenreId;
  /** Optional custom handler to match your exact /details route search params */
  onSelectTitle?: (item: SportsOnDemandItem) => void;
  /** Optional button to jump straight to Live Sports games */
  onGoToLiveSports?: () => void;
}

export function SportsOnDemandPanel({
  appTheme: propTheme,
  cardSize: propCardSize,
  initialGenre = "all",
  onSelectTitle,
  onGoToLiveSports,
}: SportsOnDemandPanelProps) {
  const navigate = useNavigate();
  const [appTheme, setAppTheme] = useState<AppTheme>(() => propTheme || getSavedTheme());
  const [cardSize, setCardSize] = useState<CardSize>(() => propCardSize || getSavedCardSize());
  const [showBadges, setShowBadges] = useState<boolean>(() => getShowPosterBadges());

  const [selectedGenre, setSelectedGenre] = useState<SportsOnDemandGenreId>(initialGenre);
  const [mediaFilter, setMediaFilter] = useState<"all" | "movie" | "tv">("all");
  const [sortBy, setSortBy] = useState<
    "popularity.desc" | "vote_average.desc" | "primary_release_date.desc"
  >("popularity.desc");
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [items, setItems] = useState<SportsOnDemandItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);

  useEffect(() => {
    const sync = () => {
      setAppTheme(propTheme || getSavedTheme());
      setCardSize(propCardSize || getSavedCardSize());
      setShowBadges(getShowPosterBadges());
    };
    sync();
    window.addEventListener("rabtv_settings_updated", sync);
    return () => window.removeEventListener("rabtv_settings_updated", sync);
  }, [propTheme, propCardSize]);

  const loadCatalog = useCallback(
    async (targetPage: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);

      try {
        const res = await fetchSportsOnDemandCatalog({
          sportGenre: selectedGenre,
          mediaFilter,
          sortBy,
          page: targetPage,
        });
        setTotalPages(res.totalPages);
        setItems((prev) => {
          if (!append) return res.items;
          const seen = new Set(prev.map((x) => `${x.media_type}:${x.id}`));
          const merged = [...prev];
          for (const it of res.items) {
            const k = `${it.media_type}:${it.id}`;
            if (!seen.has(k)) {
              seen.add(k);
              merged.push(it);
            }
          }
          return merged;
        });
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [selectedGenre, mediaFilter, sortBy]
  );

  useEffect(() => {
    setPage(1);
    void loadCatalog(1, false);
  }, [loadCatalog]);

  const activeGenreMeta = useMemo(
    () =>
      SPORTS_ON_DEMAND_GENRES.find((g) => g.id === selectedGenre) ||
      SPORTS_ON_DEMAND_GENRES[0],
    [selectedGenre]
  );

  const gridClass =
    cardSize === "small"
      ? "grid-cols-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-7"
      : cardSize === "medium"
        ? "grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6"
        : "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5";

  useEffect(() => {
    if (initialGenre) setSelectedGenre(initialGenre);
  }, [initialGenre]);

  const handleOpenItem = (item: SportsOnDemandItem) => {
    const mappedSport = onDemandGenreToLiveSport(selectedGenre);
    if (mappedSport !== "all") {
      recordSportWatch(mappedSport, 2, item.title);
    } else {
      recordSportsFromTitle(`${item.title} ${item.overview || ""}`, 2);
    }
    if (onSelectTitle) {
      onSelectTitle(item);
      return;
    }
    navigate({
      to: "/details" as any,
      search: { id: String(item.id), type: item.media_type } as any,
    });
  };

  return (
    <section
      data-theme={appTheme}
      className="w-full space-y-4 text-white"
      aria-label="Sports On Demand"
    >
      <style>{SOD_STYLES}</style>

      {/* Sports Category Genre Pills (Replaces Standard Movie/TV Genres!) */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-xl font-black uppercase tracking-tight text-amber-300">
              {activeGenreMeta.icon} Sports On Demand — {activeGenreMeta.label}
            </h2>
            <p className="text-xs text-zinc-300">{activeGenreMeta.description}</p>
          </div>
          {onGoToLiveSports && (
            <button
              type="button"
              onClick={onGoToLiveSports}
              className="rabtv-sod-btn px-3.5 py-2 text-xs font-black text-white cursor-pointer"
            >
              <span
                className="rabtv-sod-btn-art"
                style={{ backgroundImage: `url(${IMG_SOD_BTN_PRIMARY})` }}
              />
              <span className="rabtv-sod-btn-scrim" />
              <span className="rabtv-sod-btn-label">🔴 Watch Live Games Now →</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-1">
          {SPORTS_ON_DEMAND_GENRES.map((genre) => {
            const isSelected = selectedGenre === genre.id;
            return (
              <button
                key={genre.id}
                type="button"
                onClick={() => setSelectedGenre(genre.id)}
                className="rabtv-sod-btn shrink-0 px-3.5 py-2 text-xs font-extrabold text-white cursor-pointer"
              >
                <span
                  className="rabtv-sod-btn-art"
                  style={{
                    backgroundImage: `url(${
                      isSelected ? IMG_SOD_TAB_ACTIVE : IMG_SOD_TAB_IDLE
                    })`,
                  }}
                />
                <span className="rabtv-sod-btn-scrim" />
                <span className="rabtv-sod-btn-label whitespace-nowrap">
                  <span>{genre.icon}</span>
                  <span>{genre.shortLabel}</span>
                </span>
              </button>
            );
          })}
        </div>

        {/* Media Type & Sort Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: "all" as const, label: "All Titles" },
                { id: "movie" as const, label: "🎬 Movies & Docs" },
                { id: "tv" as const, label: "📺 Series" },
              ]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMediaFilter(opt.id)}
                className={`rounded-xl border px-3 py-1.5 text-[11px] font-extrabold transition cursor-pointer ${
                  mediaFilter === opt.id
                    ? "bg-amber-500/25 border-amber-400 text-amber-200"
                    : "bg-black/70 border-white/15 text-zinc-300 hover:bg-white/10"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {(
              [
                { id: "popularity.desc" as const, label: "🔥 Popular" },
                { id: "vote_average.desc" as const, label: "⭐ Top Rated" },
                { id: "primary_release_date.desc" as const, label: "🆕 Newest" },
              ]
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSortBy(s.id)}
                className={`rounded-xl border px-2.5 py-1.5 text-[10.5px] font-extrabold transition cursor-pointer ${
                  sortBy === s.id
                    ? "bg-cyan-500/25 border-cyan-400 text-cyan-200"
                    : "bg-black/70 border-white/15 text-zinc-300 hover:bg-white/10"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Poster Grid */}
      {loading ? (
        <div className={`grid gap-3 ${gridClass}`}>
          {Array.from({ length: 10 }).map((_, i) => (
            <div
              key={i}
              className="aspect-[2/3] rounded-2xl bg-zinc-900/80 border border-white/10 animate-pulse"
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-white/12 bg-black/70 p-10 text-center space-y-2">
          <p className="text-3xl">{activeGenreMeta.icon}</p>
          <p className="text-sm font-black text-white">
            No {activeGenreMeta.label} titles loaded right now.
          </p>
          <p className="text-xs text-zinc-400">
            Try switching between Movies &amp; Series or selecting All Sports.
          </p>
        </div>
      ) : (
        <>
          <div className={`grid gap-3 ${gridClass}`}>
            {items.map((item) => (
              <button
                key={`${item.media_type}-${item.id}`}
                type="button"
                onClick={() => handleOpenItem(item)}
                className="group relative flex flex-col overflow-hidden rounded-2xl border border-white/15 bg-black/80 text-left transition duration-200 hover:scale-[1.03] hover:border-amber-400/70 focus:outline-none focus:ring-2 focus:ring-amber-400 cursor-pointer"
              >
                <div className="relative aspect-[2/3] w-full overflow-hidden bg-zinc-950">
                  {item.posterUrl ? (
                    <img
                      src={item.posterUrl}
                      alt={item.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-3xl">
                      {activeGenreMeta.icon}
                    </div>
                  )}

                  {showBadges && (
                    <>
                      <span className="absolute top-2 left-2 rounded-lg bg-black/85 border border-white/20 px-1.5 py-0.5 text-[9.5px] font-black uppercase text-cyan-200">
                        {item.media_type === "tv" ? "Series" : "Movie"}
                      </span>
                      {item.vote_average > 0 && (
                        <span className="absolute top-2 right-2 rounded-lg bg-black/85 border border-amber-400/50 px-1.5 py-0.5 text-[9.5px] font-black text-amber-300">
                          ★ {item.vote_average.toFixed(1)}
                        </span>
                      )}
                    </>
                  )}
                </div>

                <div className="p-2.5 space-y-0.5 bg-gradient-to-t from-black via-zinc-950 to-zinc-950/90">
                  <p className="text-xs font-extrabold text-white line-clamp-1">
                    {item.title}
                  </p>
                  <p className="text-[10px] font-bold text-zinc-400">
                    {item.year || "Sports"} • {activeGenreMeta.shortLabel}
                  </p>
                </div>
              </button>
            ))}
          </div>

          {page < totalPages && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => {
                  const next = page + 1;
                  setPage(next);
                  void loadCatalog(next, true);
                }}
                className="rabtv-sod-btn px-6 py-2.5 text-xs font-black uppercase text-white disabled:opacity-45 cursor-pointer"
              >
                <span
                  className="rabtv-sod-btn-art"
                  style={{ backgroundImage: `url(${IMG_SOD_BTN_PRIMARY})` }}
                />
                <span className="rabtv-sod-btn-scrim" />
                <span className="rabtv-sod-btn-label">
                  {loadingMore ? "Loading more..." : "Load More Sports Titles ↓"}
                </span>
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export default SportsOnDemandPanel;
