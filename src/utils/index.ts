import { tabs } from './tabs/index';
import { spinnerTimeout } from './tabs/favicon';
import { emit, frames, icons, setTabUrl } from './tabs/state';
import configAPI from './config/config';
import { host } from './ui/shadow';
import { toggleChiiDevtools } from './chii';
import { wrapper } from './proxy/backend';
import { initEnginePicker } from './search/enginePicker';

void wrapper.prepareServiceWorker().catch(() => null);
await configAPI.init();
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
  spinnerTimeout(id);
  frame.src = '/new';
  setTabUrl(id, '/new');
  icons.delete(id);
  emit(id, '/new');
});

host.querySelector('.open-tab')?.addEventListener('click', () => {
  tabs.newTab();
});

import('./search/search');
