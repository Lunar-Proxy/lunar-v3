import { replaceIcons as renderIcons } from '../ui/icons';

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
import { loadScramjetUtils } from '../proxy/scramjetUtils';

let _UrlWatcherPlugin: any = null;
let _urlWatcherPromise: Promise<any> | null = null;

function getUrlWatcherPlugin(): Promise<any> {
  if (_UrlWatcherPlugin) return Promise.resolve(_UrlWatcherPlugin);
  if (!_urlWatcherPromise) {
    _urlWatcherPromise = (async () => {
      await wrapper.init();
      const mod = await loadScramjetUtils();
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

let sharedHttpCache: any = null;

export async function framePlugins(id: number): Promise<any[]> {
  await wrapper.init();
  const [{ CatchEscapedLinksPlugin, HttpCachePlugin }, { ManagedPlugin }] = await Promise.all([
    loadScramjetUtils(),
    import('@mercuryworkshop/scramjet-controller'),
  ]);
  class PageLinkHandler extends ManagedPlugin {
    private opener: (url: string) => WindowProxy | null;

    constructor(onNewTab: (url: string) => WindowProxy | null) {
      super('link-handler', []);
      this.opener = onNewTab;
    }

    install(frame: any) {
      super.install(frame);
      this.tap(frame.hooks.init.post, (page: any) => {
        const top = page.window as Window;
        if (!top?.document) return;
        const boundWindows = new WeakSet<Window>();
        const observedDocuments = new WeakSet<Document>();
        const boundFrames = new WeakSet<HTMLIFrameElement>();

        const navigateInPlace = (url: string) => {
          try {
            frame.go(url);
          } catch {}
        };

        const handle = (win: Window, e: MouseEvent, button: 0 | 1) => {
          if (e.button !== button) return;
          const a =
            e.composedPath().find((node): node is HTMLAnchorElement => {
              const el = node as Element;
              return el?.localName === 'a' && el.hasAttribute?.('href');
            }) ?? null;
          if (!a || a.hasAttribute('download')) return;
          let realBase = win.location.href;
          try {
            realBase = resolveProxiedUrl(realBase);
          } catch {}
          let href = a.getAttribute('href') || a.href;
          try {
            href = resolveProxiedUrl(new URL(href, realBase).href);
          } catch {}
          const target = (a.target || '').trim().toLowerCase();
          const wantsNewTab =
            button === 1 ||
            Boolean(e.ctrlKey || e.metaKey || e.shiftKey) ||
            (target !== '' && target !== '_self' && target !== '_top' && target !== '_parent');
          let inside = false;
          try {
            inside = new URL(href).origin === new URL(realBase).origin;
          } catch {}
          if (inside) {
            if (!wantsNewTab) return;
            if (button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
              if (target && target !== '_self') {
                a.target = '_self';
                window.setTimeout(() => {
                  try {
                    a.target = target;
                  } catch {}
                }, 0);
              }
              return;
            }
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            navigateInPlace(href);
            return;
          }
          openLinkInLunarTab(e, href, this.opener, {
            button,
            target: a.target,
            newTabBehavior: getLinkTargetBehavior(),
            navigateCurrent: url => {
              navigateInPlace(url);
            },
          });
        };

        const bindFrame = (iframe: HTMLIFrameElement) => {
          if (boundFrames.has(iframe)) return;
          boundFrames.add(iframe);
          const bindContent = () => {
            try {
              if (iframe.contentWindow) bind(iframe.contentWindow);
            } catch {}
          };
          bindContent();
          iframe.addEventListener('load', bindContent);
        };

        const scan = (doc: Document) => {
          try {
            doc.querySelectorAll('iframe').forEach(iframe => bindFrame(iframe));
          } catch {}
        };

        const bind = (win: Window) => {
          let doc: Document;
          try {
            doc = win.document;
          } catch {
            return;
          }
          if (!doc) return;

          if (!boundWindows.has(win)) {
            boundWindows.add(win);
            const nativeOpen = win.open.bind(win);
            let realBase = win.location.href;
            try {
              realBase = resolveProxiedUrl(realBase);
            } catch {}
            const guardedOpen = createLunarWindowOpenHandler(
              realBase,
              url => {
                let inside = false;
                try {
                  const origin = new URL(url).origin;
                  inside = origin === window.location.origin || origin === new URL(realBase).origin;
                } catch {}
                if (inside) return null;
                if (getLinkTargetBehavior() === 'same-tab') {
                  navigateInPlace(url);
                  return win;
                }
                return this.opener(url);
              },
              nativeOpen as any,
            );
            try {
              Object.defineProperty(win, 'open', {
                configurable: true,
                writable: true,
                value: guardedOpen,
              });
            } catch {
              try {
                (win as any).open = guardedOpen;
              } catch {}
            }
            win.addEventListener('click', (e: Event) => handle(win, e as MouseEvent, 0), true);
            win.addEventListener('auxclick', (e: Event) => handle(win, e as MouseEvent, 1), true);
            win.addEventListener(
              'submit',
              (e: Event) => {
                const form = e.target as HTMLFormElement | null;
                if (!form || typeof form.target !== 'string') return;
                const submitter = (e as SubmitEvent).submitter as HTMLElement | null;
                const target = (submitter?.getAttribute('formtarget') || form.target || '')
                  .trim()
                  .toLowerCase();
                if (!target || target === '_self') return;
                form.target = '_self';
                submitter?.setAttribute('formtarget', '_self');
              },
              true,
            );
          }

          if (observedDocuments.has(doc)) return;
          observedDocuments.add(doc);
          scan(doc);
          new MutationObserver(records => {
            for (const record of records) {
              for (const node of record.addedNodes) {
                const el = node as Element;
                if (typeof el?.querySelectorAll !== 'function') continue;
                if (el.localName === 'iframe') bindFrame(el as HTMLIFrameElement);
                try {
                  el.querySelectorAll('iframe').forEach(iframe => bindFrame(iframe));
                } catch {}
              }
            }
          }).observe(doc, { childList: true, subtree: true });
        };

        bind(top);
      });
    }
  }

  const plugins: any[] = [];
  const watcher = watchers.get(id);
  if (watcher && (await watcher[WATCHER_READY])) plugins.push(watcher);

  const [gnMath, errorPage, skipViewTransitions, privacy, userAgent] = await Promise.all([
    createGnMathHtmlMimePlugin(),
    createScramjetErrorPagePlugin(),
    createSkipViewTransitionsPlugin(),
    createProxyPrivacyPlugin(),
    createProxyUserAgentPlugin(),
  ]);
  plugins.push(
    (sharedHttpCache ??= new HttpCachePlugin()),
    gnMath,
    new PageLinkHandler(url => newTabHandler?.(url) ?? null),
    new CatchEscapedLinksPlugin(url => {
      const { prefix, codec } = wrapper.getConfig();
      return scramjetLocationFor(url, window.location.origin, prefix, value => codec.encode(value));
    }),
    errorPage,
    skipViewTransitions,
    privacy,
    userAgent,
  );
  return plugins;
}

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

export type UrlEventKind = 'navigate' | 'history';

const listeners = new Set<(id: number, url: string, kind: UrlEventKind) => void>();
const refreshCbs = new Set<(id: number, url: string) => void>();

export const onUrl = (cb: (id: number, url: string, kind: UrlEventKind) => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

export const onRefresh = (cb: (id: number, url: string) => void) => {
  refreshCbs.add(cb);
  return () => refreshCbs.delete(cb);
};

export const emit = (id: number, url: string, kind: UrlEventKind = 'navigate') => {
  for (const cb of listeners) {
    try {
      cb(id, url, kind);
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

export const WATCHER_READY = Symbol('watcher-ready');

export function createWatcher(id: number): any {
  let plugin: any = null;
  const pending: Record<string | symbol, unknown> = {};
  let markReady!: (value: any) => void;
  const ready = new Promise<any>(resolve => (markReady = resolve));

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
            const clientUrl: string = page?.client?.url?.href ?? '';
            let proxied = false;
            try {
              proxied =
                /^https?:/i.test(clientUrl) &&
                new URL(clientUrl).origin !== page.window.location.origin;
            } catch {}
            if (!proxied) return;
            for (const method of ['pushState', 'replaceState'] as const) {
              const native = proto[method];
              if (typeof native !== 'function') continue;
              try {
                proto[method] = new Proxy(native, {
                  apply(target, thisArg, args) {
                    const [state, title, url] = args;
                    return Reflect.apply(target, thisArg, [
                      state,
                      title,
                      url === undefined ? page.client.url.href : url,
                    ]);
                  },
                });
              } catch {}
            }
          });
        }
      }

      plugin = new Watcher((url: string) => {
        if (isBogusNavigation(url)) return;
        if (!frames.has(id)) return;
        urls.set(id, url);
        const display = tryDecodeURI(url) ?? url;
        if (display && !display.startsWith('about:')) {
          emit(id, display);
        }
      });
      for (const key of Reflect.ownKeys(pending)) {
        if (key === 'install') continue;
        try {
          (plugin as any)[key] = pending[key as keyof typeof pending];
        } catch {}
      }
      markReady(plugin);
    })
    .catch(error => {
      console.warn('[tabs] URL watcher plugin failed to load', error);
      markReady(null);
    });

  return new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === WATCHER_READY) return ready;
        if (plugin) {
          const value = (plugin as any)[prop];
          return typeof value === 'function' ? value.bind(plugin) : value;
        }
        return pending[prop];
      },
      set(_t, prop, value) {
        if (plugin) return Reflect.set(plugin, prop, value);
        pending[prop] = value;
        return true;
      },
      has(_t, prop) {
        return plugin ? prop in plugin : prop in pending;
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

export function setFrameSrc(frame: HTMLIFrameElement, src: string): void {
  frame.removeAttribute('srcdoc');
  if (frame.getAttribute('src') !== src) {
    frame.src = src;
    return;
  }
  try {
    frame.contentWindow?.location.reload();
  } catch {
    frame.src = src;
  }
}

export const findTab = (id: number) =>
  tabButtons.get(id) ?? host.querySelector<HTMLButtonElement>(`button[data-id="${id}"]`);

export function decodeUrl(raw: string): string | null {
  try {
    const { prefix, codec } = wrapper.getConfig();
    const prefixIndex = raw.indexOf(prefix);
    if (prefixIndex >= 0) {
      const after = raw.slice(prefixIndex + prefix.length).replace(/^\/+/, '');
      const segment = after.split(/[?#]/, 1)[0];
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

export function resolveProxiedUrl(url: string): string {
  let resolved = url;
  for (let depth = 0; depth < 4; depth++) {
    const decoded = decodeUrl(resolved);
    if (!decoded || decoded === resolved) break;
    resolved = decoded;
  }
  if (resolved === url) return url;
  try {
    const { hash } = new URL(url);
    return hash && !resolved.includes('#') ? resolved + hash : resolved;
  } catch {
    return resolved;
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

export function isScramjetErrorFrame(frame?: HTMLIFrameElement | null): boolean {
  try {
    return frame?.contentDocument?.documentElement?.dataset.frameError === 'true';
  } catch {
    return false;
  }
}

export function frameTitle(id: number, frame: HTMLIFrameElement): string {
  if (isScramjetErrorFrame(frame)) return 'Site error';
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

  return text || 'New';
}
