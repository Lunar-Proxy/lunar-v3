import configAPI from '../config/config';
import { internalAppUrl, isStaticDeployment } from '../build';
import { escapeHtml as esc } from '../html';
import { DEFAULT_ENGINE, looksLikeUrl, resolve, searchUrl } from './url';
import {
  tabs,
  getTabFrame,
  frames,
  visit,
  decodeUrl,
  onUrl,
  emit,
  getTabUrl,
  setTabUrl,
  setFrameSrc,
  replaceIcons,
  tryDecodeURI,
  onTabRemoved,
} from '../tabs';
import { host } from '../ui/shadow';
import { dropIcon, spinnerTimeout } from '../tabs/favicon';
import { ROUTE_ALIAS, internalForPath } from '../tabs/types';
import { SEARCH_ENGINES } from './searchEngines';

const ENGINE_BY_DOMAIN = new Map(SEARCH_ENGINES.map(engine => [engine.domain, engine.name]));

const protoMap: Record<string, string> = {
  new: '/new',
  gm4: 'lunar://gm4',
};

type Row = { text: string; url: string; icon: string; value: string; section?: string };

const LIMIT = 6;
const DEBOUNCE = 120;
const CACHE_TTL = 45_000;
const MIN_QUERY_LENGTH = 2;
const MAX_CACHE_ENTRIES = 64;

let panel: HTMLDivElement | null = null;
let mask: HTMLElement | null = null;
let engineUrl: string | null = null;
window.addEventListener('_e1', () => {
  engineUrl = null;
});
let suggestionsEnabled: boolean | null = null;
export function resetEngineCache() {
  engineUrl = null;
}
export function resetSuggestionsCache() {
  suggestionsEnabled = null;
}
window.addEventListener('_settings-suggestions-changed', resetSuggestionsCache);
let clicking = false;
let suppress = false;
let previewQuery: string | null = null;
let previewSelection: [number, number] | null = null;
let debounce: ReturnType<typeof setTimeout>;
let abort: AbortController | null = null;
let seq = 0;

function cancelSuggest(): void {
  abort?.abort();
  abort = null;
  ++seq;
}

const displayUrls = new Map<number, string>();
const cache = new Map<string, { ts: number; data: string[] }>();
let addressDraft = false;

onTabRemoved(id => displayUrls.delete(id));

function displayAddress(raw: string): string {
  const decoded = decodeUrl(raw) ?? tryDecodeURI(raw) ?? raw;
  try {
    const url = new URL(decoded);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
  } catch {}
  return decoded;
}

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
  return panel ? (Array.from(panel.querySelectorAll('.suggestion-row')) as HTMLElement[]) : [];
}

function paint(input: HTMLInputElement): void {
  const idx = Number(input.dataset.idx ?? '-1');
  items().forEach((el, i) => {
    el.style.background = i === idx ? 'var(--color-bg-hover)' : 'transparent';
  });
}

function preview(input: HTMLInputElement, row: HTMLElement): void {
  if (previewQuery === null) {
    previewQuery = input.value;
    previewSelection = [
      input.selectionStart ?? input.value.length,
      input.selectionEnd ?? input.value.length,
    ];
  }
  const value = row.dataset.value;
  if (!value) return;
  let suggestion: string;
  try {
    suggestion = decodeURIComponent(value);
  } catch {
    suggestion = value;
  }
  input.value = suggestion;
  const prefixLength = suggestion.startsWith(previewQuery) ? previewQuery.length : 0;
  input.setSelectionRange(prefixLength, suggestion.length);
}

function restorePreview(input: HTMLInputElement): void {
  if (previewQuery === null) return;
  input.value = previewQuery;
  if (previewSelection) input.setSelectionRange(...previewSelection);
  previewQuery = null;
  previewSelection = null;
}

function step(input: HTMLInputElement, delta: number): void {
  const list = items();
  if (!list.length) return;
  const current = Number(input.dataset.idx ?? '-1');
  const next =
    current < 0 ? (delta > 0 ? 0 : list.length - 1) : (current + delta + list.length) % list.length;
  input.dataset.idx = String(next);
  preview(input, list[next]);
  paint(input);
  list[next].scrollIntoView({ block: 'nearest' });
}

function hide(input: HTMLInputElement): void {
  restorePreview(input);
  if (!panel) return;
  panel.style.display = 'none';
  panel.innerHTML = '';
  input.dataset.idx = '-1';
}

function row(r: Row, i: number): string {
  return `
  <div
  class="suggestion-row"
  data-i="${i}"
  data-url="${esc(r.url)}"
  data-value="${encodeURIComponent(r.value)}"
  style="display:flex;align-items:center;gap:10px;padding:8px 10px;margin:2px 6px;border-radius:8px;cursor:pointer;transition:background-color 120ms ease;"
  >
  <i data-lucide="${esc(r.icon)}" style="width:15px;height:15px;color:var(--color-text-subtle);flex-shrink:0;"></i>
  <span style="font-size:13px;line-height:1.4;color:var(--color-text-default);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;min-width:0;">
  ${esc(r.text)}
  </span>
  </div>`;
}

function divider(): string {
  return `  <div style="height:1px;background:var(--color-bg-hover);margin:4px 8px;"></div>`;
}

function show(rows: Row[], input: HTMLInputElement): void {
  if (!panel) return;
  if (suppress || !rows.length) {
    hide(input);
    return;
  }

  restorePreview(input);
  input.dataset.idx = '-1';

  const [nav, ...rest] = rows;
  const parts: string[] = [row(nav, 0)];
  let ri = 1;

  for (const r of rest) {
    if (r.section) {
      parts.push(divider());
      parts.push(
        `<div style="font-size:10px;color:var(--color-text-subtle);padding:7px 16px 3px;font-weight:600;letter-spacing:.06em;">${esc(r.section)}</div>`,
      );
      continue;
    }
    parts.push(row(r, ri++));
  }

  panel.innerHTML = parts.join('');

  replaceIcons?.(panel);

  panel.onmousedown = e => {
    const el = (e.target as HTMLElement).closest('.suggestion-row') as HTMLElement | null;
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
    const el = (e.target as HTMLElement).closest('.suggestion-row') as HTMLElement | null;
    if (el) {
      input.dataset.idx = el.dataset.i!;
      preview(input, el);
      paint(input);
    }
  };

  panel.onmouseleave = () => {
    restorePreview(input);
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

function engineLabel(value: string): string {
  try {
    const host = new URL(value).hostname.replace(/^www\./, '').toLowerCase();
    const known = ENGINE_BY_DOMAIN.get(host);
    return known || host.split('.')[0].replace(/^./, first => first.toUpperCase());
  } catch {
    return 'the web';
  }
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

  if (isStaticDeployment()) return [];
  try {
    const res = await fetch(internalAppUrl('/api/media/suggest'), {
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
    url: looksLikeUrl(text) ?? searchUrl(base, text),
    icon: 'arrow-right',
    value: text,
  };

  const rows: Row[] = [nav];
  const internal: Row[] = [];
  const search: Row[] = [];

  if (text.startsWith('lunar://')) {
    for (const [key, protoUrl] of Object.entries(protoMap)) {
      if (protoUrl.startsWith(text)) {
        const labels: Record<string, string> = { new: 'New', gm4: 'Games' };
        const label = labels[key] || key;
        internal.push({ text: label, url: protoUrl, icon: 'file-code', value: protoUrl });
      }
    }
  }

  const results = (await getSuggestionsEnabled()) ? await suggest(text, signal) : [];
  for (const phrase of results) {
    search.push({
      text: phrase,
      url: searchUrl(base, phrase),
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

  const visible = input.dataset.host === '1' && host.activeElement !== input;
  const left = input.offsetLeft;
  const width = input.clientWidth;
  const wrapWidth = wrap.clientWidth;

  mask.style.display = visible ? 'flex' : 'none';
  mask.style.paddingLeft = `${left}px`;
  mask.style.paddingRight = `${Math.max(0, wrapWidth - left - width)}px`;

  const color = visible ? 'transparent' : 'var(--color-text-default)';
  input.style.color = color;
  input.style.setProperty('-webkit-text-fill-color', color);
  input.style.caretColor = 'var(--color-text-default)';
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
    `<span style="color:var(--color-text-subtle);">${esc(parts.a)}</span>` +
    `<span style="color:var(--color-text-default);">${esc(parts.h)}</span>` +
    `<span style="color:var(--color-text-subtle);">${esc(parts.b)}</span>`;
  updateMask(input, wrap);
}

function resolveProto(input: string): string | null {
  const trimmed = input.trim();
  if (trimmed.startsWith('lunar://')) {
    const key = trimmed.slice(8).replace(/\/+$/, '');
    if (Object.hasOwn(protoMap, key)) return ROUTE_ALIAS[key] ?? `/${key}`;
    if (!key) return ROUTE_ALIAS.new;
    return null;
  }
  for (const [key, proto] of Object.entries(protoMap)) {
    if (trimmed === proto || trimmed === `/${key}`) return ROUTE_ALIAS[key] ?? trimmed;
  }
  for (const route of Object.keys(protoMap)) {
    if (trimmed === ROUTE_ALIAS[route]) return ROUTE_ALIAS[route];
  }
  try {
    const url = new URL(trimmed);
    if (url.origin === window.location.origin) {
      const path = url.pathname.replace(/\/+$/, '') || '/';
      const match = Object.keys(protoMap).find(route => ROUTE_ALIAS[route] === path);
      if (match) return ROUTE_ALIAS[match];
    }
  } catch {}
  return null;
}

async function go(url: string, input: HTMLInputElement): Promise<void> {
  suppress = true;
  const release = () => {
    setTimeout(() => {
      suppress = false;
    }, 300);
  };

  abort?.abort();
  abort = null;
  ++seq;

  try {
    const protoResolved = resolveProto(url);
    const resolved = protoResolved ?? url;

    let display: string;
    if (protoResolved) {
      const dk = protoResolved.slice(1);
      const routeLabel = internalForPath(`/${dk}`);
      display = routeLabel === ROUTE_ALIAS.new ? '' : (routeLabel ?? protoMap[dk] ?? dk);
    } else {
      const routeLabel = internalForPath(url);
      display = routeLabel === ROUTE_ALIAS.new ? '' : (routeLabel ?? displayAddress(url));
    }
    hide(input);
    input.value = display;
    addressDraft = false;
    input.blur();
    const wrap = input.parentElement as HTMLElement | null;
    if (wrap) renderMask(input, wrap);

    const id = tabs.getActiveId();
    if (id == null) return;

    const frame = getTabFrame(id);
    if (!frame) return;

    displayUrls.set(id, resolved);

    if (resolved.startsWith('/')) {
      spinnerTimeout(id);
      setFrameSrc(frame, internalAppUrl(resolved));
      setTabUrl(id, resolved);
      dropIcon(id);
      const proto = internalForPath(resolved);
      if (proto) emit(id, proto);
    } else {
      setTabUrl(id, resolved);
      emit(id, resolved);
      await visit(id, frame, resolved);
    }
    frame.focus();
  } finally {
    release();
  }
}

function sync(input: HTMLInputElement, wrap: HTMLElement, force = false): void {
  if (!force && host.activeElement === input) return;

  const id = tabs.getActiveId();

  let currentUrl = id != null ? getTabUrl(id) : '';
  if (!currentUrl) {
    const f = id != null ? getTabFrame(id) : null;
    currentUrl = f?.src || '';
  }

  const requestedDisplay = id != null ? displayUrls.get(id) : null;
  let internalOrigin = false;
  let staleInternalUrl =
    currentUrl === 'lunar://new' || Object.values(protoMap).includes(currentUrl);
  if (currentUrl && staleInternalUrl) internalOrigin = true;
  if (currentUrl && !staleInternalUrl) {
    try {
      const parsed = new URL(currentUrl, window.location.origin);
      internalOrigin = parsed.origin === window.location.origin;
      if (internalOrigin) staleInternalUrl = !!internalForPath(parsed.pathname);
    } catch {}
  } else if (currentUrl.startsWith('lunar://')) {
    internalOrigin = true;
  }
  if (requestedDisplay && /^https?:\/\//i.test(requestedDisplay) && staleInternalUrl) {
    return;
  }

  if (!force && id != null && currentUrl === displayUrls.get(id)) return;

  const decoded = currentUrl ? displayAddress(currentUrl) : '';

  let pathname = '';
  if (decoded) {
    try {
      pathname = new URL(decoded, window.location.origin).pathname;
    } catch {}
  }
  const firstSegment = pathname.split('/').filter(Boolean)[0] ?? '';

  const protoKey =
    internalOrigin &&
    firstSegment &&
    (internalForPath(`/${firstSegment}`) ?? protoMap[firstSegment]);
  let display: string;
  if (protoKey) {
    display = protoKey === ROUTE_ALIAS.new ? '' : protoKey;
  } else if (firstSegment) {
    display = decoded;
  } else if (!currentUrl || currentUrl === 'about:blank' || currentUrl === ROUTE_ALIAS.new) {
    display = '';
  } else if (decoded) {
    display = decoded;
  } else {
    display = '';
  }

  if (id != null) displayUrls.set(id, currentUrl);
  input.value = display;
  addressDraft = false;
  renderMask(input, wrap);
}

function hook(input: HTMLInputElement, wrap: HTMLElement): void {
  if (input.dataset.hooked === '1') return;
  input.dataset.hooked = '1';

  input.dataset.idx = '-1';
  input.dataset.host = '0';

  async function search(q: string): Promise<void> {
    previewQuery = null;
    previewSelection = null;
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

  host.addEventListener(
    'pointerdown',
    e => {
      if (panel?.contains(e.target as Node)) return;
      if (!wrap.contains(e.target as Node)) {
        hide(input);
        if (host.activeElement === input) input.blur();
      }
    },
    true,
  );

  window.addEventListener('blur', () => {
    if (clicking) return;
    cancelSuggest();
    hide(input);
    input.blur();
  });

  let blurTimer: ReturnType<typeof setTimeout> | null = null;

  input.addEventListener('blur', () => {
    if (clicking) return;
    if (blurTimer) clearTimeout(blurTimer);
    clearTimeout(debounce);
    cancelSuggest();
    blurTimer = setTimeout(() => {
      if (clicking) return;
      if (!wrap.contains(document.activeElement)) {
        hide(input);
        renderMask(input, wrap);
      }
      blurTimer = null;
    }, 150);
  });

  input.addEventListener('focus', () => {
    if (suppress) {
      input.blur();
      return;
    }
    updateMask(input, wrap);
    input.select();

    const q = input.value.trim();
    if (q) void search(q);
  });

  input.addEventListener('input', () => {
    addressDraft = true;
    renderMask(input, wrap);
    clearTimeout(debounce);
    debounce = setTimeout(() => void search(input.value.trim()), DEBOUNCE);
  });

  input.addEventListener('keydown', async e => {
    if (e.key === 'Escape') {
      e.preventDefault();
      suppress = true;
      hide(input);
      sync(input, wrap, true);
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

      void navigate(input.value);
    }
  });

  async function navigate(raw: string) {
    await go(resolveProto(raw) ?? (await resolve(raw)), input);
  }
  window.addEventListener('_n2', event => {
    const url = (event as CustomEvent<unknown>).detail;
    if (typeof url === 'string') void navigate(url);
  });
  window.addEventListener('message', event => {
    const data = event.data;
    if (
      event.origin !== window.location.origin ||
      data?.type !== '_n1' ||
      typeof data.url !== 'string'
    )
      return;
    const activeId = tabs.getActiveId();
    const activeFrame = activeId != null ? frames.get(activeId) : null;
    if (!activeFrame || event.source !== activeFrame.contentWindow) return;
    void navigate(data.url);
  });

  input.addEventListener('click', () => updateMask(input, wrap));

  wrap.addEventListener('mousedown', e => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-bookmark]') || t === input) return;
    e.preventDefault();
    input.focus();
  });

  wrap.querySelector('[data-bookmark]')?.addEventListener('mousedown', e => e.preventDefault());

  const onSync = () => {
    if (!addressDraft) sync(input, wrap);
  };
  const onSyncForce = () => sync(input, wrap, true);

  window.addEventListener('focus', onSync);
  document.addEventListener('visibilitychange', onSync);
  host.querySelector('.tabs')?.addEventListener('click', () => setTimeout(onSyncForce, 0));
  onUrl((_id, _url) => {
    if (_id !== tabs.getActiveId()) return;
    displayUrls.set(_id, _url);
    if (host.activeElement !== input) onSyncForce();
  });

  renderMask(input, wrap);
  onSync();
}

function boot(): void {
  const input = host.querySelector('.address-field') as HTMLInputElement | null;
  const wrap = input?.parentElement as HTMLElement | null;
  mask = host.getElementById('host');

  if (!input || !wrap || !mask) return;
  if (wrap.dataset.booted === '1') return;
  wrap.dataset.booted = '1';

  wrap.style.position = 'relative';
  input.style.padding = '0';
  input.style.margin = '0';
  void engine()
    .then(value => {
      if (input.isConnected) input.placeholder = `Search with ${engineLabel(value)} or type a URL`;
    })
    .catch(() => {});
  panel?.remove();

  panel = document.createElement('div');
  panel.id = 'suggestions';

  wrap.appendChild(panel);
  hook(input, wrap);
}

boot();
