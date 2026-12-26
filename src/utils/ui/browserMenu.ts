import { currentId, decodeUrl, frames, onTabRemoved } from '../tabs/state';
import { currentUrl } from '../tabs/navigation';
import { host } from './shadow';
import { tabs } from '../tabs/api';
import { toggleChiiDevtools } from '../chii';
import { forEachFrame } from './frames';
import { closeFindInPage, initFindInPage, openFindInPage } from './findInPage';

export function initBrowserMenu(options: {
  back: Element | null;
  forward: Element | null;
  reload: Element | null;
  bookmarkBtn: HTMLElement | null;
}) {
  const menuBtn = host.querySelector('[data-action="menu"]') as HTMLButtonElement | null;
  const browserMenu = host.querySelector('#menu') as HTMLElement | null;
  const browserZoomLabel = host.querySelector('#zoom-label') as HTMLElement | null;
  const browserBookmarkLabel = host.querySelector('#pin-label') as HTMLElement | null;
  const zoomByTab = new Map<number, number>();
  onTabRemoved(id => zoomByTab.delete(id));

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

  function hideBrowserMenu(restoreFocus = false) {
    const wasOpen = !!browserMenu && !browserMenu.classList.contains('hidden');
    browserMenu?.classList.add('hidden');
    menuBtn?.setAttribute('aria-expanded', 'false');
    if (restoreFocus && wasOpen) menuBtn?.focus();
  }

  function showBrowserMenu() {
    browserMenu?.classList.remove('hidden');
    menuBtn?.setAttribute('aria-expanded', 'true');
    syncZoomLabel(currentId());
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

  function resetZoom() {
    const id = currentId();
    if (id == null) return;
    zoomByTab.set(id, 100);
    applyBrowserZoom();
  }

  function copyAddress() {
    const raw = currentUrl();
    if (!raw) return;
    let address = decodeUrl(raw) ?? raw;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(address)) {
      try {
        address = new URL(address, location.origin).href;
      } catch {}
    }
    void navigator.clipboard?.writeText(address).catch(() => {});
  }

  function run(action: string) {
    if (action === 'zoom-out') return zoomBy(-10);
    if (action === 'zoom-in') return zoomBy(10);
    if (action === 'reset-zoom') return resetZoom();

    hideBrowserMenu(true);

    if (action === 'open-tab') {
      tabs.newTab('/new');
    } else if (action === 'back') {
      options.back?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    } else if (action === 'forward') {
      options.forward?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    } else if (action === 'refresh') {
      options.reload?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    } else if (action === 'fullscreen') {
      const root = host;
      const target = root instanceof ShadowRoot ? root.host : document.documentElement;
      if (document.fullscreenElement) void document.exitFullscreen();
      else void target.requestFullscreen();
    } else if (action === 'bookmark') {
      options.bookmarkBtn?.click();
      setTimeout(updateBookmarkLabel, 0);
    } else if (action === 'settings') {
      window.dispatchEvent(new CustomEvent('_s1'));
    } else if (action === 'devtools') {
      toggleChiiDevtools(activeFrame());
    } else if (action === 'find') {
      openFindInPage();
    } else if (action === 'copy-address') {
      copyAddress();
    }
  }

  browserMenu?.addEventListener('click', (e: Event) => {
    const item = (e.target as HTMLElement).closest<HTMLElement>('[data-browser-menu]');
    if (!item) return;
    e.stopPropagation();
    run(item.dataset.browserMenu!);
  });

  const SHORTCUTS: Record<string, string> = {
    t: 'open-tab',
    ArrowLeft: 'back',
    ArrowRight: 'forward',
    r: 'refresh',
    f: 'fullscreen',
    d: 'bookmark',
    i: 'devtools',
    '=': 'zoom-in',
    '-': 'zoom-out',
  };

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      hideBrowserMenu(true);
      closeFindInPage();
      return;
    }
    const typingTarget = e.composedPath().some(target => {
      const element = target as Element;
      return (
        typeof element.matches === 'function' &&
        element.matches('input, textarea, select, [contenteditable="true"]')
      );
    });
    if (typingTarget) return;
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      hideBrowserMenu();
      openFindInPage();
      return;
    }
    const overlay = host.querySelector<HTMLElement>('#settings-overlay');
    if (overlay && !overlay.hidden) return;
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    const action = SHORTCUTS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!action) return;
    e.preventDefault();
    run(action);
  }

  host.addEventListener('click', (e: Event) => {
    if (!browserMenu || browserMenu.classList.contains('hidden')) return;
    if (pathHasTarget(e, browserMenu) || pathHasTarget(e, menuBtn)) return;
    hideBrowserMenu();
  });

  host.addEventListener('keydown', onKeydown as EventListener);

  window.addEventListener('blur', () => {
    if (!browserMenu || browserMenu.classList.contains('hidden')) return;
    hideBrowserMenu();
  });

  const boundFrames = new WeakSet<HTMLIFrameElement>();
  forEachFrame(host, frame => {
    if (boundFrames.has(frame)) return;
    boundFrames.add(frame);
    frame.addEventListener('load', () => {
      try {
        frame.contentWindow?.addEventListener('pointerdown', () => hideBrowserMenu());
        frame.contentWindow?.addEventListener('focus', () => hideBrowserMenu());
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

  host.addEventListener('click', e => {
    if ((e.target as Element | null)?.closest('button[data-id]')) {
      requestAnimationFrame(() => {
        applyBrowserZoom();
        syncZoomLabel(currentId());
      });
    }
  });

  initFindInPage();
}
