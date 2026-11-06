import { wrapper } from './backend';

const DATABASE = 'lunar-image-cache';
const STORE = 'images';
const MAX_STORED_IMAGES = 96;
const MAX_STORED_BYTES = 512 * 1024;
const MAX_AGE = 30 * 24 * 60 * 60_000;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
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
let databasePromise: Promise<IDBDatabase | null> | null = null;
let observer: MutationObserver | null = null;
const observedRoots = new WeakSet<Node>();

export function imageKey(url: string): string {
  let hash = 14_695_981_039_346_656_037n;
  for (let i = 0; i < url.length; i++) {
    hash ^= BigInt(url.charCodeAt(i));
    hash = BigInt.asUintN(64, hash * 1_099_511_628_211n);
  }
  return hash.toString(36);
}

export function registerImageUrl(url: string): string {
  if (!url) return '';
  const key = imageKey(url);
  sources.set(key, url);
  return key;
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

export function imageTag(url: string, attributes = 'alt=""'): string {
  if (!url) return '';
  const attrs = attributes ? ` ${attributes}` : '';
  if (/^(?:\/|data:|blob:)/i.test(url)) {
    return `<img src="${escapeAttr(url)}"${attrs} />`;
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
        touchDatabase(db, url, entry);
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

  const load = (async () => {
    const stored = await readImage(url);
    if (stored) {
      remember(url, stored);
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
    const bytes = await response.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > MAX_IMAGE_BYTES) {
      throw new Error('Image response is empty or too large');
    }
    const headerType = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
    const extensionType =
      IMAGE_TYPES_BY_EXTENSION[target.pathname.split('.').at(-1)?.toLowerCase() ?? ''];
    const contentType = headerType && IMAGE_TYPES.has(headerType) ? headerType : extensionType;
    if (!contentType) throw new Error('Unsupported image response type');
    const blob = new Blob([bytes], { type: contentType });
    remember(url, blob);
    await writeImage(url, blob);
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
    if (!image.isConnected || image.dataset.imageKey !== key) return;
    const objectUrl = URL.createObjectURL(blob);
    image.addEventListener('load', () => URL.revokeObjectURL(objectUrl), { once: true });
    image.addEventListener(
      'error',
      () => {
        image.hidden = true;
        URL.revokeObjectURL(objectUrl);
      },
      { once: true },
    );
    image.src = objectUrl;
    image.dataset.cacheState = 'loaded';
  } catch {
    image.hidden = true;
    image.dataset.cacheState = 'failed';
  }
}

function hydrateTree(root: ParentNode): void {
  if (root instanceof HTMLImageElement && root.dataset.imageKey) void hydrate(root);
  root
    .querySelectorAll<HTMLImageElement>('img[data-image-key]')
    .forEach(image => void hydrate(image));
}

export function observeCachedImages(root: ParentNode = document): void {
  hydrateTree(root);
  if (typeof MutationObserver === 'undefined') return;
  const target = root instanceof Document ? root.documentElement : (root as Node);
  if (!target || observedRoots.has(target)) return;
  observer ??= new MutationObserver(records => {
    for (const record of records) {
      record.addedNodes.forEach(node => {
        if (node instanceof HTMLImageElement && node.dataset.imageKey) void hydrate(node);
        else if (node instanceof Element) hydrateTree(node);
      });
    }
  });
  observer.observe(target, { childList: true, subtree: true });
  observedRoots.add(target);
}

export function loadImageElement(image: HTMLImageElement, url: string): void {
  if (/^(?:\/|data:|blob:)/i.test(url)) {
    image.src = url;
    return;
  }
  const key = registerImageUrl(url);
  image.dataset.imageKey = key;
  void hydrate(image);
}
