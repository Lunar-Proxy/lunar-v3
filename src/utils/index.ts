import { tabs } from './tabs/index';
import { dropIcon, spinner, spinnerTimeout } from './tabs/favicon';
import { currentId, emit, frames, setFrameSrc, setTabUrl, urls } from './tabs/state';
import { cancelVisit, visit } from './tabs/navigation';
import configAPI from './config/config';
import { host } from './ui/shadow';
import { toggleChiiDevtools } from './chii';
import { initEnginePicker } from './search/enginePicker';
import { storageReady } from './storage';
import { internalAppUrl } from './build';
import { wrapper } from './proxy/backend';
import { warmProxyPrivacy } from './tabs/proxyPrivacy';
import './ui/settingsLoader';

await Promise.all([configAPI.init(), storageReady()]);
tabs.init();
initEnginePicker();

let proxyWarmed = false;
const warmProxy = () => {
  if (proxyWarmed) return;
  proxyWarmed = true;
  void wrapper.init().catch(() => undefined);
  warmProxyPrivacy();
};
window.addEventListener('pointerdown', warmProxy, { once: true, capture: true });
window.addEventListener('keydown', warmProxy, { once: true, capture: true });
if (typeof window.requestIdleCallback === 'function') {
  window.requestIdleCallback(() => warmProxy(), { timeout: 2500 });
} else {
  window.setTimeout(warmProxy, 1500);
}

window.addEventListener('message', event => {
  if (event.origin !== window.location.origin) return;
  const type = event.data?.type;
  if (type !== '_h1' && type !== '_h2' && type !== '_d1') return;
  const target = [...frames.entries()].find(([, frame]) => frame.contentWindow === event.source);
  if (!target) return;
  const [id, frame] = target;
  if (type === '_d1') {
    toggleChiiDevtools(frame);
    return;
  }
  if (type === '_h2') {
    const tracked = urls.get(id);
    if (tracked) {
      spinnerTimeout(id);
      void visit(id, frame, tracked).catch(() => spinner(id, false));
    }
    return;
  }
  const backButton = host.querySelector<HTMLElement>('[data-nav="back"]');
  if (id === currentId() && backButton && !backButton.hasAttribute('disabled')) {
    backButton.click();
    return;
  }
  spinnerTimeout(id);
  cancelVisit(id);
  setFrameSrc(frame, internalAppUrl('/new'));
  setTabUrl(id, '/new');
  dropIcon(id);
  emit(id, '/new');
});

host.querySelector('.open-tab')?.addEventListener('click', () => {
  tabs.newTab();
});

window.addEventListener('message', event => {
  if (event.origin !== location.origin) return;
  const data = event.data;
  if (data?.type !== '_n3' || typeof data.url !== 'string') return;
  let fromFrame = false;
  for (const frame of frames.values()) {
    if (frame.contentWindow === event.source) {
      fromFrame = true;
      break;
    }
  }
  if (!fromFrame) return;
  try {
    const url = new URL(data.url, location.origin);
    tabs.newTab(url.pathname + url.search);
  } catch {}
});

import('./search/search');
