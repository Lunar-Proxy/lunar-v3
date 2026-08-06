import type { APIRoute } from 'astro';
import { getDeezerClient } from './_client.js';

export const GET: APIRoute = async () => {
  try {
    const dc = await getDeezerClient();
    const favorites = await dc.getUserFavorites(30);
    return new Response(
      JSON.stringify({
        favorites,
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
      },
    );
  } catch (err: any) {
    console.error('Library error:', err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
