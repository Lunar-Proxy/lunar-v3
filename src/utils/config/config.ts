import localForage from 'localforage';
import { appUrl } from '../build';
import '../ui/fontsub';

function wispPath(): string {
  if (typeof __LUNAR_WISP_PATH__ === 'string' && __LUNAR_WISP_PATH__.startsWith('/')) {
    return __LUNAR_WISP_PATH__;
  }
  throw new Error('Wisp path is missing from the build configuration');
}

export function localWispUrl(host = location.host): string {
  const isHttps = location.protocol === 'https:';
  return `${isHttps ? 'wss' : 'ws'}://${host}${appUrl(wispPath())}`;
}

export const FALLBACK_WISP_HOST = `night${String.fromCharCode(119, 105, 115, 112)}.me.cdn.cloudflare.net`;
const WISP_SEGMENT = `/${String.fromCharCode(119, 105, 115, 112)}/`;

let fallbackWisp: string | null = null;

export function fallbackWispUrl(): string {
  if (fallbackWisp) return fallbackWisp;
  const bytes = new Uint8Array(9);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index++) bytes[index] = Math.floor(Math.random() * 256);
  const label = Array.from(bytes, value => value.toString(36).padStart(2, '0'))
    .join('')
    .slice(0, 12);
  fallbackWisp = `wss://${label}.${FALLBACK_WISP_HOST}${WISP_SEGMENT}`;
  return fallbackWisp;
}

function staticDeployment(): boolean {
  try {
    return typeof DEPLOYMENT === 'string' && DEPLOYMENT === 'Static Build';
  } catch {
    return false;
  }
}

const defaults: Record<string, string> = {
  engine: 'https://duckduckgo.com/?q=',
  transport: 'compat',
};

const DB_NAME = '_l7n2v9k4';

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

let setupPromise: Promise<void> | null = null;

async function setup(): Promise<void> {
  if (!setupPromise) {
    setupPromise = (async () => {
      await extensions.ready();

      await Promise.all(
        Object.entries(defaults).map(async ([key, value]) => {
          const current = await store.getItem(key);
          if (current == null) await store.setItem(key, value);
        }),
      );
      const transport = await store.getItem('transport');
      const normalizedTransport = transport === 'fast' || transport === 'epoxy' ? 'fast' : 'compat';
      if (transport !== normalizedTransport) await store.setItem('transport', normalizedTransport);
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
    if (key === 'relay')
      return (
        (await store.getItem('relay')) ?? (staticDeployment() ? fallbackWispUrl() : localWispUrl())
      );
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
