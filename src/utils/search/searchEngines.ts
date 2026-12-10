import { readSetting } from '../ui/settingsPrefs';
import { appUrl } from '../build';

export interface SearchEngine {
  name: string;
  url: string;
  domain: string;
}

export const SEARCH_ENGINES: SearchEngine[] = [
  { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=', domain: 'duckduckgo.com' },
  { name: 'Brave', url: 'https://search.brave.com/search?q=', domain: 'search.brave.com' },
  { name: 'Google', url: 'https://www.google.com/search?q=', domain: 'google.com' },
  { name: 'Bing', url: 'https://www.bing.com/search?q=', domain: 'bing.com' },
  { name: 'Yahoo', url: 'https://search.yahoo.com/search?p=', domain: 'search.yahoo.com' },
  { name: 'Ecosia', url: 'https://www.ecosia.org/search?q=', domain: 'ecosia.org' },
  { name: 'Startpage', url: 'https://www.startpage.com/sp/search?query=', domain: 'startpage.com' },
  { name: 'Kagi', url: 'https://kagi.com/search?q=', domain: 'kagi.com' },
  { name: 'Mojeek', url: 'https://www.mojeek.com/search?q=', domain: 'mojeek.com' },
  { name: 'Qwant', url: 'https://www.qwant.com/?q=', domain: 'qwant.com' },
  { name: 'Yandex', url: 'https://yandex.com/search/?text=', domain: 'yandex.com' },
];

export function customSearchEngines(): SearchEngine[] {
  const stored = readSetting<Array<{ name?: unknown; url?: unknown }>>('customSearchEngines', []);
  if (!Array.isArray(stored)) return [];
  return stored.flatMap(engine => {
    if (typeof engine.name !== 'string' || !engine.name.trim() || typeof engine.url !== 'string')
      return [];
    try {
      const parsed = new URL(engine.url.replaceAll('{query}', 'search'));
      if (!['http:', 'https:'].includes(parsed.protocol)) return [];
      const domain = parsed.hostname;
      return [{ name: engine.name.trim(), url: engine.url, domain }];
    } catch {
      return [];
    }
  });
}

export function engineForUrl(url: string): SearchEngine {
  const builtin = SEARCH_ENGINES.find(engine => engine.url === url);
  if (builtin) return builtin;
  return customSearchEngines().find(engine => engine.url === url) ?? SEARCH_ENGINES[0];
}

const ENGINE_ICONS: Record<string, string> = {
  Brave: '/icons/search-engines/brave.png',
  Google: '/icons/search-engines/google.png',
  DuckDuckGo: '/icons/search-engines/duckduckgo.png',
  Bing: '/icons/search-engines/bing.png',
  Yahoo: '/icons/search-engines/yahoo.png',
  Ecosia: '/icons/search-engines/ecosia.png',
  Startpage: '/icons/search-engines/startpage.png',
  Kagi: '/icons/search-engines/kagi.png',
  Mojeek: '/icons/search-engines/mojeek.png',
  Qwant: '/icons/search-engines/qwant.png',
  Yandex: '/icons/search-engines/yandex.png',
};

export function engineIconUrl(engine: SearchEngine): string {
  return appUrl(ENGINE_ICONS[engine.name] ?? '');
}
