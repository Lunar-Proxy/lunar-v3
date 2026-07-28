import { Mrrowisp } from 'mrrowisp/dist/index.js';
import type { IncomingMessage } from 'http';

export function wispServer(): any {
  const wisp = new Mrrowisp({ port: 6001 });
  wisp.start();
  return {
    name: 'vite-wisp-server',
    configureServer(server: any) {
      server.httpServer?.on('upgrade', (req: IncomingMessage, socket: any, head: any) => {
        if (req.url?.endsWith('/v1/socket/')) {
          wisp.route(req, socket, head);
        }
      });
    },
  };
}
