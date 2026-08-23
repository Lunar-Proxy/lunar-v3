import { installAllBypasses } from 'virtual:apocalypse-runtime';

try {
  installAllBypasses();
} catch {}

let lucideIcons: Record<string, any> | null = null;
const iconTemplates = new Map<string, SVGSVGElement>();
const copiedHostStyleText = new Set<string>();
const copiedHostStylesheets = new Set<string>();
const copiedBrowserStylesheets = new Set<string>();
const SVG_NS = 'http://www.w3.org/2000/svg';
const ICON_SELECTOR = '[data-lucide]:not([data-lucide-ready="true"])';

async function getLucideIcons() {
  if (lucideIcons) return lucideIcons;
  const {
    ChevronLeft,
    ChevronRight,
    RefreshCw,
    Search,
    Bookmark,
    Box,
    Settings2,
    Plus,
    Moon,
    Gamepad2,
    Music,
    Sparkles,
    Play,
    Pause,
    SkipBack,
    SkipForward,
    Shuffle,
    Repeat,
    Heart,
    List,
    ListPlus,
    ListX,
    Volume2,
    Volume1,
    VolumeX,
    Maximize2,
    ChevronDown,
    ArrowLeft,
    ArrowRight,
    MoreHorizontal,
    User,
    Album,
    X,
    GripVertical,
    Globe,
    Loader2,
    Link,
    Maximize,
    Check,
    Clock,
    ArrowUpDown,
    Home,
    Library,
    FileCode,
  } = await import('lucide');
  lucideIcons = {
    ChevronLeft,
    ChevronRight,
    RefreshCw,
    Search,
    Bookmark,
    Box,
    Settings2,
    Plus,
    Moon,
    Gamepad2,
    Music,
    Sparkles,
    Play,
    Pause,
    SkipBack,
    SkipForward,
    Shuffle,
    Repeat,
    Heart,
    List,
    ListPlus,
    ListX,
    Volume2,
    Volume1,
    VolumeX,
    Maximize2,
    ChevronDown,
    ArrowLeft,
    ArrowRight,
    MoreHorizontal,
    User,
    Album,
    X,
    GripVertical,
    Globe,
    Loader2,
    Link,
    Maximize,
    Check,
    Clock,
    ArrowUpDown,
    Home,
    Library,
    FileCode,
  };
  return lucideIcons;
}

const orig = Event.prototype.stopImmediatePropagation;
Event.prototype.stopImmediatePropagation = function (this: Event, ...args: unknown[]) {
  if (this.type === 'beforeunload') return;
  return orig.apply(this, args as []);
};

let shadow: ShadowRoot;
let style: HTMLStyleElement;
let app: HTMLDivElement;
let browserFetchPromise: Promise<Response | null> | null = null;
let bootPromise: Promise<void> | null = null;

const yieldToMain = () =>
  typeof (globalThis as any).scheduler?.yield === 'function'
    ? (globalThis as any).scheduler.yield()
    : new Promise(r => setTimeout(r, 0));

function getOrCreate<T extends HTMLElement>(root: ShadowRoot, tag: string, marker: string): T {
  const attr = marker.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
  const el = (root.querySelector<T>(`${tag}[data-${attr}]`) ?? document.createElement(tag)) as T;
  el.dataset[marker] = 'true';
  if (!el.isConnected) root.appendChild(el);
  return el;
}

function initShadow() {
  if (shadow) return;
  const host = document.body;
  shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  (window as any).shadow = shadow;
  (window as any).replaceIcons = replaceIcons;

  style = getOrCreate<HTMLStyleElement>(shadow, 'style', 'lunarBrowserStyle');

  app = getOrCreate<HTMLDivElement>(shadow, 'div', 'lunarApp');
  app.style.cssText =
    'position:fixed;inset:0;z-index:10;overflow:auto;display:block;background:var(--color-bg-default, #191724);';
}

function copyHostStyles(target: ShadowRoot) {
  for (const el of document.head.children) {
    if (el.tagName === 'STYLE') {
      const text = (el as HTMLStyleElement).textContent?.trim();
      if (!text || copiedHostStyleText.has(text)) continue;
      copiedHostStyleText.add(text);
      const s = document.createElement('style');
      s.textContent = text;
      target.appendChild(s);
      continue;
    }

    if (el.tagName === 'LINK' && (el as HTMLLinkElement).rel === 'stylesheet') {
      const href = (el as HTMLLinkElement).href;
      if (!href || copiedHostStylesheets.has(href)) continue;
      copiedHostStylesheets.add(href);
      const l = document.createElement('link');
      l.rel = 'stylesheet';
      l.href = href;
      target.appendChild(l);
    }
  }
}

function makeScript(el: HTMLScriptElement): HTMLScriptElement {
  const script = document.createElement('script');
  if (el.type) script.type = el.type;
  if (el.src) script.src = el.src;
  if (el.noModule) script.noModule = true;
  if (el.crossOrigin) script.crossOrigin = el.crossOrigin;
  if (el.referrerPolicy) script.referrerPolicy = el.referrerPolicy;
  if (el.integrity) script.integrity = el.integrity;
  if (el.async) script.async = true;
  if (el.defer) script.defer = true;
  if (!el.src) script.textContent = el.textContent;
  return script;
}

function iconKey(name: string) {
  return name.replace(/(^|-)(\w)/g, (_match, _prefix, char) => char.toUpperCase());
}

async function iconTemplate(name: string) {
  const cached = iconTemplates.get(name);
  if (cached) return cached;

  const icons = await getLucideIcons();
  const iconData = icons[iconKey(name)];
  if (!iconData) return null;

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('xmlns', SVG_NS);
  svg.setAttribute('width', '24');
  svg.setAttribute('height', '24');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('data-lucide', name);
  svg.setAttribute('data-lucide-ready', 'true');

  for (const [tag, attrs] of iconData) {
    const child = document.createElementNS(SVG_NS, tag);
    for (const key in attrs) child.setAttribute(key, attrs[key]);
    svg.appendChild(child);
  }

  iconTemplates.set(name, svg);
  return svg;
}

export async function replaceIcons(scope: ParentNode = app) {
  const scoped =
    scope instanceof Element && scope.matches(ICON_SELECTOR)
      ? [scope, ...Array.from(scope.querySelectorAll(ICON_SELECTOR))]
      : Array.from(scope.querySelectorAll(ICON_SELECTOR));

  if (!scoped.length) return;

  for (const el of scoped) {
    const name = el.getAttribute('data-lucide');
    if (!name) continue;

    const template = await iconTemplate(name);
    if (!template) continue;

    const svg = template.cloneNode(true) as SVGSVGElement;
    for (const attr of el.getAttributeNames()) {
      if (attr !== 'data-lucide' && attr !== 'data-lucide-ready') {
        svg.setAttribute(attr, el.getAttribute(attr)!);
      }
    }
    svg.setAttribute('data-lucide', name);
    svg.setAttribute('data-lucide-ready', 'true');
    el.replaceWith(svg);
  }
}

async function loadBrowser() {
  initShadow();
  copyHostStyles(shadow);

  const response = await getBrowser();
  if (!response) return;

  const html = await response.text();
  if (!html) return;

  await yieldToMain();

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const scripts: HTMLScriptElement[] = [];

  style.textContent = Array.from(doc.head.querySelectorAll('style'))
    .map(s => s.textContent ?? '')
    .join('\n');

  for (const link of doc.head.querySelectorAll('link[rel="stylesheet"]')) {
    const href = link.href || link.getAttribute('href') || '';
    if (!href || copiedBrowserStylesheets.has(href)) continue;
    copiedBrowserStylesheets.add(href);
    const stylesheet = document.createElement('link');
    stylesheet.rel = 'stylesheet';
    stylesheet.href = href;
    shadow.appendChild(stylesheet);
  }

  for (const node of Array.from(doc.head.children)) {
    if (node.tagName === 'SCRIPT') scripts.push(makeScript(node as HTMLScriptElement));
  }

  await yieldToMain();

  const frag = document.createDocumentFragment();
  for (const node of Array.from(doc.body.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) continue;
    const el = node as HTMLElement;
    if (el.tagName === 'SCRIPT') {
      scripts.push(makeScript(el as HTMLScriptElement));
      continue;
    }
    if (el.tagName === 'META' || el.tagName === 'LINK' || el.tagName === 'TITLE') continue;
    frag.appendChild(document.importNode(node, true));
  }

  app.replaceChildren(frag);

  await yieldToMain();

  for (const script of scripts.filter(script => !script.src)) {
    app.appendChild(script);
    await yieldToMain();
  }

  for (const script of scripts.filter(script => script.src)) {
    script.async = false;
    app.appendChild(script);
    await new Promise<void>(resolve => {
      script.onload = () => resolve();
      script.onerror = () => resolve();
    });
    await yieldToMain();
  }

  await replaceIcons();
}

function getBrowser() {
  if (!browserFetchPromise) {
    browserFetchPromise = fetch('/browser', { priority: 'high' } as any).catch(() => null);
  }
  return browserFetchPromise;
}

function boot() {
  initShadow();
  getBrowser();
  if (!bootPromise) {
    bootPromise = loadBrowser().finally(() => {
      bootPromise = null;
    });
  }
}

if (document.body) {
  boot();
} else {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
}
