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
  urls,
  watchers,
  setNewTabHandler,
  scramFrames,
  emit,
  replaceIcons,
  onRefresh,
  tryDecodeURI,
  getViewContainer,
} from './state';
import { host } from '../shadow';
import { type InternalRoute, INTERNAL_LABELS, INTERNAL_PROTOS, INTERNAL_ROUTES } from './types';
import { cancelVisit, visit, visitHasDispatched } from './navigation';
import { clearIconState, spinner, fetchIcon, syncProgress } from './favicon';

const titleWatchers = new Map<number, () => void>();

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

function adoptLoadedFrameUrl(id: number, frame: HTMLIFrameElement): void {
  if (!visitHasDispatched(id)) return;
  try {
    const live = frame.contentWindow?.location.href;
    if (!live || live.startsWith('about:')) return;
    const actual = decodeUrl(live) ?? tryDecodeURI(live) ?? live;
    if (/^https?:\/\//i.test(actual) && actual !== urls.get(id)) {
      urls.set(id, actual);
      emit(id, actual);
    }
  } catch {
    // Cross-origin frame URLs cannot be inspected; keep the requested URL.
  }
}

onRefresh((id, url) => {
  const tracked = urls.get(id);
  if (tracked && isInternal(tracked)) {
    setLabel(id, INTERNAL_LABELS[tracked]);
    return;
  }
  const frame = frames.get(id);
  if (frame && !frameMatchesTrackedUrl(id, frame)) {
    const requested = tracked ? decodeUrl(tracked) ?? tracked : url;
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
    if (title && title !== 'New Tab') setLabel(id, title);
    else if (url && url !== 'New Tab') setLabel(id, url);
  } else if (url && url !== 'New Tab') {
    setLabel(id, url);
  }
  if (url?.startsWith('http')) void fetchIcon(id, url);
});

export function setLabel(id: number, text: string) {
  const el = findTab(id)?.querySelector<HTMLElement>('[data-title]');
  if (!el) return;
  if (el.textContent !== text) el.textContent = text;
  el.title = text;
  titles.set(id, text);
}

function ensureFrameLoaded(id: number, frame: HTMLIFrameElement) {
  if (!frame) return;
  if (frame.src && frame.src !== 'about:blank') return;
  const tracked = urls.get(id);
  if (!tracked) return;
  if (isInternal(tracked)) {
    frame.src = tracked;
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

  bar.querySelectorAll<HTMLElement>('.separator').forEach(sep => {
    const prev = sep.previousElementSibling as HTMLElement | null;
    const next = sep.nextElementSibling as HTMLElement | null;
    sep.dataset.hide = String(prev?.dataset?.active === 'true' || next?.dataset?.active === 'true');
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
  b.style.cssText = `height:35px; padding:0 9px; font-size:14px; min-width:145px; width:145px; flex:0 0 145px;`;
  b.className =
    'tab-btn group flex items-center gap-1.5 rounded-lg flex-shrink-0 bg-[var(--color-bg-hover)] text-[var(--color-text-default)] font-medium border border-transparent transition-colors duration-150 overflow-hidden select-none';
  b.innerHTML = `
  <span class="flex-shrink-0 w-4 h-4 flex items-center justify-center" data-tab-icon>
  <span data-lucide="globe"></span>
  </span>
  <span data-title class="flex-1 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-left pl-[1px] mr-1" style="font-size:14px;font-weight:500;line-height:18px;">New Tab</span>
  <span data-close class="flex-shrink-0 rounded-full cursor-pointer flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all duration-150" style="width:20px;height:20px;">
  <span data-lucide="x" style="width:14px;height:14px;"></span>
  </span>
  `;

  tabButtons.set(id, b);

  return b;
}

function watchTitle(id: number, frame: HTMLIFrameElement) {
  const onTitleChange = () => {
    if (!frames.has(id) || (urls.get(id) && isInternal(urls.get(id)))) return false;
    if (!frameMatchesTrackedUrl(id, frame)) return false;
    let title = '';
    try {
      title = frame.contentDocument?.title?.trim() ?? '';
    } catch {}
    if (!title || title === 'New Tab') return false;
    if (titles.get(id) !== title) setLabel(id, title);
    return true;
  };

  const observer = new MutationObserver(onTitleChange);

  const connect = () => {
    observer.disconnect();
    adoptLoadedFrameUrl(id, frame);
    try {
      const doc = frame.contentDocument;
      if (doc) {
        observer.observe(doc.head ?? doc.documentElement, {
          childList: true,
          subtree: true,
          characterData: true,
        });
      }
    } catch {
      // Cross-origin frames cannot expose their document title.
    }
    onTitleChange();
  };

  connect();
  frame.addEventListener('load', connect);
  return () => {
    frame.removeEventListener('load', connect);
    observer.disconnect();
  };
}

export function removeTab(bar: HTMLElement, id: number) {
  const b = findTab(id);
  if (!b) return;
  const wasActive = b.dataset.active === 'true';
  cancelVisit(id);
  clearIconState(id);
  titleWatchers.get(id)?.();
  titleWatchers.delete(id);

  const prevSep = b.previousElementSibling;
  const nextSep = b.nextElementSibling;

  if (prevSep?.classList.contains('separator')) {
    prevSep.remove();
  } else if (nextSep?.classList.contains('separator')) {
    nextSep.remove();
  }

  frames.get(id)?.remove();
  frames.delete(id);
  icons.delete(id);
  titles.delete(id);
  urls.delete(id);
  watchers.delete(id);
  scramFrames.delete(id);
  tabButtons.delete(id);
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
  const bar = host().querySelector<HTMLElement>('.tabs');
  if (!bar) return null;
  addTab(bar);
  const id = currentId();
  const frame = id != null ? frames.get(id) : null;
  if (id == null || !frame) return null;
  urls.set(id, url);
  emit(id, url);
  void visit(id, frame, url);
  return frame.contentWindow;
});

export function addTab(bar: HTMLElement, url = '/new') {
  const id = nextId();

  const frame = document.createElement('iframe');
  frame.dataset.id = String(id);
  frame.title = 'Tab content';
  frame.style.cssText =
    'width: 100%; flex: 1 1 auto; min-height: 0; border: 0; display: none; background: var(--color-bg-default);';

  const b = makeTab(id);
  b.style.animation = 'tab-pop 160ms ease-out';
  const addButton = bar.querySelector('.new-tab');

  if (bar.querySelector('button[data-id]')) {
    const sep = document.createElement('div');
    sep.className = 'separator';
    sep.style.cssText =
      'width:1px;height:18px;flex-shrink:0;margin:0 4px;background:var(--color-bg-hover);pointer-events:none;transition:opacity 140ms ease;align-self:center;';
    if (addButton) bar.insertBefore(sep, addButton);
    else bar.appendChild(sep);
  }
  if (addButton) bar.insertBefore(b, addButton);
  else bar.appendChild(b);
  getViewContainer()?.appendChild(frame);
  frames.set(id, frame);
  urls.set(id, url);

  const onFrameLoad = () => {
    const tracked = urls.get(id);
    if (tracked && isInternal(tracked)) {
      setLabel(id, INTERNAL_LABELS[tracked]);
      spinner(id, false);
      return;
    }
    adoptLoadedFrameUrl(id, frame);
    if (!frameMatchesTrackedUrl(id, frame)) return;
    const t = frameTitle(id, frame);
    if (t) setLabel(id, t);
    spinner(id, false);
  };
  frame.addEventListener('load', onFrameLoad);
  frame.addEventListener('pageshow', onFrameLoad);

  titleWatchers.set(id, watchTitle(id, frame));
  focusTab(bar, id);
  replaceIcons?.(b);
}
