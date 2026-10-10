// @ts-nocheck - extracted verbatim from page inline scripts
  import { trackCard } from '../cards.js';
  import { dbGet } from '../../config/config.js';

  function load() {
    var container = document.getElementById('m-library');
    if (!container) return;
    Promise.all([
      dbGet('likedSongs').then(function (v) {
        return v || [];
      }),
      dbGet('player').then(function (v) {
        return v || {};
      }),
    ])
      .then(function (results) {
        render(container, results[0], results[1].lastPlayed || []);
      })
      .catch(function () {
        container.innerHTML = '<div class="m-lib-load">Library unavailable.</div>';
      });
  }

  function render(container, liked, history) {
    var h = '';
    var likedIds = liked.map(function (s) {
      return String(s.id);
    });

    function toCard(t) {
      return trackCard({
        id: t.id,
        title: t.name,
        artist: t.artist,
        cover: t.coverUrl || t.img || '',
        coverUrl: t.coverUrl || t.img || '',
        artistId: t.artistId,
      });
    }

    h += '<div class="m-lib-sec">Liked</div>';
    if (liked.length) {
      h += '<div class="m-lib-grid" id="m-lib-liked-grid">';
      liked.slice(0, 48).forEach(function (t) {
        h += toCard(t);
      });
      h += '</div>';
    } else {
      h +=
        '<div id="m-lib-liked-empty" style="color:var(--color-text-muted);font-size:13px;padding:12px 0 24px;">Like a song and it\'ll show up here</div>';
    }

    h += '<div class="m-lib-sec" style="margin-top:28px;">History</div>';
    if (history.length) {
      h += '<div class="m-lib-grid">';
      history.slice(0, 48).forEach(function (t) {
        h += toCard(t);
      });
      h += '</div>';
    } else {
      h +=
        '<div style="color:var(--color-text-muted);font-size:13px;padding:12px 0 24px;">Play a song and it\'ll show up here</div>';
    }

    container.innerHTML = h || '<div class="m-lib-load">Nothing yet.</div>';
    if (window.lucide) window.lucide.createIcons({ icons: window.lucide.icons });

    container.querySelectorAll('[data-play]').forEach(function (el) {
      try {
        var s = JSON.parse(el.getAttribute('data-play'));
        if (window.__isLiked ? window.__isLiked(s.id) : likedIds.indexOf(String(s.id)) >= 0) {
          var heart = el.querySelector('.m-card-heart');
          if (heart) heart.classList.add('liked');
        }
      } catch (e) {}
    });

    container.querySelectorAll('.m-card-heart').forEach(function (btn) {
      if (btn.dataset.heartBound) return;
      btn.dataset.heartBound = '1';
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var card = btn.closest('[data-play]');
        if (!card) return;
        try {
          var s = JSON.parse(card.getAttribute('data-play'));
          var liked = window.__toggleLiked ? window.__toggleLiked(s) : null;
          btn.classList.toggle('liked');
          if (window.__syncCardHearts) window.__syncCardHearts(container);
          updateLikedSection();
        } catch (e) {}
      });
    });

    container.querySelectorAll('[data-play]').forEach(function (el) {
      if (el.dataset.bound) return;
      el.dataset.bound = '1';
      el.addEventListener('click', function (e) {
        if (e.target.closest('.m-card-heart, .m-card-menu, .m-play-btn')) return;
        try {
          var s = JSON.parse(el.getAttribute('data-play'));
          window.dispatchEvent(new CustomEvent('m-play', { detail: s }));
        } catch (e) {}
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

    function updateLikedSection() {
      var liked = window.__getLikedSongs ? window.__getLikedSongs() : null;
      if (!liked) return;
      var sec = container.querySelector('#m-lib-liked-grid');
      if (!sec) return;
      sec.innerHTML = '';
      if (liked.length) {
        liked.slice(0, 48).forEach(function (t) {
          sec.innerHTML += toCard(t);
        });
        if (window.lucide) window.lucide.createIcons({ icons: window.lucide.icons }, sec);
        container.querySelectorAll('#m-lib-liked-grid .m-card-heart').forEach(function (hb) {
          hb.classList.add('liked');
        });
        var empty = container.querySelector('#m-lib-liked-empty');
        if (empty) empty.style.display = 'none';
      } else {
        var empty = container.querySelector('#m-lib-liked-empty');
        if (empty) empty.style.display = '';
      }
    }
  }

  load();
  document.addEventListener('astro:after-swap', function () {
    load();
  });
