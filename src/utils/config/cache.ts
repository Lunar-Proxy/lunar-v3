const cache = new Map<string, { data: any; ttl: number }>();
const inFlight = new Map<string, Promise<any>>();
const DEFAULT_TTL = 300_000;

export function cacheGet(key: string): any | undefined {
  const entry = cache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.ttl) {
    cache.delete(key);
    return undefined;
  }
  return entry.data;
}

export function cacheSet(key: string, data: any, ttl = DEFAULT_TTL): void {
  cache.set(key, { data, ttl: Date.now() + ttl });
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
