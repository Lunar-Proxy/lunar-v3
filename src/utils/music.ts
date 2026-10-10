import { dbGet, dbSet, migrateLegacyMusicDb } from './config/config.js';
import { fetchWithTimeout, el, elSafe, fmt, h } from './music/util.js';
import { extractColors } from './music/colors.js';
import { parseLrc, parsePlainLyrics, type LrcLine } from './music/lrc.js';
import {
  esc,
  proxyImg,
  trackCard,
  artistCard,
  albumCard,
  playlistCard,
  podcastCard,
  skeletonRow,
} from './music/cards.js';

if (!(window as any).__musicPlayer) {
  (window as any).__musicPlayer = true;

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
    root.querySelectorAll('[data-play]').forEach(function (el) {
      try {
        var s = JSON.parse(el.getAttribute('data-play')!);
        if (isLiked(s.id)) {
          var heart = el.querySelector('.m-card-heart');
          if (heart) heart.classList.add('liked');
        }
      } catch (e) {}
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
        repeatMode,
        currentSong: cur || null,
        lastPlayed,
        liked,
        playedIds,
        playbackRate: audio.playbackRate,
      }).catch(() => {});
    }, 300);
  }

  function flushState() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    const cur = queue[queueIdx];
    dbSet('player', {
      queue: queue.filter((s: any) => !s._auto),
      queueIdx,
      volume: audio.volume,
      shuffled,
      repeatMode,
      currentSong: cur || null,
      lastPlayed,
      liked,
      playedIds,
      playbackRate: audio.playbackRate,
    }).catch(() => {});
  }

  window.addEventListener('pagehide', flushState);
  document.addEventListener('astro:after-swap', flushState);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushState();
  });

  function showPlayerError(msg: string) {
    const e = ui.error;
    if (!e) return;
    e.textContent = msg;
    e.classList.add('show');
    if (errorTimer) clearTimeout(errorTimer);
    errorTimer = setTimeout(() => e.classList.remove('show'), 4000);
  }

  const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const ui = {
    artSm: byId('m-art-sm'),
    nameSm: byId('m-name-sm'),
    artistSm: byId('m-artist-sm'),
    likeBtn: byId('m-like-btn'),
    timeElapsed: byId('m-time-elapsed'),
    timeTotal: byId('m-time-total'),
    progressFill: byId('m-progress-fill'),
    progressDot: byId('m-progress-dot'),
    progressBar: byId('m-progress-bar'),
    volFill: byId('m-volume-fill'),
    volDot: byId('m-volume-dot'),
    volBar: byId('m-volume-bar'),
    fsVolFill: byId('m-fs-volume-fill'),
    fsVolDot: byId('m-fs-volume-dot'),
    fsVolBar: byId('m-fs-volume-bar'),
    fsVolWrap: byId('m-fs-volume-wrap'),
    searchInput: byId<HTMLInputElement>('m-search'),
    searchResults: byId('m-search-results'),
    fsArtImg: byId<HTMLImageElement>('m-fs-art-img'),
    fsArtInner: byId('m-fs-art-inner'),
    fsArtBg: byId('m-fs-art-bg'),
    fsLyricsPanel: byId('m-fs-lyrics-panel'),
    fsLyricsTrack: byId('m-fs-lyrics-track'),
    fsName: byId('m-fs-name'),
    fsArtist: byId('m-fs-artist'),
    fsTimeElapsed: byId('m-fs-time-elapsed'),
    fsTimeTotal: byId('m-fs-time-total'),
    fsProgressFill: byId('m-fs-progress-fill'),
    fsProgressDot: byId('m-fs-progress-dot'),
    fsProgressBar: byId('m-fs-progress-bar'),
    sourceSelect: byId<HTMLSelectElement>('m-source'),
    error: byId('m-player-error'),
  };

  function addArtistClickListener(el: HTMLElement): void {
    if (el.dataset.bound) return;
    el.dataset.bound = '1';
    el.addEventListener('click', function (e) {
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
  let repeatMode = 0;
  let playedIds: number[] = [];
  let showRemaining = false;

  let currentSource = 'deezer';
  const srcName = (): string => (currentSource === 'deezer' ? 'media' : currentSource);
  let isActive = false;
  let sleepMode = 0;
  let sleepTimer: ReturnType<typeof setTimeout> | null = null;
  const speedSteps = [1, 1.25, 1.5, 2];
  const sleepLabels = ['Off', '5m', '15m', '30m', 'End'];
  const sleepDurations = [0, 5 * 60 * 1000, 15 * 60 * 1000, 30 * 60 * 1000];

  function updateUI() {
    ui.nameSm.textContent = 'Select a song';
    ui.artistSm.textContent = 'No artist';
    ui.fsName.textContent = 'Select a song';
    ui.fsArtist.textContent = 'No artist';
    ui.fsLyricsTrack.textContent = '';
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
    setLyricsMessage('Select a song to see lyrics');
  }

  let _blobUrl = '';
  let _pendingUrl = '';

  function setCover(imgSrc: string) {
    _pendingUrl = imgSrc;
    if (_blobUrl) {
      URL.revokeObjectURL(_blobUrl);
      _blobUrl = '';
    }
    const url = imgSrc.startsWith('data:') ? imgSrc : `/api/media/img?url=${encodeURIComponent(imgSrc)}`;
    fetch(url)
      .then(r => {
        if (!r.ok) throw Error();
        return r.blob();
      })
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
          ui.fsLyricsPanel?.style.setProperty('--lyrics-bg', gradient);
          ui.fsLyricsPanel?.classList.toggle('lyrics-light', isLight);
          if (isLight) fs.classList.add('needs-darken');
        });
      })
      .catch(() => {
        if (imgSrc === _pendingUrl) setNoCover();
      });
  }

  function setNoCover() {
    _pendingUrl = '';
    ui.artSm.innerHTML = '🎵';
    ui.fsArtImg.style.display = 'none';
    ui.fsArtInner.style.display = 'flex';
    ui.fsLyricsPanel?.style.removeProperty('--lyrics-bg');
    ui.fsLyricsPanel?.classList.remove('lyrics-light');
    fs.classList.remove('has-bg');
    fs.style.background = '';
  }

  async function loadFullCover(url: string): Promise<string> {
    try {
      if (url.startsWith('data:') || url.startsWith('blob:')) return url;
      const res = await fetchWithTimeout(`/api/media/img?url=${encodeURIComponent(url)}`);
      return res.ok ? url : '';
    } catch (e: any) {
      console.error('loadFullCover error:', (e as any)?.name === 'AbortError' ? 'Timed out' : e);
      return '';
    }
  }

  function syncShuffle() {
    el('m-shuffle')?.classList.toggle('on', shuffled);
    el('m-fs-shuffle')?.classList.toggle('on', shuffled);
  }

  function syncRepeatButtons() {
    el('m-repeat')?.classList.toggle('on', repeatMode !== 0);
    el('m-repeat-wrap')?.classList.toggle('on', repeatMode === 2);
    el('m-fs-repeat')?.classList.toggle('on', repeatMode !== 0);
    el('m-fs-repeat-wrap')?.classList.toggle('on', repeatMode === 2);
    const nums = [elSafe('m-repeat-num'), elSafe('m-fs-repeat-num')];
    nums.forEach(n => {
      if (!n) return;
      n.style.display = repeatMode === 2 ? '' : 'none';
    });
  }

  function syncPlayBtns() {
    var cur = queue[queueIdx];
    var curId = cur ? String(cur.id) : null;
    document.querySelectorAll('.m-play-btn').forEach(function (btn) {
      var card = btn.closest('[data-play]');
      if (!card) return;
      try {
        var s = JSON.parse(card.getAttribute('data-play')!);
        var isPlaying = String(s.id) === curId && isActive;
        btn.innerHTML = isPlaying
          ? '<svg data-lucide="pause" fill="currentColor"></svg>'
          : '<svg data-lucide="play" fill="currentColor"></svg>';
      } catch (e) {}
    });
    if ((window as any).lucide)
      (window as any).lucide.createIcons({ icons: (window as any).lucide.icons });
    syncPlayingRows();
  }

  function syncPlayingRows() {
    const cur = queue[queueIdx];
    const curId = cur ? String(cur.id) : null;
    const playing = isActive && !audio.paused;
    document.querySelectorAll('.m-album-track, .m-track-row').forEach(row => {
      let s: any = null;
      try {
        s = JSON.parse(row.getAttribute('data-play')!);
      } catch (e) {}
      const isCurrent = !!s && !!curId && String(s.id) === curId;
      row.classList.toggle('playing', isCurrent && playing);
    });
  }

  function resetTitle() {
    document.title = 'Music';
  }

  function findQueueIndex(song: Song): number {
    return queue.findIndex(q => String(q.id) === String(song.id));
  }

  // Some sources return the artist as an object ({ name }) instead of a string.
  function artistName(artist: unknown): string {
    if (artist && typeof artist === 'object') return (artist as { name?: string }).name || '';
    return String(artist || '');
  }

  function enqueueSong(song: Song, options: { play?: boolean; auto?: boolean } = {}): number {
    song.artist = artistName(song.artist);
    const existingIdx = findQueueIndex(song);
    if (existingIdx !== -1) {
      queue[existingIdx] = { ...queue[existingIdx], ...song, _auto: !!options.auto } as Song;
      if (options.play) queueIdx = existingIdx;
      return existingIdx;
    }

    const entry = { ...song, _auto: !!options.auto } as Song;
    queue.push(entry);
    const idx = queue.length - 1;
    if (options.play) queueIdx = idx;
    return idx;
  }

  let playbackFailCount = 0;
  let loadTimer: ReturnType<typeof setTimeout> | null = null;
  let failingPlayback = false;

  function clearLoadTimer() {
    if (loadTimer) {
      clearTimeout(loadTimer);
      loadTimer = null;
    }
  }

  function handlePlaybackFailure(msg?: string) {
    if (failingPlayback) return;
    failingPlayback = true;
    clearLoadTimer();
    const cur = queue[queueIdx];
    const failIdx = queueIdx;
    showLoading(false);
    isActive = false;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    updatePlayIcon();
    syncPlayBtns();
    lrcLines = [];
    lrcIdx = -1;
    lrcSong = '';
    setLyricsMessage('Lyrics unavailable for this track.');
    if (cur) showPlayerError(msg || `Couldn't play "${cur.name}"`);
    renderQueue();
    playbackFailCount++;
    if (failIdx >= 0 && failIdx + 1 < queue.length && playbackFailCount < 3) {
      setTimeout(() => {
        if (!audio.src && queueIdx === failIdx && failIdx + 1 < queue.length) {
          queueIdx = failIdx + 1;
          playSong(queue[queueIdx]);
          renderQueue();
        }
      }, 900);
    } else {
      playbackFailCount = 0;
    }
    failingPlayback = false;
  }

  async function playSong(song: Song) {
    song.artist = artistName(song.artist);
    liked = isLiked(song.id);
    ui.likeBtn.classList.toggle('liked', liked);
    const playUrl = `/api/${srcName()}/play?id=${encodeURIComponent(String(song.id))}`;
    audio.pause();
    renderQueue();
    ui.nameSm!.textContent = song.name;
    ui.artistSm!.textContent = song.artist;
    if (song.artistId) {
      ui.artistSm!.setAttribute('data-artist-id', String(song.artistId));
      addArtistClickListener(ui.artistSm!);
    } else ui.artistSm!.removeAttribute('data-artist-id');
    ui.fsName!.textContent = song.name;
    ui.fsArtist!.textContent = song.artist;
    ui.fsLyricsTrack.textContent = `${song.name} · ${song.artist}`;
    if (song.artistId) {
      ui.fsArtist!.setAttribute('data-artist-id', String(song.artistId));
      addArtistClickListener(ui.fsArtist!);
    } else ui.fsArtist!.removeAttribute('data-artist-id');
    if (song.img) {
      setCover(song.img);
    } else {
      setNoCover();
    }
    loadLyrics(song.name, song.artist as string);
    showLoading(true);
    isActive = true;
    clearLoadTimer();
    loadTimer = setTimeout(() => {
      if (!audio.src || audio.paused) handlePlaybackFailure('Timed out loading audio');
    }, 20000);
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
      if (!res.ok) {
        handlePlaybackFailure('Failed to load audio');
        return;
      }
      const blob = await res.blob();
      audio.src = URL.createObjectURL(blob);
      await audio.play();
      isActive = true;
      playbackFailCount = 0;
    } catch (e: any) {
      handlePlaybackFailure(
        e?.name === 'AbortError' ? 'Timed out loading audio' : e.message || 'Playback error',
      );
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
      if (cur) {
        playSong(cur);
      }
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
    (document.querySelector('.m-ico-fs-play') as HTMLElement).style.display = showPlay
      ? ''
      : 'none';
    (document.querySelector('.m-ico-fs-pause') as HTMLElement).style.display = showPause
      ? ''
      : 'none';
    (document.querySelector('.m-ico-fs-load') as HTMLElement).style.display = 'none';
  }

  function playNext() {
    if (!queue.length) return;
    if (repeatMode === 2) {
      playSong(queue[queueIdx]);
      renderQueue();
      return;
    }
    let next: number;
    if (shuffled && queue.length > 1) {
      do {
        next = Math.floor(Math.random() * queue.length);
      } while (next === queueIdx);
      queueIdx = next;
    } else {
      if (queueIdx + 1 >= queue.length) {
        if (repeatMode === 1) queueIdx = 0;
        else {
          audio.pause();
          updatePlayIcon();
          return;
        }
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
      ui.fsTimeTotal.textContent =
        (showRemaining ? '-' : '') + fmt(showRemaining ? dur - cur : dur);
    } catch {
      return;
    }
  }

  function updateSpeedButton() {
    const btn = document.getElementById('m-fs-speed');
    if (!btn) return;
    btn.textContent = audio.playbackRate + 'x';
    btn.classList.toggle('on', audio.playbackRate !== 1);
  }

  function cycleSpeed() {
    const current = audio.playbackRate;
    const idx = speedSteps.findIndex(v => Math.abs(v - current) < 0.01);
    audio.playbackRate = speedSteps[(idx + 1) % speedSteps.length];
    updateSpeedButton();
    saveState();
  }

  function setSleepMode(mode: number) {
    sleepMode = mode;
    if (sleepTimer) {
      clearTimeout(sleepTimer);
      sleepTimer = null;
    }
    const btn = document.getElementById('m-fs-sleep');
    const label = document.getElementById('m-fs-sleep-label');
    if (btn) btn.classList.toggle('on', sleepMode !== 0);
    if (label) label.textContent = sleepLabels[sleepMode] || 'Off';
    if (sleepMode > 0 && sleepMode < 4) {
      sleepTimer = setTimeout(() => {
        audio.pause();
        setSleepMode(0);
      }, sleepDurations[sleepMode]);
    }
  }

  function cycleSleep() {
    setSleepMode((sleepMode + 1) % sleepLabels.length);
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
    const calc = (e: MouseEvent | Touch) =>
      Math.max(
        0,
        Math.min(
          1,
          (e.clientX - bar.getBoundingClientRect().left) / bar.getBoundingClientRect().width,
        ),
      );
    const endDrag = () => {
      dragging = false;
      isDragging = false;
      bar.classList.remove('dragging');
      if (dragTimer) {
        clearTimeout(dragTimer);
        dragTimer = null;
      }
    };
    const startDrag = (e: MouseEvent | TouchEvent) => {
      e.preventDefault();
      const p = 'touches' in e ? e.touches[0] : e;
      dragging = true;
      isDragging = true;
      bar.classList.add('dragging');
      cb(calc(p));
      if (dragTimer) clearTimeout(dragTimer);
      dragTimer = setTimeout(endDrag, 3000);
    };
    const onMove = (e: MouseEvent | TouchEvent) => {
      if (!dragging) return;
      e.preventDefault();
      cb(calc('touches' in e ? (e as TouchEvent).touches[0] : (e as MouseEvent)));
      if (dragTimer) {
        clearTimeout(dragTimer);
        dragTimer = setTimeout(endDrag, 3000);
      }
    };
    bar.addEventListener('mousedown', startDrag);
    bar.addEventListener('touchstart', startDrag, { passive: false });
    document.addEventListener('mousemove', onMove);
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('mouseup', endDrag);
    document.addEventListener('touchend', endDrag);
    document.addEventListener('pointerup', endDrag);
  }

  function loadHome(): Promise<void> {
    const container = document.getElementById('m-home');
    if (!container) return Promise.resolve();
    container.innerHTML = skeletonRow() + skeletonRow() + skeletonRow();
    return fetchWithTimeout(`/api/${srcName()}/home`, {}, 20000)
      .then(async res => {
        if (!res.ok) throw new Error('Failed');
        const data = await res.json();
        renderHome(data);
        if ((window as any).lucide)
          (window as any).lucide.createIcons({ icons: (window as any).lucide.icons });
        syncCardHearts();
      })
      .catch(e => {
        console.error('loadHome error:', e?.name === 'AbortError' ? 'Timed out' : e);
        container.innerHTML =
          '<div class="m-home-loading">' +
          (e?.name === 'AbortError'
            ? 'Timed out loading. Try again.'
            : 'Failed to load. Try again later.') +
          '</div>';
      });
  }

  function renderHome(data: any): void {
    const container = document.getElementById('m-home');
    if (!container) return;
    let html = '';

    function normalizeTrack(item: any) {
      if (!item) return item;
      if (item.title) return item;
      return {
        id: item.id,
        title: item.name || '',
        artist: item.artist || '',
        cover: item.img || item.cover || item.coverUrl || '',
        coverUrl: item.coverUrl || item.img || '',
        artistId: item.artistId || 0,
      };
    }

    function addSection(label: string, items: any[], fn: (item: any) => string, fetch?: any) {
      if (!items?.length) return;
      const key = label.replace(/\s+/g, '-').toLowerCase();
      let si = '';
      if (fetch && fetch.type) {
        si = 'type=' + encodeURIComponent(fetch.type);
        if (fetch.query) si += '&query=' + encodeURIComponent(fetch.query);
        if (fetch.genreId) si += '&genreId=' + encodeURIComponent(String(fetch.genreId));
      }
      let itemsAttr = '';
      if (!si) {
        try {
          itemsAttr =
            ' data-sia="' + btoa(unescape(encodeURIComponent(JSON.stringify(items)))) + '"';
        } catch (e) {}
      }
      html +=
        '<div class="m-section" data-section="' +
        key +
        '"' +
        (si ? ' data-si="' + si + '"' : '') +
        itemsAttr +
        '>' +
        '<div class="m-section-header">' +
        '<div class="m-section-title">' +
        esc(label) +
        '</div>' +
        '<div class="m-section-link">Show all <svg data-lucide="chevron-right" style="width:14px;height:14px;vertical-align:middle;"></svg></div>' +
        '</div>' +
        '<div class="m-section-row-wrap">' +
        '<div class="m-row">' +
        items.map(fn).join('') +
        '</div>' +
        '</div>' +
        '</div>';
    }

    const f = data._fetch || {};
    function dedupe(existing: any[], incoming: any[]) {
      const seen = new Set(existing.map(t => String(t?.id)));
      return incoming.filter(t => t && !seen.has(String(t.id)));
    }
    const queueTracks = (queueIdx >= 0 ? queue.slice(queueIdx).slice(0, 12) : []).map(
      normalizeTrack,
    );
    const recentTracks = dedupe(
      queueTracks,
      lastPlayed.slice().reverse().slice(0, 12).map(normalizeTrack),
    );
    const likedTracks = dedupe(
      queueTracks.concat(recentTracks),
      likedSongs.slice().reverse().slice(0, 8).map(normalizeTrack),
    );

    if (queueTracks.length >= 2) addSection('Continue Playing', queueTracks, trackCard);
    if (recentTracks.length) addSection('Recently played', recentTracks, trackCard);
    if (likedTracks.length) addSection('Your Likes', likedTracks, trackCard);
    addSection('Trending Now', data.trending, trackCard, f.trending);
    addSection('Top Tracks', data.topTracks, trackCard, f.topTracks);
    addSection('Top Artists', data.topArtists, artistCard, f.topArtists);
    addSection('Fresh Releases', data.newReleases, albumCard, f.newReleases);
    addSection('Rising Albums', data.rising, albumCard, f.rising);
    addSection('Top Albums', data.topAlbums, albumCard, f.topAlbums);
    addSection('Top Charts', data.charts, playlistCard, f.charts);
    if (data.moods?.length) {
      data.moods.forEach((m: any) => {
        if (m.tracks?.length) addSection(m.name + ' Mix', m.tracks, trackCard, m._fetch);
      });
    }
    if (data.genreSections?.length) {
      data.genreSections.forEach((gs: any) => {
        if (gs.tracks?.length) addSection(gs.name, gs.tracks, trackCard, gs._fetch);
      });
    }
    addSection('Podcasts', data.podcasts, podcastCard, f.podcasts);

    container.innerHTML = html || '<div class="m-home-loading">No content available.</div>';
    attachHomeCardListeners();
  }

  function attachHomeCardListeners(): void {
    document.querySelectorAll<HTMLElement>('[data-play]').forEach(card => {
      if (card.dataset.bound) return;
      card.dataset.bound = '1';
      card.addEventListener('click', async e => {
        if ((e.target as HTMLElement).closest('.m-card-heart, .m-card-menu, .m-play-btn')) return;
        try {
          const s = JSON.parse(card.getAttribute('data-play')!);
          enqueueSong(s, { play: true });
          playSong(s);
          renderQueue();
        } catch (e) {
          console.error('data-play error:', e);
        }
      });
    });
    document.querySelectorAll<HTMLElement>('.m-card-desc[data-artist-id]').forEach(el => {
      if (el.dataset.bound) return;
      el.dataset.bound = '1';
      el.addEventListener('click', e => {
        e.stopPropagation();
        const aid = el.getAttribute('data-artist-id');
        if (aid) window.__go(`/music/artist/${aid}`);
      });
    });
    document.querySelectorAll<HTMLElement>('[data-artist-id]').forEach(card => {
      if (card.dataset.bound) return;
      card.dataset.bound = '1';
      card.addEventListener('click', e => {
        if ((e.target as HTMLElement).closest('.m-card-heart, .m-card-menu')) return;
        const aid = card.getAttribute('data-artist-id');
        if (aid) window.__go(`/music/artist/${aid}`);
      });
    });
    document.querySelectorAll<HTMLElement>('[data-playlist-id]').forEach(card => {
      if (card.dataset.bound) return;
      card.dataset.bound = '1';
      card.addEventListener('click', () => {
        const pid = card.getAttribute('data-playlist-id');
        if (pid) window.__go(`/music/playlist/${pid}`);
      });
    });
    document.querySelectorAll<HTMLElement>('[data-album-id]').forEach(card => {
      if (card.dataset.bound) return;
      card.dataset.bound = '1';
      card.addEventListener('click', () => {
        const aid = card.getAttribute('data-album-id');
        if (aid) window.__go(`/music/album/${aid}`);
      });
    });
    document.querySelectorAll<HTMLElement>('.m-card-heart').forEach(btn => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', e => {
        e.stopPropagation();
        btn.classList.toggle('liked');
        var card = btn.closest('[data-play]');
        if (card) {
          try {
            var s = JSON.parse(card.getAttribute('data-play')!);
            toggleLiked(s);
            var cur = queue[queueIdx];
            if (cur && String(cur.id) === String(s.id)) {
              liked = isLiked(s.id);
              ui.likeBtn.classList.toggle('liked', liked);
            }
          } catch (e) {}
        }
      });
    });
    document.querySelectorAll<HTMLElement>('.m-card-menu').forEach(btn => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const card = (btn as HTMLElement).closest(
          '[data-play], [data-artist-id], [data-playlist-id], [data-album-id]',
        );
        if (!card) return;
        const menu = document.getElementById('m-context-menu')!;
        if (menu.classList.contains('show') && contextCard === card) {
          menu.classList.remove('show');
          delete (menu as any)._trackBtn;
          return;
        }
        const rect = (btn as HTMLElement).getBoundingClientRect();
        card.dispatchEvent(
          new MouseEvent('contextmenu', {
            bubbles: true,
            cancelable: true,
            clientX: rect.right - 12,
            clientY: rect.bottom - 12,
          }),
        );
      });
    });
    document.querySelectorAll<HTMLElement>('.m-section-link').forEach(link => {
      if (link.dataset.bound) return;
      link.dataset.bound = '1';
      link.addEventListener('click', e => {
        e.preventDefault();
        const section = (link as HTMLElement).closest('.m-section');
        if (!section) return;
        const titleEl = section.querySelector('.m-section-title');
        const raw = (section as HTMLElement).dataset.si;
        const embedded = (section as HTMLElement).dataset.sia;
        openShowAll(titleEl?.textContent || '', raw || null, embedded || null);
      });
    });
    document.querySelectorAll<HTMLElement>('.m-section-title').forEach(title => {
      if (title.dataset.bound) return;
      title.dataset.bound = '1';
      title.addEventListener('click', () => {
        const section = title.closest<HTMLElement>('.m-section');
        if (!section) return;
        openShowAll(
          title.textContent || '',
          section.dataset.si || null,
          section.dataset.sia || null,
        );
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

  function openShowAll(title: string, fetchParams?: any, embedded?: any): void {
    const overlay = document.getElementById('m-showall')!;
    const grid = document.getElementById('m-showall-grid')!;
    document.getElementById('m-showall-title')!.textContent = title;
    grid.innerHTML =
      '<div style="padding:40px;text-align:center;color:var(--color-text-muted);font-size:14px;">Loading...</div>';
    overlay.classList.add('open');
    history.pushState({ _showall: true }, '');
    grid.scrollTop = 0;

    const doRender = (items: any[]) => {
      if (!items?.length) {
        grid.innerHTML =
          '<div style="padding:40px;text-align:center;color:var(--color-text-muted);font-size:14px;">No items found.</div>';
        return;
      }
      grid.innerHTML = items.map(cardForItem).join('');
      grid.querySelectorAll<HTMLElement>('[data-play]').forEach(card => {
        if (card.dataset.bound) return;
        card.dataset.bound = '1';
        card.addEventListener('click', e => {
          if ((e.target as HTMLElement).closest('.m-play-btn')) return;
          try {
            const s = JSON.parse(card.getAttribute('data-play')!);
            enqueueSong(s, { play: true });
            playSong(s);
            renderQueue();
          } catch (e) {
            console.error(e);
          }
        });
      });
      grid.querySelectorAll<HTMLElement>('.m-card-desc[data-artist-id]').forEach(el => {
        if (el.dataset.bound) return;
        el.dataset.bound = '1';
        el.addEventListener('click', e => {
          e.stopPropagation();
          const aid = el.getAttribute('data-artist-id');
          if (aid) window.__go('/music/artist/' + aid);
        });
      });
      grid.querySelectorAll<HTMLElement>('[data-artist-id]').forEach(card => {
        if (card.dataset.bound) return;
        card.dataset.bound = '1';
        card.addEventListener('click', e => {
          if ((e.target as HTMLElement).closest('.m-card-desc')) return;
          const aid = card.getAttribute('data-artist-id');
          if (aid) window.__go('/music/artist/' + aid);
        });
      });
      grid.querySelectorAll<HTMLElement>('[data-playlist-id]').forEach(card => {
        if (card.dataset.bound) return;
        card.dataset.bound = '1';
        card.addEventListener('click', () => {
          const pid = card.getAttribute('data-playlist-id');
          if (pid) window.__go('/music/playlist/' + pid);
        });
      });
      grid.querySelectorAll<HTMLElement>('[data-album-id]').forEach(card => {
        if (card.dataset.bound) return;
        card.dataset.bound = '1';
        card.addEventListener('click', () => {
          const aid = card.getAttribute('data-album-id');
          if (aid) window.__go('/music/album/' + aid);
        });
      });
      grid.querySelectorAll<HTMLElement>('.m-card-heart').forEach(btn => {
        if (btn.dataset.bound) return;
        btn.dataset.bound = '1';
        btn.addEventListener('click', e => {
          e.stopPropagation();
          btn.classList.toggle('liked');
          var card = btn.closest('[data-play]');
          if (card) {
            try {
              var s = JSON.parse(card.getAttribute('data-play')!);
              toggleLiked(s);
              var cur = queue[queueIdx];
              if (cur && String(cur.id) === String(s.id)) {
                liked = isLiked(s.id);
                ui.likeBtn.classList.toggle('liked', liked);
              }
            } catch (e) {}
          }
        });
      });
      grid.querySelectorAll<HTMLElement>('.m-card-menu').forEach(btn => {
        if (btn.dataset.bound) return;
        btn.dataset.bound = '1';
        btn.addEventListener('click', e => {
          e.stopPropagation();
          const card = (btn as HTMLElement).closest(
            '[data-play], [data-artist-id], [data-playlist-id], [data-album-id]',
          );
          if (!card) return;
          const menu = document.getElementById('m-context-menu')!;
          if (menu.classList.contains('show') && contextCard === card) {
            menu.classList.remove('show');
            delete (menu as any)._trackBtn;
            return;
          }
          if (card) showContextMenu(e as MouseEvent, card);
        });
      });
      if ((window as any).lucide)
        (window as any).lucide.createIcons({ icons: (window as any).lucide.icons }, grid);
      syncCardHearts(grid);
    };

    if (fetchParams && typeof fetchParams === 'string') {
      fetchWithTimeout('/api/media/section-items?' + fetchParams)
        .then(r => r.json())
        .then(items => {
          doRender(items);
        })
        .catch(e => {
          console.error('section-items error:', e?.name === 'AbortError' ? 'Timed out' : e);
          grid.innerHTML =
            '<div style="padding:40px;text-align:center;color:var(--color-text-muted);font-size:14px;">' +
            (e?.name === 'AbortError' ? 'Timed out. Try again.' : 'Failed to load. Try again.') +
            '</div>';
        });
    } else if (embedded && typeof embedded === 'string') {
      try {
        const items = JSON.parse(decodeURIComponent(escape(atob(embedded))));
        doRender(items);
      } catch (e) {
        grid.innerHTML =
          '<div style="padding:40px;text-align:center;color:var(--color-text-muted);font-size:14px;">No items available.</div>';
      }
    } else {
      grid.innerHTML =
        '<div style="padding:40px;text-align:center;color:var(--color-text-muted);font-size:14px;">No items available.</div>';
    }
  }

  function closeShowAll() {
    const overlay = document.getElementById('m-showall');
    if (overlay) overlay.classList.remove('open');
  }

  (window as any).openShowAll = openShowAll;
  (window as any).closeShowAll = closeShowAll;
  (window as any).__syncPlayingRows = syncPlayingRows;
  (window as any).__toggleLiked = toggleLiked;
  (window as any).__isLiked = isLiked;
  (window as any).__getLikedSongs = () => likedSongs;
  (window as any).__syncCardHearts = syncCardHearts;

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
      let s: any = null;
      try {
        s = JSON.parse(card.getAttribute('data-play')!);
      } catch (e) {}
      var inQueue = s
        ? queue.some(function (q) {
            return String(q.id) === String(s.id);
          })
        : false;
      var isLikedSong = s
        ? likedSongs.some(function (l) {
            return String(l.id) === String(s.id);
          })
        : false;
      items =
        '<div class="m-context-item" data-cm="play"><svg data-lucide="play"></svg>Play</div>' +
        '<div class="m-context-item" data-cm="queue"><svg data-lucide="' +
        (inQueue ? 'list-x' : 'list-plus') +
        '"></svg>' +
        (inQueue ? 'Remove from queue' : 'Add to queue') +
        '</div>' +
        '<div class="m-context-divider"></div>' +
        '<div class="m-context-item" data-cm="like"><svg data-lucide="' +
        (isLikedSong ? 'heart' : 'heart') +
        '" style="' +
        (isLikedSong ? 'fill:var(--color-iris);color:var(--color-iris)' : '') +
        '"></svg>' +
        (isLikedSong ? 'Unlike' : 'Like') +
        '</div>' +
        '<div class="m-context-divider"></div>' +
        '<div class="m-context-item" data-cm="artist"><svg data-lucide="user"></svg>Go to artist</div>';
    } else if (card.hasAttribute('data-artist-id')) {
      items =
        '<div class="m-context-item" data-cm="artist-open"><svg data-lucide="user"></svg>View artist</div>';
    } else if (card.hasAttribute('data-playlist-id')) {
      items =
        '<div class="m-context-item" data-cm="playlist-open"><svg data-lucide="list"></svg>View playlist</div>';
    } else if (card.hasAttribute('data-album-id')) {
      items =
        '<div class="m-context-item" data-cm="album-open"><svg data-lucide="album"></svg>View album</div>';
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
    if ((window as any).lucide)
      (window as any).lucide.createIcons({ icons: (window as any).lucide.icons }, menu);
  }

  document.addEventListener('click', e => {
    const menu = document.getElementById('m-context-menu');
    if (!menu || !menu.classList.contains('show')) return;
    if ((menu as any)._trackData) {
      if (!(e.target as HTMLElement).closest('#m-context-menu')) {
        menu.classList.remove('show');
        delete (menu as any)._trackBtn;
      }
      return;
    }
    const item = (e.target as HTMLElement).closest('[data-cm]');
    if (!item) {
      menu.classList.remove('show');
      delete (menu as any)._trackBtn;
      return;
    }
    e.stopPropagation();
    const action = (item as HTMLElement).dataset.cm;
    const c = contextCard;
    menu.classList.remove('show');
    delete (menu as any)._trackBtn;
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
        try {
          var s = JSON.parse(c.getAttribute('data-play')!);
          toggleLiked(s);
        } catch (e) {}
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

  document.addEventListener('contextmenu', e => {
    const card = (e.target as HTMLElement).closest(
      '[data-play], [data-artist-id], [data-playlist-id], [data-album-id]',
    );
    if (card) {
      showContextMenu(e, card);
      return;
    }
    document.getElementById('m-context-menu')?.classList.remove('show');
  });

  async function initPlayer() {
    await migrateLegacyMusicDb();
    likedSongs = (await dbGet<Song[]>('likedSongs')) || [];
    const saved = await dbGet<any>('player');
    if (saved) {
      queue = (saved.queue || []).filter(Boolean).map(function (q: any) {
        q.artist = artistName(q.artist);
        return q;
      });
      queueIdx = saved.queueIdx ?? -1;
      shuffled = saved.shuffled || false;
      repeatMode = saved.repeatMode ?? (saved.repeated ? 1 : 0);
      syncRepeatButtons();
      syncShuffle();
      lastPlayed = saved.lastPlayed || [];
      playedIds = saved.playedIds || [];
      liked = saved.currentSong ? isLiked(saved.currentSong.id) : false;
      setVolume(saved.volume ?? 1);
      audio.playbackRate = saved.playbackRate || 1;
      updateSpeedButton();
      setSleepMode(0);
      if (saved.currentSong) {
        const s = saved.currentSong;
        s.artist =
          typeof s.artist === 'object' && s.artist ? s.artist.name || '' : String(s.artist || '');
        queue = saved.queue || [];
        queueIdx = saved.queueIdx ?? -1;
        if (queueIdx >= queue.length) queueIdx = -1;
        isActive = true;
        ui.nameSm!.textContent = s.name;
        ui.artistSm!.textContent = s.artist;
        if ((s as any).artistId) {
          ui.artistSm!.setAttribute('data-artist-id', String((s as any).artistId));
          addArtistClickListener(ui.artistSm!);
        }
        ui.fsName!.textContent = s.name;
        ui.fsArtist!.textContent = s.artist;
        ui.fsLyricsTrack.textContent = `${s.name} · ${s.artist}`;
        if ((s as any).artistId) {
          ui.fsArtist!.setAttribute('data-artist-id', String((s as any).artistId));
          addArtistClickListener(ui.fsArtist!);
        }
        if (s.img) {
          setCover(s.img);
        } else {
          setNoCover();
        }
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
        syncShuffle();
      }
      syncRepeatButtons();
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
    if (e.key === 'Escape') {
      if (ui.searchResults) ui.searchResults.style.display = 'none';
      ui.searchInput?.blur();
    }
    if (e.key === 'Enter') {
      const q = ui.searchInput.value.trim();
      if (q) {
        ui.searchResults.style.display = 'none';
        ui.searchInput.blur();
        window.__go('/music/search?q=' + encodeURIComponent(q));
      }
    }
  });
  document.addEventListener('click', e => {
    if (!(e.target as HTMLElement).closest('.m-search-wrap') && ui.searchResults)
      ui.searchResults.style.display = 'none';
  });
  document.addEventListener(
    'click',
    function (e) {
      var btn = (e.target as HTMLElement).closest('.m-play-btn');
      if (!btn) return;
      var card = btn.closest('[data-play]');
      if (!card) return;
      e.stopPropagation();
      try {
        var s = JSON.parse(card.getAttribute('data-play')!);
        var cur = queue[queueIdx];
        if (cur && String(cur.id) === String(s.id)) {
          togglePlay();
        } else if (s) {
          enqueueSong(s, { play: true });
          playSong(s);
          renderQueue();
          saveState();
        }
      } catch (e) {}
    },
    true,
  );

  el('m-player-controls').addEventListener('click', e => {
    const svg = (e.target as HTMLElement).closest('svg');
    if (!svg) return;
    e.stopPropagation();
    if (svg.id === 'm-shuffle') {
      shuffled = !shuffled;
      syncShuffle();
      saveState();
    } else if (svg.id === 'm-repeat') {
      repeatMode = (repeatMode + 1) % 3;
      syncRepeatButtons();
      saveState();
    } else if (svg.id === 'm-skip-back') playPrev();
    else if (svg.id === 'm-skip-fwd') playNext();
  });

  el('m-fs-controls').addEventListener('click', e => {
    const svg = (e.target as HTMLElement).closest('svg');
    if (!svg) return;
    e.stopPropagation();
    if (svg.id === 'm-fs-shuffle') {
      shuffled = !shuffled;
      syncShuffle();
      saveState();
    } else if (svg.id === 'm-fs-repeat') {
      repeatMode = (repeatMode + 1) % 3;
      syncRepeatButtons();
      saveState();
    } else if (svg.id === 'm-fs-skip-back') playPrev();
    else if (svg.id === 'm-fs-skip-fwd') playNext();
    else if (svg.id === 'm-fs-lyrics-toggle') toggleLyrics();
  });

  document.querySelectorAll('.m-pb-play, .m-fs-play').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      togglePlay();
    });
  });

  ui.likeBtn.addEventListener('click', e => {
    e.stopPropagation();
    liked = !liked;
    ui.likeBtn.classList.toggle('liked', liked);
    var cur = queue[queueIdx];
    if (cur) {
      toggleLiked(cur);
    }
    syncCardHearts();
  });
  ui.timeElapsed.addEventListener('click', e => {
    e.stopPropagation();
    showRemaining = !showRemaining;
    updateProgress();
  });
  ui.timeTotal.addEventListener('click', e => {
    e.stopPropagation();
    showRemaining = !showRemaining;
    updateProgress();
  });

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
    if (svg.id === 'm-fs-toggle') {
      openFs();
    }
  });

  document.getElementById('m-fs-lyrics-close')?.addEventListener('click', e => {
    e.stopPropagation();
    toggleLyrics();
  });
  document.getElementById('m-fs-speed')?.addEventListener('click', e => {
    e.stopPropagation();
    cycleSpeed();
  });
  document.getElementById('m-fs-sleep')?.addEventListener('click', e => {
    e.stopPropagation();
    cycleSleep();
  });

  el('m-volume-wrap').addEventListener('click', e => {
    const svg = (e.target as HTMLElement).closest('svg');
    if (!svg) return;
    if (audio.volume > 0) {
      audio.dataset.prevVol = String(audio.volume);
      setVolume(0);
    } else {
      setVolume(parseFloat(audio.dataset.prevVol || '1'));
    }
  });
  ui.fsVolWrap.addEventListener('click', e => {
    const svg = (e.target as HTMLElement).closest('svg');
    if (!svg) return;
    if (audio.volume > 0) {
      audio.dataset.prevVol = String(audio.volume);
      setVolume(0);
    } else {
      setVolume(parseFloat(audio.dataset.prevVol || '1'));
    }
  });

  fsBack.addEventListener('click', () => closeFs());

  function openFs() {
    if (ui.fsArtImg.src && ui.fsArtImg.style.display !== 'none') fs.classList.add('has-bg');
    fs.classList.add('open');
    document.body.style.overflow = 'hidden';
    document.getElementById('m-nav-btns')?.classList.add('fs-open');
    if ((window as any).lucide)
      (window as any).lucide.createIcons({ icons: (window as any).lucide.icons }, fs);
    syncLyricsVisibility();
    if (lrcIdx >= 0) requestAnimationFrame(() => scrollToLine(lrcIdx));
  }
  function closeFs() {
    fs.classList.remove('open');
    document.body.style.overflow = '';
    document.getElementById('m-nav-btns')?.classList.remove('fs-open');
  }

  audio.addEventListener('error', () =>
    handlePlaybackFailure('Playback error — try a different track'),
  );
  audio.addEventListener('loadedmetadata', () => {
    const dur = audio.duration;
    if (dur && isFinite(dur)) {
      ui.timeTotal.textContent = (showRemaining ? '-' : '') + fmt(dur);
      ui.fsTimeTotal.textContent = (showRemaining ? '-' : '') + fmt(dur);
    }
  });
  audio.addEventListener('canplay', function () {
    clearLoadTimer();
    playbackFailCount = 0;
    updatePlayIcon();
    syncPlayBtns();
  });
  audio.addEventListener('playing', function () {
    clearLoadTimer();
    playbackFailCount = 0;
    updatePlayIcon();
    syncPlayBtns();
  });
  audio.addEventListener('pause', function () {
    updatePlayIcon();
    syncPlayBtns();
    stopViz();
  });
  audio.addEventListener('timeupdate', updateProgress);
  audio.addEventListener('play', function () {
    syncPlayBtns();
    startViz();
    if (!rafRunning) {
      rafRunning = true;
      requestAnimationFrame(function loop() {
        updateProgress();
        if (!audio.paused) requestAnimationFrame(loop);
        else rafRunning = false;
      });
    }
  });
  audio.addEventListener('ended', () => {
    stopViz();
    if (sleepMode === 4) {
      audio.pause();
      setSleepMode(0);
      updatePlayIcon();
      return;
    }
    playNext();
  });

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
      const cur = queue[queueIdx];
      if (cur && audio.src && String(cur.id) === String(s.id)) {
        togglePlay();
        return;
      }
      enqueueSong(s, { play: true });
      playSong(s);
      renderQueue();
      saveState();
    }
  }) as EventListener);

  window.addEventListener('m-queue', ((e: CustomEvent) => {
    const s = e.detail;
    if (s && s.id) {
      enqueueSong(s);
      renderQueue();
      saveState();
    }
  }) as EventListener);

  function qArtist(s: any): string {
    return typeof s.artist === 'object' && s.artist ? s.artist.name || '' : s.artist || '';
  }

  function renderQueue(): void {
    const list = document.getElementById('m-queue-list');
    if (!list) return;
    let html = '';
    if (!queue.length) {
      html =
        '<div style="padding:24px 16px;text-align:center;color:var(--color-text-muted);font-size:13px;">Queue is empty</div>';
    } else if (queueIdx < 0 || !queue[queueIdx]) {
      html =
        '<div style="padding:24px 16px;text-align:center;color:var(--color-text-muted);font-size:13px;">No song playing</div>';
    } else {
      html += '<div class="m-queue-section-label">Now Playing</div>';
      const cur = queue[queueIdx];
      html +=
        '<div class="m-queue-item active" data-qi="' +
        queueIdx +
        '">' +
        '<img src="' +
        proxyImg(cur.img) +
        '" alt="" loading="lazy" />' +
        '<div class="m-queue-info">' +
        '<div class="m-queue-name">' +
        esc(cur.name) +
        '</div>' +
        '<div class="m-queue-artist">' +
        esc(qArtist(cur)) +
        '</div>' +
        '</div>' +
        '<button class="m-queue-remove" data-qi="' +
        queueIdx +
        '"><svg data-lucide="x" width="14" height="14"></svg></button>' +
        '</div>';
      const upNext = [];
      for (var i = queueIdx + 1; i < queue.length; i++) upNext.push(i);
      if (upNext.length) {
        html += '<div class="m-queue-section-label">Up Next</div>';
        upNext.forEach(function (idx) {
          var s = queue[idx];
          html +=
            '<div class="m-queue-item' +
            (s._auto ? ' m-queue-auto' : '') +
            '" draggable="true" data-qi="' +
            idx +
            '">' +
            '<span class="m-queue-drag"><svg data-lucide="grip-vertical" width="14" height="14"></svg></span>' +
            '<img src="' +
            proxyImg(s.img) +
            '" alt="" loading="lazy" />' +
            '<div class="m-queue-info">' +
            '<div class="m-queue-name">' +
            esc(s.name) +
            '</div>' +
            '<div class="m-queue-artist">' +
            esc(qArtist(s)) +
            '</div>' +
            '</div>' +
            '<button class="m-queue-remove" data-qi="' +
            idx +
            '"><svg data-lucide="x" width="14" height="14"></svg></button>' +
            '</div>';
        });
      }
    }
    list.innerHTML = html;

    list.querySelectorAll<HTMLElement>('.m-queue-item:not(.m-queue-suggestion-item)').forEach(item => {
      if (item.dataset.bound) return;
      item.dataset.bound = '1';
      item.addEventListener('click', function (e) {
        if ((e.target as HTMLElement).closest('.m-queue-remove')) return;
        const i = parseInt((this as HTMLElement).dataset.qi!);
        if (!isNaN(i) && i >= 0 && i < queue.length) {
          if (i === queueIdx) {
            togglePlay();
            return;
          }
          queueIdx = i;
          playSong(queue[queueIdx]);
          renderQueue();
        }
      });
    });

    list.querySelectorAll<HTMLElement>('.m-queue-remove').forEach(btn => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', function (e) {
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
          if (!queue.length) {
            queueIdx = -1;
            audio.pause();
            updateUI();
          } else if (wasCurrent && queueIdx >= 0) playSong(queue[queueIdx]);
          saveState();
          renderQueue();
          if (wasAuto) fetchOneSuggestion();
        }
      });
    });

    setupDragReorder(list);
    if ((window as any).lucide)
      (window as any).lucide.createIcons({ icons: (window as any).lucide.icons }, list);
  }

  let dragSrc: HTMLElement | null = null;

  function setupDragReorder(container: HTMLElement): void {
    container.querySelectorAll<HTMLElement>('[draggable="true"]').forEach(el => {
      if (el.dataset.drag) return;
      el.dataset.drag = '1';
      el.addEventListener('dragstart', function (e) {
        dragSrc = this as HTMLElement;
        (this as HTMLElement).classList.add('dragging');
        e.dataTransfer!.effectAllowed = 'move';
      });
      el.addEventListener('dragend', function () {
        (this as HTMLElement).classList.remove('dragging');
        container.querySelectorAll<HTMLElement>('.drag-over').forEach(d => d.classList.remove('drag-over'));
      });
      el.addEventListener('dragover', function (e) {
        e.preventDefault();
        e.dataTransfer!.dropEffect = 'move';
        container.querySelectorAll('.drag-over').forEach(d => d.classList.remove('drag-over'));
        (this as HTMLElement).classList.add('drag-over');
      });
      el.addEventListener('dragleave', function () {
        (this as HTMLElement).classList.remove('drag-over');
      });
      el.addEventListener('drop', function (e) {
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

  const SUGGESTION_BUFFER = 8;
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
    const exclude = [...new Set([...queue.map(s => s.id), ...lastPlayed.map(s => s.id), tid])]
      .slice(0, 50)
      .join(',');
    const history = playedIds.slice(0, -1).join(',');
    let url = `/api/media/suggestions?trackId=${tid}&limit=${need}`;
    if (history) url += '&playedIds=' + history;
    if (exclude) url += '&exclude=' + exclude;
    fetchWithTimeout(url, { signal: suggestionAbort.signal })
      .then(r => r.json())
      .then(data => {
        if (suggestionAbort?.signal.aborted) return;
        if (!data || data.error) return;
        const newSongs = data.map((t: any) => ({
          id: t.id,
          name: t.title,
          artist: t.artist,
          img: t.cover || t.coverUrl || '',
          coverUrl: t.coverUrl || '',
          preview: '',
          duration: t.duration || 0,
          artistId: t.artistId || (typeof t.artist === 'object' && t.artist ? t.artist.id : 0),
        }));
        newSongs.forEach((song: any) => enqueueSong(song, { auto: true }));
        renderQueue();
      })
      .catch(e => {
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
    const exclude = [...new Set([...queue.map(s => s.id), ...lastPlayed.map(s => s.id), tid])]
      .slice(0, 50)
      .join(',');
    fetchWithTimeout(`/api/media/suggestions?trackId=${tid}&limit=1&exclude=${exclude}`, {
      signal: suggestionAbort.signal,
    })
      .then(r => r.json())
      .then(data => {
        if (suggestionAbort?.signal.aborted) return;
        if (!data || data.error || !data[0]) return;
        const t = data[0];
        const song = {
          id: t.id,
          name: t.title,
          artist: t.artist,
          img: t.cover || t.coverUrl || '',
          coverUrl: t.coverUrl || '',
          preview: '',
          duration: t.duration || 0,
          artistId: t.artistId || (typeof t.artist === 'object' && t.artist ? t.artist.id : 0),
        };
        enqueueSong(song, { auto: true });
        renderQueue();
      })
      .catch(e => {
        if (e?.name === 'AbortError') return;
        console.error('fetchOneSuggestion error:', e);
      });
  }

  document.getElementById('m-queue-clear')?.addEventListener('click', function () {
    queue = [];
    queueIdx = -1;
    audio.pause();
    updateUI();
    saveState();
    renderQueue();
  });

  document.addEventListener('click', function (e) {
    const panel = document.getElementById('m-queue-panel')!;
    const btn = document.getElementById('m-queue-btn')!;
    if (
      panel.classList.contains('open') &&
      e.target !== btn &&
      !btn.contains(e.target as Node) &&
      !panel.contains(e.target as Node)
    ) {
      panel.classList.remove('open');
      btn.classList.remove('on');
    }
  });

  let lrcLines: LrcLine[] = [];
  let lrcIdx = -1;
  let lrcSong = '';
  let lyricsVisible = false;
  const lyricsCache = new Map<string, { syncedLyrics: string; plainLyrics: string }>();

  let lrcRowCache: HTMLElement[] = [];
  let lrcWordEls: HTMLElement[][] = [];
  let lrcScrollEl: HTMLElement | null = null;
  let lrcLastScroll = -1;
  let lrcSyncOff = 0.15;

  function lyricOffset(): number {
    return lrcSyncOff;
  }

  function setLyricsMessage(message: string) {
    const el = document.getElementById('m-fs-lyrics');
    if (!el) return;
    lrcScrollEl = el;
    el.innerHTML =
      '<div class="m-fs-lyrics-empty">' +
      '<svg data-lucide="music" width="28" height="28"></svg>' +
      '<span>' +
      h(message) +
      '</span></div>';
    lrcRowCache = [];
    lrcWordEls = [];
    lrcLastScroll = -1;
    if ((window as any).lucide)
      (window as any).lucide.createIcons({ icons: (window as any).lucide.icons }, el);
    syncLyricsVisibility();
  }

  function syncLyricsVisibility() {
    const fs2 = document.getElementById('m-fs');
    ['m-fs-lyrics-toggle'].forEach(id => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.classList.toggle('on', lyricsVisible);
      btn.classList.remove('disabled');
      btn.setAttribute('aria-disabled', 'false');
    });
    if (!fs2) return;
    fs2.classList.add('has-lyrics');
    fs2.classList.toggle('lyrics-hidden', !lyricsVisible);
  }

  function renderLyrics(lines: LrcLine[]) {
    const el = document.getElementById('m-fs-lyrics');
    const fs2 = document.getElementById('m-fs');
    if (!el) return;
    lrcScrollEl = el;
    lrcLastScroll = -1;

    if (!lines.length) {
      setLyricsMessage('Lyrics unavailable for this track.');
      return;
    }

    fs2?.classList.add('has-lyrics');
    lrcWordEls = [];
    const rows: HTMLElement[] = [];
    lines.forEach((line, i) => {
      const row = document.createElement('div');
      row.className = 'm-fs-lyrics-line';
      row.dataset.li = String(i);
      const wordEls: HTMLElement[] = [];
      if (line.words.length) {
        line.words.forEach((w, wi) => {
          const word = document.createElement('span');
          word.className = 'm-fs-lyrics-word';
          word.dataset.wi = String(wi);
          for (const ch of w.text) {
            const letter = document.createElement('span');
            letter.className = 'm-fs-lyrics-letter';
            letter.textContent = ch;
            word.appendChild(letter);
          }
          row.appendChild(word);
          if (wi < line.words.length - 1) row.appendChild(document.createTextNode(' '));
          wordEls.push(word);
        });
      } else {
        const plain = document.createElement('span');
        plain.className = 'm-fs-lyrics-plain';
        plain.textContent = line.plainText;
        row.appendChild(plain);
      }
      rows.push(row);
      lrcWordEls.push(wordEls);
    });
    el.replaceChildren(...rows);
    lrcRowCache = rows;
    lrcIdx = -1;
    syncLyricsVisibility();
    syncLyrics();
    if (!audio.paused && !lrcRafId) lrcRafId = requestAnimationFrame(lrcLoop);
  }

  function seekToWord(lineIdx: number, wordIdx: number) {
    const line = lrcLines[lineIdx];
    if (!line) return;
    let t = line.time;
    if (line.words.length && wordIdx >= 0) {
      const w = line.words[wordIdx];
      t = (w && w.time != null ? w.time : line.time) - lyricOffset();
      if (t < 0) t = 0;
    }
    audio.currentTime = t;
  }

  function toggleLyrics() {
    lyricsVisible = !lyricsVisible;
    syncLyricsVisibility();
    if (lyricsVisible && lrcIdx >= 0) requestAnimationFrame(() => scrollToLine(lrcIdx));
  }

  function scrollToLine(idx: number) {
    if (!lrcScrollEl || idx < 0 || !lyricsVisible) return;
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

  function wordEndTime(line: LrcLine, w: number): number {
    const ws = line.words;
    if (w + 1 < ws.length) return ws[w + 1].time;
    return Math.max(ws[w].time + 0.6, line.endTime);
  }

  function litWord(lineIdx: number, wordIdx: number, frac: number) {
    const wordEl = lrcWordEls[lineIdx]?.[wordIdx];
    if (!wordEl) return;
    const letters = Array.from(wordEl.children) as HTMLElement[];
    const n = letters.length;
    if (!n) return;
    const lit = Math.min(n, Math.max(0, Math.floor(frac * n)));
    for (let i = 0; i < n; i++) letters[i].classList.toggle('lit', i < lit);
  }

  function syncLyrics() {
    if (!lrcLines.length || !lrcRowCache.length) return;
    const t = audio.currentTime + lyricOffset();
    const next = Math.max(
      0,
      lrcLines.findLastIndex(l => l.time <= t),
    );

    if (next !== lrcIdx) {
      lrcIdx = next;
      lrcRowCache.forEach((row, i) => {
        row.classList.toggle('active', i === lrcIdx);
        row.classList.toggle('past', i < lrcIdx);
        row.classList.toggle('future', i > lrcIdx);
      });
      for (let i = 0; i < lrcWordEls.length; i++) {
        const words = lrcWordEls[i];
        if (!words) continue;
        const done = i < lrcIdx ? 1 : 0;
        for (let w = 0; w < words.length; w++) litWord(i, w, done);
      }
      scrollToLine(lrcIdx);
    }

    const line = lrcLines[lrcIdx];
    if (!line || !line.words.length) return;
    const words = lrcWordEls[lrcIdx];
    if (!words) return;
    for (let w = 0; w < line.words.length; w++) {
      const word = line.words[w];
      const end = wordEndTime(line, w);
      if (t >= end) litWord(lrcIdx, w, 1);
      else if (t >= word.time)
        litWord(lrcIdx, w, (t - word.time) / Math.max(0.001, end - word.time));
      else litWord(lrcIdx, w, 0);
    }
  }

  async function loadLyrics(name: string, artist: string) {
    const key = `${name}::${artist}`;
    if (lrcSong === key) return;
    lrcSong = key;
    lrcLines = [];
    lrcIdx = -1;

    const cached = lyricsCache.get(key);
    if (cached) {
      lrcLines = cached.syncedLyrics
        ? parseLrc(cached.syncedLyrics, audio.duration || 0)
        : parsePlainLyrics(cached.plainLyrics || '');
      renderLyrics(lrcLines);
      return;
    }

    setLyricsMessage('Loading lyrics...');
    try {
      const res = await fetchWithTimeout(
        `/api/media/lyrics?title=${encodeURIComponent(name)}&artist=${encodeURIComponent(artist)}`,
      );
      if (!res.ok) {
        if (lrcSong === key) setLyricsMessage('Lyrics unavailable for this track.');
        return;
      }
      const data = await res.json();
      if (lrcSong !== key) return;
      const payload = {
        syncedLyrics: data.syncedLyrics || '',
        plainLyrics: data.plainLyrics || '',
      };
      lyricsCache.set(key, payload);
      lrcLines = payload.syncedLyrics
        ? parseLrc(payload.syncedLyrics, audio.duration || 0)
        : parsePlainLyrics(payload.plainLyrics);
      renderLyrics(lrcLines);
    } catch {
      if (lrcSong === key) setLyricsMessage('Lyrics unavailable for this track.');
    }
  }

  let lrcRafId = 0;
  function lrcLoop() {
    if (lrcLines.length) syncLyrics();
    lrcRafId = requestAnimationFrame(lrcLoop);
  }
  audio.addEventListener('play', () => {
    if (!lrcRafId) lrcRafId = requestAnimationFrame(lrcLoop);
  });
  audio.addEventListener('pause', () => {
    cancelAnimationFrame(lrcRafId);
    lrcRafId = 0;
  });
  audio.addEventListener('ended', () => {
    cancelAnimationFrame(lrcRafId);
    lrcRafId = 0;
  });

  document.getElementById('m-fs-lyrics')?.addEventListener('click', e => {
    const wordEl = (e.target as HTMLElement).closest<HTMLElement>('.m-fs-lyrics-word');
    const row = (e.target as HTMLElement).closest<HTMLElement>('.m-fs-lyrics-line');
    if (!row) return;
    const lineIdx = Number(row.dataset.li);
    const wi = wordEl ? Number(wordEl.dataset.wi) : -1;
    if (wi >= 0) seekToWord(lineIdx, wi);
    else {
      const line = lrcLines[lineIdx];
      if (line) {
        audio.currentTime = Math.max(0, line.time - lyricOffset());
        syncLyrics();
      }
    }
  });

  let lyricFontPx = 24;

  function setLyricFontSize(px: number) {
    lyricFontPx = Math.round(px);
    const el = document.getElementById('m-fs-lyrics');
    if (el) el.style.setProperty('--lyric-fs', lyricFontPx + 'px');
    dbSet('lyricFontSize', lyricFontPx).catch(() => {});
  }

  document.getElementById('m-lyric-size-plus')?.addEventListener('click', () => {
    setLyricFontSize(lyricFontPx + 2);
  });
  document.getElementById('m-lyric-size-minus')?.addEventListener('click', () => {
    setLyricFontSize(lyricFontPx - 2);
  });

  (async () => {
    try {
      const size = await dbGet<number>('lyricFontSize');
      if (size) setLyricFontSize(size);
    } catch {}
  })();

  document.addEventListener('astro:after-swap', function () {
    document.getElementById('m-showall')?.classList.remove('open');
    document.getElementById('m-context-menu')?.classList.remove('show');
    if (ui.searchResults) ui.searchResults.style.display = 'none';
    var sp = new URLSearchParams(window.location.search);
    if (ui.searchInput) ui.searchInput.value = sp.get('q') || '';
    if (document.getElementById('m-home')) loadHome();
    syncPlayingRows();
  });

  const vizCanvas = document.getElementById('m-fs-viz') as HTMLCanvasElement | null;
  let vizCtx: AudioContext | null = null;
  let vizAnalyser: AnalyserNode | null = null;
  let vizData: Uint8Array<ArrayBuffer> | null = null;
  let vizRafId = 0;
  let vizFallback = false;

  function ensureVisualizer() {
    if (vizAnalyser || vizFallback || !vizCanvas) return;
    try {
      const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!AC) throw new Error('no audio context');
      const ctx: AudioContext = new AC();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.72;
      const src = ctx.createMediaElementSource(audio);
      src.connect(analyser);
      analyser.connect(ctx.destination);
      vizCtx = ctx;
      vizAnalyser = analyser;
      vizData = new Uint8Array(analyser.frequencyBinCount);
      sizeViz();
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    } catch (e) {
      vizFallback = true;
    }
  }

  function sizeViz() {
    if (!vizCanvas) return;
    const dpr = window.devicePixelRatio || 1;
    vizCanvas.width = (vizCanvas.clientWidth || 300) * dpr;
    vizCanvas.height = (vizCanvas.clientHeight || 60) * dpr;
  }

  function drawViz() {
    if (!vizCanvas || !vizAnalyser || !vizData) return;
    const c = vizCanvas;
    const ctx2 = c.getContext('2d');
    if (!ctx2) return;
    const dpr = window.devicePixelRatio || 1;
    ctx2.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = c.clientWidth || 300;
    const h = c.clientHeight || 60;
    ctx2.clearRect(0, 0, w, h);
    if (audio.paused || !audio.src || !isActive) {
      c.parentElement?.classList.remove('viz-on');
      return;
    }
    vizAnalyser.getByteFrequencyData(vizData);
    c.parentElement?.classList.add('viz-on');
    const n = 28;
    const bw = w / n;
    const maxIdx = Math.max(1, Math.floor(vizData.length / 3));
    for (let i = 0; i < n; i++) {
      const v = vizData[Math.min(maxIdx, Math.floor((i / n) * maxIdx) + 1)] / 255;
      const bh = Math.max(2, v * (h - 2));
      const x = i * bw + bw * 0.18;
      const grad = ctx2.createLinearGradient(0, h, 0, h - bh);
      grad.addColorStop(0, 'rgba(255,255,255,0.3)');
      grad.addColorStop(1, 'rgba(255,255,255,0.95)');
      ctx2.fillStyle = grad;
      ctx2.beginPath();
      if (typeof (ctx2 as any).roundRect === 'function') (ctx2 as any).roundRect(x, h - bh, bw * 0.64, bh, 3);
      else ctx2.rect(x, h - bh, bw * 0.64, bh);
      ctx2.fill();
    }
  }

  function vizLoop() {
    drawViz();
    if (!audio.paused) vizRafId = requestAnimationFrame(vizLoop);
    else vizRafId = 0;
  }

  function startViz() {
    if (vizFallback) return;
    ensureVisualizer();
    if (!vizAnalyser) return;
    sizeViz();
    vizCtx?.resume?.().catch(() => {});
    if (!vizRafId) vizRafId = requestAnimationFrame(vizLoop);
  }

  function stopViz() {
    if (vizRafId) {
      cancelAnimationFrame(vizRafId);
      vizRafId = 0;
    }
    vizCanvas?.parentElement?.classList.remove('viz-on');
  }

  window.addEventListener('resize', sizeViz);

  document.addEventListener('keydown', e => {
    const t = e.target as HTMLElement;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || (t as any).isContentEditable))
      return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    switch (e.key) {
      case ' ':
        e.preventDefault();
        togglePlay();
        break;
      case 'ArrowRight':
        if (audio.src && !isDragging) {
          e.preventDefault();
          audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 5);
        }
        break;
      case 'ArrowLeft':
        if (audio.src) {
          e.preventDefault();
          audio.currentTime = Math.max(0, audio.currentTime - 5);
        }
        break;
      case 'ArrowUp':
        e.preventDefault();
        setVolume(Math.min(1, audio.volume + 0.05));
        break;
      case 'ArrowDown':
        e.preventDefault();
        setVolume(Math.max(0, audio.volume - 0.05));
        break;
      case 'f':
      case 'F':
        e.preventDefault();
        if (fs.classList.contains('open')) closeFs();
        else openFs();
        break;
      case 'l':
      case 'L':
        if (fs.classList.contains('open')) {
          e.preventDefault();
          toggleLyrics();
        }
        break;
    }
  });
}
