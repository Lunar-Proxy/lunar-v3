import { dbGet, dbSet } from './config/db.js';

interface Song {
  id: number | string;
  name: string;
  artist: string;
  img: string;
  coverUrl: string;
  preview: string;
  duration?: number;
  artistId?: number;
  _auto?: boolean;
}

const fs = document.getElementById('m-fs')!;
const fsBack = document.getElementById('m-fs-back')!;
const audio = new Audio();
audio.volume = 1;
let errorTimer: ReturnType<typeof setTimeout> | null = null;
let lastPlayed: Song[] = [];
let likedSongs: Song[] = [];
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function saveLikedSongs() {
  dbSet('likedSongs', likedSongs).catch(() => {});
}

function isLiked(id: number | string): boolean {
  return likedSongs.some(s => String(s.id) === String(id));
}

function toggleLiked(song: Song) {
  var idx = likedSongs.findIndex(s => String(s.id) === String(song.id));
  if (idx >= 0) likedSongs.splice(idx, 1);
  else likedSongs.push(song);
  saveLikedSongs();
}

function syncCardHearts(root: Element | Document = document) {
  root.querySelectorAll('[data-play]').forEach(function(el) {
    try {
      var s = JSON.parse(el.getAttribute('data-play')!);
      if (isLiked(s.id)) {
        var heart = el.querySelector('.m-card-heart');
        if (heart) heart.classList.add('liked');
      }
    } catch(e) {}
  });
}

function saveState() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const cur = queue[queueIdx];
    dbSet('player', {
      queue: queue.filter((s: any) => !s._auto),
      queueIdx,
      volume: audio.volume,
      shuffled,
      repeated,
      currentSong: cur || null,
      lastPlayed,
      liked,
      playedIds,
    }).catch(() => {});
  }, 300);
}

function showPlayerError(msg: string) {
  const e = ui.error;
  if (!e) return;
  e.textContent = msg;
  e.classList.add('show');
  if (errorTimer) clearTimeout(errorTimer);
  errorTimer = setTimeout(() => e.classList.remove('show'), 4000);
}

function fetchWithTimeout(url: string, opts: RequestInit = {}, ms = 12000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  const signal = opts.signal ? combineSignals(opts.signal, ctrl.signal) : ctrl.signal;
  return fetch(url, { ...opts, signal }).finally(() => clearTimeout(timer));
}
function combineSignals(a: AbortSignal, b: AbortSignal): AbortSignal {
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  a.addEventListener('abort', onAbort);
  b.addEventListener('abort', onAbort);
  if (a.aborted || b.aborted) ctrl.abort();
  return ctrl.signal;
}
function el(id: string): HTMLElement {
  return document.getElementById(id)!;
}
function elSafe(id: string): HTMLElement | null {
  return document.getElementById(id);
}

const ui = {
  artSm: elSafe('m-art-sm'),
  nameSm: elSafe('m-name-sm'),
  artistSm: elSafe('m-artist-sm'),
  likeBtn: elSafe('m-like-btn'),
  timeElapsed: elSafe('m-time-elapsed'),
  timeTotal: elSafe('m-time-total'),
  progressFill: elSafe('m-progress-fill'),
  progressDot: elSafe('m-progress-dot'),
  progressBar: elSafe('m-progress-bar'),
  volFill: elSafe('m-volume-fill'),
  volDot: elSafe('m-volume-dot'),
  volBar: elSafe('m-volume-bar'),
  fsVolFill: elSafe('m-fs-volume-fill'),
  fsVolDot: elSafe('m-fs-volume-dot'),
  fsVolBar: elSafe('m-fs-volume-bar'),
  fsVolWrap: elSafe('m-fs-volume-wrap'),
  searchInput: elSafe('m-search') as HTMLInputElement | null,
  searchResults: elSafe('m-search-results'),
  fsArtImg: elSafe('m-fs-art-img') as HTMLImageElement | null,
  fsArtInner: elSafe('m-fs-art-inner'),
  fsArtBg: elSafe('m-fs-art-bg'),
  fsName: elSafe('m-fs-name'),
  fsArtist: elSafe('m-fs-artist'),
  fsTimeElapsed: elSafe('m-fs-time-elapsed'),
  fsTimeTotal: elSafe('m-fs-time-total'),
  fsProgressFill: elSafe('m-fs-progress-fill'),
  fsProgressDot: elSafe('m-fs-progress-dot'),
  fsProgressBar: elSafe('m-fs-progress-bar'),
  sourceSelect: elSafe('m-source') as HTMLSelectElement | null,
  error: elSafe('m-player-error'),
};

function addArtistClickListener(el: HTMLElement): void {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  el.addEventListener('click', function(e) {
    e.stopPropagation();
    if (!isActive) return;
    const aid = this.getAttribute('data-artist-id');
    if (aid) window.__go('/music/artist/' + aid);
  });
}

let queue: Song[] = [];
let queueIdx = -1;
let liked = false;
let shuffled = false;
let repeated = false;
let playedIds: number[] = [];
let showRemaining = false;

let currentSource = 'deezer';
let isActive = false;

function updateUI() {
  ui.nameSm.textContent = 'Select a song';
  ui.artistSm.textContent = 'No artist';
  ui.fsName.textContent = 'Select a song';
  ui.fsArtist.textContent = 'No artist';
  ui.timeElapsed.textContent = '0:00';
  ui.timeTotal.textContent = '0:00';
  ui.fsTimeElapsed.textContent = '0:00';
  ui.fsTimeTotal.textContent = '0:00';
  ui.progressFill.style.width = '0%';
  ui.progressDot.style.left = '0%';
  ui.fsProgressFill.style.width = '0%';
  ui.fsProgressDot.style.left = '0%';
  ui.progressBar.style.opacity = '0';
  setNoCover();
  resetTitle();
  updatePlayIcon();
}

function fmt(s: number): string {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return m + ':' + String(sec).padStart(2, '0');
}

function extractColors(src: string): Promise<{ gradient: string; isLight: boolean }> {
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 64; canvas.height = 64;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, 64, 64);
      const d = ctx.getImageData(0, 0, 64, 64).data;
      let rS = 0, gS = 0, bS = 0, n = 0;
      let rT = 0, gT = 0, bT = 0, tC = 0;
      let rB = 0, gB = 0, bB = 0, bC = 0;
      for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) {
          const i = (y * 64 + x) * 4;
          rS += d[i]; gS += d[i+1]; bS += d[i+2]; n++;
          if (y < 32) { rT += d[i]; gT += d[i+1]; bT += d[i+2]; tC++; }
          else { rB += d[i]; gB += d[i+1]; bB += d[i+2]; bC++; }
        }
      }
      const ar = Math.round(rS / n), ag = Math.round(gS / n), ab = Math.round(bS / n);
      const tr = Math.round(rT / tC), tg = Math.round(gT / tC), tb = Math.round(bT / tC);
      const br = Math.round(rB / bC), bg2 = Math.round(gB / bC), bb = Math.round(bB / bC);
      const avgLum = (0.299 * ar + 0.587 * ag + 0.114 * ab) / 255;
      const gradient = `linear-gradient(180deg, rgb(${tr},${tg},${tb}) 0%, rgb(${br},${bg2},${bb}) 100%)`;
      resolve({ gradient, isLight: avgLum > 0.55 });
    };
    img.onerror = () => resolve({ gradient: 'var(--color-bg-default)', isLight: false });
    img.src = src;
  });
}

let _blobUrl = '';
let _pendingUrl = '';

function setCover(imgSrc: string) {
  _pendingUrl = imgSrc;
  if (_blobUrl) { URL.revokeObjectURL(_blobUrl); _blobUrl = ''; }
  const url = imgSrc.startsWith('data:') ? imgSrc : `/cover?url=${encodeURIComponent(imgSrc)}`;
  fetch(url)
    .then(r => { if (!r.ok) throw Error(); return r.blob(); })
    .then(blob => {
      if (imgSrc !== _pendingUrl) return;
      _blobUrl = URL.createObjectURL(blob);
      ui.artSm.innerHTML = `<img src="${_blobUrl}" alt="" style="object-fit:cover;border-radius:4px;" />`;
      ui.fsArtImg.src = _blobUrl;
      ui.fsArtImg.style.display = 'block';
      ui.fsArtInner.style.display = 'none';
      ui.fsArtBg.style.backgroundImage = `url(${_blobUrl})`;
      fs.classList.add('has-bg');
      fs.classList.remove('needs-darken');
      extractColors(_blobUrl).then(({ gradient, isLight }) => {
        fs.style.background = gradient;
        if (isLight) fs.classList.add('needs-darken');
      });
    })
    .catch(() => { if (imgSrc === _pendingUrl) setNoCover(); });
}

function setNoCover() {
  _pendingUrl = '';
  ui.artSm.innerHTML = '🎵';
  ui.fsArtImg.style.display = 'none';
  ui.fsArtInner.style.display = 'flex';
  fs.classList.remove('has-bg');
  fs.style.background = '';
}

async function loadFullCover(url: string): Promise<string> {
  try {
    if (url.startsWith('data:') || url.startsWith('blob:')) return url;
    const res = await fetchWithTimeout(`/cover?url=${encodeURIComponent(url)}`);
    return res.ok ? url : '';
  } catch (e) {
    console.error('loadFullCover error:', e?.name === 'AbortError' ? 'Timed out' : e);
    return '';
  }
}

function syncPlayBtns() {
  var cur = queue[queueIdx];
  var curId = cur ? String(cur.id) : null;
  document.querySelectorAll('.m-play-btn').forEach(function(btn) {
    var card = btn.closest('[data-play]');
    if (!card) return;
    try {
      var s = JSON.parse(card.getAttribute('data-play')!);
      var isPlaying = String(s.id) === curId && isActive;
      btn.innerHTML = isPlaying ? '<svg data-lucide="pause" fill="currentColor"></svg>' : '<svg data-lucide="play" fill="currentColor"></svg>';
    } catch(e) {}
  });
  if ((window as any).lucide) (window as any).lucide.createIcons({ icons: (window as any).lucide.icons });
}

function setFavicon(url?: string) {
  let link = document.querySelector('link[rel="icon"]') as HTMLLinkElement;
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  link.href = (url ? proxyImg(url) : null) || '/favicon.svg';
}

function resetTitle() {
  document.title = 'Music';
  setFavicon();
}

async function playSong(song: Song) {
  song.artist = typeof song.artist === 'object' && song.artist ? (song.artist.name || '') : String(song.artist || '');
  document.title = song.name + ' · ' + song.artist + ' — Music';
  if (song.img) setFavicon(song.img);
  liked = isLiked(song.id);
  ui.likeBtn.classList.toggle('liked', liked);
  const playUrl = `/api/${currentSource}/play?id=${encodeURIComponent(String(song.id))}`;
  audio.pause();
  renderQueue();
  ui.nameSm!.textContent = song.name;
  ui.artistSm!.textContent = song.artist;
  if (song.artistId) { ui.artistSm!.setAttribute('data-artist-id', String(song.artistId)); addArtistClickListener(ui.artistSm!); }
  else ui.artistSm!.removeAttribute('data-artist-id');
  ui.fsName!.textContent = song.name;
  ui.fsArtist!.textContent = song.artist;
  if (song.artistId) { ui.fsArtist!.setAttribute('data-artist-id', String(song.artistId)); addArtistClickListener(ui.fsArtist!); }
  else ui.fsArtist!.removeAttribute('data-artist-id');
  if (song.img) { setCover(song.img); } else { setNoCover(); }
  loadLyrics(song.name, song.artist as string);
  showLoading(true);
  ui.progressBar.style.opacity = '1';
  ui.timeElapsed.textContent = '0:00';
  ui.timeTotal.textContent = '0:00';
  ui.fsTimeElapsed.textContent = '0:00';
  ui.fsTimeTotal.textContent = '0:00';
  ui.progressFill.style.width = '0%';
  ui.progressDot.style.left = '0%';
  ui.fsProgressFill.style.width = '0%';
  ui.fsProgressDot.style.left = '0%';
  try {
    const res = await fetchWithTimeout(playUrl);
    if (!res.ok) { showLoading(false); showPlayerError('Failed to load audio'); audio.src = ''; resetTitle(); updateUI(); renderQueue(); return; }
    const blob = await res.blob();
    audio.src = URL.createObjectURL(blob);
    await audio.play();
    isActive = true;
  } catch (e: any) {
    showLoading(false);
    showPlayerError(e.message || 'Playback error');
    isActive = false; audio.src = ''; resetTitle(); updateUI(); renderQueue();
    return;
  }
  if (song.coverUrl && song.coverUrl !== song.img) {
    loadFullCover(song.coverUrl).then(full => {
      if (full) setCover(full);
    });
  }
  loadSuggestions(song.id);
  lastPlayed = lastPlayed.filter(s => s.id !== song.id).slice(-49);
  lastPlayed.push(song);
  saveState();
  syncPlayBtns();
}

function togglePlay() {
  if (!audio.src) {
    var cur = queue[queueIdx];
    if (cur) { playSong(cur); }
    return;
  }
  if (audio.paused) {
    isActive = true;
    audio.play().catch(e => console.error('Audio play fail:', e));
  } else {
    isActive = false;
    audio.pause();
  }
  syncPlayBtns();
}

function showLoading(on: boolean) {
  (document.querySelector('.m-ico-play') as HTMLElement).style.display = on ? 'none' : '';
  (document.querySelector('.m-ico-pause') as HTMLElement).style.display = 'none';
  (document.querySelector('.m-ico-load') as HTMLElement).style.display = on ? '' : 'none';
  (document.querySelector('.m-ico-fs-play') as HTMLElement).style.display = on ? 'none' : '';
  (document.querySelector('.m-ico-fs-pause') as HTMLElement).style.display = 'none';
  (document.querySelector('.m-ico-fs-load') as HTMLElement).style.display = on ? '' : 'none';
}

function updatePlayIcon() {
  const showPlay = audio.paused || !audio.src;
  const showPause = !showPlay;
  (document.querySelector('.m-ico-play') as HTMLElement).style.display = showPlay ? '' : 'none';
  (document.querySelector('.m-ico-pause') as HTMLElement).style.display = showPause ? '' : 'none';
  (document.querySelector('.m-ico-load') as HTMLElement).style.display = 'none';
  (document.querySelector('.m-ico-fs-play') as HTMLElement).style.display = showPlay ? '' : 'none';
  (document.querySelector('.m-ico-fs-pause') as HTMLElement).style.display = showPause ? '' : 'none';
  (document.querySelector('.m-ico-fs-load') as HTMLElement).style.display = 'none';
}

function playNext() {
  if (!queue.length) return;
  let next: number;
  if (shuffled && queue.length > 1) {
    do { next = Math.floor(Math.random() * queue.length); } while (next === queueIdx);
    queueIdx = next;
  } else {
    if (queueIdx + 1 >= queue.length) {
      if (repeated) queueIdx = 0;
      else { audio.pause(); updatePlayIcon(); return; }
    } else {
      queueIdx++;
    }
  }
  playSong(queue[queueIdx]);
  renderQueue();
}

function playPrev() {
  if (!queue.length) return;
  if (audio.currentTime > 3) {
    audio.currentTime = 0;
    return;
  }
  queueIdx = (queueIdx - 1 + queue.length) % queue.length;
  playSong(queue[queueIdx]);
  renderQueue();
}

let isDragging = false;
let rafRunning = false;

function updateProgress() {
  try {
    if (isDragging) return;
    const dur = audio.duration;
    if (!dur || !isFinite(dur)) return;
    const cur = audio.currentTime;
    const pct = (cur / dur) * 100;
    ui.progressFill.style.width = pct + '%';
    ui.progressDot.style.left = pct + '%';
    ui.fsProgressFill.style.width = pct + '%';
    ui.fsProgressDot.style.left = pct + '%';
    ui.timeElapsed.textContent = fmt(cur);
    ui.timeTotal.textContent = (showRemaining ? '-' : '') + fmt(showRemaining ? dur - cur : dur);
    ui.fsTimeElapsed.textContent = fmt(cur);
    ui.fsTimeTotal.textContent = (showRemaining ? '-' : '') + fmt(showRemaining ? dur - cur : dur);
  } catch {
    return;
  }
}

function setVolume(v: number) {
  audio.volume = Math.max(0, Math.min(1, v));
  if (audio.volume > 0) audio.dataset.prevVol = String(audio.volume);
  saveState();
  const pct = audio.volume * 100;
  ui.volFill.style.width = pct + '%';
  ui.volDot.style.left = pct + '%';
  ui.fsVolFill.style.width = pct + '%';
  ui.fsVolDot.style.left = pct + '%';
  const showV2 = audio.volume >= 0.5;
  const showV1 = audio.volume > 0 && audio.volume < 0.5;
  const showVx = audio.volume === 0;
  const set = (sel: string, on: boolean) => {
    const target = document.querySelector(sel) as HTMLElement | null;
    if (target) target.style.display = on ? '' : 'none';
  };
  set('.m-ico-v2', showV2);
  set('.m-ico-v1', showV1);
  set('.m-ico-vx', showVx);
  set('.m-ico-fs-v2', showV2);
  set('.m-ico-fs-v1', showV1);
  set('.m-ico-fs-vx', showVx);
}

function setupDrag(barId: string, cb: (pct: number) => void) {
  const bar = document.getElementById(barId)!;
  let dragging = false;
  let dragTimer: ReturnType<typeof setTimeout> | null = null;
  const calc = (e: MouseEvent | Touch) => Math.max(0, Math.min(1, (e.clientX - bar.getBoundingClientRect().left) / bar.getBoundingClientRect().width));
  const endDrag = () => {
    dragging = false; isDragging = false; bar.classList.remove('dragging');
    if (dragTimer) { clearTimeout(dragTimer); dragTimer = null; }
  };
  const startDrag = (e: MouseEvent | TouchEvent) => {
    e.preventDefault();
    const p = 'touches' in e ? e.touches[0] : e;
    dragging = true; isDragging = true; bar.classList.add('dragging');
    cb(calc(p));
    if (dragTimer) clearTimeout(dragTimer);
    dragTimer = setTimeout(endDrag, 3000);
  };
  const onMove = (e: MouseEvent | TouchEvent) => {
    if (!dragging) return;
    e.preventDefault();
    cb(calc('touches' in e ? (e as TouchEvent).touches[0] : (e as MouseEvent)));
    if (dragTimer) { clearTimeout(dragTimer); dragTimer = setTimeout(endDrag, 3000); }
  };
  bar.addEventListener('mousedown', startDrag);
  bar.addEventListener('touchstart', startDrag, { passive: false });
  document.addEventListener('mousemove', onMove);
  document.addEventListener('touchmove', onMove, { passive: false });
  document.addEventListener('mouseup', endDrag);
  document.addEventListener('touchend', endDrag);
  document.addEventListener('pointerup', endDrag);
}

import { esc, proxyImg, playBtn, trackCard, artistCard, albumCard, playlistCard, podcastCard, skeletonRow } from './music/cards.js';

async function loadHome(): Promise<void> {
  const container = document.getElementById('m-home');
  if (!container) return;
  container.innerHTML = skeletonRow() + skeletonRow() + skeletonRow();
  try {
    const res = await fetchWithTimeout(`/api/${currentSource}/home`);
    if (!res.ok) throw new Error('Failed');
    const data = await res.json();
    renderHome(data);
    if ((window as any).lucide) (window as any).lucide.createIcons({ icons: (window as any).lucide.icons });
    syncCardHearts();
  } catch (e: any) {
    console.error('loadHome error:', e?.name === 'AbortError' ? 'Timed out' : e);
    container.innerHTML = '<div class="m-home-loading">' + (e?.name === 'AbortError' ? 'Timed out loading. Try again.' : 'Failed to load. Try again later.') + '</div>';
  }
}

function renderHome(data: any): void {
  const container = document.getElementById('m-home');
  if (!container) return;
  let html = '';
  function addSection(label: string, items: any[], fn: (item: any) => string, fetch?: any) {
    if (!items?.length) return;
    const key = label.replace(/\s+/g, '-').toLowerCase();
    let si = '';
    if (fetch && fetch.type) {
      si = 'type=' + encodeURIComponent(fetch.type);
      if (fetch.query) si += '&query=' + encodeURIComponent(fetch.query);
      if (fetch.genreId) si += '&genreId=' + encodeURIComponent(String(fetch.genreId));
    }
    html += '<div class="m-section" data-section="' + key + '"' + (si ? ' data-si="' + si + '"' : '') + '>' +
      '<div class="m-section-header">' +
      '<div class="m-section-title">' + esc(label) + '</div>' +
      '<div class="m-section-link">Show all <svg data-lucide="chevron-right" style="width:14px;height:14px;vertical-align:middle;"></svg></div>' +
      '</div>' +
      '<div class="m-section-row-wrap">' +
      '<div class="m-row">' + items.map(fn).join('') + '</div>' +
      '</div>' +
      '</div>';
  }
  const f = data._fetch || {};
  addSection('Trending', data.trending, trackCard, f.trending);
  addSection('Top Tracks', data.topTracks, trackCard, f.topTracks);
  addSection('Rising Albums', data.rising, albumCard, f.rising);
  addSection('Top Artists', data.topArtists, artistCard, f.topArtists);
  if (data.moods?.length) {
    data.moods.forEach((m: any) => {
      if (m.tracks?.length) addSection(m.name, m.tracks, trackCard, m._fetch);
    });
  }
  addSection('New Releases', data.newReleases, albumCard, f.newReleases);
  addSection('Top Albums', data.topAlbums, albumCard, f.topAlbums);
  addSection('Top Charts', data.charts, playlistCard, f.charts);
  addSection('Made For You', data.editorial, playlistCard, f.editorial);
  addSection('Podcasts', data.podcasts, podcastCard, f.podcasts);
  if (data.genreSections?.length) {
    data.genreSections.forEach((gs: any) => {
      if (gs.tracks?.length) addSection(gs.name, gs.tracks, trackCard, gs._fetch);
    });
  }
  container.innerHTML = html || '<div class="m-home-loading">No content available.</div>';
  attachHomeCardListeners();
}

function attachHomeCardListeners(): void {
  document.querySelectorAll('[data-play]').forEach(card => {
    if (card.dataset.bound) return;
    card.dataset.bound = '1';
    card.addEventListener('click', async (e) => {
      if ((e.target as HTMLElement).closest('.m-card-heart, .m-card-menu, .m-play-btn')) return;
      try {
        const s = JSON.parse(card.getAttribute('data-play')!);
        queue.push(s);
        queueIdx = queue.length - 1;
        playSong(s);
        renderQueue();
      } catch (e) {
        console.error('data-play error:', e);
      }
    });
  });
  document.querySelectorAll('.m-card-desc[data-artist-id]').forEach(el => {
    if (el.dataset.bound) return;
    el.dataset.bound = '1';
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const aid = el.getAttribute('data-artist-id');
      if (aid) window.__go(`/music/artist/${aid}`);
    });
  });
  document.querySelectorAll('[data-artist-id]').forEach(card => {
    if (card.dataset.bound) return;
    card.dataset.bound = '1';
    card.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.m-card-heart, .m-card-menu')) return;
      const aid = card.getAttribute('data-artist-id');
      if (aid) window.__go(`/music/artist/${aid}`);
    });
  });
  document.querySelectorAll('[data-playlist-id]').forEach(card => {
    if (card.dataset.bound) return;
    card.dataset.bound = '1';
    card.addEventListener('click', () => {
      const pid = card.getAttribute('data-playlist-id');
      if (pid) window.__go(`/music/playlist/${pid}`);
    });
  });
  document.querySelectorAll('[data-album-id]').forEach(card => {
    if (card.dataset.bound) return;
    card.dataset.bound = '1';
    card.addEventListener('click', () => {
      const aid = card.getAttribute('data-album-id');
      if (aid) window.__go(`/music/album/${aid}`);
    });
  });
  document.querySelectorAll('.m-card-heart').forEach(btn => {
    if (btn.dataset.bound) return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      btn.classList.toggle('liked');
      var card = btn.closest('[data-play]');
      if (card) { try { var s = JSON.parse(card.getAttribute('data-play')!); toggleLiked(s); var cur = queue[queueIdx]; if (cur && String(cur.id) === String(s.id)) { liked = isLiked(s.id); ui.likeBtn.classList.toggle('liked', liked); } } catch(e) {} }
    });
  });
  document.querySelectorAll('.m-card-menu').forEach(btn => {
    if (btn.dataset.bound) return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
        const card = (btn as HTMLElement).closest('[data-play], [data-artist-id], [data-playlist-id], [data-album-id]');
        if (card) showContextMenu(e, card);
    });
  });
  document.querySelectorAll('.m-section-link').forEach(link => {
    if (link.dataset.bound) return;
    link.dataset.bound = '1';
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const section = (link as HTMLElement).closest('.m-section');
      if (!section) return;
      const titleEl = section.querySelector('.m-section-title');
      const raw = (section as HTMLElement).dataset.si;
      openShowAll(titleEl?.textContent || '', raw || null);
    });
  });
  document.querySelectorAll('.m-section-title').forEach(title => {
    if (title.dataset.bound) return;
    title.dataset.bound = '1';
    title.addEventListener('click', () => {
      const section = (title as HTMLElement).closest('.m-section');
      if (!section) return;
      openShowAll(title.textContent || '', section.dataset.si || null);
    });
  });
}

function cardForItem(item: any): string {
  if (item.name) return artistCard(item);
  if (item.nb_song != null) return playlistCard(item);
  if (item.subtitle || (!item.artist && item.nb_episode)) return podcastCard(item);
  if (item.nb_tracks || !item.artist) return albumCard(item);
  return trackCard(item);
}

function openShowAll(title: string, fetchParams?: any): void {
  const overlay = document.getElementById('m-showall')!;
  const grid = document.getElementById('m-showall-grid')!;
  document.getElementById('m-showall-title')!.textContent = title;
  grid.innerHTML = '<div style="padding:40px;text-align:center;color:var(--color-text-muted);font-size:14px;">Loading...</div>';
  overlay.classList.add('open');
  history.pushState({ _showall: true }, '');
  grid.scrollTop = 0;

  const doRender = (items: any[]) => {
    if (!items?.length) { grid.innerHTML = '<div style="padding:40px;text-align:center;color:var(--color-text-muted);font-size:14px;">No items found.</div>'; return; }
    grid.innerHTML = items.map(cardForItem).join('');
    grid.querySelectorAll('[data-play]').forEach((card) => {
      if (card.dataset.bound) return;
      card.dataset.bound = '1';
      card.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('.m-play-btn')) return;
        try {
          const s = JSON.parse(card.getAttribute('data-play')!);
          queue.push(s);
          queueIdx = queue.length - 1;
          playSong(s);
          renderQueue();
        } catch (e) { console.error(e); }
      });
    });
    grid.querySelectorAll('.m-card-desc[data-artist-id]').forEach((el) => {
      if (el.dataset.bound) return;
      el.dataset.bound = '1';
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const aid = el.getAttribute('data-artist-id');
        if (aid) window.__go('/music/artist/' + aid);
      });
    });
    grid.querySelectorAll('[data-artist-id]').forEach((card) => {
      if (card.dataset.bound) return;
      card.dataset.bound = '1';
      card.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('.m-card-desc')) return;
        const aid = card.getAttribute('data-artist-id');
        if (aid) window.__go('/music/artist/' + aid);
      });
    });
    grid.querySelectorAll('[data-playlist-id]').forEach((card) => {
      if (card.dataset.bound) return;
      card.dataset.bound = '1';
      card.addEventListener('click', () => {
        const pid = card.getAttribute('data-playlist-id');
        if (pid) window.__go('/music/playlist/' + pid);
      });
    });
    grid.querySelectorAll('[data-album-id]').forEach((card) => {
      if (card.dataset.bound) return;
      card.dataset.bound = '1';
      card.addEventListener('click', () => {
        const aid = card.getAttribute('data-album-id');
        if (aid) window.__go('/music/album/' + aid);
      });
    });
    grid.querySelectorAll('.m-card-heart').forEach((btn) => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        btn.classList.toggle('liked');
        var card = btn.closest('[data-play]');
        if (card) { try { var s = JSON.parse(card.getAttribute('data-play')!); toggleLiked(s); var cur = queue[queueIdx]; if (cur && String(cur.id) === String(s.id)) { liked = isLiked(s.id); ui.likeBtn.classList.toggle('liked', liked); } } catch(e) {} }
      });
    });
    grid.querySelectorAll('.m-card-menu').forEach((btn) => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const card = (btn as HTMLElement).closest('[data-play], [data-artist-id], [data-playlist-id], [data-album-id]');
        if (card) showContextMenu(e as MouseEvent, card);
      });
    });
    if ((window as any).lucide) (window as any).lucide.createIcons({ icons: (window as any).lucide.icons }, grid);
    syncCardHearts(grid);
  };

  if (fetchParams && typeof fetchParams === 'string') {
    fetchWithTimeout('/api/deezer/section-items?' + fetchParams).then(r => r.json()).then(items => {
      doRender(items);
    }).catch((e) => {
      console.error('section-items error:', e?.name === 'AbortError' ? 'Timed out' : e);
      grid.innerHTML = '<div style="padding:40px;text-align:center;color:var(--color-text-muted);font-size:14px;">' + (e?.name === 'AbortError' ? 'Timed out. Try again.' : 'Failed to load. Try again.') + '</div>';
    });
  } else {
    grid.innerHTML = '<div style="padding:40px;text-align:center;color:var(--color-text-muted);font-size:14px;">No items available.</div>';
  }
}

function closeShowAll() {
  const overlay = document.getElementById('m-showall');
  if (overlay) overlay.classList.remove('open');
}

(window as any).openShowAll = openShowAll;
(window as any).closeShowAll = closeShowAll;

document.getElementById('m-showall-back')?.addEventListener('click', closeShowAll);

window.addEventListener('popstate', () => {
  const overlay = document.getElementById('m-showall');
  if (overlay?.classList.contains('open')) closeShowAll();
});

let contextCard: Element | null = null;

function showContextMenu(e: MouseEvent, card: Element) {
  e.preventDefault();
  contextCard = card;
  const menu = document.getElementById('m-context-menu')!;
  let items = '';
  if (card.hasAttribute('data-play')) {
    var s = null;
    try { s = JSON.parse(card.getAttribute('data-play')!); } catch(e) {}
    var inQueue = s ? queue.some(function(q) { return String(q.id) === String(s.id); }) : false;
    var isLikedSong = s ? likedSongs.some(function(l) { return String(l.id) === String(s.id); }) : false;
    items = '<div class="m-context-item" data-cm="play"><svg data-lucide="play"></svg>Play</div>' +
      '<div class="m-context-item" data-cm="queue"><svg data-lucide="' + (inQueue ? 'list-x' : 'list-plus') + '"></svg>' + (inQueue ? 'Remove from queue' : 'Add to queue') + '</div>' +
      '<div class="m-context-divider"></div>' +
      '<div class="m-context-item" data-cm="like"><svg data-lucide="' + (isLikedSong ? 'heart' : 'heart') + '" style="' + (isLikedSong ? 'fill:var(--color-iris);color:var(--color-iris)' : '') + '"></svg>' + (isLikedSong ? 'Unlike' : 'Like') + '</div>' +
      '<div class="m-context-divider"></div>' +
      '<div class="m-context-item" data-cm="artist"><svg data-lucide="user"></svg>Go to artist</div>';
  } else if (card.hasAttribute('data-artist-id')) {
    items = '<div class="m-context-item" data-cm="artist-open"><svg data-lucide="user"></svg>View artist</div>';
  } else if (card.hasAttribute('data-playlist-id')) {
    items = '<div class="m-context-item" data-cm="playlist-open"><svg data-lucide="list"></svg>View playlist</div>';
  } else if (card.hasAttribute('data-album-id')) {
    items = '<div class="m-context-item" data-cm="album-open"><svg data-lucide="album"></svg>View album</div>';
  } else {
    items = '<div class="m-context-item" data-cm="play"><svg data-lucide="play"></svg>Play</div>';
  }
  menu.innerHTML = items;
  menu.classList.add('show');
  requestAnimationFrame(() => {
    const mw = menu.offsetWidth;
    const mh = menu.offsetHeight;
    const mx = Math.max(12, Math.min(e.clientX, window.innerWidth - mw - 12));
    const my = Math.max(12, Math.min(e.clientY, window.innerHeight - mh - 12));
    menu.style.left = mx + 'px';
    menu.style.top = my + 'px';
  });
  if ((window as any).lucide) (window as any).lucide.createIcons({ icons: (window as any).lucide.icons }, menu);
}

document.addEventListener('click', (e) => {
  const menu = document.getElementById('m-context-menu');
  if (!menu || !menu.classList.contains('show')) return;
  if ((menu as any)._trackData) {
    if (!(e.target as HTMLElement).closest('#m-context-menu')) { menu.classList.remove('show'); delete (menu as any)._trackBtn; }
    return;
  }
  const item = (e.target as HTMLElement).closest('[data-cm]');
  if (!item) { menu.classList.remove('show'); delete (menu as any)._trackBtn; return; }
  e.stopPropagation();
  const action = (item as HTMLElement).dataset.cm;
  const c = contextCard;
  menu.classList.remove('show'); delete (menu as any)._trackBtn;
  if (!c) return;
  if (action === 'play' && c.hasAttribute('data-play')) {
    c.dispatchEvent(new Event('click'));
  } else if (action === 'queue' && c.hasAttribute('data-play')) {
    try {
      const s = JSON.parse(c.getAttribute('data-play')!);
      const idx = queue.findIndex(q => String(q.id) === String(s.id));
      if (idx !== -1) {
        queue.splice(idx, 1);
        if (idx <= queueIdx) queueIdx--;
      } else {
        queue.push(s);
      }
      saveState();
      renderQueue();
    } catch {}
  } else if (action === 'like') {
    const heart = c.querySelector('.m-card-heart');
    if (heart) heart.classList.toggle('liked');
    if (c.hasAttribute('data-play')) {
      try { var s = JSON.parse(c.getAttribute('data-play')!); toggleLiked(s); } catch(e) {}
    }
  } else if (action === 'artist' && c.hasAttribute('data-play')) {
    try {
      const s = JSON.parse(c.getAttribute('data-play')!);
      const aid = s.artistId || c.getAttribute('data-artist-id');
      if (aid) window.__go('/music/artist/' + aid);
    } catch {}
  } else if (action === 'artist-open') {
    const aid = c.getAttribute('data-artist-id');
    if (aid) window.__go('/music/artist/' + aid);
  } else if (action === 'playlist-open') {
    const pid = c.getAttribute('data-playlist-id');
    if (pid) window.__go('/music/playlist/' + pid);
  } else if (action === 'album-open') {
    const aid = c.getAttribute('data-album-id');
    if (aid) window.__go('/music/album/' + aid);
  }
});

document.addEventListener('contextmenu', (e) => {
  const card = (e.target as HTMLElement).closest('[data-play], [data-artist-id], [data-playlist-id], [data-album-id]');
  if (card) { showContextMenu(e, card); return; }
  document.getElementById('m-context-menu')?.classList.remove('show');
});

async function initPlayer() {
  likedSongs = (await dbGet<Song[]>('likedSongs')) || [];
  const saved = await dbGet<any>('player');
  if (saved) {
    queue = (saved.queue || []).map(function(q) {
      if (typeof q.artist === 'object') q.artist = q.artist.name || '';
      return q;
    });
    queueIdx = saved.queueIdx ?? -1;
    shuffled = saved.shuffled || false;
    repeated = saved.repeated || false;
    lastPlayed = saved.lastPlayed || [];
    playedIds = saved.playedIds || [];
    liked = saved.currentSong ? isLiked(saved.currentSong.id) : false;
    setVolume(saved.volume ?? 1);
    if (saved.currentSong) {
      const s = saved.currentSong;
      s.artist = typeof s.artist === 'object' && s.artist ? (s.artist.name || '') : String(s.artist || '');
      queue = saved.queue || [];
      queueIdx = saved.queueIdx ?? -1;
      isActive = true;
      document.title = s.name + ' · ' + s.artist + ' — Music';
      if (s.img) setFavicon(s.img);
      ui.nameSm!.textContent = s.name;
      ui.artistSm!.textContent = s.artist;
      if ((s as any).artistId) { ui.artistSm!.setAttribute('data-artist-id', String((s as any).artistId)); addArtistClickListener(ui.artistSm!); }
      ui.fsName!.textContent = s.name;
      ui.fsArtist!.textContent = s.artist;
      if ((s as any).artistId) { ui.fsArtist!.setAttribute('data-artist-id', String((s as any).artistId)); addArtistClickListener(ui.fsArtist!); }
      if (s.img) { setCover(s.img); } else { setNoCover(); }
      ui.likeBtn.classList.toggle('liked', liked);
      ui.progressBar!.style.opacity = '1';
      ui.timeElapsed!.textContent = '0:00';
      ui.timeTotal!.textContent = '0:00';
      ui.fsTimeElapsed!.textContent = '0:00';
      ui.fsTimeTotal!.textContent = '0:00';
      ui.progressFill!.style.width = '0%';
      ui.progressDot!.style.left = '0%';
      ui.fsProgressFill!.style.width = '0%';
      ui.fsProgressDot!.style.left = '0%';
      renderQueue();
      loadSuggestions(s.id);
    } else {
      setVolume(1);
    }
    if (shuffled) {
      el('m-shuffle')?.classList.toggle('on', true);
      el('m-fs-shuffle')?.classList.toggle('on', true);
    }
    if (repeated) {
      el('m-repeat')?.classList.toggle('on', true);
      el('m-fs-repeat')?.classList.toggle('on', true);
    }
  } else {
    setVolume(1);
  }
}

if (document.getElementById('m-home')) loadHome();
initPlayer();

ui.sourceSelect?.addEventListener('change', () => {
  currentSource = ui.sourceSelect.value;
  if (ui.searchInput) ui.searchInput.value = '';
  if (ui.searchResults) ui.searchResults.style.display = 'none';
});

ui.searchInput?.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (ui.searchResults) ui.searchResults.style.display = 'none'; ui.searchInput?.blur(); }
  if (e.key === 'Enter') {
    const q = ui.searchInput.value.trim();
    if (q) { ui.searchResults.style.display = 'none'; ui.searchInput.blur(); window.__go('/music/search?q=' + encodeURIComponent(q)); }
  }
});
document.addEventListener('click', e => {
  if (!(e.target as HTMLElement).closest('.m-search-wrap') && ui.searchResults) ui.searchResults.style.display = 'none';
});
document.addEventListener('click', function(e) {
  var btn = e.target.closest('.m-play-btn');
  if (!btn) return;
  var card = btn.closest('[data-play]');
  if (!card) return;
  e.stopPropagation();
  try {
    var s = JSON.parse(card.getAttribute('data-play')!);
    var cur = queue[queueIdx];
    if (cur && String(cur.id) === String(s.id)) { togglePlay(); }
    else if (s) { queue.push(s); queueIdx = queue.length - 1; playSong(s); renderQueue(); saveState(); }
  } catch(e) {}
}, true);

el('m-player-controls').addEventListener('click', e => {
  const svg = (e.target as HTMLElement).closest('svg');
  if (!svg) return;
  e.stopPropagation();
  if (svg.id === 'm-shuffle') { shuffled = !shuffled; svg.classList.toggle('on', shuffled); el('m-fs-shuffle').classList.toggle('on', shuffled); saveState(); }
  else if (svg.id === 'm-repeat') { repeated = !repeated; svg.classList.toggle('on', repeated); el('m-fs-repeat').classList.toggle('on', repeated); saveState(); }
  else if (svg.id === 'm-skip-back') playPrev();
  else if (svg.id === 'm-skip-fwd') playNext();
});

el('m-fs-controls').addEventListener('click', e => {
  const svg = (e.target as HTMLElement).closest('svg');
  if (!svg) return;
  e.stopPropagation();
  if (svg.id === 'm-fs-shuffle') { shuffled = !shuffled; el('m-shuffle').classList.toggle('on', shuffled); svg.classList.toggle('on', shuffled); saveState(); }
  else if (svg.id === 'm-fs-repeat') { repeated = !repeated; el('m-repeat').classList.toggle('on', repeated); svg.classList.toggle('on', repeated); saveState(); }
  else if (svg.id === 'm-fs-skip-back') playPrev();
  else if (svg.id === 'm-fs-skip-fwd') playNext();
});

document.querySelectorAll('.m-pb-play, .m-fs-play').forEach(btn => {
  btn.addEventListener('click', e => { e.stopPropagation(); togglePlay(); });
});

ui.likeBtn.addEventListener('click', e => {
  e.stopPropagation();
  liked = !liked;
  ui.likeBtn.classList.toggle('liked', liked);
  var cur = queue[queueIdx];
  if (cur) { toggleLiked(cur); }
  syncCardHearts();
});
ui.timeElapsed.addEventListener('click', e => { e.stopPropagation(); showRemaining = !showRemaining; updateProgress(); });
ui.timeTotal.addEventListener('click', e => { e.stopPropagation(); showRemaining = !showRemaining; updateProgress(); });

el('m-player-right').addEventListener('click', e => {
  const target = e.target as HTMLElement;
  const btn = target.closest('#m-queue-btn') as HTMLElement | null;
  if (btn) {
    e.stopPropagation();
    const panel = document.getElementById('m-queue-panel')!;
    panel.classList.toggle('open');
    btn.classList.toggle('on', panel.classList.contains('open'));
    if (panel.classList.contains('open')) renderQueue();
    return;
  }
  const svg = target.closest('svg');
  if (!svg) return;
  e.stopPropagation();
  if (svg.id === 'm-fs-toggle') { openFs(); }
});

el('m-volume-wrap').addEventListener('click', e => {
  const svg = (e.target as HTMLElement).closest('svg');
  if (!svg) return;
  if (audio.volume > 0) { audio.dataset.prevVol = String(audio.volume); setVolume(0); }
  else { setVolume(parseFloat(audio.dataset.prevVol || '1')); }
});
ui.fsVolWrap.addEventListener('click', e => {
  const svg = (e.target as HTMLElement).closest('svg');
  if (!svg) return;
  if (audio.volume > 0) { audio.dataset.prevVol = String(audio.volume); setVolume(0); }
  else { setVolume(parseFloat(audio.dataset.prevVol || '1')); }
});

fsBack.addEventListener('click', () => closeFs());

function openFs() {
  if (ui.fsArtImg.src && ui.fsArtImg.style.display !== 'none') fs.classList.add('has-bg');
  fs.classList.add('open');
  document.body.style.overflow = 'hidden';
  document.getElementById('m-nav-btns')?.classList.add('fs-open');
  // Restore lyrics scroll position
  if (lrcIdx >= 0) requestAnimationFrame(() => scrollToLine(lrcIdx));
}
function closeFs() {
  fs.classList.remove('open');
  document.body.style.overflow = '';
  document.getElementById('m-nav-btns')?.classList.remove('fs-open');
}

audio.addEventListener('error', () => showPlayerError('Playback error — try a different track'));
audio.addEventListener('loadedmetadata', () => {
  const dur = audio.duration;
  if (dur && isFinite(dur)) {
    ui.timeTotal.textContent = (showRemaining ? '-' : '') + fmt(dur);
    ui.fsTimeTotal.textContent = (showRemaining ? '-' : '') + fmt(dur);
  }
});
audio.addEventListener('canplay', function() { updatePlayIcon(); syncPlayBtns(); });
audio.addEventListener('playing', function() { updatePlayIcon(); syncPlayBtns(); });
audio.addEventListener('pause', function() { updatePlayIcon(); syncPlayBtns(); });
audio.addEventListener('timeupdate', updateProgress);
audio.addEventListener('play', function() { syncPlayBtns(); if (!rafRunning) { rafRunning = true; requestAnimationFrame(function loop() { updateProgress(); if (!audio.paused) requestAnimationFrame(loop); else rafRunning = false; }); } });
audio.addEventListener('ended', () => playNext());

const seekTo = (pct: number) => {
  const dur = audio.duration;
  if (!dur || !isFinite(dur)) return;
  const pctNum = Math.max(0, Math.min(1, pct)) * 100;
  const time = pct * dur;
  const remaining = dur - time;
  ui.progressFill.style.width = pctNum + '%';
  ui.progressDot.style.left = pctNum + '%';
  ui.fsProgressFill.style.width = pctNum + '%';
  ui.fsProgressDot.style.left = pctNum + '%';
  ui.timeElapsed.textContent = fmt(time);
  ui.timeTotal.textContent = (showRemaining ? '-' : '') + fmt(showRemaining ? remaining : dur);
  ui.fsTimeElapsed.textContent = fmt(time);
  ui.fsTimeTotal.textContent = (showRemaining ? '-' : '') + fmt(showRemaining ? remaining : dur);
  audio.currentTime = time;
};
setupDrag('m-progress-bar', seekTo);
setupDrag('m-fs-progress-bar', seekTo);
setupDrag('m-volume-bar', pct => setVolume(pct));
setupDrag('m-fs-volume-bar', pct => setVolume(pct));

el('m-volume-bar').addEventListener('click', e => e.stopPropagation());
el('m-fs-volume-bar').addEventListener('click', e => e.stopPropagation());

window.addEventListener('m-play', ((e: CustomEvent) => {
  const s = e.detail;
  if (s && s.id) {
    queue.push(s);
    queueIdx = queue.length - 1;
    playSong(s);
    renderQueue();
    saveState();
  }
}) as EventListener);

window.addEventListener('m-queue', ((e: CustomEvent) => {
  const s = e.detail;
  if (s && s.id) {
    queue.push(s);
    renderQueue();
    saveState();
  }
}) as EventListener);

function qArtist(s: any): string {
  return typeof s.artist === 'object' && s.artist ? (s.artist.name || '') : (s.artist || '');
}

function renderQueue(): void {
  const list = document.getElementById('m-queue-list');
  if (!list) return;
  let html = '';
  if (!queue.length) {
    html = '<div style="padding:24px 16px;text-align:center;color:var(--color-text-muted);font-size:13px;">Queue is empty</div>';
  } else if (queueIdx < 0 || !isActive) {
    html = '<div style="padding:24px 16px;text-align:center;color:var(--color-text-muted);font-size:13px;">No song playing</div>';
  } else {
    html += '<div class="m-queue-section-label">Now Playing</div>';
    const cur = queue[queueIdx];
    html += '<div class="m-queue-item active" data-qi="' + queueIdx + '">' +
      '<img src="' + proxyImg(cur.img) + '" alt="" loading="lazy" />' +
      '<div class="m-queue-info">' +
        '<div class="m-queue-name">' + esc(cur.name) + '</div>' +
        '<div class="m-queue-artist">' + esc(qArtist(cur)) + '</div>' +
      '</div>' +
      '<button class="m-queue-remove" data-qi="' + queueIdx + '"><svg data-lucide="x" width="14" height="14"></svg></button>' +
      '</div>';
    const upNext = [];
    for (var i = queueIdx + 1; i < queue.length; i++) upNext.push(i);
    if (upNext.length) {
      html += '<div class="m-queue-section-label">Up Next</div>';
      upNext.forEach(function(idx) {
        var s = queue[idx];
        html += '<div class="m-queue-item' + (s._auto ? ' m-queue-auto' : '') + '" draggable="true" data-qi="' + idx + '">' +
          '<span class="m-queue-drag"><svg data-lucide="grip-vertical" width="14" height="14"></svg></span>' +
          '<img src="' + proxyImg(s.img) + '" alt="" loading="lazy" />' +
          '<div class="m-queue-info">' +
            '<div class="m-queue-name">' + esc(s.name) + '</div>' +
            '<div class="m-queue-artist">' + esc(qArtist(s)) + '</div>' +
          '</div>' +
          '<button class="m-queue-remove" data-qi="' + idx + '"><svg data-lucide="x" width="14" height="14"></svg></button>' +
          '</div>';
      });
    }
  }
  list.innerHTML = html;

  list.querySelectorAll('.m-queue-item:not(.m-queue-suggestion-item)').forEach(item => {
    if (item.dataset.bound) return;
    item.dataset.bound = '1';
    item.addEventListener('click', function(e) {
      if ((e.target as HTMLElement).closest('.m-queue-remove')) return;
      const i = parseInt((this as HTMLElement).dataset.qi!);
      if (!isNaN(i) && i >= 0 && i < queue.length) {
        if (i === queueIdx) { audio.currentTime = 0; return; }
        queueIdx = i;
        playSong(queue[queueIdx]);
        renderQueue();
      }
    });
  });

  list.querySelectorAll('.m-queue-remove').forEach(btn => {
    if (btn.dataset.bound) return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', function(e) {
      e.stopPropagation();
      const i = parseInt((this as HTMLElement).dataset.qi!);
      if (!isNaN(i) && i >= 0 && i < queue.length) {
        const wasAuto = !!(queue[i] as any)._auto;
        const wasCurrent = i === queueIdx;
        queue.splice(i, 1);
        if (i < queueIdx) queueIdx--;
        else if (i === queueIdx) {
          if (queueIdx >= queue.length) queueIdx = queue.length - 1;
        }
        if (!queue.length) { queueIdx = -1; audio.pause(); updateUI(); }
        else if (wasCurrent && queueIdx >= 0) playSong(queue[queueIdx]);
        saveState();
        renderQueue();
        if (wasAuto) fetchOneSuggestion();
      }
    });
  });

  setupDragReorder(list);
  if ((window as any).lucide) (window as any).lucide.createIcons({ icons: (window as any).lucide.icons }, list);
}

let dragSrc: HTMLElement | null = null;

function setupDragReorder(container: HTMLElement): void {
  container.querySelectorAll('[draggable="true"]').forEach(el => {
    if (el.dataset.drag) return;
    el.dataset.drag = '1';
    el.addEventListener('dragstart', function(e) {
      dragSrc = this as HTMLElement;
      (this as HTMLElement).classList.add('dragging');
      e.dataTransfer!.effectAllowed = 'move';
    });
    el.addEventListener('dragend', function() {
      (this as HTMLElement).classList.remove('dragging');
      container.querySelectorAll('.drag-over').forEach(d => d.classList.remove('drag-over'));
    });
    el.addEventListener('dragover', function(e) {
      e.preventDefault();
      e.dataTransfer!.dropEffect = 'move';
      container.querySelectorAll('.drag-over').forEach(d => d.classList.remove('drag-over'));
      (this as HTMLElement).classList.add('drag-over');
    });
    el.addEventListener('dragleave', function() {
      (this as HTMLElement).classList.remove('drag-over');
    });
    el.addEventListener('drop', function(e) {
      e.preventDefault();
      (this as HTMLElement).classList.remove('drag-over');
      const target = this as HTMLElement;
      if (!dragSrc || dragSrc === target) return;

      const srcIdx = parseInt(dragSrc.dataset.qi!);
      const tgtIdx = parseInt(target.dataset.qi!);
      if (isNaN(srcIdx) || isNaN(tgtIdx)) return;

      const item = queue.splice(srcIdx, 1)[0];
      const insertAt = srcIdx < tgtIdx ? tgtIdx - 1 : tgtIdx;
      queue.splice(insertAt, 0, item);
      if (srcIdx === queueIdx) queueIdx = insertAt;
      else if (srcIdx < queueIdx && tgtIdx >= queueIdx) queueIdx--;
      else if (srcIdx > queueIdx && tgtIdx <= queueIdx) queueIdx++;

      saveState();
      renderQueue();
    });
  });
}

const SUGGESTION_BUFFER = 15;
let suggestionAbort: AbortController | null = null;

function loadSuggestions(trackId: number | string): void {
  const tid = Number(trackId);
  playedIds = playedIds.filter(id => id !== tid).slice(-19);
  playedIds.push(tid);

  if (suggestionAbort) suggestionAbort.abort();
  suggestionAbort = new AbortController();

  const autoCount = queue.filter((s: any, i: number) => s._auto && i > queueIdx).length;
  if (autoCount >= SUGGESTION_BUFFER) return;

  const need = SUGGESTION_BUFFER - autoCount;
  const exclude = [...new Set([...queue.map(s => s.id), ...lastPlayed.map(s => s.id), tid])].slice(0, 50).join(',');
  const history = playedIds.slice(0, -1).join(',');
  let url = `/api/deezer/suggestions?trackId=${tid}&limit=${need}`;
  if (history) url += '&playedIds=' + history;
  if (exclude) url += '&exclude=' + exclude;
  fetchWithTimeout(url, { signal: suggestionAbort.signal })
    .then(r => r.json())
    .then(data => {
      if (suggestionAbort?.signal.aborted) return;
      if (!data || data.error) return;
      const newSongs = data.map((t: any) => ({
        id: t.id, name: t.title, artist: t.artist,
        img: t.cover || '', coverUrl: t.coverUrl || '',
        preview: '', duration: t.duration || 0,
        artistId: t.artistId || (typeof t.artist === 'object' && t.artist ? t.artist.id : 0),
      }));
      queue.push(...newSongs.map((s: any) => ({ ...s, _auto: true })));
      renderQueue();
    })
    .catch((e) => {
      if (e?.name === 'AbortError') return;
      console.error('loadSuggestions error:', e);
    });
}

function fetchOneSuggestion(): void {
  const cur = queue[queueIdx];
  if (!cur) return;
  if (suggestionAbort) suggestionAbort.abort();
  suggestionAbort = new AbortController();

  const tid = Number(cur.id);
  const exclude = [...new Set([...queue.map(s => s.id), ...lastPlayed.map(s => s.id), tid])].slice(0, 50).join(',');
  fetchWithTimeout(`/api/deezer/suggestions?trackId=${tid}&limit=1&exclude=${exclude}`, { signal: suggestionAbort.signal })
    .then(r => r.json())
    .then(data => {
      if (suggestionAbort?.signal.aborted) return;
      if (!data || data.error || !data[0]) return;
      const t = data[0];
      const song = {
        id: t.id, name: t.title, artist: t.artist,
        img: t.cover || '', coverUrl: t.coverUrl || '',
        preview: '', duration: t.duration || 0,
        artistId: t.artistId || (typeof t.artist === 'object' && t.artist ? t.artist.id : 0),
      };
      queue.push({ ...song, _auto: true });
      renderQueue();
    })
    .catch((e) => {
      if (e?.name === 'AbortError') return;
      console.error('fetchOneSuggestion error:', e);
    });
}

document.getElementById('m-queue-clear')?.addEventListener('click', function() {
  queue = [];
  queueIdx = -1;
  audio.pause();
  updateUI();
  saveState();
  renderQueue();
});

document.addEventListener('click', function(e) {
  const panel = document.getElementById('m-queue-panel')!;
  const btn = document.getElementById('m-queue-btn')!;
  if (panel.classList.contains('open') && e.target !== btn && !btn.contains(e.target as Node) && !panel.contains(e.target as Node)) {
    panel.classList.remove('open');
    btn.classList.remove('on');
  }
});

// ── Lyrics ──────────────────────────────────────────────────────────────────

interface LrcWord { time: number; text: string; }
interface LrcLine { time: number; endTime: number; plainText: string; words: LrcWord[]; }

let lrcLines: LrcLine[] = [];
let lrcIdx = -1;
let lrcSong = '';

function toSec(m: string, s: string) { return parseInt(m) * 60 + parseFloat(s); }

function parseLrc(raw: string): LrcLine[] {
  const out: LrcLine[] = [];
  for (const line of raw.split('\n')) {
    const lm = line.match(/^\[(\d+):(\d+\.?\d*)\](.*)/);
    if (!lm) continue;
    const lineTime = toSec(lm[1], lm[2]);
    const rest = lm[3];
    // Try enhanced (A2) format: <mm:ss.xx>word
    const tokens = [...rest.matchAll(/<(\d+):(\d+\.?\d*)>([^<]*)/g)];
    if (tokens.length) {
      // Each token: { t: startTime, ws: ['word', ...] }
      const groups = tokens.map((m, gi) => ({
        t: toSec(m[1], m[2]),
        nextT: gi + 1 < tokens.length ? toSec(tokens[gi + 1][1], tokens[gi + 1][2]) : null,
        ws: m[3].trim().split(/\s+/).filter(Boolean),
      }));
      const words: LrcWord[] = groups.flatMap(({ t, nextT, ws }) => {
        const n = ws.length;
        // Spread words evenly between this token's time and the next token's time
        const span = nextT !== null ? (nextT - t) : 0.8;
        return ws.map((w, i) => ({ text: w, time: t + (span / n) * i }));
      });
      if (words.length) out.push({ time: lineTime, endTime: 0, plainText: words.map(w => w.text).join(' '), words });
    } else {
      const text = rest.replace(/<[^>]*>/g, '').trim();
      if (text) out.push({ time: lineTime, endTime: 0, plainText: text, words: [] });
    }
  }
  out.sort((a, b) => a.time - b.time);
  out.forEach((l, i) => { l.endTime = out[i + 1]?.time ?? l.time + 6; });
  return out;
}

function parsePlainLyrics(raw: string): LrcLine[] {
  return raw.split('\n')
    .map(s => s.trim())
    .filter(Boolean)
    .map((plainText, i) => ({ time: i * 4, endTime: i * 4 + 4, plainText, words: [] }));
}

function h(s: string) { return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

let lrcRowCache: HTMLElement[] = [];
let lrcWordCache: HTMLElement[][] = [];
let lrcLetterCache: HTMLElement[][][] = [];
let lrcScrollEl: HTMLElement | null = null;
let lrcLastWordLit: number[] = [];
let lrcLastScroll = -1;

function renderLyrics(lines: LrcLine[]) {
  const el = document.getElementById('m-fs-lyrics');
  const fs2 = document.getElementById('m-fs');
  if (!el) return;
  lrcScrollEl = el;
  console.log('[lyrics] render', { lines: lines.length, hasEl: !!el, hasFs: !!fs2 });
  if (!lines.length) {
    el.innerHTML = ''; lrcRowCache = []; lrcWordCache = []; lrcLetterCache = []; lrcLastWordLit = [];
    fs2?.classList.remove('has-lyrics'); return;
  }
  fs2?.classList.add('has-lyrics');
  el.innerHTML = lines.map((l, i) => {
    const wds = l.words.length ? l.words.map(w => w.text) : l.plainText.split(/\s+/).filter(Boolean);
    return `<div class="m-fs-lyrics-line" data-li="${i}">${wds.map(w => `<span class="m-fs-lyrics-word">${[...w].map(ch => `<span class="m-fs-lyrics-letter">${h(ch)}</span>`).join('')}</span>`).join(' ')}</div>`;
  }).join('');
  lrcRowCache = Array.from(el.querySelectorAll<HTMLElement>('.m-fs-lyrics-line'));
  lrcWordCache = lrcRowCache.map(row => Array.from(row.querySelectorAll<HTMLElement>('.m-fs-lyrics-word')));
  lrcLetterCache = lrcWordCache.map(words => words.map(word => Array.from(word.querySelectorAll<HTMLElement>('.m-fs-lyrics-letter'))));
  console.log('[lyrics] dom', { rows: lrcRowCache.length, words: lrcWordCache.reduce((n, w) => n + w.length, 0) });
  lrcLastWordLit = lrcWordCache.map(() => -1);
  lrcLastScroll = -1;
  lrcIdx = -1;
  syncLyrics();
  if (!audio.paused && !lrcRafId) lrcRafId = requestAnimationFrame(lrcLoop);
}

function scrollToLine(idx: number) {
  if (!lrcScrollEl || idx < 0) return;
  const row = lrcRowCache[idx];
  if (!row) return;
  const containerH = lrcScrollEl.clientHeight;
  const rowTop = row.offsetTop;
  const rowH = row.offsetHeight;
  const top = rowTop - containerH / 2 + rowH / 2;
  if (Math.abs(top - lrcLastScroll) < 24) return;
  lrcLastScroll = top;
  lrcScrollEl.scrollTo({ top, behavior: 'smooth' });
}

const LYRIC_OFFSET = 0.42;

function setWordProgress(lineIdx: number, wordIdx: number, amount: number) {
  const letters = lrcLetterCache[lineIdx]?.[wordIdx];
  if (!letters?.length) return;
  const nextLit = Math.min(letters.length, Math.max(0, Math.ceil(amount * letters.length)));
  if (lrcLastWordLit[wordIdx] === nextLit) return;
  lrcLastWordLit[wordIdx] = nextLit;
  lrcWordCache[lineIdx]?.[wordIdx]?.classList.toggle('lit', nextLit > 0);
  letters.forEach((letter, i) => letter.classList.toggle('lit', i < nextLit));
}

function syncLyrics() {
  if (!lrcLines.length || !lrcRowCache.length) return;
  const t = audio.currentTime + LYRIC_OFFSET;
  const next = Math.max(0, lrcLines.findLastIndex(l => l.time <= t));

  if (next !== lrcIdx) {
    lrcIdx = next;
    lrcLastWordLit = lrcWordCache[lrcIdx]?.map(() => -1) || [];
    lrcRowCache.forEach((row, i) => {
      row.classList.toggle('active', i === lrcIdx);
      row.classList.toggle('past', i < lrcIdx);
      row.classList.toggle('future', i > lrcIdx);
    });
    lrcLetterCache.forEach((lineLetters, lineIdx) => {
      lineLetters.forEach(letters => letters.forEach(letter => letter.classList.toggle('lit', lineIdx < lrcIdx)));
    });
    scrollToLine(lrcIdx);
  }

  if (lrcIdx < 0) return;
  const line = lrcLines[lrcIdx];
  const words = lrcWordCache[lrcIdx];
  if (!words?.length) return;

  if (line.words.length) {
    words.forEach((_, i) => {
      const start = line.words[i].time;
      const end = line.words[i + 1]?.time ?? line.endTime;
      setWordProgress(lrcIdx, i, (t - start) / Math.max(0.12, end - start));
    });
    return;
  }

  const duration = Math.max(0.6, line.endTime - line.time);
  const perWord = duration / words.length;
  words.forEach((_, i) => {
    const start = line.time + perWord * i;
    setWordProgress(lrcIdx, i, (t - start) / Math.max(0.12, perWord));
  });
}

async function loadLyrics(name: string, artist: string) {
  const key = `${name}::${artist}`;
  if (lrcSong === key) return;
  lrcSong = key;
  lrcLines = [];
  lrcIdx = -1;
  renderLyrics([]);
  try {
    const res = await fetch(`/api/lyrics?title=${encodeURIComponent(name)}&artist=${encodeURIComponent(artist)}`);
    if (!res.ok) return;
    const data = await res.json();
    if (lrcSong !== key) return;
    const synced: string = data.syncedLyrics || '';
    const plain: string = data.plainLyrics || '';
    lrcLines = synced ? parseLrc(synced) : parsePlainLyrics(plain);
    console.log('[lyrics] fetched', { key, synced: !!synced, plain: !!plain, parsed: lrcLines.length });
    renderLyrics(lrcLines);
  } catch (e) {
    console.error('[lyrics] failed', e);
  }
}

let lrcRafId = 0;
function lrcLoop() {
  if (lrcLines.length) syncLyrics();
  lrcRafId = requestAnimationFrame(lrcLoop);
}
audio.addEventListener('play', () => { if (!lrcRafId) lrcRafId = requestAnimationFrame(lrcLoop); });
audio.addEventListener('pause', () => { cancelAnimationFrame(lrcRafId); lrcRafId = 0; });
audio.addEventListener('ended', () => { cancelAnimationFrame(lrcRafId); lrcRafId = 0; });

document.getElementById('m-fs-lyrics')?.addEventListener('click', e => {
  const row = (e.target as HTMLElement).closest<HTMLElement>('.m-fs-lyrics-line');
  if (!row) return;
  const line = lrcLines[Number(row.dataset.li)];
  if (line) audio.currentTime = line.time;
});

// ── End Lyrics ───────────────────────────────────────────────────────────────

document.addEventListener('astro:after-swap', function() {
  document.getElementById('m-showall')?.classList.remove('open');
  document.getElementById('m-context-menu')?.classList.remove('show');
  if (ui.searchResults) ui.searchResults.style.display = 'none';
  var sp = new URLSearchParams(window.location.search);
  if (ui.searchInput) ui.searchInput.value = sp.get('q') || '';
  if (document.getElementById('m-home')) loadHome();
});
