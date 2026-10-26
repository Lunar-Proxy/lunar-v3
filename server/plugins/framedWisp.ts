import type { IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import { createFrameCodec, type FrameCodecConfig } from '../../src/utils/frame-codec';

const MAX_PAYLOAD = 4 * 1024 * 1024;
const MAX_QUEUED_BYTES = 8 * 1024 * 1024;

type QueuedMessage = { data: Buffer | string; binary: boolean; bytes: number };

function bytes(data: RawData): Buffer {
  if (data instanceof ArrayBuffer) return Buffer.from(data);
  if (Array.isArray(data)) return Buffer.concat(data);
  return data as Buffer;
}

function close(socket: WebSocket, code: number, reason: Buffer | string): void {
  if (socket.readyState !== WebSocket.OPEN && socket.readyState !== WebSocket.CONNECTING) return;
  if (
    code >= 1000 &&
    code < 5000 &&
    code !== 1004 &&
    code !== 1005 &&
    code !== 1006 &&
    code !== 1015
  ) {
    socket.close(code, reason);
  } else {
    socket.close();
  }
}

export function createFramedWispRouter(
  getWispPort: () => number | undefined,
  frameConfig: FrameCodecConfig,
): (request: IncomingMessage, socket: Socket, head: Buffer) => void {
  const server = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    maxPayload: MAX_PAYLOAD + 256,
  });

  return (request, socket, head) => {
    const port = getWispPort();
    if (!port) {
      socket.destroy();
      return;
    }

    server.handleUpgrade(request, socket, head, client => {
      const protocols = request.headers['sec-websocket-protocol']
        ?.split(',')
        .map(protocol => protocol.trim())
        .filter(Boolean);
      const headers = request.headers.origin ? { origin: request.headers.origin } : undefined;
      const upstream = new WebSocket(
        `ws://127.0.0.1:${port}${request.url || '/'}`,
        protocols?.length ? protocols : undefined,
        { headers, perMessageDeflate: false, maxPayload: MAX_PAYLOAD },
      );
      const codec = createFrameCodec(frameConfig);
      const queued: QueuedMessage[] = [];
      let queuedBytes = 0;

      const sendUpstream = (message: QueuedMessage) => {
        if (upstream.readyState !== WebSocket.OPEN) return;
        upstream.send(message.data, { binary: message.binary }, error => {
          if (error) close(client, 1011, 'Wisp send failed');
        });
      };

      client.on('message', (data, isBinary) => {
        try {
          const message = isBinary
            ? Buffer.from(codec.decode(bytes(data)))
            : bytes(data).toString();
          const size =
            typeof message === 'string' ? Buffer.byteLength(message) : message.byteLength;
          if (upstream.readyState === WebSocket.OPEN) {
            sendUpstream({ data: message, binary: isBinary, bytes: size });
            return;
          }
          if (upstream.readyState !== WebSocket.CONNECTING) return;
          queuedBytes += size;
          if (queuedBytes > MAX_QUEUED_BYTES) {
            close(client, 1009, 'Wisp queue is full');
            upstream.terminate();
            return;
          }
          queued.push({ data: message, binary: isBinary, bytes: size });
        } catch {
          close(client, 1002, 'Invalid framed message');
          upstream.terminate();
        }
      });

      upstream.on('open', () => {
        for (const message of queued.splice(0)) sendUpstream(message);
        queuedBytes = 0;
      });

      upstream.on('message', (data, isBinary) => {
        try {
          const message = isBinary
            ? Buffer.from(codec.encode(bytes(data)))
            : bytes(data).toString();
          client.send(message, { binary: isBinary }, error => {
            if (error) upstream.terminate();
          });
        } catch {
          close(client, 1011, 'Invalid Wisp response');
          upstream.terminate();
        }
      });

      upstream.on('close', (code, reason) => close(client, code, reason));
      upstream.on('error', () => close(client, 1011, 'Wisp connection failed'));
      client.on('close', () => upstream.close());
      client.on('error', () => upstream.terminate());
    });
  };
}
