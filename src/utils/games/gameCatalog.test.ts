import assert from 'node:assert/strict';
import test from 'node:test';
import { gameSlug, uniqueGames, type Game } from './gameCatalog';

const game = (name: string, url = name): Game => ({ name, url, icon: `${name}.png` });

test('gameSlug lowercases and replaces non-alphanumerics', () => {
  assert.equal(gameSlug('Space Invaders'), 'space-invaders');
  assert.equal(gameSlug('Pac-Man!!'), 'pac-man--');
  assert.equal(gameSlug('2048'), '2048');
});

test('uniqueGames keeps the first game per slug and sorts by name', () => {
  const result = uniqueGames([
    game('Zelda'),
    game('space invaders', 'a'),
    game('Space-Invaders', 'b'),
    game('Asteroids'),
  ]);

  assert.deepEqual(
    result.map(item => [item.name, item.url]),
    [
      ['Asteroids', 'Asteroids'],
      ['space invaders', 'a'],
      ['Zelda', 'Zelda'],
    ],
  );
});

test('uniqueGames handles an empty list', () => {
  assert.deepEqual(uniqueGames([]), []);
});
