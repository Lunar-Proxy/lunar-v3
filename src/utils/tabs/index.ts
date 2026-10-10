import { inject } from './styles';

inject();

import './bar';

export { tabs } from './api';
export {
  decodeUrl,
  tryDecodeURI,
  onUrl,
  emit,
  getTabUrl,
  setTabUrl,
  replaceIcons,
  icons,
} from './state';
export { host } from '../shadow.js';
export { getTabFrame, currentUrl, visit } from './navigation';
export { spinner } from './favicon';
