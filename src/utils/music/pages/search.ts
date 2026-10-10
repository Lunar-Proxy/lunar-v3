// @ts-nocheck - extracted verbatim from page inline scripts
  import { esc, trackCard, artistCard, albumCard, playlistCard, sectionHTML } from '../cards.js';

  function postJSON(url, data, ms) {
    var c = new AbortController();
    setTimeout(function () {
      c.abort();
    }, ms || 12000);
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
      signal: c.signal,
    }).then(function (r) {
      if (!r.ok) throw new Error('Failed');
      return r.json();
    });
  }

  async function loadSearch(container, query) {
    container.innerHTML = '<div class="m-search-page-loading">Searching\u2026</div>';
    try {
      var data = await postJSON('/api/media/search-all', { q: query });
      renderSearch(container, data, query);
    } catch (e) {
      console.error('search error:', e.name === 'AbortError' ? 'Timed out' : e);
      container.innerHTML =
        '<div class="m-search-page-loading">' +
        (e.name === 'AbortError' ? 'Timed out. Try again.' : 'Failed to search.') +
        '</div>';
    }
  }

  function renderSearch(container, data, query) {
    var html = '';
    if (data.tracks?.length)
      html += sectionHTML(
        'Tracks',
        data.tracks.map(function (t) {
          return trackCard(t);
        })
      );
    if (data.artists?.length)
      html += sectionHTML(
        'Artists',
        data.artists.map(function (a) {
          return artistCard(a);
        })
      );
    if (data.albums?.length)
      html += sectionHTML(
        'Albums',
        data.albums.map(function (a) {
          return albumCard(a);
        })
      );
    if (data.playlists?.length)
      html += sectionHTML(
        'Playlists',
        data.playlists.map(function (p) {
          return playlistCard(p);
        })
      );
    if (!html) html = '<div class="m-search-page-loading">No results for "' + esc(query) + '".</div>';
    container.innerHTML = html;
    if (window.lucide) window.lucide.createIcons({ icons: window.lucide.icons });
    attachListeners(container);
  }

  function attachListeners(container) {
    container.querySelectorAll('[data-play]').forEach(function (card) {
      if (card.dataset.bound) return;
      card.dataset.bound = '1';
      card.addEventListener('click', function () {
        try {
          var s = JSON.parse(card.getAttribute('data-play'));
          window.dispatchEvent(new CustomEvent('m-play', { detail: s }));
        } catch (e) {
          console.error(e);
        }
      });
    });

    container.querySelectorAll('.m-card-desc[data-artist-id]').forEach(function (el) {
      if (el.dataset.bound) return;
      el.dataset.bound = '1';
      el.addEventListener('click', function (e) {
        e.stopPropagation();
        var aid = el.getAttribute('data-artist-id');
        if (aid) window.__go('/music/artist/' + aid);
      });
    });

    container.querySelectorAll('[data-artist-id]').forEach(function (card) {
      if (card.dataset.bound) return;
      card.dataset.bound = '1';
      card.addEventListener('click', function (e) {
        if (e.target.closest('.m-card-desc')) return;
        var aid = card.getAttribute('data-artist-id');
        if (aid) window.__go('/music/artist/' + aid);
      });
    });

    container.querySelectorAll('[data-playlist-id]').forEach(function (card) {
      if (card.dataset.bound) return;
      card.dataset.bound = '1';
      card.addEventListener('click', function () {
        var pid = card.getAttribute('data-playlist-id');
        if (pid) window.__go('/music/playlist/' + pid);
      });
    });

    container.querySelectorAll('[data-album-id]').forEach(function (card) {
      if (card.dataset.bound) return;
      card.dataset.bound = '1';
      card.addEventListener('click', function () {
        var aid = card.getAttribute('data-album-id');
        if (aid) window.__go('/music/album/' + aid);
      });
    });

    container.querySelectorAll('.m-card-menu').forEach(function (btn) {
      if (btn.dataset.menuBound) return;
      btn.dataset.menuBound = '1';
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

    container.querySelectorAll('.m-section-link').forEach(function (link) {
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

    container.querySelectorAll('.m-section-title').forEach(function (title) {
      if (title.dataset.bound) return;
      title.dataset.bound = '1';
      title.addEventListener('click', function () {
        var section = title.closest('.m-section');
        var si = section ? section.getAttribute('data-si') : '';
        if (si && window.openShowAll) window.openShowAll(title.textContent || '', si);
      });
    });
  }

  if (!window.__searchHandler) {
    window.__searchHandler = function () {
      var container = document.getElementById('m-search-page');
      if (!container) return;
      var q = new URLSearchParams(window.location.search).get('q');
      if (q) loadSearch(container, q);
    };
    document.addEventListener('astro:page-load', window.__searchHandler);
  }
