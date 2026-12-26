import configAPI, { defaultRelayUrl } from '../config/config';
import { host } from './shadow';
import { SEARCH_ENGINES } from '../search/searchEngines';
import { resetEngineCache } from '../search/url';
import { readSetting, writeSetting, type LinkTargetBehavior } from './settingsPrefs';
import { currentId, frames, isScramjetErrorFrame } from '../tabs/state';
import { PROXY_USER_AGENTS } from '../proxy/userAgent';
import { clearSpaceGameCache } from '../games/spaceGames';
import { clearImageCache } from '../games/imageCache';
import { wrapper } from '../proxy/backend';
import { enhanceSettingsDropdowns, syncSettingsDropdowns } from './settingsDropdown';
import { applyThemeVariables, isThemeName, syncNightTheme, themes, type ThemeName } from './themes';
import { tryServer } from '../config/ping';
import { clearStored, exportStored, importStored, removeStored } from '../storage';
import { INPAGE_COOKIE } from './automation';
import { INTERNAL_ROUTES } from '../tabs/types';
import { appBasePath, internalAppUrl } from '../build';

const root = host;
const overlay = root.querySelector<HTMLElement>('#settings-overlay')!;
const dialog = root.querySelector<HTMLElement>('#settings-dialog')!;
const title = root.querySelector<HTMLElement>('#settings-title')!;
const app = root.querySelector<HTMLElement>('#app');
enhanceSettingsDropdowns(root);

const sections = new Map(
  [...root.querySelectorAll<HTMLButtonElement>('[data-settings-nav]')].map(button => [
    button.dataset.settingsNav!,
    button,
  ]),
);
const pages = [...root.querySelectorAll<HTMLElement>('[data-settings-page]')];
const themeButtons = [...root.querySelectorAll<HTMLButtonElement>('[data-theme-choice]')];
for (const button of themeButtons) {
  const name = button.dataset.themeChoice;
  const preview = button.querySelector<HTMLElement>('.settings-theme-preview');
  if (!preview || !isThemeName(name)) continue;
  const palette = themes[name];
  preview.style.setProperty('--preview-bg', palette['--color-bg-default']);
  preview.style.setProperty('--preview-chrome', palette['--color-bg-overlay']);
  preview.style.setProperty('--preview-surface', palette['--color-bg-surface']);
  preview.style.setProperty('--preview-accent', palette['--color-iris']);
}
const engineSelect = root.querySelector<HTMLSelectElement>('#settings-engine');
const suggestionsToggle = root.querySelector<HTMLInputElement>('#settings-suggestions');
const favoritesToggle = root.querySelector<HTMLInputElement>('#settings-favorites');
const quoteToggle = root.querySelector<HTMLInputElement>('#settings-quote');
const linkBehavior = root.querySelector<HTMLSelectElement>('#settings-link-behavior');
const adBlockToggle = root.querySelector<HTMLInputElement>('#settings-adblock');
const proxyUserAgentSelect = root.querySelector<HTMLSelectElement>('#settings-proxy-user-agent');
const customUserAgentField = root.querySelector<HTMLElement>('#settings-custom-user-agent-field');
const customUserAgentInput = root.querySelector<HTMLInputElement>('#settings-custom-user-agent');
const customEngineField = root.querySelector<HTMLElement>('#settings-custom-engine-field');
const customEngineInput = root.querySelector<HTMLInputElement>('#settings-custom-engine-url');
const customEngineHelp = root.querySelector<HTMLElement>('#settings-custom-engine-help');
let lastSelectedEngine = engineSelect?.value ?? '';
for (const agent of PROXY_USER_AGENTS) {
  const option = document.createElement('option');
  option.value = agent.value;
  option.textContent = agent.name;
  proxyUserAgentSelect?.append(option);
}
const customUserAgentOption = document.createElement('option');
customUserAgentOption.value = '__custom__';
customUserAgentOption.textContent = 'Custom…';
proxyUserAgentSelect?.append(customUserAgentOption);
const savedUserAgent = readSetting<string>('proxyUserAgent', '');
const savedUserAgentPreset = PROXY_USER_AGENTS.find(agent => agent.value === savedUserAgent);
if (proxyUserAgentSelect)
  proxyUserAgentSelect.value = savedUserAgentPreset?.value ?? (savedUserAgent ? '__custom__' : '');
if (customUserAgentField) customUserAgentField.hidden = !savedUserAgent || !!savedUserAgentPreset;
if (customUserAgentInput && savedUserAgent && !savedUserAgentPreset) {
  customUserAgentInput.value = savedUserAgent;
}

function saveProxyUserAgent(value: string): void {
  writeSetting('proxyUserAgent', value.trim());
  const id = currentId();
  const frame = id == null ? null : frames.get(id);
  if (!frame) return;
  try {
    frame.contentWindow?.location.reload();
  } catch {}
}

proxyUserAgentSelect?.addEventListener('change', () => {
  const custom = proxyUserAgentSelect.value === '__custom__';
  if (customUserAgentField) customUserAgentField.hidden = !custom;
  if (custom) {
    customUserAgentInput?.focus();
    return;
  }
  if (customUserAgentInput) customUserAgentInput.value = '';
  saveProxyUserAgent(proxyUserAgentSelect.value);
});
customUserAgentInput?.addEventListener('change', () => {
  const value = customUserAgentInput.value.trim();
  if (!value || /[\r\n]/.test(value)) {
    customUserAgentInput.setCustomValidity('Enter a single-line User-Agent.');
    customUserAgentInput.reportValidity();
    return;
  }
  customUserAgentInput.setCustomValidity('');
  saveProxyUserAgent(value);
});
let returnFocus: HTMLElement | null = null;

function applyTheme(name: ThemeName): void {
  if (app?.dataset.theme === name) return;
  const variables = applyThemeVariables(app ?? document.documentElement, name);
  applyThemeVariables(document.documentElement, name);
  syncNightTheme(app, variables);
  for (const frame of frames.values()) {
    if (isLunarInternalFrame(frame)) {
      frame.contentWindow?.postMessage({ type: 'theme-update', variables }, location.origin);
    } else if (isScramjetErrorFrame(frame)) {
      frame.contentWindow?.postMessage(
        { type: 'error-theme-update', variables: errorThemeVariables(variables) },
        location.origin,
      );
    }
  }
  if (app) app.dataset.theme = name;
  themeButtons.forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.themeChoice === name));
  });
}

function isLunarInternalFrame(frame: HTMLIFrameElement): boolean {
  try {
    const url = new URL(frame.src, location.href);
    if (url.origin !== location.origin) return false;
    const base = appBasePath();
    const relative = url.pathname.startsWith(base)
      ? `/${url.pathname.slice(base.length)}`
      : url.pathname;
    const pathname = relative.replace(/\.(?:svg|xml|html?)$/i, '').replace(/\/+$/, '') || '/';
    return INTERNAL_ROUTES.includes(pathname) || pathname === '/launcher';
  } catch {
    return false;
  }
}

function errorThemeVariables(variables: Record<string, string>): Record<string, string> {
  return {
    '--background': variables['--color-bg-default'],
    '--surface': variables['--color-bg-surface'],
    '--hover': variables['--color-bg-hover'],
    '--border': variables['--color-border'],
    '--text': variables['--color-text-default'],
    '--muted': variables['--color-text-muted'],
    '--subtle': variables['--color-text-subtle'],
    '--iris': variables['--color-iris'],
    '--rose': variables['--color-rose'],
  };
}

window.addEventListener('message', event => {
  if (
    event.origin !== location.origin ||
    !['theme-request', 'error-theme-request'].includes(event.data?.type)
  )
    return;
  const frame = [...frames.values()].find(candidate => candidate.contentWindow === event.source);
  if (!frame || !app) return;
  const variables = themes[isThemeName(app.dataset.theme) ? app.dataset.theme : 'rose-pine'];
  if (event.data.type === 'theme-request' && isLunarInternalFrame(frame)) {
    frame.contentWindow?.postMessage({ type: 'theme-update', variables }, location.origin);
  } else if (event.data.type === 'error-theme-request' && isScramjetErrorFrame(frame)) {
    frame.contentWindow?.postMessage(
      { type: 'error-theme-update', variables: errorThemeVariables(variables) },
      location.origin,
    );
  }
});

function selectSection(name: string): void {
  const button = sections.get(name);
  if (!button) return;
  sections.forEach(item => item.removeAttribute('aria-current'));
  button.setAttribute('aria-current', 'page');
  pages.forEach(page => {
    page.hidden = page.dataset.settingsPage !== name;
  });
  title.textContent = button.textContent?.trim() || 'Settings';
  const content = root.querySelector<HTMLElement>('.settings-content');
  if (content) content.scrollTop = 0;
}

function isGamesFrame(frame: HTMLIFrameElement): boolean {
  try {
    const frameUrl = new URL(frame.src, location.href);
    if (frameUrl.origin !== location.origin) return false;
    return frameUrl.pathname === new URL(internalAppUrl('/gm4'), location.origin).pathname;
  } catch {
    return false;
  }
}

function closeSettings(): void {
  overlay.hidden = true;
  overlay.setAttribute('aria-hidden', 'true');
  returnFocus?.focus();
  returnFocus = null;
}

let nightInitialized = false;
function ensureNightSettings(): void {
  if (nightInitialized) return;
  nightInitialized = true;
  void import('./night')
    .then(({ initNightSettings }) => initNightSettings(root))
    .catch(() => undefined);
}

function openSettings(): void {
  if (!overlay.hidden) return;
  ensureNightSettings();
  returnFocus = root.querySelector<HTMLElement>(':focus');
  overlay.hidden = false;
  overlay.setAttribute('aria-hidden', 'false');
  root.querySelector<HTMLButtonElement>('#settings-close')?.focus();
}

export { openSettings };

function focusableItems(): HTMLElement[] {
  return [
    ...dialog.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]',
    ),
  ].filter(element => element.getClientRects().length > 0);
}

window.addEventListener('_s1', openSettings);
root.querySelectorAll<HTMLElement>('[data-settings-close]').forEach(button => {
  button.addEventListener('click', closeSettings);
});
root.querySelector('#settings-close')?.addEventListener('click', closeSettings);
overlay.addEventListener('click', event => {
  if (event.target === overlay) closeSettings();
});
dialog.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    event.preventDefault();
    closeSettings();
    return;
  }
  if (event.key !== 'Tab') return;

  const items = focusableItems();
  const first = items[0];
  const last = items.at(-1);
  const active = dialog.querySelector<HTMLElement>(':focus');
  if (event.shiftKey && (active === first || !active)) {
    event.preventDefault();
    last?.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first?.focus();
  }
});

sections.forEach((button, name) => {
  button.addEventListener('click', () => selectSection(name));
});

const filter = root.querySelector<HTMLInputElement>('#settings-filter');
const filterClear = root.querySelector<HTMLButtonElement>('#settings-filter-clear');
const noResults = root.querySelector<HTMLElement>('#settings-no-results');
const applyFilter = (): void => {
  const query = filter?.value.trim().toLowerCase() ?? '';
  let visible = 0;
  sections.forEach(button => {
    const matches = button.textContent?.toLowerCase().includes(query) ?? false;
    button.hidden = !matches;
    if (matches) visible++;
  });
  if (noResults) noResults.hidden = visible !== 0;
  if (filterClear) filterClear.hidden = !query;
};
filter?.addEventListener('input', applyFilter);
filterClear?.addEventListener('click', event => {
  event.preventDefault();
  event.stopPropagation();
  if (!filter) return;
  filter.value = '';
  applyFilter();
  filter.focus();
});
applyFilter();

themeButtons.forEach(button => {
  button.addEventListener('click', async () => {
    const name = button.dataset.themeChoice as ThemeName;
    if (!Object.hasOwn(themes, name)) return;
    applyTheme(name);
    await configAPI.set('theme', name);
    writeSetting('theme', name);
  });
});

for (const engine of SEARCH_ENGINES) {
  const option = document.createElement('option');
  option.value = engine.url;
  option.textContent = engine.name;
  engineSelect?.append(option);
}

const customEngineOption = document.createElement('option');
customEngineOption.value = '__custom__';
customEngineOption.textContent = 'Custom…';
engineSelect?.append(customEngineOption);

engineSelect?.addEventListener('change', async () => {
  if (engineSelect.value === '__custom__') {
    if (customEngineField) customEngineField.hidden = false;
    if (customEngineHelp) customEngineHelp.hidden = false;
    if (
      customEngineInput &&
      !customEngineInput.value &&
      lastSelectedEngine &&
      !SEARCH_ENGINES.some(engine => engine.url === lastSelectedEngine)
    ) {
      customEngineInput.value = lastSelectedEngine;
    }
    customEngineInput?.focus();
    return;
  }
  if (customEngineField) customEngineField.hidden = true;
  if (customEngineHelp) customEngineHelp.hidden = true;
  lastSelectedEngine = engineSelect.value;
  await configAPI.set('engine', engineSelect.value);
  resetEngineCache();
  window.dispatchEvent(new CustomEvent('_e1', { detail: engineSelect.value }));
  window.dispatchEvent(new CustomEvent('_settings-engine-changed', { detail: engineSelect.value }));
});

customEngineInput?.addEventListener('change', async () => {
  const template = customEngineInput.value.trim();
  let parsed: URL;
  try {
    parsed = new URL(template.replaceAll('{query}', 'search'));
    if (
      !['http:', 'https:'].includes(parsed.protocol) ||
      (!template.includes('{query}') && !template.endsWith('='))
    )
      throw new Error();
  } catch {
    showSettingsError('Use a valid HTTP(S) search URL with {query} or a final =.');
    return;
  }
  if (engineSelect) engineSelect.value = '__custom__';
  syncSettingsDropdowns(root);
  lastSelectedEngine = template;
  const existing = readSetting<Array<{ name?: string; url?: string }>>('customSearchEngines', []);
  const custom = Array.isArray(existing)
    ? existing.filter(engine => engine && typeof engine.url === 'string' && engine.url !== template)
    : [];
  custom.push({ name: parsed.hostname.replace(/^www\./, ''), url: template });
  writeSetting('customSearchEngines', custom);
  await configAPI.set('engine', template);
  resetEngineCache();
  customEngineField && (customEngineField.hidden = false);
  customEngineHelp && (customEngineHelp.hidden = false);
  window.dispatchEvent(new CustomEvent('_e1', { detail: template }));
  window.dispatchEvent(new CustomEvent('_settings-engine-changed', { detail: template }));
});
window.addEventListener('_settings-engine-changed', event => {
  const url = (event as CustomEvent<unknown>).detail;
  if (typeof url !== 'string' || !engineSelect) return;
  const knownEngine = SEARCH_ENGINES.some(engine => engine.url === url);
  engineSelect.value = knownEngine ? url : '__custom__';
  lastSelectedEngine = url;
  syncSettingsDropdowns(root);
  if (customEngineField) customEngineField.hidden = knownEngine;
  if (customEngineHelp) customEngineHelp.hidden = knownEngine;
  if (!knownEngine && customEngineInput) customEngineInput.value = url;
});

suggestionsToggle?.addEventListener('change', async () => {
  await configAPI.set('suggestions', String(suggestionsToggle.checked));
  window.dispatchEvent(new CustomEvent('_settings-suggestions-changed'));
});

favoritesToggle?.addEventListener('change', async () => {
  await configAPI.set('favoritesBar', favoritesToggle.checked);
  window.dispatchEvent(new CustomEvent('_settings-favorites', { detail: favoritesToggle.checked }));
});

quoteToggle?.addEventListener('change', async () => {
  await configAPI.set('showQuote', quoteToggle.checked);
  root.querySelectorAll<HTMLIFrameElement>('iframe').forEach(frame => {
    frame.contentWindow?.postMessage(
      { type: '_q1', show: quoteToggle.checked },
      window.location.origin,
    );
  });
});

linkBehavior?.addEventListener('change', () => {
  writeSetting<LinkTargetBehavior>(
    'newLinkBehavior',
    linkBehavior.value === 'same-tab' ? 'same-tab' : 'new-tab',
  );
});
adBlockToggle?.addEventListener('change', () => {
  writeSetting('adBlock', adBlockToggle.checked);
  for (const frame of frames.values()) {
    frame.contentWindow?.postMessage(
      { type: '_adblock', enabled: adBlockToggle.checked },
      location.origin,
    );
  }
});

root.querySelectorAll<HTMLButtonElement>('[data-clear-game-data]').forEach(button => {
  button.addEventListener('click', async () => {
    const kind = button.dataset.clearGameData;
    const label = kind === 'recent' ? 'recent games' : 'game favorites';
    if (!window.confirm(`Clear ${label}?`)) return;
    const status = root.querySelector<HTMLElement>('#settings-data-status');
    try {
      await removeStored(kind === 'recent' ? 'rec' : 'gfavs');
      window.dispatchEvent(new CustomEvent('_settings-clear-game-data', { detail: kind }));
      for (const frame of frames.values()) {
        try {
          if (isGamesFrame(frame)) {
            frame.contentWindow?.postMessage(
              { type: '_settings-clear-game-data', kind },
              location.origin,
            );
          }
        } catch {}
      }
      if (status) status.textContent = '';
    } catch {
      if (status) status.textContent = 'Could not clear browser data.';
    }
  });
});

const feedbackNotice = root.querySelector<HTMLElement>('#settings-feedback');
let feedbackTimer = 0;
function showSettingsError(message: string) {
  if (!feedbackNotice) return;
  const text = feedbackNotice.querySelector<HTMLElement>('[data-feedback-text]');
  if (text) text.textContent = message;
  window.clearTimeout(feedbackTimer);
  feedbackTimer = window.setTimeout(() => {
    if (text) text.textContent = '';
  }, 2400);
}

async function clearGameFrameCaches(): Promise<void> {
  const targets = [...frames.values()].filter(isGamesFrame);
  if (!targets.length) return;
  await new Promise<void>(resolve => {
    let remaining = targets.length;
    const timer = window.setTimeout(finish, 1500);
    function finish() {
      window.clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      resolve();
    }
    function onMessage(event: MessageEvent) {
      if (event.origin !== location.origin) return;
      if (event.data?.type !== '_clear-caches-done') return;
      if (--remaining <= 0) finish();
    }
    window.addEventListener('message', onMessage);
    for (const frame of targets) {
      frame.contentWindow?.postMessage({ type: '_clear-caches' }, location.origin);
    }
  });
}

async function exportStore(store: LocalForage): Promise<Record<string, unknown>> {
  const keys = await store.keys();
  const values = await Promise.all(keys.map(key => store.getItem(key)));
  return Object.fromEntries(keys.map((key, index) => [key, values[index]]));
}
root.querySelector('#settings-export')?.addEventListener('click', async () => {
  const browserData = await exportStored();
  const payload = {
    format: 'data-v1',
    browserData,
    settings: await exportStore(configAPI.store),
    extensions: await exportStore(configAPI.extensions),
    bookmarks: await exportStore(configAPI.bookmarks),
    games: await exportStore(configAPI.games),
  };
  const blobUrl = URL.createObjectURL(
    new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
  );
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = `site-data-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(blobUrl);
});
const importFile = root.querySelector<HTMLInputElement>('#settings-import-file');
root.querySelector('#settings-import')?.addEventListener('click', () => importFile?.click());

function sanitizeImportedSetting(key: string, value: unknown): unknown | undefined {
  if (key === 'proxyUserAgent') {
    return typeof value === 'string' ? value.replace(/[\r\n]/g, ' ').slice(0, 512) : undefined;
  }
  if (key === 'engine' || key === 'relay') {
    if (typeof value !== 'string') return undefined;
    try {
      const url = new URL(key === 'engine' ? value.replaceAll('{query}', 'search') : value);
      const protocol = key === 'engine' ? ['http:', 'https:'] : ['ws:', 'wss:'];
      return protocol.includes(url.protocol) ? value : undefined;
    } catch {
      return undefined;
    }
  }
  if (key === 'transport') {
    if (value === 'fast' || value === 'epoxy') return 'fast';
    if (value === 'compat' || value === 'libcurl') return 'compat';
    return undefined;
  }
  return value;
}

type ImportedBookmark = { title: string; url: string; icon: string };

function sanitizeImportedBookmarks(value: unknown): ImportedBookmark[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.flatMap(item => {
    if (!item || typeof item !== 'object') return [];
    const entry = item as Partial<ImportedBookmark>;
    if (typeof entry.url !== 'string' || !/^https?:\/\//i.test(entry.url)) return [];
    return [
      {
        title: typeof entry.title === 'string' ? entry.title : entry.url,
        url: entry.url,
        icon: typeof entry.icon === 'string' ? entry.icon : '',
      },
    ];
  });
}

importFile?.addEventListener('change', async () => {
  const file = importFile.files?.[0];
  if (!file) return;
  try {
    if (file.size > 8 * 1024 * 1024) throw new Error('Export too large');
    const data = JSON.parse(await file.text());
    if (data?.format !== 'data-v1' && data?.format !== 'lunar-data-v1')
      throw new Error('Invalid export');
    const browserData: Record<string, unknown> = {};
    if (data.browserData && typeof data.browserData === 'object') {
      for (const [key, value] of Object.entries(data.browserData)) {
        const clean = key.startsWith('prefs.')
          ? sanitizeImportedSetting(key.slice('prefs.'.length), value)
          : value;
        if (clean !== undefined) browserData[key] = clean;
      }
    }
    await importStored(browserData);
    for (const [name, store] of [
      ['settings', configAPI.store],
      ['extensions', configAPI.extensions],
      ['bookmarks', configAPI.bookmarks],
      ['games', configAPI.games],
    ] as const) {
      const entries = data[name];
      if (!entries || typeof entries !== 'object') continue;
      for (const [key, value] of Object.entries(entries)) {
        const clean =
          name === 'settings'
            ? sanitizeImportedSetting(key, value)
            : name === 'bookmarks' && key === 'list'
              ? sanitizeImportedBookmarks(value)
              : value;
        if (clean !== undefined) await store.setItem(key, clean);
      }
    }
    window.dispatchEvent(new CustomEvent('_settings-bookmarks-changed'));
    location.reload();
  } catch {
    showSettingsError('This is not a valid Lunar data export.');
  } finally {
    importFile.value = '';
  }
});
root.querySelector('#settings-clear-all')?.addEventListener('click', async () => {
  if (
    !confirm(
      'Clear all Lunar settings, bookmarks, game data, and local caches? This cannot be undone.',
    )
  )
    return;
  await Promise.all([
    configAPI.store.clear(),
    configAPI.extensions.clear(),
    configAPI.bookmarks.clear(),
    configAPI.games.clear(),
  ]);
  await clearGameFrameCaches();
  await clearSpaceGameCache();
  await clearStored();
  try {
    if (typeof caches !== 'undefined') {
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames.filter(name => /game|image/i.test(name)).map(name => caches.delete(name)),
      );
    }
  } catch {}
  await clearImageCache();
  try {
    for (const name of [INPAGE_COOKIE, 'g2']) {
      document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax`;
    }
  } catch {}
  location.replace(appBasePath());
});
const transportSelect = root.querySelector<HTMLSelectElement>('#settings-transport');
const transportStatus = root.querySelector<HTMLElement>('#settings-transport-status');
transportSelect?.addEventListener('change', async () => {
  const next = transportSelect.value === 'fast' ? 'fast' : 'compat';
  const previous = next === 'fast' ? 'compat' : 'fast';
  transportSelect.disabled = true;
  syncSettingsDropdowns(root);
  if (transportStatus) transportStatus.textContent = '';
  try {
    await configAPI.set('transport', next);
    await wrapper.applyTransport();
  } catch {
    await configAPI.set('transport', previous).catch(() => undefined);
    transportSelect.value = previous;
    syncSettingsDropdowns(root);
    if (transportStatus) transportStatus.textContent = 'Could not switch transport. Try again.';
  } finally {
    transportSelect.disabled = false;
    syncSettingsDropdowns(root);
  }
});

const sitePreset = root.querySelector<HTMLSelectElement>('#settings-site-preset');
const sitePresetNote = root.querySelector<HTMLElement>('#settings-site-preset-note');
const cloakFavicons: Record<string, string> = {
  classroom: 'https://classroom.google.com/favicon.ico',
  canvas: 'https://www.instructure.com/favicon.ico',
  schoology: 'https://app.schoology.com/favicon.ico',
  clever: 'https://clever.com/favicon.ico',
  khan: 'https://www.khanacademy.org/favicon.ico',
  google: 'https://www.google.com/favicon.ico',
  drive: 'https://drive.google.com/favicon.ico',
  docs: 'https://docs.google.com/favicon.ico',
  gmail: 'https://mail.google.com/favicon.ico',
  teams: 'https://teams.microsoft.com/favicon.ico',
  office: 'https://www.microsoft365.com/favicon.ico',
  zoom: 'https://zoom.us/favicon.ico',
  desmos: 'https://www.desmos.com/favicon.ico',
  quizlet: 'https://quizlet.com/favicon.ico',
  duolingo: 'https://www.duolingo.com/favicon.ico',
};

function setCloakFavicon(value: string): void {
  document.querySelector('[data-cloak-favicon]')?.remove();
  const href = cloakFavicons[value];
  if (!href) return;
  const icon = document.createElement('link');
  icon.rel = 'icon';
  icon.href = href;
  icon.dataset.cloakFavicon = '';
  document.head.append(icon);
}

sitePreset?.addEventListener('change', async () => {
  const selectedName = sitePreset.options[sitePreset.selectedIndex]?.textContent?.trim();
  document.title = sitePreset.value && selectedName ? selectedName : 'SuperMath';
  setCloakFavicon(sitePreset.value);
  if (sitePreset.value) {
    const previousTransport =
      (await configAPI.get('transport').catch(() => null)) === 'fast' ? 'fast' : 'compat';
    try {
      await configAPI.set('transport', 'compat');
      await wrapper.applyTransport();
      if (transportSelect) transportSelect.value = 'compat';
      syncSettingsDropdowns(root);
    } catch {
      await configAPI.set('transport', previousTransport).catch(() => {});
      if (transportSelect) transportSelect.value = previousTransport;
      syncSettingsDropdowns(root);
      if (sitePresetNote) sitePresetNote.textContent = 'Could not switch to the cloak transport.';
      return;
    }
    if (adBlockToggle?.checked) {
      adBlockToggle.checked = false;
      adBlockToggle.dispatchEvent(new Event('change'));
    }
    if (sitePresetNote) sitePresetNote.textContent = '';
  } else if (sitePresetNote) {
    sitePresetNote.textContent = '';
  }
});

const wispInput = root.querySelector<HTMLInputElement>('[data-setting-connection-url]');
const wispStatus = root.querySelector<HTMLElement>('[data-setting-connection-status]');
const resetWispButton = root.querySelector<HTMLButtonElement>('[data-setting-connection-reset]');

function isValidWispUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return ['ws:', 'wss:'].includes(url.protocol) && !!url.hostname;
  } catch {
    return false;
  }
}

async function applyWispUrl(value: string): Promise<boolean> {
  if (!isValidWispUrl(value)) {
    if (wispStatus) wispStatus.textContent = 'Enter a valid ws:// or wss:// server address.';
    return false;
  }
  const previous = String((await configAPI.get('relay')) ?? defaultRelayUrl());
  if (wispInput) wispInput.disabled = true;
  if (resetWispButton) resetWispButton.disabled = true;
  if (wispStatus) wispStatus.textContent = '';
  try {
    await configAPI.set('relay', value);
    await wrapper.applyTransport();
    return true;
  } catch {
    await configAPI.set('relay', previous).catch(() => undefined);
    if (wispStatus) wispStatus.textContent = 'Could not apply this relay server.';
    return false;
  } finally {
    if (wispInput) wispInput.disabled = false;
    if (resetWispButton) resetWispButton.disabled = false;
  }
}

wispInput?.addEventListener('change', async () => {
  await applyWispUrl(wispInput.value.trim());
});
const wispTestStatus = root.querySelector<HTMLElement>('#settings-connection-status');
root
  .querySelector<HTMLButtonElement>('#settings-test-connection')
  ?.addEventListener('click', async event => {
    const button = event.currentTarget as HTMLButtonElement;
    const address = (
      wispInput?.value.trim() || String((await configAPI.get('relay').catch(() => '')) ?? '')
    ).trim();
    button.disabled = true;
    if (wispTestStatus) wispTestStatus.textContent = 'Loading…';
    try {
      const result = await tryServer(address);
      if (wispTestStatus)
        wispTestStatus.textContent =
          result === '-' ? 'Relay did not respond.' : `Responded in ${result} ms.`;
    } catch {
      if (wispTestStatus) wispTestStatus.textContent = 'Relay did not respond.';
    } finally {
      button.disabled = false;
    }
  });
resetWispButton?.addEventListener('click', async () => {
  const localUrl = defaultRelayUrl();
  if (await applyWispUrl(localUrl)) {
    if (wispInput) wispInput.value = localUrl;
  }
});
void configAPI
  .get('relay')
  .then(value => {
    if (wispInput) wispInput.value = String(value ?? defaultRelayUrl());
  })
  .catch(() => {});

const cachedTheme = readSetting<string>('theme', 'rose-pine');
applyTheme(isThemeName(cachedTheme) ? cachedTheme : 'rose-pine');
document.title = 'SuperMath';

const clearCacheButton = root.querySelector<HTMLButtonElement>('#settings-clear-cache');
clearCacheButton?.addEventListener('click', async () => {
  if (!window.confirm("Clear Lunar's cached game catalog and images?")) return;
  try {
    await clearGameFrameCaches();
    await clearSpaceGameCache();
    await clearImageCache();
    const cacheNames = await caches.keys();
    await Promise.all(
      cacheNames.filter(name => /image|game/i.test(name)).map(name => caches.delete(name)),
    );
    const status = root.querySelector<HTMLElement>('#settings-data-status');
    if (status) status.textContent = '';
  } catch {
    const status = root.querySelector<HTMLElement>('#settings-data-status');
    if (status) status.textContent = 'Could not clear the cache.';
  }
});

void Promise.all([
  configAPI.get('theme'),
  configAPI.get('engine'),
  configAPI.get('suggestions'),
  configAPI.get('favoritesBar'),
  configAPI.get('showQuote'),
  configAPI.get('transport'),
]).then(([theme, engine, suggestions, favorites, quote, transport]) => {
  const selectedTheme = isThemeName(theme) ? theme : 'rose-pine';
  applyTheme(selectedTheme);
  writeSetting('theme', selectedTheme);
  if (engineSelect) {
    const engineUrl = String(engine ?? '');
    const knownEngine = SEARCH_ENGINES.some(item => item.url === engineUrl);
    engineSelect.value = knownEngine ? engineUrl : '__custom__';
    lastSelectedEngine = engineUrl;
    if (customEngineField) customEngineField.hidden = knownEngine;
    if (customEngineHelp) customEngineHelp.hidden = knownEngine;
    if (!knownEngine && customEngineInput) customEngineInput.value = engineUrl;
  }
  if (suggestionsToggle) suggestionsToggle.checked = suggestions !== 'false';
  if (favoritesToggle) favoritesToggle.checked = favorites === true;
  if (quoteToggle) quoteToggle.checked = quote !== false;
  if (linkBehavior)
    linkBehavior.value = readSetting<LinkTargetBehavior>('newLinkBehavior', 'new-tab');
  if (transportSelect) transportSelect.value = transport === 'fast' ? 'fast' : 'compat';
  syncSettingsDropdowns(root);
  if (adBlockToggle) adBlockToggle.checked = readSetting('adBlock', true);
});
