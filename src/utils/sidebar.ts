import { tabs } from './tabs/api';
import { urls, currentId, onUrl } from './tabs/state';
import { appendHost, host } from './shadow.js';
import { open as openSettings } from './settings';

const items: Record<string, { url: string; match: (u: string) => boolean }> = {
  home: { url: '/new', match: u => u === '/new' },
  games: { url: '/gm', match: u => u === '/gm' },
  music: { url: '/music', match: u => u === '/music' },
  settings: { url: '/st', match: u => u === '/st' },
};

let tooltipTimer: ReturnType<typeof setTimeout> | null = null;

const tooltipEl = document.createElement('span');
tooltipEl.style.cssText = [
  'position:fixed',
  'padding:6px 10px',
  'border-radius:6px',
  'background:var(--color-bg-surface)',
  'color:var(--color-text-default)',
  'font-size:12px',
  'font-weight:500',
  'white-space:nowrap',
  'pointer-events:none',
  'opacity:0',
  'transform:translateY(-50%)',
  'transition:opacity 0.12s ease',
  'z-index:99999',
  'border:1px solid var(--color-bg-hover)',
  'box-shadow:0 10px 30px rgba(0,0,0,0.35)',
].join(';');
appendHost(tooltipEl);

const s = document.createElement('style');
s.textContent = `
[data-sidebar] {
  transition: color 0.12s, background-color 0.12s;
}
[data-sidebar]:hover {
  color: var(--color-text-default) !important;
  background: var(--color-bg-hover);
}
[data-sidebar][data-active="true"] {
  color: var(--color-text-default) !important;
  background: var(--color-bg-active);
}
#sidebar [data-sidebar="home"] {
  color: var(--color-blue) !important;
}
`;
appendHost(s);

const root = host();
root.addEventListener('mouseover', e => {
  const el = (e.target as Element).closest<HTMLElement>('[data-tip]');
  if (tooltipTimer) clearTimeout(tooltipTimer);
  if (!el) {
    tooltipEl.style.opacity = '0';
    return;
  }
  tooltipTimer = setTimeout(() => {
    const r = el.getBoundingClientRect();
    const below = el.dataset.tipPos === 'bottom';
    tooltipEl.textContent = el.dataset.tip!;
    tooltipEl.style.left = below ? `${r.left + r.width / 2}px` : `${r.right + 10}px`;
    tooltipEl.style.top = below ? `${r.bottom + 16}px` : `${r.top + r.height / 2}px`;
    tooltipEl.style.transform = below ? 'translateX(-50%)' : 'translateY(-50%)';
    tooltipEl.style.opacity = '1';
  }, 140);
});
root.addEventListener('mouseleave', () => {
  if (tooltipTimer) clearTimeout(tooltipTimer);
  tooltipEl.style.opacity = '0';
});

const sidebar = host().querySelector<HTMLElement>('#sidebar');
if (sidebar) {
  const btns = new Map<string, HTMLButtonElement>();

  sidebar.querySelectorAll<HTMLButtonElement>('[data-sidebar]').forEach(btn => {
    const key = btn.dataset.sidebar!;
    btns.set(key, btn);

    btn.addEventListener('click', () => {
      if (key === 'settings') {
        openSettings();
        return;
      }

      const item = items[key];
      if (!item) return;
      tabs.newTab(item.url);
    });
  });

  function updateActive() {
    const id = currentId();
    const url = id != null ? urls.get(id) : '';
    btns.forEach((btn, key) => {
      const item = items[key];
      if (!item) return;
      const active = url ? item.match(url) : false;
      btn.dataset.active = String(active);
    });
  }

  updateActive();
  onUrl(updateActive);
}
