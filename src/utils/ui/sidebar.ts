import { tabs } from '../tabs/api';
import { currentId, onUrl, urls } from '../tabs/state';
import { appendHost, host } from './shadow';
import sidebarCss from '../../styles/sidebar.css?inline';
import { ROUTE_ALIAS } from '../tabs/types';

const items: Record<string, { url: string; descendants?: boolean }> = {
  home: { url: '/new' },
  g4m: { url: '/games' },
};

let tooltipTimer: ReturnType<typeof setTimeout> | null = null;

const tooltipEl = document.createElement('span');
tooltipEl.className = 'sidebar-tooltip';
tooltipEl.setAttribute('aria-hidden', 'true');
const app = host.querySelector<HTMLElement>('#lunar-app');
if (app) app.append(tooltipEl);
else appendHost(tooltipEl);

const s = document.createElement('style');
s.textContent = sidebarCss;
appendHost(s);

const root = host;
function hideTooltip() {
  if (tooltipTimer) clearTimeout(tooltipTimer);
  tooltipTimer = null;
  tooltipEl.style.opacity = '0';
}

function showTooltip(el: HTMLElement) {
  if (tooltipTimer) clearTimeout(tooltipTimer);
  tooltipTimer = setTimeout(() => {
    const r = el.getBoundingClientRect();
    const below = el.dataset.tipPos === 'bottom';
    tooltipEl.textContent = el.dataset.tip!;
    tooltipEl.style.left = below ? `${r.left + r.width / 2}px` : `${r.right + 10}px`;
    tooltipEl.style.top = below ? `${r.bottom + 16}px` : `${r.top + r.height / 2}px`;
    tooltipEl.style.transform = below ? 'translateX(-50%)' : 'translateY(-50%)';
    tooltipEl.style.opacity = '1';
  }, 140);
}

root.addEventListener('mouseover', e => {
  const el = (e.target as Element).closest<HTMLElement>('[data-tip]');
  if (el) showTooltip(el);
  else hideTooltip();
});
root.addEventListener('focusin', e => {
  const el = (e.target as Element).closest<HTMLElement>('[data-tip]');
  if (el) showTooltip(el);
});
root.addEventListener('focusout', e => {
  if ((e.target as Element).closest<HTMLElement>('[data-tip]')) hideTooltip();
});
root.addEventListener('mouseleave', hideTooltip);

const sidebar = host.querySelector<HTMLElement>('#sidebar');
if (sidebar) {
  const btns = new Map<string, HTMLButtonElement>();

  sidebar.querySelectorAll<HTMLButtonElement>('[data-sidebar]').forEach(btn => {
    const key = btn.dataset.sidebar!;
    btns.set(key, btn);

    btn.addEventListener('click', () => {
      if (key === 'settings') {
        window.dispatchEvent(new CustomEvent('_s1'));
        return;
      }
      const item = items[key];
      if (!item) return;
      tabs.newTab(item.url);
    });
  });

  function updateActive() {
    const id = currentId();
    const url = id == null ? '' : routePath(urls.get(id) ?? '');
    btns.forEach((btn, key) => {
      const item = items[key];
      if (!item) return;
      const route = routePath(item.url);
      const active =
        !!url && (url === route || (item.descendants === true && url.startsWith(`${route}/`)));
      btn.dataset.active = String(active);
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
  }

  updateActive();
  onUrl(updateActive);
}

function routePath(raw: string): string {
  if (!raw) return '';
  try {
    const parsed = new URL(raw, window.location.origin);
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.origin !== window.location.origin
    )
      return '';

    const path =
      parsed.protocol === 'lunar:' && parsed.hostname
        ? `${ROUTE_ALIAS[parsed.hostname] ?? `/${parsed.hostname}`}${parsed.pathname}`
        : parsed.pathname;
    return path.replace(/\/+$/, '') || '/';
  } catch {
    return raw.split(/[?#]/, 1)[0].replace(/\/+$/, '') || '/';
  }
}
