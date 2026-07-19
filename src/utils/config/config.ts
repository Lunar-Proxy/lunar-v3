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

const store = localForage.createInstance({
  name: 'LunarDB',
  storeName: 'Settings',
});

const extensions = localForage.createInstance({
  name: 'LunarDB',
  storeName: 'Extensions',
});

const bookmarks = localForage.createInstance({
  name: 'LunarDB',
  storeName: 'Bookmarks',
});

const games = localForage.createInstance({
  name: 'LunarDB',
  storeName: 'Games',
});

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
