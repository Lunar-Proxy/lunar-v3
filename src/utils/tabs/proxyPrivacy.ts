import { BareResponse } from '@mercuryworkshop/proxy-transports';
import { readSetting } from '../ui/settingsPrefs';
import { appUrl } from '../build';
import { compileEasyList, type EasyListMatcher } from './easylist';

let easyListPromise: Promise<EasyListMatcher> | null = null;

const EMPTY_MATCHER: EasyListMatcher = {
  isBlocked: () => false,
  cosmeticCss: () => '',
  extendedCosmetic: () => [],
};

export function warmProxyPrivacy(): void {
  void loadEasyList();
}

function loadEasyList(): Promise<EasyListMatcher> {
  if (!easyListPromise) {
    easyListPromise = (async () => {
      const response = await fetch(new URL(appUrl('/filterlists/easylist.txt'), location.origin), {
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error(`EasyList could not be loaded (${response.status}).`);
      return compileEasyList(await response.text());
    })().catch(error => {
      easyListPromise = null;
      console.warn('[privacy] EasyList unavailable, continuing without ad blocking', error);
      return EMPTY_MATCHER;
    });
  }
  return easyListPromise;
}

const COSMETIC_STYLE_ATTR = 'data-adblock-cosmetic';
const EXTENDED_HIDE_ATTR = 'data-adblock-extended';

export async function createProxyPrivacyPlugin(): Promise<any> {
  const matcher = await loadEasyList();
  const { ManagedPlugin } = await import('@mercuryworkshop/scramjet-controller');
  return new (class extends ManagedPlugin {
    constructor() {
      super('proxy-privacy', []);
    }

    install(frame: any): void {
      let enabled = readSetting('adBlock', true);

      this.tap(frame.hooks.fetch.request, (context: any, props: any) => {
        if (!enabled || props.earlyResponse) return;
        const request = context.request;
        const requestUrl = context.parsed?.url ?? props.url ?? request.rawUrl;
        const documentUrl =
          context.parsed?.clientUrl?.href ||
          request.rawClientUrl?.href ||
          request.rawReferrer ||
          null;

// Preserve same-origin API requests from accidental ad-blocking.
if (documentUrl) {
  try {
    if (new URL(requestUrl).origin === new URL(documentUrl).origin) {
      return;
    }
  } catch {
    // Continue normal filtering if URLs cannot be parsed.
  }
}
        if (
          matcher.isBlocked(requestUrl, {
            documentUrl,
            destination: request.rawDestination || context.parsed?.destination || '',
          })
        ) {
          props.earlyResponse = BareResponse.fromNativeResponse(
            new Response(null, { status: 204 }),
          );
        }
      });

      this.tap(frame.hooks.init.post, (page: any) => {
        const win = page.window as Window;
        let hostname = '';
        let documentUrl = '';
        try {
          documentUrl = page.client?.url?.href || win.location.href;
          hostname = page.client?.url?.hostname || new URL(win.location.href).hostname;
        } catch {}

        const extendedRules = hostname ? matcher.extendedCosmetic(hostname) : [];
        let extendedObserver: MutationObserver | null = null;
        let extendedScheduled = false;

        const hideExtendedMatches = () => {
          if (!enabled || !extendedRules.length) return;
          const doc = win.document;
          for (const rule of extendedRules) {
            let nodes: NodeListOf<Element>;
            try {
              nodes = doc.querySelectorAll(rule.selector);
            } catch {
              continue;
            }
            for (const node of nodes) {
              if (!(node.textContent ?? '').includes(rule.text)) continue;
              try {
                node.setAttribute(EXTENDED_HIDE_ATTR, '');
              } catch {}
            }
          }
        };

        const stopExtended = () => {
          try {
            extendedObserver?.disconnect();
          } catch {}
          extendedObserver = null;
          try {
            win.document
              .querySelectorAll(`[${EXTENDED_HIDE_ATTR}]`)
              .forEach(node => node.removeAttribute(EXTENDED_HIDE_ATTR));
          } catch {}
        };

        const startExtended = () => {
          if (!enabled || !extendedRules.length || extendedObserver) return;
          hideExtendedMatches();
          try {
            const Observer =
              (win as unknown as { MutationObserver?: typeof MutationObserver }).MutationObserver ??
              MutationObserver;
            extendedObserver = new Observer(() => {
              if (extendedScheduled) return;
              extendedScheduled = true;
              const run = () => {
                extendedScheduled = false;
                hideExtendedMatches();
              };
              if (typeof win.requestAnimationFrame === 'function') {
                win.requestAnimationFrame(run);
              } else {
                win.setTimeout(run, 50);
              }
            });
            extendedObserver.observe(win.document.documentElement, {
              childList: true,
              subtree: true,
              characterData: true,
            });
          } catch {}
        };

        const syncCosmetic = () => {
          try {
            const doc = win.document;
            const existing = doc.querySelector<HTMLStyleElement>(`style[${COSMETIC_STYLE_ATTR}]`);
            if (!enabled || !hostname) {
              existing?.remove();
              stopExtended();
              return;
            }
            let css = matcher.cosmeticCss(hostname);
            if (extendedRules.length) {
              css += `[${EXTENDED_HIDE_ATTR}]{display:none!important}\n`;
            }
            if (!css) {
              existing?.remove();
            } else {
              const style = existing ?? doc.createElement('style');
              if (!existing) {
                style.setAttribute(COSMETIC_STYLE_ATTR, '');
                (doc.head ?? doc.documentElement).append(style);
              }
              if (style.textContent !== css) style.textContent = css;
            }
            if (extendedRules.length) startExtended();
            else stopExtended();
          } catch {}
        };

        syncCosmetic();
        win.addEventListener('message', event => {
          if (
            event.origin !== win.location.origin ||
            event.source !== win.parent ||
            event.data?.type !== '_adblock'
          ) {
            return;
          }
          enabled = event.data.enabled === true;
          syncCosmetic();
        });

        try {
          const previousOpen = win.open.bind(win);
          const guardedOpen = function (
            this: Window,
            url?: string | URL | null,
            target?: string,
            features?: string,
          ): WindowProxy | null {
            const targetName = (target ?? '').trim().toLowerCase();
            if (targetName !== '_self' && targetName !== '_top' && targetName !== '_parent') {
              let resolved: URL | null = null;
              try {
                resolved =
                  url === undefined || url === null || String(url) === ''
                    ? new URL('about:blank')
                    : new URL(String(url), documentUrl);
              } catch {}
              if (
                resolved &&
                enabled &&
                matcher.isBlocked(resolved, { documentUrl, destination: 'popup' })
              ) {
                return null;
              }
            }
            const rawUrl = url instanceof URL ? url.href : (url ?? undefined);
            return previousOpen(rawUrl, target, features);
          };
          try {
            Object.defineProperty(win, 'open', {
              configurable: true,
              writable: true,
              value: guardedOpen,
            });
          } catch {
            try {
              win.open = guardedOpen as typeof win.open;
            } catch {}
          }
        } catch {}
      });
    }
  })();
}
