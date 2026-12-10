import { tabs } from './tabs/index';
import { spinnerTimeout } from './tabs/favicon';
import { currentId, emit, frames, icons, setTabUrl } from './tabs/state';
import configAPI from './config/config';
import { host } from './ui/shadow';
import { toggleChiiDevtools } from './chii';
import { wrapper } from './proxy/backend';
import { initEnginePicker } from './search/enginePicker';
import { storageReady } from './storage';
import { internalAppUrl } from './build';

void wrapper.prepareServiceWorker().catch(() => null);

const warmProxy = () => {
  void wrapper.init().catch(() => null);
};
const idle = (
  window as Window & {
    requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
  }
).requestIdleCallback;
if (idle) idle(warmProxy, { timeout: 2500 });
else setTimeout(warmProxy, 1200);
await Promise.all([configAPI.init(), storageReady()]);
tabs.init();
initEnginePicker();

window.addEventListener('message', event => {
  if (event.origin !== window.location.origin) return;
  const type = event.data?.type;
  if (type !== '_h1' && type !== '_d1') return;
  const target = [...frames.entries()].find(([, frame]) => frame.contentWindow === event.source);
  if (!target) return;
  const [id, frame] = target;
  if (type === '_d1') {
    toggleChiiDevtools(frame);
    return;
  }
  const backButton = host.querySelector<HTMLElement>('[data-nav="back"]');
  if (id === currentId() && backButton && !backButton.hasAttribute('disabled')) {
    backButton.click();
    return;
  }
  spinnerTimeout(id);
  frame.src = internalAppUrl('/new');
  setTabUrl(id, '/new');
  icons.delete(id);
  emit(id, '/new');
});

host.querySelector('.open-tab')?.addEventListener('click', () => {
  tabs.newTab();
});

import('./search/search');
