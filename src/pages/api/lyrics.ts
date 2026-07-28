import type { APIRoute } from 'astro';

const json = (data: unknown) => new Response(JSON.stringify(data), {
  status: 200,
  headers: {
    'Content-Type': 'application/json',
    'Cache-Control': 'public, max-age=86400',
  },
});

const emptyLyrics = { syncedLyrics: '', plainLyrics: '' };

const cleanTitle = (title: string) =>
  title
    .replace(/\s*\([^)]*(remix|edit|version|feat\.?|with|sped|slowed|nightcore)[^)]*\)/gi, '')
    .replace(/\s*-\s*(remix|edit|version|sped|slowed|nightcore).*$/i, '')
    .trim();

async function getLyrics(artist: string, title: string) {
  const res = await fetch(
    `http://lrclib.net/api/get?artist_name=${encodeURIComponent(artist)}&track_name=${encodeURIComponent(title)}`
  );
  if (!res.ok) return null;
  const data = await res.json();
  return data?.syncedLyrics || data?.plainLyrics ? data : null;
}

async function searchLyrics(query: string) {
  const res = await fetch(`http://lrclib.net/api/search?q=${encodeURIComponent(query)}`);
  if (!res.ok) return null;
  const data = await res.json();
  if (!Array.isArray(data)) return null;
  return data.find(item => item?.syncedLyrics || item?.plainLyrics) || null;
}

async function getLyricsOvh(artist: string, title: string) {
  const res = await fetch(
    `https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`
  );
  if (!res.ok) return null;
  const data = await res.json();
  return typeof data?.lyrics === 'string' && data.lyrics.trim()
    ? { syncedLyrics: '', plainLyrics: data.lyrics }
    : null;
}

export const GET: APIRoute = async ({ request }) => {
  try {
    const url = new URL(request.url);
    const artist = url.searchParams.get('artist')?.trim();
    const title = url.searchParams.get('title')?.trim();
    if (!artist || !title) return json(emptyLyrics);

    const baseTitle = cleanTitle(title);
    const titles = Array.from(new Set([title, baseTitle].filter(Boolean)));

    for (const track of titles) {
      const exact = await getLyrics(artist, track);
      if (exact) return json(exact);
    }

    for (const track of titles) {
      const found = await searchLyrics(`${artist} ${track}`);
      if (found) return json(found);
    }

    for (const track of titles) {
      const ovh = await getLyricsOvh(artist, track);
      if (ovh) return json(ovh);
    }

    return json(emptyLyrics);
  } catch (e) {
    console.error('[lyrics-api] failed', e);
    return json(emptyLyrics);
  }
};
