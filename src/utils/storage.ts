import localForage from 'localforage';

const DB_NAME = '_l7n2v9k4';
const STORE_NAME = '_p4f';
const SETTINGS_PREFIX = 'prefs.';
const LEGACY_SETTINGS_PREFIX = 'lunar.settings.';

function legacyKeyFor(key: string): string | null {
  return key.startsWith(SETTINGS_PREFIX)
    ? LEGACY_SETTINGS_PREFIX + key.slice(SETTINGS_PREFIX.length)
    : null;
}

const store = localForage.createInstance({ name: DB_NAME, storeName: STORE_NAME });
const cache = new Map<string, string | null>();
let hydration: Promise<void> | null = null;

const isLegacyKey = (key: string): boolean =>
  key.startsWith('lunar.settings.') || key === 'rec' || key === 'gfavs';

async function migrateLegacy(): Promise<void> {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (!key || !isLegacyKey(key)) continue;
      const raw = localStorage.getItem(key);
      if (raw != null && (await store.getItem(key)) == null) await store.setItem(key, raw);
      localStorage.removeItem(key);
    }
  } catch {}
}

export function storageReady(): Promise<void> {
  hydration ??= (async () => {
    await migrateLegacy();
    try {
      const keys = await store.keys();
      const entries = await Promise.all(
        keys.map(async key => [key, await store.getItem<string>(key)] as const),
      );
      for (const [key, raw] of entries) {
        if (!cache.has(key)) cache.set(key, raw);
      }
    } catch {}
  })().catch(() => {});
  return hydration;
}

export function readStored<T>(key: string, fallback: T): T {
  let raw = cache.get(key);
  if (raw === undefined) {
    const legacy = legacyKeyFor(key);
    if (legacy !== null) {
      const legacyRaw = cache.get(legacy);
      if (legacyRaw !== undefined) {
        cache.set(key, legacyRaw);
        void store.setItem(key, legacyRaw).catch(() => {});
        void store.removeItem(legacy).catch(() => {});
        raw = legacyRaw;
      }
    }
  }
  if (raw === undefined) {
    void storageReady();
    return fallback;
  }
  if (raw == null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeStored<T>(key: string, value: T): void {
  let raw: string;
  try {
    raw = JSON.stringify(value) ?? 'null';
  } catch {
    return;
  }
  cache.set(key, raw);
  void store.setItem(key, raw).catch(() => {});
}

export async function removeStored(key: string): Promise<void> {
  await storageReady();
  cache.delete(key);
  await store.removeItem(key).catch(() => {});
}

export function forgetStored(key: string): void {
  cache.delete(key);
}

export async function clearStored(): Promise<void> {
  cache.clear();
  await store.clear().catch(() => {});
}

export async function exportStored(): Promise<Record<string, string>> {
  await storageReady();
  const output: Record<string, string> = {};
  for (const [key, raw] of cache) if (raw != null) output[key] = raw;
  return output;
}

export async function importStored(entries: Record<string, unknown>): Promise<void> {
  await storageReady();
  for (const [key, value] of Object.entries(entries)) {
    const raw = typeof value === 'string' ? value : (JSON.stringify(value) ?? 'null');
    cache.set(key, raw);
    await store.setItem(key, raw);
  }
}
