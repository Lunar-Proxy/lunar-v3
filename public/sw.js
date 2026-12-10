const fromScope = value => new URL(value.replace(/^\/+/, ''), self.registration.scope);
importScripts(fromScope('__CONTROLLER_SW__').href);

const VIRTUAL_PREFIX = fromScope('__PREFIX__').pathname;
const VIRTUAL_WASM = '__VIRTUAL_WASM__';
const STATIC_WASM = fromScope('__STATIC_WASM__').pathname;
const STATIC_BUILD = __STATIC_BUILD__;

const PACKAGE_HTML = /^[\w-]+\.html$/;
let packageScope = null;

const isPackageHtmlPath = url => {
  if (!STATIC_BUILD || !url.pathname.endsWith('.html')) return false;
  if (!packageScope) {
    if (!self.registration?.scope) return false;
    packageScope = new URL(self.registration.scope);
  }
  if (url.origin !== packageScope.origin || !url.pathname.startsWith(packageScope.pathname))
    return false;
  return PACKAGE_HTML.test(url.pathname.slice(packageScope.pathname.length));
};

const isPackageHtml = request =>
  request.method === 'GET' &&
  !request.headers.has('range') &&
  isPackageHtmlPath(new URL(request.url));

const packageHtml = async request => {
  const response = await fetch(request);
  if (
    response.status !== 200 ||
    response.type === 'opaque' ||
    !response.url ||
    !isPackageHtmlPath(new URL(response.url))
  )
    return response;
  const headers = new Headers(response.headers);
  headers.set('content-type', 'text/html; charset=utf-8');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
};

const wasmResponse = async () => {
  if (!self.__wasmPayload) {
    const response = await fetch(STATIC_WASM);
    if (!response.ok) return new Response('', { status: response.status });
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = '';
    const step = 0x8000;
    for (let index = 0; index < bytes.length; index += step) {
      binary += String.fromCharCode.apply(null, bytes.subarray(index, index + step));
    }
    self.__wasmPayload = `self.WASM = '${btoa(binary)}';`;
  }
  return new Response(self.__wasmPayload, {
    status: 200,
    headers: {
      'content-type': 'application/javascript; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
};

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

addEventListener('fetch', event => {
  const requestUrl = new URL(event.request.url);
  const requestPath = requestUrl.pathname;

  if (requestPath.startsWith(VIRTUAL_PREFIX) && requestPath.endsWith(`/${VIRTUAL_WASM}`)) {
    event.respondWith(wasmResponse());
    return;
  }

  if (isPackageHtml(event.request)) {
    event.respondWith(packageHtml(event.request));
    return;
  }

  const internal =
    requestUrl.origin === self.location.origin && !requestPath.startsWith(VIRTUAL_PREFIX);
  if (!internal && $scramjetController.shouldRoute(event)) {
    event.respondWith($scramjetController.route(event));
  }
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});
