import configAPI from './config/config';
import { wrapper } from './backend';

const store = configAPI.games;

type Game = { name: string; url: string; icon: string; desc: string };

const game: Game | null = (window as any).__gameData || null;
if (game) {
  const slug = game.name.toLowerCase().replace(/[^a-z0-9]/g, '-');
  try {
    const data = JSON.parse(localStorage.getItem('rec') || '{}');
    data[slug] = Date.now();
    localStorage.setItem('rec', JSON.stringify(data));
  } catch {}
}

const embed = document.querySelector('[data-c-embed]') as HTMLIFrameElement | null;
const btnFullscreen = document.querySelector<HTMLElement>('[data-c-fullscreen]');
const btnCopy = document.querySelector<HTMLElement>('[data-c-copy]');
const playedEl = document.querySelector<HTMLElement>('[data-c-time]');
const visitEl = document.querySelector<HTMLElement>('[data-c-visits]');

if (game) {
  (async () => {
    if (embed && game.url) {
      try {
        await wrapper.init();
        const controller = wrapper.instance;
        if (controller) {
          const frame = controller.createFrame(embed);
          frame.go(game.url);
        } else {
          embed.src = game.url;
        }
      } catch {
        embed.src = game.url;
      }
    }

    let allStats: Record<string, { visits: number; time: number }> = {};
    try {
      allStats = (await store.getItem('stats')) || {};
    } catch {}
    const cur = allStats[game.name] || { visits: 0, time: 0 };
    cur.visits += 1;
    allStats[game.name] = cur;
    const start = Date.now();
    if (visitEl) visitEl.textContent = String(cur.visits);

    const persist = () => {
      const mins = (Date.now() - start) / 60000;
      allStats[game.name] = {
        visits: cur.visits,
        time: Math.round((cur.time + mins) * 10) / 10,
      };
      store.setItem('stats', allStats).catch(() => {});
    };
    window.addEventListener('pagehide', persist);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') persist();
    });
    setInterval(() => {
      const mins = (Date.now() - start) / 60000;
      const t = Math.floor(cur.time + mins);
      if (playedEl && playedEl.textContent !== t + 'm') playedEl.textContent = t + 'm';
    }, 10000);
  })();
}

if (btnFullscreen && embed) {
  btnFullscreen.addEventListener('click', () => {
    const anyEl = embed as any;
    if (embed.requestFullscreen) embed.requestFullscreen();
    else if (anyEl.webkitRequestFullscreen) anyEl.webkitRequestFullscreen();
    else if (anyEl.msRequestFullscreen) anyEl.msRequestFullscreen();
  });
}

if (btnCopy && game) {
  const copyLabel = btnCopy.querySelector('[data-c-copy-label]');
  btnCopy.addEventListener('click', () => {
    navigator.clipboard.writeText(game.url).catch(() => {});
    if (copyLabel) copyLabel.textContent = 'Copied!';
    setTimeout(() => {
      if (copyLabel) copyLabel.textContent = 'Copy Link';
    }, 1500);
  });
}
