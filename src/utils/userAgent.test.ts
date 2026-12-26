import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkUserAgent, type Browser } from './userAgent';

type Expected = Browser & { platform: string };

const realBrowsers: Array<[string, string, Expected]> = [
  [
    'Chrome macOS',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
    { family: 'chromium', major: 132, mobile: false, ios: false, platform: 'macos' },
  ],
  [
    'Chrome Windows',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
    { family: 'chromium', major: 132, mobile: false, ios: false, platform: 'windows' },
  ],
  [
    'Chrome Linux',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
    { family: 'chromium', major: 132, mobile: false, ios: false, platform: 'linux' },
  ],
  [
    'Chrome Android',
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Mobile Safari/537.36',
    { family: 'chromium', major: 132, mobile: true, ios: false, platform: 'android' },
  ],
  [
    'Chrome iOS',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/132.0.6834.100 Mobile/15E148 Safari/604.1',
    { family: 'chromium', major: 132, mobile: true, ios: true, platform: 'ios' },
  ],
  [
    'ChromeOS',
    'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
    { family: 'chromium', major: 132, mobile: false, ios: false, platform: 'chrome os' },
  ],
  [
    'Edge Windows',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36 Edg/132.0.0.0',
    { family: 'chromium', major: 132, mobile: false, ios: false, platform: 'windows' },
  ],
  [
    'Samsung Internet Android',
    'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36',
    { family: 'chromium', major: 125, mobile: true, ios: false, platform: 'android' },
  ],
  [
    'Opera Windows',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36 OPR/117.0.0.0',
    { family: 'chromium', major: 132, mobile: false, ios: false, platform: 'windows' },
  ],
  [
    'Brave macOS',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
    { family: 'chromium', major: 132, mobile: false, ios: false, platform: 'macos' },
  ],
  [
    'Firefox Windows',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:134.0) Gecko/20100101 Firefox/134.0',
    { family: 'firefox', major: 134, mobile: false, ios: false, platform: 'windows' },
  ],
  [
    'Firefox macOS',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.7; rv:134.0) Gecko/20100101 Firefox/134.0',
    { family: 'firefox', major: 134, mobile: false, ios: false, platform: 'macos' },
  ],
  [
    'Firefox Linux',
    'Mozilla/5.0 (X11; Linux x86_64; rv:134.0) Gecko/20100101 Firefox/134.0',
    { family: 'firefox', major: 134, mobile: false, ios: false, platform: 'linux' },
  ],
  [
    'Firefox Android',
    'Mozilla/5.0 (Android 14; Mobile; rv:134.0) Gecko/134.0 Firefox/134.0',
    { family: 'firefox', major: 134, mobile: true, ios: false, platform: 'android' },
  ],
  [
    'Firefox iOS',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/134.0 Mobile/15E148 Safari/605.1.15',
    { family: 'firefox', major: 134, mobile: true, ios: true, platform: 'ios' },
  ],
  [
    'Safari macOS',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
    { family: 'safari', major: 18, mobile: false, ios: false, platform: 'macos' },
  ],
  [
    'Safari iPhone',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
    { family: 'safari', major: 18, mobile: true, ios: true, platform: 'ios' },
  ],
  [
    'Safari iPad',
    'Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
    { family: 'safari', major: 18, mobile: true, ios: true, platform: 'ios' },
  ],
];

for (const [name, ua, expected] of realBrowsers) {
  test(`allows ${name}`, () => {
    const facts = checkUserAgent(ua);
    assert.equal(facts.blocked, false, ua);
    assert.deepEqual(facts.browser, {
      family: expected.family,
      major: expected.major,
      mobile: expected.mobile,
      ios: expected.ios,
    });
    assert.equal(facts.platform, expected.platform);
  });
}

const blockedAgents = [
  'HeadlessChrome/132.0.0.0',
  'Puppeteer',
  'Playwright',
  'selenium/4.27.0',
  'webdriver',
  'jsdom/24.1.0',
  'happy-dom/15.0.0',
  'node/22.0.0',
  'node-fetch/3.3.2',
  'axios/1.7.7',
  'curl/8.7.1',
  'Wget/1.21.4',
  'python-requests/2.32.3',
  'python-httpx/0.27.2',
  'Go-http-client/1.1',
  'Java/1.8.0_292',
  'Scrapy/2.11.0',
  'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
  'Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.2; +https://openai.com/gptbot',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ClaudeBot/1.0; +https://claude.ai/claudebot',
  'facebookexternalhit/1.1',
  'UptimeRobot/2.0',
  'Mozilla/5.0 (compatible; Nmap Scripting Engine)',
  'sqlmap/1.8',
  'WPScan v3.8.25 (https://wpscan.com/wordpress-security-scanner)',
  'zgrab/0.x',
  'Electron/33.0.0',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/109.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:109.0) Gecko/20100101 Firefox/109.0',
  'MyCustomClient/1.0',
  '',
];

for (const ua of blockedAgents) {
  test(`blocks ${ua || '<empty>'}`, () => {
    assert.equal(checkUserAgent(ua).blocked, true, ua);
  });
}

test('blocks malformed or contradictory browser UAs', () => {
  assert.equal(
    checkUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36 Firefox/134.0',
    ).blocked,
    true,
  );
  assert.equal(
    checkUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Chrome/120.0.0.0 Safari/537.36',
    ).blocked,
    true,
  );
  assert.equal(
    checkUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Edge/18.19041 Safari/537.36',
    ).blocked,
    true,
  );
  assert.equal(
    checkUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
    ).blocked,
    false,
  );
});

test('caches repeated lookups without crossing different UAs', () => {
  const first = checkUserAgent(realBrowsers[0][1]);
  const again = checkUserAgent(realBrowsers[0][1]);
  const firefox = checkUserAgent(realBrowsers[10][1]);
  assert.equal(first, again);
  assert.notEqual(first, firefox);
  assert.equal(firefox.browser?.family, 'firefox');
});
