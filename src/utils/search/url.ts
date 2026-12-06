import ConfigAPI from '../config/config';

export function isUrl(input: string): boolean {
  return /^https?:\/\//i.test(input.trim());
}

export const DEFAULT_ENGINE = 'https://search.brave.com/search?q=';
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

  if (isUrl(value)) {
    try {
      return new URL(value).toString();
    } catch {
      return value;
    }
  }

  try {
    const url = new URL(`https://${value}`);
    const host = url.hostname;
    const plausible =
      host.includes('.') &&
      /(?:^|\.)[a-z]{2,}$/i.test(host) &&
      !/^\d+(?:\.\d+)*$/.test(host) &&
      !value.includes(' ');
    if (plausible) return url.toString();
  } catch {}

  return searchUrl(cachedEngine, value);
}
