/**
 * 11/12 (Eddy : « préparer à l’avance ce qui accélère le démarrage de Java ») : archive CDS de Java 21.
 *
 * Le Java que Mojang fournit (runtime/jre-…) n’a pas l’archive « classes.jsa » d’un Java normal : à chaque lancement, Java
 * relit et revérifie une à une les classes dont il a besoin (les siennes, puis celles de Minecraft et des mods).
 *  1. Archive de base : créée UNE fois par version de Java (« java -Xshare:dump », 1 s, en fond, fenêtre cachée), dans le
 *     dossier de ce Java, comme dans un Java normal.
 *  2. Archive du jeu (-XX:+AutoCreateSharedArchive) : Java la remplit tout seul quand le jeu se ferme, puis s’en sert aux
 *     lancements suivants. Si elle ne correspond plus (mise à jour de Java, des bibliothèques…), Java l’ignore et la refait à
 *     la fermeture suivante ; une classe de mod qui a changé est simplement relue normalement. Elle n’est jamais utilisée
 *     abîmée : Java vérifie l’en-tête (écrit en dernier), sinon il démarre sans elle.
 * Fonctions sans effet si quelque chose manque : le jeu se lance alors exactement comme avant.
 *
 * ÉTAT : prêt mais COUPÉ (CDS_ACTIF = false) tant que le gain n’est pas mesuré avec le jeu d’essai (voir RAPPORT de l’aide C,
 * optimisation du 11/12). Pour l’allumer : CDS_ACTIF = true (archive de base créée par la préparation en fond, puis arguments
 * ajoutés au lancement).
 */
export const CDS_ACTIF = false;
const fs = require('fs');
const path = require('path');

/** Dossier du Java (runtime/jre-…) à partir de son javaw.exe. */
function dossierJava(javaw) {
    return path.resolve(path.dirname(javaw), '..');
}

function archiveBase(javaw) {
    return path.join(dossierJava(javaw), 'bin', 'server', 'classes.jsa');
}

let enCours = null;
/**
 * Crée l’archive de base de ce Java si elle manque (en fond). Écrite à côté puis renommée : jamais une archive à moitié écrite.
 * Rend true si elle existe à la fin.
 */
export function creerArchiveBase(javaw) {
    if (!CDS_ACTIF || !javaw) return Promise.resolve(false);
    const finale = archiveBase(javaw);
    if (fs.existsSync(finale)) return Promise.resolve(true);
    const java = path.join(path.dirname(javaw), process.platform === 'win32' ? 'java.exe' : 'java');
    if (!fs.existsSync(java) || !fs.existsSync(path.join(path.dirname(finale), process.platform === 'win32' ? 'jvm.dll' : 'libjvm.so'))) return Promise.resolve(false);
    if (enCours) return enCours;
    const temporaire = finale + '.pf-temp';
    enCours = new Promise(resolve => {
        let fini = false;
        const finir = ok => { if (fini) return; fini = true; clearTimeout(limite); resolve(ok); };
        try { fs.rmSync(temporaire, { force: true }); } catch { }
        let p;
        try {
            p = require('child_process').spawn(java, ['-Xshare:dump', `-XX:SharedArchiveFile=${temporaire}`], { windowsHide: true, stdio: 'ignore' });
        } catch { return finir(false); }
        const limite = setTimeout(() => { try { p.kill(); } catch { } finir(false); }, 120000);
        p.on('error', () => finir(false));
        p.on('exit', code => {
            try {
                if (code === 0 && fs.existsSync(temporaire) && fs.statSync(temporaire).size > 1000000) {
                    fs.renameSync(temporaire, finale);
                    return finir(true);
                }
            } catch { }
            try { fs.rmSync(temporaire, { force: true }); } catch { }
            finir(false);
        });
    }).finally(() => { enCours = null; });
    return enCours;
}

/**
 * Arguments Java à ajouter au lancement : seulement si l’archive de base de ce Java existe (sinon rien, comme avant).
 * @param {string} chemin    dossier du jeu (%APPDATA%\.pokefaction)
 * @param {string} instance  nom du pack
 * @param {string} javaw     javaw.exe qui va lancer le jeu
 */
export function argumentsCds(chemin, instance, javaw) {
    try {
        if (!CDS_ACTIF || !javaw || !fs.existsSync(archiveBase(javaw))) return [];
        const dossier = path.join(chemin, 'cds');
        fs.mkdirSync(dossier, { recursive: true });
        // une archive par pack et par version de Java (le nom du dossier du Java contient sa version)
        const nom = `${String(instance).replace(/[^\w.-]/g, '_')}-${path.basename(dossierJava(javaw)).replace(/[^\w.-]/g, '_')}.jsa`;
        return ['-XX:+AutoCreateSharedArchive', `-XX:SharedArchiveFile=${path.join(dossier, nom).replace(/\\/g, '/')}`];
    } catch { return []; }
}
