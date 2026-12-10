const fromScope = value => new URL(value.replace(/^\/+/, ''), self.registration.scope);
importScripts(fromScope('__CONTROLLER_SW__').href);

const VIRTUAL_PREFIX = fromScope('__PREFIX__').pathname;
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

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

addEventListener('fetch', event => {
  if (isPackageHtml(event.request)) {
    event.respondWith(packageHtml(event.request));
    return;
  }

  const requestUrl = new URL(event.request.url);
  const internal =
    requestUrl.origin === self.location.origin &&
    !requestUrl.pathname.startsWith(VIRTUAL_PREFIX);
  if (!internal && $scramjetController.shouldRoute(event)) {
    event.respondWith($scramjetController.route(event));
  }
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});
