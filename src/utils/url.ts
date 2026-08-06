import ConfigAPI from './config/config';

export function isUrl(input: string): boolean {
  return /^https?:\/\//i.test(input.trim());
}

export const DEFAULT_ENGINE = 'https://search.brave.com/search?q=';
let cachedEngine: string | null = null;
export function resetEngineCache() {
  cachedEngine = null;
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
    if (url.hostname.includes('.')) return url.toString();
  } catch {}

  return cachedEngine + encodeURIComponent(value);
}
