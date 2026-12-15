let cachedBase: string | null = null;

export function appBasePath(): string {
  if (cachedBase !== null) return cachedBase;
  if (typeof document === 'undefined') return (cachedBase = '/');
  const directory = (href: string): string => {
    try {
      return new URL(href).pathname.replace(/[^/]*$/, '') || '/';
    } catch {
      return '/';
    }
  };
  const ownAbout = /^about:/i.test(location.href);
  for (const frame of [window.top, window.parent, window]) {
    try {
      if (!frame) continue;
      const href = frame.location.href;
      if (!/^https?:/i.test(href)) continue;
      if (!ownAbout && frame !== window && frame.location.origin !== location.origin) continue;
      return (cachedBase = directory(href));
    } catch {}
  }
  return (cachedBase = directory(location.href));
}

export function appUrl(value: string): string {
  if (!value.startsWith('/') || value.startsWith('//')) return value;
  const base = appBasePath();
  return base === '/' ? value : `${base.replace(/\/$/, '')}${value}`;
}

function staticDeployment(): boolean {
  try {
    return typeof DEPLOYMENT === 'string' && DEPLOYMENT === 'Static Build';
  } catch {
    return false;
  }
}

export function isStaticDeployment(): boolean {
  return staticDeployment();
}

export function internalAppUrl(value: string): string {
  if (!value.startsWith('/') || value.startsWith('//')) return value;
  const match = /^([^?#]*)([?#].*)?$/.exec(value);
  const pathname = match?.[1] ?? value;
  const rest = match?.[2] ?? '';
  if (!staticDeployment()) return appUrl(pathname) + rest;
  const trimmed = pathname.replace(/\/+$/, '');
  if (/\.(?:html?|svg|xml)$/i.test(trimmed)) return appUrl(trimmed) + rest;
  return appUrl(trimmed ? `${trimmed}.html` : '/index.svg') + rest;
}

export function routePrefix(): string {
  try {
    if (typeof __LUNAR_PREFIX__ === 'string' && __LUNAR_PREFIX__) return __LUNAR_PREFIX__;
  } catch {}
  return ['/', 'v1/'].join('');
}

export function engineCore(): string {
  try {
    if (typeof __LUNAR_ENGINE_CORE__ === 'string' && __LUNAR_ENGINE_CORE__)
      return __LUNAR_ENGINE_CORE__;
  } catch {}
  return ['/', 'v1/', 'engine/core.js'].join('');
}

export function engineWasm(): string {
  try {
    if (typeof __LUNAR_ENGINE_WASM__ === 'string' && __LUNAR_ENGINE_WASM__)
      return __LUNAR_ENGINE_WASM__;
  } catch {}
  return ['/', 'v1/', 'engine/w.wasm'].join('');
}

export function engineController(): string {
  try {
    if (typeof __LUNAR_ENGINE_CONTROLLER__ === 'string' && __LUNAR_ENGINE_CONTROLLER__)
      return __LUNAR_ENGINE_CONTROLLER__;
  } catch {}
  return ['/', 'v1/', 'engine/controller.js'].join('');
}

export function engineInject(): string {
  try {
    if (typeof __LUNAR_ENGINE_INJECT__ === 'string' && __LUNAR_ENGINE_INJECT__)
      return __LUNAR_ENGINE_INJECT__;
  } catch {}
  return ['/', 'v1/', 'engine/controller.inject.js'].join('');
}

export function virtualWasmPath(): string {
  try {
    if (typeof __LUNAR_VIRTUAL_WASM__ === 'string' && __LUNAR_VIRTUAL_WASM__) {
      return __LUNAR_VIRTUAL_WASM__;
    }
  } catch {}
  return 'wasm.wasm.js';
}

export function swScript(): string {
  try {
    if (typeof __LUNAR_SW__ === 'string' && __LUNAR_SW__) return __LUNAR_SW__;
  } catch {}
  return ['/', 'sw.js'].join('');
}
