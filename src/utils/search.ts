import configAPI from './config/config';
import { DEFAULT_ENGINE, resolve } from './url';
import {
  tabs,
  getTabFrame,
  visit,
  decodeUrl,
  onUrl,
  emit,
  getTabUrl,
  setTabUrl,
  shadow,
  replaceIcons,
  tryDecodeURI,
  icons,
  spinner,
} from './tabs';

const protoMap: Record<string, string> = {
  new: 'lunar://new',
  ext: 'lunar://ext',
  gm: 'lunar://gm',
  music: 'lunar://music',
  i: 'lunar://i',
  st: 'lunar://st',
};

const protoPaths: Record<string, string> = {};

type Row = { text: string; url: string; icon: string; value: string; section?: string };

const LIMIT = 6;
const DEBOUNCE = 120;
const CACHE_TTL = 45_000;
const MIN_QUERY_LENGTH = 2;
const MAX_CACHE_ENTRIES = 64;

let panel: HTMLDivElement | null = null;
let mask: HTMLElement | null = null;
let engineUrl: string | null = null;
let suggestionsEnabled: boolean | null = null;
export function resetEngineCache() {
  engineUrl = null;
}
export function resetSuggestionsCache() {
  suggestionsEnabled = null;
}
let clicking = false;
let muted = false;
let editing = false;
let suppress = false;
let debounce: ReturnType<typeof setTimeout>;
let abort: AbortController | null = null;
let seq = 0;

const displayUrls = new Map<number, string>();
const cache = new Map<string, { ts: number; data: string[] }>();

function pruneCache(now = Date.now()): void {
  for (const [key, value] of cache) {
    if (now - value.ts >= CACHE_TTL) cache.delete(key);
  }
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value as string | undefined;
    if (!oldest) break;
    cache.delete(oldest);
  }
}

function esc(v: string): string {
  return v
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function splitHost(v: string): { a: string; h: string; b: string } | null {
  const raw = v.trim();
  if (!raw) return null;

  try {
    const url = /^[a-z][a-z\d+.-]*:\/\//i.test(raw)
      ? new URL(raw)
      : raw.includes('.')
        ? new URL(`https://${raw}`)
        : null;

    if (!url?.host) return null;

    const at = v.toLowerCase().indexOf(url.host.toLowerCase());
    if (at < 0) return null;

    return {
      a: v.slice(0, at),
      h: v.slice(at, at + url.host.length),
      b: v.slice(at + url.host.length),
    };
  } catch {
    return null;
  }
}

function items(): HTMLElement[] {
  return panel ? (Array.from(panel.querySelectorAll('.row')) as HTMLElement[]) : [];
}

function paint(input: HTMLInputElement): void {
  const idx = Number(input.dataset.idx ?? '-1');
  items().forEach((el, i) => {
    el.style.background = i === idx ? '#2a273f' : 'transparent';
  });
}

function step(input: HTMLInputElement, delta: number): void {
  const list = items();
  if (!list.length) return;
  const next = (Number(input.dataset.idx ?? '-1') + delta + list.length) % list.length;
  input.dataset.idx = String(next);
  paint(input);
  list[next].scrollIntoView({ block: 'nearest' });
}

function hide(input: HTMLInputElement): void {
  if (!panel) return;
  panel.style.display = 'none';
  panel.innerHTML = '';
  input.dataset.idx = '-1';
}

function row(r: Row, i: number, navigate: boolean): string {
  const radius = navigate ? 'border-radius:7px 7px 0 0;' : 'border-radius:4px;';
  return `
  <div
  class="row"
  data-i="${i}"
  data-url="${esc(r.url)}"
  data-value="${encodeURIComponent(r.value)}"
  style="display:flex;align-items:center;gap:10px;padding:9px 12px;cursor:pointer;transition:background 0.15s ease;margin:0 4px;${radius}"
  >
  <i data-lucide="${esc(r.icon)}" style="width:18px;height:18px;color:#6e6a86;flex-shrink:0;"></i>
  <span style="font-size:15px;color:#e0def4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;min-width:0;padding-right:8px;">
  ${esc(r.text)}
  </span>
  </div>`;
}

function divider(): string {
  return `  <div style="height:1px;background:#2a273f;margin:4px 0;"></div>`;
}

function show(rows: Row[], input: HTMLInputElement): void {
  if (!panel) return;
  if (suppress || !rows.length) {
    hide(input);
    return;
  }

  input.dataset.idx = '-1';

  const [nav, ...rest] = rows;
  const parts: string[] = [row(nav, 0, true)];
  let ri = 1;

  for (const r of rest) {
    if (r.section) {
      parts.push(divider());
      parts.push(
        `<div style="font-size:11px;color:#6e6a86;padding:6px 14px 2px;text-transform:uppercase;letter-spacing:0.5px;font-weight:600;">${esc(r.section)}</div>`,
      );
      continue;
    }
    parts.push(row(r, ri++, false));
  }

  panel.innerHTML = parts.join('');

  replaceIcons?.(panel);

  panel.onmousedown = e => {
    const el = (e.target as HTMLElement).closest('.row') as HTMLElement | null;
    if (!el) return;
    const url = el.dataset.url;
    if (!url) return;
    clicking = true;
    hide(input);
    input.blur();
    void go(url, input);
    setTimeout(() => {
      clicking = false;
    }, 200);
  };

  panel.onmousemove = e => {
    const el = (e.target as HTMLElement).closest('.row') as HTMLElement | null;
    if (el) {
      input.dataset.idx = el.dataset.i!;
      paint(input);
    }
  };

  panel.onmouseleave = () => {
    input.dataset.idx = '-1';
    paint(input);
  };

  panel.style.height = 'auto';
  panel.style.display = 'block';
}

async function engine(): Promise<string> {
  engineUrl ??= ((await configAPI.get('engine')) as string) || DEFAULT_ENGINE;
  return engineUrl || DEFAULT_ENGINE;
}

async function getSuggestionsEnabled(): Promise<boolean> {
  if (suggestionsEnabled == null) {
    suggestionsEnabled = ((await configAPI.get('suggestions')) as string) !== 'false';
  }
  return suggestionsEnabled;
}

async function suggest(q: string, signal?: AbortSignal): Promise<string[]> {
  const key = q.toLowerCase();
  if (key.length < MIN_QUERY_LENGTH) return [];

  const now = Date.now();
  const hit = cache.get(key);
  if (hit && now - hit.ts < CACHE_TTL) {
    cache.delete(key);
    cache.set(key, hit);
    return hit.data;
  }
  if (hit) cache.delete(key);
  pruneCache(now);

  try {
    const res = await fetch('/api/suggest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q }),
      signal,
    });

    if (!res.ok) return [];

    const json = await res.json();
    if (!Array.isArray(json?.suggestions)) return [];

    const list = (json.suggestions as unknown[])
      .filter((s): s is string => typeof s === 'string')
      .slice(0, LIMIT);

    cache.set(key, { ts: Date.now(), data: list });
    pruneCache();
    return list;
  } catch {
    return [];
  }
}

async function build(q: string, signal?: AbortSignal): Promise<Row[]> {
  const text = q.trim();
  if (!text) return [];

  const base = await engine();

  const nav: Row = {
    text: `Go to "${text}"`,
    url: text.includes('.')
      ? /^[a-z][a-z\d+.-]*:\/\//i.test(text)
        ? text
        : `https://${text}`
      : `${base}${encodeURIComponent(text)}`,
    icon: 'arrow-right',
    value: text,
  };

  const rows: Row[] = [nav];
  const internal: Row[] = [];
  const search: Row[] = [];

  if (text.startsWith('lunar://')) {
    for (const [key, protoUrl] of Object.entries(protoMap)) {
      if (protoUrl.startsWith(text)) {
        const labels: Record<string, string> = {
          new: 'New Tab',
          ext: 'Extensions',
          gm: 'Games',
          music: 'Music',
          i: 'AI',
          st: 'Settings',
        };
        const label = labels[key] || key;
        internal.push({ text: label, url: protoUrl, icon: 'file-code', value: protoUrl });
      }
    }
  }

  const results = (await getSuggestionsEnabled()) ? await suggest(text, signal) : [];
  for (const phrase of results) {
    search.push({
      text: phrase,
      url: base + encodeURIComponent(phrase),
      icon: 'search',
      value: phrase,
    });
  }

  if (internal.length) {
    rows.push({ text: '', url: '', icon: '', value: '', section: 'Internal Pages' });
    rows.push(...internal);
  }
  if (search.length) {
    rows.push({ text: '', url: '', icon: '', value: '', section: 'Search Suggestions' });
    rows.push(...search);
  }

  return rows;
}

function updateMask(input: HTMLInputElement, wrap: HTMLElement): void {
  if (!mask) return;

  const visible = input.dataset.host === '1' && !editing;
  mask.style.display = visible ? 'flex' : 'none';
  mask.style.opacity = visible ? '1' : '0';
  mask.style.paddingLeft = `${input.offsetLeft}px`;
  mask.style.paddingRight = `${Math.max(0, wrap.clientWidth - input.offsetLeft - input.clientWidth)}px`;

  const color = visible ? 'transparent' : '#e0def4';
  input.style.color = color;
  input.style.setProperty('-webkit-text-fill-color', color);
  input.style.caretColor = '#e0def4';
}

function renderMask(input: HTMLInputElement, wrap: HTMLElement): void {
  if (!mask) return;

  const parts = splitHost(input.value);
  if (!parts) {
    input.dataset.host = '0';
    mask.textContent = '';
    updateMask(input, wrap);
    return;
  }

  input.dataset.host = '1';
  mask.innerHTML =
    `<span style="color:#6e6a86;">${esc(parts.a)}</span>` +
    `<span style="color:#e0def4;">${esc(parts.h)}</span>` +
    `<span style="color:#6e6a86;">${esc(parts.b)}</span>`;
  updateMask(input, wrap);
}

function resolveProto(input: string): string | null {
  const trimmed = input.trim();
  if (trimmed.startsWith('lunar://')) {
    const key = trimmed.slice(8).replace(/\/+$/, '');
    if (key in protoMap) return `/${protoPaths[key] || key}`;
    if (!key) return '/new';
    return null;
  }
  for (const [key, proto] of Object.entries(protoMap)) {
    if (trimmed === proto || trimmed === `/${key}`) return `/${protoPaths[key] || key}`;
  }
  return null;
}

async function go(url: string, input: HTMLInputElement): Promise<void> {
  suppress = true;
  editing = false;
  muted = true;

  abort?.abort();
  abort = null;
  ++seq;

  const protoResolved = resolveProto(url);
  const resolved = protoResolved ?? url;

  let display: string;
  if (protoResolved) {
    const dk = protoResolved.slice(1);
    display =
      protoMap[dk] ??
      protoMap[Object.keys(protoPaths).find(k => protoPaths[k] === dk) as string] ??
      dk;
  } else {
    display = tryDecodeURI(url) ?? url;
  }
  input.value = display;
  const wrap = input.parentElement as HTMLElement | null;
  if (wrap) renderMask(input, wrap);

  hide(input);

  const id = tabs.getActiveId();
  if (id == null) return;

  const frame = getTabFrame(id);
  if (!frame) return;

  if (resolved.startsWith('/')) {
    frame.src = resolved;
    setTabUrl(id, resolved);
    icons.delete(id);
    spinner(id, false);
    const protoKey = resolved.slice(1);
    if (protoKey in protoMap) emit(id, protoMap[protoKey]);
  } else {
    setTabUrl(id, resolved);
    emit(id, resolved);
    await visit(id, frame, resolved);
  }
  displayUrls.set(id, display);

  requestAnimationFrame(() => {
    input.blur();
    (shadow().activeElement as HTMLElement)?.blur?.();
    frame.focus();
  });

  setTimeout(() => {
    suppress = false;
  }, 300);
}

function sync(input: HTMLInputElement, wrap: HTMLElement, force = false): void {
  if (!force && document.activeElement === input) return;

  const id = tabs.getActiveId();

  let currentUrl = id != null ? getTabUrl(id) : '';
  if (!currentUrl) {
    const f = id != null ? getTabFrame(id) : null;
    currentUrl = f?.src || '';
  }

  if (!force && id != null && currentUrl === displayUrls.get(id)) return;

  let decoded = '';
  if (currentUrl) {
    decoded = tryDecodeURI(currentUrl) ?? decodeUrl(currentUrl) ?? currentUrl;
  }

  const pathname = currentUrl ? new URL(currentUrl, window.location.origin).pathname : '';
  const firstSegment = pathname.split('/').filter(Boolean)[0] ?? '';

  const protoKey = firstSegment && protoMap[firstSegment];
  let display: string;
  if (protoKey) {
    display = protoKey;
  } else if (firstSegment) {
    const rk = Object.keys(protoPaths).find(k => protoPaths[k] === firstSegment);
    display = rk ? protoMap[rk] : decoded || protoMap['new'];
  } else if (!currentUrl || currentUrl === 'about:blank' || currentUrl === '/new') {
    display = protoMap['new'];
  } else if (decoded) {
    display = decoded;
  } else {
    display = protoMap['new'];
  }

  if (id != null) displayUrls.set(id, currentUrl);
  input.value = display;
  muted = false;
  renderMask(input, wrap);
}

function hook(input: HTMLInputElement, wrap: HTMLElement): void {
  if (input.dataset.hooked === '1') return;
  input.dataset.hooked = '1';

  input.dataset.idx = '-1';
  input.dataset.host = '0';

  async function search(q: string): Promise<void> {
    abort?.abort();
    abort = null;
    clearTimeout(debounce);
    const id = ++seq;
    if (!q || suppress) {
      hide(input);
      return;
    }
    abort = new AbortController();
    const list = await build(q, abort.signal);
    if (id !== seq) return;
    show(list, input);
  }

  shadow().addEventListener(
    'pointerdown',
    e => {
      if (panel?.contains(e.target as Node)) return;
      if (!wrap.contains(e.target as Node)) {
        hide(input);
        if (document.activeElement === input) input.blur();
      }
    },
    true,
  );

  window.addEventListener('blur', () => {
    if (clicking) return;
    hide(input);
    input.blur();
  });

  let blurTimer: ReturnType<typeof setTimeout> | null = null;

  input.addEventListener('blur', () => {
    if (clicking) return;
    if (blurTimer) clearTimeout(blurTimer);
    clearTimeout(debounce);
    blurTimer = setTimeout(() => {
      if (clicking) return;
      if (suppress) return;
      if (!wrap.contains(document.activeElement)) {
        editing = false;
        muted = true;
        suppress = true;
        hide(input);
        sync(input, wrap, false);
        renderMask(input, wrap);
        setTimeout(() => {
          suppress = false;
        }, 300);
      }
      blurTimer = null;
    }, 150);
  });

  input.addEventListener('focus', () => {
    if (suppress) {
      input.blur();
      return;
    }
    muted = false;
    editing = true;

    input.style.color = '#e0def4';
    input.style.setProperty('-webkit-text-fill-color', '#e0def4');
    if (mask) {
      mask.style.display = 'none';
      mask.style.opacity = '0';
    }

    const q = input.value.trim();
    if (q) void search(q);
  });

  input.addEventListener('input', () => {
    renderMask(input, wrap);
    clearTimeout(debounce);
    debounce = setTimeout(() => void search(input.value.trim()), DEBOUNCE);
  });

  input.addEventListener('keydown', async e => {
    if (e.key === 'Escape') {
      e.preventDefault();
      editing = false;
      suppress = true;
      hide(input);
      input.blur();
      setTimeout(() => {
        suppress = false;
      }, 300);
      return;
    }

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (panel?.style.display === 'block') {
        e.preventDefault();
        step(input, e.key === 'ArrowDown' ? 1 : -1);
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();

      const idx = Number(input.dataset.idx ?? '-1');
      if (idx >= 0 && panel?.style.display === 'block') {
        const el = items()[idx];
        const url = el?.dataset.url;
        if (url) {
          void go(url, input);
          return;
        }
      }

      const protoResolved = resolveProto(input.value);
      void go(protoResolved ?? (await resolve(input.value)), input);
    }
  });

  input.addEventListener('click', () => updateMask(input, wrap));

  wrap.addEventListener('mousedown', e => {
    muted = false;
    const t = e.target as HTMLElement;
    if (t.closest('[data-bookmark]') || t === input) return;
    e.preventDefault();
    input.focus();
  });

  wrap.querySelector('[data-bookmark]')?.addEventListener('mousedown', e => e.preventDefault());

  const onSync = () => sync(input, wrap);
  const onSyncForce = () => sync(input, wrap, true);

  window.addEventListener('focus', onSync);
  document.addEventListener('visibilitychange', onSync);
  shadow().querySelector('.tabs')?.addEventListener('click', () => setTimeout(onSyncForce, 0));
  onUrl((_id, _url) => {
    if (_id === tabs.getActiveId() && !editing) onSyncForce();
  });

  renderMask(input, wrap);
  onSync();
}

function boot(): void {
  const input = shadow().querySelector('.url-field') as HTMLInputElement | null;
  const wrap = input?.parentElement as HTMLElement | null;
  mask = shadow().getElementById('host');

  if (!input || !wrap || !mask) return;
  if (wrap.dataset.booted === '1') return;
  wrap.dataset.booted = '1';

  wrap.style.position = 'relative';
  input.style.padding = '0';
  input.style.margin = '0';

  panel?.remove();

  panel = document.createElement('div');
  panel.id = 'suggestions';
  panel.style.cssText = [
    'display:none',
    'position:absolute',
    'left:0',
    'right:0',
    'top:100%',
    'margin-top:2px',
    'background:#1f1d2e',
    'border:1px solid #2a273f',
    'border-radius:10px',
    'box-shadow:0 8px 24px rgba(0,0,0,0.5),0 0 0 1px rgba(255,255,255,0.03)',
    'z-index:100',
    'max-height:none',
    'backdrop-filter:blur(8px)',
    'padding:4px 0 6px',
  ].join(';');

  wrap.appendChild(panel);
  hook(input, wrap);
}

boot();
