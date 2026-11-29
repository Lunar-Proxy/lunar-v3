export type ScramjetCookie = {
  domain?: string;
  hostOnly?: boolean;
};

export function parseSiteOrigin(value: string): URL {
  const url = new URL(value.trim());
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Enter an HTTP or HTTPS website address.');
  }
  return url;
}

export function matchesScramjetStorageKey(key: string, host: string): boolean {
  return key.startsWith(`${host}@`);
}

export function matchesScramjetDatabase(name: string, origin: string): boolean {
  return name.startsWith(`${origin}@`);
}

function cookieAppliesToHost(cookie: ScramjetCookie, hostname: string): boolean {
  if (!cookie.domain) return false;
  const domain = cookie.domain.replace(/^\./, '').toLowerCase();
  const host = hostname.toLowerCase();
  if (cookie.hostOnly) return host === domain;
  return host === domain || host.endsWith(`.${domain}`);
}

export function removeSiteCookies(
  serialized: string,
  hostname: string,
): {
  serialized: string;
  removed: number;
} {
  const cookies: Record<string, ScramjetCookie> = JSON.parse(serialized);
  const remaining: Record<string, ScramjetCookie> = {};
  let removed = 0;

  for (const [key, cookie] of Object.entries(cookies)) {
    if (cookieAppliesToHost(cookie, hostname)) removed++;
    else remaining[key] = cookie;
  }

  return { serialized: JSON.stringify(remaining), removed };
}
