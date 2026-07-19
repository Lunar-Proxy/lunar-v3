export async function tryServer(url: string): Promise<number | '-'> {
  return new Promise(resolve => {
    const start = Date.now();
    const ws = new WebSocket(url);
    const t = setTimeout(() => {
      ws.close();
      resolve('-');
    }, 3000);
    ws.onopen = () => {
      clearTimeout(t);
      ws.close();
      resolve(Date.now() - start);
    };
    ws.onerror = () => {
      clearTimeout(t);
      resolve('-');
    };
  });
}
