export type RawResponseHeaders = [string, string][];

const GN_MATH_HTML = /^\/gn-math\/html\/.+\.html$/i;
const MIME_BY_EXTENSION: Record<string, string> = {
  css: 'text/css; charset=utf-8',
  js: 'application/javascript; charset=utf-8',
  mjs: 'application/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  wasm: 'application/wasm',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  mp4: 'video/mp4',
  data: 'application/octet-stream',
  unityweb: 'application/octet-stream',
  bin: 'application/octet-stream',
};

function setContentType(headers: RawResponseHeaders, contentType: string): boolean {
  const existingType = headers.find(([name]) => name.toLowerCase() === 'content-type')?.[1] ?? '';
  if (existingType.split(';', 1)[0].trim().toLowerCase() === contentType.split(';', 1)[0]) {
    return false;
  }

  const retained = headers.filter(([name]) => name.toLowerCase() !== 'content-type');
  headers.splice(0, headers.length, ...retained, ['content-type', contentType]);
  return true;
}

export function fixGnMathHtmlMime(
  urlValue: string | URL,
  status: number,
  headers: RawResponseHeaders,
): boolean {
  let url: URL;
  try {
    url = new URL(urlValue);
  } catch {
    return false;
  }

  if (
    url.hostname !== 'raw.githubusercontent.com' ||
    !GN_MATH_HTML.test(url.pathname) ||
    status < 200 ||
    status >= 300
  ) {
    return false;
  }

  return setContentType(headers, 'text/html; charset=utf-8');
}

export function gnMathAssetMime(urlValue: string | URL): string | null {
  let url: URL;
  try {
    url = new URL(urlValue);
  } catch {
    return null;
  }
  if (url.hostname !== 'raw.githubusercontent.com') return null;

  const extension = url.pathname.split('.').at(-1)?.toLowerCase();
  return extension ? (MIME_BY_EXTENSION[extension] ?? null) : null;
}

export function rewriteGnMathAssetUrls(html: string): string {
  return html.replace(
    /https:\/\/cdn\.jsdelivr\.net\/gh\/([^/@\s"'?#]+\/[^/@\s"'?#]+)@([^/\s"'?#]+)\//gi,
    'https://raw.githubusercontent.com/$1/$2/',
  );
}

export function rawGithubUrlFromJsdelivr(value: string | URL): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.hostname !== 'cdn.jsdelivr.net') return null;

  const match = url.pathname.match(/^\/gh\/([^/]+\/[^/@]+)@([^/]+)(\/.*)?$/);
  if (!match) return null;
  return `https://raw.githubusercontent.com/${match[1]}/${match[2]}${match[3] ?? ''}${url.search}${url.hash}`;
}

export async function createGnMathHtmlMimePlugin(): Promise<any> {
  const [{ ManagedPlugin }, { ScramjetHeaders }, { BareResponse }] = await Promise.all([
    import('@mercuryworkshop/scramjet-controller'),
    import('@mercuryworkshop/scramjet'),
    import('@mercuryworkshop/proxy-transports'),
  ]);

  class GnMathHtmlMimePlugin extends ManagedPlugin {
    constructor() {
      super('gn-math-html-mime', []);
    }

    install(frame: any) {
      super.install(frame);
      this.tap(frame.fetchHandler.hooks.fetch.intercept, async (context: any, props: any) => {
        if (!/^\/gh\/gn-math\//i.test(context.parsed.url.pathname)) return;
        const target = rawGithubUrlFromJsdelivr(context.parsed.url);
        if (!target) return;
        const request = context.request;
        const upstream = await frame.fetchHandler.client.transport.request(
          new URL(target),
          request.method,
          request.body ?? null,
          [],
          undefined,
        );
        const headers = upstream.headers as RawResponseHeaders;
        const contentType = gnMathAssetMime(target);
        if (contentType) setContentType(headers, contentType);
        props.response = {
          body: upstream.body,
          status: upstream.status,
          statusText: upstream.statusText,
          headers: ScramjetHeaders.fromRawHeaders(headers),
        };
      });
      this.tap(
        frame.fetchHandler.hooks.fetch.preresponse,
        async (context: any, props: any) => {
          const response = props.response;
          if (!response?.rawHeaders || response.status < 200 || response.status >= 300) return;

          const url = context.parsed.url as URL;
          if (url.hostname === 'raw.githubusercontent.com' && GN_MATH_HTML.test(url.pathname)) {
            const headers = response.rawHeaders as RawResponseHeaders;
            const retained = headers.filter(([name]) => name.toLowerCase() !== 'cache-control');
            headers.splice(0, headers.length, ...retained, ['cache-control', 'no-store']);
            let content: string;
            try {
              content = await response.text();
            } catch {
              return;
            }
            const rewritten = rewriteGnMathAssetUrls(content);
            fixGnMathHtmlMime(url, response.status, headers);
            headers.splice(
              0,
              headers.length,
              ...headers.filter(
                ([name]) =>
                  !['content-length', 'content-encoding', 'transfer-encoding'].includes(
                    name.toLowerCase(),
                  ),
              ),
            );
            props.response = BareResponse.fromNativeResponse(
              new Response(rewritten, {
                status: response.status,
                statusText: response.statusText,
                headers: new Headers(headers),
              }),
            );
            return;
          }

          const contentType = gnMathAssetMime(url);
          if (contentType) setContentType(response.rawHeaders as RawResponseHeaders, contentType);
        },
        { before: ['scramjet-http-cache'] },
      );
    }
  }

  return new GnMathHtmlMimePlugin();
}
