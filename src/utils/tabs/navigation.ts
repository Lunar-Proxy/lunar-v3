import { wrapper } from '../backend';
import { spinnerTimeout, fetchIcon } from './favicon';
import {
  currentId,
  tryDecodeURI,
  decodeUrl,
  urls,
  framePlugins,
  scramFrames,
  frames,
} from './state';

const WAIT_MS = 12_000;
const inflight = new Map<number, { url: string; loaded: boolean }>();
const timeouts = new Map<number, number>();

function mark(id: number, url: string, frameEl: HTMLIFrameElement) {
  inflight.set(id, { url, loaded: false });

  const old = timeouts.get(id);
  if (old) window.clearTimeout(old);

  const timeout = window.setTimeout(() => {
    const entry = inflight.get(id);
    if (entry) entry.loaded = true;
    timeouts.delete(id);
  }, WAIT_MS);

  timeouts.set(id, timeout);

  let resolved = false;
  frameEl.addEventListener(
    'load',
    () => {
      if (resolved) return;
      resolved = true;
      const entry = inflight.get(id);
      if (entry) entry.loaded = true;
      const live = timeouts.get(id);
      if (live) window.clearTimeout(live);
      timeouts.delete(id);
    },
    { once: true },
  );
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
  mark(id, url, frameEl);
  spinnerTimeout(id);
  const early = decodeUrl(url) ?? tryDecodeURI(url) ?? url;
  if (early.startsWith('http')) void fetchIcon(id, early);

  await wrapper.init();
  const controller = wrapper.instance;
  if (!controller) return;

  let frameObj = scramFrames.get(id);
  if (!frameObj) {
    const plugins = await framePlugins(id);
    frameObj = scramFrames.get(id) ?? controller.createFrame(frameEl, { plugins });
    scramFrames.set(id, frameObj);
  }
  frameObj.go(url);
}
