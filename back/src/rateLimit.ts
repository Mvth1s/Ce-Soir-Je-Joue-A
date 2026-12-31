// Limite les demandes a l'IA par compte, pour qu'un seul compte n'epuise pas le quota de tous.
// shortcut: compteur en memoire, propre a chaque instance du serveur ; passer par la base si le site tourne sur plusieurs.
const MAX_REQUESTS = 5;
const WINDOW_MS = 60_000;
const requests = new Map<string, number[]>();

export function isRateLimited(userId: string): boolean {
  const now = Date.now();
  const recent = (requests.get(userId) ?? []).filter((at) => now - at < WINDOW_MS);
  if (recent.length >= MAX_REQUESTS) return true;
  if (requests.size >= 10_000) requests.clear();
  requests.set(userId, [...recent, now]);
  return false;
}
