function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function decodeProxyUrl(value: URL): string | null {
  const tail = value.pathname.split('/').filter(Boolean).at(-1) || '';
  if (!/^(?:[\da-f]{2}){8,}$/i.test(tail)) return null;
  try {
    const bytes = new Uint8Array(tail.match(/.{2}/g)!.map(byte => Number.parseInt(byte, 16)));
    const decoded = new TextDecoder().decode(bytes);
    return /^https?:\/\//i.test(decoded) ? new URL(decoded).href : null;
  } catch {
    return null;
  }
}

function requestAddress(request: any): string {
  const candidates = [
    request?.rawrequest?.rawUrl,
    request?.rawUrl,
    request?.parsed?.url?.href,
    request?.request?.url,
    request?.url,
  ];
  for (const raw of candidates) {
    if (typeof raw !== 'string' || !raw) continue;
    try {
      const value = new URL(raw, location.origin);
      const decoded = decodeProxyUrl(value);
      if (decoded) return decoded;
      if (value.origin !== location.origin) return value.href;
      if (!/^\/(?:v1|blob|download|assets|client|o|cdn)\//.test(value.pathname)) {
        return `${value.pathname}${value.search}${value.hash}`;
      }
    } catch {}
  }
  return 'the requested page';
}

export function isDocumentRequest(request: any): boolean {
  const destinations = [request?.destination, request?.rawDestination];
  return (
    request?.mode === 'navigate' ||
    destinations.includes('document') ||
    destinations.includes('iframe')
  );
}

function isRateLimitResponse(response: Response): boolean {
  return (
    response.status === 429 || (response.status === 503 && response.headers.has('retry-after'))
  );
}

type ErrorPageTheme = {
  background: string;
  surface: string;
  hover: string;
  text: string;
  muted: string;
  subtle: string;
  iris: string;
  rose: string;
  font: string;
};

function lunarTheme(): ErrorPageTheme {
  const root = getComputedStyle(document.documentElement);
  const body = getComputedStyle(document.body);
  const color = (name: string, fallback: string) => root.getPropertyValue(name).trim() || fallback;
  const font = body.fontFamily.replace(/[^\w\s,"'-]/g, '') || 'system-ui, sans-serif';
  return {
    background: color('--color-bg-default', '#191724'),
    surface: color('--color-bg-surface', '#26233a'),
    hover: color('--color-bg-hover', '#2a273f'),
    text: color('--color-text-default', '#e0def4'),
    muted: color('--color-text-muted', '#908caa'),
    subtle: color('--color-text-subtle', '#6e6a86'),
    iris: color('--color-iris', '#c4a7e7'),
    rose: color('--color-rose', '#ebbcba'),
    font,
  };
}

export function scramjetErrorHtml(address: string, error: unknown, theme: ErrorPageTheme): string {
  const safeAddress = escapeHtml(address || 'the requested page');
  const rawError =
    typeof error === 'number'
      ? `HTTP ${Math.trunc(error)}`
      : error instanceof Error
        ? error.message
        : String(error || 'Connection failed');
  const safeError = escapeHtml(
    rawError
      .replace(/https?:\/\/\S+/gi, '[address]')
      .replace(/\s+/g, ' ')
      .slice(0, 320),
  );
  const css = {
    background: theme.background,
    surface: theme.surface,
    hover: theme.hover,
    text: theme.text,
    muted: theme.muted,
    subtle: theme.subtle,
    iris: theme.iris,
    rose: theme.rose,
    font: theme.font,
  };
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="dark">
  <title>Site error</title>
  <style>
    * { box-sizing: border-box; }
    html, body { min-height: 100%; }
    body {
      display: grid;
      min-height: 100vh;
      margin: 0;
      place-items: center;
      background: ${css.background};
      color: ${css.text};
      font: 14px/1.5 ${css.font};
    }
    main {
      width: min(660px, calc(100% - 48px));
      padding: 48px 0;
    }
    .heading { display: flex; flex-direction: column; align-items: flex-start; gap: 16px; margin-bottom: 24px; }
    .icon { width: 68px; height: 68px; flex: 0 0 auto; color: ${css.muted}; }
    h1 { margin: 0; font-size: 30px; font-weight: 600; letter-spacing: -.025em; }
    p { margin: 0; color: ${css.muted}; }
    .lead { margin-bottom: 8px; }
    .address { display: block; margin-bottom: 16px; color: ${css.text}; font-size: 14px; overflow-wrap: anywhere; }
    .details { margin-top: 24px; padding-top: 16px; border-top: 1px solid ${css.hover}; }
    .details-title { display: flex; align-items: center; gap: 7px; color: ${css.text}; font-size: 13px; font-weight: 500; }
    .details-title svg { width: 16px; height: 16px; flex: 0 0 auto; color: ${css.muted}; }
    code { display: block; margin-top: 8px; color: ${css.muted}; font: 12px/1.6 ui-monospace, SFMono-Regular, monospace; overflow-wrap: anywhere; }
    .actions { display: flex; gap: 8px; margin-top: 24px; }
    button {
      min-height: 36px;
      padding: 0 14px;
      border: 1px solid ${css.hover};
      border-radius: 6px;
      background: ${css.surface};
      color: ${css.muted};
      font: inherit;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
    }
    button:hover { border-color: ${css.hover}; background: ${css.hover}; color: ${css.text}; }
    button:focus-visible { outline: 2px solid ${css.iris}; outline-offset: 2px; }
    .primary { color: ${css.text}; }
    .loading::before {
      width: 13px;
      height: 13px;
      margin-right: 8px;
      border: 2px solid ${css.subtle};
      border-top-color: ${css.text};
      border-radius: 50%;
      content: '';
      display: inline-block;
      vertical-align: -2px;
      animation: spin 700ms linear infinite;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { .loading::before { animation: none; } button { transition: none; } }
    @media (max-width: 520px) {
      main { width: min(100% - 36px, 660px); }
      .heading { align-items: flex-start; gap: 16px; }
      .icon { width: 52px; height: 52px; }
      h1 { font-size: 25px; }
    }
  </style>
</head>
<body>
  <main>
    <div class="heading">
      <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <path d="M14 2v6h6M9 13h.01M15 13h.01M8.5 18c1-1.2 2.3-1.8 3.5-1.8s2.5.6 3.5 1.8" />
      </svg>
      <h1>This page couldn’t load</h1>
    </div>
    <p class="lead">This address couldn’t be reached:</p>
    <span class="address">${safeAddress}</span>
    <p>The site may be unavailable. Select “Try again” to retry, or “Back” to return.</p>
    <section class="details">
      <div class="details-title">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="m10.3 3.9-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3.1l-8-14a2 2 0 0 0-3.4 0Z" />
          <path d="M12 9v4m0 4h.01" />
        </svg>
        Error details
      </div>
      <code>${safeError}</code>
    </section>
    <div class="actions">
      <button type="button" onclick="parent.postMessage({type:'lunar:scramjet-error-home'}, '*')">Back</button>
      <button class="primary" type="button" onclick="this.disabled=true;this.classList.add('loading');this.textContent='Trying again…';setTimeout(()=>location.reload(),120)">Try again</button>
    </div>
  </main>
</body>
</html>`;
}

export function scramjetErrorDocument(address: string, error: unknown): string {
  return scramjetErrorHtml(address, error, lunarTheme());
}

export async function createScramjetErrorPagePlugin(): Promise<any> {
  const { ManagedPlugin } = await import('@mercuryworkshop/scramjet-controller');

  return new (class extends ManagedPlugin {
    constructor() {
      super('lunar-error-page', []);
    }

    install(frame: any): void {
      super.install(frame);
      this.tap(frame.hooks.fetch.response, (context: any, props: any) => {
        const response = props.response;
        if (
          !isDocumentRequest(context.request) ||
          response.status < 400 ||
          isRateLimitResponse(response)
        )
          return;
        response.body = scramjetErrorHtml(requestAddress(context), response.status, lunarTheme());
        response.status = 200;
        response.statusText = 'OK';
        response.headers.set('content-type', 'text/html; charset=utf-8');
        response.headers.set('cache-control', 'no-store');
        response.headers.delete('content-length');
        response.headers.delete('content-encoding');
        response.headers.delete('content-security-policy');
        response.headers.delete('content-security-policy-report-only');
        response.headers.delete('x-frame-options');
      });
      this.tap(frame.hooks.error.request, (context: any, props: any) => {
        if (!isDocumentRequest(context.rawrequest)) return;
        props.suppressError = true;
        props.setResponse = {
          body: scramjetErrorHtml(requestAddress(context), context.error, lunarTheme()),
          headers: [
            ['content-type', 'text/html; charset=utf-8'],
            ['cache-control', 'no-store'],
            ['x-content-type-options', 'nosniff'],
          ],
          status: 200,
          statusText: 'OK',
        };
      });
    }
  })();
}
