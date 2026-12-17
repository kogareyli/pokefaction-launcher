/**
 * Préréglages graphiques du launcher (Paramètres > Graphismes) et choix du mode « Automatique ».
 * Module sans accès au PC ni au DOM : utilisé par onglets-pf.js et testé par tools/tests/graphismes.test.js.
 */

// ---------------------------------------------------------------- Graphismes
export const MODES_GRAPHIQUES = {
    // 11/12 (optimisation, PC faibles) : en plus, 60 images/s au plus sans synchronisation verticale (avec elle, une carte faible
    // qui passe sous 60 tombe d’un coup à 30) et pas de flou derrière les menus (lourd pour une carte graphique intégrée)
    faible: {
        options: { renderDistance: '8', simulationDistance: '6', graphicsMode: '0', particles: '2', entityDistanceScaling: '0.75',
            renderClouds: '"false"', ao: 'false', biomeBlendRadius: '0', entityShadows: 'false',
            maxFps: '60', enableVsync: 'false', menuBackgroundBlurriness: '0' },
        shaders: false
    },
    // 3.7.32 (Eddy 17/12 : « pour les nouveaux joueurs, pas de shaders pour pas qu'ils buggent ») : distance 10 au lieu de 12
    equilibre: {
        options: { renderDistance: '10', simulationDistance: '8', graphicsMode: '1', particles: '1', entityDistanceScaling: '1.0',
            renderClouds: '"fast"', ao: 'true', biomeBlendRadius: '2', entityShadows: 'true',
            maxFps: '260', enableVsync: 'true', menuBackgroundBlurriness: '5' }, // 11/12 : valeurs du modpack (retour depuis « PC faible »)
        shaders: false
    },
    beau: {
        options: { renderDistance: '14', simulationDistance: '8', graphicsMode: '1', particles: '0', entityDistanceScaling: '1.25',
            renderClouds: '"true"', ao: 'true', biomeBlendRadius: '5', entityShadows: 'true',
            maxFps: '260', enableVsync: 'true', menuBackgroundBlurriness: '5' }, // 11/12 : valeurs du modpack (retour depuis « PC faible »)
        shaders: true
    }
};

/**
 * Mode « auto » : le launcher regarde la carte graphique (nom donné par WebGL) et la mémoire du PC.
 * 3.7.32 (Eddy 17/12 : « trop de mods, ça bloque beaucoup de joueurs ; pour les nouveaux joueurs, pas de shaders pour pas
 * qu'ils buggent ») : « auto » n'allume PLUS JAMAIS les shaders (avant : bonne carte → « beau »). Carte correcte et 8 Go ou plus
 * → « équilibré » (distance 10, sans shaders), sinon « faible ». Les shaders seulement si le joueur choisit « Beau » lui-même.
 * Fonction pure (carte, mémoire en Go) : testée par tools/tests/graphismes.test.js.
 */
export function choisirModeAuto(carte, memoireGo) {
    const c = String(carte || '').toLowerCase();
    let mode = 'faible';
    if (/rtx|geforce|gtx|quadro|titan|radeon rx|rx ?\d{3,4}|radeon r9|radeon pro|iris(\(r\))? xe|arc|radeon\(tm\) graphics|radeon graphics|780m|680m/.test(c)) mode = 'equilibre';
    if (!(memoireGo >= 7.5)) mode = 'faible'; // PC de 8 Go (Windows en montre 7,8) au moins pour « équilibré »
    return mode;
}
