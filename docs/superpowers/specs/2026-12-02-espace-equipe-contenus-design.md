# Espace équipe : Spéciales, Événements, Ouvertures (conception)

Date : 2026-12-02

## Pourquoi

Aujourd'hui, les directeurs des 3 restaurants envoient les formulaires de `docs/formulaires/` par mail et le développeur modifie les fichiers du dépôt à la main. Le but : **les directeurs mettent eux-mêmes le site à jour** depuis l'espace équipe chiffré (`/admin/`), et le développeur n'intervient plus sur le contenu.

## Objectifs

- 3 nouvelles vues pleine page dans l'espace équipe, à côté de « Menus » et « Factures » : **Spéciales**, **Événements**, **Ouvertures**.
- Un bouton **Publier** qui met le site public à jour sans aucune action technique (en ligne en 2 à 3 minutes).
- Garder l'historique : spéciales et événements passés en **archives**, réutilisables.
- Programmer à l'avance : spéciale « à partir du », fermeture dans 3 semaines, etc. Le site bascule seul à la bonne date.
- Formulaire de contact : 2 nouveaux objets, **Privatisation** et **Séminaire**.

## Non-objectifs

- Pas de comptes ni de codes par restaurant : un seul code d'équipe (`ADMIN_CODE`), chacun peut modifier les 3 restaurants.
- Pas de base de données ni de serveur externe.
- Pas d'édition de la carte (`menu.json`), des boissons, des textes du site, des infos société dans l'admin.
- Pas de section « Séminaires / privatisations » sur les pages du site : seulement le formulaire de contact.
- Pas de lien « Privatiser » depuis les fermetures.
- **Menus spéciaux** (Saint-Valentin, réveillon : menu imposé, carte habituelle non servie) : **reportés à plus tard**, décision du propriétaire. Piste retenue pour la suite : un type « Menu spécial » dans la page Événements, réutilisant l'éditeur de l'onglet Menus. La conception actuelle ne doit pas l'empêcher (le modèle d'événement doit pouvoir recevoir un type supplémentaire).

## Anti-objectifs (échec même si ça marche)

- Un directeur peut casser le site (fichier mal formé, build en échec) : l'outil doit valider avant de publier, et rien de ce qu'il écrit ne doit pouvoir faire échouer le build.
- Le jeton GitHub ou tout contenu de l'admin apparaît en clair en ligne.
- Le site devient lent ou dépendant de JavaScript pour afficher l'essentiel (spéciales, horaires).
- Le développeur doit encore intervenir pour une opération courante.

## Contraintes

- Site statique Eleventy, publié sur GitHub Pages par `.github/workflows/static.yml` à chaque push sur `main` et chaque matin (cron 5 h UTC). Dépôt **public** : `mistickpulse/Tri-Ann`.
- L'espace équipe est une seule page (`src/admin/outil.njk`, onglets via `data-view`), chiffrée au build (`scripts/chiffrer-admin.mjs`, AES-GCM, PBKDF2 600 000 itérations, sel fixe). Les secrets (ex. IBAN, `src/_data/banques.js`) ne sont injectés que dans cette page.
- Utilisateurs : directeurs de restaurant, non techniciens, souvent sur téléphone. Interface en français uniquement.
- Les contenus existants doivent continuer de marcher (fichiers `src/content/specials/*.md`, `src/content/events/*.md`, `src/content/notices/*.md`, horaires dans `src/_data/restaurants.json`).
- Toutes les dates s'interprètent en heure de Paris (le code a déjà `parisToday()` / `parisNow()`).

## Approches envisagées

- **A. L'admin écrit directement dans le dépôt GitHub (retenue).** Un jeton GitHub à portée limitée (fine-grained, ce dépôt seulement, permission Contents lecture/écriture) est injecté dans la page chiffrée, comme les IBAN. « Publier » crée un commit sur `main`, le workflow reconstruit et publie le site. Le dépôt sert de stockage (gratuit, historique complet, archives = fichiers conservés). Risque : si le code d'équipe fuit, on peut modifier le contenu du site (récupérable par l'historique git) ; le dépôt étant public, la page chiffrée est téléchargeable, donc le code doit être long (12 caractères ou plus).
- B. Base de données externe (Supabase, Firebase) lue par le site public : instantané, mais change l'architecture, ajoute un service à gérer et rend l'affichage dépendant de JS.
- C. L'admin génère des fichiers à envoyer au développeur : sans risque mais ne remplit pas le but (le développeur reste dans la boucle).

Choix : **A**, parce que c'est la seule qui sort le développeur de la boucle sans ajouter de service.

Sécurité, décidé par le propriétaire : « Publier » écrit **directement sur `main`**, sans branche intermédiaire ni compte GitHub séparé. Le jeton (Contents lecture/écriture) permet en théorie de modifier tout le dépôt sauf les workflows ; le risque est accepté, couvert par un code d'équipe fort. Le code actuel est une phrase de 4 mots : il suffit, pas de changement de code au déploiement.

## Décisions prises avec le propriétaire

### Mécanique commune

- Mise en place unique par le développeur : créer le jeton fine-grained et l'ajouter comme secret de dépôt (nom proposé `ADMIN_GITHUB_TOKEN`), passé au build comme `ADMIN_CODE` / `ADMIN_BANQUES`, et injecté seulement dans la page chiffrée. Documenter la procédure dans le README.
- L'admin **lit l'état actuel dans le dépôt via l'API GitHub** à l'ouverture de chaque vue (et non une copie figée au build), pour voir aussi ce qui a été publié il y a 2 minutes et pas encore en ligne.
- Une publication = **un seul commit** contenant tous les fichiers touchés (fiche, photo, fiches remplacées…), message lisible (« Spéciale : la Potimarron (Moussy-le-Neuf) »).
- Photos et affiches : réduites et compressées dans le navigateur avant l'envoi (JPEG, environ 1600 px de large max, environ 150 à 300 Ko).
- *Choix du concepteur* : tout ce que saisit l'admin est **public** (dépôt GitHub public, y compris les spéciales programmées avant leur date). Les champs de message portent la mention « visible sur le site » et on n'y met jamais de données de client.
- *Choix du concepteur* : jeton sans expiration si GitHub le propose pour ce compte ; sinon expiration à 1 an, et l'admin affiche un avertissement 30 jours avant (en-tête `github-authentication-token-expiration` des réponses API). Procédure de renouvellement dans le README.
- Validation avant publication : champs obligatoires, prix numérique, au moins un restaurant, dates cohérentes (fin ≥ début), horaires cohérents.
- Retour clair : « Publié, en ligne d'ici 2 à 3 minutes » ou « Échec, réessaie » avec la raison lisible. Si quelqu'un d'autre a publié entre-temps, l'outil recharge et réessaie, ou explique.
- Aperçu avant publication pour chaque fiche (rendu proche du site).

### Spéciales

- Types : **salée** (15,90 €), **sucrée** (11,90 €), **cocktail du moment** (9,90 €) ; prix modifiable par fiche (les défauts existent déjà dans `specials.11tydata.js`).
- Champs : nom, description FR, description EN, prix, photo, allergènes (liste existante), restaurants (1 à 3 ou « les 3 »), **date de début** (« à partir du »), date de fin facultative.
- Visible sur le site si début ≤ aujourd'hui ≤ fin (fin vide = sans limite).
- **Remplacement** : à la programmation, l'outil liste les spéciales du même type visibles (ou programmées) dans les restaurants choisis, toutes cochées « Remplacée par celle-ci ». Les cochées reçoivent comme date de fin la veille de la date de début de la nouvelle. Décocher permet d'en avoir plusieurs en même temps (rare mais possible).
  - Si une spéciale remplacée couvre plusieurs restaurants mais n'est remplacée que dans certains, il faut la « couper » : choix au builder (voir plus bas), le résultat doit être qu'elle reste visible dans les autres restaurants.
- **Une spéciale n'existe qu'une fois** (cocktails compris) : même nom = même spéciale, jamais de doublon.
- La page est en **deux parties** (refonte du 2 décembre 2026, validée par le propriétaire) :
  - **Bibliothèque** : toutes les spéciales, chacune une seule fois, archives comprises ; filtres Toutes / Salées / Sucrées / Cocktails. « + Nouvelle spéciale » et « Modifier » ne touchent qu'au **contenu** (nom, type, photo, descriptions FR/EN, prix — vide = prix par défaut —, allergènes), jamais aux dates ni aux restaurants. Une spéciale peut rester en bibliothèque sans être programmée : elle n'apparaît alors jamais sur le site. Chaque carte a deux poignées : ⠿ (vers la file d'un restaurant) et « plusieurs restaurants » (vers la zone du même nom).
  - **Programmation** : une file par restaurant (3 colonnes, empilées sur téléphone). En haut « En ce moment » (salée, sucrée, cocktail ; « — » si aucune), puis « À venir » (nom, « à partir du … », fin éventuelle), puis une zone « déposer ici ». Chaque élément : « Changer la date » et « Retirer » (dans ce restaurant seulement).
- **Déposer** une spéciale dans une file ouvre une fenêtre de publication : « à partir du » (demain par défaut), fin facultative, spéciales du même type à la carte ou programmées dans ce restaurant cochées « remplacée par celle-ci », aperçu, Publier. Sur la zone « plusieurs restaurants » (ou au pictogramme lâché sur une file), la même fenêtre avec les 3 restaurants à cocher. Déjà à la carte ou programmée dans un des restaurants choisis = refus, avec un bouton « Changer plutôt sa date ».
- **Téléphone** : le glisser-déposer marche au doigt (événements pointer, défilement automatique près des bords) ; toucher une carte de la bibliothèque affiche aussi un bouton « Programmer » (même fenêtre, restaurants à cocher).
- **Retirer** : déjà parue → fin = hier (archives) ; pas encore parue → elle n'est pas archivée (une archive remise à la carte retrouve ses dates d'avant, une fiche toute neuve retourne en bibliothèque). Les spéciales qu'elle remplaçait retrouvent leur fin d'avant.
- **Représentation dans `specialites.json`** : une fiche « bibliothèque seule » a `etablissements: []`, `from: null`, `until: null` (contenu complet). Elle est valide (`validateSpecial` ne vérifie alors que le contenu), son statut est `bibliotheque`, `isVisible` est faux, et le build (collection `specials`, `mergeCuts`) l'ignore sans avertissement. Programmer une spéciale déjà servie ailleurs crée un morceau `<id>--<date>` de la même fiche (un seul plat sur la carte) ; une spéciale seulement archivée est remise à la carte sur sa fiche (`archived` garde ses dates d'avant).
- Le basculement à la bonne date se fait **dans le navigateur du visiteur** (heure de Paris), comme le calendrier : le HTML est généré au build avec ce qui est visible à la date du build, puis corrigé par JS. Sans JS, on voit l'état du dernier build (au pire celui du matin).

### Événements

- Champs : nom, texte court (case du calendrier), heure, description, FR et EN ; picto (liste `src/_data/eventIcons.json`) ; restaurants ; **affiche ou photo obligatoire** pour toute publication depuis l'admin (y compris « Reprogrammer ») ; mot-clé d'avis Google facultatif (`avis:` existant).
  - *Choix du concepteur* : les événements existants sans image restent affichés ; le calendrier et la liste « À venir » ont donc une mise en page sans image en repli.
- Rythmes : **ponctuel** (une date), **plusieurs dates** (liste), **chaque semaine** (jour), **toutes les 2 semaines** (jour + date de départ), **chaque mois** (« le 1er / 2e / 3e / 4e / dernier [jour] »). Date de début et de fin facultatives pour les récurrents. **Dates sautées** : on peut exclure une occurrence sans casser la série.
- Affiche : grande dans le détail de l'événement au clic dans le calendrier, vignette dans la liste « À venir ».
- Un événement dont le service est **fermé ou privatisé** ce jour-là est masqué automatiquement (voir Ouvertures).
- **Archives** : événements sans occurrence future. Bouton « Reprogrammer ».
- Les événements « sans date » existants (`recurring:` en texte, ex. concerts) : à garder affichables tels quels ; l'admin n'a pas à en créer de nouveaux (choix du builder s'il veut les supporter).

### Ouvertures

- **Horaires habituels** par restaurant : midi et soir, jour par jour (format actuel `[["12:00","14:00"],["19:00","22:00"]]`). Possibilité de programmer de **nouveaux horaires habituels à partir d'une date** (ex. horaires d'été).
- **Exceptions**, sur une date ou une période du… au… (incluses), pour 1 à 3 restaurants :
  - **Fermé** : toute la journée, midi seulement ou soir seulement ;
  - **Horaires modifiés** : horaires spécifiques (ex. 24 décembre soir 19h-21h), y compris **ouverture exceptionnelle** un jour habituellement fermé ;
  - **Privatisé** : un service (midi ou soir) ou la journée.
  - Message facultatif FR (EN facultatif, sinon traduction générique).
- Sur le site :
  - **Bandeau** en haut du site pour les fermetures (pas pour les privatisations ni les horaires modifiés) : apparaît **15 jours avant** le début et disparaît à la réouverture. Message saisi, ou texte généré (« Fermé du … au …, réouverture le … »). Les bandeaux manuels existants (`notices/`) continuent de fonctionner.
  - **Calendrier** des événements : jour marqué « Fermé », « Fermé le midi/soir » ou « Privatisé » pour le restaurant concerné ; les événements tombant sur un service fermé ou privatisé sont masqués. **Un jour fermé l'emporte toujours sur un événement.**
  - **« Ouvert maintenant / Fermé »** (`openingStatus` dans `main.js`) tient compte des exceptions et des changements d'horaires programmés, y compris pour « ouvre demain à… ».
  - Page de chaque restaurant : section **« Horaires exceptionnels »** sous le tableau des horaires, listant les exceptions à venir (fermetures, horaires modifiés, privatisations avec la mention « Privatisé, fermé au public »). Masquée s'il n'y en a pas.
  - Les exceptions passées disparaissent côté navigateur sans attendre de rebuild.
  - Le résumé des horaires dans les métadonnées (`hoursSummary`) reste basé sur les horaires habituels en vigueur.

### Formulaire de contact (`src/pages/contact.njk`, `src/assets/js/contact.js`, `src/_data/i18n.json`)

- 2 nouveaux objets : **« Privatisation du restaurant »** et **« Séminaire / repas d'entreprise »** (FR et EN).
- Pour ces deux objets : nombre de personnes (comme le menu de groupe, sans le minimum de 15 ? à trancher par le builder, voir plus bas), **date souhaitée**, **midi ou soir**. Ces infos sont ajoutées à l'objet/au corps du mail envoyé (EmailJS, modèle `docs/emailjs-modele-contact.html`).
- Le texte « Le formulaire est réservé aux questions et aux demandes de groupe » est adapté pour mentionner privatisations et séminaires.

## Laissé au builder

- Format de stockage des horaires et exceptions (proposition : un nouveau fichier `src/_data/ouvertures.json` lisible et modifiable par l'admin, plutôt que d'écrire dans `restaurants.json` qui contient les infos société). Migration des horaires actuels.
- Champs exacts du front-matter des spéciales/événements (proposition : `from`, `until`, `dates`, `every`, `skip`…) et rétrocompatibilité avec `active` et `date`/`weekly` existants. `active: false` existant = archive.
- Façon de « couper » une spéciale multi-restaurants remplacée partiellement (dupliquer la fiche par restaurant, ou fin de validité par restaurant).
- Nommage des fichiers créés (slug du nom + date pour éviter les collisions) et emplacement des images (`src/assets/img/speciales/`, `src/assets/img/evenements/`).
- Appels API GitHub (Git Data API pour un commit multi-fichiers), gestion des conflits et des limites.
- **Test en local** : l'admin lancé sur localhost ne doit jamais publier sur `main` par accident (ex. publier sur une branche de test, ou mode « essai » sans écriture). À définir.
- Découpage du code : l'outil fait déjà ~860 lignes ; les nouvelles vues peuvent aller dans des includes séparés comme `admin-factures.njk`.
- Mise à jour du README (« Où modifier quoi », mise en place du jeton) et des formulaires de `docs/formulaires/` (à marquer comme remplacés par l'espace équipe, ou supprimer).
