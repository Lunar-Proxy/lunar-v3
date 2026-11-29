import localForage from 'localforage';
import '../ui/fontsub';

function lunarWispPath(): string {
  if (typeof __LUNAR_WISP_PATH__ === 'string' && __LUNAR_WISP_PATH__.startsWith('/')) {
    return __LUNAR_WISP_PATH__;
  }
  throw new Error('Wisp path is missing from the build configuration');
}

export function localWispUrl(host = location.host): string {
  const isHttps = location.protocol === 'https:';
  return `${isHttps ? 'wss' : 'ws'}://${host}${lunarWispPath()}`;
}

const defaults: Record<string, string> = {
  engine: 'https://search.brave.com/search?q=',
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

async function migrateLegacyIdb(): Promise<void> {
  try {
    const pairs: Array<[string, LocalForage]> = [
      ['Settings', store],
      ['Extensions', extensions],
      ['Bookmarks', bookmarks],
      ['Games', games],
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

let setupPromise: Promise<void> | null = null;

async function setup(): Promise<void> {
  if (!setupPromise) {
    setupPromise = (async () => {
      await migrateLegacyIdb();
      try {
        localStorage.removeItem('_idb1');
      } catch {}
      await extensions.ready();

      for (const [key, value] of Object.entries(defaults)) {
        const current = await store.getItem(key);
        if (current == null) await store.setItem(key, value);
      }
      if ((await store.getItem('transportDefaultMigrated')) == null) {
        const transport = await store.getItem('transport');
        if (transport == null || transport === 'epoxy') await store.setItem('transport', 'libcurl');
        await store.setItem('transportDefaultMigrated', true);
      }
    })().catch(error => {
      setupPromise = null;
      throw error;
    });
  }
  await setupPromise;
}

const configAPI: ConfigAPI = {
  async get(key: string): Promise<unknown> {
    await setup();
    if (key === 'wisp') return (await store.getItem('wisp')) ?? localWispUrl();
    return store.getItem(key);
  },

  async set(key: string, value: unknown): Promise<unknown> {
    await setup();
    return store.setItem(key, value);
  },

  async init(): Promise<void> {
    await setup();
  },

  store,
  extensions,
  bookmarks,
  games,
};

export default configAPI;
