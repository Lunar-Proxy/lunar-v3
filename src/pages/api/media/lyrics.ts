import type { APIRoute } from 'astro';
import { cacheWrap } from '../../../utils/config/cache.js';

const CACHE_TTL = 86_400_000;
const EMPTY_TTL = 1_800_000;
const TIMEOUT_MS = 4_000;
const emptyLyrics = { syncedLyrics: '', plainLyrics: '' };

const json = (data: unknown) =>
  new Response(JSON.stringify(data), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=86400',
    },
  });

const cleanTitle = (title: string) =>
  title
    .replace(/\s*\([^)]*(remix|edit|version|feat\.?|with|sped|slowed|nightcore)[^)]*\)/gi, '')
    .replace(/\s*-\s*(remix|edit|version|sped|slowed|nightcore).*$/i, '')
    .trim();

function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

async function fetchJson(url: string): Promise<any | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function getLyrics(artist: string, title: string) {
  const data = await fetchJson(
    `https://lrclib.net/api/get?artist_name=${encodeURIComponent(artist)}&track_name=${encodeURIComponent(title)}`,
  );
  return data?.syncedLyrics || data?.plainLyrics ? data : null;
}

async function searchLyrics(query: string) {
  const data = await fetchJson(`https://lrclib.net/api/search?q=${encodeURIComponent(query)}`);
  if (!Array.isArray(data)) return null;
  return data.find(item => item?.syncedLyrics || item?.plainLyrics) || null;
}

async function getLyricsOvh(artist: string, title: string) {
  const data = await fetchJson(
    `https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`,
  );
  return typeof data?.lyrics === 'string' && data.lyrics.trim()
    ? { syncedLyrics: '', plainLyrics: data.lyrics }
    : null;
}

async function loadLyricsData(artist: string, title: string) {
  const baseTitle = cleanTitle(title);
  const titles = Array.from(new Set([title, baseTitle].filter(Boolean)));

  for (const track of titles) {
    const exact = await getLyrics(artist, track);
    if (exact) return exact;
  }

  for (const track of titles) {
    const found = await searchLyrics(`${artist} ${track}`);
    if (found) return found;
  }

  for (const track of titles) {
    const ovh = await getLyricsOvh(artist, track);
    if (ovh) return ovh;
  }

  return emptyLyrics;
}

export const GET: APIRoute = async ({ request }) => {
  try {
    const url = new URL(request.url);
    const artist = url.searchParams.get('artist')?.trim();
    const title = url.searchParams.get('title')?.trim();
    if (!artist || !title) return json(emptyLyrics);

    const key = `lyrics:${normalize(artist)}:${normalize(cleanTitle(title) || title)}`;
    const data = await cacheWrap(key, () => loadLyricsData(artist, title), EMPTY_TTL);
    const ttl = data.syncedLyrics || data.plainLyrics ? CACHE_TTL : EMPTY_TTL;
    return json(await cacheWrap(`${key}:ttl:${ttl}`, async () => data, ttl));
  } catch (e) {
    console.error('[lyrics-api] failed', e);
    return json(emptyLyrics);
  }
};
