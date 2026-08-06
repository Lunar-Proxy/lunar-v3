import configAPI from './config/config';
import { dbEntries, dbReplace } from './config/config';
import { shadow, frames, onUrl, replaceIcons, getShadowRoot } from './tabs/state';
import { renderSettingsPopup } from '../layouts/settingsPopup';

const DEFAULT_TITLE = 'SuperMath';

const TAB_PRESETS = [
  { title: 'Google Drive', favicon: 'https://ssl.gstatic.com/docs/doclist/images/drive_2022q3_32dp.png' },
  { title: 'Google Docs', favicon: 'https://ssl.gstatic.com/docs/documents/images/kix-favicon7.ico' },
  { title: 'Google Classroom', favicon: 'https://ssl.gstatic.com/classroom/favicon.png' },
  { title: 'Google Slides', favicon: 'https://ssl.gstatic.com/docs/presentations/images/favicon5.ico' },
  { title: 'Google Sheets', favicon: 'https://ssl.gstatic.com/docs/spreadsheets/favicon3.ico' },
  { title: 'Canvas LMS', favicon: 'https://du11hjcvx0uqb.cloudfront.net/dist/images/favicon-e10d657a73.ico' },
  { title: 'Canva', favicon: 'https://static.canva.com/static/images/favicon-1.ico' },
  { title: 'Khan Academy', favicon: 'https://cdn.kastatic.org/images/favicon.ico' },
  { title: 'Schoology', favicon: 'https://asset-cdn.schoology.com/sites/all/themes/flavor/favicon.ico' },
  { title: 'Clever', favicon: 'https://assets.clever.com/resource/favicon.ico' },
  { title: 'Duolingo', favicon: 'https://d35aaqx5ub95lt.cloudfront.net/favicon.ico' },
  { title: 'Quizlet', favicon: 'https://quizlet.com/favicon.ico' },
  { title: 'Edpuzzle', favicon: 'https://edpuzzle.imgix.net/favicons/favicon-32.png' },
  { title: 'PowerSchool', favicon: 'https://www.powerschool.com/favicon.ico' },
  { title: 'Desmos', favicon: 'https://www.desmos.com/favicon.ico' },
  { title: 'IXL Learning', favicon: 'https://www.ixl.com/favicon.ico' },
  { title: 'Newsela', favicon: 'https://newsela.com/favicon.ico' },
  { title: 'BrainPOP', favicon: 'https://www.brainpop.com/favicon.ico' },
  { title: 'Kahoot!', favicon: 'https://kahoot.com/favicon.ico' },
  { title: 'Blooket', favicon: 'https://id.blooket.com/favicon.ico' },
  { title: 'Gimkit', favicon: 'https://www.gimkit.com/favicon.ico' },
  { title: 'Prodigy Math', favicon: 'https://www.prodigygame.com/favicon.ico' },
  { title: 'Infinite Campus', favicon: 'https://www.infinitecampus.com/favicon.ico' },
  { title: 'Edmodo', favicon: 'https://www.edmodo.com/favicon.ico' },
];

const ENGINES = [
  { name: 'Brave', url: 'https://search.brave.com/search?q=' },
  { name: 'Google', url: 'https://www.google.com/search?q=' },
  { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
  { name: 'Bing', url: 'https://www.bing.com/search?q=' },
  { name: 'Yahoo', url: 'https://search.yahoo.com/search?p=' },
  { name: 'Startpage', url: 'https://www.startpage.com/do/dsearch?query=' },
  { name: 'Ecosia', url: 'https://www.ecosia.org/search?q=' },
  { name: 'SearXNG', url: 'https://searx.be/search?q=' },
  { name: 'Yandex', url: 'https://yandex.com/search/?text=' },
];

const FONTS = [
  { name: 'Inter', stack: "'Inter', -apple-system, sans-serif" },
  { name: 'System', stack: 'system-ui, -apple-system, sans-serif' },
  { name: 'Geist', stack: "'Geist', 'Inter', sans-serif" },
  { name: 'Outfit', stack: "'Outfit', 'Inter', sans-serif" },
  { name: 'Space Grotesk', stack: "'Space Grotesk', 'Inter', sans-serif" },
  { name: 'DM Sans', stack: "'DM Sans', 'Inter', sans-serif" },
  { name: 'JetBrains Mono', stack: "'JetBrains Mono', ui-monospace, monospace" },
];

const FALLBACK_COLORS: Record<string, string> = {
  'bg-default': '#191724',
  'bg-overlay': '#1f1d2e',
  'bg-surface': '#26233a',
  'bg-hover': '#2a273f',
  'text-default': '#e0def4',
  'text-muted': '#908caa',
  'text-subtle': '#6e6a86',
  iris: '#c4a7e7',
  foam: '#9ccfd8',
  pine: '#31748f',
  love: '#eb6f92',
  gold: '#f6c177',
  rose: '#ebbcba',
};

const COLOR_KEYS = Object.keys(FALLBACK_COLORS);
const DEFAULT_PANIC_URL = 'https://classroom.google.com';
const RECENT_GAMES_KEY = 'rec';

const SECTIONS = [
  {
    id: 'privacy',
    label: 'Privacy & Cloaking',
    svg: '<svg class="st-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.68 0C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/></svg>',
  },
  {
    id: 'appearance',
    label: 'Appearance',
    svg: '<svg class="st-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6 2 11.5S6.5 22 12 22c.9 0 1.5-.7 1.5-1.5 0-.4-.2-.8-.5-1.1-.3-.3-.5-.7-.5-1.1 0-.8.7-1.5 1.5-1.5h2c3.3 0 6-2.7 6-6C22 5.9 17.5 2 12 2z"/></svg>',
  },
  {
    id: 'search',
    label: 'Search & Navigation',
    svg: '<svg class="st-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/></svg>',
  },
  {
    id: 'advanced',
    label: 'Advanced & Backup',
    svg: '<svg class="st-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/></svg>',
  },
];

let currentColors: Record<string, string> = { ...FALLBACK_COLORS };
let overlayEl: HTMLElement | null = null;
let styleEl: HTMLStyleElement | null = null;
let panicHandler: ((e: KeyboardEvent) => void) | null = null;
let antiCloseHandler: ((e: BeforeUnloadEvent) => void) | null = null;
let ddSeq = 0;

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function resolveThemeColors(): Record<string, string> {
  const styles = getComputedStyle(document.documentElement);
  const out: Record<string, string> = {};
  for (const key of COLOR_KEYS) {
    out[key] = styles.getPropertyValue(`--color-${key}`).trim() || FALLBACK_COLORS[key];
  }
  return out;
}

function dropdown(opts: { value: string; items: { label: string; value: string }[]; key: string }): string {
  const id = `dd-${++ddSeq}`;
  const cur = opts.items.find(i => i.value === opts.value);
  return `<div class="st-dd" data-dd="${id}" data-key="${esc(opts.key)}">
    <button type="button" class="st-dd-btn" data-dd-toggle="${id}">
      <span class="st-dd-val">${esc(cur?.label || opts.value || 'Select...')}</span>
      <i data-lucide="chevron-down" class="st-ico st-dd-ico"></i>
    </button>
    <div class="st-dd-list" data-dd-list="${id}">
      ${opts.items.map(i => `<div class="st-dd-item${i.value === opts.value ? ' on' : ''}" data-val="${esc(i.value)}">${esc(i.label)}</div>`).join('')}
    </div>
  </div>`;
}

function closeAllDropdowns(scope: HTMLElement) {
  scope.querySelectorAll('.st-dd-list.open').forEach(list => list.classList.remove('open'));
  scope.querySelectorAll('.st-dd.open').forEach(dd => dd.classList.remove('open'));
}

function wireDropdowns(scope: HTMLElement) {
  scope.querySelectorAll<HTMLElement>('.st-dd').forEach(dd => {
    const id = dd.dataset.dd!;
    const key = dd.dataset.key!;
    const btn = dd.querySelector<HTMLElement>(`[data-dd-toggle="${id}"]`)!;
    const list = dd.querySelector<HTMLElement>(`[data-dd-list="${id}"]`)!;
    const valEl = btn.querySelector<HTMLElement>('.st-dd-val')!;

    btn.addEventListener('click', e => {
      e.stopPropagation();
      const wasOpen = list.classList.contains('open');
      closeAllDropdowns(scope);
      if (!wasOpen) {
        list.classList.add('open');
        dd.classList.add('open');
      }
    });

    list.querySelectorAll<HTMLElement>('.st-dd-item').forEach(item => {
      item.addEventListener('click', async () => {
        const val = item.dataset.val!;
        valEl.textContent = item.textContent;
        list.querySelectorAll('.st-dd-item').forEach(i => i.classList.remove('on'));
        item.classList.add('on');
        list.classList.remove('open');
        dd.classList.remove('open');
        await configAPI.set(key, val);
        applySetting(key, val);
      });
    });
  });
}

async function getStoreEntries(store: LocalForage): Promise<Record<string, unknown>> {
  await store.ready();
  const out: Record<string, unknown> = {};
  await store.iterate((value, key) => {
    out[String(key)] = value;
  });
  return out;
}

async function restoreStoreEntries(store: LocalForage, entries: Record<string, unknown> | undefined) {
  if (!entries) return;
  await store.ready();
  await store.clear();
  for (const [key, value] of Object.entries(entries)) {
    await store.setItem(key, value);
  }
}

function applyImportedSettingValues(entries: Record<string, unknown>) {
  for (const [key, value] of Object.entries(entries)) {
    if (value == null) continue;
    applySetting(key, typeof value === 'string' ? value : String(value));
  }
}

async function readAllSettings(): Promise<Record<string, unknown>> {
  return getStoreEntries(configAPI.store);
}

async function exportSiteData() {
  const payload = {
    version: 2,
    scope: 'lunar-site-backup',
    exportedAt: new Date().toISOString(),
    stores: {
      settings: await readAllSettings(),
      bookmarks: await getStoreEntries(configAPI.bookmarks),
      extensions: await getStoreEntries(configAPI.extensions),
      games: await getStoreEntries(configAPI.games),
    },
    indexedDb: {
      musicPlayer: await dbEntries(),
    },
    localStorage: {
      [RECENT_GAMES_KEY]: localStorage.getItem(RECENT_GAMES_KEY),
    },
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'lunar-site-backup.json';
  a.click();
  URL.revokeObjectURL(a.href);
}

async function importSiteData(data: Record<string, any>) {
  const hasStructuredBackup = !!data && typeof data === 'object' && (
    data.stores || data.indexedDb || data.localStorage || data.scope === 'lunar-site-backup'
  );

  if (hasStructuredBackup) {
    await restoreStoreEntries(configAPI.store, data.stores?.settings);
    await restoreStoreEntries(configAPI.bookmarks, data.stores?.bookmarks);
    await restoreStoreEntries(configAPI.extensions, data.stores?.extensions);
    await restoreStoreEntries(configAPI.games, data.stores?.games);

    if (data.indexedDb?.musicPlayer && typeof data.indexedDb.musicPlayer === 'object') {
      await dbReplace(data.indexedDb.musicPlayer);
    }

    if (data.localStorage && Object.prototype.hasOwnProperty.call(data.localStorage, RECENT_GAMES_KEY)) {
      const recent = data.localStorage[RECENT_GAMES_KEY];
      if (recent == null || recent === '') localStorage.removeItem(RECENT_GAMES_KEY);
      else localStorage.setItem(RECENT_GAMES_KEY, String(recent));
    }

    applyImportedSettingValues(data.stores?.settings || {});
    await applyStoredSettings();
    return;
  }

  for (const [key, value] of Object.entries(data)) {
    await configAPI.set(key, value);
  }
  applyImportedSettingValues(data);
  await applyStoredSettings();
}

function setTransferStatus(text: string, tone: 'default' | 'good' | 'warn' = 'default') {
  const el = overlayEl?.querySelector<HTMLElement>('#st-transfer-status');
  if (!el) return;
  el.textContent = text;
  el.dataset.tone = tone;
}

function palettePreview(): string {
  return ['bg-default', 'bg-overlay', 'bg-surface', 'bg-hover', 'iris', 'foam', 'pine', 'gold', 'love']
    .map(key => `<span class="st-palette-swatch" style="background: var(--color-${key});"></span>`)
    .join('');
}

function previewHtml() {
  return `<div class="st-preview">
    <div class="st-preview-shell">
      <div class="st-preview-sidebar">
        <div class="st-preview-logo"><span></span><strong>Lunar</strong></div>
        <div class="st-preview-nav on"><i></i><span>Home</span></div>
        <div class="st-preview-nav"><i></i><span>Games</span></div>
        <div class="st-preview-nav"><i></i><span>Music</span></div>
      </div>
      <div class="st-preview-main">
        <div class="st-preview-topbar">
          <span class="st-preview-dot"></span>
          <div class="st-preview-url">Search or type address...</div>
          <span class="st-preview-badge">Iris</span>
        </div>
        <div class="st-preview-grid">
          <div class="st-preview-card st-preview-card-lg">
            <div class="st-preview-card-kicker">Palette</div>
            <div class="st-preview-card-title">Same colors, cleaner settings</div>
            <div class="st-preview-card-copy">Panels, buttons, and hover states now match the browser and music layouts.</div>
          </div>
          <div class="st-preview-stack">
            <div class="st-preview-card"><div class="st-preview-line st-preview-line-lg"></div><div class="st-preview-line"></div></div>
            <div class="st-preview-card"><div class="st-preview-chip"></div><div class="st-preview-chip alt"></div></div>
          </div>
        </div>
      </div>
    </div>
    <div class="st-palette-row">
      ${palettePreview()}
    </div>
  </div>`;
}

const CSS = `
.st-overlay, .st-overlay * {
  box-sizing: border-box;
  font-family: 'Inter', -apple-system, sans-serif;
  -webkit-font-smoothing: antialiased;
}
.st-overlay {
  position: fixed;
  inset: 0;
  z-index: 99999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(10, 10, 14, 0.62);
  backdrop-filter: blur(10px);
  animation: st-fade-in 0.14s ease;
}
@keyframes st-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes st-rise-in {
  from { opacity: 0; transform: translateY(12px) scale(0.985); }
  to { opacity: 1; transform: none; }
}
.st-panel {
  width: min(1040px, 96vw);
  height: min(760px, 90vh);
  border-radius: 24px;
  border: 1px solid color-mix(in srgb, var(--color-bg-hover, #2a273f), white 6%);
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-bg-overlay, #1f1d2e), black 6%) 0%, var(--color-bg-default, #191724) 100%);
  box-shadow: 0 28px 80px rgba(0, 0, 0, 0.45);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  animation: st-rise-in 0.18s cubic-bezier(0.22, 1, 0.36, 1);
}
.st-hdr {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 20px 22px;
  background: linear-gradient(180deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0) 100%);
  border-bottom: 1px solid color-mix(in srgb, var(--color-bg-hover, #2a273f), white 6%);
}
.st-hdr-left {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}
.st-brand-mark {
  width: 40px;
  height: 40px;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--color-iris, #c4a7e7);
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-bg-surface, #26233a), white 6%), var(--color-bg-overlay, #1f1d2e));
  border: 1px solid color-mix(in srgb, var(--color-bg-hover, #2a273f), white 8%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.04);
}
.st-brand-copy {
  min-width: 0;
}
.st-brand-copy h2 {
  margin: 0;
  font-size: 18px;
  line-height: 1.1;
  letter-spacing: -0.02em;
  color: var(--color-text-default, #e0def4);
}
.st-brand-copy p {
  margin: 6px 0 0;
  font-size: 12px;
  line-height: 1.45;
  color: var(--color-text-muted, #908caa);
}
.st-ico, .st-ico svg {
  width: 16px;
  height: 16px;
  display: block;
  flex-shrink: 0;
}
.st-x {
  width: 34px;
  height: 34px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: transparent;
  color: var(--color-text-subtle, #6e6a86);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.15s, color 0.15s, border-color 0.15s;
}
.st-x:hover {
  color: var(--color-text-default, #e0def4);
  background: var(--color-bg-hover, #2a273f);
  border-color: color-mix(in srgb, var(--color-bg-hover, #2a273f), white 10%);
}
.st-body {
  min-height: 0;
  flex: 1;
  display: grid;
  grid-template-columns: 250px minmax(0, 1fr);
  background: var(--color-bg-default, #191724);
}
.st-nav-wrap {
  min-height: 0;
  padding: 18px;
  border-right: 1px solid color-mix(in srgb, var(--color-bg-hover, #2a273f), white 6%);
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-bg-overlay, #1f1d2e), black 3%) 0%, var(--color-bg-default, #191724) 100%);
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.st-nav-card {
  padding: 16px;
  border-radius: 18px;
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-bg-surface, #26233a), white 4%) 0%, var(--color-bg-overlay, #1f1d2e) 100%);
  border: 1px solid color-mix(in srgb, var(--color-bg-hover, #2a273f), white 7%);
}
.st-nav-eyebrow {
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--color-foam, #9ccfd8);
  margin-bottom: 8px;
}
.st-nav-title {
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--color-text-default, #e0def4);
}
.st-nav-copy {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.45;
  color: var(--color-text-muted, #908caa);
}
.st-nav {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.st-ni {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 12px;
  border: 1px solid transparent;
  border-radius: 14px;
  background: transparent;
  color: var(--color-text-muted, #908caa);
  font-size: 13px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  transition: background 0.15s, color 0.15s, border-color 0.15s, transform 0.15s;
}
.st-ni span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.st-ni:hover {
  color: var(--color-text-default, #e0def4);
  background: var(--color-bg-hover, #2a273f);
  border-color: color-mix(in srgb, var(--color-bg-hover, #2a273f), white 8%);
  transform: translateY(-1px);
}
.st-ni.on {
  color: var(--color-text-default, #e0def4);
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-bg-surface, #26233a), white 4%) 0%, var(--color-bg-hover, #2a273f) 100%);
  border-color: color-mix(in srgb, var(--color-iris, #c4a7e7), transparent 72%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.04);
}
.st-ni.on .st-ico,
.st-ni.on .st-ico svg {
  color: var(--color-iris, #c4a7e7);
}
.st-scroll {
  min-width: 0;
  overflow-y: auto;
  padding: 22px;
  scrollbar-width: thin;
  scrollbar-color: var(--color-bg-surface, #26233a) transparent;
  scroll-behavior: smooth;
}
.st-scroll::-webkit-scrollbar { width: 8px; }
.st-scroll::-webkit-scrollbar-track { background: transparent; }
.st-scroll::-webkit-scrollbar-thumb {
  background: var(--color-bg-surface, #26233a);
  border-radius: 999px;
}
.st-section {
  margin-bottom: 18px;
  padding: 20px;
  border-radius: 22px;
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-bg-overlay, #1f1d2e), white 3%) 0%, var(--color-bg-overlay, #1f1d2e) 100%);
  border: 1px solid color-mix(in srgb, var(--color-bg-hover, #2a273f), white 8%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.02);
}
.st-kicker {
  margin-bottom: 8px;
  font-size: 10px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.14em;
  color: var(--color-text-subtle, #6e6a86);
}
.st-section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;
}
.st-section-title {
  margin: 0;
  font-size: 20px;
  line-height: 1.1;
  letter-spacing: -0.03em;
  color: var(--color-text-default, #e0def4);
}
.st-section-copy {
  margin-top: 8px;
  max-width: 620px;
  font-size: 13px;
  line-height: 1.55;
  color: var(--color-text-muted, #908caa);
}
.st-preview {
  margin-bottom: 18px;
  padding: 16px;
  border-radius: 20px;
  border: 1px solid color-mix(in srgb, var(--color-bg-hover, #2a273f), white 8%);
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-bg-default, #191724), white 2%) 0%, var(--color-bg-default, #191724) 100%);
}
.st-preview-shell {
  min-height: 220px;
  display: grid;
  grid-template-columns: 116px minmax(0, 1fr);
  border-radius: 18px;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--color-bg-hover, #2a273f), white 8%);
  background: var(--color-bg-default, #191724);
}
.st-preview-sidebar {
  padding: 14px 10px;
  background: var(--color-bg-overlay, #1f1d2e);
  border-right: 1px solid color-mix(in srgb, var(--color-bg-hover, #2a273f), white 6%);
}
.st-preview-logo {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 18px;
  font-size: 12px;
  font-weight: 700;
  color: var(--color-text-default, #e0def4);
}
.st-preview-logo span {
  width: 18px;
  height: 18px;
  border-radius: 6px;
  background: var(--color-iris, #c4a7e7);
  box-shadow: 0 0 0 4px rgba(196,167,231,0.16);
}
.st-preview-nav {
  height: 34px;
  margin-bottom: 6px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 10px;
  color: var(--color-text-muted, #908caa);
  font-size: 11px;
  font-weight: 600;
}
.st-preview-nav i {
  width: 14px;
  height: 14px;
  border-radius: 999px;
  background: currentColor;
  opacity: 0.55;
}
.st-preview-nav.on {
  color: var(--color-text-default, #e0def4);
  background: var(--color-bg-hover, #2a273f);
}
.st-preview-main {
  min-width: 0;
  padding: 14px;
  background: linear-gradient(180deg, var(--color-bg-surface, #26233a) 0%, var(--color-bg-default, #191724) 65%);
}
.st-preview-topbar {
  height: 36px;
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
}
.st-preview-dot {
  width: 12px;
  height: 12px;
  border-radius: 999px;
  background: var(--color-foam, #9ccfd8);
  box-shadow: 18px 0 0 var(--color-gold, #f6c177), 36px 0 0 var(--color-love, #eb6f92);
}
.st-preview-url {
  flex: 1;
  height: 100%;
  border-radius: 12px;
  padding: 0 14px;
  display: flex;
  align-items: center;
  background: var(--color-bg-overlay, #1f1d2e);
  border: 1px solid color-mix(in srgb, var(--color-bg-hover, #2a273f), white 8%);
  color: var(--color-text-subtle, #6e6a86);
  font-size: 11px;
}
.st-preview-badge {
  height: 28px;
  padding: 0 10px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  background: color-mix(in srgb, var(--color-iris, #c4a7e7), transparent 84%);
  color: var(--color-iris, #c4a7e7);
  font-size: 11px;
  font-weight: 700;
}
.st-preview-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(180px, 0.9fr);
  gap: 12px;
}
.st-preview-card,
.st-preview-stack {
  min-width: 0;
}
.st-preview-card {
  border-radius: 16px;
  padding: 14px;
  background: color-mix(in srgb, var(--color-bg-surface, #26233a), white 2%);
  border: 1px solid color-mix(in srgb, var(--color-bg-hover, #2a273f), white 7%);
}
.st-preview-card-lg {
  min-height: 124px;
}
.st-preview-card-kicker {
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--color-foam, #9ccfd8);
  margin-bottom: 10px;
}
.st-preview-card-title {
  font-size: 18px;
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: -0.03em;
  color: var(--color-text-default, #e0def4);
}
.st-preview-card-copy {
  margin-top: 8px;
  font-size: 12px;
  line-height: 1.55;
  color: var(--color-text-muted, #908caa);
}
.st-preview-stack {
  display: grid;
  gap: 12px;
}
.st-preview-line {
  height: 10px;
  border-radius: 999px;
  background: var(--color-bg-hover, #2a273f);
  margin-bottom: 8px;
}
.st-preview-line-lg {
  width: 74%;
  height: 12px;
}
.st-preview-chip {
  display: inline-block;
  width: 92px;
  height: 28px;
  border-radius: 999px;
  margin-right: 8px;
  background: var(--color-pine, #31748f);
}
.st-preview-chip.alt {
  width: 74px;
  background: var(--color-bg-hover, #2a273f);
}
.st-palette-row {
  margin-top: 14px;
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.st-palette-swatch {
  width: 34px;
  height: 34px;
  border-radius: 12px;
  border: 1px solid rgba(255,255,255,0.08);
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.05);
}
.st-group {
  margin-top: 18px;
}
.st-group:first-of-type {
  margin-top: 0;
}
.st-group-title {
  margin-bottom: 10px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--color-text-subtle, #6e6a86);
}
.st-r {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding: 14px 0;
  border-bottom: 1px solid color-mix(in srgb, var(--color-bg-hover, #2a273f), white 6%);
}
.st-r:last-child {
  border-bottom: none;
  padding-bottom: 0;
}
.st-r:first-child {
  padding-top: 0;
}
.st-rl {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--color-text-default, #e0def4);
}
.st-rd {
  margin-top: 4px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--color-text-muted, #908caa);
}
.st-dd {
  position: relative;
  min-width: 176px;
  flex-shrink: 0;
}
.st-dd-btn,
.st-inp {
  width: 100%;
  height: 38px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--color-bg-hover, #2a273f), white 8%);
  background: var(--color-bg-overlay, #1f1d2e);
  color: var(--color-text-default, #e0def4);
  font-size: 13px;
  transition: background 0.15s, border-color 0.15s, transform 0.15s;
}
.st-dd-btn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 12px;
  text-align: left;
  cursor: pointer;
}
.st-dd-btn:hover,
.st-inp:hover {
  background: var(--color-bg-surface, #26233a);
  border-color: color-mix(in srgb, var(--color-bg-hover, #2a273f), white 14%);
}
.st-dd.open .st-dd-btn,
.st-inp:focus {
  outline: none;
  border-color: color-mix(in srgb, var(--color-iris, #c4a7e7), transparent 45%);
  box-shadow: 0 0 0 3px rgba(196,167,231,0.14);
}
.st-dd-ico,
.st-dd-ico svg {
  width: 14px;
  height: 14px;
  color: var(--color-text-subtle, #6e6a86);
  transition: transform 0.15s;
}
.st-dd.open .st-dd-ico,
.st-dd.open .st-dd-ico svg {
  transform: rotate(180deg);
}
.st-dd-list {
  display: none;
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  z-index: 30;
  max-height: 220px;
  overflow-y: auto;
  padding: 6px;
  border-radius: 14px;
  background: var(--color-bg-default, #191724);
  border: 1px solid color-mix(in srgb, var(--color-bg-hover, #2a273f), white 8%);
  box-shadow: 0 16px 40px rgba(0,0,0,0.42);
}
.st-dd-list.open {
  display: block;
}
.st-dd-item {
  padding: 9px 10px;
  border-radius: 10px;
  color: var(--color-text-muted, #908caa);
  font-size: 13px;
  cursor: pointer;
  transition: background 0.12s, color 0.12s;
}
.st-dd-item:hover {
  background: var(--color-bg-hover, #2a273f);
  color: var(--color-text-default, #e0def4);
}
.st-dd-item.on {
  background: color-mix(in srgb, var(--color-iris, #c4a7e7), transparent 82%);
  color: var(--color-iris, #c4a7e7);
}
.st-inp {
  padding: 0 12px;
  caret-color: var(--color-iris, #c4a7e7);
}
.st-inp::placeholder {
  color: var(--color-text-subtle, #6e6a86);
}
.st-input-sm {
  width: 58px;
  text-align: center;
}
.st-input-md {
  width: 240px;
}
.st-actions,
.st-inline {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.st-btn {
  height: 38px;
  padding: 0 14px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--color-bg-hover, #2a273f), white 10%);
  background: var(--color-bg-surface, #26233a);
  color: var(--color-text-default, #e0def4);
  font-size: 13px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  transition: transform 0.15s, background 0.15s, border-color 0.15s, color 0.15s;
}
.st-btn:hover {
  transform: translateY(-1px);
  border-color: color-mix(in srgb, var(--color-bg-hover, #2a273f), white 16%);
  background: var(--color-bg-hover, #2a273f);
}
.st-btn-p {
  background: var(--color-pine, #31748f);
  border-color: color-mix(in srgb, var(--color-pine, #31748f), white 18%);
  color: white;
}
.st-btn-p:hover {
  background: color-mix(in srgb, var(--color-pine, #31748f), white 8%);
}
.st-btn-d {
  background: transparent;
  border-color: color-mix(in srgb, var(--color-love, #eb6f92), transparent 55%);
  color: var(--color-love, #eb6f92);
}
.st-btn-d:hover {
  background: var(--color-love, #eb6f92);
  color: white;
  border-color: var(--color-love, #eb6f92);
}
.toggle {
  width: 46px;
  height: 26px;
  border-radius: 999px;
  background: var(--color-bg-surface, #26233a);
  border: 1px solid color-mix(in srgb, var(--color-bg-hover, #2a273f), white 10%);
  position: relative;
  cursor: pointer;
  transition: background 0.2s, border-color 0.2s;
  flex-shrink: 0;
}
.toggle::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--color-text-muted, #908caa);
  transition: transform 0.2s, background 0.2s;
}
.toggle.on {
  background: var(--color-pine, #31748f);
  border-color: var(--color-pine, #31748f);
}
.toggle.on::after {
  transform: translateX(20px);
  background: var(--color-text-default, #e0def4);
}
.st-range {
  min-width: 190px;
  display: flex;
  align-items: center;
  gap: 12px;
}
.st-range input[type="range"] {
  -webkit-appearance: none;
  appearance: none;
  flex: 1;
  height: 4px;
  border-radius: 999px;
  background: var(--color-bg-surface, #26233a);
  outline: none;
  cursor: pointer;
}
.st-range input[type="range"]::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--color-iris, #c4a7e7);
  box-shadow: 0 0 0 4px rgba(196,167,231,0.18);
}
.st-range input[type="range"]::-moz-range-thumb {
  width: 14px;
  height: 14px;
  border: none;
  border-radius: 50%;
  background: var(--color-iris, #c4a7e7);
  box-shadow: 0 0 0 4px rgba(196,167,231,0.18);
}
.st-rv {
  min-width: 42px;
  text-align: right;
  font-size: 12px;
  font-weight: 700;
  color: var(--color-text-muted, #908caa);
}
.st-data-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 10px;
  margin: 14px 0 16px;
}
.st-data-pill {
  padding: 12px 12px 10px;
  border-radius: 16px;
  background: var(--color-bg-default, #191724);
  border: 1px solid color-mix(in srgb, var(--color-bg-hover, #2a273f), white 8%);
}
.st-data-pill strong {
  display: block;
  font-size: 13px;
  color: var(--color-text-default, #e0def4);
}
.st-data-pill span {
  display: block;
  margin-top: 4px;
  font-size: 11px;
  color: var(--color-text-muted, #908caa);
  line-height: 1.45;
}
.st-note {
  margin-top: 12px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--color-text-muted, #908caa);
}
.st-status {
  margin-top: 10px;
  min-height: 18px;
  font-size: 12px;
  color: var(--color-text-subtle, #6e6a86);
}
.st-status[data-tone="good"] {
  color: var(--color-foam, #9ccfd8);
}
.st-status[data-tone="warn"] {
  color: var(--color-gold, #f6c177);
}
@media (max-width: 900px) {
  .st-body {
    grid-template-columns: 1fr;
  }
  .st-nav-wrap {
    border-right: none;
    border-bottom: 1px solid color-mix(in srgb, var(--color-bg-hover, #2a273f), white 6%);
  }
}
@media (max-width: 760px) {
  .st-r,
  .st-section-head {
    flex-direction: column;
    align-items: flex-start;
  }
  .st-preview-shell,
  .st-preview-grid {
    grid-template-columns: 1fr;
  }
  .st-input-md,
  .st-dd,
  .st-range {
    width: 100%;
    min-width: 0;
  }
}
`;

function wire(el: HTMLElement) {
  el.querySelectorAll<HTMLButtonElement>('.toggle[data-toggle]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const key = btn.dataset.toggle!;
      const cur = (await configAPI.get(key) as string) === 'true';
      await configAPI.set(key, String(!cur));
      btn.classList.toggle('on', !cur);
      applySetting(key, String(!cur));
    });
  });

  el.querySelectorAll<HTMLInputElement>('input[data-key]').forEach(inp => {
    let t: ReturnType<typeof setTimeout>;
    const handler = () => {
      clearTimeout(t);
      t = setTimeout(async () => {
        await configAPI.set(inp.dataset.key!, inp.value);
        applySetting(inp.dataset.key!, inp.value);
      }, 250);
    };
    inp.addEventListener('input', handler);
    inp.addEventListener('change', handler);
  });

  el.querySelectorAll<HTMLInputElement>('input[type="range"][data-key]').forEach(slider => {
    const rv = slider.parentElement?.querySelector<HTMLElement>('.st-rv');
    const update = async () => {
      const v = slider.value;
      if (rv) rv.textContent = `${v}%`;
      await configAPI.set(slider.dataset.key!, v);
      applySetting(slider.dataset.key!, v);
    };
    slider.addEventListener('input', update);
  });

  wireDropdowns(el);
}

async function build() {
  if (!styleEl) {
    const fontLink = document.createElement('link');
    fontLink.rel = 'stylesheet';
    fontLink.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap';
    shadow.appendChild(fontLink);
    styleEl = document.createElement('style');
    styleEl.textContent = CSS;
    shadow.appendChild(styleEl);
  }

  ddSeq = 0;
  const cloakMode = (await configAPI.get('cloakMode') as string) || 'none';
  const cloakAuto = (await configAPI.get('cloakAuto') as string) === 'true';
  const tabCloak = (await configAPI.get('tabCloak') as string) || 'none';
  const antiClose = (await configAPI.get('antiClose') as string) === 'true';
  const panicKey = (await configAPI.get('panicKey') as string) || '`';
  const panicUrl = (await configAPI.get('panicUrl') as string) || DEFAULT_PANIC_URL;
  const customBg = (await configAPI.get('customBg') as string) || '';
  const bgDim = (await configAPI.get('bgDim') as string) || '40';
  const uiFont = (await configAPI.get('uiFont') as string) || 'Inter';
  const animations = (await configAPI.get('animations') as string) !== 'false';
  const engine = (await configAPI.get('engine') as string) || 'https://search.brave.com/search?q=';
  const suggestions = (await configAPI.get('suggestions') as string) !== 'false';
  const wisp = (await configAPI.get('wisp') as string) || '';

  overlayEl = document.createElement('div');
  overlayEl.className = 'st-overlay';

  const navHtml = SECTIONS.map(section =>
    `<button class="st-ni" data-nav-to="${section.id}">${section.svg}<span>${esc(section.label)}</span></button>`
  ).join('');

  const contentHtml = `
    <section class="st-section" data-section="appearance">
      <div class="st-kicker">Appearance</div>
      <div class="st-section-head">
        <div>
          <div class="st-section-title">Make settings feel native to Lunar</div>
          <div class="st-section-copy">The popup now uses the same palette, contrast, and surface hierarchy as the main browser, sidebar, and music views.</div>
        </div>
      </div>
      ${previewHtml()}
      <div class="st-group">
        <div class="st-group-title">Interface</div>
        <div class="st-r">
          <div>
            <div class="st-rl">Font</div>
            <div class="st-rd">Choose the typeface used across the UI.</div>
          </div>
          ${dropdown({ value: uiFont, key: 'uiFont', items: FONTS.map(font => ({ label: font.name, value: font.name })) })}
        </div>
        <div class="st-r">
          <div>
            <div class="st-rl">Animations</div>
            <div class="st-rd">Keep motion and transitions on, or make the interface feel more static.</div>
          </div>
          <button class="toggle${animations ? ' on' : ''}" data-toggle="animations"></button>
        </div>
      </div>
      <div class="st-group">
        <div class="st-group-title">Background</div>
        <div class="st-r">
          <div>
            <div class="st-rl">Background image</div>
            <div class="st-rd">Use one image across the app while keeping text readable.</div>
          </div>
          <div class="st-actions">
            <label class="st-btn" style="cursor:pointer;">
              Choose file
              <input type="file" id="st-bg-file" accept="image/*" style="display:none;" />
            </label>
            <span id="st-bg-name" class="st-note" style="margin:0;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${customBg ? 'Background saved' : 'No image selected'}</span>
            ${customBg ? '<button class="st-btn st-btn-d" id="st-bg-clear">Clear</button>' : ''}
          </div>
        </div>
        <div class="st-r">
          <div>
            <div class="st-rl">Background dim</div>
            <div class="st-rd">Add a darker overlay so tabs, cards, and text stay clear.</div>
          </div>
          <div class="st-range"><input type="range" min="0" max="90" step="5" data-key="bgDim" value="${esc(bgDim)}" /><span class="st-rv">${esc(bgDim)}%</span></div>
        </div>
      </div>
    </section>

    <section class="st-section" data-section="privacy">
      <div class="st-kicker">Privacy</div>
      <div class="st-section-head">
        <div>
          <div class="st-section-title">Control how Lunar looks from the outside</div>
          <div class="st-section-copy">Quick cloaking controls stay grouped together with panic and close protection settings.</div>
        </div>
      </div>
      <div class="st-group">
        <div class="st-group-title">URL cloaking</div>
        <div class="st-r">
          <div>
            <div class="st-rl">Cloaking mode</div>
            <div class="st-rd">Hide the real page URL behind a cleaner outer shell.</div>
          </div>
          ${dropdown({ value: cloakMode, key: 'cloakMode', items: [
            { label: 'Disabled', value: 'none' },
            { label: 'about:blank', value: 'aboutblank' },
            { label: 'Blob URL', value: 'blob' },
          ] })}
        </div>
        <div class="st-r">
          <div>
            <div class="st-rl">Auto cloak</div>
            <div class="st-rd">Apply the selected cloak automatically on page load.</div>
          </div>
          <button class="toggle${cloakAuto ? ' on' : ''}" data-toggle="cloakAuto"></button>
        </div>
      </div>
      <div class="st-group">
        <div class="st-group-title">Tab disguise</div>
        <div class="st-r">
          <div>
            <div class="st-rl">Tab preset</div>
            <div class="st-rd">Swap the title and icon to blend in with school-friendly tabs.</div>
          </div>
          ${dropdown({ value: tabCloak, key: 'tabCloak', items: [
            { label: 'Disabled', value: 'none' },
            ...TAB_PRESETS.map(preset => ({ label: preset.title, value: preset.title })),
          ] })}
        </div>
      </div>
      <div class="st-group">
        <div class="st-group-title">Safety</div>
        <div class="st-r">
          <div>
            <div class="st-rl">Confirm before close</div>
            <div class="st-rd">Show a browser warning before the tab is closed.</div>
          </div>
          <button class="toggle${antiClose ? ' on' : ''}" data-toggle="antiClose"></button>
        </div>
        <div class="st-r">
          <div>
            <div class="st-rl">Panic key</div>
            <div class="st-rd">Press one key to instantly leave the current page.</div>
          </div>
          <input class="st-inp st-input-sm" data-key="panicKey" value="${esc(panicKey)}" maxlength="1" />
        </div>
        <div class="st-r">
          <div>
            <div class="st-rl">Panic URL</div>
            <div class="st-rd">Where Lunar should redirect when the panic key is pressed.</div>
          </div>
          <input class="st-inp st-input-md" data-key="panicUrl" value="${esc(panicUrl)}" placeholder="${DEFAULT_PANIC_URL}" />
        </div>
      </div>
    </section>

    <section class="st-section" data-section="search">
      <div class="st-kicker">Search</div>
      <div class="st-section-head">
        <div>
          <div class="st-section-title">Tune search and navigation defaults</div>
          <div class="st-section-copy">Address bar behavior stays simple, with just the search engine and suggestion toggle most people need.</div>
        </div>
      </div>
      <div class="st-group">
        <div class="st-group-title">Defaults</div>
        <div class="st-r">
          <div>
            <div class="st-rl">Search engine</div>
            <div class="st-rd">Used when the address bar receives a search instead of a direct URL.</div>
          </div>
          ${dropdown({ value: engine, key: 'engine', items: ENGINES.map(item => ({ label: item.name, value: item.url })) })}
        </div>
        <div class="st-r">
          <div>
            <div class="st-rl">Suggestions</div>
            <div class="st-rd">Show search suggestions while typing in the address bar.</div>
          </div>
          <button class="toggle${suggestions ? ' on' : ''}" data-toggle="suggestions"></button>
        </div>
      </div>
    </section>

    <section class="st-section" data-section="advanced">
      <div class="st-kicker">Advanced</div>
      <div class="st-section-head">
        <div>
          <div class="st-section-title">Network controls and full-site backup</div>
          <div class="st-section-copy">Export and import now cover settings, bookmarks, extensions, games data, music player IndexedDB state, and recent games from localStorage.</div>
        </div>
      </div>
      <div class="st-group">
        <div class="st-group-title">WISP server</div>
        <div class="st-r">
          <div>
            <div class="st-rl">Server URL</div>
            <div class="st-rd">WebSocket proxy used for network connections.</div>
          </div>
          <div class="st-actions" style="flex:1;justify-content:flex-end;">
            <input class="st-inp" style="flex:1;min-width:220px;max-width:440px;" id="st-wisp" value="${esc(wisp)}" placeholder="wss://..." />
            <button class="st-btn" id="st-wisp-default">Default</button>
            <button class="st-btn st-btn-p" id="st-wisp-save">Save</button>
          </div>
        </div>
      </div>
      <div class="st-group">
        <div class="st-group-title">Backup contents</div>
        <div class="st-data-grid">
          <div class="st-data-pill"><strong>Settings</strong><span>All values from LunarDB Settings</span></div>
          <div class="st-data-pill"><strong>Bookmarks</strong><span>Saved bookmarks and new tab favorites</span></div>
          <div class="st-data-pill"><strong>Extensions</strong><span>Extension store data</span></div>
          <div class="st-data-pill"><strong>Games</strong><span>Stored game stats and related data</span></div>
          <div class="st-data-pill"><strong>Music</strong><span>IndexedDB player and liked songs state</span></div>
          <div class="st-data-pill"><strong>Recent games</strong><span>LocalStorage recent history</span></div>
        </div>
        <div class="st-actions">
          <button class="st-btn st-btn-p" id="st-export">Export site backup</button>
          <label class="st-btn" style="cursor:pointer;">
            Import backup
            <input type="file" id="st-import-file" accept=".json" style="display:none;" />
          </label>
        </div>
        <div class="st-note">Old settings-only JSON exports still import correctly. New backups restore the broader site data set.</div>
        <div class="st-status" id="st-transfer-status">Ready to export or restore Lunar data.</div>
      </div>
      <div class="st-group">
        <div class="st-group-title">Reset</div>
        <div class="st-r">
          <div>
            <div class="st-rl">Reset settings</div>
            <div class="st-rd">Clear the settings store and rebuild it with Lunar defaults. Bookmarks, extensions, games, and music data stay untouched.</div>
          </div>
          <button class="st-btn st-btn-d" id="st-reset-all">Reset settings</button>
        </div>
      </div>
    </section>
  `;

  overlayEl.innerHTML = renderSettingsPopup(navHtml, contentHtml);

  overlayEl.querySelector('.st-x')?.addEventListener('click', close);
  overlayEl.addEventListener('mousedown', e => {
    if ((e.target as HTMLElement).classList.contains('st-overlay')) close();
  });

  const scrollEl = overlayEl.querySelector<HTMLElement>('.st-scroll')!;
  const navBtns = overlayEl.querySelectorAll<HTMLButtonElement>('.st-ni');

  const sectionTop = (id: string) => {
    const sec = overlayEl!.querySelector<HTMLElement>(`[data-section="${id}"]`);
    return sec ? sec.offsetTop - scrollEl.offsetTop : 0;
  };

  const scrollTargetTop = (id: string) => {
    const max = scrollEl.scrollHeight - scrollEl.clientHeight;
    return Math.min(sectionTop(id), max);
  };

  let rafId = 0;
  let scrollLock = 0;
  const setActiveNav = (id: string) => {
    navBtns.forEach(btn => btn.classList.toggle('on', btn.dataset.navTo === id));
  };

  navBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.navTo!;
      scrollLock = performance.now() + 450;
      setActiveNav(target);
      scrollEl.scrollTo({ top: scrollTargetTop(target), behavior: 'smooth' });
    });
  });

  const updateScrollSpy = () => {
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      if (performance.now() < scrollLock) return;
      const max = scrollEl.scrollHeight - scrollEl.clientHeight;
      const y = scrollEl.scrollTop;
      const appearanceTop = sectionTop('appearance');
      const privacyTop = sectionTop('privacy');
      const searchTop = sectionTop('search');
      const advancedTop = Math.min(sectionTop('advanced'), max);
      let activeId = 'appearance';
      if (y >= advancedTop - 72) activeId = 'advanced';
      else if (y >= searchTop - 72) activeId = 'search';
      else if (y >= privacyTop - 72) activeId = 'privacy';
      else if (y >= appearanceTop - 72) activeId = 'appearance';
      setActiveNav(activeId);
    });
  };

  scrollEl.addEventListener('scroll', updateScrollSpy);
  navBtns[0]?.classList.add('on');

  wire(overlayEl);
  replaceIcons?.(overlayEl);

  overlayEl.querySelector('#st-wisp-save')?.addEventListener('click', async () => {
    const inp = overlayEl!.querySelector<HTMLInputElement>('#st-wisp');
    if (!inp) return;
    await configAPI.set('wisp', inp.value);
    setTransferStatus('Saved WISP server.', 'good');
  });

  overlayEl.querySelector('#st-wisp-default')?.addEventListener('click', async () => {
    const isHttps = location.protocol === 'https:';
    const local = `${isHttps ? 'wss' : 'ws'}://${location.host}/v1/socket/`;
    await configAPI.set('wisp', local);
    const inp = overlayEl!.querySelector<HTMLInputElement>('#st-wisp');
    if (inp) inp.value = local;
    setTransferStatus('Reset WISP server to the local default.', 'good');
  });

  overlayEl.querySelector('#st-export')?.addEventListener('click', async () => {
    try {
      setTransferStatus('Exporting full site backup...');
      await exportSiteData();
      setTransferStatus('Exported full site backup.', 'good');
    } catch {
      setTransferStatus('Backup export failed.', 'warn');
    }
  });

  const importFile = overlayEl.querySelector<HTMLInputElement>('#st-import-file');
  importFile?.addEventListener('change', async () => {
    const file = importFile.files?.[0];
    if (!file) return;
    try {
      setTransferStatus('Importing backup...');
      const text = await file.text();
      const data = JSON.parse(text) as Record<string, any>;
      await importSiteData(data);
      setTransferStatus('Imported Lunar data successfully.', 'good');
      close();
      open();
    } catch {
      setTransferStatus('Import failed. Check that the file is valid JSON.', 'warn');
    } finally {
      if (importFile) importFile.value = '';
    }
  });

  overlayEl.querySelector('#st-reset-all')?.addEventListener('click', async () => {
    try {
      await configAPI.store.clear();
      await configAPI.init();
      await applyStoredSettings();
      setTransferStatus('Reset settings to Lunar defaults.', 'good');
      close();
      open();
    } catch {
      setTransferStatus('Could not reset settings.', 'warn');
    }
  });

  overlayEl.addEventListener('click', e => {
    if (!(e.target as HTMLElement).closest('.st-dd')) closeAllDropdowns(overlayEl!);
  });

  const bgFile = overlayEl.querySelector<HTMLInputElement>('#st-bg-file');
  if (bgFile) {
    bgFile.addEventListener('change', async () => {
      const file = bgFile.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async e => {
        const url = e.target?.result as string;
        await configAPI.set('customBg', url);
        applyBg(url);
        const nameEl = overlayEl!.querySelector<HTMLElement>('#st-bg-name');
        if (nameEl) nameEl.textContent = file.name;
      };
      reader.readAsDataURL(file);
    });
  }

  overlayEl.querySelector('#st-bg-clear')?.addEventListener('click', async () => {
    await configAPI.set('customBg', '');
    applyBg('');
    const nameEl = overlayEl!.querySelector<HTMLElement>('#st-bg-name');
    if (nameEl) nameEl.textContent = 'No image selected';
    setTransferStatus('Cleared background image.', 'good');
  });

  shadow.appendChild(overlayEl);
}

export function open() {
  if (overlayEl) return;
  void build();
}

export function close() {
  if (overlayEl) {
    overlayEl.remove();
    overlayEl = null;
  }
}

function setVars(el: HTMLElement | null, colors: Record<string, string>) {
  if (!el) return;
  for (const [key, value] of Object.entries(colors)) {
    el.style.setProperty(`--color-${key}`, value);
  }
}

function pushToFrame(frame: HTMLIFrameElement, colors: Record<string, string>) {
  try {
    const doc = frame.contentDocument;
    if (!doc?.documentElement) return;
    setVars(doc.documentElement, colors);
    const id = 'lunar-theme-override';
    let style = doc.getElementById(id) as HTMLStyleElement | null;
    if (!style) {
      style = doc.createElement('style');
      style.id = id;
      (doc.head || doc.documentElement).appendChild(style);
    }
    const vars = Object.entries(colors).map(([key, value]) => `--color-${key}:${value};`).join('');
    style.textContent = `:root{${vars}}`;
  } catch {}
}

function applyColors(colors: Record<string, string>) {
  currentColors = colors;
  setVars(document.documentElement, colors);
  const shadowRoot = getShadowRoot();
  if (shadowRoot) setVars(shadowRoot.host as HTMLElement, colors);
  if (overlayEl) setVars(overlayEl, colors);
  frames.forEach(frame => pushToFrame(frame, colors));
}

function applyTheme(_name: string) {
  applyColors(resolveThemeColors());
}

function applyTabCloak(preset: string) {
  if (preset === 'none' || !preset) {
    document.title = DEFAULT_TITLE;
    const link = document.querySelector<HTMLLinkElement>('link[rel*="icon"]');
    if (link) link.href = '/favicon.ico';
    return;
  }
  const found = TAB_PRESETS.find(item => item.title === preset);
  if (!found) return;
  document.title = found.title;
  let link = document.querySelector<HTMLLinkElement>('link[rel*="icon"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  link.href = found.favicon;
}

function applyAntiClose(on: boolean) {
  if (antiCloseHandler) {
    window.removeEventListener('beforeunload', antiCloseHandler);
    antiCloseHandler = null;
  }
  if (on) {
    antiCloseHandler = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', antiCloseHandler);
  }
}

function applyPanic(key: string, url: string) {
  if (panicHandler) {
    document.removeEventListener('keydown', panicHandler);
    panicHandler = null;
  }
  if (key) {
    panicHandler = (e: KeyboardEvent) => {
      if (e.key === key && !(e.target as HTMLElement)?.matches?.('input,textarea,[contenteditable]')) {
        window.location.replace(url || DEFAULT_PANIC_URL);
      }
    };
    document.addEventListener('keydown', panicHandler);
  }
}

function applyBg(url: string) {
  const el = document.body;
  if (url) {
    el.style.backgroundImage = `url(${url})`;
    el.style.backgroundSize = 'cover';
    el.style.backgroundPosition = 'center';
    el.style.backgroundAttachment = 'fixed';
  } else {
    el.style.backgroundImage = '';
    el.style.backgroundSize = '';
    el.style.backgroundPosition = '';
    el.style.backgroundAttachment = '';
  }
}

function applyFont(name: string) {
  const font = FONTS.find(item => item.name === name) || FONTS[0];
  const stack = font.stack;
  [document.body, document.documentElement].forEach(el => {
    if (el) el.style.fontFamily = stack;
  });
  const shadowRoot = getShadowRoot();
  if (shadowRoot) {
    (shadowRoot.host as HTMLElement).style.fontFamily = stack;
  }
  frames.forEach(frame => {
    try {
      if (frame.contentDocument?.body) frame.contentDocument.body.style.fontFamily = stack;
    } catch {}
  });
  if (name !== 'System' && name !== 'Inter') {
    const id = `st-font-${name.replace(/\s+/g, '-').toLowerCase()}`;
    if (!document.getElementById(id)) {
      const link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(name)}:wght@400;500;600&display=swap`;
      document.head.appendChild(link);
    }
  }
}

function applyAnimations(on: boolean) {
  if (!on) {
    const style = document.getElementById('st-no-anim') || document.createElement('style');
    style.id = 'st-no-anim';
    style.textContent = '*, *::before, *::after { transition: none !important; animation: none !important; }';
    document.head.appendChild(style);
  } else {
    document.getElementById('st-no-anim')?.remove();
  }
}

function applyBgDim(pct: string) {
  const opacity = parseInt(pct || '0', 10) / 100;
  let overlay = document.getElementById('st-bg-dim');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'st-bg-dim';
    overlay.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:0;';
    document.body.appendChild(overlay);
  }
  overlay.style.background = `rgba(0,0,0,${opacity})`;
}

function applyCloakUrl(mode: string) {
  if (window !== window.top) return;
  const title = document.title || DEFAULT_TITLE;
  const icon = document.querySelector<HTMLLinkElement>('link[rel*="icon"]')?.href || '';
  const html = `<!DOCTYPE html><html><head><title>${title}</title>${icon ? `<link rel="icon" href="${icon}">` : ''}</head><body style="margin:0;overflow:hidden;height:100vh;"><iframe src="${location.href}" style="position:fixed;inset:0;width:100%;height:100%;border:none;"></iframe></body></html>`;

  if (mode === 'aboutblank') {
    const win = window.open('about:blank', '_blank');
    if (!win) return;
    win.document.write(html);
    win.document.close();
  } else if (mode === 'blob') {
    const blob = new Blob([html], { type: 'text/html' });
    window.open(URL.createObjectURL(blob), '_blank');
  }
}

function applySetting(key: string, value: string) {
  switch (key) {
    case 'tabCloak':
      applyTabCloak(value);
      break;
    case 'antiClose':
      applyAntiClose(value === 'true');
      break;
    case 'panicKey':
      configAPI.get('panicUrl').then(url => applyPanic(value, (url as string) || DEFAULT_PANIC_URL));
      break;
    case 'panicUrl':
      configAPI.get('panicKey').then(keyValue => applyPanic((keyValue as string) || '`', value));
      break;
    case 'customBg':
      applyBg(value);
      break;
    case 'bgDim':
      applyBgDim(value);
      break;
    case 'uiFont':
      applyFont(value);
      break;
    case 'animations':
      applyAnimations(value === 'true');
      break;
    case 'cloakMode':
      if (value !== 'none') applyCloakUrl(value);
      break;
    case 'engine':
      import('./search').then(m => m.resetEngineCache());
      import('./url').then(m => m.resetEngineCache());
      break;
  }
}

async function applyStoredSettings() {
  const tabCloak = (await configAPI.get('tabCloak') as string) || 'none';
  const antiClose = (await configAPI.get('antiClose') as string) === 'true';
  const panicKey = (await configAPI.get('panicKey') as string) || '`';
  const panicUrl = (await configAPI.get('panicUrl') as string) || DEFAULT_PANIC_URL;
  const customBg = (await configAPI.get('customBg') as string) || '';
  const cloakMode = (await configAPI.get('cloakMode') as string) || 'none';
  const cloakAuto = (await configAPI.get('cloakAuto') as string) === 'true';
  const uiFont = (await configAPI.get('uiFont') as string) || 'Inter';
  const animations = (await configAPI.get('animations') as string) !== 'false';
  const bgDim = (await configAPI.get('bgDim') as string) || '0';

  applyTheme('Lunar');
  applyFont(uiFont);
  applyAnimations(animations);
  applyTabCloak(tabCloak);
  applyAntiClose(antiClose);
  applyPanic(panicKey, panicUrl);
  applyBg(customBg);
  applyBgDim(bgDim);
  if (cloakAuto && cloakMode !== 'none') applyCloakUrl(cloakMode);
}

export async function init() {
  await applyStoredSettings();
  onUrl(id => {
    const frame = frames.get(id);
    if (frame) {
      const inject = () => pushToFrame(frame, currentColors);
      inject();
      frame.addEventListener('load', inject, { once: true });
      setTimeout(inject, 200);
    }
  });
}

void init();
