import { wrapper } from '../proxy/backend';
import { withTimeout } from '../async';
import { uniqueGames } from './gameCatalog';
import { openSealed, sealText } from '../sealed';
import type { Game } from './gameCatalog';

// me when i skid from space :O _>>>> ??!??!?!?!
const REQUEST_TIMEOUT = 8_000;
const MAX_CATALOG_BYTES = 8 * 1024 * 1024;
const CACHE_DB = '_gm2c';
const CACHE_STORE = 'catalogs';
const CACHE_KEY = 'space-providers-v4';
const REFRESH_AFTER = 12 * 60 * 60_000;
const CACHE_MAX_AGE = 14 * 24 * 60 * 60_000;
function withSource(source: string, games: Game[]): Game[] {
  return games.map(game => ({ ...game, source }));
}

type Transport = Awaited<ReturnType<typeof wrapper.getTransport>>;

async function readLimitedText(body: BodyInit | null): Promise<string> {
  const reader = body ? new Response(body).body?.getReader() : null;
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_CATALOG_BYTES) {
      await reader.cancel();
      throw new Error('Provider response is too large');
    }
    chunks.push(value);
  }
  if (chunks.length === 1) return new TextDecoder().decode(chunks[0]);
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

function absoluteUrl(base: string, value: string): string {
  try {
    const url = new URL(value, base);
    if (url.protocol === 'http:') url.protocol = 'https:';
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

async function readJson<T>(transport: Transport, url: string): Promise<T> {
  const response = (await transport.request(
    new URL(url),
    'GET',
    null,
    [],
    AbortSignal.timeout(REQUEST_TIMEOUT),
  )) as { status: number; body: BodyInit };
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`Provider returned HTTP ${response.status}`);
  }
  return JSON.parse(await readLimitedText(response.body)) as T;
}

function normalize(name: string, url: string, icon: string, base: string, desc = ''): Game | null {
  const safeName = String(name || '').trim();
  if (!safeName || safeName.startsWith('[!]')) return null;
  const safeUrl = absoluteUrl(base, String(url || '').trim());
  if (!safeUrl) return null;
  const safeIcon = icon ? absoluteUrl(base, String(icon).trim()) : '';
  return { name: safeName, url: safeUrl, icon: safeIcon, desc: String(desc || '') };
}

async function gnMath(transport: Transport): Promise<Game[]> {
  const htmlBase = 'https://raw.githubusercontent.com/gn-math/html/main';
  const coverBase = 'https://raw.githubusercontent.com/gn-math/covers/main';
  const entries = await readJson<Array<Record<string, any>>>(
    transport,
    'https://raw.githubusercontent.com/gn-math/assets/main/zones.json',
  );
  return entries
    .filter(entry => entry.id !== -1)
    .map(entry =>
      normalize(
        entry.name,
        String(entry.url || '')
          .replaceAll('{HTML_URL}', htmlBase)
          .replaceAll('{COVER_URL}', coverBase),
        String(entry.cover || `{COVER_URL}/${entry.id}.png`)
          .replaceAll('{HTML_URL}', htmlBase)
          .replaceAll('{COVER_URL}', coverBase),
        htmlBase,
        entry.description,
      ),
    )
    .filter((game): game is Game => game !== null);
}

async function truffled(transport: Transport): Promise<Game[]> {
  const base = 'https://truffled.lol/';
  const data = await readJson<{ games?: Array<Record<string, any>> }>(
    transport,
    new URL('/js/json/g.json', base).href,
  );
  return (data.games || [])
    .map(entry => normalize(entry.name, entry.url, entry.thumbnail, base, entry.description))
    .filter((game): game is Game => game !== null);
}

async function selenite(transport: Transport): Promise<Game[]> {
  const base = 'https://selenite.cc/';
  const entries = await readJson<Array<Record<string, any>>>(
    transport,
    new URL('/resources/games.json', base).href,
  );
  return entries
    .filter(entry => entry.directory && entry.image)
    .map(entry => {
      const directory = `resources/semag/${entry.directory}/`;
      return normalize(
        entry.name,
        directory,
        `${directory}${entry.image}`,
        base,
        entry.description,
      );
    })
    .filter((game): game is Game => game !== null);
}

async function velara(transport: Transport): Promise<Game[]> {
  const base = 'https://velara.cc/';
  const entries = await readJson<Array<Record<string, any>>>(
    transport,
    new URL('data/games.json', base).href,
  );
  return entries
    .map(entry => normalize(entry.title, entry.location, entry.image, base, entry.description))
    .filter((game): game is Game => game !== null);
}

async function dogeUb(transport: Transport): Promise<Game[]> {
  const base = 'https://raw.githubusercontent.com/DogeNetwork/v5-assets/refs/heads/main';
  const entries = await readJson<Array<Record<string, any>>>(transport, `${base}/games.json`);
  return entries
    .filter(entry => entry.appName && entry.url)
    .map(entry => {
      const assets: string[] = Array.isArray(entry.Asset) ? entry.Asset.map(String) : [];
      const asset =
        assets.find(value => /512x384\.(?:jpe?g|webp)$/i.test(value)) ||
        assets.find(value => /512x340\.(?:jpe?g|webp)$/i.test(value)) ||
        assets.find(value => /1280x720\.(?:jpe?g|webp)$/i.test(value)) ||
        assets[0] ||
        '';
      const filename = asset.split(/[/?]/).filter(Boolean).at(-1) || '';
      const icon = filename
        ? /gamedistribution\.com$/i.test(new URL(asset, base).hostname)
          ? absoluteUrl(base, asset)
          : `https://img.gamedistribution.com/${filename}`
        : '';
      return normalize(entry.appName, entry.url, icon, base, entry.desc);
    })
    .filter((game): game is Game => game !== null);
}

let pending: Promise<Game[]> | null = null;
let refreshing: Promise<Game[]> | null = null;
let memoryCache: { savedAt: number; games: Game[] } | null = null;
let cacheGeneration = 0;
let databasePromise: Promise<IDBDatabase | null> | null = null;

function database(): Promise<IDBDatabase | null> {
  if (!('indexedDB' in window)) return Promise.resolve(null);
  if (!databasePromise) {
    databasePromise = new Promise(resolve => {
      const request = window.indexedDB.open(CACHE_DB, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(CACHE_STORE)) {
          request.result.createObjectStore(CACHE_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    });
  }
  return databasePromise;
}

async function readCatalogCache(): Promise<{ savedAt: number; games: Game[] } | null> {
  try {
    const db = await database();
    if (!db) return null;
    return await new Promise(resolve => {
      const request = db
        .transaction(CACHE_STORE, 'readonly')
        .objectStore(CACHE_STORE)
        .get(CACHE_KEY);
      request.onsuccess = () => {
        const value = request.result as
          { savedAt?: number; games?: Game[]; sealed?: string } | undefined;
        let cached: Game[] | undefined = Array.isArray(value?.games) ? value.games : undefined;
        if (!cached && typeof value?.sealed === 'string') {
          try {
            const parsed = JSON.parse(openSealed(value.sealed) || 'null') as unknown;
            if (Array.isArray(parsed)) cached = parsed as Game[];
          } catch {}
        }
        const games = Array.isArray(cached)
          ? cached.filter(
              game =>
                typeof game?.name === 'string' &&
                typeof game.url === 'string' &&
                typeof game.icon === 'string',
            )
          : [];
        resolve(
          value && games.length && Date.now() - Number(value.savedAt) < CACHE_MAX_AGE
            ? { savedAt: Number(value.savedAt), games }
            : null,
        );
      };
      request.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function writeCatalogCache(games: Game[]): Promise<void> {
  try {
    const db = await database();
    if (!db) return;
    await new Promise<void>(resolve => {
      const transaction = db.transaction(CACHE_STORE, 'readwrite');
      transaction.objectStore(CACHE_STORE).put(
        {
          savedAt: Date.now(),
          sealed: sealText(
            JSON.stringify(
              games.map(({ name, url, icon, source }) => ({ name, url, icon, source })),
            ),
          ),
        },
        CACHE_KEY,
      );
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => resolve();
      transaction.onabort = () => resolve();
    });
  } catch {}
}

function refreshCatalog(previous: Game[] = []): Promise<Game[]> {
  if (refreshing) return refreshing;
  const generation = cacheGeneration;
  let current: Promise<Game[]>;
  const task = (async () => {
    const transport = await withTimeout(
      wrapper.getTransport(),
      REQUEST_TIMEOUT,
      'Provider request timed out',
    );
    const providers = [
      { id: 'gn-math', load: () => gnMath(transport) },
      { id: 'truffled', load: () => truffled(transport) },
      { id: 'selenite', load: () => selenite(transport) },
      { id: 'velara', load: () => velara(transport) },
      { id: 'dogeub', load: () => dogeUb(transport) },
    ];
    const results = await Promise.allSettled(
      providers.map(async provider => withSource(provider.id, await provider.load())),
    );
    if (generation !== cacheGeneration) return [];
    const partial = results.some(
      result => result.status !== 'fulfilled' || result.value.length === 0,
    );
    const imported = results.flatMap(result => {
      if (result.status === 'fulfilled' && result.value.length > 0) return result.value;
      return [];
    });
    const fresh = uniqueGames(imported);
    const games =
      !fresh.length && partial
        ? uniqueGames(previous)
        : previous.length && partial
          ? uniqueGames([...fresh, ...previous])
          : fresh;
    if (games.length) {
      memoryCache = { savedAt: Date.now(), games };
      await writeCatalogCache(games);
    }
    if (generation !== cacheGeneration) return [];
    window.dispatchEvent(new CustomEvent('space-games-updated', { detail: games }));
    return games;
  })();
  current = task.finally(() => {
    if (refreshing === current) refreshing = null;
  });
  refreshing = current;
  return current;
}

export function loadSpaceGames(forceRefresh = false): Promise<Game[]> {
  if (forceRefresh) {
    const previous = memoryCache?.games ?? [];
    memoryCache = null;
    pending = null;
    return refreshCatalog(previous);
  }
  if (memoryCache) {
    if (Date.now() - memoryCache.savedAt >= REFRESH_AFTER) {
      void refreshCatalog(memoryCache.games).catch(() => {});
    }
    return Promise.resolve(memoryCache.games);
  }
  if (pending) return pending;

  let wrapped: Promise<Game[]>;
  const generation = cacheGeneration;
  const task = (async () => {
    const cached = await readCatalogCache();
    if (generation !== cacheGeneration) return [];
    if (cached) {
      memoryCache = cached;
      if (Date.now() - cached.savedAt >= REFRESH_AFTER) {
        void refreshCatalog(cached.games).catch(() => {});
      }
      return cached.games;
    }
    return refreshCatalog();
  })();
  wrapped = task.finally(() => {
    if (pending === wrapped) pending = null;
  });
  pending = wrapped;
  return wrapped;
}

export async function clearSpaceGameCache(): Promise<void> {
  cacheGeneration++;
  memoryCache = null;
  pending = null;
  const inFlight = refreshing;
  refreshing = null;
  if (inFlight) await inFlight.catch(() => {});
  memoryCache = null;
  pending = null;
  if (!('indexedDB' in window)) {
    databasePromise = null;
    return;
  }
  const db = await database();
  db?.close();
  databasePromise = null;
  await new Promise<void>(resolve => {
    const request = window.indexedDB.deleteDatabase(CACHE_DB);
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  });
}
