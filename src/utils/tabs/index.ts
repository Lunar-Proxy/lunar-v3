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
  setFrameSrc,
  replaceIcons,
  icons,
  frames,
  onTabRemoved,
} from './state';
export { host } from '../ui/shadow';
export { getTabFrame, currentUrl, visit, waitForFrameController } from './navigation';
export { spinner } from './favicon';
