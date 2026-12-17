/**
 * 3.7.23 (v57-perf, Eddy : « optimise aussi le lancement du jeu ») : mémoire et arguments Java du jeu adaptés au PC.
 *
 * - Avant, tout nouveau joueur avait 4 Go au départ et 6 Go au plus, quel que soit son PC. Sur un PC de 8 Go, 6 Go pour le jeu
 *   ne laissent pas assez à Windows, au navigateur et à Discord : Windows se met à utiliser le disque comme mémoire et le jeu
 *   rame, voire se ferme. Sur un PC de 32 Go, 6 Go font travailler le ramasse-miettes de Java plus souvent que nécessaire.
 *   Maintenant le réglage de départ suit la mémoire du PC (« auto »), tant que le joueur n'a pas bougé la barre des Paramètres.
 * - Garde-fou : même choisi à la main, le maximum laisse toujours 2,5 Go au reste du PC.
 * - Arguments Java : la liste du pack (web/instances) remettait « -XX:MaxGCPauseMillis=200 » APRÈS celui de la bibliothèque du
 *   launcher (50 ms) ; Java garde le dernier, donc des pauses du ramasse-miettes jusqu'à 200 ms visées au lieu de 50 (à-coups
 *   en jeu). On retire ce doublon et les arguments en double.
 *
 * Fonctions pures (aucun accès au PC ici) : testées par tools/tests/memoire-jeu.test.js.
 */

const GO = 1024 ** 3

/**
 * Taille « sur l'étiquette » de la mémoire du PC : Windows montre un peu moins (7,8 Go pour 8 Go, et jusqu'à 1 ou 2 Go de moins
 * quand la carte graphique intégrée en garde une part). On prend la taille courante juste au-dessus.
 */
export function memoireNominale(totalGo) {
    if (!(totalGo > 0)) return NaN
    for (const t of [4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128]) if (totalGo <= t * 1.001) return t
    return Math.ceil(totalGo)
}

/**
 * Mémoire conseillée (en Go, par pas de 0,5) pour un PC qui a « totalGo » de mémoire.
 * 3.7.32 (Eddy 17/12 : « trop de mods, ça bloque beaucoup de joueurs ») : jamais plus de la moitié de la mémoire du PC
 * (avant : 4,5 Go sur un PC de 8 Go, 3 Go sur un PC de 4 Go). 8 Go → 4 Go, 12 Go → 6 Go, 16 Go → 6 Go, 24 Go et plus → 8 Go.
 */
export function memoireConseillee(totalGo) {
    if (!(totalGo > 0)) return { min: 2, max: 4 }
    const nominale = memoireNominale(totalGo)
    let conseil
    if (nominale <= 6) conseil = { min: 1.5, max: 3 }   // PC de 4 à 6 Go
    else if (nominale <= 8) conseil = { min: 2, max: 4 }    // PC de 8 Go
    else if (nominale <= 12) conseil = { min: 3, max: 6 }   // PC de 12 Go
    else if (nominale <= 16) conseil = { min: 4, max: 6 }   // PC de 16 Go
    else conseil = { min: 4, max: 8 }                       // 24 Go et plus
    const moitie = Math.floor(nominale) / 2
    const max = Math.min(conseil.max, Math.floor(moitie * 2) / 2)
    return { min: Math.min(conseil.min, max), max }
}

/** Le plus que le jeu peut prendre sans gêner le reste du PC (2,5 Go laissés à Windows), au moins 2 Go. */
export function plafondMemoire(totalGo) {
    if (!(totalGo > 0)) return Infinity
    return Math.max(2, Math.floor((totalGo - 2.5) * 2) / 2)
}

/**
 * Mémoire à donner au jeu : le choix du joueur (configClient.java_config.java_memory), ou le conseil si le réglage est
 * resté « auto » (ou absent / abîmé), toujours sous le plafond.
 */
export function memoireJeu(choix, totalOctets) {
    const totalGo = totalOctets / GO
    let { min, max } = (!choix || choix.auto || !(Number(choix.max) > 0)) ? memoireConseillee(totalGo) : { min: Number(choix.min), max: Number(choix.max) }
    const plafond = plafondMemoire(totalGo)
    if (max > plafond) max = plafond
    if (!(min > 0)) min = Math.min(2, max)
    if (min > max) min = max
    return { min, max }
}

/** Arguments Java du pack sans le doublon « MaxGCPauseMillis » (la bibliothèque met déjà 50 ms) ni les arguments répétés. */
export function argumentsJvm(args) {
    const vus = new Set()
    return (Array.isArray(args) ? args : [])
        .filter(a => typeof a === 'string' && a.trim() !== '')
        .map(a => a.trim())
        .filter(a => !/^-XX:MaxGCPauseMillis=/.test(a))
        .filter(a => {
            const cle = a.replace(/^-XX:[+-]/, '-XX:').split('=')[0]
            if (vus.has(cle)) return false
            vus.add(cle)
            return true
        })
}
