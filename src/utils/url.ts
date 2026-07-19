import ConfigAPI from './config/config';

export function isUrl(input: string): boolean {
  return /^https?:\/\//i.test(input.trim());
}

const DEFAULT_ENGINE = 'https://duckduckgo.com/?q=';

export async function resolve(input: string): Promise<string> {
  const engine = ((await ConfigAPI.get('engine')) as string) || DEFAULT_ENGINE;
  const value = input.trim();
  if (!value) return engine;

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

  return engine + encodeURIComponent(value);
}
