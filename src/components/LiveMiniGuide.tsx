// src/components/LiveMiniGuide.tsx
import React, { useState, useEffect, useMemo, useRef, useCallback, memo } from 'react';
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
import {
  LIVE_EPG_UPDATED_EVENT,
  syncLiveEpgGuide,
  getChannelNowNext,
  formatGuideTimeRange,
  formatEndsAtLabel,
} from '@/lib/live-epg-service';
import { channelCategories } from '@/lib/channel-categories';
import {
  getChannelDescription,
  getChannelRichMeta,
  formatEpisodeCode,
} from '@/lib/channel-descriptions';

export type MiniGuideMode = 'tune' | 'split';
type MiniQuickTab = 'all' | 'pinned' | 'fast' | 'slow';

const IMG_LIVEGUIDE_DRAWER_BG =
  'https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-liveguide-drawer-bg.jpg';

const MINI_GUIDE_STYLES = `
  :root, html[data-theme="violet"] {
    --rabtv-mg-filter: hue-rotate(-78deg) saturate(1.12) brightness(1.02);
    --rabtv-mg-accent: rgb(167, 139, 250);
    --rabtv-mg-border: rgba(139, 92, 246, 0.34);
    --rabtv-mg-border-strong: rgba(196, 181, 253, 0.85);
    --rabtv-mg-bg: rgba(10, 8, 20, 0.94);
    --rabtv-mg-row: rgba(17, 12, 34, 0.88);
    --rabtv-mg-row-active: rgba(46, 24, 88, 0.92);
  }
  html[data-theme="red"] {
    --rabtv-mg-filter: hue-rotate(0deg) saturate(1.08) brightness(1.0);
    --rabtv-mg-accent: rgb(248, 113, 113);
    --rabtv-mg-border: rgba(239, 68, 68, 0.34);
    --rabtv-mg-border-strong: rgba(252, 165, 165, 0.85);
    --rabtv-mg-bg: rgba(12, 8, 9, 0.94);
    --rabtv-mg-row: rgba(24, 11, 13, 0.88);
    --rabtv-mg-row-active: rgba(74, 18, 24, 0.92);
  }
  html[data-theme="midnight"] {
    --rabtv-mg-filter: hue-rotate(-132deg) saturate(1.14) brightness(1.04);
    --rabtv-mg-accent: rgb(56, 189, 248);
    --rabtv-mg-border: rgba(59, 130, 246, 0.36);
    --rabtv-mg-border-strong: rgba(125, 211, 252, 0.85);
    --rabtv-mg-bg: rgba(7, 11, 22, 0.94);
    --rabtv-mg-row: rgba(12, 22, 44, 0.88);
    --rabtv-mg-row-active: rgba(20, 48, 94, 0.92);
  }
  html[data-theme="emerald"] {
    --rabtv-mg-filter: hue-rotate(154deg) saturate(1.10) brightness(1.02);
    --rabtv-mg-accent: rgb(52, 211, 153);
    --rabtv-mg-border: rgba(16, 185, 129, 0.36);
    --rabtv-mg-border-strong: rgba(110, 231, 183, 0.85);
    --rabtv-mg-bg: rgba(6, 15, 12, 0.94);
    --rabtv-mg-row: rgba(10, 28, 22, 0.88);
    --rabtv-mg-row-active: rgba(16, 62, 46, 0.92);
  }
  html[data-theme="amber"] {
    --rabtv-mg-filter: hue-rotate(28deg) saturate(1.14) brightness(1.04);
    --rabtv-mg-accent: rgb(251, 191, 36);
    --rabtv-mg-border: rgba(245, 158, 11, 0.36);
    --rabtv-mg-border-strong: rgba(253, 224, 71, 0.85);
    --rabtv-mg-bg: rgba(16, 12, 7, 0.94);
    --rabtv-mg-row: rgba(30, 21, 9, 0.88);
    --rabtv-mg-row-active: rgba(72, 46, 14, 0.92);
  }
  html[data-theme="cyan"] {
    --rabtv-mg-filter: hue-rotate(-154deg) saturate(1.12) brightness(1.04);
    --rabtv-mg-accent: rgb(34, 211, 238);
    --rabtv-mg-border: rgba(6, 182, 212, 0.36);
    --rabtv-mg-border-strong: rgba(103, 232, 249, 0.85);
    --rabtv-mg-bg: rgba(6, 14, 18, 0.94);
    --rabtv-mg-row: rgba(10, 26, 34, 0.88);
    --rabtv-mg-row-active: rgba(16, 56, 72, 0.92);
  }

  @keyframes rabtvMgSlideIn {
    from { transform: translateX(36px); opacity: 0.4; }
    to { transform: translateX(0); opacity: 1; }
  }
  .rabtv-mg-drawer-enter {
    animation: rabtvMgSlideIn 150ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }

  .rabtv-mg-pill-scroll {
    -webkit-mask-image: linear-gradient(to right, transparent 0%, black 10px, black calc(100% - 10px), transparent 100%);
    mask-image: linear-gradient(to right, transparent 0%, black 10px, black calc(100% - 10px), transparent 100%);
  }

  /* Lightweight GPU-friendly theme-token row (Zero per-row image/hue-rotate storms!) */
  .rabtv-mg-fast-row {
    position: relative;
    background: var(--rabtv-mg-row);
    border: 1px solid var(--rabtv-mg-border);
    contain: layout style paint;
  }
  .rabtv-mg-fast-row:hover {
    border-color: var(--rabtv-mg-border-strong);
  }
  .rabtv-mg-fast-row--active {
    background: var(--rabtv-mg-row-active);
    border: 1.5px solid var(--rabtv-mg-border-strong);
  }
  .rabtv-mg-fast-row::before {
    content: "";
    position: absolute;
    left: 0;
    top: 16%;
    bottom: 16%;
    width: 3px;
    border-radius: 9999px;
    background: var(--rabtv-mg-accent);
    opacity: 0.7;
    pointer-events: none;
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
        focusRing: 'ring-2 ring-red-300/90',
        badge: 'bg-red-950/85 border-red-400/50 text-red-200',
        tabActive: 'bg-red-600/85 border-red-300/75 text-white',
      };
    case 'midnight':
      return {
        border: 'border-blue-500/45',
        accent: 'text-sky-300',
        focusRing: 'ring-2 ring-sky-300/90',
        badge: 'bg-blue-950/85 border-sky-400/50 text-sky-200',
        tabActive: 'bg-blue-600/85 border-sky-300/75 text-white',
      };
    case 'emerald':
      return {
        border: 'border-emerald-500/45',
        accent: 'text-emerald-300',
        focusRing: 'ring-2 ring-emerald-300/90',
        badge: 'bg-emerald-950/85 border-emerald-400/50 text-emerald-200',
        tabActive: 'bg-emerald-600/85 border-emerald-300/75 text-white',
      };
    case 'amber':
      return {
        border: 'border-amber-500/45',
        accent: 'text-amber-300',
        focusRing: 'ring-2 ring-amber-300/90',
        badge: 'bg-amber-950/85 border-amber-400/50 text-amber-200',
        tabActive: 'bg-amber-600/85 border-amber-300/75 text-white',
      };
    case 'cyan':
      return {
        border: 'border-cyan-500/45',
        accent: 'text-cyan-300',
        focusRing: 'ring-2 ring-cyan-300/90',
        badge: 'bg-cyan-950/85 border-cyan-400/50 text-cyan-200',
        tabActive: 'bg-cyan-600/85 border-cyan-300/75 text-white',
      };
    case 'violet':
    default:
      return {
        border: 'border-violet-500/45',
        accent: 'text-violet-300',
        focusRing: 'ring-2 ring-violet-300/90',
        badge: 'bg-purple-950/85 border-violet-400/50 text-violet-200',
        tabActive: 'bg-violet-600/85 border-violet-300/75 text-white',
      };
  }
}

/**
 * Zero-Idle-Cost Outer Gate:
 * When `isOpen === false`, executes ZERO memos, ZERO loops, and ZERO effects
 * even when live-player ticks once per second!
 */
export const LiveMiniGuide = memo(function LiveMiniGuide(props: LiveMiniGuideProps) {
  if (!props.isOpen) return null;
  return <LiveMiniGuideDrawer {...props} />;
});

function LiveMiniGuideDrawer({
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
  const initialBatch = isLowRam ? 16 : 24;
  const [quickTab, setQuickTab] = useState<MiniQuickTab>('all');
  const [genre, setGenre] = useState<string>('All');
  const [regionFilter, setRegionFilter] = useState<string>('All');
  const [filterText, setFilterText] = useState<string>('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);
  const [visibleCount, setVisibleCount] = useState<number>(initialBatch);
  const [epgTick, setEpgTick] = useState<number>(() => Date.now());
  const [clockText, setClockText] = useState<string>(() =>
    formatAppTime(new Date(), getClockFormat())
  );

  const inputRef = useRef<HTMLInputElement>(null);
  const genreScrollRef = useRef<HTMLDivElement>(null);
  const regionScrollRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const styles = useMemo(() => getGuideAccent(appTheme), [appTheme]);
  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const clockFormat = getClockFormat();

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

  // Background EPG sync + 30s live progress tick (NEVER blocks drawer open!)
  useEffect(() => {
    const onEpg = () => setEpgTick(Date.now());
    window.addEventListener(LIVE_EPG_UPDATED_EVENT, onEpg);
    void syncLiveEpgGuide(false);

    const t = window.setInterval(() => {
      setClockText(formatAppTime(new Date(), getClockFormat()));
      setEpgTick(Date.now());
    }, 30000);

    return () => {
      window.removeEventListener(LIVE_EPG_UPDATED_EVENT, onEpg);
      window.clearInterval(t);
    };
  }, []);

  // Fast deduplicated verified pool (zero dead/7flix/DRM feeds)
  const verifiedPool = useMemo(() => {
    const seenKeys = new Set<string>();
    const clean: LiveChannel[] = [];

    for (const ch of channels) {
      const u = (ch.streamUrl || ch.url || '').trim();
      if (!u || ch.isDrm || ch.health === 'offline' || ch.isQuarantined) continue;
      if (isChannelQuarantined(ch.channelId)) continue;
      const lowerName = (ch.name || ch.title || '').toLowerCase();
      if (lowerName.includes('7flix') || lowerName.includes('sevenflix')) continue;

      const dedupKey = ch.canonicalUrl || ch.channelId || u;
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);
      clean.push(ch);
    }

    return clean.sort((a, b) => {
      // Pin currently playing channel to top for immediate context!
      const aCur = (a.streamUrl || a.url || '').trim() === currentStreamUrl ? 0 : 1;
      const bCur = (b.streamUrl || b.url || '').trim() === currentStreamUrl ? 0 : 1;
      if (aCur !== bCur) return aCur - bCur;
      const aPin = favoriteSet.has(a.channelId) || a.isFavorite ? 0 : 1;
      const bPin = favoriteSet.has(b.channelId) || b.isFavorite ? 0 : 1;
      if (aPin !== bPin) return aPin - bPin;
      const aSlow = a.health === 'slow' || a.isSlow ? 1 : 0;
      const bSlow = b.health === 'slow' || b.isSlow ? 1 : 0;
      if (aSlow !== bSlow) return aSlow - bSlow;
      return (a.displayTitle || a.title).localeCompare(b.displayTitle || b.title);
    });
  }, [channels, favoriteSet, currentStreamUrl]);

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
        const guide = getChannelNowNext(ch, epgTick);
        const progTitle = (guide.now?.title || '').toLowerCase();
        const nextTitle = (guide.next?.title || '').toLowerCase();
        return (
          label.includes(q) ||
          market.includes(q) ||
          progTitle.includes(q) ||
          nextTitle.includes(q) ||
          String(ch.channelNumber || '').includes(q)
        );
      });
    }

    return list;
  }, [verifiedPool, quickTab, regionFilter, genre, filterText, favoriteSet, epgTick]);

  // Reset rendered window cleanly when filter changes so drawer stays ultra-snappy!
  useEffect(() => {
    setVisibleCount(initialBatch);
    setFocusedIndex(-1);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [quickTab, genre, regionFilter, filterText, initialBatch]);

  const renderedSlice = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount]
  );

  const hasMoreRows = visibleCount < filtered.length;

  // Incremental Infinite Scroll Observer (renders next 24 rows effortlessly as user scrolls)
  useEffect(() => {
    if (!hasMoreRows || isLowRam) return;
    const sentinel = loadMoreSentinelRef.current;
    const root = scrollContainerRef.current;
    if (!sentinel || !root || typeof IntersectionObserver === 'undefined') return;

    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => Math.min(filtered.length, prev + 28));
        }
      },
      { root, rootMargin: '220px' }
    );
    io.observe(sentinel);
    return () => io.disconnect();
  }, [hasMoreRows, isLowRam, filtered.length]);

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

  // Full TV Remote / Keyboard Navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement as HTMLElement)?.tagName?.toLowerCase();
      const inInput = activeTag === 'input';

      if (e.key === 'Escape') {
        e.preventDefault();
        if (expandedId) setExpandedId(null);
        else onClose();
        return;
      }

      if (e.key === 'ArrowDown' && renderedSlice.length > 0) {
        e.preventDefault();
        setFocusedIndex((prev) => {
          const next = Math.min(filtered.length - 1, prev + 1);
          if (next >= visibleCount - 4 && hasMoreRows) {
            setVisibleCount((v) => Math.min(filtered.length, v + 24));
          }
          scrollFocusedIntoView(next);
          return next;
        });
      } else if (e.key === 'ArrowUp' && renderedSlice.length > 0) {
        e.preventDefault();
        setFocusedIndex((prev) => {
          const next = Math.max(0, prev - 1);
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
  }, [expandedId, filtered, renderedSlice.length, focusedIndex, visibleCount, hasMoreRows, onClose, onSelectChannel, scrollFocusedIntoView]);

  return (
    <div
      className="rabtv-vidsrc-protected fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-label="Interactive Live TV Guide"
    >
      <style>{MINI_GUIDE_STYLES}</style>
      <div
        className="fixed inset-0 bg-black/72"
        onClick={onClose}
      />

      <aside
        style={{ background: 'var(--rabtv-mg-bg)' }}
        className={`${reducedMotion || isLowRam ? '' : 'rabtv-mg-drawer-enter'} relative z-10 w-full max-w-lg h-[100dvh] border-l ${styles.border} flex flex-col overflow-hidden shadow-2xl px-3.5 sm:px-5`}
      >
        {/* Single Lightweight Drawer Background (Skipped in Low-RAM mode) */}
        {!isLowRam && (
          <>
            <div
              className="pointer-events-none absolute inset-0 bg-cover bg-bottom opacity-35"
              style={{
                backgroundImage: `url(${IMG_LIVEGUIDE_DRAWER_BG})`,
                backgroundSize: '100% 100%',
                filter: 'var(--rabtv-mg-filter)',
              }}
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/80 via-black/70 to-black/55"
              aria-hidden="true"
            />
          </>
        )}

        {/* Header + Clock + Verified Count */}
        <div className="relative z-10 px-1 pt-4 pb-3 border-b border-white/10 space-y-2.5 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-black text-white truncate">
                  {mode === 'split' ? 'Split Screen 2 Guide' : 'Live TV Guide'}
                </h2>
                <span className="rounded-full bg-black/75 border border-white/15 px-2 py-0.5 text-[10px] font-extrabold text-zinc-200 shrink-0 tabular-nums">
                  🕒 {clockText}
                </span>
              </div>
              <p className={`text-[11px] font-bold truncate mt-0.5 ${styles.accent}`}>
                ✓ {filtered.length} channels • Instant zap & live show times
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Mini-Guide"
              className="h-8 w-8 shrink-0 rounded-xl border border-white/20 bg-black/75 hover:bg-white/15 text-xs font-black text-white cursor-pointer flex items-center justify-center"
            >
              ✕
            </button>
          </div>

          {/* Quick Tabs */}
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
                  className={`rounded-xl border py-1.5 px-1.5 text-[10px] font-black whitespace-nowrap truncate cursor-pointer transition ${
                    active
                      ? styles.tabActive
                      : 'bg-black/70 border-white/15 text-zinc-200 hover:bg-white/10'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* Search Input (Matches Channel, City, OR Currently Airing Show!) */}
          <div className="relative">
            <input
              ref={inputRef}
              type="search"
              dir="ltr"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Search channel, show on now, city or #..."
              style={{ direction: 'ltr', unicodeBidi: 'plaintext', textAlign: 'left' }}
              className="w-full h-9 rounded-xl border border-white/20 bg-black/80 px-3.5 pr-8 text-xs font-bold text-white placeholder-zinc-400 focus:outline-none focus:border-white/50"
            />
            {filterText && (
              <button
                type="button"
                onClick={() => {
                  setFilterText('');
                  inputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-black text-zinc-400 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          {/* Genre Strip */}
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
              className="h-7 w-7 shrink-0 rounded-lg border border-white/15 bg-black/75 text-xs font-black text-white cursor-pointer flex items-center justify-center"
            >
              ‹
            </button>

            <div
              ref={genreScrollRef}
              className="rabtv-mg-pill-scroll flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto scrollbar-none px-2 py-0.5"
            >
              {genres.map((g) => {
                const active = genre === g;
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGenre(g)}
                    className={`shrink-0 rounded-xl border px-2.5 py-1 text-[10.5px] font-extrabold whitespace-nowrap cursor-pointer transition ${
                      active
                        ? styles.tabActive
                        : 'bg-black/70 border-white/15 text-zinc-200 hover:bg-white/10'
                    }`}
                  >
                    {g}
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
              className="h-7 w-7 shrink-0 rounded-lg border border-white/15 bg-black/75 text-xs font-black text-white cursor-pointer flex items-center justify-center"
            >
              ›
            </button>
          </div>

          {/* Region Pills */}
          {availableRegions.length > 2 && (
            <div
              ref={regionScrollRef}
              className="rabtv-mg-pill-scroll flex items-center gap-1.5 overflow-x-auto scrollbar-none px-1 py-0.5"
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
          )}
        </div>

        {/* Fast Windowed Channel List with Real-Time Now/Next TV Guide Info */}
        <div
          ref={scrollContainerRef}
          className="relative z-10 flex-1 overflow-y-auto scrollbar-none px-0.5 py-2.5 space-y-2"
        >
          {renderedSlice.length === 0 ? (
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
            <>
              {renderedSlice.map((ch, idx) => {
                const u = (ch.streamUrl || ch.url || '').trim();
                const isCurrent = Boolean(u && u === currentStreamUrl);
                const isSplit = Boolean(secondaryStreamUrl && u === secondaryStreamUrl);
                const isPinned = favoriteSet.has(ch.channelId) || Boolean(ch.isFavorite);
                const isSlow = ch.health === 'slow' || Boolean(ch.isSlow);
                const isExpanded = expandedId === ch.channelId;
                const isFocused = focusedIndex === idx;

                const displayTitle = ch.displayTitle || ch.title;
                const guide = getChannelNowNext(ch, epgTick);
                const nowProg = guide.now;
                const nextProg = guide.next;
                const nowEp = formatEpisodeCode(nowProg);
                const endsLabel = formatEndsAtLabel(nowProg, clockFormat);
                const nowRange = formatGuideTimeRange(nowProg, clockFormat);
                const nextStartStr = nextProg?.startMs
                  ? formatAppTime(new Date(nextProg.startMs), clockFormat)
                  : null;

                const richMeta = isExpanded
                  ? getChannelRichMeta(ch.name || ch.title, ch)
                  : null;
                const regionalMirrors = isExpanded
                  ? getBackupStreamsForChannel(ch.channelId).slice(0, 4)
                  : [];

                return (
                  <div
                    key={ch.channelId || `${u}-${idx}`}
                    ref={(el) => {
                      rowRefs.current[idx] = el;
                    }}
                    className={`rabtv-mg-fast-row ${
                      isCurrent || isSplit ? 'rabtv-mg-fast-row--active' : ''
                    } ${isFocused ? styles.focusRing : ''} w-full rounded-2xl p-2.5 pl-3.5 space-y-2`}
                  >
                    <div className="flex items-center gap-2.5">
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
                              decoding="async"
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
                                isSlow ? 'bg-amber-400' : 'bg-emerald-400'
                              }`}
                            />
                            <p className="text-xs font-black text-white truncate">
                              {displayTitle}
                            </p>
                            {isCurrent && (
                              <span className={`rounded px-1 text-[8.5px] font-black uppercase border ${styles.badge}`}>
                                Playing
                              </span>
                            )}
                            {isPinned && (
                              <span className="text-[10px] text-amber-300 shrink-0">★</span>
                            )}
                          </div>

                          {/* Real-Time TV Guide: Currently Playing Show + Ends At + Progress Bar! */}
                          {nowProg?.title ? (
                            <div className="space-y-1 pt-0.5">
                              <p className="text-[10.5px] font-extrabold text-emerald-300 truncate">
                                ● {nowProg.title}
                                {nowEp ? ` (${nowEp})` : ''}
                              </p>
                              <div className="flex items-center justify-between gap-2 text-[9.5px] text-zinc-300">
                                <span className="truncate">
                                  {endsLabel || nowRange || 'On Now'}
                                </span>
                                {nextProg?.title && (
                                  <span className="truncate text-zinc-400 max-w-[48%] text-right">
                                    Next: {nextProg.title}
                                  </span>
                                )}
                              </div>
                              {nowProg.endMs > nowProg.startMs && (
                                <div className="h-1 w-full rounded-full bg-white/15 overflow-hidden">
                                  <div
                                    className="h-full bg-emerald-400"
                                    style={{ width: `${nowProg.progressPct}%` }}
                                  />
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 flex-wrap text-[9.5px]">
                              {ch.region?.marketLabel && (
                                <span className={`font-extrabold ${styles.accent}`}>
                                  📍 {ch.region.marketLabel}
                                </span>
                              )}
                              <span className="text-zinc-400 truncate">
                                {ch.description || getChannelDescription(ch.name || ch.title, ch)}
                              </span>
                            </div>
                          )}
                        </div>
                      </button>

                      {/* Right Quick Actions */}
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
                            className={`h-7 w-7 rounded-lg border text-xs flex items-center justify-center cursor-pointer ${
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
                          title="Schedule, Info & Split Screen"
                          className={`h-7 w-7 rounded-lg border text-[11px] font-black flex items-center justify-center cursor-pointer ${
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

                    {/* Expanded TV Guide Schedule & Channel Actions */}
                    {isExpanded && richMeta && (
                      <div className="rounded-xl border border-white/15 bg-black/82 p-3 space-y-2.5 text-left">
                        {nowProg?.title && (
                          <div className="rounded-lg border border-emerald-500/35 bg-emerald-950/25 px-2.5 py-2 space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[9.5px] font-black uppercase text-emerald-300">
                              <span>● On Now {nowRange ? `• ${nowRange}` : ''}</span>
                              {endsLabel && <span className="text-zinc-200">{endsLabel}</span>}
                            </div>
                            <p className="text-xs font-black text-white">
                              {nowProg.title}
                              {nowEp ? ` (${nowEp})` : ''}
                            </p>
                            {nowProg.episodeTitle && (
                              <p className="text-[10.5px] font-semibold text-zinc-200">
                                {nowProg.episodeTitle}
                              </p>
                            )}
                            {nowProg.synopsis && (
                              <p className="text-[10px] text-zinc-400 leading-snug">
                                {nowProg.synopsis}
                              </p>
                            )}
                          </div>
                        )}

                        {guide.upcoming.length > 0 && (
                          <div className="space-y-1">
                            <p className="text-[9.5px] font-black uppercase tracking-wider text-zinc-400">
                              📅 Coming Up Next
                            </p>
                            <div className="space-y-1">
                              {guide.upcoming.slice(0, 4).map((slot, sIdx) => (
                                <div
                                  key={`${slot.startMs}-${sIdx}`}
                                  className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10.5px]"
                                >
                                  <span className="font-bold text-zinc-100 truncate">
                                    {slot.title}
                                  </span>
                                  <span className="text-[9.5px] font-mono text-zinc-400 shrink-0 tabular-nums">
                                    {formatGuideTimeRange(slot, clockFormat) || nextStartStr || ''}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <p className="text-[10.5px] text-zinc-300 leading-relaxed">
                          {richMeta.description}
                        </p>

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
                            className={`flex-1 rounded-xl border py-2 text-[11px] font-black uppercase tracking-wider cursor-pointer ${styles.tabActive}`}
                          >
                            {mode === 'split' ? '◫ Load Screen 2' : '▶ Tune Now'}
                          </button>

                          {mode === 'tune' && !isLowRam && onOpenSplitChannel && !isCurrent && (
                            <button
                              type="button"
                              onClick={() => {
                                onOpenSplitChannel(ch);
                                onClose();
                              }}
                              className="rounded-xl border border-white/20 bg-black/80 hover:bg-white/10 px-3 py-2 text-[10.5px] font-extrabold text-cyan-200 cursor-pointer"
                            >
                              ◫ Split
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Smooth Incremental Loader Sentinel / Low-RAM Load More Button */}
              {hasMoreRows && (
                <div ref={loadMoreSentinelRef} className="pt-1 pb-2 text-center">
                  <button
                    type="button"
                    onClick={() =>
                      setVisibleCount((v) => Math.min(filtered.length, v + 32))
                    }
                    className={`rounded-xl border px-4 py-2 text-[11px] font-extrabold cursor-pointer ${styles.badge}`}
                  >
                    Load More Channels ({filtered.length - visibleCount} remaining)
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Hint */}
        <div className="relative z-10 px-2 py-2 border-t border-white/10 bg-black/85 flex items-center justify-between text-[10px] font-bold text-zinc-300 shrink-0">
          <span>↑↓ Navigate • Enter Tune • i Schedule</span>
          <span>Esc Close</span>
        </div>
      </aside>
    </div>
  );
}