import { Mrrowisp } from 'mrrowisp';
import type { IncomingMessage } from 'http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { scramjetPath } from '@mercuryworkshop/scramjet/path';
import { getBuildConfig } from './buildConfig';
import { createFramedWispRouter } from './framedWisp';
import { routeUpgrade } from '../../src/utils/upgrade-router';
import { createChiiUpgradeRouter } from './chii';
import { exposeScramjetController, normalizeScramjetMarkers } from './scramjetMarkers';
import { renderServiceWorker } from './serviceWorkerTemplate';

const require = createRequire(import.meta.url);
const controllerPath = path.dirname(require.resolve('@mercuryworkshop/scramjet-controller'));

const engineFiles: Record<string, string> = {
  '/v1/engine/w.wasm': path.join(scramjetPath, 'scramjet.wasm'),
  '/v1/engine/core.js': path.join(scramjetPath, 'scramjet.js'),
  '/v1/engine/controller.js': path.join(controllerPath, 'controller.api.js'),
  '/v1/engine/controller.api.js.map': path.join(controllerPath, 'controller.api.js.map'),
  '/v1/engine/controller.sw.js': path.join(controllerPath, 'controller.sw.js'),
  '/v1/engine/controller.inject.js': path.join(controllerPath, 'controller.inject.js'),
};

const mimeFor = (url: string): string => {
  if (url.endsWith('.wasm')) return 'application/wasm';
  if (url.endsWith('.map')) return 'application/json';
  if (url.endsWith('.js')) return 'text/javascript';
  return 'application/octet-stream';
};

export function wispServer(): any {
  const transformedEngine = new Map<string, Buffer>();
  const builds = () => {
    return [{ network: { path: getBuildConfig().network.path } }];
  };
  return {
    name: 'vite-wisp-server',
    apply: 'serve',
    config() {
      const engineBase = '/v1/engine';
      return {
        define: {
          __LUNAR_PREFIX__: JSON.stringify(getBuildConfig().prefix),
          __LUNAR_ENGINE_CORE__: JSON.stringify(`${engineBase}/core.js`),
          __LUNAR_ENGINE_WASM__: JSON.stringify(`${engineBase}/w.wasm`),
          __LUNAR_ENGINE_CONTROLLER__: JSON.stringify(`${engineBase}/controller.js`),
          __LUNAR_ENGINE_SW__: JSON.stringify(`${engineBase}/controller.sw.js`),
          __LUNAR_ENGINE_INJECT__: JSON.stringify(`${engineBase}/controller.inject.js`),
          __LUNAR_VIRTUAL_WASM__: JSON.stringify('w.wasm.js'),
          __LUNAR_SW__: JSON.stringify('/sw.js'),
        },
      };
    },
    configureServer(server: any) {
      const wisp = new Mrrowisp({ port: 6001 });
      const started = wisp.start();
      started.catch(() => {});
      const routeFramedWisp = createFramedWispRouter(
        () => (wisp as any).processPorts?.[0],
        getBuildConfig().network.frame,
      );
      const routeChiiUpgrade = createChiiUpgradeRouter('/chii/');
      server.httpServer?.once('close', () => wisp.stop());

      const engineExists = new Map<string, boolean>();
      let serviceWorker: Buffer | null = null;
      let cachedBuildId = '';
      const currentBuild = () => {
        const build = getBuildConfig();
        if (build.buildId !== cachedBuildId) {
          cachedBuildId = build.buildId;
          engineExists.clear();
          transformedEngine.clear();
          serviceWorker = null;
        }
        return build;
      };
      const existingEngineFile = (url: string): string | null => {
        const file = engineFiles[url];
        if (!file) return null;
        currentBuild();
        let exists = engineExists.get(url);
        if (exists === undefined) {
          exists = fs.existsSync(file);
          engineExists.set(url, exists);
        }
        return exists ? file : null;
      };
      const serviceWorkerBody = (): Buffer => {
        if (serviceWorker) return serviceWorker;
        const build = currentBuild();
        const template = fs.readFileSync(path.resolve('public/sw.js'), 'utf8');
        serviceWorker = Buffer.from(
          renderServiceWorker(template, {
            controllerScript: '/v1/engine/controller.sw.js',
            prefix: build.prefix,
            virtualWasm: 'w.wasm.js',
            wasmAsset: '/v1/engine/w.wasm',
            staticBuild: false,
          }),
        );
        return serviceWorker;
      };

      const handleEngine = (req: any, res: any, next: any) => {
        try {
          const url = String(req.url || '').split('?')[0];
          if (url === '/sw.js') {
            res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store');
            res.end(serviceWorkerBody());
            return;
          }
          const file = existingEngineFile(url);
          if (file) {
            res.setHeader('Content-Type', mimeFor(url));
            res.setHeader('Cache-Control', 'public, max-age=3600');
            if (
              url === '/v1/engine/core.js' ||
              url === '/v1/engine/controller.js' ||
              url === '/v1/engine/controller.sw.js'
            ) {
              let content = transformedEngine.get(url);
              if (!content) {
                let source = fs.readFileSync(file, 'utf8');
                source = normalizeScramjetMarkers(source);
                if (url === '/v1/engine/controller.sw.js') {
                  source = exposeScramjetController(source).replace(
                    /console\.log\("service worker activated, notifying clients to revive"\),/g,
                    '',
                  );
                }
                content = Buffer.from(source);
                transformedEngine.set(url, content);
              }
              res.end(content);
              return;
            }
            const stream = fs.createReadStream(file);
            stream.on('error', () => {
              if (!res.headersSent) res.statusCode = 500;
              res.end();
            });
            res.on('close', () => stream.destroy());
            stream.pipe(res);
            return;
          }
        } catch {}
        next();
      };
      try {
        server.middlewares.stack.unshift({ route: '', handle: handleEngine });
      } catch {
        server.middlewares.use(handleEngine);
      }
      server.httpServer?.on('upgrade', (req: IncomingMessage, socket: any, head: any) => {
        if (routeChiiUpgrade(req, socket, head)) return;
        void started.then(
          () =>
            routeUpgrade(
              req.url,
              builds(),
              () => routeFramedWisp(req, socket, head),
              () => {},
            ),
          () => {},
        );
      });
    },
  };
}
