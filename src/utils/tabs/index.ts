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
  shadow,
  replaceIcons,
  icons,
} from './state';
export { getTabFrame, currentUrl, visit } from './navigation';
export { spinner } from './favicon';
