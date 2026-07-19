import type { APIRoute } from 'astro';
import { getDeezerClient } from './_client.js';
import { cacheWrap } from '../../../utils/config/cache.js';

const MOODS = [
  ['Chill Vibes', 'chill'],
  ['Feel Good', 'feel good'],
  ['Workout', 'workout music'],
  ['Focus', 'focus music'],
  ['Party', 'party music'],
  ['Late Night', 'late night'],
  ['Romance', 'romantic'],
  ['K-Pop', 'kpop'],
  ['Latin Hits', 'latin'],
  ['Throwbacks', '2000s'],
  ['Old School', '90s hits'],
  ['Lo-Fi', 'lofi'],
];

export const GET: APIRoute = async () => {
  try {
    const result = await cacheWrap('deezer:home', async () => {
      const dc = await getDeezerClient();
      const [trending, topTracks, rising, topArtists, topAlbums, newReleases, charts, editorial, podcasts, genres, ...moodResults] = await Promise.allSettled([
        dc.getTrending(20),
        dc.getTopTracks(20),
        dc.getRising(20),
        dc.getTopArtists(20),
        dc.getTopAlbums(20),
        dc.getNewReleases(20),
        dc.getCharts(20),
        dc.getEditorialPlaylists(20),
        dc.getPodcasts(12),
        dc.getGenres(12),
        ...MOODS.map(([_, q]) => dc.searchTracksMood(q, 20)),
      ]);

      let genreSections: any[] = [];
      if (genres.status === 'fulfilled') {
        const genreList = genres.value.filter((g: any) => g.id && g.id !== 0 && !/christian/i.test(g.name)).slice(0, 12);
        const genreTracks = await Promise.allSettled(
          genreList.map((g: any) => dc.getGenreTracks(g.id, 20))
        );
        genreSections = genreList
          .map((g: any, i: number) => ({
            name: g.name,
            id: g.id,
            picture: g.picture_medium || g.picture || '',
            tracks: genreTracks[i]?.status === 'fulfilled' ? genreTracks[i].value : [],
          }))
          .filter((s: any) => s.tracks.length > 0);
      }

      const result: any = {
        trending: trending.status === 'fulfilled' ? trending.value : [],
        topTracks: topTracks.status === 'fulfilled' ? topTracks.value : [],
        rising: rising.status === 'fulfilled' ? rising.value : [],
        topArtists: topArtists.status === 'fulfilled' ? topArtists.value : [],
        topAlbums: topAlbums.status === 'fulfilled' ? topAlbums.value : [],
        newReleases: newReleases.status === 'fulfilled' ? newReleases.value : [],
        charts: charts.status === 'fulfilled' ? charts.value : [],
        editorial: editorial.status === 'fulfilled' ? editorial.value : [],
        podcasts: podcasts.status === 'fulfilled' ? podcasts.value : [],
        genres: genres.status === 'fulfilled' ? genres.value : [],
        genreSections: genreSections.map((gs: any) => ({ ...gs, _fetch: { type: 'genre', genreId: gs.id } })),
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

      const allResults = [trending, topTracks, rising, topArtists, topAlbums, newReleases, charts, editorial, podcasts, genres, ...moodResults];
      allResults.forEach((r, i) => {
        if (r.status === 'rejected') {
          console.error(`Deezer API call ${i} failed:`, r.reason);
        }
      });

      result.moods = moodResults.map((r, i) => ({
        name: MOODS[i][0],
        tracks: r.status === 'fulfilled' ? r.value : [],
        _fetch: { type: 'mood', query: MOODS[i][1] },
      })).filter(m => m.tracks.length > 0);

      return result;
    }, 300_000);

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
