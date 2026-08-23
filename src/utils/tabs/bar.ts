import {
  currentId,
  scramFrames,
  frames,
  urls,
  shadow,
  icons,
  titles,
  onUrl,
  frameTitle,
  tryDecodeURI,
  decodeUrl,
  emit,
  replaceIcons,
} from './state';
import { INTERNAL_PROTOS, INTERNAL_LABELS, type InternalRoute } from './types';
import { spinner, fetchIcon } from './favicon';
import { currentUrl, visit } from './navigation';
import configAPI from '../config/config';
import { open as openSettings } from '../settings';
import { initBrowserMenu } from '../browserMenu';

const back = shadow().querySelector('[data-nav="back"]');
const forward = shadow().querySelector('[data-nav="forward"]');
const reload = shadow().querySelector('[data-nav="reload"]');

const INTERNAL_TRACKED_TO_PROTO = new Map(Object.entries(INTERNAL_PROTOS));
const tabHistory = new Map<number, string[]>();
const tabHistoryIndex = new Map<number, number>();
const pendingHistoryMove = new Map<number, { direction: -1 | 1; targetUrl: string }>();

function normalizeHistoryUrl(url: string) {
  try {
    const parsed = new URL(url);
    const pathname = parsed.pathname.replace(/\/$/, '') || '/';
    return `${parsed.origin}${pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return url.replace(/\/$/, '');
  }
}

function navAction(id: number, fn: () => void) {
  spinner(id, true);
  const iframe = frames.get(id);
  const onNav = () => {
    spinner(id, false);
    iframe?.removeEventListener('load', onNav);
    iframe?.removeEventListener('pageshow', onNav);

    const tracked = urls.get(id);
    if (tracked && (INTERNAL_PROTOS as any)[tracked]) {
      return;
    }
    if (iframe) {
      let frameUrl = '';
      try {
        frameUrl = iframe.contentWindow?.location.href || '';
      } catch {}
      const effectiveUrl = frameUrl && !frameUrl.startsWith('about:') ? frameUrl : tracked;
      const display = effectiveUrl ? (tryDecodeURI(effectiveUrl) ?? effectiveUrl) : null;
      if (display) {
        void fetchIcon(id, display);
        emit(id, display);
      }
      const t = frameTitle(id, iframe);
      if (t) {
        const el = shadow().querySelector<HTMLElement>('button[data-id="' + id + '"] [data-title]');
        if (el) {
          el.textContent = t;
          titles.set(id, t);
        }
      }
    }
  };
  iframe?.addEventListener('load', onNav);
  iframe?.addEventListener('pageshow', onNav);
  fn();
  setTimeout(() => {
    spinner(id, false);
    iframe?.removeEventListener('load', onNav);
    iframe?.removeEventListener('pageshow', onNav);
  }, 8000);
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
    return;
  }
  setNavEnabled(back, canGoBack(id));
  setNavEnabled(forward, canGoForward(id));
}

function syncActiveControls() {
  syncNavButtons();
  void updateBookmarkState();
}

function recordTabHistory(id: number, url: string) {
  const history = tabHistory.get(id) ?? [];
  const index = tabHistoryIndex.get(id) ?? (history.length ? history.length - 1 : -1);
  const pending = pendingHistoryMove.get(id);
  const normalizedUrl = normalizeHistoryUrl(url);

  if (pending) {
    if (normalizeHistoryUrl(pending.targetUrl) !== normalizedUrl) return;
    if (pending.direction === -1) {
      if (index > 0) tabHistoryIndex.set(id, index - 1);
    } else if (history.length && index < history.length - 1) {
      tabHistoryIndex.set(id, index + 1);
    }
    pendingHistoryMove.delete(id);
    return;
  }

  if (index >= 0 && normalizeHistoryUrl(history[index]) === normalizedUrl) return;

  const next = history.slice(0, index + 1);
  if (normalizeHistoryUrl(next[next.length - 1] ?? '') !== normalizedUrl) next.push(url);
  tabHistory.set(id, next);
  tabHistoryIndex.set(id, next.length - 1);
}

function moveHistory(direction: -1 | 1) {
  const id = currentId();
  if (id == null) return;
  if (direction === -1 && !canGoBack(id)) return;
  if (direction === 1 && !canGoForward(id)) return;

  const history = tabHistory.get(id) ?? [];
  const index = tabHistoryIndex.get(id) ?? (history.length ? history.length - 1 : -1);
  const nextIndex = index + direction;
  const targetUrl = history[nextIndex];
  if (!targetUrl) return;

  const iframe = frames.get(id);
  if (!iframe) return;

  pendingHistoryMove.set(id, { direction, targetUrl });
  syncNavButtons();
  urls.set(id, targetUrl);

  navAction(id, () => {
    if (targetUrl.startsWith('/')) {
      iframe.src = targetUrl;
      emit(id, targetUrl);
      return;
    }

    void visit(id, iframe, targetUrl).catch(() => {
      pendingHistoryMove.delete(id);
      syncNavButtons();
    });
  });

  window.setTimeout(() => {
    const pending = pendingHistoryMove.get(id);
    if (
      pending &&
      pending.direction === direction &&
      normalizeHistoryUrl(pending.targetUrl) === normalizeHistoryUrl(targetUrl)
    ) {
      pendingHistoryMove.delete(id);
      syncNavButtons();
    }
  }, 1500);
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
  const scramFrame = scramFrames.get(id);
  if (scramFrame) {
    navAction(id, () => scramFrame.reload());
  } else {
    const iframe = frames.get(id);
    if (iframe) {
      navAction(id, () => {
        try {
          iframe.contentWindow?.location.reload();
        } catch {}
      });
    }
  }
});

const bookmarkBtn = shadow().querySelector('[data-bookmark]') as HTMLElement | null;

initBrowserMenu({ back, forward, reload, bookmarkBtn, openSettings });

const bmStyle = document.createElement('style');
bmStyle.textContent =
  '[data-bookmark].bm-filled { color: #c4a7e7 } [data-bookmark].bm-filled svg path { fill: #c4a7e7; stroke: #c4a7e7; }';
shadow().appendChild(bmStyle);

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
    const pa = new URLSearchParams(ua.search),
      pb = new URLSearchParams(ub.search);
    if (pa.size !== pb.size) return false;
    for (const [k, v] of pa) if (pb.get(k) !== v) return false;
    return true;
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
  const tracked = id != null ? urls.get(id) : '';
  const proto = tracked ? INTERNAL_TRACKED_TO_PROTO.get(tracked) : null;
  if (proto) return proto;

  const frame = frames.get(id);
  if (frame) {
    try {
      const live = frame.contentWindow?.location.href ?? '';
      if (live && !live.startsWith('about:')) {
        const decoded = tryDecodeURI(live) ?? decodeUrl(live) ?? live;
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
  const list = (await configAPI.bookmarks.getItem<any[]>('list')) || [];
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
  const list = (await configAPI.bookmarks.getItem<any[]>('list')) || [];
  const idx = list.findIndex(b => urlsMatch(b.url, url));

  if (idx >= 0) {
    list.splice(idx, 1);
    await configAPI.bookmarks.setItem('list', list);
    applyBookmarkState(false);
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
    list.push({ title, url, icon });
    await configAPI.bookmarks.setItem('list', list);
    applyBookmarkState(true);
  }
  void renderFavorites();
});

const favoritesBar = shadow().querySelector('#favorites-bar') as HTMLElement | null;
const favoritesBarRow = shadow().querySelector('#favorites-bar-row') as HTMLElement | null;

const FAVORITE_DEFAULTS: { title: string; url: string; icon: string }[] = [
  { title: 'Games', url: 'lunar://gm', icon: 'gamepad-2' },
  { title: 'Music', url: 'lunar://music', icon: 'music' },
];

function isFavoriteDefault(url: string) {
  return FAVORITE_DEFAULTS.some(d => d.url === url);
}

function favoriteLucideName(name: string): string {
  const lucide = (window as any).lucide as { icons?: Record<string, unknown> } | undefined;
  if (!lucide?.icons || !name) return 'globe';
  const key = name.replace(/(^|-)(\w)/g, (_m, _p, c: string) => c.toUpperCase());
  return key in lucide.icons ? name : 'globe';
}

function lucideIconHtml(name: string): string {
  const fallback = `<i data-lucide="${favoriteLucideName(name)}" class="h-4 w-4 flex-shrink-0"></i>`;
  const lucide = (window as any).lucide as { icons?: Record<string, unknown> } | undefined;
  if (!lucide?.icons) return fallback;
  const key = name.replace(/(^|-)(\w)/g, (_m, _p, c: string) => c.toUpperCase());
  const node = (lucide.icons as Record<string, any>)[key];
  if (!node) return fallback;
  const render = (n: any): string => {
    if (Array.isArray(n)) {
      if (typeof n[0] === 'string') {
        const [tag, attrs, children] = n;
        const a = Object.entries((attrs as any) || {})
          .map(([k, v]) => ` ${k}="${String(v).replace(/"/g, '&quot;')}"`)
          .join('');
        const kids = children
          ? Array.isArray(children)
            ? render(children)
            : String(children)
          : '';
        return `<${tag}${a}>${kids}</${tag}>`;
      }
      return (n as any[]).map(render).join('');
    }
    return '';
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="h-4 w-4 flex-shrink-0">${render(node)}</svg>`;
}

function favoriteIconHtml(icon: string): string {
  if (icon.startsWith('data:') || icon.startsWith('blob:')) {
    return `<img src="${icon}" alt="" class="h-4 w-4 flex-shrink-0 rounded-sm" />`;
  }
  if (icon.startsWith('<svg')) return icon;
  return lucideIconHtml(icon);
}

function favoriteGo(url: string) {
  const input = shadow().querySelector('.url-field') as HTMLInputElement | null;
  if (!input) return;
  input.value = url;
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
}

let favoritesVersion = 0;

function makeFavChip(bm: { title: string; url: string; icon: string }) {
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className =
    'group relative flex h-7 flex-shrink-0 cursor-pointer items-center gap-1.5 overflow-hidden rounded-lg px-2.5 text-[12px] font-medium text-text-muted transition-colors duration-150 hover:bg-bg-hover hover:text-text-default';
  chip.innerHTML = `
    ${favoriteIconHtml(bm.icon)}
    <span class="max-w-[120px] truncate select-none">${bm.title}</span>
    <button
      data-fav-delete
      class="flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full text-text-subtle opacity-0 transition-[opacity,background-color,color] duration-150 group-hover:opacity-100 hover:bg-bg-hover hover:text-text-default"
      aria-label="Delete favorite"
    >
      <svg xmlns="http://www.w3.org/2000/svg" width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
    </button>`;
  chip.addEventListener('click', e => {
    if ((e.target as Element).closest('[data-fav-delete]')) return;
    favoriteGo(bm.url);
  });
  const del = chip.querySelector<HTMLButtonElement>('[data-fav-delete]');
  del?.addEventListener('click', async e => {
    e.stopPropagation();
    const stored =
      (await configAPI.bookmarks.getItem<{ title: string; url: string; icon: string }[]>('list')) ||
      [];
    const updated = stored.filter(b => b.url !== bm.url);
    await configAPI.bookmarks.setItem('list', updated);
    void renderFavorites();
    void updateBookmarkState();
  });
  return chip;
}

async function renderFavorites() {
  if (!favoritesBar) return;
  const requestVersion = ++favoritesVersion;
  const list = ((await configAPI.bookmarks.getItem<{ title: string; url: string; icon: string }[]>('list')) || []).filter(
    bm => !isFavoriteDefault(bm.url),
  );
  if (requestVersion !== favoritesVersion) return;
  const hasFavorites = list.length > 0;
  if (favoritesBarRow) favoritesBarRow.style.display = hasFavorites ? '' : 'none';
  favoritesBar.innerHTML = '';
  for (const bm of list) {
    favoritesBar.appendChild(makeFavChip(bm));
  }
  replaceIcons?.(favoritesBar);
  favoritesBar.scrollLeft = 0;
}

favoritesBar?.addEventListener('wheel', (e: WheelEvent) => {
  if (!e.deltaY) return;
  e.preventDefault();
  favoritesBar.scrollLeft += e.deltaY;
}, { passive: false });

void renderFavorites();

onUrl((id, url) => {
  recordTabHistory(id, url);
  if (id === currentId()) syncActiveControls();
});

shadow().addEventListener('click', e => {
  if ((e.target as HTMLElement).closest('button[data-id]')) {
    requestAnimationFrame(syncActiveControls);
  }
});

syncActiveControls();
