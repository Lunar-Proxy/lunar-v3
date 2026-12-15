import { BareResponse } from '@mercuryworkshop/proxy-transports';
import { readSetting } from '../ui/settingsPrefs';
import { appUrl } from '../build';
import { compileEasyList, type EasyListMatcher } from './easylist';

let easyListPromise: Promise<EasyListMatcher> | null = null;

export function warmProxyPrivacy(): void {
  void loadEasyList();
}

function loadEasyList(): Promise<EasyListMatcher> {
  if (!easyListPromise) {
    easyListPromise = (async () => {
      const response = await fetch(new URL(appUrl('/filterlists/easylist.txt'), location.origin));
      if (!response.ok) throw new Error(`EasyList could not be loaded (${response.status}).`);
      return compileEasyList(await response.text());
    })().catch(error => {
      easyListPromise = null;
      console.warn('[privacy] EasyList unavailable, continuing without ad blocking', error);
      return { isBlocked: () => false };
    });
  }
  return easyListPromise;
}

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
        const requestUrl = request.rawUrl ?? props.url;
        const documentUrl =
          request.rawReferrer ??
          request.rawClientUrl?.href ??
          context.parsed.clientUrl?.href ??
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
            destination: request.rawDestination ?? context.parsed.destination,
          })
        ) {
          props.earlyResponse = BareResponse.fromNativeResponse(
            new Response(null, { status: 204 }),
          );
        }
      });

      this.tap(frame.hooks.init.post, (page: any) => {
        const win = page.window as Window;
        win.addEventListener('message', event => {
          if (event.source !== win.parent || event.data?.type !== '_adblock') return;
          enabled = event.data.enabled === true;
        });
      });
    }
  })();
}
