export type Tabs = {
  newTab: (url?: string) => void;
  init: () => void;
  getActiveId: () => number | null;
  setActiveId: (id: number | null) => void;
};

export type TabId = number;

export type UrlCallback = (id: TabId, url: string) => void;

export type InternalRoute = '/new' | '/games';

export const INTERNAL_LABELS: Record<InternalRoute, string> = {
  '/new': 'New Tab',
  '/games': 'Games',
};

export const INTERNAL_PROTOS: Record<InternalRoute, string> = {
  '/new': '/new',
  '/games': 'lunar://g4m',
};

export const INTERNAL_ROUTES: readonly string[] = Object.keys(INTERNAL_LABELS);

export const ROUTE_ALIAS: Record<string, string> = {
  new: '/new',
  g4m: '/games',
  browser: '/browser',
};

export function internalForPath(path: string): string | null {
  const seg = path.replace(/^\//, '').split('/')[0].split('?')[0];
  if (!seg) return null;
  return (INTERNAL_PROTOS as Record<string, string>)[`/${seg}`] ?? null;
}
