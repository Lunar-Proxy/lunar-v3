// @ts-nocheck - extracted verbatim from page inline scripts
  import { esc, proxyImg, trackCard, artistCard, albumCard, sectionHTML } from '../cards.js';

  function initArtistPage() {
    const container = document.getElementById('m-artist-page');
    if (!container) return;
    const id = container.getAttribute('data-artist-id');
    if (!id) return;
    loadArtist(container, id);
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

  function jsonAttr(obj) {
    return JSON.stringify(obj).replace(/'/g, '\\u0027');
  }

  function fmtDuration(s) {
    s = Math.floor(s || 0);
    if (!s) return '';
    var m = Math.floor(s / 60);
    var sec = s % 60;
    return m + ':' + (sec < 10 ? '0' : '') + sec;
  }

  var allTrackRows = [];

  function trackRow(t, i) {
    var ta = typeof t.artist === 'object' && t.artist ? t.artist : { name: t.artist || '', id: t.artistId || 0 };
    var data = jsonAttr({
      id: t.id,
      name: t.title,
      artist: ta.name,
      img: t.cover || t.coverUrl || '',
      coverUrl: t.coverUrl || '',
      artistId: ta.id,
    });
    var img = proxyImg(t.cover || t.coverUrl || '');
    return (
      '<div class="m-track-row" data-play=\'' +
      data +
      "'>" +
      '<span class="m-track-num"><svg data-lucide="play" class="m-track-row-play"></svg><span class="m-track-num-text">' +
      (i + 1) +
      '</span><span class="m-eq" aria-hidden="true"><i></i><i></i><i></i></span></span>' +
      '<div class="m-track-img">' +
      (img ? '<img src="' + img + '" alt="" loading="lazy" />' : '<div class="m-track-img-ph">🎵</div>') +
      '</div>' +
      '<div class="m-track-info">' +
      '<div class="m-track-name">' +
      esc(t.title || '') +
      '</div>' +
      '<div class="m-track-artist">' +
      esc(ta.name) +
      '</div>' +
      '</div>' +
      '<button type="button" class="m-track-more" aria-label="More"><svg data-lucide="more-horizontal" width="18" height="18"></svg></button>' +
      '<span class="m-track-duration">' +
      fmtDuration(t.duration) +
      '</span>' +
      '</div>'
    );
  }

  async function loadArtist(container, id) {
    try {
      var data = await fetchJSON('/api/media/artist-info?id=' + id);
      renderArtist(container, data, id);
    } catch (e) {
      console.error('loadArtist error:', e.name === 'AbortError' ? 'Timed out' : e);
      container.innerHTML =
        '<div class="m-artist-loading">' +
        (e.name === 'AbortError' ? 'Timed out. Try again.' : 'Failed to load artist.') +
        '</div>';
    }
  }

  function renderArtist(container, data, id) {
    const info = data.info;
    if (!info) {
      container.innerHTML = '<div class="m-artist-loading">Artist not found.</div>';
      return;
    }

    let html =
      '<div class="m-artist-header">' +
      '<div class="m-artist-header-img"><img src="' +
      esc(proxyImg(info.pictureXL || info.coverUrl || '')) +
      '" alt="" /></div>' +
      '<div class="m-artist-header-info">' +
      '<div class="m-artist-header-label">Artist</div>' +
      '<h1 class="m-artist-header-name">' +
      esc(info.name) +
      '</h1>' +
      '<div class="m-artist-header-stats">' +
      (info.nb_fan ? info.nb_fan.toLocaleString() + ' fans' : '') +
      (info.nb_album ? ' · ' + info.nb_album + ' albums' : '') +
      '</div>' +
      (info.description ? '<div class="m-artist-desc">' + esc(info.description) + '</div>' : '') +
      '</div></div>';

    if (data.topTracks?.length) {
      allTrackRows = data.topTracks.map(function (t, i) {
        return trackRow(t, i);
      });
      html +=
        '<div class="m-popular">' +
        '<div class="m-section-header">' +
        '<div class="m-section-title">Popular</div>' +
        '</div>' +
        '<div class="m-track-list" id="m-artist-tracks">' +
        allTrackRows.slice(0, 10).join('') +
        '</div>';
      if (allTrackRows.length > 10) {
        html += '<button type="button" class="m-show-more" id="m-show-more-tracks">Show more</button>';
      }
    }

    if (data.albums?.length) {
      html += sectionHTML(
        'Albums',
        data.albums.map(function (a) {
          return albumCard({
            id: a.id,
            title: a.title,
            artist: info.name,
            coverUrl: a.coverUrl,
            release_date: a.release_date,
            nb_tracks: a.nb_tracks,
          });
        })
      );
    }

    if (data.radio?.length) {
      html += sectionHTML(
        'Artist Radio',
        data.radio.map(function (t) {
          var ta = typeof t.artist === 'object' && t.artist ? t.artist : { name: t.artist || '', id: t.artistId || 0 };
          var artistName = typeof ta === 'object' ? ta.name : ta;
          var artistId = typeof ta === 'object' ? ta.id : t.artistId || 0;
          return trackCard({
            id: t.id,
            title: t.title,
            artist: artistName,
            artistId: artistId,
            cover: t.cover || '',
            coverUrl: t.coverUrl || '',
          });
        })
      );
    }

    if (data.related?.length) {
      html += sectionHTML(
        'Fans Also Like',
        data.related.map(function (a) {
          return artistCard({ id: a.id, name: a.name, coverUrl: a.coverUrl, nb_fan: 0 });
        })
      );
    }

    container.innerHTML = html;
    container.querySelectorAll('.m-section').forEach(function (s) {
      var tEl = s.querySelector('.m-section-title');
      var title = tEl ? tEl.textContent : '';
      if (title === 'Albums') s.setAttribute('data-si', 'type=artistAlbums&id=' + id);
      else if (title === 'Artist Radio') s.setAttribute('data-si', 'type=artistRadio&id=' + id);
      else if (title === 'Fans Also Like') s.setAttribute('data-si', 'type=relatedArtists&id=' + id);
    });
    attachListeners();
    if (window.lucide) window.lucide.createIcons({ icons: window.lucide.icons });
    if (window.__syncPlayingRows) window.__syncPlayingRows();
  }

  function attachListeners() {
    document.querySelectorAll('[data-play]:not(.m-track-row)').forEach(function (card) {
      if (card.dataset.bound) return;
      card.dataset.bound = '1';
      card.addEventListener('click', function () {
        try {
          const s = JSON.parse(card.getAttribute('data-play'));
          window.dispatchEvent(new CustomEvent('m-play', { detail: s }));
        } catch (e) {
          console.error('play error:', e);
        }
      });
    });

    document.querySelectorAll('.m-track-list').forEach(function (list) {
      if (list.dataset.bound) return;
      list.dataset.bound = '1';
      list.addEventListener('click', function (e) {
        var more = e.target.closest('.m-track-more');
        if (more) {
          e.stopPropagation();
          var row = more.closest('.m-track-row');
          if (!row) return;
          var rect = more.getBoundingClientRect();
          row.dispatchEvent(
            new MouseEvent('contextmenu', {
              bubbles: true,
              cancelable: true,
              clientX: rect.right - 12,
              clientY: rect.bottom - 12,
            })
          );
          return;
        }
        var trackRow = e.target.closest('.m-track-row');
        if (!trackRow) return;
        try {
          var s = JSON.parse(trackRow.getAttribute('data-play'));
          window.dispatchEvent(new CustomEvent('m-play', { detail: s }));
        } catch (err) {
          console.error('play error:', err);
        }
      });
    });

    document.querySelectorAll('#m-show-more-tracks').forEach(function (btn) {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', function () {
        var list = document.getElementById('m-artist-tracks');
        if (!list) return;
        if (btn.dataset.expanded === '1') {
          var rows = list.querySelectorAll('.m-track-row');
          for (var i = 10; i < rows.length; i++) rows[i].remove();
          btn.textContent = 'Show more';
          btn.dataset.expanded = '0';
        } else {
          list.insertAdjacentHTML('beforeend', allTrackRows.slice(10).join(''));
          btn.textContent = 'Show less';
          btn.dataset.expanded = '1';
          if (window.lucide) window.lucide.createIcons({ icons: window.lucide.icons }, list);
          if (window.__syncPlayingRows) window.__syncPlayingRows();
        }
      });
    });

    document.querySelectorAll('.m-card[data-artist-id]').forEach(function (card) {
      if (card.dataset.bound) return;
      card.dataset.bound = '1';
      card.addEventListener('click', function () {
        const aid = card.getAttribute('data-artist-id');
        if (aid) window.__go('/music/artist/' + aid);
      });
    });

    document.querySelectorAll('[data-playlist-id]').forEach(function (card) {
      if (card.dataset.bound) return;
      card.dataset.bound = '1';
      card.addEventListener('click', function () {
        const pid = card.getAttribute('data-playlist-id');
        if (pid) window.__go('/music/playlist/' + pid);
      });
    });

    document.querySelectorAll('[data-album-id]').forEach(function (card) {
      if (card.dataset.bound) return;
      card.dataset.bound = '1';
      card.addEventListener('click', function () {
        const aid = card.getAttribute('data-album-id');
        if (aid) window.__go('/music/album/' + aid);
      });
    });

    document.querySelectorAll('.m-section-link').forEach(function (link) {
      if (link.dataset.bound) return;
      link.dataset.bound = '1';
      link.addEventListener('click', function (e) {
        e.preventDefault();
        var section = link.closest('.m-section');
        if (!section) return;
        var si = section.getAttribute('data-si');
        if (si && window.openShowAll) {
          var title = (section.querySelector('.m-section-title') || {}).textContent || '';
          window.openShowAll(title, si);
        }
      });
    });
    document.querySelectorAll('.m-section-title').forEach(function (title) {
      if (title.dataset.bound) return;
      title.dataset.bound = '1';
      title.addEventListener('click', function () {
        var section = title.closest('.m-section');
        if (!section) return;
        var si = section.getAttribute('data-si');
        if (si && window.openShowAll) window.openShowAll(title.textContent || '', si);
      });
    });

    document.querySelectorAll('.m-card-heart').forEach(function (btn) {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        btn.classList.toggle('liked');
      });
    });

    document.querySelectorAll('.m-card-menu').forEach(function (btn) {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var card = btn.closest('[data-play], [data-artist-id], [data-playlist-id], [data-album-id]');
        if (!card) return;
        var rect = btn.getBoundingClientRect();
        card.dispatchEvent(
          new MouseEvent('contextmenu', {
            bubbles: true,
            cancelable: true,
            clientX: rect.right - 12,
            clientY: rect.bottom - 12,
          })
        );
      });
    });

    document.querySelectorAll('.m-section-row-wrap').forEach(function (wrap) {
      if (wrap.dataset.bound) return;
      wrap.dataset.bound = '1';
      const row = wrap.querySelector('.m-row');
      const btnL = wrap.querySelector('.m-scroll-btn-left');
      const btnR = wrap.querySelector('.m-scroll-btn-right');
      if (!row || !btnL || !btnR) return;

      function update() {
        const atStart = row.scrollLeft <= 2;
        const atEnd = row.scrollLeft + row.clientWidth >= row.scrollWidth - 2;
        btnL.classList.toggle('hidden', atStart);
        btnL.classList.toggle('show', !atStart);
        btnR.classList.toggle('hidden', atEnd);
        btnR.classList.toggle('show', !atEnd);
      }

      row.addEventListener('scroll', update);
      const ro = new ResizeObserver(update);
      ro.observe(row);

      btnL.addEventListener('click', function (e) {
        e.preventDefault();
        row.scrollBy({ left: -400, behavior: 'smooth' });
      });
      btnR.addEventListener('click', function (e) {
        e.preventDefault();
        row.scrollBy({ left: 400, behavior: 'smooth' });
      });

      update();
    });
  }

  document.addEventListener('click', function (e) {
    var menu = document.getElementById('m-context-menu');
    if (menu && !menu.contains(e.target)) {
      menu.classList.remove('show');
      delete menu._trackBtn;
    }
  });

  initArtistPage();
  document.addEventListener('astro:after-swap', initArtistPage);
