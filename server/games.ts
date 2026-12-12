import fs from 'node:fs';
import path from 'node:path';
import { uniqueGames, type Game } from '../src/utils/games/gameCatalog';

let cachedGames: Game[] | undefined;
let cachedAssetMap: Record<string, string> | undefined;

const CATALOG_FILE = path.resolve('data/list.json');
const ASSET_MAP_FILE = path.resolve('dist/asset-map.json');

function getAssetMap(): Record<string, string> {
  if (cachedAssetMap) return cachedAssetMap;
  try {
    const parsed = JSON.parse(fs.readFileSync(ASSET_MAP_FILE, 'utf8')) as Record<string, string>;
    cachedAssetMap = parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    cachedAssetMap = {};
  }
  return cachedAssetMap;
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
