import type { APIRoute } from 'astro';
import { getDeezerClient } from './_client.js';
import { cacheWrap } from '../../../utils/config/cache.js';

const MOODS = [
  ['Chill Vibes', 'chill'],
  ['Workout', 'workout music'],
  ['Focus', 'focus music'],
  ['Party', 'party music'],
  ['Lo-Fi', 'lofi'],
  ['K-Pop', 'kpop'],
];

export const GET: APIRoute = async () => {
  try {
    const result = await cacheWrap(
      'deezer:home',
      async () => {
        const dc = await getDeezerClient();
        const [
          trending,
          topTracks,
          rising,
          topArtists,
          topAlbums,
          newReleases,
          charts,
          editorial,
          ...moodResults
        ] = await Promise.allSettled([
          dc.getTrending(12),
          dc.getTopTracks(12),
          dc.getRising(12),
          dc.getTopArtists(12),
          dc.getTopAlbums(12),
          dc.getNewReleases(12),
          dc.getCharts(12),
          dc.getEditorialPlaylists(12),
          ...MOODS.map(([_, q]) => dc.searchTracksMood(q, 12)),
        ]);

        const genreSections: any[] = [];

        const result: any = {
          trending: trending.status === 'fulfilled' ? trending.value : [],
          topTracks: topTracks.status === 'fulfilled' ? topTracks.value : [],
          rising: rising.status === 'fulfilled' ? rising.value : [],
          topArtists: topArtists.status === 'fulfilled' ? topArtists.value : [],
          topAlbums: topAlbums.status === 'fulfilled' ? topAlbums.value : [],
          newReleases: newReleases.status === 'fulfilled' ? newReleases.value : [],
          charts: charts.status === 'fulfilled' ? charts.value : [],
          editorial: editorial.status === 'fulfilled' ? editorial.value : [],
          podcasts: [],
          genres: [],
          genreSections: [],

          moods: [],
          _fetch: {
            trending: { type: 'trending' },
            topTracks: { type: 'topTracks' },
            rising: { type: 'rising' },
            topArtists: { type: 'topArtists' },
            topAlbums: { type: 'topAlbums' },
            newReleases: { type: 'newReleases' },
            charts: { type: 'charts' },
            editorial: { type: 'editorial' },
            podcasts: { type: 'podcasts' },
          },
        };

        [
          trending,
          topTracks,
          rising,
          topArtists,
          topAlbums,
          newReleases,
          charts,
          editorial,
          ...moodResults,
        ].forEach((r, i) => {
          if (r.status === 'rejected') console.error(`Deezer home call ${i} failed:`, r.reason);
        });

        result.moods = moodResults
          .map((r, i) => ({
            name: MOODS[i][0],
            tracks: r.status === 'fulfilled' ? r.value : [],
            _fetch: { type: 'mood', query: MOODS[i][1] },
          }))
          .filter(m => m.tracks.length > 0);

        return result;
      },
      600_000,
    );

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
    });
  } catch (err: any) {
    console.error('Deezer home error:', err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
