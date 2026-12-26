import configAPI from '../config/config';
import { resetEngineCache } from './url';
import { currentId, frames, onCurrentChange, onUrl, urls } from '../tabs/state';
import {
  customSearchEngines,
  engineForUrl,
  engineIconUrl,
  SEARCH_ENGINES,
  type SearchEngine,
} from './searchEngines';
import { host } from '../ui/shadow';
import { forEachFrame } from '../ui/frames';
import { appBasePath } from '../build';

function favicon(engine: SearchEngine): HTMLImageElement {
  const image = document.createElement('img');
  const fallback = () => {
    image.removeAttribute('src');
    image.alt = engine.name.slice(0, 1);
    image.className =
      'flex h-[18px] w-[18px] items-center justify-center rounded-sm bg-bg-active text-[10px] font-semibold text-text-default';
  };
  const source = engineIconUrl(engine);
  image.alt = '';
  image.width = 18;
  image.height = 18;
  image.loading = 'lazy';
  image.className = 'h-[18px] w-[18px] rounded-sm';
  if (source) {
    image.src = source;
    image.onerror = fallback;
  } else {
    fallback();
  }
  return image;
}

export function initEnginePicker(): void {
  const root = host;
  const button = root.querySelector<HTMLButtonElement>('#engine');
  const toolbar = root.querySelector<HTMLElement>('.address-bar');
  const menu = root.querySelector<HTMLElement>('#engine-menu');
  const placeholder = root.querySelector<HTMLInputElement>('.address-field');
  const currentIcon = root.querySelector<HTMLElement>('#engine-icon');
  const searchIcon = root.querySelector<SVGElement>('#search-icon');
  if (!button || !toolbar || !menu || !placeholder || !currentIcon || !searchIcon) return;

  let selectedEngine = SEARCH_ENGINES[0];
  let onNewTabPage = false;
  const normalizeInternalPath = (pathname: string) => {
    const base = appBasePath();
    const relative =
      base !== '/' && pathname.startsWith(base) ? `/${pathname.slice(base.length)}` : pathname;
    return (relative.replace(/\/$/, '').replace(/\.html$/, '') || '/') === '/new';
  };
  const isNewTabPath = (pathname: string) => normalizeInternalPath(pathname);
  const setMode = (url: string) => {
    try {
      const parsed = new URL(url, location.origin);
      onNewTabPage = parsed.origin === location.origin && isNewTabPath(parsed.pathname);
    } catch {
      onNewTabPage = false;
    }
    toolbar.dataset.searchMode = onNewTabPage ? 'engine' : 'address';
    searchIcon.classList.toggle('hidden', onNewTabPage);
    currentIcon.classList.toggle('hidden', !onNewTabPage);
    menu.classList.add('hidden');
    button.setAttribute('aria-expanded', 'false');
    button.title = onNewTabPage ? `Search with ${selectedEngine.name}` : 'Search';
    placeholder.placeholder = onNewTabPage
      ? `Search with ${selectedEngine.name} or type a URL`
      : 'Search or enter a URL';
  };

  const syncActiveTab = () => {
    const id = currentId();
    setMode(id == null ? '' : (urls.get(id) ?? ''));
  };
  onCurrentChange(syncActiveTab);
  onUrl((id, url) => {
    if (id === currentId()) setMode(url);
  });
  syncActiveTab();

  const updateControls = (engine: SearchEngine) => {
    selectedEngine = engine;
    const image = favicon(engine);
    image.id = 'engine-picker-logo';
    currentIcon.replaceChildren(image);
    searchIcon.classList.toggle('hidden', onNewTabPage);
    currentIcon.classList.toggle('hidden', !onNewTabPage);
    placeholder.placeholder = onNewTabPage
      ? `Search with ${engine.name} or type a URL`
      : 'Search or enter a URL';
    button.title = onNewTabPage ? `Search with ${engine.name}` : 'Search';
    for (const frame of frames.values()) {
      try {
        const url = new URL(frame.src, location.href);
        if (url.origin !== location.origin || !isNewTabPath(url.pathname)) continue;
        frame.contentWindow?.postMessage({ type: '_e1', engineUrl: engine.url }, location.origin);
      } catch {}
    }
    menu.querySelectorAll<HTMLButtonElement>('[data-engine-url]').forEach(option => {
      option.setAttribute('aria-checked', String(option.dataset.engineUrl === engine.url));
    });
  };

  const addEngineOption = (engine: SearchEngine) => {
    if (
      [...menu.querySelectorAll<HTMLButtonElement>('[data-engine-url]')].some(
        option => option.dataset.engineUrl === engine.url,
      )
    )
      return;
    const option = document.createElement('button');
    option.type = 'button';
    option.setAttribute('role', 'menuitemradio');
    option.dataset.engineUrl = engine.url;
    option.setAttribute('aria-checked', 'false');
    option.className = 'engine-picker-option';
    option.append(favicon(engine));
    const label = document.createElement('span');
    label.textContent = engine.name;
    option.append(label);
    option.addEventListener('click', async () => {
      option.disabled = true;
      try {
        await configAPI.set('engine', engine.url);
        resetEngineCache();
        window.dispatchEvent(new CustomEvent('_e1', { detail: engine.url }));
        window.dispatchEvent(new CustomEvent('_settings-engine-changed', { detail: engine.url }));
        updateControls(engine);
        menu.classList.add('hidden');
        button.setAttribute('aria-expanded', 'false');
        button.focus();
      } catch (error) {
        console.error('[engine] failed to save search engine', error);
      } finally {
        option.disabled = false;
      }
    });
    menu.append(option);
  };

  window.addEventListener('_settings-engine-changed', event => {
    const url = (event as CustomEvent<string>).detail;
    const engine = engineForUrl(url);
    updateControls(engine);
    if (engine.url === url) addEngineOption(engine);
  });

  menu.replaceChildren();
  for (const engine of [...SEARCH_ENGINES, ...customSearchEngines()]) addEngineOption(engine);

  const activeElement = (): Element | null => {
    const root = menu.getRootNode();
    return root instanceof ShadowRoot ? root.activeElement : document.activeElement;
  };

  button.addEventListener('click', event => {
    event.stopPropagation();
    if (!onNewTabPage) {
      placeholder.focus();
      return;
    }
    const open = menu.classList.toggle('hidden') === false;
    button.setAttribute('aria-expanded', String(open));
    if (open) {
      requestAnimationFrame(() => {
        (menu.querySelector('[aria-checked="true"]') as HTMLButtonElement | null)?.focus();
      });
    }
  });
  document.addEventListener('click', event => {
    const path = event.composedPath();
    if (!path.includes(menu) && !path.includes(button)) {
      menu.classList.add('hidden');
      button.setAttribute('aria-expanded', 'false');
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !menu.classList.contains('hidden')) {
      menu.classList.add('hidden');
      button.setAttribute('aria-expanded', 'false');
      button.focus();
    } else if (event.key === 'ArrowDown' && activeElement() === button) {
      event.preventDefault();
      menu.classList.remove('hidden');
      button.setAttribute('aria-expanded', 'true');
      (menu.querySelector('[aria-checked="true"]') as HTMLButtonElement | null)?.focus();
    } else if (
      (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
      !menu.classList.contains('hidden') &&
      menu.contains(activeElement())
    ) {
      event.preventDefault();
      const options = Array.from(
        menu.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'),
      );
      const current = options.indexOf(activeElement() as HTMLButtonElement);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      options[(current + step + options.length) % options.length]?.focus();
    }
  });

  const closeFromFrame = () => {
    if (menu.classList.contains('hidden')) return;
    menu.classList.add('hidden');
    button.setAttribute('aria-expanded', 'false');
  };
  const boundFrames = new WeakSet<HTMLIFrameElement>();
  const bindFrame = (frame: HTMLIFrameElement) => {
    if (boundFrames.has(frame)) return;
    boundFrames.add(frame);
    const bindWindow = () => {
      try {
        frame.contentWindow?.addEventListener('pointerdown', closeFromFrame);
        frame.contentWindow?.addEventListener('focus', closeFromFrame);
      } catch {}
    };
    frame.addEventListener('load', bindWindow);
    bindWindow();
  };
  forEachFrame(root, bindFrame);

  void configAPI.get('engine').then(value => {
    const engineUrl = typeof value === 'string' ? value : SEARCH_ENGINES[0].url;
    updateControls(engineForUrl(engineUrl));
  });
}
