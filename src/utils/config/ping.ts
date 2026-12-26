import { nativeWebSocket } from '../proxy/frame-codec';

const TIMEOUT_MS = 3000;

export async function tryServer(url: string, timeoutMs = TIMEOUT_MS): Promise<number | '-'> {
  return new Promise(resolve => {
    const start = Date.now();
    let socket: WebSocket;
    try {
      const SocketCtor = nativeWebSocket();
      socket = new SocketCtor(url);
    } catch {
      resolve('-');
      return;
    }

    let settled = false;
    let timer: ReturnType<typeof setTimeout>;
    const finish = (result: number | '-') => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        socket.close();
      } catch {}
      resolve(result);
    };
    timer = setTimeout(() => finish('-'), timeoutMs);

    socket.onopen = () => finish(Date.now() - start);
    socket.onerror = () => finish('-');
    socket.onclose = () => finish('-');
  });
}
