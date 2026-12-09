// src/components/MemberProfileView.tsx
/**
 * ============================================================================
 * RABBiT TV — GRUNGE-NEON FACEBOOK-STYLE PUBLIC MEMBER PROFILE PAGE
 * ============================================================================
 * Mimics a Facebook Profile + Personal Details ("About") experience styled in
 * RABBiT TV's punk/grunge neon UI:
 *  - Grunge-Neon Cover Banner + Mascot Avatar + Live Active Dot
 *  - Automatic Tenure & Milestone Badges:
 *      * 6+ Months -> Verified Blue Checkmark (✓)
 *      * 1+ Year   -> 🏅 1-Year Veteran Badge
 *      * 2+ Years  -> 👑 2-Year Founding Legend Badge
 *  - Automatic Viewer Dedication Rank (Occasional Viewer -> Cinema Legend)
 *    with Movie vs. TV progress split + Opt-In Recently Watched posters
 *  - Opt-In Public Reviews tab (pulled from `community_reviews.json`)
 *  - 100% Optional, Inclusive, Politically Correct Facebook-style Personal
 *    Details (Pronouns, Gender Identity, Sexual Orientation, Relationship
 *    Status, Country, City, Optional Public Age, Work, Education, Hobbies,
 *    Favorite Quote, Favorite Movie/Show, & Unlimited Custom Details)
 */

import React, { useEffect, useMemo, useState } from "react";
import { MascotAvatar } from "@/components/MascotAvatar";
import { generateSecureId } from "@/lib/gist-client";
import { syncUnifiedProfileToMovieClub } from "@/lib/community-service";
import {
  PRONOUN_OPTIONS,
  GENDER_IDENTITY_OPTIONS,
  ORIENTATION_OPTIONS,
  RELATIONSHIP_STATUS_OPTIONS,
  COUNTRY_OPTIONS,
  FAVORITE_GENRE_OPTIONS,
  COVER_ACCENT_OPTIONS,
  computeTenureAndBadges,
  computeDedicationStats,
  fetchMemberPublicReviews,
  saveMyMemberPublicProfile,
  type MemberPublicProfile,
  type ProfileCoverAccent,
  type ProfileCustomDetail,
  type PublicMemberReview,
} from "@/lib/member-profiles";

const HEADER_WALL_BG =
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rootheaderrabbittv.jpg";

function isOnlineNow(ts?: number): boolean {
  return Boolean(ts && Date.now() - ts < 15 * 60 * 1000);
}

function formatShortDate(ts?: number): string {
  if (!ts) return "";
  try {
    return new Date(ts).toLocaleDateString([], {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

function resolveDisplayOption(selected?: string, custom?: string): string {
  if (!selected || selected === "Prefer not to say") return "";
  if (selected === "Custom") return (custom || "").trim();
  return selected;
}

/** Inline milestone badges reusable across the profile header, chat rows & directory! */
export function MemberMilestoneBadges({
  joinedAt,
  compact = false,
}: {
  joinedAt?: number;
  compact?: boolean;
}) {
  const tenure = useMemo(() => computeTenureAndBadges(joinedAt), [joinedAt]);
  if (!tenure.hasBlueCheckmark && !tenure.hasOneYearBadge && !tenure.hasTwoYearBadge) {
    return null;
  }

  return (
    <span className="inline-flex items-center gap-1 align-middle shrink-0">
      {tenure.hasBlueCheckmark && (
        <span
          title="Verified Member (6+ months on RABBiT TV)"
          className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-sky-500 text-[9.5px] font-black text-white shadow-[0_0_10px_rgba(14,165,233,0.75)]"
        >
          ✓
        </span>
      )}
      {tenure.hasTwoYearBadge ? (
        <span
          title="2-Year Founding Legend on RABBiT TV"
          className="inline-flex items-center gap-0.5 rounded-full border border-amber-300/80 bg-gradient-to-r from-amber-500/30 via-yellow-500/25 to-orange-500/30 px-1.5 py-0.5 text-[9px] font-black text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.45)]"
        >
          <span>👑</span>
          {!compact && <span>2-Yr Legend</span>}
        </span>
      ) : tenure.hasOneYearBadge ? (
        <span
          title="1-Year Veteran on RABBiT TV"
          className="inline-flex items-center gap-0.5 rounded-full border border-emerald-400/75 bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-black text-emerald-200 shadow-[0_0_10px_rgba(16,185,129,0.4)]"
        >
          <span>🏅</span>
          {!compact && <span>1-Yr Vet</span>}
        </span>
      ) : null}
    </span>
  );
}

export type ProfileFriendStatus =
  | "none"
  | "outgoing_pending"
  | "incoming_pending"
  | "friends";

export interface MemberProfileViewProps {
  profile: MemberPublicProfile;
  isOwnProfile: boolean;
  isFriend: boolean;
  friendStatus?: ProfileFriendStatus;
  friendBusy?: boolean;
  myIdentity: { userId: string; displayName: string; mascot: string };
  friendProfiles: MemberPublicProfile[];
  onClose: () => void;
  onStartMessage: (profile: MemberPublicProfile) => void;
  onToggleFriend: (profile: MemberPublicProfile) => void;
  onAcceptFriendRequest?: (profile: MemberPublicProfile) => void;
  onDeclineFriendRequest?: (profile: MemberPublicProfile) => void;
  onCancelFriendRequest?: (profile: MemberPublicProfile) => void;
  onRemoveFriend?: (profile: MemberPublicProfile) => void;
  onSendMovieInvite: (profile: MemberPublicProfile, movieTitle: string) => Promise<void>;
  onReportUser: (profile: MemberPublicProfile) => void;
  onBlockUser: (profile: MemberPublicProfile) => void;
  onOpenOtherProfile: (profile: MemberPublicProfile) => void;
  onProfileSaved: (updated: MemberPublicProfile) => void;
}

export function MemberProfileView({
  profile,
  isOwnProfile,
  isFriend,
  friendStatus,
  friendBusy = false,
  myIdentity,
  friendProfiles,
  onClose,
  onStartMessage,
  onToggleFriend,
  onAcceptFriendRequest,
  onDeclineFriendRequest,
  onCancelFriendRequest,
  onRemoveFriend,
  onSendMovieInvite,
  onReportUser,
  onBlockUser,
  onOpenOtherProfile,
  onProfileSaved,
}: MemberProfileViewProps) {
  const effectiveFriendStatus: ProfileFriendStatus =
    friendStatus ?? (isFriend ? "friends" : "none");
  const [confirmUnfriend, setConfirmUnfriend] = useState(false);
  const [activeTab, setActiveTab] = useState<"about" | "watching" | "reviews" | "friends">("about");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [saveOkMsg, setSaveOkMsg] = useState<string | null>(null);

  // Movie Night Invite quick box
  const [showInviteBox, setShowInviteBox] = useState(false);
  const [inviteTitle, setInviteTitle] = useState("");
  const [inviteBusy, setInviteBusy] = useState(false);

  // Public Reviews fetched on demand
  const [reviews, setReviews] = useState<PublicMemberReview[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(false);

  // Editable Form Draft States (Own Profile)
  const [coverAccent, setCoverAccent] = useState<ProfileCoverAccent>(
    profile.coverAccent || "crimson"
  );
  const [bio, setBio] = useState(profile.bio || "");
  const [country, setCountry] = useState(profile.country || "Prefer not to say");
  const [cityRegion, setCityRegion] = useState(profile.cityRegion || "");
  const [hometown, setHometown] = useState(profile.hometown || "");
  const [showAgePublicly, setShowAgePublicly] = useState(Boolean(profile.showAgePublicly));
  const [pronouns, setPronouns] = useState(profile.pronouns || "Prefer not to say");
  const [customPronouns, setCustomPronouns] = useState(profile.customPronouns || "");
  const [genderIdentity, setGenderIdentity] = useState(
    profile.genderIdentity || "Prefer not to say"
  );
  const [customGender, setCustomGender] = useState(profile.customGender || "");
  const [sexualOrientation, setSexualOrientation] = useState(
    profile.sexualOrientation || "Prefer not to say"
  );
  const [customOrientation, setCustomOrientation] = useState(profile.customOrientation || "");
  const [relationshipStatus, setRelationshipStatus] = useState(
    profile.relationshipStatus || "Prefer not to say"
  );
  const [work, setWork] = useState(profile.work || "");
  const [education, setEducation] = useState(profile.education || "");
  const [languages, setLanguages] = useState(profile.languages || "");
  const [hobbies, setHobbies] = useState(profile.hobbies || "");
  const [favoriteQuote, setFavoriteQuote] = useState(profile.favoriteQuote || "");
  const [favoriteMovie, setFavoriteMovie] = useState(profile.favoriteMovie || "");
  const [favoriteShow, setFavoriteShow] = useState(profile.favoriteShow || "");
  const [favoriteGenres, setFavoriteGenres] = useState<string[]>(profile.favoriteGenres || []);
  const [watchLaterNote, setWatchLaterNote] = useState(profile.watchLaterNote || "");
  const [showWatchActivity, setShowWatchActivity] = useState(
    profile.showWatchActivity !== false
  );
  const [showPublicReviews, setShowPublicReviews] = useState(
    profile.showPublicReviews !== false
  );
  const [customDetails, setCustomDetails] = useState<ProfileCustomDetail[]>(
    profile.customDetails || []
  );
  const [newDetailLabel, setNewDetailLabel] = useState("");
  const [newDetailValue, setNewDetailValue] = useState("");

  // Reset form state whenever target profile changes
  useEffect(() => {
    setEditing(false);
    setSaveErr(null);
    setSaveOkMsg(null);
    setShowInviteBox(false);
    setConfirmUnfriend(false);
    setCoverAccent(profile.coverAccent || "crimson");
    setBio(profile.bio || "");
    setCountry(profile.country || "Prefer not to say");
    setCityRegion(profile.cityRegion || "");
    setHometown(profile.hometown || "");
    setShowAgePublicly(Boolean(profile.showAgePublicly));
    setPronouns(profile.pronouns || "Prefer not to say");
    setCustomPronouns(profile.customPronouns || "");
    setGenderIdentity(profile.genderIdentity || "Prefer not to say");
    setCustomGender(profile.customGender || "");
    setSexualOrientation(profile.sexualOrientation || "Prefer not to say");
    setCustomOrientation(profile.customOrientation || "");
    setRelationshipStatus(profile.relationshipStatus || "Prefer not to say");
    setWork(profile.work || "");
    setEducation(profile.education || "");
    setLanguages(profile.languages || "");
    setHobbies(profile.hobbies || "");
    setFavoriteQuote(profile.favoriteQuote || "");
    setFavoriteMovie(profile.favoriteMovie || "");
    setFavoriteShow(profile.favoriteShow || "");
    setFavoriteGenres(profile.favoriteGenres || []);
    setWatchLaterNote(profile.watchLaterNote || "");
    setShowWatchActivity(profile.showWatchActivity !== false);
    setShowPublicReviews(profile.showPublicReviews !== false);
    setCustomDetails(profile.customDetails || []);
  }, [profile]);

  // Load public reviews when switching to Reviews tab (if member opted in)
  useEffect(() => {
    if (activeTab !== "reviews") return;
    if (profile.showPublicReviews === false && !isOwnProfile) {
      setReviews([]);
      return;
    }
    let alive = true;
    setLoadingReviews(true);
    void fetchMemberPublicReviews(profile.userId, profile.displayName).then((list) => {
      if (alive) {
        setReviews(list);
        setLoadingReviews(false);
      }
    });
    return () => {
      alive = false;
    };
  }, [activeTab, profile.userId, profile.displayName, profile.showPublicReviews, isOwnProfile]);

  const tenure = useMemo(() => computeTenureAndBadges(profile.joinedAt), [profile.joinedAt]);
  const dedication = useMemo(
    () =>
      computeDedicationStats(
        profile.moviesWatchedCount,
        profile.showsWatchedCount,
        profile.recentWatches
      ),
    [profile.moviesWatchedCount, profile.showsWatchedCount, profile.recentWatches]
  );

  const coverGrad =
    COVER_ACCENT_OPTIONS.find((c) => c.id === (editing ? coverAccent : profile.coverAccent))
      ?.gradient || COVER_ACCENT_OPTIONS[0].gradient;

  const displayPronouns = resolveDisplayOption(profile.pronouns, profile.customPronouns);
  const displayGender = resolveDisplayOption(profile.genderIdentity, profile.customGender);
  const displayOrientation = resolveDisplayOption(
    profile.sexualOrientation,
    profile.customOrientation
  );
  const displayRelationship = resolveDisplayOption(profile.relationshipStatus);
  const displayCountry = resolveDisplayOption(profile.country);

  const toggleGenreChip = (genre: string) => {
    setFavoriteGenres((prev) =>
      prev.includes(genre)
        ? prev.filter((g) => g !== genre)
        : prev.length < 8
          ? [...prev, genre]
          : prev
    );
  };

  const handleAddCustomDetail = () => {
    const lbl = newDetailLabel.trim().slice(0, 36);
    const val = newDetailValue.trim().slice(0, 120);
    if (!lbl || !val || customDetails.length >= 8) return;
    setCustomDetails((prev) => [
      ...prev,
      { id: generateSecureId("cd", 4), label: lbl, value: val },
    ]);
    setNewDetailLabel("");
    setNewDetailValue("");
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setSaveErr(null);
    setSaveOkMsg(null);
    try {
      const res = await saveMyMemberPublicProfile(myIdentity, {
        coverAccent,
        bio,
        country,
        cityRegion,
        hometown,
        showAgePublicly,
        pronouns,
        customPronouns,
        genderIdentity,
        customGender,
        sexualOrientation,
        customOrientation,
        relationshipStatus,
        work,
        education,
        languages,
        hobbies,
        favoriteQuote,
        favoriteMovie,
        favoriteShow,
        favoriteGenres,
        watchLaterNote,
        showWatchActivity,
        showPublicReviews,
        customDetails,
      });

      if (!res.ok || !res.profile) {
        setSaveErr(res.error || "Could not save your public profile.");
        return;
      }

      void syncUnifiedProfileToMovieClub({
        displayName: res.profile.displayName,
        bio: res.profile.bio,
        showWatchActivity: res.profile.showWatchActivity,
      });
      onProfileSaved(res.profile);
      setEditing(false);
      setSaveOkMsg("✓ Unified Public Profile synced across Messenger & Movie Club!");
      window.setTimeout(() => setSaveOkMsg(null), 3200);
    } finally {
      setSaving(false);
    }
  };

  const handleQuickSyncWatches = async () => {
    if (saving) return;
    setSaving(true);
    setSaveErr(null);
    try {
      const res = await saveMyMemberPublicProfile(myIdentity, {
        showWatchActivity: profile.showWatchActivity !== false,
      });
      if (res.ok && res.profile) {
        onProfileSaved(res.profile);
        setSaveOkMsg("✓ Synced your latest movies, TV count & dedication rank!");
        window.setTimeout(() => setSaveOkMsg(null), 3200);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleInviteSubmit = async () => {
    const clean = inviteTitle.trim();
    if (!clean || inviteBusy) return;
    setInviteBusy(true);
    try {
      await onSendMovieInvite(profile, clean);
      setInviteTitle("");
      setShowInviteBox(false);
    } finally {
      setInviteBusy(false);
    }
  };

  // Build Facebook-style "Personal Details" info rows cleanly (only showing shared items!)
  const aboutRows: { icon: string; label: string; value: string }[] = [];
  if (displayCountry || profile.cityRegion) {
    aboutRows.push({
      icon: "🌍",
      label: "Lives in",
      value: [profile.cityRegion, displayCountry].filter(Boolean).join(", "),
    });
  }
  if (profile.hometown) {
    aboutRows.push({ icon: "🏠", label: "From", value: profile.hometown });
  }
  if (profile.showAgePublicly && profile.publicAge) {
    aboutRows.push({ icon: "🎂", label: "Age", value: `${profile.publicAge} years old` });
  }
  if (displayPronouns) {
    aboutRows.push({ icon: "💬", label: "Pronouns", value: displayPronouns });
  }
  if (displayGender) {
    aboutRows.push({ icon: "🪪", label: "Gender Identity", value: displayGender });
  }
  if (displayOrientation) {
    aboutRows.push({ icon: "🌈", label: "Orientation", value: displayOrientation });
  }
  if (displayRelationship) {
    aboutRows.push({ icon: "❤️", label: "Relationship", value: displayRelationship });
  }
  if (profile.work) {
    aboutRows.push({ icon: "💼", label: "Work", value: profile.work });
  }
  if (profile.education) {
    aboutRows.push({ icon: "🎓", label: "Education", value: profile.education });
  }
  if (profile.languages) {
    aboutRows.push({ icon: "🗣️", label: "Languages", value: profile.languages });
  }
  if (profile.hobbies) {
    aboutRows.push({ icon: "⚡", label: "Hobbies & Interests", value: profile.hobbies });
  }
  for (const cd of profile.customDetails || []) {
    if (cd?.label && cd?.value) {
      aboutRows.push({ icon: "✨", label: cd.label, value: cd.value });
    }
  }

  return (
    <div
      className="absolute inset-0 z-40 bg-black/84 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-hidden"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="rabtv-msg-sheet w-full max-w-2xl max-h-[94%] rounded-3xl border border-white/20 bg-zinc-950 text-white shadow-[0_28px_90px_rgba(0,0,0,0.98)] flex flex-col overflow-hidden">
        {/* GRUNGE-NEON FACEBOOK COVER BANNER */}
        <div
          className={`relative h-28 sm:h-36 shrink-0 bg-gradient-to-br ${coverGrad} border-b border-white/15 overflow-hidden`}
        >
          <div
            className="absolute inset-0 bg-cover bg-center opacity-28 mix-blend-luminosity pointer-events-none"
            style={{ backgroundImage: `url(${HEADER_WALL_BG})` }}
            aria-hidden="true"
          />
          <div
            className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-transparent to-black/40 pointer-events-none"
            aria-hidden="true"
          />

          <div className="relative z-10 flex items-center justify-between gap-2 p-3">
            <span className="rounded-full border border-white/20 bg-black/70 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-zinc-200 backdrop-blur-md">
              🐰 RABBiT TV Profile
            </span>
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3 rounded-xl border border-white/20 bg-black/75 hover:bg-red-600 text-xs font-black text-white cursor-pointer transition"
            >
              ✕ Close
            </button>
          </div>
        </div>

        {/* SCROLLABLE FACEBOOK-STYLE PROFILE BODY */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 sm:px-6 pb-6 -mt-10 relative z-10 space-y-4">
          {/* Avatar + Identity + Auto Milestone Badges */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="flex items-end gap-3.5 min-w-0">
              <div className="relative shrink-0 rounded-full p-1 bg-zinc-950 ring-2 ring-white/25 shadow-2xl">
                <MascotAvatar mascot={profile.mascot} size="lg" rounded="full" />
                {isOnlineNow(profile.lastActiveAt) && (
                  <span
                    title="Active now"
                    className="absolute bottom-1 right-1 h-3.5 w-3.5 rounded-full bg-emerald-400 ring-2 ring-zinc-950"
                  />
                )}
              </div>

              <div className="min-w-0 pb-0.5 space-y-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h3 className="text-lg sm:text-xl font-black text-white truncate">
                    {profile.displayName}
                  </h3>
                  <MemberMilestoneBadges joinedAt={profile.joinedAt} />
                  {displayPronouns && (
                    <span className="rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-bold text-zinc-200">
                      {displayPronouns}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-zinc-300 flex items-center gap-1.5 flex-wrap">
                  <span>⏳ On RABBiT TV: <strong className="text-white">{tenure.durationLabel}</strong></span>
                  <span>•</span>
                  <span className={isOnlineNow(profile.lastActiveAt) ? "text-emerald-300 font-bold" : "text-zinc-400"}>
                    {isOnlineNow(profile.lastActiveAt)
                      ? "🟢 Active now"
                      : `Seen ${formatShortDate(profile.lastActiveAt) || "recently"}`}
                  </span>
                </p>
              </div>
            </div>

            {/* Viewer Dedication Badge */}
            <div
              className={`self-start sm:self-end rounded-2xl border px-3 py-1.5 text-left shrink-0 ${dedication.badgeClass}`}
            >
              <p className="text-[11px] font-black">
                {dedication.tierEmoji} {dedication.tierTitle}
              </p>
              <p className="text-[9.5px] opacity-85">
                {dedication.totalWatched} titles logged
              </p>
            </div>
          </div>

          {/* Primary Action Bar */}
          {isOwnProfile ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditing((v) => !v);
                  setSaveErr(null);
                }}
                className="h-10 px-4 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:brightness-110 text-xs font-black text-white cursor-pointer transition hover:scale-[1.02]"
              >
                {editing ? "← View Profile" : "✏️ Edit Profile & Personal Details"}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleQuickSyncWatches()}
                className="h-10 px-3.5 rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 text-xs font-extrabold text-white cursor-pointer transition disabled:opacity-50"
              >
                {saving ? "Syncing..." : "↻ Sync My Watch Stats"}
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onStartMessage(profile)}
                  className="h-10 px-4 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:brightness-110 text-xs font-black text-white cursor-pointer shadow-lg transition hover:scale-[1.03]"
                >
                  💬 Message
                </button>
                {effectiveFriendStatus === "friends" ? (
                  <button
                    type="button"
                    disabled={friendBusy}
                    onClick={() => setConfirmUnfriend((v) => !v)}
                    className="h-10 px-3.5 rounded-xl border border-emerald-400/75 bg-emerald-500/20 hover:bg-emerald-500/30 text-xs font-black text-emerald-200 cursor-pointer transition hover:scale-[1.03] disabled:opacity-50"
                  >
                    ✓ Friends ▾
                  </button>
                ) : effectiveFriendStatus === "outgoing_pending" ? (
                  <button
                    type="button"
                    disabled={friendBusy}
                    onClick={() =>
                      onCancelFriendRequest
                        ? onCancelFriendRequest(profile)
                        : onToggleFriend(profile)
                    }
                    title="Tap to cancel your pending friend request"
                    className="h-10 px-3.5 rounded-xl border border-amber-400/70 bg-amber-500/20 hover:bg-amber-600/40 text-xs font-black text-amber-200 cursor-pointer transition disabled:opacity-50"
                  >
                    ⏳ Request Sent (Cancel)
                  </button>
                ) : effectiveFriendStatus === "incoming_pending" ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={friendBusy}
                      onClick={() =>
                        onAcceptFriendRequest
                          ? onAcceptFriendRequest(profile)
                          : onToggleFriend(profile)
                      }
                      className="h-10 px-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:brightness-110 text-xs font-black text-white cursor-pointer shadow-md transition disabled:opacity-50"
                    >
                      ✓ Accept Friend
                    </button>
                    <button
                      type="button"
                      disabled={friendBusy}
                      onClick={() =>
                        onDeclineFriendRequest
                          ? onDeclineFriendRequest(profile)
                          : undefined
                      }
                      className="h-10 px-3 rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 text-xs font-black text-zinc-200 cursor-pointer transition disabled:opacity-50"
                    >
                      ✕ Decline
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={friendBusy}
                    onClick={() => onToggleFriend(profile)}
                    className="h-10 px-3.5 rounded-xl border border-cyan-400/60 bg-cyan-950/60 hover:bg-cyan-600 text-xs font-black text-white cursor-pointer transition hover:scale-[1.03] disabled:opacity-50"
                  >
                    + Add Friend
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowInviteBox((v) => !v)}
                  className="h-10 px-3 rounded-xl border border-amber-400/45 bg-amber-950/45 hover:bg-amber-600/80 text-xs font-extrabold text-amber-200 hover:text-white cursor-pointer transition"
                >
                  🍿 Watch Invite
                </button>
                <div className="ml-auto flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onReportUser(profile)}
                    title="Report User"
                    className="h-10 px-2.5 rounded-xl border border-amber-400/40 bg-amber-950/40 hover:bg-amber-600 text-xs font-black text-amber-200 hover:text-white cursor-pointer"
                  >
                    🚩
                  </button>
                  <button
                    type="button"
                    onClick={() => onBlockUser(profile)}
                    title="Block User Immediately"
                    className="h-10 px-3 rounded-xl border border-red-400/60 bg-red-600/90 hover:bg-red-500 text-xs font-black text-white cursor-pointer"
                  >
                    🚫 Block
                  </button>
                </div>
              </div>

              {effectiveFriendStatus === "incoming_pending" && (
                <div className="rounded-2xl border border-cyan-400/60 bg-cyan-950/45 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-cyan-100">
                    👥 <strong>{profile.displayName}</strong> sent you a Friend Request! Accept to add each other as permanent friends.
                  </span>
                </div>
              )}

              {confirmUnfriend && effectiveFriendStatus === "friends" && (
                <div className="rabtv-msg-drop rounded-2xl border border-red-400/55 bg-red-950/60 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-red-100">
                    Remove <strong>{profile.displayName}</strong> as a friend for both of you?
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={friendBusy}
                      onClick={() => {
                        setConfirmUnfriend(false);
                        if (onRemoveFriend) onRemoveFriend(profile);
                        else onToggleFriend(profile);
                      }}
                      className="rounded-lg bg-red-600 hover:bg-red-500 px-3 py-1.5 text-[11px] font-black text-white cursor-pointer"
                    >
                      Remove Friend
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmUnfriend(false)}
                      className="rounded-lg bg-white/15 hover:bg-white/25 px-2.5 py-1.5 text-[11px] font-bold text-white cursor-pointer"
                    >
                      Keep Friends
                    </button>
                  </div>
                </div>
              )}

              {showInviteBox && (
                <div className="rabtv-msg-drop flex gap-2 rounded-2xl border border-amber-400/40 bg-black/75 p-2.5">
                  <input
                    type="text"
                    maxLength={80}
                    value={inviteTitle}
                    onChange={(e) => setInviteTitle(e.target.value)}
                    placeholder={`Invite ${profile.displayName} to watch a movie/show...`}
                    className="flex-1 min-w-0 h-9 rounded-xl border border-white/20 bg-black/85 px-3 text-xs font-bold text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                  <button
                    type="button"
                    disabled={inviteBusy || !inviteTitle.trim()}
                    onClick={() => void handleInviteSubmit()}
                    className="h-9 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-black cursor-pointer disabled:opacity-45 shrink-0"
                  >
                    {inviteBusy ? "..." : "Send"}
                  </button>
                </div>
              )}
            </div>
          )}

          {saveOkMsg && (
            <div className="rounded-xl border border-emerald-400/60 bg-emerald-950/80 px-3 py-2 text-xs font-bold text-emerald-200 text-center">
              {saveOkMsg}
            </div>
          )}

          {/* ================================================================= */}
          {/* EDIT MY FACEBOOK-STYLE PROFILE FORM (100% OPTIONAL DETAILS)       */}
          {/* ================================================================= */}
          {editing && isOwnProfile ? (
            <form onSubmit={handleSaveProfile} className="space-y-4 pt-1">
              <div className="rounded-2xl border border-cyan-400/35 bg-cyan-950/30 p-3 text-[11px] text-cyan-100 leading-relaxed">
                <strong>✨ Your Public Profile — 100% Optional:</strong> Nothing below is required for RABBiT TV. Share only the details you want friends and members to see. Links and phone numbers stay blocked for everyone&apos;s safety.
              </div>

              {saveErr && (
                <div className="rounded-xl border border-red-400/75 bg-red-950/90 px-3 py-2 text-xs font-bold text-red-100">
                  ⚠️ {saveErr}
                </div>
              )}

              {/* Cover Banner Accent */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-black uppercase tracking-wider text-zinc-300">
                  🎨 Grunge-Neon Cover Mood
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {COVER_ACCENT_OPTIONS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setCoverAccent(c.id)}
                      className={`h-9 rounded-xl bg-gradient-to-br ${c.gradient} border text-[10px] font-black text-white cursor-pointer transition ${
                        coverAccent === c.id
                          ? "border-white ring-2 ring-cyan-400 scale-105"
                          : "border-white/20 opacity-80 hover:opacity-100"
                      }`}
                    >
                      {c.label.split(" ")[1] || c.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Bio */}
              <div className="space-y-1">
                <label className="block text-[11px] font-black uppercase tracking-wider text-zinc-300">
                  📝 Bio / Intro
                </label>
                <textarea
                  rows={2}
                  maxLength={260}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Tell people what kind of movies, shows, or vibes you love..."
                  className="w-full rounded-xl border border-white/20 bg-black/80 px-3.5 py-2.5 text-sm font-semibold text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-cyan-400 resize-none"
                />
              </div>

              {/* Location & Optional Public Age */}
              <div className="rounded-2xl border border-white/12 bg-black/55 p-3.5 space-y-3">
                <p className="text-[11px] font-black uppercase tracking-wider text-amber-300">
                  🌍 Location &amp; Basics (Optional)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="block text-[10.5px] font-bold text-zinc-300">Country</label>
                    <select
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="w-full h-10 rounded-xl border border-white/20 bg-zinc-950 px-3 text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-cyan-400"
                    >
                      {COUNTRY_OPTIONS.map((opt) => (
                        <option key={opt} value={opt} className="bg-zinc-950">
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10.5px] font-bold text-zinc-300">
                      City / Province / State
                    </label>
                    <input
                      type="text"
                      maxLength={60}
                      value={cityRegion}
                      onChange={(e) => setCityRegion(e.target.value)}
                      placeholder="e.g. Ontario"
                      className="w-full h-10 rounded-xl border border-white/20 bg-black/80 px-3 text-xs font-bold text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10.5px] font-bold text-zinc-300">Hometown</label>
                    <input
                      type="text"
                      maxLength={60}
                      value={hometown}
                      onChange={(e) => setHometown(e.target.value)}
                      placeholder="Where you grew up..."
                      className="w-full h-10 rounded-xl border border-white/20 bg-black/80 px-3 text-xs font-bold text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-zinc-950/90 px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-black text-white">🎂 Show My Age Publicly</p>
                      <p className="text-[9.5px] text-zinc-400">Off by default</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowAgePublicly((v) => !v)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                        showAgePublicly ? "bg-cyan-500" : "bg-zinc-700"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          showAgePublicly ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>

              {/* Inclusive Identity & Relationship Details */}
              <div className="rounded-2xl border border-white/12 bg-black/55 p-3.5 space-y-3">
                <p className="text-[11px] font-black uppercase tracking-wider text-cyan-300">
                  🪪 Identity &amp; Relationship (100% Optional)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="block text-[10.5px] font-bold text-zinc-300">Pronouns</label>
                    <select
                      value={pronouns}
                      onChange={(e) => setPronouns(e.target.value)}
                      className="w-full h-10 rounded-xl border border-white/20 bg-zinc-950 px-3 text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-cyan-400"
                    >
                      {PRONOUN_OPTIONS.map((opt) => (
                        <option key={opt} value={opt} className="bg-zinc-950">
                          {opt}
                        </option>
                      ))}
                    </select>
                    {pronouns === "Custom" && (
                      <input
                        type="text"
                        maxLength={40}
                        value={customPronouns}
                        onChange={(e) => setCustomPronouns(e.target.value)}
                        placeholder="Enter your pronouns..."
                        className="w-full h-9 rounded-xl border border-white/20 bg-black/80 px-3 text-xs font-bold text-white placeholder-zinc-500"
                      />
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10.5px] font-bold text-zinc-300">
                      Gender Identity
                    </label>
                    <select
                      value={genderIdentity}
                      onChange={(e) => setGenderIdentity(e.target.value)}
                      className="w-full h-10 rounded-xl border border-white/20 bg-zinc-950 px-3 text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-cyan-400"
                    >
                      {GENDER_IDENTITY_OPTIONS.map((opt) => (
                        <option key={opt} value={opt} className="bg-zinc-950">
                          {opt}
                        </option>
                      ))}
                    </select>
                    {genderIdentity === "Custom" && (
                      <input
                        type="text"
                        maxLength={40}
                        value={customGender}
                        onChange={(e) => setCustomGender(e.target.value)}
                        placeholder="Self-describe gender identity..."
                        className="w-full h-9 rounded-xl border border-white/20 bg-black/80 px-3 text-xs font-bold text-white placeholder-zinc-500"
                      />
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10.5px] font-bold text-zinc-300">
                      Sexual Orientation
                    </label>
                    <select
                      value={sexualOrientation}
                      onChange={(e) => setSexualOrientation(e.target.value)}
                      className="w-full h-10 rounded-xl border border-white/20 bg-zinc-950 px-3 text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-cyan-400"
                    >
                      {ORIENTATION_OPTIONS.map((opt) => (
                        <option key={opt} value={opt} className="bg-zinc-950">
                          {opt}
                        </option>
                      ))}
                    </select>
                    {sexualOrientation === "Custom" && (
                      <input
                        type="text"
                        maxLength={40}
                        value={customOrientation}
                        onChange={(e) => setCustomOrientation(e.target.value)}
                        placeholder="Self-describe orientation..."
                        className="w-full h-9 rounded-xl border border-white/20 bg-black/80 px-3 text-xs font-bold text-white placeholder-zinc-500"
                      />
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10.5px] font-bold text-zinc-300">
                      Relationship Status
                    </label>
                    <select
                      value={relationshipStatus}
                      onChange={(e) => setRelationshipStatus(e.target.value)}
                      className="w-full h-10 rounded-xl border border-white/20 bg-zinc-950 px-3 text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-cyan-400"
                    >
                      {RELATIONSHIP_STATUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt} className="bg-zinc-950">
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Work, Education, Hobbies, Quote & Entertainment Taste */}
              <div className="rounded-2xl border border-white/12 bg-black/55 p-3.5 space-y-2.5">
                <p className="text-[11px] font-black uppercase tracking-wider text-emerald-300">
                  🎬 Life, Work &amp; Entertainment Taste
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    maxLength={90}
                    value={work}
                    onChange={(e) => setWork(e.target.value)}
                    placeholder="💼 Work / Occupation"
                    className="h-10 rounded-xl border border-white/20 bg-black/80 px-3 text-xs font-bold text-white placeholder-zinc-500"
                  />
                  <input
                    type="text"
                    maxLength={90}
                    value={education}
                    onChange={(e) => setEducation(e.target.value)}
                    placeholder="🎓 Education / School"
                    className="h-10 rounded-xl border border-white/20 bg-black/80 px-3 text-xs font-bold text-white placeholder-zinc-500"
                  />
                  <input
                    type="text"
                    maxLength={90}
                    value={languages}
                    onChange={(e) => setLanguages(e.target.value)}
                    placeholder="🗣️ Languages spoken"
                    className="h-10 rounded-xl border border-white/20 bg-black/80 px-3 text-xs font-bold text-white placeholder-zinc-500"
                  />
                  <input
                    type="text"
                    maxLength={140}
                    value={hobbies}
                    onChange={(e) => setHobbies(e.target.value)}
                    placeholder="⚡ Hobbies & interests"
                    className="h-10 rounded-xl border border-white/20 bg-black/80 px-3 text-xs font-bold text-white placeholder-zinc-500"
                  />
                  <input
                    type="text"
                    maxLength={80}
                    value={favoriteMovie}
                    onChange={(e) => setFavoriteMovie(e.target.value)}
                    placeholder="🎥 All-Time Favorite Movie"
                    className="h-10 rounded-xl border border-white/20 bg-black/80 px-3 text-xs font-bold text-white placeholder-zinc-500"
                  />
                  <input
                    type="text"
                    maxLength={80}
                    value={favoriteShow}
                    onChange={(e) => setFavoriteShow(e.target.value)}
                    placeholder="📺 All-Time Favorite TV Show"
                    className="h-10 rounded-xl border border-white/20 bg-black/80 px-3 text-xs font-bold text-white placeholder-zinc-500"
                  />
                </div>
                <input
                  type="text"
                  maxLength={90}
                  value={watchLaterNote}
                  onChange={(e) => setWatchLaterNote(e.target.value)}
                  placeholder="🍿 Movie or show you want to watch with friends next..."
                  className="w-full h-10 rounded-xl border border-white/20 bg-black/80 px-3 text-xs font-bold text-white placeholder-zinc-500"
                />
                <input
                  type="text"
                  maxLength={160}
                  value={favoriteQuote}
                  onChange={(e) => setFavoriteQuote(e.target.value)}
                  placeholder="❝ Favorite movie quote or motto..."
                  className="w-full h-10 rounded-xl border border-white/20 bg-black/80 px-3 text-xs font-bold text-white placeholder-zinc-500"
                />

                {/* Favorite Genres Multi-Select */}
                <div className="space-y-1.5 pt-1">
                  <p className="text-[10.5px] font-bold text-zinc-300">
                    Favorite Genres (pick up to 8):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {FAVORITE_GENRE_OPTIONS.map((g) => {
                      const active = favoriteGenres.includes(g);
                      return (
                        <button
                          key={g}
                          type="button"
                          onClick={() => toggleGenreChip(g)}
                          className={`rounded-full border px-2.5 py-1 text-[10.5px] font-bold cursor-pointer transition ${
                            active
                              ? "border-cyan-400 bg-cyan-500/25 text-cyan-200"
                              : "border-white/15 bg-black/65 text-zinc-400 hover:text-white"
                          }`}
                        >
                          {active ? "✓ " : "+ "}
                          {g}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Unlimited Custom Details Builder (Add Anything Else!) */}
              <div className="rounded-2xl border border-white/12 bg-black/55 p-3.5 space-y-2.5">
                <p className="text-[11px] font-black uppercase tracking-wider text-purple-300">
                  ✨ Custom Details (Add Anything Else You Want to Share)
                </p>
                {customDetails.length > 0 && (
                  <div className="space-y-1.5">
                    {customDetails.map((cd) => (
                      <div
                        key={cd.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-white/12 bg-zinc-950/90 px-3 py-1.5 text-xs"
                      >
                        <span className="truncate">
                          <strong className="text-purple-300">{cd.label}:</strong>{" "}
                          <span className="text-zinc-200">{cd.value}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setCustomDetails((prev) => prev.filter((x) => x.id !== cd.id))
                          }
                          className="text-red-400 hover:text-red-300 text-xs font-black cursor-pointer px-1"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {customDetails.length < 8 && (
                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                    <input
                      type="text"
                      maxLength={36}
                      value={newDetailLabel}
                      onChange={(e) => setNewDetailLabel(e.target.value)}
                      placeholder="Label (e.g. Pets, Music)"
                      className="sm:col-span-2 h-9 rounded-xl border border-white/20 bg-black/80 px-3 text-xs font-bold text-white placeholder-zinc-500"
                    />
                    <input
                      type="text"
                      maxLength={120}
                      value={newDetailValue}
                      onChange={(e) => setNewDetailValue(e.target.value)}
                      placeholder="Detail value..."
                      className="sm:col-span-2 h-9 rounded-xl border border-white/20 bg-black/80 px-3 text-xs font-bold text-white placeholder-zinc-500"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomDetail}
                      className="h-9 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-black text-white cursor-pointer"
                    >
                      + Add
                    </button>
                  </div>
                )}
              </div>

              {/* Privacy Toggles (Watch Activity & Public Reviews) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-black/65 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-xs font-black text-white">🎬 Show Watched Movies &amp; TV</p>
                    <p className="text-[10px] text-zinc-400">Display recent watches on profile</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowWatchActivity((v) => !v)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      showWatchActivity ? "bg-emerald-500" : "bg-zinc-700"
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        showWatchActivity ? "translate-x-6" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-black/65 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-xs font-black text-white">⭐ Show My Reviews Publicly</p>
                    <p className="text-[10px] text-zinc-400">Let members read your reviews</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPublicReviews((v) => !v)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      showPublicReviews ? "bg-emerald-500" : "bg-zinc-700"
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        showPublicReviews ? "translate-x-6" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 h-11 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:brightness-110 text-xs font-black uppercase tracking-wider text-white cursor-pointer disabled:opacity-50"
                >
                  {saving ? "Saving Public Profile..." : "✓ Save Public Profile"}
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="h-11 px-4 rounded-2xl border border-white/20 bg-white/10 hover:bg-white/20 text-xs font-bold text-white cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            /* ================================================================= */
            /* VIEW MODE: FACEBOOK-STYLE PROFILE TABS (About / Watching / Reviews / Friends) */
            /* ================================================================= */
            <>
              {/* Profile Sub-Tabs */}
              <div className="grid grid-cols-4 gap-1.5 rounded-2xl border border-white/12 bg-black/70 p-1">
                {(
                  [
                    { id: "about", label: "🪪 About" },
                    { id: "watching", label: "🎬 Watching" },
                    { id: "reviews", label: "⭐ Reviews" },
                    { id: "friends", label: `👥 Friends (${friendProfiles.length})` },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`h-9 rounded-xl text-[11px] font-black cursor-pointer transition truncate px-1 ${
                      activeTab === t.id
                        ? "bg-gradient-to-r from-red-600 to-rose-600 text-white shadow-md"
                        : "text-zinc-300 hover:text-white hover:bg-white/10"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* TAB 1: ABOUT & PERSONAL DETAILS */}
              {activeTab === "about" && (
                <div className="space-y-3">
                  {/* Bio & Quote Card */}
                  {(profile.bio || profile.favoriteQuote) && (
                    <div className="rounded-2xl border border-white/12 bg-black/65 p-4 space-y-2">
                      {profile.bio && (
                        <p className="text-xs sm:text-sm text-zinc-100 leading-relaxed">
                          {profile.bio}
                        </p>
                      )}
                      {profile.favoriteQuote && (
                        <p className="text-xs italic text-amber-300 border-l-2 border-amber-400/70 pl-2.5">
                          &ldquo;{profile.favoriteQuote}&rdquo;
                        </p>
                      )}
                    </div>
                  )}

                  {/* Tenure & Milestone Badges Showcase */}
                  <div className="rounded-2xl border border-white/12 bg-black/65 p-3.5 space-y-2">
                    <p className="text-[10.5px] font-black uppercase tracking-wider text-cyan-300">
                      🏅 RABBiT TV Member Milestones
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="rounded-xl border border-white/15 bg-zinc-900/90 px-2.5 py-1 font-bold text-zinc-200">
                        📅 Joined {formatShortDate(tenure.joinedAt) || "Recently"} ({tenure.durationLabel})
                      </span>
                      <span
                        className={`rounded-xl border px-2.5 py-1 font-black ${
                          tenure.hasBlueCheckmark
                            ? "border-sky-400/70 bg-sky-500/20 text-sky-200"
                            : "border-white/10 bg-black/50 text-zinc-500"
                        }`}
                      >
                        {tenure.hasBlueCheckmark ? "✓ Blue Verified (6+ Mo)" : "🔒 Verified Check (6 Mo)"}
                      </span>
                      <span
                        className={`rounded-xl border px-2.5 py-1 font-black ${
                          tenure.hasOneYearBadge
                            ? "border-emerald-400/70 bg-emerald-500/20 text-emerald-200"
                            : "border-white/10 bg-black/50 text-zinc-500"
                        }`}
                      >
                        {tenure.hasOneYearBadge ? "🏅 1-Year Veteran" : "🔒 1-Year Badge"}
                      </span>
                      <span
                        className={`rounded-xl border px-2.5 py-1 font-black ${
                          tenure.hasTwoYearBadge
                            ? "border-amber-400/75 bg-amber-500/25 text-amber-200"
                            : "border-white/10 bg-black/50 text-zinc-500"
                        }`}
                      >
                        {tenure.hasTwoYearBadge ? "👑 2-Year Legend" : "🔒 2-Year Legend"}
                      </span>
                    </div>
                  </div>

                  {/* Facebook-Style Personal Details Card */}
                  <div className="rounded-2xl border border-white/12 bg-black/65 p-4 space-y-2.5">
                    <p className="text-[10.5px] font-black uppercase tracking-wider text-amber-300">
                      🪪 Personal Details &amp; Intro
                    </p>
                    {aboutRows.length === 0 ? (
                      <p className="text-xs text-zinc-400 py-2">
                        {isOwnProfile
                          ? "You haven't added any optional personal details yet. Tap \"Edit Profile & Personal Details\" above to customize your Facebook-style About card!"
                          : `${profile.displayName} hasn't shared extra personal details yet.`}
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {aboutRows.map((row, idx) => (
                          <div
                            key={`${row.label}-${idx}`}
                            className="flex items-start gap-2 rounded-xl border border-white/8 bg-zinc-950/85 px-3 py-2 text-xs"
                          >
                            <span className="shrink-0 text-sm">{row.icon}</span>
                            <div className="min-w-0">
                              <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                                {row.label}
                              </span>
                              <span className="font-bold text-white break-words">
                                {row.value}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: WATCHING & VIEWER DEDICATION */}
              {activeTab === "watching" && (
                <div className="space-y-3">
                  {/* Dedication Meter */}
                  <div className="rounded-2xl border border-white/12 bg-black/70 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-black text-white">
                          {dedication.tierEmoji} {dedication.tierTitle}
                        </p>
                        <p className="text-[11px] text-zinc-400">{dedication.tierDesc}</p>
                      </div>
                      <span className="rounded-xl border border-white/15 bg-zinc-900 px-3 py-1 text-xs font-black text-cyan-300">
                        {dedication.moviesCount} Movies • {dedication.showsCount} TV
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="h-2.5 w-full rounded-full bg-zinc-800 overflow-hidden flex">
                        <div
                          className="h-full bg-gradient-to-r from-red-500 to-amber-500"
                          style={{ width: `${dedication.moviePercent}%` }}
                          title={`Movies: ${dedication.moviePercent}%`}
                        />
                        <div
                          className="h-full bg-gradient-to-r from-cyan-500 to-blue-500"
                          style={{ width: `${dedication.tvPercent}%` }}
                          title={`TV Shows: ${dedication.tvPercent}%`}
                        />
                      </div>
                      <div className="flex justify-between text-[10px] font-bold text-zinc-400">
                        <span>🎥 Movies ({dedication.moviePercent}%)</span>
                        <span>📺 TV Series ({dedication.tvPercent}%)</span>
                      </div>
                    </div>
                  </div>

                  {/* Favorites & Want to Watch */}
                  {(profile.favoriteMovie ||
                    profile.favoriteShow ||
                    profile.watchLaterNote ||
                    (profile.favoriteGenres && profile.favoriteGenres.length > 0)) && (
                    <div className="rounded-2xl border border-white/12 bg-black/65 p-3.5 space-y-2.5 text-xs">
                      {profile.favoriteMovie && (
                        <p>
                          <strong className="text-amber-300">🎥 Favorite Movie:</strong>{" "}
                          {profile.favoriteMovie}
                        </p>
                      )}
                      {profile.favoriteShow && (
                        <p>
                          <strong className="text-cyan-300">📺 Favorite TV Show:</strong>{" "}
                          {profile.favoriteShow}
                        </p>
                      )}
                      {profile.watchLaterNote && (
                        <p>
                          <strong className="text-emerald-300">🍿 Wants to Watch Next:</strong>{" "}
                          {profile.watchLaterNote}
                        </p>
                      )}
                      {profile.favoriteGenres && profile.favoriteGenres.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {profile.favoriteGenres.map((g) => (
                            <span
                              key={g}
                              className="rounded-full border border-cyan-400/40 bg-cyan-950/50 px-2.5 py-0.5 text-[10.5px] font-bold text-cyan-200"
                            >
                              {g}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Recently Watched Movies & TV Poster Grid */}
                  <div className="rounded-2xl border border-white/12 bg-black/65 p-3.5 space-y-2.5">
                    <p className="text-[10.5px] font-black uppercase tracking-wider text-zinc-300">
                      🍿 Recently Watched
                    </p>
                    {profile.showWatchActivity === false ? (
                      <p className="text-xs text-zinc-400 py-2">
                        🔒 {profile.displayName} keeps their recent watch history private.
                      </p>
                    ) : !profile.recentWatches || profile.recentWatches.length === 0 ? (
                      <p className="text-xs text-zinc-400 py-2">
                        {isOwnProfile
                          ? "Tap \"Sync My Watch Stats\" above to showcase your recent movies & TV shows here!"
                          : "No recent watches synced yet."}
                      </p>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {profile.recentWatches.map((item) => (
                          <div
                            key={`${item.mediaType}-${item.id}`}
                            className="rabtv-msg-pop-row rounded-xl border border-white/12 bg-zinc-950/90 overflow-hidden flex items-center gap-2 p-1.5"
                          >
                            {item.posterUrl ? (
                              <img
                                src={item.posterUrl}
                                alt={item.title}
                                loading="lazy"
                                className="h-12 w-9 rounded-lg object-cover shrink-0 bg-zinc-900"
                              />
                            ) : (
                              <div className="h-12 w-9 rounded-lg bg-zinc-900 flex items-center justify-center text-sm shrink-0">
                                {item.mediaType === "tv" ? "📺" : "🎬"}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-[11px] font-black text-white line-clamp-2 leading-tight">
                                {item.title}
                              </p>
                              <p className="text-[9.5px] text-zinc-400 uppercase mt-0.5">
                                {item.mediaType === "tv" ? "TV Series" : "Movie"}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: PUBLIC REVIEWS */}
              {activeTab === "reviews" && (
                <div className="rounded-2xl border border-white/12 bg-black/65 p-4 space-y-2.5">
                  <p className="text-[10.5px] font-black uppercase tracking-wider text-amber-300">
                    ⭐ Public Movie &amp; TV Reviews
                  </p>
                  {profile.showPublicReviews === false && !isOwnProfile ? (
                    <p className="text-xs text-zinc-400 py-4 text-center">
                      🔒 {profile.displayName} has chosen not to display reviews on their public profile.
                    </p>
                  ) : loadingReviews ? (
                    <p className="text-xs text-zinc-400 py-4 text-center">Loading reviews...</p>
                  ) : reviews.length === 0 ? (
                    <p className="text-xs text-zinc-400 py-4 text-center">
                      No public movie or TV reviews posted yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {reviews.map((rev) => (
                        <div
                          key={rev.id}
                          className="rounded-xl border border-white/10 bg-zinc-950/90 p-3 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black text-white truncate">
                              {rev.mediaType === "tv" ? "📺" : "🎬"} {rev.mediaTitle}
                            </span>
                            {rev.rating && (
                              <span className="rounded-full bg-amber-500/20 border border-amber-400/50 px-2 py-0.5 text-[10px] font-black text-amber-300 shrink-0">
                                ★ {rev.rating}/5
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-zinc-200 leading-relaxed">{rev.text}</p>
                          <p className="text-[9.5px] text-zinc-500">
                            {formatShortDate(rev.createdAt)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: WATCH BUDDY FRIENDS */}
              {activeTab === "friends" && (
                <div className="rounded-2xl border border-white/12 bg-black/65 p-4 space-y-2.5">
                  <p className="text-[10.5px] font-black uppercase tracking-wider text-cyan-300">
                    👥 Watch Buddy Friends ({friendProfiles.length})
                  </p>
                  {friendProfiles.length === 0 ? (
                    <p className="text-xs text-zinc-400 py-4 text-center">
                      No Watch Buddy friends listed yet.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {friendProfiles.map((fr) => (
                        <button
                          key={fr.userId}
                          type="button"
                          onClick={() => onOpenOtherProfile(fr)}
                          className="rabtv-msg-pop-row flex items-center gap-2.5 rounded-xl border border-white/12 bg-zinc-950/90 p-2.5 text-left cursor-pointer"
                        >
                          <MascotAvatar mascot={fr.mascot} size="sm" rounded="full" />
                          <div className="min-w-0">
                            <p className="text-xs font-black text-white truncate flex items-center gap-1">
                              <span>{fr.displayName}</span>
                              <MemberMilestoneBadges joinedAt={fr.joinedAt} compact />
                            </p>
                            <p className="text-[10px] text-zinc-400 truncate">
                              {fr.country && fr.country !== "Prefer not to say"
                                ? fr.country
                                : fr.bio || "View profile →"}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default MemberProfileView;