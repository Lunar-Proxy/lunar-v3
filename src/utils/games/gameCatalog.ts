export type Game = {
  name: string;
  url: string;
  icon: string;
  desc?: string;
  source?: string;
};

export const gameSlug = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '-');

export const GAME_PAGE_SIZE = 100;

export function uniqueGames(games: readonly Game[]): Game[] {
  const bySlug = new Map<string, Game>();
  for (const game of games) {
    const slug = gameSlug(game.name);
    if (!bySlug.has(slug)) bySlug.set(slug, game);
  }
  return [...bySlug.values()].sort((a, b) => a.name.localeCompare(b.name));
}
