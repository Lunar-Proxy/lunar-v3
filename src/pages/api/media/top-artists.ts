import type { APIRoute } from 'astro';
import { getDeezerClient } from './_client.js';

export const GET: APIRoute = async ({ request }) => {
  try {
    const url = new URL(request.url);
    const limit = Math.min(Number(url.searchParams.get('limit')) || 30, 100);
    const dc = await getDeezerClient();
    const artists = await dc.getTopArtists(limit);
    return new Response(JSON.stringify({ artists }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
