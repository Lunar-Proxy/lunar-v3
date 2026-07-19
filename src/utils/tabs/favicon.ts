import { transport, iconEndpoint, icons, store, jobs, findTab, replaceIcons } from './state';

const reqs = new Map<number, number>();

function isCurrent(id: number, req: number): boolean {
  return reqs.get(id) === req;
}

function applyIcon(id: number, html: string) {
  const el = findTab(id)?.querySelector<HTMLElement>('[data-tab-icon]');
  if (!el) return;
  el.innerHTML = html;
}

export function spinner(id: number, on: boolean) {
  const b = findTab(id);
  if (!b) return;
  b.dataset.loading = String(on);
  const html = on
    ? `<svg data-lucide="loader-2" style="animation:tab-spin 700ms linear infinite"></svg>`
    : icons.get(id)
      ? `<img data-tab-favicon src="${icons.get(id)}" alt="" onerror="this.style.display='none'" />`
      : `<svg data-lucide="globe"></svg>`;
  applyIcon(id, html);
  replaceIcons?.(b);
}

export function spinnerTimeout(id: number) {
  spinner(id, true);
  setTimeout(() => {
    if (findTab(id)?.dataset.loading === 'true') spinner(id, false);
  }, 5000);
}

export async function fetchIcon(id: number, pageUrl: string) {
  const req = (reqs.get(id) ?? 0) + 1;
  reqs.set(id, req);

  const done = () => {
    if (isCurrent(id, req)) spinner(id, false);
  };

  try {
    const origin = new URL(pageUrl).origin;
    const hit = store.get(origin);

    if (hit) {
      if (!isCurrent(id, req)) return;
      icons.set(id, hit);
      done();
      return;
    }

    const wait = jobs.get(origin);
    if (wait) {
      const blobUrl = await wait;
      if (!blobUrl || !isCurrent(id, req)) {
        done();
        return;
      }
      icons.set(id, blobUrl);
      done();
      return;
    }

    const client = await transport();

    const task = (async (): Promise<string | null> => {
      const res = await Promise.race([
        client.request(new URL(`${iconEndpoint}${origin}`), 'GET', null, [], undefined),
        new Promise<null>(r => setTimeout(() => r(null), 1500)),
      ]);

      if (!res || res.status >= 400) return null;
      const blob = await new Response(res.body).blob();
      if (!blob.size) return null;

      const blobUrl = URL.createObjectURL(blob);
      store.set(origin, blobUrl);
      return blobUrl;
    })();

    jobs.set(origin, task);
    const blobUrl = await task;
    jobs.delete(origin);
    if (!blobUrl || !isCurrent(id, req)) {
      done();
      return;
    }
    icons.set(id, blobUrl);
    done();
  } catch {
    done();
  }
}
