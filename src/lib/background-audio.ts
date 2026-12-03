// src/lib/background-audio.ts
import {
  getHardwareLimits,
  getReducedMotion,
  purgeOldTmdbCaches,
} from "./settings";

export interface RadioStation {
  name: string;
  url: string;
  category: string;
}

export interface StationCheckResult {
  station: RadioStation;
  ok: boolean;
  latencyMs: number;
  status?: number;
  contentType?: string;
  error?: string;
}

export interface RadioPlaybackStatus {
  isPlaying: boolean;
  isMuted: boolean;
  volume: number;
  station: RadioStation;
  reconnecting: boolean;
}

const DEFAULT_RADIO_VOLUME = 0.25;
const FALLBACK_HEART_DANCE_URL = "https://media-ssl.musicradio.com/HeartDance";
const SESSION_USER_STATION_OVERRIDE_KEY = "rabtv_session_radio_override";
// Uses rabtv_cache_ prefix so settings.ts purgeOldTmdbCaches() can clean it safely
const HEALTH_CACHE_KEY = "rabtv_cache_station_health_v2";
const HEALTH_CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours
const DEFAULT_TIMEOUT = 2500;

function isSafeAudioUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function safeWriteJson(key: string, payload: unknown): void {
  if (typeof window === "undefined") return;
  const serialized = JSON.stringify(payload);
  try {
    localStorage.setItem(key, serialized);
  } catch {
    try {
      purgeOldTmdbCaches();
      localStorage.setItem(key, serialized);
    } catch {
      // Ignore quota failures on low-storage sticks
    }
  }
}

// ──────────────────────────────────────────────
// Helper: parse raw .m3u / .m3u8 playlist text safely
// ──────────────────────────────────────────────
function parseM3U(content: string, category: string): RadioStation[] {
  const lines = String(content || "").split(/\r?\n/);
  const stations: RadioStation[] = [];
  const seenUrls = new Set<string>();
  let currentName = "";

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("#EXTINF:")) {
      const commaIndex = trimmed.lastIndexOf(",");
      if (commaIndex !== -1) {
        currentName = trimmed
          .substring(commaIndex + 1)
          .replace(/[<>]/g, "")
          .trim();
      }
    } else if (trimmed && !trimmed.startsWith("#")) {
      if (isSafeAudioUrl(trimmed) && !seenUrls.has(trimmed)) {
        seenUrls.add(trimmed);
        stations.push({
          name: currentName || "Unknown Station",
          url: trimmed,
          category,
        });
      }
      currentName = "";
    }
  }
  return stations;
}

// ──────────────────────────────────────────────
// 1. Permanently protected seasonal stations
// ──────────────────────────────────────────────
const protectedStations: Record<string, RadioStation[]> = {
  Christmas: [
    {
      name: "Christmas Vinyl HD",
      url: "https://icecast.walmradio.com:8443/christmas",
      category: "Christmas",
    },
    {
      name: "109.0 FM Christmas Kids",
      url: "http://stream.dar.fm/97821",
      category: "Christmas",
    },
  ],
  "Valentine's": [
    {
      name: "LOVE RADIO Only Love Songs 70s80s90s",
      url: "http://shoutcast3.streamingmedia.it:3162/",
      category: "Valentine's",
    },
  ],
  Halloween: [
    {
      name: "SomaFM Secret Agent (128k MP3)",
      url: "https://ice5.somafm.com/secretagent-128-mp3",
      category: "Halloween",
    },
  ],
};

// ──────────────────────────────────────────────
// 2. Dynamic station list (protected + .m3u files)
// ──────────────────────────────────────────────
const dynamicStations: Record<string, RadioStation[]> = {
  ...protectedStations,
};

try {
  const m3uFiles = import.meta.glob("../radio-stations/*.m3u", {
    query: "?raw",
    import: "default",
    eager: true,
  });

  for (const [path, rawContent] of Object.entries(m3uFiles)) {
    const parts = path.split("/");
    const fileName = parts[parts.length - 1];
    const baseName = fileName.replace(/\.[^/.]+$/, "");

    const category = baseName
      .split("-")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");

    const parsed = parseM3U(rawContent as string, category);

    if (parsed.length > 0) {
      if (!dynamicStations[category]) {
        dynamicStations[category] = [];
      }
      dynamicStations[category].push(...parsed);
    }
  }
} catch (err) {
  console.warn(
    "Dynamic folder scanning skipped or unavailable, using fallback/protected stations.",
    err
  );
}

// Absolute fallback if no .m3u files loaded
if (!dynamicStations["2000s"] && Object.keys(dynamicStations).length <= 3) {
  dynamicStations["2000s"] = [
    {
      name: "Heart Dance",
      url: FALLBACK_HEART_DANCE_URL,
      category: "2000s",
    },
  ];
}

if (!dynamicStations["House"] && Object.keys(dynamicStations).length <= 4) {
  dynamicStations["House"] = [
    {
      name: "Dance Wave! | MP3",
      url: "https://dancewave.online/dance.mp3",
      category: "House",
    },
    {
      name: "1.FM - Deep House Radio",
      url: "http://strm112.1.fm/deephouse_mobile_mp3",
      category: "House",
    },
  ];
}

export const RADIO_STATIONS: Record<string, RadioStation[]> = dynamicStations;

/**
 * Resolves the default Heart Dance station inside the 2000s category.
 */
export function resolveDefaultHeartDanceStation(): RadioStation {
  const stations2000s =
    RADIO_STATIONS["2000s"] ||
    RADIO_STATIONS["2000's"] ||
    RADIO_STATIONS["00s"] ||
    [];

  const exactIn2000s = stations2000s.find((s) => {
    const n = s.name.toLowerCase();
    return n.includes("heart dance") || n.includes("heartdance");
  });
  if (exactIn2000s) return exactIn2000s;

  const heartIn2000s = stations2000s.find((s) =>
    s.name.toLowerCase().includes("heart")
  );
  if (heartIn2000s) return heartIn2000s;

  for (const list of Object.values(RADIO_STATIONS)) {
    const match = list.find((s) => {
      const n = s.name.toLowerCase();
      return n.includes("heart dance") || n.includes("heartdance");
    });
    if (match) return match;
  }

  if (stations2000s[0]) return stations2000s[0];

  return {
    name: "Heart Dance",
    url: FALLBACK_HEART_DANCE_URL,
    category: "2000s",
  };
}

// ──────────────────────────────────────────────
// Station Organizer (health + speed filter)
// ──────────────────────────────────────────────

interface HealthCache {
  timestamp: number;
  results: Record<string, { ok: boolean; latencyMs: number }>;
}

/** Test a single station with safe timeout */
export async function checkStation(
  station: RadioStation,
  timeoutMs = DEFAULT_TIMEOUT
): Promise<StationCheckResult> {
  if (!isSafeAudioUrl(station.url)) {
    return {
      station,
      ok: false,
      latencyMs: 0,
      error: "Blocked invalid station URL",
    };
  }

  const controller = new AbortController();
  const timer =
    typeof window !== "undefined"
      ? window.setTimeout(() => controller.abort(), timeoutMs)
      : setTimeout(() => controller.abort(), timeoutMs);
  const start =
    typeof performance !== "undefined" ? performance.now() : Date.now();

  try {
    const res = await fetch(station.url, {
      method: "GET",
      signal: controller.signal,
      headers: {
        Range: "bytes=0-1023",
        "Icy-MetaData": "1",
      },
    });

    const elapsed =
      (typeof performance !== "undefined" ? performance.now() : Date.now()) -
      start;
    const latencyMs = Math.round(elapsed);
    const contentType = res.headers.get("content-type")?.toLowerCase() ?? "";

    const isAudioLike =
      contentType.startsWith("audio/") ||
      contentType.includes("mpegurl") ||
      contentType.includes("x-mpegurl") ||
      contentType.includes("octet-stream") ||
      contentType.includes("icy") ||
      !contentType;

    const okStatus = res.status === 200 || res.status === 206;

    if (okStatus && isAudioLike && latencyMs <= timeoutMs) {
      return {
        station,
        ok: true,
        latencyMs,
        status: res.status,
        contentType,
      };
    }

    return {
      station,
      ok: false,
      latencyMs,
      status: res.status,
      contentType,
      error: `Bad response (${res.status}) or non-audio content-type`,
    };
  } catch (err: any) {
    const elapsed =
      (typeof performance !== "undefined" ? performance.now() : Date.now()) -
      start;
    return {
      station,
      ok: false,
      latencyMs: Math.round(elapsed),
      error:
        err?.name === "AbortError" ? "Timeout" : err?.message || "Network error",
    };
  } finally {
    if (typeof window !== "undefined") {
      window.clearTimeout(timer as number);
    } else {
      clearTimeout(timer);
    }
  }
}

/** Check many stations with hardware-aware concurrency limit */
export async function checkStations(
  stations: RadioStation[],
  options: {
    timeoutMs?: number;
    concurrency?: number;
    onProgress?: (done: number, total: number) => void;
  } = {}
): Promise<StationCheckResult[]> {
  const defaultConcurrency =
    getHardwareLimits().effectiveMode === "low" ? 2 : 4;
  const {
    timeoutMs = DEFAULT_TIMEOUT,
    concurrency = defaultConcurrency,
    onProgress,
  } = options;
  const results: StationCheckResult[] = new Array(stations.length);
  let index = 0;
  let completed = 0;

  async function worker() {
    while (index < stations.length) {
      const i = index++;
      results[i] = await checkStation(stations[i], timeoutMs);
      completed++;
      onProgress?.(completed, stations.length);
    }
  }

  const workerCount = Math.min(Math.max(1, concurrency), stations.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

function loadHealthCache(): HealthCache | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(HEALTH_CACHE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as HealthCache;
    if (Date.now() - data.timestamp > HEALTH_CACHE_TTL) return null;
    return data;
  } catch {
    return null;
  }
}

function saveHealthCache(results: StationCheckResult[]) {
  const map: Record<string, { ok: boolean; latencyMs: number }> = {};
  for (const r of results) {
    if (r?.station?.url) {
      map[r.station.url] = { ok: r.ok, latencyMs: r.latencyMs };
    }
  }
  safeWriteJson(HEALTH_CACHE_KEY, {
    timestamp: Date.now(),
    results: map,
  } satisfies HealthCache);
}

/**
 * Returns only stations that are active and respond quickly.
 * Protected seasonal categories are always kept.
 */
export async function organizeStations(
  allStations: Record<string, RadioStation[]> = RADIO_STATIONS,
  protectedCategories: string[] = ["Christmas", "Valentine's", "Halloween"]
): Promise<Record<string, RadioStation[]>> {
  const flat: RadioStation[] = [];
  for (const list of Object.values(allStations)) {
    flat.push(...list);
  }

  const cache = loadHealthCache();
  let results: StationCheckResult[];

  if (cache) {
    results = flat.map((s) => {
      const cached = cache.results[s.url];
      return {
        station: s,
        ok: cached?.ok ?? false,
        latencyMs: cached?.latencyMs ?? 9999,
      };
    });
  } else {
    results = await checkStations(flat);
    saveHealthCache(results);
  }

  const latencyLookup = new Map<string, number>();
  const organized: Record<string, RadioStation[]> = {};

  for (const r of results) {
    latencyLookup.set(r.station.url, r.latencyMs);
    const cat = r.station.category;
    const isProtected = protectedCategories.includes(cat);

    if (r.ok || isProtected) {
      if (!organized[cat]) organized[cat] = [];
      organized[cat].push(r.station);
    }
  }

  for (const cat of Object.keys(organized)) {
    organized[cat].sort(
      (a, b) =>
        (latencyLookup.get(a.url) ?? 9999) - (latencyLookup.get(b.url) ?? 9999)
    );
  }

  return organized;
}

/** Force a fresh check (ignores cache) */
export async function revalidateStations(
  allStations: Record<string, RadioStation[]> = RADIO_STATIONS
) {
  if (typeof window !== "undefined") {
    localStorage.removeItem(HEALTH_CACHE_KEY);
  }
  return organizeStations(allStations);
}

export async function getOrganizedStations() {
  return organizeStations(RADIO_STATIONS);
}

// ──────────────────────────────────────────────
// Real-Time Web Audio Equalizer Sample Type
// ──────────────────────────────────────────────
export interface EqualizerSample {
  levels: number[];
  isRealAudio: boolean;
}

// ──────────────────────────────────────────────
// Background Audio Manager (Real FFT Audio-Reactive EQ + Auto-CORS Fallback + RAM-Safe)
// ──────────────────────────────────────────────
class BackgroundAudioManager {
  // Primary CORS-enabled <audio> element wired to Web Audio AnalyserNode for real FFT spectrum
  private corsAudio: HTMLAudioElement | null = null;
  // Direct fallback <audio> element (no crossOrigin) for legacy Shoutcast streams without CORS headers
  private fallbackAudio: HTMLAudioElement | null = null;
  private usingCors: boolean = true;
  private nonCorsUrls: Set<string> = new Set();

  // Web Audio API FFT pipeline (lazily initialized on CORS playback)
  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqBuffer: Uint8Array | null = null;
  private smoothedBands: number[] = [];
  private zeroEnergyFrames: number = 0;
  private corsSilentFallback: boolean = false;
  private fallbackPhase: number = 0;

  private currentUrl: string = "";
  private activePlaying: boolean = false;
  private muted: boolean = false;
  private targetVolume: number = DEFAULT_RADIO_VOLUME;
  private reconnectAttempts: number = 0;
  private reconnectTimer: number | null = null;
  private fadeTimer: number | null = null;
  private isReconnecting: boolean = false;

  constructor() {
    if (typeof window !== "undefined") {
      this.corsAudio = new Audio();
      this.corsAudio.crossOrigin = "anonymous";
      this.corsAudio.loop = true;
      this.corsAudio.preload = "none";
      this.corsAudio.dataset.bgAudio = "true";

      this.fallbackAudio = new Audio();
      this.fallbackAudio.loop = true;
      this.fallbackAudio.preload = "none";
      this.fallbackAudio.dataset.bgAudio = "true";

      const savedVol = localStorage.getItem("rabtv_bg_volume");
      const parsedVol =
        savedVol !== null ? parseFloat(savedVol) : DEFAULT_RADIO_VOLUME;
      this.targetVolume = isNaN(parsedVol)
        ? DEFAULT_RADIO_VOLUME
        : Math.max(0, Math.min(1, parsedVol));
      this.corsAudio.volume = this.targetVolume;
      this.fallbackAudio.volume = this.targetVolume;

      // Primary CORS element listeners -> auto-fallback to non-CORS element on CORS rejection!
      this.corsAudio.addEventListener("error", () => {
        if (!this.usingCors) return;
        const url = this.currentUrl;
        if (url && !this.nonCorsUrls.has(url)) {
          this.switchCurrentStreamToFallback(url);
          return;
        }
        this.scheduleReconnect();
      });
      this.corsAudio.addEventListener("playing", () => {
        if (!this.usingCors) return;
        this.reconnectAttempts = 0;
        this.isReconnecting = false;
        this.activePlaying = true;
        this.zeroEnergyFrames = 0;
        this.corsSilentFallback = false;
        this.ensureAnalyserConnected();
        this.updateMediaSession(this.getCurrentStation());
        this.emitUpdate();
      });

      // Fallback non-CORS element listeners
      this.fallbackAudio.addEventListener("error", () => {
        if (this.usingCors) return;
        this.scheduleReconnect();
      });
      this.fallbackAudio.addEventListener("playing", () => {
        if (this.usingCors) return;
        this.reconnectAttempts = 0;
        this.isReconnecting = false;
        this.activePlaying = true;
        this.updateMediaSession(this.getCurrentStation());
        this.emitUpdate();
      });

      window.addEventListener("online", () => {
        const active = this.getActiveAudio();
        if (this.activePlaying && !this.muted && active?.paused) {
          this.reconnectAttempts = 0;
          this.play();
        }
      });

      // Keep AudioContext unlocked on user gesture so AnalyserNode always reads live FFT
      const unlockCtx = () => {
        if (this.audioCtx && this.audioCtx.state === "suspended") {
          void this.audioCtx.resume().catch(() => {});
        }
      };
      window.addEventListener("pointerdown", unlockCtx, { passive: true });
      window.addEventListener("keydown", unlockCtx, { passive: true });

      this.registerMediaSessionHandlers();
    }
  }

  private getActiveAudio(): HTMLAudioElement | null {
    return this.usingCors ? this.corsAudio : this.fallbackAudio;
  }

  private ensureAnalyserConnected(): boolean {
    if (typeof window === "undefined" || !this.usingCors || !this.corsAudio) {
      return false;
    }
    try {
      if (!this.audioCtx) {
        const AudioCtxCtor =
          window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtxCtor) return false;
        this.audioCtx = new AudioCtxCtor();
      }
      if (!this.sourceNode && this.audioCtx) {
        this.sourceNode = this.audioCtx.createMediaElementSource(this.corsAudio);
        this.analyser = this.audioCtx.createAnalyser();
        this.analyser.fftSize = 512; // 256 frequency bins (~86–94Hz per bin -> crisp bass & vocals)
        this.analyser.smoothingTimeConstant = 0.72;
        this.analyser.minDecibels = -88;
        this.analyser.maxDecibels = -18;
        this.freqBuffer = new Uint8Array(this.analyser.frequencyBinCount);
        this.sourceNode.connect(this.analyser);
        this.analyser.connect(this.audioCtx.destination);
      }
      if (this.audioCtx.state === "suspended") {
        void this.audioCtx.resume().catch(() => {});
      }
      return Boolean(this.analyser && this.freqBuffer);
    } catch {
      return false;
    }
  }

  private releaseElementSocket(el: HTMLAudioElement | null) {
    if (!el) return;
    try {
      el.pause();
      el.removeAttribute("src");
      el.load();
    } catch {
      // ignore teardown errors
    }
  }

  private releaseAudioSocket() {
    this.releaseElementSocket(this.corsAudio);
    this.releaseElementSocket(this.fallbackAudio);
    this.currentUrl = "";
  }

  private switchCurrentStreamToFallback(url: string) {
    if (!this.fallbackAudio) return;
    this.nonCorsUrls.add(url);
    this.usingCors = false;
    this.releaseElementSocket(this.corsAudio);
    this.fallbackAudio.volume = this.muted ? 0 : this.targetVolume;
    this.fallbackAudio.src = url;
    this.currentUrl = url;
    if (!this.muted) {
      this.fallbackAudio
        .play()
        .then(() => {
          this.activePlaying = true;
          this.reconnectAttempts = 0;
          this.fadeInToTargetVolume();
          this.updateMediaSession(this.getCurrentStation());
          this.emitUpdate();
        })
        .catch(() => {
          this.scheduleReconnect();
        });
    }
  }

  private emitUpdate() {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("rabtv_radio_updated"));
    }
  }

  private clearTimers() {
    if (this.reconnectTimer !== null && typeof window !== "undefined") {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.fadeTimer !== null && typeof window !== "undefined") {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
  }

  private registerMediaSessionHandlers() {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }
    try {
      navigator.mediaSession.setActionHandler("play", () => this.play());
      navigator.mediaSession.setActionHandler("pause", () => this.pause());
      navigator.mediaSession.setActionHandler("nexttrack", () =>
        this.nextStation()
      );
      navigator.mediaSession.setActionHandler("previoustrack", () =>
        this.prevStation()
      );
    } catch {
      // Some TV WebViews partially support MediaSession
    }
  }

  private updateMediaSession(station: RadioStation) {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }
    try {
      const MediaMeta = (window as any).MediaMetadata;
      if (MediaMeta) {
        navigator.mediaSession.metadata = new MediaMeta({
          title: station.name,
          artist: `RABBiT TV Lobby Radio • ${station.category}`,
          album: "RABBiT TV 2.0",
        });
      }
      navigator.mediaSession.playbackState = this.activePlaying
        ? "playing"
        : "paused";
    } catch {
      // ignore
    }
  }

  private scheduleReconnect() {
    const active = this.getActiveAudio();
    if (
      !this.activePlaying ||
      this.muted ||
      !active ||
      typeof window === "undefined"
    ) {
      return;
    }
    if (this.reconnectAttempts >= 3) {
      this.isReconnecting = false;
      this.emitUpdate();
      return;
    }

    this.isReconnecting = true;
    this.reconnectAttempts++;
    const delayMs = this.reconnectAttempts * 2500;

    if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = window.setTimeout(() => {
      const el = this.getActiveAudio();
      if (!this.activePlaying || this.muted || !el) return;
      const station = this.getCurrentStation();
      el.src = station.url;
      this.currentUrl = station.url;
      el.load();
      el.play().catch(() => {
        this.isReconnecting = false;
      });
    }, delayMs);
    this.emitUpdate();
  }

  private fadeInToTargetVolume() {
    const active = this.getActiveAudio();
    if (!active || typeof window === "undefined") return;
    if (this.fadeTimer) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }

    const goal = this.muted ? 0 : this.targetVolume;
    if (
      goal <= 0.02 ||
      getReducedMotion() ||
      getHardwareLimits().effectiveMode === "low"
    ) {
      active.volume = goal;
      return;
    }

    active.volume = 0.01;
    let step = 0;
    const totalSteps = 8;
    this.fadeTimer = window.setInterval(() => {
      const cur = this.getActiveAudio();
      if (!cur || !this.activePlaying || this.muted) {
        if (this.fadeTimer) window.clearInterval(this.fadeTimer);
        this.fadeTimer = null;
        return;
      }
      step++;
      const nextVol = Math.min(goal, (goal * step) / totalSteps);
      cur.volume = nextVol;
      if (step >= totalSteps) {
        if (this.fadeTimer) window.clearInterval(this.fadeTimer);
        this.fadeTimer = null;
      }
    }, 60);
  }

  /**
   * Samples real-time audio spectrum bands (logarithmically mapped from bass
   * to treble) directly from the active radio stream's Web Audio AnalyserNode.
   * Gracefully falls back to a smooth harmonic wave only if a station blocks CORS.
   */
  sampleEqualizerBands(bandCount = 14): EqualizerSample {
    const count = Math.max(4, Math.min(32, Math.floor(bandCount)));
    if (this.smoothedBands.length !== count) {
      this.smoothedBands = new Array(count).fill(0.08);
    }

    const active = this.getActiveAudio();
    if (!this.activePlaying || this.muted || !active || active.paused) {
      for (let i = 0; i < count; i++) {
        this.smoothedBands[i] = Math.max(0.08, this.smoothedBands[i] * 0.78);
      }
      return { levels: [...this.smoothedBands], isRealAudio: false };
    }

    // Attempt live FFT sampling when playing via CORS-enabled element
    if (this.usingCors && this.corsAudio && !this.corsSilentFallback) {
      this.ensureAnalyserConnected();
      if (
        this.analyser &&
        this.freqBuffer &&
        this.audioCtx &&
        this.audioCtx.state === "running"
      ) {
        this.analyser.getByteFrequencyData(this.freqBuffer);

        let totalEnergy = 0;
        for (let k = 1; k < 160 && k < this.freqBuffer.length; k++) {
          totalEnergy += this.freqBuffer[k];
        }

        if (totalEnergy > 24) {
          this.zeroEnergyFrames = 0;
          const minBin = 1;
          const maxBin = Math.min(this.freqBuffer.length - 1, 168);

          for (let b = 0; b < count; b++) {
            // Logarithmic frequency bands: bass on left, vocals/mids in center, hi-hats on right
            const t0 = b / count;
            const t1 = (b + 1) / count;
            const startBin = Math.max(
              minBin,
              Math.floor(minBin * Math.pow(maxBin / minBin, t0))
            );
            const endBin = Math.max(
              startBin + 1,
              Math.ceil(minBin * Math.pow(maxBin / minBin, t1))
            );

            let peak = 0;
            let sum = 0;
            let n = 0;
            for (let k = startBin; k < endBin && k < this.freqBuffer.length; k++) {
              const v = this.freqBuffer[k];
              if (v > peak) peak = v;
              sum += v;
              n++;
            }
            const avg = n > 0 ? sum / n : 0;
            // Blend 65% peak + 35% average with gentle high-frequency perceptual tilt
            const tilt = 0.96 + (b / Math.max(1, count - 1)) * 0.42;
            const rawNorm = ((peak * 0.65 + avg * 0.35) / 255) * tilt;
            const clamped = Math.max(0.08, Math.min(1.0, rawNorm));

            // Fast attack on beats, smooth gravity decay on release (authentic VU feel)
            const prev = this.smoothedBands[b];
            this.smoothedBands[b] =
              clamped > prev ? prev * 0.25 + clamped * 0.75 : prev * 0.74 + clamped * 0.26;
          }

          return { levels: [...this.smoothedBands], isRealAudio: true };
        }

        // Guard against Android WebViews that silently zero out redirected CORS streams
        if (this.corsAudio.currentTime > 1.5) {
          this.zeroEnergyFrames++;
          if (this.zeroEnergyFrames > 120) {
            this.corsSilentFallback = true;
          }
        }
      }
    }

    // Smooth musical fallback only for stations whose server blocks CORS headers
    this.fallbackPhase += 0.14;
    const p = this.fallbackPhase;
    const beat = Math.pow(Math.max(0, Math.sin(p * 1.35)), 3);
    for (let i = 0; i < count; i++) {
      const normIdx = i / Math.max(1, count - 1);
      const bassWeight = Math.max(0, 1 - normIdx * 1.45);
      const wave =
        0.22 +
        bassWeight * beat * 0.62 +
        Math.abs(Math.sin(p * (0.9 + normIdx * 1.3) + i * 0.65)) * 0.36;
      const target = Math.max(0.1, Math.min(0.95, wave));
      const prev = this.smoothedBands[i];
      this.smoothedBands[i] = prev * 0.62 + target * 0.38;
    }
    return { levels: [...this.smoothedBands], isRealAudio: false };
  }

  getAllStations(): RadioStation[] {
    const flat: RadioStation[] = [];
    for (const list of Object.values(RADIO_STATIONS)) {
      flat.push(...list);
    }
    return flat;
  }

  getSeasonalStation(): RadioStation {
    const hasSessionOverride =
      typeof window !== "undefined" &&
      sessionStorage.getItem(SESSION_USER_STATION_OVERRIDE_KEY) === "true";

    if (!hasSessionOverride) {
      const now = new Date();
      const month = now.getMonth() + 1;
      const day = now.getDate();

      // Christmas: Dec 10 – Dec 28
      if (month === 12 && day >= 10 && day <= 28) {
        if (RADIO_STATIONS["Christmas"]?.length) {
          return RADIO_STATIONS["Christmas"][0];
        }
      }
      // Valentine's: Feb 7 – Feb 15
      if (month === 2 && day >= 7 && day <= 15) {
        if (RADIO_STATIONS["Valentine's"]?.length) {
          return RADIO_STATIONS["Valentine's"][0];
        }
      }
      // Halloween: Oct 17 – Nov 1
      if (
        (month === 10 && day >= 17 && day <= 31) ||
        (month === 11 && day === 1)
      ) {
        if (RADIO_STATIONS["Halloween"]?.length) {
          return RADIO_STATIONS["Halloween"][0];
        }
      }
    }

    if (typeof window !== "undefined") {
      const savedUrl = localStorage.getItem("rabtv_radio_url");
      if (savedUrl) {
        for (const catStations of Object.values(RADIO_STATIONS)) {
          const found = catStations.find((s) => s.url === savedUrl);
          if (found) return found;
        }
      }
    }

    return resolveDefaultHeartDanceStation();
  }

  getCurrentStation(): RadioStation {
    return this.getSeasonalStation();
  }

  setStation(url: string) {
    if (!isSafeAudioUrl(url)) return;
    if (typeof window !== "undefined") {
      localStorage.setItem("rabtv_radio_url", url);
      sessionStorage.setItem(SESSION_USER_STATION_OVERRIDE_KEY, "true");
    }

    const active = this.getActiveAudio();
    const shouldResume =
      this.activePlaying || Boolean(active && !active.paused);

    this.clearTimers();
    this.reconnectAttempts = 0;
    this.zeroEnergyFrames = 0;
    this.corsSilentFallback = false;

    const preferCors = !this.nonCorsUrls.has(url);
    this.usingCors = preferCors;
    this.releaseElementSocket(preferCors ? this.fallbackAudio : this.corsAudio);

    const target = this.getActiveAudio();
    if (target) {
      target.src = url;
      this.currentUrl = url;
      if (shouldResume && !this.muted) {
        if (this.usingCors) this.ensureAnalyserConnected();
        target
          .play()
          .then(() => {
            this.activePlaying = true;
            this.fadeInToTargetVolume();
            this.updateMediaSession(this.getCurrentStation());
            this.emitUpdate();
          })
          .catch(() => {
            if (this.usingCors && !this.nonCorsUrls.has(url)) {
              this.switchCurrentStreamToFallback(url);
            }
          });
      } else {
        this.emitUpdate();
      }
    }
  }

  nextStation(): RadioStation | null {
    const all = this.getAllStations();
    if (!all.length) return null;
    const current = this.getCurrentStation();
    const idx = all.findIndex((s) => s.url === current.url);
    const next = all[(idx + 1) % all.length];
    this.setStation(next.url);
    return next;
  }

  prevStation(): RadioStation | null {
    const all = this.getAllStations();
    if (!all.length) return null;
    const current = this.getCurrentStation();
    const idx = all.findIndex((s) => s.url === current.url);
    const prev = all[(idx - 1 + all.length) % all.length];
    this.setStation(prev.url);
    return prev;
  }

  playRandomStation(): RadioStation | null {
    const all = this.getAllStations();
    if (!all.length) return null;
    const picked = all[Math.floor(Math.random() * all.length)];
    this.setStation(picked.url);
    this.play();
    return picked;
  }

  play() {
    if (this.muted) return;
    const station = this.getSeasonalStation();
    const preferCors = !this.nonCorsUrls.has(station.url);

    if (this.usingCors !== preferCors) {
      this.releaseElementSocket(preferCors ? this.fallbackAudio : this.corsAudio);
      this.usingCors = preferCors;
    }

    const active = this.getActiveAudio();
    if (!active) return;

    if (this.currentUrl !== station.url || !active.src) {
      active.src = station.url;
      this.currentUrl = station.url;
      this.zeroEnergyFrames = 0;
      this.corsSilentFallback = false;
    }

    if (this.usingCors) {
      this.ensureAnalyserConnected();
    }

    if (active.paused) {
      active
        .play()
        .then(() => {
          this.activePlaying = true;
          this.reconnectAttempts = 0;
          this.fadeInToTargetVolume();
          this.updateMediaSession(station);
          this.emitUpdate();
        })
        .catch((err) => {
          if (
            this.usingCors &&
            !this.nonCorsUrls.has(station.url) &&
            err?.name !== "NotAllowedError"
          ) {
            this.switchCurrentStreamToFallback(station.url);
            return;
          }
          console.warn("Autoplay blocked or stream connection failed:", err);
        });
    }
  }

  pause() {
    this.clearTimers();
    this.activePlaying = false;
    this.isReconnecting = false;
    this.releaseAudioSocket();
    if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
      try {
        navigator.mediaSession.playbackState = "paused";
      } catch {
        // ignore
      }
    }
    this.emitUpdate();
  }

  mute() {
    this.muted = true;
    if (this.corsAudio) this.corsAudio.volume = 0;
    if (this.fallbackAudio) this.fallbackAudio.volume = 0;
    const active = this.getActiveAudio();
    if (active && !active.paused) {
      this.releaseAudioSocket();
    }
    this.emitUpdate();
  }

  unmute() {
    this.muted = false;
    if (this.corsAudio) this.corsAudio.volume = this.targetVolume;
    if (this.fallbackAudio) this.fallbackAudio.volume = this.targetVolume;
    if (this.activePlaying) {
      this.play();
    }
    this.emitUpdate();
  }

  setMuted(muted: boolean) {
    if (muted) this.mute();
    else this.unmute();
  }

  isMuted(): boolean {
    return this.muted;
  }

  isPlaying(): boolean {
    return this.activePlaying && !this.muted;
  }

  get playing(): boolean {
    return this.isPlaying();
  }

  setVolume(vol: number) {
    const clamped = Math.max(0, Math.min(1, Number(vol) || 0));
    this.targetVolume = clamped;
    if (typeof window !== "undefined") {
      localStorage.setItem("rabtv_bg_volume", clamped.toString());
    }
    if (!this.muted) {
      if (this.corsAudio) this.corsAudio.volume = clamped;
      if (this.fallbackAudio) this.fallbackAudio.volume = clamped;
    }
    this.emitUpdate();
  }

  getVolume(): number {
    return this.targetVolume;
  }

  getStatus(): RadioPlaybackStatus {
    return {
      isPlaying: this.isPlaying(),
      isMuted: this.muted,
      volume: this.targetVolume,
      station: this.getCurrentStation(),
      reconnecting: this.isReconnecting,
    };
  }
}

export const bgAudio = new BackgroundAudioManager();