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
  Clock,
  Database,
  Download,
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
  Clock,
  Database,
  Download,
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

const yieldToMain = (): Promise<unknown> =>
  (globalThis as any).scheduler?.yield?.() ?? new Promise(r => setTimeout(r, 0));

export function replaceIcons(scope: ParentNode = app) {
  const targets = Array.from(scope.querySelectorAll(ICON_SELECTOR));
  if (scope instanceof Element && scope.matches(ICON_SELECTOR)) targets.unshift(scope);

  for (const el of targets) {
    const name = el.getAttribute('data-lucide')!;
    let template = icons.get(name);

    if (!template) {
      const data =
        lucide[name.replace(/(^|-)(\w)/g, (_, __, c) => c.toUpperCase())] ?? lucide.Globe;
      if (!data) continue;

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

async function boot() {
  const home = new Set([
    '/',
    '/index.svg',
    '/index.svgz',
    '/index.xml',
    '/index.xhtml',
    '/index.xht',
  ]);
  const isHome = home.has(window.location.pathname);
  let template = document.querySelector<HTMLTemplateElement>('#browser-shell-template');
  let generatedShellStyles: string[] = [];
  let generatedInlineStyles: string[] = [];

  if (!template) {
    if (isHome) {
      await new Promise(resolve => setTimeout(resolve, 900));
      try {
        const moduleUrl = new URL('/shell.js', window.location.href);
        const shellModule = await import(/* @vite-ignore */ moduleUrl.href);
        generatedShellStyles = shellModule.styles ?? [];
        generatedInlineStyles = shellModule.inlineStyles ?? [];
        template = document.createElement('template');
        template.dataset.initialPageDelay = '900';
        template.innerHTML = shellModule.default;
      } catch (error) {
        console.error('[shell] failed to import the browser shell', error);
      }
    }

    if (!template) {
      replaceIcons(document);
      await import('../index');
      return;
    }
  } else if (isHome) {
    const initialPageDelay = Number(template.dataset.initialPageDelay);
    if (initialPageDelay > 0) {
      await new Promise(resolve => setTimeout(resolve, Math.min(900, initialPageDelay)));
    }
  }

  const shellFragment = template.content;
  template.remove();

  const shell = document.body.attachShadow({ mode: 'closed' });
  // Keep light DOM (Night's auth widget, toasts, dialogs) rendering under the
  // shell; the shell's fixed app container paints over it.
  shell.append(document.createElement('slot'));
  app = document.createElement('div');
  const container = app as HTMLDivElement;
  container.id = 'lunar-app';
  container.style.cssText =
    'position:fixed;inset:0;z-index:2147482999;overflow:auto;display:block;background:var(--color-bg-default);';
  shell.append(app);
  setShadowHost(shell);
  const seen = new Set<string>();
  const addLink = (href: string) => {
    if (!href || seen.has(href)) return;
    seen.add(href);
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    shell.appendChild(link);
  };

  for (const el of document.head.children) {
    if (el.hasAttribute('data-shell-ignore')) continue;
    if (el instanceof HTMLStyleElement && el.textContent?.trim()) {
      shell.appendChild(el.cloneNode(true));
    } else if (el instanceof HTMLLinkElement && el.rel === 'stylesheet') {
      addLink(el.href);
    }
  }
  for (const href of generatedShellStyles) addLink(new URL(href, document.baseURI).href);
  for (const content of generatedInlineStyles) {
    const style = document.createElement('style');
    style.textContent = content;
    shell.appendChild(style);
  }

  app.append(shellFragment.cloneNode(true));
  await yieldToMain();

  await import('../index');
  await import('./sidebar');
  await import('./settings');

  replaceIcons();
}

if (document.body) boot();
else document.addEventListener('DOMContentLoaded', boot, { once: true });
