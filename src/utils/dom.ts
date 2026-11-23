import {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Album,
  Bookmark,
  Box,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileCode,
  Gamepad2,
  Globe,
  GripVertical,
  Heart,
  Home,
  Library,
  Link,
  List,
  ListPlus,
  ListX,
  Loader2,
  Maximize,
  Maximize2,
  Menu,
  MicVocal,
  Minus,
  Moon,
  MoreHorizontal,
  Music,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Settings2,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Terminal,
  User,
  Volume1,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
} from 'lucide';
import { setShadowHost } from './shadow';
import './fontsub';

const lucide: Record<string, any> = {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Album,
  Bookmark,
  Box,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileCode,
  Gamepad2,
  Globe,
  GripVertical,
  Heart,
  Home,
  Library,
  Link,
  List,
  ListPlus,
  ListX,
  Loader2,
  Maximize,
  Maximize2,
  Menu,
  MicVocal,
  Minus,
  Moon,
  MoreHorizontal,
  Music,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Settings2,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Terminal,
  User,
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
  const template = document.querySelector<HTMLTemplateElement>('#browser-shell-template');

  if (!template) {
    replaceIcons(document);
    await import('./index');
    return;
  }

  let showDecoy = false;
  if (template.dataset.initialPageDelay && window.location.pathname === '/') {
    const delayKey = '_i1d';
    showDecoy = true;
    try {
      showDecoy = localStorage.getItem(delayKey) !== 'done';
      if (showDecoy) localStorage.setItem(delayKey, 'done');
    } catch {}
  }

  const shellFragment = template.content;
  template.remove();

  const shell = document.body.attachShadow({ mode: 'closed' });
  app = document.createElement('div');
  const container = app as HTMLDivElement;
  container.style.cssText =
    'position:fixed;inset:0;z-index:10;overflow:auto;display:block;background:var(--color-bg-default);';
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

  app.append(shellFragment.cloneNode(true));
  await yieldToMain();

  if (showDecoy) {
    const decoy = document.createElement('div');
    decoy.className = 'browser-decoy';
    decoy.setAttribute('aria-hidden', 'true');
    decoy.innerHTML = '<div class="browser-decoy-bar"></div><div class="browser-decoy-body"></div>';
    shell.appendChild(decoy);
    await new Promise(resolve => setTimeout(resolve, Number(template.dataset.initialPageDelay)));
    decoy.remove();
  }

  await import('./index');
  await import('./sidebar');

  replaceIcons();
}

if (document.body) boot();
else document.addEventListener('DOMContentLoaded', boot, { once: true });
