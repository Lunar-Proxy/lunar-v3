import {
  transport,
  iconEndpoint,
  icons,
  store,
  jobs,
  urls,
  findTab,
  replaceIcons,
  currentId,
  decodeUrl,
} from './state';
import { host } from '../shadow';
import { lunarForPath } from './types';

const reqs = new Map<number, number>();
const origins = new Map<number, string>();
const spinTimers = new Map<number, ReturnType<typeof setTimeout>>();
let requestSeq = 0;
let progressInterval: ReturnType<typeof setInterval> | null = null;
let progressTimer: ReturnType<typeof setTimeout> | null = null;
let progressTabId: number | null = null;
let progressValue = 0;

function setProgress(id: number, state: 'idle' | 'loading' | 'complete'): void {
  if (currentId() !== id) return;
  const bar = host().querySelector<HTMLElement>('#navigation-progress');
  if (!bar) return;
  const fill = bar.firstElementChild as HTMLElement | null;
  if (!fill) return;

  if (state === 'loading') {
    if (progressTabId === id && bar.dataset.state === 'loading') return;
    if (progressInterval) clearInterval(progressInterval);
    if (progressTimer) clearTimeout(progressTimer);
    progressTabId = id;
    progressValue = 8;
    bar.dataset.state = 'loading';
    fill.style.width = `${progressValue}%`;
    progressInterval = setInterval(() => {
      if (progressTabId !== id || currentId() !== id) return;
      progressValue = Math.min(92, progressValue + Math.max(0.35, (92 - progressValue) * 0.08));
      fill.style.width = `${progressValue}%`;
    }, 180);
    return;
  }

  if (progressInterval) clearInterval(progressInterval);
  progressInterval = null;
  if (progressTimer) clearTimeout(progressTimer);

  if (state === 'complete' && progressTabId === id) {
    progressValue = 100;
    progressTimer = setTimeout(() => {
      if (progressTabId === id && bar.dataset.state === 'complete') {
        bar.dataset.state = 'idle';
        fill.style.width = '0';
        progressValue = 0;
        progressTabId = null;
      }
      progressTimer = null;
    }, 220);
    bar.dataset.state = 'complete';
    fill.style.width = '100%';
    return;
  }

  progressTabId = null;
  progressValue = 0;
  bar.dataset.state = 'idle';
  fill.style.width = '0';
}

export function syncProgress(id: number): void {
  const loading = findTab(id)?.dataset.loading === 'true';
  setProgress(id, loading ? 'loading' : 'idle');
}

function isCurrent(id: number, req: number): boolean {
  return reqs.get(id) === req;
}

export function clearIconState(id: number): void {
  reqs.delete(id);
  origins.delete(id);
  icons.delete(id);
  const timer = spinTimers.get(id);
  if (timer) clearTimeout(timer);
  spinTimers.delete(id);
}

function applyIcon(id: number, html: string) {
  const el = findTab(id)?.querySelector<HTMLElement>('[data-tab-icon]');
  if (!el) return;
  el.innerHTML = html;
}

const PAGE_ICONS: Record<string, { icon: string; color: string }> = {
  '/new': { icon: 'globe', color: '--color-text-muted' },
  'lunar://g4m': { icon: 'gamepad-2', color: '--color-iris' },
};

function internalIcon(id: number): { icon: string; color: string } | null {
  const value = urls.get(id) || '';
  if (value.startsWith('lunar://')) return PAGE_ICONS[value] || null;
  try {
    const path = new URL(value, window.location.origin).pathname;
    const proto = lunarForPath(path);
    return proto ? PAGE_ICONS[proto] || null : null;
  } catch {
    return null;
  }
}

export function spinner(id: number, on: boolean) {
  const b = findTab(id);
  if (!b) return;
  const wasLoading = b.dataset.loading === 'true';
  if (on && wasLoading) {
    setProgress(id, 'loading');
    return;
  }
  b.dataset.loading = String(on);
  setProgress(id, on ? 'loading' : wasLoading ? 'complete' : 'idle');
  const pageIcon = internalIcon(id);
  const html = on
    ? `<svg data-lucide="loader-2"></svg>`
    : pageIcon
      ? `<svg data-lucide="${pageIcon.icon}" style="color:var(${pageIcon.color})"></svg>`
      : icons.get(id)
        ? `<img data-tab-favicon src="${icons.get(id)}" alt="" />`
        : `<svg data-lucide="globe"></svg>`;
  applyIcon(id, html);
  const img = b.querySelector<HTMLImageElement>('[data-tab-favicon]');
  if (img) {
    img.addEventListener(
      'error',
      () => {
        icons.delete(id);
        spinner(id, false);
      },
      { once: true },
    );
  }
  replaceIcons?.(b);
}

export function spinnerTimeout(id: number) {
  spinner(id, true);
  clearTimeout(spinTimers.get(id));
  spinTimers.set(
    id,
    setTimeout(() => {
      spinTimers.delete(id);
      if (findTab(id)?.dataset.loading === 'true') spinner(id, false);
    }, 12_000),
  );
}

export async function fetchIcon(id: number, pageUrl: string) {
  const req = ++requestSeq;
  reqs.set(id, req);

  const done = () => {
    if (isCurrent(id, req) && findTab(id)?.dataset.loading !== 'true') spinner(id, false);
  };

  try {
    const destination = decodeUrl(pageUrl) ?? pageUrl;
    const parsed = new URL(destination);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      done();
      return;
    }
    const origin = parsed.origin;
    if (origins.get(id) !== origin) {
      origins.set(id, origin);
      icons.delete(id);
    }
    const hit = store.get(origin);

    if (hit) {
      if (!isCurrent(id, req)) return;
      icons.set(id, hit);
      done();
      return;
    }

    const wait = jobs.get(origin);
    if (wait) {
      const blobUrl = await wait;
      if (!blobUrl || !isCurrent(id, req)) {
        done();
        return;
      }
      icons.set(id, blobUrl);
      done();
      return;
    }

    const client = await transport();

    const task = (async (): Promise<string | null> => {
      const res = await Promise.race([
        client.request(new URL(`${iconEndpoint}${origin}`), 'GET', null, [], undefined),
        new Promise<null>(r => setTimeout(() => r(null), 4000)),
      ]);

      if (!res || res.status >= 400) return null;
      const blob = await new Response(res.body).blob();
      if (!blob.size) return null;

      const blobUrl = URL.createObjectURL(blob);
      store.set(origin, blobUrl);
      return blobUrl;
    })();

    jobs.set(origin, task);
    let blobUrl: string | null;
    try {
      blobUrl = await task;
    } finally {
      if (jobs.get(origin) === task) jobs.delete(origin);
    }
    if (!blobUrl || !isCurrent(id, req)) {
      done();
      return;
    }
    icons.set(id, blobUrl);
    done();
  } catch {
    done();
  }
}
