export type Browser = {
  family: 'chromium' | 'firefox' | 'safari';
  major: number;
  mobile: boolean;
  ios: boolean;
};

export type UaFacts = { browser: Browser | null; platform: string; blocked: boolean };

const AUTOMATION_UA =
  /headlesschrome|headless\b|jsdom|happy-dom|linkedom|puppeteer|pyppeteer|playwright|selenium|webdriver|chromedriver|geckodriver|phantomjs|slimerjs|casperjs|nightmare|cypress|htmlunit|zombie\.js|electron\/|\bnode(?:-fetch)?\/|\bdeno\/|\bbun\/|undici|axios|got\s*\(|superagent|python-requests|python-urllib|aiohttp|httpx|curl\/|wget|httpie|go-http-client|okhttp|java\/|libwww|httpclient|scrapy|mechanize|nutch|heritrix|postmanruntime|insomnia|apachebench|\bjmeter|gatling|locust|\bk6\/|artillery|vegeta|\bwrk\b|winhttp|powershell|php\/|dart:io|restsharp|httparty|faraday|guzzle|archive\.org_bot|ia_archiver|facebookexternalhit|slurp|bingpreview|googlebot|adsbot|mediapartners-google|feedfetcher|yandex|baiduspider|duckduckbot|ahrefs|semrush|mj12bot|dotbot|petalbot|bytespider|blexbot|seznambot|serpstatbot|dataforseo|screaming frog|gptbot|chatgpt-user|oai-searchbot|ccbot|claudebot|claude-web|anthropic|perplexitybot|perplexity-user|google-extended|applebot-extended|meta-externalagent|amazonbot|youbot|diffbot|cohere-ai|ai2bot|mistralai|timpibot|omgilibot|imagesiftbot|img2dataset|commoncrawl|twitterbot|linkedinbot|pinterestbot|telegrambot|discordbot|slackbot|skypeuripreview|whatsapp|embedly|quora link preview|vkshare|redditbot|bitlybot|mastodon|bluesky|uptimerobot|pingdom|statuscake|site24x7|newrelic|datadog|checkly|nmap|masscan|zgrab|zmap|nikto|sqlmap|nuclei|gobuster|feroxbuster|ffuf|dirbuster|wfuzz|whatweb|wpscan|acunetix|nessus|openvas|qualys|burpsuite|zaproxy|dirb|httrack|applebot|bingbot|msnbot|adidxbot|sogou|qwantify|naver|daumoa|coccocbot|360spider|haosouspider|mail\.ru_bot|googleother|google-inspectiontool|storebot-google|apis-google|\bbot\b|crawler|spider|scraper|archiver/i;

const MOZILLA_PREFIX = /^Mozilla\/5\.0/;
const FIREFOX_TOKEN = /Firefox\//;
const CHROME_TOKEN = /Chrome\//;
const CHROME_VERSION = /Chrome\/(\d+)/g;
const CHROMIUM_UA = /(?:Chrome|Chromium|CriOS)\/(\d+)/;
const FIREFOX_UA = /(?:Firefox|FxiOS)\/(\d+)/;
const IOS_UA = /iPhone|iPad|iPod/;
const MOBILE_UA = /Mobile|iPhone|iPod/;
const SAFARI_TOKEN = /Safari\//;
const APPLE_WEBKIT = /AppleWebKit\//;
const VERSION_MAJOR = /Version\/(\d+)/;
const KHTML_GECKO = /KHTML, like Gecko/i;
const GECKO = /Gecko\//;
const SAFARI_VERSION = /Version\/\d/;
const LEGACY_EDGE = /Edge\/\d+/;
const EDGE_TOKEN = /Edg\//;

const PLATFORMS: [RegExp, string][] = [
  [/Android/i, 'android'],
  [IOS_UA, 'ios'],
  [/Windows/i, 'windows'],
  [/CrOS/, 'chrome os'],
  [/Macintosh|Mac OS X/i, 'macos'],
  [/Linux|X11/i, 'linux'],
];

function parseBrowser(ua: string): Browser | null {
  const ios = IOS_UA.test(ua);
  const mobile = MOBILE_UA.test(ua);
  const chromium = CHROMIUM_UA.exec(ua);
  if (chromium) return { family: 'chromium', major: Number(chromium[1]), mobile, ios };
  const firefox = FIREFOX_UA.exec(ua);
  if (firefox) return { family: 'firefox', major: Number(firefox[1]), mobile, ios };
  if (SAFARI_TOKEN.test(ua) && APPLE_WEBKIT.test(ua)) {
    const version = VERSION_MAJOR.exec(ua);
    return { family: 'safari', major: version ? Number(version[1]) : 0, mobile, ios };
  }
  return null;
}

function platformOf(ua: string): string {
  for (const [pattern, name] of PLATFORMS) if (pattern.test(ua)) return name;
  return '';
}

let cache: Map<string, UaFacts> | null = null;

export function checkUserAgent(ua: string): UaFacts {
  const store = (cache ??= new Map<string, UaFacts>());
  const cached = store.get(ua);
  if (cached) return cached;
  let blocked = !MOZILLA_PREFIX.test(ua) || AUTOMATION_UA.test(ua);
  if (!blocked && FIREFOX_TOKEN.test(ua) && CHROME_TOKEN.test(ua)) blocked = true;
  if (!blocked) {
    const versions = ua.match(CHROME_VERSION);
    if (versions) {
      const first = versions[0];
      for (let index = 1; index < versions.length; index++) {
        if (versions[index] !== first) {
          blocked = true;
          break;
        }
      }
    }
  }

  const browser = parseBrowser(ua);
  const platform = platformOf(ua);
  if (!blocked && browser) {
    if (browser.family === 'chromium') {
      if (browser.major < 110) blocked = true;
      else if (!KHTML_GECKO.test(ua)) blocked = true;
    } else if (browser.family === 'firefox') {
      if (browser.major < 110) blocked = true;
      else if (!browser.ios && !GECKO.test(ua)) blocked = true;
    } else if (!SAFARI_VERSION.test(ua)) {
      blocked = true;
    }
  }
  if (!blocked && LEGACY_EDGE.test(ua) && !EDGE_TOKEN.test(ua)) blocked = true;

  const facts: UaFacts = { browser, platform, blocked };
  if (store.size >= 2048) {
    const oldest = store.keys().next().value;
    if (oldest !== undefined) store.delete(oldest);
  }
  store.set(ua, facts);
  return facts;
}
