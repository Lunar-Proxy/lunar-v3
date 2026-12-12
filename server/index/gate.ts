const BOT_UA =
  /headlesschrome|node-fetch|python-requests|python-urllib|curl\/|wget|go-http-client|okhttp|axios|java\/|phantomjs|puppeteer|playwright|selenium|libwww|httpclient|scrapy|\bbot\b|crawler|spider|facebookexternalhit|slurp|bingpreview|(?:^|[^a-z])node(?:\/|$)/i;

const ASSET_PATH =
  /\.(?:json|txt|xml|js|mjs|css|sty|woff2?|ttf|wasm|png|jpe?g|webp|gif|ico|map|mp4|mp3)$/i;

type HeaderBag = Record<string, string | string[] | undefined>;

const header = (headers: HeaderBag, name: string): string => {
  const value = headers[name];
  return Array.isArray(value) ? value.join(', ') : String(value ?? '');
};

export function isScraper(headers: HeaderBag): boolean {
  const ua = header(headers, 'user-agent');
  if (!ua) return true;
  if (BOT_UA.test(ua)) return true;

  const secChUa = header(headers, 'sec-ch-ua');
  if (/headless/i.test(secChUa)) return true;

  const chrome = /Chrome\/(\d+)/.exec(ua);
  if (chrome) {
    const major = Number(chrome[1]);
    if (major < 110) return true;
    if (!secChUa) return true;

    if (!header(headers, 'accept-language')) return true;
    if (!header(headers, 'sec-fetch-mode')) return true;
    if (!/KHTML, like Gecko/i.test(ua)) return true;

    const clientMajor = /"(?:Chromium|Google Chrome|Microsoft Edge)";v="(\d+)/.exec(secChUa);
    if (clientMajor && Number(clientMajor[1]) !== major) return true;

    const platform = header(headers, 'sec-ch-ua-platform').replace(/"/g, '').toLowerCase();
    if (platform) {
      const claimed = /Windows/i.test(ua)
        ? 'windows'
        : /Macintosh|Mac OS X/i.test(ua)
          ? 'macos'
          : /Android/i.test(ua)
            ? 'android'
            : /Linux/i.test(ua)
              ? 'linux'
              : '';
      if (claimed && platform !== claimed) return true;
    }
  }

  const firefox = /Firefox\/(\d+)/.exec(ua);
  if (firefox && Number(firefox[1]) < 110) return true;

  if (/Edge\/\d+/.test(ua) && !/Edg\//.test(ua)) return true;
  if (header(headers, 'accept-charset')) return true;

  return false;
}

export function shouldGate(url: string, headers: HeaderBag): boolean {
  const pathname = String(url).split(/[?#]/)[0];
  if (ASSET_PATH.test(pathname)) return false;

  const destination = header(headers, 'sec-fetch-dest');
  if (destination && !['document', 'iframe', 'frame', 'empty'].includes(destination)) return false;

  const accept = header(headers, 'accept');
  if (!destination && accept && !accept.includes('text/html') && !accept.includes('*/*')) {
    return false;
  }

  return isScraper(headers);
}

export function stripClientScripts(source: string): string {
  return source
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script\b[^>]*\/\s*>/gi, '')
    .replace(/<link\b[^>]*\brel\s*=\s*["']?modulepreload["']?[^>]*>/gi, '')
    .replace(
      /<link\b(?=[^>]*\brel\s*=\s*["']?preload["']?)(?=[^>]*\bas\s*=\s*["']?script["']?)[^>]*>/gi,
      '',
    )
    .replace(/<template\b[^>]*\bid\s*=\s*["']app-template["'][^>]*>[\s\S]*?<\/template>/gi, '');
}
