import localForage from 'localforage';
import { tryServer } from './ping';

function randomNumbers(length = 10): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += Math.floor(Math.random() * 10);
  }
  return out;
}

const defaults: Record<string, string> = {
  engine: 'https://search.brave.com/search?q=',
  wisp: `wss://${randomNumbers()}.nightwisp.me.cdn.cloudflare.net/wisp/`,
};

const DB_PREFIX = '_apoc_';
const DB_ALPHABET = 'kmnprstuvwxyz234';
function opaqueName(logical: string): string {
  const bytes = new TextEncoder().encode(logical);
  let num = 0n;
  for (const b of bytes) num = (num << 8n) | BigInt(b);
  const base = BigInt(DB_ALPHABET.length);
  let encoded = '';
  while (num > 0n) {
    encoded = DB_ALPHABET[Number(num % base)] + encoded;
    num /= base;
  }
  return DB_PREFIX + encoded;
}

const DB = opaqueName('LunarDB');

const store = localForage.createInstance({
  name: DB,
  storeName: opaqueName('Settings'),
});

const extensions = localForage.createInstance({
  name: DB,
  storeName: opaqueName('Extensions'),
});

const bookmarks = localForage.createInstance({
  name: DB,
  storeName: opaqueName('Bookmarks'),
});

const games = localForage.createInstance({
  name: DB,
  storeName: opaqueName('Games'),
});

const musicPlayer = localForage.createInstance({
  name: DB,
  storeName: opaqueName('MusicPlayer'),
  description: 'Music player state (queue, liked, playback settings)',
});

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
const MIGRATED_FLAG = 'lunar-music-db-migrated';

export async function migrateLegacyMusicDb(): Promise<void> {
  try {
    if (localStorage.getItem(MIGRATED_FLAG)) return;

    let exists = false;
    try {
      const dbs = await indexedDB.databases();
      exists = dbs.some(d => d.name === LEGACY_MUSIC_DB);
    } catch {
      exists = true;
    }
    if (!exists) {
      localStorage.setItem(MIGRATED_FLAG, '1');
      return;
    }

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

    await new Promise<void>((resolve, reject) => {
      const del = indexedDB.deleteDatabase(LEGACY_MUSIC_DB);
      del.onsuccess = () => resolve();
      del.onerror = () => resolve();
      del.onblocked = () => resolve();
    });

    localStorage.setItem(MIGRATED_FLAG, '1');
  } catch {}
}

let ready = false;

async function setup(): Promise<void> {
  if (ready) return;

  await extensions.ready();

  const isHttps = location.protocol === 'https:';
  const localWispUrl = `${isHttps ? 'wss' : 'ws'}://${location.host}/v1/socket/`;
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
    await localWisp(localWispUrl);
  } else if (
    typeof currentWisp === 'string' &&
    currentWisp.includes('.nightwisp.me.cdn.cloudflare.net/wisp/')
  ) {
    await localWisp(localWispUrl);
  }

  ready = true;
}

async function localWisp(local: string) {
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

  extensions,
  bookmarks,
  games,
};

export default configAPI;
