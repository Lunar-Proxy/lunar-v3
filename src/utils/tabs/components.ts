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
import { scramjetErrorDocument } from '../scramjetErrorPage';
import { type InternalRoute, INTERNAL_LABELS, INTERNAL_PROTOS, INTERNAL_ROUTES } from './types';
import { cancelVisit, visit } from './navigation';
import { clearIconState, spinner, fetchIcon, syncProgress } from './favicon';

function isInternal(url: string | undefined): url is InternalRoute {
  return !!url && (INTERNAL_ROUTES as readonly string[]).includes(url);
}

onRefresh((id, url) => {
  const tracked = urls.get(id);
  if (tracked && isInternal(tracked)) {
    setLabel(id, INTERNAL_LABELS[tracked]);
    return;
  }
  const frame = frames.get(id);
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
    let title = '';
    try {
      title = frame.contentDocument?.title?.trim() ?? '';
    } catch {}
    if (!title || title === 'New Tab') return false;
    if (titles.get(id) !== title) setLabel(id, title);
    return true;
  };

  const observer = new MutationObserver(onTitleChange);
  let titlePoll: ReturnType<typeof setInterval> | null = null;
  let attempts = 0;

  const stopPolling = () => {
    if (titlePoll) clearInterval(titlePoll);
    titlePoll = null;
  };

  const connect = () => {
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
    const foundTitle = onTitleChange();
    if (foundTitle) stopPolling();
    return foundTitle;
  };

  if (!connect()) {
    titlePoll = setInterval(() => {
      attempts++;
      if (!frames.has(id) || onTitleChange() || attempts >= 30) stopPolling();
    }, 500);
  }
  frame.addEventListener('load', connect);
}

export function removeTab(bar: HTMLElement, id: number) {
  const b = findTab(id);
  if (!b) return;
  const wasActive = b.dataset.active === 'true';
  cancelVisit(id);
  clearIconState(id);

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
    const t = frameTitle(id, frame);
    if (t) setLabel(id, t);
    let frameUrl: string | undefined;
    let crossOrigin = false;
    try {
      frameUrl = frame.contentWindow?.location.href;
    } catch {
      crossOrigin = true;
    }
    if (crossOrigin && tracked) {
      const address = decodeUrl(tracked) ?? tryDecodeURI(tracked) ?? tracked;
      try {
        const destination = new URL(address);
        if (destination.protocol === 'http:' || destination.protocol === 'https:') {
          frame.srcdoc = scramjetErrorDocument(
            address,
            new Error('The connection to this page was refused.'),
          );
          spinner(id, false);
          return;
        }
      } catch {}
    }
    const effectiveUrl = frameUrl && !frameUrl.startsWith('about:') ? frameUrl : tracked;
    const display = effectiveUrl
      ? (decodeUrl(effectiveUrl) ?? tryDecodeURI(effectiveUrl) ?? effectiveUrl)
      : null;
    spinner(id, false);
    if (display) {
      void fetchIcon(id, display);
      emit(id, display);
    }
  };
  frame.addEventListener('load', onFrameLoad);
  frame.addEventListener('pageshow', onFrameLoad);

  watchTitle(id, frame);
  focusTab(bar, id);
  replaceIcons?.(b);
}
