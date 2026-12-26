import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  gateCookieHeader,
  GATE_COOKIE,
  hasGateCookie,
  isScraper,
  shouldGate,
  stripClientScripts,
} from './gate';

type Headers = Record<string, string>;

const ORDER = [
  'host',
  'connection',
  'sec-ch-ua',
  'sec-ch-ua-mobile',
  'sec-ch-ua-platform',
  'upgrade-insecure-requests',
  'user-agent',
  'accept',
  'sec-fetch-site',
  'sec-fetch-mode',
  'sec-fetch-user',
  'sec-fetch-dest',
  'referer',
  'accept-encoding',
  'accept-language',
];

const ordered = (headers: Headers): Headers => {
  const out: Headers = {};
  for (const key of ORDER) if (headers[key] !== undefined) out[key] = headers[key];
  for (const key of Object.keys(headers)) if (out[key] === undefined) out[key] = headers[key];
  return out;
};

const chromeMac: Headers = {
  'user-agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
  'sec-ch-ua': '"Chromium";v="132", "Google Chrome";v="132", "Not A(Brand";v="24"',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"macOS"',
  'x-forwarded-proto': 'https',
  'upgrade-insecure-requests': '1',
  accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
  'sec-fetch-site': 'none',
  'sec-fetch-mode': 'navigate',
  'sec-fetch-user': '?1',
  'sec-fetch-dest': 'document',
  'accept-encoding': 'gzip, deflate, br, zstd',
  'accept-language': 'en-US,en;q=0.9',
};

const chromeAndroid: Headers = {
  ...chromeMac,
  'user-agent':
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Mobile Safari/537.36',
  'sec-ch-ua-mobile': '?1',
  'sec-ch-ua-platform': '"Android"',
};

const chromeIos: Headers = {
  'user-agent':
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/132.0.6834.100 Mobile/15E148 Safari/604.1',
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'accept-language': 'en-US,en;q=0.9',
  'accept-encoding': 'gzip, deflate, br',
  'sec-fetch-dest': 'document',
  'sec-fetch-mode': 'navigate',
  'sec-fetch-site': 'none',
};

const firefox: Headers = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:134.0) Gecko/20100101 Firefox/134.0',
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'accept-language': 'en-US,en;q=0.5',
  'accept-encoding': 'gzip, deflate, br, zstd',
  'sec-fetch-dest': 'document',
  'sec-fetch-mode': 'navigate',
  'sec-fetch-site': 'none',
  'sec-fetch-user': '?1',
  'upgrade-insecure-requests': '1',
};

const safari: Headers = {
  'user-agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'accept-language': 'en-US,en;q=0.9',
  'accept-encoding': 'gzip, deflate, br',
  'sec-fetch-dest': 'document',
  'sec-fetch-mode': 'navigate',
  'sec-fetch-site': 'none',
};

const edgeWindows: Headers = {
  ...chromeMac,
  'user-agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36 Edg/132.0.0.0',
  'sec-ch-ua': '"Microsoft Edge";v="132", "Chromium";v="132", "Not A(Brand";v="24"',
  'sec-ch-ua-platform': '"Windows"',
};

const samsungAndroid: Headers = {
  ...chromeMac,
  'user-agent':
    'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36',
  'sec-ch-ua': '"Samsung Internet";v="27.0", "Chromium";v="125", "Not A(Brand";v="24"',
  'sec-ch-ua-mobile': '?1',
  'sec-ch-ua-platform': '"Android"',
};

const chromeAndroidTablet: Headers = {
  ...chromeMac,
  'user-agent':
    'Mozilla/5.0 (Linux; Android 14; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"Android"',
};

const chromeOs: Headers = {
  ...chromeMac,
  'user-agent':
    'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
  'sec-ch-ua-platform': '"Chrome OS"',
};

const firefoxAndroid: Headers = {
  ...firefox,
  'user-agent': 'Mozilla/5.0 (Android 14; Mobile; rv:134.0) Gecko/134.0 Firefox/134.0',
};

const safariIphone: Headers = {
  ...safari,
  'user-agent':
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
};

const safariIpad: Headers = {
  ...safari,
  'user-agent':
    'Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
};

const chromeWindows: Headers = {
  ...chromeMac,
  'user-agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
  'sec-ch-ua-platform': '"Windows"',
};

const chromeLinux: Headers = {
  ...chromeMac,
  'user-agent':
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
  'sec-ch-ua-platform': '"Linux"',
};

const operaWindows: Headers = {
  ...chromeMac,
  'user-agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36 OPR/117.0.0.0',
  'sec-ch-ua': '"Chromium";v="132", "Not_A Brand";v="24", "Opera";v="117"',
  'sec-ch-ua-platform': '"Windows"',
};

const edgeAndroid: Headers = {
  ...chromeAndroid,
  'user-agent':
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Mobile Safari/537.36 EdgA/132.0.0.0',
  'sec-ch-ua': '"Chromium";v="132", "Not_A Brand";v="24", "Microsoft Edge";v="132"',
};

const firefoxMac: Headers = {
  ...firefox,
  'user-agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:151.0) Gecko/20100101 Firefox/151.0',
};

const safariIpadDesktopMode: Headers = {
  ...safari,
  'user-agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
};

const browserCases: Array<[string, Headers]> = [
  ['Chrome on macOS', chromeMac],
  ['Chrome on Windows', chromeWindows],
  ['Chrome on Linux', chromeLinux],
  ['Chrome on Android', chromeAndroid],
  ['Chrome on Android tablet', chromeAndroidTablet],
  ['Chrome on ChromeOS', chromeOs],
  ['Chrome on iOS', chromeIos],
  ['Edge on Windows', edgeWindows],
  ['Edge on Android', edgeAndroid],
  ['Opera on Windows', operaWindows],
  ['Samsung Internet on Android', samsungAndroid],
  ['Firefox on Windows', firefox],
  ['Firefox on macOS', firefoxMac],
  ['Firefox on Android', firefoxAndroid],
  ['Safari on macOS', safari],
  ['Safari on iPad desktop mode', safariIpadDesktopMode],
  ['Safari on iPhone', safariIphone],
  ['Safari on iPad', safariIpad],
];

for (const [name, headers] of browserCases) {
  test(`allows ${name}`, () => {
    assert.equal(isScraper(headers), false);
  });
}

test('gates Android WebView, which often omits client hints', () => {
  const webview: Headers = {
    ...chromeMac,
    'user-agent':
      'Mozilla/5.0 (Linux; Android 13; SM-A515F; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/132.0.0.0 Mobile Safari/537.36',
  };
  delete webview['sec-ch-ua'];
  delete webview['sec-ch-ua-mobile'];
  delete webview['sec-ch-ua-platform'];
  assert.equal(isScraper(webview), true);
});

test('gates Android Chrome in "desktop site" mode', () => {
  assert.equal(
    isScraper({
      ...chromeMac,
      'user-agent':
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
      'sec-ch-ua-mobile': '?0',
      'sec-ch-ua-platform': '"Android"',
    }),
    true,
  );
});

test('gates more crawler, scanner and scraping UAs', () => {
  const agents = [
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.2; +https://openai.com/gptbot',
    'Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)',
    'axios/1.7.7',
    'PostmanRuntime/7.42.0',
    'python-httpx/0.27.2',
    'WPScan v3.8.25 (https://wpscan.com/wordpress-security-scanner)',
    'zgrab/0.x',
    'Electron/33.0.0',
  ];
  for (const ua of agents) {
    assert.equal(isScraper({ 'user-agent': ua }), true, ua);
  }
});

test('allows a Chrome subresource request without upgrade-insecure-requests', () => {
  const subresource: Headers = {
    ...chromeMac,
    accept: '*/*',
    'sec-fetch-dest': 'empty',
    'sec-fetch-mode': 'cors',
    'sec-fetch-site': 'same-origin',
  };
  delete subresource['upgrade-insecure-requests'];
  delete subresource['sec-fetch-user'];
  assert.equal(isScraper(subresource), false);
});

test('allows Chrome without client hints on plain HTTP', () => {
  const plain: Headers = { ...chromeMac };
  delete plain['sec-ch-ua'];
  delete plain['sec-ch-ua-mobile'];
  delete plain['sec-ch-ua-platform'];
  delete plain['x-forwarded-proto'];
  assert.equal(isScraper(plain), false);
});

test('gates jsdom', () => {
  assert.equal(
    isScraper({
      'user-agent': 'Mozilla/5.0 (darwin) AppleWebKit/537.36 (KHTML, like Gecko) jsdom/24.1.0',
    }),
    true,
  );
});

test('gates default Puppeteer / Playwright headless Chrome', () => {
  assert.equal(
    isScraper({
      ...chromeMac,
      'user-agent':
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/132.0.0.0 Safari/537.36',
    }),
    true,
  );
});

test('gates puppeteer-extra stealth when client hints are incomplete', () => {
  const stealth: Headers = { ...chromeMac };
  delete stealth['sec-ch-ua-mobile'];
  delete stealth['sec-ch-ua-platform'];
  assert.equal(isScraper(stealth), true);
});

test('gates puppeteer-extra stealth when fetch metadata is missing', () => {
  const stealth: Headers = { ...chromeMac };
  delete stealth['sec-fetch-mode'];
  delete stealth['sec-fetch-site'];
  assert.equal(isScraper(stealth), true);
});

test('gates a Chrome UA whose client hints disagree', () => {
  assert.equal(
    isScraper({
      ...chromeMac,
      'sec-ch-ua': '"Chromium";v="120", "Google Chrome";v="120", "Not A(Brand";v="24"',
    }),
    true,
  );
  assert.equal(isScraper({ ...chromeMac, 'sec-ch-ua-platform': '"Windows"' }), true);
  assert.equal(isScraper({ ...chromeMac, 'sec-ch-ua-mobile': '?1' }), true);
});

test('gates Firefox/Safari UAs that carry Chromium client hints', () => {
  assert.equal(isScraper({ ...firefox, 'sec-ch-ua': '"Chromium";v="132"' }), true);
  assert.equal(isScraper({ ...safari, 'sec-ch-ua-platform': '"macOS"' }), true);
});

test('gates a browser whose Accept header belongs to another engine', () => {
  assert.equal(isScraper({ ...chromeMac, accept: firefox.accept }), true);
  assert.equal(isScraper({ ...firefox, accept: chromeMac.accept }), true);
});

test('gates contradictory fetch metadata', () => {
  assert.equal(
    isScraper({ ...chromeMac, 'sec-fetch-dest': 'script', 'sec-fetch-mode': 'navigate' }),
    true,
  );
  assert.equal(
    isScraper({
      ...chromeMac,
      'sec-fetch-dest': 'empty',
      'sec-fetch-mode': 'cors',
      'sec-fetch-user': '?1',
    }),
    true,
  );
  assert.equal(isScraper({ ...chromeMac, 'sec-fetch-mode': 'cors' }), true);
});

test('gates Selenium and other automation/HTTP clients', () => {
  assert.equal(isScraper({ 'user-agent': 'selenium/4.27.0' }), true);
  assert.equal(isScraper({ 'user-agent': 'python-requests/2.32.3' }), true);
  assert.equal(isScraper({ 'user-agent': 'curl/8.7.1' }), true);
  assert.equal(isScraper({ 'user-agent': 'Puppeteer' }), true);
  assert.equal(isScraper({}), true);
  assert.equal(isScraper({ 'user-agent': 'MyCustomClient/1.0' }), true);
});

test('gates a Chrome UA with a missing Accept-Language', () => {
  const headers: Headers = { ...chromeMac };
  delete headers['accept-language'];
  assert.equal(isScraper(headers), true);
});

test('gates conflicting or oversized User-Agents', () => {
  const ua = chromeMac['user-agent'];
  assert.equal(isScraper({ 'user-agent': [ua, 'curl/8.7.1'] }), true);
  assert.equal(isScraper({ 'user-agent': `Mozilla/5.0 ${'x'.repeat(600)}` }), true);
});

test('gates navigation requests carrying HTTP-client tells', () => {
  assert.equal(isScraper({ ...chromeMac, 'x-requested-with': 'XMLHttpRequest' }), true);
  assert.equal(isScraper({ ...chromeMac, pragma: 'no-cache' }), true);
});

test('gates a hand-built request: wrong header order plus no user activation', () => {
  const spoof: Headers = { ...chromeMac };
  delete spoof['sec-fetch-user'];
  assert.equal(isScraper(spoof), true);
});

test('header order alone does not gate a navigation with user activation', () => {
  assert.equal(isScraper(chromeMac), false);
});

test('a fresh navigation without user activation but with a referer passes', () => {
  const headers: Headers = { ...chromeMac };
  delete headers['sec-fetch-user'];
  headers.referer = 'https://example.com/';
  assert.equal(isScraper(ordered(headers)), false);
});

test('gates invalid fetch metadata values', () => {
  assert.equal(isScraper({ ...chromeMac, 'sec-fetch-site': 'sometimes' }), true);
  assert.equal(isScraper({ ...chromeMac, 'sec-fetch-mode': 'teleport' }), true);
  assert.equal(isScraper({ ...chromeMac, 'sec-fetch-dest': 'wormhole' }), true);
  assert.equal(isScraper({ ...chromeMac, 'sec-fetch-user': 'yes' }), true);
});

test('gates malformed UA structure', () => {
  assert.equal(
    isScraper({ ...chromeMac, 'user-agent': chromeMac['user-agent'].replace('Mozilla/5.0 ', '') }),
    true,
  );
  assert.equal(
    isScraper({ ...chromeMac, 'user-agent': `${chromeMac['user-agent']} Firefox/134.0` }),
    true,
  );
  assert.equal(
    isScraper({ ...chromeMac, 'user-agent': `${chromeMac['user-agent']} Chrome/120.0.0.0` }),
    true,
  );
});

test('gates malformed Accept-Language and Priority', () => {
  assert.equal(isScraper({ ...chromeMac, 'accept-language': 'zzzzzzzz' }), true);
  assert.equal(isScraper({ ...chromeMac, priority: 'u=abc' }), true);
  assert.equal(isScraper({ ...chromeMac, priority: 'u=0, i' }), false);
});

test('gates */* Accept on a document navigation', () => {
  assert.equal(isScraper({ ...chromeMac, accept: '*/*' }), true);
});

test('two weak header signals gate together', () => {
  assert.equal(isScraper({ ...chromeMac, 'sec-ch-ua-arch': '"arm"' }), true);
  assert.equal(isScraper({ ...chromeMac, dnt: '1', origin: 'https://example.com' }), true);
});

test('gates requests with conflicting duplicate headers', () => {
  assert.equal(isScraper({ ...chromeMac, accept: ['text/html', 'application/json'] }), true);
  assert.equal(
    isScraper({ ...chromeMac, 'accept-language': ['en-US,en;q=0.9', 'fr-FR,fr;q=0.9'] }),
    true,
  );
  assert.equal(
    isScraper(chromeMac, ['user-agent', chromeMac['user-agent'], 'user-agent', 'curl/8.7.1']),
    true,
  );
  assert.equal(
    isScraper(chromeMac, ['user-agent', chromeMac['user-agent'], 'accept', chromeMac.accept]),
    false,
  );
});

test('gates malformed client hints', () => {
  assert.equal(isScraper({ ...chromeMac, 'sec-ch-ua': 'Chromium' }), true);
  assert.equal(isScraper({ ...chromeMac, 'sec-ch-ua': '"Chromium";v="132"' }), false);
  assert.equal(
    isScraper({ ...chromeMac, 'sec-ch-ua': `"Chromium";v="132", ${'x'.repeat(600)}` }),
    true,
  );
  assert.equal(
    isScraper({ ...chromeMac, 'sec-ch-ua': '"HeadlessChrome";v="132", "Chromium";v="132"' }),
    true,
  );
});

test('tolerates a small client-hints version skew but not a large one', () => {
  assert.equal(
    isScraper({ ...chromeMac, 'sec-ch-ua': '"Chromium";v="131", "Google Chrome";v="131"' }),
    false,
  );
  assert.equal(
    isScraper({ ...chromeMac, 'sec-ch-ua': '"Chromium";v="120", "Google Chrome";v="120"' }),
    true,
  );
});

test('gates an iOS user agent carrying a Chromium Accept without hints', () => {
  assert.equal(isScraper({ ...safariIphone, accept: chromeMac.accept }), true);
});

test('gates Firefox language weighting combined with Chromium hints', () => {
  assert.equal(isScraper({ ...chromeMac, 'accept-language': 'en-US,en;q=0.5' }), true);
  assert.equal(isScraper({ ...chromeMac, 'accept-language': 'en-US,en;q=0.9' }), false);
});

test('does not gate on Referer', () => {
  assert.equal(
    isScraper(ordered({ ...chromeMac, host: 'lunar.example', referer: 'https://lunar.example' })),
    false,
  );
  assert.equal(
    isScraper(ordered({ ...chromeMac, host: 'lunar.example', referer: 'https://lunar.example/' })),
    false,
  );
});

test('plain HTTP Chrome is not gated for missing Fetch Metadata', () => {
  const plain: Headers = { ...chromeMac };
  delete plain['x-forwarded-proto'];
  delete plain['sec-ch-ua'];
  delete plain['sec-ch-ua-mobile'];
  delete plain['sec-ch-ua-platform'];
  delete plain['sec-fetch-site'];
  delete plain['sec-fetch-mode'];
  delete plain['sec-fetch-user'];
  delete plain['upgrade-insecure-requests'];
  assert.equal(isScraper(plain), false);
  assert.equal(isScraper({ ...plain, 'user-agent': 'curl/8.7.1' }), true);
});

test('gates desktop Chrome with a non-reduced UA version only with a second signal', () => {
  const full: Headers = {
    ...chromeMac,
    'user-agent':
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.6834.83 Safari/537.36',
  };
  assert.equal(isScraper(ordered(full)), false);
  assert.equal(isScraper(ordered({ ...full, dnt: '1' })), true);
});

test('gates clients carrying the gate cookie until they show user activation', () => {
  assert.equal(hasGateCookie({ cookie: `${GATE_COOKIE}=1` }), true);
  assert.equal(hasGateCookie({ cookie: `a=b; ${GATE_COOKIE}=1; c=d` }), true);
  assert.equal(hasGateCookie({ cookie: 'a=b' }), false);
  const noActivation: Headers = { ...chromeMac, cookie: `${GATE_COOKIE}=1` };
  delete noActivation['sec-fetch-user'];
  assert.equal(shouldGate('/', noActivation), true);
  assert.equal(shouldGate('/', { ...noActivation, 'sec-fetch-dest': 'iframe' }), false);
  assert.equal(shouldGate('/', { ...chromeMac, cookie: `${GATE_COOKIE}=1` }), false);
  assert.match(gateCookieHeader({ 'x-forwarded-proto': 'https' }), /HttpOnly/);
  assert.match(gateCookieHeader({ 'x-forwarded-proto': 'https' }), /Secure/);
  assert.doesNotMatch(gateCookieHeader({}), /Secure/);
});

test('shouldGate bypasses static assets only', () => {
  const bot: Headers = { 'user-agent': 'curl/8.7.1' };
  assert.equal(shouldGate('/sw.js', bot), false);
  assert.equal(shouldGate('/fonts/x.woff2', bot), false);
  assert.equal(shouldGate('/robots.txt', bot), false);
  assert.equal(shouldGate('/', bot), true);
  assert.equal(shouldGate('/browser', bot), true);
  assert.equal(shouldGate('/', { ...bot, 'sec-fetch-dest': 'script' }), true);
  assert.equal(shouldGate('/', chromeMac), false);
});

test('stripClientScripts removes the app shell and script tags', () => {
  const source = [
    '<html><head>',
    '<script src="/app.js"></script>',
    '<link rel="modulepreload" href="/app.js">',
    '</head><body>',
    '<template id="app-template"><div>app</div></template>',
    '<p>decoy</p>',
    '<script>window.x = 1</script>',
    '</body></html>',
  ].join('');
  const stripped = stripClientScripts(source);
  assert.equal(stripped.includes('<script'), false);
  assert.equal(stripped.includes('modulepreload'), false);
  assert.equal(stripped.includes('app-template'), false);
  assert.equal(stripped.includes('<p>decoy</p>'), true);
});

test('stripClientScripts still removes scripts after a malformed tag', () => {
  const stripped = stripClientScripts('<div title="x><script>alert(1)</script><p>ok</p>');
  assert.equal(stripped.includes('<script'), false);
  assert.equal(stripped.includes('alert(1)'), false);
  assert.equal(stripped.includes('<p>ok</p>'), true);
  assert.equal(stripClientScripts('<script>unclosed').includes('unclosed'), false);
});
