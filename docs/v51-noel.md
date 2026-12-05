# v51 : launcher en mode Noël (5/12/2026)

Demande d'Eddy : « améliore aussi le launcher pour Noël, tout en mode Noël ». Branche `v51-noel` (partie de `v50`), commits locaux, rien de publié.

## Ce qui change
- **Saison automatique** : `body.noel` est ajouté du 1er décembre au 6 janvier inclus (date locale du PC) et retiré ensuite,
  sans nouvelle version. Revérifié toutes les 1,5 s, donc ça s'éteint même si le launcher reste ouvert le 7 janvier.
- **Neige** (canvas, `src/assets/js/utils/noel.js`) : petits ronds blancs semi-transparents, lents, une soixantaine en 1280×720 (80 au plus), 30 images/s.
  Un calque par écran : accueil (par-dessus les photos du diaporama, sous le logo et Jouer), connexion (sur la photo, sous la carte),
  paramètres (dans le fond). Un seul calque dessine à la fois. En pause quand la fenêtre est cachée, pendant une partie (`body.en-jeu`)
  ou si la neige est coupée. Pas coupée par `prefers-reduced-motion` (Eddy a les animations Windows coupées).
- **Guirlande** : un fil doré très fin en arcs, avec de petites perles or et blanches, en haut de l'accueil. Fixe, sans clignotement.
- **Ligne de saison** sous Jouer, petite et grise avec un trait doré : « Joyeux Noël » (1er au 25/12), « Bonnes fêtes de fin d’année »
  (26 au 31/12), « Bonne année 2027 » (1er au 6/01).
- **Cadre de Jouer** : liseré blanc discret en haut (givre).
- **Réglage** Paramètres > Launcher > « Neige de Noël » (Neige activée / désactivée, activée par défaut, gardé dans `localStorage`
  sous `pf-neige`). Visible seulement pendant la saison. « Désactivée » coupe aussi la guirlande (dessinée sur le même calque).

## Fichiers
- nouveaux : `src/assets/js/utils/noel.js`, `src/assets/css/noel.css`
- modifiés : `src/assets/js/launcher.js` (import + `initNoel()` après la création des panneaux), `src/assets/css/launcher.css`
  (`@import 'noel.css'`), `src/panels/settings.html` (bloc « Neige de Noël »)
- pas touché : `package.json` (version), `web/`, `settings.js`, `home.js` (le réglage est branché par `noel.js`, avec sa propre
  classe `neige-choisi` pour ne pas gêner le choix « Fermer le launcher » qui cherche `.active-close` dans toute la page)

## Vérifié
- `node --check` des 31 fichiers `src/**/*.js` copiés en `.mjs` : 0 erreur.
- Dates : 30/11 non, 1/12 0 h oui, 25/12 « Joyeux Noël », 26/12 « Bonnes fêtes… », 1/01 « Bonne année 2027 », 6/01 23 h 59 oui, 7/01 0 h non.
- Captures Edge headless (fenêtre cachée), page de test qui charge les vrais CSS, `home.html`/`settings.html`/`login.html`,
  `diaporama.js`, `fond.js` et `noel.js` : accueil, connexion, paramètres, accueil neige coupée, accueil sans Noël (référence).

## Pas vérifié
- Le vrai launcher Electron (pas lancé : il partage le dossier de données du launcher installé d'Eddy).
- Les vignettes du diaporama et l'apparition de Jouer n'apparaissent pas finies sur les captures headless, aussi sur la référence
  sans Noël : effet de la capture (temps virtuel), pas du changement.
- Le coût CPU réel n'a pas été mesuré (estimé faible : 80 ronds au plus, 30 images/s, un calque à la fois).
