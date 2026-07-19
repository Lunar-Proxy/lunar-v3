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
  | '/math'
  | '/music'
  | '/i'
  | '/st';

export const INTERNAL_LABELS: Record<InternalRoute, string> = {
  '/new': 'New Tab',
  '/ext': 'Extensions',
  '/math': 'Math',
  '/music': 'Music',
  '/i': 'AI',
  '/st': 'Settings',
};

export const INTERNAL_PROTOS: Record<InternalRoute, string> = {
  '/new': 'lunar://new',
  '/ext': 'lunar://ext',
  '/math': 'lunar://gm',
  '/music': 'lunar://music',
  '/i': 'lunar://i',
  '/st': 'lunar://st',
};

export const INTERNAL_ROUTES: readonly string[] = Object.keys(INTERNAL_LABELS);
