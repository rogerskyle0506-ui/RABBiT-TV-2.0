// scripts/sync-tmdb-catalog.mjs
/**
 * ============================================================================
 * RABBiT TV — SHARED TMDB CATALOG SNAPSHOT DOWNLOADER (NODE.JS / GITHUB ACTIONS)
 * ============================================================================
 * Fetches the core TMDB movie & TV catalogs ONCE and writes a compact static
 * JSON file to `public/catalog-snapshot.json`.
 *
 * Every user's phone/device then downloads that single file to its local
 * storage (`/Documents/RABBiT-TV/tmdb_cache/`) instead of hitting TMDB directly —
 * reducing TMDB API calls to ZERO per user even with thousands of users!
 *
 * Usage:
 *   VITE_TMDB_API_KEY="your_key" node scripts/sync-tmdb-catalog.mjs
 */

import fs from "node:fs";
import path from "node:path";

const API_KEY = (process.env.VITE_TMDB_API_KEY || process.env.TMDB_API_KEY || "").trim();
if (!API_KEY) {
  console.error("Error: Set VITE_TMDB_API_KEY or TMDB_API_KEY before running this script.");
  process.exit(1);
}

const TMDB_BASE = "https://api.themoviedb.org/3";
const OUT_FILE = path.resolve(process.cwd(), "public", "catalog-snapshot.json");

const FEEDS = [
  { key: "home_trending", url: `${TMDB_BASE}/trending/all/week?language=en-US&page=1`, type: "movie", label: "Trending" },
  { key: "movies_popular", url: `${TMDB_BASE}/movie/popular?language=en-US&page=1`, type: "movie", label: "Movies" },
  { key: "movies_popular_p2", url: `${TMDB_BASE}/movie/popular?language=en-US&page=2`, type: "movie", label: "Movies" },
  { key: "movies_now_playing", url: `${TMDB_BASE}/movie/now_playing?language=en-US&page=1`, type: "movie", label: "In Theaters" },
  { key: "movies_top_rated", url: `${TMDB_BASE}/movie/top_rated?language=en-US&page=1`, type: "movie", label: "Top Rated" },
  { key: "tv_popular", url: `${TMDB_BASE}/tv/popular?language=en-US&page=1`, type: "tv", label: "TV Shows" },
  { key: "tv_popular_p2", url: `${TMDB_BASE}/tv/popular?language=en-US&page=2`, type: "tv", label: "TV Shows" },
  { key: "genre_action", url: `${TMDB_BASE}/discover/movie?with_genres=28&sort_by=popularity.desc&page=1`, type: "movie", label: "Action" },
  { key: "genre_drama", url: `${TMDB_BASE}/discover/movie?with_genres=18&sort_by=popularity.desc&page=1`, type: "movie", label: "Drama" },
  { key: "genre_comedy", url: `${TMDB_BASE}/discover/movie?with_genres=35&sort_by=popularity.desc&page=1`, type: "movie", label: "Comedy" },
  { key: "genre_scifi", url: `${TMDB_BASE}/discover/movie?with_genres=878&sort_by=popularity.desc&page=1`, type: "movie", label: "Sci-Fi" },
  { key: "genre_horror", url: `${TMDB_BASE}/discover/movie?with_genres=27&sort_by=popularity.desc&page=1`, type: "movie", label: "Horror" },
  { key: "genre_thriller", url: `${TMDB_BASE}/discover/movie?with_genres=53&sort_by=popularity.desc&page=1`, type: "movie", label: "Thriller" },
  { key: "genre_animation", url: `${TMDB_BASE}/discover/movie?with_genres=16&sort_by=popularity.desc&page=1`, type: "movie", label: "Animation" },
  { key: "genre_documentary", url: `${TMDB_BASE}/discover/movie?with_genres=99&sort_by=popularity.desc&page=1`, type: "movie", label: "Documentary" },
];

function mapRows(rows, fallbackType, label) {
  const out = [];
  for (const r of rows || []) {
    if (!r?.id || !r?.poster_path) continue;
    const mType = r.media_type === "tv" || (!r.title && r.name) ? "tv" : fallbackType;
    const title = String(r.title || r.name || "").trim();
    if (!title) continue;
    const dateStr = String(r.release_date || r.first_air_date || "");
    out.push({
      id: `${mType}-${r.id}`,
      title,
      description: String(r.overview || "").slice(0, 320),
      image: `https://image.tmdb.org/t/p/w500${r.poster_path}`,
      backdrop: r.backdrop_path ? `https://image.tmdb.org/t/p/w1280${r.backdrop_path}` : undefined,
      href: `/details?id=${r.id}&type=${mType}`,
      genre: label,
      year: dateStr.slice(0, 4) || undefined,
      rating: typeof r.vote_average === "number" && r.vote_average > 0 ? r.vote_average.toFixed(1) : undefined,
      mediaType: mType,
      releaseDate: dateStr || undefined,
    });
  }
  return out;
}

async function run() {
  const buckets = {};
  let totalItems = 0;

  for (const feed of FEEDS) {
    const sep = feed.url.includes("?") ? "&" : "?";
    const fullUrl = `${feed.url}${sep}api_key=${encodeURIComponent(API_KEY)}`;
    try {
      const res = await fetch(fullUrl);
      if (!res.ok) {
        console.warn(`Skipped ${feed.key}: HTTP ${res.status}`);
        continue;
      }
      const json = await res.json();
      const items = mapRows(json?.results, feed.type, feed.label);
      if (items.length > 0) {
        buckets[feed.key] = items;
        totalItems += items.length;
        console.log(`  [OK] ${feed.key}: ${items.length} titles`);
      }
    } catch (err) {
      console.warn(`  [ERR] ${feed.key}: ${err.message}`);
    }
  }

  const snapshot = {
    v: 1,
    generatedAt: Date.now(),
    source: "shared_snapshot",
    totalItems,
    buckets,
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(snapshot), "utf-8");
  const sizeKB = Math.round(fs.statSync(OUT_FILE).size / 1024);
  console.log(`Done! Saved ${totalItems} titles across ${Object.keys(buckets).length} catalogs -> ${OUT_FILE} (${sizeKB} KB)`);
}

run().catch((err) => {
  console.error("TMDB catalog sync failed:", err);
  process.exit(1);
});
