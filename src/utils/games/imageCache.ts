import { wrapper } from '../proxy/backend';
import { appUrl } from '../build';
import { escapeHtml } from '../html';

const DATABASE = '_im2c';
const STORE = 'images';
const MAX_STORED_IMAGES = 96;
const MAX_STORED_BYTES = 512 * 1024;
const MAX_AGE = 30 * 24 * 60 * 60_000;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_IMAGE_SOURCES = 512;
const IMAGE_TYPES = new Set([
  'image/avif',
  'image/bmp',
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/x-icon',
]);
const IMAGE_TYPES_BY_EXTENSION: Record<string, string> = {
  avif: 'image/avif',
  bmp: 'image/bmp',
  gif: 'image/gif',
  ico: 'image/x-icon',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

type CacheEntry = { blob: Blob; usedAt: number };

const sources = new Map<string, string>();
const memory = new Map<string, Blob>();
const pending = new Map<string, Promise<Blob>>();
const objectUrls = new Map<string, string>();
let databasePromise: Promise<IDBDatabase | null> | null = null;
let cacheEpoch = 0;
let observer: MutationObserver | null = null;
const observedRoots = new WeakSet<Node>();

export function imageKey(url: string): string {
  let first = 0x811c9dc5;
  let second = 0x9e3779b9;
  for (let i = 0; i < url.length; i++) {
    const code = url.charCodeAt(i);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ code, 0x85ebca6b);
  }
  return `${(first >>> 0).toString(36)}-${(second >>> 0).toString(36)}`;
}

async function readImageBytes(response: Response): Promise<ArrayBuffer> {
  if (!response.body) throw new Error('Image response has no body');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_IMAGE_BYTES) {
        await reader.cancel();
        throw new Error('Image response is too large');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (!size) throw new Error('Image response is empty');
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes.buffer;
}

export function registerImageUrl(url: string): string {
  if (!url) return '';
  const key = imageKey(url);
  sources.delete(key);
  sources.set(key, url);
  let attempts = 0;
  while (sources.size > MAX_IMAGE_SOURCES && attempts < sources.size) {
    attempts++;
    const oldest = sources.keys().next().value as string | undefined;
    if (!oldest) break;
    if (document.querySelector(`img[data-image-key="${CSS.escape(oldest)}"]`)) {
      const liveUrl = sources.get(oldest);
      sources.delete(oldest);
      if (liveUrl) sources.set(oldest, liveUrl);
      continue;
    }
    const evictedUrl = sources.get(oldest);
    sources.delete(oldest);
    if (!evictedUrl) continue;
    const objectUrl = objectUrls.get(evictedUrl);
    if (!objectUrl) continue;
    if (document.querySelector(`img[src="${CSS.escape(objectUrl)}"]`)) continue;
    objectUrls.delete(evictedUrl);
    URL.revokeObjectURL(objectUrl);
  }
  return key;
}

export function imageTag(url: string, attributes = 'alt=""'): string {
  if (!url) return '';
  const attrs = attributes ? ` ${attributes}` : '';
  if (/^(?:\/|data:|blob:)/i.test(url)) {
    return `<img src="${escapeHtml(appUrl(url))}"${attrs} />`;
  }
  const key = registerImageUrl(url);
  return `<img data-image-key="${key}"${attrs} />`;
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (!('indexedDB' in window)) return Promise.resolve(null);
  if (!databasePromise) {
    databasePromise = new Promise(resolve => {
      const request = indexedDB.open(DATABASE, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE);
          store.createIndex('usedAt', 'usedAt');
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    });
  }
  return databasePromise;
}

function touchDatabase(db: IDBDatabase, url: string, entry: CacheEntry): void {
  try {
    const transaction = db.transaction(STORE, 'readwrite');
    transaction.objectStore(STORE).put({ ...entry, usedAt: Date.now() }, url);
  } catch {}
}

async function readImage(url: string): Promise<Blob | null> {
  try {
    const db = await openDatabase();
    if (!db) return null;
    return await new Promise(resolve => {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(url);
      request.onsuccess = () => {
        const entry = request.result as CacheEntry | undefined;
        if (!entry || !(entry.blob instanceof Blob)) return resolve(null);
        if (Date.now() - entry.usedAt > MAX_AGE) return resolve(null);
        if (Date.now() - entry.usedAt > 60_000) touchDatabase(db, url, entry);
        resolve(entry.blob);
      };
      request.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function writeImage(url: string, blob: Blob): Promise<void> {
  if (blob.size > MAX_STORED_BYTES) return;
  try {
    const db = await openDatabase();
    if (!db) return;
    await new Promise<void>(resolve => {
      const transaction = db.transaction(STORE, 'readwrite');
      const store = transaction.objectStore(STORE);
      store.put({ blob, usedAt: Date.now() } satisfies CacheEntry, url);
      const count = store.count();
      count.onsuccess = () => {
        let excess = count.result - MAX_STORED_IMAGES;
        if (excess <= 0) return;
        const cursorRequest = store.index('usedAt').openCursor();
        cursorRequest.onsuccess = () => {
          const cursor = cursorRequest.result;
          if (!cursor || excess <= 0) return;
          cursor.delete();
          excess--;
          cursor.continue();
        };
      };
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => resolve();
      transaction.onabort = () => resolve();
    });
  } catch {}
}

function remember(url: string, blob: Blob): void {
  memory.delete(url);
  memory.set(url, blob);
  while (memory.size > 32) {
    const oldest = memory.keys().next().value as string | undefined;
    if (!oldest) break;
    memory.delete(oldest);
  }
}

export function getCachedImageBlob(url: string): Promise<Blob> {
  const local = memory.get(url);
  if (local) {
    memory.delete(url);
    memory.set(url, local);
    return Promise.resolve(local);
  }
  const active = pending.get(url);
  if (active) return active;

  const epoch = cacheEpoch;
  const load = (async () => {
    const stored = await readImage(url);
    if (stored) {
      if (epoch === cacheEpoch) remember(url, stored);
      return stored;
    }
    const target = new URL(url);
    if (target.protocol !== 'https:' || target.username || target.password) {
      throw new Error('Unsupported image URL');
    }
    const transport = await wrapper.getTransport();
    const upstream = await transport.request(target, 'GET', null, [], AbortSignal.timeout(10_000));
    if (upstream.status < 200 || upstream.status >= 300) {
      throw new Error(`Image request failed (${upstream.status})`);
    }

    const response = new Response(upstream.body, { headers: upstream.headers });
    const bytes = await readImageBytes(response);
    const headerType = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
    const extensionType =
      IMAGE_TYPES_BY_EXTENSION[target.pathname.split('.').at(-1)?.toLowerCase() ?? ''];
    const contentType = headerType && IMAGE_TYPES.has(headerType) ? headerType : extensionType;
    if (!contentType) throw new Error('Unsupported image response type');
    const blob = new Blob([bytes], { type: contentType });
    if (epoch === cacheEpoch) {
      remember(url, blob);
      await writeImage(url, blob);
    }
    return blob;
  })().finally(() => {
    pending.delete(url);
  });
  pending.set(url, load);
  return load;
}

async function hydrate(image: HTMLImageElement): Promise<void> {
  const key = image.dataset.imageKey || '';
  if (!key || image.dataset.cacheState || !sources.has(key)) return;
  const url = sources.get(key)!;
  image.dataset.cacheState = 'loading';
  try {
    const blob = await getCachedImageBlob(url);
    if (!image.isConnected || image.dataset.imageKey !== key) {
      delete image.dataset.cacheState;
      return;
    }
    let objectUrl = objectUrls.get(url);
    if (!objectUrl) {
      objectUrl = URL.createObjectURL(blob);
      objectUrls.set(url, objectUrl);
    }
    image.src = objectUrl;
    image.dataset.cacheState = 'loaded';
  } catch {
    image.hidden = true;
    image.dataset.cacheState = 'failed';
  }
}

function hydrateTree(root: ParentNode): void {
  if (root instanceof HTMLImageElement && root.dataset.imageKey) observeWhenNear(root);
  root
    .querySelectorAll<HTMLImageElement>('img[data-image-key]')
    .forEach(image => observeWhenNear(image));
}

let intersection: IntersectionObserver | null = null;
function observeWhenNear(image: HTMLImageElement): void {
  if (typeof IntersectionObserver === 'undefined') {
    void hydrate(image);
    return;
  }
  intersection ??= new IntersectionObserver(
    entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        intersection!.unobserve(entry.target);
        void hydrate(entry.target as HTMLImageElement);
      }
    },
    { rootMargin: '300px' },
  );
  intersection.observe(image);
}

export function observeCachedImages(root: ParentNode = document): void {
  hydrateTree(root);
  if (typeof MutationObserver === 'undefined') return;
  const target = root instanceof Document ? root.documentElement : (root as Node);
  if (!target || observedRoots.has(target)) return;
  observer ??= new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.removedNodes) {
        if (node instanceof HTMLImageElement) intersection?.unobserve(node);
        else if (node instanceof Element) {
          node
            .querySelectorAll<HTMLImageElement>('img[data-image-key]')
            .forEach(image => intersection?.unobserve(image));
        }
      }
      for (const node of record.addedNodes) {
        if (node instanceof HTMLImageElement && node.dataset.imageKey) observeWhenNear(node);
        else if (node instanceof Element) hydrateTree(node);
      }
    }
  });
  observer.observe(target, { childList: true, subtree: true });
  observedRoots.add(target);
}

export function loadImageElement(image: HTMLImageElement, url: string): void {
  if (/^(?:\/|data:|blob:)/i.test(url)) {
    image.src = appUrl(url);
    return;
  }
  image.dataset.imageKey = registerImageUrl(url);
  void hydrate(image);
}

export async function clearImageCache(): Promise<void> {
  cacheEpoch++;
  for (const objectUrl of objectUrls.values()) URL.revokeObjectURL(objectUrl);
  objectUrls.clear();
  sources.clear();
  memory.clear();
  pending.clear();
  try {
    document.querySelectorAll<HTMLImageElement>('img[data-image-key]').forEach(image => {
      delete image.dataset.cacheState;
      image.removeAttribute('src');
    });
  } catch {}
  const db = await databasePromise?.catch(() => null);
  db?.close();
  databasePromise = null;
  if (!('indexedDB' in window)) return;
  await new Promise<void>(resolve => {
    const request = window.indexedDB.deleteDatabase(DATABASE);
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  });
}
