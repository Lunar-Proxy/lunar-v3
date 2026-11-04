importScripts('/v1/engine/controller.sw.js');

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

addEventListener('fetch', e => {
  if ($scramjetController.shouldRoute(e)) {
    e.respondWith($scramjetController.route(e));
  }
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});
