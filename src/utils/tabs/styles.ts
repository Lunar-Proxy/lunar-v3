import tabsCss from '../../styles/components/tabs.css?inline';
import { host, prependHost } from '../ui/shadow';

const STYLE_ID = 'ui-style';

export function inject() {
  if (host.getElementById?.(STYLE_ID)) return;

  const el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent = tabsCss;
  prependHost(el);
}
