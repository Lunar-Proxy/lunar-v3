import errorPage from '../error-page/error.html?raw';
import errorPageCss from '../styles/errors/error-page.css?raw';
import { errorMessage, renderErrorPage } from './errorPage';
import { subEncode } from './fontsub';
import { fontFileForSeed, FONT_FAMILY } from './fontmap';

let buildSeed = '';
try {
  if (typeof __LUNAR_BUILD_ID__ === 'string') buildSeed = __LUNAR_BUILD_ID__;
} catch {}

const ERROR_PLUGIN_NAME = 'error-boundary';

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

export function isNavigationRequest(request: any): boolean {
  const destination = request?.destination ?? request?.rawDestination;
  return (
    request?.mode === 'navigate' &&
    (!destination || destination === 'document' || destination === 'iframe') &&
    (!request?.method || request.method === 'GET' || request.method === 'HEAD')
  );
}

function themeVars(): Record<string, string> {
  const root = getComputedStyle(document.documentElement);
  const body = getComputedStyle(document.body);
  const color = (name: string, fallback: string) => root.getPropertyValue(name).trim() || fallback;
  return {
    '--background': color('--color-bg-default', '#191724'),
    '--surface': color('--color-bg-surface', '#26233a'),
    '--hover': color('--color-bg-hover', '#2a273f'),
    '--text': color('--color-text-default', '#e0def4'),
    '--muted': color('--color-text-muted', '#908caa'),
    '--subtle': color('--color-text-subtle', '#6e6a86'),
    '--iris': color('--color-iris', '#c4a7e7'),
    '--rose': color('--color-rose', '#ebbcba'),
    '--font': body.fontFamily.replace(/[^\w\s,"'-]/g, '') || 'system-ui, sans-serif',
  };
}

export function scramjetErrorDocument(
  address: string,
  error: unknown,
  fontSource?: string,
): string {
  let seed = '';
  try {
    if (typeof __LUNAR_BUILD_ID__ === 'string') seed = __LUNAR_BUILD_ID__;
  } catch {}
  const fontFile = fontSource || new URL(fontFileForSeed(seed), location.origin).href;
  const fontFace = `@font-face{font-family:'${FONT_FAMILY}';font-style:normal;font-weight:400;font-display:swap;src:url('${fontFile}') format('woff2');}`;
  const parsed = new DOMParser().parseFromString(errorPage, 'text/html');
  const walker = parsed.createTreeWalker(parsed, NodeFilter.SHOW_TEXT);
  let textNode: Node | null;
  while ((textNode = walker.nextNode())) {
    const text = textNode.textContent || '';
    if (
      text.includes('__ERROR_PAGE_STYLE__') ||
      text.includes('__ADDRESS__') ||
      text.includes('__ERROR__')
    ) {
      continue;
    }
    textNode.textContent = subEncode(text);
  }
  const encodedTemplate = `<!doctype html>${parsed.documentElement.outerHTML}`.replace(
    "'Trying again…'",
    `'${subEncode('Trying again…')}'`,
  );
  const vars = themeVars();
  return renderErrorPage(encodedTemplate, `${fontFace}\n${errorPageCss}`, {
    address: subEncode(address || 'the requested page'),
    detail: subEncode(errorMessage(error)),
    vars: {
      ...vars,
      '--font': `'${FONT_FAMILY}', ${vars['--font']}`,
    },
  });
}

export async function createScramjetErrorPagePlugin(): Promise<any> {
  const { ManagedPlugin } = await import('@mercuryworkshop/scramjet-controller');
  let fontSource: string | undefined;
  try {
    const response = await fetch(new URL(fontFileForSeed(buildSeed), location.origin));
    if (response.ok) {
      const bytes = new Uint8Array(await response.arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      fontSource = `data:font/woff2;base64,${btoa(binary)}`;
    }
  } catch {}

  return new (class extends ManagedPlugin {
    constructor() {
      super(ERROR_PLUGIN_NAME, []);
    }

    install(frame: any): void {
      super.install(frame);
      this.tap(frame.hooks.error.request, (context: any, props: any) => {
        if (!isNavigationRequest(context.rawrequest)) return;
        props.suppressError = true;
        props.setResponse = {
          body: scramjetErrorDocument(requestAddress(context), context.error, fontSource),
          headers: [
            ['content-type', 'text/html; charset=utf-8'],
            ['cache-control', 'no-store'],
            ['cross-origin-embedder-policy', 'require-corp'],
            ['cross-origin-opener-policy', 'same-origin'],
            ['cross-origin-resource-policy', 'same-origin'],
            ['x-content-type-options', 'nosniff'],
          ],
          status: 200,
          statusText: 'OK',
        };
      });
    }
  })();
}
