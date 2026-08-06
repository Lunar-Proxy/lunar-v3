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
    const [info, topTracks, albums, related, radio] = await Promise.allSettled([
      dc.getArtistInfo(id),
      dc.getArtistTopTracks(id, 30),
      dc.getArtistAlbums(id, 20),
      dc.getRelatedArtists(id, 12),
      dc.getArtistRadio(id, 20),
    ]);

    const result = {
      info: info.status === 'fulfilled' ? info.value : null,
      topTracks: topTracks.status === 'fulfilled' ? topTracks.value : [],
      albums: albums.status === 'fulfilled' ? albums.value : [],
      related: related.status === 'fulfilled' ? related.value : [],
      radio: radio.status === 'fulfilled' ? radio.value : [],
    };

    [info, topTracks, albums, related, radio].forEach((r, i) => {
      if (r.status === 'rejected') {
        console.error(`Artist API call ${i} failed:`, r.reason);
      }
    });

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' },
    });
  } catch (err: any) {
    console.error('Artist info error:', err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
