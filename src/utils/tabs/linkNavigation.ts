import { internalAppUrl } from '../build';

export type LinkActivationEvent = {
  button: number;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  defaultPrevented?: boolean;
  preventDefault(): void;
  stopPropagation(): void;
  stopImmediatePropagation(): void;
};

export type LinkActivationOptions = {
  button?: 0 | 1;
  target?: string;
  newTabBehavior?: 'new-tab' | 'same-tab';
  navigateCurrent?: (url: string) => void;
};

export type OpenWindow = (
  url?: string | URL | null,
  target?: string | null,
  features?: string | null,
) => WindowProxy | null;

export function createLunarWindowOpenHandler(
  baseHref: string,
  openInLunar: (url: string) => WindowProxy | null,
  nativeOpen: OpenWindow,
): OpenWindow {
  return (rawUrl, rawTarget, features) => {
    const target = rawTarget?.trim().toLowerCase() || '_blank';
    let url: URL | null = null;
    try {
      if (rawUrl) url = new URL(String(rawUrl), baseHref);
    } catch {
      return null;
    }

    if (target === '_self' || target === '_top' || target === '_parent') {
      if (url && (url.protocol === 'http:' || url.protocol === 'https:')) {
        return nativeOpen(url.href, '_self', features);
      }
      return null;
    }

    if (!url || url.href === 'about:blank') return openInLunar('/new');
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return openInLunar(url.href);
  };
}

export function scramjetLocationFor(
  url: URL,
  origin: string,
  prefix: string,
  encode: (value: string) => string,
): string {
  if (url.origin === origin && url.pathname.startsWith(prefix)) return url.href;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return new URL(internalAppUrl('/new'), origin).href;
  }
  return new URL(`${prefix}${encode(url.href)}`, origin).href;
}

/**
 * Handles link activations that must be routed to the Lunar tab UI instead of
 * the proxied page: modifier/middle clicks, target=_blank/named targets, and
 * _top/_parent links. Ordinary same-tab clicks return false so the proxy frame
 * navigates normally.
 */
export function openLinkInLunarTab(
  event: LinkActivationEvent,
  href: string,
  openTab: (url: string) => void,
  options: LinkActivationOptions = {},
): boolean {
  const button = options.button ?? 0;
  if (event.button !== button) return false;
  if (event.defaultPrevented) return false;

  const target = options.target?.trim().toLowerCase() || '';
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;

  const targetsTopLevel = target === '_top' || target === '_parent';
  const explicitNewTab = button === 1 || Boolean(event.ctrlKey || event.metaKey || event.shiftKey);
  const targetsNewContext = target !== '' && target !== '_self' && !targetsTopLevel;

  if (!targetsTopLevel && !explicitNewTab && !targetsNewContext) return false;

  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();

  if (targetsTopLevel) {
    options.navigateCurrent?.(url.href);
    return true;
  }
  if (explicitNewTab || options.newTabBehavior !== 'same-tab') {
    openTab(url.href);
  } else {
    options.navigateCurrent?.(url.href);
  }
  return true;
}
