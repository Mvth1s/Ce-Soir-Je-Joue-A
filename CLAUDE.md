# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

"Ce soir je joue a ..." suggests 3 games playable right now, picked from the user's Steam library based on mood, fatigue level, available time, and time of day.

## Project status

V1 implemented: Steam login, criteria form, and the podium suggestion flow all work end-to-end. pnpm monorepo: `front/` (Vue 3 + Vite SPA), `back/src/` (backend logic: db, session, Steam/Mistral/SteamGridDB clients), `api/` (thin Vercel serverless entrypoints importing from `back/src/`).

## Commandes

- `pnpm install` : installer les dependances (racine, workspaces `front` et `back`).
- `pnpm dev:full` : lance le front (Vite, port 5173) et l'API locale (port 3000) en parallele ; ouvrir `http://localhost:5173` (Vite proxy les appels `/api`).
- `pnpm dev` : front seul (les appels API echouent sans `dev:api` en face).
- `pnpm dev:api` : API seule, servie directement sur `http://localhost:3000/api/...` par `scripts/dev-server.ts`.
- `pnpm build` : build de production du front (`front/dist`), c'est aussi la commande utilisee par Vercel (`vercel.json`). Enchaine build client, build serveur de `front/src/entry-server.ts` et pre-rendu des pages publiques (`scripts/prerender.ts`, voir `docs/03-architecture-site.md`, section "Referencement"). Pour tester les pages pre-rendues avec `vite preview`, utiliser l'URL avec slash final (`/faq/`) : le serveur de preview ne lit pas les rewrites de `vercel.json`.
- `pnpm analyze` : build client seul dans `front/dist-analyze/` (jamais deploye) avec une carte des chunks JS/CSS (tailles brute et gzip) dans `front/dist-analyze/stats.html` (`rollup-plugin-visualizer`).
- `pnpm typecheck` : `vue-tsc -b` (front), puis `tsc --noEmit` (back, qui couvre aussi `api/**` et `scripts/**`, voir `back/tsconfig.json`), puis `tsc --noEmit -p tests/tsconfig.json` (verifie `tests/e2e/**` separement, avec sa propre config car ce code tourne cote navigateur/Playwright plutot que Node pur).
- Filtrer un seul workspace : `pnpm --filter front <script>` ou `pnpm --filter back <script>` (ex. `pnpm --filter front typecheck`).
- Preparer la base localement : `psql "$DATABASE_URL" -f back/src/db/schema.sql`.
- `pnpm test:e2e` : suite Playwright (voir `tests/README.md`) ; aucun compte Steam ni cle d'API reelle necessaire (tout est mocke), mais `DATABASE_URL` doit pointer vers une vraie base Postgres (Neon) de test.
- `pnpm healthcheck` : verifie que Steam Web API, Steam OpenID, Mistral, SteamGridDB et Neon repondent (voir `scripts/healthcheck.ts`), utilise par `.github/workflows/healthcheck.yml`. Timeout de 5s et 2 nouvelles tentatives (backoff 1s/2s) par service HTTP, uniquement sur erreur transitoire (timeout, reseau, HTTP 429/5xx, et 403 pour SteamGridDB) ; pour Neon : timeout par tentative `DATABASE_TIMEOUT_MS` (defaut 15000, pour absorber un reveil a froid) et `DATABASE_RETRIES` nouvelles tentatives apres la premiere (defaut 2, backoff 1s/2s), uniquement sur erreur transitoire (timeout, reseau, HTTP 429/5xx, SQLSTATE de connexion) ; une erreur de configuration ou d'authentification echoue immediatement.
- `pnpm changelog` : regenere `front/public/CHANGELOG.md` depuis les GitHub Releases publiees (voir section "Commits et changelog" plus bas). Fichier genere, jamais commit.
- `pnpm brand-assets` : regenere les images de marque statiques de `front/public/` (image Open Graph, favicons PNG et icones du manifest) a partir des SVG de `front/src/assets/` et de la palette de `tokens.css`, via Playwright/Chromium (voir `scripts/generate-brand-assets.ts`). Les PNG produits sont commit, pas regeneres au build.
- `pnpm release:dry-run` : previsualise localement (sans rien pousser) la prochaine version et les notes de release que `semantic-release` generera (voir section "Commits et changelog" plus bas).
- `pnpm exec tsx scripts/check-legal-pages.ts` : garde-fou CI qui verifie que `front/src/pages/MentionsLegalesPage.vue` existe, est routee et contient toujours les mots-cles RGPD attendus (`Données personnelles`, `SteamID64`, `Éditeur`). A lancer si cette page est modifiee.
- Aucun linter (ESLint/Prettier) n'est configure dans ce depot a ce jour ; ne pas supposer l'existence d'une commande `lint`.

## Stack

- **Front** : Vue 3
- **Back** : TypeScript, fonctions serverless Vercel natives (pas de framework HTTP)
- **Stockage** : Postgres (Neon) via `@neondatabase/serverless`
- **Hebergement** : Vercel

## Documents de reference

- `docs/01-cahier-des-charges.md` : objectifs, perimetre V1/V2, criteres, cas limites, RGPD
- `docs/02-architecture-logicielle.md` : composants, services externes, sequence d'une requete, donnees stockees
- `docs/03-architecture-site.md` : pages, navigation, comportement du podium, pages d'erreur
- `docs/04-deploiement-et-rollback.md` : pipeline CI/CD, previews Vercel, promotion en production, rollback manuel

Consulter ces documents avant toute decision de conception qui s'ecarte de ce qui y est deja tranche. Si une decision documentee doit changer, mettre a jour le document correspondant dans le meme commit.

## Perimetre V1 (important)

- **Steam uniquement.** Ne pas ajouter de code pour Epic, GOG, Ubisoft ou EA sans qu'une decision explicite l'ait ajoute au cahier des charges.
- **Pas de systeme d'inscription.** Connexion via Steam OpenID uniquement. Ne pas ajouter de formulaire d'inscription email/mot de passe.
- **Resynchronisation automatique** de la bibliotheque a chaque chargement de page, pas de bouton "actualiser" manuel.

## Regle d'architecture non negociable

Toute donnee utilisateur doit passer par un **identifiant utilisateur interne** (`user_id`, genere par le backend), jamais directement par le `SteamID64`. Le SteamID64 est stocke comme une "liaison de plateforme" (`user_id`, `platform`, `platform_id`) rattachee a cet identifiant interne. Cette regle existe pour permettre, plus tard et sans migration, l'ajout d'un vrai systeme de compte et d'autres plateformes.

Ne jamais utiliser le SteamID64 comme cle primaire ou comme identifiant de session.

## Architecture des handlers API

Chaque fichier sous `api/` exporte un handler `(req, res) => Promise<void>` type sur `IncomingMessage`/`ServerResponse` (`node:http`), **pas** sur `VercelRequest`/`VercelResponse` — il n'y a pas de dependance a `@vercel/node` dans ce depot. Consequences a respecter pour tout nouveau handler :

- Ne pas supposer que `req.body` est deja parse : lire et parser le flux soi-meme si absent (voir `readJsonBody` dans `api/suggest.ts`), avec une limite de taille explicite.
- Utiliser `sendJson` et `rejectMethod` de `back/src/http.ts` pour les reponses et la verification de methode HTTP, plutot que reimplementer ce comportement.
- La correspondance route -> fichier est purement basee sur l'arborescence de `api/` (ex. `api/auth/steam.ts` -> `/api/auth/steam`) ; en local, `scripts/dev-server.ts` la decouvre automatiquement au demarrage, aucune table de routes a maintenir a la main.
- Toute logique metier (acces DB, appels Steam/Mistral/SteamGridDB) vit dans `back/src/`, jamais directement dans `api/*.ts` : les fichiers `api/` restent de fines entrees HTTP qui valident, appellent `back/src/`, puis serialisent la reponse.

## Services externes

| Service | Role | Notes |
|---|---|---|
| Steam OpenID | Connexion | via le paquet `openid` (`RelyingParty`, mode stateless) |
| Steam Web API | Bibliotheque, temps joue, derniere session | mise en cache Postgres (TTL 4h) |
| Mistral API | Matching IA | tier gratuit ; recoit titre/temps joue/derniere session (pas le genre, indisponible sans appel Steam supplementaire par jeu) + criteres utilisateur, renvoie nom + ID Steam |
| SteamGridDB | Affiches portrait | requetee avec l'ID Steam renvoye par Mistral |

## Sequence d'une requete de suggestion

1. Verifier l'identifiant utilisateur interne et le SteamID64 associe.
2. Resynchroniser la bibliotheque (cache si valide, sinon appel a la Steam Web API).
3. Si bibliotheque vide, basculer sur une liste de jeux gratuits Steam.
4. Recevoir les criteres utilisateur (humeur, fatigue, temps disponible, moment de la journee).
5. Envoyer a Mistral, pour une shortlist deterministe de jeux candidats (max 40, priorite aux jeux recents/tres joues) : titre, temps joue, derniere session, plus les criteres utilisateur.
6. Recevoir de Mistral 3 jeux (nom + ID Steam).
7. Recuperer l'affiche portrait de chaque jeu via SteamGridDB a partir de l'ID Steam.
8. Renvoyer les 3 jeux et leurs affiches au front.

## Conventions de code

- TypeScript strict active sur le backend.
- Composants Vue 3 en Composition API (`<script setup>`), pas d'Options API.
- Pas de secret ou de cle d'API en dur dans le code : variables d'environnement uniquement.
- Le front ne parle jamais directement a Steam, Mistral ou SteamGridDB : tout passe par le backend.
- Toute nouvelle donnee utilisateur stockee doit etre documentee dans `docs/02-architecture-logicielle.md` (section "Donnees stockees"), en lien avec le point de vigilance RGPD du `docs/01-cahier-des-charges.md`.

## Tests et CI/CD

- Tests end-to-end Playwright dans `tests/e2e/` (voir `tests/README.md` pour le detail). Ils tournent contre une vraie instance du front et de l'API (`scripts/e2e-server.ts`), avec Steam OpenID/Steam Web API/Mistral/SteamGridDB entierement mockes (`tests/e2e/support/`) et une vraie base Postgres de test.
- `scripts/e2e-server.ts` et `scripts/dev-server.ts` partagent leur logique de routage via `scripts/lib/apiServer.ts` ; ne pas dupliquer cette logique si un troisieme variant est necessaire un jour.
- Les mocks reseau du backend en e2e utilisent tous `nock` (14+) : Steam OpenID via `http`/`https` (axios, `tests/e2e/support/steamAuthMock.ts`) et Steam Web API/Mistral/SteamGridDB via `fetch` (`tests/e2e/support/externalApiMocks.ts`), `nock` 14 interceptant aussi le `fetch` global (via `@mswjs/interceptors`). `nock.disableNetConnect()` bloque tout hote externe non mocke, avec une liste blanche limitee a localhost et `*.neon.tech` (le driver Neon passe par `fetch` et doit atteindre la vraie base de test) : a etendre si un nouveau service reel doit etre joignable pendant les tests. Plus de `undici.MockAgent` (retire avec la devDependency `undici`, dont la version devait rester alignee sur celle bundlee par Node pour que le mock prenne effet).
- `.github/workflows/ci.yml` : jobs `test` -> `build` -> `deploy-production`, declenches sur push/PR vers `main` et `dev`, mais `deploy-production` ne tourne que sur push vers `main`. Les previews (branches `dev`, PR) restent gerees par l'integration Git native de Vercel, pas par ce workflow.
- Le job `test` audite aussi les dependances (`pnpm audit --prod --audit-level=high`, volontairement limite aux dependances de prod pour ignorer les CVE transitives de `vercel` en devDependency) et lance `check-legal-pages.ts`.
- **CI : filtrage par chemin.** Un job `changes` (`dorny/paths-filter`) categorise le diff (`front`, `back`, `api`, `db`, `scripts`, `tests`, `deps`, `config`, `workflows`, `docs`) et expose `run_full_suite` = vrai si l'une de {front, back, api, db, scripts, tests, deps, config} a change. `test`/`build` ne tournent que si `run_full_suite` est vrai ; sinon (diff `docs`/`workflows` uniquement) ils sont sautes et `deploy-production` se saute en cascade avec eux (`needs: build`). Volontairement pas de sous-ensemble "front sans e2e" : une seule commande `pnpm typecheck` et une seule suite Playwright couvrent deja front+back ensemble, et chaque page front de cette app est un parcours utilisateur. Un changement `workflows` declenche en plus `yaml-lint` (`actionlint` sur les fichiers modifies), qui ne remplace pas `test`/`build`. Ajuster les categories dans le job `changes` de `ci.yml` si l'arborescence change significativement. Le job `changes` a besoin d'un `actions/checkout` avant `dorny/paths-filter` : sans checkout, l'action utilise l'API GitHub sur `pull_request` (fonctionne) mais tente toujours des commandes git locales sur `push`, qui echouent immediatement faute de depot present ("fatal: not a git repository") — constate en prod sur les 3 premiers push vers `dev` apres l'introduction de ce job.
- Les captures de reference de regression visuelle (`tests/e2e/__screenshots__/`) ne sont generees/comparees qu'en CI, jamais en local (voir `tests/README.md`).
- `.github/workflows/lighthouse.yml` : audite uniquement la page d'accueil statique (build servi hors ligne, voir `lighthouserc.json`) sur chaque PR vers `main` ; les pages authentifiees (criteres, podium) necessitent une session + l'API et ne sont pas couvertes automatiquement.

## Commits et changelog

- Messages de commit au format [Conventional Commits](https://www.conventionalcommits.org/) (`type(scope): sujet`, voir `commitlint.config.js`), deja largement suivi dans l'historique avant d'etre rendu obligatoire. Verifie uniquement en local par le hook `commit-msg` de husky (`.husky/commit-msg`, installe automatiquement par `pnpm install` via le script `prepare`) : pas de job CI dedie, ce depot n'a qu'un seul mainteneur qui commit toujours depuis un clone avec le hook actif, un job de verification en CI serait redondant.
- Versioning semver via `semantic-release` (voir `release.config.js` et le job `release` de `.github/workflows/ci.yml`) : chaque push sur `main` contenant des commits `feat`/`fix`/`perf` depuis le dernier tag declenche un tag git et une GitHub Release, sans etape manuelle. Le type de commit determine le bump (`feat` -> minor, `fix`/`perf` -> patch, `BREAKING CHANGE` -> major), selon la convention `conventionalcommits` standard.
- **Les PR de promotion `dev` -> `main` doivent etre mergees avec "Merge" (`gh pr merge --merge`), jamais "Squash".** Un squash remplace tous les commits de `dev` par un seul commit `chore: promotion dev vers main` sur `main` : `semantic-release`, qui n'analyse que les commits reellement atteignables depuis `main`, perd alors toute trace des types `feat`/`fix`/`perf` individuels (le commit `chore` unique ne declenche aucun bump), donc plus aucune release ne se declenche automatiquement. Constate le 2026-08-07 : les PR #35/#40/#42/#44 avaient toutes ete squashees, rendant invisibles a `semantic-release` les commits `feat`/`fix` de #27/#33/#36/#41/#43 (reconstitue manuellement a posteriori via `gh release create` cible sur chaque commit d'origine, tags `v0.1.0` a `v1.0.0`). Les PR `feature -> dev`, elles, peuvent continuer a etre squashees normalement : chaque squash porte deja son propre type conventionnel honnete (titre de la PR), donc reste analysable une fois sur `main` via un vrai merge.
- Pas de plugin `@semantic-release/git` ni `@semantic-release/changelog` : `main` a un ruleset GitHub (PR obligatoire + statuts requis, voir `https://github.com/Mvth1s/Ce-Soir-Je-Joue-A/rules`) qui bloque tout `git push` direct sur cette branche, y compris depuis la CI avec `GITHUB_TOKEN` - ces deux plugins pousseraient un commit `chore(release)` directement dessus, donc echoueraient systematiquement (constate le 2026-08-07 : "GH013: Repository rule violations"). La GitHub Release creee par `@semantic-release/github` passe par l'API REST (pas un `git push` sur `refs/heads/main`), donc n'est pas concernee.
- Pas de plugin `@semantic-release/npm` : ce depot n'est pas un paquet publie (pas de consommateurs qui suivent une version dans `package.json`), le tag git et la GitHub Release suffisent comme source de verite de version. `package.json` garde une version fixe (`0.0.0`), non geree par semantic-release.
- Le changelog affiche au public (`/changelog`, lien en pied de page) est genere par `scripts/generate-changelog.ts` (`pnpm changelog`) a partir des GitHub Releases publiees (API REST, pas de git), dont le corps est deja au format attendu par `front/src/pages/ChangelogPage.vue` grace a `scripts/semantic-release/generate-notes.cjs` (l'enveloppe de `@semantic-release/release-notes-generator` utilisee par le job `release`) qui : (1) ne garde que les commits `feat`/`fix`/`perf` (le reste - `chore`/`ci`/`docs`/`test`/`build`/`style`/`refactor` - n'a pas sa place dans un changelog oriente utilisateur), en excluant en plus les scopes techniques (`ci`, `e2e`, `test`, `deploy`, `dependabot`) ; (2) contourne un bug de resolution de `@semantic-release/release-notes-generator` avec `preset: "conventionalcommits"` qui peut faire tomber sur une version incompatible de `conventional-changelog-conventionalcommits` hoistee en fantome par pnpm (voir les commentaires du fichier pour le detail). Ecrit `front/public/CHANGELOG.md`, jamais commit (regenere a chaque deploiement production, voir le job `deploy-production`).
- Pour previsualiser localement les notes de la prochaine release sans rien pousser : `pnpm release:dry-run` (`semantic-release --dry-run --no-ci`).

## Langue

Le contenu utilisateur (interface, messages d'erreur, textes) est en francais. Les noms de variables, fonctions et commentaires de code restent en anglais, sauf terme metier sans equivalent clair.

## Sous-agents disponibles

Voir `.claude/agents/` : `frontend-developer`, `backend-developer`, `code-reviewer`, `documentation-writer`, `security-reviewer`.
