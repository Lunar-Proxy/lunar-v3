import type { APIRoute } from 'astro';
import { getDeezerClient } from './_client.js';
import { cacheWrap } from '../../../utils/config/cache.js';

export const GET: APIRoute = async ({ url }) => {
  const type = url.searchParams.get('type');
  const query = url.searchParams.get('query');
  const genreId = url.searchParams.get('genreId');
  const id = url.searchParams.get('id');

  if (!type) {
    return new Response(JSON.stringify({ error: 'Missing type' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const cacheKey =
      'deezer:section:' + type + ':' + (query || '') + ':' + (genreId || '') + ':' + (id || '');
    const items = await cacheWrap(
      cacheKey,
      async () => {
        const dc = await getDeezerClient();
        if (type === 'mood' && query) return dc.searchTracksMood(query, 100);
        if (type === 'genre' && genreId) return dc.getGenreTracks(Number(genreId), 50);
        if (type === 'trending') {
          let items = await dc.getTrending(50);
          if (items.length >= 50) items = items.concat(await dc.getTrending(50, 50));
          return items;
        }
        if (type === 'topTracks') {
          let items = await dc.getTopTracks(50);
          if (items.length >= 50) items = items.concat(await dc.getTopTracks(50, 100));
          return items;
        }
        if (type === 'rising') return dc.getRising(50);
        if (type === 'topArtists') return dc.getTopArtists(30);
        if (type === 'topAlbums') return dc.getTopAlbums(50);
        if (type === 'newReleases') return dc.getNewReleases(50);
        if (type === 'charts') return dc.getCharts(30);
        if (type === 'editorial') return dc.getEditorialPlaylists(30);
        if (type === 'podcasts') return dc.getPodcasts(20);
        if (type === 'artistTracks' && id) return dc.getArtistTopTracks(Number(id), 50);
        if (type === 'artistAlbums' && id) return dc.getArtistAlbums(Number(id), 50);
        if (type === 'artistRadio' && id) return dc.getArtistRadio(Number(id), 50);
        if (type === 'relatedArtists' && id) return dc.getRelatedArtists(Number(id), 50);
        return [];
      },
      300_000,
    );

    return new Response(JSON.stringify(items), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
    });
  } catch (err: any) {
    console.error('section-items error:', err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
