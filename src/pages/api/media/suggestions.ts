import type { APIRoute } from 'astro';
import { getDeezerClient } from './_client.js';
import { cacheWrap } from '../../../utils/config/cache.js';

export const GET: APIRoute = async ({ url }) => {
  const trackId = url.searchParams.get('trackId');
  const playedIds = (url.searchParams.get('playedIds') || '')
    .split(',')
    .map(Number)
    .filter(Boolean);
  const excludeIds = new Set(
    (url.searchParams.get('exclude') || '').split(',').map(Number).filter(Boolean),
  );
  const limit = Math.min(Number(url.searchParams.get('limit')) || 20, 30);

  if (!trackId) {
    return new Response(JSON.stringify([]), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=600' },
    });
  }

  try {
    const dc = await getDeezerClient();
    const ids = [Number(trackId), ...playedIds.filter(id => id !== Number(trackId)).slice(0, 5)];
    const allTracks = await Promise.all(
      ids.map(id =>
        cacheWrap(
          'deezer:suggestions:' + id + ':' + limit,
          () => dc.getSimilarTracks(id, limit),
          600_000,
        ),
      ),
    );
    const freq = new Map<number, { track: any; count: number }>();
    allTracks.flat().forEach((t, i) => {
      if (excludeIds.has(t.id)) return;
      const existing = freq.get(t.id);
      if (existing) {
        existing.count++;
      } else {
        freq.set(t.id, { track: t, count: 1 });
      }
    });
    const sorted = [...freq.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, limit)
      .map(v => v.track);
    return new Response(JSON.stringify(sorted), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=600' },
    });
  } catch (err: any) {
    console.error('suggestions error:', err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
