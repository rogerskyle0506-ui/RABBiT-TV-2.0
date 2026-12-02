// src/components/LiveBrowseFilterDeck.tsx
/**
 * ============================================================================
 * RABBiT TV — PROGRESSIVE DISCLOSURE GENRES & REGIONS DIRECTORY DECK
 * ============================================================================
 * Replaces cramped, clipped horizontal pill tracks with a TV-provider-grade,
 * senior-friendly, Low-RAM-safe selector system:
 *  - ZERO static hard-coded colors: 100% driven by `--rtv-*` theme tokens
 *  - Neatly tucked away (2 large high-contrast trigger tiles + 1-tap popular chips)
 *  - Mounted ONLY when expanded (zero hidden DOM bloat on 1–2 GB sticks)
 *  - Smooth open/close transition when Low-RAM & Reduced Motion are OFF;
 *    instant zero-animation render when Low-RAM or Reduced Motion is ON
 *  - Grouped categories, instant search, live counts & lightweight pagination
 */

import React, { useEffect, useMemo, useRef, useState, memo } from 'react';
import { getCategoryMeta } from '@/lib/channel-categories';

export interface FilterOptionItem {
  id: string;
  label: string;
  count: number;
  icon?: string;
  group?: string;
  description?: string;
}

export interface LiveBrowseFilterDeckProps {
  genreOptions: FilterOptionItem[];
  regionOptions: FilterOptionItem[];
  selectedGenre: string;
  selectedRegion: string;
  onSelectGenre: (genreId: string) => void;
  onSelectRegion: (regionId: string) => void;
  isLowRam: boolean;
  reducedMotion: boolean;
  largeButtons: boolean;
}

type SheetKind = 'genre' | 'region' | null;

const IMG_LIVETV_BROWSE_SHEET =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-browse-sheet-bg.jpg';

const POPULAR_GENRE_IDS = [
  'Sports',
  'News',
  'Movies',
  'Entertainment & Drama',
  'Comedy',
  'Kids & Family',
  'Documentary & Factual',
];

const FAST_NETWORK_IDS = new Set([
  'Pluto TV',
  'Plex TV',
  'Samsung TV Plus',
  'Tubi TV',
  'Roku TV',
]);

function getGenreIcon(id: string): string {
  if (id === 'All Genres') return '📺';
  if (id === 'Movies') return '🎬';
  if (id === 'Comedy') return '😂';
  if (id === 'Crime & Mystery') return '🕵️';
  if (id === 'Documentary') return '🔎';
  if (id === 'Entertainment') return '🎭';
  if (id === 'Music') return '🎵';
  if (id === 'Classic TV') return '📼';
  if (id === 'Lifestyle & Food') return '🍳';
  if (id === 'Gaming & Anime') return '🎮';
  if (FAST_NETWORK_IDS.has(id)) return '📡';
  return getCategoryMeta(id).icon || '📺';
}

function getGenreGroup(id: string): string {
  if (id === 'All Genres') return 'All Channels';
  if (FAST_NETWORK_IDS.has(id)) return 'FAST Streaming Networks';
  if (
    ['Sports', 'News', 'Movies', 'Entertainment', 'Entertainment & Drama', 'Comedy', 'Kids & Family'].includes(
      id
    )
  ) {
    return 'Popular & Core TV';
  }
  return 'Lifestyle, Docs & Specialty';
}

function getRegionIcon(id: string): string {
  if (id === 'All') return '🌍';
  const low = id.toLowerCase();
  if (/(canada|toronto|vancouver|montreal|calgary|ottawa)/.test(low)) return '🍁';
  if (/(usa|united states|us\b)/.test(low)) return '🗽';
  if (/(uk|united kingdom)/.test(low)) return '🇬🇧';
  if (/(new zealand|nz\b)/.test(low)) return '🥝';
  if (/(sydney|melbourne|brisbane|perth|adelaide|canberra|darwin|hobart|australia)/.test(low)) {
    return '🦘';
  }
  if (/(pluto|plex|samsung|tubi|roku)/.test(low)) return '📡';
  return '📍';
}

function getRegionGroup(id: string): string {
  if (id === 'All') return 'All Markets';
  const low = id.toLowerCase();
  if (/(sydney|melbourne|brisbane|perth|adelaide|canberra|darwin|hobart|australia|new zealand)/.test(low)) {
    return 'Australia & New Zealand';
  }
  if (/(canada|usa|uk|united)/.test(low)) {
    return 'North America & UK';
  }
  if (/(pluto|plex|samsung|tubi|roku)/.test(low)) {
    return 'FAST Platform Feeds';
  }
  return 'World & Regional Markets';
}

const BROWSE_DECK_STYLES = `
  @keyframes rtvSheetReveal {
    from { opacity: 0; transform: translateY(10px) scale(0.985); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }
  .rtv-browse-sheet-anim {
    animation: rtvSheetReveal 180ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }

  .rtv-browse-trigger {
    position: relative;
    overflow: hidden;
    background: var(--rtv-bg-recessed);
    border: 1.5px solid var(--rtv-border-subtle);
    color: var(--rtv-text-primary);
    contain: layout paint;
  }
  .rtv-browse-trigger:hover {
    border-color: var(--rtv-border-accent);
  }
  .rtv-browse-trigger--active {
    background: var(--rtv-bg-elevated);
    border-color: var(--rtv-border-strong);
    box-shadow: var(--rtv-accent-glow);
  }
  .rtv-browse-trigger-bar {
    position: absolute;
    left: 0;
    top: 18%;
    bottom: 18%;
    width: 3px;
    border-radius: 9999px;
    background: var(--rtv-accent-primary);
    box-shadow: var(--rtv-accent-glow);
  }

  .rtv-browse-chip {
    background: var(--rtv-bg-pill);
    border: 1px solid var(--rtv-border-subtle);
    color: var(--rtv-text-secondary);
  }
  .rtv-browse-chip:hover {
    border-color: var(--rtv-border-accent);
    color: var(--rtv-text-primary);
  }
  .rtv-browse-chip--active {
    background: var(--rtv-accent-gradient);
    border-color: var(--rtv-border-strong);
    color: var(--rtv-text-on-accent);
    box-shadow: var(--rtv-accent-glow);
  }

  .rtv-browse-sheet {
    position: relative;
    background: var(--rtv-bg-modal);
    border: 1.5px solid var(--rtv-border-strong);
    color: var(--rtv-text-primary);
    box-shadow: var(--rtv-modal-shadow);
    contain: layout paint;
  }
  .rtv-browse-sheet--rich {
    border-color: var(--rtv-border-accent);
  }
  .rtv-browse-sheet-art {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    opacity: 0.92;
    filter: var(--rabtv-ltv-plate-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rtv-browse-sheet-scrim {
    position: absolute;
    inset: 14px;
    border-radius: 16px;
    background: var(--rtv-bg-base);
    opacity: 0.72;
    pointer-events: none;
    z-index: 1;
  }
  .rtv-browse-sheet-inner {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden;
  }
  .rtv-browse-sheet-header {
    background: var(--rtv-bg-recessed);
    border-bottom: 1px solid var(--rtv-border-subtle);
  }
  .rtv-browse-sheet-footer {
    background: var(--rtv-bg-recessed);
    border-top: 1px solid var(--rtv-border-subtle);
  }
  .rtv-browse-search {
    background: var(--rtv-bg-recessed);
    border: 1.5px solid var(--rtv-border-subtle);
    color: var(--rtv-text-primary);
  }
  .rtv-browse-search:focus {
    border-color: var(--rtv-border-strong);
    outline: none;
  }
  .rtv-browse-tile {
    background: var(--rtv-bg-recessed);
    border: 1px solid var(--rtv-border-subtle);
    color: var(--rtv-text-primary);
  }
  .rtv-browse-tile:hover {
    border-color: var(--rtv-border-accent);
    background: var(--rtv-bg-elevated);
  }
  .rtv-browse-tile--selected {
    background: var(--rtv-bg-elevated);
    border: 1.5px solid var(--rtv-border-strong);
    box-shadow: var(--rtv-accent-glow);
  }
  .rtv-browse-badge {
    background: var(--rtv-badge-bg);
    border: 1px solid var(--rtv-border-accent);
    color: var(--rtv-text-accent);
  }
  .rtv-browse-count {
    background: var(--rtv-bg-base);
    border: 1px solid var(--rtv-border-subtle);
    color: var(--rtv-text-secondary);
  }
  .rtv-browse-action-primary {
    background: var(--rtv-accent-gradient);
    color: var(--rtv-text-on-accent);
    border: 1px solid var(--rtv-border-strong);
  }
  .rtv-browse-action-idle {
    background: var(--rtv-bg-pill);
    color: var(--rtv-text-secondary);
    border: 1px solid var(--rtv-border-subtle);
  }
`;

export const LiveBrowseFilterDeck = memo(function LiveBrowseFilterDeck({
  genreOptions,
  regionOptions,
  selectedGenre,
  selectedRegion,
  onSelectGenre,
  onSelectRegion,
  isLowRam,
  reducedMotion,
  largeButtons,
}: LiveBrowseFilterDeckProps) {
  const [openSheet, setOpenSheet] = useState<SheetKind>(null);
  const [filterText, setFilterText] = useState('');
  const [sheetPage, setSheetPage] = useState(1);
  const searchRef = useRef<HTMLInputElement>(null);

  const allowAnim = !isLowRam && !reducedMotion;
  const itemsPerPage = isLowRam ? 12 : 24;

  // Escape key closes sheet cleanly for TV remotes & keyboards
  useEffect(() => {
    if (!openSheet) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpenSheet(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openSheet]);

  const openPicker = (kind: Exclude<SheetKind, null>) => {
    setFilterText('');
    setSheetPage(1);
    setOpenSheet((prev) => (prev === kind ? null : kind));
  };

  // Enrich options with icons & groups
  const enrichedGenres = useMemo(
    () =>
      genreOptions.map((g) => ({
        ...g,
        icon: g.icon || getGenreIcon(g.id),
        group: g.group || getGenreGroup(g.id),
      })),
    [genreOptions]
  );

  const enrichedRegions = useMemo(
    () =>
      regionOptions.map((r) => ({
        ...r,
        icon: r.icon || getRegionIcon(r.id),
        group: r.group || getRegionGroup(r.id),
      })),
    [regionOptions]
  );

  const activeGenreItem = useMemo(
    () =>
      enrichedGenres.find((g) => g.id === selectedGenre) || {
        id: 'All Genres',
        label: 'All Genres',
        icon: '📺',
        count: enrichedGenres[0]?.count ?? 0,
      },
    [enrichedGenres, selectedGenre]
  );

  const activeRegionItem = useMemo(
    () =>
      enrichedRegions.find((r) => r.id === selectedRegion) || {
        id: 'All',
        label: 'All Regions',
        icon: '🌍',
        count: enrichedRegions[0]?.count ?? 0,
      },
    [enrichedRegions, selectedRegion]
  );

  // Popular 1-tap quick-jump chips (neatly capped at 6 so the bar stays uncluttered)
  const quickGenres = useMemo(() => {
    const map = new Map(enrichedGenres.map((g) => [g.id, g]));
    const picked: FilterOptionItem[] = [];
    for (const id of POPULAR_GENRE_IDS) {
      const item = map.get(id);
      if (item && item.count > 0) picked.push(item);
      if (picked.length >= 6) break;
    }
    return picked;
  }, [enrichedGenres]);

  const activeList = openSheet === 'genre' ? enrichedGenres : enrichedRegions;

  const filteredSheetItems = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return activeList;
    return activeList.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.group || '').toLowerCase().includes(q)
    );
  }, [activeList, filterText]);

  const totalSheetPages = Math.max(
    1,
    Math.ceil(filteredSheetItems.length / itemsPerPage)
  );
  const clampedSheetPage = Math.min(sheetPage, totalSheetPages);

  const pagedItems = useMemo(() => {
    const start = (clampedSheetPage - 1) * itemsPerPage;
    return filteredSheetItems.slice(start, start + itemsPerPage);
  }, [filteredSheetItems, clampedSheetPage, itemsPerPage]);

  // Group current page cleanly for scannable TV-provider organization
  const groupedPage = useMemo(() => {
    const groups = new Map<string, FilterOptionItem[]>();
    for (const item of pagedItems) {
      const grp = item.group || 'Browse';
      const arr = groups.get(grp);
      if (arr) arr.push(item);
      else groups.set(grp, [item]);
    }
    return Array.from(groups.entries());
  }, [pagedItems]);

  const isGenreFiltered = selectedGenre !== 'All Genres';
  const isRegionFiltered = selectedRegion !== 'All';

  return (
    <div className="relative z-10 w-full space-y-3">
      <style>{BROWSE_DECK_STYLES}</style>

      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2">
          <span
            className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-widest"
            style={{ color: 'var(--rtv-text-muted)' }}
          >
            2. Browse Genres & Regions
          </span>
          {(isGenreFiltered || isRegionFiltered) && (
            <span className="rtv-browse-badge rounded-full px-2 py-0.5 text-[9.5px] font-black uppercase">
              {(isGenreFiltered ? 1 : 0) + (isRegionFiltered ? 1 : 0)} Active
            </span>
          )}
        </div>

        {(isGenreFiltered || isRegionFiltered) && (
          <button
            type="button"
            onClick={() => {
              onSelectGenre('All Genres');
              onSelectRegion('All');
            }}
            className="text-[11px] font-extrabold underline cursor-pointer"
            style={{ color: 'var(--rtv-text-accent)' }}
          >
            Clear Browse Filters
          </button>
        )}
      </div>

      {/* 2 Large, Senior-Friendly, Unclipped Progressive-Disclosure Triggers */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {/* GENRE SELECTOR TILE */}
        <button
          type="button"
          onClick={() => openPicker('genre')}
          aria-expanded={openSheet === 'genre'}
          aria-haspopup="dialog"
          className={`rtv-browse-trigger ${
            isGenreFiltered || openSheet === 'genre' ? 'rtv-browse-trigger--active' : ''
          } rounded-2xl px-4 ${
            largeButtons ? 'py-3.5' : 'py-3'
          } flex items-center justify-between gap-3 text-left cursor-pointer ${
            allowAnim ? 'transition-all duration-150 active:scale-[0.99]' : ''
          }`}
        >
          <span className="rtv-browse-trigger-bar" aria-hidden="true" />
          <div className="flex items-center gap-3 min-w-0 pl-1">
            <span
              className="h-10 w-10 shrink-0 rounded-xl flex items-center justify-center text-lg"
              style={{
                background: 'var(--rtv-bg-base)',
                border: '1px solid var(--rtv-border-subtle)',
              }}
              aria-hidden="true"
            >
              {activeGenreItem.icon}
            </span>
            <div className="min-w-0">
              <span
                className="block text-[9.5px] font-black uppercase tracking-wider"
                style={{ color: 'var(--rtv-text-muted)' }}
              >
                Genre ({Math.max(0, enrichedGenres.length - 1)} categories)
              </span>
              <span className="block text-sm font-black truncate">
                {activeGenreItem.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="rtv-browse-count rounded-full px-2.5 py-0.5 text-[10.5px] font-black tabular-nums">
              {activeGenreItem.count}
            </span>
            <span
              className="rtv-browse-badge rounded-lg px-2 py-1 text-[10px] font-black uppercase"
              aria-hidden="true"
            >
              Browse ▾
            </span>
          </div>
        </button>

        {/* REGION SELECTOR TILE */}
        <button
          type="button"
          onClick={() => openPicker('region')}
          aria-expanded={openSheet === 'region'}
          aria-haspopup="dialog"
          className={`rtv-browse-trigger ${
            isRegionFiltered || openSheet === 'region' ? 'rtv-browse-trigger--active' : ''
          } rounded-2xl px-4 ${
            largeButtons ? 'py-3.5' : 'py-3'
          } flex items-center justify-between gap-3 text-left cursor-pointer ${
            allowAnim ? 'transition-all duration-150 active:scale-[0.99]' : ''
          }`}
        >
          <span className="rtv-browse-trigger-bar" aria-hidden="true" />
          <div className="flex items-center gap-3 min-w-0 pl-1">
            <span
              className="h-10 w-10 shrink-0 rounded-xl flex items-center justify-center text-lg"
              style={{
                background: 'var(--rtv-bg-base)',
                border: '1px solid var(--rtv-border-subtle)',
              }}
              aria-hidden="true"
            >
              {activeRegionItem.icon}
            </span>
            <div className="min-w-0">
              <span
                className="block text-[9.5px] font-black uppercase tracking-wider"
                style={{ color: 'var(--rtv-text-muted)' }}
              >
                Region ({Math.max(0, enrichedRegions.length - 1)} markets)
              </span>
              <span className="block text-sm font-black truncate">
                {activeRegionItem.id === 'All' ? 'All Regions' : activeRegionItem.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="rtv-browse-count rounded-full px-2.5 py-0.5 text-[10.5px] font-black tabular-nums">
              {activeRegionItem.count}
            </span>
            <span
              className="rtv-browse-badge rounded-lg px-2 py-1 text-[10px] font-black uppercase"
              aria-hidden="true"
            >
              Browse ▾
            </span>
          </div>
        </button>
      </div>

      {/* Uncluttered 1-Tap Popular Quick-Jump Chips (Wraps cleanly — ZERO clipping!) */}
      {quickGenres.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {quickGenres.map((g) => {
            const isSelected = selectedGenre === g.id;
            return (
              <button
                key={`quick-${g.id}`}
                type="button"
                onClick={() => onSelectGenre(isSelected ? 'All Genres' : g.id)}
                className={`rtv-browse-chip ${
                  isSelected ? 'rtv-browse-chip--active' : ''
                } rounded-full px-3 ${
                  largeButtons ? 'py-2 text-xs' : 'py-1.5 text-[11px]'
                } font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                  allowAnim ? 'transition-transform duration-150 hover:scale-[1.03]' : ''
                }`}
              >
                <span aria-hidden="true">{g.icon}</span>
                <span>{g.label}</span>
                <span className="opacity-80 text-[10px] tabular-nums">({g.count})</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Progressive Disclosure Directory Sheet (Mounted ONLY while open — zero idle DOM cost!) */}
      {openSheet && (
        <div
          className="rabtv-vidsrc-protected fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2 sm:p-5"
          style={{ background: 'var(--rtv-backdrop-scrim)' }}
          role="dialog"
          aria-modal="true"
          aria-label={openSheet === 'genre' ? 'Select Live TV Genre' : 'Select Live TV Region'}
          onClick={() => setOpenSheet(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`rtv-browse-sheet ${
              isLowRam ? '' : 'rtv-browse-sheet--rich p-3 sm:p-4'
            } ${
              allowAnim ? 'rtv-browse-sheet-anim' : ''
            } w-full max-w-2xl max-h-[86dvh] rounded-3xl flex flex-col overflow-hidden`}
          >
            {!isLowRam && (
              <>
                <div
                  className="rtv-browse-sheet-art"
                  aria-hidden="true"
                  style={{ backgroundImage: `url(${IMG_LIVETV_BROWSE_SHEET})` }}
                />
                <div className="rtv-browse-sheet-scrim" aria-hidden="true" />
              </>
            )}

            <div className="rtv-browse-sheet-inner rounded-2xl">
            {/* Sheet Header + Mode Switcher + Search */}
            <div className="rtv-browse-sheet-header p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenSheet('genre');
                      setFilterText('');
                      setSheetPage(1);
                    }}
                    className={`rounded-xl px-3.5 py-2 text-xs font-black cursor-pointer ${
                      openSheet === 'genre'
                        ? 'rtv-browse-action-primary'
                        : 'rtv-browse-action-idle'
                    }`}
                  >
                    📺 Genres ({enrichedGenres.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenSheet('region');
                      setFilterText('');
                      setSheetPage(1);
                    }}
                    className={`rounded-xl px-3.5 py-2 text-xs font-black cursor-pointer ${
                      openSheet === 'region'
                        ? 'rtv-browse-action-primary'
                        : 'rtv-browse-action-idle'
                    }`}
                  >
                    🌍 Regions ({enrichedRegions.length})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setOpenSheet(null)}
                  aria-label="Close directory"
                  className="rtv-browse-action-idle h-9 w-9 shrink-0 rounded-xl text-sm font-black flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {/* Instant Search Input */}
              <div className="relative">
                <input
                  ref={searchRef}
                  type="search"
                  dir="ltr"
                  value={filterText}
                  onChange={(e) => {
                    setFilterText(e.target.value);
                    setSheetPage(1);
                  }}
                  placeholder={
                    openSheet === 'genre'
                      ? 'Search genres or streaming networks (e.g. Sports, Pluto, News)...'
                      : 'Search cities, states, or countries (e.g. Sydney, Canada, UK)...'
                  }
                  style={{ direction: 'ltr', unicodeBidi: 'plaintext', textAlign: 'left' }}
                  className="rtv-browse-search w-full h-11 rounded-xl px-4 pr-10 text-xs sm:text-sm font-bold"
                />
                {filterText && (
                  <button
                    type="button"
                    onClick={() => {
                      setFilterText('');
                      setSheetPage(1);
                      searchRef.current?.focus();
                    }}
                    aria-label="Clear filter search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-black cursor-pointer"
                    style={{ color: 'var(--rtv-text-muted)' }}
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>

            {/* Grouped, Abundant, Spacious Selection Grid */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
              {groupedPage.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <p className="text-sm font-black">No matches found for &ldquo;{filterText}&rdquo;</p>
                  <button
                    type="button"
                    onClick={() => setFilterText('')}
                    className="rtv-browse-action-primary rounded-xl px-4 py-2 text-xs font-black cursor-pointer"
                  >
                    Show All {openSheet === 'genre' ? 'Genres' : 'Regions'}
                  </button>
                </div>
              ) : (
                groupedPage.map(([groupTitle, items]) => (
                  <div key={groupTitle} className="space-y-2">
                    <h4
                      className="text-[10.5px] font-black uppercase tracking-widest px-0.5"
                      style={{ color: 'var(--rtv-text-accent)' }}
                    >
                      {groupTitle}
                    </h4>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {items.map((item) => {
                        const isSelected =
                          openSheet === 'genre'
                            ? selectedGenre === item.id
                            : selectedRegion === item.id;
                        return (
                          <button
                            key={`${openSheet}-${item.id}`}
                            type="button"
                            onClick={() => {
                              if (openSheet === 'genre') onSelectGenre(item.id);
                              else onSelectRegion(item.id);
                              setOpenSheet(null);
                            }}
                            aria-pressed={isSelected}
                            className={`rtv-browse-tile ${
                              isSelected ? 'rtv-browse-tile--selected' : ''
                            } rounded-2xl px-3.5 ${
                              largeButtons ? 'py-3.5' : 'py-2.5'
                            } flex items-center justify-between gap-2.5 text-left cursor-pointer ${
                              allowAnim ? 'transition-all duration-150' : ''
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="text-lg shrink-0" aria-hidden="true">
                                {item.icon}
                              </span>
                              <div className="min-w-0">
                                <span className="block text-xs sm:text-sm font-black truncate">
                                  {item.id === 'All' ? 'All Regions' : item.label}
                                </span>
                                {isSelected && (
                                  <span
                                    className="block text-[9.5px] font-black uppercase tracking-wider"
                                    style={{ color: 'var(--rtv-text-accent)' }}
                                  >
                                    ✓ Currently Active
                                  </span>
                                )}
                              </div>
                            </div>

                            <span className="rtv-browse-count rounded-full px-2.5 py-0.5 text-[10.5px] font-black tabular-nums shrink-0">
                              {item.count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Lightweight Low-RAM Pagination + Footer */}
            <div className="rtv-browse-sheet-footer px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              {totalSheetPages > 1 ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={clampedSheetPage <= 1}
                    onClick={() => setSheetPage((p) => Math.max(1, p - 1))}
                    className="rtv-browse-action-idle rounded-xl px-3 py-1.5 text-xs font-extrabold cursor-pointer disabled:opacity-40"
                  >
                    ◀ Prev
                  </button>
                  <span
                    className="text-xs font-black tabular-nums"
                    style={{ color: 'var(--rtv-text-accent)' }}
                  >
                    {clampedSheetPage} / {totalSheetPages}
                  </span>
                  <button
                    type="button"
                    disabled={clampedSheetPage >= totalSheetPages}
                    onClick={() => setSheetPage((p) => Math.min(totalSheetPages, p + 1))}
                    className="rtv-browse-action-idle rounded-xl px-3 py-1.5 text-xs font-extrabold cursor-pointer disabled:opacity-40"
                  >
                    Next ▶
                  </button>
                </div>
              ) : (
                <span
                  className="text-[11px] font-bold"
                  style={{ color: 'var(--rtv-text-muted)' }}
                >
                  Tap any option to filter instantly • Esc to close
                </span>
              )}

              <button
                type="button"
                onClick={() => {
                  if (openSheet === 'genre') onSelectGenre('All Genres');
                  else onSelectRegion('All');
                  setOpenSheet(null);
                }}
                className="rtv-browse-action-primary rounded-xl px-4 py-1.5 text-xs font-black cursor-pointer"
              >
                Reset {openSheet === 'genre' ? 'Genre' : 'Region'}
              </button>
            </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});