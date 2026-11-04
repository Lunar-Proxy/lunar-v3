import { wrapper } from '../backend';
import { scramjetErrorDocument } from '../scramjetErrorPage';
import { spinnerTimeout, fetchIcon } from './favicon';
import {
  currentId,
  tryDecodeURI,
  decodeUrl,
  urls,
  framePlugins,
  ensureWatcher,
  scramFrames,
  frames,
} from './state';

const WAIT_MS = 12_000;
const inflight = new Map<number, { url: string; loaded: boolean; token: number }>();
const timeouts = new Map<number, number>();
const visitTokens = new Map<number, number>();

function mark(id: number, url: string, frameEl: HTMLIFrameElement, token: number) {
  inflight.set(id, { url, loaded: false, token });

  const old = timeouts.get(id);
  if (old) window.clearTimeout(old);

  const timeout = window.setTimeout(() => {
    const entry = inflight.get(id);
    if (entry?.token === token) {
      entry.loaded = true;
      timeouts.delete(id);
    }
  }, WAIT_MS);

  timeouts.set(id, timeout);

  let resolved = false;
  frameEl.addEventListener(
    'load',
    () => {
      if (resolved) return;
      resolved = true;
      const entry = inflight.get(id);
      if (entry?.token !== token) return;
      entry.loaded = true;
      const live = timeouts.get(id);
      if (live) window.clearTimeout(live);
      timeouts.delete(id);
    },
    { once: true },
  );
}

export function cancelVisit(id: number): void {
  visitTokens.set(id, (visitTokens.get(id) ?? 0) + 1);
  inflight.delete(id);
  const timeout = timeouts.get(id);
  if (timeout) window.clearTimeout(timeout);
  timeouts.delete(id);
}

export async function waitForFrameController(frame: HTMLIFrameElement): Promise<void> {
  try {
    let serviceWorker = frame.contentWindow?.navigator.serviceWorker;
    if (!serviceWorker || serviceWorker.controller) return;

    const frameUrl = new URL(frame.src || 'about:blank', window.location.href);
    const proxyPrefix = wrapper.getConfig().prefix;
    const alreadyProxied =
      frameUrl.origin === window.location.origin && frameUrl.pathname.startsWith(proxyPrefix);
    if (!alreadyProxied) {
      await new Promise<void>(resolve => {
        let finished = false;
        let timeout = 0;
        const finish = () => {
          if (finished) return;
          finished = true;
          window.clearTimeout(timeout);
          frame.removeEventListener('load', finish);
          resolve();
        };
        timeout = window.setTimeout(finish, 2_000);
        frame.addEventListener('load', finish, { once: true });
        try {
          if (frameUrl.protocol === 'about:') frame.src = '/new';
          else frame.contentWindow?.location.reload();
        } catch {
          frame.src = frame.src || '/new';
        }
      });
      serviceWorker = frame.contentWindow?.navigator.serviceWorker;
      if (serviceWorker?.controller) return;
    }

    if (!serviceWorker) return;
    await new Promise<void>(resolve => {
      let finished = false;
      let timeout = 0;
      const finish = () => {
        if (finished) return;
        finished = true;
        window.clearTimeout(timeout);
        serviceWorker?.removeEventListener('controllerchange', finish);
        resolve();
      };
      timeout = window.setTimeout(finish, 2_000);
      serviceWorker.addEventListener('controllerchange', finish);
    });
  } catch {}
}

export function currentUrl(): string | null {
  const id = currentId();
  if (id == null) return null;

  const entry = inflight.get(id);
  if (entry && !entry.loaded) return entry.url;

  const raw = urls.get(id) ?? '';
  if (!raw || raw === 'about:blank') return null;

  const decoded = decodeUrl(raw) ?? tryDecodeURI(raw) ?? raw;
  if (decoded === 'about:blank') return null;
  if (decoded.startsWith('/')) return decoded;

  try {
    const u = new URL(decoded);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return decoded;
    return u.toString();
  } catch {
    return decoded || null;
  }
}

export function getTabFrame(id: number): HTMLIFrameElement | null {
  return frames.get(id) ?? null;
}

export async function visit(id: number, frameEl: HTMLIFrameElement, url: string) {
  const pending = inflight.get(id);
  if (pending && !pending.loaded && pending.url === url) return;
  const token = (visitTokens.get(id) ?? 0) + 1;
  visitTokens.set(id, token);
  const isCurrent = () => visitTokens.get(id) === token && frames.get(id) === frameEl;
  mark(id, url, frameEl, token);
  spinnerTimeout(id);
  try {
    new URL(url, 'http://lunar.invalid/');
  } catch (error) {
    if (isCurrent()) frameEl.srcdoc = scramjetErrorDocument(url, error);
    return;
  }
  const early = decodeUrl(url) ?? tryDecodeURI(url) ?? url;
  if (early.startsWith('http')) void fetchIcon(id, early);

  try {
    await wrapper.init();
    if (!isCurrent()) return;
    await waitForFrameController(frameEl);
    if (!isCurrent()) return;
    ensureWatcher(id);
    const controller = wrapper.instance;
    if (!controller) throw new Error('Scramjet controller is not initialized');

    let frameObj = scramFrames.get(id);
    if (!frameObj) {
      const plugins = await framePlugins(id);
      if (!isCurrent()) return;
      frameObj = scramFrames.get(id) ?? controller.createFrame(frameEl, { plugins });
      scramFrames.set(id, frameObj);
    }
    frameEl.removeAttribute('srcdoc');
    frameObj.go(url);
  } catch (error) {
    if (isCurrent()) frameEl.srcdoc = scramjetErrorDocument(url, error);
  }
}
