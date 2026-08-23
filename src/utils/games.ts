import configAPI from './config/config';
import { wrapper } from './backend';

const store = configAPI.games;
const PAGE_SIZE = 100;

const search = document.getElementById('search') as HTMLInputElement | null;
const random = document.getElementById('random');
const az = document.getElementById('az');
const azLabel = document.getElementById('az-label');
const recent = document.getElementById('recent');
const favsBtn = document.getElementById('favs');
const grid = document.getElementById('grid');
const empty = document.getElementById('empty');
const noResults = document.getElementById('no-results');
const pgPrev = document.getElementById('pg-prev') as HTMLButtonElement | null;
const pgNext = document.getElementById('pg-next') as HTMLButtonElement | null;
const pgInfo = document.getElementById('pg-info');

const all: any[] = (window as any).__gameData || [];
const cache = new Map<number, HTMLElement>();

document.querySelectorAll<HTMLElement>('.g-card').forEach(el => {
  const idx = parseInt(el.dataset.idx || '', 10);
  if (!Number.isNaN(idx)) cache.set(idx, el);
});

let azAsc = true;
let recentOnly = false;
let favsOnly = false;
let page = 0;
let searchTimer: number | undefined;

const FAV_KEY = 'gfavs';
let favSet: Set<string>;

try {
  favSet = new Set(JSON.parse(localStorage.getItem(FAV_KEY) || '[]'));
} catch {
  favSet = new Set();
}

function persistFavs() {
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify([...favSet]));
  } catch {}
}

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '-');

const esc = (s: string) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const HEART_SVG =
  '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"></path></svg>';

function createCard(game: any, idx: number): HTMLElement {
  const div = document.createElement('div');
  div.className = 'g-card';
  div.dataset.name = game.name;
  div.dataset.slug = slug(game.name);
  div.dataset.idx = String(idx);
  div.innerHTML =
    '<div class="g-card-bg"><img src="' +
    esc(game.icon) +
    '" alt="" loading="lazy" /></div><div class="g-card-label">' +
    esc(game.name) +
    '</div><button class="g-fav" data-fav type="button" aria-label="Favorite">' +
    HEART_SVG +
    '</button>';
  return div;
}

function getCard(idx: number): HTMLElement {
  let card = cache.get(idx);
  if (!card) {
    card = createCard(all[idx], idx);
    cache.set(idx, card);
  }
  return card;
}

function query(): string {
  return search?.value.trim().toLowerCase() || '';
}

function recentSlugs(): Set<string> {
  const out = new Set<string>();
  try {
    const data = JSON.parse(localStorage.getItem('rec') || '{}');
    for (const key of Object.keys(data)) out.add(key);
  } catch {}
  return out;
}

function ordered(): number[] {
  const q = query();
  const rec = recentOnly ? recentSlugs() : null;
  const items: number[] = [];
  for (let i = 0; i < all.length; i++) {
    const name = all[i].name || '';
    if (q && !name.toLowerCase().includes(q)) continue;
    if (rec && !rec.has(slug(name))) continue;
    if (favsOnly && !favSet.has(slug(name))) continue;
    items.push(i);
  }
  items.sort((a, b) => {
    const na = all[a].name || '';
    const nb = all[b].name || '';
    return azAsc ? na.localeCompare(nb) : nb.localeCompare(na);
  });
  return items;
}

function apply() {
  if (!grid) return;
  const items = ordered();
  const total = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  page = Math.min(total - 1, Math.max(0, page));
  const start = page * PAGE_SIZE;
  const slice = items.slice(start, start + PAGE_SIZE);

  grid.innerHTML = '';
  let pos = 0;
  for (const idx of slice) {
    const card = getCard(idx);
    card.style.animationDelay = Math.min(pos * 14, 320) + 'ms';
    syncFav(card);
    grid.appendChild(card);
    pos++;
  }

  if (empty) empty.style.display = recentOnly && items.length === 0 ? 'block' : 'none';
  if (noResults) {
    const show = items.length === 0 && !recentOnly && (!!query() || favsOnly);
    noResults.style.display = show ? 'block' : 'none';
    noResults.textContent = favsOnly
      ? 'No favorites yet. Hover a game and tap the heart!'
      : recentOnly
        ? 'No recently played games yet.'
        : 'No games match your search.';
  }
  if (pgPrev) pgPrev.disabled = page === 0;
  if (pgNext) pgNext.disabled = page >= total - 1;
  if (pgInfo) pgInfo.textContent = page + 1 + ' / ' + total;
}

search?.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    page = 0;
    apply();
  }, 120);
});

document.addEventListener('keydown', e => {
  const active = document.activeElement as HTMLElement | null;
  const typing = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA');
  if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    search?.focus();
  } else if (e.key === 'Escape' && active === search) {
    search.blur();
    if (search.value) {
      search.value = '';
      page = 0;
      apply();
    }
  }
});

az?.addEventListener('click', () => {
  azAsc = !azAsc;
  page = 0;
  apply();
  if (azLabel) azLabel.textContent = azAsc ? 'A-Z' : 'Z-A';
});

recent?.addEventListener('click', () => {
  recentOnly = !recentOnly;
  recent.classList.toggle('active', recentOnly);
  page = 0;
  apply();
});

function syncFav(card: HTMLElement) {
  const btn = card.querySelector('[data-fav]');
  if (!btn) return;
  const s = card.dataset.slug || '';
  btn.classList.toggle('active', !!s && favSet.has(s));
}

function toggleFav(card: HTMLElement) {
  const s = card.dataset.slug;
  if (!s) return;
  if (favSet.has(s)) favSet.delete(s);
  else favSet.add(s);
  persistFavs();
  syncFav(card);
  const btn = card.querySelector<HTMLElement>('[data-fav]');
  if (btn) {
    btn.classList.remove('pop');
    void btn.offsetWidth;
    btn.classList.add('pop');
    window.setTimeout(() => btn.classList.remove('pop'), 400);
  }
  if (favsOnly) page = 0;
  if (favsOnly && !favSet.has(s)) apply();
}

favsBtn?.addEventListener('click', () => {
  favsOnly = !favsOnly;
  favsBtn.classList.toggle('active', favsOnly);
  page = 0;
  apply();
});

function gotoPage(delta: number) {
  page += delta;
  apply();
  grid?.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

pgPrev?.addEventListener('click', () => gotoPage(-1));
pgNext?.addEventListener('click', () => gotoPage(1));

function trackRecent(name: string, s: string) {
  try {
    const data = JSON.parse(localStorage.getItem('rec') || '{}');
    data[s] = Date.now();
    localStorage.setItem('rec', JSON.stringify(data));
  } catch {}
}

function navGame(card: HTMLElement) {
  const idx = card.dataset.idx;
  if (idx == null) return;
  const game = all[parseInt(idx)];
  if (!game) return;
  const name = card.dataset.name || '';
  const s = card.dataset.slug || '';
  if (name && s) trackRecent(name, s);
  sessionStorage.setItem('calc', JSON.stringify(game));
  window.location.href = '/calculator';
}

random?.addEventListener('click', () => {
  const items = ordered();
  if (!items.length) return;
  const pick = items[Math.floor(Math.random() * items.length)];
  page = Math.floor(items.indexOf(pick) / PAGE_SIZE);
  apply();
  const card = grid?.querySelector<HTMLElement>('[data-idx="' + pick + '"]');
  if (card) navGame(card);
});

grid?.addEventListener('click', e => {
  const favBtn = (e.target as HTMLElement).closest('[data-fav]') as HTMLElement | null;
  if (favBtn) {
    const card = favBtn.closest<HTMLElement>('.g-card');
    if (card) toggleFav(card);
    return;
  }
  const card = (e.target as HTMLElement).closest('.g-card') as HTMLElement | null;
  if (card) navGame(card);
});

apply();

const stored = sessionStorage.getItem('calc');
if (stored) {
  sessionStorage.removeItem('calc');
  let game: { name: string; url: string; icon: string; desc: string };
  try {
    game = JSON.parse(stored);
  } catch {
    game = { name: '', url: '', icon: '', desc: '' };
  }

  const embed = document.querySelector('[data-c-embed]') as HTMLIFrameElement | null;
  const btnFullscreen = document.querySelector<HTMLElement>('[data-c-fullscreen]');
  const btnCopy = document.querySelector<HTMLElement>('[data-c-copy]');
  const playedEl = document.querySelector<HTMLElement>('[data-c-time]');
  const visitEl = document.querySelector<HTMLElement>('[data-c-visits]');
  const nameEl = document.querySelector<HTMLElement>('[data-c-name]');
  const descEl = document.querySelector<HTMLElement>('[data-c-desc]');
  const iconEl = document.querySelector('[data-c-icon]') as HTMLImageElement | null;

  if (nameEl) nameEl.textContent = game.name;
  if (descEl) {
    descEl.textContent = game.desc;
    descEl.style.display = game.desc ? '' : 'none';
  }
  if (iconEl) iconEl.src = game.icon;

  (async () => {
    if (embed && game.url) {
      try {
        await wrapper.init();
        const controller = wrapper.instance;
        if (controller) {
          const frame = controller.createFrame(embed);
          frame.go(game.url);
        } else {
          embed.src = game.url;
        }
      } catch {
        embed.src = game.url;
      }
    }

    let allStats: Record<string, { visits: number; time: number }> = {};
    try {
      allStats = (await store.getItem('stats')) || {};
    } catch {}
    const cur = allStats[game.name] || { visits: 0, time: 0 };
    cur.visits += 1;
    allStats[game.name] = cur;
    const start = Date.now();
    if (visitEl) visitEl.textContent = String(cur.visits);

    const persist = () => {
      const mins = (Date.now() - start) / 60000;
      allStats[game.name] = {
        visits: cur.visits,
        time: Math.round((cur.time + mins) * 10) / 10,
      };
      store.setItem('stats', allStats).catch(() => {});
    };
    window.addEventListener('pagehide', persist);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') persist();
    });
    setInterval(() => {
      const mins = (Date.now() - start) / 60000;
      const t = Math.floor(cur.time + mins);
      if (playedEl && playedEl.textContent !== t + 'm') playedEl.textContent = t + 'm';
    }, 10000);
  })();

  if (btnFullscreen && embed) {
    btnFullscreen.addEventListener('click', () => {
      const anyEl = embed as any;
      if (embed.requestFullscreen) embed.requestFullscreen();
      else if (anyEl.webkitRequestFullscreen) anyEl.webkitRequestFullscreen();
      else if (anyEl.msRequestFullscreen) anyEl.msRequestFullscreen();
    });
  }

  if (btnCopy) {
    const copyLabel = btnCopy.querySelector('[data-c-copy-label]');
    btnCopy.addEventListener('click', () => {
      navigator.clipboard.writeText(game.url).catch(() => {});
      if (copyLabel) copyLabel.textContent = 'Copied!';
      setTimeout(() => {
        if (copyLabel) copyLabel.textContent = 'Copy Link';
      }, 1500);
    });
  }
}
