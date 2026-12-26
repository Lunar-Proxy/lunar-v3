import {
  transport,
  iconEndpoint,
  icons,
  store,
  jobs,
  urls,
  frames,
  findTab,
  replaceIcons,
  currentId,
  decodeUrl,
  onTabRemoved,
  isScramjetErrorFrame,
} from './state';
import { host } from '../ui/shadow';
import { internalForPath } from './types';
import { siteIdentityFor } from './siteIdentity';
import { escapeHtml } from '../html';

const reqs = new Map<number, number>();
const origins = new Map<number, string>();
const spinTimers = new Map<number, ReturnType<typeof setTimeout>>();
const failedOrigins = new Map<string, number>();
const FAILURE_TTL = 5 * 60_000;
let requestSeq = 0;
const MAX_CACHED_ICONS = 64;
let progressTimer: ReturnType<typeof setTimeout> | null = null;
let progressTabId: number | null = null;
const tabProgress = new Map<number, number>();

let progressBar: HTMLElement | null = null;
let progressFill: HTMLElement | null = null;

function progressElements(): { bar: HTMLElement; fill: HTMLElement } | null {
  if (!progressBar?.isConnected || !progressFill?.isConnected) {
    progressBar = host.querySelector<HTMLElement>('#lesson-progress');
    progressFill = (progressBar?.firstElementChild as HTMLElement | null) ?? null;
  }
  return progressBar && progressFill ? { bar: progressBar, fill: progressFill } : null;
}

function setProgress(id: number, state: 'idle' | 'loading' | 'complete', value = 8): void {
  if (currentId() !== id) return;
  const progress = progressElements();
  if (!progress) return;
  const { bar, fill } = progress;

  if (state === 'loading') {
    if (progressTimer) clearTimeout(progressTimer);
    progressTabId = id;
    bar.dataset.state = 'loading';
    const next = Math.min(94, Math.max(tabProgress.get(id) ?? 0, value));
    tabProgress.set(id, next);
    fill.style.width = `${next}%`;
    return;
  }

  if (progressTimer) clearTimeout(progressTimer);

  if (state === 'complete' && progressTabId === id) {
    progressTimer = setTimeout(() => {
      if (progressTabId === id && bar.dataset.state === 'complete') {
        bar.dataset.state = 'idle';
        fill.style.width = '0';
        progressTabId = null;
        tabProgress.delete(id);
      }
      progressTimer = null;
    }, 220);
    bar.dataset.state = 'complete';
    fill.style.width = '100%';
    return;
  }

  progressTabId = null;
  tabProgress.delete(id);
  bar.dataset.state = 'idle';
  fill.style.width = '0';
}

export function updateProgress(id: number, value: number): void {
  setProgress(id, 'loading', value);
}

export function beginProgress(id: number): void {
  tabProgress.set(id, 0);
  setProgress(id, 'loading', 8);
}

export function syncProgress(id: number): void {
  const loading = findTab(id)?.dataset.loading === 'true';
  setProgress(id, loading ? 'loading' : 'idle', tabProgress.get(id) ?? 8);
}

function isCurrent(id: number, req: number): boolean {
  return reqs.get(id) === req;
}

function cacheIcon(origin: string, blobUrl: string): void {
  const previous = store.get(origin);
  store.delete(origin);
  store.set(origin, blobUrl);
  if (previous && previous !== blobUrl) releaseUnusedIcon(previous);
  while (store.size > MAX_CACHED_ICONS) {
    const oldest = store.keys().next().value as string | undefined;
    if (!oldest) break;
    const evicted = store.get(oldest);
    store.delete(oldest);
    if (evicted) releaseUnusedIcon(evicted);
  }
}

function releaseUnusedIcon(blobUrl: string): void {
  if (storeHasIcon(blobUrl) || Array.from(icons.values()).includes(blobUrl)) return;
  if (blobUrl.startsWith('blob:')) URL.revokeObjectURL(blobUrl);
}

function storeHasIcon(blobUrl: string): boolean {
  for (const cached of store.values()) if (cached === blobUrl) return true;
  return false;
}

function setTabIcon(id: number, blobUrl: string): void {
  if (isScramjetErrorFrame(frames.get(id))) return;
  const previous = icons.get(id);
  icons.set(id, blobUrl);
  if (previous && previous !== blobUrl) releaseUnusedIcon(previous);
}

export function clearIconState(id: number): void {
  reqs.delete(id);
  origins.delete(id);
  tabProgress.delete(id);
  dropIcon(id);
  const timer = spinTimers.get(id);
  if (timer) clearTimeout(timer);
  spinTimers.delete(id);
}

onTabRemoved(clearIconState);

const lastIconHtml = new Map<number, string>();

export function dropIcon(id: number): void {
  lastIconHtml.delete(id);
  const icon = icons.get(id);
  icons.delete(id);
  if (icon) releaseUnusedIcon(icon);
}

function applyIcon(id: number, html: string): boolean {
  if (lastIconHtml.get(id) === html) return false;
  const el = findTab(id)?.querySelector<HTMLElement>('[data-tab-icon]');
  if (!el) return false;
  lastIconHtml.set(id, html);
  el.innerHTML = html;
  return true;
}

const PAGE_ICONS: Record<string, { icon: string; color: string }> = {
  '/new': { icon: 'globe', color: '--color-text-muted' },
  'lunar://gm4': { icon: 'gamepad-2', color: '--color-iris' },
};

function internalIcon(id: number): { icon: string; color: string } | null {
  const value = urls.get(id) || '';
  if (value.startsWith('lunar://')) return PAGE_ICONS[value] || null;
  try {
    const parsed = new URL(value, window.location.origin);
    if (parsed.origin !== window.location.origin) return null;
    const proto = internalForPath(parsed.pathname);
    return proto ? PAGE_ICONS[proto] || null : null;
  } catch {
    return null;
  }
}

export function spinner(id: number, on: boolean) {
  const b = findTab(id);
  if (!b) return;
  if (!on) {
    clearTimeout(spinTimers.get(id));
    spinTimers.delete(id);
  }
  const wasLoading = b.dataset.loading === 'true';
  if (on && wasLoading) {
    setProgress(id, 'loading');
    return;
  }
  b.dataset.loading = String(on);
  setProgress(id, on ? 'loading' : wasLoading ? 'complete' : 'idle');
  const pageIcon = internalIcon(id);
  const errorFrame = isScramjetErrorFrame(frames.get(id));
  if (!on && errorFrame) dropIcon(id);
  const html = on
    ? `<svg data-lucide="loader-2"></svg>`
    : errorFrame
      ? `<svg data-lucide="globe"></svg>`
      : pageIcon
        ? `<svg data-lucide="${pageIcon.icon}" style="color:var(${pageIcon.color})"></svg>`
        : icons.get(id)
          ? `<img data-tab-favicon src="${escapeHtml(icons.get(id) ?? '')}" alt="" />`
          : `<svg data-lucide="globe"></svg>`;
  if (!applyIcon(id, html)) return;
  const img = b.querySelector<HTMLImageElement>('[data-tab-favicon]');
  if (img) {
    img.addEventListener(
      'error',
      () => {
        const origin = origins.get(id);
        const broken = origin ? store.get(origin) : undefined;
        dropIcon(id);
        if (origin && broken) {
          store.delete(origin);
          releaseUnusedIcon(broken);
        }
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
  if (isScramjetErrorFrame(frames.get(id))) {
    spinner(id, false);
    return;
  }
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
    const tracked = urls.get(id);
    if (!tracked || tracked.startsWith('lunar://')) {
      done();
      return;
    }
    const trackedAddress = decodeUrl(tracked) ?? tracked;
    const identity = siteIdentityFor(trackedAddress);
    if (identity.favicon) {
      if (!stillOwnsTrackedSite(id, trackedAddress, req)) return;
      setTabIcon(id, identity.favicon);
      done();
      return;
    }
    let trackedOrigin: string;
    try {
      trackedOrigin = new URL(trackedAddress, window.location.origin).origin;
    } catch {
      done();
      return;
    }
    if (trackedOrigin !== origin) {
      done();
      return;
    }

    const stillOwnsOrigin = () => {
      if (!isCurrent(id, req)) return false;
      const current = urls.get(id);
      if (!current || current.startsWith('lunar://')) return false;
      try {
        return new URL(decodeUrl(current) ?? current, window.location.origin).origin === origin;
      } catch {
        return false;
      }
    };
    if (origins.get(id) !== origin) {
      origins.set(id, origin);
      const previous = icons.get(id);
      icons.delete(id);
      if (previous) releaseUnusedIcon(previous);
    }
    const hit = store.get(origin);

    if (hit) {
      if (!stillOwnsOrigin()) return;
      store.delete(origin);
      store.set(origin, hit);
      setTabIcon(id, hit);
      done();
      return;
    }

    const wait = jobs.get(origin);
    if (wait) {
      const blobUrl = await wait;
      if (!blobUrl || !stillOwnsOrigin()) {
        done();
        return;
      }
      setTabIcon(id, blobUrl);
      done();
      return;
    }

    const failedAt = failedOrigins.get(origin);
    if (failedAt && Date.now() - failedAt < FAILURE_TTL) {
      done();
      return;
    }

    const client = await transport();

    const task = (async (): Promise<string | null> => {
      let timeout: ReturnType<typeof setTimeout> | undefined;
      const res = await Promise.race([
        client.request(new URL(`${iconEndpoint}${origin}`), 'GET', null, [], undefined),
        new Promise<null>(resolve => {
          timeout = setTimeout(() => resolve(null), 4000);
        }),
      ]).finally(() => {
        if (timeout) clearTimeout(timeout);
      });

      if (!res || res.status >= 400) return null;
      const blob = await new Response(res.body).blob();
      if (!blob.size) return null;

      const blobUrl = URL.createObjectURL(blob);
      cacheIcon(origin, blobUrl);
      return blobUrl;
    })();

    jobs.set(origin, task);
    let blobUrl: string | null;
    try {
      blobUrl = await task;
    } finally {
      if (jobs.get(origin) === task) jobs.delete(origin);
    }
    if (!blobUrl) {
      failedOrigins.set(origin, Date.now());
      if (failedOrigins.size > MAX_CACHED_ICONS) {
        const oldest = failedOrigins.keys().next().value as string | undefined;
        if (oldest) failedOrigins.delete(oldest);
      }
    }
    if (!blobUrl || !stillOwnsOrigin()) {
      done();
      return;
    }
    setTabIcon(id, blobUrl);
    done();
  } catch {
    done();
  }
}

function stillOwnsTrackedSite(id: number, address: string, req: number): boolean {
  if (!isCurrent(id, req)) return false;
  try {
    const current = urls.get(id);
    return (
      !!current &&
      new URL(decodeUrl(current) ?? current, window.location.origin).host === new URL(address).host
    );
  } catch {
    return false;
  }
}

window.addEventListener('_settings-site-identity-changed', event => {
  const { host: changedHost } = (event as CustomEvent<{ host?: string }>).detail ?? {};
  if (!changedHost) return;
  for (const [id, tracked] of urls) {
    if (tracked.startsWith('lunar://')) continue;
    const address = decodeUrl(tracked) ?? tracked;
    try {
      if (new URL(address, window.location.origin).host === changedHost) {
        void fetchIcon(id, address);
      }
    } catch {}
  }
});
