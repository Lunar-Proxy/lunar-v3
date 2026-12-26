import assert from 'node:assert/strict';
import { test } from 'node:test';
import { automationReasonsSync } from './automation';

const nativeFn = Function.prototype.bind.call(() => {}, null) as () => void;
const nativeValue = <T>(value: T): (() => T) =>
  Function.prototype.bind.call(() => value, null) as () => T;

const CHROME_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';

type EnvOptions = {
  nav?: Record<string, unknown>;
  window?: Record<string, unknown>;
};

function installEnvironment(options: EnvOptions = {}): () => void {
  const saved: Array<[object, string, PropertyDescriptor | undefined]> = [];
  const define = (target: object, key: string, descriptor: PropertyDescriptor) => {
    saved.push([target, key, Object.getOwnPropertyDescriptor(target, key)]);
    Object.defineProperty(target, key, descriptor);
  };
  const setGlobal = (key: string, value: unknown) =>
    define(globalThis, key, { value, configurable: true, writable: true });

  class Navigator {}
  const navValues: Record<string, unknown> = {
    userAgent: CHROME_UA,
    webdriver: false,
    appVersion: CHROME_UA.replace(/^Mozilla\//, ''),
    languages: Object.freeze(['en-US', 'en']),
    language: 'en-US',
    platform: 'MacIntel',
    vendor: 'Google Inc.',
    hardwareConcurrency: 8,
    deviceMemory: 8,
    cookieEnabled: true,
    pdfViewerEnabled: true,
    userAgentData: {
      mobile: false,
      platform: 'macOS',
      brands: Object.freeze([{ brand: 'Chromium', version: '158' }]),
      getHighEntropyValues: nativeFn,
    },
    ...options.nav,
  };
  for (const [key, value] of Object.entries(navValues)) {
    define(Navigator.prototype, key, { get: nativeValue(value), configurable: true });
  }
  class PluginArray {}
  define(PluginArray.prototype, 'item', { value: nativeFn, configurable: true, writable: true });
  const plugins = Object.create(PluginArray.prototype) as Record<string, unknown>;
  plugins.length = 1;
  plugins[0] = { name: 'Chrome PDF Plugin' };
  define(Navigator.prototype, 'plugins', { get: nativeValue(plugins), configurable: true });
  define(Navigator.prototype, 'mimeTypes', { get: nativeValue({ length: 0 }), configurable: true });

  class HTMLCanvasElement {}
  define(HTMLCanvasElement.prototype, 'toDataURL', {
    value: nativeFn,
    configurable: true,
    writable: true,
  });
  class HTMLIFrameElement {}
  define(HTMLIFrameElement.prototype, 'contentWindow', {
    get: nativeFn as never,
    configurable: true,
  });

  setGlobal('Navigator', Navigator);
  setGlobal('PluginArray', PluginArray);
  setGlobal('HTMLCanvasElement', HTMLCanvasElement);
  setGlobal('HTMLIFrameElement', HTMLIFrameElement);
  setGlobal('navigator', Object.create(Navigator.prototype));
  setGlobal('document', { body: null, cookie: '' });
  setGlobal('screen', { width: 1440, height: 900, availWidth: 1440, availHeight: 875 });
  setGlobal('window', {
    chrome: {},
    isSecureContext: true,
    outerWidth: 1280,
    outerHeight: 800,
    innerWidth: 1280,
    innerHeight: 720,
    matchMedia: () => ({ matches: false }),
    ...options.window,
  });
  define(console, 'debug', { value: () => {}, configurable: true, writable: true });

  return () => {
    for (const [target, key, descriptor] of saved.reverse()) {
      if (descriptor) Object.defineProperty(target, key, descriptor);
      else delete (target as Record<string, unknown>)[key];
    }
  };
}

test('a clean Chrome-like environment passes', () => {
  const restore = installEnvironment();
  try {
    assert.equal(automationReasonsSync(), null);
  } finally {
    restore();
  }
});

test('a clean Firefox-like environment passes', () => {
  const firefoxUa =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:151.0) Gecko/20100101 Firefox/151.0';
  const restore = installEnvironment({
    nav: {
      userAgent: firefoxUa,
      appVersion: '5.0 (Macintosh)',
      vendor: '',
      userAgentData: undefined,
      buildID: '20181001000000',
    },
    window: { chrome: undefined, safari: undefined },
  });
  try {
    assert.equal(automationReasonsSync(), null);
  } finally {
    restore();
  }
});

test('a clean Safari-like environment passes', () => {
  const safariUa =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15';
  const restore = installEnvironment({
    nav: {
      userAgent: safariUa,
      appVersion: safariUa.replace(/^Mozilla\//, ''),
      vendor: 'Apple Computer, Inc.',
      userAgentData: undefined,
    },
    window: { chrome: undefined, safari: {} },
  });
  try {
    assert.equal(automationReasonsSync(), null);
  } finally {
    restore();
  }
});

test('a clean Chrome Android environment passes', () => {
  const androidUa =
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36';
  const restore = installEnvironment({
    nav: {
      userAgent: androidUa,
      appVersion: androidUa.replace(/^Mozilla\//, ''),
      platform: 'Linux armv8l',
      maxTouchPoints: 5,
      userAgentData: {
        mobile: true,
        platform: 'Android',
        brands: Object.freeze([{ brand: 'Chromium', version: '158' }]),
        getHighEntropyValues: nativeFn,
      },
    },
    window: { matchMedia: () => ({ matches: true }) },
  });
  try {
    assert.equal(automationReasonsSync(), null);
  } finally {
    restore();
  }
});

test('DevTools-style console formatting does not block', () => {
  const restore = installEnvironment();
  const debug = console.debug;
  Object.defineProperty(console, 'debug', {
    value: (value: { name?: unknown; stack?: unknown }) => {
      void value?.name;
      void value?.name;
      void value?.stack;
    },
    configurable: true,
    writable: true,
  });
  try {
    assert.equal(automationReasonsSync(), null);
  } finally {
    Object.defineProperty(console, 'debug', {
      value: debug,
      configurable: true,
      writable: true,
    });
    restore();
  }
});

test('flags navigator.webdriver', () => {
  const restore = installEnvironment({ nav: { webdriver: true } });
  try {
    assert.equal(automationReasonsSync(), 'webdriver');
  } finally {
    restore();
  }
});

test('flags node globals in the page', () => {
  const restore = installEnvironment({ window: { process: { versions: { node: '22.0.0' } } } });
  try {
    assert.equal(automationReasonsSync(), 'node-globals');
  } finally {
    restore();
  }
});

test('flags injected automation globals', () => {
  const restore = installEnvironment({ window: { __playwright__binding__: {} } });
  try {
    assert.equal(automationReasonsSync(), 'global:__playwright__binding__');
  } finally {
    restore();
  }
});

test('flags client hints in an insecure context', () => {
  const restore = installEnvironment({ window: { isSecureContext: false } });
  try {
    assert.equal(automationReasonsSync(), 'uadata-insecure');
  } finally {
    restore();
  }
});

test('flags a UTC timezone that disagrees with the clock offset', () => {
  const resolvedOptions = Function.prototype.bind.call(
    () => ({ timeZone: 'UTC', locale: 'en-US' }),
    null,
  );
  const FakeDateTimeFormat = function () {
    return { resolvedOptions };
  };
  (FakeDateTimeFormat as unknown as { prototype: { resolvedOptions: unknown } }).prototype = {
    resolvedOptions,
  };
  const restore = installEnvironment();
  const savedIntl = globalThis.Intl;
  const savedOffset = Date.prototype.getTimezoneOffset;
  Object.defineProperty(globalThis, 'Intl', {
    value: { DateTimeFormat: FakeDateTimeFormat },
    configurable: true,
    writable: true,
  });
  Date.prototype.getTimezoneOffset = Function.prototype.bind.call(() => 60, null) as never;
  try {
    assert.equal(automationReasonsSync(), 'timezone-mismatch');
  } finally {
    Object.defineProperty(globalThis, 'Intl', {
      value: savedIntl,
      configurable: true,
      writable: true,
    });
    Date.prototype.getTimezoneOffset = savedOffset;
    restore();
  }
});
