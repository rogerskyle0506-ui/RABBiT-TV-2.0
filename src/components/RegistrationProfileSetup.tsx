// src/components/RegistrationProfileSetup.tsx
import React, { useState, useEffect, useMemo, useRef } from "react";
import { MascotAvatar } from "@/components/MascotAvatar";
import {
  getAllCustomMascotBadges,
  syncRemoteMascotBadges,
  MASCOT_UPDATED_EVENT,
  type MascotBadgeOption,
} from "@/lib/mascots";
import type { AppTheme } from "@/lib/settings";
import { validatePublicHandle } from "@/lib/content-moderation";
import {
  LIVE_SPORT_CATEGORIES,
  type LiveSportCategoryId,
} from "@/lib/sports-hub";
import {
  MIN_MOVIE_CLUB_AGE,
  MIN_MESSENGER_AGE,
  getStarterMoviesForAge,
  getStarterShowsForAge,
  getGenresForAge,
  searchTmdbOnboardingTitles,
  createCustomTasteTitle,
  type OnboardingTasteDraft,
  type OnboardingTasteTitle,
  type StarterGenreBucket,
} from "@/lib/onboarding-taste";

export interface RegistrationProfileSetupProps {
  age: number | null;
  selectedMascot: string;
  onSelectMascot: (mascotId: string) => void;
  mascotError?: string | null;
  clubHandle: string;
  onClubHandleChange: (handle: string) => void;
  handleError?: string | null;
  taste: OnboardingTasteDraft;
  onTasteChange: (next: OnboardingTasteDraft) => void;
  appTheme: AppTheme;
  inputClass: string;
  labelAccentClass: string;
  sectionBorderClass: string;
  secondaryBtnClass: string;
  activeBtnBgClass: string;
  isAdminBypass?: boolean;
}

type TasteTab = "movies" | "shows" | "sports" | "genres";

const BUCKET_FILTERS: ("All" | StarterGenreBucket)[] = [
  "All",
  "Thriller",
  "Horror",
  "Comedy",
  "Family",
  "Animation",
  "Action",
  "Sci-Fi",
  "Drama",
];

export const RegistrationProfileSetup: React.FC<
  RegistrationProfileSetupProps
> = ({
  age,
  selectedMascot,
  onSelectMascot,
  mascotError,
  clubHandle,
  onClubHandleChange,
  handleError,
  taste,
  onTasteChange,
  inputClass,
  labelAccentClass,
  sectionBorderClass,
  secondaryBtnClass,
  activeBtnBgClass,
  isAdminBypass = false,
}) => {
  const [customMascots, setCustomMascots] = useState<MascotBadgeOption[]>(() =>
    getAllCustomMascotBadges()
  );
  const [tasteExpanded, setTasteExpanded] = useState(false);
  const [tasteTab, setTasteTab] = useState<TasteTab>("movies");
  const [bucketFilter, setBucketFilter] = useState<"All" | StarterGenreBucket>(
    "All"
  );
  const [searchText, setSearchText] = useState("");
  const [searchResults, setSearchResults] = useState<OnboardingTasteTitle[]>(
    []
  );
  const [searching, setSearching] = useState(false);
  const searchAbortRef = useRef<AbortController | null>(null);

  // Sync any remote custom mascot images uploaded to assets/mascots/
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => setCustomMascots(getAllCustomMascotBadges());

    void syncRemoteMascotBadges(controller.signal).then((badges) => {
      if (!controller.signal.aborted && badges.length > 0) {
        setCustomMascots(badges);
      }
    });

    window.addEventListener(MASCOT_UPDATED_EVENT, refresh);
    return () => {
      controller.abort();
      window.removeEventListener(MASCOT_UPDATED_EVENT, refresh);
    };
  }, []);

  const validAge =
    typeof age === "number" && Number.isFinite(age) && age >= 1 && age <= 120
      ? age
      : null;
  const movieClubUnlocked = validAge !== null && validAge >= MIN_MOVIE_CLUB_AGE;
  const messengerUnlocked = validAge !== null && validAge >= MIN_MESSENGER_AGE;

  const starterMovies = useMemo(
    () => getStarterMoviesForAge(validAge),
    [validAge]
  );
  const starterShows = useMemo(
    () => getStarterShowsForAge(validAge),
    [validAge]
  );
  const availableGenres = useMemo(() => getGenresForAge(validAge), [validAge]);

  const availableBuckets = useMemo(() => {
    const list = tasteTab === "shows" ? starterShows : starterMovies;
    const present = new Set(list.map((i) => i.bucket));
    return BUCKET_FILTERS.filter((b) => b === "All" || present.has(b));
  }, [tasteTab, starterMovies, starterShows]);

  // Reset bucket filter if switching age/tab hides current bucket
  useEffect(() => {
    if (!availableBuckets.includes(bucketFilter)) {
      setBucketFilter("All");
    }
  }, [availableBuckets, bucketFilter]);

  // Debounced live TMDB search when user types a movie or TV show name
  useEffect(() => {
    if (tasteTab !== "movies" && tasteTab !== "shows") {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    const q = searchText.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    const timer = window.setTimeout(() => {
      searchAbortRef.current?.abort();
      const ctrl = new AbortController();
      searchAbortRef.current = ctrl;
      setSearching(true);
      void searchTmdbOnboardingTitles(
        q,
        tasteTab === "shows" ? "tv" : "movie",
        validAge,
        ctrl.signal
      )
        .then((res) => {
          if (!ctrl.signal.aborted) setSearchResults(res);
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setSearching(false);
        });
    }, 320);

    return () => {
      window.clearTimeout(timer);
      searchAbortRef.current?.abort();
    };
  }, [searchText, tasteTab, validAge]);

  const liveHandleCheck = useMemo(() => {
    if (!clubHandle.trim()) return null;
    return validatePublicHandle(clubHandle);
  }, [clubHandle]);

  const toggleTitle = (item: OnboardingTasteTitle) => {
    if (item.mediaType === "tv") {
      const exists = taste.selectedShows.some((s) => s.id === item.id);
      const nextShows = exists
        ? taste.selectedShows.filter((s) => s.id !== item.id)
        : [item, ...taste.selectedShows].slice(0, 15);
      onTasteChange({ ...taste, selectedShows: nextShows });
      return;
    }
    const exists = taste.selectedMovies.some((m) => m.id === item.id);
    const nextMovies = exists
      ? taste.selectedMovies.filter((m) => m.id !== item.id)
      : [item, ...taste.selectedMovies].slice(0, 15);
    onTasteChange({ ...taste, selectedMovies: nextMovies });
  };

  const handleAddCustomTyped = () => {
    const mediaType = tasteTab === "shows" ? "tv" : "movie";
    const bucket: StarterGenreBucket =
      bucketFilter === "All" ? "Drama" : bucketFilter;
    const created = createCustomTasteTitle(searchText, mediaType, bucket);
    if (!created) return;
    toggleTitle(created);
    setSearchText("");
    setSearchResults([]);
  };

  const toggleSport = (sportId: LiveSportCategoryId) => {
    const exists = taste.selectedSports.includes(sportId);
    const nextSports = exists
      ? taste.selectedSports.filter((id) => id !== sportId)
      : [...taste.selectedSports, sportId];
    onTasteChange({ ...taste, selectedSports: nextSports });
  };

  const toggleGenre = (genre: string) => {
    const exists = taste.selectedGenres.includes(genre);
    const nextGenres = exists
      ? taste.selectedGenres.filter((g) => g !== genre)
      : [...taste.selectedGenres, genre].slice(0, 8);
    onTasteChange({ ...taste, selectedGenres: nextGenres });
  };

  const totalTastePicks =
    taste.selectedMovies.length +
    taste.selectedShows.length +
    taste.selectedSports.length +
    taste.selectedGenres.length;

  const displayedMediaList = useMemo(() => {
    const base = tasteTab === "shows" ? starterShows : starterMovies;
    const filteredBase =
      bucketFilter === "All"
        ? base
        : base.filter((item) => item.bucket === bucketFilter);

    if (searchText.trim().length >= 2) {
      const lower = searchText.trim().toLowerCase();
      const localMatches = base.filter((i) =>
        i.title.toLowerCase().includes(lower)
      );
      const merged = new Map<string, OnboardingTasteTitle>();
      for (const item of [...searchResults, ...localMatches]) {
        merged.set(item.id, item);
      }
      return Array.from(merged.values());
    }
    return filteredBase;
  }, [tasteTab, starterMovies, starterShows, bucketFilter, searchText, searchResults]);

  const sportsOptions = useMemo(
    () => LIVE_SPORT_CATEGORIES.filter((c) => c.id !== "all"),
    []
  );

  return (
    <div className="space-y-3.5">
      {/* 1. REQUIRED MASCOT IMAGE PICKER (NO PRE-SELECTED DEFAULT) */}
      <div className={`space-y-2 border-t pt-3.5 ${sectionBorderClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-200">
            🎭 Choose Your Account Mascot{" "}
            {!isAdminBypass && <span className="text-red-400">*</span>}
          </label>
          <span
            className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border ${
              selectedMascot
                ? "bg-emerald-500/20 border-emerald-400/45 text-emerald-300"
                : "bg-amber-500/15 border-amber-400/45 text-amber-200"
            }`}
          >
            {selectedMascot ? "✓ Mascot Selected" : "Required • Pick 1"}
          </span>
        </div>

        <p className="text-[10.5px] text-slate-300 leading-snug">
          No mascot is pre-selected — pick your own unique avatar so your account
          stands out across the app.
        </p>

        <div className="grid grid-cols-5 sm:grid-cols-6 gap-2 max-h-44 overflow-y-auto pr-0.5 scrollbar-none rounded-2xl border border-white/10 bg-black/55 p-2">
          {customMascots.map((badge) => {
            const isSelected = selectedMascot === badge.id;
            return (
              <button
                key={badge.id}
                type="button"
                onClick={() => onSelectMascot(badge.id)}
                title={badge.label}
                aria-label={`Select mascot ${badge.label}`}
                aria-pressed={isSelected}
                className={`rabtv-act-focus relative p-1 rounded-2xl border flex items-center justify-center transition-all cursor-pointer ${
                  isSelected
                    ? `${activeBtnBgClass} border-white ring-2 ring-white/80 shadow-lg scale-[1.04]`
                    : "border-white/15 bg-black/70 hover:border-white/45 hover:bg-white/10"
                }`}
              >
                <MascotAvatar
                  mascot={badge.id}
                  size="md"
                  rounded="xl"
                  alt={badge.label}
                />
                {isSelected && (
                  <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-[9px] font-black text-white shadow">
                    ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {mascotError && (
          <p className="text-[11px] font-bold text-red-400">{mascotError}</p>
        )}
      </div>

      {/* 2. AGE-GATED MOVIE CLUB (13+) & MESSENGER (16+) UNIFIED NAME */}
      {movieClubUnlocked && (
        <div
          className={`space-y-1.5 border-t pt-3.5 ${sectionBorderClass}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-200">
              {messengerUnlocked
                ? "🎬 Movie Club & 💬 Messenger Name"
                : "🎬 Movie Club Name"}{" "}
              {!isAdminBypass && <span className="text-red-400">*</span>}
            </label>
            <span
              className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                messengerUnlocked
                  ? "bg-cyan-500/20 border-cyan-400/45 text-cyan-200"
                  : "bg-violet-500/20 border-violet-400/45 text-violet-200"
              }`}
            >
              {messengerUnlocked
                ? "16+ Movie Club & Messenger Unlocked"
                : "13+ Movie Club Unlocked (Messenger 16+)"}
            </span>
          </div>

          <input
            type="text"
            dir="ltr"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={20}
            value={clubHandle}
            onChange={(e) => onClubHandleChange(e.target.value)}
            placeholder={
              messengerUnlocked
                ? "Pick your Movie Club & Messenger display name (3–20 chars)"
                : "Pick your Movie Club display name (3–20 chars)"
            }
            style={{
              direction: "ltr",
              unicodeBidi: "plaintext",
              textAlign: "left",
            }}
            className={`rabtv-act-focus w-full rounded-xl border px-3.5 py-2.5 text-sm font-bold focus:outline-none transition ${inputClass}`}
          />

          <p className="text-[10px] text-slate-300 leading-snug">
            {messengerUnlocked
              ? "Used across both Movie Club reviews and 16+ Rabbit Messenger. Letters, numbers, spaces, dashes, or underscores."
              : "Used for your 13+ Movie Club reviews & profile. Rabbit Messenger unlocks automatically at age 16+."}
          </p>

          {liveHandleCheck && !liveHandleCheck.ok && !handleError && (
            <p className="text-[11px] font-bold text-amber-300">
              {liveHandleCheck.error}
            </p>
          )}
          {handleError && (
            <p className="text-[11px] font-bold text-red-400">{handleError}</p>
          )}
        </div>
      )}

      {validAge !== null && !movieClubUnlocked && (
        <div
          className={`rounded-xl border border-emerald-400/35 bg-emerald-950/35 px-3 py-2 text-[11px] text-emerald-200`}
        >
          🧒 <strong>Kids Safe Profile:</strong> Movie Club (13+) and Rabbit
          Messenger (16+) stay automatically locked for age {validAge}.
        </div>
      )}

      {/* 3. OPTIONAL PERSONALIZATION: MOVIES, TV SHOWS, SPORTS & GENRES */}
      <div className={`space-y-2 border-t pt-3.5 ${sectionBorderClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-200">
              🍿 What Do You Watch?{" "}
              <span className={`font-normal lowercase ${labelAccentClass}`}>
                (optional — pre-populates your feed)
              </span>
            </p>
            <p className="text-[10px] text-slate-400">
              Pick or type Movies, TV Shows, Sports &amp; Genres so RABBiT TV
              personalizes your home screen from day one.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setTasteExpanded((v) => !v)}
            className={`rabtv-act-focus shrink-0 rounded-xl border px-3 py-1.5 text-[11px] font-extrabold cursor-pointer transition ${secondaryBtnClass}`}
          >
            {tasteExpanded
              ? `▲ Hide (${totalTastePicks})`
              : totalTastePicks > 0
                ? `✨ Edit Picks (${totalTastePicks})`
                : "✨ Personalize Now"}
          </button>
        </div>

        {/* Selected Chips Preview even when collapsed */}
        {totalTastePicks > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {taste.selectedMovies.map((m) => (
              <button
                key={`mv-${m.id}`}
                type="button"
                onClick={() => toggleTitle(m)}
                title="Tap to remove"
                className="rounded-full border border-emerald-400/45 bg-emerald-950/60 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200 cursor-pointer hover:bg-red-950/70"
              >
                🎬 {m.title} ✕
              </button>
            ))}
            {taste.selectedShows.map((s) => (
              <button
                key={`tv-${s.id}`}
                type="button"
                onClick={() => toggleTitle(s)}
                title="Tap to remove"
                className="rounded-full border border-cyan-400/45 bg-cyan-950/60 px-2.5 py-0.5 text-[10px] font-bold text-cyan-200 cursor-pointer hover:bg-red-950/70"
              >
                📺 {s.title} ✕
              </button>
            ))}
            {taste.selectedSports.map((sp) => {
              const meta = sportsOptions.find((o) => o.id === sp);
              return (
                <button
                  key={`sp-${sp}`}
                  type="button"
                  onClick={() => toggleSport(sp)}
                  title="Tap to remove"
                  className="rounded-full border border-amber-400/45 bg-amber-950/60 px-2.5 py-0.5 text-[10px] font-bold text-amber-200 cursor-pointer hover:bg-red-950/70"
                >
                  {meta?.icon || "🏆"} {meta?.shortLabel || sp} ✕
                </button>
              );
            })}
            {taste.selectedGenres.map((g) => (
              <button
                key={`gn-${g}`}
                type="button"
                onClick={() => toggleGenre(g)}
                title="Tap to remove"
                className="rounded-full border border-violet-400/45 bg-violet-950/60 px-2.5 py-0.5 text-[10px] font-bold text-violet-200 cursor-pointer hover:bg-red-950/70"
              >
                🎭 {g} ✕
              </button>
            ))}
          </div>
        )}

        {tasteExpanded && (
          <div className="rounded-2xl border border-white/15 bg-black/65 p-3 space-y-2.5">
            {/* 4 Taste Category Tabs */}
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: "movies", label: `🎬 Movies (${taste.selectedMovies.length})` },
                  { id: "shows", label: `📺 TV (${taste.selectedShows.length})` },
                  { id: "sports", label: `🏆 Sports (${taste.selectedSports.length})` },
                  { id: "genres", label: `🎭 Genres (${taste.selectedGenres.length})` },
                ] as { id: TasteTab; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setTasteTab(tab.id);
                    setSearchText("");
                    setSearchResults([]);
                  }}
                  className={`rabtv-act-focus rounded-xl border py-2 px-1 text-[10px] sm:text-[11px] font-extrabold truncate cursor-pointer transition ${
                    tasteTab === tab.id
                      ? `${activeBtnBgClass} border-white/50 text-white shadow`
                      : "border-white/10 bg-black/70 text-slate-300 hover:bg-white/10"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* MOVIES OR TV SHOWS PICKER (TYPE-IN + CURATED LISTS) */}
            {(tasteTab === "movies" || tasteTab === "shows") && (
              <div className="space-y-2">
                {/* Search / Type-In Box */}
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    dir="ltr"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    maxLength={60}
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        e.stopPropagation();
                        handleAddCustomTyped();
                      }
                    }}
                    placeholder={
                      tasteTab === "shows"
                        ? "Type any TV show you watch (e.g. Fallout, Breaking Bad)..."
                        : "Type any movie you've watched (e.g. Inception, Shrek)..."
                    }
                    style={{
                      direction: "ltr",
                      unicodeBidi: "plaintext",
                      textAlign: "left",
                    }}
                    className={`rabtv-act-focus flex-1 min-w-0 rounded-xl border px-3 py-2 text-xs font-bold focus:outline-none ${inputClass}`}
                  />
                  {searchText.trim().length >= 2 && (
                    <button
                      type="button"
                      onClick={handleAddCustomTyped}
                      className={`rabtv-act-focus shrink-0 rounded-xl px-3 py-2 text-[11px] font-black text-white cursor-pointer ${activeBtnBgClass}`}
                    >
                      + Add
                    </button>
                  )}
                </div>

                {/* Genre Filter Pills */}
                <div className="flex items-center gap-1 overflow-x-auto scrollbar-none pb-0.5">
                  {availableBuckets.map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setBucketFilter(b)}
                      className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold border cursor-pointer transition ${
                        bucketFilter === b
                          ? `${activeBtnBgClass} border-white/50 text-white`
                          : "border-white/15 bg-black/60 text-slate-300 hover:bg-white/10"
                      }`}
                    >
                      {b}
                    </button>
                  ))}
                </div>

                {searching && (
                  <p className="text-[10.5px] font-bold text-cyan-300 text-center">
                    Searching TMDB catalog...
                  </p>
                )}

                {/* Selectable Title Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-44 overflow-y-auto pr-0.5 scrollbar-none">
                  {displayedMediaList.map((item) => {
                    const isPicked =
                      item.mediaType === "tv"
                        ? taste.selectedShows.some((s) => s.id === item.id)
                        : taste.selectedMovies.some((m) => m.id === item.id);
                    return (
                      <button
                        key={`${item.mediaType}-${item.id}`}
                        type="button"
                        onClick={() => toggleTitle(item)}
                        className={`rabtv-act-focus rounded-xl border px-2.5 py-2 text-left transition cursor-pointer ${
                          isPicked
                            ? `${activeBtnBgClass} border-white/60 text-white shadow`
                            : "border-white/12 bg-black/70 text-slate-200 hover:bg-white/10"
                        }`}
                      >
                        <span className="block text-[11px] font-extrabold truncate">
                          {isPicked ? "✓ " : "+ "}
                          {item.title}
                        </span>
                        <span className="block text-[9.5px] opacity-80 truncate">
                          {item.bucket}
                          {item.year ? ` • ${item.year}` : ""}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* SPORTS PICKER */}
            {tasteTab === "sports" && (
              <div className="space-y-2">
                <p className="text-[10.5px] text-slate-300">
                  Pick the sports you follow to customize Live Sports Arena &amp;
                  Sports On Demand:
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {sportsOptions.map((sp) => {
                    const isPicked = taste.selectedSports.includes(sp.id);
                    return (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() => toggleSport(sp.id)}
                        className={`rabtv-act-focus rounded-xl border px-2.5 py-2 text-left transition cursor-pointer ${
                          isPicked
                            ? `${activeBtnBgClass} border-white/60 text-white shadow`
                            : "border-white/12 bg-black/70 text-slate-200 hover:bg-white/10"
                        }`}
                      >
                        <span className="block text-[11px] font-extrabold truncate">
                          {isPicked ? "✓ " : ""}
                          {sp.icon} {sp.shortLabel}
                        </span>
                        <span className="block text-[9px] opacity-75 truncate">
                          {sp.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* GENRES PICKER */}
            {tasteTab === "genres" && (
              <div className="space-y-2">
                <p className="text-[10.5px] text-slate-300">
                  Tap up to 8 favorite genres for Movie Club &amp; smart
                  suggestions:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {availableGenres.map((genre) => {
                    const isPicked = taste.selectedGenres.includes(genre);
                    return (
                      <button
                        key={genre}
                        type="button"
                        onClick={() => toggleGenre(genre)}
                        className={`rabtv-act-focus rounded-full border px-3 py-1.5 text-[11px] font-extrabold cursor-pointer transition ${
                          isPicked
                            ? `${activeBtnBgClass} border-white/60 text-white shadow`
                            : "border-white/15 bg-black/70 text-slate-200 hover:bg-white/10"
                        }`}
                      >
                        {isPicked ? "✓ " : "+ "}
                        {genre}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default RegistrationProfileSetup;
