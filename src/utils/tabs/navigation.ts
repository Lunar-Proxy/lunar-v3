import { internalAppUrl, isStaticDeployment } from '../build';
import { wrapper } from '../proxy/backend';
import { scramjetErrorDocument } from '../proxy/scramjetErrorPage';
import { spinnerTimeout, fetchIcon, beginProgress, updateProgress, spinner } from './favicon';
import {
  currentId,
  tryDecodeURI,
  decodeUrl,
  resolveProxiedUrl,
  urls,
  framePlugins,
  ensureWatcher,
  scramFrames,
  frames,
  emit,
  onTabRemoved,
  setFrameSrc,
} from './state';

const WAIT_MS = 25_000;

function sameUrl(a: string, b: string): boolean {
  try {
    return new URL(a, window.location.href).href === new URL(b, window.location.href).href;
  } catch {
    return a === b;
  }
}
const inflight = new Map<number, { url: string; started: boolean; token: number }>();
const timeouts = new Map<number, number>();
const visitTokens = new Map<number, number>();
const loadHandlers = new Map<number, () => void>();

function clearLoadHandler(id: number): void {
  const handler = loadHandlers.get(id);
  if (!handler) return;
  loadHandlers.delete(id);
  frames.get(id)?.removeEventListener('load', handler);
}

onTabRemoved(id => {
  cancelVisit(id);
  visitTokens.delete(id);
  const frameObject = scramFrames.get(id);
  const controllerFrames = (wrapper.instance as any)?.frames as unknown[] | undefined;
  const index = frameObject && controllerFrames ? controllerFrames.indexOf(frameObject) : -1;
  if (controllerFrames && index >= 0) controllerFrames.splice(index, 1);
});

function finishVisit(id: number, token: number): void {
  if (inflight.get(id)?.token !== token) return;
  inflight.delete(id);
  clearLoadHandler(id);
  const timeout = timeouts.get(id);
  if (timeout) window.clearTimeout(timeout);
  timeouts.delete(id);
  spinner(id, false);
}

function mark(id: number, url: string, frameEl: HTMLIFrameElement, token: number) {
  inflight.set(id, { url, started: false, token });

  const old = timeouts.get(id);
  if (old) window.clearTimeout(old);

  const timeout = window.setTimeout(() => {
    const entry = inflight.get(id);
    if (entry?.token === token) {
      if (frames.get(id) === frameEl) finishVisit(id, token);
      else cancelVisit(id);
    }
  }, WAIT_MS);

  timeouts.set(id, timeout);
}

function watchNavigationLoad(id: number, frameEl: HTMLIFrameElement, token: number): void {
  clearLoadHandler(id);
  const handler = () => {
    loadHandlers.delete(id);
    const entry = inflight.get(id);
    if (entry?.token !== token) return;
    finishVisit(id, token);
  };
  loadHandlers.set(id, handler);
  frameEl.addEventListener('load', handler, { once: true });
}

export function cancelVisit(id: number): void {
  visitTokens.delete(id);
  inflight.delete(id);
  clearLoadHandler(id);
  const timeout = timeouts.get(id);
  if (timeout) window.clearTimeout(timeout);
  timeouts.delete(id);
}

export function visitHasDispatched(id: number): boolean {
  const entry = inflight.get(id);
  return !!entry?.started;
}

export async function waitForFrameController(frame: HTMLIFrameElement): Promise<void> {
  try {
    if (navigator.serviceWorker?.controller) return;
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
        timeout = window.setTimeout(finish, 1_200);
        frame.addEventListener('load', finish, { once: true });
        try {
          if (frameUrl.protocol === 'about:') setFrameSrc(frame, internalAppUrl('/new'));
          else frame.contentWindow?.location.reload();
        } catch {
          setFrameSrc(frame, frame.src || internalAppUrl('/new'));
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
      timeout = window.setTimeout(finish, 1_200);
      serviceWorker.addEventListener('controllerchange', finish);
    });
  } catch {}
}

export function currentUrl(): string | null {
  const id = currentId();
  if (id == null) return null;

  const entry = inflight.get(id);
  if (entry) return entry.url;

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

export function waitForController(timeout = 1500): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return Promise.resolve();
  if (navigator.serviceWorker.controller) return Promise.resolve();
  return new Promise(resolve => {
    let timer = 0;
    const finish = () => {
      window.clearTimeout(timer);
      navigator.serviceWorker.removeEventListener('controllerchange', finish);
      resolve();
    };
    timer = window.setTimeout(finish, timeout);
    navigator.serviceWorker.addEventListener('controllerchange', finish);
  });
}

export async function visit(id: number, frameEl: HTMLIFrameElement, url: string) {
  url = resolveProxiedUrl(url);
  const pending = inflight.get(id);
  if (pending?.url === url) return;
  const token = (visitTokens.get(id) ?? 0) + 1;
  visitTokens.set(id, token);
  const isCurrent = () => visitTokens.get(id) === token && frames.get(id) === frameEl;
  mark(id, url, frameEl, token);
  beginProgress(id);
  spinnerTimeout(id);
  try {
    new URL(url, 'http://internal.invalid/');
  } catch (error) {
    if (isCurrent()) {
      frameEl.srcdoc = scramjetErrorDocument(url, error);
      finishVisit(id, token);
    }
    return;
  }

  try {
    const internal = new URL(url, window.location.href);
    if (
      internal.origin === window.location.origin &&
      !internal.pathname.startsWith(wrapper.getConfig().prefix)
    ) {
      const target = internalAppUrl(url);
      if (isStaticDeployment()) await waitForController();
      if (!isCurrent()) return;
      urls.set(id, url);
      emit(id, url);
      setFrameSrc(frameEl, target);
      finishVisit(id, token);
      spinner(id, false);
      return;
    }
  } catch {}

  urls.set(id, url);
  const early = decodeUrl(url) ?? tryDecodeURI(url) ?? url;
  if (early.startsWith('http')) void fetchIcon(id, early);

  try {
    await wrapper.init();
    if (!isCurrent()) return;
    updateProgress(id, 28);
    ensureWatcher(id);
    let pluginsPromise: Promise<any[]> | null = scramFrames.get(id) ? null : framePlugins(id);
    pluginsPromise?.catch(() => undefined);
    await waitForFrameController(frameEl);
    if (!isCurrent()) return;
    updateProgress(id, 46);
    const controller = wrapper.instance;
    if (!controller) throw new Error('Scramjet controller is not initialized');

    let frameObj = scramFrames.get(id);
    if (!frameObj) {
      const plugins = await (pluginsPromise ?? framePlugins(id));
      if (!isCurrent()) return;
      frameObj = scramFrames.get(id);
      if (!frameObj) {
        frameObj = controller.createFrame(frameEl, { plugins });
        scramFrames.set(id, frameObj);
      }
    }
    frameEl.removeAttribute('srcdoc');
    watchNavigationLoad(id, frameEl, token);
    updateProgress(id, 68);
    const entry = inflight.get(id);
    if (entry?.token === token) entry.started = true;
    const live =
      frameEl.src && frameEl.src !== 'about:blank'
        ? (decodeUrl(frameEl.src) ?? tryDecodeURI(frameEl.src) ?? frameEl.src)
        : null;
    if (live && sameUrl(live, url)) frameObj.reload();
    else frameObj.go(url);
    updateProgress(id, 78);
  } catch (error) {
    if (isCurrent()) {
      frameEl.srcdoc = scramjetErrorDocument(url, error);
      finishVisit(id, token);
    }
  }
}
