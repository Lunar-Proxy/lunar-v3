import { setShadowHost } from './shadow';
import { replaceIcons } from './icons';
import { applyThemeVariables, isThemeName } from './themes';
import { readStored, storageReady } from '../storage';
import { appBasePath, appUrl } from '../build';
import { automationProbe, automationReasonsSync, cacheVerdict, cachedVerdict } from './automation';
import './fontsub';

let app: ParentNode = document;

const origStop = Event.prototype.stopImmediatePropagation;
Event.prototype.stopImmediatePropagation = function (this: Event, ...args: unknown[]) {
  if (this.type === 'beforeunload') return;
  return origStop.apply(this, args as []);
};

const HOME_PATHS = new Set(['/', '/index.html', '/index.svg', '/index.xml']);

function isHomePath(): boolean {
  const base = appBasePath();
  const pathname = window.location.pathname;
  if (pathname === base) return true;
  const relative = pathname.startsWith(base) ? `/${pathname.slice(base.length)}` : pathname;
  return HOME_PATHS.has(relative);
}

function waitForStorage(): Promise<void> {
  return new Promise(resolve => {
    const timer = setTimeout(resolve, 300);
    void storageReady().then(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function boot() {
  if (__STATIC_BUILD__) {
    const cached = cachedVerdict();
    if (cached === 'blocked') return;
    if (!cached) {
      try {
        if (automationReasonsSync()) {
          cacheVerdict(true);
          return;
        }
      } catch {}
      void automationProbe()
        .then(reason => {
          cacheVerdict(reason !== null);
          if (reason) location.reload();
        })
        .catch(() => {});
    }
  }
  if (document.contentType !== 'text/html') {
    const ns = 'http://www.w3.org/1999/xhtml';
    document.createElement = function (tag: string, options?: ElementCreationOptions) {
      return document.createElementNS(ns, tag, options);
    } as typeof document.createElement;
    for (const name of ['head', 'body'] as const) {
      if (document[name]) continue;
      const element = document.querySelector(name);
      if (element)
        Object.defineProperty(document, name, { get: () => element, configurable: true });
    }
  }
  const isHome = isHomePath();
  const initialTemplate = document.querySelector<HTMLTemplateElement>('#app-template');

  let shellImport: Promise<any> | null = null;
  if (!initialTemplate && isHome) {
    const moduleUrl = new URL('shell.js', new URL('.', document.baseURI));
    shellImport = import(/* @vite-ignore */ moduleUrl.href).catch(error => {
      console.error('[shell] failed to import the browser shell', error);
      return null;
    });
  }
  const storage = waitForStorage();

  if (isHome) {
    const delay = Number(initialTemplate?.dataset.delay);
    const wait = Number.isFinite(delay) && delay > 0 ? delay : 900;
    await new Promise(resolve => setTimeout(resolve, wait));
  }
  let template = document.querySelector<HTMLTemplateElement>('#app-template');
  let generatedShellStyles: string[] = [];
  let generatedInlineStyles: string[] = [];

  await storage;

  if (shellImport) {
    const shellModule = await shellImport;
    if (shellModule) {
      generatedShellStyles = shellModule.styles ?? [];
      generatedInlineStyles = shellModule.inlineStyles ?? [];
      template = document.createElement('template');
      template.innerHTML = shellModule.default;
    }
  }

  if (!template) {
    replaceIcons(document);
    await import('../index');
    return;
  }

  const cachedTheme = readStored<string>('prefs.theme', '');
  let shellFragment = template.content;
  if (!shellFragment?.childNodes.length) {
    shellFragment = document.createDocumentFragment();
    while (template.firstChild) shellFragment.appendChild(template.firstChild);
  }
  template.remove();

  const shell = document.body.attachShadow({ mode: 'closed' });
  shell.append(document.createElement('slot'));
  app = document.createElement('div');
  const container = app as HTMLDivElement;
  container.id = 'app';
  container.style.cssText =
    'position:fixed;inset:0;z-index:2147482999;overflow:auto;display:block;background:var(--color-bg-default,#191724);visibility:hidden;';
  if (isThemeName(cachedTheme)) {
    applyThemeVariables(container, cachedTheme);
    applyThemeVariables(document.documentElement, cachedTheme);
  }
  shell.append(app);
  setShadowHost(shell);

  const seen = new Set<string>();
  const addLink = (href: string) => {
    if (!href || seen.has(href)) return;
    seen.add(href);
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = appUrl(href);
    shell.appendChild(link);
  };

  for (const el of document.head.children) {
    if (el.hasAttribute('data-keep')) continue;
    const tag = el.localName;
    if (tag === 'style' && el.textContent?.trim()) {
      shell.appendChild(el.cloneNode(true));
    } else if (tag === 'link' && el.getAttribute('rel') === 'stylesheet') {
      addLink(el.getAttribute('href') ?? (el as HTMLLinkElement).href);
    }
  }
  for (const href of generatedShellStyles) addLink(href);
  for (const content of generatedInlineStyles) {
    const style = document.createElement('style');
    style.textContent = content;
    shell.appendChild(style);
  }

  app.append(shellFragment);
  replaceIcons(app);
  container.style.visibility = '';

  await Promise.all([import('../index'), import('./sidebar')]);

  for (const key of ['pushState', 'replaceState'] as const) {
    try {
      const own = Object.getOwnPropertyDescriptor(history, key);
      if (!own || !own.configurable) continue;
      if (typeof own.value === 'function' && own.value !== History.prototype[key]) {
        Object.defineProperty(History.prototype, key, {
          value: own.value,
          configurable: true,
          writable: true,
        });
      }
      delete (history as unknown as Record<string, unknown>)[key];
    } catch {}
  }
}

if (document.body || document.querySelector('body')) boot();
else document.addEventListener('DOMContentLoaded', boot, { once: true });
