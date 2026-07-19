import { Mrrowisp } from 'mrrowisp/dist/index.js';
import type { IncomingMessage } from 'http';

const wisp = new Mrrowisp({
  port: 6001,
});
wisp.start();

export function wispServer(): any {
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
