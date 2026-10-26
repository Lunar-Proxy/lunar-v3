const CHII_CDN = 'https://chii.liriliri.io/playground/';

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
    body.style.height = body.dataset.lunarChiiPreviousHeight ?? '';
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
  if (panel.querySelector('[data-lunar-chii-close]')) return;
  const restoreBodyHeight = () => {
    const body = targetDocument.body;
    if (panel.hidden && body) {
      body.style.height = body.dataset.lunarChiiPreviousHeight ?? '';
    }
  };
  targetWindow.addEventListener('resize', restoreBodyHeight, { passive: true });
  const close = targetDocument.createElement('button');
  close.type = 'button';
  close.dataset.lunarChiiClose = 'true';
  close.title = 'Hide DevTools';
  close.setAttribute('aria-label', 'Hide DevTools');
  close.textContent = '×';
  close.style.cssText = [
    'position:absolute',
    'z-index:200001',
    'top:6px',
    'right:10px',
    'width:28px',
    'height:28px',
    'display:grid',
    'place-items:center',
    'padding:0',
    'border:0',
    'border-radius:4px',
    'background:transparent',
    'color:#908caa',
    'font:22px/1 system-ui,sans-serif',
    'cursor:pointer',
  ].join(';');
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
    if (targetDocument.querySelector('script[data-lunar-chii]')) return;

    const chiiBase = new URL('/chii/', window.location.origin).href;
    targetWindow.ChiiServerUrl = chiiBase;
    if (targetDocument.body) {
      targetDocument.body.dataset.lunarChiiPreviousHeight = targetDocument.body.style.height;
    }

    const observer = new MutationObserver(() => {
      const devtoolsPanel = targetDocument.querySelector<HTMLElement>('.__chobitsu-hide__');
      if (!devtoolsPanel) return;
      installCloseButton(targetWindow, targetDocument, devtoolsPanel);
      setPanelVisible(targetWindow, targetDocument, devtoolsPanel, true);
      observer.disconnect();
    });
    observer.observe(targetDocument.documentElement, { childList: true, subtree: true });

    const script = targetDocument.createElement('script');
    script.dataset.lunarChii = 'true';
    script.dataset.chiiState = 'loading';
    script.setAttribute('embedded', 'true');
    script.setAttribute('cdn', CHII_CDN);
    script.src = `${CHII_CDN}target.js`;
    script.addEventListener(
      'load',
      () => {
        script.dataset.chiiState = 'loaded';
      },
      { once: true },
    );
    script.addEventListener(
      'error',
      () => {
        observer.disconnect();
        script.remove();
      },
      { once: true },
    );
    void fetch('/api/chii/session', { credentials: 'same-origin' })
      .then(response => {
        if (!response.ok) throw new Error(`Chii session returned ${response.status}`);
        if (!targetDocument.head?.isConnected) return;
        targetDocument.head.appendChild(script);
      })
      .catch(() => script.remove());
  } catch {}
}
