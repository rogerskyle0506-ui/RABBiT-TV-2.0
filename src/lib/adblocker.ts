// src/lib/adblocker.ts
/**
 * ============================================================================
 * RABBiT TV — ZERO-LAG LIGHTWEIGHT PARENT-PAGE AD & POPUP SHIELD
 * ============================================================================
 * Performance & Anti-Stutter Architecture:
 *  - On Android APK, native `MainActivity.java` ALREADY enforces the full
 *    offline HaGeZi + baseline + remote Gist network firewall on a background
 *    Java thread before ad requests ever reach WebView.
 *  - Therefore this JS layer stays ultra-lightweight so video playback NEVER
 *    stutters, freezes, drops frames, or desyncs audio/video:
 *      • ZERO periodic `elementsFromPoint()` hit-test polling loops
 *      • ZERO `attributes: true` MutationObservers or `getComputedStyle()` reflows
 *      • ZERO `setTimeout` / `setInterval` / `Node.prototype` monkey-patching
 *      • ZERO 12MB main-thread EasyList downloads or 2,500-selector CSS bloat
 *  - Keeps fast O(1) popup/redirect locks (`window.open`, `click`/`auxclick`
 *    capture, `fetch`/`XHR`/`sendBeacon`, `form.submit`, `a.click`, Notification
 *    defuser, and direct-child `document.body` foreign overlay sweep).
 *  - Full clean teardown with zero leaked listeners, observers, or window traps.
 */

const AD_DOMAIN_SET = new Set<string>([
  "doubleclick.net",
  "googleadservices.com",
  "googlesyndication.com",
  "google-analytics.com",
  "googletagmanager.com",
  "popads.net",
  "popcash.net",
  "adcash.com",
  "juicyads.com",
  "exoclick.com",
  "exosrv.com",
  "exdynsrv.com",
  "propellerads.com",
  "propellerclick.com",
  "monetag.com",
  "adnxs.com",
  "adsrvr.org",
  "advertising.com",
  "adform.net",
  "outbrain.com",
  "taboola.com",
  "revcontent.com",
  "mgid.com",
  "zedo.com",
  "adblade.com",
  "adsterra.com",
  "clickadu.com",
  "hilltopads.com",
  "trafficjunky.com",
  "trafficjunky.net",
  "pushnami.com",
  "pushengage.com",
  "onesignal.com",
  "acscdn.com",
  "onclasrv.com",
  "realsrv.com",
  "magsrv.com",
  "tsyndicate.com",
  "galaksion.com",
  "rollerads.com",
  "richads.com",
  "evadav.com",
  "adskeeper.com",
  "bidgear.com",
  "bidvertiser.com",
  "clksite.com",
  "trwl1.com",
  "notix.io",
  "pushwhy.com",
  "dtscout.com",
  "histats.com",
  "admaven.com",
  "adspyglass.com",
  "clickaine.com",
  "trafficstars.com",
  "popmyads.com",
  "plugrush.com",
  "pushhouse.com",
  "kadam.net",
  "zeropark.com",
  "wpadmngr.com",
  "highperformanceformat.com",
  "topcreativeformat.com",
  "profitablegate.com",
  "effectivegatecpm.com",
  "alwingulla.com",
  "al5sm.com",
  "fpyf8.com",
  "bvtpk.com",
  "dolohen.com",
  "goomaphy.com",
  "thaudray.com",
  "inpagepush.com",
  "pushub.net",
  "a-ads.com",
  "bet365.com",
  "1xbet.com",
]);

const AD_HOST_KEYWORDS = [
  "bet365",
  "1xbet",
  "popunder",
  "popads",
  "adcash",
  "juicyads",
  "exoclick",
  "propeller",
  "clickunder",
  "monetag",
  "adsterra",
  "hilltopads",
  "trafficjunky",
  "acscdn",
  "onclasrv",
  "realsrv",
  "magsrv",
  "tsyndicate",
  "galaksion",
  "rollerads",
  "evadav",
  "adskeeper",
  "adserver",
  "admaven",
  "adspyglass",
  "clickaine",
  "trafficstars",
  "inpagepush",
  "wpadmngr",
  "profitablegate",
  "effectivegate",
];

const SAFE_URL_KEYWORDS = [
  "vidsrc",
  "vidlink.pro",
  "bingeapi.st",
  "vidplus.to",
  "vidnest.fun",
  "vidking.net",
  "vidfast.pro",
  "vidify.top",
  "vidcore.org",
  "vidrock.net",
  "smashy.stream",
  "autoembed.cc",
  "embed.su",
  "multiembed.mov",
  "moviesapi.club",
  "2embed.cc",
  "videasy.net",
  "themoviedb.org",
  "tmdb.org",
  "youtube.com",
  "youtube-nocookie.com",
  "githubusercontent.com",
  "api.github.com",
  "mjh.nz",
  "translate.googleapis.com",
  "api.mymemory.translated.net",
];

const AD_PATH_MARKERS = [
  "/afu.php",
  "/pop.php",
  "/interstitial",
  "zoneid=",
  "bannerid=",
  "pop_id=",
];

export interface AdBlockerStats {
  blockedOverlays: number;
  blockedPopups: number;
  blockedNetwork: number;
  blockedScripts: number;
  blockedForms: number;
  totalBlocked: number;
  loadedNetworkRules: number;
  loadedCosmeticRules: number;
}

const sessionStats = {
  blockedOverlays: 0,
  blockedPopups: 0,
  blockedNetwork: 0,
  blockedScripts: 0,
  blockedForms: 0,
};

let lastStatsEmitAt = 0;

function recordBlock(
  category:
    | "blockedOverlays"
    | "blockedPopups"
    | "blockedNetwork"
    | "blockedScripts"
    | "blockedForms"
): void {
  sessionStats[category]++;
  if (typeof window !== "undefined") {
    const now = Date.now();
    if (now - lastStatsEmitAt > 1200) {
      lastStatsEmitAt = now;
      window.dispatchEvent(
        new CustomEvent("rabtv_adblock_stats_updated", {
          detail: getAdBlockerStats(),
        })
      );
    }
  }
}

export function getAdBlockerStats(): AdBlockerStats {
  const totalBlocked =
    sessionStats.blockedOverlays +
    sessionStats.blockedPopups +
    sessionStats.blockedNetwork +
    sessionStats.blockedScripts +
    sessionStats.blockedForms;

  return {
    ...sessionStats,
    totalBlocked,
    loadedNetworkRules: AD_DOMAIN_SET.size,
    loadedCosmeticRules: 0,
  };
}

/**
 * Kept as a fast no-op for API compatibility:
 * Native `MainActivity.java` already loads the bundled offline HaGeZi blocklist
 * off the UI thread with zero main-thread stutter or 12MB network waste.
 */
export async function updateUBlockLists(): Promise<void> {
  return;
}

function hostMatchesAdSet(host: string): boolean {
  let cur = host;
  while (cur) {
    if (AD_DOMAIN_SET.has(cur)) return true;
    const dot = cur.indexOf(".");
    if (dot < 0 || dot === cur.length - 1) break;
    cur = cur.slice(dot + 1);
  }
  return false;
}

/**
 * Fast O(1) ad URL matcher — zero regex backtracking, zero main-thread stalls.
 */
export function isAdUrl(urlStr: string): boolean {
  if (!urlStr) return false;
  const lowerUrl = urlStr.toLowerCase().trim();

  if (lowerUrl.startsWith("javascript:")) return true;
  if (SAFE_URL_KEYWORDS.some((kw) => lowerUrl.includes(kw))) return false;
  if (AD_PATH_MARKERS.some((m) => lowerUrl.includes(m))) return true;

  try {
    const url = new URL(
      urlStr,
      typeof window !== "undefined" ? window.location.origin : "https://localhost"
    );
    const host = url.hostname.toLowerCase();
    if (hostMatchesAdSet(host)) return true;
    if (AD_HOST_KEYWORDS.some((kw) => host.includes(kw))) return true;
    return false;
  } catch {
    return AD_HOST_KEYWORDS.some((kw) => lowerUrl.includes(kw));
  }
}

/**
 * Validates if an outgoing navigation request is allowed to leave the app.
 */
export function shouldAllowExternalNavigation(url: string): boolean {
  if (!url) return false;
  const lowerUrl = url.toLowerCase().trim();

  if (
    lowerUrl === "about:blank" ||
    lowerUrl.startsWith("javascript:") ||
    lowerUrl.startsWith("blob:") ||
    lowerUrl.startsWith("data:")
  ) {
    return false;
  }

  if (lowerUrl.startsWith("tel:") || lowerUrl.startsWith("sms:")) return true;

  if (
    lowerUrl.includes("whatsapp://") ||
    lowerUrl.includes("wa.me") ||
    lowerUrl.includes("api.whatsapp.com") ||
    lowerUrl.includes("://whatsapp.com")
  ) {
    return true;
  }

  if (
    (lowerUrl.includes("github.com") ||
      lowerUrl.includes("githubusercontent.com")) &&
    (lowerUrl.includes("/releases/download/") ||
      lowerUrl.includes("/releases/latest") ||
      lowerUrl.includes("raw.githubusercontent.com") ||
      lowerUrl.includes("/rogerskyle0506-ui/rabbit-tv-2.0/"))
  ) {
    return true;
  }

  if (
    lowerUrl.includes("imdb.com/title/") ||
    lowerUrl.includes("imdb.com/find")
  ) {
    return true;
  }

  if (typeof window !== "undefined") {
    try {
      const parsed = new URL(url, window.location.origin);
      if (parsed.origin === window.location.origin) {
        return true;
      }
    } catch {
      return false;
    }
  }

  const currentPath =
    typeof window !== "undefined" ? window.location.pathname : "";
  if (currentPath.includes("/details") || currentPath.includes("/player")) {
    return false;
  }

  return !isAdUrl(url);
}

/**
 * Intercepts link click or window opening intents.
 */
export function handleExternalUrlIntent(
  targetUrl: string,
  event?: Event
): boolean {
  if (shouldAllowExternalNavigation(targetUrl)) {
    return true;
  }

  recordBlock("blockedPopups");
  if (event) {
    event.preventDefault();
    event.stopPropagation();
    if (typeof (event as any).stopImmediatePropagation === "function") {
      (event as any).stopImmediatePropagation();
    }
  }
  return false;
}

function isProtectedNode(el: Element | null): boolean {
  if (!el) return true;
  if (
    el === document.body ||
    el === document.documentElement ||
    el.id === "root" ||
    el.id === "app" ||
    el.classList.contains("rabtv-vidsrc-protected") ||
    el.classList.contains("rabtv-cinema-iframe") ||
    el.classList.contains("video-player-container") ||
    el.classList.contains("player-view-wrapper") ||
    Boolean(el.closest(".rabtv-vidsrc-protected"))
  ) {
    return true;
  }
  const tag = el.tagName.toLowerCase();
  if (tag === "style" || tag === "link" || tag === "script" || tag === "header" || tag === "main" || tag === "nav" || tag === "footer") {
    return true;
  }
  // Never touch React-rendered portal roots or modals
  const keys = Object.keys(el);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k.startsWith("__reactFiber$") || k.startsWith("__reactProps$") || k.startsWith("__reactContainer$")) {
      return true;
    }
  }
  return false;
}

const LIGHTWEIGHT_ADBLOCK_CSS = `
  ins.adsbygoogle,
  iframe[src*="doubleclick.net"],
  iframe[src*="googlesyndication.com"],
  iframe[src*="popads.net"],
  iframe[src*="adcash.com"],
  iframe[src*="juicyads.com"],
  iframe[src*="exoclick.com"],
  iframe[src*="propellerads.com"],
  iframe[src*="monetag.com"],
  iframe[src*="adsterra.com"],
  iframe[src*="acscdn.com"],
  iframe[src*="onclasrv.com"],
  iframe[src*="realsrv.com"],
  iframe[src*="magsrv.com"],
  iframe[src*="admaven.com"],
  iframe[src*="hilltopads.com"] {
    display: none !important;
    visibility: hidden !important;
    pointer-events: none !important;
    width: 0 !important;
    height: 0 !important;
  }
`;

/**
 * Lightweight on-demand sweep — checks direct foreign children of document.body only
 * (zero `elementsFromPoint` GPU stalls, zero `getComputedStyle` full-page reflows).
 */
export function forceDomOverlaySweep(): void {
  if (typeof document === "undefined" || !document.body) return;
  Array.from(document.body.children).forEach((child) => {
    if (!(child instanceof HTMLElement)) return;
    if (isProtectedNode(child)) return;
    const tag = child.tagName.toLowerCase();
    if (tag === "ins" || (tag === "iframe" && isAdUrl((child as HTMLIFrameElement).src || ""))) {
      recordBlock("blockedOverlays");
      try {
        child.remove();
      } catch {
        // ignore
      }
    }
  });
}

/**
 * Lightweight parent-page popup & hijack interceptor with 100% clean teardown
 * and zero impact on video decoding or frame pacing.
 */
export function initAdBlockerGlobalInterceptors(): () => void {
  if (typeof window === "undefined") return () => {};

  // Clean up any stale legacy uBlock localStorage cache from older builds
  try {
    localStorage.removeItem("rabtv_cache_ublock_rules_v2");
  } catch {
    // ignore
  }

  // 1. Minimal static CSS rule sheet (no 2,500-selector reflow bloat)
  const styleId = "rab-industrial-adblock-styles";
  let injectedStyle = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!injectedStyle && document.head) {
    injectedStyle = document.createElement("style");
    injectedStyle.id = styleId;
    injectedStyle.className = "rabtv-vidsrc-protected";
    injectedStyle.textContent = LIGHTWEIGHT_ADBLOCK_CSS;
    document.head.appendChild(injectedStyle);
  }

  // 2. Hard-lock window.open against popunders
  const originalOpen = window.open;
  const lockedWindowOpen = function (
    url?: string | URL,
    target?: string,
    features?: string
  ): WindowProxy | null {
    const targetStr = url ? url.toString() : "";
    if (!shouldAllowExternalNavigation(targetStr)) {
      recordBlock("blockedPopups");
      return null;
    }
    return originalOpen.call(window, url, target, features);
  };
  try {
    Object.defineProperty(window, "open", {
      configurable: true,
      writable: false,
      value: lockedWindowOpen,
    });
  } catch {
    window.open = lockedWindowOpen;
  }

  // 3. Defuse scam Notification prompts
  const originalNotificationRequest =
    typeof Notification !== "undefined" && Notification.requestPermission
      ? Notification.requestPermission.bind(Notification)
      : null;
  if (originalNotificationRequest) {
    try {
      Notification.requestPermission = async () => {
        recordBlock("blockedPopups");
        return "denied";
      };
    } catch {
      // ignore
    }
  }

  // 4. Lightweight click / auxclick capture for unauthorized external links only
  const handleLinkClickCapture = (event: Event) => {
    const target = event.target as HTMLElement | null;
    if (!target || target.tagName === "IFRAME") return;
    const anchor = target.closest?.("a") as HTMLAnchorElement | null;
    if (!anchor) return;
    const href = anchor.getAttribute("href") || anchor.href || "";
    if (href && !shouldAllowExternalNavigation(href)) {
      recordBlock("blockedPopups");
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
    }
  };
  window.addEventListener("click", handleLinkClickCapture, true);
  window.addEventListener("auxclick", handleLinkClickCapture, true);

  // 5. Fast O(1) network shields (fetch / XHR / sendBeacon)
  const originalFetch = window.fetch;
  window.fetch = async function (input: RequestInfo | URL, init?: RequestInit) {
    const urlStr =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    if (isAdUrl(urlStr)) {
      recordBlock("blockedNetwork");
      return new Response("", { status: 200, statusText: "OK" });
    }
    return originalFetch.call(window, input, init);
  };

  const originalXhrOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (
    method: string,
    url: string | URL,
    ...args: any[]
  ) {
    const urlStr = url ? url.toString() : "";
    if (isAdUrl(urlStr)) {
      recordBlock("blockedNetwork");
      return originalXhrOpen.call(this, method, "data:text/plain,", ...args);
    }
    return originalXhrOpen.call(this, method, url, ...args);
  };

  const originalSendBeacon =
    typeof navigator !== "undefined" && navigator.sendBeacon
      ? navigator.sendBeacon.bind(navigator)
      : null;
  if (originalSendBeacon) {
    navigator.sendBeacon = function (url: string | URL, data?: BodyInit | null) {
      if (isAdUrl(url.toString())) {
        recordBlock("blockedNetwork");
        return true;
      }
      return originalSendBeacon(url, data);
    };
  }

  // 6. Programmatic popup defusers (Form.submit & Anchor.click)
  const originalFormSubmit = HTMLFormElement.prototype.submit;
  HTMLFormElement.prototype.submit = function () {
    const action = this.getAttribute("action") || this.action || "";
    if (action && !shouldAllowExternalNavigation(action)) {
      recordBlock("blockedForms");
      return;
    }
    return originalFormSubmit.call(this);
  };

  const originalAnchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    const href = this.getAttribute("href") || this.href || "";
    if (href && !shouldAllowExternalNavigation(href)) {
      recordBlock("blockedPopups");
      return;
    }
    return originalAnchorClick.call(this);
  };

  // 7. Cheap direct-child body observer ONLY (childList: true, subtree: false — zero attribute reflows!)
  const bodyObserver = new MutationObserver((mutations) => {
    for (const m of mutations) {
      for (const node of Array.from(m.addedNodes)) {
        if (!(node instanceof HTMLElement) || isProtectedNode(node)) continue;
        const tag = node.tagName.toLowerCase();
        if (
          tag === "ins" ||
          (tag === "iframe" && isAdUrl((node as HTMLIFrameElement).src || ""))
        ) {
          recordBlock("blockedOverlays");
          try {
            node.remove();
          } catch {
            // ignore
          }
        }
      }
    }
  });
  if (document.body) {
    bodyObserver.observe(document.body, { childList: true, subtree: false });
  }

  // 100% Clean Teardown (zero memory leaks)
  return () => {
    try {
      Object.defineProperty(window, "open", {
        configurable: true,
        writable: true,
        value: originalOpen,
      });
    } catch {
      window.open = originalOpen;
    }

    if (originalNotificationRequest) {
      try {
        Notification.requestPermission = originalNotificationRequest;
      } catch {
        // ignore
      }
    }

    window.removeEventListener("click", handleLinkClickCapture, true);
    window.removeEventListener("auxclick", handleLinkClickCapture, true);

    window.fetch = originalFetch;
    XMLHttpRequest.prototype.open = originalXhrOpen;
    if (originalSendBeacon) {
      navigator.sendBeacon = originalSendBeacon;
    }
    HTMLFormElement.prototype.submit = originalFormSubmit;
    HTMLAnchorElement.prototype.click = originalAnchorClick;

    bodyObserver.disconnect();

    if (injectedStyle && injectedStyle.parentNode) {
      injectedStyle.parentNode.removeChild(injectedStyle);
    }
  };
}