# Site Tri-Ann Crêperie

Site des 3 crêperies Tri-Ann (Moussy-le-Neuf, Lagny-le-Sec, Saint-Maximin), en français et en anglais.
Il est généré avec [Eleventy](https://www.11ty.dev/) et publié automatiquement sur GitHub Pages à chaque push sur `main`.

## Lancer le site en local

Prérequis : Node.js 22 ou plus récent.

```bash
npm install
npm start
```

Le site est alors visible sur http://localhost:8081 et se recharge à chaque modification.

La carte en PDF (plats et boissons, FR et EN) : `npm run build && npm run pdf` (fait automatiquement à chaque mise en ligne).

Espace équipe (outil de menus) : https://tri-ann.fr/admin/ — sans lien sur le site. L'outil (`src/admin/outil.njk`) est chiffré à la construction avec le secret GitHub `ADMIN_CODE` (`scripts/chiffrer-admin.mjs`) ; changer le code = changer ce secret puis relancer la mise en ligne. Les menus sont enregistrés sur chaque appareil (export/import en fichier possible).
L'onglet « Factures » (`src/_includes/admin-factures.njk`) fait des factures aux mentions légales : le restaurant choisi remplit la société (SIRET, RCS, TVA, adresse du siège : `src/_data/restaurants.json` → `company`). Numéro = date de la facture + compteur du jour par société (2026-10-23-01), factures enregistrées sur l'appareil comme les menus. Les IBAN ne sont jamais dans le dépôt (public) : secret GitHub `ADMIN_BANQUES` en ligne, fichier `prive/banques.json` (ignoré par git) en local, même format, voir `src/_data/banques.js`. Ils n'apparaissent que dans la page chiffrée.

### Spéciales, événements, ouvertures (onglets de l'espace équipe)

Les directeurs modifient eux-mêmes les spéciales, les événements et les horaires/fermetures depuis l'espace équipe. « Publier » enregistre directement dans ce dépôt (un commit sur `main`), puis le site se reconstruit : en ligne en 2 à 3 minutes. Les données sont dans `src/_data/specialites.json`, `src/_data/evenements.json` et `src/_data/ouvertures.json` ; photos et affiches dans `src/assets/img/speciales/` et `src/assets/img/evenements/`. Toute la logique de dates (heure de Paris) est dans `src/assets/js/lib/` et testée (`npm test`).

**Mise en place du jeton GitHub (une seule fois)** :
1. GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token.
2. Repository access : **Only select repositories** → `mistickpulse/Tri-Ann` uniquement.
3. Permissions → Repository permissions → **Contents : Read and write** (rien d'autre).
4. Expiration : la plus longue proposée (« No expiration » si disponible).
5. Copier le jeton, puis dans le dépôt : Settings → Secrets and variables → Actions → New repository secret, nom **`ADMIN_GITHUB_TOKEN`**, et relancer la mise en ligne (onglet Actions → Run workflow).

Le jeton n'est injecté que dans la page chiffrée. Si le jeton expire, l'espace équipe prévient 30 jours avant ; le renouveler = refaire les étapes 1 à 5 et remplacer le secret. Le code de l'espace équipe (`ADMIN_CODE`) doit rester long (une phrase de plusieurs mots) : il protège aussi ce jeton.

En local (`npm start`), l'espace équipe est en **mode essai** : rien n'est envoyé à GitHub, les essais restent sur l'appareil (bouton « Effacer l'essai »). Pour tester avec un vrai jeton en local : fichier `prive/github.json` (`{ "token": "github_pat_…" }`, ignoré par git) — la publication reste désactivée hors https.

Pour voir les avis Google en local : `npm run avis` (copie les avis du site publié dans `src/_data/googleReviews.json`), puis relancer `npm start`.

## Où modifier quoi

| Je veux changer… | Fichier |
|---|---|
| Un plat, un prix, un allergène | `src/_data/menu.json` |
| Les boissons | `src/_data/drinks.json` |
| Adresse, téléphone, réseaux d'un restaurant | `src/_data/restaurants.json` |
| Horaires, fermetures, privatisations, ouvertures exceptionnelles | Espace équipe → Ouvertures (`src/_data/ouvertures.json`) |
| Les spécialités du moment (salée, sucrée, cocktail) | Espace équipe → Spéciales (`src/_data/specialites.json`) |
| Les événements (karaoké, concerts…) | Espace équipe → Événements (`src/_data/evenements.json`) |
| Un bandeau d'info libre (autre qu'une fermeture) | `src/content/notices/*.md` |
| Les textes du site (FR et EN) | `src/_data/i18n.json` |
| Les photos | `src/assets/img/` |

Les bandeaux `notices` acceptent un champ `etablissements` : `[tous]` ou une liste parmi `moussy-le-neuf`, `lagny-le-sec`, `saint-maximin`, et `active: false` pour les retirer. Les bandeaux de fermeture, eux, sont créés automatiquement depuis l'onglet Ouvertures (15 jours avant).
Pictos des événements : `src/_data/eventIcons.json`.

## Documents

- `docs/Tri-Ann - Guide espace equipe (….pdf` : guides PDF pour les directeurs (menus, spéciales, événements, horaires et fermetures).
- `docs/formulaires/` : anciens formulaires par mail. Les 3 premiers (spécialités, événements, horaires) sont remplacés par l'espace équipe ; le 4 (menus spéciaux) sert encore en attendant l'onglet correspondant.
- `docs/superpowers/` : conception et plan de l'espace équipe (spéciales, événements, ouvertures).
- `docs/textes-a-valider.md` : liste des textes numérotés (T1, T2…) de la version de relecture.
- `docs/photos-a-fournir.md` : liste des photos et vidéos attendues, avec leur nom de fichier.

## Mise en ligne

Le workflow `.github/workflows/static.yml` construit le site (`npm run build`, dossier `_site`) puis le publie sur GitHub Pages.
Avant la construction, `scripts/fetch-reviews.mjs` récupère les avis Google avec la clé `GOOGLE_PLACES_KEY` (secret du dépôt) ; le workflow tourne aussi chaque matin pour les mettre à jour. Les avis sont publiés dans `/donnees/avis-google.json`.
Le site est servi à la racine de https://tri-ann.fr (variable `PATH_PREFIX: /`, domaine réglé dans GitHub → Settings → Pages). L'adresse mistickpulse.github.io/Tri-Ann redirige vers le domaine.
