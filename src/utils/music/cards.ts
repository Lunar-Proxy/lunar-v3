export function playBtn(): string {
  return '<button class="m-play-btn"><svg data-lucide="play" fill="currentColor"></svg></button>';
}

export function pauseBtn(): string {
  return '<button class="m-play-btn"><svg data-lucide="pause" fill="currentColor"></svg></button>';
}

export function esc(s: string): string {
  const d = document.createElement('div');
  d.textContent = String(s ?? '');
  return d.innerHTML.replace(/"/g, '&quot;');
}

export function proxyImg(url: string): string {
  if (!url || url.startsWith('data:') || url.startsWith('blob:')) return url;
  return '/api/media/img?url=' + encodeURIComponent(url);
}

function jsonAttr(obj: any): string {
  return JSON.stringify(obj).replace(/'/g, '\\u0027');
}

export function trackCard(t: any): string {
  const img = proxyImg(t.cover || t.coverUrl || '');
  const artistName =
    typeof t.artist === 'object' && t.artist ? t.artist.name || '' : t.artist || '';
  const artistId = t.artistId || (typeof t.artist === 'object' && t.artist ? t.artist.id : 0);
  const data = jsonAttr({
    id: t.id,
    name: t.title,
    artist: artistName,
    img: t.cover || t.coverUrl || '',
    coverUrl: t.coverUrl || '',
    artistId,
  });
  const artistAttr = artistId ? ' data-artist-id="' + artistId + '"' : '';
  return (
    '<div class="m-card" data-play=\'' +
    data +
    "'>" +
    '<div class="m-card-img">' +
    (img ? '<img src="' + img + '" alt="" />' : '<div class="m-card-img-placeholder">🎵</div>') +
    playBtn() +
    '<button type="button" class="m-card-heart"><svg data-lucide="heart" width="16" height="16"></svg></button>' +
    '<button type="button" class="m-card-menu"><svg data-lucide="more-horizontal" width="16" height="16"></svg></button>' +
    '</div>' +
    '<div class="m-card-title" title="' +
    esc(t.title || '') +
    '">' +
    esc(t.title || '') +
    '</div>' +
    '<div class="m-card-desc' +
    artistAttr +
    '" title="' +
    esc(artistName) +
    '">' +
    esc(artistName) +
    '</div>' +
    '</div>'
  );
}

export function artistCard(a: any): string {
  const img = proxyImg(a.cover || a.coverUrl || '');
  return (
    '<div class="m-card m-artist-card" data-artist-id="' +
    a.id +
    '">' +
    '<div class="m-card-img m-artist-img"><div class="m-artist-img-wrap">' +
    (img ? '<img src="' + img + '" alt="" />' : '<div class="m-card-img-placeholder">🎵</div>') +
    '</div></div>' +
    '<div class="m-card-title" title="' +
    esc(a.name || '') +
    '">' +
    esc(a.name || '') +
    '</div>' +
    '<div class="m-card-desc">' +
    (a.nb_fan ? a.nb_fan.toLocaleString() + ' fans' : 'Artist') +
    '</div>' +
    '</div>'
  );
}

export function playlistCard(p: any): string {
  const img = proxyImg(p.cover || p.coverUrl || '');
  return (
    '<div class="m-card" data-playlist-id="' +
    p.id +
    '">' +
    '<div class="m-card-img">' +
    (img ? '<img src="' + img + '" alt="" />' : '<div class="m-card-img-placeholder">🎵</div>') +
    playBtn() +
    '</div>' +
    '<div class="m-card-title" title="' +
    esc(p.title || '') +
    '">' +
    esc(p.title || '') +
    '</div>' +
    '<div class="m-card-desc">' +
    (p.nb_song ? p.nb_song + ' songs' : p.subtitle || 'Playlist') +
    '</div>' +
    '</div>'
  );
}

export function albumCard(a: any): string {
  const img = proxyImg(a.cover || a.coverUrl || '');
  const artistName =
    typeof a.artist === 'object' && a.artist ? a.artist.name || '' : a.artist || '';
  const artistId = typeof a.artist === 'object' && a.artist ? a.artist.id : a.artistId || 0;
  const artistAttr = artistId ? ' data-artist-id="' + artistId + '"' : '';
  const meta = [
    a.release_date ? a.release_date.slice(0, 4) : '',
    a.nb_tracks ? a.nb_tracks + ' songs' : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    '<div class="m-card" data-album-id="' +
    a.id +
    '">' +
    '<div class="m-card-img">' +
    (img ? '<img src="' + img + '" alt="" />' : '<div class="m-card-img-placeholder">🎵</div>') +
    '</div>' +
    '<div class="m-card-title" title="' +
    esc(a.title || '') +
    '">' +
    esc(a.title || '') +
    '</div>' +
    '<div class="m-card-desc' +
    artistAttr +
    '" title="' +
    esc(meta || artistName) +
    '">' +
    esc(meta || artistName) +
    '</div>' +
    '</div>'
  );
}

export function sectionHTML(label: string, items: string[]): string {
  return (
    '<div class="m-section">' +
    '<div class="m-section-header">' +
    '<div class="m-section-title">' +
    esc(label) +
    '</div>' +
    '<div class="m-section-link">Show all <svg data-lucide="chevron-right" style="width:14px;height:14px;vertical-align:middle;"></svg></div>' +
    '</div>' +
    '<div class="m-section-row-wrap">' +
    '<div class="m-row">' +
    items.join('') +
    '</div>' +
    '</div>' +
    '</div>'
  );
}

export function skeletonRow(): string {
  let cards = '';
  for (let i = 0; i < 6; i++)
    cards +=
      '<div class="m-card m-skel-card"><div class="m-card-img m-skel-img"><div class="m-skel-play"></div></div><div class="m-skel-line m-skel-line-t"></div><div class="m-skel-line m-skel-line-d"></div></div>';
  return '<div class="m-home-skel">' + cards + '</div>';
}

export function podcastCard(p: any): string {
  const img = proxyImg(p.cover || p.coverUrl || '');
  return (
    '<div class="m-card">' +
    '<div class="m-card-img m-card-img-round">' +
    (img ? '<img src="' + img + '" alt="" />' : '<div class="m-card-img-placeholder">🎙️</div>') +
    playBtn() +
    '</div>' +
    '<div class="m-card-title" title="' +
    esc(p.title || '') +
    '">' +
    esc(p.title || '') +
    '</div>' +
    '<div class="m-card-desc">Podcast</div>' +
    '</div>'
  );
}
