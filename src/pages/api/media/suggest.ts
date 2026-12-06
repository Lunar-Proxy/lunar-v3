import type { APIRoute } from 'astro';
import { cacheWrap } from '../../../utils/config/cache';

const LIMIT = 6;
const CACHE_TTL = 60_000;
const MIN_QUERY_LENGTH = 2;
const MAX_BODY_BYTES = 4 * 1024;
const RATE_WINDOW_MS = 10_000;
const RATE_LIMIT = 30;
const buckets = new Map<string, { count: number; resetAt: number }>();

function rateLimited(key: string, now = Date.now()): boolean {
  const bucket = buckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    if (buckets.size > 2048) {
      for (const [name, entry] of buckets) {
        if (now >= entry.resetAt) buckets.delete(name);
      }
      while (buckets.size > 2048) {
        const oldest = buckets.keys().next().value as string | undefined;
        if (!oldest) break;
        buckets.delete(oldest);
      }
    }
    return false;
  }
  bucket.count++;
  return bucket.count > RATE_LIMIT;
}
const headers = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'private, max-age=60',
};
const json = (suggestions: string[]) =>
  new Response(JSON.stringify({ suggestions }), { status: 200, headers });

function normalizeSuggestions(data: unknown): string[] {
  if (!Array.isArray(data)) return [];
  const list =
    data.length >= 2 && typeof data[0] === 'string' && Array.isArray(data[1])
      ? data[1]
      : data.map((item: any) => item?.phrase);
  return list.filter((item: unknown): item is string => typeof item === 'string').slice(0, LIMIT);
}

async function loadSuggestions(q: string): Promise<string[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const upstream = await fetch(
      `https://duckduckgo.com/ac/?q=${encodeURIComponent(q)}&type=list`,
      { signal: controller.signal },
    );
    if (!upstream.ok) return [];
    const data = await upstream.json();
    return normalizeSuggestions(data);
  } finally {
    clearTimeout(timeout);
  }
}

export const POST: APIRoute = async ({ request, clientAddress }) => {
  if (rateLimited(clientAddress)) {
    return new Response(JSON.stringify({ suggestions: [] }), {
      status: 429,
      headers: { ...headers, 'Retry-After': '10' },
    });
  }

  let q = '';

  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return json([]);
    const body = JSON.parse(raw);
    q = String(body?.q || '')
      .trim()
      .slice(0, 200);
  } catch {
    q = '';
  }

  const key = q.toLowerCase();
  if (key.length < MIN_QUERY_LENGTH) return json([]);

  try {
    const suggestions = await cacheWrap(
      `search:suggest:${key}`,
      () => loadSuggestions(q),
      CACHE_TTL,
    );
    return json(suggestions);
  } catch {
    return json([]);
  }
};
