importScripts('__CONTROLLER_SW__');

const VIRTUAL_PREFIX = '__PREFIX__';
const VIRTUAL_WASM = '__VIRTUAL_WASM__';
const STATIC_WASM = '__STATIC_WASM__';

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

addEventListener('fetch', e => {
  const requestPath = new URL(e.request.url).pathname;
  if (requestPath.startsWith(VIRTUAL_PREFIX) && requestPath.endsWith(`/${VIRTUAL_WASM}`)) {
    e.respondWith(
      (async () => {
        if (!self.__wasmPayload) {
          const res = await fetch(STATIC_WASM);
          if (!res.ok) return new Response('', { status: res.status });
          const bytes = new Uint8Array(await res.arrayBuffer());
          let bin = '';
          const step = 0x8000;
          for (let i = 0; i < bytes.length; i += step) {
            bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
          }
          self.__wasmPayload = `self.WASM = '${btoa(bin)}';`;
        }
        return new Response(self.__wasmPayload, {
          status: 200,
          headers: {
            'content-type': 'application/javascript; charset=utf-8',
            'cache-control': 'no-store',
          },
        });
      })()
    );
    return;
  }
  if ($scramjetController.shouldRoute(e)) {
    e.respondWith($scramjetController.route(e));
  }
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});
