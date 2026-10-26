import type { APIRoute } from 'astro';
import { cacheGet, cacheSet } from '../../../utils/config/cache';

const LIMIT = 6;
const CACHE_TTL = 60_000;
const MIN_QUERY_LENGTH = 2;
const inFlight = new Map<string, Promise<string[]>>();

const json = (suggestions: string[]) =>
  new Response(JSON.stringify({ suggestions }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, max-age=60',
    },
  });

function normalizeSuggestions(data: unknown): string[] {
  if (!Array.isArray(data)) return [];
  if (data.length >= 2 && typeof data[0] === 'string' && Array.isArray(data[1])) {
    return data[1]
      .filter((item: unknown): item is string => typeof item === 'string')
      .slice(0, LIMIT);
  }
  return data
    .map((item: any) => (typeof item?.phrase === 'string' ? item.phrase : null))
    .filter((item): item is string => typeof item === 'string')
    .slice(0, LIMIT);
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

export const POST: APIRoute = async ({ request }) => {
  let q = '';

  try {
    const body = await request.json();
    q = String(body?.q || '')
      .trim()
      .slice(0, 200);
  } catch {
    q = '';
  }

  const key = q.toLowerCase();
  if (key.length < MIN_QUERY_LENGTH) return json([]);

  const cacheKey = `search:suggest:${key}`;
  const cached = cacheGet(cacheKey);
  if (Array.isArray(cached)) {
    return json(cached.filter((item): item is string => typeof item === 'string').slice(0, LIMIT));
  }

  try {
    let pending = inFlight.get(cacheKey);
    if (!pending) {
      pending = loadSuggestions(q).finally(() => {
        inFlight.delete(cacheKey);
      });
      inFlight.set(cacheKey, pending);
    }

    const suggestions = await pending;
    cacheSet(cacheKey, suggestions, CACHE_TTL);
    return json(suggestions);
  } catch {
    return json([]);
  }
};
