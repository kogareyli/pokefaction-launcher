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

/** Mémoire conseillée (en Go, par pas de 0,5) pour un PC qui a « totalGo » de mémoire. */
export function memoireConseillee(totalGo) {
    if (!(totalGo > 0)) return { min: 2, max: 4 }
    if (totalGo < 6.5) return { min: 1.5, max: 3 }   // PC de 4 à 6 Go
    if (totalGo < 9.5) return { min: 2, max: 4.5 }   // PC de 8 Go
    if (totalGo < 13) return { min: 3, max: 6 }      // PC de 12 Go
    if (totalGo < 20) return { min: 4, max: 6 }      // PC de 16 Go
    return { min: 4, max: 8 }                        // 24 Go et plus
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
