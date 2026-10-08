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
const pager = document.getElementById('pager');
const pgPrev = document.getElementById('pg-prev') as HTMLButtonElement | null;
const pgNext = document.getElementById('pg-next') as HTMLButtonElement | null;
const pgInfo = document.getElementById('pg-info');

const all: any[] = (window as any).__gameData || [];
const cache = new Map<number, HTMLElement>();
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '-');
const lower: string[] = all.map(g => (g.name || '').toLowerCase());
const slugs: string[] = all.map(g => slug(g.name || ''));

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

// `all` arrives sorted A-Z, so index order is already ascending.
function ordered(): number[] {
  const q = query();
  const rec = recentOnly ? recentSlugs() : null;
  const items: number[] = [];
  for (let i = 0; i < all.length; i++) {
    if (q && !lower[i].includes(q)) continue;
    if (rec && !rec.has(slugs[i])) continue;
    if (favsOnly && !favSet.has(slugs[i])) continue;
    items.push(i);
  }
  return azAsc ? items : items.reverse();
}

function apply(initial = false, animate = true) {
  if (!grid) return;
  const items = ordered();
  const total = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  page = Math.min(total - 1, Math.max(0, page));
  const start = page * PAGE_SIZE;
  const slice = items.slice(start, start + PAGE_SIZE);

  if (initial) {
    grid.querySelectorAll<HTMLElement>('.g-card').forEach(syncFav);
  } else {
    const frag = document.createDocumentFragment();
    slice.forEach((idx, pos) => {
      const card = getCard(idx);
      card.style.animation = animate ? '' : 'none';
      card.style.animationDelay = Math.min(pos * 14, 320) + 'ms';
      syncFav(card);
      frag.appendChild(card);
    });
    grid.replaceChildren(frag);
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
  if (pager) pager.style.display = total > 1 ? 'flex' : 'none';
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
  } else if (e.key === 'Escape' && search && active === search) {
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
  // Only the favorites view changes when you unfavorite; keep the current page.
  if (favsOnly && !favSet.has(s)) apply(false, false);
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

function navGame(card: HTMLElement) {
  const s = card.dataset.slug || '';
  if (!s) return;
  window.location.href = '/calculator?g=' + encodeURIComponent(s);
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

apply(true);
