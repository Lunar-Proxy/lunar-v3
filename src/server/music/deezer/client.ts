import { coverDataUrl } from '../cover.js';

const GW_URL = 'https://www.deezer.com/ajax/gw-light.php';
const USER_AGENT = 'Mozilla/5.0 (X11; Linux i686; rv:135.0) Gecko/20100101 Firefox/135.0';

export interface DeezerTrack {
  id: number;
  title: string;
  artist: string;
  duration: number;
  cover: string;
  coverUrl: string;
  trackToken: string;
  artistId: number;
}

export class DeezerClient {
  private arl: string;
  private token: string | null = null;
  private licenseToken: string | null = null;
  private sid: string | null = null;
  userId: number = 0;
  userName: string = '';

  constructor(arl: string) {
    this.arl = arl;
  }

  private gwUrl(method: string, apiToken = ''): string {
    return `${GW_URL}?method=${method}&input=3&api_version=1.0&api_token=${apiToken}`;
  }

  private cookie(): string {
    let c = 'arl=' + this.arl;
    if (this.sid) c += '; sid=' + this.sid;
    return c;
  }

  private extractSid(headers: Headers): void {
    const cookies = headers.getSetCookie ? headers.getSetCookie() : [];
    for (const c of cookies) {
      const m = c.match(/^sid=([^;]+)/);
      if (m) {
        this.sid = m[1];
        return;
      }
    }
    const raw = headers.get('set-cookie');
    if (raw) {
      const m = raw.match(/sid=([^;]+)/);
      if (m) this.sid = m[1];
    }
  }

  async init(): Promise<void> {
    const url = this.gwUrl('deezer.getUserData');
    const res = await fetch(url, {
      headers: { Cookie: this.cookie(), 'User-Agent': USER_AGENT },
    });
    this.extractSid(res.headers);
    const json: any = await res.json();
    const r = json.results;
    this.token = r?.checkForm || null;
    this.licenseToken = r?.USER?.OPTIONS?.license_token || null;
    this.userId = Number(r?.USER?.USER_ID) || 0;
    this.userName = r?.USER?.BLOG_NAME || r?.USER?.LOGIN || r?.USER?.FIRSTNAME || '';
  }

  private async apiCall(method: string, body: any): Promise<any> {
    if (!this.token) await this.init();
    const url = this.gwUrl(method, this.token!);
    const res = await fetch(url, {
      method: 'POST',
      headers: { Cookie: this.cookie(), 'User-Agent': USER_AGENT },
      body: JSON.stringify(body),
    });
    this.extractSid(res.headers);
    const json: any = await res.json();
    if (json.error && !(json.error instanceof Array)) {
      if (json.error.VALID_TOKEN_REQUIRED === 'Invalid CSRF token') {
        this.token = null;
        return this.apiCall(method, body);
      }
      throw new Error(Object.values(json.error).join(': '));
    }
    return json.results;
  }

  async search(query: string, limit = 15): Promise<DeezerTrack[]> {
    const data = await this.apiCall('deezer.pageSearch', {
      query,
      start: 0,
      nb: limit,
      suggest: false,
      artist_suggest: false,
      top_tracks: false,
    });
    const trackList = data?.TRACK?.data || [];
    const base: DeezerTrack[] = trackList.map((t: any) => {
      const picture = t.ALB_PICTURE || '';
      return {
        id: Number(t.SNG_ID),
        title: t.SNG_TITLE || '',
        artist: t.ART_NAME || t.ARTISTS?.[0]?.ART_NAME || '',
        duration: t.DURATION || 0,
        cover: '',
        coverUrl: picture
          ? `https://e-cdns-images.dzcdn.net/images/cover/${picture}/500x500.jpg`
          : '',
        trackToken: t.TRACK_TOKEN || '',
        artistId: Number(t.ARTISTS?.[0]?.ART_ID) || 0,
      };
    });
    await this.attachCoversToItems(base);
    return base;
  }

  async searchAll(
    query: string,
    limit = 20,
  ): Promise<{ tracks: DeezerTrack[]; artists: any[]; albums: any[]; playlists: any[] }> {
    const data = await this.apiCall('deezer.pageSearch', {
      query,
      start: 0,
      nb: limit,
      suggest: false,
      artist_suggest: false,
      top_tracks: false,
    });
    const tracks: DeezerTrack[] = (data?.TRACK?.data || [])
      .slice(0, limit)
      .map((t: any) => this.parseTrack(t));
    const artists = (data?.ARTIST?.data || []).slice(0, limit).map((a: any) => ({
      id: Number(a.ART_ID),
      name: a.ART_NAME || '',
      coverUrl: a.ART_PICTURE
        ? `https://e-cdns-images.dzcdn.net/images/artist/${a.ART_PICTURE}/500x500.jpg`
        : '',
      nb_fan: Number(a.NB_FAN) || 0,
    }));
    const albums = (data?.ALBUM?.data || []).slice(0, limit).map((a: any) => ({
      id: Number(a.ALB_ID),
      title: a.ALB_TITLE || '',
      artist: a.ART_NAME || '',
      artistId: Number(a.ART_ID) || 0,
      coverUrl: a.ALB_PICTURE
        ? `https://e-cdns-images.dzcdn.net/images/cover/${a.ALB_PICTURE}/500x500.jpg`
        : '',
    }));
    const playlists = (data?.PLAYLIST?.data || []).slice(0, limit).map((p: any) => ({
      id: Number(p.PLAYLIST_ID),
      title: p.TITLE || '',
      coverUrl: p.PICTURE
        ? `https://e-cdns-images.dzcdn.net/images/cover/${p.PICTURE}/500x500.jpg`
        : '',
      nb_song: Number(p.NB_SONG) || 0,
      creator: p.PARENT_USERNAME || '',
    }));
    await Promise.all([
      this.attachCoversToItems(tracks),
      this.attachCoversToItems(artists),
      this.attachCoversToItems(albums),
      this.attachCoversToItems(playlists),
    ]);
    return { tracks, artists, albums, playlists };
  }

  async getTrackData(sngId: number): Promise<any> {
    return this.apiCall('song.getData', { sng_id: sngId });
  }

  private parseTrack(t: any): DeezerTrack {
    const picture = t.ALB_PICTURE || '';
    return {
      id: Number(t.SNG_ID),
      title: t.SNG_TITLE || '',
      artist: t.ART_NAME || t.ARTISTS?.[0]?.ART_NAME || '',
      duration: t.DURATION || 0,
      cover: '',
      coverUrl: picture
        ? `https://e-cdns-images.dzcdn.net/images/cover/${picture}/500x500.jpg`
        : '',
      trackToken: t.TRACK_TOKEN || '',
      artistId: Number(t.ARTISTS?.[0]?.ART_ID) || 0,
    };
  }

  private coverSize(url: string, size = '64x64'): string {
    if (!url) return '';
    return url.replace(/\/\d+x\d+\./g, `/${size}.`);
  }

  private async attachCoverToItem(item: any, size = '64x64'): Promise<void> {
    if (!item?.coverUrl || item.coverUrl.startsWith('data:')) return;
    const thumbUrl = this.coverSize(item.coverUrl, size);
    if (thumbUrl) item.cover = thumbUrl;
  }

  private async attachCoversToItems(
    items: any[],
    field = 'coverUrl',
    size = '64x64',
  ): Promise<void> {
    items.forEach(item => {
      const source = item?.[field];
      if (!source || source.startsWith('data:')) return;
      const thumbUrl = this.coverSize(source, size);
      if (thumbUrl) item.cover = thumbUrl;
    });
  }

  private async publicApi(path: string): Promise<any> {
    const res = await fetch(`https://api.deezer.com${path}`);
    if (!res.ok) throw new Error(`Deezer public API error: ${res.status}`);
    return res.json();
  }

  async getTrending(limit = 50, index = 0): Promise<DeezerTrack[]> {
    const l = Math.min(limit, 50);
    const data = await this.publicApi(`/chart/0/tracks?limit=${l}&index=${index}`);
    const trackList: any[] = data?.data || [];
    const tracks = trackList.map((t: any) => ({
      id: t.id,
      title: t.title || '',
      artist: t.artist?.name || '',
      duration: t.duration || 0,
      cover: '',
      coverUrl: t.album?.cover_medium || t.album?.cover || '',
      trackToken: '',
      artistId: t.artist?.id || 0,
    }));
    await this.attachCoversToItems(tracks);
    return tracks;
  }

  async getTopTracks(limit = 50, index = 50): Promise<DeezerTrack[]> {
    const l = Math.min(limit, 50);
    const data = await this.publicApi(`/chart/0/tracks?limit=${l}&index=${index}`);
    const trackList: any[] = data?.data || [];
    const tracks = trackList.map((t: any) => ({
      id: t.id,
      title: t.title || '',
      artist: t.artist?.name || '',
      duration: t.duration || 0,
      cover: '',
      coverUrl: t.album?.cover_medium || t.album?.cover || '',
      trackToken: '',
      artistId: t.artist?.id || 0,
    }));
    await this.attachCoversToItems(tracks);
    return tracks;
  }

  async getRising(limit = 50): Promise<DeezerTrack[]> {
    const l = Math.min(limit, 50);
    const data = await this.publicApi(`/chart/0/albums?limit=${l}`);
    const trackList: any[] = data?.data || [];
    const items = trackList.map((t: any) => ({
      id: t.id,
      title: t.title || '',
      artist: t.artist?.name || '',
      duration: 0,
      cover: '',
      coverUrl: t.cover_medium || t.cover || '',
      trackToken: '',
      artistId: t.artist?.id || 0,
      nb_tracks: t.nb_tracks || 0,
    }));
    await this.attachCoversToItems(items);
    return items;
  }

  async searchTracksMood(query: string, limit = 50): Promise<DeezerTrack[]> {
    const pageSize = Math.min(limit, 50);
    const data = await this.publicApi(`/search?q=${encodeURIComponent(query)}&limit=${pageSize}`);
    let tracks: any[] = data?.data || [];
    if (limit > 50 && tracks.length >= 50) {
      const data2 = await this.publicApi(
        `/search?q=${encodeURIComponent(query)}&limit=50&index=50`,
      );
      const page2: any[] = data2?.data || [];
      tracks = tracks.concat(page2);
    }
    const items = tracks.map((t: any) => ({
      id: t.id,
      title: t.title || '',
      artist: t.artist?.name || '',
      duration: t.duration || 0,
      cover: '',
      coverUrl: t.album?.cover_medium || t.album?.cover || '',
      trackToken: '',
      artistId: t.artist?.id || 0,
    }));
    await this.attachCoversToItems(items);
    return items;
  }

  async getPodcasts(limit = 20): Promise<any[]> {
    const data = await this.publicApi(`/chart/0/podcasts?limit=${limit}`);
    const podcasts: any[] = data?.data || [];
    const items = podcasts.map((p: any) => ({
      id: p.id,
      title: p.title || '',
      subtitle: p.description || '',
      coverUrl: p.picture_medium || p.picture || '',
    }));
    await this.attachCoversToItems(items);
    return items;
  }

  async getTopArtists(limit = 30): Promise<any[]> {
    const data = await this.publicApi(`/chart/0/artists?limit=${limit}`);
    const artists: any[] = data?.data || [];
    const items = artists.map((a: any) => ({
      id: a.id,
      name: a.name || '',
      picture: a.picture || '',
      coverUrl: a.picture_medium || a.picture || '',
      nb_fan: a.nb_fan || 0,
      nb_album: a.nb_album || 0,
    }));
    await this.attachCoversToItems(items);
    return items;
  }

  async getArtistInfo(id: number): Promise<any> {
    const [publicData, privateData] = await Promise.allSettled([
      this.publicApi(`/artist/${id}`),
      this.apiCall('artist.getData', { ART_ID: id }),
    ]);
    const data = publicData.status === 'fulfilled' ? publicData.value : {};
    const priv = privateData.status === 'fulfilled' ? privateData.value : null;
    let bio = priv?.ART_BIO || '';
    if (priv?.ART_BIO) {
      try {
        const p = JSON.parse(priv.ART_BIO);
        if (p?.text) bio = p.text;
      } catch {
        bio = priv.ART_BIO;
      }
    }
    const info: any = {
      id: data.id,
      name: data.name || '',
      picture: data.picture || '',
      coverUrl: data.picture_medium || data.picture || '',
      pictureXL: data.picture_xl || '',
      nb_fan: data.nb_fan || 0,
      nb_album: data.nb_album || 0,
      radio: data.radio || false,
      tracklist: data.tracklist || '',
      description: bio || '',
    };
    await this.attachCoverToItem(info);
    if (info.pictureXL) {
      const xlUrl = this.coverSize(info.pictureXL, '250x250');
      const xlData = await coverDataUrl(xlUrl);
      if (xlData) info.pictureXL = xlData;
    }
    return info;
  }

  async getArtistTopTracks(artistId: number, limit = 30): Promise<DeezerTrack[]> {
    const data = await this.publicApi(`/artist/${artistId}/top?limit=${limit}`);
    const trackList: any[] = data?.data || [];
    const items = trackList.map((t: any) => ({
      id: t.id,
      title: t.title || '',
      artist: t.artist?.name || data.name || '',
      duration: t.duration || 0,
      cover: '',
      coverUrl: t.album?.cover_medium || t.album?.cover || '',
      trackToken: '',
      artistId: t.artist?.id || data.id || 0,
    }));
    await this.attachCoversToItems(items);
    return items;
  }

  async getArtistAlbums(artistId: number, limit = 20): Promise<any[]> {
    const data = await this.publicApi(`/artist/${artistId}/albums?limit=${limit}`);
    const albums: any[] = data?.data || [];
    const items = albums.map((a: any) => ({
      id: a.id,
      title: a.title || '',
      coverUrl: a.cover_medium || a.cover || '',
      release_date: a.release_date || '',
      nb_tracks: a.nb_tracks || 0,
    }));
    await this.attachCoversToItems(items);
    return items;
  }

  async getRelatedArtists(artistId: number, limit = 12): Promise<any[]> {
    const data = await this.publicApi(`/artist/${artistId}/related?limit=${limit}`);
    const artists: any[] = data?.data || [];
    const items = artists.map((a: any) => ({
      id: a.id,
      name: a.name || '',
      coverUrl: a.picture_medium || a.picture || '',
    }));
    await this.attachCoversToItems(items);
    return items;
  }

  async getArtistRadio(artistId: number, limit = 20): Promise<any[]> {
    const data = await this.publicApi(`/artist/${artistId}/radio?limit=${limit}`);
    const tracks: any[] = data?.data || [];
    const items = tracks.map((t: any) => ({
      id: t.id,
      title: t.title || '',
      artist: t.artist?.name || '',
      artistId: t.artist?.id || null,
      album: t.album?.title || '',
      albumId: t.album?.id || null,
      coverUrl: t.album?.cover_medium || t.album?.cover || '',
      duration: t.duration || 0,
      preview: t.preview || '',
    }));
    await this.attachCoversToItems(items);
    return items;
  }

  async getCharts(limit = 30): Promise<any[]> {
    const data = await this.publicApi(`/chart/0/playlists?limit=${limit}`);
    const playlists: any[] = data?.data || [];
    const items = playlists.map((p: any) => ({
      id: p.id || '',
      title: p.title || '',
      nb_song: p.nb_tracks || 0,
      coverUrl: p.picture_medium || p.picture || '',
    }));
    await this.attachCoversToItems(items);
    return items;
  }

  async getGenres(limit = 12): Promise<any[]> {
    const data = await this.publicApi(`/genre`);
    const genres = data?.data || [];
    return genres.slice(0, limit);
  }

  async getGenreTracks(genreId: number, limit = 50): Promise<DeezerTrack[]> {
    const data = await this.publicApi(`/chart/${genreId}/tracks?limit=${limit}`);
    const trackList: any[] = data?.data || [];
    const items = trackList.map((t: any) => ({
      id: t.id,
      title: t.title || '',
      artist: t.artist?.name || '',
      duration: t.duration || 0,
      cover: '',
      coverUrl: t.album?.cover_medium || t.album?.cover || '',
      trackToken: '',
      artistId: t.artist?.id || 0,
    }));
    await this.attachCoversToItems(items);
    return items;
  }

  async getTopAlbums(limit = 30): Promise<any[]> {
    const data = await this.publicApi(`/chart/0/albums?limit=${limit}`);
    const albums: any[] = data?.data || [];
    const items = albums.map((a: any) => ({
      id: a.id,
      title: a.title || '',
      artist: a.artist?.name || '',
      coverUrl: a.cover_medium || a.cover || '',
      nb_tracks: a.nb_tracks || 0,
    }));
    await this.attachCoversToItems(items);
    return items;
  }

  async getNewReleases(limit = 30): Promise<any[]> {
    const data = await this.publicApi(`/chart/0/albums?limit=${limit}&index=20`);
    const albums: any[] = data?.data || [];
    const items = albums.map((a: any) => ({
      id: a.id,
      title: a.title || '',
      artist: a.artist?.name || '',
      coverUrl: a.cover_medium || a.cover || '',
      nb_tracks: a.nb_tracks || 0,
    }));
    await this.attachCoversToItems(items);
    return items;
  }

  async getEditorialPlaylists(limit = 30): Promise<any[]> {
    const data = await this.publicApi(`/chart/0/playlists?limit=${limit}&index=20`);
    const playlists: any[] = data?.data || [];
    const items = playlists.slice(0, limit).map((p: any) => ({
      id: p.id || '',
      title: p.title || '',
      subtitle: p.description || '',
      coverUrl: p.picture_medium || p.picture || '',
      nb_song: p.nb_tracks || 0,
      moduleType: 'playlist',
    }));
    await this.attachCoversToItems(items);
    return items;
  }

  async getSimilarTracks(trackId: number, limit = 12): Promise<DeezerTrack[]> {
    try {
      const trackInfo: any = await this.publicApi(`/track/${trackId}`);
      const artistId = trackInfo?.artist?.id;
      if (!artistId) return [];
      const data = await this.publicApi(`/artist/${artistId}/radio?limit=${limit}`);
      const trackList: any[] = data?.data || [];
      const tracks: DeezerTrack[] = trackList
        .filter(t => t.id !== trackId)
        .slice(0, limit)
        .map((t: any) => ({
          id: t.id,
          title: t.title || '',
          artist: t.artist?.name || '',
          duration: t.duration || 0,
          cover: '',
          coverUrl: t.album?.cover_medium || t.album?.cover || '',
          trackToken: '',
          artistId: t.artist?.id || 0,
        }));
      await this.attachCoversToItems(tracks);
      return tracks;
    } catch {
      return [];
    }
  }

  async getPlaylistTracks(playlistId: number, limit = 100): Promise<DeezerTrack[]> {
    const data = await this.publicApi(`/playlist/${playlistId}/tracks?limit=${limit}`);
    const trackList: any[] = data?.data || [];
    const items = trackList.map((t: any) => ({
      id: t.id,
      title: t.title || '',
      artist: t.artist?.name || '',
      duration: t.duration || 0,
      cover: '',
      coverUrl: t.album?.cover_medium || t.album?.cover || '',
      trackToken: '',
      artistId: t.artist?.id || 0,
    }));
    await this.attachCoversToItems(items);
    return items;
  }

  async getPlaylistInfo(id: number): Promise<any> {
    const data = await this.publicApi(`/playlist/${id}`);
    const info: any = {
      id: data.id,
      title: data.title || '',
      description: data.description || '',
      coverUrl: data.picture_medium || data.picture || '',
      coverXL: data.picture_xl || '',
      nb_tracks: data.nb_tracks || 0,
      fans: data.fans || 0,
      duration: data.duration || 0,
      creator: data.creator?.name || '',
    };
    await this.attachCoverToItem(info);
    if (info.coverXL) {
      const xlUrl = this.coverSize(info.coverXL, '250x250');
      const xlData = await coverDataUrl(xlUrl);
      if (xlData) info.coverXL = xlData;
    }
    return info;
  }

  async getAlbumTracks(albumId: number, limit = 50): Promise<DeezerTrack[]> {
    const data = await this.publicApi(`/album/${albumId}/tracks?limit=${limit}`);
    const trackList: any[] = data?.data || [];
    const items = trackList.map((t: any) => ({
      id: t.id,
      title: t.title || '',
      artist: t.artist?.name || '',
      duration: t.duration || 0,
      cover: '',
      coverUrl:
        t.album?.cover_big || t.album?.cover_medium || t.album?.cover_small || t.album?.cover || '',
      trackToken: '',
      artistId: t.artist?.id || 0,
    }));
    await this.attachCoversToItems(items);
    return items;
  }

  async getAlbumInfo(id: number): Promise<any> {
    const data = await this.publicApi(`/album/${id}`);
    const info: any = {
      id: data.id,
      title: data.title || '',
      coverUrl: data.cover_medium || data.cover || '',
      coverXL: data.cover_xl || '',
      nb_tracks: data.nb_tracks || 0,
      duration: data.duration || 0,
      release_date: data.release_date || '',
      artist: data.artist?.name || '',
      artistId: data.artist?.id || 0,
    };
    await this.attachCoverToItem(info);
    if (info.coverXL) {
      const xlUrl = this.coverSize(info.coverXL, '250x250');
      const xlData = await coverDataUrl(xlUrl);
      if (xlData) info.coverXL = xlData;
    }
    return info;
  }

  async getStreamUrl(trackToken?: string): Promise<string | null> {
    if (!this.licenseToken) await this.init();
    if (!trackToken) return null;
    const res = await fetch('https://media.deezer.com/v1/get_url', {
      method: 'POST',
      headers: { 'User-Agent': USER_AGENT },
      body: JSON.stringify({
        license_token: this.licenseToken,
        media: [{ type: 'FULL', formats: [{ cipher: 'BF_CBC_STRIPE', format: 'MP3_128' }] }],
        track_tokens: [trackToken],
      }),
    });
    if (!res.ok) return null;
    const data: any = await res.json();
    return data?.data?.[0]?.media?.[0]?.sources?.[0]?.url || null;
  }

  async getUserPlaylists(limit = 30): Promise<any[]> {
    if (!this.userId) return [];
    try {
      const data = await this.apiCall('playlist.getUserPlaylists', { nb: limit, start: 0 });
      const items: any[] = data?.data || [];
      const mapped = items.map((p: any) => ({
        id: Number(p.PLAYLIST_ID),
        title: p.TITLE || '',
        coverUrl: p.PICTURE
          ? `https://e-cdns-images.dzcdn.net/images/cover/${p.PICTURE}/500x500.jpg`
          : '',
        nb_song: Number(p.NB_SONG) || 0,
        creator: p.PARENT_USERNAME || this.userName,
      }));
      await this.attachCoversToItems(mapped);
      return mapped;
    } catch {
      return [];
    }
  }

  async getUserAlbums(limit = 30): Promise<any[]> {
    if (!this.userId) return [];
    try {
      const data = await this.apiCall('album.getUserAlbumList', { nb: limit, start: 0 });
      const items: any[] = data?.data || [];
      const mapped = items.map((a: any) => ({
        id: Number(a.ALB_ID),
        title: a.ALB_TITLE || '',
        artist: a.ART_NAME || '',
        artistId: Number(a.ART_ID) || 0,
        coverUrl: a.ALB_PICTURE
          ? `https://e-cdns-images.dzcdn.net/images/cover/${a.ALB_PICTURE}/500x500.jpg`
          : '',
        nb_tracks: a.NB_TRACKS || 0,
      }));
      await this.attachCoversToItems(mapped);
      return mapped;
    } catch {
      return [];
    }
  }

  async getUserArtists(limit = 30): Promise<any[]> {
    if (!this.userId) return [];
    try {
      const data = await this.apiCall('artist.getUserArtistList', { nb: limit, start: 0 });
      const items: any[] = data?.data || [];
      const mapped = items.map((a: any) => ({
        id: Number(a.ART_ID),
        name: a.ART_NAME || '',
        coverUrl: a.ART_PICTURE
          ? `https://e-cdns-images.dzcdn.net/images/artist/${a.ART_PICTURE}/500x500.jpg`
          : '',
        nb_fan: Number(a.NB_FAN) || 0,
      }));
      await this.attachCoversToItems(mapped);
      return mapped;
    } catch {
      return [];
    }
  }

  async getUserFavorites(limit = 30): Promise<DeezerTrack[]> {
    try {
      const data = await this.apiCall('user.getFavoriteTracks', { nb: limit });
      const trackList: any[] = data?.data || [];
      const items = trackList.map((t: any) => {
        const picture = t.ALB_PICTURE || '';
        return {
          id: Number(t.SNG_ID),
          title: t.SNG_TITLE || '',
          artist: t.ART_NAME || '',
          duration: t.DURATION || 0,
          cover: '',
          coverUrl: picture
            ? `https://e-cdns-images.dzcdn.net/images/cover/${picture}/500x500.jpg`
            : '',
          trackToken: t.TRACK_TOKEN || '',
          artistId: Number(t.ART_ID) || 0,
        };
      });
      await this.attachCoversToItems(items);
      return items;
    } catch {
      return [];
    }
  }
}
