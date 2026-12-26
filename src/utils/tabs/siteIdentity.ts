import { readSetting, writeSetting } from '../ui/settingsPrefs';

export type SiteIdentity = { title?: string; favicon?: string };
type SiteIdentityMap = Record<string, SiteIdentity>;

function siteHost(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.host : null;
  } catch {
    return null;
  }
}

export function siteIdentityFor(url: string): SiteIdentity {
  const host = siteHost(url);
  if (!host) return {};
  return readSetting<SiteIdentityMap>('siteIdentity', {})[host] ?? {};
}

export function saveSiteIdentity(url: string, identity: SiteIdentity): string {
  const host = siteHost(url);
  if (!host) throw new Error('Enter a valid HTTP or HTTPS website address.');
  const identities = readSetting<SiteIdentityMap>('siteIdentity', {});
  const title = identity.title?.trim() ?? '';
  let favicon = identity.favicon?.trim() ?? '';
  if (favicon) {
    const parsed = new URL(favicon);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Favicon must be an HTTP or HTTPS URL.');
    }
    favicon = parsed.href;
  }
  if (!title && !favicon) delete identities[host];
  else identities[host] = { title, favicon };
  writeSetting('siteIdentity', identities);
  return host;
}
