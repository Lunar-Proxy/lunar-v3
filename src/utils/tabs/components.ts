import {
  findTab,
  frames,
  icons,
  frameTitle,
  nextId,
  setCurrent,
  titles,
  decodeUrl,
  createWatcher,
  urls,
  watchers,
  scramFrames,
  emit,
  shadow,
  replaceIcons,
  onRefresh,
  tryDecodeURI,
} from './state';
import {
  type TabId,
  type InternalRoute,
  INTERNAL_LABELS,
  INTERNAL_PROTOS,
  INTERNAL_ROUTES,
} from './types';
import { wrapper } from '../backend';
import { spinner, spinnerTimeout, fetchIcon } from './favicon';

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
  if (el) {
    el.textContent = text;
    titles.set(id, text);
  }
}

export function focusTab(bar: HTMLElement, id: number) {
  const all = Array.from(bar.querySelectorAll<HTMLButtonElement>('button[data-id]'));
  const idx = all.findIndex(t => Number(t.dataset.id) === id);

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

  setCurrent(id);

  frames.forEach((frame, frameId) => {
    frame.style.display = frameId === id ? 'block' : 'none';
  });

  const frame = frames.get(id);
  const tracked = urls.get(id);
  if (tracked && isInternal(tracked)) {
    setLabel(id, INTERNAL_LABELS[tracked]);
    emit(id, INTERNAL_PROTOS[tracked]);
  } else {
    if (frame) {
      const t = frameTitle(id, frame);
      if (t) setLabel(id, t);
    }
    if (tracked) {
      const display = tryDecodeURI(tracked) ?? tracked;
      emit(id, display);
    } else {
      emit(id, 'lunar://new');
    }
  }
}

export function makeTab(id: number): HTMLButtonElement {
  const b = document.createElement('button');
  b.dataset.id = String(id);
  b.dataset.active = 'false';
  b.dataset.loading = 'false';
  b.style.cssText = `height:34px; padding:0 10px; font-size:13px; min-width:90px; max-width:170px;`;
  b.className =
    'tab-btn group flex items-center gap-2 rounded-md flex-shrink-0 w-40 bg-[var(--color-bg-hover)] text-[var(--color-text-default)] font-medium border border-transparent transition-colors duration-150 overflow-hidden select-none';
  b.innerHTML = `
  <span class="flex-shrink-0 w-[18px] h-[18px] flex items-center justify-center" data-tab-icon>
  <span data-lucide="globe"></span>
  </span>
  <span data-title class="flex-1 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-left mr-1" style="max-width:170px;font-size:13.5px;font-weight:500;">New Tab</span>
  <span data-close class="flex-shrink-0 rounded-full cursor-pointer flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all duration-150" style="width:21px;height:21px;background:transparent;color:var(--color-text-subtle);">
  <span data-lucide="x" style="width:14px;height:14px;"></span>
  </span>
  `;

  const closeEl = b.querySelector<HTMLElement>('[data-close]')!;

  closeEl.addEventListener('mouseenter', () => {
    closeEl.style.backgroundColor = 'rgba(108,112,134,0.35)';
    closeEl.style.color = 'var(--color-text-default)';
  });

  closeEl.addEventListener('mouseleave', () => {
    closeEl.style.backgroundColor = 'transparent';
    closeEl.style.color = 'var(--color-text-subtle)';
  });

  return b;
}

function watchTitle(id: number, frame: HTMLIFrameElement) {
  const onTitleChange = () => {
    if (!frames.has(id)) return;
    if (urls.get(id) && isInternal(urls.get(id))) return;
    const t = frameTitle(id, frame);
    const prev = titles.get(id);
    if (t && t !== 'New Tab' && t !== prev) {
      titles.set(id, t);
      setLabel(id, t);
    }
  };

  const observer = new MutationObserver(onTitleChange);
  let fallbackTimer: ReturnType<typeof setInterval> | null = null;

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
      if (fallbackTimer) {
        clearInterval(fallbackTimer);
        fallbackTimer = null;
      }
    } catch {
      if (!fallbackTimer) {
        fallbackTimer = setInterval(() => {
          if (!frames.has(id)) {
            clearInterval(fallbackTimer!);
            fallbackTimer = null;
            return;
          }
          onTitleChange();
        }, 3000);
      }
    }
  };

  connect();
  frame.addEventListener('load', connect);
}

export function removeTab(bar: HTMLElement, id: number) {
  const b = findTab(id);
  if (!b) return;
  const wasActive = b.dataset.active === 'true';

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

export function addTab(bar: HTMLElement, url = '/new') {
  const id = nextId();
  const isNew = [
    '/new',
    'new',
    '/ext',
    'ext',
    '/gm',
    'gm',
    '/music',
    'music',
    '/i',
    'i',
    '/st',
    'st',
    'about:blank',
  ].includes(url);

  const frame = document.createElement('iframe');
  frame.dataset.id = String(id);
  frame.style.cssText =
    'width: 100%; height: 100%; border: 0; display: none; background: var(--color-bg-default);';

  const b = makeTab(id);
  b.style.animation = 'tab-pop 160ms ease-out';

  if (bar.querySelector('button[data-id]')) {
    const sep = document.createElement('div');
    sep.className = 'separator';
    sep.style.cssText =
      'width:1px;height:18px;flex-shrink:0;margin:0 8px;background:rgba(166,173,200,0.3);pointer-events:none;transition:opacity 140ms ease;align-self:center;';
    bar.appendChild(sep);
  }
  bar.appendChild(b);
  (shadow.querySelector('[data-view]') ?? shadow.querySelector('.container'))?.appendChild(frame);
  frames.set(id, frame);
  urls.set(id, url);

  if (!isNew) {
    spinnerTimeout(id);
    try {
      const displayUrl = tryDecodeURI(url) ?? decodeUrl(url) ?? url;
      setLabel(id, displayUrl);
      void fetchIcon(id, displayUrl);
    } catch {}
  }

  const watcher = createWatcher(id);
  watchers.set(id, watcher);

  frame.src = url;
  const onFrameLoad = () => {
    const tracked = urls.get(id);
    if (tracked && isInternal(tracked)) {
      setLabel(id, INTERNAL_LABELS[tracked]);
      spinner(id, false);
      return;
    }
    const t = frameTitle(id, frame);
    if (t) setLabel(id, t);
    const frameUrl = frame.contentWindow?.location.href;
    const effectiveUrl = frameUrl && !frameUrl.startsWith('about:') ? frameUrl : tracked;
    const display = effectiveUrl ? (tryDecodeURI(effectiveUrl) ?? effectiveUrl) : null;
    if (display) {
      void fetchIcon(id, display);
      emit(id, display);
    } else {
      spinner(id, false);
    }
  };
  frame.addEventListener('load', onFrameLoad);
  frame.addEventListener('pageshow', onFrameLoad);

  watchTitle(id, frame);
  focusTab(bar, id);
  replaceIcons?.(b);

  void wrapper.init().then(ctrl => {
    if (!ctrl) return;
    const frameObj = ctrl.createFrame(frame, { plugins: [watcher] });
    scramFrames.set(id, frameObj);
  });
}
