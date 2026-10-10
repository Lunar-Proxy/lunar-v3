import type { APIRoute } from 'astro';
import { getDeezerClient } from './_client.js';
import { cacheWrap } from '../../../utils/config/cache.js';

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const q = body.q;
    if (!q)
      return new Response(JSON.stringify({ error: 'Missing query' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });

    const tracks = await cacheWrap(
      'deezer:search:' + q,
      () => getDeezerClient().then(dc => dc.search(q, 15)),
      300_000,
    );
    return new Response(JSON.stringify({ tracks }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
    });
  } catch (err: any) {
    console.error('Deezer search error:', err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
