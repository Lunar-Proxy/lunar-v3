export type Game = {
  name: string;
  url: string;
  icon: string;
  desc?: string;
};

export const gameSlug = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '-');

export function uniqueGames(games: readonly Game[]): Game[] {
  const seen = new Set<string>();
  return [...games]
    .sort((a, b) => a.name.localeCompare(b.name))
    .filter(game => {
      const slug = gameSlug(game.name);
      if (seen.has(slug)) return false;
      seen.add(slug);
      return true;
    });
}
