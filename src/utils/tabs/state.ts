let _UrlWatcherPlugin: any = null;

async function getUrlWatcherPlugin() {
  if (!_UrlWatcherPlugin) {
    const mod = await import('@mercuryworkshop/scramjet-utils');
    _UrlWatcherPlugin = mod.UrlWatcherPlugin;
  }
  return _UrlWatcherPlugin;
}

import { wrapper } from '../backend';

type ShadowScope = Document | ShadowRoot;

type ReplaceIcons = (scope?: ParentNode) => void | Promise<void>;

function currentShadow(): ShadowScope {
  return ((globalThis as any).shadow as ShadowRoot | undefined) ?? document;
}

function currentReplaceIcons(): ReplaceIcons | undefined {
  return (globalThis as any).replaceIcons as ReplaceIcons | undefined;
}

const shadowHandler: ProxyHandler<object> = {
  get(_target, prop) {
    const target = currentShadow() as any;
    const value = target[prop];
    return typeof value === 'function' ? value.bind(target) : value;
  },
  has(_target, prop) {
    return prop in (currentShadow() as any);
  },
  ownKeys() {
    return Reflect.ownKeys(currentShadow() as any);
  },
  getOwnPropertyDescriptor(_target, prop) {
    const descriptor = Object.getOwnPropertyDescriptor(currentShadow() as any, prop);
    return descriptor ? { ...descriptor, configurable: true } : undefined;
  },
};

export const shadow = new Proxy({}, shadowHandler) as ShadowRoot & Document & ParentNode;
export const getShadow = () => currentShadow();
export const getShadowRoot = () => {
  const root = currentShadow();
  return root instanceof ShadowRoot ? root : null;
};
export const getShadowHost = () => getShadowRoot()?.host as HTMLElement | null;
export const getViewContainer = () =>
  currentShadow().querySelector<HTMLElement>('[data-view]') ??
  currentShadow().querySelector<HTMLElement>('.container');
export const replaceIcons = (scope?: ParentNode) => currentReplaceIcons()?.(scope);

export const iconEndpoint =
  'https://t2.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=64&url=';

let seq = 1;
let current: number | null = null;

export const nextId = () => seq++;
export const currentId = () => current;
export const setCurrent = (id: number | null) => {
  current = id;
};

export const frames = new Map<number, HTMLIFrameElement>();
export const tabButtons = new Map<number, HTMLButtonElement>();
export const icons = new Map<number, string>();
export const titles = new Map<number, string>();
export const urls = new Map<number, string>();
export const watchers = new Map<number, any>();
export const scramFrames = new Map<number, any>();

export const store = new Map<string, string>();
export const jobs = new Map<string, Promise<string | null>>();

const listeners = new Set<(id: number, url: string) => void>();
const refreshCbs = new Set<(id: number, url: string) => void>();

export const onUrl = (cb: (id: number, url: string) => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

export const onRefresh = (cb: (id: number, url: string) => void) => {
  refreshCbs.add(cb);
  return () => refreshCbs.delete(cb);
};

export const emit = (id: number, url: string) => {
  listeners.forEach(cb => cb(id, url));
  refreshCbs.forEach(cb => cb(id, url));
};

export function createWatcher(id: number): any {
  let plugin: any = null;

  getUrlWatcherPlugin().then(Cls => {
    plugin = new Cls((url: string) => {
      urls.set(id, url);
      const display = tryDecodeURI(url) ?? url;
      if (display && !display.startsWith('about:')) {
        emit(id, display);
      }
    });
  });

  return new Proxy(
    {},
    {
      get(_t, prop) {
        if (plugin) return (plugin as any)[prop];
        return undefined;
      },
    },
  );
}

export async function transport() {
  await wrapper.init();
  return wrapper.getTransport();
}

export const getTabUrl = (id: number) => urls.get(id) || '';
export const setTabUrl = (id: number, url: string) => {
  urls.set(id, url);
};

export const findTab = (id: number) =>
  tabButtons.get(id) ?? currentShadow().querySelector<HTMLButtonElement>(`button[data-id="${id}"]`);

export function decodeUrl(raw: string): string | null {
  try {
    const { prefix, codec } = wrapper.getConfig();
    if (raw.includes(prefix)) {
      const after = raw.split(prefix)[1] ?? '';
      const segment = after.replace(/^\/+/, '').split(/[?#]/)[0];
      if (segment) {
        const decoded = codec.decode(segment);
        if (decoded.startsWith('http')) return decoded;
      }
    }

    const path = new URL(raw).pathname;
    const last = path.split('/').filter(Boolean).at(-1);
    if (!last) return null;
    const decoded = codec.decode(last);
    if (decoded?.startsWith('http')) return decoded;
    return null;
  } catch {
    return null;
  }
}

export function tryDecodeURI(url: string): string | null {
  try {
    let decoded: string;
    try {
      const u = new URL(url, window.location.origin);
      decoded = u.protocol + '//' + u.host + decodeURIComponent(u.pathname);
      decoded += u.search ? '?' + decodeURIComponent(u.search.slice(1)).replace(/ /g, '+') : '';
      decoded += u.hash ? '#' + decodeURIComponent(u.hash.slice(1)).replace(/ /g, '+') : '';
    } catch {
      decoded = decodeURIComponent(url).replace(/ /g, '+');
    }
    return decoded !== url ? decoded : null;
  } catch {
    try {
      const decoded = decodeURI(url);
      return decoded !== url ? decoded : null;
    } catch {
      return null;
    }
  }
}

export function frameTitle(id: number, frame: HTMLIFrameElement): string {
  let text = '';
  try {
    text = frame.contentDocument?.title || frame.contentWindow?.document.title || '';
  } catch {}

  const tracked = urls.get(id);
  const display = tracked ? (tryDecodeURI(tracked) ?? tracked) : null;

  if (!text || (text.includes(window.location.origin) && !text.trim().startsWith('lunar://'))) {
    if (display) text = display;
  }

  return text || 'New Tab';
}
