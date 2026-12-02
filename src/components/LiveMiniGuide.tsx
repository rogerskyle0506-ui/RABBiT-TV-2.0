// src/components/LiveMiniGuide.tsx
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import type { AppTheme } from '@/lib/settings';
import {
  getClockFormat,
  formatAppTime,
} from '@/lib/settings';
import {
  getBackupStreamsForChannel,
  inferDynamicChannelGenre,
  isChannelQuarantined,
  type LiveChannel,
} from '@/lib/live-feed-service';
import { channelCategories } from '@/lib/channel-categories';
import {
  getChannelDescription,
  getChannelRichMeta,
  formatEpisodeCode,
  computeProgramProgressPct,
} from '@/lib/channel-descriptions';

export type MiniGuideMode = 'tune' | 'split';
type MiniQuickTab = 'all' | 'pinned' | 'fast' | 'slow';

const IMG_LIVEGUIDE_DRAWER_BG =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-liveguide-drawer-bg.jpg';
const IMG_CHANNEL_CARD_FRAME =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-livetv-channel-card-frame.jpg';
const IMG_INPUT_BAR_BG =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-search-input-bar-background.jpg';
const IMG_PILL_ACTIVE =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-active-crimson.jpg';
const IMG_PILL_INACTIVE =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-pill-inactive-dark.jpg';
const IMG_BTN_IDLE =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-player-button-action-idle.jpg';
const IMG_BTN_PLAY =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-button-play-primary.jpg';

const MINI_GUIDE_STYLES = `
  :root, html[data-theme="violet"] { --rabtv-mg-filter: hue-rotate(-78deg) saturate(1.12) brightness(1.02); }
  html[data-theme="red"] { --rabtv-mg-filter: hue-rotate(0deg) saturate(1.08) brightness(1.0); }
  html[data-theme="midnight"] { --rabtv-mg-filter: hue-rotate(-132deg) saturate(1.14) brightness(1.04); }
  html[data-theme="emerald"] { --rabtv-mg-filter: hue-rotate(154deg) saturate(1.10) brightness(1.02); }
  html[data-theme="amber"] { --rabtv-mg-filter: hue-rotate(28deg) saturate(1.14) brightness(1.04); }
  html[data-theme="cyan"] { --rabtv-mg-filter: hue-rotate(-154deg) saturate(1.12) brightness(1.04); }

  @keyframes rabtvMgSlideIn {
    from { transform: translateX(100%); opacity: 0.7; }
    to { transform: translateX(0); opacity: 1; }
  }
  .rabtv-mg-drawer-enter {
    animation: rabtvMgSlideIn 210ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }

  /* GPU-safe background-size plates (Zero Android Projector Skia border-image shrinkage!) */
  .rabtv-mg-input-shell {
    position: relative;
    overflow: hidden;
    background-color: #0c0a09;
    contain: layout paint;
  }
  .rabtv-mg-input-bg {
    position: absolute;
    inset: 0;
    background-image: url("${IMG_INPUT_BAR_BG}");
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    filter: var(--rabtv-mg-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-mg-pill-scroll {
    -webkit-mask-image: linear-gradient(to right, transparent 0%, black 12px, black calc(100% - 12px), transparent 100%);
    mask-image: linear-gradient(to right, transparent 0%, black 12px, black calc(100% - 12px), transparent 100%);
  }
  .rabtv-mg-pill {
    position: relative;
    overflow: hidden;
    background-color: #0c0a09;
    border: 0 !important;
    contain: layout paint;
    transition: transform 140ms ease, opacity 140ms ease;
  }
  .rabtv-mg-pill:hover { transform: scale(1.03); }
  .rabtv-mg-pill:active { transform: scale(0.96); }
  .rabtv-mg-pill-bg {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    filter: var(--rabtv-mg-filter);
    pointer-events: none;
    z-index: 0;
  }
  .rabtv-mg-row {
    position: relative;
    overflow: hidden;
    background-color: #0c0a09;
    contain: layout paint;
    transition: transform 150ms ease, filter 150ms ease;
  }
  .rabtv-mg-row:hover {
    transform: translateX(2px);
  }
  .rabtv-mg-row-bg {
    position: absolute;
    inset: 0;
    background-image: url("${IMG_CHANNEL_CARD_FRAME}");
    background-size: 100% 100%;
    background-position: center center;
    background-repeat: no-repeat;
    filter: var(--rabtv-mg-filter);
    pointer-events: none;
    z-index: 0;
  }
`;

export interface LiveMiniGuideProps {
  isOpen: boolean;
  mode: MiniGuideMode;
  appTheme: AppTheme;
  channels: LiveChannel[];
  currentStreamUrl: string;
  secondaryStreamUrl?: string;
  favoriteIds?: string[];
  isLowRam?: boolean;
  largeButtons?: boolean;
  reducedMotion?: boolean;
  onSelectChannel: (channel: LiveChannel) => void;
  onOpenSplitChannel?: (channel: LiveChannel) => void;
  onTogglePin?: (channelId: string, channelTitle: string) => void;
  onClose: () => void;
}

function normalizeText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function getGuideAccent(theme: AppTheme) {
  switch (theme) {
    case 'red':
      return {
        border: 'border-red-500/45',
        accent: 'text-red-300',
        activeRing: 'ring-2 ring-red-400/85',
        focusRing: 'ring-2 ring-red-300/90',
        badge: 'bg-red-950/80 border-red-400/45 text-red-200',
      };
    case 'midnight':
      return {
        border: 'border-blue-500/45',
        accent: 'text-sky-300',
        activeRing: 'ring-2 ring-sky-400/85',
        focusRing: 'ring-2 ring-sky-300/90',
        badge: 'bg-blue-950/80 border-sky-400/45 text-sky-200',
      };
    case 'emerald':
      return {
        border: 'border-emerald-500/45',
        accent: 'text-emerald-300',
        activeRing: 'ring-2 ring-emerald-400/85',
        focusRing: 'ring-2 ring-emerald-300/90',
        badge: 'bg-emerald-950/80 border-emerald-400/45 text-emerald-200',
      };
    case 'amber':
      return {
        border: 'border-amber-500/45',
        accent: 'text-amber-300',
        activeRing: 'ring-2 ring-amber-400/85',
        focusRing: 'ring-2 ring-amber-300/90',
        badge: 'bg-amber-950/80 border-amber-400/45 text-amber-200',
      };
    case 'cyan':
      return {
        border: 'border-cyan-500/45',
        accent: 'text-cyan-300',
        activeRing: 'ring-2 ring-cyan-400/85',
        focusRing: 'ring-2 ring-cyan-300/90',
        badge: 'bg-cyan-950/80 border-cyan-400/45 text-cyan-200',
      };
    case 'violet':
    default:
      return {
        border: 'border-violet-500/45',
        accent: 'text-violet-300',
        activeRing: 'ring-2 ring-violet-400/85',
        focusRing: 'ring-2 ring-violet-300/90',
        badge: 'bg-purple-950/80 border-violet-400/45 text-violet-200',
      };
  }
}

export function LiveMiniGuide({
  isOpen,
  mode,
  appTheme,
  channels,
  currentStreamUrl,
  secondaryStreamUrl,
  favoriteIds = [],
  isLowRam = false,
  largeButtons = false,
  reducedMotion = false,
  onSelectChannel,
  onOpenSplitChannel,
  onTogglePin,
  onClose,
}: LiveMiniGuideProps) {
  const [quickTab, setQuickTab] = useState<MiniQuickTab>('all');
  const [genre, setGenre] = useState<string>('All');
  const [regionFilter, setRegionFilter] = useState<string>('All');
  const [filterText, setFilterText] = useState<string>('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);
  const [clockText, setClockText] = useState<string>(() =>
    formatAppTime(new Date(), getClockFormat())
  );

  const inputRef = useRef<HTMLInputElement>(null);
  const genreScrollRef = useRef<HTMLDivElement>(null);
  const regionScrollRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const styles = useMemo(() => getGuideAccent(appTheme), [appTheme]);
  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const genres = useMemo(() => {
    const base = Object.keys(channelCategories);
    const extras = [
      'Movies',
      'Sports',
      'News',
      'Entertainment',
      'Kids & Family',
      'Comedy',
      'Crime & Mystery',
      'Documentary',
      'Music',
      'Classic TV',
      'Lifestyle & Food',
    ];
    return Array.from(new Set(['All', ...base, ...extras]));
  }, []);

  // Keep live guide clock fresh while drawer is open
  useEffect(() => {
    if (!isOpen) return;
    setClockText(formatAppTime(new Date(), getClockFormat()));
    const t = window.setInterval(() => {
      setClockText(formatAppTime(new Date(), getClockFormat()));
    }, 15000);
    return () => window.clearInterval(t);
  }, [isOpen]);

  // Verified playable channel pool:
  // - Zero dead/offline/quarantined/7flix/DRM feeds
  // - Preserves distinct regional editions (e.g. Seven Sydney vs Seven Melbourne!)
  // - Ranks Pinned first, then Fast HD (UP), then Slow (deprioritized)
  const verifiedPool = useMemo(() => {
    const seenKeys = new Set<string>();
    const clean: LiveChannel[] = [];

    for (const ch of channels) {
      const u = (ch.streamUrl || ch.url || '').trim();
      const hay = `${ch.displayTitle || ch.title || ''} ${ch.channelId || ''} ${u}`.toLowerCase();
      if (!u || hay.includes('7flix') || hay.includes('sevenflix')) continue;
      if (ch.health === 'offline' || ch.isQuarantined || isChannelQuarantined(ch.channelId)) continue;
      if (ch.isDrm) continue;

      const dedupKey = ch.canonicalUrl || ch.channelId || u;
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);
      clean.push(ch);
    }

    return clean.sort((a, b) => {
      const aPin = favoriteSet.has(a.channelId) || a.isFavorite ? 0 : 1;
      const bPin = favoriteSet.has(b.channelId) || b.isFavorite ? 0 : 1;
      if (aPin !== bPin) return aPin - bPin;
      const aSlow = a.health === 'slow' || a.isSlow ? 1 : 0;
      const bSlow = b.health === 'slow' || b.isSlow ? 1 : 0;
      if (aSlow !== bSlow) return aSlow - bSlow;
      return (a.displayTitle || a.title).localeCompare(b.displayTitle || b.title);
    });
  }, [channels, favoriteSet]);

  // Derive authentic regional market tabs present in the verified pool
  const availableRegions = useMemo(() => {
    const set = new Set<string>();
    for (const ch of verifiedPool) {
      if (ch.region?.marketLabel) set.add(ch.region.marketLabel);
    }
    return ['All', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [verifiedPool]);

  const tabCounts = useMemo(() => {
    let pinned = 0;
    let fast = 0;
    let slow = 0;
    for (const ch of verifiedPool) {
      if (favoriteSet.has(ch.channelId) || ch.isFavorite) pinned++;
      if (ch.health === 'slow' || ch.isSlow) slow++;
      else fast++;
    }
    return { all: verifiedPool.length, pinned, fast, slow };
  }, [verifiedPool, favoriteSet]);

  const filtered = useMemo(() => {
    let list = verifiedPool;

    if (quickTab === 'pinned') {
      list = list.filter((ch) => favoriteSet.has(ch.channelId) || ch.isFavorite);
    } else if (quickTab === 'fast') {
      list = list.filter((ch) => ch.health !== 'slow' && !ch.isSlow);
    } else if (quickTab === 'slow') {
      list = list.filter((ch) => ch.health === 'slow' || ch.isSlow);
    }

    if (regionFilter !== 'All') {
      list = list.filter((ch) => ch.region?.marketLabel === regionFilter);
    }

    if (genre !== 'All') {
      const allowed = new Set((channelCategories[genre] || []).map(normalizeText));
      const targetLower = genre.toLowerCase();
      list = list.filter((ch) => {
        if (allowed.size > 0 && allowed.has(normalizeText(ch.name || ch.title))) {
          return true;
        }
        if ((ch.category || '').toLowerCase() === targetLower) return true;
        if (ch.isDynamic) {
          return inferDynamicChannelGenre(ch.name || ch.title, ch.groupTitle).toLowerCase() === targetLower;
        }
        return false;
      });
    }

    const q = filterText.trim().toLowerCase();
    if (q) {
      list = list.filter((ch) => {
        const label = (ch.displayTitle || ch.title || '').toLowerCase();
        const market = (ch.region?.marketLabel || '').toLowerCase();
        const desc = (ch.description || '').toLowerCase();
        const prog = (ch.currentProgram?.title || '').toLowerCase();
        return (
          label.includes(q) ||
          market.includes(q) ||
          desc.includes(q) ||
          prog.includes(q) ||
          String(ch.channelNumber || '').includes(q)
        );
      });
    }

    return list;
  }, [verifiedPool, quickTab, regionFilter, genre, filterText, favoriteSet]);

  useEffect(() => {
    setFocusedIndex(-1);
  }, [quickTab, genre, regionFilter, filterText, isOpen]);

  const scrollFocusedIntoView = useCallback(
    (idx: number) => {
      const el = rowRefs.current[idx];
      if (el) {
        el.scrollIntoView({
          block: 'nearest',
          behavior: reducedMotion ? 'auto' : 'smooth',
        });
      }
    },
    [reducedMotion]
  );

  // Full TV Remote / Keyboard Navigation inside the Mini-Guide
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement as HTMLElement)?.tagName?.toLowerCase();
      const inInput = activeTag === 'input';

      if (e.key === 'Escape') {
        e.preventDefault();
        if (expandedId) setExpandedId(null);
        else onClose();
        return;
      }

      if (e.key === 'ArrowDown' && filtered.length > 0) {
        e.preventDefault();
        setFocusedIndex((prev) => {
          const next = (prev + 1) % filtered.length;
          scrollFocusedIntoView(next);
          return next;
        });
      } else if (e.key === 'ArrowUp' && filtered.length > 0) {
        e.preventDefault();
        setFocusedIndex((prev) => {
          const next = prev <= 0 ? filtered.length - 1 : prev - 1;
          scrollFocusedIntoView(next);
          return next;
        });
      } else if (!inInput && e.key === 'Enter' && focusedIndex >= 0 && filtered[focusedIndex]) {
        e.preventDefault();
        onSelectChannel(filtered[focusedIndex]);
        onClose();
      } else if (!inInput && (e.key === 'ArrowRight' || e.key === 'i' || e.key === 'I') && focusedIndex >= 0 && filtered[focusedIndex]) {
        e.preventDefault();
        const id = filtered[focusedIndex].channelId;
        setExpandedId((prev) => (prev === id ? null : id));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, expandedId, filtered, focusedIndex, onClose, onSelectChannel, scrollFocusedIntoView]);

  if (!isOpen) return null;

  const clockFormat = getClockFormat();

  return (
    <div
      className="rabtv-vidsrc-protected fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-label="Interactive Live TV Guide"
    >
      <style>{MINI_GUIDE_STYLES}</style>
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-xs"
        onClick={onClose}
      />

      <aside
        className={`${reducedMotion || isLowRam ? '' : 'rabtv-mg-drawer-enter'} relative z-10 w-full max-w-lg h-[100dvh] bg-[#0c0a09] border-l ${styles.border} ${
          isLowRam ? '' : 'backdrop-blur-xl'
        } flex flex-col overflow-hidden shadow-2xl px-3.5 sm:px-5`}
      >
        {/* Armored Vertical Drawer Background */}
        <div
          className="pointer-events-none absolute inset-0 bg-cover bg-bottom opacity-80"
          style={{
            backgroundImage: `url(${IMG_LIVEGUIDE_DRAWER_BG})`,
            backgroundSize: '100% 100%',
            filter: 'var(--rabtv-mg-filter)',
          }}
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-x-3 inset-y-0 bg-gradient-to-b from-[#0c0a09]/88 via-[#0c0a09]/76 to-[#0c0a09]/52"
          aria-hidden="true"
        />

        {/* Header + Clock + Verified Count */}
        <div className="relative z-10 px-1.5 pt-4 pb-3 border-b border-white/10 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-black text-white truncate drop-shadow">
                  {mode === 'split' ? 'Split Screen 2 Guide' : 'Interactive TV Guide'}
                </h2>
                <span className="rounded-full bg-black/75 border border-white/15 px-2 py-0.5 text-[10px] font-extrabold text-zinc-200 shrink-0">
                  🕒 {clockText}
                </span>
              </div>
              <p className={`text-[11px] font-bold truncate mt-0.5 ${styles.accent}`}>
                ✓ {filtered.length} verified working • Tap ℹ️ to preview or split
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Mini-Guide"
              className="rabtv-mg-pill h-8 w-8 shrink-0 rounded-xl text-xs font-black text-white cursor-pointer flex items-center justify-center"
            >
              <span
                className="rabtv-mg-pill-bg"
                aria-hidden="true"
                style={{ backgroundImage: `url(${IMG_BTN_IDLE})` }}
              />
              <span className="relative z-10">✕</span>
            </button>
          </div>

          {/* Interactive Quick Status / Favorites Filter Tabs */}
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                { id: 'all' as MiniQuickTab, label: `All (${tabCounts.all})` },
                { id: 'pinned' as MiniQuickTab, label: `★ (${tabCounts.pinned})` },
                { id: 'fast' as MiniQuickTab, label: `HD (${tabCounts.fast})` },
                { id: 'slow' as MiniQuickTab, label: `Slow (${tabCounts.slow})` },
              ]
            ).map((t) => {
              const active = quickTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setQuickTab(t.id)}
                  className="rabtv-mg-pill rounded-xl py-1.5 px-1.5 text-[10px] font-black text-white whitespace-nowrap truncate cursor-pointer"
                >
                  <span
                    className="rabtv-mg-pill-bg"
                    aria-hidden="true"
                    style={{
                      backgroundImage: `url(${active ? IMG_PILL_ACTIVE : IMG_PILL_INACTIVE})`,
                      opacity: active ? 0.98 : 0.85,
                    }}
                  />
                  <span className="relative z-10 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                    {t.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Armored Search Input (Matches Name, City/Region, Program & Description) */}
          <div className="rabtv-mg-input-shell rounded-xl">
            <div className="rabtv-mg-input-bg" aria-hidden="true" />
            <input
              ref={inputRef}
              type="search"
              dir="ltr"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Search channel, city, show or #..."
              style={{ direction: 'ltr', unicodeBidi: 'plaintext', textAlign: 'left' }}
              className="relative z-10 w-full h-10 bg-transparent px-5 pr-8 text-xs font-bold text-white placeholder-zinc-400 focus:outline-none"
            />
            {filterText && (
              <button
                type="button"
                onClick={() => {
                  setFilterText('');
                  inputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="absolute right-3.5 top-1/2 -translate-y-1/2 z-20 text-xs font-black text-zinc-400 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          {/* Genre Pill Strip */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Scroll genres left"
              onClick={() =>
                genreScrollRef.current?.scrollBy({
                  left: -160,
                  behavior: reducedMotion ? 'auto' : 'smooth',
                })
              }
              className="rabtv-mg-pill h-7 w-7 shrink-0 rounded-lg text-xs font-black text-white cursor-pointer flex items-center justify-center"
            >
              <span className="rabtv-mg-pill-bg" style={{ backgroundImage: `url(${IMG_BTN_IDLE})` }} />
              <span className="relative z-10">‹</span>
            </button>

            <div
              ref={genreScrollRef}
              className="rabtv-mg-pill-scroll flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto scrollbar-none px-2.5 py-0.5"
            >
              {genres.map((g) => {
                const active = genre === g;
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGenre(g)}
                    className="rabtv-mg-pill shrink-0 rounded-xl px-3 py-1.5 text-[10.5px] font-extrabold text-white whitespace-nowrap cursor-pointer"
                  >
                    <span
                      className="rabtv-mg-pill-bg"
                      aria-hidden="true"
                      style={{
                        backgroundImage: `url(${active ? IMG_PILL_ACTIVE : IMG_PILL_INACTIVE})`,
                        opacity: active ? 0.98 : 0.86,
                      }}
                    />
                    <span className="relative z-10 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                      {g}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              aria-label="Scroll genres right"
              onClick={() =>
                genreScrollRef.current?.scrollBy({
                  left: 160,
                  behavior: reducedMotion ? 'auto' : 'smooth',
                })
              }
              className="rabtv-mg-pill h-7 w-7 shrink-0 rounded-lg text-xs font-black text-white cursor-pointer flex items-center justify-center"
            >
              <span className="rabtv-mg-pill-bg" style={{ backgroundImage: `url(${IMG_BTN_IDLE})` }} />
              <span className="relative z-10">›</span>
            </button>
          </div>

          {/* Regional Market Quick-Filter Strip */}
          {availableRegions.length > 2 && (
            <div className="flex items-center gap-1">
              <div
                ref={regionScrollRef}
                className="rabtv-mg-pill-scroll flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto scrollbar-none px-1 py-0.5"
              >
                {availableRegions.map((reg) => {
                  const active = regionFilter === reg;
                  return (
                    <button
                      key={reg}
                      type="button"
                      onClick={() => setRegionFilter(reg)}
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[9.5px] font-extrabold whitespace-nowrap cursor-pointer transition ${
                        active
                          ? styles.badge
                          : 'bg-black/65 border-white/15 text-zinc-300 hover:text-white'
                      }`}
                    >
                      {reg === 'All' ? '🌍 All Regions' : `📍 ${reg}`}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Interactive TruTV Channel Rows with Inline Expandable Program & Regional Drawer */}
        <div className="relative z-10 flex-1 overflow-y-auto scrollbar-none px-1 py-3 space-y-2">
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-white/15 bg-black/75 p-6 text-center space-y-2">
              <p className="text-xs font-black text-white">
                No verified channels match these filters.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuickTab('all');
                  setGenre('All');
                  setRegionFilter('All');
                  setFilterText('');
                }}
                className={`rounded-xl border px-3 py-1.5 text-[11px] font-extrabold cursor-pointer ${styles.badge}`}
              >
                ↺ Reset Guide Filters
              </button>
            </div>
          ) : (
            filtered.map((ch, idx) => {
              const u = (ch.streamUrl || ch.url || '').trim();
              const isCurrent = Boolean(u && u === currentStreamUrl);
              const isSplit = Boolean(secondaryStreamUrl && u === secondaryStreamUrl);
              const isPinned = favoriteSet.has(ch.channelId) || Boolean(ch.isFavorite);
              const isSlow = ch.health === 'slow' || Boolean(ch.isSlow);
              const isExpanded = expandedId === ch.channelId;
              const isFocused = focusedIndex === idx;

              const displayTitle = ch.displayTitle || ch.title;
              const description =
                ch.description || getChannelDescription(ch.name || ch.title, ch);
              const nowProg = ch.currentProgram;
              const nextProg = ch.nextProgram;
              const progressPct = computeProgramProgressPct(nowProg);
              const nowEp = formatEpisodeCode(nowProg);

              const richMeta = isExpanded
                ? getChannelRichMeta(ch.name || ch.title, ch)
                : null;
              const regionalMirrors = isExpanded
                ? getBackupStreamsForChannel(ch.channelId).slice(0, 4)
                : [];

              const fmtTime = (iso?: string) => {
                if (!iso) return null;
                const ms = Date.parse(iso);
                return Number.isNaN(ms)
                  ? null
                  : formatAppTime(new Date(ms), clockFormat);
              };

              return (
                <div
                  key={ch.channelId || `${u}-${idx}`}
                  ref={(el) => {
                    rowRefs.current[idx] = el;
                  }}
                  className={`rabtv-mg-row w-full rounded-2xl p-2.5 sm:p-3 space-y-2 ${
                    isCurrent || isSplit
                      ? styles.activeRing
                      : isFocused
                        ? styles.focusRing
                        : ''
                  }`}
                >
                  <div className="rabtv-mg-row-bg" aria-hidden="true" />

                  <div className="relative z-10 flex items-center gap-2.5">
                    {/* Clickable Main Channel Tune Button */}
                    <button
                      type="button"
                      onClick={() => {
                        onSelectChannel(ch);
                        onClose();
                      }}
                      className="flex items-center gap-2.5 flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="relative h-11 w-14 shrink-0 rounded-xl bg-black/90 border border-white/15 p-1.5 flex items-center justify-center overflow-hidden">
                        {ch.logo ? (
                          <img
                            src={ch.logo}
                            alt={displayTitle}
                            loading="lazy"
                            className="max-h-full max-w-full object-contain"
                          />
                        ) : (
                          <span className={`text-[9.5px] font-black ${styles.accent}`}>
                            LIVE
                          </span>
                        )}
                        {ch.channelNumber !== undefined && (
                          <span className="absolute top-0.5 left-0.5 rounded bg-black/85 px-1 text-[8px] font-mono font-black text-zinc-300">
                            {ch.channelNumber}
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                              isSlow ? 'bg-amber-400' : 'bg-emerald-400 animate-pulse'
                            }`}
                          />
                          <p className="text-xs font-black text-white truncate">
                            {displayTitle}
                          </p>
                          {isPinned && (
                            <span className="text-[10px] text-amber-300 shrink-0">★</span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap text-[9.5px]">
                          {ch.region?.marketLabel && (
                            <span className={`font-extrabold ${styles.accent}`}>
                              📍 {ch.region.marketLabel}
                            </span>
                          )}
                          {isSlow && (
                            <span className="rounded bg-amber-950/90 border border-amber-400/50 px-1 text-[8.5px] font-black text-amber-200">
                              SLOW
                            </span>
                          )}
                          {ch.resolution && (
                            <span className="rounded bg-black/80 border border-white/15 px-1 text-[8.5px] font-black text-cyan-200">
                              {ch.resolution.split('x')[1]}p
                            </span>
                          )}
                        </div>

                        {nowProg?.title ? (
                          <div className="space-y-0.5">
                            <p className="text-[10px] font-bold text-emerald-300 truncate">
                              ● {nowProg.title}
                              {nowEp ? ` (${nowEp})` : ''}
                            </p>
                            {progressPct !== null && (
                              <div className="h-1 w-full rounded-full bg-white/15 overflow-hidden">
                                <div
                                  className="h-full bg-emerald-400"
                                  style={{ width: `${progressPct}%` }}
                                />
                              </div>
                            )}
                          </div>
                        ) : (
                          <p className="text-[10px] text-zinc-300/90 line-clamp-1">
                            {description}
                          </p>
                        )}
                      </div>
                    </button>

                    {/* Right Interactive Action Buttons */}
                    <div className="flex items-center gap-1 shrink-0">
                      {onTogglePin && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onTogglePin(ch.channelId, displayTitle);
                          }}
                          title={isPinned ? 'Unpin Favorite' : 'Pin Favorite'}
                          aria-label={isPinned ? `Unpin ${displayTitle}` : `Pin ${displayTitle}`}
                          className={`h-7 w-7 rounded-lg border text-xs flex items-center justify-center cursor-pointer transition ${
                            isPinned
                              ? styles.badge
                              : 'bg-black/75 border-white/15 text-zinc-400 hover:text-white'
                          }`}
                        >
                          {isPinned ? '★' : '☆'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedId((prev) => (prev === ch.channelId ? null : ch.channelId));
                        }}
                        aria-expanded={isExpanded}
                        title="Expand Channel Info & Options"
                        className={`h-7 w-7 rounded-lg border text-[11px] font-black flex items-center justify-center cursor-pointer transition ${
                          isExpanded
                            ? styles.badge
                            : 'bg-black/75 border-white/15 text-zinc-200 hover:text-white'
                        }`}
                      >
                        {isExpanded ? '▴' : 'i'}
                      </button>
                      <span
                        className={`w-4 text-center text-xs font-black ${
                          largeButtons ? 'text-sm' : ''
                        } ${styles.accent}`}
                      >
                        {isCurrent ? '●' : isSplit ? '2' : '▶'}
                      </span>
                    </div>
                  </div>

                  {/* Inline Expandable Interactive Preview Drawer */}
                  {isExpanded && richMeta && (
                    <div className="relative z-10 rounded-xl border border-white/15 bg-black/82 p-3 space-y-2.5 text-left">
                      <p className="text-[11px] text-zinc-200 leading-relaxed">
                        {richMeta.description}
                      </p>

                      {richMeta.region && (
                        <div className="text-[10px] text-zinc-400 space-y-0.5">
                          <p className="font-bold text-zinc-200">
                            📍 {richMeta.region.marketLabel} • {richMeta.region.country} ({richMeta.region.timezone})
                          </p>
                          {richMeta.region.sportsFocus && (
                            <p className="text-emerald-300 font-semibold">
                              🏆 {richMeta.region.sportsFocus}
                            </p>
                          )}
                        </div>
                      )}

                      {nowProg?.title && (
                        <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/25 px-2.5 py-1.5 space-y-0.5">
                          <p className="text-[9.5px] font-black uppercase text-emerald-300">
                            ● On Now{fmtTime(nowProg.startTime) ? ` • ${fmtTime(nowProg.startTime)}` : ''}
                            {nowEp ? ` • ${nowEp}` : ''}
                          </p>
                          <p className="text-[11px] font-black text-white">{nowProg.title}</p>
                          {nowProg.episodeTitle && (
                            <p className="text-[10px] text-zinc-300">{nowProg.episodeTitle}</p>
                          )}
                          {nowProg.synopsis && (
                            <p className="text-[10px] text-zinc-400">{nowProg.synopsis}</p>
                          )}
                        </div>
                      )}

                      {nextProg?.title && (
                        <div className="rounded-lg border border-white/12 bg-black/60 px-2.5 py-1.5">
                          <p className="text-[9.5px] font-black uppercase text-zinc-400">
                            Up Next{fmtTime(nextProg.startTime) ? ` • ${fmtTime(nextProg.startTime)}` : ''}
                          </p>
                          <p className="text-[11px] font-bold text-zinc-100">{nextProg.title}</p>
                        </div>
                      )}

                      {regionalMirrors.length > 0 && (
                        <div className="space-y-1">
                          <p className="text-[9.5px] font-black uppercase tracking-wider text-zinc-400">
                            Other Verified Regional Editions:
                          </p>
                          <div className="flex flex-wrap gap-1">
                            {regionalMirrors.map((alt) => (
                              <button
                                key={alt.channelId}
                                type="button"
                                onClick={() => {
                                  onSelectChannel(alt);
                                  onClose();
                                }}
                                className="rounded-lg border border-white/15 bg-white/5 hover:bg-white/15 px-2 py-1 text-[10px] font-bold text-zinc-200 hover:text-white cursor-pointer"
                              >
                                ▶ {alt.region?.marketLabel || alt.displayTitle}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="flex items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectChannel(ch);
                            onClose();
                          }}
                          className="rabtv-mg-pill flex-1 rounded-xl py-2 text-[11px] font-black uppercase tracking-wider text-white cursor-pointer"
                        >
                          <span
                            className="rabtv-mg-pill-bg"
                            aria-hidden="true"
                            style={{ backgroundImage: `url(${IMG_BTN_PLAY})` }}
                          />
                          <span className="relative z-10">
                            {mode === 'split' ? '◫ Load Screen 2' : '▶ Tune Now'}
                          </span>
                        </button>

                        {mode === 'tune' && !isLowRam && onOpenSplitChannel && !isCurrent && (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenSplitChannel(ch);
                              onClose();
                            }}
                            className="rabtv-mg-pill rounded-xl px-3 py-2 text-[10.5px] font-extrabold text-cyan-200 cursor-pointer"
                          >
                            <span
                              className="rabtv-mg-pill-bg"
                              aria-hidden="true"
                              style={{ backgroundImage: `url(${IMG_BTN_IDLE})` }}
                            />
                            <span className="relative z-10">◫ Split</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Interactive Remote / Keyboard Footer Hint */}
        <div className="relative z-10 px-2 py-2.5 border-t border-white/10 bg-[#0c0a09]/90 flex items-center justify-between text-[10px] font-bold text-zinc-300">
          <span>↑↓ Navigate • Enter Tune • i Info</span>
          <span>Esc Close</span>
        </div>
      </aside>
    </div>
  );
}
