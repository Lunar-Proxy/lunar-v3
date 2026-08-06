export async function coverDataUrl(url: string, signal?: AbortSignal): Promise<string> {
  if (!url || url.startsWith('data:')) return url;
  try {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 1500);
    const combined = signal ? signalAbort(signal, ac) : ac;
    const res = await fetch(url, {
      signal: combined.signal,
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    clearTimeout(timer);
    if (!res.ok) return '';
    const buf = await res.arrayBuffer();
    const type = res.headers.get('content-type') || 'image/jpeg';
    const base64 = Buffer.from(buf).toString('base64');
    return `data:${type};base64,${base64}`;
  } catch {
    return '';
  }
}

function signalAbort(ext: AbortSignal, ac: AbortController): AbortController {
  ext.addEventListener('abort', () => ac.abort(), { once: true });
  return ac;
}

async function fetchWithLimit(
  urls: string[],
  signal: AbortSignal | undefined,
  limit = 20,
): Promise<string[]> {
  const results: string[] = [];
  for (let i = 0; i < urls.length; i += limit) {
    const batch = await Promise.all(urls.slice(i, i + limit).map(u => coverDataUrl(u, signal)));
    results.push(...batch);
  }
  return results;
}

export async function fetchCovers(urls: string[], signal?: AbortSignal): Promise<string[]> {
  return fetchWithLimit(urls, signal, 20);
}
