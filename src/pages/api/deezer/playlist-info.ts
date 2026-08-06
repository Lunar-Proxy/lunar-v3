import type { APIRoute } from 'astro';
import { getDeezerClient } from './_client.js';

export const GET: APIRoute = async ({ request }) => {
  try {
    const url = new URL(request.url);
    const id = Number(url.searchParams.get('id'));
    if (!id)
      return new Response(JSON.stringify({ error: 'Missing id' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });

    const dc = await getDeezerClient();
    const [info, tracks] = await Promise.allSettled([
      dc.getPlaylistInfo(id),
      dc.getPlaylistTracks(id),
    ]);

    const result = {
      info: info.status === 'fulfilled' ? info.value : null,
      tracks: tracks.status === 'fulfilled' ? tracks.value : [],
    };

    [info, tracks].forEach((r, i) => {
      if (r.status === 'rejected') {
        console.error(`Playlist API call ${i} failed:`, r.reason);
      }
    });

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' },
    });
  } catch (err: any) {
    console.error('Playlist info error:', err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
