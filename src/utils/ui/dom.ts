import {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Album,
  Activity,
  Bookmark,
  Box,
  Check,
  CircleAlert,
  Cog,
  Copy,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Database,
  Download,
  ExternalLink,
  FileCode,
  Gamepad2,
  Globe,
  GripVertical,
  Heart,
  Home,
  Info,
  Library,
  LocateFixed,
  Link,
  List,
  ListPlus,
  ListX,
  Loader2,
  LogIn,
  LogOut,
  MailCheck,
  Maximize,
  Maximize2,
  Menu,
  MicVocal,
  Minus,
  Moon,
  MoonStar,
  MoreHorizontal,
  Network,
  Music,
  Palette,
  PanelsTopLeft,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  RotateCw,
  Save,
  Search,
  Send,
  Shield,
  Settings2,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  User,
  Volume1,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  Wrench,
} from 'lucide';
import { setShadowHost } from './shadow';
import { applyThemeVariables, isThemeName } from './themes';
import { readStored, storageReady } from '../storage';
import { appBasePath, appUrl } from '../build';
import './fontsub';

const lucide: Record<string, any> = {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Album,
  Activity,
  Bookmark,
  Box,
  Check,
  CircleAlert,
  Copy,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Database,
  Download,
  ExternalLink,
  FileCode,
  Gamepad2,
  Globe,
  GripVertical,
  Heart,
  Home,
  Info,
  Library,
  LocateFixed,
  Link,
  List,
  ListPlus,
  ListX,
  Loader2,
  LogIn,
  LogOut,
  MailCheck,
  Maximize,
  Maximize2,
  Menu,
  MicVocal,
  Minus,
  Moon,
  MoonStar,
  MoreHorizontal,
  Network,
  Music,
  Palette,
  PanelsTopLeft,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  RotateCw,
  Save,
  Search,
  Send,
  Cog,
  Shield,
  Settings2,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  User,
  Wrench,
  Volume1,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
};

const SVG_NS = 'http://www.w3.org/2000/svg';
const ICON_SELECTOR = '[data-lucide]:not([data-lucide-ready="true"])';
const ICON_ATTRS: Record<string, string> = {
  xmlns: SVG_NS,
  width: '24',
  height: '24',
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': '2',
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
  'data-lucide-ready': 'true',
};

const icons = new Map<string, SVGSVGElement>();
let app: ParentNode = document;

const origStop = Event.prototype.stopImmediatePropagation;
Event.prototype.stopImmediatePropagation = function (this: Event, ...args: unknown[]) {
  if (this.type === 'beforeunload') return;
  return origStop.apply(this, args as []);
};

export function replaceIcons(scope: ParentNode = app) {
  const targets = Array.from(scope.querySelectorAll(ICON_SELECTOR));
  if (scope instanceof Element && scope.matches(ICON_SELECTOR)) targets.unshift(scope);

  for (const el of targets) {
    const name = el.getAttribute('data-lucide')!;
    let template = icons.get(name);

    if (!template) {
      const data =
        lucide[name.replace(/(^|-)(\w)/g, (_, __, c) => c.toUpperCase())] ?? lucide.Globe;

      template = document.createElementNS(SVG_NS, 'svg');
      for (const k in ICON_ATTRS) template.setAttribute(k, ICON_ATTRS[k]);
      template.setAttribute('data-lucide', name);
      for (const [tag, props] of data) {
        const child = document.createElementNS(SVG_NS, tag);
        for (const k in props) child.setAttribute(k, props[k]);
        template.appendChild(child);
      }
      icons.set(name, template);
    }

    const svg = template.cloneNode(true) as SVGSVGElement;
    for (const { name: k, value } of el.attributes) {
      if (k !== 'data-lucide' && k !== 'data-lucide-ready') svg.setAttribute(k, value);
    }
    el.replaceWith(svg);
  }
}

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
  if (isHome) {
    const delay = Number(document.querySelector<HTMLTemplateElement>('#app-template')?.dataset.delay);
    const wait = Number.isFinite(delay) && delay > 0 ? delay : 2200;
    await new Promise(resolve => setTimeout(resolve, wait));
  }
  let template = document.querySelector<HTMLTemplateElement>('#app-template');
  let generatedShellStyles: string[] = [];
  let generatedInlineStyles: string[] = [];

  let shellImport: Promise<any> | null = null;
  if (!template && isHome) {
    const moduleUrl = new URL('shell.js', new URL('.', document.baseURI));
    shellImport = import(/* @vite-ignore */ moduleUrl.href).catch(error => {
      console.error('[shell] failed to import the browser shell', error);
      return null;
    });
  }

  await waitForStorage();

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
  replaceIcons();
  container.style.visibility = '';

  await Promise.all([import('../index'), import('./sidebar'), import('./settings')]);
}

if (document.body || document.querySelector('body')) boot();
else document.addEventListener('DOMContentLoaded', boot, { once: true });
