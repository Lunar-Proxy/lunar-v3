import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { uniqueGames, type Game } from '../src/utils/games/gameCatalog';

let cachedGames: Game[] | undefined;
let cachedAssetMap: Record<string, string> | undefined;

function findFile(relative: string): string {
  const direct = path.resolve(relative);
  if (fs.existsSync(direct)) return direct;
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let depth = 0; depth < 6; depth++) {
    const candidate = path.join(dir, relative);
    if (fs.existsSync(candidate)) return candidate;
    dir = path.dirname(dir);
  }
  return direct;
}

const CATALOG_FILE = findFile('data/list.json');
const ASSET_MAP_FILE = findFile('dist/asset-map.json');

function getAssetMap(): Record<string, string> {
  if (cachedAssetMap) return cachedAssetMap;
  try {
    const parsed = JSON.parse(fs.readFileSync(ASSET_MAP_FILE, 'utf8')) as Record<string, string>;
    if (parsed && typeof parsed === 'object') cachedAssetMap = parsed;
  } catch {}
  return cachedAssetMap ?? {};
}

function resolveAsset(url: string | undefined): string {
  if (!url || !url.startsWith('/')) return url ?? '';
  const renamed = getAssetMap()[url.slice(1)];
  return renamed ? `/${renamed}` : url;
}

export function getGames(): Game[] {
  if (cachedGames) return cachedGames;
  const data = JSON.parse(fs.readFileSync(CATALOG_FILE, 'utf8')) as { gms?: Game[] };
  cachedGames = uniqueGames(Array.isArray(data.gms) ? data.gms : []).map(game => {
    const icon = resolveAsset(game.icon);
    return icon === game.icon ? game : { ...game, icon };
  });
  return cachedGames;
}
