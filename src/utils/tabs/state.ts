import { replaceIcons as renderIcons } from '../ui/dom';

import { host } from '../ui/shadow';
import { wrapper } from '../proxy/backend';
import { createScramjetErrorPagePlugin } from '../proxy/scramjetErrorPage';
import { createGnMathHtmlMimePlugin } from './gnMathMime';
import { createSkipViewTransitionsPlugin } from './skipViewTransitions';
import {
  createLunarWindowOpenHandler,
  openLinkInLunarTab,
  scramjetLocationFor,
} from './linkNavigation';
import { getLinkTargetBehavior } from '../ui/settingsPrefs';
import { createProxyPrivacyPlugin } from './proxyPrivacy';
import { createProxyUserAgentPlugin } from '../proxy/userAgent';

let _UrlWatcherPlugin: any = null;
let _urlWatcherPromise: Promise<any> | null = null;

function getUrlWatcherPlugin(): Promise<any> {
  if (_UrlWatcherPlugin) return Promise.resolve(_UrlWatcherPlugin);
  if (!_urlWatcherPromise) {
    _urlWatcherPromise = (async () => {
      await wrapper.init();
      const mod = await import('@mercuryworkshop/scramjet-utils');
      _UrlWatcherPlugin = mod.UrlWatcherPlugin;
      return _UrlWatcherPlugin;
    })().catch(error => {
      _urlWatcherPromise = null;
      throw error;
    });
  }
  return _urlWatcherPromise;
}

let newTabHandler: ((url: string) => WindowProxy | null) | null = null;
export const setNewTabHandler = (fn: (url: string) => WindowProxy | null) => {
  newTabHandler = fn;
};

export async function framePlugins(id: number): Promise<any[]> {
  await wrapper.init();
  const { CatchEscapedLinksPlugin } = await import('@mercuryworkshop/scramjet-utils');
  const { ManagedPlugin } = await import('@mercuryworkshop/scramjet-controller');
  class PageLinkHandler extends ManagedPlugin {
    private opener: (url: string) => WindowProxy | null;

    constructor(onNewTab: (url: string) => WindowProxy | null) {
      super('lunar-link-handler', []);
      this.opener = onNewTab;
    }

    install(frame: any) {
      super.install(frame);
      this.tap(frame.hooks.init.post, (page: any) => {
        const root = page.window?.document?.documentElement;
        if (!root) return;

        const pageWindow = page.window as Window;
        const nativeOpen = pageWindow.open.bind(pageWindow);
        const guardedOpen = createLunarWindowOpenHandler(
          pageWindow.location.href,
          url =>
            getLinkTargetBehavior() === 'same-tab'
              ? ((pageWindow.location.href = url), pageWindow)
              : this.opener(url),
          nativeOpen as any,
        );
        try {
          Object.defineProperty(pageWindow, 'open', {
            configurable: true,
            writable: true,
            value: guardedOpen,
          });
        } catch {
          try {
            (pageWindow as any).open = guardedOpen;
          } catch {}
        }

        const handle = (e: MouseEvent, button: 0 | 1) => {
          const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
          if (!a || e.button !== button || a.hasAttribute('download')) return;
          openLinkInLunarTab(e, a.href, this.opener, {
            button,
            target: a.target,
            newTabBehavior: getLinkTargetBehavior(),
            navigateCurrent: url => {
              pageWindow.location.href = url;
            },
          });
        };
        root.addEventListener('click', (e: MouseEvent) => handle(e, 0));
        root.addEventListener('auxclick', (e: MouseEvent) => handle(e, 1));
      });
    }
  }

  const plugins: any[] = [];
  const watcher = watchers.get(id);
  if (watcher) plugins.push(watcher);

  plugins.push(
    await createGnMathHtmlMimePlugin(),
    new PageLinkHandler(url => newTabHandler?.(url) ?? null),
    new CatchEscapedLinksPlugin(url => {
      const { prefix, codec } = wrapper.getConfig();
      return scramjetLocationFor(url, window.location.origin, prefix, value => codec.encode(value));
    }),
    await createScramjetErrorPagePlugin(),
    await createSkipViewTransitionsPlugin(),
    await createProxyPrivacyPlugin(),
    await createProxyUserAgentPlugin(),
  );
  return plugins;
}

export const getShadowRoot = (): ShadowRoot | null => {
  const root = host;
  return root instanceof ShadowRoot ? root : null;
};
export const getViewContainer = () =>
  host.querySelector<HTMLElement>('[data-view]') ?? host.querySelector<HTMLElement>('.container');
export const replaceIcons = (scope?: ParentNode) => renderIcons(scope);

export const iconEndpoint =
  'https://t2.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=64&url=';

let seq = 1;
let current: number | null = null;
const currentListeners = new Set<(id: number | null) => void>();

export const nextId = () => seq++;
export const currentId = () => current;
export const onCurrentChange = (cb: (id: number | null) => void) => {
  currentListeners.add(cb);
  return () => currentListeners.delete(cb);
};
export const setCurrent = (id: number | null) => {
  if (current === id) return;
  current = id;
  for (const cb of currentListeners) {
    try {
      cb(id);
    } catch (error) {
      console.error('[tabs] active-tab listener failed', error);
    }
  }
};

export const frames = new Map<number, HTMLIFrameElement>();
export const tabButtons = new Map<number, HTMLButtonElement>();
export const icons = new Map<number, string>();
export const titles = new Map<number, string>();
export const urls = new Map<number, string>();
export const watchers = new Map<number, any>();
export const scramFrames = new Map<number, any>();

const tabDisposers = new Set<(id: number) => void>();
export const onTabRemoved = (cb: (id: number) => void) => {
  tabDisposers.add(cb);
  return () => tabDisposers.delete(cb);
};
export const disposeTabState = (id: number) => {
  for (const cb of tabDisposers) {
    try {
      cb(id);
    } catch (error) {
      console.error('[tabs] tab cleanup failed', error);
    }
  }
};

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
  for (const cb of listeners) {
    try {
      cb(id, url);
    } catch (error) {
      console.error('[tabs] URL listener failed', error);
    }
  }
  for (const cb of refreshCbs) {
    try {
      cb(id, url);
    } catch (error) {
      console.error('[tabs] refresh listener failed', error);
    }
  }
};

function isBogusNavigation(url: unknown): boolean {
  if (typeof url !== 'string' || !url) return true;
  try {
    const last = new URL(url).pathname.split('/').filter(Boolean).at(-1);
    return last === 'undefined' || last === 'null';
  } catch {
    return false;
  }
}

export function createWatcher(id: number): any {
  let plugin: any = null;

  getUrlWatcherPlugin()
    .then(Base => {
      class Watcher extends Base {
        constructor(onUrl: (url: string) => void) {
          super(onUrl);
        }

        install(ctx: any) {
          super.install(ctx);
          this.tap(ctx.hooks.init.post, (page: any) => {
            const proto = page.window.History?.prototype;
            if (!proto) return;
            for (const method of ['pushState', 'replaceState'] as const) {
              const native = proto[method];
              proto[method] = function (
                this: History,
                state: unknown,
                title: string,
                url?: string | URL | null,
              ) {
                return native.call(
                  this,
                  state,
                  title,
                  url === undefined ? page.client.url.href : url,
                );
              };
            }
          });
        }
      }

      plugin = new Watcher((url: string) => {
        if (isBogusNavigation(url)) return;
        urls.set(id, url);
        const display = tryDecodeURI(url) ?? url;
        if (display && !display.startsWith('about:')) {
          emit(id, display);
        }
      });
    })
    .catch(() => {});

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

export function ensureWatcher(id: number): void {
  if (!watchers.has(id)) watchers.set(id, createWatcher(id));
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
  tabButtons.get(id) ?? host.querySelector<HTMLButtonElement>(`button[data-id="${id}"]`);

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

  if (
    !text ||
    text === document.title ||
    (text.includes(window.location.origin) && !text.trim().startsWith('lunar://'))
  ) {
    if (display) {
      try {
        const parsed = new URL(display, window.location.origin);
        text =
          parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.hostname : display;
      } catch {
        text = display;
      }
    }
  }

  return text || 'New Tab';
}
