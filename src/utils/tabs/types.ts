export type Tabs = {
  newTab: (url?: string) => void;
  init: () => void;
  getActiveId: () => number | null;
  setActiveId: (id: number | null) => void;
};

export type TabId = number;

export type UrlCallback = (id: TabId, url: string) => void;

export type InternalRoute = '/new' | '/ext' | '/gm' | '/music' | '/st';

export const INTERNAL_LABELS: Record<InternalRoute, string> = {
  '/new': 'New Tab',
  '/ext': 'Extensions',
  '/gm': 'Games',
  '/music': 'Music',
  '/st': 'Settings',
};

export const INTERNAL_PROTOS: Record<InternalRoute, string> = {
  '/new': 'lunar://new',
  '/ext': 'lunar://ext',
  '/gm': 'lunar://gm',
  '/music': 'lunar://music',
  '/st': 'lunar://st',
};

export const INTERNAL_ROUTES: readonly string[] = Object.keys(INTERNAL_LABELS);

// Real segment → aliased path. Keys stay bare (never match the slash-literal
// rewrite); values are rewritten at build time, so lookups work identically
// in dev (identity) and prod (aliases).
export const ROUTE_ALIAS: Record<string, string> = {
  new: '/new',
  ext: '/ext',
  gm: '/gm',
  music: '/music',
  i: '/i',
  st: '/st',
  browser: '/browser',
  calculator: '/calculator',
};

export function lunarForPath(path: string): string | null {
  const seg = path.replace(/^\//, '').split('/')[0].split('?')[0];
  if (!seg) return null;
  return (INTERNAL_PROTOS as Record<string, string>)[`/${seg}`] ?? null;
}
