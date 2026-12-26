import errorPage from '../../error-page/error.html?raw';
import errorPageCss from '../../styles/errors/error-page.css?raw';
import { subEncode } from '../ui/fontsub';
import { createFontMap, fontFileForSeed, fontFamilyForSeed } from '../ui/fontmap';
import { host } from '../ui/shadow';
import { codec } from './codec';
import { appUrl } from '../build';

let buildSeed = '';
try {
  if (typeof __LUNAR_BUILD_ID__ === 'string') buildSeed = __LUNAR_BUILD_ID__;
} catch {}

const ERROR_PLUGIN_NAME = 'error-boundary';

let fontSourcePromise: Promise<string | undefined> | null = null;

function loadFontSource(): Promise<string | undefined> {
  fontSourcePromise ??= (async () => {
    try {
      const response = await fetch(appUrl(fontFileForSeed(buildSeed)), {
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) return undefined;
      const bytes = new Uint8Array(await response.arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      return `data:font/woff2;base64,${btoa(binary)}`;
    } catch {
      return undefined;
    }
  })().then(value => {
    if (!value) fontSourcePromise = null;
    return value;
  });
  return fontSourcePromise;
}

function clipboardDecoderScript(): string {
  const mapping = JSON.stringify(createFontMap(buildSeed).TO_ORIG)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  return `<script>(()=>{const map=${mapping};const decode=text=>Array.from(text,char=>map[char]||char).join("");document.addEventListener("copy",event=>{const text=document.getSelection()?.toString();if(!text)return;event.preventDefault();event.clipboardData?.setData("text/plain",decode(text));},true);})();</script>`;
}

function decodeProxyUrl(value: URL): string | null {
  const tail = value.pathname.split('/').filter(Boolean).at(-1) || '';
  if (/^(?:[\da-f]{2}){8,}$/i.test(tail)) {
    try {
      const bytes = new Uint8Array(tail.match(/.{2}/g)!.map(byte => Number.parseInt(byte, 16)));
      const decoded = new TextDecoder().decode(bytes);
      if (/^https?:\/\//i.test(decoded)) return new URL(decoded).href;
    } catch {}
  }
  try {
    const decoded = codec.decode(tail);
    if (/^https?:\/\//i.test(decoded)) return new URL(decoded).href;
  } catch {}
  return null;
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
  const themeRoot = host.querySelector<HTMLElement>('#app') ?? document.documentElement;
  const computed = getComputedStyle(themeRoot);
  const color = (name: string, fallback: string) =>
    computed.getPropertyValue(name).trim() || fallback;
  return {
    '--background': color('--color-bg-default', '#1e1e2e'),
    '--surface': color('--color-bg-surface', '#313244'),
    '--hover': color('--color-bg-hover', '#45475a'),
    '--border': color('--color-border', color('--color-bg-hover', '#45475a')),
    '--text': color('--color-text-default', '#cdd6f4'),
    '--muted': color('--color-text-muted', '#a6adc8'),
    '--subtle': color('--color-text-subtle', '#7f849c'),
    '--iris': color('--color-iris', '#cba6f7'),
    '--rose': color('--color-rose', '#f5c2e7'),
    '--font': computed.fontFamily.replace(/[^\w\s,"'-]/g, '') || 'system-ui, sans-serif',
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
  const fontFile = fontSource || appUrl(fontFileForSeed(seed));
  const fontFamily = fontFamilyForSeed(seed);
  const fontFace = `@font-face{font-family:'${fontFamily}';font-style:normal;font-weight:400;font-display:swap;src:url('${fontFile}') format('woff2');}`;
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
  const html = renderErrorPage(encodedTemplate, `${fontFace}\n${errorPageCss}`, {
    address: subEncode(address || 'the requested page'),
    detail: subEncode(errorMessage(error)),
    vars: {
      ...vars,
      '--font': `'${fontFamily}', ${vars['--font']}`,
    },
  });
  const themeBridge = `<script>(()=>{const map={"--color-bg-default":"--background","--color-bg-surface":"--surface","--color-bg-hover":"--hover","--color-border":"--border","--color-text-default":"--text","--color-text-muted":"--muted","--color-text-subtle":"--subtle","--color-iris":"--iris","--color-rose":"--rose"};addEventListener("message",event=>{if(event.origin!==location.origin||event.source!==parent||event.data?.type!=="error-theme-update")return;for(const target of Object.values(map)){const value=event.data.variables?.[target];if(typeof value==="string")document.documentElement.style.setProperty(target,value)}});if(parent!==window&&location.origin!=="null")parent.postMessage({type:"error-theme-request"},location.origin)})();</script>`;
  return html
    .replace('<html', '<html data-frame-error="true"')
    .replace('</body>', `${themeBridge}${clipboardDecoderScript()}</body>`);
}

type ErrorPageOptions = {
  address?: string;
  detail?: string;
  vars?: Record<string, string>;
};

function errorMessage(error: unknown): string {
  const raw =
    typeof error === 'number'
      ? `HTTP ${Math.trunc(error)}`
      : error instanceof Error
        ? error.message
        : String(error || 'Connection failed');
  return raw
    .replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, '[address]')
    .replace(/\s+/g, ' ')
    .slice(0, 320);
}

function renderErrorPage(template: string, css: string, options: ErrorPageOptions = {}): string {
  const defaults: Record<string, string> = {
    '--background': '#1e1e2e',
    '--surface': '#313244',
    '--hover': '#45475a',
    '--text': '#cdd6f4',
    '--muted': '#a6adc8',
    '--subtle': '#7f849c',
    '--iris': '#cba6f7',
    '--rose': '#f5c2e7',
    '--font': 'system-ui, sans-serif',
  };
  const vars = { ...defaults, ...(options.vars || {}) };
  const declarations = Object.keys(vars)
    .map(name => `${name}:${String(vars[name]).replace(/[<>{};\r\n]/g, '')}`)
    .join(';');
  const escape = (value: string) =>
    value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  const replacements: Record<string, string> = {
    __ERROR_PAGE_STYLE__: `<style>:root{${declarations}}\n${css}</style>`,
    __ADDRESS__: escape(options.address || 'the requested page'),
    __ERROR__: escape(options.detail || 'Connection failed'),
  };
  return template.replace(
    /__ERROR_PAGE_STYLE__|__ADDRESS__|__ERROR__/g,
    marker => replacements[marker],
  );
}

export async function createScramjetErrorPagePlugin(): Promise<any> {
  const { ManagedPlugin } = await import('@mercuryworkshop/scramjet-controller');
  const fontSource = await loadFontSource();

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
