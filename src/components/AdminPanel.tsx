// src/components/AdminPanel.tsx
import React, { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "@tanstack/react-router";
import { AdminBugInbox } from "@/components/AdminBugInbox";
import { AdminReferralModal } from "@/components/AdminReferralModal";
import { resolveRepoAsset } from "@/lib/assets";
import {
  AppTheme,
  verifyAgeLockPin,
  getPinLockoutState,
  recordPinFailure,
  resetPinFailures,
  isValidAgeLockPin,
  getHardwareLimits,
} from "@/lib/settings";
import {
  getBrokenLinksCount,
  clearAllBrokenLinks,
} from "@/lib/broken-links";
import {
  fetchReferralSystemData,
  computeFleetReferralTotals,
  type FleetReferralTotals,
  type ReferralSystemData,
} from "@/lib/referrals";
import {
  ADMIN_STORE_UPDATED_EVENT,
  commitAdminGistFiles,
  fetchFullAdminSnapshot,
  getCachedBrandingConfig,
  sanitizeAdminText,
} from "@/lib/admin-store";
import {
  isGistConfigured,
  fetchGistSnapshot,
  readGistFileText,
  readGistJsonFile,
  patchGistFilesSerialized,
  runSerializedGistTransaction,
  safeJsonParse,
  generateSecureId,
  getLastGistWriteError,
} from "@/lib/gist-client";
import {
  syncMySocialGovernance,
  setUserFeatureRestrictions,
  adminSetModeratorPermission,
  clearLocalChatRemovalOnThisDevice,
  normalizeGovernanceKey,
  type SocialGovernanceDoc,
} from "@/lib/social-governance";
import {
  fetchCompleteServerDirectory,
  type MemberPublicProfile,
} from "@/lib/member-profiles";
import {
  adminRestoreUserChatInNetwork,
  adminSetUserChatBanned,
} from "@/lib/user-chat-service";
import {
  clearLocalUnderageChatRemoval,
  getLocalUnderageRemovalRecord,
} from "@/lib/chat-moderation";

interface AdminPanelProps {
  appTheme: AppTheme;
  getPrimaryBgColor: (theme: AppTheme) => string;
  getPrimaryAccentColor: (theme: AppTheme) => string;
}

const RABBIT_HEADER_PILL = resolveRepoAsset(
  "rabbit-tv-legal-tab-idle.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-legal-tab-idle.jpg"
);
const IMG_AP_TAB_ACTIVE = resolveRepoAsset(
  "rabbit-tv-referral-tab-active.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/refs/heads/main/assets/rabbit-tv-referral-tab-active.jpg"
);
const RABBIT_DIVIDER = resolveRepoAsset(
  "rabbit-divider.jpg",
  "https://raw.githubusercontent.com/rogerskyle0506-ui/RABBiT-TV-2.0/main/assets/rabbit-divider.jpg"
);

const ADMIN_PANEL_MOTION_STYLES = `
  @keyframes rabtvApDropIn {
    0% { opacity: 0; transform: translate3d(0, -10px, 0) scale(0.975); }
    100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
  }
  .rabtv-ap-drop {
    animation: rabtvApDropIn 220ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    transform-origin: top center;
  }
  .rabtv-ap-pop {
    position: relative;
    transition: transform 195ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 195ms ease, border-color 180ms ease;
    will-change: transform;
  }
  .rabtv-ap-pop:hover,
  .rabtv-ap-pop:focus-visible,
  .rabtv-ap-pop:focus-within {
    transform: translateY(-2px) scale(1.035);
    box-shadow: 0 12px 28px rgba(0, 0, 0, 0.78), 0 0 22px rgba(239, 68, 68, 0.38);
    z-index: 12;
  }
  .rabtv-ap-pop:active {
    transform: scale(0.98);
  }
  @media (prefers-reduced-motion: reduce) {
    .rabtv-ap-drop { animation: none !important; }
    .rabtv-ap-pop { transition: none !important; }
  }
`;

const ADMIN_VAULT_LOCKED_KEY = "rabtv_admin_vault_locked";

type AdminSection = "inbox" | "toast" | "keygen" | "restore" | "moderators" | "fleet" | null;
type ToastSeverity = "info" | "warning" | "critical";
type KeyFilterMode = "all" | "active" | "used";

interface RemoteFleetConfig {
  allowTrials: boolean;
  maintenanceMode: boolean;
  motdBanner: string;
  minAppVersion: string;
  updatedAt: number;
}

export function AdminPanel({
  appTheme,
  getPrimaryBgColor,
  getPrimaryAccentColor,
}: AdminPanelProps) {
  void appTheme;
  void getPrimaryBgColor;
  void getPrimaryAccentColor;
  const navigate = useNavigate();

  // Admin Security Vault Lock States
  const [isVaultLocked, setIsVaultLocked] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return sessionStorage.getItem(ADMIN_VAULT_LOCKED_KEY) === "true";
    }
    return false;
  });
  const [vaultPinInput, setVaultPinInput] = useState("");
  const [vaultError, setVaultError] = useState<string | null>(null);

  // Referral Payout Modal & Live Summary Badge States
  const [isReferralModalOpen, setIsReferralModalOpen] = useState(false);
  const [referralTotals, setReferralTotals] =
    useState<FleetReferralTotals | null>(null);

  // Key Generator & Manager States
  const [keygenName, setKeygenName] = useState("");
  const [keygenAge, setKeygenAge] = useState("");
  const [keygenResult, setKeygenResult] = useState<string | null>(null);
  const [lastGeneratedKey, setLastGeneratedKey] = useState<string | null>(null);
  const [copiedKeyId, setCopiedKeyId] = useState<string | null>(null);
  const [remoteKeys, setRemoteKeys] = useState<any[]>([]);
  const [loadingKeys, setLoadingKeys] = useState(false);
  const [keySearchQuery, setKeySearchQuery] = useState("");
  const [keyFilterMode, setKeyFilterMode] = useState<KeyFilterMode>("all");

  // Target User Messaging / Toast Notification States
  const [targetQuery, setTargetQuery] = useState("");
  const [targetMessage, setTargetMessage] = useState("");
  const [toastSeverity, setToastSeverity] = useState<ToastSeverity>("info");
  const [toastPushStatus, setToastPushStatus] = useState<string | null>(null);
  const [activeNotifs, setActiveNotifs] = useState<any[]>([]);
  const [loadingNotifs, setLoadingNotifs] = useState(false);

  // Fleet Command & Remote Config States
  const [fleetConfig, setFleetConfig] = useState<RemoteFleetConfig>({
    allowTrials: true,
    maintenanceMode: false,
    motdBanner: "",
    minAppVersion: "1.2.0",
    updatedAt: Date.now(),
  });
  const [fleetSyncStatus, setFleetSyncStatus] = useState<string | null>(null);

  // Feature Restoration & Moderator Permissions States
  const [govDoc, setGovDoc] = useState<SocialGovernanceDoc>({
    v: 1,
    updatedAt: 0,
    restrictions: {},
    moderators: {},
  });
  const [govMembers, setGovMembers] = useState<MemberPublicProfile[]>([]);
  const [govLoading, setGovLoading] = useState(false);
  const [govSearch, setGovSearch] = useState("");
  const [modSearch, setModSearch] = useState("");
  const [govBusy, setGovBusy] = useState<string | null>(null);
  const [govStatus, setGovStatus] = useState<string | null>(null);
  const [localUnderageLock, setLocalUnderageLock] = useState(() =>
    getLocalUnderageRemovalRecord()
  );
  const [brokenLinksCount, setBrokenLinksCount] = useState<number>(() =>
    getBrokenLinksCount()
  );

  const [activeAdminSection, setActiveAdminSection] =
    useState<AdminSection>(null);

  const inactivityTimerRef = useRef<number | null>(null);



  // Auto-lock Admin Vault after 5 minutes of inactivity
  const resetInactivityTimer = () => {
    if (inactivityTimerRef.current) {
      window.clearTimeout(inactivityTimerRef.current);
    }
    if (!isVaultLocked) {
      inactivityTimerRef.current = window.setTimeout(() => {
        setIsVaultLocked(true);
        if (typeof window !== "undefined") {
          sessionStorage.setItem(ADMIN_VAULT_LOCKED_KEY, "true");
        }
      }, 5 * 60 * 1000);
    }
  };

  useEffect(() => {
    resetInactivityTimer();
    return () => {
      if (inactivityTimerRef.current) {
        window.clearTimeout(inactivityTimerRef.current);
      }
    };
  }, [isVaultLocked, activeAdminSection, isReferralModalOpen]);

  const refreshLocalBrokenLinksCount = () => {
    setBrokenLinksCount(getBrokenLinksCount());
  };

  const fetchRemoteAdminData = async () => {
    if (!isGistConfigured()) return;

    setLoadingKeys(true);
    setLoadingNotifs(true);
    try {
      const snap = await fetchGistSnapshot({ force: true, maxAgeMs: 0 });
      if (!snap) return;

      const [rawKeysText, rawNotifsText, rawAdminText, rawBrandText, rawRefText] =
        await Promise.all([
          readGistFileText("keys.json", { force: false, maxAgeMs: 30_000 }),
          readGistFileText("notifications.json", { force: false, maxAgeMs: 30_000 }),
          readGistFileText("admin_config.json", { force: false, maxAgeMs: 30_000 }),
          readGistFileText("branding_config.json", { force: false, maxAgeMs: 30_000 }),
          readGistFileText("referrals.json", { force: false, maxAgeMs: 30_000 }),
        ]);

      if (rawKeysText) {
        const parsedKeys = safeJsonParse<any>(rawKeysText, []);
        const list = Array.isArray(parsedKeys)
          ? parsedKeys
          : parsedKeys && typeof parsedKeys === "object" && Array.isArray(parsedKeys.keys)
            ? parsedKeys.keys
            : [];
        setRemoteKeys(
          list.map((item: any) =>
            typeof item === "object" && item !== null
              ? item
              : { key: String(item), active: true, owner: "Legacy" }
          )
        );
      }

      if (rawNotifsText) {
        const parsedNotifs = safeJsonParse<any[]>(rawNotifsText, []);
        setActiveNotifs(Array.isArray(parsedNotifs) ? parsedNotifs : []);
      }

      const parsedAdmin = rawAdminText ? safeJsonParse<any>(rawAdminText, {}) : {};
      const parsedBrand = rawBrandText ? safeJsonParse<any>(rawBrandText, {}) : {};
      const adminTs = Number(parsedAdmin?.updatedAt) || 0;
      const brandTs = Number(parsedBrand?.updatedAt) || 0;
      const merged =
        adminTs > brandTs
          ? { ...parsedBrand, ...parsedAdmin }
          : { ...parsedAdmin, ...parsedBrand };
      if (merged && typeof merged === "object") {
        setFleetConfig((prev) => ({
          ...prev,
          allowTrials:
            typeof merged.allowTrials === "boolean"
              ? merged.allowTrials
              : prev.allowTrials,
          maintenanceMode:
            typeof merged.maintenanceMode === "boolean"
              ? merged.maintenanceMode
              : prev.maintenanceMode,
          motdBanner:
            typeof merged.motdBanner === "string"
              ? merged.motdBanner
              : prev.motdBanner,
          minAppVersion:
            typeof merged.minAppVersion === "string" && merged.minAppVersion.trim()
              ? merged.minAppVersion
              : prev.minAppVersion,
          updatedAt: Number(merged.updatedAt) || prev.updatedAt,
        }));
      }

      if (rawRefText) {
        const parsedRef = safeJsonParse<any>(rawRefText, null);
        if (parsedRef) {
          const normalizedRef: ReferralSystemData = {
            profiles:
              parsedRef &&
              typeof parsedRef.profiles === "object" &&
              !Array.isArray(parsedRef.profiles)
                ? parsedRef.profiles
                : {},
            referrals: Array.isArray(parsedRef?.referrals)
              ? parsedRef.referrals
              : [],
            payouts: Array.isArray(parsedRef?.payouts)
              ? parsedRef.payouts
              : [],
            updatedAt: Number(parsedRef?.updatedAt) || Date.now(),
          };
          setReferralTotals(computeFleetReferralTotals(normalizedRef));
        }
      }
    } catch (err) {
      console.error("Failed to fetch remote admin Gist data", err);
    } finally {
      setLoadingKeys(false);
      setLoadingNotifs(false);
    }
  };

  useEffect(() => {
    void fetchRemoteAdminData();
    refreshLocalBrokenLinksCount();

    const onBrokenUpdated = () => refreshLocalBrokenLinksCount();
    const onReferralsUpdated = () => {
      void fetchReferralSystemData(false).then((d) =>
        setReferralTotals(computeFleetReferralTotals(d))
      );
    };

    const onAdminStoreUpdated = () => {
      const latest = getCachedBrandingConfig();
      setFleetConfig({
        allowTrials: latest.allowTrials,
        maintenanceMode: latest.maintenanceMode,
        motdBanner: latest.motdBanner,
        minAppVersion: latest.minAppVersion,
        updatedAt: latest.updatedAt,
      });
    };

    window.addEventListener("rabtv_broken_links_updated", onBrokenUpdated);
    window.addEventListener("rabtv_referrals_updated", onReferralsUpdated);
    window.addEventListener(ADMIN_STORE_UPDATED_EVENT, onAdminStoreUpdated);
    return () => {
      window.removeEventListener("rabtv_broken_links_updated", onBrokenUpdated);
      window.removeEventListener("rabtv_referrals_updated", onReferralsUpdated);
      window.removeEventListener(ADMIN_STORE_UPDATED_EVENT, onAdminStoreUpdated);
    };
  }, []);

  const uniqueUsers = useMemo(
    () =>
      Array.from(
        new Set(
          remoteKeys
            .map((k) => k.owner || k.usedBy)
            .filter(
              (u) =>
                u &&
                u !== "Legacy" &&
                u !== "Admin Recycled" &&
                u !== "Unassigned"
            )
        )
      ),
    [remoteKeys]
  );

  const keyStats = useMemo(() => {
    let activeCount = 0;
    let usedCount = 0;
    for (const k of remoteKeys) {
      if (k.active) activeCount++;
      else usedCount++;
    }
    return {
      total: remoteKeys.length,
      active: activeCount,
      used: usedCount,
    };
  }, [remoteKeys]);

  const filteredKeys = useMemo(() => {
    return remoteKeys.filter((kObj) => {
      if (keyFilterMode === "active" && !kObj.active) return false;
      if (keyFilterMode === "used" && kObj.active) return false;

      if (keySearchQuery.trim()) {
        const q = keySearchQuery.trim().toLowerCase();
        const keyMatch = String(kObj.key || "")
          .toLowerCase()
          .includes(q);
        const ownerMatch = String(kObj.owner || kObj.usedBy || "")
          .toLowerCase()
          .includes(q);
        return keyMatch || ownerMatch;
      }
      return true;
    });
  }, [remoteKeys, keyFilterMode, keySearchQuery]);

  // Vault Lock & 4-6 Digit Hashed PIN Unlock Handlers
  const handleLockVault = () => {
    setIsVaultLocked(true);
    setIsReferralModalOpen(false);
    setVaultPinInput("");
    setVaultError(null);
    if (typeof window !== "undefined") {
      sessionStorage.setItem(ADMIN_VAULT_LOCKED_KEY, "true");
    }
  };

  const handleUnlockVault = async (e: React.FormEvent) => {
    e.preventDefault();
    const lockState = getPinLockoutState();
    if (lockState.isLocked) {
      setVaultError(
        `⏳ Too many failed attempts. Wait ${lockState.remainingSeconds}s.`
      );
      return;
    }

    if (!isValidAgeLockPin(vaultPinInput)) {
      setVaultError("⚠️ Enter your 4 to 6 digit security PIN.");
      return;
    }

    const valid = await verifyAgeLockPin(vaultPinInput);
    if (valid) {
      resetPinFailures();
      setIsVaultLocked(false);
      setVaultPinInput("");
      setVaultError(null);
      if (typeof window !== "undefined") {
        sessionStorage.removeItem(ADMIN_VAULT_LOCKED_KEY);
      }
    } else {
      const next = recordPinFailure();
      setVaultPinInput("");
      if (next.isLocked) {
        setVaultError(
          `🚨 Vault locked for ${next.remainingSeconds}s due to failed PIN attempts.`
        );
      } else {
        setVaultError(
          `❌ Incorrect Admin PIN (${next.attemptsLeft} attempts left).`
        );
      }
    }
  };

  const handleStepDownAdmin = () => {
    if (typeof window === "undefined") return;
    localStorage.setItem("rabtv_is_admin", "false");
    window.dispatchEvent(new Event("rabtv_settings_updated"));
  };

  const handleCopyKey = async (keyStr: string) => {
    try {
      await navigator.clipboard.writeText(keyStr);
      setCopiedKeyId(keyStr);
      window.setTimeout(() => setCopiedKeyId(null), 2000);
    } catch {
      // ignore clipboard errors on TV WebViews
    }
  };

  const handleExportKeysBackup = () => {
    const blob = new Blob([JSON.stringify(remoteKeys, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rabtv_admin_keys_backup_${new Date()
      .toISOString()
      .slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleKeygen = async (e: React.FormEvent) => {
    e.preventDefault();
    resetInactivityTimer();

    if (!isGistConfigured()) {
      setKeygenResult("⚠️ GIST_ID or VITE_GH_PAT is missing from environment secrets.");
      return;
    }
    const age = parseInt(keygenAge.trim(), 10);
    if (!keygenName.trim() || isNaN(age) || age < 1 || age > 120) {
      setKeygenResult("Enter a valid name and age (1–120).");
      return;
    }

    const randomEntropy =
      typeof window !== "undefined" && window.crypto
        ? window.crypto.getRandomValues(new Uint32Array(1))[0]
        : Math.floor(Math.random() * 1000000);
    const rawKeyString = `${keygenName.trim().toLowerCase()}-${age}-${Date.now()}-${randomEntropy}`;
    const generatedKey = Math.abs(
      rawKeyString
        .split("")
        .reduce((acc, char) => (acc << 5) - acc + char.charCodeAt(0), 0)
    ).toString();

    setLastGeneratedKey(generatedKey);
    setKeygenResult(`Generated Key: ${generatedKey} — Saving to Cloud...`);

    const saved = await runSerializedGistTransaction(async () => {
      const existing = await readGistJsonFile<any[]>("keys.json", [], { force: true });
      const keysList = Array.isArray(existing) ? [...existing] : [];
      keysList.push({
        key: String(generatedKey),
        active: true,
        owner: `${keygenName.trim()} (${age})`,
        createdAt: new Date().toISOString(),
      });
      return patchGistFilesSerialized({
        "keys.json": { content: JSON.stringify(keysList) },
      });
    });

    if (saved) {
      setKeygenResult(`✅ Key [${generatedKey}] Saved & Activated!`);
      setKeygenName("");
      setKeygenAge("");
      void fetchRemoteAdminData();
    } else {
      const detail = getLastGistWriteError();
      setKeygenResult(
        detail
          ? `⚠️ Could not save key (${detail}).`
          : "⚠️ Could not save key to cloud. Check connection and try again."
      );
    }
  };

  const handleModifyKeyStatus = async (
    targetKey: string,
    action: "toggle" | "delete"
  ) => {
    resetInactivityTimer();
    if (!isGistConfigured()) return;

    const ok = await runSerializedGistTransaction(async () => {
      const existing = await readGistJsonFile<any[]>("keys.json", [], { force: true });
      if (!Array.isArray(existing)) return false;
      const nextList = existing
        .map((item: any) => {
          const kVal = typeof item === "object" ? item.key : item;
          if (String(kVal) === String(targetKey)) {
            if (action === "delete") return null;
            const currentActive = typeof item === "object" ? item.active : true;
            return {
              ...item,
              key: kVal,
              active: !currentActive,
              owner: item.owner || item.usedBy || "Admin Recycled",
            };
          }
          return item;
        })
        .filter(Boolean);
      return patchGistFilesSerialized({
        "keys.json": { content: JSON.stringify(nextList) },
      });
    });

    if (ok) {
      void fetchRemoteAdminData();
    }
  };

  const handlePushTargetToast = async (e: React.FormEvent) => {
    e.preventDefault();
    resetInactivityTimer();

    if (!isGistConfigured()) {
      setToastPushStatus("⚠️ Cloud credentials missing.");
      return;
    }
    if (!targetQuery.trim() || !targetMessage.trim()) {
      setToastPushStatus("⚠️ Provide target (ALL / Name / PIN / Age) and message.");
      return;
    }

    setToastPushStatus("Pushing notification toast...");
    const prefix =
      toastSeverity === "critical"
        ? "🚨 [URGENT] "
        : toastSeverity === "warning"
          ? "⚠️ "
          : "";
    const newToast = {
      target: targetQuery.trim(),
      message: `${prefix}${targetMessage.trim()}`,
      severity: toastSeverity,
      timestamp: Date.now(),
      id: generateSecureId("ntf", 4),
    };

    const res = await runSerializedGistTransaction(async () => {
      const existing = await readGistJsonFile<any[]>("notifications.json", [], { force: true });
      const nextList = [...(Array.isArray(existing) ? existing : []), newToast];
      const ok = await patchGistFilesSerialized({
        "notifications.json": { content: JSON.stringify(nextList) },
      });
      return { ok, nextList };
    });

    if (res.ok) {
      setToastPushStatus(`✅ Toast pushed to [${targetQuery.trim()}]`);
      setTargetMessage("");
      setActiveNotifs(res.nextList);
      window.setTimeout(() => setToastPushStatus(null), 4000);
    } else {
      const detail = getLastGistWriteError();
      setToastPushStatus(
        detail
          ? `⚠️ Failed to push toast (${detail}).`
          : "⚠️ Failed to push toast notification."
      );
    }
  };

  const handleDeleteNotification = async (
    toastId?: string,
    clearAll = false
  ) => {
    resetInactivityTimer();
    if (!isGistConfigured()) return;

    const updatedList = clearAll
      ? []
      : activeNotifs.filter((n) => n.id !== toastId);

    const ok = await patchGistFilesSerialized({
      "notifications.json": { content: JSON.stringify(updatedList) },
    });

    if (ok) {
      setActiveNotifs(updatedList);
      setToastPushStatus(clearAll ? "🗑️ Cleared all queued toasts!" : "✓ Removed toast.");
      window.setTimeout(() => setToastPushStatus(null), 2500);
    }
  };

  const loadGovernanceAndMembers = async (force = false) => {
    setGovLoading(true);
    try {
      const [gov, dir] = await Promise.all([
        syncMySocialGovernance(force),
        fetchCompleteServerDirectory({ force }).catch(() => ({
          members: [],
          profilesById: {},
        })),
      ]);
      setGovDoc(gov);
      setGovMembers(dir.members);
      setLocalUnderageLock(getLocalUnderageRemovalRecord());
    } finally {
      setGovLoading(false);
    }
  };

  useEffect(() => {
    if (activeAdminSection === "restore" || activeAdminSection === "moderators") {
      void loadGovernanceAndMembers(true);
    }
  }, [activeAdminSection]);

  const handleRestoreLocalTestDevice = () => {
    clearLocalUnderageChatRemoval(18);
    clearLocalChatRemovalOnThisDevice(18);
    setLocalUnderageLock(null);
    setGovStatus("✅ Chat restored & underage test lock cleared on THIS device!");
    window.setTimeout(() => setGovStatus(null), 4000);
  };

  const handleAdminFeatureUpdate = async (
    target: { displayName: string; userId?: string },
    patch: {
      chatRemoved?: boolean;
      movieClubRemoved?: boolean;
      interactionsRemoved?: boolean;
    },
    successLabel: string
  ) => {
    const key = normalizeGovernanceKey(target.displayName || target.userId);
    if (!key || govBusy) return;
    setGovBusy(key);
    try {
      const res = await setUserFeatureRestrictions({
        displayName: target.displayName,
        userId: target.userId,
        ...patch,
        restoreAgeTo: 18,
      });
      if (res.ok && res.doc) {
        setGovDoc(res.doc);
        if (patch.chatRemoved === false || patch.interactionsRemoved === false) {
          await adminRestoreUserChatInNetwork(target.displayName, target.userId);
        } else if (patch.chatRemoved === true && target.userId) {
          await adminSetUserChatBanned({
            targetUserId: target.userId,
            targetUserName: target.displayName,
            banned: true,
          });
        }
        setGovStatus(`✅ ${successLabel} for ${target.displayName}!`);
        window.setTimeout(() => setGovStatus(null), 4000);
      } else {
        setGovStatus(`⚠️ ${res.error || "Failed updating feature permissions."}`);
      }
    } finally {
      setGovBusy(null);
    }
  };

  const handleToggleModerator = async (
    target: { displayName: string; userId?: string },
    grant: boolean
  ) => {
    const key = normalizeGovernanceKey(target.displayName || target.userId);
    if (!key || govBusy) return;
    setGovBusy(key);
    try {
      const res = await adminSetModeratorPermission({
        displayName: target.displayName,
        userId: target.userId,
        grant,
      });
      if (res.ok && res.doc) {
        setGovDoc(res.doc);
        setGovStatus(
          grant
            ? `🛡️ Granted Moderator permissions to ${target.displayName}!`
            : `Revoked Moderator permissions from ${target.displayName}.`
        );
        window.setTimeout(() => setGovStatus(null), 4000);
      } else {
        setGovStatus(`⚠️ ${res.error || "Could not update Moderator role."}`);
      }
    } finally {
      setGovBusy(null);
    }
  };

  const handleSyncFleetConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    resetInactivityTimer();
    setFleetSyncStatus("Syncing remote fleet config to Gist...");
    try {
      const snapRes = await fetchFullAdminSnapshot();
      const baseBranding = snapRes.ok
        ? snapRes.snapshot.branding
        : getCachedBrandingConfig();

      const now = Date.now();
      const cleanMotd = sanitizeAdminText(fleetConfig.motdBanner, 180);
      const cleanMinVer =
        sanitizeAdminText(fleetConfig.minAppVersion, 20) || "1.2.0";

      const legacyPayload: RemoteFleetConfig = {
        allowTrials: fleetConfig.allowTrials,
        maintenanceMode: fleetConfig.maintenanceMode,
        motdBanner: cleanMotd,
        minAppVersion: cleanMinVer,
        updatedAt: now,
      };

      const fullBrandingPayload = {
        ...baseBranding,
        ...legacyPayload,
      };

      const res = await commitAdminGistFiles({
        filesToUpdate: {
          "branding_config.json": fullBrandingPayload,
          "admin_config.json": legacyPayload,
        },
        audit: {
          action: "SIDEBAR_FLEET_SYNC",
          target: "branding_config.json + admin_config.json",
          reason: `Maintenance=${legacyPayload.maintenanceMode ? "ON" : "OFF"}, Trials=${legacyPayload.allowTrials ? "ON" : "OFF"}${cleanMotd ? `, MOTD="${cleanMotd}"` : ""}`,
        },
      });

      if (res.ok) {
        setFleetConfig(legacyPayload);
        setFleetSyncStatus("✅ Fleet Policies Synced to Gist!");
        window.setTimeout(() => setFleetSyncStatus(null), 3500);
      } else {
        setFleetSyncStatus(`⚠️ ${res.error || "Failed to sync fleet config."}`);
      }
    } catch (err: any) {
      setFleetSyncStatus(`⚠️ Error: ${err.message || err}`);
    }
  };

  const handleClearQuarantinedBrokenLinks = () => {
    if (typeof window === "undefined") return;
    clearAllBrokenLinks();
    refreshLocalBrokenLinksCount();
    window.dispatchEvent(new Event("rabtv_catalog_updated"));
    setFleetSyncStatus("✓ Restored all locally reported broken titles!");
    window.setTimeout(() => setFleetSyncStatus(null), 3000);
  };

  const crimsonSubPanelClass =
    "rabtv-ap-drop relative w-full p-4 rounded-2xl mt-2 shadow-[0_12px_35px_rgba(0,0,0,0.9)] overflow-hidden box-border bg-[#0c0a09]/92 border border-red-500/40 space-y-3";

  const renderCrimsonAccordionButton = (
    sectionId: AdminSection,
    icon: string,
    title: string,
    badgeText?: string
  ) => {
    const isActive = activeAdminSection === sectionId;
    return (
      <button
        type="button"
        onClick={() => {
          resetInactivityTimer();
          setActiveAdminSection(isActive ? null : sectionId);
        }}
        className={`crystal-admin-pill w-full flex items-center justify-between gap-2 px-4 py-3 text-left text-xs font-extrabold text-red-100 relative overflow-hidden rounded-2xl border border-red-500/35 cursor-pointer box-border transition-all duration-200 ease-out hover:scale-[1.03] focus:scale-[1.04] hover:-translate-y-0.5 focus:-translate-y-0.5 active:scale-[0.98] focus:outline-none ${
          isActive
            ? "ring-2 ring-red-400 shadow-[0_0_24px_rgba(239,68,68,0.5)]"
            : "hover:border-red-400/70 hover:shadow-[0_8px_22px_rgba(239,68,68,0.35)] focus:ring-2 focus:ring-red-400"
        }`}
      >
        <div
          className="absolute inset-0 pointer-events-none z-0 opacity-85"
          style={{
            backgroundImage: `url(${isActive ? IMG_AP_TAB_ACTIVE : RABBIT_HEADER_PILL})`,
            backgroundSize: "100% 100%",
            backgroundRepeat: "no-repeat",
            backgroundPosition: "center center",
          }}
        >
          <div className="absolute inset-0 bg-gradient-to-r from-red-950/80 via-red-900/50 to-red-950/80 backdrop-blur-[3px] w-full h-full" />
        </div>

        <span className="relative z-10 flex items-center gap-2 min-w-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
          <span className="text-sm shrink-0">{icon}</span>
          <span className="truncate">{title}</span>
        </span>

        <div className="relative z-10 flex items-center gap-1.5 shrink-0">
          {badgeText && (
            <span className="rounded-full bg-black/70 border border-red-400/40 px-2 py-0.5 text-[9px] font-black text-amber-300">
              {badgeText}
            </span>
          )}
          <span
            className={`text-[10px] text-red-300 transform transition-transform duration-200 ${
              isActive ? "rotate-180" : ""
            }`}
          >
            ▼
          </span>
        </div>
      </button>
    );
  };

  const referralBadgeText = referralTotals
    ? referralTotals.totalOwedNow > 0
      ? `$${referralTotals.totalOwedNow.toFixed(0)} Owed`
      : referralTotals.pendingApprovals > 0
        ? `${referralTotals.pendingApprovals} Pending`
        : `${referralTotals.totalConfirmedPaid} Paid`
    : undefined;

  return (
    <div className="space-y-3 w-full box-border">
      <style>{ADMIN_PANEL_MOTION_STYLES}</style>
      {/* Executive Command Header */}
      <div className={`rounded-2xl bg-gradient-to-r from-red-950/80 via-black/85 to-red-950/80 border border-red-500/45 p-3 shadow-[0_0_20px_rgba(239,68,68,0.25)] ${getHardwareLimits().effectiveMode === "low" ? "" : "backdrop-blur-xl"} space-y-2.5`}>
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-red-600/30 border border-red-400/50 text-sm shadow-[0_0_10px_rgba(239,68,68,0.6)]">
            🔐
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-xs font-black uppercase tracking-wider text-red-300">
              Admin Command Center
            </h3>
            <span className="block text-[10px] text-amber-300/95 font-bold">
              {isVaultLocked
                ? "● Vault Locked"
                : `● ${keyStats.active} Active Keys • ${activeNotifs.length} Toasts`}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {!isVaultLocked ? (
            <button
              type="button"
              onClick={handleLockVault}
              className="py-1.5 px-2.5 rounded-xl bg-red-950/85 hover:bg-red-800 border border-red-400/40 text-[11px] font-extrabold text-red-100 transition cursor-pointer"
              title="Lock Admin Controls with PIN"
            >
              🔒 Lock Vault
            </button>
          ) : (
            <div className="py-1.5 px-2.5 rounded-xl bg-black/60 border border-red-500/30 text-[10px] font-bold text-red-300 text-center">
              🛡️ Locked
            </div>
          )}
          <button
            type="button"
            onClick={handleStepDownAdmin}
            className="py-1.5 px-2.5 rounded-xl bg-black/75 hover:bg-red-600 border border-white/15 hover:border-red-300 text-[11px] font-bold text-slate-200 hover:text-white transition cursor-pointer"
            title="Exit Admin Mode on this device"
          >
            🚪 Exit Admin
          </button>
        </div>
      </div>

      {/* SECURITY VAULT PIN GATE */}
      {isVaultLocked ? (
        <div className={`${crimsonSubPanelClass} text-center py-5`}>
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-2xl bg-red-600/25 border border-red-400/50 text-lg shadow-[0_0_15px_rgba(239,68,68,0.5)]">
            🛡️
          </div>
          <h4 className="text-xs font-black uppercase tracking-wider text-red-200">
            Admin Vault Locked
          </h4>
          <p className="text-[11px] text-slate-300 leading-relaxed">
            Enter your 4–6 digit security PIN to unlock Keygen, Broadcasts,
            Referral Payouts, and Fleet Controls.
          </p>
          <form onSubmit={handleUnlockVault} className="space-y-2.5 pt-1">
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              placeholder="••••••"
              value={vaultPinInput}
              onChange={(e) =>
                setVaultPinInput(e.target.value.replace(/\D/g, "").slice(0, 6))
              }
              className="w-40 mx-auto block text-center rounded-xl border border-red-500/40 bg-black/80 px-3 py-2 text-sm font-black text-white tracking-[0.3em] focus:outline-none focus:ring-2 focus:ring-red-400"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-red-600 via-rose-600 to-orange-600 text-white text-xs font-extrabold shadow-lg shadow-red-600/30 transition hover:scale-[1.02] cursor-pointer"
            >
              🔓 Unlock Command Center
            </button>
          </form>
          {vaultError && (
            <p className="text-[11px] font-bold text-amber-300">{vaultError}</p>
          )}
        </div>
      ) : (
        <div className="space-y-2.5 w-full box-border">
          {/* FULL-SCREEN COMMAND CENTER LAUNCHER (/admin) */}
          <button
            type="button"
            onClick={() => {
              resetInactivityTimer();
              navigate({ to: "/admin" as any });
            }}
            className="crystal-admin-pill w-full flex items-center justify-between gap-2 px-4 py-3 text-left text-xs font-black text-white relative overflow-hidden rounded-2xl border border-cyan-400/60 cursor-pointer box-border transition-all duration-200 ease-out hover:scale-[1.03] focus:scale-[1.04] hover:-translate-y-0.5 active:scale-[0.98] focus:outline-none focus:ring-2 focus:ring-cyan-400 shadow-[0_8px_24px_rgba(34,211,238,0.28)]"
          >
            <div
              className="absolute inset-0 pointer-events-none z-0 opacity-90"
              style={{
                backgroundImage: `url(${RABBIT_HEADER_PILL})`,
                backgroundSize: "100% 100%",
                backgroundRepeat: "no-repeat",
                backgroundPosition: "center center",
              }}
            >
              <div className="absolute inset-0 bg-gradient-to-r from-[#C4282A]/90 via-red-900/70 to-cyan-950/90 backdrop-blur-[3px] w-full h-full" />
            </div>
            <span className="relative z-10 flex items-center gap-2 min-w-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
              <span className="text-sm shrink-0">⚡</span>
              <span className="truncate">Full Command Center</span>
            </span>
            <span className="relative z-10 rounded-full bg-black/75 border border-cyan-400/50 px-2 py-0.5 text-[9px] font-black text-cyan-200 shrink-0">
              OPEN ↗
            </span>
          </button>

          {/* 0. REFERRAL PAYOUTS & CONFIRMATIONS LEDGER (Full-Screen Portal Modal) */}
          <button
            type="button"
            onClick={() => {
              resetInactivityTimer();
              setIsReferralModalOpen(true);
            }}
            className="crystal-admin-pill w-full flex items-center justify-between gap-2 px-4 py-3 text-left text-xs font-extrabold text-amber-100 relative overflow-hidden rounded-2xl border border-amber-400/50 cursor-pointer box-border transition-all duration-200 ease-out hover:scale-[1.03] focus:scale-[1.04] hover:-translate-y-0.5 active:scale-[0.98] focus:outline-none focus:ring-2 focus:ring-amber-400 shadow-[0_8px_22px_rgba(245,158,11,0.25)]"
          >
            <div
              className="absolute inset-0 pointer-events-none z-0 opacity-85"
              style={{
                backgroundImage: `url(${RABBIT_HEADER_PILL})`,
                backgroundSize: "100% 100%",
                backgroundRepeat: "no-repeat",
                backgroundPosition: "center center",
              }}
            >
              <div className="absolute inset-0 bg-gradient-to-r from-amber-950/85 via-red-950/60 to-amber-950/85 backdrop-blur-[3px] w-full h-full" />
            </div>

            <span className="relative z-10 flex items-center gap-2 min-w-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
              <span className="text-sm shrink-0">💰</span>
              <span className="truncate">Referral Payouts Ledger</span>
            </span>

            <div className="relative z-10 flex items-center gap-1.5 shrink-0">
              {referralBadgeText && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[9px] font-black border ${
                    referralTotals && referralTotals.totalOwedNow > 0
                      ? "bg-emerald-950/90 border-emerald-400/60 text-emerald-300"
                      : "bg-black/75 border-amber-400/45 text-amber-300"
                  }`}
                >
                  {referralBadgeText}
                </span>
              )}
              <span className="text-[11px] font-black text-amber-300">↗</span>
            </div>
          </button>

          {/* 1. BUG REPORTS INBOX */}
          <div className="w-full box-border">
            {renderCrimsonAccordionButton("inbox", "🐞", "Bug Reports Inbox")}
            {activeAdminSection === "inbox" && (
              <div className={crimsonSubPanelClass}>
                <AdminBugInbox />
              </div>
            )}
          </div>

          {/* 2. PUSH TOAST & BROADCASTS */}
          <div className="w-full box-border">
            {renderCrimsonAccordionButton(
              "toast",
              "📢",
              "Push Toasts & Alerts",
              activeNotifs.length > 0 ? `${activeNotifs.length}` : undefined
            )}
            {activeAdminSection === "toast" && (
              <div className={crimsonSubPanelClass}>
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-red-300">
                      Target Recipient
                    </span>
                    <button
                      type="button"
                      onClick={() => setTargetQuery("ALL")}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold transition cursor-pointer ${
                        targetQuery.toUpperCase() === "ALL"
                          ? "bg-red-600 text-white shadow-[0_0_12px_rgba(239,68,68,0.6)]"
                          : "bg-red-950/80 border border-red-500/40 text-red-200 hover:bg-red-900/80"
                      }`}
                    >
                      🌐 All Users
                    </button>
                  </div>

                  <form
                    onSubmit={handlePushTargetToast}
                    className="space-y-2.5 w-full box-border"
                  >
                    {uniqueUsers.length > 0 && (
                      <select
                        value={
                          uniqueUsers.includes(targetQuery) ? targetQuery : ""
                        }
                        onChange={(e) => setTargetQuery(e.target.value)}
                        className="w-full rounded-xl border border-red-500/35 bg-black/80 px-3 py-2 text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-red-400 cursor-pointer box-border"
                      >
                        <option value="">
                          Pick user ({uniqueUsers.length})...
                        </option>
                        {uniqueUsers.map((user) => (
                          <option
                            key={user}
                            value={user}
                            className="bg-slate-950 text-white"
                          >
                            👤 {user}
                          </option>
                        ))}
                      </select>
                    )}

                    <input
                      type="text"
                      placeholder="Target: ALL, Name, PIN, or Age"
                      value={targetQuery}
                      onChange={(e) => setTargetQuery(e.target.value)}
                      className="w-full rounded-xl border border-red-500/35 bg-black/80 px-3 py-2 text-xs font-bold text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-400 box-border"
                    />

                    {/* Alert Severity Level */}
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: "info", label: "🔔 Info" },
                          { id: "warning", label: "⚠️ Warn" },
                          { id: "critical", label: "🚨 Urgent" },
                        ] as { id: ToastSeverity; label: string }[]
                      ).map((sev) => (
                        <button
                          key={sev.id}
                          type="button"
                          onClick={() => setToastSeverity(sev.id)}
                          className={`py-1.5 px-1 rounded-xl text-[10px] font-extrabold transition cursor-pointer ${
                            toastSeverity === sev.id
                              ? "bg-gradient-to-r from-red-600 to-orange-600 text-white shadow-md"
                              : "bg-black/70 border border-red-500/30 text-red-200 hover:bg-red-950/70"
                          }`}
                        >
                          {sev.label}
                        </button>
                      ))}
                    </div>

                    <textarea
                      rows={3}
                      placeholder="Type announcement message..."
                      value={targetMessage}
                      onChange={(e) => setTargetMessage(e.target.value)}
                      className="w-full rounded-xl border border-red-500/35 bg-black/80 px-3 py-2 text-xs font-bold text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-400 resize-none box-border leading-relaxed"
                    />

                    <button
                      type="submit"
                      className="w-full py-2.5 rounded-xl bg-gradient-to-r from-red-600 via-rose-600 to-orange-600 text-white text-xs font-extrabold shadow-lg shadow-red-600/35 transition hover:scale-[1.02] active:scale-95 cursor-pointer"
                    >
                      🚀 Push Toast to User Screen
                    </button>
                  </form>

                  {toastPushStatus && (
                    <div className="rounded-xl bg-black/80 border border-red-500/40 p-2 text-center">
                      <p className="text-[11px] font-bold text-amber-300">
                        {toastPushStatus}
                      </p>
                    </div>
                  )}

                  {/* Active Gist Notifications Queue Manager */}
                  <div className="pt-2.5 border-t border-red-500/25 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-300">
                        Queued Toasts ({activeNotifs.length})
                      </span>
                      {activeNotifs.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleDeleteNotification(undefined, true)
                          }
                          className="px-2 py-0.5 rounded-lg bg-red-950/80 hover:bg-red-700 border border-red-500/40 text-[9px] font-bold text-red-200 transition cursor-pointer"
                        >
                          🗑️ Purge All
                        </button>
                      )}
                    </div>

                    {loadingNotifs ? (
                      <p className="text-[10px] text-slate-400 text-center py-1">
                        Loading queue...
                      </p>
                    ) : activeNotifs.length === 0 ? (
                      <p className="text-[10px] text-slate-400 text-center py-1">
                        No active toasts queued on Gist.
                      </p>
                    ) : (
                      <div className="max-h-32 overflow-y-auto space-y-1.5 pr-1 scrollbar-none">
                        {activeNotifs.map((n) => (
                          <div
                            key={n.id || n.timestamp}
                            className="rabtv-ap-pop flex items-center justify-between gap-2 rounded-xl bg-black/75 border border-red-500/25 px-2.5 py-1.5 text-[10px]"
                          >
                            <div className="min-w-0 flex-1 truncate">
                              <span className="font-extrabold text-amber-300">
                                [{n.target}]
                              </span>{" "}
                              <span className="text-slate-200">{n.message}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                void handleDeleteNotification(n.id, false)
                              }
                              className="px-1.5 py-0.5 rounded bg-red-600/40 hover:bg-red-600 text-red-100 text-[9px] font-bold shrink-0 cursor-pointer"
                              title="Delete Toast"
                            >
                              ✕
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 3. KEY GENERATOR & LICENSES */}
          <div className="w-full box-border">
            {renderCrimsonAccordionButton(
              "keygen",
              "🔑",
              "Key Manager",
              `${keyStats.total} Keys`
            )}
            {activeAdminSection === "keygen" && (
              <div className={crimsonSubPanelClass}>
                <form
                  onSubmit={handleKeygen}
                  className="space-y-2 w-full box-border"
                >
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      placeholder="User name"
                      value={keygenName}
                      onChange={(e) => setKeygenName(e.target.value)}
                      className="col-span-2 rounded-xl border border-red-500/35 bg-black/80 px-3 py-2 text-xs font-bold text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-400 box-border"
                    />
                    <input
                      type="number"
                      min={1}
                      max={120}
                      placeholder="Age"
                      value={keygenAge}
                      onChange={(e) => setKeygenAge(e.target.value)}
                      className="col-span-1 rounded-xl border border-red-500/35 bg-black/80 px-2 py-2 text-center text-xs font-bold text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-400 box-border"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-red-600 via-rose-600 to-orange-600 text-white text-xs font-extrabold shadow-lg shadow-red-600/35 transition hover:scale-[1.02] active:scale-95 cursor-pointer"
                  >
                    ⚡ Generate & Push Key to Gist
                  </button>
                </form>

                {keygenResult && (
                  <div className="rounded-xl bg-black/80 border border-red-500/40 p-2.5 text-center space-y-1.5">
                    <p className="text-[11px] font-bold text-amber-300 break-words">
                      {keygenResult}
                    </p>
                    {lastGeneratedKey && (
                      <button
                        type="button"
                        onClick={() => void handleCopyKey(lastGeneratedKey)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-red-600/45 hover:bg-red-600 border border-red-400/50 px-3 py-1 text-[10px] font-extrabold text-white transition cursor-pointer"
                      >
                        {copiedKeyId === lastGeneratedKey
                          ? "✓ Copied!"
                          : `📋 Copy [${lastGeneratedKey}]`}
                      </button>
                    )}
                  </div>
                )}

                <div className="pt-2.5 border-t border-red-500/25 space-y-2 w-full box-border">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold text-slate-200">
                      {keyStats.active} Active • {keyStats.used} Used
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleExportKeysBackup}
                        className="px-2.5 py-1 rounded-lg bg-black/75 border border-red-500/35 hover:bg-red-950 text-[10px] font-bold text-amber-300 transition cursor-pointer"
                      >
                        💾 Backup
                      </button>
                      <button
                        type="button"
                        onClick={() => void fetchRemoteAdminData()}
                        className="px-2.5 py-1 rounded-lg bg-red-950/80 border border-red-500/40 hover:bg-red-900/80 text-[10px] font-bold text-red-100 transition cursor-pointer"
                      >
                        {loadingKeys ? "..." : "🔄 Sync"}
                      </button>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={keySearchQuery}
                    onChange={(e) => setKeySearchQuery(e.target.value)}
                    placeholder="Search user or key..."
                    className="w-full rounded-xl border border-red-500/35 bg-black/80 px-3 py-1.5 text-xs font-bold text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-red-400 box-border"
                  />

                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: "all", label: `All (${keyStats.total})` },
                        { id: "active", label: `Active (${keyStats.active})` },
                        { id: "used", label: `Used (${keyStats.used})` },
                      ] as { id: KeyFilterMode; label: string }[]
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setKeyFilterMode(mode.id)}
                        className={`py-1.5 rounded-xl text-[10px] font-extrabold transition cursor-pointer ${
                          keyFilterMode === mode.id
                            ? "bg-red-600 text-white shadow"
                            : "bg-black/70 text-slate-300 hover:text-white border border-white/10"
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>

                  <div className="max-h-52 overflow-y-auto space-y-2 pr-0.5 w-full box-border scrollbar-none">
                    {filteredKeys.length === 0 ? (
                      <p className="text-[11px] text-slate-400 text-center py-3">
                        No keys match your current filter.
                      </p>
                    ) : (
                      filteredKeys.map((kObj, idx) => (
                        <div
                          key={`${kObj.key}-${idx}`}
                          className="rabtv-ap-pop bg-black/80 p-2.5 rounded-xl border border-red-500/30 space-y-2 w-full box-border"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyKey(String(kObj.key))
                              }
                              className="font-mono text-xs font-black text-amber-300 hover:underline truncate cursor-pointer text-left"
                              title="Tap to copy key"
                            >
                              {kObj.key}
                            </button>
                            <span
                              className={`shrink-0 px-2 py-0.5 rounded-md text-[9px] font-extrabold uppercase ${
                                kObj.active
                                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/35"
                                  : "bg-red-500/20 text-red-300 border border-red-500/35"
                              }`}
                            >
                              {kObj.active ? "Active" : "Claimed"}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-200">
                            <span className="truncate">
                              👤{" "}
                              <strong>
                                {kObj.owner || kObj.usedBy || "Unassigned"}
                              </strong>
                            </span>
                            {copiedKeyId === String(kObj.key) && (
                              <span className="text-[10px] text-emerald-400 font-bold shrink-0">
                                ✓ Copied
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyKey(String(kObj.key))
                              }
                              className="py-1 rounded-lg bg-white/10 hover:bg-white/20 text-slate-100 text-[10px] font-bold transition cursor-pointer"
                            >
                              📋 Copy
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleModifyKeyStatus(kObj.key, "toggle")
                              }
                              className={`py-1 rounded-lg text-[10px] font-extrabold transition cursor-pointer ${
                                kObj.active
                                  ? "bg-amber-600/35 hover:bg-amber-600/60 text-amber-200"
                                  : "bg-emerald-600/35 hover:bg-emerald-600/60 text-emerald-200"
                              }`}
                            >
                              {kObj.active ? "Revoke" : "Activate"}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleModifyKeyStatus(kObj.key, "delete")
                              }
                              className="py-1 rounded-lg bg-red-600/45 hover:bg-red-600 text-red-100 text-[10px] font-extrabold transition cursor-pointer"
                            >
                              🗑️ Del
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 4. RESTORE & MANAGE REMOVED USER FEATURES (Chat / Movie Club / Comments & Reviews) */}
          <div className="w-full box-border">
            {renderCrimsonAccordionButton(
              "restore",
              "🔓",
              "Restore User Features",
              `${
                Object.values(govDoc.restrictions).filter(
                  (r) => r.chatRemoved || r.movieClubRemoved || r.interactionsRemoved
                ).length
              } Restricted`
            )}

            {activeAdminSection === "restore" && (
              <div className={crimsonSubPanelClass}>
                {/* Instant 1-Tap Local Test Account Unlock */}
                <div className="rounded-xl border border-emerald-400/45 bg-emerald-950/35 p-2.5 space-y-2">
                  <p className="text-[11px] font-black text-emerald-300">
                    🔓 Quick Restore on This Device
                  </p>
                  <p className="text-[10px] text-zinc-300 leading-snug">
                    {localUnderageLock
                      ? `Local chat-removal lock detected (age set to ${localUnderageLock.age}). Tap below to restore Chat immediately.`
                      : "Tested Chat removal on this device? Tap below to clear local chat lockouts & restore 18+ age."}
                  </p>
                  <button
                    type="button"
                    onClick={handleRestoreLocalTestDevice}
                    className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-[11px] font-black text-white cursor-pointer"
                  >
                    ✓ Restore Chat on THIS Device Now
                  </button>
                </div>

                {/* Search Any User (or Enter Username Directly) */}
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={govSearch}
                    onChange={(e) => setGovSearch(e.target.value)}
                    placeholder="Search or type username (e.g. Bugs)..."
                    className="flex-1 min-w-0 rounded-xl border border-red-500/35 bg-black/80 px-2.5 py-2 text-xs font-bold text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-red-400"
                  />
                  <button
                    type="button"
                    disabled={govLoading}
                    onClick={() => void loadGovernanceAndMembers(true)}
                    className="px-2.5 rounded-xl border border-red-500/35 bg-red-950/70 hover:bg-red-800 text-xs font-black text-white cursor-pointer shrink-0"
                  >
                    {govLoading ? "..." : "↻"}
                  </button>
                </div>

                {govSearch.trim().length >= 2 && (
                  <div className="rounded-xl border border-cyan-400/35 bg-cyan-950/25 p-2.5 space-y-2">
                    <p className="text-[10.5px] font-black text-cyan-200">
                      Direct Action for &ldquo;{govSearch.trim()}&rdquo;:
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={Boolean(govBusy)}
                        onClick={() =>
                          void handleAdminFeatureUpdate(
                            { displayName: govSearch.trim() },
                            {
                              chatRemoved: false,
                              movieClubRemoved: false,
                              interactionsRemoved: false,
                            },
                            "Restored ALL features & Chat"
                          )
                        }
                        className="py-1.5 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[10.5px] font-black text-white cursor-pointer"
                      >
                        ✓ Return All Features
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(govBusy)}
                        onClick={() =>
                          void handleAdminFeatureUpdate(
                            { displayName: govSearch.trim() },
                            { chatRemoved: true },
                            "Removed Chat"
                          )
                        }
                        className="py-1.5 px-2 rounded-lg bg-red-700 hover:bg-red-600 text-[10.5px] font-black text-white cursor-pointer"
                      >
                        🔇 Remove Chat
                      </button>
                    </div>
                  </div>
                )}

                {govStatus && (
                  <p className="text-[11px] font-bold text-amber-300 text-center bg-black/75 rounded-lg p-1.5 border border-amber-400/35">
                    {govStatus}
                  </p>
                )}

                {/* Currently Restricted Users List */}
                <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
                  {(() => {
                    const q = govSearch.trim().toLowerCase();
                    const restrictedList = Object.values(govDoc.restrictions).filter(
                      (r) =>
                        (r.chatRemoved || r.movieClubRemoved || r.interactionsRemoved) &&
                        (!q || r.displayName.toLowerCase().includes(q))
                    );
                    const matchingMembers = govMembers
                      .filter((m) => {
                        const k = normalizeGovernanceKey(m.displayName);
                        if (restrictedList.some((r) => r.userKey === k)) return false;
                        if (!q) return false;
                        return m.displayName.toLowerCase().includes(q);
                      })
                      .slice(0, 6);

                    if (restrictedList.length === 0 && matchingMembers.length === 0) {
                      return (
                        <p className="text-[11px] text-zinc-400 text-center py-3">
                          {q
                            ? "No matching members in directory — use Direct Action above to restore by username."
                            : "No users currently have removed features in cloud governance. Type a username above to restore an underage test account or manage a user."}
                        </p>
                      );
                    }

                    return (
                      <>
                        {restrictedList.map((r) => (
                          <div
                            key={r.userKey}
                            className="rounded-xl border border-red-400/40 bg-black/75 p-2.5 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <strong className="text-xs font-black text-white truncate">
                                {r.displayName}
                              </strong>
                              <span className="text-[9px] text-zinc-400 shrink-0">
                                by {r.updatedBy}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {r.chatRemoved && (
                                <button
                                  type="button"
                                  disabled={Boolean(govBusy)}
                                  onClick={() =>
                                    void handleAdminFeatureUpdate(
                                      r,
                                      { chatRemoved: false },
                                      "Returned Chat"
                                    )
                                  }
                                  className="px-2 py-1 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-[10px] font-black text-white cursor-pointer"
                                >
                                  ↺ Return Chat
                                </button>
                              )}
                              {r.movieClubRemoved && (
                                <button
                                  type="button"
                                  disabled={Boolean(govBusy)}
                                  onClick={() =>
                                    void handleAdminFeatureUpdate(
                                      r,
                                      { movieClubRemoved: false },
                                      "Returned Movie Club"
                                    )
                                  }
                                  className="px-2 py-1 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-[10px] font-black text-white cursor-pointer"
                                >
                                  ↺ Return Movie Club
                                </button>
                              )}
                              {r.interactionsRemoved && (
                                <button
                                  type="button"
                                  disabled={Boolean(govBusy)}
                                  onClick={() =>
                                    void handleAdminFeatureUpdate(
                                      r,
                                      { interactionsRemoved: false },
                                      "Returned Comments/Reviews"
                                    )
                                  }
                                  className="px-2 py-1 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-[10px] font-black text-white cursor-pointer"
                                >
                                  ↺ Return Interactions
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={Boolean(govBusy)}
                                onClick={() =>
                                  void handleAdminFeatureUpdate(
                                    r,
                                    {
                                      chatRemoved: false,
                                      movieClubRemoved: false,
                                      interactionsRemoved: false,
                                    },
                                    "Restored ALL features"
                                  )
                                }
                                className="px-2 py-1 rounded-lg border border-emerald-400/55 bg-emerald-950/80 hover:bg-emerald-600 text-[10px] font-black text-emerald-200 hover:text-white cursor-pointer"
                              >
                                ✓ Return All
                              </button>
                            </div>
                          </div>
                        ))}

                        {matchingMembers.map((m) => (
                          <div
                            key={m.userId}
                            className="rounded-xl border border-white/12 bg-black/65 p-2.5 space-y-1.5"
                          >
                            <p className="text-xs font-black text-white truncate">
                              {m.displayName}
                            </p>
                            <div className="flex flex-wrap gap-1">
                              <button
                                type="button"
                                disabled={Boolean(govBusy)}
                                onClick={() =>
                                  void handleAdminFeatureUpdate(
                                    m,
                                    {
                                      chatRemoved: false,
                                      movieClubRemoved: false,
                                      interactionsRemoved: false,
                                    },
                                    "Restored Chat & Features"
                                  )
                                }
                                className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[10px] font-black text-white cursor-pointer"
                              >
                                ✓ Restore Chat
                              </button>
                              <button
                                type="button"
                                disabled={Boolean(govBusy)}
                                onClick={() =>
                                  void handleAdminFeatureUpdate(
                                    m,
                                    { chatRemoved: true },
                                    "Removed Chat"
                                  )
                                }
                                className="px-2 py-1 rounded-lg bg-red-800 hover:bg-red-600 text-[10px] font-black text-white cursor-pointer"
                              >
                                🔇 Remove Chat
                              </button>
                              <button
                                type="button"
                                disabled={Boolean(govBusy)}
                                onClick={() =>
                                  void handleAdminFeatureUpdate(
                                    m,
                                    { movieClubRemoved: true },
                                    "Removed Movie Club"
                                  )
                                }
                                className="px-2 py-1 rounded-lg bg-amber-700 hover:bg-amber-600 text-[10px] font-black text-white cursor-pointer"
                              >
                                🎬 Remove Club
                              </button>
                              <button
                                type="button"
                                disabled={Boolean(govBusy)}
                                onClick={() =>
                                  void handleAdminFeatureUpdate(
                                    m,
                                    {
                                      chatRemoved: true,
                                      movieClubRemoved: true,
                                      interactionsRemoved: true,
                                    },
                                    "Removed All Interactions"
                                  )
                                }
                                className="px-2 py-1 rounded-lg bg-rose-800 hover:bg-rose-600 text-[10px] font-black text-white cursor-pointer"
                              >
                                🚫 Remove All Social
                              </button>
                            </div>
                          </div>
                        ))}
                      </>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>

          {/* 5. GRANT / REVOKE MODERATOR PERMISSIONS */}
          <div className="w-full box-border">
            {renderCrimsonAccordionButton(
              "moderators",
              "⚔️",
              "Moderator Permissions",
              `${Object.keys(govDoc.moderators).length} Active`
            )}

            {activeAdminSection === "moderators" && (
              <div className={crimsonSubPanelClass}>
                <p className="text-[10.5px] text-zinc-300 leading-snug">
                  Moderators can remove <strong className="text-white">Chat</strong>,{" "}
                  <strong className="text-white">Movie Club</strong>, and{" "}
                  <strong className="text-white">Comments / Reviews / Social Interactions</strong>{" "}
                  while keeping media watching &amp; search intact. They cannot access Keys or Admin Vault.
                </p>

                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={modSearch}
                    onChange={(e) => setModSearch(e.target.value)}
                    placeholder="Type username to grant Moderator..."
                    className="flex-1 min-w-0 rounded-xl border border-red-500/35 bg-black/80 px-2.5 py-2 text-xs font-bold text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-red-400"
                  />
                  <button
                    type="button"
                    disabled={!modSearch.trim() || Boolean(govBusy)}
                    onClick={() => {
                      const typed = modSearch.trim();
                      const match = govMembers.find(
                        (m) =>
                          normalizeGovernanceKey(m.displayName) ===
                          normalizeGovernanceKey(typed)
                      );
                      void handleToggleModerator(
                        { displayName: match?.displayName || typed, userId: match?.userId },
                        true
                      ).then(() => setModSearch(""));
                    }}
                    className="px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-xs font-black text-white cursor-pointer disabled:opacity-45 shrink-0"
                  >
                    + Grant
                  </button>
                </div>

                {govStatus && (
                  <p className="text-[11px] font-bold text-amber-300 text-center bg-black/75 rounded-lg p-1.5 border border-amber-400/35">
                    {govStatus}
                  </p>
                )}

                {/* Active Moderators */}
                <div className="space-y-1.5">
                  <p className="text-[10px] font-black uppercase tracking-wider text-cyan-300">
                    Active Moderators ({Object.keys(govDoc.moderators).length})
                  </p>
                  {Object.keys(govDoc.moderators).length === 0 ? (
                    <p className="text-[11px] text-zinc-400 py-1">
                      No moderators granted yet.
                    </p>
                  ) : (
                    Object.values(govDoc.moderators).map((mod) => (
                      <div
                        key={mod.userKey}
                        className="flex items-center justify-between gap-2 rounded-xl border border-cyan-400/40 bg-cyan-950/30 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-black text-white truncate">
                            🛡️ {mod.displayName}
                          </p>
                          <p className="text-[9.5px] text-zinc-400">
                            Granted by {mod.grantedBy}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={Boolean(govBusy)}
                          onClick={() => void handleToggleModerator(mod, false)}
                          className="px-2.5 py-1 rounded-lg bg-red-700 hover:bg-red-600 text-[10px] font-black text-white cursor-pointer shrink-0"
                        >
                          Revoke
                        </button>
                      </div>
                    ))
                  )}
                </div>

                {/* Quick Pick From Server Directory */}
                {govMembers.length > 0 && (
                  <div className="space-y-1.5 pt-1 border-t border-white/10">
                    <p className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
                      Quick-Grant From Members
                    </p>
                    <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                      {govMembers
                        .filter((m) => {
                          const k = normalizeGovernanceKey(m.displayName);
                          if (govDoc.moderators[k]) return false;
                          if (modSearch.trim()) {
                            return m.displayName
                              .toLowerCase()
                              .includes(modSearch.trim().toLowerCase());
                          }
                          return true;
                        })
                        .slice(0, 12)
                        .map((m) => (
                          <button
                            key={m.userId}
                            type="button"
                            disabled={Boolean(govBusy)}
                            onClick={() => void handleToggleModerator(m, true)}
                            className="px-2.5 py-1 rounded-full border border-white/15 bg-black/70 hover:border-cyan-400 hover:text-cyan-200 text-[10.5px] font-bold text-zinc-200 cursor-pointer transition"
                          >
                            + {m.displayName}
                          </button>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 6. FLEET COMMAND & QUARANTINE */}
          <div className="w-full box-border">
            {renderCrimsonAccordionButton(
              "fleet",
              "🛡️",
              "Fleet & Quarantine",
              brokenLinksCount > 0 ? `${brokenLinksCount} Hidden` : undefined
            )}
            {activeAdminSection === "fleet" && (
              <div className={crimsonSubPanelClass}>
                <form onSubmit={handleSyncFleetConfig} className="space-y-2.5">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-red-300">
                    🌐 Remote Policies (admin_config.json)
                  </p>

                  <div className="flex items-center justify-between gap-2 rounded-xl bg-black/75 border border-red-500/30 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white">
                        Allow 7-Day Free Trials
                      </p>
                      <p className="text-[10px] text-slate-400">
                        Disable to require a key on new installs.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setFleetConfig((prev) => ({
                          ...prev,
                          allowTrials: !prev.allowTrials,
                        }))
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                        fleetConfig.allowTrials
                          ? "bg-emerald-600"
                          : "bg-slate-700"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          fleetConfig.allowTrials
                            ? "translate-x-6"
                            : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-xl bg-black/75 border border-red-500/30 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white">
                        Maintenance Banner
                      </p>
                      <p className="text-[10px] text-slate-400">
                        Shows an admin notice across active apps.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setFleetConfig((prev) => ({
                          ...prev,
                          maintenanceMode: !prev.maintenanceMode,
                        }))
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                        fleetConfig.maintenanceMode
                          ? "bg-red-600"
                          : "bg-slate-700"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          fleetConfig.maintenanceMode
                            ? "translate-x-6"
                            : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>

                  <div className="space-y-2 w-full min-w-0">
                    <div className="relative w-full min-w-0">
                      <input
                        type="text"
                        dir="ltr"
                        placeholder="Global MOTD Banner Message..."
                        value={fleetConfig.motdBanner}
                        onChange={(e) =>
                          setFleetConfig((prev) => ({
                            ...prev,
                            motdBanner: e.target.value,
                          }))
                        }
                        className="w-full box-border rounded-xl border border-red-500/35 bg-black/80 pl-3 pr-8 py-2 text-xs font-bold text-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-red-400"
                      />
                      {fleetConfig.motdBanner && (
                        <button
                          type="button"
                          onClick={() =>
                            setFleetConfig((prev) => ({
                              ...prev,
                              motdBanner: "",
                            }))
                          }
                          title="Clear banner message"
                          aria-label="Clear banner message"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-black text-slate-400 hover:text-white cursor-pointer"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2 w-full min-w-0">
                      <span className="text-[10px] font-bold text-slate-300 shrink-0">
                        Min App Ver:
                      </span>
                      <input
                        type="text"
                        dir="ltr"
                        placeholder="1.2.0"
                        value={fleetConfig.minAppVersion}
                        onChange={(e) =>
                          setFleetConfig((prev) => ({
                            ...prev,
                            minAppVersion: e.target.value,
                          }))
                        }
                        className="flex-1 min-w-0 w-full box-border rounded-xl border border-red-500/35 bg-black/80 px-3 py-1.5 text-xs font-bold text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-red-400"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-red-600 via-rose-600 to-orange-600 text-white text-xs font-extrabold shadow-lg shadow-red-600/30 transition hover:scale-[1.02] cursor-pointer"
                  >
                    ⚡ Sync Fleet Policies to Gist
                  </button>
                </form>

                {/* Broken Links Quarantine Reset */}
                <div className="pt-2.5 border-t border-red-500/25 space-y-2">
                  <div>
                    <p className="text-xs font-bold text-white">
                      Quarantined Broken Titles ({brokenLinksCount})
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Restore hidden titles reported broken on this device.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearQuarantinedBrokenLinks}
                    disabled={brokenLinksCount === 0}
                    className="w-full py-2 rounded-xl bg-red-950/85 hover:bg-red-700 disabled:opacity-40 border border-red-500/40 text-xs font-extrabold text-red-100 transition cursor-pointer"
                  >
                    ↺ Restore All Quarantined Titles
                  </button>
                </div>

                {fleetSyncStatus && (
                  <div className="rounded-xl bg-black/80 border border-red-500/40 p-2 text-center">
                    <p className="text-[11px] font-bold text-amber-300">
                      {fleetSyncStatus}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Subtle Neon Divider */}
      <div className="pt-1 text-center w-full box-border">
        <img
          src={RABBIT_DIVIDER}
          alt=""
          className="w-2/3 mx-auto h-2 object-contain opacity-75"
        />
      </div>

      {/* Full-Screen Portal for Admin Referral & Payout Ledger */}
      {isReferralModalOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <AdminReferralModal
            isOpen={isReferralModalOpen}
            onClose={() => {
              setIsReferralModalOpen(false);
              void fetchReferralSystemData(false).then((d) =>
                setReferralTotals(computeFleetReferralTotals(d))
              );
            }}
          />,
          document.body
        )}
    </div>
  );
}