import fs from 'node:fs';
import path from 'node:path';
import { uniqueGames, type Game } from '../src/utils/games/gameCatalog';

let cachedGames: Game[] | undefined;

export function getGames(): Game[] {
  if (cachedGames) return cachedGames;

  const built = import.meta.env.PROD;
  const file = path.resolve(built ? 'dist/client/a/list.json' : 'public/a/list.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8')) as { gms?: Game[] };
  cachedGames = uniqueGames(Array.isArray(data.gms) ? data.gms : []);
  return cachedGames;
}
