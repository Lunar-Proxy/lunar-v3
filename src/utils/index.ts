import { tabs } from './tabs/index';
import { spinnerTimeout } from './tabs/favicon';
import { emit, frames, icons, setTabUrl } from './tabs/state';
import configAPI from './config/config';
import { host } from './shadow';
import { toggleChiiDevtools } from './chii';
import { wrapper } from './backend';
import { initEnginePicker } from './enginePicker';

void wrapper.prepareServiceWorker().catch(() => null);
await configAPI.init();
tabs.init();
initEnginePicker();

window.addEventListener('message', event => {
  const type = event.data?.type;
  if (type !== 'lunar:scramjet-error-home' && type !== 'lunar:toggle-chii-devtools') return;
  const target = [...frames.entries()].find(([, frame]) => frame.contentWindow === event.source);
  if (!target) return;
  const [id, frame] = target;
  if (type === 'lunar:toggle-chii-devtools') {
    toggleChiiDevtools(frame);
    return;
  }
  spinnerTimeout(id);
  frame.src = '/new';
  setTabUrl(id, '/new');
  icons.delete(id);
  emit(id, '/new');
});

host()
  .querySelector('.new-tab')
  ?.addEventListener('click', () => {
    tabs.newTab();
  });

(window as unknown as { tabs: typeof tabs }).tabs = tabs;

import('./search');
