import { wrapper } from '../proxy/backend';
import { createGnMathHtmlMimePlugin } from '../tabs/gnMathMime';
import { gameSlug } from './gameCatalog';
import { loadImageElement } from './imageCache';
import { createScramjetErrorPagePlugin } from '../proxy/scramjetErrorPage';
import { createSkipViewTransitionsPlugin } from '../tabs/skipViewTransitions';
import type { Game } from './gameCatalog';

function validGame(value: unknown): Game | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<Game>;
  if (typeof candidate.name !== 'string' || typeof candidate.url !== 'string') return null;
  try {
    const url = new URL(candidate.url, window.location.href);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  } catch {
    return null;
  }
  return {
    name: candidate.name,
    url: candidate.url,
    icon: typeof candidate.icon === 'string' ? candidate.icon : '',
    desc: typeof candidate.desc === 'string' ? candidate.desc : '',
  };
}

function launchGame(): Game | null {
  let embedded: Game | null = null;
  try {
    embedded = validGame(JSON.parse(document.getElementById('item-data')?.textContent || 'null'));
  } catch {}
  const wanted = new URLSearchParams(window.location.search).get('g') || '';
  let stored: Game | null = null;
  try {
    stored = validGame(JSON.parse(sessionStorage.getItem('_g7l') || 'null'));
    sessionStorage.removeItem('_g7l');
  } catch {}

  if (embedded) return embedded;
  return stored && wanted && gameSlug(stored.name) === wanted ? stored : null;
}

const game = launchGame();
const embed = document.querySelector<HTMLIFrameElement>('[data-lesson-embed]');
const loading = document.querySelector<HTMLElement>('[data-lesson-loading]');
const loadingText = document.querySelector<HTMLElement>('[data-lesson-status]');

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Game initialization timed out')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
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
    if (!game.url) {
      setLoading('This game has no launch address.', true);
      return;
    }

    try {
      const controller = await withTimeout(wrapper.init(), 10_000);
      if (!controller) throw new Error('Browser runtime unavailable');
      const frame = controller.createFrame(embed, {
        plugins: [
          await createGnMathHtmlMimePlugin(),
          await createScramjetErrorPagePlugin(),
          await createSkipViewTransitionsPlugin(),
        ],
      });
      gameNavigationStarted = true;
      frame.go(game.url);
    } catch (error) {
      gameNavigationStarted = true;
      const reason = error instanceof Error ? error.message : 'Unknown runtime error';
      setLoading(`Could not start this game in Lunar: ${reason}`, true);
    }
  })();
}

if (!game && loading && new URLSearchParams(window.location.search).has('g')) {
  setLoading('Game not found.', true);
}

if (game) {
  const title = document.querySelector<HTMLElement>('[data-lesson-name]');
  const icon = document.querySelector<HTMLImageElement>('[data-lesson-icon]');
  if (title) title.textContent = game.name;
  if (icon && game.icon) loadImageElement(icon, game.icon);
}

if (game) {
  const key = gameSlug(game.name);
  try {
    const recent = JSON.parse(localStorage.getItem('rec') || '{}') as Record<string, number>;
    recent[key] = Date.now();
    localStorage.setItem('rec', JSON.stringify(recent));
  } catch {}
}

const FAV_KEY = 'gfavs';
const readFavs = (): Set<string> => {
  try {
    const value = JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
    return new Set(
      Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [],
    );
  } catch {
    return new Set();
  }
};

const favButton = document.querySelector<HTMLButtonElement>('[data-lesson-mark]');
if (game && favButton) {
  const favLabel = favButton.querySelector<HTMLElement>('[data-lesson-mark-label]');
  const slug = gameSlug(game.name);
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
    try {
      localStorage.setItem(FAV_KEY, JSON.stringify([...favs]));
    } catch {}
    syncFavButton();
  });
  syncFavButton();
}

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
