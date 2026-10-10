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
  async function loadAlbum() {
    var container = document.getElementById('m-album-page');
    if (!container) return;
    var id = container.getAttribute('data-album-id');
    try {
      var data = await fetchJSON('/api/media/album-info?id=' + id);
      renderAlbum(container, data);
    } catch (e) {
      console.error('loadAlbum error:', e.name === 'AbortError' ? 'Timed out' : e);
      var c = document.getElementById('m-album-page');
      if (c)
        c.innerHTML =
          '<div class="m-album-loading">' +
          (e.name === 'AbortError' ? 'Timed out. Try again.' : 'Failed to load album.') +
          '</div>';
    }
  }

  function renderAlbum(container, data) {
    const info = data.info;
    if (!info) {
      container.innerHTML = '<div class="m-album-loading">Album not found.</div>';
      return;
    }

    let html =
      '<div class="m-album-header">' +
      '<div class="m-album-header-img"><img src="' +
      esc(proxyImg(info.coverXL || info.coverUrl || '')) +
      '" alt="" /></div>' +
      '<div class="m-album-header-info">' +
      '<div class="m-album-header-label">Album</div>' +
      '<h1 class="m-album-header-name">' +
      esc(info.title) +
      '</h1>' +
      '<div class="m-album-header-artist" data-artist-id="' +
      info.artistId +
      '">by ' +
      esc(info.artist) +
      '</div>' +
      '<div class="m-album-header-stats">' +
      info.nb_tracks +
      ' songs' +
      (info.duration ? ' · ' + fmtDur(info.duration) : '') +
      (info.release_date ? ' · ' + info.release_date : '') +
      '</div></div></div>';

    html += '<div class="m-album-divider"></div>';

    if (data.tracks?.length) {
      html += '<div class="m-album-tracklist">';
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
          '<div class="m-album-track" data-play=\'' +
          trackData +
          "'>" +
          '<div class="m-album-track-num">' +
          '<span class="m-album-track-num-text">' +
          (i + 1) +
          '</span><span class="m-eq" aria-hidden="true"><i></i><i></i><i></i></span></div>' +
          '<div class="m-album-track-cover">' +
          (cover ? '<img src="' + esc(proxyImg(cover)) + '" alt="" />' : '') +
          '</div>' +
          '<div class="m-album-track-info">' +
          '<div class="m-album-track-title">' +
          esc(t.title) +
          '</div>' +
          '<div class="m-album-track-artist">' +
          esc(t.artist) +
          '</div>' +
          '</div>' +
          '<div class="m-album-duration">' +
          fmtDur(t.duration) +
          '</div>' +
          '<button type="button" class="m-album-track-menu" data-track=\'' +
          trackData +
          '\'><svg data-lucide="more-horizontal"></svg></button>' +
          '</div>';
      });
      html += '</div>';
    } else {
      html +=
        '<div style="padding:20px 0;color:var(--color-text-muted);font-size:14px;">No tracks in this album.</div>';
    }

    container.innerHTML = html;
    if (window.lucide) window.lucide.createIcons({ icons: window.lucide.icons });
    attachListeners(container);
    if (window.__syncPlayingRows) window.__syncPlayingRows();
  }

  function attachListeners(container) {
    container.querySelectorAll('[data-play]').forEach(function (row) {
      if (row.dataset.bound) return;
      row.dataset.bound = '1';
      row.addEventListener('click', function (e) {
        if ((e.target as HTMLElement).closest('[data-artist-id], .m-album-track-menu')) return;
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

    container.querySelectorAll('.m-album-track-menu').forEach(function (btn) {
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

  loadAlbum();
  document.addEventListener('astro:after-swap', loadAlbum);
