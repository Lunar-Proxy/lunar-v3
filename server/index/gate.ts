import { checkUserAgent, type Browser } from '../../src/utils/userAgent';

type HeaderBag = Record<string, string | string[] | undefined>;

const MAX_ARRAY_PARTS = 32;
const MAX_HEADER_KEYS = 2048;

const header = (headers: HeaderBag | null | undefined, name: string): string => {
  if (!headers || typeof headers !== 'object') return '';
  const value: unknown = headers[name];
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    const count = Math.min(value.length, MAX_ARRAY_PARTS);
    if (count === 0) return '';
    let joined = String(value[0] ?? '');
    for (let index = 1; index < count && joined.length <= 4096; index++) {
      joined += `, ${String(value[index] ?? '')}`;
    }
    return joined;
  }
  return value == null ? '' : String(value);
};

const ASSET_PATH =
  /\.(?:json|txt|xml|js|mjs|css|sty|woff2?|ttf|wasm|png|jpe?g|webp|gif|ico|map|mp4|mp3)$/i;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const HEADLESS_HINT = /headless/i;
const HTML_ACCEPT = /text\/html/i;
const ANY_ACCEPT = /\*\/\*/i;
const SIGNED_EXCHANGE = /application\/signed-exchange/i;
const GZIP = /gzip/i;
const BROTLI = /\bbr\b/;
const NO_CACHE = /no-cache/i;
const FORWARDED_HTTPS = /proto=https/i;
const CHROMIUM_TOKEN = /Chromium/i;
const CHROMIUM_VERSION_HINT = /"Chromium";v="(\d+)/i;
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
const SINGLE_VALUE_HEADER_SET = new Set<string>(SINGLE_VALUE_HEADERS);
const HIGH_ENTROPY_HINT =
  /^sec-ch-ua-(?:arch|bitness|model|full-version|full-version-list|platform-version|wow64)$|^sec-ch-device-memory$|^device-memory$|^dpr$|^viewport-width$/;
const VALID_SITE = new Set(['none', 'same-origin', 'same-site', 'cross-site']);
const VALID_MODE = new Set(['navigate', 'cors', 'no-cors', 'same-origin', 'websocket']);
const NAVIGATE_DEST = new Set(['document', 'iframe', 'frame', 'empty']);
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

function hasConflictingHeader(headers: HeaderBag): boolean {
  for (const name of SINGLE_VALUE_HEADERS) {
    const value: unknown = headers[name];
    if (!Array.isArray(value) || value.length < 2) continue;
    if (value.length > MAX_ARRAY_PARTS) return true;
    const first = value[0];
    for (let index = 1; index < value.length; index++) {
      if (value[index] !== first) return true;
    }
  }
  return false;
}

function hasConflictingRawHeader(rawHeaders: readonly string[] | undefined): boolean {
  if (!rawHeaders || rawHeaders.length < 4) return false;
  const seen = new Map<string, string>();
  for (let index = 0; index + 1 < rawHeaders.length; index += 2) {
    const name = rawHeaders[index].toLowerCase();
    if (!SINGLE_VALUE_HEADER_SET.has(name)) continue;
    const value = rawHeaders[index + 1];
    const previous = seen.get(name);
    if (previous === undefined) seen.set(name, value);
    else if (previous !== value) return true;
  }
  return false;
}

function headerOrderBroken(keys: readonly string[]): boolean {
  let hint = -1;
  let ua = -1;
  let accept = -1;
  let encoding = -1;
  let language = -1;
  for (let index = 0; index < keys.length; index++) {
    switch (keys[index]) {
      case 'sec-ch-ua':
        if (hint === -1) hint = index;
        break;
      case 'user-agent':
        if (ua === -1) ua = index;
        break;
      case 'accept':
        if (accept === -1) accept = index;
        break;
      case 'accept-encoding':
        if (encoding === -1) encoding = index;
        break;
      case 'accept-language':
        if (language === -1) language = index;
        break;
    }
  }
  if (hint !== -1 && ua !== -1 && ua < hint) return true;
  if (ua !== -1 && accept !== -1 && accept < ua) return true;
  if (encoding !== -1 && language !== -1 && language < encoding) return true;
  return false;
}

function firefoxLanguageWeights(value: string): boolean {
  if (!value || value.length > 1024) return false;
  const parts = value.split(',');
  const count = parts.length;
  if (count < 2 || count > 9) return false;
  for (let index = 1; index < count; index++) {
    const match = /;q=([\d.]+)$/.exec(parts[index].trim());
    if (!match) return false;
    const expected = Math.round((1 - index / count) * 10) / 10;
    if (Math.abs(Number(match[1]) - expected) >= 1e-9) return false;
  }
  return true;
}

function chromiumHintsMismatch(
  browser: Browser,
  claimed: string,
  secChUa: string,
  secChMobile: string,
  secChPlatform: string,
  secure: boolean,
): boolean {
  if (!secChUa && !secChMobile && !secChPlatform) {
    return secure && browser.major >= 90;
  }
  if (!secChUa) return true;
  if (secure && browser.major >= 90 && (!secChMobile || !secChPlatform)) return true;

  if (!CHROMIUM_TOKEN.test(secChUa)) return true;

  const hintVersion = CHROMIUM_VERSION_HINT.exec(secChUa);
  if (hintVersion && Math.abs(Number(hintVersion[1]) - browser.major) >= 3) return true;

  const mobile = secChMobile.replace(/[?=]/g, '');
  if (mobile && mobile !== '0' && mobile !== '1') return true;
  if (mobile === '1' && !browser.mobile) return true;
  if (mobile === '0' && browser.mobile) return true;

  const platform = secChPlatform.replace(/"/g, '').toLowerCase();
  if (platform && claimed && platform !== claimed) return true;

  return false;
}

function detectScraper(headers: HeaderBag, rawHeaders?: readonly string[]): boolean {
  if (!headers || typeof headers !== 'object') return true;
  if (hasConflictingRawHeader(rawHeaders)) return true;
  if (hasConflictingHeader(headers)) return true;

  const rawUa = header(headers, 'user-agent');
  if (rawUa.length > 512) return true;
  const ua = rawUa.trim();
  if (!ua) return true;
  if (CONTROL_CHARS.test(ua)) return true;

  const facts = checkUserAgent(ua);
  if (facts.blocked) return true;
  const browser = facts.browser;
  if (!browser) return true;
  const chromium = browser.family === 'chromium';
  const firefox = browser.family === 'firefox';

  const secChUa = header(headers, 'sec-ch-ua');
  const secChMobile = header(headers, 'sec-ch-ua-mobile');
  const secChPlatform = header(headers, 'sec-ch-ua-platform');
  if (secChUa.length > 512 || secChMobile.length > 32 || secChPlatform.length > 64) {
    return true;
  }
  if (HEADLESS_HINT.test(secChUa)) return true;
  if (secChUa && !HINT_PAIR.test(secChUa)) return true;

  const protoRaw = header(headers, 'x-forwarded-proto');
  if (protoRaw.length > 16) return true;
  const proto = protoRaw.toLowerCase();
  const forwarded = header(headers, 'forwarded');
  if (forwarded.length > 8192) return true;
  const secure = proto === 'https' || FORWARDED_HTTPS.test(forwarded);

  if (chromium && !browser.ios) {
    if (
      chromiumHintsMismatch(browser, facts.platform, secChUa, secChMobile, secChPlatform, secure)
    ) {
      return true;
    }
  } else if (!browser.ios && (secChUa || secChMobile || secChPlatform)) {
    return true;
  }

  const destinationRaw = header(headers, 'sec-fetch-dest');
  const modeRaw = header(headers, 'sec-fetch-mode');
  const siteRaw = header(headers, 'sec-fetch-site');
  if (destinationRaw.length > 32 || modeRaw.length > 32 || siteRaw.length > 32) {
    return true;
  }
  const destination = destinationRaw.toLowerCase();
  const mode = modeRaw.toLowerCase();
  const site = siteRaw.toLowerCase();
  const accept = header(headers, 'accept');
  if (accept.length > 4096) return true;
  const htmlAccept = HTML_ACCEPT.test(accept);
  const anyAccept = ANY_ACCEPT.test(accept);
  const navigationDest =
    destination === 'document' || destination === 'iframe' || destination === 'frame';
  const navigating = navigationDest || (!destination && (htmlAccept || anyAccept));
  const documentNav = navigationDest || (!destination && htmlAccept);
  const acceptLanguage = header(headers, 'accept-language');
  if (acceptLanguage.length > 1024) return true;
  const acceptEncoding = header(headers, 'accept-encoding');

  if (documentNav) {
    const chromiumAccept = CHROMIUM_ACCEPT.test(accept);
    if (secChUa && !chromiumAccept) return true;
    if (browser.ios && !secChUa && chromiumAccept) return true;
    if (secChUa && firefoxLanguageWeights(acceptLanguage)) {
      return true;
    }
  }

  const user = header(headers, 'sec-fetch-user');
  if (site && !VALID_SITE.has(site)) return true;
  if (mode && !VALID_MODE.has(mode)) return true;
  if (destination && !VALID_DEST.has(destination)) return true;
  if (user && user !== '?1') return true;
  const priority = header(headers, 'priority');
  if (priority.length > 64 || (priority && !PRIORITY_SHAPE.test(priority))) {
    return true;
  }

  if (mode === 'navigate' && destination && !NAVIGATE_DEST.has(destination)) {
    return true;
  }
  if (user && mode !== 'navigate') return true;
  if (navigationDest && mode && mode !== 'navigate') return true;

  if (navigating) {
    if (!htmlAccept && !anyAccept) return true;
    if (navigationDest && !htmlAccept) return true;
    if (!acceptLanguage) return true;
    if (!LANGUAGE_SHAPE.test(acceptLanguage)) return true;
    if (documentNav && !browser.ios) {
      const signedExchange = SIGNED_EXCHANGE.test(accept);
      if (chromium !== signedExchange) return true;
    }
    if (acceptEncoding.length > 512 || !GZIP.test(acceptEncoding)) {
      return true;
    }
    if (header(headers, 'x-requested-with')) return true;
    const pragma = header(headers, 'pragma');
    if (pragma.length > 64 || NO_CACHE.test(pragma)) return true;

    if (!browser.ios && secure && (chromium || firefox)) {
      if (browser.major >= 90) {
        if (!modeRaw) return true;
        if (!siteRaw) return true;
        if (destination !== 'iframe' && destination !== 'frame') {
          if (header(headers, 'upgrade-insecure-requests') !== '1') {
            return true;
          }
        }
      }
    }
  }

  if (header(headers, 'accept-charset')) return true;

  const keys = Object.keys(headers);
  if (keys.length > MAX_HEADER_KEYS) return true;
  const cookie = header(headers, 'cookie');
  const origin = header(headers, 'origin');
  const dnt = header(headers, 'dnt');
  let soft = 0;

  if (documentNav && secChUa && chromium && !browser.ios) {
    if (headerOrderBroken(keys)) soft++;
  }
  if (documentNav && site === 'none' && !user && !cookie) soft++;
  if (navigating && origin) soft++;
  if (navigating && chromium && dnt) soft++;
  if (navigating && browser.major >= 100 && !BROTLI.test(acceptEncoding)) soft++;
  if (soft < 2) {
    for (let index = 0; index < keys.length; index++) {
      if (HIGH_ENTROPY_HINT.test(keys[index])) {
        soft++;
        break;
      }
    }
  }
  if (soft < 2 && documentNav && chromium && !browser.ios && !browser.mobile) {
    const match = CHROME_UA_VERSION.exec(ua);
    if (match && (match[2] !== '0' || match[3] !== '0' || match[4] !== '0')) soft++;
  }
  if (
    soft < 2 &&
    secure &&
    !navigating &&
    !modeRaw &&
    !siteRaw &&
    (chromium || firefox) &&
    browser.major >= 90
  ) {
    soft++;
  }

  return soft >= 2;
}

export function isScraper(headers: HeaderBag, rawHeaders?: readonly string[]): boolean {
  try {
    return detectScraper(headers, rawHeaders);
  } catch {
    return true;
  }
}

export const GATE_COOKIE = 'g2';

export function hasGateCookie(headers: HeaderBag): boolean {
  try {
    const cookie = header(headers, 'cookie');
    if (!cookie) return false;
    const prefix = `${GATE_COOKIE}=`;
    let start = 0;
    while (start < cookie.length) {
      const end = cookie.indexOf(';', start);
      const part = cookie.slice(start, end === -1 ? cookie.length : end).trim();
      if (part.startsWith(prefix)) return true;
      if (end === -1) break;
      start = end + 1;
    }
    return false;
  } catch {
    return false;
  }
}

export function gateCookieHeader(headers: HeaderBag): string {
  let secure = false;
  try {
    const proto = header(headers, 'x-forwarded-proto');
    const forwarded = header(headers, 'forwarded');
    secure =
      (proto.length <= 16 && proto.toLowerCase() === 'https') ||
      (forwarded.length <= 8192 && FORWARDED_HTTPS.test(forwarded));
  } catch {}
  return `${GATE_COOKIE}=1; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}

export function shouldGate(
  url: string,
  headers: HeaderBag,
  rawHeaders?: readonly string[],
): boolean {
  try {
    const raw = String(url ?? '/');
    const query = raw.indexOf('?');
    const hash = raw.indexOf('#');
    const cut = query === -1 ? hash : hash === -1 ? query : query < hash ? query : hash;
    const pathname = cut === -1 ? raw : raw.slice(0, cut);
    if (ASSET_PATH.test(pathname)) return false;
    const destination = header(headers, 'sec-fetch-dest').toLowerCase();
    const isDocument = !destination || destination === 'document';
    if (isDocument && hasGateCookie(headers) && header(headers, 'sec-fetch-user') !== '?1') {
      return true;
    }
    return isScraper(headers, rawHeaders);
  } catch {
    return true;
  }
}

const REL_ATTR = /(?:^|\s)rel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
const AS_ATTR = /(?:^|\s)as\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
const APP_TEMPLATE_ID =
  /(?:^|\s)id\s*=\s*(?:"app-template"|'app-template'|app-template(?=[\s/>]))/i;
const SELF_CLOSING = /\/\s*>$/;
const CLOSE_SCRIPT = /<\/script\s*>/gi;
const CLOSE_TEMPLATE = /<\/template\s*>/gi;

function attributeValue(tag: string, pattern: RegExp): string {
  const match = pattern.exec(tag);
  if (!match) return '';
  return (match[1] ?? match[2] ?? match[3] ?? '').toLowerCase();
}

function findTagEnd(source: string, from: number): number {
  const length = source.length;
  let index = from;
  while (index < length) {
    const code = source.charCodeAt(index);
    if (code === 62) return index;
    if (code === 34 || code === 39) {
      index = source.indexOf(code === 34 ? '"' : "'", index + 1);
      if (index === -1) return -1;
    }
    index++;
  }
  return -1;
}

function findClosingTag(source: string, from: number, name: 'script' | 'template'): number {
  const pattern = name === 'script' ? CLOSE_SCRIPT : CLOSE_TEMPLATE;
  pattern.lastIndex = from;
  const match = pattern.exec(source);
  pattern.lastIndex = 0;
  return match ? match.index + match[0].length : -1;
}

function tagNameEnd(source: string, open: number): number {
  let index = open + 1;
  if (source.charCodeAt(index) === 47) index++;
  while (index < source.length) {
    const code = source.charCodeAt(index);
    const letter = (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
    const digit = code >= 48 && code <= 57;
    if (letter || digit || code === 45 || code === 58) index++;
    else break;
  }
  return index;
}

function tagNameIs(source: string, start: number, end: number, name: string): boolean {
  if (end - start !== name.length) return false;
  for (let index = 0; index < name.length; index++) {
    let code = source.charCodeAt(start + index);
    if (code >= 65 && code <= 90) code += 32;
    if (code !== name.charCodeAt(index)) return false;
  }
  return true;
}

export function stripClientScripts(source: string): string {
  if (typeof source !== 'string' || !source) return typeof source === 'string' ? source : '';
  const chunks: string[] = [];
  const length = source.length;
  let index = 0;
  let pending = 0;

  const keepUntil = (end: number): void => {
    if (end > pending) chunks.push(source.slice(pending, end));
    pending = end;
  };

  while (index < length) {
    const open = source.indexOf('<', index);
    if (open === -1) break;

    const first = source.charCodeAt(open + 1);
    const isLetter = (first >= 65 && first <= 90) || (first >= 97 && first <= 122);
    const isClosing = first === 47;
    if (!isLetter && !isClosing) {
      index = open + 1;
      continue;
    }

    const nameEnd = tagNameEnd(source, open);
    const nameStart = open + (isClosing ? 2 : 1);
    const end = findTagEnd(source, nameEnd);
    if (end === -1) {
      if (
        tagNameIs(source, nameStart, nameEnd, 'script') ||
        (!isClosing &&
          tagNameIs(source, nameStart, nameEnd, 'template') &&
          APP_TEMPLATE_ID.test(source.slice(open)))
      ) {
        keepUntil(open);
        pending = length;
        break;
      }
      index = open + 1;
      continue;
    }

    const tagEnd = end + 1;

    if (tagNameIs(source, nameStart, nameEnd, 'script')) {
      const raw = source.slice(open, tagEnd);
      keepUntil(open);
      if (isClosing || SELF_CLOSING.test(raw)) {
        pending = tagEnd;
        index = tagEnd;
        continue;
      }
      const close = findClosingTag(source, tagEnd, 'script');
      if (close === -1) {
        pending = length;
        index = length;
        break;
      }
      pending = close;
      index = close;
      continue;
    }

    if (tagNameIs(source, nameStart, nameEnd, 'template')) {
      const raw = source.slice(open, tagEnd);
      if (!isClosing && APP_TEMPLATE_ID.test(raw)) {
        keepUntil(open);
        if (SELF_CLOSING.test(raw)) {
          pending = tagEnd;
          index = tagEnd;
          continue;
        }
        const close = findClosingTag(source, tagEnd, 'template');
        if (close === -1) {
          pending = length;
          index = length;
          break;
        }
        pending = close;
        index = close;
        continue;
      }
    }

    if (tagNameIs(source, nameStart, nameEnd, 'link') && !isClosing) {
      const raw = source.slice(open, tagEnd);
      const rel = attributeValue(raw, REL_ATTR);
      if (rel) {
        const tokens = rel.split(/\s+/);
        if (
          tokens.includes('modulepreload') ||
          (tokens.includes('preload') && attributeValue(raw, AS_ATTR) === 'script')
        ) {
          keepUntil(open);
          pending = tagEnd;
          index = tagEnd;
          continue;
        }
      }
    }

    index = tagEnd;
  }

  keepUntil(length);
  return chunks.join('');
}
