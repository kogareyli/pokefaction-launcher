# v50-reglages (5/12/2026) : réglages gardés, plus de faux « jeu fermé », packs de textures auto

Deux branches :
- launcher : `pokefaction-launcher`, branche `v50-reglages` (worktree `.claude/worktrees/v50-reglages`)
- mod : `pokefaction-core`, branche `v50-reglages` (depuis `version-28`)

Mots d'Eddy : « quand je quitte mon compte et le remets je perds tous mes settings » ; « enlever le "jeu c'est fermé"
quand c'est toi qui quittes le jeu, ça croit que c'est le jeu qui a crash » ; « mettre que les packs de texture sont auto
car des fois ça marche pas ».

## 1. Réglages perdus : les vraies causes (trois)

1. **Un options.txt par pack (instance)**. Le pack choisi suit le compte (liste blanche : `instancePermise`, `saveData`,
   `setInstance`). Déconnexion puis reconnexion, autre compte, ouverture du 5/12 : on passe de `PokeFaction-Release` à
   `PokeFaction` (ou l'inverse), et on retrouve les réglages de l'autre pack. Chez Eddy les deux options.txt sont différents.
2. **Graphismes « Automatique » appliqués à CHAQUE Jouer** (`appliquerGraphismes`, mode par défaut) : distance d'affichage,
   distance de simulation, graphismes, particules, nuages, ombres, lissage des biomes, AO + shaders Iris remis à chaque lancement.
   Tout ce que le joueur changeait dans Options → Vidéo était perdu au lancement suivant.
3. **Fichiers du manifeste pas protégés** : `web/instances` « ignored » ne protège que les chemins EXACTS ; les réglages de la
   minimap/carte Xaero (`config/xaero/minimap/profiles/default.cfg`, `client.cfg`, carte du monde…), les favoris REI et les
   réglages des shaders COBBLEVERSE (`shaderpacks/*.txt`) étaient retéléchargés (écrasés) à chaque lancement s'ils avaient changé.
   (options.txt et `config` en tant que dossier étaient bien protégés ; le mod `defaultoptions` n'écrit que si options.txt manque.)

### Corrigé (launcher)
- `src/assets/js/utils/reglages-joueur.js` (nouveau) : sauvegarde locale PAR JOUEUR dans
  `%APPDATA%\.pokefaction\reglages-joueurs\<pseudo>\` : `options.txt` (touches, vidéo, son, packs, langue),
  `config/sodium-options.json`, `config/iris.properties`, `config/xaerohud.txt`, profils minimap et carte Xaero.
  - Clic sur Jouer : si le pack n'a pas les derniers réglages du joueur, ils sont remis (changement de pack / de compte / nouveau pack).
  - Fermeture du jeu : réglages recopiés dans la sauvegarde du joueur.
  - Si le jeu a été fermé sans que le launcher le voie (launcher fermé pendant la partie), le pack est plus récent : il est gardé.
  - Deux joueurs sur le même PC : chacun retrouve les siens. Rien en ligne. État par pack : `instances/<pack>/pokefaction/reglages-joueur.json`.
- `home.js` + `onglets-pf.js` : graphismes du launcher appliqués **une fois par choix et par joueur** (`configClient.graphismes_faits`,
  `graphismes_instant` noté au clic sur un mode). Texte des paramètres : « il s'applique une fois, au prochain clic sur JOUER.
  Ensuite, ce que tu changes dans le jeu est gardé. »
- `web/instances` (les deux packs) : ajoutés à « ignored » (installés une fois, plus écrasés) : `config/xaero/minimap/client.cfg`,
  `config/xaero/minimap/profiles/default.cfg`, `.../entity_radar_categories/default.cfg.json`, `.../info_display_config/default.cfg.txt`,
  `config/xaero/world-map/client.cfg`, `config/xaero/world-map/profiles/default.cfg`, `config/xaero/lib/client.cfg`,
  `config/xaero/lib/profiles/default.cfg`, `config/roughlyenoughitems/favorites.json5`, `shaderpacks/COBBLEVERSE - Shaders.txt`,
  `shaderpacks/COBBLEVERSE - Shaders (High Quality).txt`. Les profils SERVEUR Xaero (`server_profiles/…`, radar coupé, etc.)
  ne sont PAS touchés, et le mod continue d'imposer « pas de points de waystones / de mort » dans les profils (PreLancement).

## 2. Faux message « Le jeu s'est fermé »

Cause : `minecraft-java-core` 4.2.5 (`build/Launch.js` l. 121) fait `on('close', code => emit('close', 'Minecraft closed'))` :
le code de sortie n'arrive JAMAIS. `home.js` testait `code !== 0` → toujours vrai → chaque fermeture passait pour un plantage,
puis `diagnosticPlantage` cherchait des mots dans le journal (« AccessDenied », « Crash report saved to »…). Et le garde-fou
`jeuEnRoute` (« Sound engine started ») ne marchait pas non plus : la config log4j du jeu est invalide
(`ERROR StatusLogger Invalid URL …/client-1.12.xml`), seules les lignes ERROR sortent, jamais « Sound engine started ».
Chez Eddy (`lancement-launcher.txt`) : « jeu fermé (code Minecraft closed) ».

Corrigé (`home.js`) :
- `ecouterSortieJava` : au moment où la bibliothèque crée le processus Java (`child_process.spawn`, reconnu par
  `KnotClient` / `net.minecraft.client.main.Main` dans les arguments), on écoute son vrai code de sortie (`exit`). L'écoute se
  retire tout de suite après (et au plus tard au bout de 10 min), rien ne change au lancement lui-même ; en cas d'erreur, on laisse faire.
  Le journal `lancement-launcher.txt` note « Java s'est arrêté (code N) ».
- `plantageReel` : code 0 → jamais de message. Sinon : message si un rapport de plantage (`crash-reports/crash-*.txt` ou
  `hs_err_pid*.log`) a été écrit pendant cette partie, ou si le journal montre une erreur sûre (mémoire, RAM impossible,
  mods incompatibles). « Fichiers bloqués / antivirus » seulement si le jeu s'est arrêté dans ses 3 premières minutes.
- Les vrais plantages gardent leur message (avec le chemin du rapport de plantage).

## 3. Packs de textures auto (mod)

Causes trouvées (options.txt d'Eddy, pack.mcmeta de chaque pack lus) :
- **Premier lancement** : `PreLancement` ne faisait rien tant qu'options.txt n'existait pas (Default Options le crée plus tard) →
  première partie sans « PokeFaction Interface » ni les packs ajoutés.
- **« Coché une fois »** (`pokefaction/packs-proposes.txt`) : un pack retiré ensuite (par Minecraft : fichier pas encore là, ou pack
  « incompatible » pas noté dans `incompatibleResourcePacks`) n'était jamais remis. Incompatibles avec la 1.21.1 (format 34) :
  « 3D Crops Revamped v3 » (55, déjà géré) et « Comforts Modernized - V1.1 » (10 : décoché par Minecraft chez les nouveaux joueurs).
- **Ordre** : les packs ajoutés après passaient AU-DESSUS de « PokeFaction Interface » (chez Eddy : fonds du PC, Pokénav 3D… au-dessus)
  et cachaient ses textures.

Corrigé :
- `PacksAuto.java` (nouveau) appelé par `PreLancement` à CHAQUE lancement :
  1. premier lancement (pas encore d'options.txt) : c'est le fichier de base `config/defaultoptions/options.txt` (que Default Options
     recopie ensuite) qui est réglé → la première partie a déjà tous les packs. options.txt n'est PAS créé par le mod (Default Options
     ne poserait plus les touches du modpack : il garde la main sur la première création) ;
  2. packs de base du modpack (liste de `config/defaultoptions/options.txt`) remis s'ils manquent, à leur place ;
  3. Noël (`ChristmasPack_26.3_v3.3.zip`) tout en bas (juste au-dessus de vanilla/fabric) ;
  4. « PokeFaction Interface » tout en haut (la bande-son COBBLEVERSE juste en dessous : pas de fichier en commun) ;
  5. tout pack coché dont le pack.mcmeta n'annonce pas le format 34 est noté dans `incompatibleResourcePacks` (gardé coché).
  Les packs ajoutés par le joueur ne sont ni retirés ni déplacés (sauf qu'Interface reste au-dessus d'eux).
- `PreLancement.java` : 3 petits changements, pour la fusion avec `v50-mods` :
  - l. ~65 : `options = PacksAuto.fichierOptions(jeu, options);` ajouté avant `if (Files.exists(options)) {` du bloc des packs ;
  - les 3 lignes `if (!Files.exists(packs.resolve(pack)) || proposes.contains(pack)) continue;` (boucles « proposés », CobbleMotion,
    Noël) deviennent `if (!Files.exists(packs.resolve(pack))) continue;` → cochés à chaque lancement, plus « une fois » ;
  - l. ~140 : `PacksAuto.regler(rp, inc, packs, jeu);` ajouté juste avant `if (rp.hashCode() * 31 + inc.hashCode() != avant) {`.
  **Les listes de noms de packs ne sont PAS modifiées** (Better Leaves y est encore dans cette branche : c'est `v50-mods` qui le retire ;
  après fusion il ne sera plus coché, et `PacksAuto` ne le remet pas : il n'est pas dans la liste de base Default Options).
  Le fichier `packs-proposes.txt` est encore écrit (inoffensif) ; il n'empêche plus rien.
- Les fichiers de packs qui n'existent plus (ex. « COBBLEVERSE Soundtrack.zip » chez Eddy si absent) : Minecraft les retire
  lui-même au chargement (« doesn't seem to exist anymore ») ; rien à faire.
- Test : `src/test/java/com/pokefaction/core/PacksAutoTest.java` (3 tests, 0 échec). Simulation sur une COPIE de l'options.txt d'Eddy
  (instance PokeFaction) et des pack.mcmeta de ses packs : Interface passe tout en haut, Noël reste tout en bas, rien d'autre ne bouge.
- Conséquence voulue : un joueur ne peut plus décocher durablement un pack PokéFaction (il revient au lancement suivant). Ses
  propres packs ajoutés restent comme il les a mis.
- Jar compilé : `pokefaction-core/.claude/worktrees/v50-reglages/build/libs/pokefaction-core-6.13.0-test.jar`
  (sha1 c5576b56fa4bb1f08713a254dc4b016058236cda, commit 8b20f11f).

## À savoir
- Les réglages Xaero des joueurs étant maintenant « installés une fois », un changement de `web/files/config/xaero/...` ne
  descend plus chez les joueurs déjà installés : pour imposer un réglage, le faire dans le mod (comme les points de waystones dans
  PreLancement) ou côté serveur (profils serveur).

## Comment installer
- Launcher : fusionner `v50-reglages` dans `main` puis publier une version (ne pas changer la version ici). `web/instances` agit
  dès le push (lu en ligne par les launchers déjà installés), le reste à la mise à jour du launcher.
- Mod : fusionner `v50-reglages` dans la branche de sortie, compiler, mettre le jar dans le manifeste (client) comme d'habitude.
  Côté serveur : rien (PreLancement et PacksAuto ne tournent que côté jeu).
- Aucune commande à lancer, aucun réglage serveur.

## Pas vérifié
- Pas d'essai dans le vrai launcher (Electron) ni dans le jeu d'essai caché (verrou pris tour à tour par v50-menus et v50-mods) : vérifié par
  `node --check` (30 fichiers, 0 erreur), tests Node de la sauvegarde des réglages et de la détection des plantages
  (y compris l'écoute du vrai code de sortie avec un faux processus « KnotClient »), tests JUnit de `PacksAuto`.
- À regarder après la sortie : le code de sortie réel de Java quand on quitte avec le bouton Quitter (attendu : 0), dans
  `%APPDATA%\.pokefaction\lancement-launcher.txt` (ligne « Java s'est arrêté (code …) »).

## Après la sortie : réglages sur Supabase (proposition, rien déployé)
- Table `public.reglages_joueurs` : `compte_id` (clé, même compte que `pf_session_compte`), `fichiers jsonb`
  (`{"options.txt": "…", "config/xaero/minimap/profiles/default.cfg": "…"}` en texte), `empreinte text`, `maj timestamptz`.
  RLS activée, aucun accès direct (comme `signalements`).
- Fonctions (security definer, `p_session` comme `pf_mon_profil` / `pf_signaler`) :
  `pf_reglages_sauver(p_session text, p_fichiers jsonb, p_empreinte text) returns json` (refus au-delà de ~256 Ko) et
  `pf_reglages_lire(p_session text) returns json` (`{fichiers, empreinte, maj}`).
- Launcher : à la fermeture du jeu, après la sauvegarde locale, envoyer seulement si l'empreinte a changé ; au clic sur Jouer,
  si le PC n'a pas de sauvegarde locale (nouveau PC, launcher réinstallé) ou si `maj` en ligne est plus récent, remettre les fichiers.
  Ne pas envoyer les clés propres au PC : `fullscreen`, `fullscreenResolution`, `overrideWidth`, `overrideHeight`, `lastServer`,
  `glDebugVerbosity`, `maxFps` éventuellement.
