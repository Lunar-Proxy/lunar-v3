import { tabs } from './tabs/api';
import { urls, currentId, onUrl, shadow } from './tabs/state';
import { open as openSettings } from './settings';

const items: Record<string, { url: string; match: (u: string) => boolean }> = {
  home: { url: '/new', match: u => u === '/new' },
  games: { url: '/gm', match: u => u === '/gm' },
  music: { url: '/music', match: u => u === '/music' },
  settings: { url: '/st', match: u => u === '/st' },
};

const tooltips: Record<string, string> = {
  home: 'Home',
  games: 'Games',
  music: 'Music',
  settings: 'Settings',
};

let currentTooltip: HTMLElement | null = null;
let tooltipTimer: ReturnType<typeof setTimeout> | null = null;

const tooltipEl = document.createElement('span');
tooltipEl.style.cssText = [
  'position:fixed',
  'padding:4px 10px',
  'border-radius:6px',
  'background:#2a273f',
  'color:#e0def4',
  'font-size:12px',
  'font-weight:500',
  'white-space:nowrap',
  'pointer-events:none',
  'opacity:0',
  'transform:translateY(-2px)',
  'transition:opacity 0.15s ease,transform 0.2s cubic-bezier(0.34,1.56,0.64,1)',
  'z-index:99999',
  'border:1px solid #26233a',
  'box-shadow:0 4px 12px rgba(0,0,0,0.3)',
].join(';');
shadow.appendChild(tooltipEl);

const s = document.createElement('style');
s.textContent = `
[data-sidebar]:hover {
  color: #fff !important;
}
[data-sidebar][data-active="true"]:hover {
  filter: brightness(1.4);
}
`;
shadow.appendChild(s);

const sidebar = shadow.querySelector<HTMLElement>('#sidebar');
if (sidebar) {
  const btns = new Map<string, HTMLButtonElement>();

  sidebar.querySelectorAll<HTMLButtonElement>('[data-sidebar]').forEach(btn => {
    const key = btn.dataset.sidebar!;
    btns.set(key, btn);

    btn.addEventListener('mouseenter', () => {
      if (tooltipTimer) clearTimeout(tooltipTimer);
      tooltipTimer = setTimeout(() => {
        const rect = btn.getBoundingClientRect();
        tooltipEl.textContent = tooltips[key] ?? key;
        tooltipEl.style.left = `${rect.right + 10}px`;
        tooltipEl.style.top = `${rect.top + rect.height / 2}px`;
        tooltipEl.style.transform = 'translateY(-50%) translateX(-4px)';
        tooltipEl.style.opacity = '0';
        requestAnimationFrame(() => {
          tooltipEl.style.opacity = '1';
          tooltipEl.style.transform = 'translateY(-50%) translateX(0)';
        });
      }, 200);
    });

    btn.addEventListener('mouseleave', () => {
      if (tooltipTimer) {
        clearTimeout(tooltipTimer);
        tooltipTimer = null;
      }
      tooltipEl.style.opacity = '0';
      tooltipEl.style.transform = 'translateY(-50%) translateX(-4px)';
    });

    btn.addEventListener('click', () => {
      if (key === 'settings') {
        openSettings();
        return;
      }
      const item = items[key];
      if (!item) return;
      const id = currentId();
      const curUrl = id != null ? urls.get(id) : '';
      if (curUrl && item.match(curUrl)) return;
      tabs.newTab(item.url);
      setTimeout(updateActive, 50);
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
      btn.classList.toggle('text-text-default', active);
      btn.style.color = active ? '#c4a7e7' : '';
      let bar = btn.querySelector<HTMLElement>('.sb-bar');
      if (active && !bar) {
        bar = document.createElement('span');
        bar.className = 'sb-bar';
        bar.style.cssText =
          'position:absolute;left:-6px;top:50%;width:2px;height:16px;border-radius:0 2px 2px 0;background:#c4a7e7;pointer-events:none;opacity:0;transform:translateY(-50%) scaleY(0.3);transition:opacity 0.15s,transform 0.25s cubic-bezier(0.34,1.56,0.64,1);';
        btn.appendChild(bar);
        requestAnimationFrame(() => {
          bar!.style.opacity = '1';
          bar!.style.transform = 'translateY(-50%) scaleY(1)';
        });
      } else if (!active && bar) {
        bar.style.opacity = '0';
        bar.style.transform = 'translateY(-50%) scaleY(0.3)';
        setTimeout(() => bar?.remove(), 250);
      }
    });
  }

  updateActive();
  setTimeout(updateActive, 100);
  onUrl(updateActive);
}
