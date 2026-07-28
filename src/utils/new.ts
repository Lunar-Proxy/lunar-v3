import configAPI from './config/config';

interface Bookmark {
  title: string;
  url: string;
  icon: string;
}

const defaults: Bookmark[] = [
  { title: 'Games', url: 'lunar://gm', icon: 'calculator' },
  { title: 'Music', url: 'lunar://music', icon: 'music' },
];

function normalizeBookmarks(bookmarks: Bookmark[]) {
  return bookmarks
    .filter(bm => bm.url !== 'lunar://i')
    .map(bm => (bm.url === 'lunar://gm' && bm.title === 'Math' ? { ...bm, title: 'Games' } : bm));
}

function go(url: string) {
  const parentBody = (window.parent as any).document?.body as HTMLElement | undefined;
  const shadowRoot = parentBody?.shadowRoot;
  const barInput = shadowRoot?.querySelector('.url-field') as HTMLInputElement | null;
  if (barInput) {
    barInput.value = url;
    barInput.focus();
    barInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  }
}

const iconMap: Record<string, string> = {
  'gamepad-2':
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="6" x2="10" y1="12" y2="12"/><line x1="8" y1="10" x2="8" y2="14"/><line x1="15" y1="13" x2="15.01" y2="13"/><line x1="18" y1="11" x2="18.01" y2="11"/><rect width="20" height="12" x="2" y="6" rx="2"/></svg>',
  sparkles:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/></svg>',
  music:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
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
        <button data-delete class="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-bg-hover border border-bg-surface flex items-center justify-center text-text-subtle hover:text-text-default opacity-0 group-hover:opacity-100 transition-opacity duration-150 cursor-pointer" style="z-index:5;">
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
        </button>
      </div>
      <span style="font-family:'Inter',sans-serif" class="text-[15px] text-text-subtle max-w-[80px] truncate">${bm.title}</span>
    `;
    const del = a.querySelector<HTMLButtonElement>('[data-delete]');
    if (del) {
      del.addEventListener('click', async e => {
        e.preventDefault();
        e.stopPropagation();
        const stored = (await configAPI.bookmarks.getItem<Bookmark[]>('list')) || defaults;
        const updated = stored.filter(b => b.url !== bm.url);
        await configAPI.bookmarks.setItem('list', updated.length ? updated : defaults);
        a.remove();
      });
    }
    a.addEventListener('click', e => {
      if ((e.target as Element)?.closest('[data-delete]')) return;
      e.preventDefault();
      go(bm.url);
    });
    container.appendChild(a);
  }
}

render(defaults);
configAPI.bookmarks.getItem<Bookmark[]>('list').then(stored => {
  if (stored && stored.length) {
    const normalized = normalizeBookmarks(stored);
    render(normalized);
    void configAPI.bookmarks.setItem('list', normalized);
  } else configAPI.bookmarks.setItem('list', defaults);
});

const input = document.getElementById('input') as HTMLInputElement | null;
if (input) {
  input.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      const q = input.value.trim();
      if (!q) return;
      go(q);
    }
  });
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
