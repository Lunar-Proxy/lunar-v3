import ConfigAPI from '../config/config';

export function isUrl(input: string): boolean {
  return /^https?:\/\//i.test(input.trim());
}

export function looksLikeUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (isUrl(trimmed)) {
    try {
      return new URL(trimmed).toString();
    } catch {
      return trimmed;
    }
  }
  try {
    const url = new URL(`https://${trimmed}`);
    const host = url.hostname;
    const plausible =
      host.includes('.') &&
      /(?:^|\.)[a-z]{2,}$/i.test(host) &&
      !/^\d+(?:\.\d+)*$/.test(host) &&
      !trimmed.includes(' ');
    if (plausible) return url.toString();
  } catch {}
  return null;
}

export const DEFAULT_ENGINE = 'https://duckduckgo.com/?q=';
let cachedEngine: string | null = null;
export function resetEngineCache() {
  cachedEngine = null;
}

export function searchUrl(engine: string, query: string): string {
  const encoded = encodeURIComponent(query);
  return engine.includes('{query}') ? engine.replaceAll('{query}', encoded) : engine + encoded;
}

export async function resolve(input: string): Promise<string> {
  if (!cachedEngine) {
    cachedEngine = ((await ConfigAPI.get('engine')) as string) || DEFAULT_ENGINE;
  }
  const value = input.trim();
  if (!value) return cachedEngine;

  return looksLikeUrl(value) ?? searchUrl(cachedEngine, value);
}
