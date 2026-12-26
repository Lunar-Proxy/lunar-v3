import {
  currentId,
  scramFrames,
  frames,
  urls,
  icons,
  titles,
  onUrl,
  tryDecodeURI,
  decodeUrl,
  emit,
  replaceIcons,
  onTabRemoved,
  setFrameSrc,
} from './state';
import { internalAppUrl } from '../build';
import { appendHost, host } from '../ui/shadow';
import { INTERNAL_PROTOS } from './types';
import { spinnerTimeout, spinner } from './favicon';
import { cancelVisit, currentUrl, visit, visitHasDispatched } from './navigation';
import { reconcileHistoryMove, stepFrameHistory } from './historyNavigation';
import configAPI from '../config/config';
import { initBrowserMenu } from '../ui/browserMenu';

const back = host.querySelector('[data-nav="back"]');
const forward = host.querySelector('[data-nav="forward"]');
const reload = host.querySelector('[data-nav="reload"]');

const INTERNAL_TRACKED_TO_PROTO = new Map(Object.entries(INTERNAL_PROTOS));
const MAX_HISTORY_ENTRIES = 50;
const tabHistory = new Map<number, string[]>();
const tabHistoryIndex = new Map<number, number>();
type PendingHistoryMove = {
  direction: -1 | 1;
  targetUrl: string;
  targetIndex: number;
  previousIndex: number;
  observed: boolean;
  timeout?: number;
};
const pendingHistoryMove = new Map<number, PendingHistoryMove>();

export function clearTabHistory(id: number): void {
  tabHistory.delete(id);
  tabHistoryIndex.delete(id);
  const pending = pendingHistoryMove.get(id);
  if (pending?.timeout) window.clearTimeout(pending.timeout);
  pendingHistoryMove.delete(id);
}

onTabRemoved(clearTabHistory);

function normalizeHistoryUrl(url: string) {
  try {
    const parsed = new URL(url);
    const pathname = parsed.pathname.replace(/\/$/, '') || '/';
    return `${parsed.origin}${pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return url.replace(/\/$/, '');
  }
}

function internalHistoryPath(url: string): string | null {
  if (url.startsWith('/')) return url;
  if (url.startsWith('lunar://')) {
    const rest = url.slice('lunar://'.length).replace(/^\/+/, '');
    return rest ? `/${rest}` : '/new';
  }
  return null;
}

function normalizeHistoryEntry(url: string): string {
  return internalHistoryPath(url) ?? url;
}

function navAction(id: number, fn: () => void) {
  spinnerTimeout(id);
  try {
    fn();
  } catch {
    spinner(id, false);
    return;
  }
}

function canGoBack(id: number) {
  return (tabHistoryIndex.get(id) ?? -1) > 0;
}

function canGoForward(id: number) {
  const history = tabHistory.get(id) ?? [];
  const index = tabHistoryIndex.get(id) ?? (history.length ? history.length - 1 : -1);
  return index >= 0 && index < history.length - 1;
}

function setNavEnabled(el: Element | null | undefined, enabled: boolean) {
  if (!(el instanceof HTMLElement)) return;
  el.toggleAttribute('disabled', !enabled);
  el.setAttribute('aria-disabled', String(!enabled));
  el.classList.toggle('opacity-40', !enabled);
  el.classList.toggle('pointer-events-none', !enabled);
}

function syncNavButtons() {
  const id = currentId();
  if (id == null) {
    setNavEnabled(back, false);
    setNavEnabled(forward, false);
    setNavEnabled(reload, false);
    return;
  }
  setNavEnabled(back, canGoBack(id));
  setNavEnabled(forward, canGoForward(id));
  setNavEnabled(reload, frames.has(id));
}

function syncActiveControls() {
  syncNavButtons();
  void updateBookmarkState();
}

function recordTabHistory(id: number, url: string) {
  url = normalizeHistoryEntry(url);
  const history = tabHistory.get(id) ?? [];
  const index = tabHistoryIndex.get(id) ?? (history.length ? history.length - 1 : -1);
  const pending = pendingHistoryMove.get(id);
  const normalizedUrl = normalizeHistoryUrl(url);

  if (pending) {
    const expected = [
      pending.targetUrl,
      history[pending.targetIndex],
      history[pending.previousIndex],
    ];
    const matchesTarget = expected.some(
      entry => entry !== undefined && normalizeHistoryUrl(entry) === normalizedUrl,
    );
    if (matchesTarget) {
      const reconciled = reconcileHistoryMove(history, pending.targetIndex, pending.direction, url);
      tabHistory.set(id, reconciled.entries);
      tabHistoryIndex.set(id, reconciled.index);
      pending.targetIndex = reconciled.index;
      pending.targetUrl = url;
      pending.observed = true;
      spinner(id, false);
      if (pending.timeout) window.clearTimeout(pending.timeout);
      pending.timeout = window.setTimeout(() => {
        if (pendingHistoryMove.get(id) === pending) {
          pendingHistoryMove.delete(id);
          if (id === currentId()) syncNavButtons();
        }
      }, 900);
      return;
    }
    if (pending.timeout) window.clearTimeout(pending.timeout);
    pendingHistoryMove.delete(id);
  }

  if (visitHasDispatched(id) && index >= 0) {
    const next = history.slice(0, index + 1);
    next[index] = url;
    tabHistory.set(id, next);
    return;
  }

  if (index >= 0 && normalizeHistoryUrl(history[index]) === normalizedUrl) return;

  let next = history.slice(0, index + 1);
  if (normalizeHistoryUrl(next[next.length - 1] ?? '') !== normalizedUrl) next.push(url);
  if (next.length > MAX_HISTORY_ENTRIES) next = next.slice(next.length - MAX_HISTORY_ENTRIES);
  tabHistory.set(id, next);
  tabHistoryIndex.set(id, next.length - 1);
}

function recordHistoryPop(id: number, url: string) {
  url = normalizeHistoryEntry(url);
  const normalizedUrl = normalizeHistoryUrl(url);
  const history = tabHistory.get(id) ?? [];
  const index = tabHistoryIndex.get(id) ?? (history.length ? history.length - 1 : -1);
  const pending = pendingHistoryMove.get(id);
  if (pending?.timeout) window.clearTimeout(pending.timeout);
  pendingHistoryMove.delete(id);

  const candidates = pending
    ? [pending.targetIndex, pending.previousIndex]
    : [index - 1, index + 1, index];
  let match = -1;
  for (const candidate of candidates) {
    if (candidate < 0 || candidate >= history.length) continue;
    if (normalizeHistoryUrl(history[candidate]) === normalizedUrl) {
      match = candidate;
      break;
    }
  }
  if (match === -1) {
    recordTabHistory(id, url);
    return;
  }
  history[match] = url;
  tabHistory.set(id, history);
  tabHistoryIndex.set(id, match);
  spinner(id, false);
  syncNavButtons();
}

function moveHistory(direction: -1 | 1) {
  const id = currentId();
  if (id == null) return;
  if (direction === -1 && !canGoBack(id)) return;
  if (direction === 1 && !canGoForward(id)) return;
  cancelVisit(id);

  const history = tabHistory.get(id) ?? [];
  const index = tabHistoryIndex.get(id) ?? (history.length ? history.length - 1 : -1);
  const nextIndex = index + direction;
  const targetUrl = history[nextIndex];
  if (!targetUrl) return;
  const iframe = frames.get(id);
  if (!iframe) return;

  const previousPending = pendingHistoryMove.get(id);
  if (previousPending?.timeout) window.clearTimeout(previousPending.timeout);
  const previousIndex = previousPending?.previousIndex ?? index;
  const pending: PendingHistoryMove = {
    direction,
    targetUrl,
    targetIndex: nextIndex,
    previousIndex,
    observed: previousPending?.observed ?? false,
  };
  pendingHistoryMove.set(id, pending);
  tabHistoryIndex.set(id, nextIndex);
  syncNavButtons();

  navAction(id, () => {
    const scramFrame = scramFrames.get(id);
    const internalPath = internalHistoryPath(targetUrl);
    if (internalPath) {
      setFrameSrc(iframe, internalAppUrl(internalPath));
      urls.set(id, internalPath);
      emit(id, internalPath);
      return;
    }
    if (stepFrameHistory(scramFrame, direction)) return;

    void visit(id, iframe, targetUrl).catch(() => {
      if (pendingHistoryMove.get(id) === pending) {
        pendingHistoryMove.delete(id);
        if (!pending.observed) tabHistoryIndex.set(id, pending.previousIndex);
      }
      syncNavButtons();
    });
  });

  if (!pending.timeout) {
    pending.timeout = window.setTimeout(() => {
      if (pendingHistoryMove.get(id) === pending) {
        pendingHistoryMove.delete(id);
        if (!pending.observed) tabHistoryIndex.set(id, pending.previousIndex);
        syncNavButtons();
      }
    }, 12_000);
  }
}

back?.addEventListener('click', () => {
  moveHistory(-1);
});

forward?.addEventListener('click', () => {
  moveHistory(1);
});

reload?.addEventListener('click', () => {
  const id = currentId();
  if (id == null) return;
  cancelVisit(id);
  const pending = pendingHistoryMove.get(id);
  if (pending?.timeout) window.clearTimeout(pending.timeout);
  pendingHistoryMove.delete(id);
  const scramFrame = scramFrames.get(id);
  if (typeof scramFrame?.reload === 'function') {
    navAction(id, () => scramFrame.reload());
  } else {
    const iframe = frames.get(id);
    if (!iframe) return;
    const url = iframe.src && iframe.src !== 'about:blank' ? iframe.src : urls.get(id);
    if (!url) return;
    navAction(id, () => {
      if (url.startsWith('/')) {
        setFrameSrc(iframe, internalAppUrl(url));
        return;
      }
      if (url === iframe.src) {
        setFrameSrc(iframe, url);
        return;
      }
      void visit(id, iframe, url).catch(() => spinner(id, false));
    });
  }
});

const bookmarkBtn = host.querySelector('[data-bookmark]') as HTMLElement | null;

initBrowserMenu({ back, forward, reload, bookmarkBtn });

const bmStyle = document.createElement('style');
bmStyle.textContent =
  '[data-bookmark].bm-filled { color: var(--color-blue) } [data-bookmark].bm-filled svg path { fill: var(--color-blue); stroke: var(--color-blue); }';
appendHost(bmStyle);

function urlsMatch(a: string, b: string): boolean {
  try {
    const ua = new URL(a),
      ub = new URL(b);
    if (
      ua.origin !== ub.origin ||
      ua.host !== ub.host ||
      ua.pathname.replace(/\/$/, '') !== ub.pathname.replace(/\/$/, '')
    )
      return false;
    const sortedQuery = (search: string) =>
      [...new URLSearchParams(search)]
        .map(([key, value]) => `${key}=${value}`)
        .sort()
        .join('&');
    return sortedQuery(ua.search) === sortedQuery(ub.search);
  } catch {
    return a.replace(/\/$/, '') === b.replace(/\/$/, '');
  }
}

let bookmarkVersion = 0;

function applyBookmarkState(filled: boolean) {
  if (!bookmarkBtn) return;
  bookmarkBtn.classList.toggle('bm-filled', filled);
}

function currentBookmarkUrl(): string | null {
  const id = currentId();
  if (id == null) return null;
  const tracked = urls.get(id);
  const proto = tracked ? INTERNAL_TRACKED_TO_PROTO.get(tracked) : null;
  if (proto) return proto;

  const frame = frames.get(id);
  if (frame) {
    try {
      const live = frame.contentWindow?.location.href ?? '';
      if (live && !live.startsWith('about:')) {
        const decoded = decodeUrl(live) ?? tryDecodeURI(live) ?? live;
        if (!decoded.startsWith('lunar://')) return decoded;
      }
    } catch {}
  }

  const raw = currentUrl();
  if (!raw) return null;
  if (raw.startsWith('lunar://')) return null;
  return raw;
}

async function updateBookmarkState() {
  if (!bookmarkBtn) return;
  const url = currentBookmarkUrl();
  if (!url) {
    applyBookmarkState(false);
    return;
  }
  const requestVersion = ++bookmarkVersion;
  const list = await readFavorites();
  if (requestVersion !== bookmarkVersion) return;
  applyBookmarkState(list.some(b => urlsMatch(b.url, url)));
}

bookmarkBtn?.addEventListener('mousedown', (e: Event) => {
  e.preventDefault();
  e.stopPropagation();
});

bookmarkBtn?.addEventListener('click', async (e: Event) => {
  e.stopPropagation();
  const url = currentBookmarkUrl();
  if (!url) return;

  const id = currentId();
  const list = await readFavorites();
  const saved = list.some(b => urlsMatch(b.url, url));

  let next: Favorite[];
  if (saved) {
    next = list.filter(b => !urlsMatch(b.url, url));
  } else {
    const title = (id != null ? titles.get(id) : '') || url;
    let icon = '';
    if (id != null) {
      const blobUrl = icons.get(id);
      if (blobUrl) {
        try {
          const res = await fetch(blobUrl);
          const blob = await res.blob();
          icon = await new Promise(r => {
            const f = new FileReader();
            f.onloadend = () => r(f.result as string);
            f.readAsDataURL(blob);
          });
        } catch {}
      }
    }
    next = [...list, { title, url, icon }];
  }
  await configAPI.bookmarks.setItem('list', next);
  bookmarkCache = next;
  applyBookmarkState(!saved);
  void renderFavorites();
});

const favoritesBar = host.querySelector('#pins') as HTMLElement | null;
const favoritesRow = host.querySelector('#pin-row') as HTMLElement | null;

type Favorite = { title: string; url: string; icon: string };

const HIDDEN_FAVORITES = new Set(['lunar://gm4']);

let bookmarkCache: Favorite[] | null = null;
async function readFavorites(): Promise<Favorite[]> {
  if (bookmarkCache) return bookmarkCache;
  const value = await configAPI.bookmarks.getItem<unknown>('list');
  bookmarkCache = Array.isArray(value)
    ? value.flatMap(item => {
        if (!item || typeof item !== 'object') return [];
        const entry = item as Partial<Favorite>;
        const url = typeof entry.url === 'string' ? entry.url : '';
        if (!url) return [];
        return [
          {
            title: typeof entry.title === 'string' && entry.title ? entry.title : url,
            url,
            icon: typeof entry.icon === 'string' ? entry.icon : '',
          },
        ];
      })
    : [];
  return bookmarkCache;
}

function favoriteIcon(icon: string): HTMLElement {
  if (icon.startsWith('data:') || icon.startsWith('blob:')) {
    const img = document.createElement('img');
    img.src = icon;
    img.alt = '';
    img.className = 'h-3.5 w-3.5 flex-shrink-0 rounded-sm';
    return img;
  }
  const i = document.createElement('i');
  i.dataset.lucide = icon || 'globe';
  i.className = 'h-3.5 w-3.5 flex-shrink-0';
  return i;
}

function favoriteGo(url: string) {
  window.dispatchEvent(new CustomEvent('_n2', { detail: url }));
}

let favoritesVersion = 0;
let showFavorites = false;

function makeFavChip(bm: Favorite) {
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.title = bm.title;
  chip.className = 'favorite-chip group';

  const label = document.createElement('span');
  label.className = 'favorite-label';
  label.textContent = bm.title;

  const del = document.createElement('span');
  del.setAttribute('role', 'button');
  del.dataset.removeFavorite = '';
  del.className = 'favorite-remove';
  del.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';

  chip.append(favoriteIcon(bm.icon), label, del);

  chip.addEventListener('click', async e => {
    if (!(e.target as Element).closest('[data-remove-favorite]')) {
      favoriteGo(bm.url);
      return;
    }
    const updated = (await readFavorites()).filter(b => b.url !== bm.url);
    await configAPI.bookmarks.setItem('list', updated);
    bookmarkCache = updated;
    void renderFavorites();
    void updateBookmarkState();
  });
  return chip;
}

async function renderFavorites() {
  if (!favoritesBar || !favoritesRow) return;
  const version = ++favoritesVersion;
  const list = (await readFavorites()).filter(bm => !HIDDEN_FAVORITES.has(bm.url));
  if (version !== favoritesVersion) return;
  favoritesRow.hidden = !showFavorites;
  favoritesBar.replaceChildren(...list.map(makeFavChip));
  replaceIcons?.(favoritesBar);
  favoritesBar.scrollLeft = 0;
}

favoritesBar?.addEventListener(
  'wheel',
  (e: WheelEvent) => {
    if (!e.deltaY) return;
    e.preventDefault();
    favoritesBar.scrollLeft += e.deltaY;
  },
  { passive: false },
);

void renderFavorites();
void configAPI.get('favoritesBar').then(value => {
  showFavorites = value === true;
  void renderFavorites();
});
window.addEventListener('_settings-favorites', event => {
  showFavorites = (event as CustomEvent<boolean>).detail;
  void renderFavorites();
});
window.addEventListener('_settings-bookmarks-changed', () => {
  bookmarkCache = null;
  void renderFavorites();
  void updateBookmarkState();
});

onUrl((id, url, kind) => {
  if (!frames.has(id)) return;
  if (kind === 'history') recordHistoryPop(id, url);
  else recordTabHistory(id, url);
  if (id === currentId()) syncActiveControls();
});

host.addEventListener('click', e => {
  if ((e.target as HTMLElement).closest('button[data-id]')) {
    requestAnimationFrame(syncActiveControls);
  }
});

syncActiveControls();
