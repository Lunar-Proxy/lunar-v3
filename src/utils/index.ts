import { tabs } from './tabs/index';
import configAPI from './config/config';
import { shadow } from './tabs/state';

await configAPI.init();
tabs.init();

shadow().querySelector('.new-tab')?.addEventListener('click', () => {
  tabs.newTab();
});

(window as unknown as { tabs: typeof tabs }).tabs = tabs;

import('./search');
import('./settings');
