import {
  currentId,
  findTab,
  frames,
  icons,
  frameTitle,
  nextId,
  setCurrent,
  tabButtons,
  titles,
  decodeUrl,
  resolveProxiedUrl,
  urls,
  watchers,
  setNewTabHandler,
  scramFrames,
  emit,
  replaceIcons,
  onRefresh,
  tryDecodeURI,
  getViewContainer,
  disposeTabState,
  onCurrentChange,
  isScramjetErrorFrame,
  setFrameSrc,
  type UrlEventKind,
} from './state';
import { internalAppUrl, isStaticDeployment } from '../build';
import { host } from '../ui/shadow';
import { type InternalRoute, INTERNAL_LABELS, INTERNAL_PROTOS, INTERNAL_ROUTES } from './types';
import { cancelVisit, visit, waitForController } from './navigation';
import { spinner, fetchIcon, syncProgress } from './favicon';
import { siteIdentityFor } from './siteIdentity';

const titleWatchers = new Map<number, () => void>();
const historyWatchers = new Map<number, () => void>();

function isInternal(url: string | undefined): url is InternalRoute {
  return !!url && (INTERNAL_ROUTES as readonly string[]).includes(url);
}

function normalizedPageUrl(value: string): string {
  const decoded = decodeUrl(value) ?? tryDecodeURI(value) ?? value;
  try {
    const url = new URL(decoded, window.location.origin);
    return `${url.origin}${url.pathname}${url.search}`;
  } catch {
    return decoded;
  }
}

function frameMatchesTrackedUrl(id: number, frame: HTMLIFrameElement): boolean {
  const tracked = urls.get(id);
  if (!tracked || isInternal(tracked)) return !!tracked;
  try {
    const live = frame.contentWindow?.location.href;
    if (!live || live === 'about:blank') return false;
    return normalizedPageUrl(live) === normalizedPageUrl(tracked);
  } catch {
    return false;
  }
}

function adoptLoadedFrameUrl(
  id: number,
  frame: HTMLIFrameElement,
  kind: UrlEventKind = 'navigate',
): boolean {
  if (isScramjetErrorFrame(frame)) return false;
  try {
    const live = frame.contentWindow?.location.href;
    if (!live || live.startsWith('about:')) return false;
    const actual = decodeUrl(live);
    if (!actual || !/^https?:\/\//i.test(actual) || actual === urls.get(id)) return false;
    urls.set(id, actual);
    emit(id, actual, kind);
    return true;
  } catch {
    return false;
  }
}

function watchHistory(id: number, frame: HTMLIFrameElement): () => void {
  let win: Window | null = null;
  let boundDocument: Document | null = null;
  const onChange = () => {
    setTimeout(() => {
      if (frames.get(id) !== frame) return;
      if (adoptLoadedFrameUrl(id, frame, 'history')) return;
      const tracked = urls.get(id);
      if (tracked) emit(id, tracked, 'history');
    }, 0);
  };
  const bind = () => {
    const next = frame.contentWindow;
    let doc: Document | null = null;
    try {
      doc = next?.document ?? null;
    } catch {
      doc = null;
    }
    if (!next || !doc || (next === win && doc === boundDocument)) return;
    try {
      win?.removeEventListener('popstate', onChange);
      win?.removeEventListener('hashchange', onChange);
    } catch {}
    win = next;
    boundDocument = doc;
    try {
      win.addEventListener('popstate', onChange);
      win.addEventListener('hashchange', onChange);
    } catch {}
  };
  bind();
  frame.addEventListener('load', bind);
  return () => {
    frame.removeEventListener('load', bind);
    try {
      win?.removeEventListener('popstate', onChange);
      win?.removeEventListener('hashchange', onChange);
    } catch {}
    win = null;
    boundDocument = null;
  };
}

onRefresh((id, url) => {
  const tracked = urls.get(id);
  if (isInternal(tracked)) {
    setLabel(id, INTERNAL_LABELS[tracked]);
    return;
  }
  const frame = frames.get(id);
  if (frame && isScramjetErrorFrame(frame)) {
    setLabel(id, 'Site error');
    return;
  }
  if (frame && !frameMatchesTrackedUrl(id, frame)) {
    const requested = tracked ? (decodeUrl(tracked) ?? tracked) : url;
    try {
      const address = new URL(requested, window.location.origin);
      if (address.protocol === 'http:' || address.protocol === 'https:') {
        setLabel(id, address.hostname);
      }
    } catch {}
    return;
  }
  if (frame) {
    const title = frameTitle(id, frame);
    if (title && title !== 'New') setLabel(id, title);
    else if (url && url !== 'New') setLabel(id, url);
  } else if (url && url !== 'New') {
    setLabel(id, url);
  }
  if (url?.startsWith('http')) void fetchIcon(id, url);
});

export function setLabel(id: number, text: string) {
  const el = findTab(id)?.querySelector<HTMLElement>('[data-title]');
  if (!el) return;
  const tracked = urls.get(id);
  const address = tracked ? (decodeUrl(tracked) ?? tryDecodeURI(tracked) ?? tracked) : '';
  const label = isScramjetErrorFrame(frames.get(id))
    ? 'Site error'
    : siteIdentityFor(address).title?.trim() || text;
  if (el.textContent !== label) el.textContent = label;
  el.title = label;
  titles.set(id, label);
}

window.addEventListener('_settings-site-identity-changed', event => {
  const { host: changedHost } = (event as CustomEvent<{ host?: string }>).detail ?? {};
  if (!changedHost) return;
  for (const [id, tracked] of urls) {
    let host: string;
    try {
      host = new URL(decodeUrl(tracked) ?? tracked, window.location.origin).host;
    } catch {
      continue;
    }
    if (host !== changedHost) continue;
    const frame = frames.get(id);
    if (frame) setLabel(id, frameTitle(id, frame));
  }
});

function ensureFrameLoaded(id: number, frame: HTMLIFrameElement) {
  if (!frame) return;
  if (frame.src && frame.src !== 'about:blank') return;
  const tracked = urls.get(id);
  if (!tracked) return;
  if (isInternal(tracked)) {
    const target = internalAppUrl(tracked);
    if (isStaticDeployment()) {
      void waitForController().then(() => {
        if (frame.src && frame.src !== 'about:blank') return;
        if (urls.get(id) !== tracked) return;
        setFrameSrc(frame, target);
      });
    } else {
      setFrameSrc(frame, target);
    }
    return;
  }
  void visit(id, frame, tracked).catch(() => spinner(id, false));
}

export function focusTab(bar: HTMLElement, id: number) {
  const all = Array.from(bar.querySelectorAll<HTMLButtonElement>('button[data-id]'));
  const idx = all.findIndex(t => Number(t.dataset.id) === id);
  if (idx < 0) return;

  const prevId = currentId();
  const nextButton = all[idx];

  all.forEach((t, i) => {
    const on = i === idx;
    t.dataset.active = String(on);
    t.dataset.adjacent = String(i === idx - 1 || i === idx + 1);
    t.classList.toggle('z-10', on);
    t.style.backgroundColor = '';
    t.style.borderColor = '';
  });

  if (prevId != null && prevId !== id) {
    frames.get(prevId)?.style.setProperty('display', 'none');
  }

  setCurrent(id);
  syncProgress(id);
  const frame = frames.get(id);
  frame?.style.setProperty('display', 'block');
  if (frame) ensureFrameLoaded(id, frame);

  const barRect = bar.getBoundingClientRect();
  const buttonRect = nextButton.getBoundingClientRect();
  if (buttonRect.left < barRect.left || buttonRect.right > barRect.right) {
    nextButton.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  const tracked = urls.get(id);
  if (tracked && isInternal(tracked)) {
    setLabel(id, INTERNAL_LABELS[tracked]);
    emit(id, INTERNAL_PROTOS[tracked]);
  } else if (frame) {
    const t = frameTitle(id, frame);
    if (t) setLabel(id, t);
    if (tracked) {
      const display = tryDecodeURI(tracked) ?? tracked;
      emit(id, display);
    } else {
      emit(id, '/new');
    }
  }
}

export function makeTab(id: number): HTMLButtonElement {
  const b = document.createElement('button');
  b.dataset.id = String(id);
  b.dataset.active = 'false';
  b.dataset.loading = 'false';
  b.style.padding = '0 9px';
  b.style.fontSize = '14px';
  b.className =
    'tab-btn group flex items-center gap-1.5 rounded-md flex-shrink-0 bg-[var(--color-bg-hover)] text-[var(--color-text-default)] font-medium border border-transparent transition-colors duration-150 overflow-hidden select-none';
  b.innerHTML = `
  <span class="flex-shrink-0 w-4 h-4 flex items-center justify-center" data-tab-icon>
  <span data-lucide="globe"></span>
  </span>
  <span data-title class="flex-1 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-left pl-[1px] mr-1" style="font-size:14px;font-weight:500;line-height:18px;">New</span>
  <span data-close class="flex-shrink-0 rounded-full cursor-pointer flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all duration-150" style="width:20px;height:20px;">
  <span data-lucide="x" style="width:14px;height:14px;"></span>
  </span>
  `;

  tabButtons.set(id, b);

  return b;
}

function watchTitle(id: number, frame: HTMLIFrameElement) {
  let observed: Document | null = null;
  let active = false;
  let scheduled = false;
  let lastDocTitle = '';

  const updateTitle = () => {
    if (!frames.has(id) || isInternal(urls.get(id))) return;
    const doc = frame.contentDocument;
    if (!doc || doc !== observed) return;
    const title = frameTitle(id, frame).replace(/\s+/g, ' ').trim();
    if (!title || title === 'New') return;
    if (titles.get(id) !== title) setLabel(id, title);
  };

  const syncTitle = () => {
    const doc = frame.contentDocument;
    if (!doc || doc !== observed) return;
    if (doc.title === lastDocTitle) return;
    lastDocTitle = doc.title;
    updateTitle();
  };

  const refreshTitle = () => {
    lastDocTitle = '';
    updateTitle();
  };

  const scheduleSync = () => {
    if (!active || scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      syncTitle();
    });
  };

  const observer = new MutationObserver(scheduleSync);

  const observe = () => {
    if (!observed || active) return;
    try {
      observer.observe(observed.documentElement ?? observed, {
        childList: true,
        subtree: true,
        characterData: true,
      });
      active = true;
    } catch {}
  };
  const unobserve = () => {
    if (!active) return;
    observer.disconnect();
    active = false;
  };

  const updateActive = (activeId: number | null) => {
    if (activeId === id) observe();
    else unobserve();
  };
  const unsubscribeCurrent = onCurrentChange(updateActive);

  const connect = () => {
    unobserve();
    if (observed) {
      observed.removeEventListener('readystatechange', refreshTitle);
      observed.removeEventListener('DOMContentLoaded', refreshTitle);
    }
    adoptLoadedFrameUrl(id, frame);
    const doc = frame.contentDocument ?? null;
    observed = doc;
    try {
      if (doc) {
        doc.addEventListener('readystatechange', refreshTitle);
        doc.addEventListener('DOMContentLoaded', refreshTitle, { once: true });
      }
    } catch {}
    updateActive(currentId());
    refreshTitle();
  };

  updateActive(currentId());
  connect();
  frame.addEventListener('load', connect);
  return () => {
    frame.removeEventListener('load', connect);
    if (observed) {
      observed.removeEventListener('readystatechange', refreshTitle);
      observed.removeEventListener('DOMContentLoaded', refreshTitle);
    }
    unsubscribeCurrent();
    unobserve();
  };
}

export function removeTab(bar: HTMLElement, id: number) {
  const b = findTab(id);
  if (!b) return;
  const wasActive = b.dataset.active === 'true';
  cancelVisit(id);
  titleWatchers.get(id)?.();
  historyWatchers.get(id)?.();
  disposeTabState(id);

  frames.get(id)?.remove();
  for (const map of [frames, icons, titles, urls, watchers, scramFrames, tabButtons])
    map.delete(id);
  titleWatchers.delete(id);
  historyWatchers.delete(id);
  b.remove();

  const remaining = Array.from(bar.querySelectorAll<HTMLButtonElement>('button[data-id]'));
  if (!remaining.length) {
    setCurrent(null);
    addTab(bar);
  } else if (wasActive) {
    const next = remaining.find(t => Number(t.dataset.id) > id) ?? remaining[remaining.length - 1];
    focusTab(bar, Number(next.dataset.id));
  }
}

setNewTabHandler(url => {
  const bar = host.querySelector<HTMLElement>('.tabs');
  if (!bar) return null;
  const target = resolveProxiedUrl(url);
  const frame = addTab(bar, target);
  const id = currentId();
  if (id == null || !frames.has(id)) return null;
  urls.set(id, target);
  emit(id, target);
  return frame.contentWindow;
});

export function addTab(bar: HTMLElement, url = '/new'): HTMLIFrameElement {
  const id = nextId();

  const frame = document.createElement('iframe');
  frame.dataset.id = String(id);
  frame.style.cssText =
    'width: 100%; flex: 1 1 auto; min-height: 0; border: 0; display: none; background: var(--color-bg-default);';

  const b = makeTab(id);
  b.style.animation = 'tab-pop 160ms ease-out';
  const addButton = bar.querySelector('.open-tab');

  bar.insertBefore(b, addButton);
  getViewContainer()?.appendChild(frame);
  frames.set(id, frame);
  urls.set(id, url);

  const onFrameLoad = () => {
    const tracked = urls.get(id);
    if (isInternal(tracked)) {
      setLabel(id, INTERNAL_LABELS[tracked]);
      spinner(id, false);
      return;
    }
    adoptLoadedFrameUrl(id, frame);
    spinner(id, false);
  };
  frame.addEventListener('load', onFrameLoad);
  frame.addEventListener('pageshow', onFrameLoad);

  titleWatchers.set(id, watchTitle(id, frame));
  historyWatchers.set(id, watchHistory(id, frame));
  focusTab(bar, id);
  replaceIcons?.(b);
  return frame;
}
