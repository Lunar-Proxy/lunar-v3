// @ts-nocheck - extracted verbatim from page inline scripts
  import { esc, proxyImg } from '../cards.js';

  function fmtDur(s) {
    if (!s) return '0:00';
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return m + ':' + (sec < 10 ? '0' : '') + sec;
  }

  function fetchJSON(url, ms) {
    var c = new AbortController();
    setTimeout(function () {
      c.abort();
    }, ms || 12000);
    return fetch(url, { signal: c.signal }).then(function (r) {
      if (!r.ok) throw new Error('Failed');
      return r.json();
    });
  }
  async function loadPlaylist() {
    var container = document.getElementById('m-playlist-page');
    if (!container) return;
    var id = container.getAttribute('data-playlist-id');
    try {
      var data = await fetchJSON('/api/media/playlist-info?id=' + id, 20000);
      renderPlaylist(container, data);
    } catch (e) {
      console.error('loadPlaylist error:', e.name === 'AbortError' ? 'Timed out' : e);
      var c = document.getElementById('m-playlist-page');
      if (c)
        c.innerHTML =
          '<div class="m-playlist-loading">' +
          (e.name === 'AbortError' ? 'Timed out. Try again.' : 'Failed to load playlist.') +
          '</div>';
    }
  }

  function renderPlaylist(container, data) {
    const info = data.info;
    if (!info) {
      container.innerHTML = '<div class="m-playlist-loading">Playlist not found.</div>';
      return;
    }

    let html =
      '<div class="m-playlist-header">' +
      '<div class="m-playlist-header-img"><img src="' +
      esc(proxyImg(info.coverXL || info.coverUrl || '')) +
      '" alt="" /></div>' +
      '<div class="m-playlist-header-info">' +
      '<div class="m-playlist-header-label">Playlist</div>' +
      '<h1 class="m-playlist-header-name">' +
      esc(info.title) +
      '</h1>' +
      (info.description ? '<div class="m-playlist-header-desc">' + esc(info.description) + '</div>' : '') +
      '<div class="m-playlist-header-stats">' +
      (info.creator ? esc(info.creator) + ' · ' : '') +
      info.nb_tracks +
      ' songs' +
      (info.duration ? ' · ' + fmtDur(info.duration) : '') +
      '</div></div></div>';

    html += '<div class="m-playlist-divider"></div>';

    if (data.tracks?.length) {
      html += '<div class="m-playlist-tracklist">';
      data.tracks.forEach(function (t, i) {
        var artistName = typeof t.artist === 'object' && t.artist ? t.artist.name || '' : t.artist || '';
        var artistId2 = t.artistId || (typeof t.artist === 'object' && t.artist ? t.artist.id : 0);
        var trackData = JSON.stringify({
          id: t.id,
          name: t.title,
          artist: artistName,
          img: t.cover || t.coverUrl || info.coverUrl || info.coverXL || '',
          coverUrl: t.coverUrl || info.coverUrl || info.coverXL || '',
          artistId: artistId2,
        }).replace(/'/g, '&#39;');
        t.artist = artistName;
        var cover = t.cover || t.coverUrl || info.coverUrl || info.coverXL || '';
        html +=
          '<div class="m-playlist-track" data-play=\'' +
          trackData +
          "'>" +
          '<div class="m-playlist-track-num">' +
          (i + 1) +
          '</div>' +
          '<div class="m-playlist-track-img">' +
          (cover ? '<img src="' + esc(proxyImg(cover)) + '" alt="" />' : '') +
          '</div>' +
          '<div class="m-playlist-track-info">' +
          '<div class="m-playlist-track-title">' +
          esc(t.title) +
          '</div>' +
          '<div class="m-playlist-track-artist">' +
          esc(t.artist) +
          '</div>' +
          '</div>' +
          '<div class="m-playlist-track-duration">' +
          fmtDur(t.duration) +
          '</div>' +
          '<button type="button" class="m-playlist-track-menu" data-track=\'' +
          trackData +
          '\'><svg data-lucide="more-horizontal"></svg></button>' +
          '</div>';
      });
      html += '</div>';
    } else {
      html +=
        '<div style="padding:20px 0;color:var(--color-text-muted);font-size:14px;">No tracks in this playlist.</div>';
    }

    container.innerHTML = html;
    if (window.lucide) window.lucide.createIcons({ icons: window.lucide.icons });
    attachListeners(container);
  }

  function attachListeners(container) {
    container.querySelectorAll('[data-play]').forEach(function (row) {
      if (row.dataset.bound) return;
      row.dataset.bound = '1';
      row.addEventListener('click', function (e) {
        if ((e.target as HTMLElement).closest('[data-artist-id], .m-playlist-track-menu')) return;
        try {
          var s = JSON.parse(row.getAttribute('data-play'));
          window.dispatchEvent(new CustomEvent('m-play', { detail: s }));
        } catch (err) {
          console.error(err);
        }
      });
    });

    container.querySelectorAll('[data-artist-id]').forEach(function (el) {
      if (el.dataset.bound) return;
      el.dataset.bound = '1';
      el.addEventListener('click', function (e) {
        e.stopPropagation();
        var aid = el.getAttribute('data-artist-id');
        if (aid) window.__go('/music/artist/' + aid);
      });
    });

    container.querySelectorAll('.m-playlist-track-menu').forEach(function (btn) {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var row = btn.closest('[data-play]');
        if (!row) return;
        var rect = btn.getBoundingClientRect();
        row.dispatchEvent(
          new MouseEvent('contextmenu', {
            bubbles: true,
            cancelable: true,
            clientX: rect.right - 12,
            clientY: rect.bottom - 12,
          })
        );
      });
    });
  }

  loadPlaylist();
  document.addEventListener('astro:after-swap', loadPlaylist);
