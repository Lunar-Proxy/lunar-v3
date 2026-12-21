import { checkUserAgent, type Browser } from '../../src/utils/ua';

type HeaderBag = Record<string, string | string[] | undefined>;

const header = (headers: HeaderBag, name: string): string => {
  const value = headers[name];
  if (value === undefined) return '';
  return typeof value === 'string' ? value : value.join(', ');
};

const ASSET_PATH =
  /\.(?:json|txt|xml|js|mjs|css|sty|woff2?|ttf|wasm|png|jpe?g|webp|gif|ico|map|mp4|mp3)$/i;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const HEADLESS_HINT = /headless/i;
const HTML_ACCEPT = /text\/html/i;
const ANY_ACCEPT = /\*\/\*/i;
const SIGNED_EXCHANGE = /application\/signed-exchange/i;
const GZIP = /gzip/i;
const NO_CACHE = /no-cache/i;
const LANGUAGE_SHAPE =
  /^[a-z]{2,3}(?:-[a-z0-9]{2,8})?(?:;q=0?\.\d{1,3})?(?:,\s*[a-z]{2,3}(?:-[a-z0-9]{2,8})?(?:;q=0?\.\d{1,3})?)*$/i;
const PRIORITY_SHAPE = /^(?:u=\d(?:,\s*[ino])?|[ino])$/i;
const CHROMIUM_ACCEPT = /image\/apng|application\/signed-exchange/i;
const CHROME_UA_VERSION = /Chrome\/(\d+)\.(\d+)\.(\d+)\.(\d+)/;
const HINT_PAIR = /"[^"]+";\s*v="\d+"/;
const SINGLE_VALUE_HEADERS = [
  'user-agent',
  'accept',
  'accept-language',
  'accept-encoding',
  'sec-ch-ua',
  'sec-ch-ua-mobile',
  'sec-ch-ua-platform',
  'sec-fetch-mode',
  'sec-fetch-site',
  'sec-fetch-dest',
] as const;
const HIGH_ENTROPY_HINT =
  /^sec-ch-ua-(?:arch|bitness|model|full-version|full-version-list|platform-version|wow64)$|^sec-ch-device-memory$|^device-memory$|^dpr$|^viewport-width$/;
const VALID_SITE = new Set(['none', 'same-origin', 'same-site', 'cross-site']);
const VALID_MODE = new Set(['navigate', 'cors', 'no-cors', 'same-origin', 'websocket']);
const VALID_DEST = new Set([
  'audio',
  'audioworklet',
  'document',
  'embed',
  'empty',
  'font',
  'frame',
  'iframe',
  'image',
  'json',
  'manifest',
  'object',
  'paintworklet',
  'report',
  'script',
  'serviceworker',
  'sharedworker',
  'style',
  'track',
  'video',
  'webidentity',
  'worker',
  'xmlhttprequest',
  'xslt',
]);

function headerOrderBroken(keys: string[]): boolean {
  const at = (name: string) => keys.indexOf(name);
  const ch = at('sec-ch-ua');
  const ua = at('user-agent');
  const accept = at('accept');
  const encoding = at('accept-encoding');
  const language = at('accept-language');
  if (ch !== -1 && ua !== -1 && ua < ch) return true;
  if (ua !== -1 && accept !== -1 && accept < ua) return true;
  if (encoding !== -1 && language !== -1 && language < encoding) return true;
  return false;
}

function firefoxLanguageWeights(value: string): boolean {
  if (!value || value.length > 1024) return false;
  const parts = value.split(',').map(part => part.trim());
  const count = parts.length;
  if (count < 2 || count > 9) return false;
  return parts.slice(1).every((part, index) => {
    const match = /;q=([\d.]+)$/.exec(part);
    if (!match) return false;
    const expected = Math.round((1 - (index + 1) / count) * 10) / 10;
    return Math.abs(Number(match[1]) - expected) < 1e-9;
  });
}

function bareSelfReferer(headers: HeaderBag): boolean {
  const referer = header(headers, 'referer').trim();
  if (!referer || !/^https?:\/\/[^/?#]+$/i.test(referer)) return false;
  try {
    const refererHost = new URL(referer).hostname.replace(/^www\./, '');
    const ownHost = header(headers, 'host')
      .replace(/^www\./, '')
      .split(':')[0];
    return !!ownHost && refererHost === ownHost;
  } catch {
    return false;
  }
}

function chromiumHintsMismatch(
  browser: Browser,
  claimed: string,
  secChUa: string,
  secChMobile: string,
  secChPlatform: string,
  secure: boolean,
): boolean {
  if (secure && browser.major >= 90) {
    if (!secChUa || !secChMobile || !secChPlatform) return true;
  }
  if (!secChUa && !secChMobile && !secChPlatform) return false;
  if (!secChUa) return true;

  if (!/Chromium/i.test(secChUa)) return true;

  const hintVersion = /"Chromium";v="(\d+)/i.exec(secChUa);
  if (hintVersion && Math.abs(Number(hintVersion[1]) - browser.major) >= 3) return true;

  const mobile = secChMobile.replace(/[?=]/g, '');
  if (mobile && mobile !== '0' && mobile !== '1') return true;
  if (mobile === '1' && !browser.mobile) return true;
  if (mobile === '0' && browser.mobile) return true;

  const platform = secChPlatform.replace(/"/g, '').toLowerCase();
  if (platform) {
    if (claimed && platform !== claimed) return true;
  }

  return false;
}

export function isScraper(headers: HeaderBag): boolean {
  for (const name of SINGLE_VALUE_HEADERS) {
    const value = headers[name];
    if (Array.isArray(value) && new Set(value).size > 1) return true;
  }

  const ua = header(headers, 'user-agent').trim();
  if (!ua) return true;
  if (ua.length > 512) return true;
  if (CONTROL_CHARS.test(ua)) return true;

  const facts = checkUserAgent(ua);
  if (facts.blocked) return true;
  const browser = facts.browser;
  if (!browser) return true;

  const secChUa = header(headers, 'sec-ch-ua');
  const secChMobile = header(headers, 'sec-ch-ua-mobile');
  const secChPlatform = header(headers, 'sec-ch-ua-platform');
  if (HEADLESS_HINT.test(secChUa)) return true;
  if (secChUa.length > 512) return true;
  if (secChUa && !HINT_PAIR.test(secChUa)) return true;

  const proto = header(headers, 'x-forwarded-proto').toLowerCase();
  const secure =
    proto === 'https' || header(headers, 'forwarded').toLowerCase().includes('proto=https');

  if (browser.family === 'chromium' && !browser.ios) {
    if (
      chromiumHintsMismatch(browser, facts.platform, secChUa, secChMobile, secChPlatform, secure)
    ) {
      return true;
    }
  } else if (!browser.ios && (secChUa || secChMobile || secChPlatform)) {
    return true;
  }

  const destination = header(headers, 'sec-fetch-dest').toLowerCase();
  const mode = header(headers, 'sec-fetch-mode').toLowerCase();
  const site = header(headers, 'sec-fetch-site').toLowerCase();
  const accept = header(headers, 'accept');
  const navigating =
    destination === 'document' ||
    destination === 'iframe' ||
    destination === 'frame' ||
    (!destination && (HTML_ACCEPT.test(accept) || ANY_ACCEPT.test(accept)));
  const documentNav =
    destination === 'document' ||
    destination === 'iframe' ||
    destination === 'frame' ||
    (!destination && HTML_ACCEPT.test(accept));

  if (documentNav) {
    const chromiumAccept = CHROMIUM_ACCEPT.test(accept);
    if (secChUa && !chromiumAccept) return true;
    if (browser.ios && !secChUa && chromiumAccept) return true;
    if (secChUa && firefoxLanguageWeights(header(headers, 'accept-language'))) return true;
  }
  if (bareSelfReferer(headers)) return true;

  if (site && !VALID_SITE.has(site)) return true;
  if (mode && !VALID_MODE.has(mode)) return true;
  if (destination && !VALID_DEST.has(destination)) return true;
  const user = header(headers, 'sec-fetch-user');
  if (user && user !== '?1') return true;
  const priority = header(headers, 'priority');
  if (priority && !PRIORITY_SHAPE.test(priority)) return true;

  if (
    mode === 'navigate' &&
    destination &&
    !['document', 'iframe', 'frame', 'empty'].includes(destination)
  ) {
    return true;
  }
  if (header(headers, 'sec-fetch-user') && mode !== 'navigate') return true;
  if (
    (destination === 'document' || destination === 'iframe' || destination === 'frame') &&
    mode &&
    mode !== 'navigate'
  ) {
    return true;
  }

  if (navigating) {
    if (!accept) return true;
    if (!HTML_ACCEPT.test(accept) && !ANY_ACCEPT.test(accept)) return true;
    if (
      (destination === 'document' || destination === 'iframe' || destination === 'frame') &&
      !HTML_ACCEPT.test(accept)
    ) {
      return true;
    }
    const language = header(headers, 'accept-language');
    if (!language) return true;
    if (!LANGUAGE_SHAPE.test(language)) return true;
    if (documentNav && !browser.ios) {
      const signedExchange = SIGNED_EXCHANGE.test(accept);
      if (browser.family === 'chromium' && !signedExchange) return true;
      if (browser.family !== 'chromium' && signedExchange) return true;
    }
    if (!GZIP.test(header(headers, 'accept-encoding'))) return true;
    if (header(headers, 'x-requested-with')) return true;
    if (NO_CACHE.test(header(headers, 'pragma'))) return true;

    if (!browser.ios && secure && (browser.family === 'chromium' || browser.family === 'firefox')) {
      if (browser.major >= 90) {
        if (!header(headers, 'sec-fetch-mode')) return true;
        if (!header(headers, 'sec-fetch-site')) return true;
        if (destination !== 'iframe' && destination !== 'frame') {
          if (header(headers, 'upgrade-insecure-requests') !== '1') return true;
        }
      }
    }
  }

  if (header(headers, 'accept-charset')) return true;

  let soft = 0;
  const keys = Object.keys(headers);
  if (documentNav && secChUa && browser.family === 'chromium' && !browser.ios) {
    if (headerOrderBroken(keys)) soft++;
  }
  if (
    documentNav &&
    site === 'none' &&
    !user &&
    !header(headers, 'referer') &&
    !header(headers, 'cookie')
  ) {
    soft++;
  }
  if (navigating && header(headers, 'origin')) soft++;
  if (navigating && browser.family === 'chromium' && header(headers, 'dnt')) soft++;
  if (navigating && browser.major >= 100 && !/\bbr\b/.test(header(headers, 'accept-encoding'))) {
    soft++;
  }
  if (navigating && site === 'none' && header(headers, 'referer')) soft++;
  for (const key of keys) {
    if (HIGH_ENTROPY_HINT.test(key)) {
      soft++;
      break;
    }
  }
  if (documentNav && browser.family === 'chromium' && !browser.ios && !browser.mobile) {
    const match = CHROME_UA_VERSION.exec(ua);
    if (match && (match[2] !== '0' || match[3] !== '0' || match[4] !== '0')) soft++;
  }
  if (
    secure &&
    !navigating &&
    !mode &&
    !site &&
    (browser.family === 'chromium' || browser.family === 'firefox') &&
    browser.major >= 90
  ) {
    soft++;
  }
  if (soft >= 2) return true;

  return false;
}

export const GATE_COOKIE = 'g2';

export function hasGateCookie(headers: HeaderBag): boolean {
  const cookie = header(headers, 'cookie');
  if (!cookie) return false;
  return cookie.split(';').some(part => part.trim().startsWith(`${GATE_COOKIE}=`));
}

export function gateCookieHeader(headers: HeaderBag): string {
  const proto = header(headers, 'x-forwarded-proto').toLowerCase();
  const secure =
    proto === 'https' || header(headers, 'forwarded').toLowerCase().includes('proto=https');
  return `${GATE_COOKIE}=1; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}

export function shouldGate(url: string, headers: HeaderBag): boolean {
  const pathname = String(url).split(/[?#]/)[0];
  if (ASSET_PATH.test(pathname)) return false;
  if (isScraper(headers)) return true;
  return hasGateCookie(headers) && header(headers, 'sec-fetch-user') !== '?1';
}

const SCRIPT_BLOCK = /<script\b[^>]*>[\s\S]*?<\/script\s*>/gi;
const SCRIPT_SELF_CLOSING = /<script\b[^>]*\/\s*>/gi;
const MODULE_PRELOAD = /<link\b[^>]*\brel\s*=\s*["']?modulepreload["']?[^>]*>/gi;
const SCRIPT_PRELOAD =
  /<link\b(?=[^>]*\brel\s*=\s*["']?preload["']?)(?=[^>]*\bas\s*=\s*["']?script["']?)[^>]*>/gi;
const APP_TEMPLATE = /<template\b[^>]*\bid\s*=\s*["']app-template["'][^>]*>[\s\S]*?<\/template>/gi;

export function stripClientScripts(source: string): string {
  return source
    .replace(SCRIPT_BLOCK, '')
    .replace(SCRIPT_SELF_CLOSING, '')
    .replace(MODULE_PRELOAD, '')
    .replace(SCRIPT_PRELOAD, '')
    .replace(APP_TEMPLATE, '');
}
