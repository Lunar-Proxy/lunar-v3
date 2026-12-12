export type Game = {
  name: string;
  url: string;
  icon: string;
  desc?: string;
  source?: string;
};

export const gameSlug = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '-');

export const gameKey = (name: string): string => {
  const value = name.toLowerCase();
  let primary = 0x811c9dc5;
  let secondary = 0x9e3779b9;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    primary = Math.imul(primary ^ code, 0x01000193);
    secondary = Math.imul(secondary ^ code, 0x85ebca6b);
  }
  return (
    (primary >>> 0).toString(36).padStart(7, '0') +
    (secondary >>> 0).toString(36).padStart(7, '0')
  );
};

export const GAME_PAGE_SIZE = 100;

export function uniqueGames(games: readonly Game[]): Game[] {
  const bySlug = new Map<string, Game>();
  for (const game of games) {
    const slug = gameSlug(game.name);
    if (!bySlug.has(slug)) bySlug.set(slug, game);
  }
  return [...bySlug.values()].sort((a, b) => a.name.localeCompare(b.name));
}
