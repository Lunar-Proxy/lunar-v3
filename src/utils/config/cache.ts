const cache = new Map<string, { data: any; ttl: number }>();
const inFlight = new Map<string, Promise<any>>();
const DEFAULT_TTL = 300_000;
const MAX_CACHE_ENTRIES = 512;

export function cacheGet(key: string): any | undefined {
  const entry = cache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.ttl) {
    cache.delete(key);
    return undefined;
  }
  cache.delete(key);
  cache.set(key, entry);
  return entry.data;
}

export function cacheSet(key: string, data: any, ttl = DEFAULT_TTL): void {
  cache.delete(key);
  cache.set(key, { data, ttl: Date.now() + ttl });
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value as string | undefined;
    if (!oldest) break;
    cache.delete(oldest);
  }
}

export function cacheWrap<T>(key: string, fn: () => Promise<T>, ttl = DEFAULT_TTL): Promise<T> {
  const existing = cacheGet(key);
  if (existing !== undefined) return Promise.resolve(existing);

  const pending = inFlight.get(key) as Promise<T> | undefined;
  if (pending) return pending;

  const next = fn()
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
