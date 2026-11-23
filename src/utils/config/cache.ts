const cache = new Map<string, { data: unknown; expiresAt: number }>();
const inFlight = new Map<string, Promise<unknown>>();
const DEFAULT_TTL = 300_000;
const MAX_CACHE_ENTRIES = 512;

export function cacheGet<T = unknown>(key: string): T | undefined {
  const entry = cache.get(key);
  if (!entry) return undefined;
  if (Date.now() >= entry.expiresAt) {
    cache.delete(key);
    return undefined;
  }
  cache.delete(key);
  cache.set(key, entry);
  return entry.data as T;
}

export function cacheSet<T>(key: string, data: T, ttl = DEFAULT_TTL): void {
  cache.delete(key);
  cache.set(key, { data, expiresAt: Date.now() + Math.max(0, ttl) });
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value as string | undefined;
    if (!oldest) break;
    cache.delete(oldest);
  }
}

export function cacheWrap<T>(key: string, fn: () => Promise<T> | T, ttl = DEFAULT_TTL): Promise<T> {
  const existing = cacheGet<T>(key);
  if (existing !== undefined) return Promise.resolve(existing);

  const pending = inFlight.get(key) as Promise<T> | undefined;
  if (pending) return pending;

  const next = Promise.resolve()
    .then(fn)
    .then(result => {
      cacheSet(key, result, ttl);
      inFlight.delete(key);
      return result;
    })
    .catch(error => {
      inFlight.delete(key);
      throw error;
    });

  inFlight.set(key, next);
  return next;
}
