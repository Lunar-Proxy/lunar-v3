import localForage from 'localforage';
import { tryServer } from './ping';
import '../fontsub.js';

function randomNumbers(length = 10): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += Math.floor(Math.random() * 10);
  }
  return out;
}

const FALLBACK_WISP_PATH = '/v1/socket/';

function lunarWispPath(): string {
  try {
    if (typeof __LUNAR_WISP_PATH__ === 'string' && __LUNAR_WISP_PATH__.startsWith('/')) {
      return __LUNAR_WISP_PATH__;
    }
  } catch {}
  return FALLBACK_WISP_PATH;
}

export function localWispUrl(host = location.host): string {
  const isHttps = location.protocol === 'https:';
  return `${isHttps ? 'wss' : 'ws'}://${host}${lunarWispPath()}`;
}

const defaults: Record<string, string> = {
  engine: 'https://search.brave.com/search?q=',
  wisp: `wss://${randomNumbers()}.nightwisp.me.cdn.cloudflare.net/wisp/`,
};

const DB_NAME = '_l7n2v9k4';
const LEGACY_DB_NAME = 'LunarDB';

const store = localForage.createInstance({
  name: DB_NAME,
  storeName: '_s3t',
});

const extensions = localForage.createInstance({
  name: DB_NAME,
  storeName: '_3xt',
});

const bookmarks = localForage.createInstance({
  name: DB_NAME,
  storeName: '_bkm',
});

const games = localForage.createInstance({
  name: DB_NAME,
  storeName: '_gm3',
});

const musicPlayer = localForage.createInstance({
  name: DB_NAME,
  storeName: '_mzc',
  description: 'Music player state (queue, liked, playback settings)',
});

async function migrateLegacyIdb(): Promise<void> {
  try {
    const pairs: Array<[string, LocalForage]> = [
      ['Settings', store],
      ['Extensions', extensions],
      ['Bookmarks', bookmarks],
      ['Games', games],
      ['MusicPlayer', musicPlayer],
    ];
    for (const [legacyStore, target] of pairs) {
      try {
        const legacy = localForage.createInstance({ name: LEGACY_DB_NAME, storeName: legacyStore });
        const keys = await legacy.keys();
        if (!keys.length) continue;
        const existing = new Set(await target.keys());
        for (const key of keys) {
          if (existing.has(key)) continue;
          const value = await legacy.getItem(key);
          if (value !== null && value !== undefined) await target.setItem(key, value);
        }
      } catch {}
    }
    try {
      await new Promise<void>(resolve => {
        const del = indexedDB.deleteDatabase(LEGACY_DB_NAME);
        del.onsuccess = () => resolve();
        del.onerror = () => resolve();
        del.onblocked = () => resolve();
      });
    } catch {}
  } catch {}
}

export async function dbGet<T>(key: string): Promise<T | undefined> {
  const val = await musicPlayer.getItem<T>(key);
  return val === null ? undefined : val;
}

export async function dbSet(key: string, val: any): Promise<void> {
  await musicPlayer.setItem(key, val);
}

export async function dbDel(key: string): Promise<void> {
  await musicPlayer.removeItem(key);
}

export async function dbEntries(): Promise<Record<string, any>> {
  const out: Record<string, any> = {};
  const keys = await musicPlayer.keys();
  for (const key of keys) {
    out[key] = await musicPlayer.getItem(key);
  }
  return out;
}

export async function dbReplace(entries: Record<string, any>): Promise<void> {
  const current = await musicPlayer.keys();
  for (const key of current) {
    if (!(key in entries)) await musicPlayer.removeItem(key);
  }
  for (const [key, value] of Object.entries(entries)) {
    await musicPlayer.setItem(key, value);
  }
}

const LEGACY_MUSIC_DB = 'music-player';
const LEGACY_MUSIC_STORE = 'state';

export async function migrateLegacyMusicDb(): Promise<void> {
  try {
    let exists = false;
    try {
      const dbs = await indexedDB.databases();
      exists = dbs.some(d => d.name === LEGACY_MUSIC_DB);
    } catch {
      exists = true;
    }
    if (!exists) return;

    const legacy: Record<string, any> = {};
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open(LEGACY_MUSIC_DB, 1);
      req.onerror = () => reject(req.error);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(LEGACY_MUSIC_STORE)) {
          db.createObjectStore(LEGACY_MUSIC_STORE);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(LEGACY_MUSIC_STORE)) {
          db.close();
          resolve();
          return;
        }
        const tx = db.transaction(LEGACY_MUSIC_STORE, 'readonly');
        const os = tx.objectStore(LEGACY_MUSIC_STORE);
        const getKeys = os.getAllKeys();
        getKeys.onerror = () => {
          db.close();
          resolve();
        };
        getKeys.onsuccess = () => {
          const keys = (getKeys.result || []) as IDBValidKey[];
          let pending = keys.length;
          if (!pending) {
            db.close();
            resolve();
            return;
          }
          keys.forEach(key => {
            const get = os.get(key);
            get.onsuccess = () => {
              legacy[String(key)] = get.result;
              pending--;
              if (!pending) {
                db.close();
                resolve();
              }
            };
            get.onerror = () => {
              pending--;
              if (!pending) {
                db.close();
                resolve();
              }
            };
          });
        };
      };
    });

    const keys = Object.keys(legacy);
    if (keys.length) {
      const existing = new Set(await musicPlayer.keys());
      for (const key of keys) {
        if (!existing.has(key)) {
          await musicPlayer.setItem(key, legacy[key]);
        }
      }
    }

    await new Promise<void>(resolve => {
      const del = indexedDB.deleteDatabase(LEGACY_MUSIC_DB);
      del.onsuccess = () => resolve();
      del.onerror = () => resolve();
      del.onblocked = () => resolve();
    });
  } catch {}
}

let ready = false;

async function setup(): Promise<void> {
  if (ready) return;

  await migrateLegacyIdb();
  try {
    localStorage.removeItem('lunar-music-db-migrated');
    localStorage.removeItem('lunar-idb-migrated');
  } catch {}
  await extensions.ready();

  const localWisp = localWispUrl();
  const currentWisp = await store.getItem('wisp');

  for (const [key, value] of Object.entries(defaults)) {
    if (key === 'wisp') continue;
    const current = await store.getItem(key);
    if (current == null) {
      await store.setItem(key, value);
    }
  }

  if (currentWisp == null) {
    await store.setItem('wisp', defaults.wisp);
    await tryLocalWisp(localWisp);
  } else if (
    typeof currentWisp === 'string' &&
    currentWisp.includes('.nightwisp.me.cdn.cloudflare.net/wisp/')
  ) {
    await tryLocalWisp(localWisp);
  } else if (typeof currentWisp === 'string') {
    try {
      const stored = new URL(currentWisp);
      if (stored.host === location.host && stored.pathname === FALLBACK_WISP_PATH && localWisp !== currentWisp) {
        await tryLocalWisp(localWisp);
      }
    } catch {}
  }

  ready = true;
}

async function tryLocalWisp(local: string) {
  const ping = await tryServer(local);
  if (typeof ping === 'number') {
    await store.setItem('wisp', local);
  }
}

const configAPI: ConfigAPI = {
  async get(key: string): Promise<unknown> {
    await setup();
    return store.getItem(key);
  },

  async set(key: string, value: unknown): Promise<unknown> {
    await setup();
    return store.setItem(key, value);
  },

  async init(): Promise<void> {
    ready = false;
    await setup();
  },

  store,
  extensions,
  bookmarks,
  games,
};

export default configAPI;
