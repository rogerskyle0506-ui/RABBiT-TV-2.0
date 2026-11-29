// src/lib/background-keepalive.ts
/**
 * ============================================================================
 * BACKGROUND SESSION, RADIO & NOTIFICATION KEEP-ALIVE BRIDGE
 * ============================================================================
 * Keeps RABBiT TV active when minimized or when switching apps on Android:
 *  1. Intercepts Android hardware Back button on the Home screen so the app
 *     MINIMIZES cleanly instead of closing & resetting everything.
 *  2. Coordinates with native `RabbitBackgroundService` (via `window.RabbitBackgroundBridge`)
 *     to run a persistent `mediaPlayback` Foreground Service while active or
 *     playing Lobby Radio in the background.
 *  3. Registers OS MediaSession metadata & play/pause controls for Lobby Radio.
 *  4. Fires real Android system notifications (with custom Soviet Power Supreme
 *     alert channel) via native bridge OR `@capacitor/local-notifications` so
 *     messages & trial alerts still notify you while RABBiT TV is minimized.
 */

interface RabbitBackgroundBridgeApi {
  startBackgroundService?: (title: string, subtitle: string, radioActive: boolean) => void;
  updateBackgroundService?: (title: string, subtitle: string, radioActive: boolean) => void;
  stopBackgroundService?: () => void;
  minimizeApp?: () => void;
  requestBatteryOptimizationExemption?: () => void;
  showAlertNotification?: (notifId: number, title: string, body: string) => void;
}

function getNativeBgBridge(): RabbitBackgroundBridgeApi | null {
  if (typeof window === "undefined") return null;
  return ((window as any).RabbitBackgroundBridge as RabbitBackgroundBridgeApi) || null;
}

let initialized = false;
let currentRadioPlaying = false;
let currentRadioStation = "RABBiT TV Radio";
let backListenerRemove: (() => void) | null = null;
let notifCounter = 6100;

/**
 * Ensures Android 13+ notification permissions & custom sound channel exist.
 */
async function ensureLocalNotificationChannel(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    const cap = (window as any).Capacitor;
    if (!cap?.isNativePlatform?.()) return;
    const mod = await import("@capacitor/local-notifications");
    const LocalNotifications = mod.LocalNotifications;
    if (!LocalNotifications) return;

    const perms = await LocalNotifications.checkPermissions();
    if (perms.display !== "granted") {
      await LocalNotifications.requestPermissions();
    }

    try {
      await LocalNotifications.createChannel({
        id: "rabbittv_alerts",
        name: "RABBiT TV Messages & Alerts",
        description: "Instant chat replies, activation updates, and admin alerts.",
        importance: 5,
        visibility: 1,
        vibration: true,
        sound: "soviet_power_supreme.mp3",
      });
    } catch {
      // Ignore if channel already created natively
    }
  } catch {
    // Web / non-Capacitor environment
  }
}

/**
 * Syncs persistent foreground service & OS MediaSession state so Lobby Radio
 * keeps streaming when switching apps or locking the screen.
 */
export function syncBackgroundRadioState(
  isPlaying: boolean,
  stationLabel?: string
): void {
  currentRadioPlaying = Boolean(isPlaying);
  if (stationLabel && stationLabel.trim()) {
    currentRadioStation = stationLabel.trim();
  }

  const bridge = getNativeBgBridge();
  const title = currentRadioPlaying ? "📻 RABBiT TV Radio" : "RABBiT TV Active";
  const subtitle = currentRadioPlaying
    ? `Playing ${currentRadioStation} in background`
    : "Session & notifications active in background";

  try {
    if (bridge?.updateBackgroundService) {
      bridge.updateBackgroundService(title, subtitle, currentRadioPlaying);
    } else if (bridge?.startBackgroundService) {
      bridge.startBackgroundService(title, subtitle, currentRadioPlaying);
    }
  } catch {
    // ignore bridge errors
  }

  if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
    try {
      navigator.mediaSession.playbackState = currentRadioPlaying
        ? "playing"
        : "paused";
      if (typeof (window as any).MediaMetadata === "function") {
        navigator.mediaSession.metadata = new (window as any).MediaMetadata({
          title: currentRadioStation,
          artist: "RABBiT TV Lobby Radio",
          album: "RABBiT TV",
        });
      }
    } catch {
      // ignore unsupported MediaSession WebViews
    }
  }
}

/**
 * Fires a real Android notification shade alert (works both when minimized and foreground).
 */
export async function sendBackgroundSystemNotification(
  title: string,
  body: string
): Promise<void> {
  if (typeof window === "undefined") return;
  const id = ++notifCounter;
  const bridge = getNativeBgBridge();

  // 1. Prefer native Android alert channel (guaranteed custom sound even while minimized)
  if (bridge?.showAlertNotification) {
    try {
      bridge.showAlertNotification(id, title, body);
      return;
    } catch {
      // fallback below
    }
  }

  // 2. Fallback to @capacitor/local-notifications
  try {
    const cap = (window as any).Capacitor;
    if (cap?.isNativePlatform?.()) {
      const mod = await import("@capacitor/local-notifications");
      await mod.LocalNotifications.schedule({
        notifications: [
          {
            id,
            title,
            body,
            channelId: "rabbittv_alerts",
            sound: "soviet_power_supreme.mp3",
            schedule: { at: new Date(Date.now() + 150) },
          },
        ],
      });
      return;
    }
  } catch {
    // fallback below
  }

  // 3. Browser desktop Notification API fallback
  try {
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(title, { body });
    }
  } catch {
    // ignore
  }
}

/**
 * Minimizes RABBiT TV cleanly instead of closing/destroying the Activity.
 */
export async function minimizeAppKeepAlive(): Promise<void> {
  const bridge = getNativeBgBridge();
  if (bridge?.minimizeApp) {
    try {
      bridge.minimizeApp();
      return;
    } catch {
      // fallback below
    }
  }
  try {
    const mod = await import("@capacitor/app");
    if (typeof mod.App?.minimizeApp === "function") {
      await mod.App.minimizeApp();
    }
  } catch {
    // ignore
  }
}

/**
 * Prompts Android battery optimization exemption (optional one-tap for Settings/Admin).
 */
export function requestIgnoreBatteryOptimizations(): void {
  try {
    getNativeBgBridge()?.requestBatteryOptimizationExemption?.();
  } catch {
    // ignore
  }
}

/**
 * Initializes always-alive background service, MediaSession hooks, notification
 * permissions, and non-destructive Back button minimizing.
 */
export function initBackgroundKeepAlive(handlers?: {
  onMediaPlay?: () => void;
  onMediaPause?: () => void;
}): () => void {
  if (typeof window === "undefined") return () => {};

  // Wire lock-screen / headset MediaSession play & pause callbacks
  if ("mediaSession" in navigator) {
    try {
      navigator.mediaSession.setActionHandler("play", () => {
        handlers?.onMediaPlay?.();
      });
      navigator.mediaSession.setActionHandler("pause", () => {
        handlers?.onMediaPause?.();
      });
    } catch {
      // ignore
    }
  }

  if (initialized) {
    return () => {};
  }
  initialized = true;

  // Start native foreground keep-alive service immediately while app is in foreground (Android 14-16 compliant)
  try {
    getNativeBgBridge()?.startBackgroundService?.(
      "RABBiT TV Active",
      "Session & notifications active in background",
      currentRadioPlaying
    );
  } catch {
    // ignore
  }

  void ensureLocalNotificationChannel();

  // Intercept Android hardware Back button so backing out from Home minimizes instead of killing the app
  void (async () => {
    try {
      const cap = (window as any).Capacitor;
      if (!cap?.isNativePlatform?.()) return;
      const mod = await import("@capacitor/app");
      const listener = await mod.App.addListener("backButton", ({ canGoBack }) => {
        const onHomeRoot =
          window.location.pathname === "/" ||
          window.location.pathname === "/index.html";
        if (!onHomeRoot && canGoBack && window.history.length > 1) {
          window.history.back();
        } else {
          void minimizeAppKeepAlive();
        }
      });
      backListenerRemove = () => {
        try {
          void listener.remove();
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore outside Capacitor
    }
  })();

  return () => {
    backListenerRemove?.();
    backListenerRemove = null;
    initialized = false;
  };
}
