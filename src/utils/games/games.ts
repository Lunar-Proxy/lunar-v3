import { subDecode } from '../ui/fontsub';
import { escapeHtml as esc } from '../html';
import { sealText } from '../sealed';
import { gameKey, uniqueGames, GAME_PAGE_SIZE, type Game } from './gameCatalog';
import { imageTag, observeCachedImages, registerImageUrl, clearImageCache } from './imageCache';
import { readStored, storageReady, writeStored, forgetStored } from '../storage';
import { internalAppUrl } from '../build';

await storageReady();

const PAGE_SIZE = GAME_PAGE_SIZE;

const search = document.getElementById('search') as HTMLInputElement | null;
const shuffle = document.getElementById('shuffle');
const sort = document.getElementById('sort');
const azLabel = document.getElementById('sort-label');
const recent = document.getElementById('recent');
const favsBtn = document.getElementById('pins');
const itemsEl = document.getElementById('items');
const empty = document.getElementById('empty');
const noResults = document.getElementById('no-results');
const pages = document.getElementById('pages');
const pgPrev = document.getElementById('page-prev') as HTMLButtonElement | null;
const pgNext = document.getElementById('page-next') as HTMLButtonElement | null;
const pgInput = document.getElementById('page-input') as HTMLInputElement | null;
const pgTotal = document.getElementById('page-total');
const gameCount = document.getElementById('item-count');

const payload = JSON.parse(document.getElementById('item-data')?.textContent || 'null');
let all: Game[] = Array.isArray(payload)
  ? payload.map(game => ({ ...game, name: subDecode(String(game.name || '')) }))
  : [];
const bundledGames = all;
let providerGames: Game[] = [];
all.slice(0, PAGE_SIZE).forEach(game => registerImageUrl(game.icon));
observeCachedImages(itemsEl ?? document);
const cache = new Map<number, HTMLElement>();
let lower: string[] = all.map(g => (g.name || '').toLowerCase());
let slugs: string[] = all.map(g => gameKey(g.name || ''));

document.querySelectorAll<HTMLElement>('.lib-item').forEach(el => {
  const idx = parseInt(el.dataset.idx || '', 10);
  if (!Number.isNaN(idx)) cache.set(idx, el);
  wireThumb(el);
});

let azAsc = true;
let recentOnly = false;
let favsOnly = false;
let page = 0;
let searchTimer: number | undefined;

const FAV_KEY = 'gfavs';
let favSet: Set<string>;

try {
  favSet = new Set(readStored<string[]>(FAV_KEY, []));
} catch {
  favSet = new Set();
}

function persistFavs() {
  writeStored(FAV_KEY, [...favSet]);
}

const HEART_SVG =
  '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"></path></svg>';
function createCard(game: Game, idx: number): HTMLElement {
  const div = document.createElement('div');
  div.className = 'lib-item';
  div.dataset.slug = slugs[idx] ?? gameKey(game.name);
  div.dataset.idx = String(idx);
  div.tabIndex = 0;
  const art =
    '<span class="lib-item-fallback">' +
    esc(game.name.trim().slice(0, 2).toUpperCase()) +
    '</span>' +
    imageTag(game.icon, 'alt="" loading="lazy" decoding="async" fetchpriority="low"');
  div.innerHTML =
    '<div class="lib-item-media">' +
    art +
    '</div><span class="lib-item-open" aria-hidden="true">' +
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3l14 9-14 9V3z"></path></svg>' +
    '</span><div class="lib-item-label">' +
    esc(game.name) +
    '</div><button class="lib-mark" data-fav type="button" title="Favorite">' +
    HEART_SVG +
    '</button>';
  wireThumb(div);
  return div;
}

function wireThumb(card: HTMLElement): void {
  const media = card.querySelector<HTMLElement>('.lib-item-media');
  const image = media?.querySelector('img');
  if (!media || !image) return;
  const loaded = () => {
    image.dataset.loaded = 'true';
    media.dataset.loaded = 'true';
  };
  if (image.complete && image.naturalWidth > 0) loaded();
  else {
    image.addEventListener('load', loaded, { once: true });
    image.addEventListener(
      'error',
      () => {
        image.hidden = true;
        media.dataset.loaded = 'true';
      },
      { once: true },
    );
  }
}

const MAX_CACHED_CARDS = 500;

function getCard(idx: number): HTMLElement {
  const cached = cache.get(idx);
  if (cached) {
    cache.delete(idx);
    cache.set(idx, cached);
    return cached;
  }
  const card = createCard(all[idx], idx);
  cache.set(idx, card);
  while (cache.size > MAX_CACHED_CARDS) {
    const oldest = cache.keys().next().value as number | undefined;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
  return card;
}

function query(): string {
  return search?.value.trim().toLowerCase() || '';
}

function recentSlugs(): Map<string, number> {
  const out = new Map<string, number>();
  const data = readStored<Record<string, unknown>>('rec', {});
  for (const [key, value] of Object.entries(data)) {
    const timestamp = Number(value);
    if (Number.isFinite(timestamp)) out.set(key, timestamp);
  }
  return out;
}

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
  if (rec) {
    items.sort((a, b) => (rec.get(slugs[b]) ?? 0) - (rec.get(slugs[a]) ?? 0));
    return items;
  }
  return azAsc ? items : items.reverse();
}

function apply(initial = false) {
  clearTimeout(searchTimer);
  if (!itemsEl) return;
  const order = ordered();
  const total = Math.max(1, Math.ceil(order.length / PAGE_SIZE));
  page = Math.min(total - 1, Math.max(0, page));
  const start = page * PAGE_SIZE;
  const slice = order.slice(start, start + PAGE_SIZE);

  if (initial) {
    itemsEl.querySelectorAll<HTMLElement>('.lib-item').forEach(syncFav);
  } else {
    const frag = document.createDocumentFragment();
    slice.forEach(idx => {
      const card = getCard(idx);
      syncFav(card);
      frag.appendChild(card);
    });
    itemsEl.replaceChildren(frag);
  }

  if (empty) empty.style.display = recentOnly && order.length === 0 ? 'block' : 'none';
  if (noResults) {
    const show = order.length === 0 && !recentOnly && (!!query() || favsOnly);
    noResults.style.display = show ? 'block' : 'none';
    noResults.textContent = favsOnly
      ? 'No favorites yet. Tap a heart to add one.'
      : 'No games match your search.';
  }
  if (pages) pages.style.display = total > 1 ? 'flex' : 'none';
  if (pgPrev) pgPrev.disabled = page === 0;
  if (pgNext) pgNext.disabled = page >= total - 1;
  if (pgInput) {
    pgInput.max = String(total);
    pgInput.value = String(page + 1);
  }
  if (pgTotal) pgTotal.textContent = String(total);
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

sort?.addEventListener('click', () => {
  azAsc = !azAsc;
  page = 0;
  apply();
  if (azLabel) azLabel.textContent = azAsc ? 'A-Z' : 'Z-A';
  sort.setAttribute('aria-label', `Sort games ${azAsc ? 'A to Z' : 'Z to A'}`);
});

recent?.addEventListener('click', () => {
  recentOnly = !recentOnly;
  recent.classList.toggle('active', recentOnly);
  recent.setAttribute('aria-pressed', String(recentOnly));
  page = 0;
  apply();
});

function syncFav(card: HTMLElement) {
  const btn = card.querySelector<HTMLButtonElement>('[data-fav]');
  if (!btn) return;
  const s = card.dataset.slug || '';
  const active = !!s && favSet.has(s);
  const game = all[Number(card.dataset.idx)];
  btn.classList.toggle('active', active);
  btn.setAttribute('aria-pressed', String(active));
  btn.setAttribute(
    'aria-label',
    `${active ? 'Remove from favorites' : 'Add to favorites'}${game ? `: ${game.name}` : ''}`,
  );
}

function toggleFav(card: HTMLElement) {
  const s = card.dataset.slug;
  if (!s) return;
  if (favSet.has(s)) favSet.delete(s);
  else favSet.add(s);
  persistFavs();
  syncFav(card);
  if (favsOnly && !favSet.has(s)) apply(false);
}

favsBtn?.addEventListener('click', () => {
  favsOnly = !favsOnly;
  favsBtn.classList.toggle('active', favsOnly);
  favsBtn.setAttribute('aria-pressed', String(favsOnly));
  page = 0;
  apply();
});

function gotoPage(delta: number) {
  page += delta;
  apply();
  itemsEl?.scrollIntoView({ block: 'start' });
}

pgPrev?.addEventListener('click', () => gotoPage(-1));
pgNext?.addEventListener('click', () => gotoPage(1));

function enterPage() {
  if (!pgInput) return;
  const total = Math.max(1, Math.ceil(ordered().length / PAGE_SIZE));
  const requested = Number.parseInt(pgInput.value, 10);
  page = Math.min(total, Math.max(1, Number.isFinite(requested) ? requested : 1)) - 1;
  apply();
  itemsEl?.scrollIntoView({ block: 'start' });
}

pgInput?.addEventListener('change', enterPage);
pgInput?.addEventListener('keydown', event => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  enterPage();
  pgInput.blur();
});

const prefetched = new Set<string>();

function prefetchLauncher(slug: string) {
  if (!slug || prefetched.has(slug) || prefetched.size >= 20) return;
  prefetched.add(slug);
  const link = document.createElement('link');
  link.rel = 'prefetch';
  link.href = internalAppUrl('/launcher') + '?w=' + encodeURIComponent(slug);
  document.head.append(link);
}

itemsEl?.addEventListener('pointerover', e => {
  const card = (e.target as HTMLElement).closest<HTMLElement>('.lib-item');
  if (card?.dataset.slug) prefetchLauncher(card.dataset.slug);
});

itemsEl?.addEventListener('focusin', e => {
  const card = (e.target as HTMLElement).closest<HTMLElement>('.lib-item');
  if (card?.dataset.slug) prefetchLauncher(card.dataset.slug);
});

function navGame(card: HTMLElement, newTab = false) {
  const s = card.dataset.slug || '';
  if (!s) return;
  const game = all[Number(card.dataset.idx)];
  if (!game) return;
  try {
    sessionStorage.setItem(`_g7l:${gameKey(game.name)}`, sealText(JSON.stringify(game)));
  } catch {}
  const url = internalAppUrl('/launcher') + '?w=' + encodeURIComponent(s);
  if (newTab) {
    try {
      window.parent.postMessage({ type: '_n3', url }, location.origin);
      return;
    } catch {}
  }
  window.location.href = url;
}

function mergeProviderGames(imported: Game[]) {
  providerGames = imported;
  const merged = uniqueGames([...bundledGames, ...providerGames]);
  if (
    merged.length === all.length &&
    merged.every(
      (game, index) =>
        game.name === all[index].name &&
        game.url === all[index].url &&
        game.icon === all[index].icon,
    )
  ) {
    return;
  }

  all = merged;
  lower = all.map(game => game.name.toLowerCase());
  slugs = all.map(game => gameKey(game.name));
  cache.clear();
  if (gameCount) gameCount.textContent = `${all.length} titles`;
  apply();
}

shuffle?.addEventListener('click', () => {
  const order = ordered();
  if (!order.length) return;
  const index = Math.floor(Math.random() * order.length);
  const pick = order[index];
  page = Math.floor(index / PAGE_SIZE);
  apply();
  const card = itemsEl?.querySelector<HTMLElement>('[data-idx="' + pick + '"]');
  if (card) navGame(card);
});

itemsEl?.addEventListener('click', e => {
  const favBtn = (e.target as HTMLElement).closest('[data-fav]') as HTMLElement | null;
  if (favBtn) {
    const card = favBtn.closest<HTMLElement>('.lib-item');
    if (card) toggleFav(card);
    return;
  }
  const card = (e.target as HTMLElement).closest('.lib-item') as HTMLElement | null;
  if (card) navGame(card, e.ctrlKey || e.metaKey || e.shiftKey);
});

itemsEl?.addEventListener('auxclick', e => {
  if (e.button !== 1) return;
  const card = (e.target as HTMLElement).closest('.lib-item') as HTMLElement | null;
  if (!card) return;
  e.preventDefault();
  navGame(card, true);
});

itemsEl?.addEventListener('keydown', e => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const target = e.target as HTMLElement;
  if (target.closest('[data-fav]')) return;
  const card = target.closest<HTMLElement>('.lib-item');
  if (!card) return;
  e.preventDefault();
  navGame(card);
});

apply(true);

window.addEventListener('space-games-updated', event => {
  const games = (event as CustomEvent<Game[]>).detail;
  if (Array.isArray(games)) mergeProviderGames(games);
});

window.addEventListener('_settings-clear-game-data', event => {
  const kind = (event as CustomEvent<string>).detail;
  if (kind === 'favorites') favSet.clear();
  page = 0;
  apply();
});

window.addEventListener('message', event => {
  if (event.origin !== location.origin || event.data?.type !== '_settings-clear-game-data') return;
  const kind = event.data.kind;
  if (kind === 'favorites') favSet.clear();
  forgetStored(kind === 'favorites' ? 'gfavs' : 'rec');
  page = 0;
  apply();
});

window.addEventListener('message', event => {
  if (event.origin !== location.origin || event.data?.type !== '_clear-caches') return;
  void (async () => {
    try {
      const { clearSpaceGameCache } = await import('./spaceGames');
      await clearSpaceGameCache();
    } catch {}
    await clearImageCache().catch(() => {});
    cache.clear();
    apply(false);
    try {
      (event.source as Window | null)?.postMessage({ type: '_clear-caches-done' }, location.origin);
    } catch {}
  })();
});

itemsEl?.addEventListener(
  'error',
  event => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement) || image.dataset.fallback) return;
    image.dataset.fallback = 'true';
    image.hidden = true;
    const media = image.closest('.lib-item-media');
    if (media instanceof HTMLElement) media.dataset.loaded = 'true';
  },
  true,
);

window.setTimeout(() => {
  void import('./spaceGames').then(({ loadSpaceGames }) => loadSpaceGames()).catch(() => {});
}, 350);
