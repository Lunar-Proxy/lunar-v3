import { currentId, frames, onCurrentChange, onTabRemoved } from '../tabs/state';
import { host } from './shadow';

const ALL = 'find-match';
const ACTIVE = 'find-match-active';
const STYLE_ID = 'find-match-style';
const MAX_RANGES = 2000;

let bar: HTMLElement | null = null;
let input: HTMLInputElement | null = null;
let counter: HTMLElement | null = null;
let target: HTMLIFrameElement | null = null;
let ranges: Range[] = [];
let index = 0;

function highlightStyle(doc: Document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `::highlight(${ALL}){background:rgba(246,193,119,.45);color:inherit}::highlight(${ACTIVE}){background:rgba(246,193,119,.9);color:#191724}`;
  doc.head?.appendChild(style);
}

function clearHighlights(): void {
  const win = target?.contentWindow;
  try {
    (win as any)?.CSS?.highlights?.delete(ALL);
    (win as any)?.CSS?.highlights?.delete(ACTIVE);
    target?.contentDocument?.getElementById(STYLE_ID)?.remove();
  } catch {}
  target?.removeEventListener('load', onFrameLoad);
  target = null;
  ranges = [];
  index = 0;
}

function onFrameLoad(): void {
  clearHighlights();
  if (input?.value) search();
  else setCount();
}

onTabRemoved(() => {
  if (!target) return;
  window.clearTimeout(searchTimer);
  searchTimer = 0;
  clearHighlights();
  ranges = [];
  index = 0;
  setCount();
});

function setCount(): void {
  if (!counter) return;
  counter.textContent = ranges.length ? `${index + 1}/${ranges.length}` : '0/0';
}

function paint(all = false): void {
  const win = target?.contentWindow;
  if (!win) return;
  try {
    const HighlightCtor = (win as any).Highlight;
    const highlights = (win as any).CSS?.highlights;
    if (!HighlightCtor || !highlights) return;
    if (all) {
      if (ranges.length) highlights.set(ALL, new HighlightCtor(...ranges));
      else highlights.delete(ALL);
    }
    const current = ranges[index];
    if (current) highlights.set(ACTIVE, new HighlightCtor(current));
    else highlights.delete(ACTIVE);
  } catch {}
}

function scrollToMatch(): void {
  const range = ranges[index];
  const win = target?.contentWindow;
  if (!range || !win) return;
  try {
    const rect = range.getBoundingClientRect();
    win.scrollBy({ top: rect.top - win.innerHeight / 3, behavior: 'instant' as ScrollBehavior });
  } catch {}
}

function collect(doc: Document, query: string): Range[] {
  const needle = query.toLowerCase();
  const found: Range[] = [];
  const root = doc.body ?? doc.documentElement;
  if (!root) return found;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const text = node.nodeValue;
      if (!text || !text.trim()) return NodeFilter.FILTER_REJECT;
      const parent = (node as Text).parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (/^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|TITLE)$/.test(parent.tagName)) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let node = walker.nextNode(); node && found.length < MAX_RANGES; node = walker.nextNode()) {
    const text = node.nodeValue ?? '';
    const lower = text.toLowerCase();
    for (
      let at = lower.indexOf(needle);
      at !== -1 && found.length < MAX_RANGES;
      at = lower.indexOf(needle, at + needle.length)
    ) {
      const range = doc.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + needle.length);
      found.push(range);
    }
  }
  return found;
}

let searchTimer = 0;

function scheduleSearch(): void {
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(search, 120);
}

function search(): void {
  const query = input?.value.trim() ?? '';
  const id = currentId();
  const frame = id == null ? null : (frames.get(id) ?? null);
  const doc = frame?.contentDocument ?? null;
  if (target !== frame) {
    clearHighlights();
    target = frame;
    target?.addEventListener('load', onFrameLoad);
  }
  if (!query || !doc) {
    ranges = [];
    index = 0;
    paint(true);
    setCount();
    return;
  }
  highlightStyle(doc);
  ranges = collect(doc, query);
  index = 0;
  paint(true);
  setCount();
  scrollToMatch();
}

function step(direction: number): void {
  if (!ranges.length) return;
  index = (index + direction + ranges.length) % ranges.length;
  paint();
  setCount();
  scrollToMatch();
}

export function openFindInPage(): void {
  if (!bar) return;
  bar.style.display = 'flex';
  input?.focus();
  input?.select();
  if (input?.value) search();
}

export function closeFindInPage(): void {
  if (!bar) return;
  window.clearTimeout(searchTimer);
  searchTimer = 0;
  bar.style.display = 'none';
  clearHighlights();
  if (input) input.value = '';
  setCount();
  const id = currentId();
  const frame = id != null ? frames.get(id) : null;
  frame?.focus();
}

export function initFindInPage(): void {
  bar = host.querySelector('#find-bar');
  input = host.querySelector('#find-input');
  counter = host.querySelector('#find-count');
  if (!bar || !input) return;

  input.addEventListener('input', scheduleSearch);
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeFindInPage();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      step(event.shiftKey ? -1 : 1);
    }
  });
  bar.addEventListener('click', event => {
    const action = (event.target as HTMLElement).closest('[data-find]')?.getAttribute('data-find');
    if (action === 'next') step(1);
    else if (action === 'prev') step(-1);
    else if (action === 'close') closeFindInPage();
  });
  host.addEventListener('keydown', event => {
    if ((event as KeyboardEvent).key !== 'Escape' || bar?.style.display !== 'flex') return;
    event.preventDefault();
    closeFindInPage();
  });
  onCurrentChange(() => {
    if (bar?.style.display === 'flex') {
      search();
      return;
    }
    window.clearTimeout(searchTimer);
    searchTimer = 0;
    clearHighlights();
  });
}
