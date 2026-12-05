// src/lib/platform-runtime.ts
/**
 * ============================================================================
 * RABBiT TV — PLATFORM RUNTIME WATCHER & CAPABILITY GUARD
 * ============================================================================
 * Automatically detects HOW the user opened RABBiT TV:
 *  - `"native-apk"`  : Compiled Android / Capacitor APK -> 100% of features,
 *                      updater, native bridges, screensaver, and controls run
 *                      completely untouched!
 *  - `"web-console"` : TV / Console Web Browser (Xbox, PS3/PS4/PS5, Fire TV
 *                      Silk, Smart TV) -> Keeps Overscan, RAM Mode (1-2GB/4GB+),
 *                      and TV remote helpers while stripping APK-only services.
 *  - `"web-browser"` : Desktop / Mobile Web Browser -> Keeps Overscan + RAM
 *                      Mode selector, strips APK updater, native Android
 *                      bridges, household switcher, screensaver/sleep timers,
 *                      and TV-only pointer/click clutter for maximum speed!
 */

import { isNativeAndroidApp } from "./web-device-crypto";

export type PlatformKind = "native-apk" | "web-console" | "web-browser";

export interface PlatformCapabilities {
  kind: PlatformKind;
  isNativeApk: boolean;
  isWeb: boolean;
  isConsoleOrTvBrowser: boolean;

  // Kept everywhere (including PlayStation 3 / PS5 / Xbox / low-RAM web!)
  showTvOverscan: boolean;
  showRamModeSelector: boolean;

  // Native APK ONLY (zero wasted work or irrelevant UI on Web!)
  showAppUpdater: boolean;
  runNativeBridges: boolean;
  useLegacyApkActivation: boolean;
  runApkTrialTelemetry: boolean;
  showHouseholdProfileSwitcher: boolean;
  showApkDeviceId: boolean;
  showSidebarLicenseUnlockForm: boolean;
  enableScreensaver: boolean;
  enableSleepTimer: boolean;

  // Native APK + Console/TV Browsers (Xbox, PS3/PS4/PS5, Fire TV Silk)
  showTvInputHelpers: boolean;
}

const CONSOLE_OR_TV_UA_REGEX =
  /Xbox|PlayStation|PLAYSTATION|PS3|PS4|PS5|Nintendo|Silk\/|AFT[A-Z]|Android TV|BRAVIA|SHIELD|SmartTV|Tizen|Web0S|WebOS|CrKey/i;

let cachedCaps: PlatformCapabilities | null = null;

export function isConsoleOrTvWebBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  return CONSOLE_OR_TV_UA_REGEX.test(navigator.userAgent || "");
}

/**
 * Computes and caches the exact feature capabilities for the active runtime.
 * Guaranteed 100% side-effect free and safe during SSR.
 */
export function getPlatformCapabilities(): PlatformCapabilities {
  if (typeof window === "undefined") {
    return {
      kind: "web-browser",
      isNativeApk: false,
      isWeb: true,
      isConsoleOrTvBrowser: false,
      showTvOverscan: true,
      showRamModeSelector: true,
      showAppUpdater: false,
      runNativeBridges: false,
      useLegacyApkActivation: false,
      runApkTrialTelemetry: false,
      showHouseholdProfileSwitcher: false,
      showApkDeviceId: false,
      showSidebarLicenseUnlockForm: false,
      enableScreensaver: false,
      enableSleepTimer: false,
      showTvInputHelpers: false,
    };
  }

  if (cachedCaps) return cachedCaps;

  const isNativeApk = isNativeAndroidApp();
  const isWeb = !isNativeApk;
  const isConsoleOrTvBrowser = isWeb && isConsoleOrTvWebBrowser();
  const kind: PlatformKind = isNativeApk
    ? "native-apk"
    : isConsoleOrTvBrowser
      ? "web-console"
      : "web-browser";

  cachedCaps = {
    kind,
    isNativeApk,
    isWeb,
    isConsoleOrTvBrowser,

    // Explicitly kept on ALL platforms (Xbox, PS5, PS3, PC, Mobile, APK)
    showTvOverscan: true,
    showRamModeSelector: true,

    // Strictly Native APK ONLY (0% change to APK, 100% removed on Web)
    showAppUpdater: isNativeApk,
    runNativeBridges: isNativeApk,
    useLegacyApkActivation: isNativeApk,
    runApkTrialTelemetry: isNativeApk,
    showHouseholdProfileSwitcher: isNativeApk,
    showApkDeviceId: isNativeApk,
    showSidebarLicenseUnlockForm: isNativeApk,
    enableScreensaver: isNativeApk,
    enableSleepTimer: isNativeApk,

    // Native APK + Console/TV Browsers (Xbox, PS3/PS4/PS5, Fire TV Silk)
    showTvInputHelpers: isNativeApk || isConsoleOrTvBrowser,
  };

  return cachedCaps;
}

/**
 * Stamps `data-platform` and `data-console-tv` onto `<html>` once at boot so
 * CSS rules, debugging, or future modules can inspect runtime mode instantly.
 */
export function applyPlatformAttributesToDocument(): PlatformCapabilities {
  const caps = getPlatformCapabilities();
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-platform", caps.kind);
    document.documentElement.setAttribute(
      "data-console-tv",
      caps.isConsoleOrTvBrowser ? "true" : "false"
    );
  }
  return caps;
}
