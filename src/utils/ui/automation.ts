import { checkUserAgent } from '../userAgent';

type UAData = { brands: { brand: string; version: string }[]; mobile: boolean; platform: string };
type NavigatorWithUAData = Navigator & {
  userAgentData?: UAData & { getHighEntropyValues?: (hints: string[]) => Promise<unknown> };
  buildID?: string;
};

const INJECTED_GLOBAL =
  /^(?:\$?(?:cdc|wdc)_|__webdriver|__driver|__fxdriver|__selenium|__playwright|__pwInitScripts|__pw_manual|__puppeteer|_phantom$|callPhantom$|__nightmare|domAutomation|_Selenium|__lastWatir|__stopAllTimers|__carbon)/;
const NATIVE = /\[native code\]/;
const FUNCTION_TO_STRING = Function.prototype.toString;

const PATCHABLE_NAV = [
  'webdriver',
  'plugins',
  'mimeTypes',
  'languages',
  'language',
  'platform',
  'vendor',
  'appVersion',
  'userAgent',
  'userAgentData',
  'hardwareConcurrency',
  'deviceMemory',
] as const;

const MOBILE_UA = /Mobile|Android|iPhone|iPad/i;
const MOBILE_TOKEN = /Mobile/;
const IOS_UA = /iPhone|iPad|iPod/;
const APPLE_MOBILE_UA = /CriOS|FxiOS|EdgiOS/;
const CHROME_VERSION = /Chrome\/(\d+)/;
const FIREFOX_UA = /Firefox\/|FxiOS/;
const SAFARI_UA = /Safari\//;
const APPLE_WEBKIT_UA = /AppleWebKit\//;
const PDF_NAME = /pdf/i;
const SOFTWARE_GL = /swiftshader|llvmpipe|software/i;
const UTC_ZONE = /^(?:Etc\/)?UTC$/i;
const IOS_PLATFORM = /iphone|ipad|ipod/;

const nativeCall = (fn: unknown): boolean => {
  if (typeof fn !== 'function') return false;
  try {
    return NATIVE.test(FUNCTION_TO_STRING.call(fn));
  } catch {
    return false;
  }
};

function platformMatches(claimed: string, platform: string): boolean {
  const value = platform.toLowerCase();
  if (!claimed) return true;
  if (claimed === 'android') return value.startsWith('android') || value.startsWith('linux');
  if (claimed === 'ios') return IOS_PLATFORM.test(value);
  if (claimed === 'windows') return value.startsWith('win');
  if (claimed === 'macos') return value.startsWith('mac');
  if (claimed === 'linux') return value.startsWith('linux');
  return true;
}

function injectedGlobal(): string | null {
  for (const key of Object.keys(window)) if (INJECTED_GLOBAL.test(key)) return key;
  for (const key of Object.keys(document)) if (INJECTED_GLOBAL.test(key)) return key;
  return null;
}

function nodeGlobals(): boolean {
  const scope = window as unknown as {
    process?: { versions?: { node?: string } };
    require?: unknown;
  };
  return typeof scope.process?.versions?.node === 'string' || typeof scope.require === 'function';
}

function patchedNavigatorProp(nav: Navigator): string | null {
  try {
    if (Object.getPrototypeOf(nav) !== Navigator.prototype) return '__proto__';
  } catch {
    return '__proto__';
  }
  for (const key of PATCHABLE_NAV) {
    if (Object.getOwnPropertyDescriptor(nav, key)) return key;
  }
  return null;
}

function patchedPrototypeGetter(): string | null {
  for (const key of PATCHABLE_NAV) {
    const descriptor = Object.getOwnPropertyDescriptor(Navigator.prototype, key);
    if (descriptor?.get && !nativeCall(descriptor.get)) return key;
  }
  if (typeof HTMLIFrameElement !== 'undefined') {
    const frame = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow');
    if (frame?.get && !nativeCall(frame.get)) return 'contentWindow';
  }
  return null;
}

function webdriverPatched(nav: Navigator): boolean {
  if (Object.getOwnPropertyDescriptor(nav, 'webdriver')) return true;
  const descriptor = Object.getOwnPropertyDescriptor(Navigator.prototype, 'webdriver');
  if (!descriptor?.get) return false;
  return !nativeCall(descriptor.get);
}

function toStringPatched(): boolean {
  try {
    if (Function.prototype.toString !== FUNCTION_TO_STRING) return true;
    return !NATIVE.test(FUNCTION_TO_STRING.call(FUNCTION_TO_STRING));
  } catch {
    return true;
  }
}

function softwareRenderer(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    if (!gl) return false;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    if (!info) return false;
    const renderer = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
    return SOFTWARE_GL.test(renderer);
  } catch {
    return false;
  }
}

function exposedBinding(): string | null {
  try {
    const scope = window as unknown as Record<string, unknown>;
    const keys = Object.keys(scope);
    for (let index = 0; index < keys.length; index++) {
      let value: unknown;
      try {
        value = scope[keys[index]];
      } catch {
        continue;
      }
      if (typeof value !== 'function') continue;
      try {
        if (typeof (value as { __installed?: unknown }).__installed === 'boolean') {
          return 'exposed-binding';
        }
        if (FUNCTION_TO_STRING.call(value).includes('exposeBindingHandle')) {
          return 'exposed-binding';
        }
      } catch {}
    }
    return null;
  } catch {
    return 'exposed-binding';
  }
}

function iframeMismatch(): string | null {
  if (!document.body) return null;
  let frame: HTMLIFrameElement | null = null;
  try {
    frame = document.createElement('iframe');
    frame.style.display = 'none';
    document.body.append(frame);
    const child = frame.contentWindow;
    if (!child) return 'iframe-missing';
    if (child === window) return 'iframe-window';
    if (child.navigator.userAgent !== navigator.userAgent) return 'iframe-ua';
    if (child.navigator.webdriver !== navigator.webdriver) return 'iframe-webdriver';
    if (child.navigator.languages.join() !== navigator.languages.join()) return 'iframe-languages';
    if ('chrome' in child !== 'chrome' in window) return 'iframe-chrome';
    if (child.navigator.hardwareConcurrency !== navigator.hardwareConcurrency)
      return 'iframe-hardware';
    if (child.navigator.maxTouchPoints !== navigator.maxTouchPoints) return 'iframe-touch';
    if (child.navigator.plugins.length !== navigator.plugins.length) return 'iframe-plugins';
    if (child.devicePixelRatio !== window.devicePixelRatio) return 'iframe-dpr';
    if (child.screen.width !== screen.width || child.screen.height !== screen.height)
      return 'iframe-screen';
    const childData = (child.navigator as NavigatorWithUAData).userAgentData;
    const ownData = (navigator as NavigatorWithUAData).userAgentData;
    if (!!childData !== !!ownData) return 'iframe-uadata';
    if (childData && ownData && childData.platform !== ownData.platform)
      return 'iframe-uadata-platform';
    return null;
  } catch {
    return 'iframe-error';
  } finally {
    try {
      frame?.remove();
    } catch {}
  }
}

function hasCodecs(): boolean {
  try {
    if (typeof MediaSource === 'undefined') return true;
    return MediaSource.isTypeSupported('video/mp4; codecs="avc1.42E01E"');
  } catch {
    return true;
  }
}

export const INPAGE_COOKIE = 'g1v3';

export function cachedVerdict(): 'blocked' | 'passed' | null {
  try {
    const cookie = document.cookie;
    if (!cookie) return null;
    const prefix = `${INPAGE_COOKIE}=`;
    let start = 0;
    while (start < cookie.length) {
      const end = cookie.indexOf(';', start);
      const part = cookie.slice(start, end === -1 ? cookie.length : end).trim();
      if (part.startsWith(prefix)) {
        const value = part.slice(prefix.length);
        if (value === 'b') return 'blocked';
        if (value === 'o') return 'passed';
        return null;
      }
      if (end === -1) break;
      start = end + 1;
    }
  } catch {}
  return null;
}

export function cacheVerdict(blocked: boolean): void {
  try {
    const secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${INPAGE_COOKIE}=${blocked ? 'b' : 'o'}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  } catch {}
}

function detectAutomation(): string | null {
  const nav = navigator as NavigatorWithUAData;
  const ua = nav.userAgent;
  if (typeof ua !== 'string') return 'ua';

  if (nav.webdriver === true) return 'webdriver';
  const facts = checkUserAgent(ua);
  if (facts.blocked || !facts.browser) return 'ua';
  const global = injectedGlobal();
  if (global) return `global:${global}`;
  if (nodeGlobals()) return 'node-globals';
  const patched = patchedNavigatorProp(nav);
  if (patched) return `navigator-patched:${patched}`;
  if (webdriverPatched(nav)) return 'webdriver-patched';

  const reasons: string[] = [];
  let score = 0;
  const add = (reason: string, weight: number) => {
    reasons.push(reason);
    score += weight;
  };
  const verdict = () => (score >= 2 ? reasons.join('+') : null);

  const navPlatform = typeof nav.platform === 'string' ? nav.platform : '';
  const navLanguage = typeof nav.language === 'string' ? nav.language : '';
  const languages = nav.languages;
  const plugins = nav.plugins;
  const mimeTypes = nav.mimeTypes;
  const uaData = nav.userAgentData;
  const hardwareConcurrency = nav.hardwareConcurrency;
  const deviceMemory = (nav as { deviceMemory?: number }).deviceMemory;
  const vendor = nav.vendor;
  const secureContext = window.isSecureContext;
  const windowObject = window as unknown as { chrome?: unknown; safari?: unknown };
  const outerWidth = window.outerWidth;
  const outerHeight = window.outerHeight;
  const screenWidth = screen.width;
  const screenHeight = screen.height;
  const availWidth = screen.availWidth;
  const availHeight = screen.availHeight;
  const chrome = CHROME_VERSION.exec(ua);
  const mobileUa = MOBILE_UA.test(ua);
  const ios = IOS_UA.test(ua);
  const appleMobile = APPLE_MOBILE_UA.test(ua);
  const firefox = FIREFOX_UA.test(ua);

  const prototype = patchedPrototypeGetter();
  if (prototype) add(`prototype-patched:${prototype}`, 2);
  if (toStringPatched()) add('toString-patched', 2);
  // Firefox reports only "5.0 (platform)" for navigator.appVersion, so the
  // full-UA comparison is Chromium/Safari-only.
  if (!firefox && nav.appVersion !== ua.replace(/^Mozilla\//, '')) add('appversion', 1);
  const permissions = nav.permissions;
  if (permissions && !nativeCall(permissions.query)) add('permissions-fake', 1);
  if (!hardwareConcurrency) add('hardware', 1);
  if (nav.cookieEnabled === false) add('cookies', 1);
  if (outerWidth === 0 || outerHeight === 0) add('outer-size', 1);
  if (screenWidth === 0 || screenHeight === 0) add('screen-size', 1);
  if (availWidth > screenWidth || availHeight > screenHeight) add('screen-avail', 1);
  if (!nativeCall(HTMLCanvasElement.prototype.toDataURL)) add('canvas-patched', 2);
  if (
    typeof WebGLRenderingContext !== 'undefined' &&
    !nativeCall(WebGLRenderingContext.prototype.getParameter)
  ) {
    add('webgl-patched', 2);
  }
  if (
    typeof WebGL2RenderingContext !== 'undefined' &&
    !nativeCall(WebGL2RenderingContext.prototype.getParameter)
  ) {
    add('webgl2-patched', 2);
  }
  if (typeof Worker !== 'undefined' && !nativeCall(Worker.prototype.postMessage)) {
    add('worker-patched', 2);
  }
  if (typeof Notification !== 'undefined') {
    const permission = Object.getOwnPropertyDescriptor(Notification, 'permission');
    if (permission?.get && !nativeCall(permission.get)) add('notification-patched', 2);
  }

  if (mobileUa && nav.maxTouchPoints === 0) add('touch', 1);
  if (mobileUa && !window.matchMedia('(pointer: coarse)').matches) add('pointer', 1);

  if (chrome && !appleMobile) {
    const major = Number(chrome[1]);
    if (windowObject.chrome === undefined) add('chrome-object', 2);
    if (major >= 90 && !uaData && secureContext) add('uadata-missing', 2);
    if (uaData) {
      if (uaData.mobile !== MOBILE_TOKEN.test(ua)) add('uadata-mobile', 2);
      const dataPlatform = typeof uaData.platform === 'string' ? uaData.platform : '';
      const claimed = facts.platform;
      if (claimed && dataPlatform.toLowerCase() !== claimed) add('uadata-platform', 2);
      if (!platformMatches(dataPlatform.toLowerCase(), navPlatform)) add('uadata-native', 1);
      const brands = uaData.brands;
      if (!Array.isArray(brands) || brands.length === 0) add('uadata-brands', 1);
      else {
        if (!Object.isFrozen(brands)) add('uadata-brands-unfrozen', 1);
        if (!brands.some(brand => Number.parseInt(brand.version, 10) === major)) {
          add('uadata-brand-version', 1);
        }
      }
      if (!nativeCall(uaData.getHighEntropyValues)) add('uadata-fake', 2);
    }
    if (secureContext && !deviceMemory) {
      add('device-memory', 1);
    }
    if (!ios && !hasCodecs()) add('codecs', 1);
  }

  if (!Object.isFrozen(languages)) add('languages-unfrozen', 1);

  if (uaData && !secureContext) add('uadata-insecure', 2);
  if (hardwareConcurrency > 64) add('hardware-range', 1);
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions();
    const zone = resolved.timeZone ?? '';
    if (!zone) add('timezone', 1);
    else if (UTC_ZONE.test(zone) && new Date().getTimezoneOffset() !== 0) {
      add('timezone-mismatch', 2);
    }
    const locale = resolved.locale;
    if (
      locale &&
      navLanguage &&
      !locale.toLowerCase().startsWith(navLanguage.toLowerCase().split('-')[0])
    ) {
      add('locale', 1);
    }
  } catch {}
  if (!nativeCall(Date.prototype.getTimezoneOffset)) add('date-patched', 2);
  if (typeof Intl !== 'undefined' && !nativeCall(Intl.DateTimeFormat.prototype.resolvedOptions))
    add('intl-patched', 2);
  if (typeof PluginArray !== 'undefined' && !nativeCall(PluginArray.prototype.item))
    add('plugins-patched', 2);
  if (typeof MimeTypeArray !== 'undefined' && !nativeCall(MimeTypeArray.prototype.item))
    add('mimetypes-patched', 2);

  if (!ios) {
    const safari = !chrome && !firefox && SAFARI_UA.test(ua) && APPLE_WEBKIT_UA.test(ua);
    if (chrome && vendor !== 'Google Inc.') add('vendor', 1);
    if (firefox && vendor !== '') add('vendor', 1);
    if (safari && vendor !== 'Apple Computer, Inc.') add('vendor', 1);
    if (firefox && !nav.buildID) add('firefox-buildid', 2);
    if (safari && !windowObject.safari) add('safari-object', 1);
    if (!platformMatches(facts.platform, navPlatform)) add('platform', 1);
    if (!Array.isArray(languages) || !languages.includes(navLanguage)) add('languages', 1);
    if (!Array.isArray(languages) || languages.length === 0) add('languages-empty', 1);

    if (!mobileUa && chrome) {
      if (plugins.length === 0) add('plugins', 1);
      else if (!(plugins instanceof PluginArray)) add('plugins-fake', 2);
      else {
        let pdf = false;
        for (let index = 0; index < plugins.length; index++) {
          if (PDF_NAME.test(plugins[index].name)) {
            pdf = true;
            break;
          }
        }
        if (!pdf) add('plugins-fake', 2);
      }
      if (mimeTypes.length > 0 && !(mimeTypes instanceof MimeTypeArray)) {
        add('mimetypes-fake', 2);
      }
      if ((nav as Navigator & { pdfViewerEnabled?: boolean }).pdfViewerEnabled === false) {
        add('pdf-viewer', 1);
      }
    }
  }

  const binding = exposedBinding();
  if (binding) add(binding, 2);
  const early = verdict();
  if (early) return early;
  const frame = iframeMismatch();
  if (frame) add(frame, 2);
  return verdict();
}

export function automationReasonsSync(): string | null {
  try {
    return detectAutomation();
  } catch {
    return 'error';
  }
}

async function workerMismatch(): Promise<string | null> {
  if (typeof Worker === 'undefined' || typeof Blob === 'undefined') return null;
  let url = '';
  try {
    url = URL.createObjectURL(
      new Blob(
        [
          'postMessage({ua:navigator.userAgent,wd:navigator.webdriver,platform:navigator.platform,languages:navigator.languages,hc:navigator.hardwareConcurrency,dm:navigator.deviceMemory,uad:navigator.userAgentData?navigator.userAgentData.platform:null,dpr:typeof devicePixelRatio==="number"?devicePixelRatio:null,uadb:navigator.userAgentData?navigator.userAgentData.brands.map(b=>b.brand).join():null})',
        ],
        { type: 'text/javascript' },
      ),
    );
    const worker = new Worker(url);
    const data = await new Promise<{
      ua: string;
      wd: boolean | undefined;
      platform: string;
      languages: string[];
      hc?: number;
      dm?: number;
      uad?: string | null;
      dpr?: number | null;
      uadb?: string | null;
    }>((resolve, reject) => {
      const timer = setTimeout(() => {
        worker.terminate();
        reject(new Error('timeout'));
      }, 1000);
      worker.onmessage = event => {
        clearTimeout(timer);
        worker.terminate();
        resolve(event.data);
      };
      worker.onerror = () => {
        clearTimeout(timer);
        worker.terminate();
        reject(new Error('worker'));
      };
    });
    if (!data || typeof data !== 'object') return null;
    if (data.ua !== navigator.userAgent) return 'worker-ua';
    if (data.wd === true && navigator.webdriver !== true) return 'worker-webdriver';
    if (data.platform !== navigator.platform) return 'worker-platform';
    if (data.languages.join() !== navigator.languages.join()) return 'worker-languages';
    const nav = navigator as NavigatorWithUAData;
    if (typeof data.hc === 'number' && data.hc !== nav.hardwareConcurrency)
      return 'worker-hardware';
    if (
      typeof data.dm === 'number' &&
      data.dm !== (nav as { deviceMemory?: number }).deviceMemory
    ) {
      return 'worker-memory';
    }
    if (data.uad != null && data.uad !== nav.userAgentData?.platform) return 'worker-uadata';
    if (typeof data.dpr === 'number' && data.dpr !== window.devicePixelRatio) return 'worker-dpr';
    if (
      data.uadb != null &&
      data.uadb !== nav.userAgentData?.brands.map(brand => brand.brand).join()
    )
      return 'worker-uadata-brands';
  } catch {
    return null;
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
  return null;
}

async function permissionsMismatch(): Promise<boolean> {
  try {
    if (typeof Notification === 'undefined') return false;
    if (Notification.permission !== 'denied') return false;
    const status = await navigator.permissions.query({ name: 'notifications' as PermissionName });
    return status.state !== 'denied';
  } catch {
    return false;
  }
}

const PROBE_TIMEOUT_MS = 1500;

export async function automationProbe(): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const probes = Promise.all([permissionsMismatch(), workerMismatch()])
      .then(([permissions, worker]) => (permissions ? 'permissions' : worker))
      .catch(() => null);
    const timeout = new Promise<null>(resolve => {
      timer = setTimeout(() => resolve(null), PROBE_TIMEOUT_MS);
    });
    const result = await Promise.race([probes, timeout]);
    if (result) return result;
    return softwareRenderer() ? 'software-gl' : null;
  } catch {
    return null;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export async function automationReason(): Promise<string | null> {
  const sync = automationReasonsSync();
  if (sync) return sync;
  return automationProbe();
}
