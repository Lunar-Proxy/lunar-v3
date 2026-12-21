const fromScope = value => new URL(value.replace(/^\/+/, ''), self.registration.scope);
importScripts(fromScope('__CONTROLLER_SW__').href);

const VIRTUAL_PREFIX = fromScope('__PREFIX__').pathname;
const STATIC_BUILD = __STATIC_BUILD__;

const PACKAGE_HTML = /^[\w-]+\.html$/;
let packageScope = null;

const isPackageHtmlPath = (url, scope) => {
  if (!STATIC_BUILD || !url.pathname.endsWith('.html')) return false;
  if (!scope) return false;
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return false;
  return PACKAGE_HTML.test(url.pathname.slice(scope.pathname.length));
};

const isPackageHtml = (request, url) =>
  request.method === 'GET' && !request.headers.has('range') && isPackageHtmlPath(url, getPackageScope());

const getPackageScope = () => {
  if (!packageScope && self.registration?.scope) packageScope = new URL(self.registration.scope);
  return packageScope;
};

const packageHtml = async request => {
  const response = await fetch(request);
  if (
    response.status !== 200 ||
    response.type === 'opaque' ||
    !response.url ||
    !isPackageHtmlPath(new URL(response.url), getPackageScope())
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
  const requestUrl = new URL(event.request.url);
  if (isPackageHtml(event.request, requestUrl)) {
    event.respondWith(packageHtml(event.request));
    return;
  }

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
