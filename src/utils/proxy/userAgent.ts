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

type UserAgentBrand = { brand: string; version: string };

function platformFor(userAgent: string): string {
  if (/Android/i.test(userAgent)) return 'Android';
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'iOS';
  if (/Windows/i.test(userAgent)) return 'Windows';
  if (/CrOS/i.test(userAgent)) return 'Chrome OS';
  if (/Macintosh|Mac OS X/i.test(userAgent)) return 'macOS';
  if (/Linux/i.test(userAgent)) return 'Linux';
  return '';
}

function navigatorPlatformFor(userAgent: string): string {
  if (/Android/i.test(userAgent)) return 'Linux armv8l';
  if (/iPhone/i.test(userAgent)) return 'iPhone';
  if (/iPad/i.test(userAgent)) return 'iPad';
  if (/Windows/i.test(userAgent)) return 'Win32';
  if (/Macintosh|Mac OS X/i.test(userAgent)) return 'MacIntel';
  if (/Linux/i.test(userAgent)) return 'Linux x86_64';
  return '';
}

function userAgentDataFor(
  userAgent: string,
): { brands: UserAgentBrand[]; mobile: boolean; platform: string } | undefined {
  const chromium = /(?:Chrome|Chromium|CriOS|Edg)\/(\d+)/.exec(userAgent);
  const samsung = /SamsungBrowser\/(\d+)/.exec(userAgent);
  if (!chromium && !samsung) return undefined;
  const brands: UserAgentBrand[] = [];
  if (chromium?.[1]) brands.push({ brand: 'Chromium', version: chromium[1] });
  if (/Edg\//.test(userAgent) && chromium?.[1])
    brands.push({ brand: 'Microsoft Edge', version: chromium[1] });
  else if (samsung) brands.push({ brand: 'Samsung Internet', version: samsung[1] });
  else if (/CriOS/.test(userAgent) && chromium?.[1])
    brands.push({ brand: 'Google Chrome', version: chromium[1] });
  else if (/Chrome\//.test(userAgent) && chromium?.[1])
    brands.push({ brand: 'Google Chrome', version: chromium[1] });
  brands.push({ brand: 'Not A(Brand', version: '24' });
  return {
    brands,
    mobile: /Mobile/i.test(userAgent),
    platform: platformFor(userAgent),
  };
}

export async function createProxyUserAgentPlugin(): Promise<any> {
  const { ManagedPlugin } = await import('@mercuryworkshop/scramjet-controller');
  return new (class extends ManagedPlugin {
    constructor() {
      super('proxy-user-agent', []);
    }

    install(frame: any): void {
      this.tap(frame.fetchHandler.hooks.fetch.request, (_context: any, props: any) => {
        const userAgent = String(readSetting('proxyUserAgent', '') ?? '').trim();
        if (!userAgent) return;

        const headers = (props.init.headers ?? []) as [string, string][];
        props.init.headers = [
          ...headers.filter(([name]) => {
            const key = name.toLowerCase();
            return key !== 'user-agent' && !key.startsWith('sec-ch-ua');
          }),
          ['User-Agent', userAgent],
        ];
      });

      this.tap(frame.hooks.init.post, (page: any) => {
        const userAgent = String(readSetting('proxyUserAgent', '') ?? '').trim();
        if (!userAgent) return;
        const navigator = (page.window as Window).navigator as Navigator & {
          userAgentData?: unknown;
        };
        const userAgentData = userAgentDataFor(userAgent);
        const platform = navigatorPlatformFor(userAgent);
        try {
          Object.defineProperty(navigator, 'userAgent', {
            get: () => userAgent,
            configurable: true,
          });
          Object.defineProperty(navigator, 'appVersion', {
            get: () => userAgent.replace(/^Mozilla\//, ''),
            configurable: true,
          });
          if (platform) {
            Object.defineProperty(navigator, 'platform', {
              get: () => platform,
              configurable: true,
            });
          }
          if (userAgentData) {
            const data = {
              brands: Object.freeze(userAgentData.brands.map(brand => Object.freeze(brand))),
              mobile: userAgentData.mobile,
              platform: userAgentData.platform,
              getHighEntropyValues: async (hints: string[] = []) => {
                const high: Record<string, unknown> = {};
                for (const hint of hints) {
                  if (hint === 'platform') high.platform = userAgentData.platform;
                  if (hint === 'mobile') high.mobile = userAgentData.mobile;
                  if (hint === 'brands') high.brands = data.brands;
                  if (hint === 'architecture') high.architecture = 'x86';
                  if (hint === 'bitness') high.bitness = '64';
                  if (hint === 'model') high.model = '';
                  if (hint === 'platformVersion') high.platformVersion = '';
                  if (hint === 'uaFullVersion') {
                    high.uaFullVersion = data.brands[0]?.version
                      ? `${data.brands[0].version}.0.0.0`
                      : '';
                  }
                  if (hint === 'fullVersionList') {
                    high.fullVersionList = data.brands.map(brand => ({
                      brand: brand.brand,
                      version: `${brand.version}.0.0.0`,
                    }));
                  }
                  if (hint === 'wow64') high.wow64 = false;
                  if (hint === 'formFactors') high.formFactors = ['Desktop'];
                }
                return high;
              },
              toJSON: () => ({
                brands: data.brands,
                mobile: data.mobile,
                platform: data.platform,
              }),
            };
            Object.defineProperty(navigator, 'userAgentData', {
              get: () => data,
              configurable: true,
            });
          } else {
            try {
              Object.defineProperty(navigator, 'userAgentData', {
                get: () => undefined,
                configurable: true,
              });
            } catch {}
          }
        } catch {}
      });
    }
  })();
}
