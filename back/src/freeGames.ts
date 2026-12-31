// Liste de secours utilisee quand la bibliotheque Steam de l'utilisateur est vide
// (voir docs/01-cahier-des-charges.md, cas limite "bibliotheque vide").
import type { Game } from "./types";

const PODIUM_SIZE = 3;

export interface FreeGame {
  appid: number;
  name: string;
}

export const FREE_GAMES: FreeGame[] = [
  { appid: 440, name: "Team Fortress 2" },
  { appid: 570, name: "Dota 2" },
  { appid: 730, name: "Counter-Strike 2" },
  { appid: 230410, name: "Warframe" },
  { appid: 238960, name: "Path of Exile" },
  { appid: 1172470, name: "Apex Legends" },
  { appid: 1085660, name: "Destiny 2" },
  { appid: 578080, name: "PUBG: BATTLEGROUNDS" },
];

// Le podium demande 3 jeux differents : complete une bibliotheque vide ou de 1 a
// 2 jeux avec des jeux gratuits non possedes, traites comme des Game jamais lances.
export function completeWithFreeGames(games: Game[]): Game[] {
  if (games.length >= PODIUM_SIZE) return games;
  const owned = new Set(games.map((game) => game.appid));
  const free = FREE_GAMES.filter((game) => !owned.has(game.appid))
    .sort(() => Math.random() - 0.5)
    .map((game) => ({ ...game, playtimeForeverMinutes: 0, lastPlayedAt: null }));
  return [...games, ...free].slice(0, PODIUM_SIZE);
}
