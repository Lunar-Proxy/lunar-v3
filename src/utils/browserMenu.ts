import { currentId, frames } from './tabs/state';
import { host } from './shadow.js';
import { tabs } from './tabs/api';

export function initBrowserMenu(options: {
  back: Element | null;
  forward: Element | null;
  reload: Element | null;
  bookmarkBtn: HTMLElement | null;
  openSettings: () => void;
}) {
  const menuBtn = host().querySelector('[data-action="menu"]') as HTMLButtonElement | null;
  const browserMenu = host().querySelector('#browser-menu') as HTMLElement | null;
  const browserZoomLabel = host().querySelector('#browser-zoom-label') as HTMLElement | null;
  const browserBookmarkLabel = host().querySelector(
    '#browser-bookmark-label',
  ) as HTMLElement | null;
  const zoomByTab = new Map<number, number>();
  const devtoolsOpen = new WeakMap<Window, boolean>();

  function sizeMenuIcons() {
    browserMenu?.querySelectorAll('svg').forEach(icon => {
      icon.setAttribute('width', '16');
      icon.setAttribute('height', '16');
      (icon as SVGElement).style.width = '16px';
      (icon as SVGElement).style.height = '16px';
    });
  }

  function activeFrame() {
    const id = currentId();
    return id == null ? null : (frames.get(id) ?? null);
  }

  function syncZoomLabel(id: number | null) {
    if (!browserZoomLabel) return;
    browserZoomLabel.textContent = `${(id == null ? 100 : zoomByTab.get(id)) ?? 100}%`;
  }

  function applyBrowserZoom() {
    const frame = activeFrame();
    const id = currentId();
    const zoom = zoomByTab.get(id ?? -1) ?? 100;
    const root = frame?.contentDocument?.documentElement;
    if (root) root.style.zoom = `${zoom}%`;
    if (browserZoomLabel) browserZoomLabel.textContent = `${zoom}%`;
  }

  function updateBookmarkLabel() {
    if (!browserBookmarkLabel) return;
    browserBookmarkLabel.textContent = options.bookmarkBtn?.classList.contains('bm-filled')
      ? 'Unbookmark this tab'
      : 'Bookmark this tab';
  }

  function hideBrowserMenu() {
    browserMenu?.classList.add('hidden');
  }

  function showBrowserMenu() {
    browserMenu?.classList.remove('hidden');
    void updateBookmarkLabel();
    requestAnimationFrame(sizeMenuIcons);
  }

  function pathHasTarget(e: Event, target: EventTarget | null) {
    return !!target && e.composedPath().includes(target);
  }

  menuBtn?.addEventListener('click', (e: Event) => {
    e.stopPropagation();
    if (browserMenu?.classList.contains('hidden')) showBrowserMenu();
    else hideBrowserMenu();
  });

  function zoomBy(delta: number) {
    const id = currentId();
    if (id == null) return;
    zoomByTab.set(id, Math.min(200, Math.max(50, (zoomByTab.get(id) ?? 100) + delta)));
    applyBrowserZoom();
  }

  function run(action: string) {
    if (action === 'zoom-out') return zoomBy(-10);
    if (action === 'zoom-in') return zoomBy(10);

    hideBrowserMenu();

    if (action === 'new-tab') {
      tabs.newTab('/new');
    } else if (action === 'back') {
      options.back?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    } else if (action === 'forward') {
      options.forward?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    } else if (action === 'refresh') {
      options.reload?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    } else if (action === 'fullscreen') {
      const target = activeFrame() ?? document.documentElement;
      if (document.fullscreenElement) void document.exitFullscreen();
      else void target.requestFullscreen();
    } else if (action === 'bookmark') {
      options.bookmarkBtn?.click();
      setTimeout(updateBookmarkLabel, 0);
    } else if (action === 'devtools') {
      const targetWindow = activeFrame()?.contentWindow ?? window;
      const w = targetWindow as any;
      if (!w.eruda) {
        const script = targetWindow.document.createElement('script');
        script.src = 'https://eruda.liriliri.io/eruda.js';
        script.onload = () => {
          w.eruda?.init();
          devtoolsOpen.set(targetWindow, true);
        };
        targetWindow.document.head.appendChild(script);
      } else if (devtoolsOpen.get(targetWindow)) {
        w.eruda.hide();
        devtoolsOpen.set(targetWindow, false);
      } else {
        w.eruda.show();
        devtoolsOpen.set(targetWindow, true);
      }
    } else if (action === 'settings') {
      options.openSettings();
    }
  }

  browserMenu?.addEventListener('click', (e: Event) => {
    const item = (e.target as HTMLElement).closest<HTMLElement>('[data-browser-menu]');
    if (!item) return;
    e.stopPropagation();
    run(item.dataset.browserMenu!);
  });

  const SHORTCUTS: Record<string, string> = {
    t: 'new-tab',
    ArrowLeft: 'back',
    ArrowRight: 'forward',
    r: 'refresh',
    f: 'fullscreen',
    d: 'bookmark',
    i: 'devtools',
    ',': 'settings',
    '=': 'zoom-in',
    '-': 'zoom-out',
  };

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') return hideBrowserMenu();
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    const action = SHORTCUTS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!action) return;
    e.preventDefault();
    run(action);
  }

  document.addEventListener('click', (e: Event) => {
    if (!browserMenu || browserMenu.classList.contains('hidden')) return;
    if (pathHasTarget(e, browserMenu) || pathHasTarget(e, menuBtn)) return;
    hideBrowserMenu();
  });

  document.addEventListener('keydown', onKeydown);

  window.addEventListener('blur', () => {
    if (!browserMenu || browserMenu.classList.contains('hidden')) return;
    hideBrowserMenu();
  });

  host()
    .querySelectorAll('iframe')
    .forEach(frame => {
      frame.addEventListener('load', () => {
        try {
          frame.contentWindow?.addEventListener('pointerdown', hideBrowserMenu);
          frame.contentWindow?.addEventListener('focus', hideBrowserMenu);
          frame.contentWindow?.addEventListener('keydown', onKeydown);
        } catch {}
        const id = Number(frame.dataset.id);
        const zoom = zoomByTab.get(id);
        if (zoom != null && zoom !== 100) {
          try {
            const root = frame.contentDocument?.documentElement;
            if (root) root.style.zoom = `${zoom}%`;
          } catch {}
        }
      });
    });

  host().addEventListener('click', e => {
    if ((e.target as Element | null)?.closest('button[data-id]')) {
      requestAnimationFrame(() => {
        applyBrowserZoom();
        syncZoomLabel(currentId());
      });
    }
  });
}
