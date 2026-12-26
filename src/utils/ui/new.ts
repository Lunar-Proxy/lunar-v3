import configAPI from '../config/config';
import { tryServer } from '../config/ping';
import { engineForUrl, engineIconUrl } from '../search/searchEngines';
import { escapeHtml as esc } from '../html';
import { subEncode } from './fontsub';

interface Bookmark {
  title: string;
  url: string;
  icon: string;
}

const defaults: Bookmark[] = [
  { title: 'YouTube', url: 'https://www.youtube.com', icon: 'circle-play' },
  { title: 'Reddit', url: 'https://www.reddit.com', icon: 'message-circle' },
  { title: 'Wikipedia', url: 'https://www.wikipedia.org', icon: 'book-open' },
  { title: 'Google', url: 'https://www.google.com', icon: 'search' },
  { title: 'GitHub', url: 'https://github.com', icon: 'code' },
];

let navigating = false;

function go(url: string) {
  if (navigating) return;
  navigating = true;
  setTimeout(() => (navigating = false), 1500);
  window.parent.postMessage({ type: '_n1', url }, window.location.origin);
}

const iconMap: Record<string, string> = {
  search:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
  code: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/></svg>',
  'circle-play':
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 9.003a1 1 0 0 1 1.517-.859l4.997 2.997a1 1 0 0 1 0 1.718l-4.997 2.997A1 1 0 0 1 9 14.996z"/><circle cx="12" cy="12" r="10"/></svg>',
  'book-open':
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v16"/><path d="M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z"/></svg>',
  'message-circle':
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719"/></svg>',
  'gamepad-2':
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="6" x2="10" y1="12" y2="12"/><line x1="8" y1="10" x2="8" y2="14"/><line x1="15" y1="13" x2="15.01" y2="13"/><line x1="18" y1="11" x2="18.01" y2="11"/><rect width="20" height="12" x="2" y="6" rx="2"/></svg>',
  sparkles:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/></svg>',
};

function iconHtml(bm: Bookmark): string {
  if (bm.icon && bm.icon.startsWith('data:image/'))
    return `<img src="${esc(bm.icon)}" alt="" class="w-6 h-6" />`;
  if (bm.icon && iconMap[bm.icon]) return iconMap[bm.icon];
  return '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>';
}

function render(bookmarks: Bookmark[]) {
  const container = document.getElementById('shortcuts');
  if (!container) return;
  container.innerHTML = '';
  for (const bm of bookmarks) {
    const a = document.createElement('a');
    a.href = bm.url;
    a.title = bm.title;
    a.className = 'group flex min-w-0 flex-col items-center gap-2 no-underline';
    a.innerHTML = `
      <div class="shortcut-icon relative flex h-14 w-14 items-center justify-center rounded-lg border border-bg-surface bg-bg-overlay text-text-muted transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:border-bg-active group-hover:text-text-default motion-reduce:transition-none">
        ${iconHtml(bm)}
      </div>
      <span class="max-w-full truncate text-xs text-text-muted group-hover:text-text-default">${esc(bm.title)}</span>
    `;
    a.addEventListener('click', e => {
      e.preventDefault();
      go(bm.url);
    });
    container.appendChild(a);
  }
}

render(defaults);

const quote = document.getElementById('quote');
void configAPI.get('showQuote').then(value => {
  if (quote) quote.hidden = value === false;
});

const input = document.getElementById('input') as HTMLInputElement | null;
const searchSubmit = document.getElementById('search-submit');
const engineIcon = document.getElementById('new-engine-icon') as HTMLImageElement | null;
const syncSearchEngine = (url: string) => {
  const engine = engineForUrl(url);
  if (input) input.placeholder = subEncode(`Search with ${engine.name} or enter a URL`);
  if (engineIcon) {
    const source = engineIconUrl(engine);
    const fallback = () => {
      engineIcon.removeAttribute('src');
      engineIcon.alt = engine.name.slice(0, 1);
    };
    engineIcon.alt = `${engine.name} logo`;
    if (source) {
      engineIcon.src = source;
      engineIcon.onerror = fallback;
    } else {
      fallback();
    }
  }
};

void configAPI.get('engine').then(value => {
  syncSearchEngine(typeof value === 'string' ? value : '');
});

window.addEventListener('message', event => {
  if (event.origin !== location.origin || event.source !== window.parent) return;
  if (event.data?.type === '_q1') {
    if (quote) quote.hidden = event.data.show === false;
    return;
  }
  if (event.data?.type !== '_e1') return;
  if (typeof event.data.engineUrl === 'string') syncSearchEngine(event.data.engineUrl);
});

if (input) {
  const submit = () => {
    const q = input.value.trim();
    if (q) go(q);
  };
  input.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Enter') submit();
  });
  searchSubmit?.addEventListener('click', submit);
}

const vBtn = document.getElementById('v-btn');
const vPanel = document.getElementById('v-panel');
const vArea = document.getElementById('v-area');
if (vBtn && vPanel && vArea) {
  let open = false;
  vBtn.addEventListener('click', () => {
    open = !open;
    vPanel.classList.toggle('hidden', !open);
  });
  document.addEventListener('click', (e: Event) => {
    const target = e.target as Node;
    if (open && !vArea.contains(target)) {
      open = false;
      vPanel.classList.add('hidden');
    }
  });
}

function openExternalFromData(el: HTMLElement): void {
  const raw = el.dataset.link;
  if (!raw) return;
  try {
    const url = atob(raw).split('').reverse().join('');
    if (/^https?:\/\//i.test(url)) window.open(url, '_blank', 'noopener');
  } catch {}
}

document.querySelectorAll<HTMLElement>('#v-area a[data-link]').forEach(link => {
  link.addEventListener('click', e => {
    e.preventDefault();
    openExternalFromData(link);
  });
  link.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    openExternalFromData(link);
  });
});

const wispEl = document.getElementById('wisp-ms');
if (wispEl) {
  wispEl.textContent = 'server · loading…';
  const ping = async () => {
    const url = (await configAPI.get('relay')) as string | undefined;
    const ms = await tryServer(url || '');
    wispEl.textContent = `server · ${typeof ms === 'number' ? `${ms}ms` : 'unreachable'}`;
  };
  void ping();
}
