import { Mrrowisp } from 'mrrowisp/dist/index.js';
import type { IncomingMessage } from 'http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { scramjetPath } from '@mercuryworkshop/scramjet/path';
import { COMPAT_WISP_PATH, loadBuildManifest } from './buildConfig';
import { routeUpgrade } from '../../src/utils/upgrade-router';

const require = createRequire(import.meta.url);
const controllerPath = path.dirname(require.resolve('@mercuryworkshop/scramjet-controller'));

const engineFiles: Record<string, string> = {
  '/v1/engine/w.wasm': path.join(scramjetPath, 'scramjet.wasm'),
  '/v1/engine/core.js': path.join(scramjetPath, 'scramjet.js'),
  '/v1/engine/controller.js': path.join(controllerPath, 'controller.api.js'),
  '/v1/engine/controller.sw.js': path.join(controllerPath, 'controller.sw.js'),
  '/v1/engine/controller.inject.js': path.join(controllerPath, 'controller.inject.js'),
};

const mimeFor = (url: string): string => {
  if (url.endsWith('.wasm')) return 'application/wasm';
  if (url.endsWith('.js')) return 'text/javascript';
  return 'application/octet-stream';
};

export function wispServer(): any {
  const wisp = new Mrrowisp({ port: 6001 });
  wisp.start();
  const builds = () => {
    const manifest = loadBuildManifest();
    const paths = [...(manifest?.wispPaths ?? []), COMPAT_WISP_PATH];
    return paths.map(path => ({ network: { path } }));
  };
  return {
    name: 'vite-wisp-server',
    configureServer(server: any) {
      const handleEngine = (req: any, res: any, next: any) => {
        try {
          const url = String(req.url || '').split('?')[0];
          const file = engineFiles[url];
          if (file && fs.existsSync(file)) {
            res.setHeader('Content-Type', mimeFor(url));
            res.setHeader('Cache-Control', 'public, max-age=3600');
            fs.createReadStream(file).pipe(res);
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
        routeUpgrade(
          req.url,
          builds(),
          () => wisp.route(req, socket, head),
          () => {},
        );
      });
    },
  };
}
