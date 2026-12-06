import fs from 'node:fs';
import path from 'node:path';
import { uniqueGames, type Game } from '../../src/utils/games/gameCatalog';

const CATALOG_FILE = 'src/data/space-games.json';
const OUTPUT_FILE = 'public/a/list.json';

function readCatalog(): Game[] {
  const data = JSON.parse(fs.readFileSync(CATALOG_FILE, 'utf8')) as { games?: Game[] };
  const games = Array.isArray(data.games) ? data.games : [];
  return uniqueGames(
    games.filter(game => {
      if (!game.name || !game.url || !game.icon.startsWith('/a/space/')) return false;
      return fs.existsSync(path.join('public', game.icon.slice(1)));
    }),
  );
}

function main(): void {
  const games = readCatalog();
  if (!games.length) throw new Error('Space game catalog is empty');

  const next = JSON.stringify({ gms: games }, null, 2) + '\n';
  try {
    if (fs.readFileSync(OUTPUT_FILE, 'utf8') === next) {
      console.log(`[games] ${games.length} Space games already in sync`);
      return;
    }
  } catch {}

  fs.mkdirSync(path.dirname(OUTPUT_FILE), { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, next);
  console.log(`[games] Synced ${games.length} Space games`);
}

try {
  main();
} catch (error) {
  console.error('[games] sync failed:', error);
  process.exitCode = 1;
}
