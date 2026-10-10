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
import { setShadowHost } from './shadow.js';
import './fontsub.js';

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

const SKIP_TAGS = new Set(['META', 'LINK', 'TITLE', 'SCRIPT']);
const icons = new Map<string, SVGSVGElement>();
let app: HTMLDivElement;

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
  const response = fetch('/browser', { priority: 'high' } as any).catch(() => null);

  const shell = document.body.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  app = document.createElement('div');
  app.style.cssText =
    'position:fixed;inset:0;z-index:10;overflow:auto;display:block;background:var(--color-bg-default);';
  shell.append(style, app);
  setShadowHost(shell);
  Object.defineProperties(window, {
    replaceIcons: { value: replaceIcons, configurable: true },
  });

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
    if (el instanceof HTMLStyleElement && el.textContent?.trim()) {
      shell.appendChild(el.cloneNode(true));
    } else if (el instanceof HTMLLinkElement && el.rel === 'stylesheet') {
      addLink(el.href);
    }
  }

  const html = await (await response)?.text();
  if (!html) return;
  await yieldToMain();

  const doc = new DOMParser().parseFromString(html, 'text/html');
  style.textContent = Array.from(doc.head.querySelectorAll('style'), s => s.textContent).join('\n');
  doc.head
    .querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')
    .forEach(l => addLink(l.href));

  const frag = document.createDocumentFragment();
  for (const el of doc.body.children) {
    if (!SKIP_TAGS.has(el.tagName)) frag.appendChild(document.importNode(el, true));
  }
  app.replaceChildren(frag);
  await yieldToMain();

  const loads: Promise<void>[] = [];
  for (const old of [
    ...doc.head.querySelectorAll('script'),
    ...doc.body.querySelectorAll(':scope > script'),
  ]) {
    const s = document.createElement('script');
    for (const { name, value } of old.attributes) s.setAttribute(name, value);
    s.textContent = old.textContent;
    if (s.src) {
      s.async = false;
      loads.push(new Promise(r => (s.onload = s.onerror = () => r())));
    }
    app.appendChild(s);
  }
  await Promise.all(loads);

  replaceIcons();
}

if (document.body) boot();
else document.addEventListener('DOMContentLoaded', boot, { once: true });
