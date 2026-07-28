import { currentId, frames, shadow } from './tabs/state';
import { tabs } from './tabs/api';

export function initBrowserMenu(options: {
  back: Element | null;
  forward: Element | null;
  reload: Element | null;
  bookmarkBtn: HTMLElement | null;
  openSettings: () => void;
}) {
  const menuBtn = shadow.querySelector('[data-action="settings"]') as HTMLButtonElement | null;
  const browserMenu = shadow.querySelector('#browser-menu') as HTMLElement | null;
  const browserZoomLabel = shadow.querySelector('#browser-zoom-label') as HTMLElement | null;
  const browserBookmarkLabel = shadow.querySelector('#browser-bookmark-label') as HTMLElement | null;
  let browserZoom = 100;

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
    return id == null ? null : frames.get(id) ?? null;
  }

  function applyBrowserZoom() {
    const frame = activeFrame();
    const target = frame?.contentDocument?.documentElement ?? document.documentElement;
    target.style.zoom = `${browserZoom}%`;
    if (browserZoomLabel) browserZoomLabel.textContent = `${browserZoom}%`;
  }

  function urlsMatch(a: string, b: string): boolean {
    try {
      const ua = new URL(a), ub = new URL(b);
      return ua.origin === ub.origin && ua.pathname.replace(/\/$/, '') === ub.pathname.replace(/\/$/, '') && ua.search === ub.search;
    } catch {
      return a.replace(/\/$/, '') === b.replace(/\/$/, '');
    }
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

  function pathHasTarget(e: Event, target: EventTarget | null) {
    return !!target && e.composedPath().includes(target);
  }

  menuBtn?.addEventListener('click', (e: Event) => {
    e.stopPropagation();
    browserMenu?.classList.toggle('hidden');
    void updateBookmarkLabel();
    requestAnimationFrame(sizeMenuIcons);
  });

  browserMenu?.addEventListener('click', (e: Event) => {
    const item = (e.target as HTMLElement).closest<HTMLElement>('[data-browser-menu]');
    if (!item) return;
    e.stopPropagation();
    const action = item.dataset.browserMenu;

    if (action === 'zoom-out') {
      browserZoom = Math.max(50, browserZoom - 10);
      applyBrowserZoom();
      return;
    }

    if (action === 'zoom-in') {
      browserZoom = Math.min(200, browserZoom + 10);
      applyBrowserZoom();
      return;
    }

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
      const frame = activeFrame();
      const target = frame ?? document.documentElement;
      if (document.fullscreenElement) void document.exitFullscreen();
      else void target.requestFullscreen();
    } else if (action === 'bookmark') {
      options.bookmarkBtn?.click();
      setTimeout(updateBookmarkLabel, 0);
    } else if (action === 'devtools') {
      const frame = activeFrame();
      const targetWindow = frame?.contentWindow ?? window;
      if (!(targetWindow as any).eruda) {
        const script = targetWindow.document.createElement('script');
        script.src = 'https://eruda.liriliri.io/eruda.js';
        script.onload = () => (targetWindow as any).eruda?.init();
        targetWindow.document.head.appendChild(script);
      } else {
        (targetWindow as any).eruda.destroy()();
      }
    } else if (action === 'extensions') {
      tabs.newTab('/ext');
    } else if (action === 'settings') {
      options.openSettings();
    }
  });

  document.addEventListener('click', (e: Event) => {
    if (!browserMenu || browserMenu.classList.contains('hidden')) return;
    if (pathHasTarget(e, browserMenu) || pathHasTarget(e, menuBtn)) return;
    hideBrowserMenu();
  });

  document.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Escape') hideBrowserMenu();
  });

  window.addEventListener('blur', () => {
    if (!browserMenu || browserMenu.classList.contains('hidden')) return;
    hideBrowserMenu();
  });

  shadow.querySelectorAll('iframe').forEach(frame => {
    frame.addEventListener('load', () => {
      try {
        frame.contentWindow?.addEventListener('pointerdown', hideBrowserMenu);
        frame.contentWindow?.addEventListener('focus', hideBrowserMenu);
      } catch {}
    });
  });
}
