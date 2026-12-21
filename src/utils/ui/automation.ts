import { checkUserAgent } from '../ua';

type UAData = { brands: { brand: string; version: string }[]; mobile: boolean; platform: string };
type NavigatorWithUAData = Navigator & {
  userAgentData?: UAData & { getHighEntropyValues?: (hints: string[]) => Promise<unknown> };
  buildID?: string;
};
type Findings = { reason: string; weight: number }[];

const INJECTED_GLOBAL =
  /^(?:\$?(?:cdc|wdc)_|__webdriver|__driver|__fxdriver|__selenium|__playwright|__pwInitScripts|__pw_manual|__puppeteer|_phantom$|callPhantom$|__nightmare|domAutomation|_Selenium|__lastWatir|__stopAllTimers|__carbon)/;
const NATIVE = /\[native code\]/;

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
];

const nativeCall = (fn: unknown): boolean =>
  typeof fn === 'function' && NATIVE.test(Function.prototype.toString.call(fn));

function platformMatches(claimed: string, platform: string): boolean {
  const value = platform.toLowerCase();
  if (!claimed) return true;
  if (claimed === 'android') return value.startsWith('android') || value.startsWith('linux');
  if (claimed === 'ios') return /iphone|ipad|ipod/.test(value);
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
  const frame = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow');
  if (frame?.get && !nativeCall(frame.get)) return 'contentWindow';
  return null;
}

function webdriverPatched(nav: Navigator): boolean {
  if (Object.getOwnPropertyDescriptor(nav, 'webdriver')) return true;
  const descriptor = Object.getOwnPropertyDescriptor(Navigator.prototype, 'webdriver');
  if (!descriptor?.get) return false;
  return !nativeCall(descriptor.get);
}

function toStringPatched(): boolean {
  const toString = Function.prototype.toString;
  return !NATIVE.test(toString.call(toString));
}

function softwareRenderer(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    if (!gl) return false;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    if (!info) return false;
    const renderer = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
    return /swiftshader|llvmpipe|software/i.test(renderer);
  } catch {
    return false;
  }
}

function devtoolsOpen(): boolean {
  const widthGap = window.outerWidth - window.innerWidth;
  const heightGap = window.outerHeight - window.innerHeight;
  return widthGap > 160 || heightGap > 160;
}

function cdpAttached(): boolean {
  if (devtoolsOpen()) return false;
  let prepare = 0;
  let names = 0;
  let stacks = 0;
  const original = (
    Error as unknown as { prepareStackTrace?: (error: Error, frames: unknown[]) => unknown }
  ).prepareStackTrace;
  (
    Error as unknown as { prepareStackTrace?: (error: Error, frames: unknown[]) => unknown }
  ).prepareStackTrace = (error, frames) => {
    prepare++;
    return typeof original === 'function' ? original(error, frames) : '';
  };
  class ProbeError extends Error {
    get name() {
      names++;
      return super.name;
    }
  }
  const probe = new ProbeError('probe');
  try {
    Object.defineProperty(probe, 'stack', {
      configurable: true,
      get() {
        stacks++;
        return '';
      },
    });
  } catch {}
  try {
    console.debug(probe);
  } finally {
    (Error as unknown as { prepareStackTrace?: unknown }).prepareStackTrace = original;
  }
  return prepare > 0 || names > 1 || stacks > 0;
}

function exposedBinding(): string | null {
  const scope = window as unknown as Record<string, unknown>;
  const keys = Object.keys(scope);
  const limit = Math.min(keys.length, 400);
  for (let index = 0; index < limit; index++) {
    let value: unknown;
    try {
      value = scope[keys[index]];
    } catch {
      continue;
    }
    if (typeof value !== 'function') continue;
    try {
      if (typeof (value as { __installed?: unknown }).__installed === 'boolean')
        return 'exposed-binding';
      if (Function.prototype.toString.call(value).includes('exposeBindingHandle'))
        return 'exposed-binding';
    } catch {}
  }
  return null;
}

function iframeMismatch(): string | null {
  if (!document.body) return null;
  const frame = document.createElement('iframe');
  frame.style.display = 'none';
  document.body.append(frame);
  try {
    const child = frame.contentWindow;
    if (!child) return null;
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
  } catch {
    return null;
  } finally {
    frame.remove();
  }
  return null;
}

function hasCodecs(): boolean {
  try {
    if (typeof MediaSource === 'undefined') return true;
    return MediaSource.isTypeSupported('video/mp4; codecs="avc1.42E01E"');
  } catch {
    return true;
  }
}

export const INPAGE_COOKIE = 'g1';

export function cachedVerdict(): 'blocked' | 'passed' | null {
  try {
    const entry = document.cookie
      .split(';')
      .map(part => part.trim())
      .find(part => part.startsWith(`${INPAGE_COOKIE}=`));
    const value = entry?.slice(INPAGE_COOKIE.length + 1);
    if (value === 'b') return 'blocked';
    if (value === 'o') return 'passed';
  } catch {}
  return null;
}

export function cacheVerdict(blocked: boolean): void {
  try {
    const secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${INPAGE_COOKIE}=${blocked ? 'b' : 'o'}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  } catch {}
}

export function automationReasonsSync(): string | null {
  const nav = navigator as NavigatorWithUAData;
  const ua = nav.userAgent;

  if (nav.webdriver === true) return 'webdriver';
  const facts = checkUserAgent(ua);
  if (facts.blocked || !facts.browser) return 'ua';
  const global = injectedGlobal();
  if (global) return `global:${global}`;
  if (nodeGlobals()) return 'node-globals';
  const patched = patchedNavigatorProp(nav);
  if (patched) return `navigator-patched:${patched}`;
  if (webdriverPatched(nav)) return 'webdriver-patched';

  const findings: Findings = [];
  const add = (reason: string, weight: number) => findings.push({ reason, weight });
  const verdict = () =>
    findings.reduce((sum, finding) => sum + finding.weight, 0) >= 2
      ? findings.map(finding => finding.reason).join('+')
      : null;

  const prototype = patchedPrototypeGetter();
  if (prototype) add(`prototype-patched:${prototype}`, 2);
  if (toStringPatched()) add('toString-patched', 1);
  if (nav.appVersion !== ua.replace(/^Mozilla\//, '')) add('appversion', 1);
  if (nav.permissions && !nativeCall(nav.permissions.query)) add('permissions-fake', 1);
  if (!nav.hardwareConcurrency) add('hardware', 1);
  if (nav.cookieEnabled === false) add('cookies', 1);
  if (window.outerWidth === 0 || window.outerHeight === 0) add('outer-size', 1);
  if (screen.width === 0 || screen.height === 0) add('screen-size', 1);

  if (screen.availWidth > screen.width || screen.availHeight > screen.height)
    add('screen-avail', 1);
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

  const mobileUa = /Mobile|Android|iPhone|iPad/i.test(ua);
  if (mobileUa && nav.maxTouchPoints === 0) add('touch', 1);
  if (mobileUa && !window.matchMedia('(pointer: coarse)').matches) add('pointer', 1);

  const chrome = /Chrome\/(\d+)/.exec(ua);
  const appleMobile = /CriOS|FxiOS|EdgiOS/.test(ua);
  const ios = /iPhone|iPad|iPod/.test(ua);

  if (chrome && !appleMobile) {
    const major = Number(chrome[1]);
    const data = nav.userAgentData;
    if ((window as unknown as { chrome?: unknown }).chrome === undefined) add('chrome-object', 2);
    if (major >= 90 && !data && window.isSecureContext) add('uadata-missing', 2);
    if (data) {
      if (data.mobile !== /Mobile/.test(ua)) add('uadata-mobile', 2);
      const claimed = facts.platform;
      if (claimed && data.platform.toLowerCase() !== claimed) add('uadata-platform', 2);
      if (!platformMatches(data.platform.toLowerCase(), nav.platform)) add('uadata-native', 1);
      const brands = data.brands;
      if (!Array.isArray(brands) || brands.length === 0) add('uadata-brands', 1);
      else {
        if (!Object.isFrozen(brands)) add('uadata-brands-unfrozen', 1);
        if (!brands.some(brand => Number.parseInt(brand.version, 10) === major)) {
          add('uadata-brand-version', 1);
        }
      }
      if (!nativeCall(data.getHighEntropyValues)) add('uadata-fake', 2);
    }
    if (window.isSecureContext && !(nav as { deviceMemory?: number }).deviceMemory) {
      add('device-memory', 1);
    }
    if (!ios && !hasCodecs()) add('codecs', 1);
  }

  if (!Object.isFrozen(nav.languages)) add('languages-unfrozen', 1);

  if (nav.userAgentData && !window.isSecureContext) add('uadata-insecure', 2);
  if (nav.hardwareConcurrency > 64) add('hardware-range', 1);
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
    if (!zone) add('timezone', 1);
    else if (/^(?:Etc\/)?UTC$/i.test(zone) && new Date().getTimezoneOffset() !== 0)
      add('timezone-mismatch', 2);
    const locale = Intl.DateTimeFormat().resolvedOptions().locale;
    if (
      locale &&
      nav.language &&
      !locale.toLowerCase().startsWith(nav.language.toLowerCase().split('-')[0])
    )
      add('locale', 1);
  } catch {}
  if (!nativeCall(Date.prototype.getTimezoneOffset)) add('date-patched', 2);
  if (typeof Intl !== 'undefined' && !nativeCall(Intl.DateTimeFormat.prototype.resolvedOptions))
    add('intl-patched', 2);
  if (typeof PluginArray !== 'undefined' && !nativeCall(PluginArray.prototype.item))
    add('plugins-patched', 2);
  if (typeof MimeTypeArray !== 'undefined' && !nativeCall(MimeTypeArray.prototype.item))
    add('mimetypes-patched', 2);

  if (!ios) {
    const firefox = /Firefox\/|FxiOS/.test(ua);
    const safari = !chrome && !firefox && /Safari\//.test(ua) && /AppleWebKit\//.test(ua);
    if (chrome && nav.vendor !== 'Google Inc.') add('vendor', 1);
    if (firefox && nav.vendor !== '') add('vendor', 1);
    if (safari && nav.vendor !== 'Apple Computer, Inc.') add('vendor', 1);
    if (firefox && !nav.buildID) add('firefox-buildid', 2);
    if (safari && !(window as unknown as { safari?: unknown }).safari) add('safari-object', 1);
    if (!platformMatches(facts.platform, nav.platform)) add('platform', 1);
    if (!Array.isArray(nav.languages) || !nav.languages.includes(nav.language)) add('languages', 1);
    if (nav.languages.length === 0) add('languages-empty', 1);

    const desktop = !/Mobile|Android|iPhone|iPad/i.test(ua);
    if (desktop && chrome) {
      if (nav.plugins.length === 0) add('plugins', 1);
      else if (!(nav.plugins instanceof PluginArray)) add('plugins-fake', 2);
      else {
        let pdf = false;
        for (let index = 0; index < nav.plugins.length; index++) {
          if (/pdf/i.test(nav.plugins[index].name)) {
            pdf = true;
            break;
          }
        }
        if (!pdf) add('plugins-fake', 2);
      }
      if (nav.mimeTypes.length > 0 && !(nav.mimeTypes instanceof MimeTypeArray)) {
        add('mimetypes-fake', 2);
      }
      if ((nav as Navigator & { pdfViewerEnabled?: boolean }).pdfViewerEnabled === false) {
        add('pdf-viewer', 1);
      }
    }
  }

  const binding = exposedBinding();
  if (binding) add(binding, 2);
  if (cdpAttached()) add('cdp', 2);
  const early = verdict();
  if (early) return early;
  const frame = iframeMismatch();
  if (frame) add(frame, 2);
  return verdict();
}

async function workerMismatch(): Promise<string | null> {
  if (typeof Worker === 'undefined' || typeof Blob === 'undefined') return null;
  let url = '';
  try {
    url = URL.createObjectURL(
      new Blob(
        [
          'postMessage({ua:navigator.userAgent,wd:navigator.webdriver,platform:navigator.platform,languages:navigator.languages,hc:navigator.hardwareConcurrency,dm:navigator.deviceMemory,uad:navigator.userAgentData?navigator.userAgentData.platform:null,dpr:devicePixelRatio,uadb:navigator.userAgentData?navigator.userAgentData.brands.map(b=>b.brand).join():null})',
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
      dpr?: number;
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
  if (typeof Notification === 'undefined') return false;
  if (Notification.permission !== 'denied') return false;
  try {
    const status = await navigator.permissions.query({ name: 'notifications' as PermissionName });
    return status.state !== 'denied';
  } catch {
    return false;
  }
}

export async function automationProbe(): Promise<string | null> {
  const probes = Promise.all([permissionsMismatch(), workerMismatch()]);
  const timeout = new Promise<[boolean, string | null]>(resolve =>
    setTimeout(() => resolve([false, null]), 1500),
  );
  const [permissions, worker] = await Promise.race([probes, timeout]);
  if (permissions) return 'permissions';
  if (worker) return worker;
  return softwareRenderer() ? 'software-gl' : null;
}

export async function automationReason(): Promise<string | null> {
  const sync = automationReasonsSync();
  if (sync) return sync;
  return automationProbe();
}
