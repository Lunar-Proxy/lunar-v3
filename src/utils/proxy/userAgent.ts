import { readSetting } from '../ui/settingsPrefs';

export const PROXY_USER_AGENTS = [
  {
    id: 'chrome-windows',
    name: 'Chrome · Windows',
    value:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
  },
  {
    id: 'chrome-mac',
    name: 'Chrome · macOS',
    value:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
  },
  {
    id: 'chrome-linux',
    name: 'Chrome · Linux',
    value:
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
  },
  {
    id: 'chrome-android',
    name: 'Chrome · Android',
    value:
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Mobile Safari/537.36',
  },
  {
    id: 'chrome-iphone',
    name: 'Chrome · iPhone',
    value:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/132.0.6834.100 Mobile/15E148 Safari/604.1',
  },
  {
    id: 'edge-windows',
    name: 'Edge · Windows',
    value:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36 Edg/132.0.0.0',
  },
  {
    id: 'samsung-android',
    name: 'Samsung Internet · Android',
    value:
      'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36',
  },
  {
    id: 'firefox-windows',
    name: 'Firefox · Windows',
    value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:134.0) Gecko/20100101 Firefox/134.0',
  },
  {
    id: 'firefox-mac',
    name: 'Firefox · macOS',
    value: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.7; rv:134.0) Gecko/20100101 Firefox/134.0',
  },
  {
    id: 'firefox-linux',
    name: 'Firefox · Linux',
    value: 'Mozilla/5.0 (X11; Linux x86_64; rv:134.0) Gecko/20100101 Firefox/134.0',
  },
  {
    id: 'firefox-android',
    name: 'Firefox · Android',
    value: 'Mozilla/5.0 (Android 14; Mobile; rv:134.0) Gecko/134.0 Firefox/134.0',
  },
  {
    id: 'safari-mac',
    name: 'Safari · macOS',
    value:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
  },
  {
    id: 'safari-iphone',
    name: 'Safari · iPhone',
    value:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
  },
  {
    id: 'safari-ipad',
    name: 'Safari · iPad',
    value:
      'Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
  },
] as const;

export async function createProxyUserAgentPlugin(): Promise<any> {
  const { ManagedPlugin } = await import('@mercuryworkshop/scramjet-controller');
  return new (class extends ManagedPlugin {
    constructor() {
      super('lunar-proxy-user-agent', []);
    }

    install(frame: any): void {
      this.tap(frame.fetchHandler.hooks.fetch.request, (_context: any, props: any) => {
        const userAgent = readSetting<string>('proxyUserAgent', '').trim();
        if (!userAgent) return;

        const headers = (props.init.headers ?? []) as [string, string][];
        props.init.headers = [
          ...headers.filter(([name]) => name.toLowerCase() !== 'user-agent'),
          ['User-Agent', userAgent],
        ];
      });
    }
  })();
}
