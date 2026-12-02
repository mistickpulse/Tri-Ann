# Espace équipe : Spéciales, Événements, Ouvertures — plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Les directeurs modifient eux-mêmes spéciales, événements et ouvertures depuis `/admin/` ; « Publier » commite sur GitHub et le site se reconstruit.

**Architecture:** Le contenu éditable passe de fichiers Markdown à 3 fichiers JSON (`src/_data/specialites.json`, `evenements.json`, `ouvertures.json`), faciles à lire et réécrire depuis le navigateur. Toute la logique de dates (visibilité, récurrences, horaires du jour) vit dans des modules ES purs sous `src/assets/js/lib/`, partagés par le build Eleventy, le site public, l'admin et les tests. L'admin lit et écrit le dépôt via l'API GitHub (Git Data API, un commit par publication) avec un jeton injecté seulement dans la page chiffrée.

**Tech Stack:** Eleventy 3, Nunjucks, JS vanilla (modules ES), `node --test` (aucune dépendance nouvelle), API REST GitHub.

**Spec:** `docs/superpowers/specs/2026-12-02-espace-equipe-contenus-design.md`

## Global Constraints

- Toutes les dates sont des chaînes `YYYY-MM-DD` interprétées en heure de Paris (`Europe/Paris`) ; « aujourd'hui » = `parisToday()` de `lib/dates.js`, jamais `new Date().toISOString()`.
- Service midi = créneau qui commence avant `16:00` ; soir = à partir de `16:00`.
- Prix par défaut : salée `15.9`, sucrée `11.9`, cocktail `9.9`.
- Bandeau de fermeture visible à partir de `from - 15 jours`, jusqu'à `until` inclus.
- Jeton : secret `ADMIN_GITHUB_TOKEN` ; dépôt `mistickpulse/Tri-Ann`, branche `main` ; jamais dans une page non chiffrée.
- Sur `localhost` / `127.0.0.1` / `[::1]`, ou sans jeton, l'admin est en **mode essai** : rien n'est envoyé à GitHub.
- Une entrée JSON invalide ne fait jamais échouer le build : elle est ignorée avec un `console.warn`.
- Interface admin en français ; textes publics FR + EN (EN facultatif, repli FR).
- Pas de nouvelle dépendance npm.
- Messages de commit admin lisibles en français, ex. `Spéciale : la Potimarron (Moussy-le-Neuf)`.

## Review Focus

1. Changement de jour à minuit à Paris vs UTC (visiteur hors de France, build à 5 h UTC) : une spéciale qui commence le 15 doit apparaître le 15 à 0 h heure de Paris, pas avant ni le 16. → test `dates.test.js` « parisToday à 23 h 30 UTC ».
2. Deux directeurs publient en même temps : le second ne doit pas écraser le premier. → test `github.test.js` « réessaie sur conflit en rejouant l'opération sur l'état frais ».
3. Exception sur une période couvrant un changement d'horaires habituels programmé (ex. horaires d'été qui démarrent pendant des congés) : chaque jour prend les bons horaires de base. → test `ouvertures.test.js` « période à cheval sur un changement d'horaires ».
4. Récurrence mensuelle « dernier vendredi » en mois de 4 ou 5 vendredis, et toutes les 2 semaines à travers un changement d'heure (fin octobre). → tests `recurrence.test.js`.
5. Spéciale multi-restaurants remplacée dans un seul restaurant : elle doit rester visible ailleurs et l'archive ne doit pas dupliquer d'affichage. → test `specials.test.js` « remplacement partiel coupe la fiche ».

---

## Structure des fichiers

| Fichier | Rôle |
|---|---|
| `src/assets/js/lib/dates.js` | Dates Paris, arithmétique de jours, fenêtres `data-from/data-until` |
| `src/assets/js/lib/ouvertures.js` | Horaires d'un jour, statut « ouvert maintenant », bandeaux, exceptions à venir |
| `src/assets/js/lib/specials.js` | Visibilité, remplacement, validation des spéciales |
| `src/assets/js/lib/recurrence.js` | Occurrences d'un événement, masquage par fermeture, validation |
| `src/assets/js/lib/github.js` | Client GitHub (lecture JSON, commit multi-fichiers, conflits) + client essai |
| `src/_data/specialites.json`, `evenements.json`, `ouvertures.json` | Contenu éditable |
| `src/_data/eleventyComputed.js` | `restaurants[].hours` = horaires habituels en vigueur au build |
| `src/_data/adminGithub.js` | Jeton + dépôt pour l'admin (env / `prive/github.json`) |
| `src/_includes/admin-publier.njk` | Socle admin commun : client, publier, toasts, compression d'image |
| `src/_includes/admin-specialites.njk`, `admin-evenements.njk`, `admin-ouvertures.njk` | Les 3 vues |
| `tests/*.test.js` | Tests `node --test` |

Supprimés après migration : `src/content/specials/*.md`, `src/content/events/*.md` (les `notices/` restent). `hours` disparaît de `restaurants.json`.

---

### Task 1: Socle de tests et `lib/dates.js`

**Files:**
- Create: `src/assets/js/lib/dates.js`, `tests/dates.test.js`
- Modify: `package.json` (script `"test": "node --test tests/"`), `.github/workflows/static.yml` (étape `npm test` avant Build)

**Interfaces — Produces:**
- `parisToday(now?: Date) -> string` (`YYYY-MM-DD`)
- `parisNow(now?: Date) -> { day: string, minutes: number }` (`day` = ISO)
- `addDays(iso: string, n: number) -> string`
- `weekdayKey(iso: string) -> "mon"|"tue"|…|"sun"`
- `daysBetween(a: string, b: string) -> number`
- `inWindow(iso: string, from?: string|null, until?: string|null) -> boolean` (bornes incluses, `null` = ouvert)
- `applyDateWindows(root: ParentNode, today: string) -> void` : met `hidden` sur tout `[data-from],[data-until]` hors fenêtre, l'enlève sinon.

- [ ] **Step 1: Write the failing tests** — `parisToday(new Date("2026-12-14T23:30:00Z")) === "2026-12-15"` ; `parisToday(new Date("2026-07-14T22:30:00Z")) === "2026-07-15"` ; `addDays("2026-10-24", 2) === "2026-10-26"` (changement d'heure) ; `addDays("2026-03-01", -1) === "2026-02-28"` ; `weekdayKey("2026-12-03") === "thu"` ; `inWindow("2026-12-15", "2026-12-15", null) === true` ; `inWindow("2026-12-14", "2026-12-15", null) === false` ; `inWindow("2026-12-20", null, "2026-12-19") === false`.
- [ ] **Step 2: Run** `npm test` → FAIL (module introuvable).
- [ ] **Step 3: Implement** — arithmétique sur `Date.UTC(y, m-1, d)` uniquement (jamais d'heure locale), `Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" })` pour `parisToday` / `parisNow`.
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** `Tests : socle node --test et dates en heure de Paris`.

---

### Task 2: `lib/ouvertures.js`

**Files:** Create `src/assets/js/lib/ouvertures.js`, `tests/ouvertures.test.js`

**Format `ouvertures.json` (fixé ici, utilisé par les tâches 3, 6, 12) :**
```json
{
  "habituels": [
    { "id": "moussy-base", "etablissements": ["moussy-le-neuf"], "from": null,
      "hours": { "mon": [], "tue": [["12:00","14:00"],["19:00","22:00"]], "…": [] } }
  ],
  "exceptions": [
    { "id": "2026-12-24-moussy", "etablissements": ["moussy-le-neuf"], "from": "2026-12-24", "until": "2026-12-24",
      "type": "ferme|horaires|privatise", "service": "journee|midi|soir",
      "hours": { "midi": ["12:00","14:00"] | null, "soir": ["19:00","21:00"] | null },
      "message": "", "message_en": "" }
  ]
}
```
`hours` n'existe que pour `type: "horaires"` (null = service fermé ce jour-là ; sert aussi d'ouverture exceptionnelle). `service` ne sert que pour `ferme` et `privatise`. Les exceptions s'appliquent dans l'ordre du tableau, la dernière l'emporte.

**Interfaces — Consumes:** Task 1. **Produces:**
- `baseHours(data, slug, iso) -> Slot[]` : `habituels` du restaurant avec le plus grand `from <= iso` (`null` = le plus ancien), jour `weekdayKey(iso)`.
- `dayInfo(data, slug, iso) -> { slots: Slot[], midi: "ouvert"|"ferme"|"privatise", soir: …, exceptions: Exception[] }` (`"ferme"` aussi pour un service sans créneau habituel).
- `openingStatus(data, slug, now: {day, minutes}) -> { open: boolean, closesAt?: string, opensAt?: { day: string, time: string } }` (cherche jusqu'à 14 jours).
- `bannersOn(data, iso) -> Array<{ id, etablissements, from, until, message, message_en, showFrom }>` : exceptions `ferme` avec `inWindow(iso, addDays(from,-15), until)`, message généré si vide via `closureText(exc, data, lang)`.
- `closureText(exc, data, lang: "fr"|"en") -> string` : `"Fermé le mardi 24 décembre"`, `"Fermé le soir le mardi 24 décembre"`, `"Fermé du lundi 22 au dimanche 28 décembre, réouverture le mardi 30 décembre"` (réouverture = premier jour suivant avec un créneau, via `dayInfo`) ; EN : `"Closed on Tuesday 24 December"`, `"Closed from Monday 22 to Sunday 28 December, reopening on Tuesday 30 December"`.
- `upcomingExceptions(data, slug, iso) -> Exception[]` : `until >= iso`, triées par `from`.
- `validateOuvertures(data) -> string[]` (erreurs lisibles : heure `HH:MM`, fin ≥ début, au moins un restaurant, `from <= until`).

- [ ] **Step 1: Write the failing tests** — avec un jeu de données de test (base mar–sam 12–14 / 19–22) :
  - `dayInfo(.., "moussy-le-neuf", "2026-12-07")` (lundi) → `slots: []`, `midi: "ferme"`.
  - exception `ferme/soir` le 24 → `slots: [["12:00","14:00"]]`, `soir: "ferme"`.
  - exception `privatise/midi` → `midi: "privatise"`.
  - exception `horaires` `{midi:null, soir:["19:00","21:00"]}` un lundi → `slots: [["19:00","21:00"]]` (ouverture exceptionnelle).
  - période à cheval sur un changement d'horaires : nouveaux `habituels` `from: "2026-12-26"` avec samedi fermé ; exception `horaires` du 24 au 27 midi seul → chaque jour garde sa base propre pour le soir.
  - `openingStatus` mardi 13:00 → `{ open: true, closesAt: "14:00" }` ; samedi 23:00 avec congés dim–mar → `opensAt.day` = mercredi.
  - `bannersOn` : fermeture du 22 au 28 → absente le 6, présente le 7 et le 28, absente le 29 ; `type: privatise` jamais.
  - `closureText` des 3 formes FR ci-dessus.
  - `validateOuvertures` signale `"25:00"` et `until < from`.
- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement** les fonctions ci-dessus (dates FR/EN via `toLocaleDateString` avec `timeZone: "UTC"` sur la date ISO).
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** `Ouvertures : calcul des horaires du jour et des exceptions`.

---

### Task 3: `ouvertures.json` branché sur le site

**Files:**
- Create: `src/_data/ouvertures.json` (migration de `hours` des 3 restaurants, `from: null`, `exceptions: []`), `src/_data/eleventyComputed.js`, `tests/data.test.js`
- Modify: `src/_data/restaurants.json` (retirer `hours`), `eleventy.config.js` (filtres), `src/_includes/base.njk` (bandeaux + `main.js` en `type="module"`), `src/pages/restaurant.njk` (section « Horaires exceptionnels »), `src/assets/js/main.js`, `src/_data/i18n.json`, `src/assets/css/style.css`

**Interfaces — Consumes:** Tasks 1–2. **Produces:**
- `restaurants[i].hours` toujours présent dans les templates (calculé : `baseHours` pour chaque jour de la semaine du build).
- Filtres Eleventy : `banners(ouvertures, restaurants)` (liste pour `base.njk`, chaque élément avec `showFrom`/`until`), `exceptionsFor(ouvertures, slug)` (à venir au build).
- Attribut `data-ouvertures` : JSON de `ouvertures` sur le `<body>` (une seule fois), lu par `main.js` et `events.js`.

- [ ] **Step 1: Write the failing test** `tests/data.test.js` : `validateOuvertures(JSON.parse(ouvertures.json))` renvoie `[]` ; `restaurants.json` n'a plus de clé `hours` ; pour chaque restaurant, `baseHours(..., "2026-12-08")` (mardi) égale `[["12:00","14:00"],["19:00","22:00"]]`.
- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Migrer** les données ; `eleventyComputed.js` exporte `{ restaurants: (d) => d.restaurants.map((r) => ({ ...r, hours: <7 jours de baseHours au build> })) }`. Les filtres ignorent les exceptions invalides (`console.warn`).
- [ ] **Step 4: Site** :
  - `base.njk` : rendre `banners` à côté des `notices`, chaque `<p class="notice" data-from="{{ showFrom }}" data-until="{{ until }}">`, `hidden` si hors fenêtre au build.
  - `main.js` devient module : importe `openingStatus`, `applyDateWindows`, `parisNow`, `parisToday` ; le statut « Ouvert / Fermé » lit `data-ouvertures` + `data-slug` (ajouter `data-slug` sur `.resto-card` et la carte infos de `restaurant.njk`) au lieu de `data-hours`. `applyDateWindows(document, parisToday())` au chargement. Vérifier qu'aucun autre script ne dépend des fonctions globales de `main.js`.
  - `restaurant.njk` : sous le tableau, section `{{ "resto.exceptionalHours" | t(lang) }}` listant `exceptionsFor` (date(s), libellé « Fermé » / « Fermé le midi » / « Horaires : 19h–21h » / « Privatisé, fermé au public », message), chaque ligne avec `data-until` ; section masquée côté JS si plus aucune ligne.
  - i18n : `resto.exceptionalHours` (« Horaires exceptionnels » / « Special opening hours »), `resto.privatised` (« Privatisé, fermé au public » / « Private event, closed to the public »), `resto.closedLunch`, `resto.closedDinner`.
- [ ] **Step 5: Run** `npm test` et `npm run build` → PASS, aucun warning ; `grep -c "Horaires exceptionnels" _site/**/moussy*` = 0 (pas d'exception).
- [ ] **Step 6: Vérifier dans le navigateur** avec une exception temporaire (fermeture demain soir, Moussy) : bandeau visible, section affichée, statut juste ; puis retirer l'exception de test.
- [ ] **Step 7: Commit** `Ouvertures : horaires et exceptions lus depuis ouvertures.json`.

---

### Task 4: `lib/specials.js`

**Files:** Create `src/assets/js/lib/specials.js`, `tests/specials.test.js`

**Format d'une spéciale (dans `specialites.json` → `{ "specialites": [...] }`) :**
`{ id, type: "salee"|"sucree"|"cocktail", name, description, description_en, price: number|null, image: string|null, allergens: string[]|null, allergensInferred?: boolean, tags?: string[], etablissements: string[] ("tous" autorisé), from: string|null, until: string|null }`

**Interfaces — Consumes:** Task 1. **Produces:**
- `DEFAULT_PRICES = { salee: 15.9, sucree: 11.9, cocktail: 9.9 }`, `priceOf(s) -> number`
- `isVisible(s, iso) -> boolean` (`inWindow(iso, s.from, s.until)`)
- `status(s, iso) -> "en-cours"|"a-venir"|"archive"`
- `currentFor(list, slug, iso) -> Special[]` et `upcomingFor(list, slug, iso)`
- `replacementCandidates(list, draft, iso) -> Special[]` : même `type`, restaurant commun avec `draft`, statut `en-cours` ou `a-venir` avec `from < draft.from`.
- `applyPublish(list, draft, replacedIds: string[]) -> Special[]` (nouvelle liste ; ajoute ou remplace `draft` par `id`) : pour chaque remplacée, si ses restaurants ⊆ ceux du brouillon → `until = addDays(draft.from, -1)` ; sinon la fiche garde les autres restaurants et une copie `id: "<id>--<draft.from>"` avec les restaurants communs reçoit `until`. `"tous"` est déplié en liste des 3 slugs avant comparaison.
- `validateSpecial(s, allowedSlugs) -> string[]` : nom, description, type connu, au moins un restaurant, prix > 0 si présent, `from` requis, `until >= from`.
- `slugify(name) -> string` (minuscules, sans accents, tirets).

- [ ] **Step 1: Write the failing tests** — `isVisible` bornes incluses ; `status` des 3 cas ; `replacementCandidates` ignore un autre type et un autre restaurant ; `applyPublish` remplacement total (until = veille) ; **remplacement partiel** : fiche `[moussy, lagny]`, brouillon `[moussy]` → fiche d'origine `[lagny]` sans `until`, copie `[moussy]` avec `until`, et `currentFor(..., "lagny-le-sec", today)` la contient toujours ; décoché (`replacedIds: []`) → les deux visibles ; `validateSpecial` sans restaurant → erreur ; `slugify("La Crêpe d'Hélène") === "la-crepe-d-helene"`.
- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** `Spéciales : dates de parution, remplacement et validation`.

---

### Task 5: `specialites.json` branché sur le site

**Files:**
- Create: `src/_data/specialites.json` (migration des 9 fiches : `etablissements` repris, `active: true` → `from: null, until: null` ; `active: false` → `from: null, until: "2026-12-01"`)
- Delete: `src/content/specials/` (les `.md` et `specials.11tydata.js`)
- Modify: `eleventy.config.js` (collection `specials`), `src/_includes/partials.njk` (`specialCard`), `src/pages/carte.njk` (`specialSection`), `tests/data.test.js`

**Interfaces — Consumes:** Task 4. **Produces:** collection `specials` = spéciales valides, non archivées au build (`status != "archive"`), sous forme `{ data: { ...s, price: priceOf(s) } }` (les templates existants gardent `s.data.*`) ; filtre `menuCatalog` reçoit seulement celles `isVisible` au build.

- [ ] **Step 1: Write the failing test** : chaque entrée de `specialites.json` passe `validateSpecial` ; les ids visibles le `2026-12-02` sont exactement `kurunen`, `michel-ange`, `potimarron` (état actuel du site).
- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Migrer** et réécrire la collection en lisant le JSON (`readFileSync` dans `addCollection`).
- [ ] **Step 4: Fenêtres de date** : `specialCard` et les plats de `specialSection` reçoivent `data-from` / `data-until` et `hidden` si non visibles au build ; `applyDateWindows` (Task 3) les bascule. Le message « pas de spéciale en ce moment » d'un bloc doit rester juste après bascule : le masquer/afficher selon qu'il reste un enfant visible (dans `main.js`).
- [ ] **Step 5: Run** `npm test && npm run build && npm run pdf` → PASS ; comparer la carte et l'accueil avant/après dans le navigateur : mêmes spéciales affichées.
- [ ] **Step 6: Commit** `Spéciales : données dans specialites.json, bascule à la date de parution`.

---

### Task 6: `lib/recurrence.js`

**Files:** Create `src/assets/js/lib/recurrence.js`, `tests/recurrence.test.js`

**Format d'un événement (`evenements.json` → `{ "evenements": [...] }`) :**
`{ id, kind: "evenement", name, name_en, short, short_en, description, description_en, time, time_en, start: "HH:MM"|null, icon, avis?, image: string|null, etablissements, rythme, from: string|null, until: string|null, skip: string[] }`
avec `rythme` ∈ `{type:"date", date}` | `{type:"dates", dates: string[]}` | `{type:"hebdo", day}` | `{type:"bihebdo", day, anchor}` | `{type:"mensuel", day, nth: 1|2|3|4|-1}` | `{type:"texte", recurring, recurring_en}` (événements sans date existants). `kind` permet d'ajouter plus tard `"menu-special"` (spec, non-objectifs).

**Interfaces — Consumes:** Tasks 1–2. **Produces:**
- `occursOn(ev, iso) -> boolean` (respecte `from`, `until`, `skip`)
- `occurrences(ev, fromIso, toIso) -> string[]`
- `serviceOf(ev) -> "midi"|"soir"` (`start < "16:00"` → midi, sinon soir ; `null` → soir)
- `restaurantsOn(ev, iso, ouvertures, allSlugs) -> string[]` : restaurants où l'occurrence a lieu, sans ceux dont `dayInfo(...)[serviceOf(ev)] !== "ouvert"`.
- `nextOccurrence(ev, iso) -> string|null` (cherche 400 jours) ; `isArchived(ev, iso)` = `type !== "texte"` et `nextOccurrence === null`.
- `validateEvent(ev, allowedSlugs, { requireImage }) -> string[]`.

- [ ] **Step 1: Write the failing tests** : hebdo jeudi ; `skip` retire le 2026-12-24 ; bihebdo ancré au 2026-10-15 tombe le 2026-10-29 et le 2026-11-12 (traverse le changement d'heure) ; mensuel `nth: -1` vendredi → 2027-01-29 et 2027-04-30 ; `nth: 1` vendredi → 2027-01-01 ; `dates` ; `until` respecté ; `restaurantsOn` retire un restaurant fermé le soir (exception) et un restaurant fermé habituellement ce jour-là ; `isArchived` vrai pour une date passée, faux pour `texte` ; `validateEvent` exige l'image quand `requireImage`.
- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement** (comparaisons de jours via `daysBetween`, jamais via `Date` locale).
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** `Événements : récurrences et masquage des jours fermés`.

---

### Task 7: `evenements.json` branché sur le calendrier

**Files:**
- Create: `src/_data/evenements.json` (migration des 3 événements : `date` → `rythme.date`, `weekly` → `hebdo`, sans date → `texte`, `start` déduit de `time` : karaoké `19:45`, anniversaire `19:00` ; `image: null` ; `active: false` → `until: "2026-12-01"`), `src/assets/img/evenements/.gitkeep`, `src/_data/eventWords.js` (mots `avis` lus depuis le JSON)
- Delete: `src/content/events/`
- Modify: `eleventy.config.js` (collection `events`, `calendarData`, `undatedEvents`, `EVENT_WORDS`), `scripts/fetch-reviews.mjs`, `scripts/chercher-avis.mjs` (lire `evenements.json`), `src/assets/js/events.js` (module), `src/_includes/partials.njk`, `src/assets/css/style.css`, `src/_data/i18n.json`, `tests/data.test.js`

**Interfaces — Consumes:** Tasks 2, 6. **Produces:** `calendarData` émet pour chaque événement non archivé `{ id, name, short, icon, desc, time, image, start, rythme, from, until, skip, restaurants }` + `ouvertures` ; `events.js` utilise `occursOn` et `restaurantsOn` pour chaque case.

- [ ] **Step 1: Write the failing test** : chaque événement passe `validateEvent(…, { requireImage: false })` ; le karaoké a lieu le 2026-12-03 à `lagny-le-sec` et `saint-maximin`.
- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Migrer** + adapter config et scripts.
- [ ] **Step 4: Calendrier** : un jour fermé ou privatisé pour le restaurant filtré (ou pour tous en vue « Tous ») porte une mention « Fermé » / « Fermé le soir » / « Privatisé » (i18n `calendar.closed`, `calendar.closedLunch`, `calendar.closedDinner`, `calendar.privatised`) ; les événements y sont masqués (via `restaurantsOn`). Détail au clic : affiche en grand (`<img data-zoom>`) si `image` ; liste « À venir » : vignette 56 px si `image`, sinon picto comme aujourd'hui.
- [ ] **Step 5: Run** `npm test && npm run build && node scripts/chercher-avis.mjs --help 2>&1 | head -3` → pas d'erreur de lecture ; navigateur : karaoké affiché les jeudis ; ajouter temporairement une fermeture un jeudi → « Fermé » et pas de karaoké ; retirer.
- [ ] **Step 6: Commit** `Événements : données dans evenements.json, affiches et jours fermés dans le calendrier`.

---

### Task 8: `lib/github.js` et jeton

**Files:**
- Create: `src/assets/js/lib/github.js`, `tests/github.test.js`, `src/_data/adminGithub.js`
- Modify: `.github/workflows/static.yml` (env `ADMIN_GITHUB_TOKEN: ${{ secrets.ADMIN_GITHUB_TOKEN }}` sur Build), `.gitignore` (`prive/` déjà ignoré : vérifier)

**Interfaces — Produces:**
- `adminGithub` (données Eleventy) : `{ token: string|null, repo: "mistickpulse/Tri-Ann", branch: "main" }` depuis `process.env.ADMIN_GITHUB_TOKEN` ou `prive/github.json`.
- `createGithubClient({ token, repo, branch, fetch }) -> Client`
- `createTrialClient({ seed: Record<path, any>, storage }) -> Client` (mode essai : lit `seed`, écrit dans `localStorage` clé `triann-essai`, ne fait aucun appel réseau)
- `Client.readJson(path) -> Promise<{ data, sha }>` (lit sur `branch`, contenu décodé en UTF-8)
- `Client.publish(message, build: (read) => Promise<Array<{ path, json?: any, base64?: string }>>) -> Promise<{ commit: string }>` : `build` reçoit `read(path)` et renvoie les fichiers ; commit via Git Data API (`GET ref` → `GET commit` → `POST blobs` → `POST trees` avec `base_tree` → `POST commits` → `PATCH ref` sans `force`). Si `PATCH ref` répond 422 (la branche a bougé) : relire et rejouer `build`, 3 essais max, puis `Error("conflit")`.
- `Client.tokenExpiry -> string|null` (en-tête `github-authentication-token-expiration` de la dernière réponse)
- Erreurs : `Error` avec `.userMessage` en français (`401` → « Le jeton GitHub n'est plus valide : prévenir l'administrateur du site », réseau → « Pas de connexion, réessaie »).
- JSON écrit avec `JSON.stringify(data, null, 2) + "\n"`.

- [ ] **Step 1: Write the failing tests** avec un faux `fetch` en mémoire : `readJson` décode un contenu base64 avec accents ; `publish` envoie un blob par fichier et un seul commit avec `parents: [sha courant]` ; sur un `PATCH ref` 422 au premier essai, `build` est rappelé avec l'état relu et le second essai réussit ; 401 → `userMessage` du jeton ; `createTrialClient` ne touche jamais `fetch`.
- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement** (encodage UTF-8 ↔ base64 via `TextEncoder` + `btoa` par blocs, compatible navigateur et Node 20).
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** `Espace équipe : client GitHub pour publier`.

---

### Task 9: Socle admin commun et onglets

**Files:**
- Create: `src/_includes/admin-publier.njk`
- Modify: `src/admin/outil.njk` (3 boutons d'onglet `specialites`, `evenements`, `ouvertures` ; liste des vues autorisées dans `show()` ; inclusion des nouveaux includes ; données JSON `#data-github`, `#data-contenus` (les 3 JSON au build, graine du mode essai), `#data-allergens` existe déjà)

**Interfaces — Consumes:** Task 8. **Produces** (sur `window.TriAnnAdmin`, défini par un `<script type="module">` dans `admin-publier.njk`) :
- `client: Client` (essai si hôte local ou `token` null) ; bandeau permanent « Mode essai : rien n'est publié » en mode essai.
- `load(path) -> Promise<data>` (cache par vue, rechargé à chaque ouverture d'onglet via l'événement `triann:view`)
- `publish(message, build) -> Promise<void>` : bouton désactivé pendant l'envoi, toast « Publié. En ligne d'ici 2 à 3 minutes. » ou `userMessage`.
- `compressImage(file: File, { maxWidth = 1600, quality = 0.82 }) -> Promise<{ base64: string, width, height }>` (JPEG via `<canvas>`, refuse les non-images avec message).
- `toast(text, kind: "ok"|"ko")`
- Avertissement si `client.tokenExpiry` est à moins de 30 jours : « Le jeton GitHub expire le … : prévenir l'administrateur du site. »
- Composants HTML partagés : `restaurantPicker(name)` (cases à cocher des 3 restaurants + « Les 3 »), `allergenPicker`.

- [ ] **Step 1: Implement** le socle et les onglets (vues vides « bientôt » pour l'instant).
- [ ] **Step 2: Vérifier** `npm start` → `/admin/` : 5 onglets, mode essai affiché, onglet retenu après rechargement, onglets Menus et Factures inchangés ; sur téléphone (`resize_window` mobile) les onglets tiennent sur la barre.
- [ ] **Step 3: Vérifier** `ADMIN_CODE=test npm run build` → `_site/admin/index.html` ne contient ni `_outil` ni le jeton en clair (`grep -c ghp_\\|github_pat_ _site -r` = 0 avec un faux jeton dans `prive/github.json`).
- [ ] **Step 4: Commit** `Espace équipe : socle de publication et 3 nouveaux onglets`.

---

### Task 10: Vue Spéciales

**Files:** Create `src/_includes/admin-specialites.njk`

**Interfaces — Consumes:** Tasks 4, 9 (`load`, `publish`, `compressImage`, `restaurantPicker`, `allergenPicker`, `applyPublish`, `replacementCandidates`, `validateSpecial`, `status`).

Contenu de la vue (mise en page du reste de l'outil : éditeur à gauche, aperçu à droite) :
- Tableau « En ce moment / À venir » : une colonne par restaurant, lignes salée / sucrée / cocktail, chaque fiche cliquable pour modifier.
- Formulaire : type, nom, description FR, description EN, prix (vide = prix par défaut affiché en indication), photo (aperçu, compressée), allergènes, restaurants, à partir du (défaut : demain), jusqu'au (facultatif).
- Bloc « Remplace » : `replacementCandidates` cochées par défaut, décochables.
- Aperçu : rendu proche de `specialCard`.
- Archives : liste avec photo ; « Remettre à la carte » ouvre le formulaire prérempli, nouvel `id` = `slugify(name)` + `-` + date si collision, `from` = demain, `until` vide.
- « Publier » : `validateSpecial` (erreurs listées sous le bouton) puis `publish("Spéciale : <nom> (<villes>)", read => [specialites.json modifié, image si nouvelle])`, image en `src/assets/img/speciales/<id>.jpg`, `image: "/assets/img/speciales/<id>.jpg"`.
- « Retirer de la carte » sur une fiche en cours : `until` = hier (passe en archives).

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Vérifier en mode essai** : créer une salée pour Moussy à partir de demain qui remplace la Potimarron seulement à Moussy → l'état publié (localStorage `triann-essai`) contient la Potimarron `[lagny, saint-maximin]` et une copie `[moussy]` avec `until` = aujourd'hui ; les erreurs de validation s'affichent sans prix négatif accepté ; photo de 5 Mo → base64 < 400 Ko.
- [ ] **Step 3: Commit** `Espace équipe : page Spéciales`.

---

### Task 11: Vue Événements

**Files:** Create `src/_includes/admin-evenements.njk`

**Interfaces — Consumes:** Tasks 6, 9.

- Liste « À venir » (prochaine occurrence, restaurants) et « Archives » (`isArchived`), « Reprogrammer » préremplit et vide les dates.
- Formulaire : nom, texte court, heure de début (`start`), texte d'heure FR/EN (prérempli « Dès 19h45 » / « From 7:45 pm » depuis `start`, modifiable), description FR/EN, picto (liste `eventIcons.json` avec aperçu), restaurants, affiche (obligatoire à la publication), rythme (ponctuel / plusieurs dates / chaque semaine / toutes les 2 semaines / chaque mois avec « 1er…4e, dernier » + jour), début et fin facultatifs, dates sautées (ajout par sélecteur de date), mot-clé d'avis facultatif.
- Aperçu : les 6 prochaines occurrences, chacune marquée « masqué : restaurant fermé » si `restaurantsOn` exclut un restaurant (lit `ouvertures.json` via `load`).
- « Publier » : `validateEvent(…, { requireImage: true })` puis commit `evenements.json` + affiche en `src/assets/img/evenements/<id>.jpg`. « Supprimer une date » = ajout à `skip`.

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Vérifier en mode essai** : karaoké tous les jeudis + date sautée le 24/12 ; concert le dernier vendredi du mois ; publication refusée sans affiche avec message clair ; ancien événement sans affiche modifiable mais ne republie qu'avec une affiche.
- [ ] **Step 3: Commit** `Espace équipe : page Événements`.

---

### Task 12: Vue Ouvertures

**Files:** Create `src/_includes/admin-ouvertures.njk`

**Interfaces — Consumes:** Tasks 2, 9.

- Par restaurant (sélecteur) : tableau des horaires habituels en vigueur (7 lignes, midi et soir, case « fermé ») ; « Programmer de nouveaux horaires à partir du… » crée une entrée `habituels` avec `from`. Les horaires programmés futurs sont listés et supprimables.
- Exceptions : formulaire restaurants, du / au (au = du par défaut), type (Fermé / Horaires modifiés / Privatisé), service (Journée / Midi / Soir) pour Fermé et Privatisé, horaires midi et soir préremplis depuis `baseHours` pour Horaires modifiés, message FR/EN facultatif avec la mention « visible sur le site, ne pas y mettre de nom de client ». Aperçu : le bandeau tel qu'il apparaîtra (`closureText` si message vide) et la date d'apparition (`from - 15 j`) pour les fermetures.
- Listes « À venir » et « Passées » (les passées repliées), modifier / supprimer.
- « Publier » : `validateOuvertures` puis commit `ouvertures.json`, message `Ouvertures : fermé le 24/12 soir (Moussy-le-Neuf)`.

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Vérifier en mode essai** : fermeture du soir le 24/12 à Moussy ; privatisation midi ; ouverture exceptionnelle un lundi ; nouveaux horaires à partir du 1/06 ; `until < from` refusé.
- [ ] **Step 3: Commit** `Espace équipe : page Ouvertures`.

---

### Task 13: Formulaire de contact

**Files:** Modify `src/pages/contact.njk`, `src/assets/js/contact.js`, `src/_data/i18n.json`, `docs/emailjs-modele-contact.html` si le modèle doit afficher les nouveaux champs.

- Nouveaux objets `contact.subjects.privatisation` (« Privatisation du restaurant » / « Private hire of the restaurant ») et `contact.subjects.seminar` (« Séminaire / repas d'entreprise » / « Seminar / company meal »), marqués `data-event`.
- Pour `data-event` : nombre de personnes (même liste, sans minimum de 15), date souhaitée (`<input type="date" min=aujourd'hui>`), service (Midi / Soir), tous requis ; objet envoyé : `"Privatisation du restaurant – 30 personnes – 14/02/2027 soir"`.
- `contact.rules` mentionne privatisations et séminaires.

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Vérifier** dans le navigateur (FR et EN) : champs affichés seulement pour ces 2 objets et pour le menu de groupe (nombre seul, minimum 15 inchangé) ; l'objet composé est correct (lire `form.subject.value` avant envoi, sans envoyer).
- [ ] **Step 3: Commit** `Contact : objets privatisation et séminaire`.

---

### Task 14: Documentation et vérification finale

**Files:** Modify `README.md` (« Où modifier quoi » : spéciales/événements/horaires → espace équipe, fichiers JSON ; section « Mise en place du jeton GitHub » : jeton fine-grained, dépôt `mistickpulse/Tri-Ann` seul, permission Contents lecture et écriture, expiration la plus longue proposée, secret `ADMIN_GITHUB_TOKEN`, renouvellement ; mode essai en local), `docs/formulaires/README.txt` (formulaires 1 à 3 remplacés par l'espace équipe ; le 4 reste utilisé jusqu'aux menus spéciaux).

- [ ] **Step 1: Rédiger.**
- [ ] **Step 2: Run** `npm test && npm run build && npm run pdf` → tout passe, aucun warning de données.
- [ ] **Step 3: Parcours complet dans le navigateur** (mode essai puis rendu public avec les JSON de test, remis à l'état initial ensuite) : accueil, page restaurant, carte, calendrier, contact, admin sur desktop et mobile.
- [ ] **Step 4: Commit** `Documentation : espace équipe (spéciales, événements, ouvertures)`.
- [ ] **Step 5: Hors code, par le propriétaire** : créer le jeton et le secret `ADMIN_GITHUB_TOKEN`, puis un test réel de publication (une exception sur une date passée, aussitôt supprimée).
