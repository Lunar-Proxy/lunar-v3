import { tabs } from './tabs/index';
import configAPI from './config/config';
import { host } from './shadow.js';

await configAPI.init();
tabs.init();

host().querySelector('.new-tab')?.addEventListener('click', () => {
  tabs.newTab();
});

(window as unknown as { tabs: typeof tabs }).tabs = tabs;

import('./search');
import('./settings');
