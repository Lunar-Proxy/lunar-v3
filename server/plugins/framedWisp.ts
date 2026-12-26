import type { IncomingMessage } from 'node:http';
import { isIP } from 'node:net';
import type { Socket } from 'node:net';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import { createFrameCodec, type FrameCodecConfig } from '../../src/utils/proxy/frame-codec';

const MAX_PAYLOAD = 4 * 1024 * 1024;
const MAX_QUEUED_BYTES = 8 * 1024 * 1024;
const MAX_QUEUED_MESSAGES = 1024;
const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

type QueuedMessage = { data: Buffer | string; binary: boolean };

function bytes(data: RawData): Buffer {
  if (data instanceof ArrayBuffer) return Buffer.from(data);
  if (Array.isArray(data)) return Buffer.concat(data);
  return data as Buffer;
}

function close(socket: WebSocket, code: number, reason: Buffer | string): void {
  if (socket.readyState !== WebSocket.OPEN && socket.readyState !== WebSocket.CONNECTING) return;
  const validCode =
    code >= 1000 && code < 5000 && code !== 1004 && code !== 1005 && code !== 1006 && code !== 1015;
  const payload = typeof reason === 'string' ? Buffer.from(reason) : reason;
  try {
    if (validCode) socket.close(code, payload.subarray(0, 123));
    else socket.close();
  } catch {
    socket.terminate();
  }
}

function firstValidIp(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return '';
  const candidate = raw.split(',', 1)[0].trim();
  return isIP(candidate) ? candidate : '';
}

function forwardedFor(
  request: IncomingMessage,
  trustedProxies: readonly string[],
): string | undefined {
  const remote = request.socket.remoteAddress;
  if (!remote) return undefined;
  const direct = remote.replace(/^::ffff:/, '');
  const trusted = trustedProxies.some(proxy => proxy === remote || proxy === direct);
  if (!trusted) return remote;
  const cf = firstValidIp(request.headers['cf-connecting-ip']);
  if (cf) return cf;
  const xff = firstValidIp(request.headers['x-forwarded-for']);
  if (xff) return xff;
  const real = firstValidIp(request.headers['x-real-ip']);
  return real || remote;
}

export function createFramedWispRouter(
  getWispPort: () => number | undefined,
  frameConfig: FrameCodecConfig,
  trustedProxies: readonly string[] = ['127.0.0.1', '::1'],
): (request: IncomingMessage, socket: Socket, head: Buffer) => void {
  const server = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    maxPayload: MAX_PAYLOAD + 256,
  });

  const codec = createFrameCodec(frameConfig);

  return (request, socket, head) => {
    const origin = request.headers.origin;
    if (origin) {
      if (origin === 'null') {
        socket.destroy();
        return;
      }
      try {
        if (new URL(origin).host !== request.headers.host) {
          socket.destroy();
          return;
        }
      } catch {
        socket.destroy();
        return;
      }
    }

    const port = getWispPort();
    if (!port) {
      socket.destroy();
      return;
    }

    try {
      server.handleUpgrade(request, socket, head, client => {
        const protocols = [
          ...new Set(
            (request.headers['sec-websocket-protocol'] ?? '')
              .split(',')
              .map(protocol => protocol.trim())
              .filter(protocol => protocol && TOKEN.test(protocol)),
          ),
        ];
        const upstreamHeaders: Record<string, string> = {};
        if (request.headers.origin) upstreamHeaders.origin = request.headers.origin;
        const forwarded = forwardedFor(request, trustedProxies);
        if (forwarded) upstreamHeaders['x-forwarded-for'] = forwarded;
        let upstream: WebSocket;
        try {
          upstream = new WebSocket(
            `ws://127.0.0.1:${port}${request.url || '/'}`,
            protocols.length ? protocols : undefined,
            {
              headers: Object.keys(upstreamHeaders).length ? upstreamHeaders : undefined,
              perMessageDeflate: false,
              maxPayload: MAX_PAYLOAD,
            },
          );
        } catch {
          close(client, 1011, 'Wisp connection failed');
          return;
        }
        const queued: QueuedMessage[] = [];
        let queuedBytes = 0;

        const sendUpstream = (message: QueuedMessage) => {
          if (upstream.readyState !== WebSocket.OPEN) {
            close(client, 1011, 'Wisp connection lost');
            return;
          }
          const size =
            typeof message.data === 'string'
              ? Buffer.byteLength(message.data)
              : message.data.byteLength;
          if (upstream.bufferedAmount + size > MAX_QUEUED_BYTES) {
            close(client, 1011, 'Wisp is not keeping up');
            upstream.terminate();
            return;
          }
          upstream.send(message.data, { binary: message.binary }, error => {
            if (!error) return;
            close(client, 1011, 'Wisp send failed');
            upstream.terminate();
          });
        };

        client.on('message', (data, isBinary) => {
          try {
            const message = isBinary
              ? Buffer.from(codec.unseal(bytes(data)))
              : bytes(data).toString();
            const size =
              typeof message === 'string' ? Buffer.byteLength(message) : message.byteLength;
            if (upstream.readyState === WebSocket.OPEN) {
              sendUpstream({ data: message, binary: isBinary });
              return;
            }
            if (upstream.readyState !== WebSocket.CONNECTING) return;
            queuedBytes += size;
            if (queued.length >= MAX_QUEUED_MESSAGES || queuedBytes > MAX_QUEUED_BYTES) {
              close(client, 1009, 'Wisp queue is full');
              upstream.terminate();
              return;
            }
            queued.push({ data: message, binary: isBinary });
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
              ? Buffer.from(codec.seal(bytes(data)))
              : bytes(data).toString();
            if (client.bufferedAmount > MAX_QUEUED_BYTES) {
              close(client, 1011, 'Client is not keeping up');
              upstream.terminate();
              return;
            }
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
    } catch {
      socket.destroy();
    }
  };
}
