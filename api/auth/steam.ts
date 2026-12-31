import type { IncomingMessage, ServerResponse } from "node:http";
import { getSteamAuthUrl } from "../../back/src/steamAuth";
import { readPublicBaseUrl } from "../../back/src/http";

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if (req.method !== "GET") {
    res.writeHead(405, { Allow: "GET" });
    res.end();
    return;
  }

  try {
    const returnUrl = new URL("/api/auth/callback", readPublicBaseUrl()).toString();
    const authUrl = await getSteamAuthUrl(returnUrl);
    res.writeHead(302, { Location: authUrl });
    res.end();
  } catch (error) {
    console.error("steam_auth_init_failed", error);
    // Page de connexion avec un message et un bouton pour reessayer, plutot qu'un texte brut.
    res.writeHead(302, { Location: "/connexion?auth_error=1" });
    res.end();
  }
}
