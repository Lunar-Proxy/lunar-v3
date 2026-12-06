import fs from 'node:fs';
import path from 'node:path';
import { uniqueGames, type Game } from '../src/utils/games/gameCatalog';

let cachedGames: Game[] | undefined;

const isProduction = (): boolean => {
  try {
    return Boolean(import.meta.env?.PROD);
  } catch {
    return false;
  }
};

export function getGames(): Game[] {
  const built = isProduction();
  if (cachedGames && built) return cachedGames;

  const file = path.resolve(built ? 'dist/client/a/list.json' : 'public/a/list.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8')) as { gms?: Game[] };
  const games = uniqueGames(Array.isArray(data.gms) ? data.gms : []);
  if (built) cachedGames = games;
  return games;
}
