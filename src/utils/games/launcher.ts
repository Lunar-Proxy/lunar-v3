import { wrapper } from '../proxy/backend';
import { createGnMathHtmlMimePlugin } from '../tabs/gnMathMime';
import { gameKey } from './gameCatalog';
import { loadImageElement } from './imageCache';
import { createScramjetErrorPagePlugin } from '../proxy/scramjetErrorPage';
import { internalAppUrl } from '../build';
import { createSkipViewTransitionsPlugin } from '../tabs/skipViewTransitions';
import { loadScramjetUtils } from '../proxy/scramjetUtils';
import { readStored, storageReady, writeStored } from '../storage';
import { readSetting } from '../ui/settingsPrefs';
import { withTimeout } from '../async';
import { subDecode } from '../ui/fontsub';
import { openSealed } from '../sealed';
import type { Game } from './gameCatalog';

await storageReady();

function validGame(value: unknown): Game | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<Game>;
  if (typeof candidate.name !== 'string') return null;
  const rawUrl = typeof candidate.url === 'string' ? candidate.url : '';
  if (rawUrl) {
    try {
      const url = new URL(rawUrl, window.location.href);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    } catch {
      return null;
    }
  }
  return {
    name: candidate.name,
    url: rawUrl,
    icon: typeof candidate.icon === 'string' ? candidate.icon : '',
    desc: typeof candidate.desc === 'string' ? candidate.desc : '',
  };
}

function launchGame(): Game | null {
  let embedded: Game | null = null;
  try {
    embedded = validGame(JSON.parse(document.getElementById('item-data')?.textContent || 'null'));
  } catch {}
  if (embedded) embedded = { ...embedded, name: subDecode(embedded.name) };
  const wanted = new URLSearchParams(window.location.search).get('w') || '';
  let stored: Game | null = null;
  try {
    const raw = sessionStorage.getItem('_g7l');
    stored = validGame(JSON.parse(openSealed(raw) ?? raw ?? 'null'));
    sessionStorage.removeItem('_g7l');
  } catch {}

  if (embedded) return embedded;
  return stored && wanted && gameKey(stored.name) === wanted ? stored : null;
}

const game = launchGame();
const embed = document.querySelector<HTMLIFrameElement>('[data-lesson-embed]');
const loading = document.querySelector<HTMLElement>('[data-lesson-loading]');
const loadingText = document.querySelector<HTMLElement>('[data-lesson-status]');
const refreshButton = document.querySelector<HTMLElement>('[data-lesson-refresh]');
let gameFrame: { reload?: () => void } | null = null;

function enterGameFullscreen(): void {
  if (!embed || !readSetting('autoFullscreenGames', false)) return;
  const result = embed.requestFullscreen?.();
  if (!result) return;
  result.catch(() => {
    const retry = () => {
      document.removeEventListener('pointerdown', retry, true);
      const pending = embed?.requestFullscreen?.();
      if (pending) void pending.catch(() => {});
    };
    document.addEventListener('pointerdown', retry, { once: true, capture: true });
  });
}

function setLoading(message: string, error = false): void {
  if (loadingText) loadingText.textContent = message;
  if (loading) loading.dataset.error = String(error);
  if (loading) loading.hidden = false;
}

if (game && embed) {
  let gameNavigationStarted = false;
  const finishLoading = () => {
    loading?.setAttribute('hidden', '');
  };
  embed.addEventListener('load', () => {
    if (gameNavigationStarted) finishLoading();
  });
  embed.addEventListener('error', () => {
    if (gameNavigationStarted) setLoading('This game could not be loaded.', true);
  });

  void (async () => {
    const init = withTimeout(wrapper.init(), 20_000, 'Game initialization timed out');
    init.catch(() => undefined);
    let launchUrl = game.url;
    if (!launchUrl) {
      try {
        const response = await fetch(
          internalAppUrl('/api/resolve') + '?k=' + encodeURIComponent(gameKey(game.name)),
          { credentials: 'same-origin' },
        );
        const data = (await response.json()) as { url?: string };
        if (data?.url) launchUrl = data.url;
      } catch {}
    }
    if (!launchUrl) {
      setLoading('This content has no launch address.', true);
      return;
    }

    try {
      const controller = await init;
      if (!controller) throw new Error('Browser runtime unavailable');
      const [utils, gnMath, errorPage, skipViewTransitions] = await Promise.all([
        loadScramjetUtils(),
        createGnMathHtmlMimePlugin(),
        createScramjetErrorPagePlugin(),
        createSkipViewTransitionsPlugin(),
      ]);
      const frame = controller.createFrame(embed, {
        plugins: [new utils.HttpCachePlugin(), gnMath, errorPage, skipViewTransitions],
      });
      gameFrame = frame;
      gameNavigationStarted = true;
      frame.go(launchUrl);
      enterGameFullscreen();
      const prefix = new URL(wrapper.getConfig().prefix, location.origin).pathname;
      const deadline = Date.now() + 30_000;
      const reveal = window.setInterval(() => {
        try {
          if (Date.now() > deadline) {
            window.clearInterval(reveal);
            return;
          }
          const doc = embed!.contentDocument;
          if (!doc || !doc.URL.includes(prefix)) return;
          if (doc.readyState === 'loading' && !(doc.body?.childElementCount ?? 0)) return;
          window.clearInterval(reveal);
          finishLoading();
        } catch {
          window.clearInterval(reveal);
        }
      }, 120);
      window.addEventListener('pagehide', () => window.clearInterval(reveal), { once: true });
    } catch (error) {
      gameNavigationStarted = true;
      const reason = error instanceof Error ? error.message : 'Unknown runtime error';
      setLoading(`Could not start this content: ${reason}`, true);
    }
  })();
}

if (!game && loading) {
  const wanted = new URLSearchParams(window.location.search).has('w');
  setLoading(wanted ? 'Game not found.' : 'Pick a game from the library.', wanted);
}

if (game) {
  const title = document.querySelector<HTMLElement>('[data-lesson-name]');
  const icon = document.querySelector<HTMLImageElement>('[data-lesson-icon]');
  if (title) title.textContent = game.name;
  if (icon && game.icon) loadImageElement(icon, game.icon);

  const key = gameKey(game.name);
  const recent = readStored<Record<string, number>>('rec', {});
  recent[key] = Date.now();
  const trimmed = Object.entries(recent)
    .filter(([, at]) => Number.isFinite(at))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 200);
  writeStored('rec', Object.fromEntries(trimmed));
}

const FAV_KEY = 'gfavs';
const readFavs = (): Set<string> => {
  const value = readStored<unknown[]>(FAV_KEY, []);
  return new Set(
    Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [],
  );
};

const favButton = document.querySelector<HTMLButtonElement>('[data-lesson-mark]');
if (game && favButton) {
  const favLabel = favButton.querySelector<HTMLElement>('[data-lesson-mark-label]');
  const slug = gameKey(game.name);
  const syncFavButton = () => {
    const on = readFavs().has(slug);
    favButton.classList.toggle('active', on);
    favButton.setAttribute('aria-pressed', String(on));
    favButton.title = on ? 'Remove from favorites' : 'Add to favorites';
    if (favLabel) favLabel.textContent = on ? 'Favorited' : 'Favorite';
  };
  favButton.addEventListener('click', () => {
    const favs = readFavs();
    if (favs.has(slug)) favs.delete(slug);
    else favs.add(slug);
    writeStored(FAV_KEY, [...favs]);
    syncFavButton();
  });
  syncFavButton();
}

refreshButton?.addEventListener('click', () => {
  if (!embed) return;
  setLoading('Loading…');
  try {
    if (gameFrame?.reload) gameFrame.reload();
    else embed.contentWindow?.location.reload();
    enterGameFullscreen();
  } catch {
    setLoading('This game could not be reloaded.', true);
  }
});

const fullscreen = document.querySelector<HTMLElement>('[data-lesson-expand]');
fullscreen?.addEventListener('click', () => {
  if (!embed) return;
  const legacy = embed as HTMLIFrameElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
    msRequestFullscreen?: () => Promise<void> | void;
  };
  const request =
    embed.requestFullscreen ?? legacy.webkitRequestFullscreen ?? legacy.msRequestFullscreen;
  if (request) void Promise.resolve(request.call(embed)).catch(() => {});
});

window.addEventListener('message', event => {
  if (event.origin !== location.origin || event.data?.type !== '_h1') return;
  if (!embed || event.source !== embed.contentWindow) return;
  const fallback = window.setTimeout(() => {
    window.location.href = internalAppUrl('/gm4');
  }, 600);
  window.addEventListener(
    'pagehide',
    () => {
      window.clearTimeout(fallback);
    },
    { once: true },
  );
  history.back();
});
