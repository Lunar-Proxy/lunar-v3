export type Tabs = {
  newTab: (url?: string) => void;
  init: () => void;
  getActiveId: () => number | null;
  setActiveId: (id: number | null) => void;
};

export type TabId = number;

export type UrlCallback = (id: TabId, url: string) => void;

export type InternalRoute =
  | '/new'
  | '/ext'
  | '/gm'
  | '/music'
  | '/st';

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
