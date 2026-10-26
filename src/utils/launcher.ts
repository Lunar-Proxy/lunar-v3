import { wrapper } from './backend';
import { createGnMathHtmlMimePlugin } from './tabs/gnMathMime';
import { gameSlug } from './gameCatalog';
import { loadImageElement } from './imageCache';
import { createScramjetErrorPagePlugin } from './scramjetErrorPage';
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
  const embedded = validGame((window as any).__gameData);
  const wanted = new URLSearchParams(window.location.search).get('g') || '';
  let stored: Game | null = null;
  try {
    stored = validGame(JSON.parse(sessionStorage.getItem('lunar:game-launch') || 'null'));
    sessionStorage.removeItem('lunar:game-launch');
  } catch {}

  if (embedded) return embedded;
  return stored && wanted && gameSlug(stored.name) === wanted ? stored : null;
}

const game = launchGame();
const embed = document.querySelector<HTMLIFrameElement>('[data-c-embed]');
const loading = document.querySelector<HTMLElement>('[data-c-loading]');
const loadingText = document.querySelector<HTMLElement>('[data-c-loading-text]');

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('Game initialization timed out')), ms);
    promise.then(
      value => {
        clearTimeout(timer);
        resolve(value);
      },
      error => {
        clearTimeout(timer);
        reject(error);
      },
    );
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
    if (!game.url) {
      setLoading('This game has no launch address.', true);
      return;
    }

    try {
      const parentLauncher = (window.parent as any).lunarCreateScramjetFrame;
      if (typeof parentLauncher === 'function') {
        gameNavigationStarted = true;
        await parentLauncher(embed, game.url);
        return;
      }

      const controller = await withTimeout(wrapper.init(), 10_000);
      if (!controller) throw new Error('Browser runtime unavailable');
      const frame = controller.createFrame(embed, {
        plugins: [await createGnMathHtmlMimePlugin(), await createScramjetErrorPagePlugin()],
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
  const title = document.querySelector<HTMLElement>('[data-c-name]');
  const icon = document.querySelector<HTMLImageElement>('[data-c-icon]');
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

const fullscreen = document.querySelector<HTMLElement>('[data-c-fullscreen]');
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

const copyButton = document.querySelector<HTMLElement>('[data-c-copy]');
copyButton?.addEventListener('click', async () => {
  if (!game?.url) return;
  const label = copyButton.querySelector<HTMLElement>('[data-c-copy-label]');
  try {
    await navigator.clipboard.writeText(game.url);
    if (label) label.textContent = 'Copied';
    window.setTimeout(() => {
      if (label) label.textContent = 'Copy Link';
    }, 1500);
  } catch {}
});
