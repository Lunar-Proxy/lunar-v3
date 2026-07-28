let _lucideIcons: any = null;
async function getLucide() {
  if (_lucideIcons) return _lucideIcons;
  const { createIcons, ChevronLeft, ChevronRight, Search, ArrowUpDown, Link, Check, Clock } = await import('lucide');
  _lucideIcons = { createIcons, icons: { ChevronLeft, ChevronRight, Search, ArrowUpDown, Link, Check, Clock } };
  return _lucideIcons;
}
import configAPI from './config/config';
import { wrapper } from './backend';

const store = configAPI.games;

async function getStats(): Promise<Record<string, { visits: number; time: number }>> {
  try {
    return (await store.getItem('stats')) || {};
  } catch {
    return {};
  }
}

async function saveStats(data: Record<string, { visits: number; time: number }>): Promise<void> {
  await store.setItem('stats', data);
}

const search = document.getElementById('search') as HTMLInputElement | null;
const random = document.getElementById('random');
const az = document.getElementById('az');
const recent = document.getElementById('recent');
const grid = document.getElementById('grid');
const empty = document.getElementById('empty');
const noResults = document.getElementById('no-results');

let azAsc = true;

function filterCards(predicate: (el: HTMLElement) => boolean) {
  let visible = 0;
  document.querySelectorAll<HTMLElement>('.g-card').forEach(c => {
    const show = predicate(c);
    c.classList.toggle('hidden', !show);
    if (show) visible++;
  });
  if (empty) empty.style.display = 'none';
  if (noResults) {
    const q = search?.value.trim() || '';
    noResults.style.display = visible === 0 && q.length > 0 ? 'block' : 'none';
  }
  return visible;
}

function trackRecent(name: string, slug: string) {
  try {
    const data = JSON.parse(localStorage.getItem('rec') || '{}');
    data[slug] = Date.now();
    localStorage.setItem('rec', JSON.stringify(data));
  } catch {}
}

if (search) {
  search.addEventListener('input', () => {
    const q = search.value.toLowerCase().trim();
    filterCards(c => !q || (c.dataset.name || '').toLowerCase().includes(q));
  });
}

if (az) {
  az.addEventListener('click', () => {
    azAsc = !azAsc;
    const cards = Array.from(document.querySelectorAll<HTMLElement>('.g-card'));
    cards.sort((a, b) =>
      azAsc
        ? (a.dataset.name || '').localeCompare(b.dataset.name || '')
        : (b.dataset.name || '').localeCompare(a.dataset.name || ''),
    );
    cards.forEach(c => grid?.appendChild(c));
    az.innerHTML = azAsc
      ? '<i data-lucide="arrow-up-down" style="width:13px;height:13px;"></i> A-Z'
      : '<i data-lucide="arrow-up-down" style="width:13px;height:13px;"></i> Z-A';
    getLucide().then(l => l.createIcons({ icons: l.icons }));
  });
}

if (recent) {
  recent.addEventListener('click', () => {
    const active = recent.classList.contains('active');
    if (!active) {
      recent.classList.add('active');
      let data: Record<string, number> = {};
      try { data = JSON.parse(localStorage.getItem('rec') || '{}'); } catch {}
      const slugs = new Set(Object.keys(data));
      let found = 0;
      document.querySelectorAll<HTMLElement>('.g-card').forEach(c => {
        const match = slugs.has(c.dataset.slug || '');
        c.classList.toggle('hidden', !match);
        if (match) found++;
      });
      if (empty) empty.style.display = found ? 'none' : 'block';
      if (noResults) noResults.style.display = 'none';
    } else {
      recent.classList.remove('active');
      const q = search?.value.trim() || '';
      filterCards(c => !q || (c.dataset.name || '').toLowerCase().includes(q));
    }
  });
}

function navGame(card: HTMLElement) {
  const idx = card.dataset.idx;
  if (idx == null) return;
  var data = (window as any).__gameData;
  if (!data) return;
  var game = data[parseInt(idx)];
  if (!game) return;
  sessionStorage.setItem('calc', JSON.stringify(game));
  const name = card.dataset.name || '';
  const slug = card.dataset.slug || '';
  if (name && slug) trackRecent(name, slug);
  window.location.href = '/calculator';
}

if (random) {
  random.addEventListener('click', () => {
    const visible = document.querySelectorAll<HTMLElement>('.g-card:not(.hidden)');
    if (!visible.length) return;
    const card = visible[Math.floor(Math.random() * visible.length)];
    navGame(card);
  });
}

document.getElementById('grid')?.addEventListener('click', (e) => {
  const card = (e.target as HTMLElement).closest('.g-card') as HTMLElement | null;
  if (card) navGame(card);
});

const stored = sessionStorage.getItem('calc');
if (stored) {
  sessionStorage.removeItem('calc');
  let game: { name: string; url: string; icon: string; desc: string };
  try { game = JSON.parse(stored); } catch { game = { name: '', url: '', icon: '', desc: '' }; }

  const embed = document.querySelector('[data-c-embed]') as HTMLIFrameElement | null;
  const btnFullscreen = document.querySelector<HTMLElement>('[data-c-fullscreen]');
  const btnCopy = document.querySelector<HTMLElement>('[data-c-copy]');
  const playedEl = document.querySelector<HTMLElement>('[data-c-time]');
  const visitEl = document.querySelector<HTMLElement>('[data-c-visits]');
  const nameEl = document.querySelector<HTMLElement>('[data-c-name]');
  const descEl = document.querySelector<HTMLElement>('[data-c-desc]');
  const iconEl = document.querySelector('[data-c-icon]') as HTMLImageElement | null;

  if (nameEl) nameEl.textContent = game.name;
  if (descEl) {
    descEl.textContent = game.desc;
    descEl.style.display = game.desc ? '' : 'none';
  }
  if (iconEl) iconEl.src = game.icon;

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

    const allStats = await getStats();
    const cur = allStats[game.name] || { visits: 0, time: 0 };
    const totalTime = cur.time;
    cur.visits += 1;
    allStats[game.name] = cur;
    await saveStats(allStats);
    if (visitEl) visitEl.textContent = String(cur.visits);
    if (playedEl) playedEl.textContent = Math.floor(totalTime) + 'm';

    const start = Date.now();
    const saveTimer = setInterval(async () => {
      const mins = (Date.now() - start) / 60000;
      const all = await getStats();
      const existing = all[game.name] || { visits: cur.visits, time: 0 };
      existing.time = Math.round((totalTime + mins) * 10) / 10;
      existing.visits = cur.visits;
      all[game.name] = existing;
      await saveStats(all);
      if (playedEl) playedEl.textContent = Math.floor(existing.time) + 'm';
    }, 15000);

    window.addEventListener('beforeunload', () => {
      clearInterval(saveTimer);
      const mins = (Date.now() - start) / 60000;
      getStats().then(all => {
        const existing = all[game.name] || { visits: cur.visits, time: 0 };
        existing.time = Math.round((totalTime + mins) * 10) / 10;
        existing.visits = cur.visits;
        all[game.name] = existing;
        saveStats(all);
      });
    });
  })();

  if (btnFullscreen && embed) {
    btnFullscreen.addEventListener('click', () => {
      if (embed.requestFullscreen) embed.requestFullscreen();
      else if ((embed as any).webkitRequestFullscreen) (embed as any).webkitRequestFullscreen();
      else if ((embed as any).msRequestFullscreen) (embed as any).msRequestFullscreen();
    });
  }

  if (btnCopy) {
    btnCopy.addEventListener('click', () => {
      navigator.clipboard.writeText(game.url);
      btnCopy.innerHTML = '<i data-lucide="check" style="width:13px;height:13px;"></i> Copied!';
      getLucide().then(l => l.createIcons({ icons: l.icons }));
      setTimeout(() => {
        btnCopy.innerHTML = '<i data-lucide="link" style="width:13px;height:13px;"></i> Copy Link';
        getLucide().then(l => l.createIcons({ icons: l.icons }));
      }, 2000);
    });
  }
}
