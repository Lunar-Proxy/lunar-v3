const KEEP_CACHE = /game|image|http-cache|mirror/i;

async function pruneCaches(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const names = await caches.keys();
    await Promise.allSettled(
      names.filter(name => !KEEP_CACHE.test(name)).map(name => caches.delete(name)),
    );
  } catch {}
}

export async function pruneStaleRegistrations(
  expected: string,
  update = true,
): Promise<void> {
  void pruneCaches();
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.allSettled(
      registrations.map(async registration => {
        const scripts = [registration.active, registration.waiting, registration.installing]
          .filter((worker): worker is ServiceWorker => Boolean(worker))
          .map(worker => worker.scriptURL);
        if (!scripts.length) return;
        if (scripts.includes(expected)) {
          if (!update) return;
          try {
            await registration.update();
          } catch {}
          return;
        }
        try {
          await registration.unregister();
        } catch {}
      }),
    );
  } catch {}
}
