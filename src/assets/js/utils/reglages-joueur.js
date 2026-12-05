/**
 * 5/12 (Eddy : « quand je quitte mon compte et le remets je perds tous mes settings ») : chaque pack (instance) a son propre
 * options.txt. Un compte qui change de pack (liste blanche, déconnexion puis reconnexion, ouverture du 5/12…) retrouvait les
 * réglages d'un autre pack. On garde donc une copie des réglages de CHAQUE joueur, hors des packs :
 *   <dossier du jeu>/reglages-joueurs/<pseudo>/options.txt (+ minimap, shaders, Sodium)
 * Au clic sur Jouer : si le pack n'a pas les derniers réglages du joueur, on les remet. À la fermeture du jeu : on les recopie.
 * Le pack garde ce qu'il a si c'est le même joueur qui l'a changé en dernier (jeu fermé sans que le launcher le voie).
 * Rien n'est envoyé en ligne : tout reste sur le PC.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Fichiers personnels du joueur, relatifs au dossier du pack (aucun ne vient écraser un réglage imposé par le serveur)
export const FICHIERS_REGLAGES = [
    'options.txt',                                  // touches, vidéo, son, packs de textures, langue
    'config/sodium-options.json',                   // réglages vidéo de Sodium
    'config/iris.properties',                       // shaders allumés ou non, shader choisi
    'config/xaerohud.txt',                          // place de la minimap à l'écran
    'config/xaero/minimap/profiles/default.cfg',    // réglages de la minimap
    'config/xaero/world-map/profiles/default.cfg'   // réglages de la carte du monde
];

function nomJoueur(pseudo) {
    const n = String(pseudo || '').toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    return n && n !== '_' ? n : null;
}

function lire(fichier) {
    try { return fs.readFileSync(fichier); } catch { return null; }
}

function empreinte(contenu) {
    return crypto.createHash('sha1').update(contenu).digest('hex');
}

function ecrire(fichier, contenu) {
    fs.mkdirSync(path.dirname(fichier), { recursive: true });
    // écrit à côté puis remplace : jamais de fichier coupé en deux si le PC s'éteint pendant l'écriture
    const temp = fichier + '.pf-temp';
    try {
        fs.writeFileSync(temp, contenu);
        fs.renameSync(temp, fichier);
    } catch (err) {
        try { fs.unlinkSync(temp); } catch { }
        throw err;
    }
}

function fichierEtat(dossierInstance) {
    return path.join(dossierInstance, 'pokefaction', 'reglages-joueur.json');
}

function lireEtat(dossierInstance) {
    try { return JSON.parse(fs.readFileSync(fichierEtat(dossierInstance), 'utf8')) || {}; } catch { return {}; }
}

/** Copie les réglages du pack vers la sauvegarde du joueur, et note ce que le pack contient maintenant. */
export function sauverReglagesJoueur(chemin, instance, pseudo) {
    const joueur = nomJoueur(pseudo);
    if (!joueur || !instance) return false;
    const dossierInstance = path.join(chemin, 'instances', instance);
    const dossierJoueur = path.join(chemin, 'reglages-joueurs', joueur);
    const empreintes = {};
    for (const f of FICHIERS_REGLAGES) {
        try {
            const contenu = lire(path.join(dossierInstance, f));
            if (!contenu || !contenu.length) continue;
            empreintes[f] = empreinte(contenu);
            const copie = path.join(dossierJoueur, f);
            const ancienne = lire(copie);
            if (!ancienne || !ancienne.equals(contenu)) ecrire(copie, contenu);
        } catch (err) { console.error('[réglages] sauvegarde', f, err); }
    }
    try { ecrire(fichierEtat(dossierInstance), JSON.stringify({ joueur, empreintes, le: new Date().toISOString() })); } catch (err) { console.error('[réglages] état', err); }
    return true;
}

/**
 * Avant de lancer : remet dans le pack les derniers réglages du joueur (s'il en a), puis note l'état.
 * Rend la liste des fichiers remis (pour le journal du lancement).
 */
export function restaurerReglagesJoueur(chemin, instance, pseudo) {
    const joueur = nomJoueur(pseudo);
    if (!joueur || !instance) return [];
    const dossierInstance = path.join(chemin, 'instances', instance);
    const dossierJoueur = path.join(chemin, 'reglages-joueurs', joueur);
    const etat = lireEtat(dossierInstance);
    const remis = [];
    // Pas encore de sauvegarde pour ce joueur (première fois avec ce launcher) et pack tout neuf (ex. ouverture du 5/12) :
    // on reprend les réglages du pack joué le plus récemment sur ce PC, au lieu de repartir de zéro.
    const dejaSauve = fs.existsSync(dossierJoueur);
    for (const f of FICHIERS_REGLAGES) {
        if (dejaSauve || fs.existsSync(path.join(dossierInstance, f))) continue;
        try {
            let recent = null, date = 0;
            for (const autre of fs.readdirSync(path.join(chemin, 'instances'))) {
                if (autre === instance) continue;
                try {
                    const st = fs.statSync(path.join(chemin, 'instances', autre, f));
                    if (st.isFile() && st.size > 0 && st.mtimeMs > date) { date = st.mtimeMs; recent = path.join(chemin, 'instances', autre, f); }
                } catch { /* pas ce fichier dans ce pack */ }
            }
            if (recent) { ecrire(path.join(dossierInstance, f), lire(recent)); remis.push(f); }
        } catch (err) { console.error('[réglages] reprise', f, err); }
    }
    for (const f of FICHIERS_REGLAGES) {
        try {
            const sauve = lire(path.join(dossierJoueur, f));
            if (!sauve || !sauve.length) continue;               // rien de gardé pour ce joueur : le pack garde ses réglages
            const actuel = lire(path.join(dossierInstance, f));
            if (actuel && actuel.equals(sauve)) continue;         // déjà les bons réglages
            // Même joueur, et le pack a changé depuis la dernière copie (jeu fermé sans que le launcher le voie) : le pack est plus récent
            const connu = etat.joueur === joueur ? etat.empreintes?.[f] : null;
            if (actuel && connu && empreinte(actuel) !== connu) continue;
            ecrire(path.join(dossierInstance, f), sauve);
            remis.push(f);
        } catch (err) { console.error('[réglages] remise', f, err); }
    }
    sauverReglagesJoueur(chemin, instance, pseudo);
    return remis;
}
