import { currentId, scramFrames, frames, urls, shadow, icons, titles, onUrl, frameTitle, tryDecodeURI, emit } from './state';
import { INTERNAL_PROTOS, INTERNAL_LABELS, type InternalRoute } from './types';
import { spinner, fetchIcon } from './favicon';
import { currentUrl } from './navigation';
import configAPI from '../config/config';

const back = shadow.querySelector('[data-nav="back"]');
const forward = shadow.querySelector('[data-nav="forward"]');
const reload = shadow.querySelector('[data-nav="reload"]');

const INTERNAL_TRACKED_TO_PROTO = new Map(Object.entries(INTERNAL_PROTOS));

function navAction(id: number, fn: () => void) {
  spinner(id, true);
  const iframe = frames.get(id);
  const onNav = () => {
    spinner(id, false);
    iframe?.removeEventListener('load', onNav);
    iframe?.removeEventListener('pageshow', onNav);

    const tracked = urls.get(id);
    if (tracked && (INTERNAL_PROTOS as any)[tracked]) {
      return;
    }
    if (iframe) {
      let frameUrl = '';
      try { frameUrl = iframe.contentWindow?.location.href || ''; } catch {}
      const effectiveUrl = frameUrl && !frameUrl.startsWith('about:') ? frameUrl : tracked;
      const display = effectiveUrl ? (tryDecodeURI(effectiveUrl) ?? effectiveUrl) : null;
      if (display) {
        void fetchIcon(id, display);
        emit(id, display);
      }
      const t = frameTitle(id, iframe);
      if (t) {
        const el = shadow.querySelector<HTMLElement>('button[data-id="' + id + '"] [data-title]');
        if (el) { el.textContent = t; titles.set(id, t); }
      }
    }
  };
  iframe?.addEventListener('load', onNav);
  iframe?.addEventListener('pageshow', onNav);
  fn();
  setTimeout(() => {
    spinner(id, false);
    iframe?.removeEventListener('load', onNav);
    iframe?.removeEventListener('pageshow', onNav);
  }, 8000);
}

back?.addEventListener('click', () => {
  const id = currentId();
  if (id == null) return;
  const iframe = frames.get(id);
  if (iframe?.contentWindow?.history) {
    navAction(id, () => {
      try {
        iframe.contentWindow?.history.back();
      } catch {}
    });
  }
});

forward?.addEventListener('click', () => {
  const id = currentId();
  if (id == null) return;
  const iframe = frames.get(id);
  if (iframe?.contentWindow?.history) {
    navAction(id, () => {
      try {
        iframe.contentWindow?.history.forward();
      } catch {}
    });
  }
});

reload?.addEventListener('click', () => {
  const id = currentId();
  if (id == null) return;
  const scramFrame = scramFrames.get(id);
  if (scramFrame) {
    navAction(id, () => scramFrame.reload());
  } else {
    const iframe = frames.get(id);
    if (iframe) {
      navAction(id, () => {
        try {
          iframe.contentWindow?.location.reload();
        } catch {}
      });
    }
  }
});

const bookmarkBtn = shadow.querySelector('[data-bookmark]') as HTMLElement | null;

const bmStyle = document.createElement('style');
bmStyle.textContent =
  '[data-bookmark].bm-filled { color: #c4a7e7 } [data-bookmark].bm-filled svg path { fill: #c4a7e7; stroke: #c4a7e7; }';
shadow.appendChild(bmStyle);

function urlsMatch(a: string, b: string): boolean {
  try {
    const ua = new URL(a),
      ub = new URL(b);
    if (
      ua.origin !== ub.origin ||
      ua.host !== ub.host ||
      ua.pathname.replace(/\/$/, '') !== ub.pathname.replace(/\/$/, '')
    )
      return false;
    const pa = new URLSearchParams(ua.search),
      pb = new URLSearchParams(ub.search);
    if (pa.size !== pb.size) return false;
    for (const [k, v] of pa) if (pb.get(k) !== v) return false;
    return true;
  } catch {
    return a.replace(/\/$/, '') === b.replace(/\/$/, '');
  }
}

let bookmarkVersion = 0;

function applyBookmarkState(filled: boolean) {
  if (!bookmarkBtn) return;
  bookmarkBtn.classList.toggle('bm-filled', filled);
}

async function updateBookmarkState(url: string) {
  if (!bookmarkBtn) return;
  const requestVersion = ++bookmarkVersion;
  const list = (await configAPI.bookmarks.getItem<any[]>('list')) || [];
  if (requestVersion !== bookmarkVersion) return;
  applyBookmarkState(list.some(b => urlsMatch(b.url, url)));
}

bookmarkBtn?.addEventListener('mousedown', (e: Event) => {
  e.preventDefault();
  e.stopPropagation();
});

bookmarkBtn?.addEventListener('click', async (e: Event) => {
  e.stopPropagation();
  let url = currentUrl();
  if (!url) return;

  const id = currentId();
  const tracked = id != null ? urls.get(id) : '';
  const proto = tracked ? INTERNAL_TRACKED_TO_PROTO.get(tracked) : null;
  if (proto) {
    url = proto;
  } else if (url.startsWith('lunar://')) {
    return;
  }

  const list = (await configAPI.bookmarks.getItem<any[]>('list')) || [];
  const idx = list.findIndex(b => urlsMatch(b.url, url));
  if (idx >= 0) {
    list.splice(idx, 1);
    await configAPI.bookmarks.setItem('list', list);
    applyBookmarkState(false);
  } else {
    const title = (id != null ? titles.get(id) : '') || url;
    let icon = '';
    if (id != null) {
      const blobUrl = icons.get(id);
      if (blobUrl) {
        try {
          const res = await fetch(blobUrl);
          const blob = await res.blob();
          icon = await new Promise(r => {
            const f = new FileReader();
            f.onloadend = () => r(f.result as string);
            f.readAsDataURL(blob);
          });
        } catch {}
      }
    }
    list.push({ title, url, icon });
    await configAPI.bookmarks.setItem('list', list);
    applyBookmarkState(true);
  }
});

onUrl((_id, url) => {
  updateBookmarkState(url);
});
