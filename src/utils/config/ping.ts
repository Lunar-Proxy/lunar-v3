const TIMEOUT_MS = 3000;

export async function tryServer(url: string): Promise<number | '-'> {
  return new Promise(resolve => {
    const start = Date.now();
    let socket: WebSocket;
    try {
      socket = new WebSocket(url);
    } catch {
      resolve('-');
      return;
    }

    let settled = false;
    const finish = (result: number | '-') => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        socket.close();
      } catch {}
      resolve(result);
    };
    const timer = setTimeout(() => finish('-'), TIMEOUT_MS);

    socket.onopen = () => finish(Date.now() - start);
    socket.onerror = () => finish('-');
    socket.onclose = () => finish('-');
  });
}
