import { appUrl } from './build';

const CHII_CDN = 'https://cdn.jsdelivr.net/npm/chii@1.15.5/public/';

const CHII_CLOSE_CSS = `
.chii-dock-close {
  position: absolute;
  z-index: 200001;
  top: 6px;
  right: 10px;
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: #a6adc8;
  font: 22px/1 system-ui, sans-serif;
  cursor: pointer;
}
`;

const PREV_HEIGHT = 'data-dock-prev-height';

function setPanelVisible(
  targetWindow: Window,
  targetDocument: Document,
  panel: HTMLElement,
  visible: boolean,
): void {
  const body = targetDocument.body;
  if (!body) return;

  panel.hidden = !visible;
  if (!visible) {
    body.style.height = body.getAttribute(PREV_HEIGHT) ?? '';
    return;
  }

  targetWindow.requestAnimationFrame(() => {
    if (!panel.hidden) {
      body.style.height = `${Math.max(0, targetWindow.innerHeight - panel.getBoundingClientRect().height)}px`;
    }
  });
}

function installCloseButton(
  targetWindow: Window,
  targetDocument: Document,
  panel: HTMLElement,
): void {
  if (panel.querySelector('[data-dock-close]')) return;
  if (!targetDocument.querySelector('style[data-dock-close]')) {
    const style = targetDocument.createElement('style');
    style.setAttribute('data-dock-close', '');
    style.textContent = CHII_CLOSE_CSS;
    (targetDocument.head ?? targetDocument.documentElement).appendChild(style);
  }
  const restoreBodyHeight = () => {
    const body = targetDocument.body;
    if (panel.hidden && body) {
      body.style.height = body.getAttribute(PREV_HEIGHT) ?? '';
    }
  };
  targetWindow.addEventListener('resize', restoreBodyHeight, { passive: true });
  const close = targetDocument.createElement('button');
  close.type = 'button';
  close.setAttribute('data-dock-close', '');
  close.title = 'Hide DevTools';
  close.textContent = '×';
  close.className = 'chii-dock-close';
  close.addEventListener('click', event => {
    event.stopPropagation();
    setPanelVisible(targetWindow, targetDocument, panel, false);
  });
  panel.appendChild(close);
}

export function toggleChiiDevtools(frame: HTMLIFrameElement | null): void {
  try {
    const targetWindow = frame?.contentWindow as (Window & { ChiiServerUrl?: string }) | null;
    const targetDocument = frame?.contentDocument;
    if (!targetWindow || !targetDocument) return;

    const panel = targetDocument.querySelector<HTMLElement>('.__chobitsu-hide__');
    if (panel) {
      setPanelVisible(targetWindow, targetDocument, panel, Boolean(panel.hidden));
      return;
    }
    if (targetDocument.querySelector('script[data-dock-target]')) return;

    const chiiBase = new URL(appUrl('/chii/'), window.location.origin).href;
    targetWindow.ChiiServerUrl = chiiBase;
    if (targetDocument.body) {
      targetDocument.body.setAttribute(PREV_HEIGHT, targetDocument.body.style.height);
    }

    const observer = new MutationObserver(() => {
      const devtoolsPanel = targetDocument.querySelector<HTMLElement>('.__chobitsu-hide__');
      if (!devtoolsPanel) return;
      clearTimeout(observerTimer);
      installCloseButton(targetWindow, targetDocument, devtoolsPanel);
      setPanelVisible(targetWindow, targetDocument, devtoolsPanel, true);
      observer.disconnect();
    });
    let observerTimer = window.setTimeout(() => observer.disconnect(), 30_000);
    observer.observe(targetDocument.documentElement, { childList: true, subtree: true });

    const script = targetDocument.createElement('script');
    script.setAttribute('data-dock-target', '');
    script.setAttribute('data-dock-state', 'loading');
    script.setAttribute('embedded', 'true');
    script.setAttribute('cdn', CHII_CDN);
    script.src = `${CHII_CDN}target.js`;
    script.addEventListener(
      'load',
      () => {
        script.setAttribute('data-dock-state', 'loaded');
        clearTimeout(observerTimer);
        observerTimer = window.setTimeout(() => observer.disconnect(), 15_000);
      },
      { once: true },
    );
    script.addEventListener(
      'error',
      () => {
        clearTimeout(observerTimer);
        observer.disconnect();
        script.remove();
      },
      { once: true },
    );
    void fetch(appUrl('/api/chii/session'), { credentials: 'same-origin' })
      .then(response => {
        if (!response.ok) throw new Error(`Chii session returned ${response.status}`);
        if (!targetDocument.head?.isConnected) return;
        targetDocument.head.appendChild(script);
      })
      .catch(() => {
        clearTimeout(observerTimer);
        observer.disconnect();
        script.remove();
      });
  } catch {}
}
