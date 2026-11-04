import configAPI from './config/config';
import { tryServer } from './config/ping';
import { engineForUrl, engineIconUrl } from './searchEngines';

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
  (window.parent as any).lunarGo?.(url);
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
  if (bm.icon && bm.icon.startsWith('<svg')) return bm.icon;
  if (bm.icon && bm.icon.startsWith('data:'))
    return `<img src="${bm.icon}" alt="" class="w-6 h-6" />`;
  if (bm.icon && iconMap[bm.icon]) return iconMap[bm.icon];
  return '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>';
}

function render(bookmarks: Bookmark[]) {
  const container = document.getElementById('shortcuts');
  if (!container) return;
  container.innerHTML = '';
  for (const bm of bookmarks) {
    const a = document.createElement('a');
    a.className = 'flex flex-col items-center gap-3 no-underline cursor-pointer group';
    a.innerHTML = `
      <div class="relative rounded-xl bg-bg-overlay border border-bg-surface flex items-center justify-center text-text-muted hover:border-text-subtle transition-colors duration-150" style="width:56px;height:56px;">
        ${iconHtml(bm)}
      </div>
      <span class="max-w-full truncate text-xs text-text-muted group-hover:text-text-default">${bm.title}</span>
    `;
    a.addEventListener('click', e => {
      e.preventDefault();
      go(bm.url);
    });
    container.appendChild(a);
  }
}

render(defaults);

const input = document.getElementById('input') as HTMLInputElement | null;
const searchSubmit = document.getElementById('search-submit');
const engineIcon = document.getElementById('new-engine-icon') as HTMLImageElement | null;
const syncSearchEngine = (url: string) => {
  const engine = engineForUrl(url);
  if (input) input.placeholder = `Search with ${engine.name} or enter a URL`;
  if (engineIcon) {
    engineIcon.src = engineIconUrl(engine);
    engineIcon.alt = `${engine.name} logo`;
    engineIcon.onerror = () => {
      engineIcon.removeAttribute('src');
      engineIcon.alt = engine.name.slice(0, 1);
    };
  }
};

void configAPI.get('engine').then(value => {
  syncSearchEngine(typeof value === 'string' ? value : '');
});

window.addEventListener('message', event => {
  if (event.source !== window.parent || event.data?.type !== 'lunar:search-engine-changed') return;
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

// Open the external repo link without exposing its target in the DOM.
// The anchor carries an encoded (reversed+base64) value in data-gh and has no
// href attribute, so `a[href*="proxy"]`-style selectors and plain href reads
// never see the destination at rest. Decode + open happens only on interaction.
function openExternalFromData(el: HTMLElement): void {
  const raw = el.getAttribute('data-gh');
  if (!raw) return;
  try {
    const url = atob(raw).split('').reverse().join('');
    if (/^https?:\/\//i.test(url)) window.open(url, '_blank', 'noopener');
  } catch {
    /* ignore malformed payloads */
  }
}
const ghLink = document.querySelector<HTMLElement>('#v-area a[data-gh]');
if (ghLink) {
  ghLink.addEventListener('click', e => {
    e.preventDefault();
    openExternalFromData(ghLink);
  });
  ghLink.addEventListener('keydown', e => {
    if ((e as KeyboardEvent).key === 'Enter') openExternalFromData(ghLink);
  });
}

const wispEl = document.getElementById('wisp-ms');
if (wispEl) {
  const ping = async () => {
    const url = (await configAPI.get('wisp')) as string | undefined;
    const ms = await tryServer(url || '');
    wispEl.textContent = `server · ${typeof ms === 'number' ? `${ms}ms` : 'unreachable'}`;
  };
  void ping();
}
