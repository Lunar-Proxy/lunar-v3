type AnyPromise = Promise<unknown>;

async function settle(ops: AnyPromise[]): Promise<void> {
  const results = await Promise.allSettled(
    ops.map(op =>
      Promise.race([op, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 2000))]),
    ),
  );
  for (const r of results) if (r.status === 'rejected') console.warn('wipe op failed:', r.reason);
}

async function clearPass(): Promise<void> {
  try {
    localStorage.clear();
  } catch {}
  try {
    sessionStorage.clear();
  } catch {}

  if ('serviceWorker' in navigator) {
    const regs = await navigator.serviceWorker.getRegistrations();
    await settle(regs.map(r => r.unregister()));
  }

  try {
    const names = await caches.keys();
    await settle(names.map(n => caches.delete(n)));
  } catch {}

  try {
    if (typeof indexedDB.databases === 'function') {
      const dbs = await indexedDB.databases();
      await settle(
        dbs.flatMap(db =>
          db.name !== undefined
            ? [
                new Promise<void>(r => {
                  const req = indexedDB.deleteDatabase(db.name!);
                  req.onsuccess = req.onerror = () => r();
                }),
              ]
            : [],
        ),
      );
    }
  } catch {}

  try {
    const root = (await navigator.storage.getDirectory()) as any;
    const names: string[] = [];
    for await (const name of root.keys()) names.push(name);
    await settle(names.map((n: string) => root.removeEntry(n, { recursive: true })));
  } catch {}

  try {
    const mgr = (navigator as any).storageBuckets;
    if (mgr?.keys && mgr.delete) {
      const names: string[] = await mgr.keys();
      await settle(names.map((n: string) => mgr.delete(n)));
    }
  } catch {}

  try {
    if (!('cookieStore' in globalThis)) {
      for (const entry of document.cookie.split(';')) {
        const name = entry.split('=')[0]?.trim();
        if (name) document.cookie = `${name}=; Max-Age=0; path=/`;
      }
    } else {
      const cookies = await (cookieStore as any).getAll();
      await settle(
        cookies.flatMap((c: any) =>
          c.name ? [(cookieStore as any).delete({ name: c.name, domain: c.domain, path: c.path })] : [],
        ),
      );
    }
  } catch {}
}

export async function wipeAllStorage(): Promise<void> {
  for (let pass = 0; pass < 3; pass++) {
    await clearPass();
    await new Promise(r => setTimeout(r, 50));
  }
}
