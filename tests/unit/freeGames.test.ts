import assert from "node:assert/strict";
import { test } from "node:test";
import { completeWithFreeGames } from "../../back/src/freeGames";

const game = (appid: number) => ({ appid, name: String(appid), playtimeForeverMinutes: 5, lastPlayedAt: null });

test("une bibliotheque de 2 jeux est completee a 3 jeux differents", () => {
  const owned = [game(440), game(620)]; // 440 figure aussi dans la liste des jeux gratuits
  const games = completeWithFreeGames(owned);
  assert.deepEqual(games.slice(0, 2), owned);
  assert.equal(new Set(games.map((g) => g.appid)).size, 3);
});

test("une bibliotheque de 3 jeux ou plus ne change pas", () => {
  const owned = [game(1), game(2), game(3)];
  assert.equal(completeWithFreeGames(owned), owned);
});
